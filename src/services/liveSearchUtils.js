const CURRENT_FACT_PATTERNS = [
  /\b(current|currently|present|latest|recent|newest|today|tonight|yesterday|right now|this week|this month|this year|as of|up[- ]to[- ]date)\b/i,
  /\b(who(?:'s| is)\s+(?:the\s+)?(?:pm\b|cm\b|prime minister|president|chief minister|governor|ceo|chairman|leader|minister))\b/i,
  /\b(?:prime minister|president|chief minister|governor|cabinet|minister|government|office holder|election|election result|breaking news)\b/i,
  /\b(?:who is|who\x27s|current|present|latest)\s+(?:the\s+)?(?:cm|pm)\s+(?:of|for)\b/i,
  /\b(?:what happened|what's happening|what is happening|news|weather|temperature|forecast|stock price|share price|gold price|silver price|exchange rate|currency rate|crypto price|score|standings|fixture|schedule|release date|population estimate)\b/i,
  /\b(?:how much does .{1,80} cost|price of .{1,80}|who won .{1,80}|is .{1,80} still .{1,40})\b/i
];

export function needsCurrentInformation(question) {
  if (typeof question !== "string" || !question.trim()) return false;
  return CURRENT_FACT_PATTERNS.some(pattern => pattern.test(question));
}

export function buildTavilySearchPayload(question, clock) {
  if (typeof question !== "string" || !question.trim()) throw new Error("A search question is required.");
  if (!clock?.local || !clock?.iso) throw new Error("A current date/time value is required for live search.");
  const newsQuery = /\b(news|breaking|election|election result|what happened|what's happening|what is happening|latest developments|war|conflict|crisis)\b/i.test(question);
  return {
    query: `${question.trim()}\nFind information current as of ${clock.local} (${clock.iso}). Prefer the newest available sources and report publication dates.`,
    search_depth: "advanced",
    topic: newsQuery ? "news" : "general",
    ...(newsQuery ? { time_range: "month" } : {}),
    max_results: 8,
    include_answer: false,
    include_raw_content: false
  };
}
