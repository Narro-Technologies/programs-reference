"use client";

import { engagementSummary, introIsOpen, latestByTarget, type EngagementSummary } from "@/lib/engagement";
import type { IntroRecord, PipelineCard } from "@/lib/types";
import { useCallback, useEffect, useMemo, useState } from "react";

export function useEngagement() {
  const [intros, setIntros] = useState<IntroRecord[]>([]);
  const [pipeline, setPipeline] = useState<PipelineCard[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    const response = await fetch("/api/engagement");
    const body = (await response.json()) as { intros?: IntroRecord[]; pipeline?: PipelineCard[]; message?: string };
    if (!response.ok) {
      setError(body.message || "Engagement did not load.");
      setLoading(false);
      return;
    }
    setIntros(body.intros ?? []);
    setPipeline(body.pipeline ?? []);
    setError("");
    setLoading(false);
  }, []);

  useEffect(() => {
    void reload();
    const onRefresh = () => void reload();
    window.addEventListener("portal:refresh", onRefresh);
    return () => window.removeEventListener("portal:refresh", onRefresh);
  }, [reload]);

  const open = intros.some(introIsOpen);
  useEffect(() => {
    if (!open) return;
    const timer = window.setInterval(() => void reload(), 20_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") void reload();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [open, reload]);

  const byTarget = useMemo(() => latestByTarget(intros), [intros]);
  const summary: EngagementSummary = useMemo(() => engagementSummary(intros), [intros]);
  return { intros, pipeline, byTarget, summary, error, loading, reload };
}
