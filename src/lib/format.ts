import type { Place } from "./types";

export function placeLine(place?: Place): { primary: string; secondary: string } {
  if (!place) return { primary: "—", secondary: "" };
  return {
    primary: place.country_label || place.country_code || "—",
    secondary: [place.city, place.region_label].filter(Boolean).join(", "),
  };
}
