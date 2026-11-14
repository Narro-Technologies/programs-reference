// scripts/check-endpoints.ts: walk every operation of the published Programs API with a SANDBOX key.
//
//   npm run check                      # reads .env (NARRO_PROGRAMS_API_TEST_KEY, or NARRO_PROGRAMS_API_KEY if it is a test key)
//   CHECK_ONLY=intros npm run check    # only the steps whose area contains "intros"
//   CHECK_ONLY=ask-narro npm run check # only the Ask Narro flow (ask, poll, follow-up, cancel, retry, regenerate, history)
//   CHECK_WEBHOOK_URL=https://your.receiver/narro npm run check   # register your own receiver instead of example.com
//
// Safety:
//   - It refuses to run with anything but a narro_pk_test_ key. Sandbox data is synthetic; a live key is never used.
//   - It never prints a key or a founder token. Bodies are printed with "token" and "secret" values redacted.
//   - Founders it connects live in the key's sandbox workspace and are erased 7 days after the key's last call
//     (GET /sandbox/workspace). Nothing here touches the shared synthetic roster.
//   - The API has no delete for webhooks, modules, events or founders. Re-runs reuse what exists where they can.
//
// Output: a PASS / FAIL / BLOCKED / EXPECTED table on stdout and docs/endpoint-report.md.
// Requires Node 22.18+ (runs .ts directly). No dependencies.

import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

// ---------- configuration ----------------------------------------------------------------------------------

const BASE = (process.env.NARRO_PROGRAMS_API_BASE_URL || "https://api.thenarro.com/programs/v1").replace(/\/+$/, "");
const PUBLIC_BASE = "https://api.thenarro.com/public/standard/v1";
const KEY = pickTestKey();
const ONLY = (process.env.CHECK_ONLY || "").toLowerCase();
const WEBHOOK_URL = process.env.CHECK_WEBHOOK_URL || "https://example.com/narro-check-endpoints";
const REPORT = resolve(process.cwd(), "docs/endpoint-report.md");
const RUN = Date.now().toString(36);
const CONSENT_VERSION = process.env.CHECK_CONSENT_VERSION || "narro-program-consent-text-2026-11-01";
const PAUSE_MS = 120; // be polite: one call at a time, with a short pause

function pickTestKey(): string {
  const test = process.env.NARRO_PROGRAMS_API_TEST_KEY?.trim();
  const main = process.env.NARRO_PROGRAMS_API_KEY?.trim();
  const key = test || (main && main.startsWith("narro_pk_test_") ? main : "");
  if (!key) {
    console.error(
      "No sandbox key. Put a narro_pk_test_ key in NARRO_PROGRAMS_API_TEST_KEY (or NARRO_PROGRAMS_API_KEY) in .env.\n" +
        "This script writes data (founders, intros, rounds, events, webhooks) and never runs with a live key.",
    );
    process.exit(2);
  }
  if (!key.startsWith("narro_pk_test_")) {
    console.error("NARRO_PROGRAMS_API_TEST_KEY is not a narro_pk_test_ key. Refusing to run.");
    process.exit(2);
  }
  if (!/^https:\/\//.test(BASE)) {
    console.error("NARRO_PROGRAMS_API_BASE_URL must be https.");
    process.exit(2);
  }
  return key;
}

// ---------- what the docs say would differ in live mode, per area ------------------------------------------

const LIVE: Record<string, string> = {
  auth: "Same call. A live key that is not Active answers every request with a generic 403 request_not_permitted. Live responses carry X-Narro-Tier and RateLimit-* headers (600/min per key, 60 per founder, 300 per address on every tier for now; the header shows the tightest, usually 300). Test keys are never rate limited.",
  sandbox: "Does not exist on a live key (sandbox_only / 404).",
  cohort: "current is the live cohort. Live roster writes need roster.write and codes need codes.manage on the live key. A test key holds every partner scope (24).",
  founders: "Enroll mode adds a REAL founder to the live roster and creates a Narro account; consent must come from a real founder. Production errors are generic: the Hub Founder access page has the real reason.",
  company: "Live: details land on the real company record and listing. Values the founder or Narro already hold are never overwritten.",
  matching: "Sandbox is instant and synthetic. Live: queued -> enriching -> curating -> ready, LinkedIn research can take about 2 hours; poll /me/matches/status or listen for matches.published.",
  directory: "Live lists are real investors: 25 per page and 100 detail views a day per founder. Empty until matching is ready.",
  research: "Live research reads depend on Narro's research for that investor; lists can be empty ('nothing collected yet').",
  matches: "POST /matches: at most 12 a call and 20 calls a day per founder in live (sandbox founders are exempt). Live needs a plan or funded balance (402 plan_or_card_required).",
  network: "Live needs the network.read scope on the key that minted the token, and a cohort cap per day (network_limit_reached).",
  intros: "Live intros email real connectors/investors and are billed (GET /billing/intro-charges). 5 open and 10 per 30 days per founder in live (sandbox founders are exempt). Accept/decline happen by signed links, not your server.",
  pipeline: "Same in live.",
  queries: "Up to 100 a minute and 2,000 a day per founder in live, a safety ceiling (sandbox has no limits); 500 characters a question. A list question may be asked with the partner key; an open question needs the founder token.",
  "ask-narro": "Live answers come from Narro's assistant and can take a few minutes: the POST answers 200 within about 6 seconds, else 202; poll or wait for query.completed. A client timeout never loses the answer. Same states, cancel, retry, regenerate, threads and history as the sandbox, which answers from synthetic data without a model; [slow] and [fail] are sandbox test markers. Retries and regenerations count toward the 100 a minute and 2,000 a day ceiling.",
  rounds: "Live needs rounds.read/rounds.write on the key.",
  events: "Live needs events.read / events.full. Registrations for real people.",
  modules: "Same in live; modules and materials are visible to real founders.",
  deliverables: "Same in live; files are scanned (5 files, 25 MB each).",
  intake: "Live intake is scanned; intake.processed webhook when done.",
  webhooks: "Live endpoints must verify (echo the challenge) before they get events. 10 endpoints per partner. Test events only via the Hub in live; /sandbox/events:trigger is sandbox only.",
  billing: "Test keys are never billed: charges and usage stay empty in sandbox. Live shows real intro charges.",
  widgets: "Widgets are not open to partners yet (docs: Quickstart step 7).",
  public: "Same public routes in live; they answer generically on purpose so codes and emails cannot be probed.",
  readiness: "The sandbox blocks exactly like live. Gated calls answer 409 company_profile_incomplete until the required fields are sent; production keeps the code, missing fields, hint and fix. In live, match lists refuse only while the first page is empty.",
};

// ---------- the OpenAPI document and a small schema checker -----------------------------------------------

type Json = any;
let SPEC: Json = null;

function deref(s: Json): Json {
  let cur = s;
  for (let i = 0; cur && cur.$ref && i < 20; i += 1) {
    const path = String(cur.$ref).replace(/^#\//, "").split("/");
    cur = path.reduce((o: Json, k: string) => (o ? o[k] : undefined), SPEC);
  }
  return cur;
}

function typeOf(v: unknown): string {
  if (v === null) return "null";
  if (Array.isArray(v)) return "array";
  if (typeof v === "number") return Number.isInteger(v) ? "integer" : "number";
  return typeof v;
}

/** A JSON Schema subset: type, enum, const, required, properties, additionalProperties, items, pattern, oneOf/anyOf/allOf. */
function validate(schema: Json, value: unknown, path: string, out: string[]): void {
  if (out.length >= 8) return;
  const s = deref(schema);
  if (!s || typeof s !== "object") return;
  if (s.allOf) for (const sub of s.allOf) validate(sub, value, path, out);
  for (const k of ["oneOf", "anyOf"] as const) {
    if (s[k]) {
      const ok = s[k].some((sub: Json) => { const e: string[] = []; validate(sub, value, path, e); return e.length === 0; });
      if (!ok) out.push(`${path || "body"}: matches none of ${k}`);
    }
  }
  if (s.type) {
    const allowed: string[] = Array.isArray(s.type) ? s.type : [s.type];
    const t = typeOf(value);
    const fine = allowed.includes(t) || (t === "integer" && allowed.includes("number"));
    if (!fine) { out.push(`${path || "body"}: expected ${allowed.join("|")}, got ${t}`); return; }
  }
  if (s.const !== undefined && value !== s.const) out.push(`${path}: expected ${JSON.stringify(s.const)}`);
  if (s.enum && !s.enum.includes(value)) out.push(`${path}: ${JSON.stringify(value)} not in enum`);
  if (typeof value === "string" && s.pattern && !new RegExp(s.pattern).test(value)) out.push(`${path}: "${value.slice(0, 40)}" does not match ${s.pattern}`);
  if (typeOf(value) === "object") {
    const obj = value as Record<string, unknown>;
    for (const r of s.required ?? []) if (!(r in obj)) out.push(`${path || "body"}: missing required "${r}"`);
    const props = s.properties ?? {};
    for (const [k, v] of Object.entries(obj)) {
      if (props[k]) validate(props[k], v, path ? `${path}.${k}` : k, out);
      else if (s.additionalProperties === false) out.push(`${path || "body"}: unexpected field "${k}"`);
      else if (typeof s.additionalProperties === "object") validate(s.additionalProperties, v, `${path}.${k}`, out);
    }
  }
  if (Array.isArray(value) && s.items) value.slice(0, 5).forEach((v, i) => validate(s.items, v, `${path}[${i}]`, out));
}

function opFor(method: string, template: string): Json {
  return SPEC?.paths?.[template]?.[method.toLowerCase()] ?? null;
}

function responseSchema(op: Json, status: number): Json {
  if (!op) return null;
  const r = deref(op.responses?.[String(status)] ?? op.responses?.[`${String(status)[0]}XX`] ?? op.responses?.default);
  if (!r?.content) return null;
  const c = r.content["application/json"] ?? r.content["application/problem+json"] ?? Object.values(r.content)[0];
  return (c as Json)?.schema ?? null;
}

// ---------- recording -----------------------------------------------------------------------------------

type Verdict = "PASS" | "FAIL" | "BLOCKED" | "EXPECTED" | "PENDING";
type Row = {
  area: string; op: string; auth: string; status: number | null; code: string; message: string;
  verdict: Verdict; schema: string; actionable: string; note: string; requestId: string;
};
const rows: Row[] = [];

type Res = { status: number; body: Json; headers: Headers; ms: number };
type CallSpec = {
  area: string;
  op: string;                       // "METHOD /template" exactly as in the OpenAPI
  path?: Record<string, string>;    // path params
  query?: Record<string, string | number>;
  body?: Json;                      // JSON body; schema_version is added
  form?: FormData;                  // multipart
  token?: string;                   // founder token; otherwise the partner key
  anon?: boolean;                   // no credential, public base
  headers?: Record<string, string>;
  expect?: number[];                // statuses that count as PASS (default 2xx)
  expected?: { status?: number[]; why: string };  // a documented refusal: EXPECTED, not FAIL
  authLabel?: string;
  note?: string;
};

let remints = 0;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const want = (area: string) => !ONLY || area.toLowerCase().includes(ONLY);

async function call(spec: CallSpec): Promise<Res | null> {
  if (!want(spec.area)) return null;
  const [method, template] = spec.op.split(" ");
  let url = template.replace(/\{(\w+)\}/g, (_m, n: string) => encodeURIComponent(spec.path?.[n] ?? `{${n}}`));
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(spec.query ?? {})) qs.set(k, String(v));
  url = `${spec.anon ? PUBLIC_BASE : BASE}${url}${qs.size ? `?${qs}` : ""}`;
  const headers: Record<string, string> = { Accept: "application/json", ...spec.headers };
  if (!spec.anon) headers.Authorization = `Bearer ${spec.token ?? KEY}`;
  let body: string | FormData | undefined;
  if (spec.form) body = spec.form;
  else if (spec.body !== undefined) { body = JSON.stringify({ schema_version: "standard.v1", ...spec.body }); headers["Content-Type"] = "application/json"; }
  if (method !== "GET") headers["Idempotency-Key"] = randomUUID(); // every write, DELETE included
  const started = Date.now();
  let res: Res;
  try {
    const r = await fetch(url, { method, headers, body, signal: AbortSignal.timeout(30_000) });
    const text = await r.text();
    let parsed: Json = null;
    try { parsed = text ? JSON.parse(text) : null; } catch { parsed = { _raw: text.slice(0, 200) }; }
    res = { status: r.status, body: parsed, headers: r.headers, ms: Date.now() - started };
  } catch (err) {
    record(spec, null, "network_error", String(err), "FAIL", "-", "no", "");
    return null;
  }
  await sleep(PAUSE_MS);
  judge(spec, res);
  return res;
}

function judge(spec: CallSpec, res: Res): void {
  const [method, template] = spec.op.split(" ");
  const op = opFor(method, template);
  const ok2xx = res.status >= 200 && res.status < 300;
  const b = res.body ?? {};
  const code = ok2xx ? "" : String(b.code ?? b.error?.code ?? `http_${res.status}`);
  const message = ok2xx ? "" : String(b.detail ?? b.title ?? b.message ?? "");
  const requestId = String(b.request_id ?? res.headers.get("x-request-id") ?? "");

  // schema
  let schema = "-";
  if (!op && !spec.anon) schema = "not in OpenAPI";
  else if (res.body?._raw !== undefined) schema = "not JSON";
  else {
    const sch = responseSchema(op, res.status);
    if (!sch) schema = ok2xx ? "no schema for status" : (b.type && b.request_id ? "problem ok" : "not a problem body");
    else { const errs: string[] = []; validate(sch, res.body, "", errs); schema = errs.length ? errs.join("; ") : "ok"; }
  }

  // does the error tell an outsider what to do?
  let actionable = "-";
  if (!ok2xx) {
    const generic = code === b.category || ["request_not_permitted", "invalid_request", "not_found", "unauthorized", "conflict"].includes(code);
    if (b.next_step || b.field || b.detail || b.missing || b.required_scope || b.suggestions) actionable = "yes";
    else if (!generic) actionable = "code only";
    else actionable = "no (generic)";
    if (res.body?.code === 404 && typeof res.body?.message === "string") actionable = "no (route not deployed)";
  }

  let verdict: Verdict;
  if (spec.expected && (!spec.expected.status || spec.expected.status.includes(res.status))) verdict = "EXPECTED";
  else if ((spec.expect ?? []).includes(res.status) || (ok2xx && !spec.expect)) verdict = schema === "ok" || schema === "problem ok" || schema === "-" || schema === "no schema for status" ? "PASS" : "FAIL";
  else verdict = "FAIL";
  // A route that is not in the published OpenAPI yet and answers 404 is announced, not deployed.
  if (!op && res.status === 404) verdict = "PENDING";
  const note = [spec.expected && verdict === "EXPECTED" ? spec.expected.why : "", spec.note ?? ""].filter(Boolean).join(" ");
  record(spec, res.status, code, message, verdict, schema, actionable, note, requestId);
  if (process.env.CHECK_VERBOSE && verdict === "FAIL") console.error(`  ${spec.op} -> ${res.status} ${redact(JSON.stringify(res.body)).slice(0, 600)}`);
}

function redact(s: string): string {
  return s.replace(/"(token|secret|signing_secret)":"[^"]*"/g, '"$1":"<redacted>"').replace(/"code":"(?![a-z_]+")[^"]*"/g, '"code":"<redacted>"').replaceAll(KEY, "<key>");
}

function record(spec: CallSpec, status: number | null, code: string, message: string, verdict: Verdict, schema: string, actionable: string, note: string, requestId = ""): void {
  rows.push({ area: spec.area, op: spec.op, auth: spec.authLabel ?? (spec.anon ? "none" : spec.token ? "founder token" : "partner key"), status, code, message, verdict, schema, actionable, note, requestId });
}

function blocked(area: string, op: string, why: string, auth = "-"): void {
  if (!want(area)) return;
  rows.push({ area, op, auth, status: null, code: "", message: "", verdict: "BLOCKED", schema: "-", actionable: "-", note: why, requestId: "" });
}

const first = (r: Res | null, pick: (b: Json) => unknown): string => {
  if (!r || r.status >= 300) return "";
  const v = pick(r.body);
  return typeof v === "string" ? v : "";
};

// ---------- the walk, in integration order ----------------------------------------------------------------

async function main(): Promise<void> {
  // 0. The contract
  const doc = await fetch(`${PUBLIC_BASE}/openapi.json`, { headers: { Accept: "application/json" } });
  SPEC = doc.ok ? await doc.json() : null;
  if (!SPEC) { console.error(`Could not load the OpenAPI document (${doc.status}).`); process.exit(1); }
  await call({ area: "auth", op: "GET /openapi.json", note: "With the key on /programs/v1. With no credential it answers 401 there; use the public path." });
  await call({ area: "auth", op: "GET /openapi.json", anon: true, note: "Public path, no credential." });

  // 1. Auth check
  const ping = await call({ area: "auth", op: "GET /ping" });
  const keyId = first(ping, (b) => b.key_id);
  const cohortId = first(ping, (b) => b.cohort_id);
  if (ping && ping.body?.environment !== "test") { console.error("The key did not answer environment=test. Stopping."); process.exit(2); }
  await call({ area: "auth", op: "GET /ping", token: "narro_pk_test_not_a_real_key", authLabel: "wrong key", expected: { status: [401], why: "A wrong key: 401." } });
  if (keyId) await call({ area: "auth", op: "GET /partner/keys/{key_ref}/status", path: { key_ref: keyId }, note: "key_ref = ping.key_id" });
  else blocked("auth", "GET /partner/keys/{key_ref}/status", "ping gave no key_id");
  await call({ area: "sandbox", op: "GET /sandbox/workspace" });

  // 2. Cohort and founders. There is no API to create a cohort (Hub only). Founders are created by the founder access request.
  await call({ area: "cohort", op: "GET /cohorts/{id}", path: { id: "current" } });
  const rosterMember = `mem_test_${String(Date.now()).slice(-4)}`;
  await call({ area: "cohort", op: "PUT /cohorts/{id}/roster", path: { id: "current" },
    body: { founders: [{ member_id: rosterMember, program_email: `roster.${RUN}@sandbox.invalid`, first_name: "Check", last_name: "Roster", display_name: "Check Roster", company_name: "Check Co" }] },
    expected: { status: [403], why: "A key without roster.write is refused." }, note: "Synthetic member id and a sandbox.invalid email, so a reset still runs." });

  const email = `check.${RUN}@sandbox.invalid`;
  const minted = await call({ area: "founders", op: "POST /founder-tokens",
    body: { program_email: email, consent: { accepted: true, text_version: CONSENT_VERSION },
      profile: { display_name: "Check Founder", company_name: "Check Robotics", role: "ceo", stage: "seed", sector: ["Robotics"], website: "https://example.com", location: "Toronto, Canada" },
      company: { company_name: "Check Robotics", industry: "technology", company_stage: "seed", target_market: "Mid-size retailers in North America", city: "Toronto", country: "Canada", summary: "Warehouse picking robots for mid-size retailers.", website: "https://example.com" } },
    note: "Creates a founder in the key's sandbox workspace (enroll mode)." });
  let token = first(minted, (b) => b.token);
  // Founder tokens last 15 minutes. A full run takes longer, so re-mint (silently, not a table row) once refresh_after passes.
  let refreshAt = Date.parse(minted?.body?.refresh_after ?? "") || Date.now() + 5 * 60_000;
  let mintedAt = Date.now();
  let expiresAt = String(minted?.body?.expires_at ?? "");
  const fresh = async (force = false): Promise<string> => {
    if (!token || (!force && Date.now() < refreshAt)) return token;
    const r = await fetch(`${BASE}/founder-tokens`, { method: "POST", headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json", Accept: "application/json", "Idempotency-Key": randomUUID() },
      body: JSON.stringify({ schema_version: "standard.v1", program_email: email, consent: { accepted: true, text_version: CONSENT_VERSION } }) });
    const b = await r.json().catch(() => ({}));
    if (r.ok && b.token) { token = b.token; refreshAt = Date.parse(b.refresh_after ?? "") || Date.now() + 5 * 60_000; mintedAt = Date.now(); expiresAt = String(b.expires_at ?? ""); remints += 1; }
    return token;
  };
  const founderId = first(minted, (b) => b.founder_id);
  if (minted && minted.status < 300) {
    const mf = minted.body.missing_fields ?? [];
    rows[rows.length - 1].note += ` founder_state=${minted.body.founder_state}; missing_fields=[${mf.join(", ")}]; dropped_fields=[${(minted.body.dropped_fields ?? []).join(", ")}]`;
  }
  await call({ area: "founders", op: "POST /founder-tokens", body: { program_email: email, consent: { accepted: true, text_version: CONSENT_VERSION } }, note: "Second mint for the same founder: expect founder_state=known." })
    .then((r) => {
      if (!r || r.status >= 300) return;
      rows[rows.length - 1].note += ` -> founder_state=${r.body.founder_state}; rotation_overlap_seconds=${r.body.rotation_overlap_seconds}`;
      // A new mint rotates: the previous token stops working rotation_overlap_seconds (120 s) later. Always use the newest.
      token = r.body.token; refreshAt = Date.parse(r.body.refresh_after ?? "") || Date.now() + 5 * 60_000; mintedAt = Date.now(); expiresAt = String(r.body.expires_at ?? "");
    });
  await call({ area: "founders", op: "POST /founder-tokens", body: { member_id: "mem_test_0001" },
    expected: { status: [400, 422], why: "No program_email: refused." }, note: "Error quality probe: member id only." });
  await call({ area: "founders", op: "POST /founder-tokens", body: { program_email: `noconsent.${RUN}@sandbox.invalid` },
    expected: { status: [400, 403, 422], why: "No consent: refused." }, note: "Error quality probe. Docs say consent_required." });

  // 3. Company profile (after the founder exists)
  if (founderId) {
    await call({ area: "company", op: "PATCH /cohorts/{id}/founders/{founder_id}", path: { id: "current", founder_id: founderId },
      body: { company: { problem_statement: "Retail warehouses cannot afford automation.", solution: "Robots leased per pick.", target_market: "US and Canada mid-size retailers", business_model: "Per-pick subscription", company_size: "2-10" } },
      note: "Documented only in the OpenAPI (not on the docs site)." });
  } else blocked("company", "PATCH /cohorts/{id}/founders/{founder_id}", "no founder (founder token failed)");

  if (!token) {
    console.error("No founder token: founder steps are BLOCKED.");
  }
  // A 401 on a founder call: re-mint once and retry, as an integration should. The note keeps the first answer and the token's age.
  const F = async (spec: Omit<CallSpec, "token">): Promise<Res | null> => {
    if (!token) { blocked(spec.area, spec.op, "no founder token", "founder token"); return null; }
    const r = await call({ ...spec, token: await fresh() });
    if (r?.status !== 401) return r;
    const age = Math.round((Date.now() - mintedAt) / 1000);
    rows.pop();
    const again = await call({ ...spec, token: await fresh(true) });
    const row = rows[rows.length - 1];
    if (row) row.note = `${row.note ? `${row.note} ` : ""}First try 401 with a ${age}s-old token (expires_at ${expiresAt}); re-minted and retried: ${again?.status ?? "-"}.`;
    return again;
  };

  // 4. Matching status: what the founder must provide first
  await F({ area: "matching", op: "GET /me/matches/status" }).then((r) => {
    if (r && r.status < 300) rows[rows.length - 1].note = `state=${r.body.state}; next_step=${r.body.next_step?.action}; reason=${r.body.reason ?? "-"}; "${r.body.message ?? ""}"`;
  });
  if (founderId) {
    await call({ area: "matching", op: "GET /cohorts/{id}/founders/{founder_id}/matching", path: { id: "current", founder_id: founderId } });
    await call({ area: "matching", op: "POST /cohorts/{id}/founders/{founder_id}/matching:refresh", path: { id: "current", founder_id: founderId },
      expect: [202, 409], note: "Once a day; 409 before refresh_available_at." });
  }
  // Blocked, then ready: a founder created with an email only is refused on gated features until the company profile is complete.
  // Company-profile contract (final, not deployed on 2026-11-13): the company routes 404 -> PENDING; an ungated 200 -> PENDING.
  await companyFlow();
  await F({ area: "founders", op: "GET /me/account" });
  const account = rows.length;

  // 5. Directory and investor insight
  const inv = await F({ area: "directory", op: "GET /me/investors", query: { limit: 5 } });
  const invRef = first(inv, (b) => b.data?.[0]?.id);
  await F({ area: "directory", op: "GET /me/investors", query: { topics: "climate", limit: 5 }, note: "OpenAPI names the filter topics (plural)." });
  await F({ area: "directory", op: "GET /me/investors", query: { topic: "climate" }, expected: { status: [400], why: "Unknown query parameters are refused (Errors page)." }, note: "The old guide sent topic (singular)." });
  if (invRef) {
    await F({ area: "directory", op: "GET /me/investors/{ref}", path: { ref: invRef } });
    for (const [op, q] of [
      ["GET /me/investors/{ref}/interests", {}], ["GET /me/investors/{ref}/topics", {}], ["GET /me/investors/{ref}/activity", {}],
      ["GET /me/investors/{ref}/similar", { limit: 5 }], ["GET /me/investors/{ref}/fit", {}], ["GET /me/investors/{ref}/posts", { limit: 5 }],
      ["GET /me/investors/{ref}/content", { limit: 5 }],
    ] as [string, Record<string, number>][]) {
      await F({ area: "research", op, path: { ref: invRef }, query: q }).then((r) => {
        if (r && r.status < 300) { const d = r.body?.data ?? r.body?.topics ?? r.body?.interests ?? r.body?.factors; rows[rows.length - 1].note = Array.isArray(d) ? `${d.length} items` : ""; }
      });
    }
  } else {
    for (const op of ["GET /me/investors/{ref}", "GET /me/investors/{ref}/interests", "GET /me/investors/{ref}/topics", "GET /me/investors/{ref}/activity", "GET /me/investors/{ref}/similar", "GET /me/investors/{ref}/fit", "GET /me/investors/{ref}/posts", "GET /me/investors/{ref}/content"])
      blocked(op.includes("/fit") || op.split("/").length > 4 ? "research" : "directory", op, "the founder's investor list is empty, so there is no investor ref", "founder token");
  }
  const cust = await F({ area: "directory", op: "GET /me/customers", query: { limit: 5 } });
  const custRef = first(cust, (b) => b.data?.[0]?.id);
  if (custRef) await F({ area: "directory", op: "GET /me/customers/{ref}", path: { ref: custRef } });
  else blocked("directory", "GET /me/customers/{ref}", "customer list is empty", "founder token");
  await call({ area: "directory", op: "GET /me/investors", expected: { status: [403], why: "Founder route called with the partner key." }, note: "Docs say founder_token_required." });

  // 6. Matches, network, intros, queries
  await F({ area: "matches", op: "GET /me/matches/investors", query: { limit: 5 } });
  await F({ area: "matches", op: "GET /me/targets/customers", query: { limit: 5 } });
  const ms = await F({ area: "matches", op: "POST /matches", body: { limit: 3 } });
  const statuses = await F({ area: "matches", op: "GET /me/statuses" });
  void statuses;
  await call({ area: "matches", op: "POST /matches", body: {}, expected: { status: [403], why: "Partner key alone: founder_token_required." } });

  let netTarget = "";
  for (const op of ["POST /network/meet-first", "POST /network/introducers", "POST /network/rooms", "POST /network/gaps", "POST /network/changes"]) {
    const r = await F({ area: "network", op, body: { limit: 3 } });
    if (!netTarget) netTarget = first(r, (b) => b.results?.find?.((x: Json) => /^inv_/.test(x?.id ?? ""))?.id ?? b.graph?.nodes?.find?.((x: Json) => /^inv_/.test(x?.id ?? ""))?.id);
  }
  await F({ area: "network", op: "POST /network/raise-pathway", body: { amount: 1500000, limit: 3 } });
  await F({ area: "network", op: "POST /network/path", body: { target_id: netTarget || "Example Ventures", limit: 3 }, note: netTarget ? "target from an earlier answer" : "target by organization name" });

  // Intros
  const target = invRef || first(ms, (b) => b.matches?.[0]?.investor?.id);
  let introId = "";
  if (target && /^(mtc|tgt)_/.test(target)) {
    const intro = await F({ area: "intros", op: "POST /me/intros", body: { target_ref: target, ask_type: "investment_conversation", message: "Hello, we are raising a seed round for warehouse robots and would value a conversation." } });
    introId = first(intro, (b) => b.id);
    await F({ area: "intros", op: "POST /me/intros", body: { target_ref: target, ask_type: "investment_conversation", message: "A second request for the same investor while the first is open." },
      expected: { status: [409], why: "A second open intro for the same target: intro_duplicate_open." } });
  } else blocked("intros", "POST /me/intros", "no mtc_/tgt_ target on the founder's list", "founder token");
  await F({ area: "intros", op: "POST /me/intros", body: { target_ref: "mtc_aaaaaaaaaaaaaaaaaaaaaaaaaa", ask_type: "advice", message: "Short" },
    expected: { status: [400, 404, 422], why: "Bad target and a 5-character note." }, note: "Error quality probe." });
  await F({ area: "intros", op: "GET /me/intros", query: { limit: 5 } });
  if (introId) {
    await F({ area: "intros", op: "GET /me/intros/{id}", path: { id: introId } });
    await call({ area: "intros", op: "POST /sandbox/intros/{id}:advance", path: { id: introId }, body: { to: "in_review" } });
    await F({ area: "intros", op: "POST /me/intros/{id}:withdraw", path: { id: introId }, body: { reason: "no_longer_needed" } });
  } else for (const op of ["GET /me/intros/{id}", "POST /sandbox/intros/{id}:advance", "POST /me/intros/{id}:withdraw"]) blocked("intros", op, "no intro was created");
  await call({ area: "intros", op: "GET /intros", query: { limit: 5 } });

  // Pipeline
  await F({ area: "pipeline", op: "GET /me/pipeline", query: { limit: 5 } });
  if (target) await F({ area: "pipeline", op: "PATCH /me/pipeline", body: { target_ref: target, status: "meeting_booked", note: "check-endpoints" } });
  else blocked("pipeline", "PATCH /me/pipeline", "no target");

  // Queries
  const acct = rows.slice(account - 1, account)[0];
  void acct;
  const me = token ? await fetchJson("GET", "/me/account", await fresh()) : null;
  const accRef = String(me?.id ?? me?.account_ref ?? me?.account?.id ?? "");
  if (/^acc_/.test(accRef)) {
    const q = await F({ area: "queries", op: "POST /founders/{ref}/query", path: { ref: accRef }, body: { text: "Which investors on my list invest in seed robotics?" } });
    const qid = first(q, (b) => b.id);
    if (qid) await F({ area: "queries", op: "POST /founders/{ref}/query/{id}/feedback", path: { ref: accRef, id: qid }, body: { rating: "up" } });
    else blocked("queries", "POST /founders/{ref}/query/{id}/feedback", "the question returned no id");
    // A list question: the partner key may ask these. An open question needs the founder token (see askNarroFlow).
    const pq = await call({ area: "queries", op: "POST /founders/{ref}/queries", path: { ref: accRef }, body: { text: "List my investors." } });
    const pqid = first(pq, (b) => b.id ?? b.query_ref);
    if (pqid) await call({ area: "queries", op: "GET /founders/{ref}/queries/{query_ref}", path: { ref: accRef, query_ref: pqid } });
    else blocked("queries", "GET /founders/{ref}/queries/{query_ref}", "no query ref came back");
  } else for (const op of ["POST /founders/{ref}/query", "POST /founders/{ref}/query/{id}/feedback", "POST /founders/{ref}/queries", "GET /founders/{ref}/queries/{query_ref}"])
    blocked("queries", op, `the {ref} is an acc_ id; GET /me/account did not give one (got "${accRef || "nothing"}")`);
  await askNarroFlow(/^acc_/.test(accRef) ? accRef : "", F, fresh);
  if (token) await F({ area: "founders", op: "POST /me/account:confirm-link", body: { confirm: true }, expect: [200, 409], note: "Only meaningful when a link is pending." });
  if (token) await F({ area: "founders", op: "POST /me/profile", body: { legal_name: "Check Founder", preferred_name: "Check", company_legal_name: "Check Robotics Inc.", dba: "none", role: "ceo", email, sector: ["Robotics"], stage: "seed", website: "https://example.com" } });

  // 7. Program features
  await F({ area: "rounds", op: "GET /rounds" });
  const round = await F({ area: "rounds", op: "POST /rounds", body: { name: "Seed", target_amount: 1500000, currency: "USD" } });
  const roundId = first(round, (b) => b.id);
  if (roundId) {
    // Docs: "If-Match: the version you read". The Round body carries version; the ETag header is not it.
    const version = String(round?.body?.version ?? "");
    const changed = await F({ area: "rounds", op: "PATCH /rounds/{id}", path: { id: roundId }, body: { target_amount: 1750000 }, headers: version ? { "If-Match": version } : {}, note: `If-Match = Round.version (${version || "none"})` });
    const v2 = String(changed?.body?.version ?? version);
    await F({ area: "rounds", op: "POST /rounds/{id}/end", path: { id: roundId }, body: { reason: "stopped" }, headers: v2 ? { "If-Match": v2 } : {}, note: "reason: filled, paused or stopped" });
  } else for (const op of ["PATCH /rounds/{id}", "POST /rounds/{id}/end"]) blocked("rounds", op, "no round was started");

  // Events are closed by design (product_unavailable, like Widgets and Companies). Each route still answers, so call each one.
  const closed = { status: [403], why: "Events are closed by design: 403 product_unavailable." };
  const ev = await call({ area: "events", op: "POST /events", body: { title: `Check event ${RUN}`, starts_at: new Date(Date.now() + 14 * 864e5).toISOString(), capacity: 10 }, expected: closed });
  const eventId = first(ev, (b) => b.id) || "evt_aaaaaaaaaaaaaaaaaaaaaaaaaa";
  await F({ area: "events", op: "GET /events", query: { limit: 5 }, expected: closed });
  await call({ area: "events", op: "PATCH /events/{id}", path: { id: eventId }, body: { title: `Check event ${RUN} (renamed)` }, expected: closed });
  await F({ area: "events", op: "GET /events/{id}", path: { id: eventId }, expected: closed });
  await F({ area: "events", op: "POST /events/{id}/registrations", path: { id: eventId }, expected: closed });
  await F({ area: "events", op: "DELETE /events/{id}/registrations/{rid}", path: { id: eventId, rid: "reg_aaaaaaaaaaaaaaaaaaaaaaaaaa" }, expected: closed });

  for (const op of ["GET /deep-dives", "GET /pitches", "GET /screenings", "GET /meetings"]) await F({ area: "records", op, query: { limit: 5 } });

  // Modules: create (no cohort_id needed), use, then DELETE, so nothing piles up. ordinal is 1..99; a taken one answers
  // 409 ordinal_taken with next_free_ordinal, which the harness then uses.
  const mods = await call({ area: "modules", op: "GET /modules", query: { limit: 100 } });
  const used = new Set((mods?.body?.data ?? []).map((m: Json) => m.ordinal));
  const pick = Array.from({ length: 99 }, (_x, k) => 99 - k).find((n) => !used.has(n)) ?? 99;
  const moduleBody = (title: string, ordinal: number) => ({ title, ordinal, opens_at: new Date().toISOString(), due_at: new Date(Date.now() + 30 * 864e5).toISOString(), summary: "Made by check-endpoints; deleted at the end." });
  const created: string[] = [];
  const taken = [...used][0];
  if (typeof taken === "number") {
    const r = await call({ area: "modules", op: "POST /modules", body: moduleBody(`Check module ${RUN} (taken)`, taken), expected: { status: [409], why: "A taken ordinal: 409 ordinal_taken." } });
    if (r?.status === 409) rows[rows.length - 1].note += ` code=${r.body?.code}; next_free_ordinal=${r.body?.next_free_ordinal ?? "absent"}`;
    if (r && r.status < 300 && r.body?.id) created.push(r.body.id);
  }
  const m1 = await call({ area: "modules", op: "POST /modules", body: moduleBody(`Check module ${RUN}`, pick), note: "No cohort_id: the key's cohort." });
  let moduleId = first(m1, (b) => b.id);
  if (moduleId) created.push(moduleId);
  used.add(pick);
  const pick2 = Array.from({ length: 99 }, (_x, k) => 99 - k).find((n) => !used.has(n)) ?? 98;
  const m2 = await call({ area: "modules", op: "POST /cohorts/{id}/modules", path: { id: "current" }, body: moduleBody(`Check module ${RUN} B`, pick2) });
  const m2id = first(m2, (b) => b.id);
  if (m2id) created.push(m2id);
  moduleId = moduleId || m2id;
  if (moduleId) {
    await call({ area: "modules", op: "GET /modules/{id}/materials", path: { id: moduleId } });
    await call({ area: "modules", op: "POST /modules/{id}/materials", path: { id: moduleId }, body: { module_id: moduleId, title: "Check reading", kind: "link", source_url: "https://example.com/reading" } });
    await F({ area: "deliverables", op: "GET /modules/{id}/deliverables", path: { id: moduleId } });
    const form = new FormData();
    form.append("metadata", new Blob([JSON.stringify({ schema_version: "standard.v1", module_id: moduleId, note: "check-endpoints", files: [{ filename: "check.pdf", content_type: "application/pdf", size_bytes: MINI_PDF.byteLength }] })], { type: "application/json" }));
    form.append("files", new Blob([MINI_PDF], { type: "application/pdf" }), "check.pdf");
    const sub = await F({ area: "deliverables", op: "POST /modules/{id}/deliverables", path: { id: moduleId }, form });
    const delId = first(sub, (b) => b.id ?? b.deliverable_id);
    if (delId) await F({ area: "deliverables", op: "GET /deliverables/{id}", path: { id: delId } });
    else blocked("deliverables", "GET /deliverables/{id}", "no deliverable was submitted");
  } else for (const op of ["GET /modules/{id}/materials", "POST /modules/{id}/materials", "GET /modules/{id}/deliverables", "POST /modules/{id}/deliverables", "GET /deliverables/{id}"]) blocked("modules", op, "no module");
  await call({ area: "deliverables", op: "GET /cohorts/{id}/deliverables", path: { id: "current" }, query: { limit: 5 } });
  for (const id of created) await call({ area: "modules", op: "DELETE /modules/{id}", path: { id }, note: "cleanup" });
  if (!created.length) blocked("modules", "DELETE /modules/{id}", "no module was created");

  if (founderId) {
    const ik = await call({ area: "intake", op: "POST /intake", body: { founder_id: founderId, type: "metric", name: "mrr", value: 12000, currency: "USD", period: "2026-10" } });
    const ikId = first(ik, (b) => b.id);
    if (ikId) await call({ area: "intake", op: "GET /intake/{id}", path: { id: ikId } });
    else blocked("intake", "GET /intake/{id}", "no intake id");
    const form = new FormData();
    form.append("metadata", new Blob([JSON.stringify({ schema_version: "standard.v1", founder_id: founderId, kind: "pitch_deck", title: "Check deck", visibility: "narro_only" })], { type: "application/json" }));
    form.append("files", new Blob([MINI_PDF], { type: "application/pdf" }), "deck.pdf");
    await call({ area: "intake", op: "POST /intake/documents", form });
  }

  // Quickstart: "Roster founders are named by your member id", although the field is founder_ids.
  const codes = await call({ area: "cohort", op: "POST /cohorts/{id}/codes:issue", path: { id: "current" }, body: { founder_ids: [founderId || rosterMember], delivery: "export_once" },
    expected: { status: [403], why: "A key without codes.manage is refused." }, note: "founder_ids takes the fdr_ id or the roster member id. The plain code is never printed." });
  const codeId = first(codes, (b) => b.data?.[0]?.id);
  await call({ area: "cohort", op: "POST /codes/{id}:revoke", path: { id: codeId || "cde_aaaaaaaaaaaaaaaaaaaaaaaaaa" }, ...(codeId ? {} : { expected: { status: [403, 404], why: "No code to revoke." } }) });
  await call({ area: "billing", op: "GET /billing/intro-charges", query: { limit: 5 } });
  await call({ area: "billing", op: "GET /cohorts/{id}/usage", path: { id: "current" }, query: { limit: 5 } });
  await call({ area: "widgets", op: "POST /widget-tokens", body: { widget: "my_cohort", origin: "https://example.com", founder_id: founderId || undefined },
    expected: { status: [403], why: "Widgets are closed by design: 403 product_unavailable." } });

  // 8. Webhooks and test events
  // Create, then DELETE at the end of this block, so endpoints never pile up.
  await call({ area: "webhooks", op: "GET /webhooks" });
  const hook = await call({ area: "webhooks", op: "POST /webhooks", body: { url: WEBHOOK_URL, events: ["intro.status_changed", "matches.published"] },
    note: "pending_verification unless your receiver echoes the challenge. Deleted below." });
  const hookId = first(hook, (b) => b.id);
  await call({ area: "webhooks", op: "POST /webhooks", body: { url: "http://localhost/hook", events: ["intro.status_changed"] }, expected: { status: [400, 422], why: "http and a private host are refused." }, note: "Error quality probe." });
  await call({ area: "webhooks", op: "POST /sandbox/events:trigger", body: { type: "intro.status_changed", ...(founderId ? { founder_id: founderId } : {}) } });
  const evs = await call({ area: "webhooks", op: "GET /webhook-events", query: { limit: 5 } });
  const evtId = first(evs, (b) => b.data?.[0]?.id);
  if (evtId) await call({ area: "webhooks", op: "POST /webhook-events/{id}:replay", path: { id: evtId }, expect: [200, 202, 409] });
  else blocked("webhooks", "POST /webhook-events/{id}:replay", "no webhook event to replay");
  if (hookId) await call({ area: "webhooks", op: "DELETE /webhooks/{id}", path: { id: hookId }, note: "cleanup" });
  else blocked("webhooks", "DELETE /webhooks/{id}", "no endpoint was created");

  // 9. Public routes, no credential (fake values: they must answer generically)
  await call({ area: "public", op: "POST /auth/redeem", anon: true, body: { code: "NOT-A-CODE", program_email: "nobody@sandbox.invalid", privacy_accepted: true }, expect: [200, 202, 400, 422], note: "Docs: the same answer whether or not the details match." });
  await call({ area: "public", op: "GET /auth/magic/{token}", anon: true, path: { token: "not-a-token" }, expected: { status: [400, 401, 404, 410], why: "Fake link." } });
  await call({ area: "public", op: "POST /auth/magic/{token}", anon: true, path: { token: "not-a-token" }, body: { program_email: "nobody@sandbox.invalid" }, expected: { status: [400, 401, 404, 409, 410, 422], why: "Fake link." } });
  for (const op of ["POST /connector/intros/{id}:accept", "POST /connector/intros/{id}:decline", "POST /investor/intros/{id}:accept", "POST /investor/intros/{id}:decline"])
    await call({ area: "public", op, anon: true, path: { id: "int_aaaaaaaaaaaaaaaaaaaaaaaaaa" }, body: {}, expected: { status: [400, 401, 403, 404, 422], why: "Signed links for the person Narro emailed: a fake id must be refused." } });

  // 10. Cleanup. Founders made here are erased with the workspace 7 days after the key's last call.
  // POST /sandbox:reset is left out on purpose: it resets the shared sandbox for every developer on this key.
  blocked("sandbox", "POST /sandbox:reset", "not run: it resets the whole sandbox (and new test codes) for everyone using this key. Run it by hand: CHECK_RESET=1.", "partner key");
  if (process.env.CHECK_RESET === "1") { rows.pop(); await call({ area: "sandbox", op: "POST /sandbox:reset", expect: [202] }); }
  await call({ area: "sandbox", op: "GET /sandbox/workspace", note: "After the run: founders this key connected." }).then((r) => {
    if (r && r.status < 300) rows[rows.length - 1].note += ` founders=${r.body.founders}, expires_at=${r.body.expires_at}`;
  });
}

// ---------- Ask Narro: the founder's personalised answers --------------------------------------------------------
// Ask, poll to a final state, a follow-up in the same thread, cancel a [slow] question, retry a [fail] question, regenerate,
// history, feedback, and the partner key alone (founder_token_required). [slow] and [fail] are sandbox test markers.

async function askNarroFlow(ref: string, F: (spec: Omit<CallSpec, "token">) => Promise<Res | null>, fresh: () => Promise<string>): Promise<void> {
  const area = "ask-narro";
  if (!want(area)) return;
  const OPS = ["POST /founders/{ref}/queries", "GET /founders/{ref}/queries/{query_ref}", "GET /founders/{ref}/queries", "POST /founders/{ref}/queries/{query_ref}:cancel", "POST /founders/{ref}/queries/{query_ref}:retry", "POST /founders/{ref}/queries/{query_ref}:regenerate", "POST /founders/{ref}/query/{id}/feedback"];
  if (!ref) { for (const op of OPS) blocked(area, op, "no acc_ ref: GET /me/account did not give one", "founder token"); return; }
  const base = `/founders/${ref}/queries`;
  const QUESTION = "How should I prepare for my first investor meetings?";
  const last = (): Row | undefined => rows[rows.length - 1];
  // Add what the harness checked to the row of the call; a check that fails turns a PASS into a FAIL.
  const mark = (row: Row | undefined, ok: boolean, pass: string, fail: string): void => {
    if (!row) return;
    row.note = `${row.note ? `${row.note} ` : ""}${ok ? pass : fail}`.trim();
    if (!ok && row.verdict !== "BLOCKED") row.verdict = "FAIL";
  };
  const isFinal = (state: unknown) => state === "answered" || state === "failed" || state === "cancelled";
  // Poll silently (no table row per poll), waiting retry_after_seconds between polls, until the question is final.
  const settle = async (first: Res | null, id: string): Promise<Json> => {
    let body: Json = first?.body ?? {};
    const deadline = Date.now() + 90_000;
    while (!isFinal(body.state) && Date.now() < deadline) {
      await sleep(Math.min(Math.max(Number(body.retry_after_seconds) || 3, 1), 5) * 1000);
      const next = await fetchJson("GET", `${base}/${id}`, await fresh());
      if (!next?.state) break;
      body = { ...body, ...next };
    }
    return body;
  };
  const ask = (text: string, extra: Json = {}, note = "") => F({ area, op: "POST /founders/{ref}/queries", path: { ref }, body: { text, ...extra }, expect: [200, 202], note });
  const read = (id: string, note = "") => F({ area, op: "GET /founders/{ref}/queries/{query_ref}", path: { ref, query_ref: id }, note });
  const shape = (b: Json) => /^qry_/.test(b?.id ?? "") && /^thr_/.test(b?.thread_id ?? "") && b?.intent === "ask_narro";

  // 1. Ask. 200 within about 6 seconds, else 202 with an id and a thread.
  const first = await ask(QUESTION, {}, "An open question with the founder token: 200 within about 6 seconds, else 202.");
  const askRow = last();
  const id1 = String(first?.body?.id ?? "");
  const thread = String(first?.body?.thread_id ?? "");
  if (!first || first.status >= 300 || !id1) {
    for (const op of OPS.slice(1)) blocked(area, op, "the first question was not accepted", "founder token");
  } else {
    mark(askRow, shape(first.body), `state=${first.body.state}; intent=ask_narro; thread_id present.`, "expected a qry_ id, a thr_ thread_id and intent=ask_narro.");

    // 2. Poll until a final state.
    const done = await settle(first, id1);
    const got = await read(id1, "Polled until a final state.");
    mark(last(), got?.body?.state === "answered" && typeof got.body.answer_text === "string" && got.body.answer_text.length > 0, `state=answered; answer_text ${String(got?.body?.answer_text ?? "").length} chars.`, `expected answered with answer_text, got state=${got?.body?.state ?? done.state}${got?.body?.failure ? ` (${got.body.failure.code}, next_step=${got.body.failure.next_step})` : ""}.`);
    if (got?.body?.notice) rows[rows.length - 1].note += ` notice=${got.body.notice.code}.`;

    // 3. A follow-up in the same thread.
    const follow = await ask("And what should I leave out of the deck?", { thread_id: thread }, "A follow-up: the thread_id of the first answer.");
    const followRow = last();
    const idF = String(follow?.body?.id ?? "");
    if (follow && follow.status < 300 && idF) {
      const doneF = await settle(follow, idF);
      mark(followRow, follow.body.thread_id === thread && idF !== id1 && doneF.state === "answered", `same thread_id; new id; state=answered.`, `expected the same thread_id, a new id and state=answered, got thread_id ${follow.body.thread_id === thread ? "same" : "different"}, state=${doneF.state}.`);
    }

    // 4. Cancel a [slow] question.
    const slow = await ask("[slow] Summarise the investor landscape for seed robotics.", {}, "Sandbox marker: the answer takes 20 seconds, so the POST answers 202.");
    const slowRow = last();
    const idS = String(slow?.body?.id ?? "");
    mark(slowRow, slow?.status === 202 && (slow.body.state === "queued" || slow.body.state === "working"), "202 and still working, as [slow] should.", `expected 202 queued or working, got ${slow?.status} state=${slow?.body?.state}.`);
    if (idS && slow && slow.status < 300) {
      const cancelled = await F({ area, op: "POST /founders/{ref}/queries/{query_ref}:cancel", path: { ref, query_ref: idS }, note: "No body." });
      mark(last(), cancelled?.status === 200 && cancelled.body?.state === "cancelled", "200 and state=cancelled.", `expected 200 cancelled, got state=${cancelled?.body?.state}.`);
      const after = await read(idS, "After cancel: the question stays cancelled.");
      mark(last(), after?.status === 200 && after.body?.state === "cancelled", "still cancelled.", `expected cancelled, got state=${after?.body?.state}.`);
    } else blocked(area, "POST /founders/{ref}/queries/{query_ref}:cancel", "the [slow] question was not accepted", "founder token");

    // 5. Retry a [fail] question: the first attempt fails with next_step retry, the retry answers under the same id.
    const bad = await ask("[fail] How should I prepare for a bridge round?", {}, "Sandbox marker: the first attempt fails.");
    const badRow = last();
    const idB = String(bad?.body?.id ?? "");
    if (idB && bad && bad.status < 300) {
      const failed = await settle(bad, idB);
      mark(badRow, failed.state === "failed" && failed.failure?.next_step === "retry", `state=failed; failure.code=${failed.failure?.code}; next_step=retry.`, `expected state=failed with next_step=retry, got state=${failed.state}, next_step=${failed.failure?.next_step}.`);
      await sleep(Math.min(Number(failed.retry_after_seconds) || 0, 3) * 1000);
      const retried = await F({ area, op: "POST /founders/{ref}/queries/{query_ref}:retry", path: { ref, query_ref: idB }, note: "No body. Same id." });
      const retryRow = last();
      if (retried && retried.status < 300) {
        const end = await settle(retried, idB);
        mark(retryRow, retried.body?.id === idB && end.state === "answered", "same id; state=answered.", `expected the same id and state=answered, got state=${end.state}.`);
      }
    } else blocked(area, "POST /founders/{ref}/queries/{query_ref}:retry", "the [fail] question was not accepted", "founder token");

    // 6. Regenerate: a new answer to the same question, in the same conversation, under a new id.
    const regen = await F({ area, op: "POST /founders/{ref}/queries/{query_ref}:regenerate", path: { ref, query_ref: id1 }, note: "No body." });
    const regenRow = last();
    if (regen && regen.status < 300) {
      const idR = String(regen.body?.id ?? "");
      const endR = await settle(regen, idR);
      mark(regenRow, idR !== id1 && endR.regenerated_from === id1 && endR.thread_id === thread && endR.state === "answered", "new id; regenerated_from the first answer; same thread; state=answered.", `expected a new id, regenerated_from=the first id, the same thread and state=answered, got state=${endR.state}.`);
    }

    // 7. History, newest first, and one conversation.
    const list = await F({ area, op: "GET /founders/{ref}/queries", path: { ref }, query: { limit: 20 } });
    const items: Json[] = Array.isArray(list?.body?.data) ? list!.body.data : [];
    const newestFirst = items.every((item, i) => i === 0 || String(items[i - 1].created_at) >= String(item.created_at));
    mark(last(), items.some((item) => item.id === id1) && newestFirst, `${items.length} items, newest first, includes the first question.`, `expected the first question in the list, newest first (${items.length} items, newest first: ${newestFirst}).`);
    const inThread = await F({ area, op: "GET /founders/{ref}/queries", path: { ref }, query: { thread_id: thread, limit: 20 }, note: "One conversation." });
    const threadItems: Json[] = Array.isArray(inThread?.body?.data) ? inThread!.body.data : [];
    mark(last(), threadItems.length >= 2 && threadItems.every((item) => item.thread_id === thread), `${threadItems.length} items, all in the thread.`, `expected at least 2 items, all with thread_id=${thread ? "the thread" : "?"}, got ${threadItems.length}.`);

    // Feedback on the first answer.
    await F({ area, op: "POST /founders/{ref}/query/{id}/feedback", path: { ref, id: id1 }, body: { rating: "up" }, note: "Founder token only." });
  }

  // 8. A partner key alone gets founder_token_required for an open question.
  const keyOnly = await call({ area, op: "POST /founders/{ref}/queries", path: { ref }, body: { text: QUESTION }, expected: { status: [403], why: "Partner key alone: founder_token_required." } });
  if (keyOnly) mark(last(), keyOnly.status === 403 && keyOnly.body?.code === "founder_token_required", `code=${keyOnly.body?.code}.`, `expected 403 founder_token_required, got ${keyOnly.status} ${keyOnly.body?.code ?? ""}.`);
}

const COMPANY = { company_name: "Bare Robotics", industry: "technology", company_stage: "seed", city: "Toronto", province: "Ontario", country: "Canada",
  summary: "Warehouse picking robots for mid-size retailers.", target_market: "Mid-size retailers in North America", business_model: "Per-pick subscription", website: "https://example.com",
  raise_amount: 1500000, raise_currency: "CAD", sub_categories: ["automation", "Supply Chain"] }; // a slug and a label

async function companyFlow(): Promise<void> {
  const area = "readiness";
  const bare = await call({ area, op: "POST /founder-tokens", body: { program_email: `bare.${RUN}@sandbox.invalid`, consent: { accepted: true, text_version: CONSENT_VERSION } },
    note: "Bare founder: email and consent only." });
  if (!bare || bare.status >= 300) { blocked(area, "GET /cohorts/{id}/founders/{founder_id}/requirements", "the bare founder was not created"); return; }
  const cr = bare.body.company_requirements;
  rows[rows.length - 1].note += cr ? ` company_requirements: ready=${cr.ready}, blocked=[${(cr.blocked ?? []).join(", ")}], missing=[${(cr.missing ?? []).join(", ")}]` : " (no company_requirements: contract not deployed)";
  const bt = bare.body.token as string;
  const fid = bare.body.founder_id as string;
  const path = { id: "current", founder_id: fid };

  // 1. Gated before the profile: 409 company_profile_incomplete with missing fields and the fix call.
  const gate = async (op: string, spec: Partial<CallSpec>) => {
    const r = await call({ area, op, token: bt, expect: [409], ...spec } as CallSpec);
    const row = rows[rows.length - 1];
    if (!r) return;
    if (r.status === 409 && r.body?.code === "company_profile_incomplete") {
      row.note = `blocked as it should be: feature=${r.body.feature}; missing=[${(r.body.missing ?? []).join(", ")}]; fix=${r.body.fix?.method ?? "?"} ${r.body.fix?.path ?? "?"}${r.body.docs_url ? "; docs_url" : ""}`;
      row.actionable = r.body.missing?.length && r.body.fix?.path ? "yes" : "partial";
    } else if (r.status < 300) {
      row.verdict = "PENDING"; row.note = "Not gated yet: the sandbox answers without a company profile (company-profile contract not deployed).";
    }
  };
  await gate("POST /matches", { body: { limit: 3 } });
  await gate("POST /network/meet-first", { body: { limit: 3 } });
  await call({ area, op: "GET /me/matches/status", token: bt }).then((r) => {
    if (r && r.status < 300) rows[rows.length - 1].note = `state=${r.body.state}; reason=${r.body.reason ?? "-"}; next_step=${r.body.next_step?.action}`;
  });

  // 2. Read what is missing.
  const showReq = (r: Res | null) => { if (r && r.status < 300) {
    const feats: Json[] = r.body.features ?? [];
    const warn = feats.filter((f) => f.warning).map((f) => `${f.feature}: ${f.warning}`);
    rows[rows.length - 1].note = `ready=${r.body.ready}; missing=[${(r.body.missing ?? []).join(", ")}]; blocked=[${feats.filter((f) => f.status === "blocked").map((f) => f.feature).join(", ")}]${warn.length ? `; warnings: ${warn.join(" | ")}` : ""}`;
  } };
  showReq(await call({ area, op: "GET /cohorts/{id}/founders/{founder_id}/requirements", path }));
  showReq(await call({ area, op: "GET /me/requirements", token: bt }));
  await call({ area, op: "GET /cohorts/{id}/founders/{founder_id}/company", path });
  await call({ area, op: "GET /me/company", token: bt });

  // 3. A bad value: 400 company_profile_invalid lists every bad field with the allowed values, and writes nothing.
  await call({ area, op: "PUT /cohorts/{id}/founders/{founder_id}/company", path, body: { company_name: "Bare Robotics", industry: "Robots and things", company_stage: "Series Z" }, expect: [400] }).then((r) => {
    if (r && r.status === 400) { const e = r.body?.errors ?? []; rows[rows.length - 1].note = `code=${r.body?.code}; errors=${e.map((x: Json) => `${x.field}:${x.code}${x.allowed ? `(${x.allowed.length} allowed)` : ""}`).join(", ")}`; rows[rows.length - 1].actionable = e.some((x: Json) => x.allowed) ? "yes" : rows[rows.length - 1].actionable; }
  });

  // 4a. Required fields only, no location: ready but degraded, and a warning that matches may be few or none.
  await call({ area, op: "PUT /cohorts/{id}/founders/{founder_id}/company", path, body: { company_name: COMPANY.company_name, industry: COMPANY.industry, company_stage: COMPANY.company_stage }, note: "Required only (no city or country)." });
  showReq(await call({ area, op: "GET /cohorts/{id}/founders/{founder_id}/requirements", path, note: "Expect degraded and a location warning." }));
  // 4. Send the profile (PUT), change a subset (PATCH), and the founder's own edit (PATCH /me/company).
  await call({ area, op: "PUT /cohorts/{id}/founders/{founder_id}/company", path, body: COMPANY }).then((r) => {
    if (r && r.status < 300) rows[rows.length - 1].note = `applied=[${(r.body.applied ?? []).join(", ")}]; kept=${(r.body.kept ?? []).length}; held=${(r.body.held ?? []).length}; requirements.ready=${r.body.requirements?.ready}`;
  });
  await call({ area, op: "PATCH /cohorts/{id}/founders/{founder_id}/company", path, body: { company_stage: "Seed", industry: "Technology" }, note: "Option fields by label." });
  await call({ area, op: "PATCH /me/company", token: bt, body: { summary: "Warehouse picking robots, leased per pick." } });

  // 5. Ready, and the features answer.
  showReq(await call({ area, op: "GET /cohorts/{id}/founders/{founder_id}/requirements", path }));
  await call({ area, op: "POST /matches", token: bt, body: { limit: 3 }, note: "After the profile: matches work." }).then((r) => { if (r && r.status < 300) rows[rows.length - 1].note = `After the profile: ${(r.body.matches ?? []).length} matches`; });
  await call({ area, op: "GET /cohorts/{id}/requirements", path: { id: "current" } }).then((r) => {
    if (r && r.status < 300) rows[rows.length - 1].note = `cohort: ready=${r.body.ready}; founders=${r.body.founders}; needing data=${(r.body.founders_needing_data ?? []).length}`;
  });
}

async function fetchJson(method: string, path: string, token?: string): Promise<Json> {
  const r = await fetch(`${BASE}${path}`, { method, headers: { Accept: "application/json", Authorization: `Bearer ${token ?? KEY}` } });
  try { return await r.json(); } catch { return null; }
}

const MINI_PDF = new TextEncoder().encode("%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n");

// ---------- output --------------------------------------------------------------------------------------

function coverage(): string[] {
  const seen = new Set(rows.map((r) => r.op));
  const all: string[] = [];
  for (const [p, ops] of Object.entries(SPEC?.paths ?? {})) for (const m of Object.keys(ops as Json)) if (["get", "post", "put", "patch", "delete"].includes(m)) all.push(`${m.toUpperCase()} ${p}`);
  return all.filter((o) => !seen.has(o));
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
// The report is public: ids of this run's founders, cohort, key and requests are shortened.
const cell = (s: string) => s.replace(/\b(fdr|coh|acc|req|mod|whk|int|rnd|mtc|tgt|qry|evt)_[a-z2-7]{20,}/g, "$1_…").replace(/\bkey_(test|live)_[A-Z0-9-]+/g, "key_$1_…").replace(/\|/g, "\\|").replace(/\n/g, " ");

function print(): void {
  const counts: Record<string, number> = {};
  for (const r of rows) counts[r.verdict] = (counts[r.verdict] ?? 0) + 1;
  console.log("");
  console.log(`${"VERDICT".padEnd(9)}${"STATUS".padEnd(7)}${"OPERATION".padEnd(58)}${"CODE".padEnd(26)}SCHEMA / NOTE`);
  for (const r of rows) {
    console.log(`${r.verdict.padEnd(9)}${String(r.status ?? "-").padEnd(7)}${clip(r.op, 57).padEnd(58)}${clip(r.code || "-", 25).padEnd(26)}${clip(r.schema !== "ok" && r.schema !== "-" ? r.schema : r.note, 90)}`);
  }
  console.log(`\n${Object.entries(counts).map(([k, v]) => `${k} ${v}`).join("  ")}  (${rows.length} calls; founder token re-minted ${remints} time(s))`);
  const missing = coverage();
  if (missing.length && !ONLY) console.log(`Not exercised: ${missing.join(", ")}`);
  console.log(`Report: ${REPORT}`);
}

const FINDINGS_START = "<!-- findings:start (hand-written; check-endpoints keeps this block) -->";
const FINDINGS_END = "<!-- findings:end -->";

function writeReport(): void {
  const counts: Record<string, number> = {};
  for (const r of rows) counts[r.verdict] = (counts[r.verdict] ?? 0) + 1;
  const old = existsSync(REPORT) ? readFileSync(REPORT, "utf8") : "";
  const a = old.indexOf(FINDINGS_START), b = old.indexOf(FINDINGS_END);
  const findings = a >= 0 && b > a ? old.slice(a + FINDINGS_START.length, b).trim() : "## Findings\n\nAdd findings here.";
  const lines: string[] = [];
  lines.push("# Programs API endpoint report", "");
  lines.push(`Tables generated by \`npm run check\` (scripts/check-endpoints.ts) on ${new Date().toISOString()} against \`${BASE}\` with a sandbox (narro_pk_test_) key. Re-run it with your own test key to regenerate them; the findings block is kept.`, "");
  lines.push(`**${rows.length} calls:** ${Object.entries(counts).map(([k, v]) => `${k} ${v}`).join(", ")}.`, "");
  lines.push(FINDINGS_START, "", findings, "", FINDINGS_END, "");
  lines.push("## Results by area", "");
  lines.push("Verdicts: **PASS** answered as documented and the body matches the OpenAPI schema. **FAIL** an unexpected status or a schema mismatch. **EXPECTED** a refusal the docs say you get (or an error-quality probe). **BLOCKED** not run, because an earlier step gave nothing to work with or on purpose. **PENDING** announced but not deployed (404).", "");
  for (const area of [...new Set(rows.map((r) => r.area))]) {
    lines.push(`### ${area}`, "", `Live mode: ${LIVE[area] ?? "same as sandbox per the docs."}`, "");
    lines.push("| Verdict | Operation | Auth | Status | Code | Schema | Error says what to do | Notes |", "| --- | --- | --- | --- | --- | --- | --- | --- |");
    for (const r of rows.filter((x) => x.area === area)) {
      lines.push(`| ${r.verdict} | \`${cell(r.op)}\` | ${r.auth} | ${r.status ?? "-"} | ${cell(r.code || "-")}${r.message ? `: ${cell(clip(r.message, 80))}` : ""} | ${cell(clip(r.schema, 160))} | ${r.actionable} | ${cell(clip(r.note, 220))} |`);
    }
    lines.push("");
  }
  const missing = coverage();
  if (missing.length) lines.push("### Not exercised", "", ...missing.map((m) => `- \`${m}\``), "");
  mkdirSync(dirname(REPORT), { recursive: true });
  writeFileSync(REPORT, lines.join("\n"));
}

main()
  .catch((err) => { console.error(String(err?.stack ?? err).replaceAll(KEY, "<key>")); process.exitCode = 1; })
  .finally(() => {
    if (!rows.length) return;
    print();
    if (!ONLY) writeReport();
    if (rows.some((r) => r.verdict === "FAIL")) process.exitCode = 1;
  });
