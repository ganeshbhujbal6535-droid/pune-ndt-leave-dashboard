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
    const url = Deno.env.get("SUPABASE_URL")!;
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
        .select("id,employee_code,full_name,mobile,is_active,auth_user_id").eq("employee_code", employeeCode).maybeSingle();
      if (empErr) throw empErr;
      if (!emp || !emp.is_active) throw new Error("Active employee not found.");
      const digits = String(emp.mobile || "").replace(/\D/g, "");
      const phone = digits.length === 10 ? "+91" + digits : (digits.startsWith("91") && digits.length === 12 ? "+" + digits : "");
      if (!phone) throw new Error("Employee Master मध्ये 10 digit mobile number आवश्यक आहे.");
      if (emp.auth_user_id) throw new Error("या कर्मचाऱ्याचा Login आधीच तयार आहे. Password reset workflow वापरा.");
      const { data: created, error: createErr } = await admin.auth.admin.createUser({
        phone, password, phone_confirm: true,
        user_metadata: { role: "employee", employee_code: emp.employee_code },
      });
      if (createErr) throw createErr;
      const { error: linkErr } = await admin.from("employees").update({ auth_user_id: created.user.id }).eq("id", emp.id);
      if (linkErr) {
        await admin.auth.admin.deleteUser(created.user.id);
        throw linkErr;
      }
      return json({ success: true, employee: { employee_code: emp.employee_code, full_name: emp.full_name, mobile: phone } });
    }

    const { data: emp, error: empErr } = await admin.from("employees")
      .select("id,employee_code,full_name,mobile,is_active").eq("auth_user_id", auth.user.id).maybeSingle();
    if (empErr) throw empErr;
    if (!emp || !emp.is_active) return json({ success: false, error: "Employee account is inactive or not linked." }, 403);

    if (action === "employee_my_program") {
      const { data, error } = await admin.from("rt_jobs")
        .select("id,job_number,project_name,planned_date,shift_name,status,priority,drawing_number,applicable_code,seam_or_joint_details,customers(customer_name),customer_sites(site_name,address),rt_job_team!inner(employee_id),rt_film_entries(*)")
        .eq("rt_job_team.employee_id", emp.id)
        .order("planned_date", { ascending: false }).limit(100);
      if (error) throw error;
      return json({ success: true, employee: { employee_code: emp.employee_code, full_name: emp.full_name }, jobs: data || [] });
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
      const { data: job, error: jobErr } = await admin.from("rt_jobs").select("id,status").eq("id", jobId).maybeSingle();
      if (jobErr) throw jobErr;
      if (!job) throw new Error("RT Job not found.");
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
