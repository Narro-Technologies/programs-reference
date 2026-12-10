/**
 * Program intake records (POST /intake/documents keeps its own kinds and files a program intake record only; a founder's own files go
 * through POST /me/documents on the Documents screen). Auth: partner key. Scope: intake.write
 * POST /intake, POST /intake/documents, GET /intake/{id}
 */
import { getIntake, NarroError, submitIntake, submitIntakeDocument } from "../../../narro";
import { seatFounderId } from "@/lib/founder-token";
import type { Seat } from "@/lib/types";

export async function runIntake(seat: Seat, action: string, input: Record<string, unknown>) {
  if (action === "metric") {
    return submitIntake({
      founder_id: await seatFounderId(seat),
      type: "metric",
      name: String(input.name ?? "mrr"),
      value: Number(input.value ?? 12000),
      currency: String(input.currency ?? "CAD"),
      period: String(input.period ?? "2026-10"),
    });
  }
  if (action === "get") return getIntake({ id: String(input.id ?? "") });
  if (action === "document") {
    const file = input.file;
    if (!(file instanceof Blob)) throw new NarroError("missing_field", "Choose a PNG or PDF.", "Pick a file.", 400, null);
    return submitIntakeDocument({
      files: [file],
      metadata: { founder_id: await seatFounderId(seat), kind: "one_pager", title: "Example one pager", visibility: "narro_only" },
    });
  }
  throw new NarroError("invalid_enum", "Choose an intake action.", "Use metric, get or document.", 400, null);
}
