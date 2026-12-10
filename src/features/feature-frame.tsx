"use client";

import { useState } from "react";

type Problem = {
  message?: string; code?: string; hint?: string | null; request_id?: string | null; field?: string | null;
  missing?: unknown[]; recommended?: string[]; feature?: string | null; replaced_by?: string | null;
  send?: unknown; fix?: { method?: string; path?: string } | null; errors?: { field?: string; problem?: string; allowed?: string[] }[];
};

/** One sentence per thing the API said. The code, what is missing and the call that fixes it, what to do next, the request id to quote. */
export function describeProblem(status: number, body: Problem): string {
  const lead =
    status === 401 ? "Not signed in, or the key or founder token was refused. Sign in again from the first screen; if it keeps failing, check the partner key in the server environment."
    : status === 410 ? `This route is retired.${body.replaced_by ? ` Use ${body.replaced_by} instead.` : ""}`
    : status === 409 ? "Narro refused this in the current state: read the state, fix what it names, then try again."
    : "";
  const missing = (body.missing ?? []).map((m) => (m && typeof m === "object" ? String((m as { key?: unknown; field?: unknown }).key ?? (m as { field?: unknown }).field ?? JSON.stringify(m)) : String(m)));
  const sends = Array.isArray(body.send) ? body.send.map((x) => (x && typeof x === "object" ? Object.values(x as Record<string, unknown>).join(" ") : String(x))) : [];
  const bad = (body.errors ?? []).map((e) => `${e.field ?? "field"}: ${e.problem ?? "invalid"}${e.allowed ? ` (allowed: ${e.allowed.slice(0, 8).join(", ")})` : ""}`);
  const parts = [
    lead,
    body.message || "The call failed.",
    body.code ? `(${body.code})` : "",
    body.feature ? `Feature: ${body.feature}.` : "",
    missing.length ? `What is missing: ${missing.join(", ")}.` : "",
    sends.length ? `Send: ${sends.slice(0, 4).join("; ")}.` : "",
    body.fix?.method && body.fix.path ? `Fix with ${body.fix.method} ${body.fix.path}.` : "",
    bad.length ? `Fix: ${bad.join("; ")}.` : "",
    body.hint ? `Next: ${body.hint}` : "",
    body.request_id ? `Request ${body.request_id}.` : "",
  ];
  return parts.filter(Boolean).join(" ");
}

export async function postFeature(path: string, action: string, extra: Record<string, unknown> = {}) {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, ...extra }),
  });
  const body = (await response.json().catch(() => ({}))) as Problem & { data?: unknown };
  if (!response.ok) throw new Error(describeProblem(response.status, body));
  return body.data;
}

function redact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redact);
  if (!value || typeof value !== "object") return value;
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    out[key] = key === "token" || key === "secret" || key === "signing_secret" ? "[redacted]" : redact(item);
  }
  return out;
}

export function Split({ main, side }: { main: React.ReactNode; side: React.ReactNode }) {
  return (
    <div className="columns">
      <section className="panel">{main}</section>
      <aside className="panel">{side}</aside>
    </div>
  );
}

export function FeatureFrame({
  kicker,
  title,
  lede,
  children,
}: {
  kicker: string;
  title: string;
  lede: string;
  files?: string[];
  endpoints?: string[];
  children: (report: (data: unknown) => void, fail: (error: unknown) => void) => React.ReactNode;
}) {
  const [result, setResult] = useState<unknown>(undefined);
  const [error, setError] = useState("");

  return (
    <>
      <p className="kicker">{kicker}</p>
      <h1>{title}</h1>
      <p className="lede">{lede}</p>
      {children(
        (data) => {
          setError("");
          setResult(data);
        },
        (cause) => {
          setResult(undefined);
          setError(cause instanceof Error ? cause.message : "The call failed.");
        },
      )}
      {error ? <p className="error">{error}</p> : null}
      {result !== undefined ? (
        <details className="panel response">
          <summary>Last response</summary>
          <pre>{JSON.stringify(redact(result), null, 2)}</pre>
        </details>
      ) : null}
    </>
  );
}
