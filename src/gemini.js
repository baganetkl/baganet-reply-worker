/**
 * Gemini API ဖြင့် Bagan-Net Q&A အခြေခံ အဖြေထုတ်ပေးခြင်း
 * Required Secret: GEMINI_API_KEY
 */
export async function generateAIReply(userMessage, qaContext, env) {
  const apiKey = env.GEMINI_API_KEY;
  if (!apiKey) {
    console.error("GEMINI_API_KEY မထည့်ထားပါ။");
    return getHandoverMessage();
  }

  const systemInstruction = `
သင်သည် "Bagan-Net - ပုဂံနက်" (Travel and Tour & General Service Agency) ၏ တရားဝင် Customer Service AI လက်ထောက် ဖြစ်ပါသည်။

လိုက်နာရမည့် အဓိက စည်းမျဉ်းများ:
1. အောက်တွင် ပေးထားသော "Bagan-Net Q&A အချက်အလက်များ" ထဲမှ အချက်အလက်များကိုသာ အတိအကျ ကိုးကား၍ မြန်မာဘာသာစကားဖြင့် ယဉ်ကျေးရှင်းလင်းစွာ ပြန်ဖြေပါ။
2. အထူးသဖြင့် လက်ဗွေ (Fingerprint) နှင့် Blacklist (BLI/RAI)၊ Passport၊ Visa ကိစ္စများသည် အလွန်အရေးကြီးသောကြောင့် Q&A ထဲတွင် မပါသော အချက်အလက်များကို လုံးဝ ခန့်မှန်းမဖြေပါနှင့်။
3. မေးခွန်းသည် Q&A အချက်အလက်များထဲတွင် မပါဝင်လျှင် သို့မဟုတ် လူကိုယ်တိုင် စစ်ဆေးပေးရန် လိုအပ်လျှင် အောက်ပါစကားလုံးအတိုင်း တိတိကျကျ ပြန်ဖြေပါ:
   "[HANDOVER]"

--- Bagan-Net Q&A အချက်အလက်များ ---
${qaContext || "လက်ရှိတွင် Q&A အချက်အလက် မရှိသေးပါ။"}
--------------------------------------
`.trim();

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`;

  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        system_instruction: {
          parts: [{ text: systemInstruction }]
        },
        contents: [
          {
            role: "user",
            parts: [{ text: userMessage }]
          }
        ],
        generationConfig: {
          temperature: 0.2, // အဖြေတိကျစေရန် နိမ့်ထားသည်
          maxOutputTokens: 500
        }
      })
    });

    if (!res.ok) {
      console.error("Gemini API Error:", res.status, await res.text());
      return getHandoverMessage();
    }

    const data = await res.json();
    const replyText = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();

    if (!replyText || replyText.includes("[HANDOVER]")) {
      return getHandoverMessage();
    }

    return replyText;
  } catch (err) {
    console.error("Gemini Fetch Error:", err);
    return getHandoverMessage();
  }
}

export function getHandoverMessage() {
  return "မင်္ဂလာပါ။ လူကြီးမင်းမေးမြန်းထားတဲ့ အကြောင်းအရာကို တိတိကျကျ စစ်ဆေးပေးနိုင်ဖို့ Bagan-Net ဝန်ထမ်း (Admin) ထံသို့ လွှဲပြောင်းပေးထားပါတယ်ခင်ဗျာ။ ခေတ္တစောင့်ဆိုင်းပေးပါ။";
}
