"use client";

import { useEffect, useState } from "react";

type Account = { status?: string; account_ref?: string; founder_id?: string };

export function ProfileBoard({ name, company, email }: { name: string; company: string; email: string }) {
  const [account, setAccount] = useState<Account | null>(null);
  const [legalName, setLegalName] = useState(name);
  const [preferred, setPreferred] = useState(name.split(" ")[0] || name);
  const [companyName, setCompanyName] = useState(company);
  const [dba, setDba] = useState("none");
  const [role, setRole] = useState("ceo");
  const [description, setDescription] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    void fetch("/api/profile").then(async (response) => {
      const body = (await response.json()) as { data?: Account; message?: string };
      if (!response.ok) setError(body.message || "The account did not load.");
      else setAccount(body.data ?? null);
    });
  }, []);

  async function save() {
    setPending(true);
    setError("");
    setNotice("");
    const response = await fetch("/api/profile", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        legal_name: legalName,
        preferred_name: preferred,
        company_legal_name: companyName,
        dba,
        role,
        description,
      }),
    });
    const body = (await response.json()) as { message?: string };
    setPending(false);
    if (!response.ok) setError(body.message || "The profile was not saved.");
    else setNotice("Profile saved with Narro.");
  }

  return (
    <>
      <p className="kicker">Profile</p>
      <h1>{name}</h1>
      <p className="lede">Account link: {account?.status || "Loading"}. {account?.founder_id ? `Record ${account.founder_id}.` : ""}</p>
      <div className="columns">
        <section className="panel">
          <h2>Send the profile</h2>
          <div className="field"><label htmlFor="legal">Legal name</label><input id="legal" value={legalName} onChange={(event) => setLegalName(event.target.value)} /></div>
          <div className="field" style={{ marginTop: 10 }}><label htmlFor="preferred">Preferred name</label><input id="preferred" value={preferred} onChange={(event) => setPreferred(event.target.value)} /></div>
          <div className="field" style={{ marginTop: 10 }}><label htmlFor="company">Company legal name</label><input id="company" value={companyName} onChange={(event) => setCompanyName(event.target.value)} /></div>
          <div className="field" style={{ marginTop: 10 }}><label htmlFor="dba">Doing business as</label><input id="dba" value={dba} onChange={(event) => setDba(event.target.value)} /></div>
          <div className="field" style={{ marginTop: 10 }}>
            <label htmlFor="role">Role</label>
            <select id="role" value={role} onChange={(event) => setRole(event.target.value)}>
              {["ceo", "cto", "coo", "cpo", "cmo", "cofounder", "other"].map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </div>
          <div className="field" style={{ marginTop: 10 }}><label htmlFor="about">Description</label><textarea id="about" className="note" value={description} onChange={(event) => setDescription(event.target.value)} /></div>
          <div className="actions"><button className="primary" type="button" disabled={pending} onClick={() => void save()}>{pending ? "Saving" : "Save profile"}</button></div>
          <p className="quiet">Saved for {email}.</p>
          {error ? <p className="error">{error}</p> : null}
          {notice ? <p className="ok">{notice}</p> : null}
        </section>
        <section className="panel">
          <h2>What this calls</h2>
          <ol className="steps">
            <li>Account link reads whether this email is already connected.</li>
            <li>Save profile sends the legal name, company, and role.</li>
            <li>Refresh matches on Overview asks Narro to prepare the list again.</li>
          </ol>
        </section>
      </div>
    </>
  );
}
