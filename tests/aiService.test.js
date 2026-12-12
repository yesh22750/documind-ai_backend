import test from "node:test";
import assert from "node:assert/strict";
import { needsCurrentInformation, buildTavilySearchPayload } from "../src/services/liveSearchUtils.js";

const fixedClock = {
  iso: "2026-12-12T12:00:00.000Z",
  local: "Saturday, 12 December 2026 at 5:30:00 pm IST",
  year: "2026"
};

test("detects common current-information questions", () => {
  for (const question of [
    "Who is PM of India?",
    "who is the cm of tamilnadu?",
    "Who is CM of Tamil Nadu?",
    "Who is the Chief Minister of Tamil Nadu?",
    "What is the latest iPhone release?",
    "What happened in the election today?",
    "What is the current exchange rate?"
  ]) assert.equal(needsCurrentInformation(question), true, question);
});

test("does not classify ordinary stable questions as time-sensitive", () => {
  assert.equal(needsCurrentInformation("Explain photosynthesis."), false);
  assert.equal(needsCurrentInformation("How does a binary search work?"), false);
  assert.equal(needsCurrentInformation(null), false);
});

test("builds date-aware general search requests", () => {
  const payload = buildTavilySearchPayload("Who is PM of India?", fixedClock);
  assert.match(payload.query, /current as of Saturday, 12 December 2026/);
  assert.equal(payload.topic, "general");
  assert.equal(payload.max_results, 8);
});

test("uses recent news search for current events", () => {
  const payload = buildTavilySearchPayload("Latest election news", fixedClock);
  assert.equal(payload.topic, "news");
  assert.equal(payload.time_range, "month");
});

test("detects present-day cabinet and commodity questions", () => {
  for (const question of [
    "Tell me about India's present cabinet",
    "How much does gold cost in India today?",
    "What is the weather in Chennai?",
    "Who won the latest election?"
  ]) assert.equal(needsCurrentInformation(question), true, question);
});

test("rejects missing clock and empty question for Tavily payloads", () => {
  assert.throws(() => buildTavilySearchPayload("current PM"), /date\/time/);
  assert.throws(() => buildTavilySearchPayload(" ", fixedClock), /question/);
});
