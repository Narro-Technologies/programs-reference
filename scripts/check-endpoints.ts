// scripts/check-endpoints.ts: walk the Partner API v2 flow (release 2.0) with a SANDBOX key and report PASS / EXPECTED / FAIL.
//
//   npm run check
//   NARRO_WEBHOOK_URL=https://your.receiver/api/webhooks/receiver npm run check   # also registers (then deletes) a webhook endpoint
//
// Safety:
//   - It refuses to run with anything but a narro_pk_test_ key (NARRO_PROGRAMS_API_TEST_KEY, or NARRO_PROGRAMS_API_KEY if it is a test key).
//     With no test key it prints that it skipped and exits 0.
//   - It never prints a key or a founder token. Only chosen fields of a body reach the output.
//   - Founders live in the key's sandbox workspace. Nothing here touches live data.
//
// Output: the table on stdout and docs/endpoint-report.md (the hand-written findings block in that file is kept).
// Requires Node 22.18+ (runs .ts directly). No dependencies.

import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

type Json = any; // eslint-disable-line @typescript-eslint/no-explicit-any
type Verdict = "PASS" | "EXPECTED" | "FAIL";
type Row = { area: string; op: string; status: number | null; verdict: Verdict; code: string; note: string };
type Res = { status: number; body: Json; requestId: string };

const KEY = (process.env.NARRO_PROGRAMS_API_TEST_KEY || process.env.NARRO_PROGRAMS_API_KEY || "").trim();
const BASE = (process.env.NARRO_PROGRAMS_API_BASE_URL || "https://api.thenarro.com/public/standard/v1").replace(/\/+$/, "");
const WEBHOOK_URL = (process.env.NARRO_WEBHOOK_URL || "").trim();
const REPORT = resolve(process.cwd(), "docs/endpoint-report.md");
const RUN = Date.now().toString(36);
const CONSENT_VERSION = process.env.CHECK_CONSENT_VERSION || "narro-program-consent-text-2026-11-01";
const SCHEMA = { schema_version: "standard.v1" };
const rows: Row[] = [];

if (!KEY.startsWith("narro_pk_test_")) {
  console.log(KEY ? "Skipped: the configured key is not a narro_pk_test_ key. This script only runs on the sandbox." : "Skipped: no sandbox key. Set NARRO_PROGRAMS_API_TEST_KEY (narro_pk_test_...) in .env.");
  process.exit(0);
}
if (!BASE.startsWith("https://")) {
  console.log("Skipped: NARRO_PROGRAMS_API_BASE_URL must be https.");
  process.exit(0);
}

// ---------- one HTTP helper ---------------------------------------------------------------------------------

const scrub = (text: string, ...secrets: string[]) => secrets.filter(Boolean).reduce((out, s) => out.split(s).join("<hidden>"), text);

async function send(method: string, path: string, token: string, init: { json?: Json; form?: FormData } = {}): Promise<Res> {
  const headers: Record<string, string> = { Accept: "application/json", Authorization: `Bearer ${token}` };
  let body: string | FormData | undefined;
  if (init.form) body = init.form;
  else if (init.json !== undefined) {
    body = JSON.stringify({ ...init.json, ...SCHEMA });
    headers["Content-Type"] = "application/json";
  }
  if (method !== "GET") headers["Idempotency-Key"] = randomUUID();
  const response = await fetch(`${BASE}${path}`, { method, headers, body, signal: AbortSignal.timeout(30_000) });
  const text = await response.text();
  let parsed: Json = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = { message: text.slice(0, 200) };
  }
  // The v2 envelope { ok, requestId, data, meta } answers its data.
  const enveloped = parsed?.ok === true && "data" in parsed;
  return { status: response.status, body: enveloped ? parsed.data : parsed, requestId: String(parsed?.requestId ?? parsed?.request_id ?? response.headers.get("x-request-id") ?? "") };
}

const codeOf = (r: Res): string => String((typeof r.body?.error === "string" ? r.body.error : r.body?.error?.code) ?? r.body?.code ?? "");

type Step = { area: string; op: string; run: () => Promise<Res>; ok?: number[]; expected?: { status: number; codes?: string[] }; note?: (r: Res) => string };

/** Runs one call and records it. 2xx is PASS; the declared refusal is EXPECTED; anything else is FAIL, with the code and message the API gave. */
async function step(s: Step): Promise<Res | null> {
  let r: Res;
  try {
    r = await s.run();
  } catch (error) {
    rows.push({ area: s.area, op: s.op, status: null, verdict: "FAIL", code: "network_error", note: scrub(String((error as Error)?.message ?? error), KEY) });
    return null;
  }
  const code = codeOf(r);
  const good = s.ok ? s.ok.includes(r.status) : r.status >= 200 && r.status < 300;
  const refusal = s.expected && r.status === s.expected.status && (!s.expected.codes || s.expected.codes.includes(code));
  const verdict: Verdict = good ? "PASS" : refusal ? "EXPECTED" : "FAIL";
  const message = good ? "" : String(r.body?.message ?? r.body?.detail ?? r.body?.error?.message ?? "");
  const hint = good ? "" : String(r.body?.hint ?? "");
  const missing = Array.isArray(r.body?.missing) ? `missing[]: ${r.body.missing.map((m: Json) => (typeof m === "string" ? m : m?.key ?? m?.label)).join(", ")}` : "";
  const extra = good && s.note ? s.note(r) : "";
  const note = [extra, message, hint && `Next: ${hint}`, missing, r.requestId && `request ${r.requestId}`].filter(Boolean).join(" | ");
  rows.push({ area: s.area, op: s.op, status: r.status, verdict, code, note: scrub(note, KEY) });
  return r;
}

// ---------- the contract: what the demo needs, and what must be gone --------------------------------------

const NEEDED: [string, string][] = [
  ["POST", "/founder-tokens"], ["PATCH", "/me/company"], ["GET", "/me/profile/readiness"], ["POST", "/me/documents"],
  ["POST", "/rounds"], ["POST", "/rounds/{id}:activate"], ["GET", "/me/opportunities/status"], ["GET", "/me/opportunities"],
  ["GET", "/me/pairs"], ["GET", "/me/pairs/status"], ["GET", "/me/pilots"], ["GET", "/me/statuses"],
  ["GET", "/webhooks"], ["POST", "/webhooks"], ["DELETE", "/webhooks/{id}"], ["GET", "/webhook-events"], ["POST", "/webhook-events/{id}:replay"],
  ["POST", "/sandbox/events:trigger"],
  // Program features that stay in the demo (supported, not deprecated)
  ["GET", "/me/pipeline"], ["GET", "/me/intros"], ["GET", "/cohorts/{id}"], ["PUT", "/cohorts/{id}/roster"], ["POST", "/cohorts/{id}/codes:issue"],
  ["GET", "/modules"], ["GET", "/cohorts/{id}/deliverables"], ["GET", "/billing/intro-charges"], ["GET", "/cohorts/{id}/usage"],
  ["POST", "/intake"], ["GET", "/intake/{id}"], ["GET", "/deep-dives"], ["GET", "/pitches"], ["GET", "/screenings"], ["GET", "/meetings"],
  ["POST", "/founders/{ref}/queries"], ["GET", "/founders/{ref}/queries/{query_ref}"],
];
const REMOVED_PATHS = ["/me/customers", "/me/customers/{ref}", "/me/targets/customers", "/me/investors", "/me/matches/investors", "/matches"];
const REMOVED_PREFIXES = ["/network", "/me/investors"];

const MINI_PDF = "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n";

async function main(): Promise<void> {
  // 1. The OpenAPI is fetched WITH the key (the public copy answers 401 without credentials).
  const spec = await step({
    area: "contract", op: "GET /openapi.json (getOpenApiDocument)", run: () => send("GET", "/openapi.json", KEY),
    note: (r) => `release ${r.body?.info?.["x-narro-release"] ?? r.body?.info?.version ?? "?"}; ${Object.keys(r.body?.paths ?? {}).length} paths`,
  });
  const paths: Record<string, Json> = spec?.body?.paths ?? {};
  for (const [method, path] of NEEDED) {
    const has = Boolean(paths[path]?.[method.toLowerCase()]);
    rows.push({ area: "contract", op: `${method} ${path} is in the OpenAPI`, status: null, verdict: has ? "PASS" : "FAIL", code: "", note: has ? "" : "The demo calls this route and the document does not list it." });
  }
  const leftovers = Object.keys(paths).filter((p) => REMOVED_PATHS.includes(p) || REMOVED_PREFIXES.some((x) => p === x || p.startsWith(`${x}/`)));
  rows.push({ area: "contract", op: "removed routes are not in the OpenAPI", status: null, verdict: leftovers.length ? "FAIL" : "PASS", code: "", note: leftovers.length ? `Still listed: ${leftovers.join(", ")}` : "" });

  // 2. The v2 flow, in order, with one fresh sandbox founder.
  const email = `check-${RUN}@example.test`;
  let token = "";
  const mint = async (): Promise<Res> => {
    const r = await send("POST", "/founder-tokens", KEY, {
      json: { program_email: email, company: { company_name: `Check ${RUN} (sample)` }, consent: { accepted: true, text_version: CONSENT_VERSION } },
    });
    if (typeof r.body?.token === "string") token = r.body.token;
    return r;
  };
  await step({ area: "founder", op: "POST /founder-tokens (createFounderToken)", run: mint, note: (r) => `founder_state ${r.body?.founder_state ?? "?"}; scopes ${(r.body?.scopes ?? []).length}` });
  if (!token) {
    rows.push({ area: "founder", op: "the rest of the flow", status: null, verdict: "FAIL", code: "no_token", note: "No founder token, so every founder call was skipped." });
    return;
  }
  // Every founder call goes through here; one 401 re-mints (the old token may have rotated) and retries once.
  const as = async (method: string, path: string, init: { json?: Json; form?: FormData } = {}): Promise<Res> => {
    const r = await send(method, path, token, init);
    if (r.status !== 401) return r;
    await mint();
    return send(method, path, token, init);
  };

  await step({ area: "founder", op: "PATCH /me/company (updateMyCompany)", run: () => as("PATCH", "/me/company", { json: { summary: "Dispatch software for small fleets (sample).", business_model: "Subscriptions." } }), note: (r) => `applied [${(r.body?.applied ?? []).join(", ")}]; requirements.ready ${r.body?.requirements?.ready ?? "?"}` });
  await step({ area: "founder", op: "GET /me/profile/readiness (getMyProfileReadiness)", run: () => as("GET", "/me/profile/readiness"), note: (r) => `state ${r.body?.state ?? "?"}; required_missing ${r.body?.summary?.required_missing ?? "?"}` });

  const form = new FormData();
  form.append("metadata", new Blob([JSON.stringify({ ...SCHEMA, kind: "pitch_deck", title: "Check deck (sample)" })], { type: "application/json" }));
  form.append("files", new Blob([MINI_PDF], { type: "application/pdf" }), "deck.pdf");
  await step({ area: "documents", op: "POST /me/documents (uploadDocument)", run: () => as("POST", "/me/documents", { form }), ok: [200, 201, 202], note: (r) => `status ${r.body?.status ?? "?"}; checklist_item ${r.body?.checklist_item ?? "?"}` });

  // A draft round, then activate. round_not_ready (409) is how the API says what is still missing: it is the expected answer here.
  const started = await step({
    area: "rounds", op: "POST /rounds (startRound)", run: () => as("POST", "/rounds", { json: { name: `Seed ${RUN}`, target_amount: 1500000, currency: "CAD", draft: true } }),
    ok: [200, 201], expected: { status: 409, codes: ["round_already_open", "round_not_ready"] }, note: (r) => `phase ${r.body?.phase ?? "?"}; id ${r.body?.id ?? "?"}`,
  });
  const roundId = started && started.status < 300 && typeof started.body?.id === "string" ? started.body.id : "";
  if (roundId) {
    await step({ area: "rounds", op: "POST /rounds/{id}:activate (activateRound)", run: () => as("POST", `/rounds/${encodeURIComponent(roundId)}:activate`), expected: { status: 409, codes: ["round_not_ready"] }, note: (r) => `phase ${r.body?.phase ?? "?"}` });
  } else {
    rows.push({ area: "rounds", op: "POST /rounds/{id}:activate (activateRound)", status: null, verdict: "EXPECTED", code: "skipped", note: "No new round to activate (see startRound)." });
  }

  const gated = { status: 409, codes: ["company_profile_incomplete", "program_facts_missing"] };
  await step({ area: "feeds", op: "GET /me/opportunities/status (getOpportunitiesStatus)", run: () => as("GET", "/me/opportunities/status"), expected: gated, note: (r) => `state ${r.body?.state ?? "?"}; kinds ${(r.body?.kinds ?? []).map((k: Json) => k.kind).join(", ")}` });
  await step({ area: "feeds", op: "GET /me/opportunities (listOpportunities)", run: () => as("GET", "/me/opportunities?limit=5"), expected: gated, note: (r) => `${(r.body?.data ?? []).length} item(s)` });
  await step({ area: "feeds", op: "GET /me/pairs (listPairs)", run: () => as("GET", "/me/pairs?limit=5"), expected: gated, note: (r) => `${(r.body?.data ?? []).length} item(s)` });
  await step({ area: "feeds", op: "GET /me/pairs/status (getPairsStatus)", run: () => as("GET", "/me/pairs/status"), expected: gated, note: (r) => `state ${r.body?.state ?? "?"}` });
  await step({ area: "feeds", op: "GET /me/pilots (listPilots)", run: () => as("GET", "/me/pilots?limit=5"), expected: gated, note: (r) => `${(r.body?.data ?? []).length} item(s)` });
  await step({ area: "feeds", op: "GET /me/statuses (listStatuses)", run: () => as("GET", "/me/statuses"), note: (r) => `${(r.body?.data ?? r.body?.statuses ?? []).length} status group(s)` });

  // 3. Webhooks (partner key). Registering needs a public https receiver that answers the challenge.
  let hookId = "";
  if (WEBHOOK_URL) {
    const made = await step({
      area: "webhooks", op: "POST /webhooks (createWebhook)", run: () => send("POST", "/webhooks", KEY, { json: { url: WEBHOOK_URL, events: ["opportunity.offered", "pair.offered", "document.processed"] } }),
      ok: [200, 201], note: (r) => `status ${r.body?.status ?? "?"}; id ${r.body?.id ?? "?"}`,
    });
    hookId = typeof made?.body?.id === "string" ? made.body.id : "";
  } else {
    rows.push({ area: "webhooks", op: "POST /webhooks (createWebhook)", status: null, verdict: "EXPECTED", code: "skipped", note: "NARRO_WEBHOOK_URL is not set." });
  }
  await step({ area: "webhooks", op: "POST /sandbox/events:trigger (triggerSandboxEvent)", run: () => send("POST", "/sandbox/events:trigger", KEY, { json: { type: "opportunity.offered" } }), ok: [200, 202], note: (r) => `event ${r.body?.event_id ?? "?"}; queued ${r.body?.queued ?? "?"}; synthetic ${r.body?.synthetic ?? "?"}` });
  if (hookId) await step({ area: "webhooks", op: "DELETE /webhooks/{id} (deleteWebhook)", run: () => send("DELETE", `/webhooks/${encodeURIComponent(hookId)}`, KEY), ok: [200, 202, 204] });

  // 3b. Program features that stay: pipeline, program administration, billing, intake, records, modules, Ask Narro.
  await step({ area: "pipeline", op: "GET /me/pipeline (listPipeline)", run: () => as("GET", "/me/pipeline?limit=5"), note: (r) => `${(r.body?.data ?? []).length} card(s)` });
  await step({ area: "pipeline", op: "GET /me/intros (listIntros)", run: () => as("GET", "/me/intros?limit=5"), note: (r) => `${(r.body?.data ?? []).length} request(s)` });
  const founderId = (await as("GET", "/me/account")).body?.founder_id;
  await step({ area: "program", op: "GET /cohorts/current (getCohort)", run: () => send("GET", "/cohorts/current", KEY), note: (r) => `status ${r.body?.status ?? "?"}; members ${r.body?.member_count ?? "?"}` });
  await step({ area: "program", op: "PUT /cohorts/current/roster (loadRoster)", run: () => send("PUT", "/cohorts/current/roster", KEY, { json: { founders: [{ program_email: email, member_id: `check-${RUN}`, display_name: "Check Founder", company_name: `Check ${RUN} (sample)` }] } }), note: (r) => `${(r.body?.data ?? []).length} founder(s)` });
  const issued = await step({ area: "program", op: "POST /cohorts/current/codes:issue (issueCodes)", run: () => send("POST", "/cohorts/current/codes:issue", KEY, { json: { delivery: "export_once", founder_ids: [typeof founderId === "string" && founderId ? founderId : `check-${RUN}`], expiry_days: 1 } }), ok: [200, 201], note: (r) => `${(r.body?.data ?? []).length} code(s)` });
  const codeId = String(issued?.body?.data?.[0]?.id ?? "");
  if (codeId) await step({ area: "program", op: "POST /codes/{id}:revoke (revokeCode)", run: () => send("POST", `/codes/${encodeURIComponent(codeId)}:revoke`, KEY), ok: [200, 202, 204] });
  await step({ area: "program", op: "GET /modules (listModules)", run: () => send("GET", "/modules?limit=5", KEY), note: (r) => `${(r.body?.data ?? []).length} module(s)` });
  await step({ area: "program", op: "GET /cohorts/current/deliverables (listCohortDeliverables)", run: () => send("GET", "/cohorts/current/deliverables?limit=5", KEY), note: (r) => `${(r.body?.data ?? []).length} submission(s)` });
  await step({ area: "billing", op: "GET /billing/intro-charges (listIntroCharges)", run: () => send("GET", "/billing/intro-charges?limit=5", KEY), note: (r) => `${(r.body?.data ?? []).length} charge(s)` });
  await step({ area: "billing", op: "GET /cohorts/current/usage (getCohortUsage)", run: () => send("GET", "/cohorts/current/usage?limit=5", KEY), note: (r) => `${(r.body?.data ?? []).length} row(s)` });
  const metric = await step({ area: "intake", op: "POST /intake (submitIntake)", run: () => send("POST", "/intake", KEY, { json: { founder_id: founderId, type: "metric", name: "mrr", value: 12000, currency: "CAD", period: "2026-10" } }), ok: [200, 201, 202], note: (r) => `status ${r.body?.status ?? "?"}` });
  const receipt = String(metric?.body?.id ?? "");
  if (receipt) await step({ area: "intake", op: "GET /intake/{id} (getIntake)", run: () => send("GET", `/intake/${encodeURIComponent(receipt)}`, KEY), note: (r) => `status ${r.body?.status ?? "?"}` });
  for (const [path, op] of [["/deep-dives", "listDeepDives"], ["/pitches", "listPitches"], ["/screenings", "listScreenings"], ["/meetings", "listFounderMeetings"]] as const) {
    await step({ area: "records", op: `GET ${path} (${op})`, run: () => as("GET", `${path}?limit=5`), note: (r) => `${(r.body?.data ?? []).length} record(s)` });
  }
  // Ask Narro (docs/partners/ASK_NARRO.md): 200 with the answer, or 202 with a job to poll. A failed question is still a normal answer.
  const accountRef = String((await as("GET", "/me/account")).body?.account_ref ?? "");
  if (/^acc_/.test(accountRef)) {
    const asked = await step({ area: "ask-narro", op: "POST /founders/{ref}/queries (createQuery)", run: () => as("POST", `/founders/${encodeURIComponent(accountRef)}/queries`, { json: { text: "How should I prepare for my first investor meetings?" } }), ok: [200, 202], note: (r) => `state ${r.body?.state ?? "?"}` });
    const queryId = String(asked?.body?.id ?? "");
    if (queryId) await step({ area: "ask-narro", op: "GET /founders/{ref}/queries/{query_ref} (getQuery)", run: () => as("GET", `/founders/${encodeURIComponent(accountRef)}/queries/${encodeURIComponent(queryId)}`), ok: [200, 202], note: (r) => `state ${r.body?.state ?? "?"}` });
    await step({ area: "ask-narro", op: "GET /founders/{ref}/queries (listQueries)", run: () => as("GET", `/founders/${encodeURIComponent(accountRef)}/queries?limit=5`), note: (r) => `${(r.body?.data ?? []).length} question(s)` });
  } else {
    rows.push({ area: "ask-narro", op: "POST /founders/{ref}/queries (createQuery)", status: null, verdict: "FAIL", code: "no_account_ref", note: "GET /me/account did not return an account_ref." });
  }

  // 4. Removed routes answer 410 with the founder's token.
  for (const path of ["/me/customers", "/me/investors", "/me/targets/customers", "/me/matches/investors"]) {
    await step({ area: "removed", op: `GET ${path}`, run: () => as("GET", path), ok: [410], note: (r) => `410 as it should be: ${codeOf(r) || "no code"}` });
  }
}

// ---------- output --------------------------------------------------------------------------------------

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
// The report is public: ids from this run are shortened.
const cell = (s: string) => s.replace(/\b(fdr|coh|acc|req|whk|rnd|evt|doc|opp)_[a-z2-7]{20,}/g, "$1_…").replace(/\|/g, "\\|").replace(/\s+/g, " ");

function print(): void {
  console.log("");
  console.log(`${"VERDICT".padEnd(10)}${"STATUS".padEnd(8)}${"OPERATION".padEnd(62)}CODE / NOTE`);
  for (const r of rows) console.log(`${r.verdict.padEnd(10)}${String(r.status ?? "-").padEnd(8)}${clip(r.op, 61).padEnd(62)}${clip([r.code, r.note].filter(Boolean).join(": "), 90)}`);
  console.log(`\n${count()}  (${rows.length} checks)\nReport: ${REPORT}`);
}

function count(): string {
  const counts: Record<string, number> = {};
  for (const r of rows) counts[r.verdict] = (counts[r.verdict] ?? 0) + 1;
  return Object.entries(counts).map(([k, v]) => `${k} ${v}`).join(", ");
}

const FINDINGS_START = "<!-- findings:start (hand-written; check-endpoints keeps this block) -->";
const FINDINGS_END = "<!-- findings:end -->";

function writeReport(): void {
  const old = existsSync(REPORT) ? readFileSync(REPORT, "utf8") : "";
  const a = old.indexOf(FINDINGS_START);
  const b = old.indexOf(FINDINGS_END);
  const findings = a >= 0 && b > a ? old.slice(a + FINDINGS_START.length, b).trim() : "## Findings\n\nAdd findings here.";
  const lines: string[] = ["# Partner API v2 endpoint report", ""];
  lines.push(`Tables generated by \`npm run check\` (scripts/check-endpoints.ts) on ${new Date().toISOString()} against \`${BASE}\` with a sandbox (narro_pk_test_) key. Re-run it with your own test key to regenerate them.`, "");
  lines.push(`**${rows.length} checks:** ${count()}.`, "");
  lines.push(FINDINGS_START, "", findings, "", FINDINGS_END, "");
  lines.push("## Results by area", "");
  lines.push("Verdicts: **PASS** answered as documented. **EXPECTED** a refusal the contract describes (for example `round_not_ready`, or a step skipped on purpose). **FAIL** anything else.", "");
  for (const area of [...new Set(rows.map((r) => r.area))]) {
    lines.push(`### ${area}`, "", "| Verdict | Check | Status | Code | Notes |", "| --- | --- | --- | --- | --- |");
    for (const r of rows.filter((x) => x.area === area)) lines.push(`| ${r.verdict} | \`${cell(r.op)}\` | ${r.status ?? "-"} | ${cell(r.code || "-")} | ${cell(clip(r.note, 240)) || "-"} |`);
    lines.push("");
  }
  mkdirSync(dirname(REPORT), { recursive: true });
  writeFileSync(REPORT, lines.join("\n"));
}

main()
  .catch((error) => {
    rows.push({ area: "run", op: "check-endpoints", status: null, verdict: "FAIL", code: "script_error", note: scrub(String((error as Error)?.message ?? error), KEY) });
  })
  .finally(() => {
    print();
    writeReport();
    if (rows.some((r) => r.verdict === "FAIL")) process.exitCode = 1;
  });
