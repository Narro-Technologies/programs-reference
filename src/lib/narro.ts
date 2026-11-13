const DEFAULT_BASE = "https://api.thenarro.com/programs/v1";

export class NarroError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function programsBase(): string {
  return (process.env.NARRO_PROGRAMS_API_BASE || DEFAULT_BASE).replace(/\/$/, "");
}

export function programsKey(): string | null {
  const key = process.env.NARRO_PROGRAMS_KEY?.trim();
  return key ? key : null;
}

type Json = Record<string, unknown>;

async function narroFetch(path: string, init: RequestInit & { key?: string } = {}): Promise<Json> {
  const headers = new Headers(init.headers);
  const key = init.key;
  if (key) headers.set("Authorization", `Bearer ${key}`);
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(`${programsBase()}${path}`, { ...init, headers, cache: "no-store" });
  const text = await response.text();
  let body: Json = {};
  if (text) {
    try {
      body = JSON.parse(text) as Json;
    } catch {
      body = { message: text.slice(0, 400) };
    }
  }
  if (!response.ok) {
    const nested = body.error as Json | undefined;
    const code = String(nested?.code || body.code || `http_${response.status}`);
    const message = String(nested?.message || body.message || body.detail || `Narro returned ${response.status}.`);
    throw new NarroError(response.status, code, message);
  }
  return body;
}

export async function pingPrograms(): Promise<Json> {
  const key = programsKey();
  if (!key) throw new NarroError(401, "missing_key", "Add NARRO_PROGRAMS_KEY to .env.local. The key stays on this server.");
  return narroFetch("/ping", { key });
}

export async function mintFounderToken(programEmail: string, memberId: string): Promise<Json> {
  const key = programsKey();
  if (!key) throw new NarroError(401, "missing_key", "Add NARRO_PROGRAMS_KEY before switching to the live API.");
  return narroFetch("/founder-tokens", {
    method: "POST",
    key,
    headers: { "Idempotency-Key": crypto.randomUUID() },
    body: JSON.stringify({
      schema_version: "standard.v1",
      program_email: programEmail,
      member_id: memberId,
      scopes: ["portal.read", "intros.request"],
    }),
  });
}

export async function founderGet(token: string, path: string): Promise<Json> {
  return narroFetch(path, { key: token });
}

export async function founderSend(token: string, path: string, method: "POST" | "PATCH", body: Json): Promise<Json> {
  return narroFetch(path, {
    method,
    key: token,
    headers: { "Idempotency-Key": crypto.randomUUID() },
    body: JSON.stringify({ schema_version: "standard.v1", ...body }),
  });
}
