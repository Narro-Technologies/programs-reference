"use client";

import { FeatureFrame, postFeature } from "@/features/feature-frame";
import { LoadOnce, RecordList } from "@/features/record-list";
import { useState } from "react";

const KINDS = [
  ["deep-dives", "Deep dives"],
  ["pitches", "Pitches"],
  ["screenings", "Screenings"],
  ["meetings", "Meetings"],
] as const;

export function RecordsView() {
  const [rows, setRows] = useState<Record<string, unknown>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});

  return (
    <FeatureFrame
      kicker="Records"
      title="Records Narro keeps"
      lede="Deep dives, pitches, screenings, and meetings load together for this seat. A missing scope shows on that list only. These are reads, so the page checks them again when you open it."
      files={["src/features/records/server.ts", "src/features/records/view.tsx", "src/app/api/records/route.ts"]}
      endpoints={["GET /deep-dives", "GET /pitches", "GET /screenings", "GET /meetings"]}
    >
      {(report, fail) => {
        async function loadAll() {
          const next: Record<string, unknown> = {};
          const problems: Record<string, string> = {};
          await Promise.all(KINDS.map(async ([action]) => {
            try {
              next[action] = await postFeature("/api/records", action);
            } catch (error) {
              problems[action] = error instanceof Error ? error.message : "This list did not load.";
            }
          }));
          setRows(next);
          setErrors(problems);
          if (Object.keys(problems).length === KINDS.length) fail(new Error(Object.values(problems)[0]));
          else report(next);
        }
        return (
          <>
            <LoadOnce run={loadAll} />
            <div className="record-grid">
              {KINDS.map(([action, label]) => (
                <section className="panel" key={action}>
                  <h2>{label}</h2>
                  {errors[action] ? <p className="error">{errors[action]}</p> : <RecordList data={rows[action]} empty="Nothing in this list." />}
                </section>
              ))}
            </div>
          </>
        );
      }}
    </FeatureFrame>
  );
}
