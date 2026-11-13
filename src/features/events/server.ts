/**
 * Events. Copy with view.tsx and app/api/events/route.ts.
 * List and get: founder token, events.read.
 * Create, change, register, cancel: events.full. Create and change use the partner key.
 */
import {
  cancelRegistration,
  changePartnerEvent,
  createPartnerEvent,
  getFounderEvent,
  listFounderEvents,
  registerForEvent,
} from "../../../narro";
import { NarroError } from "@/lib/narro";
import { live, liveToken } from "@/lib/portal";
import type { Founder } from "@/lib/types";

export async function runEvents(founder: Founder, action: string, input: Record<string, unknown>) {
  const token = await liveToken(founder);
  const id = String(input.id ?? "");
  if (action === "list") return live(() => listFounderEvents(token, { limit: 10 }));
  if (action === "get") return live(() => getFounderEvent(token, { id }));
  if (action === "create") {
    return live(() => createPartnerEvent({
      title: String(input.title ?? "Example session"),
      starts_at: String(input.starts_at ?? "2026-12-01T18:00:00Z"),
      ends_at: String(input.ends_at ?? "2026-12-01T19:00:00Z"),
      category: String(input.category ?? "office_hours"),
      description: "Created from the reference client.",
    }));
  }
  if (action === "change") return live(() => changePartnerEvent({ id, title: String(input.title ?? "Updated session") }));
  if (action === "register") return live(() => registerForEvent(token, { id }));
  if (action === "cancel") return live(() => cancelRegistration(token, { id, rid: String(input.rid ?? "") }));
  throw new NarroError(400, "invalid_enum", "Choose an event action.");
}
