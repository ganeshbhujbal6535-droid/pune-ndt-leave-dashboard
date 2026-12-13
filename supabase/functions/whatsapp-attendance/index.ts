import { createClient } from "npm:@supabase/supabase-js@2.90.1";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const digits = (v: string) => v.replace(/\D/g, "").slice(-10);
const localDate = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
const minutes = (a: Date, b: Date) => Math.max(0, Math.round((b.getTime() - a.getTime()) / 60000));

async function validMetaSignature(rawBody: string, signature: string, appSecret: string) {
  if (!/^sha256=[a-f0-9]{64}$/i.test(signature)) return false;
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(appSecret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const digest = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(rawBody)));
  const expected = "sha256=" + Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("");
  let mismatch = 0;
  for (let i = 0; i < expected.length; i++) mismatch |= expected.charCodeAt(i) ^ signature.toLowerCase().charCodeAt(i);
  return mismatch === 0;
}

async function replyWhatsApp(to: string, text: string) {
  const token = Deno.env.get("WHATSAPP_ACCESS_TOKEN");
  const phoneId = Deno.env.get("WHATSAPP_PHONE_NUMBER_ID");
  if (!token || !phoneId) return;
  await fetch(`https://graph.facebook.com/v22.0/${phoneId}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", to, type: "text", text: { body: text } }),
  });
}

Deno.serve(async (req: Request) => {
  const verifyToken = Deno.env.get("WHATSAPP_VERIFY_TOKEN");
  if (req.method === "GET") {
    const u = new URL(req.url);
    if (u.searchParams.get("hub.mode") === "subscribe" && verifyToken && u.searchParams.get("hub.verify_token") === verifyToken) {
      return new Response(u.searchParams.get("hub.challenge") ?? "", { status: 200 });
    }
    return new Response("Forbidden", { status: 403 });
  }
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  try {
    const appSecret = Deno.env.get("WHATSAPP_APP_SECRET");
    if (!appSecret) return json({ received: false, error: "Webhook signature validation is not configured." }, 503);
    const rawBody = await req.text();
    const signature = req.headers.get("x-hub-signature-256") ?? "";
    if (!(await validMetaSignature(rawBody, signature, appSecret))) {
      return json({ received: false, error: "Invalid webhook signature." }, 401);
    }
    const payload = JSON.parse(rawBody);
    const messages = (payload?.entry ?? []).flatMap((e: any) => e.changes ?? []).flatMap((c: any) => c.value?.messages ?? []);
    const url = Deno.env.get("SUPABASE_URL");
    const keys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
    const key = keys.default ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !key) return json({ received: true });
    const db = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
    for (const m of messages) {
      const sender = String(m.from ?? "");
      const text = String(m.text?.body ?? "").trim();
      const command = m.type === "location" ? "LOCATION" : text.toUpperCase().split(/\s+/)[0];
      const exposureText = command === "OUT" ? text.trim().split(/\s+/)[1] : null;
      const totalExposures = exposureText == null ? null : Number(exposureText);
      const messageId = String(m.id ?? "");
      if (!sender || !messageId) continue;
      const { data: prior } = await db.from("whatsapp_attendance_events").select("id").eq("whatsapp_message_id", messageId).maybeSingle();
      if (prior) continue;
      const { data: event, error: eventError } = await db.from("whatsapp_attendance_events").insert({ sender_phone: sender, whatsapp_message_id: messageId, message_text: text, command, event_status: "Received" }).select("id").single();
      if (eventError) continue;
      let response = "कृपया IN किंवा OUT असा मेसेज पाठवा.";
      try {
        if (command !== "IN" && command !== "OUT" && command !== "LOCATION" && command !== "BALANCE") throw new Error("Commands: IN, OUT 150, BALANCE किंवा WhatsApp Location share करा.");
        if (command === "OUT" && (exposureText == null || !/^\d+$/.test(exposureText) || !Number.isSafeInteger(totalExposures) || totalExposures < 0)) {
          throw new Error("OUT करण्यापूर्वी आजच्या Total No. of Exposures ची संख्या पाठवा. उदाहरण: OUT 150");
        }
        const { data: employees, error: empErr } = await db.from("employees").select("id,employee_code,full_name,mobile,is_active").eq("is_active", true);
        if (empErr) throw empErr;
        const employee = (employees ?? []).find((e: any) => e.mobile && digits(e.mobile) === digits(sender));
        if (!employee) throw new Error("तुमचा WhatsApp नंबर Employee Master मध्ये नोंदलेला नाही. Owner शी संपर्क करा.");
        const now = new Date();
        const today = localDate(now);
        const yesterday = localDate(new Date(now.getTime() - 24 * 60 * 60 * 1000));
        if (command === "BALANCE") {
          const year = Number(today.slice(0, 4));
          const month = Number(today.slice(5, 7));
          const fyStart = month >= 4 ? year : year - 1;
          const financialYear = String(fyStart) + "-" + String(fyStart + 1).slice(-2);
          const { data: balances, error: balanceError } = await db.from("leave_balances").select("leave_type,opening_days,credited_days,used_days,adjusted_days").eq("employee_id", employee.id).eq("financial_year", financialYear);
          if (balanceError) throw balanceError;
          const { data: emergencyRows, error: emergencyError } = await db.from("leave_requests").select("total_days").eq("employee_id", employee.id).eq("leave_type", "Emergency").eq("status", "Approved").gte("start_date", String(fyStart) + "-04-01").lte("start_date", String(fyStart + 1) + "-03-31");
          if (emergencyError) throw emergencyError;
          const entitlement: Record<string, number> = { CL: 12, SL: 6, EL: 13 };
          const available = (type: string) => { const row = (balances ?? []).find((b: any) => b.leave_type === type); if (!row) return entitlement[type]; return Number(row.opening_days ?? 0) + Number(row.credited_days ?? 0) + Number(row.adjusted_days ?? 0) - Number(row.used_days ?? 0); };
          const emergencyUsed = (emergencyRows ?? []).reduce((sum: number, row: any) => sum + Number(row.total_days ?? 0), 0);
          response = ["Leave Balance - " + employee.full_name + " (FY " + financialYear + ")", "CL: " + available("CL").toFixed(1) + " / 12", "SL: " + available("SL").toFixed(1) + " / 6", "EL: " + available("EL").toFixed(1) + " / 13", "Emergency Used: " + emergencyUsed.toFixed(1) + " day(s)"].join(String.fromCharCode(10));
        } else if (command === "LOCATION") {
          const latitude = Number(m.location?.latitude);
          const longitude = Number(m.location?.longitude);
          if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
            throw new Error("WhatsApp Location योग्य प्रकारे मिळाली नाही. कृपया पुन्हा Location Share करा.");
          }
          const { data: open, error: openErr } = await db.from("attendance_records")
            .select("id,check_in_latitude").eq("employee_id", employee.id).is("check_out", null)
            .in("attendance_date", [today, yesterday]).order("attendance_date", { ascending: false }).limit(1).maybeSingle();
          if (openErr) throw openErr;
          if (open) {
            if (open.check_in_latitude != null) throw new Error("IN Location आधीच नोंदली आहे. OUT नंतर Location Share करा.");
            const save = await db.from("attendance_records").update({check_in_latitude:latitude,check_in_longitude:longitude,check_in_location_captured_at:now.toISOString()}).eq("id",open.id);
            if (save.error) throw save.error;
            response = "IN Location नोंद झाली. OUT करताना OUT नंतर पुन्हा WhatsApp Location Share करा.";
          } else {
            const { data: closed, error: closedErr } = await db.from("attendance_records").select("id,check_out_latitude")
              .eq("employee_id",employee.id).eq("attendance_date",today).not("check_out","is",null)
              .order("check_out",{ascending:false}).limit(1).maybeSingle();
            if (closedErr) throw closedErr;
            if (!closed) throw new Error("आजची Attendance सापडली नाही. आधी IN पाठवा.");
            if (closed.check_out_latitude != null) throw new Error("OUT Location आधीच नोंदली आहे.");
            const save = await db.from("attendance_records").update({check_out_latitude:latitude,check_out_longitude:longitude,check_out_location_captured_at:now.toISOString()}).eq("id",closed.id);
            if (save.error) throw save.error;
            response = "OUT Location यशस्वीरीत्या नोंदली.";
          }
        } else if (command === "IN") {
          const { data: open, error: openErr } = await db.from("attendance_records").select("id").eq("employee_id", employee.id).is("check_out", null).in("attendance_date", [today, yesterday]).limit(1).maybeSingle();
          if (openErr) throw openErr;
          if (open) throw new Error("तुमची IN entry आधीच सुरू आहे. आधी OUT करा.");
          const { data: existing, error: existingErr } = await db.from("attendance_records").select("id,check_out").eq("employee_id", employee.id).eq("attendance_date", today).maybeSingle();
          if (existingErr) throw existingErr;
          if (existing?.check_out) throw new Error("आजची Attendance आधीच OUT करून बंद केली आहे. पुन्हा IN साठी Owner शी संपर्क करा.");
          const record = { employee_id: employee.id, attendance_date: today, attendance_status: "Present", check_in: now.toISOString(), check_out: null, break_minutes: 0, worked_minutes: 0, overtime_minutes: 0, approved_overtime_minutes: 0, remarks: "WhatsApp Live IN" };
          const write = existing ? await db.from("attendance_records").update(record).eq("id", existing.id).select("id").single() : await db.from("attendance_records").insert(record).select("id").single();
          if (write.error) throw write.error;
          response = `IN नोंद झाली: ${employee.full_name} | ${now.toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata" })}`;
        } else {
          const { data: open, error: openErr } = await db.from("attendance_records").select("id,attendance_date,check_in,shift_id").eq("employee_id", employee.id).is("check_out", null).in("attendance_date", [today, yesterday]).order("attendance_date", { ascending: false }).limit(1).maybeSingle();
          if (openErr) throw openErr;
          if (!open?.check_in) throw new Error("आजची IN entry सापडली नाही. आधी IN पाठवा.");
          const checkIn = new Date(open.check_in);
          const worked = minutes(checkIn, now);
          if (worked <= 0 || worked > 24 * 60) throw new Error("IN/OUT वेळ तपासा; 24 तासांपेक्षा जास्त वेळ नोंदवता येत नाही.");
          let minimum = 720;
          if (open.shift_id) {
            const { data: shift } = await db.from("attendance_shifts").select("minimum_duty_hours").eq("id", open.shift_id).maybeSingle();
            if (shift) minimum = Number(shift.minimum_duty_hours) * 60;
          }
          const update = await db.from("attendance_records").update({ check_out: now.toISOString(), worked_minutes: worked, overtime_minutes: Math.max(0, worked - minimum), total_exposures: totalExposures, remarks: "WhatsApp Live IN/OUT" }).eq("id", open.id);
          if (update.error) throw update.error;
          response = `OUT नोंद झाली: ${employee.full_name} | Exposures: ${totalExposures} | कामाचे तास: ${(worked / 60).toFixed(2)} | OT: ${(Math.max(0, worked - minimum) / 60).toFixed(2)} तास`;
        }
        await db.from("whatsapp_attendance_events").update({ employee_id: employee.id, event_status: "Processed", processed_at: new Date().toISOString(), reply_text: response }).eq("id", event.id);
      } catch (e) {
        response = e instanceof Error ? e.message : "Attendance नोंदवताना त्रुटी आली.";
        await db.from("whatsapp_attendance_events").update({ event_status: "Rejected", error_message: response, reply_text: response }).eq("id", event.id);
      }
      await replyWhatsApp(sender, response);
    }
    return json({ received: true });
  } catch (_e) {
    return json({ received: true });
  }
});