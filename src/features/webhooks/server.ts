import {
  createWebhook, deleteWebhook, getOpportunitiesStatus, getPairsStatus, listDocuments, listOpportunities, listPairs, listPilots,
  listRounds, listStatuses, listWebhookEvents, listWebhooks, NarroError, replayWebhookEvent, triggerSandboxEvent,
} from "../../../narro";
import { withFounderToken } from "@/lib/founder-token";
import type { Seat } from "@/lib/types";
import { forgetSecret, rememberSecret, withoutSecret } from "./secrets";
import { clearMark, FEED_LABELS, stored, type Feed } from "./store";

const text = (value: unknown): string => (typeof value === "string" ? value.trim() : "");
const cursorOf = (input: Record<string, unknown>) => (text(input.cursor) ? { cursor: text(input.cursor) } : {});
const count = (page: unknown): number => {
  const data = (page as { data?: unknown } | null)?.data;
  return Array.isArray(data) ? data.length : 0;
};

/** The handler's refresh: read the feed again for the signed-in founder. A token is only ever used here, on the server. */
async function refreshFeed(seat: Seat, feed: Feed) {
  const summary = await withFounderToken(seat, async (token) => {
    switch (feed) {
      case "opportunities": {
        const [status, page] = await Promise.all([getOpportunitiesStatus(token), listOpportunities(token, { limit: 5 })]);
        return { status, items: count(page) };
      }
      case "pairs": {
        const [status, page] = await Promise.all([getPairsStatus(token), listPairs(token, { limit: 5 })]);
        return { status, items: count(page) };
      }
      case "pilots":
        return { items: count(await listPilots(token, { limit: 5 })) };
      case "documents":
        return { items: count(await listDocuments(token, { limit: 5 })) };
      case "rounds":
        return { items: count(await listRounds(token)) };
      case "statuses":
        return { items: count(await listStatuses(token)) };
    }
  });
  clearMark(feed);
  return { feed, label: FEED_LABELS[feed], ...summary };
}

export async function runWebhooks(seat: Seat, action: string, input: Record<string, unknown>) {
  switch (action) {
    case "list":
      return withoutSecret(await listWebhooks({ limit: 20, ...cursorOf(input) }));
    case "create": {
      const events = Array.isArray(input.events) ? input.events.map(String) : [];
      const made = (await createWebhook({ url: text(input.url), events })) as { id?: string; secret?: string };
      // The signing secret is shown once by the API. It stays on the server (secrets.ts) and never reaches the browser.
      rememberSecret(String(made.id ?? ""), String(made.secret ?? ""));
      return { ...withoutSecret(made), secret_held_by_server: Boolean(made.secret) };
    }
    case "delete":
      forgetSecret(text(input.id));
      return deleteWebhook({ id: text(input.id) });
    case "events":
      return withoutSecret(await listWebhookEvents({ limit: 20, ...cursorOf(input) }));
    case "replay":
      return replayWebhookEvent({ id: text(input.id) });
    case "trigger":
      return triggerSandboxEvent({ type: text(input.type), ...(text(input.founder_id) ? { founder_id: text(input.founder_id) } : {}) });
    case "received":
      return stored();
    case "refresh": {
      const feed = text(input.feed) as Feed;
      if (!(feed in FEED_LABELS)) throw new NarroError("unknown_feed", `Unknown feed: ${feed}.`, "Use one of the feeds the console lists.", 400, null);
      return refreshFeed(seat, feed);
    }
    default:
      throw new NarroError("unknown_action", `Unknown action: ${action}.`, "Use list, create, delete, events, replay, trigger, received or refresh.", 400, null);
  }
}
