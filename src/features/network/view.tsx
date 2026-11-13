"use client";

import { NetworkCanvas } from "@/features/network/canvas";
import {
  QUERY_LABEL,
  buildPicture,
  place,
  visibleFor,
  type GraphNode,
  type QueryAnswer,
  type QueryName,
} from "@/features/network/model";
import { postFeature } from "@/features/feature-frame";
import { useEffect, useMemo, useState } from "react";

const LENSES: (QueryName | "all")[] = ["all", "meet-first", "introducers", "rooms", "gaps", "changes", "raise-pathway", "path"];

export function NetworkView({ company, person }: { company: string; founderName?: string; person: string }) {
  const [answers, setAnswers] = useState<QueryAnswer[]>([]);
  const [lens, setLens] = useState<QueryName | "all">("all");
  const [amount, setAmount] = useState("500000");
  const [selected, setSelected] = useState<string | null>(null);
  const [placed, setPlaced] = useState<GraphNode[]>([]);
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const [size, setSize] = useState({ width: 1100, height: 640 });

  const picture = useMemo(() => buildPicture(answers, company, Number(amount) || undefined), [answers, company, amount]);
  const layout = useMemo(() => {
    const visible = visibleFor(picture, lens);
    const moved = new Map(placed.map((node) => [node.id, node]));
    return {
      nodes: place(visible.nodes, size.width, size.height).map((node) => {
        const drag = moved.get(node.id);
        return drag ? { ...node, x: drag.x, y: drag.y } : node;
      }),
      edges: visible.edges,
    };
  }, [picture, lens, size.width, size.height, placed]);

  useEffect(() => {
    const host = document.querySelector(".net-stage");
    if (!host) return;
    const box = host.getBoundingClientRect();
    setSize({ width: box.width || 1100, height: box.height || 640 });
  }, [answers, lens]);

  useEffect(() => {
    setPlaced([]);
  }, [picture, lens, size.width, size.height]);

  async function run(queries: QueryName[], extra: Record<string, unknown> = {}) {
    setPending(queries.join(","));
    setError("");
    try {
      const data = await postFeature("/api/network", "compose", { queries, limit: 8, amount, ...extra });
      const bundle = data as { answers?: QueryAnswer[] };
      const incoming = bundle.answers ?? [];
      setAnswers((current) => {
        const next = new Map(current.map((item) => [item.query, item]));
        for (const item of incoming) next.set(item.query, item);
        return [...next.values()];
      });
      const failed = incoming.filter((item) => !item.ok);
      if (failed.length === incoming.length && failed[0]) setError(failed[0].message || "The network did not load.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The network did not load.");
    } finally {
      setPending("");
    }
  }

  useEffect(() => {
    void run(["meet-first", "introducers", "rooms", "gaps", "changes"]);
  }, [company]);

  const selectedNode = layout.nodes.find((node) => node.id === selected) ?? picture.nodes.find((node) => node.id === selected);
  const failures = answers.filter((item) => !item.ok);
  const targetRaise = Number(amount);
  const raiseReady = picture.covered > 0 && Number.isFinite(targetRaise) && targetRaise > 0;

  function move(id: string, x: number, y: number) {
    setPlaced((current) => {
      const base = current.length ? current : layout.nodes;
      return base.map((node) => (node.id === id ? { ...node, x, y } : node));
    });
  }

  return (
    <>
      <p className="kicker">Network</p>
      <h1>How {person} reaches people</h1>
      <p className="lede">
        {company} sits on the left. Warm routes are solid, cold routes are dashed, and gaps are the places with no route yet. Select someone to trace the path Narro would walk.
      </p>
      <div className="net-toolbar">
        {LENSES.map((item) => (
          <button key={item} type="button" className="net-lens" data-active={lens === item} onClick={() => setLens(item)}>
            {item === "all" ? "Whole picture" : QUERY_LABEL[item]}
          </button>
        ))}
        <label className="net-amount">
          Raise
          <input value={amount} inputMode="numeric" onChange={(event) => setAmount(event.target.value.replace(/[^\d]/g, ""))} aria-label="Amount to raise" />
        </label>
        <button className="secondary" type="button" disabled={Boolean(pending)} onClick={() => void run(["raise-pathway"], { amount })}>
          {pending.includes("raise") ? "Fitting" : "Fit this raise"}
        </button>
        <button className="secondary" type="button" disabled={Boolean(pending)} onClick={() => void run(["meet-first", "introducers", "rooms", "gaps", "changes"])}>
          {pending && !pending.includes("raise") && !pending.includes("path") ? "Reading" : "Refresh"}
        </button>
      </div>
      {raiseReady ? (
        <p className="quiet">
          Cheques on this pathway add up to {picture.covered.toLocaleString()} of {targetRaise.toLocaleString()}.
          {picture.covered >= targetRaise ? " That covers the amount." : " That is still short of the amount."}
        </p>
      ) : null}
      {picture.next ? (
        <p className="quiet">
          Narro suggests {QUERY_LABEL[picture.next.query].toLowerCase()}: {picture.next.why}
          <button
            className="text-link"
            type="button"
            onClick={() => {
              setLens(picture.next?.query === "path" && !selected ? "all" : picture.next?.query ?? "all");
              if (picture.next?.query === "raise-pathway") void run(["raise-pathway"], { amount });
              else if (picture.next?.query === "path" && selected) void run(["path"], { target_id: selected });
              else if (picture.next) void run([picture.next.query]);
            }}
          >
            Ask that
          </button>
        </p>
      ) : null}
      {error ? <p className="error">{error}</p> : null}
      {failures.length && answers.some((item) => item.ok) ? (
        <p className="quiet">{failures.map((item) => `${QUERY_LABEL[item.query as QueryName] ?? item.query}: ${item.message}`).join(" ")}</p>
      ) : null}
      <NetworkCanvas
        nodes={layout.nodes}
        edges={layout.edges}
        selected={selected}
        onSelect={setSelected}
        onMove={move}
        empty={pending ? "Reading the network…" : error || "Narro did not return anyone to draw yet."}
      />
      <div className="net-legend">
        <span><i className="net-swatch" data-type="founder" /> {company}</span>
        <span><i className="net-swatch" data-type="investor" /> Warm investor</span>
        <span><i className="net-swatch" data-type="cold" /> Cold route</span>
        <span><i className="net-swatch" data-type="person" /> Person on the way</span>
        <span><i className="net-swatch" data-type="room" /> Room</span>
        <span><i className="net-swatch" data-type="gap" /> No route yet</span>
      </div>
      {selectedNode && selectedNode.type !== "founder" ? (
        <aside className="panel net-detail">
          <h2>{selectedNode.name}</h2>
          <p className="quiet">{selectedNode.type}{selectedNode.route ? `, ${selectedNode.route}` : ""}{selectedNode.rank != null ? `, rank ${selectedNode.rank}` : ""}</p>
          {selectedNode.reason ? <p>{selectedNode.reason}</p> : null}
          {selectedNode.detail ? <p>{selectedNode.detail}</p> : null}
          {selectedNode.change ? <p>Changed: {selectedNode.change}</p> : null}
          {selectedNode.amount != null ? <p>Cheque {selectedNode.amount.toLocaleString()}</p> : null}
          <div className="actions">
            {selectedNode.type === "investor" || selectedNode.type === "angel" || selectedNode.type === "organization" || selectedNode.type === "person" ? (
              <button
                className="primary"
                type="button"
                disabled={Boolean(pending)}
                onClick={() => {
                  setLens("path");
                  void run(["path"], { target_id: selectedNode.id });
                }}
              >
                Trace the path
              </button>
            ) : null}
            {selectedNode.type === "investor" || selectedNode.type === "angel" ? (
              <button
                className="secondary"
                type="button"
                disabled={Boolean(pending)}
                onClick={() => {
                  setLens("introducers");
                  void run(["introducers"], { target_id: selectedNode.id });
                }}
              >
                Who can introduce them
              </button>
            ) : null}
            <button className="text-link" type="button" onClick={() => setSelected(null)}>Close</button>
          </div>
        </aside>
      ) : null}
      {picture.summaries.length ? (
        <div className="record-grid">
          {picture.summaries.map((item) => (
            <section className="panel" key={item.query}>
              <h2>{QUERY_LABEL[item.query]}</h2>
              <p className="quiet">{item.status || "ready"}{item.asOf ? ` · ${item.asOf.slice(0, 16).replace("T", " ")}` : ""}</p>
              <p>{item.summary || "Narro answered without a written summary. The graph is the answer."}</p>
            </section>
          ))}
        </div>
      ) : null}
    </>
  );
}
