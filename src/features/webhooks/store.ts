// What the receiver stores and what the console shows. No Node imports: the view uses the labels, the server uses the store.
// The store lives in memory (globalThis, so dev reloads keep it) and is bounded. A real receiver would use a database with a unique event id.

export type Feed = "opportunities" | "pairs" | "pilots" | "documents" | "rounds" | "statuses";

/** The event types this demo offers (WebhookEndpointInput.events in the OpenAPI, minus the removed, deprecated and closed ones). The list can grow: tolerate unknown types. At most 20 per endpoint. */
export const EVENT_TYPES = [
  "opportunity.offered", "opportunity.closing", "opportunity.reminder", "opportunity.status_changed",
  "pair.offered", "pair.reminder",
  "document.review_ready", "document.processed",
  "round.status_changed", "round.updated", "round.request_updated",
  "deliverable.status_changed", "account.provisioned", "intro.state_changed", "intro.requested", "intro.status_changed",
  "version.deprecation_notice", "founder.deleted", "founder.offboarded", "founder.email",
  "partner.suspended", "partner.killed", "key.status_changed",
  "intake.processed", "query.completed",
] as const;
// Left out of the list on purpose: matches.published and matches.updated (no longer sent), founder.matches_ready (deprecated: use
// pair.offered and opportunity.offered), and event.added, event.changed, registration.created, registration.cancelled (Events is a closed product).

const LABELS: Record<string, string> = {
  "opportunity.offered": "Opportunity offered",
  "opportunity.closing": "Opportunity closing soon",
  "opportunity.reminder": "Opportunity reminder",
  "opportunity.status_changed": "Opportunity status changed",
  "pair.offered": "Introduction pair offered",
  "pair.reminder": "Introduction pair reminder",
  "document.review_ready": "Document proposals ready for review",
  "document.processed": "Document processed",
  "round.status_changed": "Round status changed",
  "round.updated": "Round updated",
  "round.request_updated": "Round request updated",
  "founder.matches_ready": "Matches ready (deprecated)",
  "matches.published": "Matches published (no longer sent)",
  "matches.updated": "Matches updated (no longer sent)",
  "deliverable.status_changed": "Deliverable status changed",
  "account.provisioned": "Account provisioned",
  "intro.state_changed": "Introduction state changed",
  "intro.requested": "Introduction requested",
  "intro.status_changed": "Introduction status changed",
  "version.deprecation_notice": "Version deprecation notice",
  "founder.deleted": "Founder deleted",
  "founder.offboarded": "Founder offboarded",
  "founder.email": "Founder email",
  "partner.suspended": "Partner suspended",
  "partner.killed": "Partner connection ended",
  "key.status_changed": "Key status changed",
  "intake.processed": "Intake processed",
  "event.added": "Event added",
  "event.changed": "Event changed",
  "registration.created": "Registration created",
  "registration.cancelled": "Registration cancelled",
  "query.completed": "Query completed",
  "endpoint.verification": "Endpoint verification",
};

export const eventLabel = (type: string): string => LABELS[type] ?? type;

/** The handler: which feed an event means "read this again". Unknown and administrative types refresh nothing. */
export function feedFor(type: string): Feed | null {
  if (type.startsWith("opportunity.")) return type === "opportunity.status_changed" ? "statuses" : "opportunities";
  if (type.startsWith("pair.") || type === "founder.matches_ready" || type.startsWith("intro.")) return "pairs";
  if (type.startsWith("document.")) return "documents";
  if (type.startsWith("round.")) return "rounds";
  return null;
}

export const FEED_LABELS: Record<Feed, string> = {
  opportunities: "Opportunities",
  pairs: "Introduction pairs",
  pilots: "Pilots",
  documents: "Documents",
  rounds: "Rounds",
  statuses: "Statuses",
};

export type StoredEvent = {
  id: string;
  type: string;
  label: string;
  occurred_at: string | null;
  received_at: string;
  founder_ref: string | null;
  data: Record<string, unknown>;
  feed: Feed | null;
};

const MAX_EVENTS = 200;
const MAX_IDS = 2000;
const state = globalThis as unknown as { __v2Hooks?: { events: StoredEvent[]; ids: Set<string>; marks: Record<string, { count: number; last_event_id: string; at: string }> } };
const hooks = (state.__v2Hooks ??= { events: [], ids: new Set<string>(), marks: {} });

/** Facts only: the founder.email body is the founder's mail, so only its category is kept. */
function plain(data: unknown): Record<string, unknown> {
  if (!data || typeof data !== "object" || Array.isArray(data)) return {};
  const out = { ...(data as Record<string, unknown>) };
  const email = out.email as { category?: unknown } | undefined;
  if (email && typeof email === "object") out.email = { category: email.category ?? null };
  return out;
}

/** True when this event id was already seen (a retry or a replay): skip it. Bounded, oldest ids drop first. */
export function seen(id: string): boolean {
  return hooks.ids.has(id);
}

export function record(body: Record<string, unknown>): StoredEvent {
  const id = String(body.id);
  const type = String(body.type ?? "unknown");
  const feed = feedFor(type);
  const now = new Date().toISOString();
  const event: StoredEvent = {
    id,
    type,
    label: eventLabel(type),
    occurred_at: typeof body.occurred_at === "string" ? body.occurred_at : null,
    received_at: now,
    founder_ref: typeof body.founder_ref === "string" ? body.founder_ref : null,
    data: plain(body.data),
    feed,
  };
  hooks.ids.add(id);
  if (hooks.ids.size > MAX_IDS) hooks.ids.delete(hooks.ids.values().next().value as string);
  hooks.events.unshift(event);
  if (hooks.events.length > MAX_EVENTS) hooks.events.length = MAX_EVENTS;
  if (feed) {
    const mark = hooks.marks[feed] ?? { count: 0, last_event_id: id, at: now };
    hooks.marks[feed] = { count: mark.count + 1, last_event_id: id, at: now };
  }
  return event;
}

export const stored = () => ({ events: hooks.events.slice(), marks: { ...hooks.marks } });

/** A feed was read again: its pending count goes back to zero. */
export function clearMark(feed: string): void {
  delete hooks.marks[feed];
}
