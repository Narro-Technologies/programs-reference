import {
  getPilot,
  getPilotRequest,
  listPilotRequests,
  listPilots,
  NarroError,
  startPilotRequest,
  submitPilotRequest,
  updatePilotRequest,
  withdrawPilotRequest,
} from "../../../narro";
import { withFounderToken } from "@/lib/founder-token";
import type { Seat } from "@/lib/types";

type Input = Record<string, unknown>;

function need(input: Input, name: string): string {
  const value = input[name];
  if (typeof value !== "string" || !value) throw new NarroError("missing_argument", `${name} is required.`, `Send ${name}.`, 400, null);
  return value;
}

/** Only the answers the founder filled in; an empty field is left out. */
function answers(input: Input): Input {
  const out: Input = {};
  for (const name of ["project_summary", "pilot_goal", "timeline_months", "site_preference", "trl", "contact_name", "contact_email", "contact_phone", "budget", "version"]) {
    const value = input[name];
    if (value === undefined || value === null || value === "") continue;
    out[name] = value;
  }
  return out;
}

export async function runPilots(seat: Seat, action: string, input: Input): Promise<unknown> {
  return withFounderToken(seat, async (token) => {
    const cursor = typeof input.cursor === "string" && input.cursor ? input.cursor : undefined;
    switch (action) {
      case "list":
        return listPilots(token, { scope: input.scope === "open" ? "open" : "qualified", cursor });
      case "get":
        return getPilot(token, { pilot_ref: need(input, "ref") });
      case "start":
        return startPilotRequest(token, { pilot_ref: need(input, "ref"), ...answers(input) });
      case "requests":
        return listPilotRequests(token, { cursor });
      case "request":
        return getPilotRequest(token, { id: need(input, "id") });
      case "update":
        return updatePilotRequest(token, { id: need(input, "id"), ...answers(input) });
      case "submit":
        return submitPilotRequest(token, { id: need(input, "id"), ...answers(input), consent_share: input.consent_share === true });
      case "withdraw":
        return withdrawPilotRequest(token, { id: need(input, "id") });
      default:
        throw new NarroError("unknown_action", `Unknown action: ${action}.`, "Use one of the pilots actions.", 400, null);
    }
  });
}
