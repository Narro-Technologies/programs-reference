"use client";

import { DeskCard } from "@/components/desk-card";
import { MatchingCard } from "@/components/matching-card";
import { useEngagement } from "@/components/use-engagement";
import { introIsOpen } from "@/lib/engagement";
import type { CustomerSummary, InvestorSummary, PipelineCard } from "@/lib/types";
import Link from "next/link";
import { useEffect, useState } from "react";

export function OverviewBoard({ firstName, company, raising, focus }: { firstName: string; company: string; raising: boolean; focus: string }) {
  const [investors, setInvestors] = useState<InvestorSummary[]>([]);
  const [customers, setCustomers] = useState<CustomerSummary[]>([]);
  const [pipeline, setPipeline] = useState<PipelineCard[]>([]);
  const [error, setError] = useState("");
  const engagement = useEngagement();

  useEffect(() => {
    let stop = false;
    function load() {
      void Promise.all([fetch("/api/investors"), fetch("/api/customers"), fetch("/api/pipeline")]).then(async ([a, b, c]) => {
        const investorsBody = (await a.json()) as { data?: InvestorSummary[]; message?: string };
        const customersBody = (await b.json()) as { data?: CustomerSummary[] };
        const pipelineBody = (await c.json()) as { data?: PipelineCard[] };
        if (stop) return;
        if (!a.ok) setError(investorsBody.message || "The overview could not load the investor list.");
        setInvestors(investorsBody.data ?? []);
        setCustomers(customersBody.data ?? []);
        setPipeline(pipelineBody.data ?? []);
      });
    }
    load();
    const onRefresh = () => load();
    window.addEventListener("portal:refresh", onRefresh);
    return () => {
      stop = true;
      window.removeEventListener("portal:refresh", onRefresh);
    };
  }, [company]);

  const tierA = investors.filter((row) => row.tier.code === "A").length;
  const warm = investors.filter((row) => row.warm_intro_available).length;
  const first = investors.filter((row) => row.tier.code === "A").slice(0, 3);

  return (
    <>
      <p className="kicker">Overview</p>
      <h1>{raising ? `${company} is in market.` : `${firstName}, warm the list before the raise.`}</h1>
      <p className="lede">{company} is matched on {focus}. Open the strongest fits, then ask Narro for an introduction only when you can take the meeting.</p>
      {error ? <p className="error">{error}</p> : null}
      <div className="stats">
        <article className="table-card stat" data-hot="true"><b>{tierA}</b><span>Tier A investors</span></article>
        <article className="table-card stat"><b>{warm}</b><span>Warm intros ready</span></article>
        <article className="table-card stat"><b>{customers.length}</b><span>Customer targets</span></article>
        <article className="table-card stat" data-hot={engagement.summary.open > 0}><b>{engagement.summary.open}</b><span>Open introductions</span></article>
        <article className="table-card stat"><b>{pipeline.length}</b><span>In the pipeline</span></article>
      </div>
      <div className="columns">
        <section className="panel">
          <h2>Start here</h2>
          <p className="quiet">The first three tier A matches on this list.</p>
          {first.map((row) => {
            const intro = engagement.byTarget.get(row.id);
            return (
              <div className="pipe" key={row.id}>
                <div>
                  <strong>{row.name}</strong>
                  <div className="sub">{row.firm} · {intro && introIsOpen(intro) ? intro.status_label : row.cheque_range}</div>
                </div>
                <span className="tier" data-tier="A">A</span>
              </div>
            );
          })}
          <p><Link href="/investors" className="text-link">Open the investor list</Link></p>
        </section>
        <MatchingCard />
        <section className="panel">
          <h2>How to use the example</h2>
          <ol className="steps">
            <li>Read the match reason before the cheque.</li>
            <li>Copy the opening line and edit it.</li>
            <li>Request a warm intro, or a path when none is ready. The row then shows that status and stays closed until it is accepted, declined, or withdrawn.</li>
            <li>Mark a meeting booked once you have one. That is a pipeline status, separate from whether Narro has made the introduction.</li>
          </ol>
        </section>
      </div>
      <DeskCard />
    </>
  );
}
