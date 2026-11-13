import {
  investorActivity,
  investorContent,
  investorFit,
  investorInterests,
  investorPosts,
  investorSimilar,
  investorTopics,
} from "../../narro";
import { NarroError } from "./narro";
import { asRecord, withFounderToken } from "./portal";
import type { Founder } from "./types";

export type ResearchItem = { title: string; detail?: string; meta?: string };
export type ResearchPart = {
  part: string;
  ok: boolean;
  message?: string;
  items: ResearchItem[];
  raw?: unknown;
  nextCursor?: string | null;
};

const READS = ["interests", "topics", "activity", "similar", "fit"] as const;
const PAGED = new Set(["posts", "content", "topics", "activity"]);

type PartName = (typeof READS)[number] | "posts" | "content";

const PRIVATE = /^(email|phone|street|postal|postal_code|latitude|longitude|lat|lng|twitter|handle|handles|notes|password|token|secret|internal_id)$/i;

function scrub(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(scrub);
  if (!value || typeof value !== "object") return value;
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    if (PRIVATE.test(key)) continue;
    out[key] = scrub(item);
  }
  return out;
}

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function itemsOf(part: string, payload: unknown): ResearchItem[] {
  const body = asRecord(payload);
  if (part === "fit") {
    const reasons = Array.isArray(body.reasons) ? body.reasons : Array.isArray(body.why) ? body.why : [];
    const gaps = Array.isArray(body.gaps) ? body.gaps : [];
    const lines = [
      ...reasons.map((item) => line("Fits", item)),
      ...gaps.map((item) => line("Gap", item)),
    ].filter((item): item is ResearchItem => Boolean(item));
    if (lines.length) return lines;
    const summary = text(body.summary) || text(body.why);
    return summary ? [{ title: summary }] : [];
  }
  const rows = Array.isArray(body.data) ? body.data : Array.isArray(payload) ? payload : [];
  return rows.map((item) => line(part, item)).filter((item): item is ResearchItem => Boolean(item));
}

function line(kind: string, item: unknown): ResearchItem | null {
  if (typeof item === "string") return { title: item };
  const row = asRecord(item);
  if (text(row.email) || text(row.phone)) return null;
  const title = text(row.title) || text(row.name) || text(row.label) || text(row.topic) || text(row.summary);
  if (!title) return null;
  const weight = row.weight ?? row.score;
  const trend = text(row.trend);
  const basis = text(row.based_on) || text(row.basis) || text(row.reason) || text(row.detail);
  const when = text(row.at) || text(row.published_at) || text(row.date);
  const meta = [kind === "Fits" || kind === "Gap" ? kind : "", trend, weight != null ? `weight ${weight}` : "", when].filter(Boolean).join(" · ");
  return { title, detail: basis, meta: meta || undefined };
}

async function one(founder: Founder, id: string, part: PartName, cursor?: string): Promise<ResearchPart> {
  const args: Record<string, unknown> = { ref: id, limit: part === "posts" || part === "content" ? 10 : 8 };
  if (cursor && PAGED.has(part)) args.cursor = cursor;
  const call = {
    interests: investorInterests,
    topics: investorTopics,
    activity: investorActivity,
    similar: investorSimilar,
    fit: investorFit,
    posts: investorPosts,
    content: investorContent,
  }[part];
  try {
    const data = await withFounderToken(founder, (token) => call(token, args));
    const body = asRecord(data);
    return {
      part,
      ok: true,
      items: itemsOf(part, data),
      raw: scrub(data),
      nextCursor: typeof body.next_cursor === "string" ? body.next_cursor : null,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "This read failed.";
    const missing = error instanceof NarroError && (error.status === 404 || error.code === "not_found");
    const scope = error instanceof NarroError && (error.code === "scope_required" || error.status === 403);
    return {
      part,
      ok: false,
      message: missing
        ? "This call is not on the API yet."
        : scope
          ? part === "posts" || part === "content"
            ? "This key cannot read posts. A new live key includes investors.content."
            : "This key cannot read investor research. It needs investors.read."
          : message,
      items: [],
    };
  }
}

export async function readInvestorResearch(founder: Founder, id: string, part: string, cursor?: string): Promise<ResearchPart | { parts: ResearchPart[] }> {
  if (part === "reads") {
    const parts = await Promise.all(READS.map((name) => one(founder, id, name)));
    return { parts };
  }
  if (!["interests", "topics", "activity", "similar", "fit", "posts", "content"].includes(part)) {
    throw new NarroError(400, "invalid_enum", "Choose interests, topics, activity, similar, fit, posts, or content.");
  }
  return one(founder, id, part as PartName, cursor);
}
