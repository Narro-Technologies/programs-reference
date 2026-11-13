/**
 * Roster and access codes. Copy with view.tsx and app/api/roster/route.ts.
 * Auth: partner key. Scopes: roster.write, codes.manage, founder_tokens.mint
 * PUT /cohorts/{id}/roster, POST /cohorts/{id}/codes:issue, POST /codes/{id}:revoke,
 * PATCH /cohorts/{id}/founders/{founder_id}
 */
import { issueCodes, loadRoster, revokeCode, updateFounderDetails } from "../../../narro";
import { NarroError } from "@/lib/narro";
import { founderRecordId, live } from "@/lib/portal";
import type { Founder } from "@/lib/types";

export async function runRoster(founder: Founder, action: string, input: Record<string, unknown>) {
  if (action === "upsert") {
    return live(() => loadRoster({
      founders: [{
        program_email: founder.email,
        member_id: founder.memberId,
        display_name: founder.name,
        first_name: founder.firstName,
        company_name: founder.company,
      }],
    }));
  }
  if (action === "issue") {
    return live(() => issueCodes({
      delivery: "export_once",
      founder_ids: [founder.memberId],
      expiry_days: 1,
    }));
  }
  if (action === "revoke") return live(() => revokeCode({ id: String(input.id ?? "") }));
  if (action === "details") {
    const founderId = await founderRecordId(founder);
    return live(() => updateFounderDetails({
      founder_id: founderId,
      company: { company_name: founder.company },
      profile: { display_name: founder.name },
    }));
  }
  throw new NarroError(400, "invalid_enum", "Choose a roster action.");
}
