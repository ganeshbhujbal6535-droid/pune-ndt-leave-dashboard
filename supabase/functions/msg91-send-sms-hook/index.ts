import { Webhook } from "npm:standardwebhooks@1.0.0";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const hookSecret = Deno.env.get("SEND_SMS_HOOK_SECRET");
  const authKey = Deno.env.get("MSG91_AUTHKEY");
  const templateId = Deno.env.get("MSG91_OTP_TEMPLATE_ID");
  if (!hookSecret || !authKey || !templateId) {
    console.error("MSG91 hook configuration is incomplete.");
    return json({ error: "SMS provider is not configured." }, 503);
  }

  try {
    const payload = await req.text();
    const secret = hookSecret.replace(/^v1,whsec_/, "");
    const webhook = new Webhook(secret);
    const event = webhook.verify(payload, Object.fromEntries(req.headers.entries())) as {
      user?: { phone?: string };
      sms?: { otp?: string };
    };

    const phone = event.user?.phone ?? "";
    const otp = event.sms?.otp ?? "";
    if (!/^\+[1-9]\d{7,14}$/.test(phone) || !/^\d{6}$/.test(otp)) {
      return json({ error: "Invalid phone or OTP payload." }, 400);
    }

    const url = new URL("https://control.msg91.com/api/v5/otp");
    url.searchParams.set("template_id", templateId);
    url.searchParams.set("mobile", phone.slice(1));
    url.searchParams.set("otp", otp);
    url.searchParams.set("otp_length", "6");
    url.searchParams.set("otp_expiry", "5");
    url.searchParams.set("unicode", "0");
    url.searchParams.set("realTimeResponse", "1");

    const response = await fetch(url, {
      method: "POST",
      headers: { authkey: authKey, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({}),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || result?.type !== "success") {
      console.error("MSG91 delivery failed:", response.status, result?.type ?? "unknown");
      return json({ error: "SMS provider rejected the OTP request." }, 502);
    }
    return new Response(null, { status: 200 });
  } catch (error) {
    console.error("MSG91 hook validation failed:", error instanceof Error ? error.message : "unknown");
    return json({ error: "SMS hook validation failed." }, 400);
  }
});
