/**
 * Network. Copy with view.tsx, canvas.tsx, model.ts and app/api/network/route.ts.
 * Auth: founder token. Scope: network.read
 * POST /network/meet-first | introducers | path | raise-pathway | rooms | gaps | changes
 * Path takes an inv_ id from an earlier answer, or an organization name.
 * Raise pathway takes the amount to raise. Limit is 1 to 10.
 */
import {
  networkChanges,
  networkGaps,
  networkIntroducers,
  networkMeetFirst,
  networkPath,
  networkRaisePathway,
  networkRooms,
} from "../../../narro";
import { NarroError } from "@/lib/narro";
import { live, liveToken } from "@/lib/portal";
import type { Founder } from "@/lib/types";
import { PICTURE_QUERIES, type QueryName } from "./model";

const calls = {
  changes: networkChanges,
  gaps: networkGaps,
  introducers: networkIntroducers,
  "meet-first": networkMeetFirst,
  path: networkPath,
  "raise-pathway": networkRaisePathway,
  rooms: networkRooms,
} as const;

function limitOf(value: unknown): number {
  const limit = Number(value ?? 8);
  if (!Number.isFinite(limit)) return 8;
  return Math.min(10, Math.max(1, Math.round(limit)));
}

function queriesOf(value: unknown): QueryName[] {
  const requested = Array.isArray(value) ? value.map(String) : PICTURE_QUERIES;
  return requested.filter((item): item is QueryName => item in calls);
}

async function ask(founder: Founder, query: QueryName, input: Record<string, unknown>) {
  const token = await liveToken(founder);
  const body: Record<string, unknown> = { limit: limitOf(input.limit) };
  const target = typeof input.target_id === "string" ? input.target_id.trim() : "";
  if ((query === "path" || query === "introducers") && target) body.target_id = target;
  if (query === "raise-pathway" && input.amount != null && input.amount !== "") {
    const amount = Number(input.amount);
    if (!Number.isFinite(amount) || amount < 0) {
      throw new NarroError(400, "malformed_field", "The raise amount needs to be a number of currency units.");
    }
    body.amount = Math.round(amount);
  }
  if (query === "path" && !target) {
    throw new NarroError(400, "missing_field", "Select someone on the graph before tracing a path. The path uses their investor id, not the match id.");
  }
  return live(() => calls[query](token, body));
}

export async function runNetwork(founder: Founder, action: string, input: Record<string, unknown>) {
  if (action === "compose") {
    const queries = queriesOf(input.queries);
    if (!queries.length) throw new NarroError(400, "invalid_enum", "Choose a network question.");
    const answers: { query: QueryName; ok: boolean; data?: unknown; message?: string }[] = [];
    for (const query of queries) {
      try {
        answers.push({ query, ok: true, data: await ask(founder, query, input) });
      } catch (error) {
        const message = error instanceof Error ? error.message : "This question failed.";
        answers.push({ query, ok: false, message });
        if (/rate|too many|used up|daily/i.test(message)) break;
      }
    }
    return { answers };
  }
  const query = action as QueryName;
  if (!(query in calls)) throw new NarroError(400, "invalid_enum", "Choose a network question.");
  return ask(founder, query, input);
}
