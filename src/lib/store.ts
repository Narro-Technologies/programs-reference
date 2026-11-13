import type { DataMode, IntroRecord, Status, StatusCode } from "./types";
import { STATUS_LABEL } from "./founders";

type Overlay = {
  status?: Status;
  note?: string;
  intros: IntroRecord[];
};

type Memory = {
  mode: DataMode;
  byFounder: Map<string, Map<string, Overlay>>;
  tokens: Map<string, { token: string; refreshAfter: number; expiresAt: number; founderId?: string }>;
};

const globalStore = globalThis as unknown as { __investorPortal?: Memory };

function memory(): Memory {
  if (!globalStore.__investorPortal) {
    globalStore.__investorPortal = {
      mode: process.env.PORTAL_DATA === "live" ? "live" : "sample",
      byFounder: new Map(),
      tokens: new Map(),
    };
  }
  return globalStore.__investorPortal;
}

export function dataMode(): DataMode {
  if (process.env.NARRO_PROGRAMS_API_KEY?.trim()) return "live";
  return memory().mode;
}

export function setDataMode(mode: DataMode): void {
  memory().mode = mode;
}

export function overlayFor(email: string, targetId: string): Overlay {
  const store = memory();
  let founderMap = store.byFounder.get(email);
  if (!founderMap) {
    founderMap = new Map();
    store.byFounder.set(email, founderMap);
  }
  let overlay = founderMap.get(targetId);
  if (!overlay) {
    overlay = { intros: [] };
    founderMap.set(targetId, overlay);
  }
  return overlay;
}

export function statusFor(email: string, targetId: string, fallback: Status): Status {
  return overlayFor(email, targetId).status ?? fallback;
}

export function setStatus(email: string, targetId: string, code: StatusCode, note?: string): Status {
  const overlay = overlayFor(email, targetId);
  overlay.status = { code, label: STATUS_LABEL[code] ?? code };
  if (note) overlay.note = note;
  return overlay.status;
}

export function introsFor(email: string): IntroRecord[] {
  const founderMap = memory().byFounder.get(email);
  if (!founderMap) return [];
  return [...founderMap.values()].flatMap((overlay) => overlay.intros);
}

export function addIntro(email: string, targetId: string, intro: IntroRecord): void {
  overlayFor(email, targetId).intros.unshift(intro);
}

export function withdrawLocalIntro(email: string, introId: string): IntroRecord | null {
  for (const overlay of memory().byFounder.get(email)?.values() ?? []) {
    const intro = overlay.intros.find((item) => item.id === introId);
    if (!intro) continue;
    intro.base_status = "withdrawn";
    intro.status = "withdrawn";
    intro.status_label = "Withdrawn";
    intro.withdrawable = false;
    intro.updated_at = new Date().toISOString();
    if (overlay.status?.code === "intro_requested") {
      overlay.status = { code: "not_contacted", label: STATUS_LABEL.not_contacted };
    }
    return intro;
  }
  return null;
}

export function cachedToken(email: string): string | null {
  const hit = memory().tokens.get(email);
  if (!hit) return null;
  const now = Date.now() + 20_000;
  if (now >= hit.refreshAfter || now >= hit.expiresAt) return null;
  return hit.token;
}

export function forgetToken(email: string): void {
  memory().tokens.delete(email);
}

export function rememberToken(email: string, token: string, refreshAfter: string, expiresAt: string, founderId?: string): void {
  const refresh = Date.parse(refreshAfter);
  const expires = Date.parse(expiresAt);
  const refreshMs = Number.isFinite(refresh) ? refresh : Date.now() + 4 * 60_000;
  const expiresMs = Number.isFinite(expires) ? expires : refreshMs;
  memory().tokens.set(email, {
    token,
    refreshAfter: Math.min(refreshMs, expiresMs),
    expiresAt: expiresMs,
    founderId: founderId || memory().tokens.get(email)?.founderId,
  });
}

export function cachedFounderId(email: string): string | null {
  const hit = memory().tokens.get(email);
  if (!hit?.founderId) return null;
  if (Date.now() > hit.expiresAt) return null;
  return hit.founderId;
}
