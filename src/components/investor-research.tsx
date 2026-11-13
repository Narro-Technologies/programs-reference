"use client";

import type { ResearchPart } from "@/lib/investor-research";
import { useEffect, useState } from "react";

const READS = [
  ["interests", "Interests"],
  ["topics", "What they talk about"],
  ["fit", "Fit for this founder"],
  ["activity", "Recent activity"],
  ["similar", "Similar on your list"],
] as const;

export function InvestorResearch({ id }: { id: string }) {
  const [parts, setParts] = useState<ResearchPart[]>([]);
  const [posts, setPosts] = useState<ResearchPart | null>(null);
  const [content, setContent] = useState<ResearchPart | null>(null);
  const [pending, setPending] = useState("");

  useEffect(() => {
    let stop = false;
    setParts([]);
    setPosts(null);
    setContent(null);
    void fetch(`/api/investors/${id}/research?part=reads`).then(async (response) => {
      const body = (await response.json()) as { data?: { parts?: ResearchPart[] } };
      if (!stop) setParts(body.data?.parts ?? []);
    });
    return () => {
      stop = true;
    };
  }, [id]);

  async function more(part: "posts" | "content", cursor?: string | null) {
    setPending(part);
    const params = new URLSearchParams({ part });
    if (cursor) params.set("cursor", cursor);
    const response = await fetch(`/api/investors/${id}/research?${params}`);
    const body = (await response.json()) as { data?: ResearchPart; message?: string };
    const next = body.data ?? { part, ok: false, message: body.message || "This read failed.", items: [] };
    if (part === "posts") setPosts(next);
    else setContent(next);
    setPending("");
  }

  const unavailable = parts.length > 0 && parts.every((part) => !part.ok && part.message === "This call is not on the API yet.");

  return (
    <section>
      <h3 className="section-label">Research</h3>
      {unavailable ? (
        <p className="quiet">These reads are not on the API this key is calling yet. Topics and posts stay empty until investor research is switched on. A test key fills them once the calls are live.</p>
      ) : null}
      {READS.map(([key, label]) => {
        const part = parts.find((item) => item.part === key);
        return (
          <div key={key} style={{ marginTop: 12 }}>
            <strong>{label}</strong>
            {!part ? <p className="quiet">Reading…</p> : null}
            {part && !part.ok ? <p className="quiet">{part.message}</p> : null}
            {part?.ok && part.items.length === 0 ? <p className="quiet">Nothing collected yet.</p> : null}
            {part?.items.map((item) => (
              <p key={`${key}-${item.title}`} style={{ margin: "6px 0" }}>
                {item.title}
                {item.meta ? <span className="sub"> {item.meta}</span> : null}
                {item.detail ? <span className="quiet" style={{ display: "block" }}>{item.detail}</span> : null}
              </p>
            ))}
          </div>
        );
      })}
      <div className="actions">
        <button className="secondary" type="button" disabled={Boolean(pending) || Boolean(posts?.ok && !posts.nextCursor)} onClick={() => void more("posts", posts?.nextCursor)}>
          {pending === "posts" ? "Loading posts" : posts?.nextCursor ? "More posts" : "Load posts"}
        </button>
        <button className="secondary" type="button" disabled={Boolean(pending) || Boolean(content?.ok && !content.nextCursor)} onClick={() => void more("content", content?.nextCursor)}>
          {pending === "content" ? "Loading" : content ? "More articles and video" : "Load articles and video"}
        </button>
      </div>
      {[posts, content].map((part) => part ? (
        <div key={part.part} style={{ marginTop: 8 }}>
          {!part.ok ? <p className="quiet">{part.message}</p> : null}
          {part.ok && part.items.length === 0 ? <p className="quiet">No public {part.part} yet.</p> : null}
          {part.items.map((item) => (
            <p key={`${part.part}-${item.title}`} style={{ margin: "6px 0" }}>
              {item.title}
              {item.meta ? <span className="sub"> {item.meta}</span> : null}
            </p>
          ))}
        </div>
      ) : null)}
    </section>
  );
}
