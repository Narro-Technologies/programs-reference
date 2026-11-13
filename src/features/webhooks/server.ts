/**
 * Webhooks. Copy with view.tsx and app/api/webhooks/route.ts.
 * Auth: partner key. Scope: webhooks.manage
 * GET /webhooks, POST /webhooks, GET /webhook-events, POST /webhook-events/{id}:replay
 */
import { createWebhook, listWebhookEvents, listWebhooks, replayWebhookEvent } from "../../../narro";
import { NarroError } from "@/lib/narro";
import { live } from "@/lib/portal";

export async function runWebhooks(action: string, input: Record<string, unknown>) {
  if (action === "list") return live(() => listWebhooks({ limit: 25 }));
  if (action === "events") return live(() => listWebhookEvents({ limit: 25 }));
  if (action === "create") {
    return live(() => createWebhook({
      url: String(input.url ?? "https://example.com/programs-reference"),
      events: ["matches.published"],
    }));
  }
  if (action === "replay") return live(() => replayWebhookEvent({ id: String(input.id ?? "") }));
  throw new NarroError(400, "invalid_enum", "Choose a webhook action.");
}
