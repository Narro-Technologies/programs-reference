import type { IntroRecord } from "./types";

export const OPEN_INTRO_CAP = 5;
export const INTRO_WINDOW_CAP = 10;
export const INTRO_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

const CLOSED = new Set([
  "accepted",
  "declined",
  "rejected",
  "withdrawn",
  "expired",
  "cancelled",
  "canceled",
  "closed",
  "failed",
]);

export function introIsOpen(intro: Pick<IntroRecord, "status" | "base_status">): boolean {
  if (intro.base_status === "withdrawn") return false;
  return !CLOSED.has(intro.status.toLowerCase());
}

export function latestByTarget(intros: IntroRecord[]): Map<string, IntroRecord> {
  const sorted = [...intros].sort((a, b) => (b.updated_at || b.created_at).localeCompare(a.updated_at || a.created_at));
  const map = new Map<string, IntroRecord>();
  for (const intro of sorted) {
    if (!map.has(intro.target_ref)) map.set(intro.target_ref, intro);
  }
  return map;
}

export type IntroAccount = {
  blocked: boolean;
  title: string;
  detail: string;
};

export function introAccount(intro?: IntroRecord): IntroAccount {
  if (!intro) {
    return {
      blocked: false,
      title: "No request yet",
      detail: "A note of at least 20 characters asks Narro to make the introduction. Five can be open at once, and ten in 30 days. Accept and decline happen on the signed links Narro sends, so this page only reads the status.",
    };
  }
  if (introIsOpen(intro)) {
    return {
      blocked: true,
      title: intro.status_label || "In progress",
      detail: "This request is still open. Another request to the same person stays closed until it is accepted or declined, or you withdraw it.",
    };
  }
  const status = intro.status.toLowerCase();
  if (status === "accepted") {
    return { blocked: false, title: intro.status_label || "Accepted", detail: "The last introduction was accepted. You can request another if you need a new one." };
  }
  if (status === "declined" || status === "rejected") {
    return { blocked: false, title: intro.status_label || "Declined", detail: "The last request was declined. You can request again." };
  }
  if (intro.base_status === "withdrawn" || status === "withdrawn") {
    return { blocked: false, title: "Withdrawn", detail: "You withdrew the last request. You can send a new one." };
  }
  return { blocked: false, title: intro.status_label || "Closed", detail: "The last request is closed. You can request again." };
}

export type EngagementSummary = {
  open: number;
  openCap: number;
  window: number;
  windowCap: number;
  canRequest: boolean;
};

export function engagementSummary(intros: IntroRecord[], now = Date.now()): EngagementSummary {
  const open = intros.filter(introIsOpen).length;
  const window = intros.filter((intro) => {
    const at = Date.parse(intro.created_at);
    return Number.isFinite(at) && now - at < INTRO_WINDOW_MS;
  }).length;
  return {
    open,
    openCap: OPEN_INTRO_CAP,
    window,
    windowCap: INTRO_WINDOW_CAP,
    canRequest: open < OPEN_INTRO_CAP && window < INTRO_WINDOW_CAP,
  };
}

export function openIntroFor(intros: IntroRecord[], targetRef: string): IntroRecord | undefined {
  return intros.find((intro) => intro.target_ref === targetRef && introIsOpen(intro));
}
