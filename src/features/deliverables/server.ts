/**
 * Deliverables and module creation. Copy with view.tsx and app/api/deliverables/route.ts.
 * List cohort and create module: partner key.
 * A seat's submissions and one submission: founder token.
 */
import { createModule, getCohort, getDeliverable, listCohortDeliverables, listModuleDeliverables } from "../../../narro";
import { NarroError } from "@/lib/narro";
import { live, liveToken } from "@/lib/portal";
import type { Founder } from "@/lib/types";

export async function runDeliverables(founder: Founder, action: string, input: Record<string, unknown>) {
  if (action === "cohort") return live(() => listCohortDeliverables({ limit: 25 }));
  if (action === "mine") {
    const token = await liveToken(founder);
    return live(() => listModuleDeliverables(token, { id: String(input.module_id ?? ""), limit: 25 }));
  }
  if (action === "one") {
    const token = await liveToken(founder);
    return live(() => getDeliverable(token, { id: String(input.id ?? "") }));
  }
  if (action === "module") {
    const cohort = await live(() => getCohort()) as { id?: string };
    return live(() => createModule({
      cohort_id: String(cohort.id ?? ""),
      title: String(input.title ?? "Example module"),
      summary: "Created from the reference client.",
      ordinal: Number(input.ordinal ?? 80),
      opens_at: "2026-11-13T18:00:00Z",
      due_at: "2026-12-13T18:00:00Z",
      deliverable_required: false,
    }));
  }
  throw new NarroError(400, "invalid_enum", "Choose a deliverable action.");
}
