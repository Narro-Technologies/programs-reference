"use client";

import { useState } from "react";

export async function postFeature(path: string, action: string, extra: Record<string, unknown> = {}) {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, ...extra }),
  });
  const body = (await response.json()) as { data?: unknown; message?: string; code?: string; hint?: string | null; request_id?: string | null };
  if (!response.ok) {
    // Show the code, what to do next, and the request id to quote: everything the API gave, nothing invented.
    const parts = [body.message || "The call failed.", body.code ? `(${body.code})` : "", body.hint ? `Next: ${body.hint}` : "", body.request_id ? `Request ${body.request_id}.` : ""];
    throw new Error(parts.filter(Boolean).join(" "));
  }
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
