"use client";

import { useEffect, useState } from "react";

type ModuleRow = { id?: string; title?: string; summary?: string; due_at?: string; ordinal?: number };
type Material = { id?: string; title?: string; kind?: string; signed_url?: string };

export function ModulesBoard() {
  const [modules, setModules] = useState<ModuleRow[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    void fetch("/api/modules").then(async (response) => {
      const body = (await response.json()) as { data?: ModuleRow[]; message?: string };
      if (!response.ok) setError(body.message || "Modules did not load.");
      else setModules(body.data ?? []);
    });
  }, []);

  async function open(id: string) {
    setOpenId(id);
    setError("");
    const response = await fetch(`/api/modules/${id}/materials`);
    const body = (await response.json()) as { data?: Material[]; message?: string };
    if (!response.ok) setError(body.message || "Materials did not load.");
    else setMaterials(body.data ?? []);
  }

  return (
    <>
      <p className="kicker">Modules</p>
      <h1>Cohort modules and materials</h1>
      <p className="lede">These are the modules on the key’s cohort. Open one to load its materials.</p>
      {error ? <p className="error">{error}</p> : null}
      <div className="cards">
        {modules.map((module) => (
          <button key={module.id} className="table-card investor-card" type="button" onClick={() => module.id && void open(module.id)}>
            <header>
              <strong>{module.title}</strong>
              <span className="sub">{module.ordinal ? `Module ${module.ordinal}` : ""}</span>
            </header>
            <p>{module.summary}</p>
            <span className="sub">{module.due_at ? `Due ${module.due_at}` : ""}</span>
          </button>
        ))}
      </div>
      {openId ? (
        <section className="panel" style={{ marginTop: 16 }}>
          <h2>Materials</h2>
          {materials.length === 0 ? <p className="quiet">No materials on this module.</p> : null}
          {materials.map((item) => (
            <div className="pipe" key={item.id}>
              <div>
                <strong>{item.title}</strong>
                <div className="sub">{item.kind}</div>
              </div>
              {item.signed_url ? <a href={item.signed_url} target="_blank" rel="noreferrer">Open</a> : null}
            </div>
          ))}
        </section>
      ) : null}
    </>
  );
}
