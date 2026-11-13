"use client";

import { FeatureFrame, Split, postFeature } from "@/features/feature-frame";
import { LoadOnce, RecordList } from "@/features/record-list";
import { useState } from "react";

export function MatchesView() {
  const [rows, setRows] = useState<unknown>(undefined);
  const [pending, setPending] = useState("");
  const [loaded, setLoaded] = useState(false);

  return (
    <FeatureFrame
      kicker="Matches"
      title="Masked lists and a new match run"
      lede="Masked investors load with the page. A match run replaces that list, then the page reads it again. Status codes are the ones a seat is allowed to set, split by investor and customer."
      files={["src/features/matches/server.ts", "src/features/matches/view.tsx", "src/app/api/matches/route.ts"]}
      endpoints={["GET /me/matches/investors", "GET /me/targets/customers", "POST /matches", "GET /me/statuses"]}
    >
      {(report, fail) => {
        async function load(action: string) {
          setPending(action);
          try {
            const data = await postFeature("/api/matches", action);
            if (action === "create") {
              const again = await postFeature("/api/matches", "investors");
              setRows(again);
              report({ run: data, investors: again });
            } else {
              if (action !== "statuses") setRows(data);
              report(data);
            }
          } catch (error) {
            fail(error);
          } finally {
            setPending("");
            setLoaded(true);
          }
        }
        return (
          <Split
            main={
              <>
                <LoadOnce run={() => load("investors")} />
                <h2>Current list</h2>
                <RecordList data={rows} empty={loaded ? "No masked rows." : "Loading masked investors…"} />
              </>
            }
            side={
              <>
                <h2>Check</h2>
                <p className="quiet">Masked lists are shorter than the investor table. A new run replaces them, then this page reads investors again.</p>
                <div className="actions">
                  <button className="secondary" type="button" disabled={Boolean(pending)} onClick={() => void load("investors")}>{pending === "investors" ? "Loading" : "Masked investors"}</button>
                  <button className="secondary" type="button" disabled={Boolean(pending)} onClick={() => void load("customers")}>{pending === "customers" ? "Loading" : "Masked customers"}</button>
                  <button className="primary" type="button" disabled={Boolean(pending)} onClick={() => void load("create")}>{pending === "create" ? "Running" : "Run matches"}</button>
                  <button className="secondary" type="button" disabled={Boolean(pending)} onClick={() => void load("statuses")}>{pending === "statuses" ? "Loading" : "Status codes"}</button>
                </div>
              </>
            }
          />
        );
      }}
    </FeatureFrame>
  );
}
