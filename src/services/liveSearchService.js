import { buildTavilySearchPayload } from "./liveSearchUtils.js";

function safeProviderMessage(value) {
  return String(value || "").replace(/(api[_ -]?key\s*[:=]\s*)[^\s,;]+/ig, "$1[redacted]").slice(0, 500);
}

export async function searchCurrentWeb(question, clock, { apiKey, fetchImpl = fetch } = {}) {
  if (!apiKey) return [];
  let response;
  try {
    response = await fetchImpl("https://api.tavily.com/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ api_key: apiKey, ...buildTavilySearchPayload(question, clock) }),
      signal: AbortSignal.timeout(20000)
    });
  } catch (error) {
    throw new Error(`Tavily network request failed: ${safeProviderMessage(error.message)}`);
  }

  if (!response.ok) {
    let detail = "";
    try { detail = safeProviderMessage(await response.text()); } catch { /* no response body */ }
    throw new Error(`Tavily returned HTTP ${response.status}${detail ? `: ${detail}` : ""}`);
  }

  let payload;
  try { payload = await response.json(); }
  catch { throw new Error("Tavily returned a response that was not valid JSON."); }

  if (!payload || (payload.results !== undefined && !Array.isArray(payload.results))) {
    throw new Error("Tavily returned an invalid response: results must be an array.");
  }

  return (payload.results || [])
    .map((item) => ({
      title: String(item.title || "Web result").slice(0, 240),
      url: String(item.url || ""),
      content: String(item.content || "").slice(0, 2200),
      score: Number.isFinite(Number(item.score)) ? Number(item.score) : 0,
      publishedDate: String(item.published_date || item.publishedDate || "")
    }))
    .filter((item) => /^https:\/\//i.test(item.url) && item.content.trim())
    .sort((a, b) => b.score - a.score)
    .slice(0, 8);
}
