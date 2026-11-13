"use client";

import { useEffect, useRef } from "react";

/** Runs once, even if the caller passes a new function each render. */
export function LoadOnce({ run }: { run: () => void | Promise<void> }) {
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void run();
  }, [run]);
  return null;
}

export function asRows(data: unknown): Record<string, unknown>[] {
  if (Array.isArray(data)) return data.filter(isRecord);
  if (!isRecord(data)) return [];
  if (Array.isArray(data.data)) return data.data.filter(isRecord);
  return [data];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object";
}

export function recordId(row: Record<string, unknown>): string {
  return String(row.id ?? row.ref ?? row.code_id ?? "");
}

export function recordStatus(row: Record<string, unknown>): string {
  const status = row.status_label ?? row.status ?? row.state ?? "";
  if (status && typeof status === "object") {
    const nested = status as Record<string, unknown>;
    return String(nested.label ?? nested.code ?? "");
  }
  return String(status);
}

export function RecordList({
  data,
  empty,
  onSelect,
  selectedId,
}: {
  data: unknown;
  empty: string;
  onSelect?: (row: Record<string, unknown>) => void;
  selectedId?: string;
}) {
  const rows = asRows(data);
  if (!rows.length) return <p className="quiet">{empty}</p>;
  return (
    <div className="pipeline" style={{ marginTop: 12 }}>
      {rows.map((row, index) => {
        const id = recordId(row) || String(index);
        const name = String(row.name ?? row.title ?? row.target_name ?? id);
        const status = recordStatus(row);
        const body = (
          <>
            <strong>{name}</strong>
            <div className="sub">{[id, status].filter(Boolean).join(" · ")}</div>
          </>
        );
        return onSelect ? (
          <button className="pipe" key={id} type="button" data-selected={selectedId === id} onClick={() => onSelect(row)}>
            {body}
          </button>
        ) : (
          <article className="pipe" key={id}>{body}</article>
        );
      })}
    </div>
  );
}
