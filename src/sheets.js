/**
 * Google Sheets API v4 မှ Bagan-Net Q&A အချက်အလက်များကို ဖတ်ယူခြင်း
 * Required Secrets: GOOGLE_SHEET_ID, GOOGLE_API_KEY
 * Optional binding: QA_CACHE (KV)
 */
export async function getSheetQAData(env) {
  const CACHE_KEY = "baganet_qa_data";

  if (env.QA_CACHE) {
    const cached = await env.QA_CACHE.get(CACHE_KEY);
    if (cached) return cached;
  }

  const sheetId = env.GOOGLE_SHEET_ID;
  const apiKey = env.GOOGLE_API_KEY;
  const range = env.GOOGLE_SHEET_RANGE || "Sheet1!A2:C100";

  if (!sheetId || !apiKey) {
    console.warn("Google Sheets credentials are not configured.");
    return "";
  }

  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(sheetId)}/values/${encodeURIComponent(range)}?key=${encodeURIComponent(apiKey)}`;

  try {
    const res = await fetch(url);
    if (!res.ok) {
      console.error("Google Sheets API Error:", res.status, await res.text());
      return "";
    }

    const data = await res.json();
    const rows = Array.isArray(data.values) ? data.values : [];
    const formattedQA = rows
      .filter((row) => row.length >= 2 && row[0] && row[1])
      .map((row, idx) => {
        const question = String(row[0]).trim();
        const answer = String(row[1]).trim();
        const category = row[2] ? `[${String(row[2]).trim()}] ` : "";
        return `${idx + 1}. ${category}Question: ${question}\nAnswer: ${answer}`;
      })
      .join("\n\n");

    if (env.QA_CACHE && formattedQA) {
      await env.QA_CACHE.put(CACHE_KEY, formattedQA, { expirationTtl: 600 });
    }

    return formattedQA;
  } catch (err) {
    console.error("Error fetching Google Sheets:", err);
    return "";
  }
}
