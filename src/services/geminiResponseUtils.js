/** Extract text safely across Google GenAI SDK response shapes. */
export function extractGeminiText(result) {
  let text = "";

  try {
    const value = typeof result?.text === "function" ? result.text() : result?.text;
    if (typeof value === "string") text = value.trim();
  } catch {
    // Some SDK response accessors throw when the response has no text part.
  }

  if (!text && Array.isArray(result?.candidates)) {
    text = result.candidates
      .flatMap((candidate) => candidate?.content?.parts || [])
      .map((part) => (typeof part?.text === "string" ? part.text : ""))
      .filter(Boolean)
      .join("\n")
      .trim();
  }

  if (!text) {
    const finishReason = result?.candidates?.[0]?.finishReason || "not-provided";
    const blockReason = result?.promptFeedback?.blockReason || "not-provided";
    throw new Error(`Gemini returned no text (finishReason=${finishReason}, blockReason=${blockReason}).`);
  }

  return text;
}
