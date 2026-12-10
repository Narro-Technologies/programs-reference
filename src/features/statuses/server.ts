import { getIntro, getOpportunity, listIntros, listOpportunities, listPilotRequests, listStatuses, NarroError } from "../../../narro";
import { withFounderToken } from "@/lib/founder-token";
import type { Seat } from "@/lib/types";

type Input = Record<string, unknown>;

/** One read that may fail on its own (for example a switch that is off) without hiding the others. */
async function soft<T>(run: () => Promise<T>): Promise<{ value: T | null; error: string }> {
  try {
    return { value: await run(), error: "" };
  } catch (cause) {
    if (cause instanceof NarroError) {
      return { value: null, error: [cause.message, `(${cause.code})`, cause.hint ? `Next: ${cause.hint}` : "", cause.requestId ? `Request ${cause.requestId}.` : ""].filter(Boolean).join(" ") };
    }
    return { value: null, error: cause instanceof Error ? cause.message : "The call failed." };
  }
}

function need(input: Input, name: string): string {
  const value = input[name];
  if (typeof value !== "string" || !value) throw new NarroError("missing_argument", `${name} is required.`, `Send ${name}.`, 400, null);
  return value;
}

export async function runStatuses(seat: Seat, action: string, input: Input): Promise<unknown> {
  return withFounderToken(seat, async (token) => {
    switch (action) {
      case "overview": {
        const [labels, intros, pilotRequests, programs, services] = await Promise.all([
          soft(() => listStatuses(token)),
          soft(() => listIntros(token, {})),
          soft(() => listPilotRequests(token, {})),
          soft(() => listOpportunities(token, { kind: "program" })),
          soft(() => listOpportunities(token, { kind: "service" })),
        ]);
        return {
          labels: labels.value,
          intros: intros.value,
          pilotRequests: pilotRequests.value,
          programs: programs.value,
          services: services.value,
          errors: { labels: labels.error, intros: intros.error, pilotRequests: pilotRequests.error, programs: programs.error, services: services.error },
        };
      }
      case "intro":
        return getIntro(token, { id: need(input, "id") });
      case "opportunity":
        return getOpportunity(token, { id: need(input, "id") });
      default:
        throw new NarroError("unknown_action", `Unknown action: ${action}.`, "Use one of the statuses actions.", 400, null);
    }
  });
}
