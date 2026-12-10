/**
 * Modules, materials and deliverables.
 * Partner key: GET /modules, POST /modules, DELETE /modules/{id}, GET /modules/{id}/materials, GET /cohorts/current/deliverables.
 * Founder token: GET /modules/{id}/deliverables (this seat's submissions) and GET /deliverables/{id}.
 */
import { createModule, deleteModule, getDeliverable, listCohortDeliverables, listModuleDeliverables, listModuleMaterials, listModules, NarroError } from "../../../narro";
import { withFounderToken } from "@/lib/founder-token";
import type { Seat } from "@/lib/types";

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
function need(input: Record<string, unknown>, name: string): string {
  const value = text(input[name]);
  if (!value) throw new NarroError("missing_argument", `${name} is required.`, `Send ${name}.`, 400, null);
  return value;
}

export async function runModules(seat: Seat, action: string, input: Record<string, unknown>) {
  switch (action) {
    case "list": return listModules({ limit: 50 });
    case "materials": return listModuleMaterials({ id: need(input, "id"), limit: 50 });
    case "cohort": return listCohortDeliverables({ limit: 25 });
    case "mine": return withFounderToken(seat, (token) => listModuleDeliverables(token, { id: need(input, "module_id"), limit: 25 }));
    case "one": return withFounderToken(seat, (token) => getDeliverable(token, { id: need(input, "id") }));
    case "create": {
      // cohort_id is optional: the key's cohort. A taken ordinal answers 409 ordinal_taken with next_free_ordinal.
      const now = Date.now();
      return createModule({
        title: need(input, "title"),
        summary: "Created from the reference demo.",
        ordinal: Number(input.ordinal ?? 80),
        opens_at: new Date(now + 24 * 3600 * 1000).toISOString(),
        due_at: new Date(now + 30 * 24 * 3600 * 1000).toISOString(),
        deliverable_required: false,
      });
    }
    case "delete": return deleteModule({ id: need(input, "id") });
    default: throw new NarroError("invalid_enum", "Choose a modules action.", "Use list, materials, cohort, mine, one, create or delete.", 400, null);
  }
}
