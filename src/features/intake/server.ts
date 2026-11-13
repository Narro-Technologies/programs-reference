/**
 * Intake. Copy with view.tsx and app/api/intake/route.ts.
 * Auth: partner key. Scope: intake.write
 * POST /intake, POST /intake/documents, GET /intake/{id}
 */
import { getIntake, submitIntake, submitIntakeDocument } from "../../../narro";
import { NarroError } from "@/lib/narro";
import { founderRecordId, live } from "@/lib/portal";
import type { Founder } from "@/lib/types";

export async function runIntake(founder: Founder, action: string, input: Record<string, unknown>) {
  if (action === "metric") {
    const founderId = await founderRecordId(founder);
    return live(() => submitIntake({
      founder_id: founderId,
      type: "metric",
      name: String(input.name ?? "mrr"),
      value: Number(input.value ?? 12000),
      currency: String(input.currency ?? "CAD"),
      period: String(input.period ?? "2026-10"),
    }));
  }
  if (action === "get") return live(() => getIntake({ id: String(input.id ?? "") }));
  if (action === "document") {
    const founderId = await founderRecordId(founder);
    const file = input.file;
    if (!(file instanceof Blob)) throw new NarroError(400, "missing_field", "Choose a PNG or PDF.");
    return live(() => submitIntakeDocument({
      files: [file],
      metadata: { founder_id: founderId, kind: "one_pager", title: "Example one pager", visibility: "narro_only" },
    }));
  }
  throw new NarroError(400, "invalid_enum", "Choose an intake action.");
}
