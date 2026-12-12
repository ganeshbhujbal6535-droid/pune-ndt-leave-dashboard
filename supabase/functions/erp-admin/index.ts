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
  "id,employee_code,full_name,mobile,designation,joining_date,weekly_off,is_active";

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
      const { data, error } = await admin.from("employees").insert({
        employee_code, full_name, mobile, designation, joining_date, weekly_off,
      }).select(employeeSelect).single();
      if (error) throw error;
      return json({ success: true, employee: data }, 201);
    }

    if (action === "employee_update") {
      const id = requiredText(body.id, "Employee record ID", 60);
      const update = {
        employee_code: requiredText(body.employee_id, "Employee ID", 30),
        full_name: requiredText(body.employee_name, "Employee name", 120),
        mobile: optionalText(body.mobile_number, 20),
        designation: optionalText(body.designation, 100),
        joining_date: optionalText(body.joining_date, 10),
        weekly_off: optionalText(body.weekly_off, 20) ?? "Sunday",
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
      const statuses = ["Present", "Absent", "Weekly Off", "Holiday", "Leave", "Half Day"];
      if (!statuses.includes(body.attendance_status)) throw new Error("Invalid attendance status.");
      const { data: employee, error: employeeError } = await admin.from("employees")
        .select("id").eq("employee_code", employeeId).maybeSingle();
      if (employeeError) throw employeeError;
      if (!employee) throw new Error("Employee not found.");
      const checkIn = optionalText(body.check_in, 40);
      const checkOut = optionalText(body.check_out, 40);
      const record = {
        employee_id: employee.id,
        attendance_date: attendanceDate,
        shift_id: null,
        attendance_status: body.attendance_status,
        check_in: checkIn,
        check_out: checkOut,
        break_minutes: Math.max(0, Number(body.break_minutes) || 0),
        worked_minutes: Math.max(0, Number(body.worked_minutes) || 0),
        overtime_minutes: Math.max(0, Number(body.overtime_minutes) || 0),
        remarks: optionalText(body.remarks, 500),
        entered_by: authData.user.id,
      };
      const { data: existing, error: lookupError } = await admin.from("attendance_records")
        .select("id").eq("employee_id", employee.id)
        .eq("attendance_date", attendanceDate).is("shift_id", null).maybeSingle();
      if (lookupError) throw lookupError;
      const write = existing
        ? await admin.from("attendance_records").update(record).eq("id", existing.id).select("*").single()
        : await admin.from("attendance_records").insert(record).select("*").single();
      if (write.error) throw write.error;
      return json({ success: true, attendance: write.data });
    }

    if (action === "attendance_approve") {
      const id = requiredText(body.id, "Attendance record ID", 60);
      const approvedMinutes = Math.max(0, Number(body.approved_overtime_minutes) || 0);
      const { data, error } = await admin.from("attendance_records").update({
        approved_overtime_minutes: approvedMinutes,
        approved_by: authData.user.id,
        approved_at: new Date().toISOString(),
      }).eq("id", id).select("*").single();
      if (error) throw error;
      return json({ success: true, attendance: data });
    }

    return json({ success: false, error: "Unsupported action." }, 400);
  } catch (error) {
    console.error("ERP admin request failed:", error);
    const message = error instanceof Error ? error.message : "Unexpected server error.";
    return json({ success: false, error: message }, 400);
  }
});
