// Founder tokens: minted by the partner key (POST /founder-tokens), kept on the server, refreshed before refresh_after.
// A founder token sees one founder and nothing else. It is never sent to the browser.
import { createFounderToken, NarroError } from "../../narro";
import type { Seat } from "./types";

export type MintSummary = { founderId: string; founderState: string; missing: string[]; refreshAt: number; expiresAt: string | null };
type Cached = MintSummary & { token: string };

const store = globalThis as unknown as { __v2Tokens?: Map<string, Cached>; __v2Flights?: Map<string, Promise<Cached>> };
const tokens = (store.__v2Tokens ??= new Map<string, Cached>());
const flights = (store.__v2Flights ??= new Map<string, Promise<Cached>>());

const CONSENT_TEXT_VERSION = "narro-program-consent-text-2026-11-01";

function list(value: unknown): string[] {
  return Array.isArray(value) ? value.map(String) : [];
}

/** Mints a founder token for a seat. The company block is the founder's intake; Narro creates the founder and company when new. */
async function mint(seat: Seat): Promise<Cached> {
  const minted = (await createFounderToken({
    program_email: seat.email,
    company: { company_name: seat.company.replace(" (sample)", "") },
    consent: { accepted: true, text_version: CONSENT_TEXT_VERSION },
  })) as Record<string, unknown>;
  const token = typeof minted.token === "string" ? minted.token : "";
  if (!token) throw new NarroError("empty_token", "The founder token answer had no token.", "Check the partner key and the sandbox.", 502, null);
  const refreshAfter = typeof minted.refresh_after === "string" ? Date.parse(minted.refresh_after) : NaN;
  const expiresAt = typeof minted.expires_at === "string" ? minted.expires_at : null;
  const fallback = Date.now() + 10 * 60 * 1000;
  return {
    token,
    founderId: String(minted.founder_id ?? ""),
    founderState: String(minted.founder_state ?? ""),
    missing: list(minted.missing_fields),
    refreshAt: Number.isNaN(refreshAfter) ? fallback : refreshAfter,
    expiresAt,
  };
}

/** Mints once per seat; concurrent callers share the same mint. */
async function current(seat: Seat, force = false): Promise<Cached> {
  const cached = tokens.get(seat.email);
  if (cached && !force && Date.now() < cached.refreshAt) return cached;
  const inFlight = flights.get(seat.email);
  if (inFlight) return inFlight;
  const flight = mint(seat)
    .then((fresh) => {
      tokens.set(seat.email, fresh);
      return fresh;
    })
    .finally(() => flights.delete(seat.email));
  flights.set(seat.email, flight);
  return flight;
}

/** Signs a seat in: mints (or re-mints) and returns what the sign-in screen may show. Never the token. */
export async function signInSeat(seat: Seat): Promise<MintSummary> {
  const fresh = await current(seat, true);
  const { token: _token, ...summary } = fresh;
  return summary;
}

/** The founder record id (fdr_...) of a signed-in seat, as the mint returned it. Program calls with the partner key name the founder by it. */
export async function seatFounderId(seat: Seat): Promise<string> {
  const id = (await current(seat)).founderId;
  if (!id) throw new NarroError("founder_id_missing", "The founder token answer had no founder_id.", "Sign in again.", 502, null);
  return id;
}

export async function seatToken(seat: Seat): Promise<string> {
  return (await current(seat)).token;
}

/** Runs a call with the seat's founder token; on a 401 it mints again once (the old token may have been rotated). */
export async function withFounderToken<T>(seat: Seat, run: (token: string) => Promise<T>): Promise<T> {
  try {
    return await run(await seatToken(seat));
  } catch (error) {
    if (error instanceof NarroError && error.status === 401) {
      tokens.delete(seat.email);
      return await run(await seatToken(seat));
    }
    throw error;
  }
}

export function forgetSeat(seat: Seat): void {
  tokens.delete(seat.email);
}
