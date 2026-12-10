"use client";

import { useState } from "react";
import { FeatureFrame, postFeature, Split } from "../feature-frame";
import { asRows, LoadOnce, RecordList, recordId } from "../record-list";

type Report = (data: unknown) => void;
type Fail = (error: unknown) => void;
const call = (action: string, extra: Record<string, unknown> = {}) => postFeature("/api/modules", action, extra);

function Board({ report, fail }: { report: Report; fail: Fail }) {
  const [modules, setModules] = useState<unknown>(undefined);
  const [materials, setMaterials] = useState<unknown>(undefined);
  const [deliverables, setDeliverables] = useState<unknown>(undefined);
  const [moduleId, setModuleId] = useState("");
  const [deliverableId, setDeliverableId] = useState("");
  const [title, setTitle] = useState("Example module");
  const [pending, setPending] = useState("");

  async function go(name: string, work: () => Promise<unknown>) {
    setPending(name);
    try {
      report(await work());
    } catch (error) {
      fail(error);
    } finally {
      setPending("");
    }
  }
  const loadModules = () => go("list", async () => { const data = await call("list"); setModules(data); return data; });
  const loadCohort = () => go("cohort", async () => { const data = await call("cohort"); setDeliverables(data); return data; });
  const pick = (row: Record<string, unknown>) => {
    const id = recordId(row);
    setModuleId(id);
    setMaterials(undefined);
    void go("materials", async () => { const data = await call("materials", { id }); setMaterials(data); return data; });
  };

  return (
    <>
      <LoadOnce run={async () => { await loadModules(); await loadCohort(); }} />
      <Split
        main={
          <>
            <h2>Modules on the key&apos;s cohort</h2>
            <RecordList data={modules} selectedId={moduleId} empty="No modules yet. Create one on the right." onSelect={pick} />
            {moduleId ? (
              <>
                <h2 style={{ marginTop: 20 }}>Materials of {moduleId}</h2>
                {asRows(materials).length === 0 ? <p className="quiet">No materials on this module.</p> : null}
                {asRows(materials).map((item) => (
                  <div className="pipe" key={recordId(item)}>
                    <div>
                      <strong>{String(item.title ?? recordId(item))}</strong>
                      <div className="sub">{String(item.kind ?? "")}</div>
                    </div>
                    {typeof item.signed_url === "string" ? <a href={item.signed_url} target="_blank" rel="noreferrer">Open</a> : null}
                  </div>
                ))}
              </>
            ) : null}
            <h2 style={{ marginTop: 20 }}>Submissions across the cohort</h2>
            <RecordList data={deliverables} selectedId={deliverableId} empty="No cohort submissions." onSelect={(row) => setDeliverableId(recordId(row))} />
          </>
        }
        side={
          <>
            <h2>Open or change</h2>
            <p className="quiet">{moduleId ? `Module ${moduleId} selected.` : "Select a module to see its materials."}</p>
            <div className="actions">
              <button className="secondary" type="button" disabled={Boolean(pending) || !moduleId} onClick={() => go("mine", async () => { const data = await call("mine", { module_id: moduleId }); setDeliverables(data); return data; })}>
                This seat&apos;s submissions
              </button>
              <button className="secondary" type="button" disabled={Boolean(pending) || !deliverableId} onClick={() => go("one", () => call("one", { id: deliverableId }))}>
                Open selected submission
              </button>
              <button className="secondary" type="button" disabled={Boolean(pending)} onClick={() => void loadCohort()}>All cohort submissions</button>
            </div>
            <div className="field" style={{ marginTop: 12 }}>
              <label htmlFor="module-title">New module title</label>
              <input id="module-title" value={title} onChange={(event) => setTitle(event.target.value)} />
            </div>
            <div className="actions">
              <button className="primary" type="button" disabled={Boolean(pending) || !title.trim()} onClick={() => go("create", async () => { const data = await call("create", { title, ordinal: 80 }); await loadModules(); return data; })}>
                Create module
              </button>
              <button className="secondary" type="button" disabled={Boolean(pending) || !moduleId} onClick={() => go("delete", async () => { const data = await call("delete", { id: moduleId }); setModuleId(""); setMaterials(undefined); await loadModules(); return data; })}>
                Delete selected module
              </button>
            </div>
            <p className="quiet">A taken ordinal answers 409 with the next free one: change the number and try again.</p>
          </>
        }
      />
    </>
  );
}

export function ModulesView() {
  return (
    <FeatureFrame
      kicker="Modules"
      title="Modules, materials and deliverables"
      lede="The modules on the key's cohort, their materials, and the submissions founders made. Program calls use the partner key; this seat's own submissions use its founder token."
    >
      {(report, fail) => <Board report={report} fail={fail} />}
    </FeatureFrame>
  );
}
