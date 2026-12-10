"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { FeatureFrame, postFeature, Split } from "../feature-frame";
import { EVENT_TYPES, eventLabel, FEED_LABELS, type Feed, type StoredEvent } from "./store";

type Endpoint = { id: string; url: string; events: string[]; status: string; created_at: string; secret_held_by_server?: boolean };
type LoggedEvent = { id: string; type: string; occurred_at: string; delivery_state?: string; attempts?: number; founder_ref?: string };
type Received = { events: StoredEvent[]; marks: Record<string, { count: number; last_event_id: string; at: string }> };
type Report = (data: unknown) => void;
type Fail = (error: unknown) => void;

const API = "/api/webhooks";
const DEFAULT_EVENTS = ["opportunity.offered", "opportunity.status_changed", "pair.offered", "document.review_ready", "document.processed", "round.status_changed"];
const call = (action: string, extra: Record<string, unknown> = {}) => postFeature(API, action, extra);

function Console({ report: reportNow, fail: failNow }: { report: Report; fail: Fail }) {
  // FeatureFrame hands new functions on every render; keep the latest in refs so effects and timers stay stable.
  const reportRef = useRef(reportNow);
  const failRef = useRef(failNow);
  reportRef.current = reportNow;
  failRef.current = failNow;
  const report = useCallback<Report>((data) => reportRef.current(data), []);
  const fail = useCallback<Fail>((error) => failRef.current(error), []);
  const [url, setUrl] = useState("");
  const [picked, setPicked] = useState<string[]>(DEFAULT_EVENTS);
  const [endpoints, setEndpoints] = useState<Endpoint[]>([]);
  const [log, setLog] = useState<LoggedEvent[]>([]);
  const [received, setReceived] = useState<Received>({ events: [], marks: {} });
  const [held, setHeld] = useState(false);
  const [auto, setAuto] = useState(true);
  const [triggerType, setTriggerType] = useState("opportunity.offered");
  const [triggerFounder, setTriggerFounder] = useState("");
  const [refreshed, setRefreshed] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const refreshing = useRef(false);

  useEffect(() => {
    setUrl(`${window.location.origin}/api/webhooks/receiver`);
  }, []);

  const guard = useCallback(
    async (work: () => Promise<unknown>) => {
      setBusy(true);
      try {
        report(await work());
      } catch (cause) {
        fail(cause);
      } finally {
        setBusy(false);
      }
    },
    [report, fail],
  );

  const loadEndpoints = async () => setEndpoints(((await call("list")) as { data: Endpoint[] }).data);
  const loadLog = async () => setLog(((await call("events")) as { data: LoggedEvent[] }).data);

  // The handler: a stored event that names a feed means "read that feed again". The server reads it with the founder's token.
  const refreshFeed = useCallback(async (feed: Feed) => {
    const out = (await call("refresh", { feed })) as { label: string; items: number };
    setRefreshed((prev) => [`${out.label}: read again, ${out.items} item(s).`, ...prev].slice(0, 5));
  }, []);

  const loadReceived = useCallback(async () => {
    const next = (await call("received")) as Received;
    setReceived(next);
    return next;
  }, []);

  useEffect(() => {
    void Promise.all([loadEndpoints(), loadLog(), loadReceived()]).catch(fail);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const timer = setInterval(() => {
      if (refreshing.current) return;
      refreshing.current = true;
      void (async () => {
        try {
          const next = await loadReceived();
          if (auto) for (const feed of Object.keys(next.marks)) if (feed in FEED_LABELS) await refreshFeed(feed as Feed);
          if (auto) await loadReceived();
        } catch (cause) {
          fail(cause);
        } finally {
          refreshing.current = false;
        }
      })();
    }, 5000);
    return () => clearInterval(timer);
  }, [auto, loadReceived, refreshFeed, fail]);

  const toggle = (type: string) => setPicked((prev) => (prev.includes(type) ? prev.filter((t) => t !== type) : [...prev, type]));

  const register = () =>
    guard(async () => {
      const made = (await call("create", { url, events: picked })) as Endpoint;
      // The signing secret never reaches this page: the server keeps it for the receiver (see the note below).
      setHeld(Boolean(made.secret_held_by_server));
      await loadEndpoints();
      return made;
    });

  const pending = Object.entries(received.marks);

  return (
    <>
      <Split
        main={
          <>
            <h2>Register an endpoint</h2>
            <p className="meta-row">Narro sends a challenge first; this app&apos;s receiver echoes it so the endpoint becomes active. The address must be https on a public host.</p>
            <label className="field">
              <span>Endpoint URL</span>
              <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://example.test/api/webhooks/receiver" />
            </label>
            <p className="kicker">Event types ({picked.length} of 20 at most)</p>
            <div className="cards">
              {EVENT_TYPES.map((type) => (
                <label key={type} className="meta-row">
                  <span>
                    <input type="checkbox" checked={picked.includes(type)} onChange={() => toggle(type)} /> {eventLabel(type)}
                  </span>
                  <code>{type}</code>
                </label>
              ))}
            </div>
            <button className="primary" type="button" disabled={busy || !url || !picked.length} onClick={register}>
              Register endpoint
            </button>
            {held ? (
              <div className="panel">
                <p className="ok">Endpoint registered. Its signing secret is held by this server only, for the receiver; it is never sent to the browser.</p>
                <p className="meta-row">
                  For a deployment of your own: Narro shows the secret once, when you create the endpoint. Put it in the server environment as
                  NARRO_WEBHOOK_SECRET, never in client code, and verify every delivery on the server. This demo keeps it in memory until the server restarts; then register the endpoint again or set the variable.
                </p>
              </div>
            ) : null}
          </>
        }
        side={
          <>
            <h2>Endpoints</h2>
            {endpoints.length === 0 ? <p className="note">No endpoints yet.</p> : null}
            {endpoints.map((endpoint) => (
              <div key={endpoint.id} className="panel">
                <div className="meta-row">
                  <span className="status-chip">{endpoint.status}</span>
                  <button className="text-link" type="button" disabled={busy} onClick={() => guard(async () => { const ack = await call("delete", { id: endpoint.id }); await loadEndpoints(); return ack; })}>
                    Delete
                  </button>
                </div>
                <p>{endpoint.url}</p>
                <p className="meta-row">{endpoint.events.length} event type(s) · {endpoint.id}</p>
              </div>
            ))}
            <h2>Sandbox trigger</h2>
            <p className="meta-row">Sends one synthetic event, signed, to your sandbox endpoints.</p>
            <label className="field">
              <span>Event type</span>
              <select value={triggerType} onChange={(e) => setTriggerType(e.target.value)}>
                {EVENT_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {eventLabel(type)} ({type})
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Founder id (optional)</span>
              <input value={triggerFounder} onChange={(e) => setTriggerFounder(e.target.value)} placeholder="fdr_..." />
            </label>
            <button className="secondary" type="button" disabled={busy} onClick={() => guard(async () => { const out = await call("trigger", { type: triggerType, founder_id: triggerFounder }); await Promise.all([loadLog(), loadReceived()]); return out; })}>
              Send test event
            </button>
          </>
        }
      />

      <section className="panel">
        <div className="meta-row">
          <h2>Received by this app</h2>
          <label>
            <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> Refresh feeds when events arrive
          </label>
        </div>
        {pending.length ? (
          <p className="note">
            {pending.map(([feed, mark]) => `${FEED_LABELS[feed as Feed] ?? feed}: ${mark.count} waiting`).join(" · ")}
          </p>
        ) : null}
        {refreshed.map((line, index) => (
          <p key={`${line}-${index}`} className="ok">{line}</p>
        ))}
        <div className="table-scroll">
          <table>
            <thead>
              <tr><th>Event</th><th>Type</th><th>Received</th><th>Facts</th><th>Feed</th></tr>
            </thead>
            <tbody>
              {received.events.length === 0 ? <tr><td colSpan={5}>Nothing received yet.</td></tr> : null}
              {received.events.map((event) => (
                <tr key={event.id}>
                  <td>{event.label}</td>
                  <td><code>{event.type}</code></td>
                  <td>{new Date(event.received_at).toLocaleTimeString()}</td>
                  <td>{Object.entries(event.data).map(([k, v]) => `${k}: ${typeof v === "object" ? JSON.stringify(v) : String(v)}`).join(", ") || "-"}</td>
                  <td>
                    {event.feed ? (
                      <button className="text-link" type="button" disabled={busy} onClick={() => guard(async () => { await refreshFeed(event.feed as Feed); return loadReceived(); })}>
                        Refresh {FEED_LABELS[event.feed]}
                      </button>
                    ) : (
                      "No feed"
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel">
        <div className="meta-row">
          <h2>Delivery log (from Narro)</h2>
          <button className="secondary" type="button" disabled={busy} onClick={() => guard(async () => { await loadLog(); return { events: log.length }; })}>
            Reload
          </button>
        </div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr><th>Event</th><th>Type</th><th>Occurred</th><th>State</th><th>Attempts</th><th></th></tr>
            </thead>
            <tbody>
              {log.length === 0 ? <tr><td colSpan={6}>No events in the log.</td></tr> : null}
              {log.map((event) => (
                <tr key={event.id}>
                  <td>{eventLabel(event.type)}</td>
                  <td><code>{event.type}</code></td>
                  <td>{new Date(event.occurred_at).toLocaleString()}</td>
                  <td><span className="status-chip">{event.delivery_state ?? "-"}</span></td>
                  <td>{event.attempts ?? "-"}</td>
                  <td>
                    <button className="text-link" type="button" disabled={busy} onClick={() => guard(async () => { const ack = await call("replay", { id: event.id }); await loadLog(); return ack; })}>
                      Replay
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

export function WebhooksView() {
  return (
    <FeatureFrame kicker="Webhooks" title="Webhook console" lede="Register an endpoint, watch the events this app received, replay a delivery, and send a sandbox event.">
      {(report, fail) => <Console report={report} fail={fail} />}
    </FeatureFrame>
  );
}
