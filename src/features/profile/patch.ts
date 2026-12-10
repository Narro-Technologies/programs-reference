import { GROUPS, PRIOR_SOURCES, USE_OF_FUNDS, type Col, type FieldDef, type RowSet } from "./fields";

export type Row = Record<string, string>;
export type Form = { values: Record<string, string>; subs: string[]; rows: Record<string, Row[]> };

function parse(text: string, label: string): number {
  const n = Number(text.trim().replace(/,/g, ""));
  if (!Number.isFinite(n)) throw new Error(`${label}: enter a number.`);
  return n;
}

function cell(kind: Col["kind"] | FieldDef["kind"], text: string, label: string, currency: string): unknown {
  const raw = text.trim();
  if (kind === "int") {
    const n = parse(raw, label);
    if (!Number.isInteger(n)) throw new Error(`${label}: enter a whole number.`);
    return n;
  }
  if (kind === "num") return parse(raw, label);
  if (kind === "money" || kind === "smoney") {
    const n = parse(raw, label);
    if (kind === "money" && n < 0) throw new Error(`${label}: cannot be negative.`);
    // Money is { amount_minor, currency }: the amount typed is in major units, sent in minor units (cents).
    return { amount_minor: Math.round(n * 100), currency };
  }
  return raw;
}

function rowList(set: RowSet, rows: Row[], currency: string): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  rows.forEach((row, index) => {
    const item: Record<string, unknown> = {};
    for (const col of set.cols) {
      const text = (row[col.key] ?? "").trim();
      if (text) item[col.key] = cell(col.kind, text, `${set.label} ${index + 1}, ${col.label}`, currency);
    }
    if (Object.keys(item).length) out.push(item);
  });
  return out;
}

/** Only fields the person changed or filled are sent. Empty fields are never sent (every field has a minimum length of 1). */
export function buildPatch(form: Form, initial: Form, currency: string): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  const changed = (key: string) => (form.values[key] ?? "").trim() !== "" && (form.values[key] ?? "") !== (initial.values[key] ?? "");
  for (const group of GROUPS) {
    for (const field of group.fields) {
      if (changed(field.key)) patch[field.key] = cell(field.kind, form.values[field.key], field.label, currency);
    }
  }
  if (form.subs.length && form.subs.join(",") !== initial.subs.join(",")) patch.sub_categories = form.subs;

  const uof: Record<string, unknown> = {};
  for (const key of USE_OF_FUNDS) if ((form.values[`uof.${key}`] ?? "").trim()) uof[key] = cell("money", form.values[`uof.${key}`], `Use of funds, ${key}`, currency);
  if (Object.keys(uof).length) patch.use_of_funds = uof;

  const prior: Record<string, unknown> = {};
  const received = form.values["prior.received"];
  if (received === "yes" || received === "no") prior.received = received === "yes";
  if ((form.values["prior.amount"] ?? "").trim()) prior.amount = cell("money", form.values["prior.amount"], "Prior funding amount", currency);
  const sources = rowList(PRIOR_SOURCES, form.rows.sources ?? [], currency);
  if (sources.length) prior.sources = sources;
  if (Object.keys(prior).length) patch.prior_funding = prior;

  const cap: Record<string, unknown> = {};
  if ((form.values["cap.option_pool_percent"] ?? "").trim()) cap.option_pool_percent = cell("num", form.values["cap.option_pool_percent"], "Option pool (%)", currency);
  for (const group of GROUPS) {
    for (const set of group.rows ?? []) {
      const list = rowList(set, form.rows[set.key] ?? [], currency);
      if (!list.length) continue;
      if (set.key === "share_classes" || set.key === "holders") cap[set.key] = list;
      else patch[set.key] = list;
    }
  }
  if (Object.keys(cap).length) patch.cap_table = cap;
  return patch;
}
