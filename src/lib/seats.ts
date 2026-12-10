import type { Seat } from "./types";

/** Three fictional founders (sandbox data). Emails use example.test and company names are samples. */
export const SEATS: Seat[] = [
  { email: "alex.rivera@example.test", name: "Alex Rivera", company: "Northline (sample)", initials: "AR", focus: "workforce software" },
  { email: "jordan.hale@example.test", name: "Jordan Hale", company: "Fieldnote (sample)", initials: "JH", focus: "logistics software" },
  { email: "casey.rahman@example.test", name: "Casey Rahman", company: "Clinic Desk (sample)", initials: "CR", focus: "clinic billing software" },
];

export function seatByEmail(email: string): Seat | undefined {
  const key = email.trim().toLowerCase();
  return SEATS.find((seat) => seat.email === key);
}
