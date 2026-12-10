/**
 * Billing reads. Auth: partner key. Scope: usage.read
 * GET /billing/intro-charges, GET /cohorts/current/usage
 */
import { getCohortUsage, listIntroCharges, NarroError } from "../../../narro";
import type { Seat } from "@/lib/types";

export async function runBilling(_seat: Seat, action: string) {
  if (action === "charges") return listIntroCharges({ limit: 25 });
  if (action === "usage") return getCohortUsage({ limit: 25 });
  throw new NarroError("invalid_enum", "Choose charges or usage.", "Use charges or usage.", 400, null);
}
