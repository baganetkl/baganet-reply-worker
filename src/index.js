import { getSheetQAData } from "./sheets.js";
import { generateAIReply } from "./gemini.js";

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (request.method === "GET" && url.pathname === "/") {
      return new Response("Bagan-Net Reply Worker is running.", { status: 200 });
    }

    // Meta webhook verification
    if (request.method === "GET" && url.pathname === "/webhook") {
      if (!env.META_VERIFY_TOKEN) {
        return new Response("Webhook verification is not configured", { status: 503 });
      }
      const mode = url.searchParams.get("hub.mode");
      const token = url.searchParams.get("hub.verify_token");
      const challenge = url.searchParams.get("hub.challenge");

      if (mode === "subscribe" && token === env.META_VERIFY_TOKEN && challenge) {
        return new Response(challenge, { status: 200 });
      }
      return new Response("Forbidden: Verify token mismatch", { status: 403 });
    }

    // Meta webhook events
    if (request.method === "POST" && url.pathname === "/webhook") {
      if (!env.META_APP_SECRET) {
        return new Response("Webhook signature verification is not configured", { status: 503 });
      }

      const rawBody = await request.text();
      const signature = request.headers.get("x-hub-signature-256");
      const isValid = await verifyMetaSignature(rawBody, signature, env.META_APP_SECRET);
      if (!isValid) {
        return new Response("Invalid signature", { status: 401 });
      }

      let body;
      try {
        body = JSON.parse(rawBody);
      } catch {
        return new Response("Invalid JSON", { status: 400 });
      }

      ctx.waitUntil(handleWebhookEvent(body, env));
      return new Response("EVENT_RECEIVED", { status: 200 });
    }

    return new Response("Not Found", { status: 404 });
  }
};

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

  if (computedHash.length !== expectedHash.length) return false;
  let mismatch = 0;
  for (let i = 0; i < computedHash.length; i++) {
    mismatch |= computedHash.charCodeAt(i) ^ expectedHash.charCodeAt(i);
  }
  return mismatch === 0;
}

async function handleWebhookEvent(body, env) {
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
    console.error("FB_PAGE_ACCESS_TOKEN is not configured.");
    return;
  }

  const res = await fetch("https://graph.facebook.com/v27.0/me/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${env.FB_PAGE_ACCESS_TOKEN}`
    },
    body: JSON.stringify({
      recipient: { id: recipientId },
      message: { text }
    })
  });

  if (!res.ok) {
    console.error("Messenger Send Error:", res.status, await res.text());
  }
}

async function sendWhatsAppReply(phoneNumberId, to, text, env) {
  if (!env.WHATSAPP_ACCESS_TOKEN || !phoneNumberId) {
    console.error("WHATSAPP_ACCESS_TOKEN or phoneNumberId is not configured.");
    return;
  }

  const url = `https://graph.facebook.com/v27.0/${phoneNumberId}/messages`;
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
    console.error("WhatsApp Send Error:", res.status, await res.text());
  }
}
