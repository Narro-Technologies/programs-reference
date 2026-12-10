import {
  dismissOpportunity,
  getOpportunitiesStatus,
  getOpportunity,
  getPair,
  getPairsStatus,
  listOpportunities,
  listPairs,
  markOpportunitySeen,
  NarroError,
  requestOpportunityService,
  requestPairIntro,
  saveOpportunityApplication,
  saveOpportunityPilotRequest,
  submitOpportunityApplication,
  submitOpportunityPilotRequest,
  withdrawOpportunityApplication,
  withdrawOpportunityPilotRequest,
} from "../../../narro";
import { withFounderToken } from "@/lib/founder-token";
import type { Seat } from "@/lib/types";

type Input = Record<string, unknown>;

function text(input: Input, name: string): string {
  const value = input[name];
  return typeof value === "string" ? value : "";
}

function need(input: Input, name: string): string {
  const value = text(input, name);
  if (!value) throw new NarroError("missing_argument", `${name} is required.`, `Send ${name}.`, 400, null);
  return value;
}

/** Only the fields the founder filled in: an empty field is left out, never sent. */
function present(input: Input, names: string[]): Input {
  const out: Input = {};
  for (const name of names) {
    const value = input[name];
    if (value === undefined || value === null || value === "") continue;
    out[name] = value;
  }
  return out;
}

const PILOT_FIELDS = ["project_summary", "pilot_goal", "timeline_months", "site_preference", "trl", "contact_name", "contact_email", "contact_phone", "budget", "consent_share", "version"];

export async function runMatches(seat: Seat, action: string, input: Input): Promise<unknown> {
  return withFounderToken(seat, async (token) => {
    const cursor = text(input, "cursor") || undefined;
    switch (action) {
      case "pairs":
        return listPairs(token, { scope: text(input, "scope") || "current", cursor });
      case "pairsStatus":
        return getPairsStatus(token);
      case "list":
        return listOpportunities(token, { kind: need(input, "kind"), cursor });
      case "status":
        return getOpportunitiesStatus(token);
      case "get": {
        const id = need(input, "id");
        // A pair is addressed by its own id; everything else is an opportunity.
        if (id.startsWith("prs_")) return { type: "pair", data: await getPair(token, { id }) };
        return { type: "opportunity", data: await getOpportunity(token, { id }) };
      }
      case "seen":
        return markOpportunitySeen(token, { id: need(input, "id") });
      case "dismiss":
        return dismissOpportunity(token, { id: need(input, "id"), reason: need(input, "reason") });
      case "pairIntro": {
        const attachments = Array.isArray(input.attachments) && input.attachments.length ? { attachments: input.attachments } : {};
        return requestPairIntro(token, { id: need(input, "id"), slot: need(input, "slot"), ask_type: need(input, "ask_type"), message: need(input, "message"), ...attachments });
      }
      case "appSave": {
        const answers = input.answers && typeof input.answers === "object" ? { answers: input.answers } : {};
        return saveOpportunityApplication(token, { id: need(input, "id"), ...answers, ...present(input, ["section_id"]) });
      }
      case "appSubmit":
        return submitOpportunityApplication(token, { id: need(input, "id"), consent: input.consent === true });
      case "appWithdraw":
        return withdrawOpportunityApplication(token, { id: need(input, "id") });
      case "pilotSave":
        return saveOpportunityPilotRequest(token, { id: need(input, "id"), ...present(input, PILOT_FIELDS) });
      case "pilotSubmit":
        return submitOpportunityPilotRequest(token, { id: need(input, "id"), ...present(input, PILOT_FIELDS), consent_share: input.consent_share === true });
      case "pilotWithdraw":
        return withdrawOpportunityPilotRequest(token, { id: need(input, "id") });
      case "service":
        return requestOpportunityService(token, { id: need(input, "id"), message: need(input, "message"), ...present(input, ["intake_answers", "budget"]) });
      default:
        throw new NarroError("unknown_action", `Unknown action: ${action}.`, "Use one of the matches actions.", 400, null);
    }
  });
}
