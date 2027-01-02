import { createClient } from "npm:@supabase/supabase-js@2.90.1";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const text = (v: unknown, label: string, max = 160) => {
  if (typeof v !== "string" || !v.trim() || v.trim().length > max) throw new Error(label + " is required.");
  return v.trim();
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ success: false, error: "Method not allowed." }, 405);
  try {
    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    if (!token) return json({ success: false, error: "Authentication required." }, 401);
    const url = Deno.env.get("SUPABASE_URL");
    const keys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}");
    const serviceKey = keys.default || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const ownerId = Deno.env.get("ERP_OWNER_USER_ID");
    if (!url || !serviceKey || !ownerId) return json({ success: false, error: "Server authentication is not configured." }, 503);
    const admin = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
    const { data: auth, error: authErr } = await admin.auth.getUser(token);
    if (authErr || !auth.user) return json({ success: false, error: "Invalid session." }, 401);
    const body = await req.json().catch(() => ({}));
    const action = text(body.action, "Action", 60);

    if (action === "owner_create_employee_login") {
      if (auth.user.id !== ownerId) return json({ success: false, error: "Owner access only." }, 403);
      const employeeCode = text(body.employee_code, "Employee ID", 30);
      const password = text(body.password, "Temporary password", 128);
      if (password.length < 8) throw new Error("Password must be at least 8 characters.");
      const { data: emp, error: empErr } = await admin.from("employees")
        .select("id,employee_code,full_name,mobile,is_active,auth_user_id").eq("employee_code", employeeCode).maybeSingle();
      if (empErr) throw empErr;
      if (!emp || !emp.is_active) throw new Error("Active employee not found.");
      const digits = String(emp.mobile || "").replace(/\D/g, "");
      const phone = digits.length === 10 ? "+91" + digits : (digits.startsWith("91") && digits.length === 12 ? "+" + digits : "");
      if (!phone) throw new Error("Employee Master मध्ये 10 digit mobile number आवश्यक आहे.");
      if (emp.auth_user_id) throw new Error("या कर्मचाऱ्याचा Login आधीच तयार आहे.");
      const { data: created, error: createErr } = await admin.auth.admin.createUser({
        phone, password, phone_confirm: true,
        app_metadata: { role: "employee", employee_code: emp.employee_code },
      });
      if (createErr) throw createErr;
      const { error: linkErr } = await admin.from("employees").update({ auth_user_id: created.user.id }).eq("id", emp.id);
      if (linkErr) {
        await admin.auth.admin.deleteUser(created.user.id);
        throw linkErr;
      }
      return json({ success: true, employee: { employee_code: emp.employee_code, full_name: emp.full_name, mobile: phone } });
    }

    if (auth.user.id === ownerId && action === "owner_login_photo_list") {
      const { data: captures, error } = await admin.from("employee_login_photo_captures")
        .select("id,employee_id,storage_path,captured_at,employees(employee_code,full_name)")
        .order("captured_at", { ascending: false }).limit(200);
      if (error) throw error;
      const entries = await Promise.all((captures || []).map(async (row: any) => {
        const { data: signed, error: signedErr } = await admin.storage.from("employee-login-photos").createSignedUrl(row.storage_path, 300);
        if (signedErr) throw signedErr;
        return { id: row.id, employee_code: row.employees?.employee_code, full_name: row.employees?.full_name, captured_at: row.captured_at, photo_url: signed.signedUrl };
      }));
      return json({ success: true, captures: entries });
    }
    if (auth.user.id === ownerId && action === "owner_actuals_list") {
      const { data, error } = await admin.from("rt_job_actuals")
        .select("id,job_id,employee_id,actual_date,actual_quantity,remarks,status,approved_at,employees(employee_code,full_name),rt_jobs(job_number,project_name,customers(customer_name))")
        .order("actual_date", { ascending: false }).limit(500);
      if (error) throw error;
      return json({ success: true, actuals: data || [] });
    }
    if (auth.user.id === ownerId && (action === "owner_actual_approve" || action === "owner_actual_edit")) {
      const id = text(body.id, "Actual entry ID", 60);
      const quantity = Number(body.actual_quantity);
      if (!Number.isInteger(quantity) || quantity < 0 || quantity > 1000000) throw new Error("Actual quantity must be a whole number from 0 to 1,000,000.");
      const patch: Record<string, unknown> = { actual_quantity: quantity, updated_at: new Date().toISOString() };
      if (action === "owner_actual_approve") {
        patch.status = "Approved"; patch.approved_by = auth.user.id; patch.approved_at = new Date().toISOString();
      }
      if (typeof body.remarks === "string") patch.remarks = body.remarks.slice(0, 500);
      const { data, error } = await admin.from("rt_job_actuals").update(patch).eq("id", id)
        .select("id,actual_date,actual_quantity,remarks,status,approved_at").single();
      if (error) throw error;
      return json({ success: true, actual: data });
    }

    const { data: emp, error: empErr } = await admin.from("employees")
      .select("id,employee_code,full_name,mobile,is_active").eq("auth_user_id", auth.user.id).maybeSingle();
    if (empErr) throw empErr;
    if (!emp || !emp.is_active) return json({ success: false, error: "Employee account is inactive or not linked." }, 403);


    if (action === "employee_attendance_photo_save") {
      const photo = text(body.photo_base64, "Photo", 5_000_000);
      const phase = text(body.attendance_phase, "Attendance phase", 8);
      if (phase !== "IN" && phase !== "OUT") throw new Error("Attendance phase must be IN or OUT.");
      if (!photo.startsWith("data:image/jpeg;base64,")) throw new Error("Captured photo must be JPEG.");
      const base64 = photo.slice("data:image/jpeg;base64,".length);
      const binary = atob(base64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      const path = emp.id + "/attendance-" + phase + "-" + new Date().toISOString().replace(/[:.]/g, "-") + ".jpg";
      const { error: uploadErr } = await admin.storage.from("employee-login-photos").upload(path, bytes, { contentType: "image/jpeg", upsert: false });
      if (uploadErr) throw uploadErr;
      const { error: insertErr } = await admin.from("employee_login_photo_captures").insert({ employee_id: emp.id, auth_user_id: auth.user.id, storage_path: path });
      if (insertErr) { await admin.storage.from("employee-login-photos").remove([path]); throw insertErr; }
      return json({ success: true, attendance_phase: phase });
    }

    if (action === "employee_login_photo_save") {
      const photo = text(body.photo_base64, "Photo", 5_000_000);
      if (!photo.startsWith("data:image/jpeg;base64,")) throw new Error("Captured photo must be JPEG.");
      const base64 = photo.slice("data:image/jpeg;base64,".length);
      const binary = atob(base64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      const path = emp.id + "/" + new Date().toISOString().replace(/[:.]/g, "-") + ".jpg";
      const { error: uploadErr } = await admin.storage.from("employee-login-photos").upload(path, bytes, { contentType: "image/jpeg", upsert: false });
      if (uploadErr) throw uploadErr;
      const { error: insertErr } = await admin.from("employee_login_photo_captures").insert({ employee_id: emp.id, auth_user_id: auth.user.id, storage_path: path });
      if (insertErr) { await admin.storage.from("employee-login-photos").remove([path]); throw insertErr; }
      return json({ success: true });
    }

    const todayDate = new Date().toISOString().slice(0,10);
    if (action === "employee_attendance_state") {
      const {data:shifts,error:shiftErr}=await admin.from("attendance_shifts").select("id,shift_code,shift_name,start_time,end_time,is_night_shift").eq("is_active",true).order("shift_code");
      if(shiftErr)throw shiftErr;
      const {data:attendance,error}=await admin.from("attendance_records").select("*").eq("employee_id",emp.id).eq("attendance_date",todayDate).order("created_at",{ascending:false}).limit(1);
      if(error)throw error;
      const {data:leaveRequests,error:leaveErr}=await admin.from("leave_requests").select("id,request_number,leave_type,start_date,end_date,total_days,reason,status,requested_at,approval_remarks").eq("employee_id",emp.id).order("requested_at",{ascending:false}).limit(100);
      if(leaveErr)throw leaveErr;
      const indiaToday=new Date(new Date().toLocaleString("en-US",{timeZone:"Asia/Kolkata"}));
      const fyStart=indiaToday.getMonth()>=3?indiaToday.getFullYear():indiaToday.getFullYear()-1;
      const financialYear=String(fyStart)+"-"+String(fyStart+1).slice(-2);
      const {data:leaveBalances,error:balanceErr}=await admin.from("leave_balances")
        .select("leave_type,opening_days,credited_days,used_days,adjusted_days,financial_year")
        .eq("employee_id",emp.id).eq("financial_year",financialYear).in("leave_type",["CL","SL","EL"]);
      if(balanceErr)throw balanceErr;
      const balances=(leaveBalances||[]).map((b:any)=>({...b,balance_days:Number(b.opening_days||0)+Number(b.credited_days||0)+Number(b.adjusted_days||0)-Number(b.used_days||0)}));
      return json({success:true,attendance:attendance?.[0]||null,shifts:shifts||[],leave_requests:leaveRequests||[],leave_balances:balances,financial_year:financialYear});
    }
    if (action === "employee_check_in") {
      const shiftId=text(body.shift_id,"Shift",60),now=new Date().toISOString();
      const lat=Number(body.latitude),lon=Number(body.longitude),accuracy=Number(body.accuracy);
      if(!Number.isFinite(lat)||lat < -90||lat>90||!Number.isFinite(lon)||lon < -180||lon>180||!Number.isFinite(accuracy)||accuracy<0)throw new Error("Valid GPS coordinates are required.");
      const {data:shift,error:shiftErr}=await admin.from("attendance_shifts").select("id").eq("id",shiftId).eq("is_active",true).maybeSingle();
      if(shiftErr)throw shiftErr;if(!shift)throw new Error("Active Shift not found.");
      const {data:existing,error:existingErr}=await admin.from("attendance_records").select("id,check_in,check_out").eq("employee_id",emp.id).eq("attendance_date",todayDate).order("created_at",{ascending:false}).limit(1);
      if(existingErr)throw existingErr;if(existing?.[0]?.check_in&&!existing[0].check_out)throw new Error("आजचे Check-in आधीच झाले आहे.");
      const payload={employee_id:emp.id,attendance_date:todayDate,shift_id:shiftId,attendance_status:"Present",check_in:now,check_in_latitude:lat,check_in_longitude:lon,check_in_accuracy_m:accuracy,check_in_location_captured_at:now,entered_by:auth.user.id};
      const {data,error}=await admin.from("attendance_records").insert(payload).select("*").single();if(error)throw error;
      return json({success:true,attendance:data});
    }
    if (action === "employee_check_out") {
      const id=text(body.id,"Attendance ID",60),now=new Date().toISOString(),exposures=Number(body.total_exposures);
      const lat=Number(body.latitude),lon=Number(body.longitude),accuracy=Number(body.accuracy);
      if(!Number.isSafeInteger(exposures)||exposures<0)throw new Error("Total Exposure Qty must be a non-negative whole number.");
      if(!Number.isFinite(lat)||lat < -90||lat>90||!Number.isFinite(lon)||lon < -180||lon>180||!Number.isFinite(accuracy)||accuracy<0)throw new Error("Valid GPS coordinates are required.");
      const {data:record,error:recordErr}=await admin.from("attendance_records").select("id,check_in,employee_id,shift_id,break_minutes").eq("id",id).eq("employee_id",emp.id).maybeSingle();
      if(recordErr)throw recordErr;if(!record||!record.check_in)throw new Error("Check-in record not found.");
      if(Date.parse(now)<=Date.parse(record.check_in))throw new Error("Check-out time must be after Check-in.");
      const worked=Math.max(0,Math.round((Date.parse(now)-Date.parse(record.check_in))/60000)-Number(record.break_minutes||0));
      const {data:shift,error:shiftErr}=await admin.from("attendance_shifts").select("minimum_duty_hours").eq("id",record.shift_id).maybeSingle();if(shiftErr)throw shiftErr;
      const ot=Math.max(0,worked-Math.round(Number(shift?.minimum_duty_hours||12)*60));
      const workType=text(body.incentive_work_type,"Work Type",20);
      if(!["Single","Team","DRT"].includes(workType))throw new Error("Work Type must be Single, Team, or DRT.");
      const {data,error}=await admin.from("attendance_records").update({check_out:now,total_exposures:exposures,incentive_work_type:workType,check_out_latitude:lat,check_out_longitude:lon,check_out_accuracy_m:accuracy,check_out_location_captured_at:now,worked_minutes:worked,overtime_minutes:ot,updated_at:now}).eq("id",id).eq("employee_id",emp.id).is("check_out",null).select("*").single();
      if(error)throw error;return json({success:true,attendance:data});
    }
    if (action === "employee_leave_submit") {
      const type=text(body.leave_type,"Leave Type",20),start=text(body.start_date,"From Date",10),end=text(body.end_date,"To Date",10);
      if(!["CL","SL","EL","Emergency"].includes(type))throw new Error("Invalid leave type.");
      if(!/^\d{4}-\d{2}-\d{2}$/.test(start)||!/^\d{4}-\d{2}-\d{2}$/.test(end)||end<start)throw new Error("Invalid leave date range.");
      const days=Math.floor((Date.parse(end+"T00:00:00Z")-Date.parse(start+"T00:00:00Z"))/86400000)+1;
      if(days<1||days>365)throw new Error("Invalid leave duration.");
      const requestNumber="PNS/LV/"+new Date().getFullYear()+"/"+crypto.randomUUID().slice(0,8).toUpperCase();
      const {data,error}=await admin.from("leave_requests").insert({request_number:requestNumber,employee_id:emp.id,leave_type:type,start_date:start,end_date:end,total_days:days,reason:typeof body.reason==="string"?body.reason.slice(0,1000):"",status:"Pending"}).select("*").single();
      if(error)throw error;return json({success:true,request:data},201);
    }

    if (action === "employee_drt_my_plans") {
      const {data,error}=await admin.from("work_program_drt_submissions")
        .select("id,work_program_id,employee_id,developed_films,status,submitted_at,approved_at,owner_remarks,work_programs!inner(program_number,total_films_for_developing,created_at)")
        .eq("employee_id",emp.id).order("created_at",{ascending:false}).limit(100);
      if(error)throw error;
      return json({success:true,plans:data||[]});
    }
    if (action === "employee_drt_submit") {
      const submissionId=text(body.submission_id,"DRT submission",60);
      const qty=Number(body.developed_films);
      if(!Number.isSafeInteger(qty)||qty<0||qty>1000000)throw new Error("Developed Films must be a non-negative whole number.");
      const {data:submission,error:submissionErr}=await admin.from("work_program_drt_submissions")
        .select("id,status,work_program_id,employee_id,work_programs(total_films_for_developing)")
        .eq("id",submissionId).eq("employee_id",emp.id).maybeSingle();
      if(submissionErr)throw submissionErr;
      if(!submission)throw new Error("This DRT work program is not assigned to you.");
      if(submission.status==="Approved")throw new Error("Owner-approved Developed Films quantity is locked.");
      const total=Number((submission as any).work_programs?.total_films_for_developing??0);
      if(qty>total)throw new Error("Developed Films cannot exceed Total Films for Developing.");
      const {data:teamRows,error:teamError}=await admin.from("work_program_drt_submissions").select("id,developed_films").eq("work_program_id",submission.work_program_id).neq("id",submissionId);
      if(teamError)throw teamError;
      const teamTotal=(teamRows||[]).reduce((sum:any,row:any)=>sum+Number(row.developed_films||0),0)+qty;
      if(teamTotal>total)throw new Error("Combined DRT operators' Developed Films cannot exceed Total Films for Developing.");
      const now=new Date().toISOString();
      const {data,error}=await admin.from("work_program_drt_submissions")
        .update({developed_films:qty,status:"Submitted",submitted_at:now,updated_at:now})
        .eq("id",submissionId).eq("employee_id",emp.id).neq("status","Approved")
        .select("id,work_program_id,developed_films,status,submitted_at").single();
      if(error)throw error;
      return json({success:true,submission:data});
    }

    if (action === "employee_reshoot_list") {
      const {data,error}=await admin.from("rt_reshoot_register").select("id,reshoot_date,work_program_id,film_line_id,site_plant,weld_joint_no,reshoot_quantity,reason,owner_approved,owner_remarks,work_programs(program_number),work_program_film_lines(film_size)").eq("reshoot_operator_employee_id",emp.id).order("reshoot_date",{ascending:false}).limit(200);
      if(error)throw error;return json({success:true,entries:data||[]});
    }
    if (action === "employee_reshoot_save") {
      const programId=text(body.work_program_id,"RT Program",60),lineId=text(body.film_line_id,"Film Line",60);
      const qty=Number(body.reshoot_quantity);
      if(!Number.isSafeInteger(qty)||qty<1||qty>1000000)throw new Error("Reshoot quantity must be a positive whole number.");
      const date=typeof body.reshoot_date==="string"&&/^\\d{4}-\\d{2}-\\d{2}$/.test(body.reshoot_date)?body.reshoot_date:"";
      if(!date)throw new Error("Valid reshoot date is required.");
      const {data:assigned,error:assignedErr}=await admin.from("work_program_operators").select("id").eq("work_program_id",programId).eq("employee_id",emp.id).maybeSingle();
      if(assignedErr)throw assignedErr;if(!assigned)throw new Error("हा RT Program तुम्हाला assign केलेला नाही.");
      const {data:line,error:lineErr}=await admin.from("work_program_film_lines").select("id,work_program_id").eq("id",lineId).eq("work_program_id",programId).maybeSingle();
      if(lineErr)throw lineErr;if(!line)throw new Error("Selected film line/program mismatch.");
      const {data:entry,error}=await admin.from("rt_reshoot_register").insert({reshoot_date:date,work_program_id:programId,film_line_id:lineId,reshoot_operator_employee_id:emp.id,site_plant:text(body.site_plant,"Site/Plant",160),weld_joint_no:text(body.weld_joint_no,"Weld/Joint No.",120),reshoot_quantity:qty,reason:text(body.reason,"Reason",1000),created_by:auth.user.id}).select("id,reshoot_date,reshoot_quantity,owner_approved").single();
      if(error)throw error;return json({success:true,entry},201);
    }

    if (action === "employee_my_program") {
      const { data, error } = await admin.from("work_programs")
        .select("id,program_number,program_date,activity,operator_mode,source_activity_ci,equipment_serial_number,status,work_program_operators!inner(employee_id),work_program_film_lines(id,work_program_id,customer_id,film_size,planned_quantity,customers(customer_name),submission:work_program_actual_submissions(id,actual_quantity,status,submitted_at,owner_remarks))")
        .eq("work_program_operators.employee_id", emp.id)
        .order("program_date", { ascending: false }).limit(100);
      if (error) throw error;
      // Hide an entire RT Work Program from the employee once every film line
      // has an Owner-approved actual quantity. Keep it visible if any line is
      // still pending or has not been submitted yet.
      const visiblePrograms = (data || []).filter((program: any) => {
        const lines = program.work_program_film_lines || [];
        return program.operator_mode !== "DRT" && (lines.length === 0 || lines.some((line: any) => line.submission?.status !== "Approved"));
      });
      return json({ success: true, employee: { employee_code: emp.employee_code, full_name: emp.full_name }, programs: visiblePrograms });
    }

    if (action === "employee_work_program_actual_save") {
      const programId=text(body.work_program_id,"RT Program",60),lineId=text(body.film_line_id,"Film Line",60);
      const quantity=Number(body.actual_quantity);
      if(!Number.isSafeInteger(quantity)||quantity<0||quantity>1000000)throw new Error("Actual Exposed Qty must be a whole number from 0 to 1,000,000.");
      const {data:assigned,error:assignedErr}=await admin.from("work_program_operators").select("id").eq("work_program_id",programId).eq("employee_id",emp.id).maybeSingle();
      if(assignedErr)throw assignedErr;if(!assigned)throw new Error("हा RT Work Program तुम्हाला assign केलेला नाही.");
      const {data:line,error:lineErr}=await admin.from("work_program_film_lines").select("id,work_program_id,planned_quantity").eq("id",lineId).eq("work_program_id",programId).maybeSingle();
      if(lineErr)throw lineErr;if(!line)throw new Error("Selected Company / Film Size does not belong to your assigned program.");
      if(quantity>Number(line.planned_quantity))throw new Error("Actual Exposed Qty planned quantity पेक्षा जास्त असू शकत नाही.");
      const {data:prior,error:priorErr}=await admin.from("work_program_actual_submissions").select("id,status").eq("film_line_id",lineId).maybeSingle();
      if(priorErr)throw priorErr;if(prior?.status==="Approved")throw new Error("Owner-approved Actual Qty locked आहे; Owner शी संपर्क करा.");
      const payload={work_program_id:programId,film_line_id:lineId,submitted_by_employee_id:emp.id,actual_quantity:quantity,status:"Pending",submitted_at:new Date().toISOString(),updated_at:new Date().toISOString()};
      const {data:saved,error:saveErr}=await admin.from("work_program_actual_submissions").upsert(payload,{onConflict:"film_line_id"}).select("id,work_program_id,film_line_id,actual_quantity,status,submitted_at").single();
      if(saveErr)throw saveErr;return json({success:true,submission:saved});
    }

    if (action === "employee_actual_save") {
      const jobId = text(body.job_id, "RT Job", 60);
      const quantity = Number(body.actual_quantity);
      if (!Number.isInteger(quantity) || quantity < 0 || quantity > 1000000) throw new Error("Actual quantity must be a whole number from 0 to 1,000,000.");
      const date = typeof body.actual_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.actual_date) ? body.actual_date : "";
      if (!date) throw new Error("Valid actual work date is required.");
      const { data: assigned, error: assignedErr } = await admin.from("rt_job_team")
        .select("id").eq("job_id", jobId).eq("employee_id", emp.id).maybeSingle();
      if (assignedErr) throw assignedErr;
      if (!assigned) throw new Error("हा RT Job तुम्हाला assign केलेला नाही.");
      const { data: prior, error: priorErr } = await admin.from("rt_job_actuals")
        .select("id,status").eq("job_id", jobId).eq("employee_id", emp.id).eq("actual_date", date).maybeSingle();
      if (priorErr) throw priorErr;
      if (prior?.status === "Approved") throw new Error("ही नोंद Owner ने Approve केली आहे. बदलासाठी Owner शी संपर्क करा.");
      const payload = { job_id: jobId, employee_id: emp.id, actual_date: date, actual_quantity: quantity,
        remarks: typeof body.remarks === "string" ? body.remarks.slice(0, 500) : null,
        status: "Pending", updated_at: new Date().toISOString() };
      const { data: saved, error: saveErr } = await admin.from("rt_job_actuals")
        .upsert(payload, { onConflict: "job_id,employee_id,actual_date" }).select("id,actual_date,actual_quantity,status").single();
      if (saveErr) throw saveErr;
      return json({ success: true, actual: saved });
    }
    return json({ success: false, error: "Unsupported employee action." }, 400);
  } catch (e) {
    console.error("employee-portal error:", e);
    return json({ success: false, error: e instanceof Error ? e.message : "Request failed." }, 400);
  }
});
