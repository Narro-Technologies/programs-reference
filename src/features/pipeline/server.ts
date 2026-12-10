/**
 * The founder's pipeline: cards for the people they touched, and the introduction requests behind them.
 * Auth: founder token. Scope: portal.read (introductions: intros.request to withdraw).
 * GET /me/pipeline, PATCH /me/pipeline, GET /me/intros, POST /me/intros/{id}:withdraw
 */
import { listIntros, listPipeline, NarroError, updatePipelineItem, withdrawIntro } from "../../../narro";
import { withFounderToken } from "@/lib/founder-token";
import type { Seat } from "@/lib/types";

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
function need(input: Record<string, unknown>, name: string): string {
  const value = text(input[name]);
  if (!value) throw new NarroError("missing_argument", `${name} is required.`, `Send ${name}.`, 400, null);
  return value;
}

export async function runPipeline(seat: Seat, action: string, input: Record<string, unknown>) {
  return withFounderToken(seat, async (token) => {
    switch (action) {
      case "overview": {
        const [pipeline, intros] = await Promise.all([listPipeline(token, { limit: 50 }), listIntros(token, { limit: 50 })]);
        return { pipeline, intros };
      }
      case "move": return updatePipelineItem(token, { target_ref: need(input, "target_ref"), status: need(input, "status"), ...(text(input.note) ? { note: text(input.note) } : {}) });
      case "withdraw": return withdrawIntro(token, { id: need(input, "id"), reason: "no_longer_needed" });
      default: throw new NarroError("invalid_enum", "Choose a pipeline action.", "Use overview, move or withdraw.", 400, null);
    }
  });
}
