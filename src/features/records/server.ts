/**
 * Records Narro keeps for one seat.
 * Auth: founder token. Scopes: records.read, meetings.read
 * GET /deep-dives | /pitches | /screenings | /meetings
 */
import { listDeepDives, listFounderMeetings, listPitches, listScreenings, NarroError } from "../../../narro";
import { withFounderToken } from "@/lib/founder-token";
import type { Seat } from "@/lib/types";

const calls = {
  "deep-dives": listDeepDives,
  pitches: listPitches,
  screenings: listScreenings,
  meetings: listFounderMeetings,
};

export async function runRecords(seat: Seat, action: string) {
  const call = calls[action as keyof typeof calls];
  if (!call) throw new NarroError("invalid_enum", "Choose a record type.", "Use deep-dives, pitches, screenings or meetings.", 400, null);
  return withFounderToken(seat, (token) => call(token, { limit: 10 }));
}
