/**
 * Rounds. Copy with view.tsx and app/api/rounds/route.ts.
 * Auth: founder token. Scopes: rounds.read, rounds.write
 * GET /rounds, POST /rounds, PATCH /rounds/{id} (If-Match), POST /rounds/{id}/end
 */
import { changeRound, endRound, listRounds, startRound } from "../../../narro";
import { NarroError } from "@/lib/narro";
import { live, liveToken } from "@/lib/portal";
import type { Founder } from "@/lib/types";

export async function runRounds(founder: Founder, action: string, input: Record<string, unknown>) {
  const token = await liveToken(founder);
  if (action === "list") return live(() => listRounds(token, {}));
  if (action === "start") {
    return live(() => startRound(token, {
      currency: String(input.currency ?? "CAD"),
      name: String(input.name ?? "Example seed"),
      target_amount: Number(input.target_amount ?? 500000),
      instrument: String(input.instrument ?? "safe"),
    }));
  }
  if (action === "change") {
    return live(() => changeRound(token, {
      id: String(input.id ?? ""),
      if_match: String(input.if_match ?? "1"),
      name: String(input.name ?? "Example seed updated"),
    }));
  }
  if (action === "end") return live(() => endRound(token, { id: String(input.id ?? ""), reason: String(input.reason ?? "paused") }));
  throw new NarroError(400, "invalid_enum", "Choose a round action.");
}
