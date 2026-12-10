import {
  activateRound, changeRound, completeRound, createRoundInvestment, createRoundRequest, endRound, getRound, getRoundPulse, getRoundRequest,
  getRoundWorkspace, listRoundInvestments, listRoundRequests, listRounds, makeMainRound, NarroError, pauseRound, resumeRound, startRound,
  updateRoundInvestment, updateRoundWorkspace,
} from "../../../narro";
import { withFounderToken } from "@/lib/founder-token";
import type { Seat } from "@/lib/types";

type Obj = Record<string, unknown>;

const TEXT_TERMS = ["name", "currency", "round_type", "instrument", "lead_investor", "notes", "target_close"];
const NUMBER_TERMS = ["target_amount", "valuation", "valuation_cap", "discount_pct", "interest_pct", "maturity_months", "price_per_share", "option_pool_pct", "min_cheque", "max_cheque"];
const BOOL_TERMS = ["mfn", "pro_rata"];

/** Only schema fields go out; empty text is left unsent. */
function terms(input: Obj, withDraft: boolean): Obj {
  const out: Obj = {};
  for (const key of TEXT_TERMS) {
    const v = input[key];
    if (typeof v === "string" && v.trim()) out[key] = v.trim();
  }
  for (const key of NUMBER_TERMS) {
    const v = input[key];
    if (v === "" || v == null) continue;
    const n = Number(v);
    if (!Number.isNaN(n)) out[key] = n;
  }
  for (const key of BOOL_TERMS) if (typeof input[key] === "boolean") out[key] = input[key];
  if (withDraft && input.draft === true) out.draft = true;
  return out;
}

function pick(source: unknown, keys: string[]): Obj {
  const out: Obj = {};
  if (source && typeof source === "object") for (const key of keys) if ((source as Obj)[key] !== undefined) out[key] = (source as Obj)[key];
  return out;
}

function list(value: unknown, keys: string[]): Obj[] | undefined {
  return Array.isArray(value) ? value.map((item) => pick(item, keys)) : undefined;
}

/** The workspace patch: lists replace whole lists, and Narro-owned fields (data_room, documents) are not sent back. */
function workspacePatch(input: Obj): Obj {
  const out: Obj = {};
  const minimum = input.minimum_close;
  if (minimum !== "" && minimum != null && !Number.isNaN(Number(minimum))) out.minimum_close = Number(minimum);
  const lists: [string, string[]][] = [
    ["positions", ["id", "name", "stage", "soft_amount", "committed_amount", "email", "firm", "notes", "pro_rata", "allocation_id", "closing_id"]],
    ["closings", ["id", "name", "status", "target", "date", "conditions"]],
    ["tranches", ["id", "investor_name", "amount", "due", "milestone", "status"]],
    ["allocations", ["id", "kind", "label", "amount"]],
    ["rules", ["id", "on"]],
  ];
  for (const [name, keys] of lists) {
    const items = list(input[name], keys);
    if (items) out[name] = items;
  }
  return out;
}

function str(value: unknown): string {
  return value == null ? "" : String(value);
}

/** round_not_ready is a normal step of the flow: hand the missing list (with the call that sends each) to the screen. */
async function guarded(run: () => Promise<unknown>): Promise<unknown> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof NarroError && error.status === 409) {
      const body = (error.body ?? {}) as Obj;
      const missing = Array.isArray(body.missing) ? body.missing.filter((m) => m && typeof m === "object") : [];
      if (error.code === "round_not_ready" || missing.length) {
        return { not_ready: true, code: error.code, message: error.message, hint: error.hint, request_id: error.requestId, missing };
      }
    }
    throw error;
  }
}

export async function runRound(seat: Seat, action: string, input: Obj): Promise<unknown> {
  const id = str(input.id);
  const call = <T>(run: (token: string) => Promise<T>) => withFounderToken(seat, run);
  switch (action) {
    case "list":
      return call((t) => listRounds(t, {}));
    case "get":
      return call((t) => getRound(t, { id }));
    case "start":
      return guarded(() => call((t) => startRound(t, terms(input, true))));
    case "activate":
      return guarded(() => call((t) => activateRound(t, { id })));
    case "pause":
      return call((t) => pauseRound(t, { id }));
    case "resume":
      return call((t) => resumeRound(t, { id }));
    case "complete":
      return call((t) => completeRound(t, { id }));
    case "make_main":
      return call((t) => makeMainRound(t, { id }));
    case "end":
      return call((t) => endRound(t, { id, reason: str(input.reason) || "stopped" }));
    case "change":
      return call((t) => changeRound(t, { id, if_match: str(input.if_match), ...terms(input, false) }));
    case "pulse":
      return call((t) => getRoundPulse(t, { id }));
    case "workspace":
      return call((t) => getRoundWorkspace(t, { id }));
    case "update_workspace":
      return call((t) => updateRoundWorkspace(t, { id, if_match: str(input.if_match), ...workspacePatch(input) }));
    case "investments":
      return call((t) => listRoundInvestments(t, { id }));
    case "create_investment":
      return call((t) => createRoundInvestment(t, { id, ...investment(input) }));
    case "update_investment":
      return call((t) => updateRoundInvestment(t, { id, iid: str(input.iid), ...investment(input) }));
    case "requests":
      return call((t) => listRoundRequests(t, { id }));
    case "get_request":
      return call((t) => getRoundRequest(t, { id, rid: str(input.rid) }));
    case "create_request": {
      const body: Obj = { kind: str(input.kind) };
      if (str(input.subject).trim()) body.subject = str(input.subject).trim();
      if (str(input.note).trim()) body.note = str(input.note).trim();
      return call((t) => createRoundRequest(t, { id, ...body }));
    }
    default:
      throw new NarroError("unknown_action", `Unknown round action: ${action}.`, "Check the action name.", 400, null);
  }
}

function investment(input: Obj): Obj {
  const out: Obj = {};
  for (const key of ["investor_name", "date", "status", "notes", "currency", "instrument"]) {
    const v = input[key];
    if (typeof v === "string" && v.trim()) out[key] = v.trim();
  }
  for (const key of ["amount", "shares"]) {
    const v = input[key];
    if (v !== "" && v != null && !Number.isNaN(Number(v))) out[key] = Number(v);
  }
  return out;
}
