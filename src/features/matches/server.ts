/**
 * Masked matches and a fresh match run.
 * Auth: founder token. createMatches needs matches.read.
 * POST /matches, GET /me/matches/investors, GET /me/targets/customers, GET /me/statuses
 */
import { createMatches, listCustomerTargets, listInvestorMatches, listStatuses } from "../../../narro";
import { NarroError } from "@/lib/narro";
import { live, liveToken } from "@/lib/portal";
import type { Founder } from "@/lib/types";

export async function runMatches(founder: Founder, action: string) {
  const token = await liveToken(founder);
  if (action === "create") return live(() => createMatches(token, { limit: 6 }));
  if (action === "investors") return live(() => listInvestorMatches(token, { limit: 25 }));
  if (action === "customers") return live(() => listCustomerTargets(token, { limit: 25 }));
  if (action === "statuses") return live(() => listStatuses(token));
  throw new NarroError(400, "invalid_enum", "Choose a match action.");
}
