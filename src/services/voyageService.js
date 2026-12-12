import { env } from "../config/env.js";
const ENDPOINT = "https://api.voyageai.com/v1/embeddings";
let lastRequestAt = 0;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function embedBatch(texts, inputType) {
  let lastError;
  for (let attempt = 0; attempt < 4; attempt++) {
    const wait = Math.max(0, 21000 - (Date.now() - lastRequestAt));
    if (wait) await sleep(wait);
    lastRequestAt = Date.now();
    try {
      const response = await fetch(ENDPOINT, { method: "POST", headers: { Authorization: `Bearer ${env.voyageApiKey}`, "Content-Type": "application/json" }, body: JSON.stringify({ model: env.voyageModel, input: texts, input_type: inputType, output_dimension: env.embeddingDimension }), signal: AbortSignal.timeout(60000) });
      if (!response.ok) { const body = await response.text(); const error = new Error(`Voyage API ${response.status}: ${body.slice(0, 500)}`); error.status = response.status; throw error; }
      const payload = await response.json();
      const rows = (payload.data || []).sort((a, b) => a.index - b.index);
      if (rows.length !== texts.length) throw new Error(`Voyage returned ${rows.length} embeddings for ${texts.length} inputs.`);
      return rows.map(row => {
        const values = row.embedding;
        if (!Array.isArray(values) || values.length !== env.embeddingDimension || !values.every(Number.isFinite)) throw new Error(`Voyage embedding dimension mismatch. Expected ${env.embeddingDimension}, got ${values?.length || 0}.`);
        return values;
      });
    } catch (error) {
      lastError = error; const status = Number(error.status || 0);
      if (attempt === 3 || (status && status < 500 && status !== 429)) break;
      await sleep(Math.min(15000, 1200 * (2 ** attempt)));
    }
  }
  throw new Error(`Voyage embedding failed: ${lastError?.message || "Unknown error"}`);
}
export async function embedTexts(texts, inputType = "document") {
  if (!Array.isArray(texts) || !texts.length) return [];
  const result = [];
  for (let i = 0; i < texts.length; i += 8) result.push(...await embedBatch(texts.slice(i, i + 8), inputType));
  return result;
}
export async function embedText(text, inputType = "query") {
  if (typeof text !== "string" || !text.trim()) throw new Error("Text is required for embedding.");
  return (await embedTexts([text], inputType))[0];
}
