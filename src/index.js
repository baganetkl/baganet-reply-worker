import { getSheetQAData } from "./sheets.js";
import { generateAIReply } from "./gemini.js";

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    // Health check endpoint
    if (request.method === "GET" && url.pathname === "/") {
      return new Response("Bagan-Net Reply Worker is running.", { status: 200 });
    }

    // 1. Meta Webhook Verification (GET)
    if (request.method === "GET" && url.pathname === "/webhook") {
      const mode = url.searchParams.get("hub.mode");
      const token = url.searchParams.get("hub.verify_token");
      const challenge = url.searchParams.get("hub.challenge");

      if (mode === "subscribe" && token === env.META_VERIFY_TOKEN) {
        return new Response(challenge, { status: 200 });
      }
      return new Response("Forbidden: Verify token mismatch", { status: 403 });
    }

    // 2. Incoming Webhook Event (POST)
    if (request.method === "POST" && url.pathname === "/webhook") {
      const rawBody = await request.text();

      // Signature စစ်ဆေးခြင်း (META_APP_SECRET ထည့်ထားမှသာ စစ်မည်)
      if (env.META_APP_SECRET) {
        const signature = request.headers.get("x-hub-signature-256");
        const isValid = await verifyMetaSignature(rawBody, signature, env.META_APP_SECRET);
        if (!isValid) {
          return new Response("Invalid signature", { status: 401 });
        }
      }

      let body;
      try {
        body = JSON.parse(rawBody);
      } catch {
        return new Response("Invalid JSON", { status: 400 });
      }

      // Meta webhook timeout မဖြစ်အောင် background မှာ process လုပ်မယ်
      ctx.waitUntil(handleWebhookEvent(body, env));

      return new Response("EVENT_RECEIVED", { status: 200 });
    }

    return new Response("Not Found", { status: 404 });
  }
};

/**
 * X-Hub-Signature-256 စစ်ဆေးခြင်း
 */
async function verifyMetaSignature(rawBody, signatureHeader, appSecret) {
  if (!signatureHeader || !signatureHeader.startsWith("sha256=")) return false;

  const expectedHash = signatureHeader.slice(7);
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(appSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signatureBuffer = await crypto.subtle.sign("HMAC", key, encoder.encode(rawBody));
  const computedHash = Array.from(new Uint8Array(signatureBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

  return computedHash === expectedHash;
}

/**
 * Messenger & WhatsApp Event များကို ခွဲခြားပြီး ပြန်ဖြေခြင်း
 */
async function handleWebhookEvent(body, env) {
  // --- Facebook Messenger ---
  if (body.object === "page") {
    for (const entry of body.entry || []) {
      for (const event of entry.messaging || []) {
        if (event.message?.text && !event.message?.is_echo) {
          const senderId = event.sender.id;
          const userText = event.message.text.trim();

          const qaData = await getSheetQAData(env);
          const reply = await generateAIReply(userText, qaData, env);
          await sendMessengerReply(senderId, reply, env);
        }
      }
    }
  }

  // --- WhatsApp Cloud API ---
  if (body.object === "whatsapp_business_account") {
    for (const entry of body.entry || []) {
      for (const change of entry.changes || []) {
        const value = change.value;
        const phoneNumberId = value?.metadata?.phone_number_id;

        for (const msg of value?.messages || []) {
          if (msg.type === "text" && msg.text?.body) {
            const from = msg.from;
            const userText = msg.text.body.trim();

            const qaData = await getSheetQAData(env);
            const reply = await generateAIReply(userText, qaData, env);
            await sendWhatsAppReply(phoneNumberId, from, reply, env);
          }
        }
      }
    }
  }
}

async function sendMessengerReply(recipientId, text, env) {
  if (!env.FB_PAGE_ACCESS_TOKEN) {
    console.error("FB_PAGE_ACCESS_TOKEN မရှိပါ။");
    return;
  }

  const url = `https://graph.facebook.com/v21.0/me/messages?access_token=${env.FB_PAGE_ACCESS_TOKEN}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      recipient: { id: recipientId },
      message: { text }
    })
  });

  if (!res.ok) {
    console.error("Messenger Send Error:", await res.text());
  }
}

async function sendWhatsAppReply(phoneNumberId, to, text, env) {
  if (!env.WHATSAPP_ACCESS_TOKEN || !phoneNumberId) {
    console.error("WHATSAPP_ACCESS_TOKEN သို့မဟုတ် phoneNumberId မရှိပါ။");
    return;
  }

  const url = `https://graph.facebook.com/v21.0/${phoneNumberId}/messages`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${env.WHATSAPP_ACCESS_TOKEN}`
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to,
      type: "text",
      text: { body: text }
    })
  });

  if (!res.ok) {
    console.error("WhatsApp Send Error:", await res.text());
  }
}
