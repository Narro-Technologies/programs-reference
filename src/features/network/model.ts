export type QueryName =
  | "meet-first"
  | "introducers"
  | "path"
  | "raise-pathway"
  | "rooms"
  | "gaps"
  | "changes";

export const PICTURE_QUERIES: QueryName[] = ["meet-first", "introducers", "rooms", "gaps", "changes"];

export const QUERY_LABEL: Record<QueryName, string> = {
  "meet-first": "Meet first",
  introducers: "Introducers",
  path: "Path",
  "raise-pathway": "Raise",
  rooms: "Rooms",
  gaps: "Gaps",
  changes: "Changes",
};

const NEXT_QUERY: Record<string, QueryName> = {
  path: "path",
  rooms: "rooms",
  gaps: "gaps",
  changes: "changes",
  introducers: "introducers",
  meet_first: "meet-first",
  "meet-first": "meet-first",
  raise_pathway: "raise-pathway",
  "raise-pathway": "raise-pathway",
};

export type NodeType = "founder" | "investor" | "angel" | "person" | "organization" | "room" | "gap";

export type GraphNode = {
  id: string;
  name: string;
  type: NodeType;
  x: number;
  y: number;
  queries: QueryName[];
  rank?: number;
  reason?: string;
  route?: string;
  amount?: number;
  detail?: string;
  kind?: string;
  at?: string;
  change?: string;
};

export type GraphEdge = {
  id: string;
  from: string;
  to: string;
  via?: string;
  proposed?: boolean;
  missing?: boolean;
  route?: string;
  queries: QueryName[];
};

export type NetworkPicture = {
  nodes: GraphNode[];
  edges: GraphEdge[];
  summaries: { query: QueryName; status?: string; summary?: string; asOf?: string }[];
  next?: { query: QueryName; why: string };
  covered: number;
  raiseTarget?: number;
};

type RawNode = { id?: string; name?: string; type?: string };
type RawEdge = { from?: string; to?: string; via?: string; proposed?: boolean };
type RawInvestor = { id?: string; name?: string };
type RawResult = {
  amount?: number;
  at?: string;
  detail?: string;
  investor?: RawInvestor;
  kind?: string;
  name?: string;
  rank?: number;
  reason?: string;
  route?: string;
};

export type NetworkAnswer = {
  as_of?: string;
  founder_id?: string;
  status?: string;
  summary?: string;
  query?: string;
  next?: { call?: string; why?: string };
  graph?: { nodes?: RawNode[]; edges?: RawEdge[] };
  results?: RawResult[];
};

export type QueryAnswer = {
  query: string;
  ok: boolean;
  message?: string;
  data?: NetworkAnswer;
};

const TYPES = new Set<NodeType>(["founder", "investor", "angel", "person", "organization", "room", "gap"]);

function edgeCount(edges: Map<string, GraphEdge>, id: string): number {
  let count = 0;
  for (const edge of edges.values()) if (edge.from === id || edge.to === id) count += 1;
  return count;
}

function companyName(name: string, id: string): boolean {
  if (!name || name === id) return false;
  return !/^(?:n\d+|fdr_[a-z2-7]+|inv_[a-z2-7]+)$/i.test(name);
}

function asQuery(value: string): QueryName | null {
  if (value in QUERY_LABEL) return value as QueryName;
  return NEXT_QUERY[value] ?? null;
}

function nodeType(value: string | undefined, fallback: NodeType): NodeType {
  const text = (value ?? "").toLowerCase();
  if (TYPES.has(text as NodeType)) return text as NodeType;
  if (text.includes("angel")) return "angel";
  if (text.includes("room") || text.includes("event")) return "room";
  if (text.includes("gap") || text.includes("missing")) return "gap";
  if (text.includes("person")) return "person";
  if (text.includes("founder") || text.includes("company")) return "founder";
  return fallback;
}

export function buildPicture(answers: QueryAnswer[], company: string, raiseTarget?: number): NetworkPicture {
  const nodes = new Map<string, GraphNode>();
  const edges = new Map<string, GraphEdge>();
  const summaries: NetworkPicture["summaries"] = [];
  let next: NetworkPicture["next"];
  let founderId = "founder";

  function ensure(id: string, name: string, type: NodeType, query: QueryName): GraphNode {
    const existing = nodes.get(id);
    if (existing) {
      if (!existing.queries.includes(query)) existing.queries.push(query);
      if (existing.name === id && name) existing.name = name;
      return existing;
    }
    const created: GraphNode = { id, name: name || id, type, queries: [query], x: 0, y: 0 };
    nodes.set(id, created);
    return created;
  }

  function fromCompany(): string {
    const existing = [...nodes.values()].find((node) => node.type === "founder");
    if (existing) return existing.id;
    const created = ensure(founderId, company || "This company", "founder", "meet-first");
    created.type = "founder";
    created.name = company || created.name;
    return created.id;
  }

  function link(from: string, to: string, query: QueryName, extra: Partial<GraphEdge> = {}) {
    const id = `${query}:${from}>${to}`;
    const existing = edges.get(id);
    if (existing) return;
    edges.set(id, { id, from, to, queries: [query], ...extra });
  }

  for (const answer of answers) {
    const query = asQuery(answer.query);
    if (!query || !answer.ok || !answer.data) continue;
    const data = answer.data;
    if (data.founder_id) founderId = data.founder_id;
    summaries.push({ query, status: data.status, summary: data.summary, asOf: data.as_of });
    if (!next && data.next?.call && data.next.why) {
      const suggested = NEXT_QUERY[data.next.call];
      if (suggested) next = { query: suggested, why: data.next.why };
    }
    for (const node of data.graph?.nodes ?? []) {
      if (!node.id) continue;
      ensure(node.id, node.name || node.id, nodeType(node.type, "organization"), query);
    }
    for (const edge of data.graph?.edges ?? []) {
      if (!edge.from || !edge.to) continue;
      ensure(edge.from, edge.from, edge.from === founderId ? "founder" : "organization", query);
      ensure(edge.to, edge.to, "organization", query);
      link(edge.from, edge.to, query, { via: edge.via, proposed: edge.proposed === true });
    }
    const results = [...(data.results ?? [])].sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99));
    const linked = (id: string) => [...edges.values()].some((edge) => edge.from === id || edge.to === id);
    results.forEach((result, index) => {
      const investorId = result.investor?.id;
      if (investorId) {
        const known = [...nodes.values()].find((node) => node.name.toLowerCase() === (result.investor?.name || "").toLowerCase());
        const node = known ?? ensure(investorId, result.investor?.name || investorId, nodeType(result.kind, "investor"), query);
        if (!node.queries.includes(query)) node.queries.push(query);
        if (result.rank != null) node.rank = result.rank;
        if (result.reason) node.reason = result.reason;
        if (result.route) node.route = result.route;
        if (result.amount != null) node.amount = result.amount;
        if (result.detail) node.detail = result.detail;
        if (result.kind) node.kind = result.kind;
        if (result.at) node.at = result.at;
        if (query === "changes" && result.detail) node.change = result.detail;
        if (query !== "gaps" && !linked(node.id)) {
          link(fromCompany(), node.id, query, {
            route: result.route,
            proposed: result.route === "cold",
          });
        }
      } else if (query === "rooms" && result.name) {
        const known = [...nodes.values()].find((node) => node.name.toLowerCase() === result.name?.toLowerCase());
        const id = known?.id ?? `room:${result.name}`;
        const node = known ?? ensure(id, result.name, "room", query);
        if (!node.queries.includes(query)) node.queries.push(query);
        if (result.detail) node.detail = result.detail;
        if (result.reason) node.reason = result.reason;
        if (!linked(node.id)) link(fromCompany(), node.id, query);
      } else if (query === "gaps" && (result.name || result.kind)) {
        const label = result.name || result.kind || "Gap";
        const id = `gap:${label}`;
        const node = ensure(id, label, "gap", query);
        if (result.detail) node.detail = result.detail;
        if (result.reason) node.reason = result.reason;
        if (result.kind) node.kind = result.kind;
        if (!linked(id)) link(fromCompany(), id, query, { missing: true });
      } else if (query === "path" && result.name && !(data.graph?.edges?.length)) {
        const id = `step:${index}:${result.name}`;
        ensure(id, result.name, nodeType(result.kind, "person"), query);
      }
    });
    if (query === "path" && !(data.graph?.edges?.length)) {
      const steps = results.map((result, index) => result.investor?.id || (result.name ? `step:${index}:${result.name}` : "")).filter(Boolean);
      let previous = fromCompany();
      for (const step of steps) {
        link(previous, step, query);
        previous = step;
      }
    }
  }

  const named = [...nodes.values()];
  const founders = named.filter((node) => node.type === "founder");
  const primary = founders.sort((a, b) => edgeCount(edges, b.id) - edgeCount(edges, a.id))[0]
    ?? ensure(founderId, company || "This company", "founder", "meet-first");
  primary.type = "founder";
  if (!companyName(primary.name, primary.id)) primary.name = company || primary.name;
  for (const extra of founders) {
    if (extra.id === primary.id) continue;
    for (const edge of edges.values()) {
      if (edge.from === extra.id) edge.from = primary.id;
      if (edge.to === extra.id) edge.to = primary.id;
    }
    nodes.delete(extra.id);
  }
  if (!nodes.has(primary.id)) nodes.set(primary.id, primary);

  const covered = [...nodes.values()]
    .filter((node) => node.queries.includes("raise-pathway") && node.amount)
    .reduce((sum, node) => sum + (node.amount ?? 0), 0);

  return {
    nodes: [...nodes.values()],
    edges: [...edges.values()].filter((edge) => nodes.has(edge.from) && nodes.has(edge.to)),
    summaries,
    next,
    covered,
    raiseTarget,
  };
}

export function place(nodes: GraphNode[], width: number, height: number): GraphNode[] {
  const founder = nodes.filter((node) => node.type === "founder");
  const people = nodes.filter((node) => node.type === "person");
  const investors = nodes
    .filter((node) => node.type === "investor" || node.type === "angel" || node.type === "organization")
    .sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99) || a.name.localeCompare(b.name));
  const rooms = nodes.filter((node) => node.type === "room");
  const gaps = nodes.filter((node) => node.type === "gap");
  const top = 72;
  const bottom = height - 56;
  const share = rooms.length > 0 && investors.length > 0;
  const mid = top + (bottom - top) * 0.62;

  function column(items: GraphNode[], x: number, y0: number, y1: number): GraphNode[] {
    if (!items.length) return [];
    if (items.length === 1) return [{ ...items[0], x, y: (y0 + y1) / 2 }];
    const step = (y1 - y0) / (items.length - 1);
    return items.map((node, index) => ({ ...node, x, y: y0 + step * index }));
  }

  const peoplePlaced = column(people, Math.max(280, width * 0.34), top, bottom);
  const investorsPlaced = column(investors, width * 0.52, top, share ? mid - 24 : bottom);
  const roomsPlaced = column(rooms, width * 0.52, share ? mid + 28 : top, bottom);
  const cluster = [...peoplePlaced, ...investorsPlaced, ...roomsPlaced];
  const midY = cluster.length
    ? (Math.min(...cluster.map((node) => node.y)) + Math.max(...cluster.map((node) => node.y))) / 2
    : height / 2;
  return [
    ...founder.map((node) => ({ ...node, x: 120, y: midY })),
    ...peoplePlaced,
    ...investorsPlaced,
    ...roomsPlaced,
    ...column(gaps, Math.min(width - 300, width * 0.78), top, bottom),
  ];
}

export function visibleFor(picture: NetworkPicture, lens: QueryName | "all"): { nodes: GraphNode[]; edges: GraphEdge[] } {
  if (lens === "all") return { nodes: picture.nodes, edges: picture.edges };
  const edges = picture.edges.filter((edge) => edge.queries.includes(lens));
  const ids = new Set<string>();
  for (const edge of edges) {
    ids.add(edge.from);
    ids.add(edge.to);
  }
  for (const node of picture.nodes) {
    if (node.queries.includes(lens) || node.type === "founder") ids.add(node.id);
  }
  return {
    nodes: picture.nodes.filter((node) => ids.has(node.id)),
    edges,
  };
}
