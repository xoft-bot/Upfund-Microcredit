import { GatewayError, streamResponse } from "@lovable.dev/ai-gateway";
import { factsFor, instructions, onlyKnownNumbers, type OverdueFigures } from "./overdue-summary";

/** Null when no trustworthy sentence came back; the figures on screen do not depend on it. */
export async function writeOverdueSummary(figures: OverdueFigures): Promise<string | null> {
  try {
    const stream = await streamResponse({ model: "openai/gpt-6-astra", instructions, input: factsFor(figures), reasoning: { effort: "low" } });
    let text = "", done = false;
    for await (const event of stream) {
      if (event.type === "response.output_text.delta") text += event.delta;
      if (event.type === "response.completed") done = true;
    }
    if (done && onlyKnownNumbers(text, figures)) return text.trim();
    console.error("overdue summary rejected", { done, length: text.length });
  } catch (error) {
    if (!(error instanceof GatewayError)) throw error;
    console.error("overdue summary failed", error.code, error.httpStatus, error.ids);
  }
  return null;
}
