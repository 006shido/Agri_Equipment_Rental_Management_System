import { createClient } from "npm:@supabase/supabase-js@2";

const env = (name: string): string => {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing environment variable: ${name}`);
  return value;
};

function phoneVariants(sender: string): string[] {
  const digits = sender.replace(/\D/g, "");
  // The prototype supports Indian mobile numbers in international or local form.
  if (!/^91[6-9]\d{9}$/.test(digits)) return [];
  const local = digits.slice(2);
  return [digits, "+" + digits, local, "0" + local];
}

async function findFarmer(db: ReturnType<typeof createClient>, sender: string) {
  const phones = phoneVariants(sender);
  if (!phones.length) return null;
  const { data, error } = await db.from("agri_farmers")
    .select("id,name").in("phone", phones).limit(2);
  if (error) throw error;
  return data?.length === 1 ? data[0] : null;
}

async function validSignature(body: Uint8Array, signature: string | null) {
  if (!signature || !/^sha256=[0-9a-f]{64}$/i.test(signature)) return false;
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(env("WA_APP_SECRET")),
    { name: "HMAC", hash: "SHA-256" }, false, ["verify"],
  );
  const bytes = Uint8Array.from(signature.slice(7).match(/../g)!, (v) => parseInt(v, 16));
  return crypto.subtle.verify("HMAC", key, bytes, body);
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  if (req.method === "GET") {
    const token = Deno.env.get("WA_VERIFY_TOKEN");
    if (token && url.searchParams.get("hub.mode") === "subscribe" &&
      url.searchParams.get("hub.verify_token") === token) {
      return new Response(url.searchParams.get("hub.challenge") ?? "", { status: 200 });
    }
    return new Response("Forbidden", { status: 403 });
  }
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  try {
    const body = new Uint8Array(await req.arrayBuffer());
    if (!await validSignature(body, req.headers.get("x-hub-signature-256"))) {
      return new Response("Forbidden", { status: 403 });
    }
    let payload;
    try {
      payload = JSON.parse(new TextDecoder().decode(body));
    } catch {
      return new Response("Invalid JSON", { status: 400 });
    }
    if (payload.object !== "whatsapp_business_account") return new Response("OK");
    const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const phoneId = env("WA_PHONE_NUMBER_ID");
    for (const entry of payload.entry ?? []) {
      for (const change of entry.changes ?? []) {
        const value = change.value;
        if (change.field !== "messages" || value?.metadata?.phone_number_id !== phoneId) continue;
        for (const message of value.messages ?? []) {
          if (!message.id || !message.from || !message.type) continue;
          const { data, error } = await db.from("whatsapp_messages").upsert({
            meta_message_id: message.id,
            sender_phone: message.from,
            phone_number_id: phoneId,
            message_type: message.type,
            message_text: message.text?.body ?? null,
            media_id: message.audio?.id ?? message.image?.id ?? null,
            reply_status: message.type === "text" ? "pending" : "not_applicable",
          }, { onConflict: "meta_message_id", ignoreDuplicates: true }).select("id");
          if (error) throw error;
          if (!data?.length || message.type !== "text") continue;
          let sent = false;
          try {
            const farmer = await findFarmer(db, message.from);
            const replyText = farmer
              ? `नमस्ते ${farmer.name}! कृपया बताएं कि आपको कौन सी मशीन, किस गाँव में और कब चाहिए?`
              : "आपका नंबर किसी एक किसान खाते से नहीं मिला। कृपया वेबसाइट पर अपना नंबर जाँचें या पंजीकरण करें।";
            const reply = await fetch(`https://graph.facebook.com/${env("WA_GRAPH_VERSION")}/${phoneId}/messages`, {
              method: "POST",
              headers: { Authorization: `Bearer ${env("WA_TOKEN")}`, "Content-Type": "application/json" },
              body: JSON.stringify({
                messaging_product: "whatsapp", to: message.from, type: "text",
                text: { body: replyText },
              }),
            });
            sent = reply.ok;
          } catch {
            sent = false;
          }
          const update = await db.from("whatsapp_messages").update({
            reply_status: sent ? "sent" : "failed",
          }).eq("id", data[0].id);
          if (update.error) throw update.error;
        }
      }
    }
    return new Response("OK");
  } catch {
    console.error("WhatsApp webhook processing failed");
    return new Response("Processing failed", { status: 500 });
  }
});
