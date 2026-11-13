"use client";

import type { GraphEdge, GraphNode, NodeType } from "@/features/network/model";
import { useEffect, useRef, useState } from "react";

const FILL: Record<NodeType, string> = {
  founder: "#14202b",
  investor: "#0f6e56",
  angel: "#0f6e56",
  person: "#1d4e89",
  organization: "#1d4e89",
  room: "#5c6b78",
  gap: "#fff5f5",
};

function initials(name: string): string {
  const parts = name.split(/\s+/).filter((part) => part && part.toLowerCase() !== "synthetic");
  const letters = parts.slice(0, 2).map((part) => part[0]?.toUpperCase() ?? "");
  return letters.join("") || name.slice(0, 2).toUpperCase();
}

function radius(type: NodeType): number {
  if (type === "founder") return 34;
  if (type === "gap") return 22;
  if (type === "person") return 20;
  return 26;
}

function curve(from: GraphNode, to: GraphNode, via?: GraphNode): string {
  if (via) return `M ${from.x} ${from.y} Q ${via.x} ${via.y} ${to.x} ${to.y}`;
  const mid = (from.x + to.x) / 2;
  return `M ${from.x} ${from.y} C ${mid} ${from.y}, ${mid} ${to.y}, ${to.x} ${to.y}`;
}

export function NetworkCanvas({
  nodes,
  edges,
  selected,
  onSelect,
  onMove,
  empty,
}: {
  nodes: GraphNode[];
  edges: GraphEdge[];
  selected: string | null;
  onSelect: (id: string | null) => void;
  onMove: (id: string, x: number, y: number) => void;
  empty: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ x: 0, y: 0, k: 1 });
  const drag = useRef<{ kind: "pan" | "node"; id?: string; px: number; py: number; ox: number; oy: number } | null>(null);
  const byId = new Map(nodes.map((node) => [node.id, node]));

  useEffect(() => {
    const node = host.current;
    if (!node) return;
    function onWheel(event: WheelEvent) {
      event.preventDefault();
      const next = Math.min(2.2, Math.max(0.55, view.k * (event.deltaY > 0 ? 0.92 : 1.08)));
      setView((current) => ({ ...current, k: next }));
    }
    node.addEventListener("wheel", onWheel, { passive: false });
    return () => node.removeEventListener("wheel", onWheel);
  }, [view.k]);

  function toGraph(clientX: number, clientY: number): { x: number; y: number } {
    const rect = host.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: (clientX - rect.left - view.x) / view.k,
      y: (clientY - rect.top - view.y) / view.k,
    };
  }

  function down(event: React.PointerEvent, kind: "pan" | "node", id?: string) {
    const node = id ? byId.get(id) : undefined;
    drag.current = { kind, id, px: event.clientX, py: event.clientY, ox: node?.x ?? 0, oy: node?.y ?? 0 };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function move(event: React.PointerEvent) {
    const current = drag.current;
    if (!current) return;
    if (current.kind === "pan") {
      setView((value) => ({ ...value, x: value.x + event.clientX - current.px, y: value.y + event.clientY - current.py }));
      drag.current = { ...current, px: event.clientX, py: event.clientY };
      return;
    }
    if (!current.id) return;
    const start = toGraph(current.px, current.py);
    const here = toGraph(event.clientX, event.clientY);
    onMove(current.id, current.ox + here.x - start.x, current.oy + here.y - start.y);
  }

  const neighbor = new Set<string>();
  if (selected) {
    neighbor.add(selected);
    for (const edge of edges) {
      if (edge.from === selected || edge.to === selected) {
        neighbor.add(edge.from);
        neighbor.add(edge.to);
      }
    }
  }

  return (
    <div
      className="net-stage"
      ref={host}
      onPointerDown={(event) => {
        if (event.target === event.currentTarget || (event.target as Element).tagName === "svg") down(event, "pan");
      }}
      onPointerMove={(event) => {
        if (drag.current?.kind === "pan") move(event);
      }}
      onPointerUp={() => {
        drag.current = null;
      }}
    >
      {nodes.length <= 1 ? <p className="net-empty">{empty}</p> : null}
      <svg
        role="img"
        aria-label="Network graph"
        onPointerDown={(event) => {
          if (event.target === event.currentTarget) {
            onSelect(null);
            down(event, "pan");
          }
        }}
        onPointerMove={move}
        onPointerUp={() => {
          drag.current = null;
        }}
      >
        <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
          {edges.map((edge) => {
            const from = byId.get(edge.from);
            const to = byId.get(edge.to);
            if (!from || !to) return null;
            const via = edge.via ? byId.get(edge.via) : undefined;
            const dim = selected ? !neighbor.has(edge.from) || !neighbor.has(edge.to) : false;
            const warm = edge.route === "warm";
            const cold = edge.route === "cold" || edge.proposed;
            return (
              <path
                key={edge.id}
                d={curve(from, to, via)}
                fill="none"
                stroke={edge.missing ? "#c4a3ad" : warm ? "#0f6e56" : cold ? "#1d4e89" : "#8aa0a8"}
                strokeWidth={selected && !dim ? 2.5 : 1.5}
                strokeDasharray={edge.missing || cold ? "5 5" : undefined}
                opacity={dim ? 0.18 : 0.9}
              />
            );
          })}
          {nodes.map((node) => {
            const dim = selected ? !neighbor.has(node.id) : false;
            const r = radius(node.type);
            return (
              <g
                key={node.id}
                transform={`translate(${node.x} ${node.y})`}
                opacity={dim ? 0.28 : 1}
                tabIndex={0}
                role="button"
                aria-pressed={selected === node.id}
                aria-label={node.name}
                onPointerDown={(event) => {
                  event.stopPropagation();
                  onSelect(node.id);
                  down(event, "node", node.id);
                }}
                onPointerMove={move}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") onSelect(node.id);
                }}
              >
                <circle
                  r={r}
                  fill={FILL[node.type]}
                  stroke={selected === node.id ? "#14202b" : node.type === "gap" ? "#9f1239" : "#fff"}
                  strokeWidth={selected === node.id ? 3 : 2}
                />
                <text textAnchor="middle" y={4} fill={node.type === "gap" ? "#9f1239" : "#fff"} fontSize={11} fontWeight={700}>
                  {node.type === "founder" ? "You" : node.type === "gap" ? "Gap" : node.type === "room" ? "Room" : initials(node.name)}
                </text>
                <text
                  textAnchor={node.type === "founder" ? "middle" : "start"}
                  x={node.type === "founder" ? 0 : r + 10}
                  y={node.type === "founder" ? r + 18 : 4}
                  fill="#14202b"
                  fontSize={13}
                  fontWeight={650}
                >
                  {node.name.length > 28 ? `${node.name.slice(0, 26)}…` : node.name}
                </text>
                {node.change ? <circle cx={r - 4} cy={-r + 4} r={5} fill="#1d4e89" /> : null}
              </g>
            );
          })}
        </g>
      </svg>
      <div className="net-tools">
        <button type="button" className="secondary" onClick={() => setView({ x: 0, y: 0, k: 1 })}>Reset view</button>
        <span className="sub">Drag the background to move. Scroll to zoom. Drag a person to rearrange.</span>
      </div>
    </div>
  );
}
