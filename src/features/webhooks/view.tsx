"use client";

import { FeatureFrame, Split, postFeature } from "@/features/feature-frame";
import { LoadOnce, RecordList, recordId } from "@/features/record-list";
import { useState } from "react";

export function WebhooksView() {
  const [url, setUrl] = useState("https://example.com/programs-reference");
  const [id, setId] = useState("");
  const [endpoints, setEndpoints] = useState<unknown>(undefined);
  const [events, setEvents] = useState<unknown>(undefined);
  const [pending, setPending] = useState("");

  return (
    <FeatureFrame
      kicker="Webhooks"
      title="Endpoints and the delivery log"
      lede="Endpoints load first. A new endpoint stays pending until it answers Narro’s challenge. Replay stays closed until you select a delivery. A signing secret in the response is redacted."
      files={["src/features/webhooks/server.ts", "src/features/webhooks/view.tsx", "src/app/api/webhooks/route.ts"]}
      endpoints={["GET /webhooks", "POST /webhooks", "GET /webhook-events", "POST /webhook-events/{id}:replay"]}
    >
      {(report, fail) => {
        async function load(action: "list" | "events") {
          setPending(action);
          try {
            const data = await postFeature("/api/webhooks", action);
            if (action === "list") setEndpoints(data);
            else setEvents(data);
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
                <LoadOnce run={() => load("list")} />
                <h2>Endpoints</h2>
                <RecordList data={endpoints} empty="No endpoints yet." />
                <h2 style={{ marginTop: 18 }}>Deliveries</h2>
                <RecordList data={events} selectedId={id} empty="Load the delivery log, then select one to replay." onSelect={(row) => setId(recordId(row))} />
              </>
            }
            side={
              <>
                <h2>Register or replay</h2>
                <div className="field"><label htmlFor="hook">Endpoint URL</label><input id="hook" value={url} onChange={(event) => setUrl(event.target.value)} /></div>
                <p className="quiet">{id ? `Selected delivery ${id}.` : "Select a delivery before replaying it."}</p>
                <div className="actions">
                  <button className="primary" type="button" disabled={Boolean(pending) || !url.startsWith("https://")} onClick={() => {
                    setPending("create");
                    postFeature("/api/webhooks", "create", { url }).then(async (data) => { report(data); await load("list"); }).catch(fail).finally(() => setPending(""));
                  }}>{url.startsWith("https://") ? "Register endpoint" : "URL must be https"}</button>
                  <button className="secondary" type="button" disabled={Boolean(pending)} onClick={() => void load("events")}>Load deliveries</button>
                  <button className="secondary" type="button" disabled={Boolean(pending) || !id} onClick={() => {
                    setPending("replay");
                    postFeature("/api/webhooks", "replay", { id }).then(report).catch(fail).finally(() => setPending(""));
                  }}>Replay selected</button>
                </div>
              </>
            }
          />
        );
      }}
    </FeatureFrame>
  );
}
