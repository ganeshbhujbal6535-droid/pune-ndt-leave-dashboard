import "jsr:@supabase/functions-js/edge-runtime.d.ts";

// WhatsApp Live Integration has been disabled per owner request.
// Keep this endpoint inert so old webhook URLs cannot process attendance or leave events.
Deno.serve((_req: Request) => {
  return new Response(
    JSON.stringify({ ok: false, message: "WhatsApp Live Integration is disabled." }),
    {
      status: 410,
      headers: {
        "Content-Type": "application/json",
        "Connection": "keep-alive",
      },
    },
  );
});
