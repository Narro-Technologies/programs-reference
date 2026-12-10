"use client";

import { FeatureFrame, Split, postFeature } from "@/features/feature-frame";
import { LoadOnce, RecordList } from "@/features/record-list";
import { useState } from "react";

export function BillingView() {
  const [charges, setCharges] = useState<unknown>(undefined);
  const [usage, setUsage] = useState<unknown>(undefined);
  const [pending, setPending] = useState("");

  return (
    <FeatureFrame
      kicker="Billing"
      title="Intro charges and cohort usage"
      lede="Both reads load with the page and can be checked again. Sandbox intro charges stay void until a live introduction is billed. Usage is the cohort total, not one seat."
      files={["src/features/billing/server.ts", "src/features/billing/view.tsx", "src/app/api/billing/route.ts"]}
      endpoints={["GET /billing/intro-charges", "GET /cohorts/current/usage"]}
    >
      {(report, fail) => {
        async function load(action: "charges" | "usage") {
          setPending(action);
          try {
            const data = await postFeature("/api/billing", action);
            if (action === "charges") setCharges(data);
            else setUsage(data);
            report(data);
          } catch (error) {
            fail(error);
          } finally {
            setPending("");
          }
        }
        return (
          <>
            <LoadOnce run={async () => { await Promise.all([load("charges"), load("usage")]); }} />
            <Split
              main={<><h2>Intro charges</h2><RecordList data={charges} empty="No intro charges yet." /></>}
              side={
                <>
                  <h2>Cohort usage</h2>
                  <RecordList data={usage} empty="No usage rows yet." />
                  <div className="actions">
                    <button className="secondary" type="button" disabled={Boolean(pending)} onClick={() => void load("charges")}>Refresh charges</button>
                    <button className="secondary" type="button" disabled={Boolean(pending)} onClick={() => void load("usage")}>Refresh usage</button>
                  </div>
                </>
              }
            />
          </>
        );
      }}
    </FeatureFrame>
  );
}
