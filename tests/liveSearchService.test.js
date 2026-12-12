import test from "node:test";
import assert from "node:assert/strict";
import { searchCurrentWeb } from "../src/services/liveSearchService.js";

const clock = { iso: "2026-12-12T12:00:00.000Z", local: "12 December 2026, IST" };

test("sends the required clock and API key to Tavily and normalizes results", async () => {
  let request;
  const results = await searchCurrentWeb("Who is the PM of India?", clock, {
    apiKey: "test-key",
    fetchImpl: async (url, options) => {
      request = { url, options, body: JSON.parse(options.body) };
      return {
        ok: true, json: async () => ({
          results: [
            { title: "Older", url: "https://example.com/old", content: "Old source", score: 0.2 },
            { title: "Newer", url: "https://example.org/new", content: "New source", score: 0.9, published_date: "2026-12-11" },
            { title: "Unsafe", url: "http://example.net/no", content: "Not HTTPS", score: 1 }
          ]
        })
      };
    }
  });
  assert.equal(request.url, "https://api.tavily.com/search");
  assert.equal(request.body.api_key, "test-key");
  assert.match(request.body.query, /12 December 2026, IST/);
  assert.equal(results.length, 2);
  assert.equal(results[0].title, "Newer");
  assert.equal(results[0].publishedDate, "2026-12-11");
});

test("does not call Tavily when no key is configured", async () => {
  let called = false;
  const result = await searchCurrentWeb("Who is the PM?", clock, { fetchImpl: async () => { called = true; } });
  assert.deepEqual(result, []);
  assert.equal(called, false);
});

test("surfaces provider HTTP failures", async () => {
  await assert.rejects(
    searchCurrentWeb("Who is the PM?", clock, { apiKey: "test", fetchImpl: async () => ({ ok: false, status: 401 }) }),
    /HTTP 401/
  );
});

test("rejects malformed provider responses", async () => {
  await assert.rejects(
    searchCurrentWeb("Who is the PM?", clock, { apiKey: "test", fetchImpl: async () => ({ ok: true, json: async () => ({ results: "bad" }) }) }),
    /invalid response/
  );
});
