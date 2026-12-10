/** The screens of the demo: the design screens first, then the program screens (supported, not deprecated). */
export const NAV = [
  { href: "/profile", label: "Company profile" },
  { href: "/documents", label: "Documents" },
  { href: "/round", label: "Round" },
  { href: "/matches", label: "Matches" },
  { href: "/pilots", label: "Pilots" },
  { href: "/pipeline", label: "Pipeline" },
  { href: "/statuses", label: "Statuses" },
  { href: "/ask-narro", label: "Ask Narro" },
  { href: "/webhooks", label: "Webhooks" },
  { href: "/sandbox", label: "Sandbox" },
] as const;

/** Program administration with the partner key, and the records Narro keeps. A second row of the header. */
export const PROGRAM_NAV = [
  { href: "/roster", label: "Roster and codes" },
  { href: "/modules", label: "Modules" },
  { href: "/records", label: "Records" },
  { href: "/intake", label: "Intake" },
  { href: "/billing", label: "Billing" },
] as const;
