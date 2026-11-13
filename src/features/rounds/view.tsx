"use client";

import { FeatureFrame, postFeature } from "@/features/feature-frame";
import { Split } from "@/features/feature-frame";
import { LoadOnce, RecordList, asRows, recordId, recordStatus } from "@/features/record-list";
import { useState } from "react";

const ENDED = new Set(["ended", "paused", "stopped", "filled", "closed"]);

export function RoundsView() {
  const [name, setName] = useState("Example seed");
  const [id, setId] = useState("");
  const [version, setVersion] = useState("");
  const [status, setStatus] = useState("");
  const [rows, setRows] = useState<unknown>(undefined);
  const [pending, setPending] = useState("");
  const [loaded, setLoaded] = useState(false);

  return (
    <FeatureFrame
      kicker="Rounds"
      title="Open, change, and end a round"
      lede="The list loads first. Change and end use the round you select, and end stays closed once that round is already paused, filled, or stopped. Change sends the version from the last read as If-Match."
      files={["src/features/rounds/server.ts", "src/features/rounds/view.tsx", "src/app/api/rounds/route.ts"]}
      endpoints={["GET /rounds", "POST /rounds", "PATCH /rounds/{id}", "POST /rounds/{id}/end"]}
    >
      {(report, fail) => {
        async function refresh() {
          const data = await postFeature("/api/rounds", "list");
          setRows(data);
          report(data);
          return data;
        }
        return (
          <RoundsPanel
            name={name}
            setName={setName}
            id={id}
            version={version}
            status={status}
            rows={rows}
            pending={pending}
            loaded={loaded}
            refresh={async () => {
              try {
                await refresh();
              } catch (error) {
                fail(error);
              } finally {
                setLoaded(true);
              }
            }}
            onPick={(row) => {
              setId(recordId(row));
              setVersion(String(row.version ?? row.etag ?? ""));
              setStatus(recordStatus(row).toLowerCase());
            }}
            onStart={() => {
              setPending("start");
              postFeature("/api/rounds", "start", { name, currency: "CAD", target_amount: 500000, instrument: "safe" })
                .then(async (data) => {
                  report(data);
                  const created = asRows(data)[0];
                  if (created) {
                    setId(recordId(created));
                    setVersion(String(created.version ?? created.etag ?? "1"));
                    setStatus(recordStatus(created).toLowerCase());
                  }
                  await refresh();
                })
                .catch(fail)
                .finally(() => setPending(""));
            }}
            onChange={() => {
              setPending("change");
              postFeature("/api/rounds", "change", { id, if_match: version || "1", name }).then((data) => refresh().then(() => data)).then(report).catch(fail).finally(() => setPending(""));
            }}
            onEnd={() => {
              setPending("end");
              postFeature("/api/rounds", "end", { id, reason: "paused" })
                .then(async (data) => {
                  setStatus("paused");
                  await refresh();
                  report(data);
                })
                .catch(fail)
                .finally(() => setPending(""));
            }}
          />
        );
      }}
    </FeatureFrame>
  );
}

function RoundsPanel({
  name, setName, id, version, status, rows, pending, loaded, refresh, onPick, onStart, onChange, onEnd,
}: {
  name: string;
  setName: (value: string) => void;
  id: string;
  version: string;
  status: string;
  rows: unknown;
  pending: string;
  loaded: boolean;
  refresh: () => Promise<void>;
  onPick: (row: Record<string, unknown>) => void;
  onStart: () => void;
  onChange: () => void;
  onEnd: () => void;
}) {
  const ended = ENDED.has(status);
  return (
    <Split
      main={
        <>
          <LoadOnce run={refresh} />
          <h2>Rounds</h2>
          <p className="quiet">{id ? `Selected ${id}${version ? `, version ${version}` : ""}${status ? `, ${status}` : ""}.` : "Select a round before changing or ending it."}</p>
          <RecordList data={rows} selectedId={id} empty={loaded ? "No rounds yet." : "Loading rounds…"} onSelect={onPick} />
        </>
      }
      side={
        <>
          <h2>Change the selection</h2>
          <div className="field"><label htmlFor="round-name">Name</label><input id="round-name" value={name} onChange={(event) => setName(event.target.value)} /></div>
          <div className="actions">
            <button className="primary" type="button" disabled={Boolean(pending)} onClick={onStart}>{pending === "start" ? "Starting" : "Start round"}</button>
            <button className="secondary" type="button" disabled={Boolean(pending) || !id} onClick={onChange}>Change selected</button>
            <button className="secondary" type="button" disabled={Boolean(pending) || !id || ended} onClick={onEnd}>{ended ? "Already closed" : "End as paused"}</button>
          </div>
        </>
      }
    />
  );
}
