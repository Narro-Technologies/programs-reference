"use client";

import { FeatureFrame, Split, postFeature } from "@/features/feature-frame";
import { asRows, recordId, recordStatus } from "@/features/record-list";
import { useState } from "react";

function receiptId(data: unknown): string {
  return recordId(asRows(data)[0] ?? {});
}

function receiptStatus(data: unknown): string {
  return recordStatus(asRows(data)[0] ?? {}).toLowerCase();
}

export function IntakeView() {
  const [period, setPeriod] = useState("2026-10");
  const [value, setValue] = useState("12000");
  const [id, setId] = useState("");
  const [status, setStatus] = useState("");
  const [pending, setPending] = useState("");
  const [fileName, setFileName] = useState("");

  return (
    <FeatureFrame
      kicker="Intake"
      title="Send a metric or a document"
      lede="A metric names this seat and returns a receipt. The page keeps reading that receipt until Narro marks it accepted, held, or rejected. A document is one PNG or PDF, then the same receipt check."
      files={["src/features/intake/server.ts", "src/features/intake/view.tsx", "src/app/api/intake/route.ts"]}
      endpoints={["POST /intake", "POST /intake/documents", "GET /intake/{id}"]}
    >
      {(report, fail) => {
        async function watch(nextId: string) {
          setId(nextId);
          for (let attempt = 0; attempt < 4; attempt += 1) {
            const receipt = await postFeature("/api/intake", "get", { id: nextId });
            const nextStatus = receiptStatus(receipt);
            setStatus(nextStatus);
            report(receipt);
            if (nextStatus && nextStatus !== "processing" && nextStatus !== "pending") return;
            await new Promise((resolve) => setTimeout(resolve, 1500));
          }
        }
        return (
          <Split
            main={
              <>
                <h2>Receipt</h2>
                <p className="quiet">{id ? `${id}${status ? `, ${status}` : ""}. The page keeps reading it until Narro accepts, holds, or rejects it.` : "Send a metric or a document. The receipt and its status show here."}</p>
                {status ? <p><span className="status-chip" data-open={status === "processing" || status === "pending" ? "true" : "false"}>{status}</span></p> : null}
              </>
            }
            side={
              <>
                <h2>Send</h2>
            <div className="field"><label htmlFor="period">Period</label><input id="period" value={period} onChange={(event) => setPeriod(event.target.value)} /></div>
            <div className="field" style={{ marginTop: 10 }}><label htmlFor="value">MRR</label><input id="value" value={value} onChange={(event) => setValue(event.target.value)} /></div>
            <div className="actions">
              <button className="primary" type="button" disabled={Boolean(pending) || !period || !value} onClick={() => {
                setPending("metric");
                postFeature("/api/intake", "metric", { name: "mrr", value, currency: "CAD", period })
                  .then(async (data) => {
                    report(data);
                    const nextId = receiptId(data);
                    if (nextId) await watch(nextId);
                  })
                  .catch(fail)
                  .finally(() => setPending(""));
              }}>{pending === "metric" ? "Sending" : "Send MRR"}</button>
              <button className="secondary" type="button" disabled={Boolean(pending) || !id} onClick={() => {
                setPending("get");
                watch(id).catch(fail).finally(() => setPending(""));
              }}>Check receipt again</button>
            </div>
            <div className="field" style={{ marginTop: 12 }}>
              <label htmlFor="file">One pager</label>
              <input id="file" type="file" accept="image/png,application/pdf" onChange={(event) => setFileName(event.target.files?.[0]?.name ?? "")} />
            </div>
            <div className="actions">
              <button className="secondary" type="button" disabled={Boolean(pending) || !fileName} onClick={() => {
                const input = document.getElementById("file") as HTMLInputElement | null;
                const file = input?.files?.[0];
                if (!file) return;
                const form = new FormData();
                form.set("file", file);
                setPending("document");
                fetch("/api/intake", { method: "POST", body: form })
                  .then(async (response) => {
                    const body = (await response.json()) as { data?: unknown; message?: string };
                    if (!response.ok) throw new Error(body.message || "The document was not accepted.");
                    report(body.data);
                    const nextId = receiptId(body.data);
                    if (nextId) await watch(nextId);
                  })
                  .catch(fail)
                  .finally(() => setPending(""));
              }}>{fileName ? "Upload and check the receipt" : "Choose a PNG or PDF"}</button>
            </div>
              </>
            }
          />
        );
      }}
    </FeatureFrame>
  );
}
