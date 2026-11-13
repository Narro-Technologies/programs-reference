/**
 * Records Narro keeps for one seat.
 * Auth: founder token. Scopes: records.read, meetings.read
 * GET /deep-dives | /pitches | /screenings | /meetings
 */
import { listDeepDives, listFounderMeetings, listPitches, listScreenings } from "../../../narro";
import { NarroError } from "@/lib/narro";
import { live, liveToken } from "@/lib/portal";
import type { Founder } from "@/lib/types";

const calls = {
  "deep-dives": listDeepDives,
  pitches: listPitches,
  screenings: listScreenings,
  meetings: listFounderMeetings,
};

export async function runRecords(founder: Founder, action: string) {
  const call = calls[action as keyof typeof calls];
  if (!call) throw new NarroError(400, "invalid_enum", "Choose a record type.");
  const token = await liveToken(founder);
  return live(() => call(token, { limit: 10 }));
}
