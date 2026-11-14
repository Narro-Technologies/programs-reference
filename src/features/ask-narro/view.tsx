"use client";

import { postFeature } from "@/features/feature-frame";
import type { NarroAnswer } from "../../../narro";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

const ACTIVE = new Set(["queued", "working"]);
const isActive = (turn: NarroAnswer) => ACTIVE.has(turn.state);
const STATE_LABEL: Record<string, string> = { queued: "Queued", working: "Working", answered: "Answered", failed: "Failed", cancelled: "Cancelled" };
const call = (action: string, extra: Record<string, unknown> = {}) => postFeature("/api/ask-narro", action, extra) as Promise<NarroAnswer & { data?: NarroAnswer[]; next_cursor?: string | null }>;

/** Keep what an earlier answer had (the question, the thread) when the next one is a short QueryJob. */
const merge = (turns: NarroAnswer[], next: NarroAnswer) => turns.map((turn) => (turn.id === next.id ? { ...turn, ...next } : turn));

export function AskNarroView() {
  const [text, setText] = useState("How should I prepare for my first investor meetings?");
  const [threadId, setThreadId] = useState<string | null>(null);
  const [turns, setTurns] = useState<NarroAnswer[]>([]);
  const [history, setHistory] = useState<NarroAnswer[]>([]);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const box = useRef<HTMLTextAreaElement>(null);

  const loadHistory = useCallback(async () => {
    try {
      const page = await call("list");
      setHistory(Array.isArray(page.data) ? page.data : []);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "The history did not load.");
    }
  }, []);
  useEffect(() => { void loadHistory(); }, [loadHistory]);

  // Poll every question that is still queued or working, after the retry_after_seconds the API gave. Nothing is lost if this
  // tab closes: the answer is in the history the next time the page loads.
  const watching = turns.filter(isActive).map((turn) => `${turn.id}:${turn.state}:${turn.retry_after_seconds ?? 3}`).join(",");
  useEffect(() => {
    const active = turns.filter(isActive);
    if (!active.length) return;
    const wait = Math.min(...active.map((turn) => turn.retry_after_seconds ?? 3));
    const timer = setTimeout(async () => {
      try {
        const next = await Promise.all(active.map((turn) => call("get", { id: turn.id })));
        setTurns((now) => next.reduce(merge, now));
        if (next.some((turn) => !isActive(turn))) void loadHistory();
      } catch (problem) {
        setError(problem instanceof Error ? problem.message : "The answer could not be checked.");
      }
    }, wait * 1000);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [watching]);

  async function run(label: string, work: () => Promise<void>) {
    setBusy(label);
    setError("");
    setNote("");
    try {
      await work();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "The call failed.");
    } finally {
      setBusy("");
    }
  }

  const ask = () => run("ask", async () => {
    const question = text.trim();
    const answer = await call("ask", { text: question, ...(threadId ? { thread_id: threadId } : {}) });
    setThreadId(answer.thread_id ?? threadId);
    setTurns((now) => [...now, { question, ...answer }]);
    setText("");
    void loadHistory();
  });
  const update = async (action: string, turn: NarroAnswer) => {
    const next = await call(action, { id: turn.id });
    setTurns((now) => merge(now, next));
  };
  const cancel = (turn: NarroAnswer) => run(`cancel:${turn.id}`, async () => { await update("cancel", turn); void loadHistory(); });
  const retry = (turn: NarroAnswer) => run(`retry:${turn.id}`, () => update("retry", turn));
  const regenerate = (turn: NarroAnswer) => run(`regenerate:${turn.id}`, async () => {
    const answer = await call("regenerate", { id: turn.id });
    setTurns((now) => [...now, { question: turn.question, ...answer }]);
    void loadHistory();
  });
  const rate = (turn: NarroAnswer, rating: "up" | "down") => run(`rate:${turn.id}`, async () => { await call("feedback", { id: turn.id, rating }); setNote("Feedback sent."); });
  const open = (thread: string) => run("open", async () => {
    const page = await call("list", { thread_id: thread });
    setTurns((Array.isArray(page.data) ? [...page.data] : []).reverse()); // the API lists newest first; a conversation reads oldest first
    setThreadId(thread);
  });
  const fresh = () => { setTurns([]); setThreadId(null); setError(""); setNote(""); };

  return (
    <>
      <p className="kicker">Ask Narro</p>
      <h1>Ask Narro anything about the raise</h1>
      <p className="lede">
        Narro answers the signed-in seat from this founder&apos;s own company, matches and network. It is read-only: it explains and suggests, and changes nothing.
        An answer that takes longer keeps working in the background, so closing the tab never loses it.
      </p>
      <div className="columns" style={{ gridTemplateColumns: "minmax(0, 2fr) minmax(0, 1fr)" }}>
        <section className="panel">
          <h2>{threadId ? "Conversation" : "New conversation"}</h2>
          <p className="quiet">{threadId ? "The next question is a follow-up in this conversation." : "The first question starts a conversation. Follow-ups reuse its thread_id."}</p>
          {turns.map((turn) => (
            <Turn key={turn.id} turn={turn} busy={busy} onCancel={cancel} onRetry={retry} onRegenerate={regenerate} onRate={rate} onRephrase={() => box.current?.focus()} onCheck={(item) => run(`get:${item.id}`, () => update("get", item))} />
          ))}
          <div className="field">
            <label htmlFor="ask-narro-question">{turns.length ? "Follow-up" : "Question"}</label>
            <textarea id="ask-narro-question" ref={box} className="note" maxLength={500} value={text} onChange={(event) => setText(event.target.value)} />
          </div>
          <p className="quiet">Test markers (sandbox): [slow] answers after 20 seconds, so you can cancel it; [fail] fails once, so you can retry it.</p>
          <div className="actions">
            <button className="primary" type="button" disabled={Boolean(busy) || !text.trim()} onClick={() => void ask()}>{busy === "ask" ? "Asking" : turns.length ? "Ask follow-up" : "Ask Narro"}</button>
            {threadId ? <button className="secondary" type="button" disabled={Boolean(busy)} onClick={fresh}>New conversation</button> : null}
          </div>
          {error ? <p className="error" role="alert">{error}</p> : null}
          {note ? <p className="ok">{note}</p> : null}
        </section>
        <aside className="panel">
          <h2>History</h2>
          <p className="quiet">Newest first. Open one to continue it.</p>
          {history.length ? (
            <ul className="steps">
              {history.map((item) => (
                <li key={item.id}>
                  <button className="text-link" type="button" disabled={Boolean(busy) || !item.thread_id} onClick={() => item.thread_id && void open(item.thread_id)}>{item.question || item.id}</button>
                  <span className="quiet"> {STATE_LABEL[item.state] ?? item.state}</span>
                </li>
              ))}
            </ul>
          ) : <p className="quiet">No questions yet.</p>}
        </aside>
      </div>
    </>
  );
}

function Turn({ turn, busy, onCancel, onRetry, onRegenerate, onRate, onRephrase, onCheck }: {
  turn: NarroAnswer; busy: string;
  onCancel: (turn: NarroAnswer) => void; onRetry: (turn: NarroAnswer) => void; onRegenerate: (turn: NarroAnswer) => void;
  onRate: (turn: NarroAnswer, rating: "up" | "down") => void; onRephrase: () => void; onCheck: (turn: NarroAnswer) => void;
}) {
  const working = isActive(turn);
  const failure = turn.failure;
  return (
    <div style={{ borderTop: "1px solid var(--line-strong)", padding: "12px 0" }}>
      <p><strong>{turn.question}</strong></p>
      <p><span className="badge" data-fill={turn.state === "answered"}>{STATE_LABEL[turn.state] ?? turn.state}</span>{turn.regenerated_from ? <span className="quiet"> a new answer to the same question</span> : null}</p>
      {working ? <p className="quiet">Narro is {turn.state === "queued" ? "about to start" : "working on it"}. Checking again in {turn.retry_after_seconds ?? 3} seconds.</p> : null}
      {turn.answer_text ? <div style={{ whiteSpace: "pre-wrap" }}>{turn.answer_text}</div> : null}
      {turn.notice ? (
        <p className="quiet" role="note">
          <strong>{turn.notice.code}</strong>: {turn.notice.message}
          {turn.notice.missing?.length ? <> Missing: {turn.notice.missing.join(", ")}. </> : " "}
          {turn.notice.code === "company_profile_incomplete" ? <><Link href="/onboarding">Add them in Onboarding</Link>, then ask again.</> : null}
        </p>
      ) : null}
      {failure ? (
        <p className="error" role="alert">
          {failure.message} <strong>({failure.code})</strong> Next: <strong>{failure.next_step}</strong>
          {failure.next_step === "complete_profile" ? <> <Link href="/onboarding">Complete the company profile</Link>.</> : null}
          {failure.next_step === "contact_support" ? " Contact support if it persists." : null}
          {turn.retry_after_seconds && failure.next_step === "retry" ? ` You can retry in ${turn.retry_after_seconds} seconds.` : null}
        </p>
      ) : null}
      <div className="actions" style={{ marginTop: 8 }}>
        {working ? <button className="secondary" type="button" disabled={Boolean(busy)} onClick={() => onCancel(turn)}>Cancel</button> : null}
        {working ? <button className="secondary" type="button" disabled={Boolean(busy)} onClick={() => onCheck(turn)}>Check now</button> : null}
        {turn.state === "failed" || turn.state === "cancelled" ? <button className="secondary" type="button" disabled={Boolean(busy)} onClick={() => onRetry(turn)}>Retry</button> : null}
        {failure?.next_step === "rephrase" ? <button className="secondary" type="button" onClick={onRephrase}>Rephrase</button> : null}
        {turn.state === "answered" ? (
          <>
            <button className="secondary" type="button" disabled={Boolean(busy)} onClick={() => onRegenerate(turn)}>Regenerate</button>
            <button className="secondary" type="button" disabled={Boolean(busy)} onClick={() => onRate(turn, "up")}>Useful</button>
            <button className="secondary" type="button" disabled={Boolean(busy)} onClick={() => onRate(turn, "down")}>Not useful</button>
          </>
        ) : null}
      </div>
    </div>
  );
}
