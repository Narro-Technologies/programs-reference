// narro.ts: the Narro Programs API client. Server-side only; no dependencies (Node 18+, Deno, Bun: any runtime with fetch).
import { randomUUID } from "node:crypto";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";

const KEY_ENV = "NARRO_PROGRAMS_API_KEY";
const BASE_ENV = "NARRO_PROGRAMS_API_BASE_URL";
const BODY_DEFAULTS = {schema_version: "standard.v1"};
const TIMEOUT_MS = 30_000;
const MAX_ATTEMPTS = 5;
const FIX: Record<number, string> = { 400: "Fix the arguments (SETUP.md, Endpoints).", 401: `Check ${KEY_ENV} or the founder token.`, 402: "Finish Billing in the Partner Hub.", 403: "Not permitted for this key or founder (SETUP.md, Troubleshooting).", 404: "Check the id.", 409: "Read the current state, then retry.", 410: "This version is retired: update the base URL.", 422: "Refused as sent: see SETUP.md, Troubleshooting.", 429: "Wait Retry-After seconds.", 500: "Retry later; quote the request id.", 503: "Retry later." };

export type Args = Record<string, unknown>;
export type Opts = { founderToken?: string; idempotencyKey?: string; signingSecret?: string; signal?: AbortSignal };
type Spec = { q?: string[]; h?: Record<string, string>; fx?: Record<string, string>; set?: Args; mp?: 1; nb?: 1; retry?: 1; sig?: 1; anon?: 1; pub?: 1 };

/** Every failure. `code` is specific in the sandbox and for founder-actionable cases; otherwise it is the category. Branch on `category` first. */
export class NarroError extends Error {
  code: string; fix: string | null; status: number; requestId: string | null; retryAfter: number | null;
  category: string | null = null; field: string | null = null; nextStep: { label?: string; href?: string } | string | null = null; body: unknown = null;
  /** company_profile_incomplete (409): the feature refused, the required fields it lacks, recommended ones, and the exact call that fixes it. */
  feature: string | null = null; missing: string[] = []; recommended: string[] = []; hint: string | null = null; docsUrl: string | null = null;
  fixCall: { method: string; path: string; body_example?: Record<string, string> } | null = null;
  /** company_profile_invalid (400) and other validation errors: every bad field, with the allowed values for option fields. */
  errors: { code: string; field: string; problem?: string; allowed?: string[] }[] = [];
  constructor(code: string, message: string, fix: string | null, status: number, requestId: string | null, retryAfter: number | null = null) {
    super(message);
    this.name = "NarroError"; this.code = code; this.fix = fix; this.status = status; this.requestId = requestId; this.retryAfter = retryAfter;
  }
}

/** True for a 404: an unknown id, or a route this deployment does not have (the front door answers a plain {"code":404,"message":...}). */
export function notDeployed(err: unknown): boolean {
  return err instanceof NarroError && err.status === 404;
}

function env(name: string): string {
  const v = process.env[name];
  if (!v) throw new NarroError("config_missing", `${name} is not set`, `Add ${name} to the server environment.`, 0, null);
  return v;
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function toError(res: Response, d: any): NarroError {
  const e = d && typeof d.error === "object" && d.error ? d.error : {};
  const code = String((typeof d?.error === "string" ? d.error : e.code) ?? d?.code ?? `http_${res.status}`);
  const ra = res.headers.get("retry-after") ?? d?.retry_after ?? d?.retryAfter ?? e.retryAfter;
  const retryAfter = ra == null || ra === "" || Number.isNaN(Number(ra)) ? null : Number(ra);
  const requestId = d?.request_id ?? d?.requestId ?? res.headers.get("X-Request-Id") ?? null;
  // The problem body (RFC 9457): next_step is { label, href } or a step id; field and detail appear in detailed environments.
  const next = d?.next_step ?? null;
  const nextLabel = typeof next === "string" ? next : next?.label ? `${next.label}${next.href ? ` (${next.href})` : ""}` : null;
  const err = new NarroError(code, String(e.message ?? d?.detail ?? d?.hint ?? d?.message ?? d?.title ?? res.statusText), d?.hint ?? nextLabel ?? FIX[res.status] ?? null, res.status, requestId, retryAfter);
  err.category = d?.category ?? null; err.field = d?.field ?? null; err.nextStep = next; err.body = d;
  err.feature = d?.feature ?? null; err.hint = d?.hint ?? null; err.docsUrl = d?.docs_url ?? null;
  err.missing = Array.isArray(d?.missing) ? d.missing.map(String) : []; err.recommended = Array.isArray(d?.recommended) ? d.recommended.map(String) : [];
  err.fixCall = d?.fix && typeof d.fix === "object" ? d.fix : null; err.errors = Array.isArray(d?.errors) ? d.errors : [];
  return err;
}

function rawRequest(url: string, method: string, headers: Record<string, string>, body?: string): Promise<{ status: number; headers: Headers; text: string }> {
  return new Promise((resolve, reject) => {
    const target = new URL(url);
    const req = (target.protocol === "http:" ? httpRequest : httpsRequest)(
      {
        protocol: target.protocol,
        hostname: target.hostname,
        port: target.port || undefined,
        path: `${target.pathname}${target.search}`,
        method,
        headers,
        timeout: TIMEOUT_MS,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
        res.on("end", () => {
          const headerPairs: [string, string][] = [];
          for (const [key, value] of Object.entries(res.headers)) {
            if (value == null) continue;
            headerPairs.push([key, Array.isArray(value) ? value.join(", ") : value]);
          }
          resolve({ status: res.statusCode ?? 0, headers: new Headers(headerPairs), text: Buffer.concat(chunks).toString("utf8") });
        });
      },
    );
    req.on("error", reject);
    req.on("timeout", () => req.destroy(new Error("timeout")));
    if (body) req.write(body);
    req.end();
  });
}

/** Path params come from `a` by name, `s.q` names go to the query string, `s.h` names to headers, the rest is the JSON body. */
export async function call<T = any>(route: string, a: Args = {}, s: Spec = {}, o: Opts = {}): Promise<T> {
  const [method, template] = route.split(" ");
  const rest: Args = { ...a };
  const take = (n: string) => { const v = rest[n]; delete rest[n]; return v; };
  const path = template.replace(/\{(\w+)\}/g, (_m, n: string) => {
    const v = take(n) ?? s.fx?.[n];
    if (v == null) throw new NarroError("missing_argument", `${n} is required`, `Pass ${n}.`, 0, null);
    return encodeURIComponent(String(v));
  });
  const qs = new URLSearchParams();
  for (const n of s.q ?? []) { const v = take(n); if (v != null) qs.set(n, Array.isArray(v) ? v.join(",") : String(v)); }
  const headers: Record<string, string> = { Accept: "application/json" };
  if (!s.anon) headers.Authorization = `Bearer ${o.founderToken ?? env(KEY_ENV)}`;
  for (const [n, h] of Object.entries(s.h ?? {})) { const v = take(n); if (v != null) headers[h] = String(v); }
  let body: string | FormData | undefined;
  if (s.mp) {
    const { files = [], metadata = {} } = rest as { files?: Blob[]; metadata?: Args };
    body = new FormData();
    body.append("metadata", new Blob([JSON.stringify({ ...metadata, ...BODY_DEFAULTS, ...s.set })], { type: "application/json" }));
    for (const f of files) body.append("files", f);
  } else if (method !== "GET" && method !== "DELETE" && !s.nb) {
    body = JSON.stringify({ ...rest, ...BODY_DEFAULTS, ...s.set });
    headers["Content-Type"] = "application/json";
  }
  // Every write takes an Idempotency-Key: one per call, reused by its retries, so a retry never applies twice.
  if (body !== undefined || s.nb || method === "DELETE") headers["Idempotency-Key"] = o.idempotencyKey ?? randomUUID();
  // Retry only what cannot apply twice: reads, keyed or self-deduplicating writes; and 429 (refused before it ran).
  const safe = method === "GET" || Boolean(headers["Idempotency-Key"] || s.retry);
  const root = s.pub ? "https://api.thenarro.com/public/standard/v1" : env(BASE_ENV);
  const url = `${root.replace(/\/+$/, "")}${path}${qs.toString() ? `?${qs}` : ""}`;
  for (let attempt = 1; ; attempt += 1) {
    let res: { status: number; headers: Headers; text: string };
    try {
      if (body instanceof FormData) {
        const fetched = await fetch(url, { method, headers, body, signal: o.signal ?? AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
        res = { status: fetched.status, headers: fetched.headers, text: await fetched.text() };
      } else {
        res = await rawRequest(url, method, headers, body);
      }
    } catch (err) {
      if (safe && attempt < MAX_ATTEMPTS) { await sleep(Math.random() * Math.min(60_000, 1000 * 2 ** (attempt - 1))); continue; }
      throw new NarroError("network_error", String(err), `Check ${BASE_ENV} and the network, then retry.`, 0, null);
    }
    const text = res.text;
    let d: any = null;
    try { d = text ? JSON.parse(text) : null; } catch { d = { message: text.slice(0, 200) }; }
    if (res.status >= 200 && res.status < 300) {
      // The v2 envelope { ok, requestId, data, meta } answers its data.
      const v2 = d?.ok === true && "data" in d && Object.keys(d).every((k) => ["ok", "requestId", "data", "meta"].includes(k));
      return (v2 ? d.data : d) as T;
    }
    const err = toError({ status: res.status, headers: res.headers, statusText: "" } as Response, d);
    if (res.status === 429 && err.retryAfter != null && err.retryAfter > 0 && err.retryAfter <= 240 && attempt < 3) {
      await sleep(err.retryAfter * 1000);
      continue;
    }
    if ((res.status === 429 || (safe && res.status >= 500)) && attempt < MAX_ATTEMPTS && (err.retryAfter ?? 0) <= 60) {
      await sleep(err.retryAfter != null ? err.retryAfter * 1000 : Math.random() * Math.min(60_000, 1000 * 2 ** (attempt - 1)));
      continue;
    }
    throw err;
  }
}

/** A call with your key (or, where SETUP.md says "key or founder token", `{ founderToken }` in the options). */
const key = (route: string, s: Spec = {}) => <T = any>(a: Args = {}, o: Opts = {}) => call<T>(route, a, s, o);
/** A call for one founder: the founder token from createFounderToken is the first argument. */
const founder = (route: string, s: Spec = {}) => <T = any>(founderToken: string, a: Args = {}, o: Opts = {}) => call<T>(route, a, s, { ...o, founderToken });

/** Every item of a paged list: `for await (const x of paginate((cursor) => listIntros(token, { cursor })))`. */
export async function* paginate<T = any>(page: (cursor?: string) => Promise<any>): AsyncGenerator<T> {
  let cursor: string | undefined;
  do {
    const r = await page(cursor);
    for (const item of (r?.data ?? []) as T[]) yield item;
    cursor = r?.next_cursor ?? undefined;
  } while (cursor);
}

/** Run once after setup: answers the ping body when the key works, throws NarroError otherwise. */
export async function narroPing() {
  const r = await call<any>("GET /ping");
  if (r?.ok !== true) throw new NarroError("ping_failed", "Ping did not answer ok", `Check ${KEY_ENV} and ${BASE_ENV}.`, 0, null);
  return r;
}

// Generated from the Programs API schema: one function per endpoint (section 6).
export const listIntroCharges = key("GET /billing/intro-charges", {q: ["limit","cursor"]});
export const revokeCode = key("POST /codes/{id}:revoke", {nb: 1});
export const getCohort = key("GET /cohorts/{id}", {fx: {id: "current"}});
export const issueCodes = key("POST /cohorts/{id}/codes:issue", {fx: {id: "current"}});
export const listCohortDeliverables = key("GET /cohorts/{id}/deliverables", {q: ["module_id","limit","cursor"],fx: {id: "current"}});
export const updateFounderDetails = key("PATCH /cohorts/{id}/founders/{founder_id}", {fx: {id: "current"}});
export const getFounderMatchingStatus = key("GET /cohorts/{id}/founders/{founder_id}/matching", {fx: {id: "current"}});
export const refreshFounderMatching = key("POST /cohorts/{id}/founders/{founder_id}/matching:refresh", {fx: {id: "current"},nb: 1});
export const loadRoster = key("PUT /cohorts/{id}/roster", {fx: {id: "current"}});
export const getCohortUsage = key("GET /cohorts/{id}/usage", {q: ["limit","cursor"],fx: {id: "current"}});
export const listDeepDives = founder("GET /deep-dives", {q: ["status","from","founder_id","limit"]});
export const getDeliverable = founder("GET /deliverables/{id}");
export const listFounderEvents = founder("GET /events", {q: ["founder_id","limit","cursor","from","to","category","region","source"]});
export const createPartnerEvent = key("POST /events");
export const getFounderEvent = founder("GET /events/{id}");
export const changePartnerEvent = key("PATCH /events/{id}");
export const registerForEvent = founder("POST /events/{id}/registrations", {nb: 1});
export const cancelRegistration = founder("DELETE /events/{id}/registrations/{rid}");
export const createFounderToken = key("POST /founder-tokens");
export const createQuery = key("POST /founders/{ref}/queries");
export const getQuery = key("GET /founders/{ref}/queries/{query_ref}");
export const queryFounder = founder("POST /founders/{ref}/query");
export const queryFeedback = founder("POST /founders/{ref}/query/{id}/feedback");
export const submitIntake = key("POST /intake");
export const submitIntakeDocument = key("POST /intake/documents", {mp: 1});
export const getIntake = key("GET /intake/{id}");
export const listProgramIntros = key("GET /intros", {q: ["status","founder_id","limit"]});
export const createMatches = founder("POST /matches");
export const getAccount = founder("GET /me/account");
export const confirmAccountLink = founder("POST /me/account:confirm-link");
export const listCustomers = founder("GET /me/customers", {q: ["geography","tier","sectors","warm_intro","status","facets","limit","cursor"]});
export const getCustomer = founder("GET /me/customers/{ref}");
export const listIntros = founder("GET /me/intros", {q: ["limit","cursor"]});
export const requestIntro = founder("POST /me/intros");
export const getIntro = founder("GET /me/intros/{id}");
export const withdrawIntro = founder("POST /me/intros/{id}:withdraw");
export const listInvestors = founder("GET /me/investors", {q: ["stages","cheque_band","geography","tier","type","sectors","topics","warm_intro","status","facets","limit","cursor"]});
export const getInvestor = founder("GET /me/investors/{ref}");
export const investorInterests = founder("GET /me/investors/{ref}/interests");
export const investorTopics = founder("GET /me/investors/{ref}/topics");
export const investorActivity = founder("GET /me/investors/{ref}/activity");
export const investorSimilar = founder("GET /me/investors/{ref}/similar", {q: ["limit"]});
export const investorFit = founder("GET /me/investors/{ref}/fit");
export const investorPosts = founder("GET /me/investors/{ref}/posts", {q: ["limit","cursor"]});
export const investorContent = founder("GET /me/investors/{ref}/content", {q: ["limit","cursor"]});
export const listInvestorMatches = founder("GET /me/matches/investors", {q: ["limit","cursor"]});
export const getMatchingStatus = founder("GET /me/matches/status");
export const listPipeline = founder("GET /me/pipeline", {q: ["limit","cursor"]});
export const updatePipelineItem = founder("PATCH /me/pipeline");
export const submitProfile = founder("POST /me/profile");
export const listStatuses = founder("GET /me/statuses");
export const listCustomerTargets = founder("GET /me/targets/customers", {q: ["limit","cursor"]});
export const listFounderMeetings = founder("GET /meetings", {q: ["status","from","founder_id","limit"]});
export const listModules = key("GET /modules", {q: ["cohort_id","limit","cursor"]});
export const createModule = key("POST /modules"); // cohort_id optional: the key's cohort. A taken ordinal: 409 ordinal_taken, next_free_ordinal.
export const createCohortModule = key("POST /cohorts/{id}/modules", {fx: {id: "current"}});
export const deleteModule = key("DELETE /modules/{id}");
export const listModuleDeliverables = founder("GET /modules/{id}/deliverables", {q: ["limit","cursor"]});
export const submitDeliverable = founder("POST /modules/{id}/deliverables", {mp: 1});
export const listModuleMaterials = key("GET /modules/{id}/materials", {q: ["limit","cursor"]});
export const createModuleMaterial = key("POST /modules/{id}/materials");
export const networkChanges = founder("POST /network/changes");
export const networkGaps = founder("POST /network/gaps");
export const networkIntroducers = founder("POST /network/introducers");
export const networkMeetFirst = founder("POST /network/meet-first");
export const networkPath = founder("POST /network/path");
export const networkRaisePathway = founder("POST /network/raise-pathway");
export const networkRooms = founder("POST /network/rooms");
export const getKeyStatus = key("GET /partner/keys/{key_ref}/status");
export const ping = key("GET /ping");
export const listPitches = founder("GET /pitches", {q: ["status","from","founder_id","limit"]});
export const listRounds = founder("GET /rounds", {q: ["founder_id"]});
export const startRound = founder("POST /rounds");
export const changeRound = founder("PATCH /rounds/{id}", {h: {if_match: "If-Match"}});
export const endRound = founder("POST /rounds/{id}/end");
export const listScreenings = founder("GET /screenings", {q: ["status","from","founder_id","limit"]});
export const listWebhookEvents = key("GET /webhook-events", {q: ["limit","cursor"]});
export const replayWebhookEvent = key("POST /webhook-events/{id}:replay", {nb: 1});
export const listWebhooks = key("GET /webhooks", {q: ["limit","cursor"]});
export const createWebhook = key("POST /webhooks");
export const deleteWebhook = key("DELETE /webhooks/{id}");
export const createWidgetToken = key("POST /widget-tokens");
export const getOpenApi = key("GET /openapi.json", { anon: 1, pub: 1 }); // no credential: public path. /programs/v1/openapi.json needs the key.
export const readMagicLink = key("GET /auth/magic/{token}", { anon: 1, pub: 1 });
export const submitMagicLink = key("POST /auth/magic/{token}", { anon: 1, pub: 1 });
export const redeemAccessCode = key("POST /auth/redeem", { anon: 1, pub: 1 });
export const resetSandbox = key("POST /sandbox:reset", { nb: 1 });
// Sandbox controls (test keys only; a live key gets 403 sandbox_only). In the OpenAPI, not yet on the docs site.
export const getSandboxWorkspace = key("GET /sandbox/workspace");
export const triggerSandboxEvent = key("POST /sandbox/events:trigger");
export const advanceSandboxIntro = key("POST /sandbox/intros/{id}:advance");

// ---- Company profile and requirements (live since 2026-11-13). ---------------------------------------------------
// Matching, network, investor fit and intros read the founder's company profile. A gated call made while a required
// field is missing answers 409 company_profile_incomplete (err.feature, err.missing, err.hint, err.fixCall).
// A bad value answers 400 company_profile_invalid (err.errors[] with allowed values). Option fields (industry,
// company_stage, legal_structure, company_size) take the slug or the label. PATCH /cohorts/{id}/founders/{founder_id}
// (updateFounderDetails) takes the same company block under "company", with the same validation.
/** CompanyProfileInput. Option fields take the slug or the label. Every field optional on PATCH; company_name required on PUT. */
export type CompanyProfileInput = {
  company_name?: string; industry?: string; company_stage?: string; city?: string; province?: string; country?: string;
  summary?: string; target_market?: string; business_model?: string; website?: string;
  problem_statement?: string; solution?: string; competitive_advantages?: string; dba?: string;
  legal_structure?: string; company_size?: string; postal_code?: string;
  /** Whole amount in raise_currency. Recommended for investor matching (the cheque factor). */
  raise_amount?: number; raise_currency?: "CAD" | "USD"; // default CAD
  /** Up to 10 of the 49 sub-category slugs (or labels): finer than industry. */
  sub_categories?: string[];
};
/** A feature in GET .../requirements. warning: a missing recommended field can leave results empty (show it). */
export type FeatureRequirement = {
  feature: string; label: string; status: "ready" | "degraded" | "blocked"; required: string[]; missing: string[];
  recommended: string[]; unrecognized?: string[]; hint: string; warning?: string;
  fix?: { method: string; path: string; body_example?: Record<string, string> };
};

export const getFounderCompany = key("GET /cohorts/{id}/founders/{founder_id}/company", {fx: {id: "current"}});
export const replaceFounderCompany = key("PUT /cohorts/{id}/founders/{founder_id}/company", {fx: {id: "current"}});
export const updateFounderCompany = key("PATCH /cohorts/{id}/founders/{founder_id}/company", {fx: {id: "current"}});
export const getFounderRequirements = key("GET /cohorts/{id}/founders/{founder_id}/requirements", {fx: {id: "current"}});
export const getCohortRequirements = key("GET /cohorts/{id}/requirements", {fx: {id: "current"}});
export const getMyCompany = founder("GET /me/company");
export const updateMyCompany = founder("PATCH /me/company");
export const getMyRequirements = founder("GET /me/requirements");
// ---- Ask Narro (the founder's personalised answers from Narro's assistant; read-only) ----------------------------
// Needs the founder token: a partner key alone gets 403 founder_token_required for an open question. `ref` is the
// founder's account ref (acc_..., from getAccount). A question ends as answered, failed (failure.next_step) or
// cancelled, never as an error page: a slow or failed answer is a state, not an HTTP error.
export type NarroAnswerState = "queued" | "working" | "answered" | "failed" | "cancelled";
/** QueryResult (200) or QueryJob (202). While queued or working only id, state, thread_id and retry_after_seconds are set. */
export type NarroAnswer = {
  id: string; state: NarroAnswerState | string; intent?: string; thread_id?: string; question?: string;
  answer_text?: string; answer?: { text: string; inference: boolean; refs: string[] }[];
  /** Ask Narro only: why it failed and what to do next. */
  failure?: { code: "timed_out" | "unavailable" | "withheld" | "not_answerable" | "interrupted" | string; message: string; next_step: "retry" | "rephrase" | "complete_profile" | "contact_support" | string };
  /** company_profile_incomplete: the answer is general where the profile is missing; `missing` names the fields. */
  notice?: { code: string; message: string; missing?: string[] };
  regenerated_from?: string; retry_after_seconds?: number; created_at?: string; completed_at?: string;
};
export type NarroAnswerList = { data: NarroAnswer[]; next_cursor: string | null };
/** POST returns 200 with the answer within about 6 seconds, else 202 with the id: poll getNarroAnswer or wait for the query.completed webhook. text: up to 500 characters. thread_id: a follow-up in an earlier conversation. */
export const askNarro = founder("POST /founders/{ref}/queries");
/** 202 while queued or working (wait retry_after_seconds), 200 when answered, failed or cancelled. */
export const getNarroAnswer = founder("GET /founders/{ref}/queries/{query_ref}");
/** History, newest first. Optional thread_id, limit (1 to 100) and cursor. */
export const listNarroAnswers = founder("GET /founders/{ref}/queries", {q: ["thread_id","limit","cursor"]});
/** Stops a queued or working question: 200 cancelled. A finished one comes back as it is. No body. */
export const cancelNarroAnswer = founder("POST /founders/{ref}/queries/{query_ref}:cancel", {nb: 1});
/** Runs a failed or cancelled question again under the same id: 200 with the answer, or 202. No body. */
export const retryNarroAnswer = founder("POST /founders/{ref}/queries/{query_ref}:retry", {nb: 1});
/** A new answer to the same question in the same conversation, under a new id (regenerated_from). No body. */
export const regenerateNarroAnswer = founder("POST /founders/{ref}/queries/{query_ref}:regenerate", {nb: 1});
/** A thumb on an answer: { ref, id, rating: "up" | "down" }. Founder token only. */
export const feedbackNarroAnswer = queryFeedback;
/** Poll until the question is answered, failed or cancelled, waiting retry_after_seconds between polls. A client timeout loses nothing: call this again with the id. */
export async function waitForNarroAnswer(founderToken: string, ref: string, answer: NarroAnswer, o: { signal?: AbortSignal; onUpdate?: (a: NarroAnswer) => void } = {}): Promise<NarroAnswer> {
  let current = answer;
  while (current.state === "queued" || current.state === "working") {
    o.signal?.throwIfAborted();
    await sleep(Math.min(Math.max(current.retry_after_seconds ?? 3, 1), 10) * 1000);
    current = await getNarroAnswer<NarroAnswer>(founderToken, { ref, query_ref: answer.id });
    o.onUpdate?.(current);
  }
  return current;
}

/** Signed-link replies. Narro hosts these for the connector or investor. A program reads status; it does not call them. */
export const acceptConnectorIntro = key("POST /connector/intros/{id}:accept", { anon: 1, pub: 1 });
export const declineConnectorIntro = key("POST /connector/intros/{id}:decline", { anon: 1, pub: 1 });
export const acceptInvestorIntro = key("POST /investor/intros/{id}:accept", { anon: 1, pub: 1 });
export const declineInvestorIntro = key("POST /investor/intros/{id}:decline", { anon: 1, pub: 1 });
