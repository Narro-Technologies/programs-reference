import { createHmac, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";
import { founderByEmail, INCUBATOR } from "./founders";
import type { Actor, Founder } from "./types";

export type Session = {
  email: string;
  role: "incubator" | "founder";
  previewEmail?: string;
};

const COOKIE = "portal_session";

function secret(): string {
  return process.env.PORTAL_SESSION_SECRET || "local-investor-portal-dev";
}

function sign(body: string): string {
  return createHmac("sha256", secret()).update(body).digest("base64url");
}

export function encodeSession(session: Session): string {
  const body = Buffer.from(JSON.stringify(session)).toString("base64url");
  return `${body}.${sign(body)}`;
}

export function decodeSession(value: string | undefined): Session | null {
  if (!value) return null;
  const [body, mac] = value.split(".");
  if (!body || !mac) return null;
  const expected = sign(body);
  const a = Buffer.from(mac);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, "base64url").toString()) as Session;
    if (!parsed.email || (parsed.role !== "incubator" && parsed.role !== "founder")) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function readSession(): Promise<Session | null> {
  const jar = await cookies();
  return decodeSession(jar.get(COOKIE)?.value);
}

export async function writeSession(session: Session): Promise<void> {
  const jar = await cookies();
  jar.set(COOKIE, encodeSession(session), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 14,
  });
}

export async function clearSession(): Promise<void> {
  const jar = await cookies();
  jar.delete(COOKIE);
}

export function actorFrom(session: Session): Actor {
  if (session.role === "incubator") {
    return { email: INCUBATOR.email, name: INCUBATOR.name, role: "incubator", initials: INCUBATOR.initials };
  }
  const founder = founderByEmail(session.email);
  return {
    email: session.email,
    name: founder?.name ?? session.email,
    role: "founder",
    initials: founder?.initials ?? "??",
  };
}

export function activeFounder(session: Session): Founder | null {
  const email = session.role === "incubator" ? session.previewEmail ?? "" : session.email;
  return founderByEmail(email) ?? null;
}
