/**
 * Roster and access codes. Auth: partner key. Scopes: roster.write, codes.manage, founder_tokens.mint
 * PUT /cohorts/{id}/roster, POST /cohorts/{id}/codes:issue, POST /codes/{id}:revoke, PATCH /cohorts/{id}/founders/{founder_id}
 * Each call sends only the signed-in demo seat, never a whole cohort.
 */
import { issueCodes, loadRoster, NarroError, revokeCode, updateFounderDetails } from "../../../narro";
import { seatFounderId } from "@/lib/founder-token";
import type { Seat } from "@/lib/types";

const memberId = (seat: Seat) => seat.email.split("@")[0];

export async function runRoster(seat: Seat, action: string, input: Record<string, unknown>) {
  if (action === "upsert") {
    const [first, ...rest] = seat.name.split(" ");
    return loadRoster({
      founders: [{
        program_email: seat.email,
        member_id: memberId(seat),
        display_name: seat.name,
        first_name: first,
        last_name: rest.join(" ") || undefined,
        company_name: seat.company.replace(" (sample)", ""),
      }],
    });
  }
  if (action === "issue") {
    // export_once: the code is returned in this answer only. Nothing is emailed from a demo.
    return issueCodes({ delivery: "export_once", founder_ids: [await seatFounderId(seat)], expiry_days: 1 });
  }
  if (action === "revoke") return revokeCode({ id: String(input.id ?? "") });
  if (action === "details") {
    return updateFounderDetails({
      founder_id: await seatFounderId(seat),
      company: { company_name: seat.company.replace(" (sample)", "") },
      profile: { display_name: seat.name },
    });
  }
  throw new NarroError("invalid_enum", "Choose a roster action.", "Use upsert, issue, revoke or details.", 400, null);
}
