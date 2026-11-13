import type { Founder } from "./types";

/** Ten demo seats. Emails are local examples, not a real program roster. */
export const FOUNDERS: Founder[] = [
  { index: 1, memberId: "EX-01", email: "alex.rivera@example.test", name: "Alex Rivera", firstName: "Alex", company: "Northline", initials: "AR", raising: false, focus: "future of work and HR software" },
  { index: 2, memberId: "EX-02", email: "jordan.hale@example.test", name: "Jordan Hale", firstName: "Jordan", company: "Fieldnote", initials: "JH", raising: true, focus: "logistics software" },
  { index: 3, memberId: "EX-03", email: "riley.chen@example.test", name: "Riley Chen", firstName: "Riley", company: "Atelier Noon", initials: "RC", raising: true, focus: "beauty retail" },
  { index: 4, memberId: "EX-04", email: "morgan.ellis@example.test", name: "Morgan Ellis", firstName: "Morgan", company: "Roomrate", initials: "ME", raising: false, focus: "proptech and community space" },
  { index: 5, memberId: "EX-05", email: "casey.rahman@example.test", name: "Casey Rahman", firstName: "Casey", company: "Clinic Desk", initials: "CR", raising: true, focus: "health billing software" },
  { index: 6, memberId: "EX-06", email: "avery.cole@example.test", name: "Avery Cole", firstName: "Avery", company: "Shift Class", initials: "AC", raising: false, focus: "edtech for operators" },
  { index: 7, memberId: "EX-07", email: "quinn.adler@example.test", name: "Quinn Adler", firstName: "Quinn", company: "Night School", initials: "QA", raising: true, focus: "media and community" },
  { index: 8, memberId: "EX-08", email: "taylor.brooks@example.test", name: "Taylor Brooks", firstName: "Taylor", company: "Plain Metric", initials: "TB", raising: true, focus: "data analytics for SMB" },
  { index: 9, memberId: "EX-09", email: "reese.okonkwo@example.test", name: "Reese Okonkwo", firstName: "Reese", company: "Yardline", initials: "RO", raising: false, focus: "climate software" },
  { index: 10, memberId: "EX-10", email: "drew.alvarez@example.test", name: "Drew Alvarez", firstName: "Drew", company: "Weekday", initials: "DA", raising: true, focus: "SMB SaaS" },
];

export const COHORT_CAP = 10;

export const INCUBATOR = {
  email: "operator@example.test",
  name: "Operator",
  initials: "OP",
  role: "incubator" as const,
};

export function founderByEmail(email: string): Founder | undefined {
  const key = email.trim().toLowerCase();
  return FOUNDERS.find((founder) => founder.email === key);
}

export const TIER_LEGEND: Record<"A" | "B" | "C", { label: string; legend: string }> = {
  A: { label: "Strongest fit", legend: "Strongest fit, start here." },
  B: { label: "Good fit", legend: "Good fit, approach after the first A conversations." },
  C: { label: "Worth knowing", legend: "Worth knowing, nurture." },
};

export const STATUS_LABEL: Record<string, string> = {
  not_contacted: "Not contacted",
  intro_requested: "Intro requested",
  meeting_booked: "Meeting booked",
  in_diligence: "In diligence",
  committed: "Committed",
  passed: "Passed",
  in_conversation: "Contacted",
  won: "Won",
};

export const ASK_LABEL: Record<string, string> = {
  investment_conversation: "Investment conversation",
  advice: "Advice",
  customer_pilot: "Customer pilot",
  partnership: "Partnership",
};

