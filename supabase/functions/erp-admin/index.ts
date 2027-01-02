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

    if (action === "weekly_off_lumpsum_list") {
      const { data, error } = await admin.from("weekly_off_category_lumpsum_config")
        .select("*").order("category");
      if (error) throw error;
      return json({ success: true, configurations: data ?? [] });
    }

    if (action === "weekly_off_lumpsum_save") {
      const category = requiredText(body.category, "Employee category", 100);
      const amount = Number(body.lumpsum_amount);
      if (!Number.isFinite(amount) || amount < 0 || amount > 100000000) {
        throw new Error("Lumpsum amount must be a valid non-negative amount.");
      }
      const { data, error } = await admin.from("weekly_off_category_lumpsum_config")
        .upsert({ category, lumpsum_amount: amount, is_active: body.is_active !== false,
          updated_by: authData.user.id, updated_at: new Date().toISOString() }, { onConflict: "category" })
        .select("*").single();
      if (error) throw error;
      return json({ success: true, configuration: data });
    }

    if (["rt_report_list", "rt_report_save", "rt_report_review_update", "rt_report_next_number", "invoice_save", "invoice_issue", "invoice_next_number"].includes(action)) {
      throw new Error("RT report preparation and tax invoice creation are handled in external platforms. Historical records remain available for read-only management reporting; use Invoice Tracking for manual external invoice records.");
    }


    if (action === "company_save") {
      const company_name=requiredText(body.company_name,"Company name",160);
      const state=requiredText(body.state,"State",80);
      const gstin=optionalText(body.gstin,15)?.toUpperCase()??null;
      const pan=optionalText(body.pan,10)?.toUpperCase()??null;
      if(gstin&&!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin)) throw new Error("Invalid GSTIN format.");
      if(pan&&!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan)) throw new Error("Invalid PAN format.");
      const gst=Number(body.default_gst_rate),tds=Number(body.default_tds_rate),fy=Number(body.financial_year_start_month),ot=Number(body.attendance_ot_threshold_minutes);
      if(!Number.isFinite(gst)||gst<0||gst>100||!Number.isFinite(tds)||tds<0||tds>100) throw new Error("GST/TDS rate must be between 0 and 100.");
      if(!Number.isInteger(fy)||fy<1||fy>12) throw new Error("Financial year start month must be 1 to 12.");
      if(!Number.isInteger(ot)||ot<0||ot>1440) throw new Error("OT threshold must be 0 to 1440 minutes.");
      const language=requiredText(body.language??"en","Language",10);
      if(!["en","mr","en-mr"].includes(language)) throw new Error("Unsupported language.");
      const payload={company_name,address:optionalText(body.address,2000),gstin,pan,state,currency:requiredText(body.currency??"INR","Currency",5).toUpperCase(),timezone:requiredText(body.timezone??"Asia/Kolkata","Time zone",60),financial_year_start_month:fy,default_gst_rate:gst,default_tds_rate:tds,attendance_ot_threshold_minutes:ot,language,updated_at:new Date().toISOString()};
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
        fixed_monthly_salary: Number(row.fixed_monthly_salary ?? 0),
        basic_salary: Number(row.basic_salary || (Number(row.monthly_allowance || 0) === 0 ? row.fixed_monthly_salary : 0) || 0),
        monthly_allowance: Number(row.monthly_allowance ?? 0),
        food_allowance_per_day: Number(row.food_allowance_per_day ?? 0),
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
      const basic_salary = Math.max(0, Number(body.basic_salary) || 0);
      const monthly_allowance = Math.max(0, Number(body.monthly_allowance) || 0);
      const food_allowance_per_day = Math.max(0, Number(body.food_allowance_per_day) || 0);
      const bank_name = optionalText(body.bank_name, 100);
      const bank_account_last4 = optionalText(body.bank_account_last4, 4);
      const ifsc_code = optionalText(body.ifsc_code, 11)?.toUpperCase() ?? null;
      if (bank_account_last4 && !/^\d{4}$/.test(bank_account_last4)) throw new Error("Bank account last four digits must be numeric.");
      if (ifsc_code && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc_code)) throw new Error("Invalid IFSC code.");
      const { data, error } = await admin.from("employees").insert({
        employee_code, full_name, mobile, designation, joining_date, weekly_off, fixed_monthly_salary: basic_salary + monthly_allowance, basic_salary, monthly_allowance, food_allowance_per_day, bank_name, bank_account_last4,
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
        fixed_monthly_salary: Math.max(0, Number(body.basic_salary) || 0) + Math.max(0, Number(body.monthly_allowance) || 0),
        basic_salary: Math.max(0, Number(body.basic_salary) || 0),
        monthly_allowance: Math.max(0, Number(body.monthly_allowance) || 0),
        food_allowance_per_day: Math.max(0, Number(body.food_allowance_per_day) || 0),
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

    if (action === "leave_encashment_list") {
      const { data, error } = await admin.from("leave_encashments")
        .select("*,employees(employee_code,full_name)").order("created_at",{ascending:false}).limit(1000);
      if (error) throw error;
      return json({success:true,requests:(data??[]).map((x:any)=>({...x,employee_code:x.employees?.employee_code,employee_name:x.employees?.full_name}))});
    }

    if (action === "leave_encashment_create") {
      const employeeCode=requiredText(body.employee_id,"Employee",30);
      const financialYear=requiredText(body.financial_year,"Financial year",12);
      const days=Number(body.encashment_days);
      if (!/^\\d{4}$/.test(financialYear) || !Number.isFinite(days) || days<=0 || days>366) throw new Error("Invalid financial year or encashment days.");
      const {data,error}=await admin.rpc("erp_create_leave_encashment",{p_employee_code:employeeCode,p_financial_year:financialYear,p_days:days,p_requested_by:authData.user.id,p_remarks:optionalText(body.remarks,500)});
      if(error) throw error;
      return json(data,201);
    }

    if (action === "leave_encashment_decide") {
      const id=requiredText(body.id,"Encashment ID",60), status=requiredText(body.status,"Status",20);
      if(!["Approved","Rejected"].includes(status)) throw new Error("Invalid encashment decision.");
      const {data,error}=await admin.rpc("erp_decide_leave_encashment",{p_id:id,p_status:status,p_reviewed_by:authData.user.id,p_remarks:optionalText(body.remarks,500)});
      if(error) throw error;
      return json(data);
    }

    if (action === "leave_request_create") {
      const employeeCode=requiredText(body.employee_id,"Employee",30);
      const leaveType=requiredText(body.leave_type,"Leave type",20);
      if(leaveType!=="Combined") throw new Error("Leave type must be Combined Leave.");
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

      // Capture the request before the RPC changes its status. Attendance rows are
      // created only after the owner approval succeeds; no schema or DB migration is needed.
      const { data: leaveRequest, error: leaveRequestError } = await admin
        .from("leave_requests")
        .select("id,request_number,employee_id,start_date,end_date,total_days,status")
        .eq("id", id)
        .maybeSingle();
      if (leaveRequestError) throw leaveRequestError;
      if (!leaveRequest) throw new Error("Leave request not found.");

      const { data, error } = await admin.rpc("erp_decide_leave_request", {
        p_request_id: id,
        p_status: status,
        p_approved_by: authData.user.id,
        p_approval_remarks: optionalText(body.approval_remarks, 1000),
      });
      if (error) throw error;

      let attendanceSynced = 0;
      if (status === "Approved") {
        const start = new Date(leaveRequest.start_date + "T00:00:00Z");
        const end = new Date(leaveRequest.end_date + "T00:00:00Z");
        for (let day = new Date(start); day <= end; day.setUTCDate(day.getUTCDate() + 1)) {
          const attendanceDate = day.toISOString().slice(0, 10);
          const { data: existingRows, error: attendanceLookupError } = await admin
            .from("attendance_records")
            .select("id,attendance_status")
            .eq("employee_id", leaveRequest.employee_id)
            .eq("attendance_date", attendanceDate)
            .limit(1);
          if (attendanceLookupError) throw attendanceLookupError;

          const existingAttendance = existingRows?.[0];
          const leaveRecord = {
            attendance_status: "Leave",
            check_in: null,
            check_out: null,
            overtime_minutes: 0,
            approved_overtime_minutes: 0,
            remarks: "Approved leave · " + leaveRequest.request_number,
            approved_by: authData.user.id,
            approved_at: new Date().toISOString(),
          };

          if (existingAttendance) {
            // Never overwrite a day already recorded as worked, weekly off or holiday.
            if (existingAttendance.attendance_status === "Absent") {
              const { error: updateError } = await admin.from("attendance_records")
                .update(leaveRecord).eq("id", existingAttendance.id);
              if (updateError) throw updateError;
              attendanceSynced++;
            } else if (existingAttendance.attendance_status === "Leave") {
              attendanceSynced++;
            }
          } else {
            const { error: insertError } = await admin.from("attendance_records").insert({
              employee_id: leaveRequest.employee_id,
              attendance_date: attendanceDate,
              shift_id: null,
              ...leaveRecord,
              entered_by: authData.user.id,
            });
            if (insertError) throw insertError;
            attendanceSynced++;
          }
        }
      }
      return json({ ...(data ?? {}), success: true, attendance_synced: attendanceSynced });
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
        attendance_status: body.attendance_status,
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
        .select("attendance_status,check_out,total_exposures,overtime_minutes,employee_id,attendance_date,incentive_work_type")
        .eq("id", id).single();
      if (existingError) throw existingError;

      const requestedExposure = body.total_exposures;
      let approvedExposure = Number(existingAttendance.total_exposures ?? 0);
      if (requestedExposure !== undefined) {
        approvedExposure = Number(requestedExposure);
        if (!Number.isSafeInteger(approvedExposure) || approvedExposure < 0 || approvedExposure > 1000000) {
          throw new Error("Exposure quantity must be a whole number from 0 to 1,000,000.");
        }
      }
      if (["Present", "Half Day"].includes(existingAttendance.attendance_status) && !existingAttendance.check_out) {
        throw new Error("Attendance cannot be approved before OUT. Complete OUT and enter total exposures first.");
      }
      if (["Present", "Half Day"].includes(existingAttendance.attendance_status) &&
          (!Number.isSafeInteger(approvedExposure) || approvedExposure < 0)) {
        throw new Error("A valid total exposure count is required before attendance approval.");
      }

      const workType = requiredText(body.incentive_work_type ?? existingAttendance.incentive_work_type ?? "Single", "Work Type", 20);
      if (!["Single", "Team", "DRT"].includes(workType)) throw new Error("Work Type must be Single, Team, or DRT.");
      const teamSize = workType === "Single" ? 1 : workType === "Team" ? 2 : 3;
      const incentiveDate = existingAttendance.attendance_date;
      const employeeId = existingAttendance.employee_id;

      const { data: employeeRule, error: employeeRuleError } = await admin.from("incentive_rules")
        .select("*").eq("employee_id", employeeId).eq("team_size", teamSize).eq("is_active", true)
        .lte("effective_from", incentiveDate)
        .or("effective_to.is.null,effective_to.gte." + incentiveDate)
        .order("effective_from", { ascending: false }).limit(1).maybeSingle();
      if (employeeRuleError) throw employeeRuleError;

      const { data: globalRule, error: globalRuleError } = await admin.from("incentive_rules")
        .select("*").is("employee_id", null).eq("team_size", teamSize).eq("is_active", true)
        .lte("effective_from", incentiveDate)
        .or("effective_to.is.null,effective_to.gte." + incentiveDate)
        .order("effective_from", { ascending: false }).limit(1).maybeSingle();
      if (globalRuleError) throw globalRuleError;

      const rule = employeeRule ?? globalRule;
      const defaultThreshold = teamSize === 1 ? 0 : teamSize === 2 ? 60 : 300;
      const defaultRate = teamSize === 1 ? 10 : teamSize === 2 ? 7 : 1.5;
      const targetFilms = Math.max(0, Number(rule?.target_films ?? rule?.free_film_threshold ?? defaultThreshold));
      const rate = Math.max(0, Number(rule?.rate_per_film_per_person ?? defaultRate));

      let periodStart = incentiveDate;
      const period = employeeRule?.applicable_period ?? "Daily";
      const dateObj = new Date(incentiveDate + "T00:00:00Z");
      if (period === "Weekly") {
        const mondayOffset = (dateObj.getUTCDay() + 6) % 7;
        const monday = new Date(dateObj); monday.setUTCDate(dateObj.getUTCDate() - mondayOffset);
        periodStart = monday.toISOString().slice(0, 10);
      } else if (period === "Monthly") {
        periodStart = incentiveDate.slice(0, 7) + "-01";
      } else if (period === "Quarterly") {
        const quarterStartMonth = Math.floor(dateObj.getUTCMonth() / 3) * 3;
        periodStart = new Date(Date.UTC(dateObj.getUTCFullYear(), quarterStartMonth, 1)).toISOString().slice(0, 10);
      } else if (period === "Yearly") {
        periodStart = dateObj.getUTCFullYear() + "-01-01";
      }
      if (employeeRule?.effective_from && employeeRule.effective_from > periodStart) periodStart = employeeRule.effective_from;

      let previousFilms = 0;
      if (employeeRule && period !== "Daily") {
        const { data: priorAttendance, error: priorAttendanceError } = await admin.from("attendance_records")
          .select("total_exposures").eq("employee_id", employeeId).eq("incentive_work_type", workType)
          .gte("attendance_date", periodStart).lte("attendance_date", incentiveDate)
          .not("approved_by", "is", null).neq("id", id);
        if (priorAttendanceError) throw priorAttendanceError;
        previousFilms = (priorAttendance ?? []).reduce((sum: number, row: any) => sum + Number(row.total_exposures || 0), 0);
      }

      const cumulativeFilms = previousFilms + approvedExposure;
      const eligibleFilms = Math.max(0, cumulativeFilms - targetFilms) - Math.max(0, previousFilms - targetFilms);
      const slabs = Array.isArray(employeeRule?.slab_config) ? employeeRule.slab_config : [];
      let slabBaseAmount = 0;
      if (employeeRule && slabs.length) {
        let cursor = previousFilms + 1;
        const endFilm = cumulativeFilms;
        while (cursor <= endFilm) {
          const slab = slabs.find((item: any) => cursor >= Number(item.from_film) &&
            (item.to_film == null || cursor <= Number(item.to_film)));
          const nextSlab = slabs.find((item: any) => Number(item.from_film) > cursor);
          const slabEnd = slab
            ? (slab.to_film == null ? endFilm : Math.min(endFilm, Number(slab.to_film)))
            : nextSlab ? Math.min(endFilm, Number(nextSlab.from_film) - 1) : endFilm;
          const segmentEnd = Math.max(cursor, slabEnd);
          const eligibleCount = Math.max(0, segmentEnd - Math.max(cursor, targetFilms + 1) + 1);
          slabBaseAmount += eligibleCount * Number(slab?.rate_per_film ?? rate);
          cursor = segmentEnd + 1;
        }
      } else {
        slabBaseAmount = eligibleFilms * rate;
      }
      const extraQuantityBonus = employeeRule ? eligibleFilms * Number(employeeRule.extra_quantity_bonus || 0) : 0;
      const targetBonusAmount = employeeRule && targetFilms > 0 && previousFilms < targetFilms && cumulativeFilms >= targetFilms
        ? Number(employeeRule.target_bonus || 0) : 0;
      const specialBonusAmount = employeeRule ? Number(employeeRule.special_bonus || 0) : 0;
      const slabBonusAmount = slabBaseAmount + extraQuantityBonus;
      const incentiveAmount = Math.round((slabBonusAmount + targetBonusAmount + specialBonusAmount) * 100) / 100;
      const ruleId = rule?.id ?? null;
      const requestedMinutes = Math.max(0, Math.floor(Number(body.approved_overtime_minutes) || 0));
      const approvedMinutes = Math.min(requestedMinutes, Math.max(0, Number(existingAttendance.overtime_minutes) || 0));
      const now = new Date().toISOString();

      const { data, error } = await admin.from("attendance_records").update({
        approved_overtime_minutes: approvedMinutes,
        total_exposures: approvedExposure,
        incentive_work_type: workType,
        incentive_amount: incentiveAmount,
        incentive_rule_id: ruleId,
        approved_by: authData.user.id,
        approved_at: now,
        updated_at: now,
      }).eq("id", id).select("*").single();
      if (error) throw error;

      const attendanceLedgerRecord = {
        attendance_record_id: id,
        employee_id: employeeId,
        incentive_date: incentiveDate,
        team_size: teamSize,
        film_quantity: approvedExposure,
        eligible_film_quantity: eligibleFilms,
        rate_per_film: eligibleFilms > 0 ? Math.round((slabBaseAmount / eligibleFilms) * 100) / 100 : rate,
        incentive_amount: incentiveAmount,
        approval_status: "Approved",
        approved_by: authData.user.id,
        approved_at: now,
        remarks: "Auto-generated from Owner-approved Attendance " + id,
        incentive_rule_id: ruleId,
        target_films: targetFilms,
        threshold_films: targetFilms,
        slab_bonus_amount: slabBonusAmount,
        target_bonus_amount: targetBonusAmount,
        special_bonus_amount: specialBonusAmount,
        calculation_details: {
          source: "attendance_approval", attendance_record_id: id, work_type: workType,
          team_size: teamSize, film_quantity: approvedExposure, previous_period_films: previousFilms,
          cumulative_films: cumulativeFilms, target_films: targetFilms, eligible_films: eligibleFilms,
          rate_per_film_per_person: rate, applicable_period: period,
          slab_base_amount: slabBaseAmount, extra_quantity_bonus: extraQuantityBonus,
          target_bonus: targetBonusAmount, special_bonus: specialBonusAmount, total_amount: incentiveAmount,
        },
        source_key: "attendance|" + id,
      };
      const { data: ledgerEntry, error: ledgerError } = await admin.from("incentive_entries")
        .upsert(attendanceLedgerRecord, { onConflict: "attendance_record_id" })
        .select("id,incentive_amount,approval_status,attendance_record_id").single();
      if (ledgerError) throw ledgerError;

      return json({ success: true, attendance: data, incentive: ledgerEntry,
        calculation: { work_type: workType, team_size: teamSize, quantity: approvedExposure,
          eligible_films: eligibleFilms, rate_per_film_per_person: rate, incentive_amount: incentiveAmount,
          target_films: targetFilms, applicable_period: period } });
    }

    if (action === "incentive_global_rates_save") {
      const effectiveFrom = validDate(requiredText(body.effective_from, "Effective From", 10), "Effective From", true)!;
      const rates = [{team_size:1,rate:Number(body.single_operator_rate),threshold:Number(body.single_target??0),name:"Owner Rate — Single RT Operator"},{team_size:2,rate:Number(body.team_operator_rate),threshold:Number(body.team_target??60),name:"Owner Rate — RT Team"},{team_size:3,rate:Number(body.drt_rate),threshold:Number(body.drt_target??0),name:"Owner Rate — DRT"}];
      for (const item of rates) if (!Number.isFinite(item.rate) || item.rate < 0 || item.rate > 1000000 || !Number.isSafeInteger(item.threshold) || item.threshold < 0 || item.threshold > 1000000) throw new Error("Invalid incentive rate or target film.");
      const saved:any[]=[];
      for (const item of rates) {
        const {data:existing,error:findError}=await admin.from("incentive_rules").select("id").is("employee_id",null).eq("team_size",item.team_size).eq("is_active",true).lte("effective_from",effectiveFrom).or("effective_to.is.null,effective_to.gte."+effectiveFrom).order("effective_from",{ascending:false}).limit(1).maybeSingle();
        if(findError) throw findError;
        const record={rule_name:item.name,employee_id:null,team_size:item.team_size,free_film_threshold:item.threshold,target_films:item.threshold,rate_per_film_per_person:item.rate,target_bonus:0,extra_quantity_bonus:0,special_bonus:0,applicable_period:"Daily",slab_config:[],effective_from:effectiveFrom,effective_to:null,is_active:true};
        const write=existing?await admin.from("incentive_rules").update(record).eq("id",existing.id).select("*").single():await admin.from("incentive_rules").insert(record).select("*").single();
        if(write.error) throw write.error; saved.push(write.data);
      }
      return json({success:true,rates:saved});
    }
    if (action === "incentive_rule_list") {
      const { data, error } = await admin.from("incentive_rules")
        .select("*,employees(employee_code,full_name)")
        .order("effective_from", { ascending: false }).limit(1000);
      if (error) throw error;
      return json({ success: true, rules: data ?? [] });
    }

    if (action === "incentive_rule_save") {
      const id = optionalText(body.id, 60);
      const employeeCode = requiredText(body.employee_id, "Employee", 30);
      const { data: employee, error: employeeError } = await admin.from("employees")
        .select("id,employee_code").eq("employee_code", employeeCode).eq("is_active", true).maybeSingle();
      if (employeeError) throw employeeError;
      if (!employee) throw new Error("Active employee not found.");
      const ruleName = requiredText(body.rule_name, "Rule name", 100);
      const effectiveFrom = validDate(requiredText(body.effective_from, "Effective From", 10), "Effective From", true)!;
      const effectiveTo = body.effective_to ? validDate(body.effective_to, "Effective To", true) : null;
      if (effectiveTo && effectiveTo < effectiveFrom) throw new Error("Effective To cannot be before Effective From.");
      const applicablePeriod = requiredText(body.applicable_period, "Applicable period", 20);
      if (!["Daily", "Weekly", "Monthly", "Quarterly", "Yearly"].includes(applicablePeriod)) {
        throw new Error("Invalid applicable period.");
      }
      const teamSize = Number(body.team_size ?? 1);
      const targetFilms = Number(body.target_films ?? 0);
      const rate = Number(body.rate_per_film_per_person ?? 0);
      const targetBonus = Number(body.target_bonus ?? 0);
      const extraBonus = Number(body.extra_quantity_bonus ?? 0);
      const specialBonus = Number(body.special_bonus ?? 0);
      for (const [label, value] of [["Team size", teamSize], ["Target films", targetFilms], ["Per-film rate", rate],
        ["Target bonus", targetBonus], ["Extra-film bonus per film", extraBonus], ["Special bonus", specialBonus]]) {
        if (!Number.isFinite(value) || value < 0 || value > 100000000) throw new Error(label + " must be a valid non-negative number.");
      }
      if (!Number.isInteger(teamSize) || teamSize < 1 || teamSize > 15 ||
          !Number.isInteger(targetFilms) || targetFilms > 1000000) throw new Error("Invalid team size or film target.");
      const rawSlabs = Array.isArray(body.slab_config) ? body.slab_config : [];
      if (rawSlabs.length > 20) throw new Error("Maximum 20 incentive slabs are allowed.");
      const slabs = rawSlabs.map((slab: any) => {
        const fromFilm = Number(slab.from_film), toFilm = slab.to_film == null || slab.to_film === "" ? null : Number(slab.to_film);
        const slabRate = Number(slab.rate_per_film);
        if (!Number.isInteger(fromFilm) || fromFilm < 1 ||
            (toFilm !== null && (!Number.isInteger(toFilm) || toFilm < fromFilm)) ||
            !Number.isFinite(slabRate) || slabRate < 0 || slabRate > 1000000) {
          throw new Error("Each slab needs valid from/to film limits and a non-negative rate.");
        }
        return { from_film: fromFilm, to_film: toFilm, rate_per_film: slabRate };
      }).sort((a: any, b: any) => a.from_film - b.from_film);
      for (let i = 1; i < slabs.length; i++) {
        if (slabs[i - 1].to_film == null || slabs[i].from_film <= slabs[i - 1].to_film) {
          throw new Error("Incentive slabs cannot overlap.");
        }
      }
      let overlapQuery = admin.from("incentive_rules").select("id")
        .eq("employee_id", employee.id).eq("is_active", true)
        .lte("effective_from", effectiveTo ?? "9999-12-31")
        .or("effective_to.is.null,effective_to.gte." + effectiveFrom);
      if (id) overlapQuery = overlapQuery.neq("id", id);
      const { data: overlappingRules, error: overlapError } = await overlapQuery.limit(1);
      if (overlapError) throw overlapError;
      if (overlappingRules?.length) throw new Error("या Employee साठी Effective Dates overlap होतात. आधीचा Rule बंद करा किंवा वेगळी तारीख निवडा.");

      const record = {
        rule_name: ruleName, employee_id: employee.id, team_size: teamSize,
        free_film_threshold: targetFilms, rate_per_film_per_person: rate,
        target_films: targetFilms, target_bonus: targetBonus,
        extra_quantity_bonus: extraBonus, special_bonus: specialBonus,
        applicable_period: applicablePeriod, slab_config: slabs,
        effective_from: effectiveFrom, effective_to: effectiveTo, is_active: body.is_active !== false,
      };
      const write = id
        ? await admin.from("incentive_rules").update(record).eq("id", id).select("*,employees(employee_code,full_name)").single()
        : await admin.from("incentive_rules").insert(record).select("*,employees(employee_code,full_name)").single();
      if (write.error) throw write.error;
      return json({ success: true, rule: write.data }, id ? 200 : 201);
    }

    if (action === "incentive_list") {
      const { data, error } = await admin.from("incentive_entries")
        .select("*,employees(employee_code,full_name),incentive_rules(rule_name,target_films,applicable_period)")
        .order("incentive_date", { ascending: false }).limit(500);
      if (error) throw error;
      return json({ success: true, incentives: data ?? [] });
    }

    if (action === "incentive_create" || action === "incentive_preview") {
      const incentiveDate = validDate(body.incentive_date, "Incentive Date", true)!;
      const teamSize = Number(body.team_size);
      if (![1, 2, 3].includes(teamSize)) throw new Error("Team size must be 1, 2, or 3 (DRT).");
      const filmQuantity = Number(body.film_quantity);
      if (!Number.isInteger(filmQuantity) || filmQuantity < 1 || filmQuantity > 100000) {
        throw new Error("Film quantity must be a positive whole number.");
      }
      const employeeCodes = Array.isArray(body.employee_ids) ? body.employee_ids : [];
      if (employeeCodes.length !== teamSize || employeeCodes.some((x: unknown) => typeof x !== "string") ||
          new Set(employeeCodes).size !== teamSize) {
        throw new Error("Select one or two different employees according to team size.");
      }
      const job = requiredText(body.job_reference, "RT Job / Program Reference", 120);
      const customer = optionalText(body.customer_site, 160);
      const { data: staff, error: staffError } = await admin.from("employees")
        .select("id,employee_code,full_name").in("employee_code", employeeCodes).eq("is_active", true);
      if (staffError) throw staffError;
      if ((staff ?? []).length !== teamSize) throw new Error("One or more selected employees are not active.");
      const normalizedJob = job.trim().toLowerCase().replace(/\s+/g, " ");
      const records: any[] = [];
      let totalTeamAmount = 0;
      for (const person of staff ?? []) {
        const sourceKey = person.id + "|" + incentiveDate + "|" + normalizedJob;
        const { data: existingDuplicate, error: duplicateError } = await admin.from("incentive_entries")
          .select("id").eq("source_key", sourceKey).maybeSingle();
        if (duplicateError) throw duplicateError;
        if (existingDuplicate) throw new Error("या Employee साठी या Job / Date वर Incentive आधीच नोंदवले आहे.");
        const { data: employeeRule, error: ruleError } = await admin.from("incentive_rules")
          .select("*").eq("employee_id", person.id).eq("is_active", true)
          .lte("effective_from", incentiveDate)
          .or("effective_to.is.null,effective_to.gte." + incentiveDate)
          .order("effective_from", { ascending: false }).limit(1).maybeSingle();
        if (ruleError) throw ruleError;
        const { data: globalRule, error: globalRuleError } = await admin.from("incentive_rules")
          .select("*").is("employee_id", null).eq("team_size", teamSize).eq("is_active", true)
          .lte("effective_from", incentiveDate)
          .or("effective_to.is.null,effective_to.gte." + incentiveDate)
          .order("effective_from", { ascending: false }).limit(1).maybeSingle();
        if (globalRuleError) throw globalRuleError;
        let eligibleFilms = 0;
        let rate = Number(globalRule?.rate_per_film_per_person ?? (teamSize === 2 ? 7 : teamSize === 3 ? 1.5 : 10));
        let amount = 0;
        let targetBonusAmount = 0, slabBonusAmount = 0, specialBonusAmount = 0;
        let targetFilms = 0, previousPeriodFilms = 0, cumulativeFilms = filmQuantity;
        let ruleId: string | null = employeeRule?.id ?? globalRule?.id ?? null;
        let details: any = {
          rule_type: employeeRule ? "employee_specific" : "existing_global_rule",
          rule_name: employeeRule?.rule_name ?? globalRule?.rule_name ?? "Default existing rule",
          threshold: Number(globalRule?.target_films ?? globalRule?.free_film_threshold ?? (teamSize === 2 ? 60 : teamSize === 3 ? 300 : 0)),
        };
        if (!employeeRule) {
          targetFilms = Number(globalRule?.target_films ?? globalRule?.free_film_threshold ?? (teamSize === 2 ? 60 : teamSize === 3 ? 300 : 0));
          eligibleFilms = Math.max(0, filmQuantity - targetFilms);
          amount = eligibleFilms * rate;
        } else {
          ruleId = employeeRule.id;
          targetFilms = Number(employeeRule.target_films ?? employeeRule.free_film_threshold ?? globalRule?.target_films ?? globalRule?.free_film_threshold ?? 0);
          const period = employeeRule.applicable_period || "Monthly";
          const dateObj = new Date(incentiveDate + "T00:00:00Z");
          let periodStart = incentiveDate, periodEnd = incentiveDate;
          if (period === "Weekly") {
            const day = dateObj.getUTCDay(), mondayOffset = (day + 6) % 7;
            const monday = new Date(dateObj); monday.setUTCDate(dateObj.getUTCDate() - mondayOffset);
            const sunday = new Date(monday); sunday.setUTCDate(monday.getUTCDate() + 6);
            periodStart = monday.toISOString().slice(0, 10); periodEnd = sunday.toISOString().slice(0, 10);
          } else if (period === "Monthly") {
            periodStart = incentiveDate.slice(0, 7) + "-01";
            periodEnd = new Date(Date.UTC(dateObj.getUTCFullYear(), dateObj.getUTCMonth() + 1, 0)).toISOString().slice(0, 10);
          } else if (period === "Quarterly") {
            const quarterStartMonth = Math.floor(dateObj.getUTCMonth() / 3) * 3;
            periodStart = new Date(Date.UTC(dateObj.getUTCFullYear(), quarterStartMonth, 1)).toISOString().slice(0, 10);
            periodEnd = new Date(Date.UTC(dateObj.getUTCFullYear(), quarterStartMonth + 3, 0)).toISOString().slice(0, 10);
          } else if (period === "Yearly") {
            periodStart = dateObj.getUTCFullYear() + "-01-01";
            periodEnd = dateObj.getUTCFullYear() + "-12-31";
          }
          if (employeeRule.effective_from > periodStart) periodStart = employeeRule.effective_from;
          const { data: priorRows, error: priorError } = await admin.from("incentive_entries")
            .select("film_quantity").eq("employee_id", person.id).neq("approval_status", "Rejected")
            .gte("incentive_date", periodStart).lte("incentive_date", incentiveDate);
          if (priorError) throw priorError;
          previousPeriodFilms = (priorRows ?? []).reduce((sum: number, row: any) => sum + Number(row.film_quantity || 0), 0);
          cumulativeFilms = previousPeriodFilms + filmQuantity;
          eligibleFilms = Math.max(0, cumulativeFilms - targetFilms) - Math.max(0, previousPeriodFilms - targetFilms);
          const baseRate = Number(employeeRule.rate_per_film_per_person || 0);
          const slabs = Array.isArray(employeeRule.slab_config) ? employeeRule.slab_config : [];
          let slabAmount = 0;
          if (!slabs.length) {
            slabAmount = eligibleFilms * baseRate;
          } else {
            const startFilm = previousPeriodFilms + 1;
            const endFilm = cumulativeFilms;
            let cursor = startFilm;
            while (cursor <= endFilm) {
              const slab = slabs.find((item: any) => cursor >= Number(item.from_film) &&
                (item.to_film == null || cursor <= Number(item.to_film)));
              const nextSlab = slabs.find((item: any) => Number(item.from_film) > cursor);
              const slabEnd = slab
                ? (slab.to_film == null ? endFilm : Math.min(endFilm, Number(slab.to_film)))
                : nextSlab ? Math.min(endFilm, Number(nextSlab.from_film) - 1) : endFilm;
              const segmentEnd = Math.max(cursor, slabEnd);
              const segmentCount = Math.max(0, segmentEnd - cursor + 1);
              const segmentEligibleStart = Math.max(cursor, targetFilms + 1);
              const eligibleCount = Math.max(0, segmentEnd - segmentEligibleStart + 1);
              slabAmount += eligibleCount * (slab ? Number(slab.rate_per_film) : baseRate);
              cursor = segmentEnd + 1;
            }
          }
          slabBonusAmount = slabAmount + eligibleFilms * Number(employeeRule.extra_quantity_bonus || 0);
          if (targetFilms > 0 && previousPeriodFilms < targetFilms && cumulativeFilms >= targetFilms) {
            targetBonusAmount = Number(employeeRule.target_bonus || 0);
          }
          specialBonusAmount = Number(employeeRule.special_bonus || 0);
          amount = slabBonusAmount + targetBonusAmount + specialBonusAmount;
          rate = eligibleFilms > 0 ? slabBonusAmount / eligibleFilms : baseRate;
          details = {
            rule_type: "employee_specific", rule_name: employeeRule.rule_name, applicable_period: period,
            period_start: periodStart, period_end: periodEnd, previous_period_films: previousPeriodFilms,
            current_film_quantity: filmQuantity, cumulative_films: cumulativeFilms,
            target_films: targetFilms, eligible_films: eligibleFilms, slabs,
            base_rate: baseRate, extra_quantity_bonus_per_film: Number(employeeRule.extra_quantity_bonus || 0),
            target_bonus: targetBonusAmount, special_bonus: specialBonusAmount,
          };
        }
        totalTeamAmount += amount;
        records.push({
          employee_id: person.id, incentive_date: incentiveDate, team_size: teamSize,
          film_quantity: filmQuantity, eligible_film_quantity: eligibleFilms, rate_per_film: rate,
          incentive_amount: amount, approval_status: "Draft", remarks: [job ? "Job: " + job : null,
            customer ? "Customer/Site: " + customer : null].filter(Boolean).join(" | ") || null,
          incentive_rule_id: ruleId, target_films: targetFilms, target_bonus_amount: targetBonusAmount,
          slab_bonus_amount: slabBonusAmount, special_bonus_amount: specialBonusAmount,
          calculation_details: details, source_key: sourceKey,
        });
      }
      if (action === "incentive_preview") {
        return json({ success: true, preview: true, team_total: totalTeamAmount,
          calculations: records.map((record: any) => ({
            employee_id: record.employee_id, eligible_films: record.eligible_film_quantity,
            incentive_amount: record.incentive_amount, target_bonus: record.target_bonus_amount,
            slab_bonus: record.slab_bonus_amount, special_bonus: record.special_bonus_amount,
            calculation_details: record.calculation_details,
          })) });
      }
      const { data, error } = await admin.from("incentive_entries")
        .insert(records).select("*,employees(employee_code,full_name)");
      if (error) throw error;
      return json({ success: true, incentives: data ?? [], per_person_amount: records[0]?.incentive_amount ?? 0,
        team_total: totalTeamAmount, calculations: records.map((record: any) => ({
          employee_id: record.employee_id, eligible_films: record.eligible_film_quantity,
          incentive_amount: record.incentive_amount, target_bonus: record.target_bonus_amount,
          slab_bonus: record.slab_bonus_amount, special_bonus: record.special_bonus_amount,
        })) }, 201);
    }

    if (action === "incentive_approve" || action === "incentive_reject") {
      const id = requiredText(body.id, "Incentive record ID", 60);
      const status = action === "incentive_approve" ? "Approved" : "Rejected";
      const { data, error } = await admin.from("incentive_entries").update({
        approval_status: status,
        approved_by: authData.user.id,
        approved_at: new Date().toISOString(),
        remarks: optionalText(body.remarks, 1000),
      }).eq("id", id).eq("approval_status", "Draft")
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
        .eq("payroll_period_id",period.id).order("payslip_number",{ascending:true});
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
          .eq("payroll_period_id", period.id).order("payslip_number",{ascending:true});
        if (error) throw error;
        const employeeIds = [...new Set((data ?? []).map((entry: any) => entry.employee_id).filter(Boolean))];
        const [yearText, monthText] = month.split("-");
        const yearNumber = Number(yearText), monthNumber = Number(monthText);
        const fyStartYear = monthNumber >= 4 ? yearNumber : yearNumber - 1;
        const financialYear = String(fyStartYear) + "-" + String(fyStartYear + 1).slice(-2);
        const [balancesResult, leaveResult] = await Promise.all([
          employeeIds.length ? admin.from("leave_balances")
            .select("employee_id,leave_type,opening_days,credited_days,used_days,adjusted_days")
            .in("employee_id", employeeIds).eq("financial_year", financialYear)
            .in("leave_type", ["CL", "SL", "EL"]) : Promise.resolve({ data: [], error: null }),
          employeeIds.length ? admin.from("leave_requests")
            .select("employee_id,start_date,end_date,total_days,status")
            .in("employee_id", employeeIds).eq("status", "Approved")
            .lte("start_date", endDate).gte("end_date", startDate) : Promise.resolve({ data: [], error: null }),
        ]);
        if (balancesResult.error) throw balancesResult.error;
        if (leaveResult.error) throw leaveResult.error;
        const leaveSummaryByEmployee = new Map<string, any>();
        for (const employeeId of employeeIds) {
          const ownBalances = (balancesResult.data ?? []).filter((row: any) => row.employee_id === employeeId);
          const entitlement = ownBalances.reduce((sum: number, row: any) =>
            sum + Number(row.opening_days || 0) + Number(row.credited_days || 0), 0);
          const balance = ownBalances.reduce((sum: number, row: any) =>
            sum + Number(row.opening_days || 0) + Number(row.credited_days || 0) +
              Number(row.adjusted_days || 0) - Number(row.used_days || 0), 0);
          const taken = (leaveResult.data ?? []).filter((row: any) => row.employee_id === employeeId)
            .reduce((sum: number, row: any) => {
              const overlapStart = row.start_date > startDate ? row.start_date : startDate;
              const overlapEnd = row.end_date < endDate ? row.end_date : endDate;
              if (overlapStart > overlapEnd) return sum;
              const totalSpan = Math.max(1, Math.floor((Date.parse(row.end_date + "T00:00:00Z") - Date.parse(row.start_date + "T00:00:00Z")) / 86400000) + 1);
              const overlapSpan = Math.floor((Date.parse(overlapEnd + "T00:00:00Z") - Date.parse(overlapStart + "T00:00:00Z")) / 86400000) + 1;
              return sum + Number(row.total_days || 0) * overlapSpan / totalSpan;
            }, 0);
          leaveSummaryByEmployee.set(employeeId, {
            total_entitlement: entitlement,
            balance_leave: Math.max(0, balance),
            leave_taken: taken,
          });
        }
        const entries = (data ?? []).map((entry: any) => ({
          ...entry, leave_summary: leaveSummaryByEmployee.get(entry.employee_id) ??
            { total_entitlement: 0, balance_leave: 0, leave_taken: 0 },
        }));
        return json({ success: true, period, entries });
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
        for (const row of payrollRows ?? []) {
          const employeeRow = Array.isArray(row.employees) ? row.employees[0] : row.employees;
          const code = employeeRow?.employee_code ?? row.employee_id.slice(0, 8).toUpperCase();
          const payslipNumber = "PNS/PS/" + financialYear + "/" + monthKey.replace("-", "") + "/" + code;
          const { error: slipError } = await admin.from("payroll_entries").update({ payslip_number: payslipNumber })
            .eq("id", row.id);
          if (slipError) throw slipError;
        }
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
        .select("id,employee_code,full_name,designation,fixed_monthly_salary,basic_salary,monthly_allowance,food_allowance_per_day,is_active")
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
      const foodAllowanceDays = (attendance ?? []).reduce((sum, row) =>
        sum + (row.attendance_status === "Present" || row.attendance_status === "Half Day" ? 1 : 0), 0);
      const approvedOtHours = (attendance ?? []).reduce((sum, row) =>
        sum + (Number(row.approved_overtime_minutes) || 0), 0) / 60;
      const { data: incentives, error: incentiveError } = await admin.from("incentive_entries")
        .select("incentive_amount").eq("employee_id", employee.id).eq("approval_status", "Approved")
        .gte("incentive_date", startDate).lte("incentive_date", endDate);
      if (incentiveError) throw incentiveError;
      const approvedIncentive = (incentives ?? []).reduce((sum, row) => sum + Number(row.incentive_amount || 0), 0);
      const weeklyOffDays = (attendance ?? []).reduce((sum, row) =>
        sum + (row.attendance_status === "Weekly Off" ? 1 : 0), 0);
      const { data: weeklyOffConfig, error: weeklyOffConfigError } = await admin.from("weekly_off_category_lumpsum_config")
        .select("lumpsum_amount").eq("category", employee.designation || "Uncategorized").eq("is_active", true).maybeSingle();
      if (weeklyOffConfigError) throw weeklyOffConfigError;
      const weeklyOffLumpsumRate = Number(weeklyOffConfig?.lumpsum_amount || 0);
      const weeklyOffLumpsumAmount = weeklyOffDays * weeklyOffLumpsumRate;

      const { data: approvedEncashments, error: encashmentError } = await admin.from("leave_encashments")
        .select("id,encashment_amount")
        .eq("employee_id", employee.id).eq("status", "Approved").is("payroll_entry_id", null);
      if (encashmentError) throw encashmentError;
      const leaveEncashmentAmount = (approvedEncashments ?? []).reduce((sum:any, row:any) => sum + Number(row.encashment_amount || 0), 0);

      if (action === "payroll_preview") {
        return json({ success: true, employee: { employee_id: employee.employee_code, employee_name: employee.full_name },
          leave_encashment_amount: leaveEncashmentAmount, leave_encashment_count: (approvedEncashments ?? []).length,
          fixed_salary: Number(employee.fixed_monthly_salary || 0), basic_salary: Number(employee.basic_salary || (Number(employee.monthly_allowance || 0) === 0 ? employee.fixed_monthly_salary : 0) || 0),
          monthly_allowance: Number(employee.monthly_allowance || 0), food_allowance_per_day: Number(employee.food_allowance_per_day || 0),
          food_allowance_days: foodAllowanceDays, paid_days: paidDays,
          weekly_off_days: weeklyOffDays, weekly_off_lumpsum_rate: weeklyOffLumpsumRate, weekly_off_lumpsum_amount: weeklyOffLumpsumAmount,
          approved_overtime_hours: approvedOtHours, approved_incentive: approvedIncentive,
          attendance_records: (attendance ?? []).length });
      }

      const basicSalary = Number(body.basic_salary ?? employee.basic_salary ?? employee.fixed_monthly_salary ?? 0);
      const monthlyAllowance = Number(body.monthly_allowance ?? employee.monthly_allowance ?? 0);
      const foodAllowanceRate = Number(body.food_allowance_rate ?? employee.food_allowance_per_day ?? 0);
      const foodDays = foodAllowanceDays;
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
      const earnedBasic = basicSalary * paidDays / payableDays;
      const earnedAllowance = monthlyAllowance * paidDays / payableDays;
      const foodAllowanceAmount = foodAllowanceRate * foodDays;
      const earnedSalary = earnedBasic + earnedAllowance;
      const overtimeAmount = approvedOtHours * overtimeRate;
      const weeklyOffLumpsumOverride = Number(body.weekly_off_lumpsum_amount ?? 0);
      if (!Number.isFinite(weeklyOffLumpsumOverride) || weeklyOffLumpsumOverride < 0 || weeklyOffLumpsumOverride > 100000000) throw new Error("Weekly Off Lumpsum amount is invalid.");
      const grossAmount = earnedSalary + foodAllowanceAmount + overtimeAmount + approvedIncentive + weeklyOffLumpsumOverride + leaveEncashmentAmount;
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
        payroll_period_id: period.id, employee_id: employee.id, fixed_salary: basicSalary + monthlyAllowance,
        basic_salary: basicSalary, monthly_allowance: monthlyAllowance, food_allowance_rate: foodAllowanceRate,
        food_allowance_days: foodDays, food_allowance_amount: foodAllowanceAmount,
        weekly_off_lumpsum_amount: weeklyOffLumpsumOverride,
        payable_days: payableDays, paid_days: paidDays, overtime_hours: approvedOtHours,
        overtime_rate: overtimeRate, incentive_amount: approvedIncentive, advance_recovery: advanceRecovery,
        pf_deduction: pf, esi_deduction: esi, professional_tax: pt, tds_deduction: tds,
        other_deductions: other, leave_encashment_amount: leaveEncashmentAmount, gross_amount: grossAmount, net_amount: netAmount,
        payment_status: "Pending", remarks: optionalText(body.remarks, 500),
      }, { onConflict: "payroll_period_id,employee_id" })
        .select("*,employees(employee_code,full_name)").single();
      if (saveError) throw saveError;
      if ((approvedEncashments ?? []).length) {
        const { error: linkError } = await admin.from("leave_encashments")
          .update({ payroll_entry_id: saved.id, updated_at: new Date().toISOString() })
          .in("id", (approvedEncashments ?? []).map((x:any)=>x.id)).is("payroll_entry_id", null);
        if (linkError) throw linkError;
      }
      return json({ success: true, period, entry: saved, calculation: {
        earned_salary: earnedSalary, earned_basic: earnedBasic, earned_allowance: earnedAllowance,
        food_allowance_amount: foodAllowanceAmount, weekly_off_lumpsum_amount: weeklyOffLumpsumOverride, overtime_amount: overtimeAmount, incentive_amount: approvedIncentive,
        leave_encashment_amount: leaveEncashmentAmount, gross_amount: grossAmount, total_deductions: deductions, net_amount: netAmount,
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
          .select("id,document_type,document_number,document_date,due_date,due_days,subtotal,cgst_amount,sgst_amount,igst_amount,tds_amount,total_amount,received_amount,balance_amount,status,customers(id,customer_name,customer_code)")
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
      const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
      const customers = (customersRes.data ?? []).map((customer) => {
        const ownInvoices = invoices.filter((x) => {
          const c = Array.isArray(x.customers) ? x.customers[0] : x.customers;
          return c?.id === customer.id;
        });
        const outstandingInvoices = ownInvoices.filter((x) =>
          ["Tax Invoice", "External Invoice"].includes(x.document_type) &&
          ["Issued", "Partially Paid", "Part Paid", "Overdue"].includes(x.status) && Number(x.balance_amount) > 0);
        const aging = { current: 0, days_1_30: 0, days_31_60: 0, days_61_90: 0, over_90: 0 };
        for (const invoice of outstandingInvoices) {
          const due = invoice.due_date || invoice.document_date;
          const days = Math.max(0, Math.floor((Date.parse(today + "T00:00:00Z") - Date.parse(due + "T00:00:00Z")) / 86400000));
          const key = days === 0 ? "current" : days <= 30 ? "days_1_30" :
            days <= 60 ? "days_31_60" : days <= 90 ? "days_61_90" : "over_90";
          aging[key] += Number(invoice.balance_amount || 0);
        }
        const invoiced = ownInvoices.filter(x =>
          ["Tax Invoice", "External Invoice"].includes(x.document_type) && !["Draft", "Cancelled"].includes(x.status));
        const invoicedAmount = invoiced.reduce((n,x)=>n+Number(x.total_amount||0),0);
        const receivedAmount = invoiced.reduce((n,x)=>n+Number(x.received_amount||0),0);
        const outstandingAmount = outstandingInvoices.reduce((n,x)=>n+Number(x.balance_amount||0),0);
        const jobCostTotal = costByCustomer.get(customer.id) ?? 0;
        return { ...customer, invoice_count: invoiced.length, invoiced_amount: invoicedAmount,
          received_amount: receivedAmount, outstanding_amount: outstandingAmount, aging,
          job_cost_total: jobCostTotal, estimated_customer_contribution: invoicedAmount - jobCostTotal };
      });
      const invoiceDetails = invoices.map((invoice: any) => {
        const dueDate = invoice.due_date || invoice.document_date;
        const overdueDays = Number(invoice.balance_amount || 0) > 0 && dueDate < today
          ? Math.floor((Date.parse(today + "T00:00:00Z") - Date.parse(dueDate + "T00:00:00Z")) / 86400000) : 0;
        const paymentStatus = Number(invoice.balance_amount || 0) <= 0 ? "Paid" :
          overdueDays > 0 ? "Overdue" :
          Number(invoice.received_amount || 0) > 0 ? "Part Payment" : "Pending";
        return { ...invoice, overdue_days: overdueDays, payment_status: paymentStatus };
      });
      return json({ success: true, customers, invoices: invoiceDetails, receipts });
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

    if (action === "rt_report_next_number") {
      const reportDate = validDate(requiredText(body.report_date, "Report date", 10), "Report Date", true)!;
      const parsed = new Date(reportDate + "T00:00:00Z");
      const year = parsed.getUTCMonth() >= 3 ? parsed.getUTCFullYear() : parsed.getUTCFullYear() - 1;
      const { data, error } = await admin.rpc("erp_next_document_number", { p_document_type: "RT_REPORT", p_year: year });
      if (error) throw error;
      return json({ success: true, report_number: data });
    }

    if (["rt_report_save", "rt_report_review_update", "rt_report_next_number"].includes(action)) {
      throw new Error("RT Reports and QC are prepared in the external RT reporting platform. Historical ERP records are retained for reference.");
    }

    if (["invoice_save", "invoice_issue", "invoice_next_number"].includes(action)) {
      throw new Error("Tax invoice creation and issue are disabled in this ERP. Use the external invoice platform and record the details in Invoice Tracking.");
    }

    if (action === "invoice_tracking_create") {
      const customerId = requiredText(body.customer_id, "Customer", 80);
      const invoiceNumber = requiredText(body.invoice_number, "Invoice Number", 60);
      const invoiceDate = validDate(requiredText(body.invoice_date, "Invoice Date", 10), "Invoice Date", true)!;
      const invoiceAmount = Number(body.invoice_amount);
      const dueDays = Number(body.due_days);
      if (!Number.isFinite(invoiceAmount) || invoiceAmount <= 0 || invoiceAmount > 1000000000) {
        throw new Error("Invoice Amount must be a valid positive amount.");
      }
      if (!Number.isInteger(dueDays) || dueDays < 0 || dueDays > 3650) {
        throw new Error("Due Days must be a whole number between 0 and 3650.");
      }
      const { data: customer, error: customerError } = await admin.from("customers")
        .select("id,customer_code,customer_name").eq("id", customerId).eq("is_active", true).maybeSingle();
      if (customerError) throw customerError;
      if (!customer) throw new Error("Select an active customer from Customer Master.");
      const due = new Date(invoiceDate + "T00:00:00Z");
      due.setUTCDate(due.getUTCDate() + dueDays);
      const dueDate = due.toISOString().slice(0, 10);
      const { data, error } = await admin.from("invoice_documents").insert({
        document_type: "External Invoice", document_number: invoiceNumber,
        document_date: invoiceDate, due_date: dueDate, due_days: dueDays,
        customer_id: customer.id, subtotal: invoiceAmount,
        cgst_amount: 0, sgst_amount: 0, igst_amount: 0, tds_rate: 0, tds_amount: 0,
        total_amount: invoiceAmount, received_amount: 0, balance_amount: invoiceAmount,
        status: "Issued", notes: optionalText(body.remarks, 1000),
      }).select("*,customers(customer_code,customer_name)").single();
      if (error) throw error;
      return json({ success: true, invoice: data }, 201);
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
      const intraState = !!place && !!company?.state && place.trim().toLowerCase() === company.state.trim().toLowerCase();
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
        spot: optionalText(f.spot, 40), sensitivity: optionalText(f.sensitivity, 120),
        diqi: f.diqi === "" || f.diqi == null ? null : Number(f.diqi),
        density_min: f.density_min === "" || f.density_min == null ? null : Number(f.density_min),
        density_max: f.density_max === "" || f.density_max == null ? null : Number(f.density_max),
        observation: optionalText(f.observation, 160), film_size: optionalText(f.film_size, 40),
        radiograph_identification: optionalText(f.radiograph_identification, 200),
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
        .select("*,customers(customer_name),customer_sites(site_name),rt_report_films(*)")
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
      }));
      if (cleanFilms.some((f: any) => f.density !== null && (!Number.isFinite(f.density) || f.density < 0))) throw new Error("Film density must be a valid non-negative number.");
      const { data: report, error: reportError } = await admin.from("rt_reports").insert({
        report_number: reportNumber, report_date: reportDate, job_id: jobId, customer_id: customer.id,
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
      const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
      const [
        employeesRes, attendanceRes, leaveRes, periodRes, incentivesRes,
        jobsRes, reportsRes, invoicesRes, balancesRes, todayAttendanceRes, overdueInvoicesRes, portfolioInvoicesRes, jobFinancialsRes, pendingLeaveCountRes
      ] = await Promise.all([
        admin.from("employees").select("id,employee_code,full_name,is_active,fixed_monthly_salary").order("employee_code"),
        admin.from("attendance_records").select("attendance_status,worked_minutes,approved_overtime_minutes,employees(employee_code,full_name)").gte("attendance_date",from).lte("attendance_date",to),
        admin.from("leave_requests").select("id,request_number,leave_type,start_date,end_date,total_days,status,employees(employee_code,full_name)").lte("start_date",to).gte("end_date",from),
        admin.from("payroll_periods").select("id,period_name,status").eq("period_name",month).maybeSingle(),
        admin.from("incentive_entries").select("incentive_amount,approval_status,film_quantity,eligible_film_quantity").gte("incentive_date",from).lte("incentive_date",to),
        admin.from("rt_jobs").select("id,job_number,project_name,status,priority,planned_date").gte("planned_date",from).lte("planned_date",to),
        admin.from("rt_reports").select("id,report_number,overall_result,report_date").gte("report_date",from).lte("report_date",to),
        admin.from("invoice_documents").select("id,document_type,document_number,total_amount,balance_amount,status").gte("document_date",from).lte("document_date",to),
        admin.from("leave_balances").select("leave_type,opening_days,credited_days,used_days,adjusted_days,employees(employee_code,full_name)"),
        admin.from("attendance_records").select("attendance_status").eq("attendance_date", today),
        admin.from("invoice_documents").select("id,document_type,total_amount,received_amount,balance_amount,due_date,status").in("document_type", ["Tax Invoice","External Invoice"]).gt("balance_amount", 0).lt("due_date", today).in("status", ["Issued","Partially Paid","Part Paid","Overdue"]),
        admin.from("invoice_documents").select("id,document_type,total_amount,received_amount,balance_amount,status").in("document_type", ["Tax Invoice","External Invoice"]).not("status", "in", "(Draft,Cancelled)"),
        admin.from("rt_job_cost_entries").select("entry_type,amount"),
        admin.from("leave_requests").select("id", { count: "exact", head: true }).eq("status", "Pending")
      ]);
      for (const result of [employeesRes,attendanceRes,leaveRes,periodRes,incentivesRes,jobsRes,reportsRes,invoicesRes,balancesRes,todayAttendanceRes,overdueInvoicesRes,portfolioInvoicesRes,jobFinancialsRes,pendingLeaveCountRes]) {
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
      const portfolioRows=portfolioInvoicesRes.data??[];
      const overdueRows=overdueInvoicesRes.data??[];
      const jobFinancials=jobFinancialsRes.data??[];
      const businessRevenue=sum(jobFinancials.filter(x=>x.entry_type==="Revenue"),"amount");
      const businessCosts=sum(jobFinancials.filter(x=>x.entry_type==="Cost"),"amount");
      const portfolioTotal=sum(portfolioRows,"total_amount");
      const portfolioReceived=sum(portfolioRows,"received_amount");
      return json({success:true,month,range:{from,to},
        employees:{active:employees.filter(x=>x.is_active).length,inactive:employees.filter(x=>!x.is_active).length,total:employees.length},
        attendance:{records:attendance.length,today_records:(todayAttendanceRes.data??[]).length,today_summary:(todayAttendanceRes.data??[]).reduce((acc:any,row:any)=>{acc[row.attendance_status]=(acc[row.attendance_status]||0)+1;return acc;},{}),summary:attendanceSummary,approved_overtime_hours:sum(attendance,"approved_overtime_minutes")/60},
        leave:{requests:leaveRequests.length,pending:leaveRequests.filter(x=>x.status==="Pending").length,pending_all:pendingLeaveCountRes.count??0,approved:leaveRequests.filter(x=>x.status==="Approved").length,rejected:leaveRequests.filter(x=>x.status==="Rejected").length,days:sum(leaveRequests.filter(x=>x.status==="Approved"),"total_days"),items:leaveRequests},
        leave_balances:balancesRes.data??[],
        payroll:{period:payrollPeriod,employees:payroll.length,gross:sum(payroll,"gross_amount"),net:sum(payroll,"net_amount"),paid:sum(payroll,"paid_amount"),outstanding:sum(payroll,"outstanding_amount"),entries:payroll},
        incentives:{entries:(incentivesRes.data??[]).length,approved_amount:sum((incentivesRes.data??[]).filter(x=>x.approval_status==="Approved"),"incentive_amount"),films:sum(incentivesRes.data??[],"film_quantity"),eligible_films:sum(incentivesRes.data??[],"eligible_film_quantity")},
        operations:{jobs:(jobsRes.data??[]).length,completed_jobs:(jobsRes.data??[]).filter(x=>x.status==="Completed").length,rt_reports:(reportsRes.data??[]).length,accepted_reports:(reportsRes.data??[]).filter(x=>x.overall_result==="Accepted").length,jobs_list:jobsRes.data??[],reports_list:reportsRes.data??[]},
        invoices:{count:invoiceRows.length,total:sum(invoiceRows,"total_amount"),outstanding:sum(portfolioRows,"balance_amount"),overdue_count:overdueRows.length,overdue_amount:sum(overdueRows,"balance_amount"),portfolio_total:portfolioTotal,portfolio_received:portfolioReceived,collection_rate:portfolioTotal>0?portfolioReceived/portfolioTotal*100:0,items:invoiceRows},
        business_performance:{recorded_revenue:businessRevenue,recorded_costs:businessCosts,profit_loss:businessRevenue-businessCosts,records:jobFinancials.length}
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


    if (action === "work_program_list") {
      const [programsRes, stockItemsRes, receiptsRes] = await Promise.all([
        admin.from("work_programs").select("*,work_program_film_lines(*,customers(customer_name)),work_program_operators(*,employees(employee_code,full_name))").order("created_at",{ascending:true,referencedTable:"work_program_film_lines"}).order("program_date",{ascending:false}).order("created_at",{ascending:false}).limit(500),
        admin.from("film_stock_items").select("*").eq("is_active",true),
        admin.from("film_stock_movements").select("*").eq("movement_type","Receipt").order("movement_date",{ascending:false}).limit(1000)
      ]);
      for (const r of [programsRes,stockItemsRes,receiptsRes]) if(r.error) throw r.error;
      const stockItems=stockItemsRes.data??[];
      const stock=await Promise.all(stockItems.map(async (item:any)=>{
        const {data,error}=await admin.from("film_stock_movements").select("movement_type,quantity_area_sq_in,quantity_sheets").eq("film_stock_item_id",item.id);
        if(error) throw error;
        const area=Number(item.opening_area_sq_in||Number(item.opening_sheets||0)*180)+(data??[]).reduce((sum:number,m:any)=>sum+(["Receipt","Return","Adjustment In"].includes(m.movement_type)?1:-1)*Number(m.quantity_area_sq_in||Number(m.quantity_sheets||0)*180),0);
        return {...item,available_area_sq_in:Math.max(0,area),available_raw_sheets:Math.max(0,area/180)};
      }));
      return json({success:true,programs:programsRes.data??[],film_stock:stock,stock_receipts:receiptsRes.data??[]});
    }

    if (action === "work_program_save") {
      const mode=requiredText(body.operator_mode,"Operator Mode",20);
      if(!["Single","Team","DRT"].includes(mode)) throw new Error("Operator Mode must be Single, Team or DRT.");
      const operators=Array.isArray(body.operators)?[...new Set(body.operators.map((x:any)=>requiredText(x,"Operator Employee ID",30)))]:[];
      if(!operators.length||(mode==="Single"&&operators.length!==1)) throw new Error("Assign employee(s) according to Operator Mode.");
      const employeesRes=await admin.from("employees").select("id,employee_code,full_name").eq("is_active",true).in("employee_code",operators);
      if(employeesRes.error) throw employeesRes.error;
      const employeeMap=new Map((employeesRes.data??[]).map((x:any)=>[x.employee_code,x]));
      if(employeeMap.size!==operators.length) throw new Error("One or more assigned employees are inactive or missing.");
      const programDate=mode==="DRT"?(new Date().toISOString().slice(0,10)):validDate(body.program_date,"Program Date",true)!;
      const programPrefix="PNS/WP/"+programDate.slice(0,4)+"/";
      // Derive the next sequence from the highest existing number for this year,
      // not the most recently created row (which may belong to another year or be stale).
      const numberRes=await admin.from("work_programs").select("program_number")
        .like("program_number",programPrefix+"%").order("program_number",{ascending:false}).limit(1);
      if(numberRes.error) throw numberRes.error;
      const latest=numberRes.data?.[0]?.program_number||"";
      const seqMatch=latest.match(/(\d+)$/);
      const next=String((seqMatch?Number(seqMatch[1]):0)+1).padStart(4,"0");
      const programNumber=programPrefix+next;
      if(mode==="DRT"){
        const total=Number(body.total_films_for_developing);
        if(!Number.isSafeInteger(total)||total<0||total>1000000) throw new Error("Total Films for Developing must be a whole number from 0 to 1,000,000.");
        const {data:program,error:programError}=await admin.from("work_programs").insert({
          program_number:programNumber,program_date:programDate,activity:"DRT Developing",
          source_activity_ci:0,equipment_serial_number:"DRT",operator_mode:"DRT",
          total_films_for_developing:total,status:"Assigned",created_by:authData.user.id
        }).select("*").single();
        if(programError) throw programError;
        const operatorRows=operators.map((code:string)=>({work_program_id:program.id,employee_id:employeeMap.get(code).id}));
        const operatorWrite=await admin.from("work_program_operators").insert(operatorRows);
        if(operatorWrite.error){await admin.from("work_programs").delete().eq("id",program.id);throw operatorWrite.error;}
        const submissionRows=operators.map((code:string)=>({work_program_id:program.id,employee_id:employeeMap.get(code).id,status:"Assigned"}));
        const submissionWrite=await admin.from("work_program_drt_submissions").insert(submissionRows);
        if(submissionWrite.error){await admin.from("work_programs").delete().eq("id",program.id);throw submissionWrite.error;}
        return json({success:true,program:{...program,operators}},201);
      }
      const activity=requiredText(body.activity,"Activity",120);
      const sourceCi=Number(body.source_activity_ci);
      if(!Number.isFinite(sourceCi)||sourceCi<=0) throw new Error("Source Activity must be greater than zero.");
      const equipment=requiredText(body.equipment_serial_number,"Equipment Sr. No.",100);
      const rawLines=Array.isArray(body.lines)?body.lines:[];
      if(!rawLines.length||rawLines.length>100) throw new Error("Add between 1 and 100 company film lines.");
      const parsedLines=rawLines.map((x:any)=>{
        const customerName=requiredText(x.customer_name,"Company",160),filmSize=requiredText(x.film_size,"Film Size",40);
        const plant=Number(x.plant_quantity),planned=Number(x.planned_quantity),exposed=Number(x.exposed_quantity??0);
        if(!Number.isSafeInteger(plant)||plant<1||!Number.isSafeInteger(planned)||planned<1||!Number.isSafeInteger(exposed)||exposed<0||exposed>planned) throw new Error("Plant, Planned and Actual Exposed quantities must be whole numbers; actual cannot exceed planned.");
        return {customerName,filmSize,plant,planned,exposed};
      });
      const groupedLines=new Map<string,typeof parsedLines[number]>();
      for(const line of parsedLines){const key=line.customerName.trim().toLocaleLowerCase()+"|"+line.filmSize.trim().toLocaleLowerCase();const prior=groupedLines.get(key);if(prior){prior.plant+=line.plant;prior.planned+=line.planned;prior.exposed+=line.exposed;}else groupedLines.set(key,{...line});}
      const lines=[...groupedLines.values()];
      const customersRes=await admin.from("customers").select("id,customer_name").in("customer_name",lines.map(x=>x.customerName));
      if(customersRes.error) throw customersRes.error;
      const customerMap=new Map((customersRes.data??[]).map((x:any)=>[x.customer_name,x.id]));
      for(const line of lines) if(!customerMap.has(line.customerName)) throw new Error("Company not found in Customer Master: "+line.customerName);
      const {data:program,error:programError}=await admin.from("work_programs").insert({program_number:programNumber,program_date:programDate,activity,source_activity_ci:sourceCi,equipment_serial_number:equipment,operator_mode:mode,status:"Assigned",remarks:optionalText(body.remarks,1000),created_by:authData.user.id}).select("*").single();
      if(programError) throw programError;
      const lineRows=lines.map((x:any)=>({work_program_id:program.id,customer_id:customerMap.get(x.customerName),film_size:x.filmSize,plant_quantity:x.plant,planned_quantity:x.planned,exposed_quantity:x.exposed}));
      const lineWrite=await admin.from("work_program_film_lines").insert(lineRows).select("*");
      if(lineWrite.error){await admin.from("work_programs").delete().eq("id",program.id);throw lineWrite.error;}
      const operatorRows=operators.map((code:string)=>({work_program_id:program.id,employee_id:employeeMap.get(code).id}));
      const operatorWrite=await admin.from("work_program_operators").insert(operatorRows);
      if(operatorWrite.error){await admin.from("work_program_film_lines").delete().eq("work_program_id",program.id);await admin.from("work_programs").delete().eq("id",program.id);throw operatorWrite.error;}
      return json({success:true,program:{...program,work_program_film_lines:lineWrite.data}},201);
    }

    if (action === "drt_work_program_review_list") {
      const {data,error}=await admin.from("work_program_drt_submissions")
        .select("id,work_program_id,employee_id,developed_films,status,submitted_at,approved_at,owner_remarks,work_programs(program_number,total_films_for_developing,created_at),employees(employee_code,full_name)")
        .order("created_at",{ascending:false}).limit(500);
      if(error) throw error;
      return json({success:true,submissions:data??[]});
    }
    if (action === "drt_work_program_review") {
      const id=requiredText(body.id,"DRT submission ID",60);
      const quantity=Number(body.developed_films);
      if(!Number.isSafeInteger(quantity)||quantity<0||quantity>1000000) throw new Error("Developed Films must be a non-negative whole number.");
      const {data:prior,error:priorError}=await admin.from("work_program_drt_submissions")
        .select("id,status,work_program_id,work_programs(total_films_for_developing)").eq("id",id).maybeSingle();
      if(priorError) throw priorError;if(!prior) throw new Error("DRT submission not found.");
      const total=Number((prior as any).work_programs?.total_films_for_developing??0);
      if(quantity>total) throw new Error("Developed Films cannot exceed Total Films for Developing.");
      const {data:teamRows,error:teamError}=await admin.from("work_program_drt_submissions").select("id,developed_films").eq("work_program_id",prior.work_program_id).neq("id",id);
      if(teamError) throw teamError;
      const teamTotal=(teamRows??[]).reduce((sum:number,row:any)=>sum+Number(row.developed_films||0),0)+quantity;
      if(teamTotal>total) throw new Error("Combined DRT operators' Developed Films cannot exceed Total Films for Developing.");
      const approve=body.decision==="Approve";
      const patch:any={developed_films:quantity,updated_at:new Date().toISOString()};
      if(approve){patch.status="Approved";patch.approved_by=authData.user.id;patch.approved_at=new Date().toISOString();}
      const {data,error}=await admin.from("work_program_drt_submissions").update(patch).eq("id",id).select("*").single();
      if(error) throw error;
      return json({success:true,submission:data});
    }

    if (action === "work_program_exposure_update") {
      const programId=requiredText(body.program_id,"Work Program ID",60);
      const lines=Array.isArray(body.lines)?body.lines:[];
      if(!lines.length) throw new Error("At least one film line is required.");
      const {data:program,error:programError}=await admin.from("work_programs").select("id,status").eq("id",programId).maybeSingle();
      if(programError) throw programError;if(!program) throw new Error("Work Program not found.");
      for(const line of lines){
        const id=requiredText(line.id,"Film Line ID",60),qty=Number(line.exposed_quantity);
        if(!Number.isSafeInteger(qty)||qty<0) throw new Error("Actual exposed quantity must be a non-negative whole number.");
        const {data:existing,error}=await admin.from("work_program_film_lines").select("id,planned_quantity").eq("id",id).eq("work_program_id",programId).maybeSingle();
        if(error) throw error;if(!existing) throw new Error("Film line does not belong to this Work Program.");
        if(qty>Number(existing.planned_quantity)) throw new Error("Actual Exposed Qty cannot exceed Planned Film Qty.");
        const {error:updateError}=await admin.from("work_program_film_lines").update({exposed_quantity:qty,updated_at:new Date().toISOString()}).eq("id",id);
        if(updateError) throw updateError;
      }
      return json({success:true,updated_lines:lines.length});
    }

    if (action === "work_program_update") {
      const programId=requiredText(body.program_id,"Work Program ID",60);
      const programDate=validDate(body.program_date,"Program Date",true)!;
      const activity=requiredText(body.activity,"Activity",120);
      const sourceCi=Number(body.source_activity_ci);
      if(!Number.isFinite(sourceCi)||sourceCi<=0) throw new Error("Source Activity must be greater than zero.");
      const equipment=requiredText(body.equipment_serial_number,"Equipment Sr. No.",100);
      const hasLines=Array.isArray(body.lines);
      const rawLines=hasLines?body.lines:[];
      if(hasLines&&(!rawLines.length||rawLines.length>100)) throw new Error("Add between 1 and 100 company film lines.");
      const {data:existing,error:readError}=await admin.from("work_programs").select("id,program_number,operator_mode").eq("id",programId).maybeSingle();
      if(readError) throw readError;
      if(!existing) throw new Error("Work Program not found.");
      if(existing.operator_mode==="DRT") throw new Error("DRT program editing is not supported.");
      const mode=requiredText(body.operator_mode||existing.operator_mode,"Operator Mode",20);
      if(!["Single","Team"].includes(mode)) throw new Error("Operator Mode must be Single or Team.");
      const operatorCodes=Array.isArray(body.operators)?[...new Set(body.operators.map((x:any)=>requiredText(x,"Operator Employee ID",30)))]:[];
      if(!operatorCodes.length||(mode==="Single"&&operatorCodes.length!==1)) throw new Error("Assign employee(s) according to Operator Mode.");
      const employeeRes=await admin.from("employees").select("id,employee_code").eq("is_active",true).in("employee_code",operatorCodes);
      if(employeeRes.error) throw employeeRes.error;
      const employeeMap=new Map((employeeRes.data??[]).map((x:any)=>[x.employee_code,x.id]));
      if(employeeMap.size!==operatorCodes.length) throw new Error("One or more assigned employees are inactive or missing.");
      const parsed=rawLines.map((x:any)=>{
        const customerName=requiredText(x.customer_name,"Company",160),filmSize=requiredText(x.film_size,"Film Size",40);
        const plant=Number(x.plant_quantity??1),planned=Number(x.planned_quantity),exposed=Number(x.exposed_quantity??0);
        if(!Number.isSafeInteger(plant)||plant<1||!Number.isSafeInteger(planned)||planned<1||!Number.isSafeInteger(exposed)||exposed<0||exposed>planned) throw new Error("Plant, Planned and Actual Exposed quantities must be whole numbers; actual cannot exceed planned.");
        return {id:optionalText(x.id,60),customerName,filmSize,plant,planned,exposed};
      });
      const customersRes=parsed.length?await admin.from("customers").select("id,customer_name").in("customer_name",[...new Set(parsed.map((x:any)=>x.customerName))]):{data:[],error:null};
      if(customersRes.error) throw customersRes.error;
      const customerMap=new Map((customersRes.data??[]).map((x:any)=>[x.customer_name,x.id]));
      for(const line of parsed) if(!customerMap.has(line.customerName)) throw new Error("Company not found in Customer Master: "+line.customerName);
      const {data:oldLines,error:oldError}=parsed.length?await admin.from("work_program_film_lines").select("id,exposed_quantity").eq("work_program_id",programId):{data:[],error:null};
      if(oldError) throw oldError;
      const oldIds=new Set((oldLines??[]).map((x:any)=>x.id));
      const keepIds=new Set(parsed.filter((x:any)=>x.id).map((x:any)=>x.id));
      for(const line of parsed) if(line.id&&!oldIds.has(line.id)) throw new Error("A film line does not belong to this Work Program.");
      const removeIds=[...(oldIds)].filter(id=>!keepIds.has(id));
      if(parsed.length&&removeIds.length){
        const {data:linked,error:linkedError}=await admin.from("work_program_actual_submissions").select("id").in("film_line_id",removeIds).limit(1);
        if(linkedError) throw linkedError;
        if((linked??[]).length) throw new Error("A removed film line has employee actual submissions. Keep that line and set its planned quantity instead.");
        const {data:used,error:usedError}=await admin.from("work_program_film_lines").select("id,exposed_quantity").in("id",removeIds);
        if(usedError) throw usedError;
        if((used??[]).some((x:any)=>Number(x.exposed_quantity||0)>0)) throw new Error("A film line with actual exposed quantity cannot be removed.");
      }
      const now=new Date().toISOString();
      const {data:program,error}=await admin.from("work_programs").update({operator_mode:mode,program_date:programDate,activity,source_activity_ci:sourceCi,equipment_serial_number:equipment,remarks:optionalText(body.remarks,1000),updated_at:now}).eq("id",programId).select("*").single();
      if(error) throw error;
      const {error:operatorDeleteError}=await admin.from("work_program_operators").delete().eq("work_program_id",programId);
      if(operatorDeleteError) throw operatorDeleteError;
      const operatorRows=operatorCodes.map((code:string)=>({work_program_id:programId,employee_id:employeeMap.get(code)}));
      const {error:operatorInsertError}=await admin.from("work_program_operators").insert(operatorRows);
      if(operatorInsertError) throw operatorInsertError;
      if(hasLines) for(const line of parsed){
        const row={customer_id:customerMap.get(line.customerName),film_size:line.filmSize,plant_quantity:line.plant,planned_quantity:line.planned,exposed_quantity:line.exposed,updated_at:now};
        const write=line.id
          ? await admin.from("work_program_film_lines").update(row).eq("id",line.id).eq("work_program_id",programId)
          : await admin.from("work_program_film_lines").insert({...row,work_program_id:programId});
        if(write.error) throw write.error;
      }
      if(hasLines&&removeIds.length){
        const {error:deleteError}=await admin.from("work_program_film_lines").delete().in("id",removeIds).eq("work_program_id",programId);
        if(deleteError) throw deleteError;
      }
      const {data:updatedLines,error:linesError}=await admin.from("work_program_film_lines").select("*,customers(customer_name)").eq("work_program_id",programId);
      if(linesError) throw linesError;
      return json({success:true,program:{...program,work_program_film_lines:updatedLines??[]}});
    }

    if (action === "work_program_delete") {
      const programId=requiredText(body.program_id,"Work Program ID",60);
      const {data:existing,error:readError}=await admin.from("work_programs").select("id,program_number").eq("id",programId).maybeSingle();
      if(readError) throw readError;
      if(!existing) throw new Error("Work Program not found or already deleted.");
      const {data:deleted,error:deleteError}=await admin.from("work_programs").delete().eq("id",programId).select("id").maybeSingle();
      if(deleteError) throw new Error("Program cannot be deleted because linked records may still exist. "+deleteError.message);
      if(!deleted) throw new Error("Work Program was not deleted.");
      return json({success:true,deleted_program_id:programId,program_number:existing.program_number});
    }

    if (action === "work_program_complete") {
      const programId=requiredText(body.program_id,"Work Program ID",60);
      const {data,error}=await admin.from("work_programs").update({status:"Completed",completed_by:authData.user.id,completed_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq("id",programId).select("*").single();
      if(error) throw error;
      return json({success:true,program:data});
    }

    if (action === "work_actual_review_list") {
      const {data,error}=await admin.from("work_program_actual_submissions").select("*,work_programs(program_number,program_date),work_program_film_lines(film_size,planned_quantity,customers(customer_name)),employees:employees!work_program_actual_submissions_submitted_by_employee_id_fkey(employee_code,full_name)").order("created_at",{ascending:false}).limit(1000);
      if(error) throw error;
      return json({success:true,submissions:data??[]});
    }

    if (action === "work_actual_review") {
      const submissionId=requiredText(body.submission_id,"Submission ID",60);
      const decision=requiredText(body.decision,"Decision",20);
      if(!["Approve","Edit"].includes(decision)) throw new Error("Decision must be Approve or Edit.");
      const qty=Number(body.actual_quantity),reshootQty=Number(body.reshoot_quantity??0);
      if(!Number.isSafeInteger(qty)||qty<0) throw new Error("Actual Quantity must be a non-negative whole number.");
      if(!Number.isSafeInteger(reshootQty)||reshootQty<0) throw new Error("Reshoot Quantity must be a non-negative whole number.");
      const {data:submission,error:readError}=await admin.from("work_program_actual_submissions").select("id,actual_quantity,reshoot_quantity,status,film_line_id,work_program_id,submitted_by_employee_id").eq("id",submissionId).maybeSingle();
      if(readError) throw readError;if(!submission) throw new Error("Actual Quantity submission not found.");
      const {data:line,error:lineError}=await admin.from("work_program_film_lines").select("id,planned_quantity").eq("id",submission.film_line_id).maybeSingle();
      if(lineError) throw lineError;if(!line) throw new Error("Related film line not found.");
      if(qty>Number(line.planned_quantity)) throw new Error("Actual Quantity cannot exceed planned film quantity.");
      const now=new Date().toISOString();
      const remarks=optionalText(body.owner_remarks,1000);
      let data:any;
      if(decision==="Approve"){
        const {data:approvalResult,error:approvalError}=await admin.rpc("approve_work_actual_and_deduct_stock",{
          p_submission_id:submissionId,p_actual_quantity:qty,p_reshoot_quantity:reshootQty,
          p_approved_by:authData.user.id,p_owner_remarks:remarks
        });
        if(approvalError) throw approvalError;
        if(!approvalResult?.success) throw new Error("Owner approval and Film Stock deduction did not complete.");
        data=approvalResult.submission;
      }else{
        if(submission.status==="Approved" && qty!==Number(submission.actual_quantity)){
          throw new Error("This submission is already approved. Changing its quantity requires a stock reversal workflow.");
        }
        const {data:editedSubmission,error:updateError}=await admin.from("work_program_actual_submissions")
          .update({actual_quantity:qty,reshoot_quantity:reshootQty,owner_remarks:remarks,updated_at:now})
          .eq("id",submissionId).select("*").single();
        if(updateError) throw updateError;
        data=editedSubmission;
        const {error:auditError}=await admin.from("work_program_actual_audit").insert({
          submission_id:submissionId,old_quantity:submission.actual_quantity,new_quantity:qty,
          changed_by_user_id:authData.user.id,change_source:"Owner",note:remarks
        });
        if(auditError) throw auditError;
      }
      if(decision==="Approve"){
        // Auto-create an Incentive Draft from the Owner-approved RT actual quantity.
        // Draft remains pending Owner incentive approval before payroll eligibility.
        const {data:programForIncentive,error:programIncentiveError}=await admin.from("work_programs")
          .select("program_number,program_date,operator_mode").eq("id",submission.work_program_id).maybeSingle();
        if(programIncentiveError) throw programIncentiveError;
        if(programForIncentive){
          const mode=String(programForIncentive.operator_mode||"Single");
          let teamSize=1;
          if(mode==="DRT"){
            teamSize=3;
          }else if(mode==="Team"){
            const {count:operatorCount,error:operatorCountError}=await admin.from("work_program_operators")
              .select("id",{count:"exact",head:true}).eq("work_program_id",submission.work_program_id);
            if(operatorCountError) throw operatorCountError;
            teamSize=Math.max(2,Number(operatorCount||2));
          }
          const incentiveDate=programForIncentive.program_date;
          const jobReference=String(programForIncentive.program_number||submission.work_program_id)+" | FilmLine "+submission.film_line_id;
          const sourceKey=submission.submitted_by_employee_id+"|"+incentiveDate+"|"+jobReference.trim().toLowerCase().replace(/\s+/g," ");
          const {data:existingIncentive,error:existingIncentiveError}=await admin.from("incentive_entries")
            .select("id,approval_status").eq("source_key",sourceKey).maybeSingle();
          if(existingIncentiveError) throw existingIncentiveError;
          if(!existingIncentive){
            const {data:globalRule,error:globalRuleError}=await admin.from("incentive_rules")
              .select("*").is("employee_id",null).eq("team_size",teamSize).eq("is_active",true)
              .lte("effective_from",incentiveDate)
              .or("effective_to.is.null,effective_to.gte."+incentiveDate)
              .order("effective_from",{ascending:false}).limit(1).maybeSingle();
            if(globalRuleError) throw globalRuleError;
            const targetFilms=Number(globalRule?.target_films??globalRule?.free_film_threshold??(teamSize===2?60:0));
            const rate=Number(globalRule?.rate_per_film_per_person??(teamSize===2?7:10));
            const eligibleFilms=Math.max(0,qty-targetFilms);
            const incentiveAmount=eligibleFilms*rate;
            const {error:incentiveInsertError}=await admin.from("incentive_entries").insert({
              employee_id:submission.submitted_by_employee_id,incentive_date:incentiveDate,team_size:teamSize,
              film_quantity:qty,eligible_film_quantity:eligibleFilms,rate_per_film:rate,incentive_amount:incentiveAmount,
              approval_status:"Draft",remarks:"Auto-generated from Owner-approved RT Work Program "+jobReference,
              incentive_rule_id:globalRule?.id??null,target_films:targetFilms,threshold_films:targetFilms,
              calculation_details:{source:"work_program_actual_approval",work_program_id:submission.work_program_id,
                film_line_id:submission.film_line_id,program_number:programForIncentive.program_number,
                actual_quantity:qty,team_size:teamSize,target_films:targetFilms,eligible_films:eligibleFilms,rate_per_film:rate},
              source_key:sourceKey
            });
            if(incentiveInsertError) throw incentiveInsertError;
          }
        }
      }
      return json({success:true,submission:data});
    }


    if (action === "drt_developing_list") {
      const {data,error}=await admin.from("drt_developing_plans").select("*,employees:operator_employee_id(employee_code,full_name),drt_developing_lines(*,work_programs(program_number),work_program_film_lines(film_size,customers(customer_name)))").order("plan_date",{ascending:false}).limit(500);
      if(error) throw error;
      return json({success:true,plans:data??[]});
    }
    if (action === "drt_developing_save") {
      const date=validDate(body.plan_date,"Plan Date",true)!;
      const code=requiredText(body.operator_employee_code,"Operator",30);
      const entries=Array.isArray(body.lines)?body.lines:[];
      if(!entries.length||entries.length>500) throw new Error("Select at least one RT film line.");
      const {data:employee,error:empError}=await admin.from("employees").select("id").eq("employee_code",code).eq("is_active",true).maybeSingle();
      if(empError) throw empError;if(!employee) throw new Error("Active operator not found.");
      const {data:plan,error:planError}=await admin.from("drt_developing_plans").insert({plan_date:date,operator_employee_id:employee.id,created_by:authData.user.id,remarks:optionalText(body.remarks,1000)}).select("*").single();
      if(planError) throw planError;
      const rows=[];
      for(const entry of entries){
        const programId=requiredText(entry.work_program_id,"RT Program",60),lineId=requiredText(entry.film_line_id,"Film Line",60),qty=Number(entry.planned_quantity);
        if(!Number.isSafeInteger(qty)||qty<0) throw new Error("Planned developing quantity must be a whole number.");
        const {data:line,error}=await admin.from("work_program_film_lines").select("id,work_program_id,planned_quantity,work_programs!inner(operator_mode)").eq("id",lineId).eq("work_program_id",programId).eq("work_programs.operator_mode","DRT").maybeSingle();
        if(error) throw error;if(!line) throw new Error("Selected film line/program mismatch.");
        if(qty>Number(line.planned_quantity)) throw new Error("Developing quantity exceeds planned film quantity.");
        rows.push({plan_id:plan.id,work_program_id:programId,film_line_id:lineId,planned_quantity:qty});
      }
      const {data:written,error:writeError}=await admin.from("drt_developing_lines").insert(rows).select("*");
      if(writeError){await admin.from("drt_developing_plans").delete().eq("id",plan.id);throw writeError;}
      return json({success:true,plan,lines:written},201);
    }
    if (action === "drt_developing_review") {
      const id=requiredText(body.plan_id,"DRT Plan ID",60),decision=requiredText(body.decision,"Decision",20);
      if(!["Approve","Edit"].includes(decision)) throw new Error("Decision must be Approve or Edit.");
      const rows=Array.isArray(body.lines)?body.lines:[];
      for(const row of rows){const qty=Number(row.developed_quantity);if(!Number.isSafeInteger(qty)||qty<0)throw new Error("Developed qty must be a non-negative whole number.");const {data:line,error}=await admin.from("drt_developing_lines").select("id,planned_quantity").eq("id",requiredText(row.id,"DRT line",60)).eq("plan_id",id).maybeSingle();if(error)throw error;if(!line)throw new Error("DRT line not found.");if(qty>Number(line.planned_quantity))throw new Error("Developed quantity exceeds planned quantity.");const {error:updateError}=await admin.from("drt_developing_lines").update({developed_quantity:qty,submitted_at:new Date().toISOString()}).eq("id",line.id);if(updateError)throw updateError;}
      const patch=decision==="Approve"?{status:"Approved",approved_by:authData.user.id,approved_at:new Date().toISOString(),updated_at:new Date().toISOString()}:{status:"Submitted",updated_at:new Date().toISOString()};
      const {data,error}=await admin.from("drt_developing_plans").update(patch).eq("id",id).select("*").single();if(error)throw error;
      return json({success:true,plan:data});
    }
    if (action === "reshoot_list") {
      const {data,error}=await admin.from("rt_reshoot_register").select("*,work_programs(program_number),work_program_film_lines(film_size,exposed_quantity,customers(customer_name)),employees:reshoot_operator_employee_id(employee_code,full_name)").order("reshoot_date",{ascending:false}).limit(1000);
      if(error)throw error;return json({success:true,entries:data??[]});
    }
    if (action === "reshoot_save") {
      const programId=requiredText(body.work_program_id,"RT Program",60),lineId=requiredText(body.film_line_id,"Film Line",60),qty=Number(body.reshoot_quantity);
      if(!Number.isSafeInteger(qty)||qty<1)throw new Error("Reshoot quantity must be a positive whole number.");
      const code=optionalText(body.operator_employee_code,30);let employeeId=null;
      if(code){const {data,error}=await admin.from("employees").select("id").eq("employee_code",code).eq("is_active",true).maybeSingle();if(error)throw error;if(!data)throw new Error("Active operator not found.");employeeId=data.id;}
      const {data:line,error:lineError}=await admin.from("work_program_film_lines").select("id,work_program_id,exposed_quantity").eq("id",lineId).eq("work_program_id",programId).maybeSingle();
      if(lineError)throw lineError;if(!line)throw new Error("Selected film line/program mismatch.");
      const {data,error}=await admin.from("rt_reshoot_register").insert({reshoot_date:validDate(body.reshoot_date,"Reshoot Date",true),work_program_id:programId,film_line_id:lineId,reshoot_operator_employee_id:employeeId,site_plant:requiredText(body.site_plant,"Site/Plant",160),weld_joint_no:requiredText(body.weld_joint_no,"Weld/Joint No.",120),reshoot_quantity:qty,reason:requiredText(body.reason,"Reason",1000),created_by:authData.user.id}).select("*").single();
      if(error)throw error;return json({success:true,entry:data},201);
    }
    if (action === "reshoot_owner_approve") {
      const id=requiredText(body.id,"Reshoot ID",60),approved=body.owner_approved===true;
      const {data,error}=await admin.from("rt_reshoot_register").update({owner_approved:approved,owner_approved_by:approved?authData.user.id:null,owner_approved_at:approved?new Date().toISOString():null,owner_remarks:optionalText(body.owner_remarks,1000),updated_at:new Date().toISOString()}).eq("id",id).select("*").single();
      if(error)throw error;return json({success:true,entry:data});
    }
    if (action === "monthly_reshoot_report") {
      const month=requiredText(body.month,"Report month",7);
      if(!/^\d{4}-\d{2}$/.test(month)) throw new Error("Report month must be YYYY-MM.");
      const from=month+"-01",to=new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5,7)),1)).toISOString().slice(0,10);
      const [programsRes,reshootsRes]=await Promise.all([
        admin.from("work_programs").select("id,program_date,work_program_film_lines(exposed_quantity),work_program_operators(employee_id,employees:employee_id(employee_code,full_name))").gte("program_date",from).lt("program_date",to),
        admin.from("rt_reshoot_register").select("reshoot_operator_employee_id,reshoot_quantity,reshoot_date,owner_approved,employees:reshoot_operator_employee_id(employee_code,full_name)").gte("reshoot_date",from).lt("reshoot_date",to).eq("owner_approved",true)
      ]);
      if(programsRes.error) throw programsRes.error;if(reshootsRes.error) throw reshootsRes.error;
      const map=new Map<string,any>();
      for(const p of programsRes.data??[]){
        const exposed=(p.work_program_film_lines??[]).reduce((sum:any,line:any)=>sum+Number(line.exposed_quantity||0),0);
        for(const op of p.work_program_operators??[]){
          const emp=op.employees;if(!emp)continue;
          const row=map.get(op.employee_id)||{employee_id:op.employee_id,employee_code:emp.employee_code,employee_name:emp.full_name,exposed_quantity:0,reshoot_quantity:0};
          row.exposed_quantity+=exposed;map.set(op.employee_id,row);
        }
      }
      for(const r of reshootsRes.data??[]){
        const emp=r.employees;if(!emp||!r.reshoot_operator_employee_id)continue;
        const row=map.get(r.reshoot_operator_employee_id)||{employee_id:r.reshoot_operator_employee_id,employee_code:emp.employee_code,employee_name:emp.full_name,exposed_quantity:0,reshoot_quantity:0};
        row.reshoot_quantity+=Number(r.reshoot_quantity||0);map.set(r.reshoot_operator_employee_id,row);
      }
      const rows=[...map.values()].map((r:any)=>({...r,reshoot_limit:r.exposed_quantity*0.02,excess_reshoot_quantity:Math.max(0,r.reshoot_quantity-r.exposed_quantity*0.02),reshoot_percent:r.exposed_quantity?100*r.reshoot_quantity/r.exposed_quantity:0})).sort((a:any,b:any)=>a.employee_code.localeCompare(b.employee_code));
      return json({success:true,month,rows,totals:rows.reduce((t:any,r:any)=>({exposed_quantity:t.exposed_quantity+r.exposed_quantity,reshoot_quantity:t.reshoot_quantity+r.reshoot_quantity,excess_reshoot_quantity:t.excess_reshoot_quantity+r.excess_reshoot_quantity}),{exposed_quantity:0,reshoot_quantity:0,excess_reshoot_quantity:0})});
    }
    return json({ success: false, error: "Unsupported action." }, 400);
  } catch (error) {
    console.error("ERP admin request failed:", error);
    const message = error instanceof Error ? error.message : "Unexpected server error.";
    return json({ success: false, error: message }, 400);
  }
});