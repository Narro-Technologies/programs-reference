import { advanceSandboxIntro, getSandboxWorkspace, NarroError, resetSandbox, triggerSandboxEvent } from "../../../narro";
import type { Seat } from "@/lib/types";

/** Sandbox controls are partner-key calls and only make sense with the sandbox (test) key. The key itself is never returned or logged. */
function requireSandboxKey(): void {
  const key = process.env.NARRO_PROGRAMS_API_KEY ?? "";
  if (!key.startsWith("narro_pk_test_")) {
    throw new NarroError("sandbox_key_required", "Sandbox controls run only with the sandbox key (it starts with narro_pk_test_). Set the sandbox key in NARRO_PROGRAMS_API_KEY on the server, then try again.", "Set NARRO_PROGRAMS_API_KEY to the sandbox key on the server, then try again.", 403, null);
  }
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export async function runSandbox(_seat: Seat, action: string, input: Record<string, unknown>): Promise<unknown> {
  requireSandboxKey();
  switch (action) {
    case "workspace":
      return getSandboxWorkspace();
    case "reset":
      return resetSandbox();
    case "advance":
      return advanceSandboxIntro({ id: text(input.id), to: text(input.to) });
    case "trigger": {
      const founderId = text(input.founder_id);
      return triggerSandboxEvent({ type: text(input.type), ...(founderId ? { founder_id: founderId } : {}) });
    }
    default:
      throw new NarroError("unknown_action", `Unknown sandbox action: ${action}.`, "Use workspace, reset, advance or trigger.", 400, null);
  }
}
