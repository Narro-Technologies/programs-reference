"use client";

import { useEffect, useState } from "react";

type Cohort = { name?: string; status?: string; member_count?: number };
type Usage = { feature?: string; units?: number };
type Intro = { id?: string; status?: string; status_label?: string };

export function DeskCard() {
  const [cohort, setCohort] = useState<Cohort | null>(null);
  const [usage, setUsage] = useState<Usage[]>([]);
  const [intros, setIntros] = useState<Intro[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    void fetch("/api/desk").then(async (response) => {
      const body = (await response.json()) as { data?: { cohort?: Cohort; usage?: Usage[]; intros?: Intro[] }; message?: string };
      if (!response.ok) setError(body.message || "Cohort totals did not load.");
      else {
        setCohort(body.data?.cohort ?? null);
        setUsage(body.data?.usage ?? []);
        setIntros(body.data?.intros ?? []);
      }
    });
  }, []);

  return (
    <section className="panel" style={{ marginTop: 16 }}>
      <h2>{cohort?.name || "Cohort"}</h2>
      <p className="quiet">{cohort?.status || "Loading"} · {cohort?.member_count ?? "—"} members · {intros.length} intro requests on the key</p>
      {usage.length ? (
        <div className="pipeline">
          {usage.map((row) => (
            <div className="pipe" key={`${row.feature}-${row.units}`}>
              <span>{row.feature}</span>
              <strong>{row.units}</strong>
            </div>
          ))}
        </div>
      ) : <p className="quiet">No usage rows yet.</p>}
      {error ? <p className="error">{error}</p> : null}
    </section>
  );
}
