// Optional Supabase Edge relay. Express verifies the original Meta signature and
// owns the conversation, deduplication and shared booking transaction.
Deno.serve(async (req) => {
  const backend = Deno.env.get("BACKEND_URL");
  if (!backend) return new Response("Configure BACKEND_URL", { status: 503 });
  if (!["GET", "POST"].includes(req.method)) return new Response("Method not allowed", { status: 405 });
  const incoming = new URL(req.url);
  const target = new URL("/api/integrations/whatsapp/webhook", backend);
  target.search = incoming.search;
  try {
    const response = await fetch(target, {
      method: req.method,
      headers: {
        "Content-Type": "application/json",
        ...(req.headers.get("x-hub-signature-256")
          ? { "x-hub-signature-256": req.headers.get("x-hub-signature-256")! }
          : {}),
      },
      body: req.method === "POST" ? await req.arrayBuffer() : undefined,
      signal: AbortSignal.timeout(25000),
    });
    return new Response(await response.text(), {
      status: response.status,
      headers: { "Content-Type": response.headers.get("Content-Type") || "text/plain" },
    });
  } catch {
    return new Response("Backend unavailable", { status: 502 });
  }
});
