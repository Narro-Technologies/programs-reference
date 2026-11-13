"use client";

import { useState } from "react";

type Answer = { id?: string; account_ref?: string; status?: string; suggestions?: string[]; results?: unknown[] };

function line(item: unknown): string {
  if (!item || typeof item !== "object") return String(item ?? "");
  const row = item as Record<string, unknown>;
  const text = row.text || row.summary || row.name || row.title || row.answer;
  return typeof text === "string" ? text : JSON.stringify(row);
}

export function AskBoard({ firstName }: { firstName: string }) {
  const [text, setText] = useState(`Which investors should ${firstName} meet first?`);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pending, setPending] = useState(false);

  async function ask() {
    setPending(true);
    setError("");
    setNotice("");
    const response = await fetch("/api/ask", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    });
    const body = (await response.json()) as { data?: Answer; message?: string };
    setPending(false);
    if (!response.ok) setError(body.message || "The question was not answered.");
    else setAnswer(body.data ?? null);
  }

  async function rate(rating: "up" | "down") {
    if (!answer?.id || !answer.account_ref) return;
    setNotice("");
    const response = await fetch("/api/ask", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: answer.id, ref: answer.account_ref, rating }),
    });
    const body = (await response.json()) as { message?: string };
    setNotice(response.ok ? "Feedback sent." : body.message || "Feedback was not saved.");
  }

  return (
    <>
      <p className="kicker">Ask</p>
      <h1>Ask about this list</h1>
      <p className="lede">The question is sent for the signed-in seat only. The token stays on the server.</p>
      <div className="field">
        <label htmlFor="question">Question</label>
        <textarea id="question" className="note" value={text} onChange={(event) => setText(event.target.value)} />
      </div>
      <div className="actions">
        <button className="primary" type="button" disabled={pending} onClick={() => void ask()}>{pending ? "Asking" : "Ask Narro"}</button>
      </div>
      {error ? <p className="error">{error}</p> : null}
      {answer ? (
        <section className="panel" style={{ marginTop: 16 }}>
          <h2>{answer.status || "Answer"}</h2>
          <ul className="steps">
            {(answer.results ?? []).map((item, index) => <li key={index}>{line(item)}</li>)}
          </ul>
          {answer.suggestions?.length ? <p className="quiet">{answer.suggestions.join(" ")}</p> : null}
          <div className="actions">
            <button className="secondary" type="button" disabled={!answer.id || !answer.account_ref} onClick={() => void rate("up")}>Useful</button>
            <button className="secondary" type="button" disabled={!answer.id || !answer.account_ref} onClick={() => void rate("down")}>Not useful</button>
          </div>
          {notice ? <p className="ok">{notice}</p> : null}
        </section>
      ) : null}
    </>
  );
}
