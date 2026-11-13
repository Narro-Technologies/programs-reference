import {
  NarroError as ApiError,
  createFounderToken,
  getAccount,
  getCohort,
  getCohortUsage,
  getIntro as apiGetIntro,
  getInvestor as apiGetInvestor,
  investorActivity as apiInvestorActivity,
  investorContent as apiInvestorContent,
  investorFit as apiInvestorFit,
  investorInterests as apiInvestorInterests,
  investorPosts as apiInvestorPosts,
  investorSimilar as apiInvestorSimilar,
  investorTopics as apiInvestorTopics,
  getMatchingStatus,
  listCustomers as apiListCustomers,
  listIntros as apiListIntros,
  listInvestors as apiListInvestors,
  listModuleMaterials,
  listModules,
  listPipeline as apiListPipeline,
  listProgramIntros,
  narroPing,
  queryFeedback,
  queryFounder,
  refreshFounderMatching,
  requestIntro as apiRequestIntro,
  submitProfile,
  updatePipelineItem,
  withdrawIntro as apiWithdrawIntro,
} from "../../narro";
import { engagementSummary, openIntroFor, OPEN_INTRO_CAP } from "./engagement";
import { ASK_LABEL, STATUS_LABEL, founderByEmail } from "./founders";
import { NarroError } from "./narro";
import { sampleCustomers, sampleInvestors } from "./sample";
import {
  addIntro,
  cachedFounderId,
  cachedToken,
  dataMode,
  forgetToken,
  introsFor,
  overlayFor,
  rememberToken,
  setDataMode,
  setStatus,
  statusFor,
  withdrawLocalIntro,
} from "./store";
import type {
  AskType,
  CustomerSummary,
  DataMode,
  Founder,
  IntroRecord,
  InvestorDetail,
  InvestorFilters,
  InvestorSummary,
  PipelineCard,
  StatusCode,
} from "./types";

function applyInvestor(email: string, investor: InvestorDetail): InvestorDetail {
  return { ...investor, status: statusFor(email, investor.id, investor.status) };
}

function applyCustomer(email: string, customer: CustomerSummary): CustomerSummary {
  return { ...customer, status: statusFor(email, customer.id, customer.status) };
}

function chequeBand(amount?: number): string {
  if (amount == null) return "";
  if (amount < 2_500_000) return "under_25k";
  if (amount <= 10_000_000) return "25k_100k";
  return "over_100k";
}

export function filterInvestors(rows: InvestorSummary[], filters: InvestorFilters): InvestorSummary[] {
  const q = filters.q?.trim().toLowerCase();
  return rows.filter((row) => {
    if (filters.type && row.investor_type?.code !== filters.type) return false;
    if (filters.tier && row.tier.code !== filters.tier) return false;
    if (filters.cheque_band && chequeBand(row.cheque_max?.amount_minor) !== filters.cheque_band) return false;
    if (filters.sectors && !row.sectors?.some((item) => item.code === filters.sectors || item.label === filters.sectors)) return false;
    if (filters.geography) {
      const geo = filters.geography.toLowerCase();
      const blob = `${row.geography?.country_label ?? ""} ${row.geography?.country_code ?? ""} ${row.geography?.city ?? ""}`.toLowerCase();
      if (!blob.includes(geo)) return false;
    }
    if (filters.status && row.status.code !== filters.status) return false;
    if (filters.warm_intro === "true" && !row.warm_intro_available) return false;
    if (filters.stages && !row.stages?.some((item) => item.code === filters.stages)) return false;
    if (filters.topic) {
      const topic = filters.topic.toLowerCase();
      const blob = [...(row.interests ?? []), ...(row.sectors?.map((item) => item.label) ?? []), row.why_matched].join(" ").toLowerCase();
      if (!blob.includes(topic)) return false;
    }
    if (q) {
      const blob = [row.name, row.firm, row.role, ...(row.sectors?.map((item) => item.label) ?? [])].join(" ").toLowerCase();
      if (!blob.includes(q)) return false;
    }
    return true;
  });
}

function asLocal(error: unknown): Error {
  if (error instanceof ApiError) {
    const wait = error.retryAfter && error.retryAfter > 0 ? ` Try again in ${Math.ceil(error.retryAfter / 60)} minutes.` : "";
    const local = new NarroError(error.status || 502, error.code, `${error.message}${wait}`);
    local.hint = error.fix; local.requestId = error.requestId; local.category = error.category;
    return local;
  }
  if (error instanceof Error) return error;
  return new NarroError(500, "internal_error", "The programs API call failed.");
}

export async function live<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    throw asLocal(error);
  }
}

export async function withFounderToken<T>(founder: Founder, run: (token: string) => Promise<T>): Promise<T> {
  try {
    return await live(async () => run(await liveToken(founder)));
  } catch (error) {
    if (error instanceof NarroError && error.status === 401) {
      forgetToken(founder.email);
      return await live(async () => run(await liveToken(founder)));
    }
    throw error;
  }
}

function sectorFor(focus: string): string {
  const text = focus.toLowerCase();
  if (text.includes("climate")) return "climate_tech";
  if (text.includes("health")) return "healthtech";
  if (text.includes("logistic")) return "logistics";
  if (text.includes("prop")) return "proptech";
  if (text.includes("beauty")) return "fashion_beauty";
  if (text.includes("media")) return "media_entertainment";
  if (text.includes("data") || text.includes("analyt")) return "data_analytics";
  if (text.includes("educat") || text.includes("creator")) return "edtech";
  if (text.includes("work") || text.includes("hr")) return "future_of_work";
  return "enterprise_software";
}

const tokenFlights = globalThis as unknown as { __founderTokenFlights?: Map<string, Promise<string>> };

export async function liveToken(founder: Founder): Promise<string> {
  const cached = cachedToken(founder.email);
  if (cached) return cached;
  if (!tokenFlights.__founderTokenFlights) tokenFlights.__founderTokenFlights = new Map();
  const flights = tokenFlights.__founderTokenFlights;
  const existing = flights.get(founder.email);
  if (existing) return existing;
  let resolveFlight: (token: string) => void = () => undefined;
  let rejectFlight: (error: unknown) => void = () => undefined;
  const flight = new Promise<string>((resolve, reject) => {
    resolveFlight = resolve;
    rejectFlight = reject;
  });
  flights.set(founder.email, flight);
  mintFounderToken(founder).then(resolveFlight, rejectFlight);
  return flight.finally(() => {
    if (flights.get(founder.email) === flight) flights.delete(founder.email);
  });
}

export type CompanyRequirementsSummary = { ready: boolean; missing: string[]; blocked: string[]; hint: string; href: string };
export type MintInfo = {
  founder_id: string; founder_state: string; missing_fields: string[]; dropped_fields: string[]; account_state: string; minted_at: string;
  /** Company profile requirements after this mint (company-profile contract; absent until it is deployed). */
  company_requirements: CompanyRequirementsSummary | null;
};
const mintInfos = globalThis as unknown as { __founderMintInfo?: Map<string, MintInfo> };

/** What the last POST /founder-tokens said about this founder: state, and the intake fields Narro still lacks. Never the token. */
function noteMint(email: string, minted: Record<string, unknown>): void {
  if (!mintInfos.__founderMintInfo) mintInfos.__founderMintInfo = new Map();
  const list = (v: unknown) => (Array.isArray(v) ? v.map(String) : []);
  mintInfos.__founderMintInfo.set(email, {
    founder_id: String(minted.founder_id ?? ""),
    founder_state: String(minted.founder_state ?? ""),
    missing_fields: list(minted.missing_fields),
    dropped_fields: list(minted.dropped_fields),
    account_state: String(asRecord(minted.account).state ?? ""),
    minted_at: new Date().toISOString(),
    company_requirements: minted.company_requirements && typeof minted.company_requirements === "object"
      ? (() => {
          const r = asRecord(minted.company_requirements);
          return { ready: r.ready === true, missing: list(r.missing), blocked: list(r.blocked), hint: String(r.hint ?? ""), href: String(r.href ?? "") };
        })()
      : null,
  });
}

export function mintInfo(email: string): MintInfo | null {
  return mintInfos.__founderMintInfo?.get(email) ?? null;
}

async function mintFounderToken(founder: Founder): Promise<string> {
  const cached = cachedToken(founder.email);
  if (cached) return cached;
  const profile = {
    display_name: founder.name,
    company_name: founder.company,
    stage: "seed",
    sector: [sectorFor(founder.focus)],
  };
  const consent = { accepted: true, text_version: "narro-program-consent-text-2026-11-01" };
  const attempts = [
    { program_email: founder.email, member_id: founder.memberId, profile, consent },
    { program_email: founder.email, profile, consent },
    { program_email: founder.email },
  ];
  let last: unknown;
  for (const body of attempts) {
    try {
      const minted = (await createFounderToken(body)) as { token?: string; refresh_after?: string; expires_at?: string };
      const token = minted.token || "";
      noteMint(founder.email, minted as Record<string, unknown>);
      if (!token) throw new NarroError(502, "empty_token", "Narro minted a founder token response without a token.");
      rememberToken(founder.email, token, minted.refresh_after || "", minted.expires_at || "", typeof (minted as { founder_id?: string }).founder_id === "string" ? (minted as { founder_id: string }).founder_id : undefined);
      return token;
    } catch (error) {
      last = error;
      if (!(error instanceof ApiError) || (error.status !== 422 && error.status !== 400)) throw asLocal(error);
    }
  }
  throw asLocal(last);
}

function labelledList(value: unknown): { code: string; label: string }[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const items = value
    .map((item) => {
      const row = asRecord(item);
      const code = typeof row.code === "string" ? row.code : "";
      const label = typeof row.label === "string" ? row.label : code;
      return code ? { code, label } : null;
    })
    .filter((item): item is { code: string; label: string } => Boolean(item));
  return items.length ? items : undefined;
}

function toInvestor(value: unknown): InvestorSummary | null {
  const row = asRecord(value);
  const id = typeof row.id === "string" ? row.id : "";
  const name = typeof row.name === "string" ? row.name : "";
  if (!id || !name) return null;
  const tierRaw = asRecord(row.tier);
  const tierCode = (typeof row.tier === "string" ? row.tier : tierRaw.code) as string;
  const code = tierCode === "A" || tierCode === "B" || tierCode === "C" ? tierCode : "C";
  const statusRaw = asRecord(row.status);
  const statusCode = (typeof row.status === "string" ? row.status : statusRaw.code) as string;
  const typeRaw = asRecord(row.investor_type);
  const place = asRecord(row.geography);
  return {
    schema_version: "standard.v1",
    id,
    name,
    firm: typeof row.firm === "string" ? row.firm : undefined,
    role: typeof row.role === "string" ? row.role : undefined,
    investor_type:
      typeof typeRaw.code === "string" && typeof typeRaw.label === "string"
        ? { code: typeRaw.code as NonNullable<InvestorSummary["investor_type"]>["code"], label: typeRaw.label }
        : undefined,
    tier: {
      code,
      label: typeof tierRaw.label === "string" ? tierRaw.label : `Tier ${code}`,
      legend: typeof tierRaw.legend === "string" ? tierRaw.legend : "",
    },
    why_matched: typeof row.why_matched === "string" ? row.why_matched : typeof row.why === "string" ? row.why : "",
    status: {
      code: (STATUS_LABEL[statusCode] ? statusCode : "not_contacted") as InvestorSummary["status"]["code"],
      label: typeof statusRaw.label === "string" ? statusRaw.label : STATUS_LABEL[statusCode] || "Not contacted",
    },
    warm_intro_available: row.warm_intro_available === true,
    cheque_range: typeof row.cheque_range === "string" ? row.cheque_range : undefined,
    stages: labelledList(row.stages),
    sectors: labelledList(row.sectors),
    geography: publicPlace({ ...place, ...asRecord(row.location) }),
    interests: stringList(row.interests ?? row.top_interests).slice(0, 5),
    last_post_at: typeof row.last_post_at === "string" ? row.last_post_at : undefined,
  };
}

function publicPlace(place: Record<string, unknown>): InvestorSummary["geography"] | undefined {
  const city = typeof place.city === "string" ? place.city : undefined;
  const countryCode = typeof place.country_code === "string" ? place.country_code : undefined;
  const country = typeof place.country_label === "string" ? place.country_label : undefined;
  const regionCode = typeof place.region_code === "string" ? place.region_code : undefined;
  const region = typeof place.region_label === "string" ? place.region_label : undefined;
  if (!city && !country && !region) return undefined;
  return { city, country_code: countryCode, country_label: country, region_code: regionCode, region_label: region };
}

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => {
    if (typeof item === "string") return item;
    const row = asRecord(item);
    return text(row.label) || text(row.name) || text(row.title) || "";
  }).filter(Boolean);
}

const BLOCKED_SITE = /calendly|cal\.com|savvycal|twitter\.com|x\.com|linkedin\.com|facebook\.com|instagram\.com|t\.co|bit\.ly|tinyurl|wa\.me|mailto:|sms:|telegram|whatsapp/i;

function peopleFacts(value: unknown, titleKey: "school" | "title"): { school: string; credential?: string; title: string; org?: string; since?: string }[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const items = value.flatMap((item) => {
    const row = asRecord(item);
    const title = text(row[titleKey]) || text(row.name) || text(row.label);
    if (!title) return [];
    return [{
      school: title,
      title,
      credential: text(row.credential) || text(row.degree),
      org: text(row.org) || text(row.organization) || text(row.firm),
      since: text(row.since) || text(row.from),
    }];
  });
  return items.length ? items : undefined;
}

function numberOrUndefined(value: unknown): number | undefined {
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) ? number : undefined;
}

function deals(value: unknown): InvestorDetail["recent_deals"] {
  if (!Array.isArray(value)) return undefined;
  const items = value.flatMap((item) => {
    const row = asRecord(item);
    const company = text(row.company) || text(row.name);
    if (!company) return [];
    const sector = asRecord(row.sector);
    const stage = asRecord(row.stage);
    return [{
      company,
      year: numberOrUndefined(row.year),
      sector: text(sector.code) && text(sector.label) ? { code: text(sector.code) as string, label: text(sector.label) as string } : undefined,
      stage: text(stage.code) && text(stage.label) ? { code: text(stage.code) as string, label: text(stage.label) as string } : undefined,
    }];
  });
  return items.length ? items : undefined;
}

function cards(value: unknown): { title: string; date?: string; url?: string }[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const items = value.flatMap((item) => {
    const row = asRecord(item);
    const title = text(row.title) || text(row.name) || text(row.headline);
    if (!title) return [];
    return [{ title, date: text(row.date) || text(row.published_at), url: publicSite(row.url) }];
  });
  return items.length ? items : undefined;
}

function events(value: unknown): { name: string; role?: string; date?: string }[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const items = value.flatMap((item) => {
    const row = asRecord(item);
    const role = text(row.role) || text(row.participation);
    if (role && /attend/i.test(role) && !/host|speak|speaker|panel/i.test(role)) return [];
    const name = text(row.name) || text(row.title);
    if (!name) return [];
    return [{ name, role, date: text(row.date) || text(row.starts_at) }];
  });
  return items.length ? items : undefined;
}

function publicSite(value: unknown): string | undefined {
  const site = text(value);
  if (!site || BLOCKED_SITE.test(site)) return undefined;
  try {
    const url = new URL(site.startsWith("http") ? site : `https://${site}`);
    if (url.protocol !== "https:" && url.protocol !== "http:") return undefined;
    return url.toString();
  } catch {
    return undefined;
  }
}

export function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

function asInvestor(value: unknown): InvestorDetail {
  const row = asRecord(value);
  return row as unknown as InvestorDetail;
}

export async function listInvestors(founder: Founder, filters: InvestorFilters): Promise<{ data: InvestorSummary[]; source: DataMode }> {
  if (dataMode() === "live") {
    const query: Record<string, unknown> = { limit: 100 };
    for (const key of ["type", "tier", "cheque_band", "sectors", "geography", "status", "stages"] as const) {
      if (filters[key]) query[key] = filters[key];
    }
    if (filters.warm_intro === "true") query.warm_intro = "true";
    if (filters.topic) query.topics = filters.topic; // the API filter is topics (plural)
    const body = await withFounderToken(founder, (token) => apiListInvestors(token, query));
    const data = (Array.isArray(body?.data) ? body.data : []).map(toInvestor).filter((row: InvestorSummary | null): row is InvestorSummary => Boolean(row));
    return { data: filterInvestors(data, { q: filters.q }), source: "live" };
  }
  return { data: filterInvestors(sampleInvestors(founder).map((row) => applyInvestor(founder.email, row)), filters), source: "sample" };
}

export async function getInvestor(founder: Founder, id: string): Promise<InvestorDetail> {
  if (dataMode() === "live") {
    const detail = asRecord(await withFounderToken(founder, (token) => apiGetInvestor(token, { ref: id })));
    const row = toInvestor(detail);
    if (!row) throw new NarroError(404, "not_found", "That investor is not on this founder’s list.");
    return {
      ...row,
      opening_line: text(detail.opening_line),
      warm_intro_label: text(detail.warm_intro_label),
      last_verified: { date: text(asRecord(detail.last_verified).date), source_label: "Narro" },
      headline: text(detail.headline),
      bio: text(detail.bio),
      education: peopleFacts(detail.education, "school"),
      roles: peopleFacts(detail.roles, "title"),
      thesis: text(detail.thesis) || text(detail.investment_thesis),
      website: publicSite(detail.website),
      regions: stringList(detail.regions).concat(stringList(detail.invest_regions)),
      typical_cheque: text(detail.typical_cheque) || text(detail.typical_cheque_size) || row.cheque_range,
      fund_size: text(detail.fund_size),
      founding_year: numberOrUndefined(detail.founding_year ?? detail.founded_year),
      investment_count: numberOrUndefined(detail.investment_count ?? detail.investments_count),
      portfolio: stringList(detail.portfolio),
      recent_deals: deals(detail.recent_deals),
      news: cards(detail.news),
      hosted_events: events(detail.events ?? detail.hosted_events),
    };
  }
  const row = sampleInvestors(founder).find((item) => item.id === id);
  if (!row) throw new NarroError(404, "not_found", "That investor is not on this founder’s list.");
  return applyInvestor(founder.email, row);
}

export async function listCustomers(founder: Founder): Promise<CustomerSummary[]> {
  if (dataMode() === "live") {
    const body = await withFounderToken(founder, (token) => apiListCustomers(token, { limit: 100 }));
    return (Array.isArray(body?.data) ? body.data : []).map(toInvestor).filter((row: InvestorSummary | null): row is InvestorSummary => Boolean(row)) as CustomerSummary[];
  }
  return sampleCustomers(founder).map((row) => applyCustomer(founder.email, row));
}

function toIntro(value: unknown): IntroRecord | null {
  const row = asRecord(value);
  const id = typeof row.id === "string" ? row.id : "";
  const targetRef = typeof row.target_ref === "string" ? row.target_ref : "";
  if (!id || !targetRef) return null;
  const target = asRecord(row.target);
  return {
    schema_version: "standard.v1",
    id,
    target_ref: targetRef,
    target_name: typeof row.target_name === "string" ? row.target_name : typeof target.name === "string" ? target.name : "",
    kind: row.kind === "path_request" ? "path_request" : "intro",
    ask_type: (typeof row.ask_type === "string" ? row.ask_type : "investment_conversation") as IntroRecord["ask_type"],
    status: typeof row.status === "string" ? row.status : "",
    status_label: typeof row.status_label === "string" ? row.status_label : typeof row.status === "string" ? row.status : "",
    base_status: row.base_status === "withdrawn" ? "withdrawn" : "requested",
    message: typeof row.message === "string" ? row.message : "",
    created_at: typeof row.created_at === "string" ? row.created_at : "",
    updated_at: typeof row.updated_at === "string" ? row.updated_at : "",
    expires_at: typeof row.expires_at === "string" ? row.expires_at : undefined,
    reason_code: typeof row.reason_code === "string" ? row.reason_code : undefined,
    withdrawable: row.withdrawable === true,
  };
}

export async function listIntros(founder: Founder): Promise<IntroRecord[]> {
  if (dataMode() === "live") {
    const body = await withFounderToken(founder, (token) => apiListIntros(token, { limit: 100 }));
    return (Array.isArray(body?.data) ? body.data : []).map(toIntro).filter((row: IntroRecord | null): row is IntroRecord => Boolean(row));
  }
  return introsFor(founder.email);
}

export async function getIntro(founder: Founder, id: string): Promise<IntroRecord> {
  if (dataMode() === "live") {
    const intro = toIntro(await withFounderToken(founder, (token) => apiGetIntro(token, { id })));
    if (!intro) throw new NarroError(404, "not_found", "That introduction is not on this founder’s list.");
    return intro;
  }
  const intro = introsFor(founder.email).find((item) => item.id === id);
  if (!intro) throw new NarroError(404, "not_found", "That introduction is not on this founder’s list.");
  return intro;
}

function assertIntroAllowed(existing: IntroRecord[], targetRef: string): void {
  const open = openIntroFor(existing, targetRef);
  if (open) {
    throw new NarroError(409, "intro_duplicate_open", `An introduction is already ${open.status_label || "open"}. Wait until it is accepted or declined, or withdraw it.`);
  }
  const summary = engagementSummary(existing);
  if (summary.open >= OPEN_INTRO_CAP) {
    throw new NarroError(422, "intro_quota_exceeded", "Five introductions are already open. Withdraw one before requesting another.");
  }
  if (summary.window >= summary.windowCap) {
    throw new NarroError(422, "intro_quota_exceeded", "Ten introductions were requested in the last 30 days.");
  }
}

export async function requestIntro(
  founder: Founder,
  input: { target_ref: string; ask_type: AskType; message: string },
): Promise<IntroRecord> {
  const message = input.message.trim();
  if (!input.target_ref || !message) {
    throw new NarroError(400, "missing_field", "Choose a person and write a short note.");
  }
  if (message.length < 20 || message.length > 1500) {
    throw new NarroError(400, "malformed_field", "The note needs between 20 and 1500 characters.");
  }
  if (dataMode() === "live") {
    const existing = await listIntros(founder);
    assertIntroAllowed(existing, input.target_ref);
    const token = await liveToken(founder);
    let intro: IntroRecord | null;
    try {
      intro = toIntro(await live(() => apiRequestIntro(token, {
        target_ref: input.target_ref,
        ask_type: input.ask_type,
        message,
      })));
    } catch (error) {
      if (error instanceof NarroError && error.code === "intro_duplicate_open") {
        throw new NarroError(409, error.code, "An introduction to this person is already open. Wait until it is accepted or declined, or withdraw it.");
      }
      throw error;
    }
    if (!intro) throw new NarroError(502, "empty_response", "Narro accepted the request without an intro id.");
    return intro;
  }
  assertIntroAllowed(introsFor(founder.email), input.target_ref);
  const investor = sampleInvestors(founder).find((item) => item.id === input.target_ref);
  const customer = sampleCustomers(founder).find((item) => item.id === input.target_ref);
  const target = investor ?? customer;
  if (!target) throw new NarroError(422, "intro_target_not_on_list", "That person is not on this list.");
  const now = new Date().toISOString();
  const intro: IntroRecord = {
    schema_version: "standard.v1",
    id: `int_${crypto.randomUUID().replace(/-/g, "").slice(0, 26).toLowerCase()}`,
    target_ref: input.target_ref,
    target_name: target.name,
    kind: target.warm_intro_available ? "intro" : "path_request",
    ask_type: input.ask_type,
    status: "requested",
    status_label: target.warm_intro_available ? "Intro requested" : "Path requested",
    base_status: "requested",
    message: message,
    created_at: now,
    updated_at: now,
    withdrawable: true,
  };
  addIntro(founder.email, input.target_ref, intro);
  setStatus(founder.email, input.target_ref, "intro_requested");
  return intro;
}

export async function withdrawIntro(founder: Founder, id: string): Promise<IntroRecord> {
  if (dataMode() === "live") {
    const token = await liveToken(founder);
    const intro = toIntro(await live(() => apiWithdrawIntro(token, { id })));
    if (!intro) throw new NarroError(404, "not_found", "That introduction is not on this founder’s list.");
    return intro;
  }
  const intro = withdrawLocalIntro(founder.email, id);
  if (!intro) throw new NarroError(404, "not_found", "That introduction is not on this founder’s list.");
  return intro;
}

function toCard(value: unknown): PipelineCard | null {
  const row = asRecord(value);
  const id = typeof row.id === "string" ? row.id : "";
  const targetRef = typeof row.target_ref === "string" ? row.target_ref : "";
  const name = typeof row.name === "string" ? row.name : "";
  if (!id || !targetRef || !name) return null;
  const status = typeof row.status === "string" ? row.status : "not_contacted";
  return {
    schema_version: "standard.v1",
    id,
    target_ref: targetRef,
    entity: row.entity === "customer" ? "customer" : "investor",
    name,
    status: (STATUS_LABEL[status] ? status : "not_contacted") as PipelineCard["status"],
    status_label: typeof row.status_label === "string" ? row.status_label : STATUS_LABEL[status] || status,
    origin: row.origin === "founder" ? "founder" : "system",
    intro_made: row.intro_made === true,
    updated_at: typeof row.updated_at === "string" ? row.updated_at : "",
    note: typeof row.note === "string" ? row.note : undefined,
  };
}

export async function listPipeline(founder: Founder): Promise<PipelineCard[]> {
  if (dataMode() === "live") {
    const body = await withFounderToken(founder, (token) => apiListPipeline(token, { limit: 100 }));
    return (Array.isArray(body?.data) ? body.data : []).map(toCard).filter((row: PipelineCard | null): row is PipelineCard => Boolean(row));
  }
  const investors = sampleInvestors(founder).map((row) => applyInvestor(founder.email, row));
  const customers = sampleCustomers(founder).map((row) => applyCustomer(founder.email, row));
  const cards: PipelineCard[] = [];
  for (const row of [...investors, ...customers]) {
    if (row.status.code === "not_contacted") continue;
    const overlay = overlayFor(founder.email, row.id);
    cards.push({
      schema_version: "standard.v1",
      id: `pip_${row.id.slice(4)}`,
      target_ref: row.id,
      entity: row.id.startsWith("tgt_") ? "customer" : "investor",
      name: row.name,
      firm: row.firm,
      tier: row.tier.code,
      status: row.status.code,
      status_label: row.status.label,
      origin: "founder",
      intro_made: false,
      updated_at: new Date().toISOString(),
      note: overlay.note,
    });
  }
  return cards;
}

export async function updatePipeline(
  founder: Founder,
  input: { target_ref: string; status: StatusCode; note?: string },
): Promise<PipelineCard> {
  if (!STATUS_LABEL[input.status]) throw new NarroError(400, "invalid_enum", "That status is not one a seat can set.");
  if (input.target_ref.startsWith("mtc_") && (input.status === "in_conversation" || input.status === "won")) {
    throw new NarroError(400, "invalid_enum", "For an investor, choose intro requested, meeting booked, in diligence, committed, or passed.");
  }
  if (input.target_ref.startsWith("tgt_") && (input.status === "meeting_booked" || input.status === "in_diligence" || input.status === "committed")) {
    throw new NarroError(400, "invalid_enum", "For a customer, choose intro requested, in conversation, won, or passed.");
  }
  if (dataMode() === "live") {
    const token = await liveToken(founder);
    const card = toCard(await live(() => updatePipelineItem(token, {
      target_ref: input.target_ref,
      status: input.status,
      ...(input.note ? { note: input.note } : {}),
    })));
    if (!card) throw new NarroError(502, "empty_response", "Narro did not return the pipeline card.");
    return card;
  }
  const known =
    sampleInvestors(founder).find((item) => item.id === input.target_ref) ??
    sampleCustomers(founder).find((item) => item.id === input.target_ref);
  if (!known) throw new NarroError(422, "intro_target_not_on_list", "That person is not on this list.");
  const status = setStatus(founder.email, input.target_ref, input.status, input.note);
  return {
    schema_version: "standard.v1",
    id: `pip_${input.target_ref.slice(4)}`,
    target_ref: input.target_ref,
    entity: input.target_ref.startsWith("tgt_") ? "customer" : "investor",
    name: known.name,
    firm: known.firm,
    tier: known.tier.code,
    status: status.code,
    status_label: status.label,
    origin: "founder",
    intro_made: false,
    updated_at: new Date().toISOString(),
    note: input.note,
  };
}

export async function connectionView(): Promise<{
  mode: DataMode;
  keyConfigured: boolean;
  baseUrl: string;
  ping: { ok: boolean; detail: string; body?: unknown } | null;
}> {
  return {
    mode: dataMode(),
    keyConfigured: Boolean(process.env.NARRO_PROGRAMS_API_KEY?.trim()),
    baseUrl: (process.env.NARRO_PROGRAMS_API_BASE_URL || "https://api.thenarro.com/programs/v1").replace(/\/$/, ""),
    ping: null,
  };
}

export async function switchMode(mode: DataMode): Promise<void> {
  if (process.env.NARRO_PROGRAMS_API_KEY?.trim()) {
    throw new NarroError(409, "live_key_set", "The programs key is set, so the portal reads Narro and does not show the sample list.");
  }
  if (mode === "live") {
    throw new NarroError(401, "missing_key", "Add NARRO_PROGRAMS_API_KEY to .env and restart.");
  }
  setDataMode(mode);
}

export async function runPing(): Promise<unknown> {
  return live(() => narroPing());
}

export async function founderRecordId(founder: Founder): Promise<string> {
  const saved = cachedFounderId(founder.email);
  if (saved) return saved;
  const token = await liveToken(founder);
  const status = asRecord(await live(() => getMatchingStatus(token)));
  const id = typeof status.founder_id === "string" ? status.founder_id : "";
  if (!id) throw new NarroError(404, "not_found", "Narro did not return this founder's id.");
  const current = cachedToken(founder.email);
  if (current) rememberToken(founder.email, current, new Date(Date.now() + 8 * 60_000).toISOString(), new Date(Date.now() + 14 * 60_000).toISOString(), id);
  return id;
}

export async function matchingStatus(founder: Founder): Promise<Record<string, unknown>> {
  if (dataMode() !== "live") throw new NarroError(409, "sample_mode", "Matching status comes from the programs API.");
  const token = await liveToken(founder);
  return asRecord(await live(() => getMatchingStatus(token)));
}

export async function refreshMatching(founder: Founder): Promise<Record<string, unknown>> {
  if (dataMode() !== "live") throw new NarroError(409, "sample_mode", "Refreshing matches uses the programs API.");
  const founderId = await founderRecordId(founder);
  return asRecord(await live(() => refreshFounderMatching({ founder_id: founderId })));
}

export async function accountStatus(founder: Founder): Promise<Record<string, unknown>> {
  if (dataMode() !== "live") throw new NarroError(409, "sample_mode", "The account link comes from the programs API.");
  const token = await liveToken(founder);
  return asRecord(await live(() => getAccount(token)));
}

export async function saveProfile(founder: Founder, input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (dataMode() !== "live") throw new NarroError(409, "sample_mode", "Saving a profile uses the programs API.");
  const token = await liveToken(founder);
  return asRecord(await live(() => submitProfile(token, {
    company_legal_name: input.company_legal_name,
    dba: input.dba || "none",
    email: founder.email,
    legal_name: input.legal_name,
    preferred_name: input.preferred_name,
    role: input.role || "ceo",
    description: input.description,
    stage: "seed",
    raising: founder.raising,
  })));
}

export async function askFounder(founder: Founder, text: string): Promise<Record<string, unknown>> {
  if (dataMode() !== "live") throw new NarroError(409, "sample_mode", "Questions go to the programs API.");
  const trimmed = text.trim();
  if (trimmed.length < 2) throw new NarroError(400, "missing_field", "Write a question.");
  const token = await liveToken(founder);
  const account = asRecord(await live(() => getAccount(token)));
  const ref = typeof account.account_ref === "string" ? account.account_ref : "";
  if (!ref) throw new NarroError(404, "not_found", "This founder has no account reference to ask against.");
  const answer = asRecord(await live(() => queryFounder(token, { ref, text: trimmed.slice(0, 500) })));
  return { ...answer, account_ref: ref };
}

export async function rateAnswer(founder: Founder, input: { ref: string; id: string; rating: "up" | "down" }): Promise<Record<string, unknown>> {
  if (dataMode() !== "live") throw new NarroError(409, "sample_mode", "Feedback goes to the programs API.");
  const token = await liveToken(founder);
  return asRecord(await live(() => queryFeedback(token, input)));
}

export async function moduleList(): Promise<Record<string, unknown>[]> {
  if (dataMode() !== "live") return [];
  const body = await live(() => listModules({ limit: 25 }));
  return Array.isArray(body?.data) ? body.data as Record<string, unknown>[] : [];
}

export async function materialList(moduleId: string): Promise<Record<string, unknown>[]> {
  if (dataMode() !== "live") return [];
  const body = await live(() => listModuleMaterials({ id: moduleId, limit: 25 }));
  return Array.isArray(body?.data) ? body.data as Record<string, unknown>[] : [];
}

export async function deskSummary(): Promise<Record<string, unknown>> {
  if (dataMode() !== "live") throw new NarroError(409, "sample_mode", "Cohort totals come from the programs API.");
  const [cohort, usage, intros] = await Promise.all([
    live(() => getCohort()),
    live(() => getCohortUsage({ limit: 25 })),
    live(() => listProgramIntros({ limit: 25 })),
  ]);
  return {
    cohort: asRecord(cohort),
    usage: Array.isArray(asRecord(usage).data) ? asRecord(usage).data : [],
    intros: Array.isArray(asRecord(intros).data) ? asRecord(intros).data : [],
  };
}

export function describeAsk(ask: string): string {
  return ASK_LABEL[ask] ?? ask;
}

export function founderOrThrow(email: string): Founder {
  const founder = founderByEmail(email);
  if (!founder) throw new NarroError(404, "founder_not_on_roster", "That email is not one of the 10 test founders.");
  return founder;
}
