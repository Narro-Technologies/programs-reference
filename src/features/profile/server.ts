import { getMyCompany, getMyProfileReadiness, getMyRequirements, NarroError, updateMyCompany } from "../../../narro";
import { withFounderToken } from "@/lib/founder-token";
import type { Seat } from "@/lib/types";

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

async function loadAll(seat: Seat) {
  return withFounderToken(seat, async (token) => {
    const [company, readiness, requirements] = await Promise.all([
      soft(() => getMyCompany(token)),
      soft(() => getMyProfileReadiness(token)),
      soft(() => getMyRequirements(token)),
    ]);
    return {
      company: company.value,
      readiness: readiness.value,
      requirements: requirements.value,
      errors: { company: company.error, readiness: readiness.error, requirements: requirements.error },
    };
  });
}

/** company_profile_invalid names every bad field: keep them in the message so the screen shows them. */
function withFieldErrors(cause: unknown): never {
  if (cause instanceof NarroError && cause.errors.length) {
    const lines = cause.errors.map((e) => `${e.field}: ${e.problem ?? e.code}${e.allowed?.length ? ` (allowed: ${e.allowed.join(", ")})` : ""}`);
    const wrapped = new NarroError(cause.code, `${cause.message} ${lines.join("; ")}`, cause.fix, cause.status, cause.requestId, cause.retryAfter);
    wrapped.hint = cause.hint;
    throw wrapped;
  }
  throw cause;
}

export async function runProfile(seat: Seat, action: string, input: Record<string, unknown>) {
  switch (action) {
    case "load":
      return loadAll(seat);
    case "save": {
      const patch = input.patch && typeof input.patch === "object" ? (input.patch as Record<string, unknown>) : {};
      const receipt = await withFounderToken(seat, (token) => updateMyCompany(token, patch)).catch(withFieldErrors);
      return { receipt, ...(await loadAll(seat)) };
    }
    default:
      throw new NarroError("unknown_action", `Unknown profile action: ${action}`, "Use load or save.", 400, null);
  }
}
