"use client";

import { FeatureFrame, Split, postFeature } from "@/features/feature-frame";
import { LoadOnce, RecordList, recordId } from "@/features/record-list";
import { useState } from "react";

export function EventsView() {
  const [title, setTitle] = useState("Example office hours");
  const [starts, setStarts] = useState("2026-12-01T18:00:00Z");
  const [id, setId] = useState("");
  const [rid, setRid] = useState("");
  const [rows, setRows] = useState<unknown>(undefined);
  const [pending, setPending] = useState("");
  const [loaded, setLoaded] = useState(false);

  return (
    <FeatureFrame
      kicker="Events"
      title="Events and registration"
      lede="Events load for this seat first. Register stays closed until you select one, and cancel stays closed until that event has a registration id. Creating or changing an event needs the full events scope."
      files={["src/features/events/server.ts", "src/features/events/view.tsx", "src/app/api/events/route.ts"]}
      endpoints={["GET /events", "POST /events", "GET /events/{id}", "PATCH /events/{id}", "POST /events/{id}/registrations", "DELETE /events/{id}/registrations/{rid}"]}
    >
      {(report, fail) => {
        async function refresh() {
          try {
            const data = await postFeature("/api/events", "list");
            setRows(data);
            report(data);
          } catch (error) {
            fail(error);
          } finally {
            setLoaded(true);
          }
        }
        return (
          <Split
            main={
              <>
                <LoadOnce run={refresh} />
                <h2>Events</h2>
                <p className="quiet">{id ? `Selected ${id}${rid ? `, registration ${rid}` : ", not registered yet"}.` : "Select an event before registering."}</p>
                <RecordList
                  data={rows}
                  selectedId={id}
                  empty={loaded ? "No events yet." : "Loading events…"}
                  onSelect={(row) => {
                    setId(recordId(row));
                    const registration = row.registration_id ?? row.registration;
                    const nested = registration && typeof registration === "object" ? (registration as { id?: string }).id : registration;
                    setRid(typeof nested === "string" ? nested : "");
                  }}
                />
              </>
            }
            side={
              <>
                <h2>For the selected event</h2>
            <div className="field" style={{ marginTop: 12 }}><label htmlFor="title">Title</label><input id="title" value={title} onChange={(event) => setTitle(event.target.value)} /></div>
            <div className="field" style={{ marginTop: 10 }}><label htmlFor="starts">Starts at</label><input id="starts" value={starts} onChange={(event) => setStarts(event.target.value)} /></div>
            <div className="actions">
              <button className="primary" type="button" disabled={Boolean(pending)} onClick={() => {
                setPending("create");
                postFeature("/api/events", "create", { title, starts_at: starts }).then(async (data) => { report(data); await refresh(); }).catch(fail).finally(() => setPending(""));
              }}>Create event</button>
              <button className="secondary" type="button" disabled={Boolean(pending) || !id} onClick={() => {
                setPending("get");
                postFeature("/api/events", "get", { id }).then(report).catch(fail).finally(() => setPending(""));
              }}>Open selected</button>
              <button className="secondary" type="button" disabled={Boolean(pending) || !id} onClick={() => {
                setPending("change");
                postFeature("/api/events", "change", { id, title }).then(async (data) => { report(data); await refresh(); }).catch(fail).finally(() => setPending(""));
              }}>Rename selected</button>
              <button className="secondary" type="button" disabled={Boolean(pending) || !id || Boolean(rid)} onClick={() => {
                setPending("register");
                postFeature("/api/events", "register", { id }).then(async (data) => {
                  report(data);
                  const created = recordId((data ?? {}) as Record<string, unknown>);
                  if (created) setRid(created);
                  await refresh();
                }).catch(fail).finally(() => setPending(""));
              }}>{rid ? "Already registered" : "Register"}</button>
              <button className="secondary" type="button" disabled={Boolean(pending) || !id || !rid} onClick={() => {
                setPending("cancel");
                postFeature("/api/events", "cancel", { id, rid }).then(async (data) => { setRid(""); report(data); await refresh(); }).catch(fail).finally(() => setPending(""));
              }}>Cancel registration</button>
            </div>
              </>
            }
          />
        );
      }}
    </FeatureFrame>
  );
}
