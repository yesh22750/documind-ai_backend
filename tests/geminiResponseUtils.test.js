import test from "node:test";
import assert from "node:assert/strict";
import { extractGeminiText } from "../src/services/geminiResponseUtils.js";

test("extracts text from the SDK text function", () => {
  assert.equal(extractGeminiText({ text: () => "  Hello Gemini  " }), "Hello Gemini");
});

test("extracts text from candidate parts when the convenience accessor is absent", () => {
  assert.equal(extractGeminiText({ candidates: [{ content: { parts: [{ text: "Part one" }, { text: "Part two" }] } }] }), "Part one\nPart two");
});

test("reports blocked or empty Gemini responses clearly", () => {
  assert.throws(() => extractGeminiText({ promptFeedback: { blockReason: "SAFETY" } }), /blockReason=SAFETY/);
});
