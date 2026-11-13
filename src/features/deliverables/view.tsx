"use client";

import { FeatureFrame, Split, postFeature } from "@/features/feature-frame";
import { LoadOnce, RecordList, recordId } from "@/features/record-list";
import { useState } from "react";

export function DeliverablesView() {
  const [moduleId, setModuleId] = useState("");
  const [id, setId] = useState("");
  const [title, setTitle] = useState("Example module");
  const [rows, setRows] = useState<unknown>(undefined);
  const [pending, setPending] = useState("");

  return (
    <FeatureFrame
      kicker="Deliverables"
      title="Submissions and a new module"
      lede="Cohort submissions load first, with their review status. A seat’s own list needs a module id. Opening one submission needs its id. Creating a module uses the current cohort, then the list is read again."
      files={["src/features/deliverables/server.ts", "src/features/deliverables/view.tsx", "src/app/api/deliverables/route.ts"]}
      endpoints={["GET /cohorts/current/deliverables", "GET /modules/{id}/deliverables", "GET /deliverables/{id}", "POST /modules"]}
    >
      {(report, fail) => {
        async function loadCohort() {
          setPending("cohort");
          try {
            const data = await postFeature("/api/deliverables", "cohort");
            setRows(data);
            report(data);
          } catch (error) {
            fail(error);
          } finally {
            setPending("");
          }
        }
        return (
          <Split
            main={
              <>
                <LoadOnce run={loadCohort} />
                <h2>Submissions</h2>
                <RecordList data={rows} selectedId={id} empty="No cohort submissions." onSelect={(row) => setId(recordId(row))} />
              </>
            }
            side={
              <>
                <h2>Open or add</h2>
                <p className="quiet">{id ? `Selected ${id}.` : "Select a submission before opening it."}</p>
                <div className="actions">
                  <button className="secondary" type="button" disabled={Boolean(pending) || !id} onClick={() => {
                    setPending("one");
                    postFeature("/api/deliverables", "one", { id }).then(report).catch(fail).finally(() => setPending(""));
                  }}>Open selected</button>
                </div>
                <div className="field" style={{ marginTop: 12 }}><label htmlFor="mod">Module id</label><input id="mod" value={moduleId} onChange={(event) => setModuleId(event.target.value)} placeholder="mod_…" /></div>
                <div className="actions">
                  <button className="secondary" type="button" disabled={Boolean(pending) || !moduleId} onClick={() => {
                    setPending("mine");
                    postFeature("/api/deliverables", "mine", { module_id: moduleId }).then((data) => { setRows(data); report(data); }).catch(fail).finally(() => setPending(""));
                  }}>This seat’s submissions</button>
                </div>
                <div className="field"><label htmlFor="mod-title">New module title</label><input id="mod-title" value={title} onChange={(event) => setTitle(event.target.value)} /></div>
                <div className="actions">
                  <button className="primary" type="button" disabled={Boolean(pending) || !title.trim()} onClick={() => {
                    setPending("module");
                    postFeature("/api/deliverables", "module", { title, ordinal: 80 }).then(async (data) => { report(data); await loadCohort(); }).catch(fail).finally(() => setPending(""));
                  }}>Create module</button>
                </div>
              </>
            }
          />
        );
      }}
    </FeatureFrame>
  );
}
