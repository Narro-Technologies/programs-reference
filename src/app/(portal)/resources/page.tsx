export default function ResourcesPage() {
  return (
    <>
      <p className="kicker">Resources</p>
      <h1>What this portal asks Narro for</h1>
      <p className="lede">
        The browser never holds the partner key or a founder token. This Next.js server signs the founder in locally, then either serves the sample cohort or proxies the programs API.
      </p>
      <div className="columns">
        <section className="panel">
          <h2>Calls the screens use</h2>
          <ol className="steps">
            <li><code>GET /me/investors</code> fills the table. Filters run in the page so one response is enough for a cohort list.</li>
            <li><code>GET /me/investors/{"{id}"}</code> opens the drawer. The list row is a summary. The detail adds the opening line.</li>
            <li><code>POST /me/intros</code> requests a warm intro, or a path when Narro has no introduction to make.</li>
            <li><code>PATCH /me/pipeline</code> marks someone contacted or moves a card.</li>
            <li><code>GET /me/customers</code> and <code>GET /me/intros</code> feed the other two pages.</li>
          </ol>
          <p className="quiet">Before any of those, the server calls <code>POST /founder-tokens</code> with the signed-in test email and keeps the token until <code>refresh_after</code>.</p>
        </section>
        <section className="panel">
          <h2>What to leave out</h2>
          <ul className="steps">
            <li>Do not fetch contact details. The live investor record does not include email, phone, or LinkedIn. The masked block is sample-only.</li>
            <li>Do not show who the warm path runs through. The API publishes <code>warm_intro_available</code>, not the person’s name. Sample rows invent a path label so the column matches the design.</li>
            <li>Do not page with offsets. When a list passes 100, follow <code>next_cursor</code>.</li>
            <li>Do not mint a token in the browser. Ten founders means ten server-side token caches, keyed by email.</li>
          </ul>
        </section>
      </div>
      <section className="panel" style={{ marginTop: 16 }}>
        <h2>Local stand-in</h2>
        <p>
          With no key, every route above is answered from memory in this process. Status changes and introduction requests stick until the dev server restarts. Set <code>NARRO_PROGRAMS_API_KEY</code> (a sandbox <code>narro_pk_test_</code> key while you build) in <code>.env</code> and restart. The same screens call the same paths.
        </p>
      </section>
    </>
  );
}
