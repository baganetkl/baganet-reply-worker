const formattedQA = rows
  .filter((row) => row.length >= 4 && row[2] && row[3])
  .map((row) => {
    const no = row[0]?.trim() || "";
    const topic = row[1]?.trim() || "";
    const question = row[2].trim();
    const answer = row[3].trim();
    return `${no}. [${topic}] မေးခွန်း: ${question}\n   အဖြေ: ${answer}`;
  })
  .join("\n\n");

/**
 * Google Sheets API v4 မှ Q&A အချက်အလက်များကို ဖတ်ယူခြင်း
 * Required Secrets: GOOGLE_SHEET_ID, GOOGLE_API_KEY
 */
export async function getSheetQAData(env) {
  const CACHE_KEY = "baganet_qa_data";

  // KV Binding ချိတ်ထားရင် Cache ထဲက အရင်စစ်မယ် (Response မြန်စေရန်)
  if (env.QA_CACHE) {
    const cached = await env.QA_CACHE.get(CACHE_KEY);
    if (cached) return cached;
  }

  const sheetId = env.GOOGLE_SHEET_ID;
  const apiKey = env.GOOGLE_API_KEY;
  // Sheet tab နာမည်နဲ့ column range ကို ကိုယ့် Sheet အတိုင်း ပြင်နိုင်ပါတယ် (ဥပမာ: Sheet1!A2:B100)
  const range = env.GOOGLE_SHEET_RANGE || "Sheet1!A2:C100";

  if (!sheetId || !apiKey) {
    console.warn("GOOGLE_SHEET_ID သို့မဟုတ် GOOGLE_API_KEY မရှိသေးပါ။");
    return "";
  }

  const url = `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/${encodeURIComponent(range)}?key=${apiKey}`;

  try {
    const res = await fetch(url);
    if (!res.ok) {
      console.error("Google Sheets API Error:", res.status, await res.text());
      return "";
    }

    const data = await res.json();
    const rows = data.values || [];

    // Row တစ်ခုချင်းစီကို "မေးခွန်း: ... | အဖြေ: ..." ပုံစံ ပြောင်းမယ်
    const formattedQA = rows
      .filter((row) => row.length >= 2 && row[0] && row[1])
      .map((row, idx) => {
        const question = row[0].trim();
        const answer = row[1].trim();
        const category = row[2] ? `[${row[2].trim()}] ` : "";
        return `${idx + 1}. ${category}မေးခွန်း: ${question}\n   အဖြေ: ${answer}`;
      })
      .join("\n\n");

    // KV Binding ရှိရင် 10 မိနစ် (600s) cache သိမ်းထားမယ်
    if (env.QA_CACHE && formattedQA) {
      await env.QA_CACHE.put(CACHE_KEY, formattedQA, { expirationTtl: 600 });
    }

    return formattedQA;
  } catch (err) {
    console.error("Error fetching Google Sheets:", err);
    return "";
  }
}
