/**
 * Billing reads. Copy with view.tsx and app/api/billing/route.ts.
 * Auth: partner key. Scope: usage.read
 * GET /billing/intro-charges, GET /cohorts/current/usage
 */
import { getCohortUsage, listIntroCharges } from "../../../narro";
import { NarroError } from "@/lib/narro";
import { live } from "@/lib/portal";

export async function runBilling(action: string) {
  if (action === "charges") return live(() => listIntroCharges({ limit: 25 }));
  if (action === "usage") return live(() => getCohortUsage({ limit: 25 }));
  throw new NarroError(400, "invalid_enum", "Choose charges or usage.");
}
