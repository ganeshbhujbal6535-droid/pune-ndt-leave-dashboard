import { createClient } from "npm:@supabase/supabase-js@2.90.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const requiredText = (value: unknown, label: string, max = 160) => {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max) {
    throw new Error(`${label} is required (maximum ${max} characters).`);
  }
  return value.trim();
};

const optionalText = (value: unknown, max = 500) => {
  if (value == null || value === "") return null;
  if (typeof value !== "string" || value.trim().length > max) {
    throw new Error(`Text value exceeds ${max} characters.`);
  }
  return value.trim();
};

const employeeSelect =
  "id,employee_code,full_name,mobile,designation,joining_date,weekly_off,fixed_monthly_salary,basic_salary,monthly_allowance,food_allowance_per_day,bank_name,bank_account_last4,ifsc_code,is_active";

const validDate = (value: unknown, label: string, required = false) => {
  if (value == null || value === "") {
    if (required) throw new Error(`${label} is required.`);
    return null;
  }
  const parsed = typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(value + "T00:00:00Z") : null;
  if (!parsed || !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new Error(`Enter a valid ${label}.`);
  }
  return value;
};

const optionalPositiveNumber = (value: unknown, label: string) => {
  if (value == null || value === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) throw new Error(`${label} must be greater than zero.`);
  return n;
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ success: false, error: "Method not allowed." }, 405);

  try {
    const authorization = req.headers.get("Authorization") ?? "";
    const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
    if (!token) return json({ success: false, error: "Authentication required." }, 401);

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const secretKeysRaw = Deno.env.get("SUPABASE_SECRET_KEYS");
    const secretKeys = secretKeysRaw ? JSON.parse(secretKeysRaw) : {};
    const serviceKey = secretKeys.default ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const ownerUserId = Deno.env.get("ERP_OWNER_USER_ID");
    if (!supabaseUrl || !serviceKey || !ownerUserId) {
      console.error("ERP API configuration incomplete.");
      return json({ success: false, error: "ERP owner authentication is not configured yet." }, 503);
    }

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: authData, error: authError } = await admin.auth.getUser(token);
    if (authError || !authData.user || authData.user.id !== ownerUserId) {
      return json({ success: false, error: "Owner access only." }, 403);
    }

    const body = await req.json().catch(() => ({}));
    const action = requiredText(body.action, "Action", 60);

    if (action === "health") {
      return json({ success: true, service: "erp-admin", ownerAuthenticated: true });
    }


    if (action === "company_save") {
      const company_name=requiredText(body.company_name,"Company name",160);
      const state=requiredText(body.state,"State",80);
      const gstin=optionalText(body.gstin,15)?.toUpperCase()??null;
      const pan=optionalText(body.pan,10)?.toUpperCase()??null;
      if(gstin&&!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin)) throw new Error("Invalid GSTIN format.");
      if(pan&&!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan)) throw new Error("Invalid PAN format.");
      const gst=Number(body.default_gst_rate),tds=Number(body.default_tds_rate),fy=Number(body.financial_year_start_month),ot=Number(body.attendance_ot_threshold_minutes);
      const fullDay=Number(body.attendance_full_day_hours??8),halfDay=Number(body.attendance_half_day_hours??4),inGrace=Number(body.attendance_in_grace_minutes??15),outGrace=Number(body.attendance_out_grace_minutes??15);
      if(!Number.isFinite(gst)||gst<0||gst>100||!Number.isFinite(tds)||tds<0||tds>100) throw new Error("GST/TDS rate must be between 0 and 100.");
      if(!Number.isInteger(fy)||fy<1||fy>12) throw new Error("Financial year start month must be 1 to 12.");
      if(!Number.isInteger(ot)||ot<0||ot>1440) throw new Error("OT threshold must be 0 to 1440 minutes.");
      if(!Number.isFinite(fullDay)||fullDay<=0||fullDay>24||!Number.isFinite(halfDay)||halfDay<0||halfDay>=fullDay) throw new Error("Attendance hours must satisfy 0 <= Half Day < Full Day <= 24.");
      if(!Number.isInteger(inGrace)||inGrace<0||inGrace>240||!Number.isInteger(outGrace)||outGrace<0||outGrace>240) throw new Error("IN/OUT grace period must be 0 to 240 minutes.");
      const language=requiredText(body.language??"en","Language",10);
      if(!["en","mr","both"].includes(language)) throw new Error("Unsupported language.");
      const payload={company_name,address:optionalText(body.address,2000),gstin,pan,state,currency:requiredText(body.currency??"INR","Currency",5).toUpperCase(),timezone:requiredText(body.timezone??"Asia/Kolkata","Time zone",60),financial_year_start_month:fy,default_gst_rate:gst,default_tds_rate:tds,attendance_ot_threshold_minutes:ot,attendance_full_day_hours:fullDay,attendance_half_day_hours:halfDay,attendance_in_grace_minutes:inGrace,attendance_out_grace_minutes:outGrace,language,updated_at:new Date().toISOString()};
      const {data:existing,error:readError}=await admin.from("company_settings").select("id").limit(1).maybeSingle();
      if(readError) throw readError;
      const write=existing
        ? await admin.from("company_settings").update(payload).eq("id",existing.id).select("*").single()
        : await admin.from("company_settings").insert(payload).select("*").single();
      if(write.error) throw write.error;
      return json({success:true,settings:write.data});
    }

    if (action === "company_get") {
      const { data, error } = await admin.from("company_settings").select("*").limit(1).maybeSingle();
      if (error) throw error;
      return json({ success: true, settings: data });
    }

    if (action === "incentive_rules_get") {
      const { data, error } = await admin.from("company_settings").select("incentive_single_threshold,incentive_single_rate,incentive_team_threshold,incentive_team_rate").limit(1).maybeSingle();
      if (error) throw error;
      return json({ success: true, rules: { single_threshold: data?.incentive_single_threshold ?? 1, single_rate: data?.incentive_single_rate ?? 10, team_threshold: data?.incentive_team_threshold ?? 60, team_rate: data?.incentive_team_rate ?? 7 } });
    }
    if (action === "incentive_rules_save") {
      const st=Number(body.single_threshold), tt=Number(body.team_threshold), sr=Number(body.single_rate), tr=Number(body.team_rate);
      if (![st,tt].every(n=>Number.isInteger(n)&&n>=0&&n<=100000)||![sr,tr].every(n=>Number.isFinite(n)&&n>=0&&n<=100000)) throw new Error("Owner quantity thresholds and rates must be valid non-negative values.");
      const {data:existing,error:readError}=await admin.from("company_settings").select("id").limit(1).maybeSingle();
      if(readError) throw readError;
      const values={incentive_single_threshold:st,incentive_single_rate:sr,incentive_team_threshold:tt,incentive_team_rate:tr,updated_at:new Date().toISOString()};
      const write=existing?await admin.from("company_settings").update(values).eq("id",existing.id).select("*").single():await admin.from("company_settings").insert(values).select("*").single();
      if(write.error) throw write.error;
      return json({success:true,rules:{single_threshold:write.data.incentive_single_threshold,single_rate:write.data.incentive_single_rate,team_threshold:write.data.incentive_team_threshold,team_rate:write.data.incentive_team_rate}});
    }

    if (action === "employee_list") {
      const { data, error } = await admin.from("employees")
        .select(employeeSelect).order("employee_code");
      if (error) throw error;
      const employees = (data ?? []).map((row) => ({
        id: row.id,
        employee_id: row.employee_code,
        employee_name: row.full_name,
        mobile_number: row.mobile ?? "",
        designation: row.designation ?? "",
        joining_date: row.joining_date ?? "",
        weekly_off: row.weekly_off ?? "Sunday",
        basic_salary: Number(row.basic_salary ?? row.fixed_monthly_salary ?? 0), monthly_allowance: Number(row.monthly_allowance ?? 0), food_allowance_per_day: Number(row.food_allowance_per_day ?? 0),
        bank_name: row.bank_name ?? "",
        bank_account_last4: row.bank_account_last4 ?? "",
        ifsc_code: row.ifsc_code ?? "",
        employment_status: row.is_active ? "Active" : "Inactive",
      }));
      return json({ success: true, employees });
    }

    if (action === "employee_create") {
      const employee_code = requiredText(body.employee_id, "Employee ID", 30);
      const full_name = requiredText(body.employee_name, "Employee name", 120);
      const mobile = optionalText(body.mobile_number, 20);
      const designation = optionalText(body.designation, 100);
      const joining_date = optionalText(body.joining_date, 10);
      const weekly_off = optionalText(body.weekly_off, 20) ?? "Sunday";
      const basic_salary = Math.max(0, Number(body.basic_salary) || 0); const monthly_allowance = Math.max(0, Number(body.monthly_allowance) || 0); const food_allowance_per_day = Math.max(0, Number(body.food_allowance_per_day) || 0); const fixed_monthly_salary = basic_salary + monthly_allowance;
      const bank_name = optionalText(body.bank_name, 100);
      const bank_account_last4 = optionalText(body.bank_account_last4, 4);
      const ifsc_code = optionalText(body.ifsc_code, 11)?.toUpperCase() ?? null;
      if (bank_account_last4 && !/^\d{4}$/.test(bank_account_last4)) throw new Error("Bank account last four digits must be numeric.");
      if (ifsc_code && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc_code)) throw new Error("Invalid IFSC code.");
      const { data, error } = await admin.from("employees").insert({
        employee_code, full_name, mobile, designation, joining_date, weekly_off, fixed_monthly_salary, basic_salary, monthly_allowance, food_allowance_per_day, bank_name, bank_account_last4, ifsc_code,
      }).select(employeeSelect).single();
      if (error) throw error;
      return json({ success: true, employee: data }, 201);
    }

    if (action === "employee_update") {
      const id = requiredText(body.id, "Employee record ID", 60);
      const bankLast4 = optionalText(body.bank_account_last4, 4);
      const ifsc = optionalText(body.ifsc_code, 11)?.toUpperCase() ?? null;
      if (bankLast4 && !/^\d{4}$/.test(bankLast4)) throw new Error("Bank account last four digits must be numeric.");
      if (ifsc && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) throw new Error("Invalid IFSC code.");
      const update = {
        employee_code: requiredText(body.employee_id, "Employee ID", 30),
        full_name: requiredText(body.employee_name, "Employee name", 120),
        mobile: optionalText(body.mobile_number, 20),
        designation: optionalText(body.designation, 100),
        joining_date: optionalText(body.joining_date, 10),
        weekly_off: optionalText(body.weekly_off, 20) ?? "Sunday",
        fixed_monthly_salary: Math.max(0, Number(body.basic_salary) || 0) + Math.max(0, Number(body.monthly_allowance) || 0), basic_salary: Math.max(0, Number(body.basic_salary) || 0), monthly_allowance: Math.max(0, Number(body.monthly_allowance) || 0), food_allowance_per_day: Math.max(0, Number(body.food_allowance_per_day) || 0),
        bank_name: optionalText(body.bank_name, 100),
        bank_account_last4: bankLast4,
        ifsc_code: ifsc,
      };
      const { data, error } = await admin.from("employees").update(update)
        .eq("id", id).select(employeeSelect).single();
      if (error) throw error;
      return json({ success: true, employee: data });
    }

    if (action === "employee_status") {
      const id = requiredText(body.id, "Employee record ID", 60);
      if (!["Active", "Inactive"].includes(body.employment_status)) {
        throw new Error("Invalid employment status.");
      }
      const { data, error } = await admin.from("employees")
        .update({ is_active: body.employment_status === "Active" })
        .eq("id", id).select(employeeSelect).single();
      if (error) throw error;
      return json({ success: true, employee: data });
    }


    if (action === "leave_admin_list") {
      const { data, error } = await admin.from("leave_requests")
        .select("*,employees(employee_code,full_name)").order("requested_at",{ascending:false}).limit(1000);
      if(error) throw error;
      return json({success:true,requests:(data??[]).map((r:any)=>({...r,employee_code:r.employees?.employee_code,employee_name:r.employees?.full_name}))});
    }

    if (action === "leave_balance_list") {
      const { data, error } = await admin.from("leave_balances")
        .select("*,employees(employee_code,full_name)").order("financial_year").limit(5000);
      if(error) throw error;
      return json({success:true,balances:(data??[]).map((b:any)=>({...b,employee_code:b.employees?.employee_code,employee_name:b.employees?.full_name}))});
    }

    if (action === "leave_request_create") {
      const employeeCode=requiredText(body.employee_id,"Employee",30);
      const leaveType=requiredText(body.leave_type,"Leave type",20);
      if(!["CL","SL","EL","Emergency"].includes(leaveType)) throw new Error("Invalid leave type.");
      const start=requiredText(body.start_date,"Start date",10), end=requiredText(body.end_date,"End date",10);
      if(!/^\d{4}-\d{2}-\d{2}$/.test(start)||!/^\d{4}-\d{2}-\d{2}$/.test(end)||end<start) throw new Error("Invalid leave date range.");
      const days=Math.floor((Date.parse(end+"T00:00:00Z")-Date.parse(start+"T00:00:00Z"))/86400000)+1;
      if(days<1||days>365) throw new Error("Invalid leave duration.");
      const {data:emp,error:empError}=await admin.from("employees").select("id").eq("employee_code",employeeCode).eq("is_active",true).maybeSingle();
      if(empError) throw empError;
      if(!emp) throw new Error("Active employee not found.");
      const requestNumber="PNS/LV/"+new Date().getFullYear()+"/"+crypto.randomUUID().slice(0,8).toUpperCase();
      const {data,error}=await admin.from("leave_requests").insert({request_number:requestNumber,employee_id:emp.id,leave_type:leaveType,start_date:start,end_date:end,total_days:days,reason:optionalText(body.reason,1000),status:"Pending"}).select("*").single();
      if(error) throw error;
      return json({success:true,request:data},201);
    }

    if (action === "leave_decide") {
      const id = requiredText(body.id, "Leave request ID", 60);
      const status = requiredText(body.status, "Status", 20);
      if (!["Approved", "Rejected"].includes(status)) throw new Error("Invalid leave decision.");
      const { data, error } = await admin.rpc("erp_decide_leave_request", {
        p_request_id: id,
        p_status: status,
        p_approved_by: authData.user.id,
        p_approval_remarks: optionalText(body.approval_remarks, 1000),
      });
      if (error) throw error;
      return json(data);
    }

    if (action === "shift_admin_list") {
      const { data, error } = await admin.from("attendance_shifts")
        .select("*").order("shift_code");
      if (error) throw error;
      return json({ success: true, shifts: data ?? [] });
    }

    if (action === "shift_save") {
      const id = optionalText(body.id, 60);
      const shiftCode = requiredText(body.shift_code, "Shift Code", 20).toUpperCase();
      const shiftName = requiredText(body.shift_name, "Shift Name", 80);
      const startTime = requiredText(body.start_time, "Start Time", 8);
      const endTime = requiredText(body.end_time, "End Time", 8);
      const breakMinutes = Number(body.break_minutes);
      const minimumDutyHours = Number(body.minimum_duty_hours);
      if (!/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(startTime) ||
          !/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(endTime)) {
        throw new Error("Enter valid 24-hour shift times.");
      }
      if (!Number.isInteger(breakMinutes) || breakMinutes < 0 || breakMinutes > 720) {
        throw new Error("Break Minutes must be between 0 and 720.");
      }
      if (!Number.isFinite(minimumDutyHours) || minimumDutyHours < 0 || minimumDutyHours > 24) {
        throw new Error("Minimum Duty Hours must be between 0 and 24.");
      }
      const record = {
        shift_code: shiftCode, shift_name: shiftName, start_time: startTime,
        end_time: endTime, break_minutes: breakMinutes,
        minimum_duty_hours: minimumDutyHours, is_night_shift: body.is_night_shift === true,
      };
      const write = id
        ? await admin.from("attendance_shifts").update(record).eq("id", id).select("*").single()
        : await admin.from("attendance_shifts").insert(record).select("*").single();
      if (write.error) throw write.error;
      return json({ success: true, shift: write.data });
    }

    if (action === "shift_status") {
      const id = requiredText(body.id, "Shift ID", 60);
      if (typeof body.is_active !== "boolean") throw new Error("Shift status must be Active or Inactive.");
      const { data, error } = await admin.from("attendance_shifts")
        .update({ is_active: body.is_active }).eq("id", id).select("*").single();
      if (error) throw error;
      return json({ success: true, shift: data });
    }

    if (action === "shifts_list") {
      const { data, error } = await admin.from("attendance_shifts")
        .select("*").eq("is_active", true).order("shift_code");
      if (error) throw error;
      return json({ success: true, shifts: data ?? [] });
    }

    if (action === "attendance_list") {
      const from = requiredText(body.from, "Start date", 10);
      const to = requiredText(body.to, "End date", 10);
      if (to < from) throw new Error("End date must not be before start date.");
      const { data, error } = await admin.from("attendance_records")
        .select("*,employees(employee_code,full_name),attendance_shifts(shift_name)")
        .gte("attendance_date", from).lte("attendance_date", to)
        .order("attendance_date", { ascending: false });
      if (error) throw error;
      return json({ success: true, attendance: data ?? [] });
    }

    if (action === "attendance_check_in") {
      const employeeCode=requiredText(body.employee_id,"Employee ID",60);
      const attendanceDate=requiredText(body.attendance_date,"Attendance date",10);
      const {data:employee,error:employeeError}=await admin.from("employees").select("id").eq("employee_code",employeeCode).eq("is_active",true).maybeSingle();
      if(employeeError) throw employeeError;
      if(!employee) throw new Error("Active employee not found.");
      const shiftId=optionalText(body.shift_id,60);
      let shift=null;
      if(shiftId){const q=await admin.from("attendance_shifts").select("id,start_time,end_time,is_night_shift").eq("id",shiftId).eq("is_active",true).maybeSingle();if(q.error)throw q.error;shift=q.data;if(!shift)throw new Error("Selected shift is not active.");}
      const checkIn=requiredText(body.check_in,"Check-in time",40);
      const inMs=Date.parse(checkIn);if(!Number.isFinite(inMs))throw new Error("Invalid Check-in time.");
      const {data:rules,error:rulesError}=await admin.from("company_settings").select("attendance_in_grace_minutes").limit(1).maybeSingle();
      if(rulesError)throw rulesError;
      let lateMinutes=0;
      if(shift){
        const start=new Date(attendanceDate+"T"+String(shift.start_time).slice(0,8)+"+05:30");
        const delta=Math.floor((inMs-start.getTime())/60000);
        lateMinutes=Math.max(0,delta-Number(rules?.attendance_in_grace_minutes??15));
      }
      const record={employee_id:employee.id,attendance_date:attendanceDate,shift_id:shiftId,attendance_status:"Present",check_in:checkIn,late_minutes:lateMinutes,entered_by:authData.user.id,source:"Manual"};
      const write=await admin.from("attendance_records").insert(record).select("*").single();
      if(write.error)throw write.error;
      return json({success:true,attendance:write.data,late_minutes:lateMinutes});
    }

    if (action === "attendance_check_out") {
      const id=requiredText(body.id,"Attendance record ID",60);
      const checkOut=requiredText(body.check_out,"Check-out time",40);
      const outMs=Date.parse(checkOut);if(!Number.isFinite(outMs))throw new Error("Invalid Check-out time.");
      const exposures=Number(body.total_exposures);
      if(!Number.isSafeInteger(exposures)||exposures<0)throw new Error("Total No. of Exposures is mandatory before Check-out.");
      const breakMinutes=Math.max(0,Math.min(720,Math.floor(Number(body.break_minutes)||0)));
      const {data:existing,error:readError}=await admin.from("attendance_records").select("*,attendance_shifts(start_time,end_time,is_night_shift,minimum_duty_hours)").eq("id",id).single();
      if(readError)throw readError;
      if(existing.check_out)throw new Error("This employee has already checked out.");
      const inMs=Date.parse(existing.check_in);if(!Number.isFinite(inMs)||outMs<=inMs)throw new Error("Check-out must be later than Check-in.");
      const gross=Math.round((outMs-inMs)/60000);if(gross>1440||breakMinutes>=gross)throw new Error("Invalid duty duration or break.");
      const worked=gross-breakMinutes;
      const {data:rules,error:rulesError}=await admin.from("company_settings").select("attendance_full_day_hours,attendance_half_day_hours,attendance_out_grace_minutes").limit(1).maybeSingle();
      if(rulesError)throw rulesError;
      const full=Math.round(Number(rules?.attendance_full_day_hours??8)*60),half=Math.round(Number(rules?.attendance_half_day_hours??4)*60);
      const status=worked>=full?"Present":worked>=half?"Half Day":"Absent";
      let earlyMinutes=0;
      const sh=Array.isArray(existing.attendance_shifts)?existing.attendance_shifts[0]:existing.attendance_shifts;
      if(sh){
        const endDate=new Date(existing.attendance_date+"T00:00:00+05:30");
        if(sh.is_night_shift)endDate.setDate(endDate.getDate()+1);
        const end=new Date(endDate.toISOString().slice(0,10)+"T"+String(sh.end_time).slice(0,8)+"+05:30");
        const early=Math.floor((end.getTime()-outMs)/60000);
        earlyMinutes=Math.max(0,early-Number(rules?.attendance_out_grace_minutes??15));
      }
      const update={check_out:checkOut,break_minutes:breakMinutes,worked_minutes:worked,total_exposures:exposures,attendance_status:status,early_departure_minutes:earlyMinutes,overtime_minutes:Math.max(0,worked-Math.round(Number((Array.isArray(existing.attendance_shifts)?existing.attendance_shifts[0]:existing.attendance_shifts)?.minimum_duty_hours??8)*60)),...(body.check_out_latitude!=null?{check_out_latitude:Number(body.check_out_latitude),check_out_longitude:Number(body.check_out_longitude),check_out_accuracy_m:Number(body.check_out_accuracy_m),check_out_location_captured_at:optionalText(body.check_out_location_captured_at,40)}:{})};
      const write=await admin.from("attendance_records").update(update).eq("id",id).is("check_out",null).select("*").single();
      if(write.error)throw write.error;
      return json({success:true,attendance:write.data,attendance_status:status,early_departure_minutes:earlyMinutes});
    }

    if (action === "attendance_save") {
      const employeeId = requiredText(body.employee_id, "Employee ID", 60);
      const attendanceDate = requiredText(body.attendance_date, "Attendance date", 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(attendanceDate) ||
          new Date(attendanceDate + "T00:00:00Z").toISOString().slice(0, 10) !== attendanceDate) {
        throw new Error("Enter a valid Attendance Date.");
      }
      const statuses = ["Present", "Absent", "Weekly Off", "Holiday", "Leave", "Half Day"];
      if (!statuses.includes(body.attendance_status)) throw new Error("Invalid attendance status.");
      const { data: employee, error: employeeError } = await admin.from("employees")
        .select("id").eq("employee_code", employeeId).eq("is_active", true).maybeSingle();
      if (employeeError) throw employeeError;
      if (!employee) throw new Error("Active employee not found.");
      const shiftId = optionalText(body.shift_id, 60);
      if (shiftId) {
        const { data: shift, error: shiftError } = await admin.from("attendance_shifts")
          .select("id").eq("id", shiftId).eq("is_active", true).maybeSingle();
        if (shiftError) throw shiftError;
        if (!shift) throw new Error("Selected shift is not active or does not exist.");
      }
      const checkIn = optionalText(body.check_in, 40);
      const checkOut = optionalText(body.check_out, 40);
      const rawExposures = body.total_exposures;
      if (body.attendance_status === "Present" || body.attendance_status === "Half Day") {
        if (rawExposures == null || rawExposures === "" || !Number.isSafeInteger(Number(rawExposures)) || Number(rawExposures) < 0) {
          throw new Error("Total No. of Exposures is mandatory before Check-out and must be a whole number.");
        }
      }
      const totalExposures = rawExposures == null || rawExposures === "" ? 0 : Number(rawExposures);
      if (!Number.isSafeInteger(totalExposures) || totalExposures < 0) throw new Error("Total No. of Exposures must be a non-negative whole number.");
      const breakMinutes = Math.max(0, Math.min(720, Math.floor(Number(body.break_minutes) || 0)));
      let minimumDutyHours = 12;
      if (shiftId) {
        const { data: shiftRule, error: shiftRuleError } = await admin.from("attendance_shifts")
          .select("minimum_duty_hours").eq("id", shiftId).single();
        if (shiftRuleError) throw shiftRuleError;
        minimumDutyHours = Math.max(0, Math.min(24, Number(shiftRule.minimum_duty_hours ?? 12)));
      }
      let workedMinutes = 0;
      let overtimeMinutes = 0;
      if (body.attendance_status === "Present" || body.attendance_status === "Half Day") {
        if (!checkIn || !checkOut) throw new Error("Check-in and Check-out are required for working attendance.");
        const inMs = Date.parse(checkIn);
        const outMs = Date.parse(checkOut);
        if (!Number.isFinite(inMs) || !Number.isFinite(outMs) || outMs <= inMs) {
          throw new Error("Invalid Check-in / Check-out time. Check-out must be later than Check-in.");
        }
        const grossMinutes = Math.round((outMs - inMs) / 60000);
        if (grossMinutes > 24 * 60) throw new Error("One attendance entry cannot exceed 24 hours.");
        if (breakMinutes >= grossMinutes) throw new Error("Break must be shorter than the total duty duration.");
        workedMinutes = grossMinutes - breakMinutes;
        overtimeMinutes = Math.max(0, workedMinutes - Math.round(minimumDutyHours * 60));
      }
      let finalAttendanceStatus = body.attendance_status;
      if (body.attendance_status === "Present" || body.attendance_status === "Half Day") {
        const { data: attendanceRules, error: attendanceRulesError } = await admin.from("company_settings")
          .select("attendance_full_day_hours,attendance_half_day_hours").limit(1).maybeSingle();
        if (attendanceRulesError) throw attendanceRulesError;
        const fullDayMinutes = Math.round(Number(attendanceRules?.attendance_full_day_hours ?? 8) * 60);
        const halfDayMinutes = Math.round(Number(attendanceRules?.attendance_half_day_hours ?? 4) * 60);
        finalAttendanceStatus = workedMinutes >= fullDayMinutes ? "Present" : workedMinutes >= halfDayMinutes ? "Half Day" : "Absent";
      }
      for (const [lat, lon, accuracy] of [[body.check_in_latitude, body.check_in_longitude, body.check_in_accuracy_m], [body.check_out_latitude, body.check_out_longitude, body.check_out_accuracy_m]]) {
        if (lat != null || lon != null || accuracy != null) {
          if (!Number.isFinite(Number(lat)) || Number(lat) < -90 || Number(lat) > 90 ||
              !Number.isFinite(Number(lon)) || Number(lon) < -180 || Number(lon) > 180 ||
              !Number.isFinite(Number(accuracy)) || Number(accuracy) < 0) {
            throw new Error("Invalid GPS coordinates or accuracy.");
          }
        }
      }
      const record = {
        employee_id: employee.id,
        attendance_date: attendanceDate,
        shift_id: shiftId,
        attendance_status: finalAttendanceStatus,
        check_in: checkIn,
        check_out: checkOut,
        break_minutes: breakMinutes,
        worked_minutes: workedMinutes,
        overtime_minutes: overtimeMinutes,
        total_exposures: totalExposures,
        ...(body.check_in_latitude != null ? { check_in_latitude: Number(body.check_in_latitude), check_in_longitude: Number(body.check_in_longitude), check_in_accuracy_m: Number(body.check_in_accuracy_m), check_in_location_captured_at: optionalText(body.check_in_location_captured_at, 40) } : {}),
        ...(body.check_out_latitude != null ? { check_out_latitude: Number(body.check_out_latitude), check_out_longitude: Number(body.check_out_longitude), check_out_accuracy_m: Number(body.check_out_accuracy_m), check_out_location_captured_at: optionalText(body.check_out_location_captured_at, 40) } : {}),
        remarks: optionalText(body.remarks, 500),
        entered_by: authData.user.id,
      };
      let lookup = admin.from("attendance_records").select("id")
        .eq("employee_id", employee.id).eq("attendance_date", attendanceDate);
      lookup = shiftId ? lookup.eq("shift_id", shiftId) : lookup.is("shift_id", null);
      const { data: existing, error: lookupError } = await lookup.maybeSingle();
      if (lookupError) throw lookupError;
      const write = existing
        ? await admin.from("attendance_records").update(record).eq("id", existing.id).select("*").single()
        : await admin.from("attendance_records").insert(record).select("*").single();
      if (write.error) throw write.error;
      return json({ success: true, attendance: write.data });
    }

    if (action === "attendance_approve") {
      const id = requiredText(body.id, "Attendance record ID", 60);
      const { data: existingAttendance, error: existingError } = await admin.from("attendance_records")
        .select("attendance_status,check_out,total_exposures,overtime_minutes").eq("id", id).single();
      if (existingError) throw existingError;
      if (["Present", "Half Day"].includes(existingAttendance.attendance_status) && !existingAttendance.check_out) {
        throw new Error("Attendance cannot be approved before OUT. Complete OUT and enter total exposures first.");
      }
      if (["Present", "Half Day"].includes(existingAttendance.attendance_status) &&
          (!Number.isSafeInteger(Number(existingAttendance.total_exposures)) || Number(existingAttendance.total_exposures) < 0)) {
        throw new Error("A valid total exposure count is required before attendance approval.");
      }
      const requestedMinutes = Math.max(0, Math.floor(Number(body.approved_overtime_minutes) || 0));
      const approvedMinutes = Math.min(requestedMinutes, Math.max(0, Number(existingAttendance.overtime_minutes) || 0));
      const { data, error } = await admin.from("attendance_records").update({
        approved_overtime_minutes: approvedMinutes,
        approved_by: authData.user.id,
        approved_at: new Date().toISOString(),
      }).eq("id", id).select("*").single();
      if (error) throw error;
      return json({ success: true, attendance: data });
    }

    if (action === "incentive_list") {
      const { data, error } = await admin.from("incentive_entries")
        .select("*,employees(employee_code,full_name)")
        .order("incentive_date", { ascending: false }).limit(500);
      if (error) throw error;
      return json({ success: true, incentives: data ?? [] });
    }

    if (action === "incentive_team_list") {
      const { data: teams, error } = await admin.from("incentive_teams")
        .select("id,team_name,employee_ids,is_active,created_at,updated_at")
        .order("team_name");
      if (error) throw error;
      const ids = [...new Set((teams ?? []).flatMap((t: any) => t.employee_ids ?? []))];
      const { data: staff, error: staffError } = ids.length
        ? await admin.from("employees").select("id,employee_code,full_name,is_active").in("id", ids)
        : { data: [], error: null };
      if (staffError) throw staffError;
      const byId = new Map((staff ?? []).map((x: any) => [x.id, x]));
      return json({ success: true, teams: (teams ?? []).map((t: any) => ({
        ...t, members: (t.employee_ids ?? []).map((id: string) => byId.get(id)).filter(Boolean),
      })) });
    }

    if (action === "incentive_team_save") {
      const teamName = requiredText(body.team_name, "Team name", 80);
      const codes = Array.isArray(body.employee_ids) ? body.employee_ids : [];
      if (codes.length < 1 || codes.length > 15 || codes.some((x: unknown) => typeof x !== "string") || new Set(codes).size !== codes.length) {
        throw new Error("Select 1 to 15 different employees for this team.");
      }
      const { data: staff, error: staffError } = await admin.from("employees")
        .select("id,employee_code").in("employee_code", codes).eq("is_active", true);
      if (staffError) throw staffError;
      if ((staff ?? []).length !== codes.length) throw new Error("One or more selected employees are not active.");
      const employeeIds = codes.map((code: string) => staff!.find((x: any) => x.employee_code === code)!.id);
      const id = optionalText(body.id, 60);
      const payload = { team_name: teamName, employee_ids: employeeIds, is_active: body.is_active !== false, updated_at: new Date().toISOString() };
      const write = id
        ? await admin.from("incentive_teams").update(payload).eq("id", id).select("*").single()
        : await admin.from("incentive_teams").insert(payload).select("*").single();
      if (write.error) throw write.error;
      return json({ success: true, team: write.data });
    }

    if (action === "incentive_team_status") {
      const id = requiredText(body.id, "Team ID", 60);
      if (typeof body.is_active !== "boolean") throw new Error("Team status is required.");
      const { data, error } = await admin.from("incentive_teams")
        .update({ is_active: body.is_active, updated_at: new Date().toISOString() })
        .eq("id", id).select("*").single();
      if (error) throw error;
      return json({ success: true, team: data });
    }

    if (action === "incentive_create") {
      const incentiveDate = validDate(body.incentive_date, "Incentive Date", true)!;
      const teamId = requiredText(body.team_id, "Team", 60);
      const { data: team, error: teamError } = await admin.from("incentive_teams")
        .select("id,team_name,employee_ids,is_active").eq("id", teamId).eq("is_active", true).single();
      if (teamError) throw teamError;
      const employeeIds: string[] = team.employee_ids ?? [];
      const teamSize = employeeIds.length;
      if (!Number.isInteger(teamSize) || teamSize < 1 || teamSize > 15) throw new Error("Team must have 1 to 15 active members.");
      const filmQuantity = Number(body.film_quantity);
      if (!Number.isInteger(filmQuantity) || filmQuantity < 1 || filmQuantity > 100000) throw new Error("Film quantity must be a positive whole number.");
      const { data: staff, error: staffError } = await admin.from("employees")
        .select("id,employee_code").in("id", employeeIds).eq("is_active", true);
      if (staffError) throw staffError;
      if ((staff ?? []).length !== teamSize) throw new Error("One or more team members are inactive; update the Team Master.");
      const { data: incentiveRules, error: rulesError } = await admin.from("company_settings")
        .select("incentive_single_threshold,incentive_single_rate,incentive_team_threshold,incentive_team_rate").limit(1).maybeSingle();
      if (rulesError) throw rulesError;
      const threshold = Number(body.threshold_films ?? (teamSize > 1 ? incentiveRules?.incentive_team_threshold ?? 60 : incentiveRules?.incentive_single_threshold ?? 0));
      const rate = Number(body.rate_per_film ?? (teamSize > 1 ? incentiveRules?.incentive_team_rate ?? 7 : incentiveRules?.incentive_single_rate ?? 10));
      if (!Number.isInteger(threshold) || threshold < 0 || threshold > 100000 || !Number.isFinite(rate) || rate < 0 || rate > 100000) throw new Error("Owner-defined threshold and rate must be valid non-negative values.");
      const { data: priorRows, error: priorError } = await admin.from("incentive_entries")
        .select("incentive_batch_id,film_quantity").eq("team_id", teamId).eq("incentive_date", incentiveDate);
      if (priorError) throw priorError;
      const batchTotals = new Map<string, number>();
      for (const row of priorRows ?? []) {
        const key = row.incentive_batch_id ?? "legacy-" + String(row.film_quantity);
        if (!batchTotals.has(key)) batchTotals.set(key, Number(row.film_quantity || 0));
      }
      const priorDailyFilms = [...batchTotals.values()].reduce((sum, n) => sum + n, 0);
      const eligibleFilms = Math.max(0, priorDailyFilms + filmQuantity - threshold) - Math.max(0, priorDailyFilms - threshold);
      const amount = eligibleFilms * rate;
      const job = optionalText(body.job_reference, 120);
      const customer = optionalText(body.customer_site, 160);
      const remarks = [ "Team: " + team.team_name, job ? "Job: " + job : null, customer ? "Customer/Site: " + customer : null ]
        .filter(Boolean).join(" | ");
      const incentiveBatchId = crypto.randomUUID();
      const records = staff!.map((person) => ({
        incentive_batch_id: incentiveBatchId, team_id: teamId, employee_id: person.id,
        incentive_date: incentiveDate, team_size: teamSize, film_quantity: filmQuantity,
        eligible_film_quantity: eligibleFilms, rate_per_film: rate, threshold_films: threshold,
        incentive_amount: amount, approval_status: "Draft", remarks,
      }));
      const { data, error } = await admin.from("incentive_entries").insert(records).select("*,employees(employee_code,full_name)");
      if (error) throw error;
      return json({ success: true, incentives: data ?? [], batch_id: incentiveBatchId, eligible_films: eligibleFilms,
        per_person_amount: amount, team_total: amount * teamSize }, 201);
    }

    if (action === "incentive_approve") {
      const batchId = optionalText(body.batch_id, 60);
      if (batchId) {
        const { data, error } = await admin.rpc("approve_incentive_batch", {
          p_batch_id: batchId,
          p_approved_by: authData.user.id,
        });
        if (error) throw error;
        return json({ success: true, batch: data });
      }
      const id = requiredText(body.id, "Incentive record ID", 60);
      const { data, error } = await admin.from("incentive_entries").update({
        approval_status: "Approved", approved_by: authData.user.id, approved_at: new Date().toISOString(),
      }).eq("id", id).eq("approval_status", "Draft")
        .is("incentive_batch_id", null)
        .select("*,employees(employee_code,full_name)").single();
      if (error) throw error;
      return json({ success: true, incentive: data });
    }


    if (action === "advance_list") {
      const { data, error } = await admin.from("employee_advances")
        .select("*,employees(employee_code,full_name)")
        .order("advance_date", { ascending: false }).limit(500);
      if (error) throw error;
      const { data: recoveries, error: recoveryError } = await admin.from("payroll_advance_recoveries")
        .select("*,employees(employee_code,full_name),employee_advances(advance_date,purpose),payroll_entries(payslip_number,payroll_periods(period_name))")
        .order("recovery_date", { ascending: false }).limit(1000);
      if (recoveryError) throw recoveryError;
      return json({ success: true, advances: data ?? [], recoveries: recoveries ?? [] });
    }

    if (action === "advance_save") {
      const employeeCode = requiredText(body.employee_id, "Employee ID", 30);
      const amount = Number(body.amount);
      if (!Number.isFinite(amount) || amount <= 0 || amount > 100000000) throw new Error("Advance amount must be greater than zero.");
      const advanceDate = validDate(body.advance_date, "Advance Date", true)!;
      const { data: employee, error: employeeError } = await admin.from("employees")
        .select("id").eq("employee_code", employeeCode).eq("is_active", true).maybeSingle();
      if (employeeError) throw employeeError;
      if (!employee) throw new Error("Active employee not found.");
      const { data, error } = await admin.from("employee_advances").insert({
        employee_id: employee.id, advance_date: advanceDate, amount,
        purpose: optionalText(body.purpose, 200), remarks: optionalText(body.remarks, 1000),
        recovered_amount: 0, status: "Open", approved_by: authData.user.id,
      }).select("*,employees(employee_code,full_name)").single();
      if (error) throw error;
      return json({ success: true, advance: data }, 201);
    }


    if (action === "payroll_payment_list") {
      const month = requiredText(body.month, "Payroll month", 7);
      if (!/^\d{4}-\d{2}$/.test(month)) throw new Error("Payroll month must be YYYY-MM.");
      const { data: period, error: periodError } = await admin.from("payroll_periods")
        .select("id,period_name,status").eq("period_name",month).maybeSingle();
      if (periodError) throw periodError;
      if (!period) return json({success:true,period:null,entries:[],payments:[]});
      const { data: entries, error: entriesError } = await admin.from("payroll_entries")
        .select("id,employee_id,net_amount,payment_status,payslip_number,employees(employee_code,full_name)")
        .eq("payroll_period_id",period.id).order("created_at");
      if (entriesError) throw entriesError;
      const ids=(entries??[]).map(x=>x.id);
      let payments=[];
      if(ids.length){
        const {data,error}=await admin.from("payroll_payment_transactions")
          .select("*,payroll_entries(payslip_number,employees(employee_code,full_name))")
          .in("payroll_entry_id",ids).order("payment_date",{ascending:false});
        if(error) throw error;
        payments=data??[];
      }
      const totals=new Map();
      for(const p of payments) totals.set(p.payroll_entry_id,(totals.get(p.payroll_entry_id)||0)+Number(p.amount||0));
      return json({success:true,period,entries:(entries??[]).map(x=>({...x,paid_amount:totals.get(x.id)||0,outstanding_amount:Math.max(0,Number(x.net_amount)- (totals.get(x.id)||0))})),payments});
    }

    if (action === "payroll_payment_save") {
      const entryId=requiredText(body.payroll_entry_id,"Payroll entry",60);
      const amount=Number(body.amount);
      if(!Number.isFinite(amount)||amount<=0) throw new Error("Payment amount must be greater than zero.");
      const paymentDate=validDate(body.payment_date,"Payment Date",true)!;
      const mode=requiredText(body.payment_mode,"Payment mode",30);
      const {data,error}=await admin.rpc("record_payroll_payment",{
        p_payroll_entry_id:entryId,p_payment_date:paymentDate,p_amount:amount,p_payment_mode:mode,
        p_bank_reference:optionalText(body.bank_reference,100),p_bank_name:optionalText(body.bank_name,120),
        p_remarks:optionalText(body.remarks,500),p_owner_id:authData.user.id,
      });
      if(error) throw error;
      return json({success:true,...data},201);
    }

    if (action === "payroll_preview" || action === "payroll_save" || action === "payroll_list" || action === "payroll_approve") {
      const month = requiredText(body.month, "Payroll month", 7);
      if (!/^\d{4}-\d{2}$/.test(month) || Number(month.slice(5, 7)) < 1 || Number(month.slice(5, 7)) > 12) {
        throw new Error("Payroll month must be YYYY-MM.");
      }
      const startDate = month + "-01";
      const endDate = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10);
      const periodName = month;

      if (action === "payroll_list") {
        const { data: period, error: periodError } = await admin.from("payroll_periods")
          .select("*").eq("period_name", periodName).maybeSingle();
        if (periodError) throw periodError;
        if (!period) return json({ success: true, period: null, entries: [] });
        const { data, error } = await admin.from("payroll_entries")
          .select("*,employees(employee_code,full_name),payroll_periods(period_name,status)")
          .eq("payroll_period_id", period.id).order("employee_id");
        if (error) throw error;
        return json({ success: true, period, entries: data ?? [] });
      }

      if (action === "payroll_approve") {
        const { data: period, error: periodError } = await admin.from("payroll_periods")
          .select("*").eq("period_name", periodName).maybeSingle();
        if (periodError) throw periodError;
        if (!period) throw new Error("Payroll period does not exist.");
        if (period.status !== "Draft") throw new Error("Only Draft payroll can be approved.");
        const { count, error: countError } = await admin.from("payroll_entries")
          .select("id", { count: "exact", head: true }).eq("payroll_period_id", period.id);
        if (countError) throw countError;
        if (!count) throw new Error("No payroll entries exist for this month.");
        const { data: payrollRows, error: payrollRowsError } = await admin.from("payroll_entries")
          .select("id,employee_id,employees(employee_code)").eq("payroll_period_id", period.id);
        if (payrollRowsError) throw payrollRowsError;
        const monthKey = period.period_name.replace(/[^0-9-]/g, "");
        const [payYear, payMonth] = monthKey.split("-").map(Number);
        const fyStart = payMonth >= 4 ? payYear : payYear - 1;
        const financialYear = String(fyStart) + "-" + String(fyStart + 1).slice(-2);
        const { data: approvalResult, error: approvalError } = await admin.rpc("apply_payroll_advance_recoveries", {
          p_period_id: period.id, p_owner_id: authData.user.id,
        });
        if (approvalError) throw approvalError;
        const { data, error } = await admin.from("payroll_periods").select("*").eq("id", period.id).single();
        if (error) throw error;
        return json({ success: true, period: data, payslip_count: payrollRows?.length ?? 0,
          advance_recoveries: approvalResult?.allocations ?? [] });
      }

      const employeeCode = requiredText(body.employee_id, "Employee ID", 30);
      const { data: employee, error: employeeError } = await admin.from("employees")
        .select("id,employee_code,full_name,fixed_monthly_salary,basic_salary,monthly_allowance,food_allowance_per_day,is_active")
        .eq("employee_code", employeeCode).eq("is_active", true).maybeSingle();
      if (employeeError) throw employeeError;
      if (!employee) throw new Error("Active employee not found.");

      const payableDays = Number(body.payable_days);
      if (!Number.isFinite(payableDays) || payableDays <= 0 || payableDays > 31) {
        throw new Error("Payable days must be between 1 and 31.");
      }
      const { data: attendance, error: attendanceError } = await admin.from("attendance_records")
        .select("attendance_status,approved_overtime_minutes")
        .eq("employee_id", employee.id).not("approved_by", "is", null)
        .gte("attendance_date", startDate).lte("attendance_date", endDate);
      if (attendanceError) throw attendanceError;
      const paidDays = (attendance ?? []).reduce((sum, row) =>
        sum + (row.attendance_status === "Present" ? 1 : row.attendance_status === "Half Day" ? 0.5 : 0), 0);
      const approvedOtHours = (attendance ?? []).reduce((sum, row) =>
        sum + (Number(row.approved_overtime_minutes) || 0), 0) / 60;
      const { data: incentives, error: incentiveError } = await admin.from("incentive_entries")
        .select("incentive_amount").eq("employee_id", employee.id).eq("approval_status", "Approved")
        .gte("incentive_date", startDate).lte("incentive_date", endDate);
      if (incentiveError) throw incentiveError;
      const approvedIncentive = (incentives ?? []).reduce((sum, row) => sum + Number(row.incentive_amount || 0), 0);

      if (action === "payroll_preview") {
        return json({ success: true, employee: { employee_id: employee.employee_code, employee_name: employee.full_name },
          basic_salary: Number(employee.basic_salary ?? employee.fixed_monthly_salary ?? 0), monthly_allowance: Number(employee.monthly_allowance || 0), food_allowance_per_day: Number(employee.food_allowance_per_day || 0), food_allowance_days: (attendance ?? []).reduce((sum, row) => sum + (["Present", "Half Day"].includes(row.attendance_status) ? 1 : 0), 0), fixed_salary: Number(employee.basic_salary ?? employee.fixed_monthly_salary ?? 0) + Number(employee.monthly_allowance || 0), paid_days: paidDays,
          approved_overtime_hours: approvedOtHours, approved_incentive: approvedIncentive,
          attendance_records: (attendance ?? []).length });
      }

      const basicSalary = Number(body.basic_salary ?? employee.basic_salary ?? employee.fixed_monthly_salary ?? 0);\n      const monthlyAllowance = Number(body.monthly_allowance ?? employee.monthly_allowance ?? 0);\n      const foodAllowanceRate = Number(body.food_allowance_rate ?? employee.food_allowance_per_day ?? 0);\n      const foodAllowanceDays = (attendance ?? []).reduce((sum, row) => sum + (["Present", "Half Day"].includes(row.attendance_status) ? 1 : 0), 0);\n      const foodAllowanceAmount = foodAllowanceDays * foodAllowanceRate;\n      const fixedSalary = basicSalary + monthlyAllowance;
      const overtimeRate = Number(body.overtime_rate ?? 0);
      const advanceRecovery = Number(body.advance_recovery ?? 0);
      const pf = Number(body.pf_deduction ?? 0), esi = Number(body.esi_deduction ?? 0);
      const pt = Number(body.professional_tax ?? 0), tds = Number(body.tds_deduction ?? 0);
      const other = Number(body.other_deductions ?? 0);
      for (const [label, value] of [["Basic salary", basicSalary], ["Monthly allowance", monthlyAllowance], ["Food allowance rate", foodAllowanceRate], ["OT rate", overtimeRate],
        ["Advance recovery", advanceRecovery], ["PF", pf], ["ESI", esi], ["Professional tax", pt],
        ["TDS", tds], ["Other deductions", other]]) {
        if (!Number.isFinite(value) || value < 0 || value > 100000000) throw new Error(label + " must be a valid non-negative amount.");
      }
      if (paidDays > payableDays) throw new Error("Attendance paid days exceed payable days. Please correct the attendance register.");
      const earnedSalary = fixedSalary * paidDays / payableDays;
      const overtimeAmount = approvedOtHours * overtimeRate;
      const grossAmount = earnedSalary + foodAllowanceAmount + overtimeAmount + approvedIncentive;
      const deductions = advanceRecovery + pf + esi + pt + tds + other;
      const netAmount = grossAmount - deductions;
      if (netAmount < 0) throw new Error("Total deductions cannot exceed gross earnings.");
      const { data: existingPeriod, error: existingPeriodError } = await admin.from("payroll_periods")
        .select("*").eq("period_name", periodName).maybeSingle();
      if (existingPeriodError) throw existingPeriodError;
      if (existingPeriod && existingPeriod.status !== "Draft") {
        throw new Error("This payroll period is already approved and cannot be changed.");
      }
      const periodWrite = existingPeriod
        ? await admin.from("payroll_periods").update({ start_date: startDate, end_date: endDate })
            .eq("id", existingPeriod.id).select("*").single()
        : await admin.from("payroll_periods").insert({
            period_name: periodName, start_date: startDate, end_date: endDate, status: "Draft",
          }).select("*").single();
      if (periodWrite.error) throw periodWrite.error;
      const period = periodWrite.data;
      const { data: saved, error: saveError } = await admin.from("payroll_entries").upsert({
        payroll_period_id: period.id, employee_id: employee.id, fixed_salary: fixedSalary, basic_salary: basicSalary, monthly_allowance: monthlyAllowance, food_allowance_rate: foodAllowanceRate, food_allowance_days: foodAllowanceDays, food_allowance_amount: foodAllowanceAmount,
        payable_days: payableDays, paid_days: paidDays, overtime_hours: approvedOtHours,
        overtime_rate: overtimeRate, incentive_amount: approvedIncentive, advance_recovery: advanceRecovery,
        pf_deduction: pf, esi_deduction: esi, professional_tax: pt, tds_deduction: tds,
        other_deductions: other, gross_amount: grossAmount, net_amount: netAmount,
        payment_status: "Pending", remarks: optionalText(body.remarks, 500),
      }, { onConflict: "payroll_period_id,employee_id" })
        .select("*,employees(employee_code,full_name)").single();
      if (saveError) throw saveError;
      return json({ success: true, period, entry: saved, calculation: {
        earned_salary: earnedSalary, overtime_amount: overtimeAmount, incentive_amount: approvedIncentive,
        gross_amount: grossAmount, total_deductions: deductions, net_amount: netAmount,
      } }, 201);
    }

    if (action === "invoice_issue") {
      const invoiceId = requiredText(body.invoice_id, "Invoice ID", 60);
      const { data: invoice, error: invoiceError } = await admin.from("invoice_documents")
        .select("id,document_type,status,document_number").eq("id", invoiceId).maybeSingle();
      if (invoiceError) throw invoiceError;
      if (!invoice) throw new Error("Invoice not found.");
      if (invoice.document_type !== "Tax Invoice") throw new Error("Only Tax Invoices can be issued.");
      if (invoice.status !== "Draft") throw new Error("Only Draft Tax Invoices can be issued.");
      const { data, error } = await admin.from("invoice_documents").update({
        status: "Issued", updated_at: new Date().toISOString(),
      }).eq("id", invoiceId).eq("status", "Draft").select("*").maybeSingle();
      if (error) throw error;
      if (!data) throw new Error("Invoice status changed. Refresh the register and try again.");
      return json({ success: true, invoice: data });
    }

    if (action === "customer_payment_save") {
      const invoiceId = requiredText(body.invoice_id, "Invoice ID", 60);
      const amount = Number(body.amount);
      if (!Number.isFinite(amount) || amount <= 0 || amount > 1000000000) {
        throw new Error("Receipt amount must be a valid positive amount.");
      }
      const paymentDate = validDate(body.payment_date, "Payment Date", true)!;
      const paymentMode = requiredText(body.payment_mode, "Payment mode", 30);
      const allowedModes = ["Bank Transfer", "NEFT", "RTGS", "UPI", "Cheque", "Cash", "Other"];
      if (!allowedModes.includes(paymentMode)) throw new Error("Invalid payment mode.");
      const receiptNumber = "PNS/RCPT/" + paymentDate.slice(0, 7).replace("-", "") + "/" +
        crypto.randomUUID().slice(0, 8).toUpperCase();
      const { data, error } = await admin.rpc("record_customer_payment", {
        p_invoice_id: invoiceId,
        p_receipt_number: receiptNumber,
        p_payment_date: paymentDate,
        p_payment_mode: paymentMode,
        p_amount: amount,
        p_reference_number: optionalText(body.reference_number, 100),
        p_notes: optionalText(body.notes, 1000),
        p_entered_by: authData.user.id,
      });
      if (error) throw error;
      return json({ success: true, allocation: data }, 201);
    }

    if (action === "customer_ledger") {
      const [customersRes, invoicesRes, receiptsRes, costsRes] = await Promise.all([
        admin.from("customers").select("id,customer_code,customer_name,gstin,state,is_active").order("customer_name"),
        admin.from("invoice_documents")
          .select("id,document_type,document_number,document_date,due_date,subtotal,cgst_amount,sgst_amount,igst_amount,tds_amount,total_amount,received_amount,balance_amount,status,customers(id,customer_name,customer_code)")
          .order("document_date", { ascending: false }).limit(3000),
        admin.from("customer_payment_receipts")
          .select("id,receipt_number,invoice_id,payment_date,payment_mode,amount,reference_number,notes,created_at")
          .order("payment_date", { ascending: false }).limit(3000),
        admin.from("rt_job_cost_entries")
          .select("amount,entry_type,rt_jobs(customers(id))").limit(5000),
      ]);
      for (const result of [customersRes, invoicesRes, receiptsRes, costsRes]) {
        if (result.error) throw result.error;
      }
      const invoices = invoicesRes.data ?? [];
      const receipts = receiptsRes.data ?? [];
      const costByCustomer = new Map<string, number>();
      for (const row of costsRes.data ?? []) {
        const job = Array.isArray(row.rt_jobs) ? row.rt_jobs[0] : row.rt_jobs;
        const customer = Array.isArray(job?.customers) ? job.customers[0] : job?.customers;
        if (customer?.id && row.entry_type === "Cost") {
          costByCustomer.set(customer.id, (costByCustomer.get(customer.id) ?? 0) + Number(row.amount ?? 0));
        }
      }
      const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
      const customers = (customersRes.data ?? []).map((customer) => {
        const ownInvoices = invoices.filter((x) => {
          const c = Array.isArray(x.customers) ? x.customers[0] : x.customers;
          return c?.id === customer.id;
        });
        const outstandingInvoices = ownInvoices.filter((x) =>
          ["Issued", "Partially Paid"].includes(x.status) && Number(x.balance_amount) > 0);
        const aging = { current: 0, days_1_30: 0, days_31_60: 0, days_61_90: 0, over_90: 0 };
        for (const invoice of outstandingInvoices) {
          const due = invoice.due_date || invoice.document_date;
          const days = Math.max(0, Math.floor((Date.parse(today + "T00:00:00Z") - Date.parse(due + "T00:00:00Z")) / 86400000));
          const key = days === 0 ? "current" : days <= 30 ? "days_1_30" :
            days <= 60 ? "days_31_60" : days <= 90 ? "days_61_90" : "over_90";
          aging[key] += Number(invoice.balance_amount || 0);
        }
        const invoiced = ownInvoices.filter(x => x.document_type === "Tax Invoice" && x.status !== "Draft");
        const invoicedAmount = invoiced.reduce((n,x)=>n+Number(x.total_amount||0),0);
        const receivedAmount = invoiced.reduce((n,x)=>n+Number(x.received_amount||0),0);
        const outstandingAmount = outstandingInvoices.reduce((n,x)=>n+Number(x.balance_amount||0),0);
        const jobCostTotal = costByCustomer.get(customer.id) ?? 0;
        return { ...customer, invoice_count: invoiced.length, invoiced_amount: invoicedAmount,
          received_amount: receivedAmount, outstanding_amount: outstandingAmount, aging,
          job_cost_total: jobCostTotal, estimated_customer_contribution: invoicedAmount - jobCostTotal };
      });
      return json({ success: true, customers, invoices, receipts });
    }

    if (action === "invoice_list") {
      const { data, error } = await admin.from("invoice_documents")
        .select("*,customers(customer_code,customer_name,gstin),invoice_items(*)")
        .order("document_date", { ascending: false }).limit(500);
      if (error) throw error;
      return json({ success: true, invoices: data ?? [] });
    }

    if (action === "invoice_next_number") {
      const docType = requiredText(body.document_type, "Document type", 40);
      const typeMap: Record<string, string> = {
        "Quotation": "QUOTATION", "Proforma Invoice": "PROFORMA_INVOICE",
        "Tax Invoice": "TAX_INVOICE", "Credit Note": "CREDIT_NOTE",
      };
      const sequenceType = typeMap[docType];
      if (!sequenceType) throw new Error("Invalid document type.");
      const docDate = validDate(requiredText(body.document_date, "Document date", 10), "Document Date", true)!;
      const parsed = new Date(docDate + "T00:00:00Z");
      const year = parsed.getUTCMonth() >= 3 ? parsed.getUTCFullYear() : parsed.getUTCFullYear() - 1;
      const { data, error } = await admin.rpc("erp_next_document_number", { p_document_type: sequenceType, p_year: year });
      if (error) throw error;
      return json({ success: true, document_number: data });
    }

    if (action === "rt_dropdown_list") {
      const { data, error } = await admin.from("rt_report_dropdown_options")
        .select("id,field_key,option_value,is_active").order("field_key").order("option_value");
      if (error) throw error;
      return json({ success: true, options: data ?? [] });
    }

    if (action === "rt_dropdown_save") {
      const fieldKey = requiredText(body.field_key, "Field key", 60);
      if (!/^[a-z][a-z0-9_]{1,59}$/.test(fieldKey)) throw new Error("Invalid dropdown field key.");
      const optionValue = requiredText(body.option_value, "Dropdown value", 160).trim();
      const { data, error } = await admin.from("rt_report_dropdown_options")
        .upsert({ field_key: fieldKey, option_value: optionValue, is_active: true },
          { onConflict: "field_key,option_value" })
        .select("id,field_key,option_value,is_active").single();
      if (error) throw error;
      return json({ success: true, option: data });
    }

    if (action === "rt_dropdown_status") {
      const id = requiredText(body.id, "Dropdown option ID", 80);
      if (typeof body.is_active !== "boolean") throw new Error("Dropdown status is required.");
      const { data, error } = await admin.from("rt_report_dropdown_options")
        .update({ is_active: body.is_active }).eq("id", id)
        .select("id,field_key,option_value,is_active").single();
      if (error) throw error;
      return json({ success: true, option: data });
    }

    if (action === "rt_report_next_number") {
      const reportDate = validDate(requiredText(body.report_date, "Report date", 10), "Report Date", true)!;
      const parsed = new Date(reportDate + "T00:00:00Z");
      const year = parsed.getUTCMonth() >= 3 ? parsed.getUTCFullYear() : parsed.getUTCFullYear() - 1;
      const { data, error } = await admin.rpc("erp_next_document_number", { p_document_type: "RT_REPORT", p_year: year });
      if (error) throw error;
      return json({ success: true, report_number: data });
    }

    if (action === "invoice_save") {
      const docType = requiredText(body.document_type, "Document type", 40);
      if (!["Quotation", "Proforma Invoice", "Tax Invoice", "Credit Note"].includes(docType)) {
        throw new Error("Invalid document type.");
      }
      const docDate = validDate(requiredText(body.document_date, "Document date", 10), "Document Date", true)!;
      let docNumber = optionalText(body.document_number, 60);
      if (!docNumber) {
        const parsed = new Date(docDate + "T00:00:00Z");
        const year = parsed.getUTCMonth() >= 3 ? parsed.getUTCFullYear() : parsed.getUTCFullYear() - 1;
        const typeMap: Record<string, string> = {
          "Quotation": "QUOTATION", "Proforma Invoice": "PROFORMA_INVOICE",
          "Tax Invoice": "TAX_INVOICE", "Credit Note": "CREDIT_NOTE",
        };
        const { data, error } = await admin.rpc("erp_next_document_number", { p_document_type: typeMap[docType], p_year: year });
        if (error) throw error;
        docNumber = requiredText(data, "Generated document number", 60);
      }
      const customerName = requiredText(body.customer_name, "Customer name", 160);
      const gstin = optionalText(body.gstin, 15)?.toUpperCase() ?? null;
      if (gstin && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin)) {
        throw new Error("Invalid GSTIN format.");
      }
      const place = requiredText(body.place_of_supply, "Place of supply", 80);
      const items = Array.isArray(body.items) ? body.items : [];
      if (!items.length || items.length > 100) throw new Error("Add between 1 and 100 invoice items.");
      const cleanItems = items.map((item: any) => {
        const description = requiredText(item.description, "Item description", 240);
        const quantity = Number(item.quantity), rate = Number(item.rate), gstRate = Number(item.gst_rate);
        if (!Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(rate) || rate < 0 ||
            !Number.isFinite(gstRate) || gstRate < 0 || gstRate > 100) throw new Error("Invalid item quantity, rate or GST rate.");
        const taxable = Math.round(quantity * rate * 100) / 100;
        return { description, hsn_sac: optionalText(item.hsn_sac, 20), quantity, unit: optionalText(item.unit, 20),
          rate, taxable_amount: taxable, gst_rate: gstRate, line_total: Math.round(taxable * (1 + gstRate / 100) * 100) / 100 };
      });
      const subtotal = cleanItems.reduce((sum: number, item: any) => sum + item.taxable_amount, 0);
      const totalTax = cleanItems.reduce((sum: number, item: any) =>
        sum + item.taxable_amount * item.gst_rate / 100, 0);
      const { data: company, error: companyError } = await admin.from("company_settings")
        .select("state").limit(1).maybeSingle();
      if (companyError) throw companyError;
      const normalizeState = (value: string) => value
        .trim().toLowerCase()
        .replace(/^\\d{1,2}\\s*[-:]\\s*/, "")
        .replace(/[^a-z]/g, "");
      if (!company?.state?.trim()) throw new Error("Set the company State in Settings before saving an invoice.");
      const normalizedPlace = normalizeState(place);
      const normalizedCompanyState = normalizeState(company.state);
      if (!normalizedPlace || !normalizedCompanyState) throw new Error("Valid Place of Supply and Company State are required.");
      const intraState = normalizedPlace === normalizedCompanyState;
      const cgst = intraState ? totalTax / 2 : 0;
      const sgst = intraState ? totalTax / 2 : 0;
      const igst = intraState ? 0 : totalTax;
      const total = Math.round((subtotal + totalTax) * 100) / 100;
      const tdsRate = Number(body.tds_rate ?? 0);
      if (!Number.isFinite(tdsRate) || tdsRate < 0 || tdsRate > 100) throw new Error("Invalid TDS rate.");
      const tdsBase = body.tds_base === "total" ? total : subtotal;
      const tdsAmount = Math.round(tdsBase * tdsRate) / 100;
      const received = Number(body.received_amount ?? 0);
      if (!Number.isFinite(received) || received < 0 || received > total) throw new Error("Invalid received amount.");
      if (tdsAmount + received > total) throw new Error("TDS and received amount cannot exceed invoice total.");
      const balance = Math.round((total - tdsAmount - received) * 100) / 100;
      let customerQuery = admin.from("customers").select("id,customer_code,customer_name,gstin");
      if (gstin) customerQuery = customerQuery.eq("gstin", gstin);
      else customerQuery = customerQuery.ilike("customer_name", customerName);
      const { data: matched, error: customerLookupError } = await customerQuery.limit(1).maybeSingle();
      if (customerLookupError) throw customerLookupError;
      let customer = matched;
      if (!customer) {
        const { data: created, error: customerCreateError } = await admin.from("customers").insert({
          customer_code: "AUTO-" + crypto.randomUUID().slice(0, 8).toUpperCase(),
          customer_name: customerName, gstin, state: place,
        }).select("id,customer_code,customer_name,gstin").single();
        if (customerCreateError) throw customerCreateError;
        customer = created;
      }
      const { data: doc, error: docError } = await admin.from("invoice_documents").insert({
        document_type: docType, document_number: docNumber, document_date: docDate,
        due_date: optionalText(body.due_date, 10), customer_id: customer.id,
        place_of_supply: place, subtotal: Math.round(subtotal * 100) / 100,
        cgst_amount: Math.round(cgst * 100) / 100, sgst_amount: Math.round(sgst * 100) / 100,
        igst_amount: Math.round(igst * 100) / 100, tds_rate: tdsRate, tds_amount: tdsAmount,
        total_amount: total, received_amount: received, balance_amount: balance, status: "Draft",
        notes: optionalText(body.notes, 1000),
      }).select("*").single();
      if (docError) throw docError;
      const { data: savedItems, error: itemsError } = await admin.from("invoice_items")
        .insert(cleanItems.map((item: any) => ({ ...item, invoice_id: doc.id }))).select("*");
      if (itemsError) {
        await admin.from("invoice_documents").delete().eq("id", doc.id);
        throw itemsError;
      }
      return json({ success: true, invoice: doc, customer, items: savedItems,
        tax_split: { cgst: doc.cgst_amount, sgst: doc.sgst_amount, igst: doc.igst_amount } }, 201);
    }

    const resolveCustomerSite = async (customerName: string, siteName?: string | null, siteAddress?: string | null) => {
      let { data: customer, error: customerError } = await admin.from("customers")
        .select("id,customer_name").ilike("customer_name", customerName).limit(1).maybeSingle();
      if (customerError) throw customerError;
      if (!customer) {
        const { data, error } = await admin.from("customers").insert({
          customer_code: "AUTO-" + crypto.randomUUID().slice(0, 8).toUpperCase(),
          customer_name: customerName,
        }).select("id,customer_name").single();
        if (error) throw error;
        customer = data;
      }
      let site = null;
      if (siteName) {
        const { data, error } = await admin.from("customer_sites").select("id,site_name")
          .eq("customer_id", customer.id).ilike("site_name", siteName).limit(1).maybeSingle();
        if (error) throw error;
        site = data;
        if (!site) {
          const { data: created, error: createError } = await admin.from("customer_sites").insert({
            customer_id: customer.id, site_name: siteName, address: siteAddress,
          }).select("id,site_name").single();
          if (createError) throw createError;
          site = created;
        }
      }
      return { customer, site };
    };

    if (action === "invoice_issue") {
      const invoiceId = requiredText(body.invoice_id, "Invoice ID", 80);
      const { data: invoice, error: invoiceError } = await admin.from("invoice_documents")
        .select("id,document_type,status,document_number").eq("id", invoiceId).maybeSingle();
      if (invoiceError) throw invoiceError;
      if (!invoice) throw new Error("Invoice not found.");
      if (invoice.document_type !== "Tax Invoice") throw new Error("Only Tax Invoices can be issued.");
      if (invoice.status !== "Draft") throw new Error("Only Draft Tax Invoices can be issued.");
      const { data, error } = await admin.from("invoice_documents")
        .update({ status: "Issued", updated_at: new Date().toISOString() })
        .eq("id", invoiceId).eq("status", "Draft").select("*").single();
      if (error) throw error;
      return json({ success: true, invoice: data });
    }

    if (action === "customer_ledger") {
      const [customersRes, invoicesRes, receiptsRes] = await Promise.all([
        admin.from("customers").select("id,customer_code,customer_name,state").eq("is_active", true).order("customer_name"),
        admin.from("invoice_documents").select("*,customers(id,customer_code,customer_name)").eq("document_type", "Tax Invoice").order("document_date", { ascending: false }).limit(3000),
        admin.from("customer_payment_receipts").select("*,invoice_documents(document_number,customer_id,customers(customer_name))").order("payment_date", { ascending: false }).limit(3000)
      ]);
      for (const result of [customersRes, invoicesRes, receiptsRes]) if (result.error) throw result.error;
      const today = new Date();
      const invoices = invoicesRes.data ?? [];
      const customers = (customersRes.data ?? []).map((customer: any) => {
        const own = invoices.filter((x: any) => x.customer_id === customer.id && ["Issued", "Partially Paid", "Paid"].includes(x.status));
        const outstanding = own.filter((x: any) => Number(x.balance_amount) > 0);
        const aging = { current: 0, days_1_30: 0, days_31_60: 0, days_61_90: 0, over_90: 0 };
        for (const inv of outstanding) {
          const dueDate = new Date((inv.due_date || inv.document_date) + "T00:00:00Z");
          const age = Math.max(0, Math.floor((Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()) - dueDate.getTime()) / 86400000));
          const key = age <= 0 ? "current" : age <= 30 ? "days_1_30" : age <= 60 ? "days_31_60" : age <= 90 ? "days_61_90" : "over_90";
          aging[key] += Number(inv.balance_amount || 0);
        }
        const invoiced = own.reduce((n: number, x: any) => n + Number(x.total_amount || 0), 0);
        const received = own.reduce((n: number, x: any) => n + Number(x.received_amount || 0), 0);
        const due = own.reduce((n: number, x: any) => n + Number(x.balance_amount || 0), 0);
        return { ...customer, invoice_count: own.length, invoiced_amount: invoiced, received_amount: received,
          outstanding_amount: due, aging, job_cost_total: 0, estimated_customer_contribution: invoiced };
      });
      return json({ success: true, customers, invoices, receipts: receiptsRes.data ?? [] });
    }

    if (action === "customer_payment_save") {
      const invoiceId = requiredText(body.invoice_id, "Invoice ID", 80);
      const paymentDate = requiredText(body.payment_date, "Payment date", 10);
      const mode = requiredText(body.payment_mode, "Payment mode", 40);
      const amount = Number(body.amount);
      if (!Number.isFinite(amount) || amount <= 0) throw new Error("Receipt amount must be greater than zero.");
      const receiptNumber = "PNS/RCPT/" + paymentDate.slice(0, 4) + "/" + crypto.randomUUID().slice(0, 8).toUpperCase();
      const { data, error } = await admin.rpc("record_customer_payment", {
        p_invoice_id: invoiceId, p_receipt_number: receiptNumber, p_payment_date: paymentDate,
        p_payment_mode: mode, p_amount: amount,
        p_reference_number: optionalText(body.reference_number, 100),
        p_notes: optionalText(body.notes, 1000), p_entered_by: authData.user.id
      });
      if (error) throw error;
      return json({ success: true, allocation: data });
    }

    if (action === "customer_list") {
      const { data, error } = await admin.from("customers")
        .select("*,customer_sites(*)").order("customer_name").limit(1000);
      if (error) throw error;
      return json({ success: true, customers: data ?? [] });
    }

    if (action === "customer_save") {
      const id = optionalText(body.id, 80);
      const customer_code = requiredText(body.customer_code, "Customer code", 40);
      const customer_name = requiredText(body.customer_name, "Customer name", 160);
      const gstin = optionalText(body.gstin, 15)?.toUpperCase() ?? null;
      const pan = optionalText(body.pan, 10)?.toUpperCase() ?? null;
      if (gstin && !/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin)) throw new Error("Invalid GSTIN format.");
      if (pan && !/^[A-Z]{5}\d{4}[A-Z]$/.test(pan)) throw new Error("Invalid PAN format.");
      const credit_days = Number(body.credit_days ?? 30);
      if (!Number.isInteger(credit_days) || credit_days < 0 || credit_days > 365) throw new Error("Credit days must be between 0 and 365.");
      const payload = {
        customer_code, customer_name, gstin, pan,
        contact_person: optionalText(body.contact_person, 120),
        mobile: optionalText(body.mobile, 20),
        email: optionalText(body.email, 160),
        state: optionalText(body.state, 80),
        billing_address: optionalText(body.billing_address, 1000),
        credit_days, notes: optionalText(body.notes, 2000),
        is_active: body.is_active !== false,
        updated_at: new Date().toISOString(),
      };
      let query;
      if (id) query = admin.from("customers").update(payload).eq("id", id);
      else query = admin.from("customers").insert(payload);
      const { data, error } = await query.select("*").single();
      if (error) throw error;
      return json({ success: true, customer: data }, id ? 200 : 201);
    }

    if (action === "customer_site_save") {
      const id = optionalText(body.id, 80);
      const customer_id = requiredText(body.customer_id, "Customer", 80);
      const site_name = requiredText(body.site_name, "Site name", 160);
      const payload = {
        customer_id, site_code: optionalText(body.site_code, 40),
        site_name, contact_person: optionalText(body.contact_person, 120),
        mobile: optionalText(body.mobile, 20), address: optionalText(body.address, 1000),
        notes: optionalText(body.notes, 2000), is_active: body.is_active !== false,
        updated_at: new Date().toISOString(),
      };
      let query;
      if (id) query = admin.from("customer_sites").update(payload).eq("id", id);
      else query = admin.from("customer_sites").insert(payload);
      const { data, error } = await query.select("*").single();
      if (error) throw error;
      return json({ success: true, site: data }, id ? 200 : 201);
    }

    if (action === "customer_status") {
      const id = requiredText(body.id, "Customer ID", 80);
      if (typeof body.is_active !== "boolean") throw new Error("Customer status is required.");
      const { data, error } = await admin.from("customers").update({
        is_active: body.is_active, updated_at: new Date().toISOString(),
      }).eq("id", id).select("id,customer_code,customer_name,is_active").single();
      if (error) throw error;
      return json({ success: true, customer: data });
    }

    if (action === "customer_site_status") {
      const id = requiredText(body.id, "Site ID", 80);
      if (typeof body.is_active !== "boolean") throw new Error("Site status is required.");
      const { data, error } = await admin.from("customer_sites").update({
        is_active: body.is_active, updated_at: new Date().toISOString(),
      }).eq("id", id).select("id,site_name,is_active").single();
      if (error) throw error;
      return json({ success: true, site: data });
    }

    if (action === "rt_job_next_number") {
      const plannedDate = validDate(body.planned_date, "Planned Date", true)!;
      const year = Number(plannedDate.slice(0, 4));
      const { data, error } = await admin.rpc("erp_next_document_number", {
        p_document_type: "RT_JOB", p_year: year,
      });
      if (error) throw error;
      return json({ success: true, job_number: data });
    }

    if (action === "work_program_list") {
      const [{ data: programs, error: programError }, { data: stock, error: stockError }, { data: movements, error: movementError }] = await Promise.all([
        admin.from("work_programs").select("*,work_program_operators(employee_id,employees(employee_code,full_name)),work_program_film_lines(id,customer_id,film_size,plant_quantity,planned_quantity,exposed_quantity,customers(customer_name))").order("program_date", { ascending: false }).limit(300),
        admin.from("film_stock_items").select("*").eq("is_active", true).order("film_size"),
        admin.from("film_stock_movements").select("film_stock_item_id,movement_type,quantity_sheets,quantity_area_sq_in").limit(5000),
      ]);
      if (programError) throw programError;
      if (stockError) throw stockError;
      if (movementError) throw movementError;
      const filmStock = (stock ?? []).map((item: any) => {
        const balance = Number(item.opening_area_sq_in ?? 0) + (movements ?? []).filter((m: any) => m.film_stock_item_id === item.id)
          .reduce((sum: number, m: any) => sum + (["Receipt","Adjustment In"].includes(m.movement_type) ? Number(m.quantity_area_sq_in ?? 0) : -Number(m.quantity_area_sq_in ?? 0)), 0);
        return { ...item, available_area_sq_in: balance, available_raw_sheets: Math.floor(balance / 180) };
      });
      return json({ success: true, programs: programs ?? [], film_stock: filmStock });
    }

    if (action === "film_stock_item_save") {
      const filmSize = '12" x 15"';
      const openingSheets = Number(body.opening_sheets ?? 0);
      if (!Number.isInteger(openingSheets) || openingSheets < 0) throw new Error("Raw Film sheet quantity must be a non-negative whole number.");
      const { data: existing, error: existingError } = await admin.from("film_stock_items").select("id,film_size").eq("is_active", true);
      if (existingError) throw existingError;
      if ((existing ?? []).some((x: any) => x.film_size.toLowerCase().replace(/[^0-9x]/g, "") === "12x15")) throw new Error("Raw Film Stock 12 x 15 already exists. Use Add Raw Film Receipt.");
      const { data, error } = await admin.from("film_stock_items").insert({
        film_size: filmSize, sheets_per_packet: 1, opening_sheets: 0, reorder_sheets: 0,
        opening_area_sq_in: openingSheets * 180, reorder_area_sq_in: 0, is_active: true, notes: optionalText(body.notes, 500),
      }).select("*").single();
      if (error) throw error;
      return json({ success: true, item: data });
    }

    if (action === "film_stock_receipt") {
      const filmSize = '12" x 15"';
      const sheets = Number(body.sheets ?? body.packets);
      if (!Number.isInteger(sheets) || sheets < 1) throw new Error("Enter Raw Film 12 x 15 sheet quantity as a positive whole number.");
      const { data: item, error: itemError } = await admin.from("film_stock_items").select("id,film_size").eq("is_active", true);
      if (itemError) throw itemError;
      const rawItem = (item ?? []).find((x: any) => x.film_size.toLowerCase().replace(/[^0-9x]/g, "") === "12x15");
      if (!rawItem) throw new Error('Create Raw Film Stock 12" x 15" before receipt.');
      const { data, error } = await admin.from("film_stock_movements").insert({
        film_stock_item_id: rawItem.id, movement_type: "Receipt", quantity_sheets: sheets, quantity_area_sq_in: sheets * 180,
        movement_date: validDate(body.movement_date, "Receipt Date", true), remarks: optionalText(body.remarks, 500), created_by: authData.user.id,
      }).select("*").single();
      if (error) throw error;
      return json({ success: true, movement: data }, 201);
    }

    if (action === "work_program_save") {
      const programDate = validDate(body.program_date, "Program Date", true)!;
      const activity = requiredText(body.activity, "Activity", 160);
      const sourceActivityCi = Number(body.source_activity_ci);
      if (!Number.isFinite(sourceActivityCi) || sourceActivityCi <= 0 || sourceActivityCi > 1000) {
        throw new Error("Source Activity (Ci) must be greater than 0 and not exceed 1000 Ci.");
      }
      const equipmentSerial = requiredText(body.equipment_serial_number, "Equipment Serial Number", 100);
      const operatorMode = body.operator_mode === "Single" ? "Single" : body.operator_mode === "Team" ? "Team" : null;
      if (!operatorMode) throw new Error("Select Single Operator or Team.");
      const operatorCodes = Array.isArray(body.operators) ? [...new Set(body.operators.map((v: unknown) => requiredText(v, "Operator", 30)))] : [];
      if ((operatorMode === "Single" && operatorCodes.length !== 1) || (operatorMode === "Team" && operatorCodes.length < 2)) throw new Error("Operator count does not match Single / Team selection.");
      const { data: operators, error: operatorError } = await admin.from("employees").select("id,employee_code").in("employee_code", operatorCodes).eq("is_active", true);
      if (operatorError) throw operatorError;
      if ((operators ?? []).length !== operatorCodes.length) throw new Error("Selected operator not found or inactive.");
      const lines = Array.isArray(body.lines) ? body.lines : [];
      if (!lines.length || lines.length > 100) throw new Error("Add at least one company and film-size line.");
      const cleanLines = [];
      for (const line of lines) {
        const customerName = requiredText(line.customer_name, "Company name", 160);
        const filmSize = requiredText(line.film_size, "Film size", 40);
        const plantQty = Number(line.plant_quantity);
        if (!Number.isInteger(plantQty) || plantQty < 1) throw new Error("Plant Quantity (Weld Joints) must be a positive whole number.");
        const plannedQty = Number(line.planned_quantity);
        if (!Number.isInteger(plannedQty) || plannedQty < 1) throw new Error("Planned film quantity must be a positive whole number.");
        const exposedQty = Number(line.exposed_quantity ?? 0);
        if (!Number.isInteger(exposedQty) || exposedQty < 0 || exposedQty > plannedQty) throw new Error("Exposed quantity must be between zero and planned quantity.");
        const { data: customer, error: customerError } = await admin.from("customers").select("id,customer_name").ilike("customer_name", customerName).maybeSingle();
        if (customerError) throw customerError;
        if (!customer) throw new Error("Company not found in Customer Master: " + customerName);
        cleanLines.push({ customer_id: customer.id, film_size: filmSize, plant_quantity: plantQty, planned_quantity: plannedQty, exposed_quantity: exposedQty });
      }
      const duplicateKeys = cleanLines.map((x: any) => x.customer_id + "|" + x.film_size);
      if (new Set(duplicateKeys).size !== duplicateKeys.length) throw new Error("Duplicate Company + Film Size lines. Combine their quantities.");
      let programNumber = optionalText(body.program_number, 60);
      if (!programNumber) {
        const { data: next, error } = await admin.rpc("erp_next_document_number", { p_document_type: "WORK_PROGRAM", p_year: Number(programDate.slice(0,4)) });
        if (error) throw error;
        programNumber = requiredText(next, "Generated Work Program Number", 60);
      }
      const { data: program, error: programError } = await admin.from("work_programs").insert({
        program_number: programNumber, program_date: programDate, activity, source_activity_ci: sourceActivityCi,
        equipment_serial_number: equipmentSerial, operator_mode: operatorMode, status: "Assigned",
        remarks: optionalText(body.remarks, 2000), created_by: authData.user.id,
      }).select("*").single();
      if (programError) throw programError;
      const { error: assignError } = await admin.from("work_program_operators").insert(operators!.map((x: any) => ({ work_program_id: program.id, employee_id: x.id })));
      if (assignError) { await admin.from("work_programs").delete().eq("id", program.id); throw assignError; }
      const { error: linesError } = await admin.from("work_program_film_lines").insert(cleanLines.map((x: any) => ({ ...x, work_program_id: program.id })));
      if (linesError) { await admin.from("work_programs").delete().eq("id", program.id); throw linesError; }
      return json({ success: true, program }, 201);
    }

    if (action === "work_program_exposure_update") {
      const programId = requiredText(body.program_id, "Work Program", 60);
      const entries = Array.isArray(body.lines) ? body.lines : [];
      if (!entries.length) throw new Error("No film exposure quantities received.");
      const { data: program, error: programError } = await admin.from("work_programs").select("id,status").eq("id", programId).maybeSingle();
      if (programError) throw programError;
      if (!program || ["Completed","Cancelled"].includes(program.status)) throw new Error("Work Program is not editable.");
      for (const entry of entries) {
        const lineId = requiredText(entry.id, "Film line ID", 60);
        const exposed = Number(entry.exposed_quantity);
        if (!Number.isInteger(exposed) || exposed < 0) throw new Error("Exposed film quantity must be a whole number.");
        const { data: line, error: lineError } = await admin.from("work_program_film_lines").select("id,planned_quantity").eq("id", lineId).eq("work_program_id", programId).maybeSingle();
        if (lineError) throw lineError;
        if (!line || exposed > Number(line.planned_quantity)) throw new Error("Exposed quantity cannot exceed planned quantity.");
        const { error } = await admin.from("work_program_film_lines").update({ exposed_quantity: exposed, updated_at: new Date().toISOString() }).eq("id", lineId);
        if (error) throw error;
      }
      await admin.from("work_programs").update({ status: "In Progress", updated_at: new Date().toISOString() }).eq("id", programId).eq("status", "Assigned");
      return json({ success: true });
    }

    if (action === "work_program_complete") {
      const programId = requiredText(body.program_id, "Work Program", 60);
      const { data, error } = await admin.rpc("erp_complete_work_program", { p_program_id: programId, p_owner_id: authData.user.id });
      if (error) throw error;
      return json({ success: true, completion: data });
    }

    if (action === "rt_job_list") {
      const { data, error } = await admin.from("rt_jobs")
        .select("*,customers(customer_name),customer_sites(site_name,address),rt_job_team(employee_id,team_role,employees(employee_code,full_name)),rt_film_entries(*)")
        .order("created_at", { ascending: false }).limit(500);
      if (error) throw error;
      return json({ success: true, jobs: data ?? [] });
    }

    if (action === "rt_job_details_update") {
      const jobId = requiredText(body.job_id, "Job ID", 60);
      const plannedDate = validDate(body.planned_date, "Planned Date");
      const customerName = requiredText(body.customer_name, "Customer name", 160);
      const siteName = requiredText(body.site_name, "Site name", 160);
      const { customer, site } = await resolveCustomerSite(customerName, siteName, optionalText(body.site_address, 500));
      const statusMap: Record<string, string> = { "Open": "Draft", "Draft": "Draft", "Scheduled": "Scheduled", "In Progress": "In Progress", "On Hold": "On Hold", "Completed": "Completed", "Cancelled": "Cancelled" };
      const status = statusMap[body.status] ?? "Draft";
      const notes = JSON.stringify({ po_date: optionalText(body.po_date, 10), l_seam_length: optionalText(body.l_seam_length, 80), c_seam_od: optionalText(body.c_seam_od, 80), remarks: optionalText(body.remarks, 2000) });
      const { data, error } = await admin.from("rt_jobs").update({
        customer_id: customer.id, site_id: site?.id ?? null, project_name: siteName,
        po_number: optionalText(body.po_number, 80), drawing_number: optionalText(body.drawing_number, 100),
        applicable_code: optionalText(body.applicable_code, 160), priority: ["Low","Normal","High","Urgent"].includes(body.priority) ? body.priority : "Normal",
        planned_date: plannedDate, shift_name: optionalText(body.shift_name, 30), status,
        vehicle: optionalText(body.vehicle, 40), seam_or_joint_details: optionalText(body.seam_or_joint_details, 500),
        notes, updated_at: new Date().toISOString(),
      }).eq("id", jobId).select("id,job_number,status,planned_date,updated_at").maybeSingle();
      if (error) throw error;
      if (!data) throw new Error("RT Job not found.");
      return json({ success: true, job: data });
    }

    if (action === "rt_job_team_films_update") {
      const jobId = requiredText(body.job_id, "Job ID", 60);
      const teamCodes = Array.isArray(body.team) ? [...new Set(body.team.map((v: unknown) => requiredText(v, "Team employee code", 30)))] : [];
      if (!teamCodes.length || teamCodes.length > 30) throw new Error("Select between 1 and 30 team members.");
      const { data: teamRows, error: teamError } = await admin.from("employees")
        .select("id,employee_code").in("employee_code", teamCodes).eq("is_active", true);
      if (teamError) throw teamError;
      if ((teamRows ?? []).length !== teamCodes.length) throw new Error("One or more team members are inactive or not found.");
      const supervisorCode = optionalText(body.supervisor_employee_code, 30);
      const supervisor = supervisorCode ? teamRows!.find((x: any) => x.employee_code === supervisorCode) : null;
      if (supervisorCode && !supervisor) throw new Error("Supervisor must be selected from the assigned team.");
      const films = Array.isArray(body.films) ? body.films : [];
      if (!films.length || films.length > 200) throw new Error("Add between 1 and 200 film entries.");
      const cleanFilms = films.map((f: any) => {
        const qty = Number(f.quantity), reshoot = Number(f.reshoot_quantity ?? 0);
        if (!Number.isInteger(qty) || qty < 1 || !Number.isInteger(reshoot) || reshoot < 0 || reshoot > qty) throw new Error("Film quantity / reshoot quantity is invalid.");
        return {
          exposure_date: validDate(f.exposure_date, "Film Exposure Date"),
          film_type: optionalText(f.film_type, 30), film_size: optionalText(f.film_size, 30),
          film_quantity: qty, technique: optionalText(f.technique, 30),
          report_reference: optionalText(f.report_reference, 80), reshoot_quantity: reshoot,
          reshoot_reason: optionalText(f.reshoot_reason, 240), remarks: optionalText(f.remarks, 500),
        };
      });
      const { data, error } = await admin.rpc("erp_update_rt_job_team_films", {
        p_job_id: jobId,
        p_team: teamRows!.map((x: any) => ({ employee_id: x.id })),
        p_films: cleanFilms,
        p_supervisor_employee_id: supervisor?.id ?? null,
      });
      if (error) throw error;
      return json({ success: true, update: data });
    }

    if (action === "rt_job_status_update") {
      const jobNumber = requiredText(body.job_number, "Job number", 60);
      const allowed = ["Draft","Scheduled","In Progress","On Hold","Completed","Cancelled"];
      const status = requiredText(body.status, "Status", 30);
      if (!allowed.includes(status)) throw new Error("Invalid RT Job status.");
      const { data, error } = await admin.from("rt_jobs").update({ status, updated_at: new Date().toISOString() })
        .eq("job_number", jobNumber).select("id,job_number,status,updated_at").maybeSingle();
      if (error) throw error;
      if (!data) throw new Error("RT Job not found.");
      return json({ success: true, job: data });
    }

    if (action === "rt_job_save") {
      const plannedDate = validDate(body.planned_date, "Planned Date");
      let jobNumber = optionalText(body.job_number, 60);
      if (!jobNumber) {
        const { data: generatedNumber, error: sequenceError } = await admin.rpc("erp_next_document_number", {
          p_document_type: "RT_JOB", p_year: Number(plannedDate.slice(0, 4)),
        });
        if (sequenceError) throw sequenceError;
        jobNumber = requiredText(generatedNumber, "Generated Job number", 60);
      }
      const customerName = requiredText(body.customer_name, "Customer name", 160);
      const siteName = requiredText(body.site_name, "Site name", 160);
      const teamCodes = Array.isArray(body.team) ? [...new Set(body.team.map((v: unknown) => requiredText(v, "Team employee code", 30)))] : [];
      if (!teamCodes.length || teamCodes.length > 30) throw new Error("Select at least one team member.");
      const films = Array.isArray(body.films) ? body.films : [];
      if (!films.length || films.length > 200) throw new Error("Add between 1 and 200 film entries.");
      const cleanFilms = films.map((f: any) => {
        const qty = Number(f.quantity), reshoot = Number(f.reshoot_quantity ?? 0);
        if (!Number.isInteger(qty) || qty < 1 || !Number.isInteger(reshoot) || reshoot < 0 || reshoot > qty) {
          throw new Error("Film quantity/reshoot quantity is invalid.");
        }
        return {
          exposure_date: validDate(f.exposure_date, "Film Exposure Date"), film_type: optionalText(f.film_type, 30),
          film_size: optionalText(f.film_size, 30), film_quantity: qty, technique: optionalText(f.technique, 30),
          report_reference: optionalText(f.report_reference, 80), reshoot_quantity: reshoot,
          reshoot_reason: optionalText(f.reshoot_reason, 240), remarks: optionalText(f.remarks, 500),
        };
      });
      const { customer, site } = await resolveCustomerSite(customerName, siteName, optionalText(body.site_address, 500));
      const { data: teamRows, error: teamError } = await admin.from("employees")
        .select("id,employee_code,full_name").in("employee_code", teamCodes).eq("is_active", true);
      if (teamError) throw teamError;
      if ((teamRows ?? []).length !== teamCodes.length) throw new Error("One or more selected employees are inactive or not found.");
      const supervisorCode = optionalText(body.supervisor_employee_code, 30);
      const supervisor = supervisorCode ? teamRows?.find((e: any) => e.employee_code === supervisorCode) : null;
      if (supervisorCode && !supervisor) throw new Error("Supervisor must be selected from the assigned team.");
      const statusMap: Record<string, string> = { "Open": "Draft", "Scheduled": "Scheduled", "In Progress": "In Progress", "On Hold": "On Hold", "Completed": "Completed", "Cancelled": "Cancelled" };
      const status = statusMap[body.status] ?? "Draft";
      const notes = JSON.stringify({ po_date: optionalText(body.po_date, 10), l_seam_length: optionalText(body.l_seam_length, 80), c_seam_od: optionalText(body.c_seam_od, 80), remarks: optionalText(body.remarks, 2000) });
      const { data: job, error: jobError } = await admin.from("rt_jobs").insert({
        job_number: jobNumber, customer_id: customer.id, site_id: site?.id ?? null,
        po_number: optionalText(body.po_number, 80), drawing_number: optionalText(body.drawing_number, 100),
        project_name: siteName, applicable_code: optionalText(body.applicable_code, 160),
        code_edition: optionalText(body.code_edition, 60), priority: ["Low","Normal","High","Urgent"].includes(body.priority) ? body.priority : "Normal",
        planned_date: plannedDate, shift_name: optionalText(body.shift_name, 30),
        status, vehicle: optionalText(body.vehicle, 40), supervisor_employee_id: supervisor?.id ?? null,
        seam_or_joint_details: optionalText(body.seam_or_joint_details, 500), notes,
      }).select("*").single();
      if (jobError) throw jobError;
      const { error: teamInsertError } = await admin.from("rt_job_team").insert(teamRows!.map((e: any) => ({
        job_id: job.id, employee_id: e.id, team_role: supervisor?.id === e.id ? "Supervisor" : "Team Member",
      })));
      if (teamInsertError) { await admin.from("rt_jobs").delete().eq("id", job.id); throw teamInsertError; }
      const { data: savedFilms, error: filmError } = await admin.from("rt_film_entries")
        .insert(cleanFilms.map((f: any) => ({ ...f, job_id: job.id }))).select("*");
      if (filmError) { await admin.from("rt_jobs").delete().eq("id", job.id); throw filmError; }
      return json({ success: true, job, films: savedFilms }, 201);
    }

    if (action === "rt_report_list") {
      const { data, error } = await admin.from("rt_reports")
        .select("*,customers(customer_name,billing_address),customer_sites(site_name),rt_report_films(*)")
        .order("report_date", { ascending: false }).limit(500);
      if (error) throw error;
      return json({ success: true, reports: data ?? [] });
    }

    if (action === "rt_report_review_update") {
      const reportId = requiredText(body.report_id, "Report ID", 60);
      const resultMap: Record<string, string> = {
        "Pending Review": "Pending", "Accept": "Accepted", "Reject": "Rejected",
        "Repair / Reshoot": "Review Required", "Not Interpretable": "Review Required",
      };
      const overallResult = resultMap[body.overall_result];
      if (!overallResult) throw new Error("Invalid RT report review result.");
      const qcRemarks = optionalText(body.qc_remarks, 2000);
      const { data, error } = await admin.from("rt_reports").update({
        overall_result: overallResult, qc_remarks: qcRemarks, updated_at: new Date().toISOString(),
      }).eq("id", reportId).select("id,report_number,overall_result,qc_remarks,updated_at").maybeSingle();
      if (error) throw error;
      if (!data) throw new Error("RT Report not found.");
      return json({ success: true, report: data });
    }

    if (action === "rt_report_save") {
      const reportDate = validDate(requiredText(body.report_date, "Report date", 10), "Report Date", true)!;
      const reportType = optionalText(body.report_type, 40) ?? "U-Stamp";
      const { data: customReportTypes, error: customReportTypeError } = await admin.from("rt_report_dropdown_options")
        .select("option_value").eq("field_key", "report_type").eq("is_active", true);
      if (customReportTypeError) throw customReportTypeError;
      const allowedReportTypes = new Set(["EN", "U-Stamp", "IBR", "Non-U Stamp", "N-IBR", ...(customReportTypes ?? []).map((x: any) => x.option_value)]);
      if (!allowedReportTypes.has(reportType)) throw new Error("Invalid report format.");
      let reportNumber = optionalText(body.report_number, 80);
      if (!reportNumber) {
        const parsed = new Date(reportDate + "T00:00:00Z");
        const year = parsed.getUTCMonth() >= 3 ? parsed.getUTCFullYear() : parsed.getUTCFullYear() - 1;
        const { data, error } = await admin.rpc("erp_next_document_number", { p_document_type: "RT_REPORT", p_year: year });
        if (error) throw error;
        reportNumber = requiredText(data, "Generated report number", 80);
      }
      const customerName = requiredText(body.customer_name, "Customer name", 160);
      const siteName = optionalText(body.site_name, 160);
      const jointNumber = requiredText(body.joint_number, "Joint number", 100);
      const interpreter = requiredText(body.interpreter_name, "Interpreter name", 120);
      const thickness = optionalPositiveNumber(body.thickness_mm, "Thickness");
      const outsideDiameter = optionalPositiveNumber(body.outside_diameter_mm, "Outside diameter");
      const sfd = optionalPositiveNumber(body.sfd_mm, "SFD");
      const densityMin = optionalPositiveNumber(body.density_min, "Minimum density");
      const densityMax = optionalPositiveNumber(body.density_max, "Maximum density");
      if (densityMin !== null && densityMax !== null && densityMax < densityMin) throw new Error("Maximum density cannot be less than minimum density.");
      const films = Array.isArray(body.films) ? body.films : [];
      if (!films.length || films.length > 500) throw new Error("Add between 1 and 500 report films.");
      const { customer, site } = await resolveCustomerSite(customerName, siteName);
      let jobId = null;
      const jobNumber = optionalText(body.job_number, 60);
      if (jobNumber) {
        const { data: job, error } = await admin.from("rt_jobs").select("id,customer_id")
          .eq("job_number", jobNumber).maybeSingle();
        if (error) throw error;
        if (!job) throw new Error("Linked RT Job number not found.");
        if (job.customer_id !== customer.id) throw new Error("Report customer does not match linked RT Job.");
        jobId = job.id;
      }
      const resultMap: Record<string, string> = {
        "Pending Review": "Pending", "Accept": "Accepted", "Reject": "Rejected",
        "Repair / Reshoot": "Review Required", "Not Interpretable": "Review Required",
      };
      const qualityMap: Record<string, string> = {
        "Good": "Accepted", "Scratched": "Review", "Fogged": "Rejected", "Damaged": "Rejected",
        "Low Density": "Review", "High Density": "Review", "Other": "Review",
      };
      const cleanFilms = films.map((f: any) => ({
        film_number: optionalText(f.film_number, 80), joint_number: optionalText(f.joint_number, 100) ?? jointNumber,
        density: f.density === "" || f.density == null ? null : Number(f.density),
        quality_status: qualityMap[f.quality] ?? "Review",
        defect_type: optionalText(f.defect, 160), defect_location: optionalText(f.location, 160),
        disposition: resultMap[f.result] ?? "Pending", remarks: optionalText(f.remarks, 500),
        spot: optionalText(f.spot, 40), sensitivity: optionalText(f.sensitivity, 120),
        diqi: f.diqi === "" || f.diqi == null ? null : Number(f.diqi),
        density_min: f.density_min === "" || f.density_min == null ? null : Number(f.density_min),
        density_max: f.density_max === "" || f.density_max == null ? null : Number(f.density_max),
        observation: optionalText(f.observation, 160), film_size: optionalText(f.film_size, 40),
        radiograph_identification: optionalText(f.radiograph_identification, 200),
      }));
      if (cleanFilms.some((f: any) =>
        [f.density, f.diqi, f.density_min, f.density_max].some((v: number | null) => v !== null && (!Number.isFinite(v) || v < 0)) ||
        (f.density_min !== null && f.density_max !== null && f.density_max < f.density_min)
      )) throw new Error("Film density, DIQI and density range values must be valid non-negative numbers.");
      const { data: report, error: reportError } = await admin.from("rt_reports").insert({
        report_number: reportNumber, report_date: reportDate, examination_date: validDate(body.examination_date, "Examination Date", false), report_type: reportType, job_id: jobId, customer_id: customer.id,
        site_id: site?.id ?? null, drawing_number: optionalText(body.drawing_number, 100),
        item_description: optionalText(body.item_description, 160), joint_number: jointNumber,
        material: optionalText(body.material, 100), thickness_mm: thickness,
        outside_diameter_mm: outsideDiameter,
        applicable_code: optionalText(body.applicable_code, 160), code_edition: optionalText(body.code_edition, 60),
        acceptance_criteria: optionalText(body.acceptance_criteria, 160), technique: optionalText(body.technique, 40),
        source_type: optionalText(body.source_type, 40), source_activity: optionalText(body.source_activity, 40),
        sfd_mm: sfd, film_type: optionalText(body.film_type, 30),
        iqi_type: optionalText(body.iqi_type, 80), iqi_placement: optionalText(body.iqi_placement, 60),
        density_min: densityMin,
        density_max: densityMax,
        sensitivity: optionalText(body.sensitivity, 120), exposure_details: optionalText(body.exposure_details, 120),
        interpreter_name: interpreter, interpreter_qualification: optionalText(body.interpreter_qualification, 80),
        overall_result: resultMap[body.overall_result] ?? "Pending", qc_remarks: optionalText(body.qc_remarks, 2000),
        project_number: optionalText(body.project_number, 80), msn_number: optionalText(body.msn_number, 80),
        tag_number: optionalText(body.tag_number, 80), item_number: optionalText(body.item_number, 80),
        rt_procedure_number: optionalText(body.rt_procedure_number, 120),
        welding_technique: optionalText(body.welding_technique, 60), extent_of_rt: optionalText(body.extent_of_rt, 40),
        viewing_type: optionalText(body.viewing_type, 60), surface_condition: optionalText(body.surface_condition, 80),
        walls_viewed: optionalText(body.walls_viewed, 40),
        material_thickness_mm: optionalPositiveNumber(body.material_thickness_mm, "Material thickness"),
        weld_thickness_mm: optionalPositiveNumber(body.weld_thickness_mm, "Weld thickness"),
        weld_reinforcement_mm: optionalPositiveNumber(body.weld_reinforcement_mm, "Weld reinforcement"),
        exposure_technique: optionalText(body.exposure_technique, 40), location_marker: optionalText(body.location_marker, 60),
        backscatter: optionalText(body.backscatter, 60), wire_type: optionalText(body.wire_type, 80),
        essential_wire: optionalText(body.essential_wire, 80), hole_type: optionalText(body.hole_type, 80),
        essential_hole: optionalText(body.essential_hole, 80), no_of_exposures: optionalText(body.no_of_exposures, 80),
        no_of_films_cassettes: body.no_of_films_cassettes == null || body.no_of_films_cassettes === "" ? null : Number(body.no_of_films_cassettes),
        source_size_mm: optionalPositiveNumber(body.source_size_mm, "Source size"),
        ofd_mm: optionalPositiveNumber(body.ofd_mm, "OFD"), sod_mm: optionalPositiveNumber(body.sod_mm, "SOD"),
        lead_screen_front_back_mm: optionalPositiveNumber(body.lead_screen_front_back_mm, "Lead screen"),
        material_specification: optionalText(body.material_specification, 160), welder_name_id: optionalText(body.welder_name_id, 120),
        shooting_sketch: optionalText(body.shooting_sketch, 80), performed_by: optionalText(body.performed_by, 120),
        performed_by_level: optionalText(body.performed_by_level, 80), reviewed_by_name: optionalText(body.reviewed_by_name, 120),
        reviewed_by_level: optionalText(body.reviewed_by_level, 80), format_number: optionalText(body.format_number, 80),
        format_revision: optionalText(body.format_revision, 30),
      }).select("*").single();
      if (reportError) throw reportError;
      const { data: savedFilms, error: reportFilmError } = await admin.from("rt_report_films")
        .insert(cleanFilms.map((f: any) => ({ ...f, report_id: report.id }))).select("*");
      if (reportFilmError) { await admin.from("rt_reports").delete().eq("id", report.id); throw reportFilmError; }
      return json({ success: true, report, films: savedFilms }, 201);
    }

    if (action === "inventory_list") {
      const [items, txns, employees, jobs, equipment] = await Promise.all([
        admin.from("inventory_items").select("*").eq("is_active", true).order("item_name"),
        admin.from("stock_transactions").select("*,inventory_items(item_code,item_name),employees(employee_code,full_name),rt_jobs(job_number)").order("transaction_date", { ascending: false }).limit(1000),
        admin.from("employees").select("id,employee_code,full_name").eq("is_active", true),
        admin.from("rt_jobs").select("id,job_number").order("created_at", { ascending: false }).limit(500),
        admin.from("equipment_register").select("*,employees(employee_code,full_name)").order("equipment_name"),
      ]);
      for (const r of [items,txns,employees,jobs,equipment]) if (r.error) throw r.error;
      return json({ success: true, items: items.data ?? [], transactions: txns.data ?? [], employees: employees.data ?? [], jobs: jobs.data ?? [], equipment: equipment.data ?? [] });
    }

    if (action === "inventory_item_save") {
      const item_code = requiredText(body.item_code, "Item code", 40);
      const item_name = requiredText(body.item_name, "Item name", 160);
      const category = requiredText(body.category, "Category", 80);
      const unit = requiredText(body.unit, "Unit", 30);
      const expiryDate = validDate(body.expiry_date, "Expiry Date");
      const calibrationDueDate = validDate(body.calibration_due_date, "Calibration Due Date");
      const opening_quantity = Number(body.opening_quantity ?? 0);
      const reorder_level = Number(body.reorder_level ?? 0);
      if (!Number.isFinite(opening_quantity) || opening_quantity < 0 || !Number.isFinite(reorder_level) || reorder_level < 0) throw new Error("Opening quantity and reorder level must be non-negative numbers.");
      const { data, error } = await admin.from("inventory_items").insert({
        item_code, item_name, category, unit, opening_quantity, reorder_level,
        storage_location: optionalText(body.storage_location, 120),
        expiry_date: expiryDate,
        calibration_due_date: calibrationDueDate,
        serial_number: optionalText(body.serial_number, 100),
        supplier_name: optionalText(body.supplier_name, 160),
        notes: optionalText(body.notes, 1000),
      }).select("*").single();
      if (error) throw error;
      const equipmentCategory = ["Survey Meter","Calibration Equipment","Source / Radiation Safety Record","TLD / Dosimeter"].includes(category);
      let equipmentRecord = null;
      if (equipmentCategory) {
        const { data: eq, error: eqError } = await admin.from("equipment_register").insert({
          equipment_code: item_code, equipment_name: item_name, category,
          serial_number: optionalText(body.serial_number, 100),
          calibration_due_date: calibrationDueDate,
          location: optionalText(body.storage_location, 120),
          status: "Available", remarks: optionalText(body.notes, 1000),
        }).select("*").single();
        if (eqError) { await admin.from("inventory_items").delete().eq("id", data.id); throw eqError; }
        equipmentRecord = eq;
      }
      return json({ success: true, item: data, equipment: equipmentRecord }, 201);
    }

    if (action === "stock_transaction_save") {
      const itemCode = requiredText(body.item_code, "Item code", 40);
      const transactionType = requiredText(body.transaction_type, "Transaction type", 20);
      if (!["Receipt","Issue","Return","Adjustment In","Adjustment Out"].includes(transactionType)) throw new Error("Transaction type must be Receipt, Issue or Return.");
      const quantity = Number(body.quantity);
      if (!Number.isFinite(quantity) || quantity <= 0) throw new Error("Quantity must be greater than zero.");
      const transactionDate = validDate(body.transaction_date, "Transaction Date", true)!;
      const { data: item, error: itemError } = await admin.from("inventory_items").select("id,item_code,opening_quantity")
        .eq("item_code", itemCode).eq("is_active", true).single();
      if (itemError) throw itemError;
      let employeeId = null, jobId = null;
      const employeeCode = optionalText(body.employee_code, 30);
      if (employeeCode) {
        const { data: employee, error } = await admin.from("employees").select("id").eq("employee_code", employeeCode).eq("is_active", true).maybeSingle();
        if (error) throw error;
        if (!employee) throw new Error("Employee not found or inactive.");
        employeeId = employee.id;
      }
      const jobNumber = optionalText(body.job_number, 60);
      if (jobNumber) {
        const { data: job, error } = await admin.from("rt_jobs").select("id").eq("job_number", jobNumber).maybeSingle();
        if (error) throw error;
        if (!job) throw new Error("RT Job reference not found.");
        jobId = job.id;
      }
      if ((transactionType === "Issue" || transactionType === "Return") && !employeeId) throw new Error("Select an employee for stock issue / return.");
      if (transactionType === "Adjustment In" || transactionType === "Adjustment Out") {
        if (!optionalText(body.remarks, 1000)) throw new Error("Stock adjustment reason / remarks are required.");
      }
      if (transactionType === "Issue" || transactionType === "Adjustment Out") {
        const { data: ledger, error } = await admin.from("stock_transactions").select("transaction_type,quantity").eq("item_id", item.id);
        if (error) throw error;
        const available = Number(item.opening_quantity) + (ledger ?? []).reduce((sum: number, row: any) => sum + (["Receipt","Return","Adjustment In"].includes(row.transaction_type) ? Number(row.quantity) : -Number(row.quantity)), 0);
        if (quantity > available) throw new Error("Insufficient stock. Available quantity: " + available);
      }
      const { data, error } = await admin.from("stock_transactions").insert({
        item_id: item.id, transaction_type: transactionType, transaction_date: transactionDate,
        quantity, employee_id: employeeId, job_id: jobId,
        reference_number: optionalText(body.reference_number, 100),
        remarks: optionalText(body.remarks, 1000), entered_by: authData.user.id,
      }).select("*").single();
      if (error) throw error;
      return json({ success: true, transaction: data }, 201);
    }

    if (action === "equipment_save") {
      const equipment_code = requiredText(body.equipment_code, "Equipment code", 40);
      const equipment_name = requiredText(body.equipment_name, "Equipment name", 160);
      const category = requiredText(body.category, "Equipment category", 80);
      const status = ["Available","Assigned","Under Calibration","Under Repair","Retired"].includes(body.status) ? body.status : "Available";
      const calibrationDate = validDate(body.calibration_date, "Calibration Date");
      const calibrationDueDate = validDate(body.calibration_due_date, "Calibration Due Date");
      const lastServiceDate = validDate(body.last_service_date, "Last Service Date");
      const nextServiceDate = validDate(body.next_service_date, "Next Service Date");
      if (calibrationDate && calibrationDueDate && calibrationDueDate < calibrationDate) throw new Error("Calibration due date cannot be before calibration date.");
      if (lastServiceDate && nextServiceDate && nextServiceDate < lastServiceDate) throw new Error("Next service date cannot be before last service date.");
      let assigned_to = null;
      const employeeCode = optionalText(body.assigned_employee_code, 30);
      if (employeeCode) {
        const { data: employee, error } = await admin.from("employees").select("id").eq("employee_code", employeeCode).eq("is_active", true).maybeSingle();
        if (error) throw error;
        if (!employee) throw new Error("Assigned employee not found or inactive.");
        assigned_to = employee.id;
      }
      const { data, error } = await admin.from("equipment_register").insert({
        equipment_code, equipment_name, category,
        serial_number: optionalText(body.serial_number, 100), make_model: optionalText(body.make_model, 120),
        assigned_to, calibration_date: calibrationDate,
        calibration_due_date: calibrationDueDate,
        last_service_date: lastServiceDate,
        next_service_date: nextServiceDate,
        status, location: optionalText(body.location, 120), remarks: optionalText(body.remarks, 1000),
      }).select("*").single();
      if (error) throw error;
      return json({ success: true, equipment: data }, 201);
    }


    if (action === "management_dashboard") {
      const month = requiredText(body.month, "Report month", 7);
      if (!/^\d{4}-\d{2}$/.test(month)) throw new Error("Report month must be YYYY-MM.");
      const [year, monthNo] = month.split("-").map(Number);
      const from = `${month}-01`;
      const to = new Date(Date.UTC(year, monthNo, 0)).toISOString().slice(0,10);
      const [
        employeesRes, attendanceRes, leaveRes, periodRes, incentivesRes,
        jobsRes, reportsRes, invoicesRes, balancesRes
      ] = await Promise.all([
        admin.from("employees").select("id,employee_code,full_name,is_active,fixed_monthly_salary").order("employee_code"),
        admin.from("attendance_records").select("attendance_status,worked_minutes,approved_overtime_minutes,employees(employee_code,full_name)").gte("attendance_date",from).lte("attendance_date",to),
        admin.from("leave_requests").select("id,request_number,leave_type,start_date,end_date,total_days,status,employees(employee_code,full_name)").lte("start_date",to).gte("end_date",from),
        admin.from("payroll_periods").select("id,period_name,status").eq("period_name",month).maybeSingle(),
        admin.from("incentive_entries").select("incentive_amount,approval_status,film_quantity,eligible_film_quantity").gte("incentive_date",from).lte("incentive_date",to),
        admin.from("rt_jobs").select("id,job_number,project_name,status,priority,planned_date").gte("planned_date",from).lte("planned_date",to),
        admin.from("rt_reports").select("id,report_number,overall_result,report_date").gte("report_date",from).lte("report_date",to),
        admin.from("invoice_documents").select("id,document_type,document_number,total_amount,balance_amount,status").gte("document_date",from).lte("document_date",to),
        admin.from("leave_balances").select("leave_type,opening_days,credited_days,used_days,adjusted_days,employees(employee_code,full_name)")
      ]);
      for (const result of [employeesRes,attendanceRes,leaveRes,periodRes,incentivesRes,jobsRes,reportsRes,invoicesRes,balancesRes]) {
        if (result.error) throw result.error;
      }
      const employees = employeesRes.data ?? [];
      const attendance = attendanceRes.data ?? [];
      const leaveRequests = leaveRes.data ?? [];
      const payrollPeriod = periodRes.data;
      let payrollEntries:any[] = [], payments:any[] = [];
      if (payrollPeriod) {
        const {data,error}=await admin.from("payroll_entries")
          .select("id,net_amount,gross_amount,payment_status,paid_days,overtime_hours,incentive_amount,employees(employee_code,full_name)")
          .eq("payroll_period_id",payrollPeriod.id);
        if(error) throw error;
        payrollEntries=data??[];
        if(payrollEntries.length){
          const {data:tx,error:txError}=await admin.from("payroll_payment_transactions")
            .select("payroll_entry_id,amount").in("payroll_entry_id",payrollEntries.map(x=>x.id));
          if(txError) throw txError;
          payments=tx??[];
        }
      }
      const paidByEntry=new Map<string,number>();
      for(const p of payments) paidByEntry.set(p.payroll_entry_id,(paidByEntry.get(p.payroll_entry_id)||0)+Number(p.amount||0));
      const attendanceSummary:Record<string,number>={};
      for(const a of attendance) attendanceSummary[a.attendance_status]=(attendanceSummary[a.attendance_status]||0)+1;
      const payroll = payrollEntries.map(e=>({...e,paid_amount:paidByEntry.get(e.id)||0,outstanding_amount:Math.max(0,Number(e.net_amount)-(paidByEntry.get(e.id)||0))}));
      const sum=(rows:any[],key:string)=>rows.reduce((n,x)=>n+Number(x[key]||0),0);
      const invoiceRows=invoicesRes.data??[];
      return json({success:true,month,range:{from,to},
        employees:{active:employees.filter(x=>x.is_active).length,inactive:employees.filter(x=>!x.is_active).length,total:employees.length},
        attendance:{records:attendance.length,summary:attendanceSummary,approved_overtime_hours:sum(attendance,"approved_overtime_minutes")/60},
        leave:{requests:leaveRequests.length,pending:leaveRequests.filter(x=>x.status==="Pending").length,approved:leaveRequests.filter(x=>x.status==="Approved").length,days:sum(leaveRequests.filter(x=>x.status==="Approved"),"total_days"),items:leaveRequests},
        leave_balances:balancesRes.data??[],
        payroll:{period:payrollPeriod,employees:payroll.length,gross:sum(payroll,"gross_amount"),net:sum(payroll,"net_amount"),paid:sum(payroll,"paid_amount"),outstanding:sum(payroll,"outstanding_amount"),entries:payroll},
        incentives:{entries:(incentivesRes.data??[]).length,approved_amount:sum((incentivesRes.data??[]).filter(x=>x.approval_status==="Approved"),"incentive_amount"),films:sum(incentivesRes.data??[],"film_quantity"),eligible_films:sum(incentivesRes.data??[],"eligible_film_quantity")},
        operations:{jobs:(jobsRes.data??[]).length,completed_jobs:(jobsRes.data??[]).filter(x=>x.status==="Completed").length,rt_reports:(reportsRes.data??[]).length,accepted_reports:(reportsRes.data??[]).filter(x=>x.overall_result==="Accepted").length,jobs_list:jobsRes.data??[],reports_list:reportsRes.data??[]},
        invoices:{count:invoiceRows.length,total:sum(invoiceRows,"total_amount"),outstanding:sum(invoiceRows,"balance_amount"),items:invoiceRows}
      });
    }


    if (action === "rt_job_costing_list") {
      const [jobsRes, costsRes, filmsRes, reportsRes, stockRes] = await Promise.all([
        admin.from("rt_jobs").select("id,job_number,project_name,status,planned_date,customers(customer_name),customer_sites(site_name),rt_job_team(employees(employee_code,full_name))").order("created_at",{ascending:false}).limit(500),
        admin.from("rt_job_cost_entries").select("*,rt_jobs(job_number,project_name),employees(employee_code,full_name)").order("entry_date",{ascending:false}).limit(3000),
        admin.from("rt_film_entries").select("job_id,film_type,film_size,film_quantity,reshoot_quantity,reshoot_reason,exposure_date"),
        admin.from("rt_reports").select("id,job_id,overall_result,report_number"),
        admin.from("stock_transactions").select("job_id,transaction_type,quantity,inventory_items(item_name,item_code,unit)").not("job_id","is",null)
      ]);
      for (const r of [jobsRes,costsRes,filmsRes,reportsRes,stockRes]) if(r.error) throw r.error;
      const costs=costsRes.data??[], films=filmsRes.data??[], reports=reportsRes.data??[], stock=stockRes.data??[];
      const jobs=(jobsRes.data??[]).map((job:any)=>{
        const jobCosts=costs.filter((x:any)=>x.job_id===job.id);
        const jobFilms=films.filter((x:any)=>x.job_id===job.id);
        const jobReports=reports.filter((x:any)=>x.job_id===job.id);
        const jobStock=stock.filter((x:any)=>x.job_id===job.id);
        const costTotal=jobCosts.filter((x:any)=>x.entry_type==="Cost").reduce((n:number,x:any)=>n+Number(x.amount||0),0);
        const revenueTotal=jobCosts.filter((x:any)=>x.entry_type==="Revenue").reduce((n:number,x:any)=>n+Number(x.amount||0),0);
        const filmQuantity=jobFilms.reduce((n:number,x:any)=>n+Number(x.film_quantity||0),0);
        const reshootQuantity=jobFilms.reduce((n:number,x:any)=>n+Number(x.reshoot_quantity||0),0);
        const issueQuantity=jobStock.filter((x:any)=>x.transaction_type==="Issue").reduce((n:number,x:any)=>n+Number(x.quantity||0),0);
        return {...job,cost_total:costTotal,revenue_total:revenueTotal,profit_loss:revenueTotal-costTotal,film_quantity:filmQuantity,reshoot_quantity:reshootQuantity,rt_report_count:jobReports.length,stock_issue_quantity:issueQuantity,cost_entries:jobCosts,film_entries:jobFilms,rt_reports:jobReports,stock_issues:jobStock};
      });
      return json({success:true,jobs,cost_categories:["Film Consumption","Source Loading","Labour","Travel / Conveyance","Vehicle / Fuel","Accommodation","Other Cost","Service Revenue","Other Revenue"]});
    }

    if (action === "rt_job_cost_save") {
      const jobNumber=requiredText(body.job_number,"Job number",60);
      const entryType=requiredText(body.entry_type,"Entry type",20);
      if(!["Cost","Revenue"].includes(entryType)) throw new Error("Entry type must be Cost or Revenue.");
      const categories:Record<string,string[]> = {
        Cost:["Film Consumption","Source Loading","Labour","Travel / Conveyance","Vehicle / Fuel","Accommodation","Other Cost"],
        Revenue:["Service Revenue","Other Revenue"]
      };
      const category=requiredText(body.category,"Category",80);
      if(!categories[entryType].includes(category)) throw new Error("Category does not match entry type.");
      const description=requiredText(body.description,"Description",200);
      const quantity=Number(body.quantity??1),rate=Number(body.rate??0);
      if(!Number.isFinite(quantity)||quantity<=0||!Number.isFinite(rate)||rate<0) throw new Error("Quantity must be greater than zero and rate cannot be negative.");
      const {data:job,error:jobError}=await admin.from("rt_jobs").select("id").eq("job_number",jobNumber).maybeSingle();
      if(jobError) throw jobError;
      if(!job) throw new Error("RT Job not found.");
      let employeeId=null;
      const employeeCode=optionalText(body.employee_code,30);
      if(employeeCode){
        const {data:employee,error}=await admin.from("employees").select("id").eq("employee_code",employeeCode).eq("is_active",true).maybeSingle();
        if(error) throw error;
        if(!employee) throw new Error("Employee not found or inactive.");
        employeeId=employee.id;
      }
      const {data,error}=await admin.from("rt_job_cost_entries").insert({
        job_id:job.id,entry_date:requiredText(body.entry_date,"Entry date",10),entry_type,category,description,
        quantity,unit:requiredText(body.unit??"Nos","Unit",20),rate,employee_id:employeeId,
        reference_number:optionalText(body.reference_number,100),remarks:optionalText(body.remarks,1000),entered_by:authData.user.id
      }).select("*").single();
      if(error) throw error;
      return json({success:true,entry:data},201);
    }

    return json({ success: false, error: "Unsupported action." }, 400);
  } catch (error) {
    console.error("ERP admin request failed:", error);
    const message = error instanceof Error ? error.message : "Unexpected server error.";
    return json({ success: false, error: message }, 400);
  }
});
