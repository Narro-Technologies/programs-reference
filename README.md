# Programs reference

Everything you need to integrate the [Narro Programs API](https://thenarro.com/docs/api/programs) into your own product:

- **`narro.ts`**: one standalone client file, with one function per endpoint.
- **`scripts/check-endpoints.ts`**: a harness that walks every endpoint with your sandbox key.
- **`docs/endpoint-report.md`**: what works, what does not, and what changes in live.
- **A Next.js example app** that uses all of it, including a founder onboarding flow.

| | |
| --- | --- |
| Base URL | `https://api.thenarro.com/programs/v1` (same for sandbox and live) |
| Contract | `standard.v1`. Every body carries `"schema_version": "standard.v1"` |
| OpenAPI | `https://api.thenarro.com/public/standard/v1/openapi.json` (no credential), or `/programs/v1/openapi.json` with your key |
| Docs | [Getting started](https://thenarro.com/docs/api/programs/quickstart), [Ask Narro](https://thenarro.com/docs/api/programs/ask-narro), [Endpoints](https://thenarro.com/docs/api/programs/endpoints), [Errors](https://thenarro.com/docs/api/programs/errors), [Webhooks](https://thenarro.com/docs/api/programs/webhooks), [Rate limits](https://thenarro.com/docs/api/programs/rate-limits), [Go live](https://thenarro.com/docs/api/programs/go-live) |

## Status at a glance (sandbox on production, 2026-11-14)

`npm run check` calls every operation in the OpenAPI against production with a sandbox key. The full table, and every gap we found, is in [`docs/endpoint-report.md`](docs/endpoint-report.md).

| Works today | Closed by design | Watch out |
| --- | --- | --- |
| Founder tokens, the company profile and requirements (live since 2026-11-13), matching status, investor and customer directories, all 7 investor research reads, matches, network (7 questions), intros, pipeline, questions, rounds, records, modules (create and delete), deliverables, intake, roster, codes, webhooks (create and delete) and sandbox controls | Events and widget tokens answer `403 product_unavailable` (Events, Widgets and Companies are closed) | Founder tokens last 15 minutes: re-mint after `refresh_after`. Gated features answer `409 company_profile_incomplete` until the company profile is complete, in sandbox and live |

## Integrate in your own project

These steps assume a server you control: Node 18+ for the client, Node 22.18+ for the harness. Nothing here runs in a browser.

1. **Get a sandbox key.** Sign up as a Partner at thenarro.com/signup. In the Partner Hub, open Programs setup, create a cohort and press **Create sandbox key**. The key starts with `narro_pk_test_` and is free.

2. **Add two env vars** to your server (see [Environment](#environment)):

   ```
   NARRO_PROGRAMS_API_KEY=narro_pk_test_...
   NARRO_PROGRAMS_API_BASE_URL=https://api.thenarro.com/programs/v1
   ```

3. **Copy `narro.ts`** into your server code. It has no dependencies and reads only those two variables. Each endpoint is one exported function, named after the OpenAPI `operationId`:
   - Partner-key calls take `(args, opts)`.
   - Founder calls take `(founderToken, args, opts)`.
   - Path params come from `args` by name.
   - `current` is filled in for the cohort.
   - Writes get an `Idempotency-Key`.

4. **Check the connection** once:

   ```ts
   import { narroPing } from "./narro";
   await narroPing(); // { ok: true, environment: "test", cohort_id: "coh_..." }
   ```

5. **Connect a founder** when they sign in on your platform: `createFounderToken({ program_email, consent | terms_evidence, profile?, company? })`.
   - **Tokens last 15 minutes: re-mint.** Cache the token on your server and mint the next one once `refresh_after` passes (5 minutes before `expires_at`). On a 401 with a founder token, re-mint once and retry.
   - **Minting again rotates the token.** The answer carries `rotation_overlap_seconds` (120). The previous token for that founder stops working that many seconds after the new mint, long before its own `expires_at`. Keep one cache entry per founder and always use the newest token. Never hold two tokens for one founder in different places.
   - Never send it to the browser. Your backend proxies the founder's reads.

6. **Send the company profile** with `replaceFounderCompany({ founder_id, company_name, industry, company_stage, city, country, ... })`. You can also send a `company` block on the first `createFounderToken`; see [Founder lifecycle](#founder-lifecycle).

7. **Check readiness** with `getFounderRequirements({ founder_id })` until `ready` is true, then `getFounderMatchingStatus({ founder_id })` until `state` is `ready`. Better: subscribe to the `matches.published` webhook.

8. **Use the features** with the founder token:
   - `listInvestors`, `getInvestor` and `investorFit`
   - `createMatches`
   - the `network*` questions
   - `requestIntro`
   - `queryFounder`

9. **Handle errors** by `status` and `category`, then `code` (see [Errors](#errors-codes-and-hints)).

10. **Optional: register a webhook.** Your endpoint must echo the verification challenge (see [Webhooks](#webhooks)).

11. **Run `npm run check`** with your sandbox key. It walks every endpoint in integration order and tells you what your key can and cannot do.

12. **Go live** by swapping `NARRO_PROGRAMS_API_KEY` for the live key. An Owner or Admin creates it in the Hub after Validate setup passes. Nothing else changes; read [Sandbox vs live](#sandbox-vs-live) first.

## Environment

| Variable | Read by | Value |
| --- | --- | --- |
| `NARRO_PROGRAMS_API_KEY` | `narro.ts` (and the example app) | Your partner key. Use a `narro_pk_test_` key while you build, and the live key in production |
| `NARRO_PROGRAMS_API_BASE_URL` | `narro.ts` | `https://api.thenarro.com/programs/v1` for both |
| `NARRO_PROGRAMS_API_TEST_KEY` | `npm run check` only | A sandbox key. The harness refuses to run with anything else. Optional if `NARRO_PROGRAMS_API_KEY` is already a test key |
| `PORTAL_SESSION_SECRET` | example app only | Signs the local session cookie |

`.env` is gitignored. Never print a key, commit it, log it or send it to a browser.

Older names (`NARRO_PROGRAMS_KEY`, `NARRO_PROGRAMS_API_BASE`, `PORTAL_DATA`) are no longer read. Restart the dev server after changing `.env`.

> If the `.env` you run the example app with holds a **live** key, the app talks to live: signing in as a demo seat would enroll that email as a real founder. Use a test key in development.

## Sandbox vs live

| | Sandbox (`narro_pk_test_`) | Live (`narro_pk_live_`) |
| --- | --- | --- |
| Data | Synthetic founders, investors, matches and intros. Nobody is contacted | Real founders, investors and introductions |
| Base URL and paths | Same | Same |
| Founders you connect | Kept in the key's sandbox workspace and erased 7 days after the key's last call (`GET /sandbox/workspace`) | Added to your live roster with a Narro account |
| Matching | Instant once the company profile is complete. Without it, gated calls answer `409 company_profile_incomplete`, exactly like live | queued → enriching → curating → ready. Can take hours (LinkedIn research about 2 h), and can wait for the founder to verify their email or opt in |
| Billing | Never billed | Needs a plan or funded balance, otherwise `402 plan_or_card_required` with `next_step`. Intros are billed |
| Rate limits | Never rate limited: no 429 from the gateway, no `RateLimit-*` or `X-Narro-Tier` headers, and the per-founder caps (matches, intros, questions) do not apply | Your tier (`X-Narro-Tier`, `RateLimit-*` headers). See [Rate limits](#rate-limits) |
| Errors | Detailed: code, `field`, `detail` and field-level `errors` | Detailed for validation (`missing_field`, `malformed_field`, `invalid_enum`), the company codes, `consent_required` and `product_unavailable`. Generic for everything else (`request_not_permitted`, …). The Hub's Founder access page has the real reason for founder-token refusals |
| Sandbox controls | `/sandbox:reset`, `/sandbox/workspace`, `/sandbox/events:trigger`, `/sandbox/intros/{id}:advance` | `403 sandbox_only` |
| Key status | `active_test` | Must be `active`. Any other status answers a generic `403 request_not_permitted`. Check `GET /partner/keys/{key_ref}/status` |
| Ids | Sandbox ids do not carry over to live | Fresh ids |

## Founder lifecycle

```
1. connect           POST /founder-tokens   program_email + consent (or terms_evidence); optional profile and company
                     -> founder_id, founder_state (new|known), missing_fields (intake policy),
                        company_requirements { ready, missing, blocked, hint, href }
2. company profile   PUT   /cohorts/current/founders/{founder_id}/company   replaceFounderCompany   (company_name required)
                     PATCH /cohorts/current/founders/{founder_id}/company   updateFounderCompany    (any subset)
                     PATCH /me/company                                       updateMyCompany         (founder token)
                     also: PATCH /cohorts/current/founders/{founder_id} { company: {...} }   (same validation)
3. readiness         GET /cohorts/current/founders/{founder_id}/requirements   per feature ready | degraded | blocked
                     GET /me/requirements (founder token),  GET /cohorts/current/requirements (whole cohort)
                     then GET /cohorts/current/founders/{founder_id}/matching until state = ready
4. features          matches, investor and customer lists, fit, network, intros: with the founder token
```

The company-profile routes and codes are live in sandbox and production since 2026-11-13, and `narro.ts` has a function for each one.

If the requirements route cannot answer, the example app says so and shows a derived checklist. That can be a 503 while a profile cannot be read, or a 404 on an older deployment.

### What a founder or company must provide

- **Before anything:** a program email, plus consent or terms evidence. Without them there is no founder token.
- **For your own intake record:** the fields your program's intake policy asks for. They are listed in `missing_fields` on every mint. That policy never limits the company profile.
- **For the features:** the company profile. A gated call made without a required field answers `409 company_profile_incomplete`.

**Required** means the feature refuses with `409 company_profile_incomplete` until the field is there. **Recommended** means the feature works but answers `degraded`, and its answers improve with the field.

The table is the contract on 2026-11-13. The requirements response is the source of truth: read `features[].required`, `missing` and `recommended` from it rather than hard-coding this list, as the example app does.

| Feature | Gated calls | Required (blocks) | Recommended (degraded without) |
| --- | --- | --- | --- |
| Investor matching | `createMatches`, `listInvestorMatches`, `listInvestors`, `getInvestor` | `company_name`, `industry`, `company_stage` | `city`, `country`, `province`, `summary`, `website`, `target_market`, `raise_amount`, `sub_categories` |
| Customer matching | `listCustomerTargets`, `listCustomers`, `getCustomer` | `company_name`, `industry`, `target_market` | `city`, `country`, `province`, `summary`, `business_model`, `website`, `sub_categories` |
| Network | the seven `network*` questions | `company_name`, `industry`, `company_stage` | `city`, `country`, `province`, `summary`, `website` |
| Investor fit | `investorFit` | `industry`, `company_stage` | `city`, `country`, `summary` |
| Intros | `requestIntro` | `company_name` | `summary`, `website`, `industry`, `company_stage` |
| Events | never refused | none | `city` |
| Enrichment | never refused | none | `website` |

**Warnings.** Each feature in the requirements response can carry a `warning`. It appears when a missing recommended field could leave the results empty. For example, with no city or country: "Matches may be few or none until city and country are set". Location is 35% of the match score, and a match is published only at 0.85 confidence. Show the warning to the founder. The example app puts it above the readiness table.

The newer recommended fields:

- **`raise_amount`** is a whole number in **`raise_currency`** (`CAD` or `USD`, default `CAD`). It feeds the cheque factor of investor matching.
- **`sub_categories`** takes up to 10 values, as slug or label, finer than `industry`:

  `saas`, `enterprise_software`, `ai_ml`, `automation`, `data_analytics`, `cybersecurity`, `cloud_infrastructure`, `developer_tools`, `e_commerce`, `marketplace`, `d2c`, `retail_tech`, `consumer_apps`, `health_tech`, `digital_health`, `medtech`, `biotech`, `fintech`, `payments`, `insurtech`, `wealthtech`, `proptech`, `legaltech`, `hr_tech`, `govtech`, `edtech`, `climate_tech`, `clean_energy`, `agritech`, `food_tech`, `manufacturing_tech`, `industrial_iot`, `supply_chain`, `logistics`, `mobility`, `travel_tech`, `hospitality`, `media_content`, `marketing_services`, `consulting`, `accounting_services`, `legal_services`, `professional_services`, `climate`, `consumer`, `b2b_services`, `social_impact`, `non_dilutive_grants`, `other`.

```ts
await replaceFounderCompany({
  founder_id, company_name: "Acme Robotics", industry: "technology", company_stage: "seed",
  city: "Toronto", country: "Canada", raise_amount: 1500000, raise_currency: "CAD",
  sub_categories: ["automation", "Supply Chain"],   // slug or label
});
```

Option fields take the slug or the label, in any case:

| Field | Values |
| --- | --- |
| `industry` | `technology`, `professional_services`, `healthcare`, `biotech_life_sciences`, `fintech`, `education`, `consumer`, `retail`, `manufacturing`, `industrial_logistics`, `energy`, `climate_sustainability`, `media`, `telecommunications`, `real_estate`, `construction`, `transportation_mobility`, `food_beverage`, `hospitality_travel`, `agriculture`, `government_public_sector`, `nonprofit_social_enterprise`, `legal_services`, `other` |
| `company_stage` | `pre_seed`, `seed`, `series_a`, `series_b`, `growth`, `profitable`, `other` |
| `legal_structure` | `corporation`, `llc`, `partnership`, `sole_proprietorship`, `non_profit`, `other` |
| `company_size` | `0-2`, `0-5`, `2-5`, `2-10`, `11-25`, `26-50`, `51-100`, `101-250`, `250+` |

Number fields are `raise_amount`. List fields are `sub_categories`. Text fields are `company_name`, `city`, `province`, `country`, `summary`, `target_market`, `business_model`, `website`, `problem_statement`, `solution`, `competitive_advantages`, `dba` and `postal_code`.

How writes behave:

- **Nothing is overwritten that isn't yours.** Values the founder set in Narro, or that Narro holds from its own sources, come back in `kept` with the reason.
- **Some values wait.** Values sent before the founder's Narro account exists come back in `held`, and land when it does.
- **`company` is strict.** A bad value answers `400 company_profile_invalid` and writes nothing.
- **The `profile` aliases are lenient.** Aliases such as `profile.company_name` and `location` are skipped when unusable.

How gating behaves:

- **Sandbox:** it blocks exactly like live. A founder made with an email only is refused on every gated feature, and `GET /me/matches/status` reads `next_step.action: add_profile`.
- **Live:** match lists refuse only while the first page is empty, so earlier matches stay readable. Matching then still goes queued → enriching → curating → ready, and may wait for the founder to verify their email (`verify_email`) or opt in (`founder_consent`).

The example app's **Onboarding** tab (`src/features/onboarding`) is this flow:

- connect;
- a company form with option dropdowns and per-field errors;
- a per-feature readiness table, with warnings on top, and a derived checklist if the requirements route cannot answer.

## Errors: codes and hints

Every error is `application/problem+json`:

```json
{ "type": "...#missing_field", "title": "...", "status": 400, "category": "invalid_request", "code": "missing_field",
  "field": "origin", "detail": "...", "next_step": { "label": "...", "href": "/programs/keys" }, "request_id": "req_..." }
```

`narro.ts` throws `NarroError` with `status`, `code`, `category`, `field`, `nextStep`, `fix` (the hint, the `next_step` label, or a per-status hint), `requestId` and `retryAfter`. For the company codes it also carries `feature`, `missing`, `recommended`, `hint`, `fixCall` (`{ method, path, body_example }`), `docsUrl` and `errors` (`[{ code, field, problem, allowed }]`). It retries reads and idempotent writes on 5xx or network errors, and 429s whose `Retry-After` is 60 seconds or less. It never retries other 4xx.

| Status | Category | Do |
| --- | --- | --- |
| 400 / 422 | `invalid_request` | Fix the body against the OpenAPI schema. Unknown query params and body fields are refused. `company_profile_invalid` lists every bad field in `errors[]`, with `allowed` for option fields, and writes nothing |
| 401 | `unauthorized` | Wrong or expired key or founder token. Re-mint the founder token once |
| 402 | `payment_required` | Live only. Follow `next_step` (`choose_plan`, `add_card`) |
| 403 | `request_not_permitted` | Scope, IP or origin, key status, or a partner key on a founder route (`founder_token_required`), or `sandbox_only` |
| 403 | `product_unavailable` | The product is closed for now (Events, Widgets, Companies). Hide the feature; do not retry |
| 404 | `not_found` | Wrong id, or not yours. A plain `{"code":404,"message":...}` means the route does not exist on this deployment (`notDeployed()`) |
| 409 | `conflict` | `company_profile_incomplete`: the call needs company fields; send `missing` with the `fix` call (`PATCH …/company`), then retry. Also `intro_duplicate_open`, `version_conflict` (send the `version` you read as `If-Match`) and `idempotency_conflict` |
| 429 | `rate_limited` | Wait `Retry-After`, then retry with the same `Idempotency-Key` |
| 5xx | `server_error` / `service_unavailable` | Back off with jitter. Quote `request_id` to Narro |

Show the user `message` and `fix`, and log `request_id`. Codes that stay specific in production are the founder-actionable ones:

- `intro_duplicate_open`, `intro_not_withdrawable`, `intro_invalid_transition`
- `action_confirmation_required`, `link_confirmation_required`, `signin_confirmation_required`
- `refused_out_of_scope`

`company_profile_incomplete` and `company_profile_invalid` also keep their code and guidance in production. So do request-validation codes (`missing_field`, `malformed_field`, `invalid_enum`, with `field` and `detail`), `consent_required` and `product_unavailable`.

## Webhooks

`createWebhook({ url, events })` takes an https URL on a public host (port 443 or 8443) and 1–20 event types, with up to 10 endpoints per partner.

- The response carries the endpoint's signing secret (`whsec_…`) once. Store it.
- Narro first posts `endpoint.verification`. Answer 2xx within 10 s and echo `{ "challenge": "..." }`. Until then the endpoint stays `pending_verification`.
- Verify `Narro-Signature: t=…,v1=<hex>` over the raw body, and deduplicate on `Narro-Event-Id`. Delivery is at least once and unordered.
- Useful events:
  - `matches.published` and `matches.updated` (readiness)
  - `intro.status_changed`
  - `deliverable.status_changed`
  - `key.status_changed`
  - `founder.email` (if you send founder emails yourself)
- **Sandbox:**
  - `triggerSandboxEvent({ type: "intro.status_changed" })` sends a synthetic event to your sandbox endpoints.
  - `listWebhookEvents` and `replayWebhookEvent({ id })` let you inspect and resend events.
  - `advanceSandboxIntro({ id, to })` moves an intro so you get a real status-change event.
- Remove an endpoint with `deleteWebhook({ id })` (`DELETE /webhooks/{id}`). Like every write, it needs an `Idempotency-Key`; `narro.ts` sends one.

## Rate limits

- **Sandbox:** test keys, the founder tokens they mint, and every call on the sandbox cohort are never rate limited. There is no 429 from the gateway and no `RateLimit-*` or `X-Narro-Tier` headers, and the per-founder caps below do not apply. Keep your 429 handling anyway: it is the live path.
- **Live:** every tier has the same per-minute limits for now: 600 per key, 60 per founder and 300 per network address. A server calling from one address therefore sees `RateLimit-Limit: 300`, the tightest limit that applies. Every live response names the tier in `X-Narro-Tier` and carries `RateLimit-Limit`, `RateLimit-Remaining` and `RateLimit-Reset`. Read the headers; do not hard-code numbers.
- **Per-founder caps (live):**

  | Route | Cap |
  | --- | --- |
  | `POST /matches` | 12 a call, 20 calls a day per founder |
  | Intros | 5 open and 10 per 30 days per founder |
  | Founder questions and Ask Narro | 100/min, 2,000/day per founder (a safety ceiling; retries and regenerations count), 500 chars |
  | Investor and customer lists | 25 per page, 100 detail views a day per founder |
  | Founder tokens | 8 live per founder |
  | Network | Daily cap per cohort in live |

- Reuse one founder token per founder, use webhooks instead of polling, and do not prefetch research for every list row.

## Check every endpoint: `npm run check`

```bash
npm install
cp .env.example .env      # put your narro_pk_test_ key in NARRO_PROGRAMS_API_TEST_KEY (or NARRO_PROGRAMS_API_KEY)
npm run check             # Node 22.18+
```

`scripts/check-endpoints.ts` loads the published OpenAPI and walks every operation in integration order:

1. auth
2. cohort and roster
3. founder tokens
4. company profile
5. matching status, then a blocked-then-ready company flow:
   - a founder with an email only gets 409 on matches and network;
   - read the requirements;
   - an invalid PUT gets 400;
   - a PUT with only the required fields reads degraded, with a location warning;
   - PUT the full company (with raise and sub-categories) and PATCH it;
   - the requirements read ready and matches work
6. directories and investor research
7. matches
8. network
9. intros
10. pipeline
11. questions, then the Ask Narro flow (see [Ask Narro](#ask-narro)):
    - ask a question, then poll until a final state;
    - a follow-up in the same thread;
    - cancel a `[slow]` question;
    - retry a `[fail]` question;
    - regenerate, then history and feedback;
    - the partner key alone gets `founder_token_required`
12. rounds, events and records
13. modules and deliverables
14. intake
15. codes
16. billing
17. widgets
18. webhooks and test events
19. public routes
20. workspace

For every call it records the status, the code and message, whether the body matches the OpenAPI schema, whether the error tells you what to do, and what the docs say changes in live. It prints a PASS / FAIL / EXPECTED / BLOCKED / PENDING table and rewrites the tables in `docs/endpoint-report.md`, keeping the hand-written findings.

It is safe for anyone to run with their own test key:

- It exits unless the key starts with `narro_pk_test_`.
- It never prints a key or token.
- Founders it creates use `@sandbox.invalid` emails and are erased with the workspace.
- It creates its webhook endpoint and modules, then deletes them (`DELETE /webhooks/{id}`, `DELETE /modules/{id}`), so nothing piles up.
- It re-mints the founder token once `refresh_after` passes, always uses the newest token after a mint (older ones die `rotation_overlap_seconds` later), and on a 401 re-mints once and retries, noting the first answer.
- It does not run `POST /sandbox:reset` unless you set `CHECK_RESET=1`.

Options:

- `CHECK_ONLY=<area>` runs one area (`CHECK_ONLY=ask-narro` runs the Ask Narro flow).
- `CHECK_VERBOSE=1` prints failing bodies (redacted).
- `CHECK_WEBHOOK_URL=` points the webhook step at a receiver you own.

## Run the example app

```bash
npm install
cp .env.example .env      # a narro_pk_test_ key in NARRO_PROGRAMS_API_KEY, or leave it empty for the local sample
npm run dev               # http://localhost:3040
```

- **Signing in:** sign in as the operator `operator@example.test`, then use **View as** to switch seats, or sign in directly as a seat. Seats are `EX-01` to `EX-10` (`alex.rivera@example.test` to `drew.alvarez@example.test`, fictional, in `src/lib/founders.ts`).
- **Live or sample:** with `NARRO_PROGRAMS_API_KEY` set the app calls Narro. Without it, investor and customer lists come from `src/lib/sample.ts`.

Other scripts:

- `npm run typecheck` checks the app and the harness.
- `npm run build` builds the app.

### How a call moves

```
screen (client component)
  -> fetch /api/...          cookie session, no API key
    -> src/app/api/.../route.ts
      -> src/lib/portal.ts   or src/features/<feature>/server.ts
        -> narro.ts          Authorization: Bearer <founder token or partner key>
          -> Programs API
```

- **Founder tokens:** the browser never sees the partner key or a founder token. `src/lib/portal.ts` mints a founder token with `createFounderToken` and caches it until `refresh_after`. Concurrent mints for the same founder share one request. It also keeps what the mint said (`founder_state`, `missing_fields`) for the onboarding checklist.
- **Errors:** API errors reach the screen as the message plus `(code)`, `Next: <hint>` and the request id.
- **Feature catalogue:** `/catalog` redirects to `/matches`. Every feature is a tab.

## Navigation

`src/components/shell.tsx` draws two rows.

**Workspace** (the signed-in seat):

| Tab | Route | What it is |
| --- | --- | --- |
| Overview | `/overview` | Counts, first tier A matches, matching status, open introductions |
| Investors | `/investors` | Directory from `GET /me/investors`. A row opens `/investors/[id]` |
| Customers | `/customers` | Customer targets. Request or withdraw an introduction on the row |
| Pipeline | `/pipeline` | Cards you have touched, plus every introduction and its status |
| Ask | `/ask` | One question for this seat, then useful / not useful |
| Ask Narro | `/ask-narro` | Personalised answers from Narro's assistant: states with polling, cancel, retry, regenerate, follow-ups, history |
| Modules | `/modules` | Cohort modules. Open one to load its materials |
| Profile | `/profile` | Account link and the seat profile you submit |

**Program** (the rest of the API, same seat or the partner key):

| Tab | Route | What it is |
| --- | --- | --- |
| Onboarding | `/onboarding` | Connect a founder, send the company profile, then the readiness checklist |
| Matches | `/matches` | Shorter masked lists, a new match run, and the status catalog |
| Network | `/network` | One graph of routes, rooms, gaps, and a path to a person |
| Events | `/events` | List, create, rename, register, cancel |
| Records | `/records` | Deep dives, pitches, screenings, meetings |
| Rounds | `/rounds` | List, start, change (If-Match), end |
| Intake | `/intake` | Send a metric or a document, then read the receipt until it settles |
| Roster | `/roster` | Update this seat only, issue a code, revoke that code |
| Deliverables | `/deliverables` | Cohort submissions, one seat’s submissions, create a module |
| Webhooks | `/webhooks` | Endpoints, deliveries, replay. Secrets are redacted on the page |
| Billing | `/billing` | Intro charges and cohort usage |
| Resources | `/resources` | Notes on what the API does and does not return |
| Connect | `/connect` | Whether a key is set, and how to point the app at Narro |

Counts on Investors, Customers, and Pipeline come from `GET /api/bootstrap`, which reads the three lists plus open introductions. The pipeline badge prefers the number of open introductions.

## Investors

List: `src/components/investors-board.tsx`, `src/app/api/investors/route.ts`, `listInvestors` in `src/lib/portal.ts`.

Filters for type, tier, cheque, sector, geography, and status run in the browser on the page that was loaded. **Topic** is sent to `GET /me/investors?topics=` when you leave the field or press Enter. Do not send it on every keystroke. The filter is `topics` (plural): an unknown query parameter such as `topic` is refused with a 400.

Record: `src/app/(portal)/investors/[id]/page.tsx` and `src/components/investor-record.tsx`.

The page is the place a founder reads one investor and asks for an introduction. The rail is the intro. The main column is the research. Sections, and the call that fills each one:

| Section | Call |
| --- | --- |
| Name, role, firm, tier, stages, sectors, cheque, city, why matched, warm intro | `GET /me/investors/{id}` |
| Recent deal in Signals | `recent_deals` on that same profile. City is read from `location`, not only `geography` |
| Research pulse counts | topics, activity, similar, and posts, plus how many profile fields came back |
| Narro fit ring, what holds it up, what holds it down, factor bars | `GET /me/investors/{id}/fit` |
| Signals | `news` on the profile, plus `GET /me/investors/{id}/activity` |
| What to say | `opening_line` on the profile, or the note in the intro form. Copy does not send anything |
| Their posts | `GET /me/investors/{id}/posts` |
| What they care about | `GET /me/investors/{id}/interests`. Pressing one filters posts already loaded |
| Similar on your list | `GET /me/investors/{id}/similar` |
| Articles and video | `GET /me/investors/{id}/content` (same shape as posts; the record page loads posts on open) |
| Background, profile, funding | fields on `GET /me/investors/{id}`: bio, thesis, headline, website, regions, fund size, founding year, investment count, portfolio, education, roles |

Client functions are in `narro.ts`. The route that fans out the reads is `src/app/api/investors/[id]/research/route.ts` (`src/lib/investor-research.ts`). `?part=reads` loads interests, topics, activity, similar, and fit together. `?part=posts` and `?part=content` are separate because they cost more on a live key.

The page does not invent a fit score, a post, or a topic. A missing route is shown as “not on the API yet.” An empty list is “nothing collected yet.”

**What the research routes return:** all seven (interests, topics, activity, similar, fit, posts, content) answer 200 in the sandbox with synthetic rows (checked by `npm run check`). In live they depend on Narro's research for that investor and can be empty. They are in the OpenAPI but not yet on the docs site.

Do not render email, phone, street, postal code, map pin, Twitter or other handles, notes, interaction history, or internal scores. `investor-research.ts` strips those keys if a payload includes them. Website links that are booking, messaging, social, or link shorteners are dropped.

`src/components/investor-drawer.tsx` is the older side panel. The list no longer opens it. Change the record page, not the drawer.

## Introductions

An introduction is `POST /me/intros`. The note must be 20–1500 characters. The target must already be on that founder’s list.

While an introduction is open, the same person cannot be requested again. Open means it is not accepted, declined, rejected, withdrawn, expired, or otherwise closed. The row, the record page, customers, and the pipeline all read `GET /me/intros` (and `GET /me/intros/{id}` while a drawer or page is watching one). Withdraw is `POST /me/intros/{id}:withdraw`, and only when `withdrawable` is true.

A founder can have 5 open introductions and 10 in 30 days. The server checks that in `requestIntro` (`src/lib/portal.ts`) before it calls Narro. The rules live in `src/lib/engagement.ts`. The browser hook is `src/components/use-engagement.ts`. It refetches while any introduction is open, and when the tab becomes visible.

Accept and decline are not founder calls. Narro sends signed links to the connector and the investor (`POST /connector/intros/{id}:accept|decline` and `POST /investor/intros/{id}:accept|decline` on the public base, no partner key). This app only reads the status that comes back.

Pipeline moves are `PATCH /me/pipeline`. Investor cards (`mtc_…`) use `not_contacted`, `intro_requested`, `meeting_booked`, `in_diligence`, `committed`, `passed`. Customer cards (`tgt_…`) use `not_contacted`, `intro_requested`, `in_conversation`, `won`, `passed`. Sending a customer status for an investor returns “The request is not valid.”

## Network

`/network` draws one graph. `src/features/network/server.ts` action `compose` runs the questions you ask. The first paint runs meet-first, introducers, rooms, gaps, and changes. **Fit this raise** adds raise-pathway and sends `amount`. **Trace the path** adds path and sends `target_id`.

`target_id` is an `inv_…` id from an earlier network answer, or an organization name. It is not the `mtc_…` id on the investor list.

`src/features/network/model.ts` turns every answer into nodes and edges. If Narro sends `graph.nodes` and `graph.edges`, those are used. Results that are not already linked are drawn from the company to the person, room, or gap. Warm edges are solid. Cold or proposed edges are dashed. Gaps are a broken line. The company node is the signed-in seat’s company.

`src/features/network/canvas.tsx` is the SVG. Drag a person to move them. Drag the background to pan. Scroll to zoom.

If one question is rate-limited, compose stops and does not fire the rest. Live network queries have a daily cap per cohort (`network_limit_reached`). Do not reload this page in a loop.

## Other screens

Each program tab is `src/features/<name>/server.ts` plus `view.tsx`, and `src/app/api/<name>/route.ts` is one line: `bindMember` (founder token) or `bindKey` (partner key, session still required). The screen posts `{ action, ...fields }` to that route. `FeatureFrame` draws the title and keeps the last JSON under “Last response,” with `token` and `secret` redacted. `Split` puts the list on the left and the action on the right.

| Screen | Auth | Actions | Endpoints |
| --- | --- | --- | --- |
| Matches | founder token | `investors`, `customers`, `create`, `statuses` | `GET /me/matches/investors`, `GET /me/targets/customers`, `POST /matches`, `GET /me/statuses` |
| Events | founder token for list, get, register, cancel. Partner key for create and change | `list`, `get`, `create`, `change`, `register`, `cancel` | `GET/POST/PATCH /events`, registrations |
| Records | founder token | `deep-dives`, `pitches`, `screenings`, `meetings` | `GET /deep-dives`, `/pitches`, `/screenings`, `/meetings` |
| Rounds | founder token | `list`, `start`, `change`, `end` | `GET/POST /rounds`, `PATCH /rounds/{id}` with `If-Match`, `POST /rounds/{id}/end` |
| Intake | partner key | `metric`, `get`, `document` | `POST /intake`, `GET /intake/{id}`, `POST /intake/documents` (multipart) |
| Roster | partner key | `upsert`, `details`, `issue`, `revoke` | `PUT /cohorts/current/roster` sends **only the signed-in seat**, not the whole cohort. `POST /cohorts/current/codes:issue`, `POST /codes/{id}:revoke` |
| Deliverables | partner key for the cohort list and creating a module. Founder token for one seat | `cohort`, `mine`, `one`, `module` | `GET /cohorts/current/deliverables`, `GET /modules/{id}/deliverables`, `GET /deliverables/{id}`, `POST /modules` |
| Webhooks | partner key | `list`, `events`, `create`, `replay` | `GET/POST /webhooks`, `GET /webhook-events`, `POST /webhook-events/{id}:replay` |
| Billing | partner key | `charges`, `usage` | `GET /billing/intro-charges`, `GET /cohorts/current/usage` |

Ask (`src/components/ask-board.tsx`, `src/app/api/ask/route.ts`) posts the question to `POST /founders/{ref}/query` and feedback to `POST /founders/{ref}/query/{id}/feedback`. Feedback stays disabled until the answer has an id.

A screen that says the key lacks a scope is working. Show that error. Do not hide the button. A test key holds every partner scope (24); a live key carries the scopes it was made with. Trust the response.

## Ask Narro

Ask Narro lets a founder ask Narro's assistant a question in their own words, inside your app, and get the answer they would get on thenarro.com: personalised to their company, matches and network. It is read-only through the API. The answers also appear in the founder's Narro chat; there is one shared memory.

It needs the **founder token**. A partner key alone can ask list questions ("list my investors") but an open question gets `403 founder_token_required`. The minting key needs the `queries.ask` scope. `{ref}` is the founder's account ref (`acc_...`, from `getAccount`).

| Function in `narro.ts` | Call | Answer |
| --- | --- | --- |
| `askNarro(token, { ref, text, thread_id? })` | `POST /founders/{ref}/queries` | `200` with the answer within about 6 seconds, else `202` with the id |
| `getNarroAnswer(token, { ref, query_ref })` | `GET /founders/{ref}/queries/{query_ref}` | `202` while `queued` or `working`, `200` when done |
| `listNarroAnswers(token, { ref, thread_id?, limit?, cursor? })` | `GET /founders/{ref}/queries` | History, newest first |
| `cancelNarroAnswer(token, { ref, query_ref })` | `POST .../queries/{query_ref}:cancel` | `200` `cancelled` |
| `retryNarroAnswer(token, { ref, query_ref })` | `POST .../queries/{query_ref}:retry` | Same id: `200` or `202` |
| `regenerateNarroAnswer(token, { ref, query_ref })` | `POST .../queries/{query_ref}:regenerate` | A new id, `regenerated_from` names the old one |
| `feedbackNarroAnswer(token, { ref, id, rating })` | `POST /founders/{ref}/query/{id}/feedback` | `up` or `down` |

`waitForNarroAnswer(token, ref, answer)` polls until the question is final, waiting `retry_after_seconds` between polls.

- **States:** `queued`, `working`, `answered` (show `answer_text`, Markdown), `failed` (`failure.code`, `failure.message` for the founder, `failure.next_step`: `retry`, `rephrase`, `complete_profile` or `contact_support`) and `cancelled`. A slow or failed answer is a state, never an HTTP error.
- **Get the answer:** poll, or wait for the `query.completed` webhook (`data.object_id` and `data.state`, then GET the question). A client timeout never loses the answer: the work goes on, and the answer is there the next time you poll or list.
- **Follow-ups:** every answer has a `thread_id`. Send it with the next question to stay in the conversation. Without it a new conversation starts.
- **Incomplete profile:** an answer can carry `notice.code = company_profile_incomplete` and `notice.missing`. Show it, send the fields (see the company profile), then ask again.
- **Sandbox:** answers come from synthetic data, without a model; there are no limits. `[slow]` in the question makes it take 20 seconds (cancel it), `[fail]` makes the first attempt fail (retry it).
- **Live:** up to 100 questions a minute and 2,000 a day per founder, a safety ceiling; retries and regenerations count. Over it: `429 rate_limited` with `Retry-After`.

The screen is `src/features/ask-narro/view.tsx` (route `/ask-narro`), with `server.ts` and `src/app/api/ask-narro/route.ts` (`bindMember`, actions `ask`, `get`, `list`, `cancel`, `retry`, `regenerate`, `feedback`). It asks a question, shows the state and polls after `retry_after_seconds`, offers Cancel while it works, Retry when it failed or was cancelled, Regenerate and Useful / Not useful on an answer, keeps follow-ups in the same thread, lists the history and shows the incomplete-profile notice. An error shows the code and the `next_step`. The earlier Ask screen (`/ask`) uses the older `POST /founders/{ref}/query`.

## Copying one feature

1. Copy `narro.ts` to your server. Do not import it from a client component.
2. Copy `src/features/<feature>/server.ts`, `view.tsx` and `src/app/api/<feature>/route.ts`.
3. Keep `src/features/bind-route.ts`, `feature-frame.tsx` and `record-list.tsx` if the screen uses them.
4. For investors, introductions and pipeline, start from `src/lib/portal.ts`, `src/lib/engagement.ts`, `src/lib/investor-research.ts` and the components named above. Those are not inside `src/features`.
5. Mint the founder token on your server and pass it into the founder functions. Partner-key calls omit it.

Public routes (magic link, redeem, connector and investor intro replies) are called with no credential, on `https://api.thenarro.com/public/standard/v1`. Do not call accept or decline from your server: those links are for the person Narro emailed.

## Layout

Authenticated pages use the existing shell: ink `#14202b`, green `#0f6e56`, 16px gutters, cards in `panel` / `table-card`. A list of equal items is a wrapping grid. A page with a primary column and a rail is a two-column grid (the investor record, pipeline, and the feature `Split`). Do not put the network canvas inside a card gallery.

## Files an agent should open first

| Question | File |
| --- | --- |
| Which endpoint function? | `narro.ts` |
| What works, what does not, live differences | `docs/endpoint-report.md` (`npm run check`) |
| Founder onboarding, company profile, readiness | `src/features/onboarding/server.ts` |
| Live or sample, token cache, intros, pipeline, profile mapping | `src/lib/portal.ts` |
| When an intro blocks another request | `src/lib/engagement.ts` |
| Investor page sections | `src/components/investor-record.tsx` |
| Research routes and private-field stripping | `src/lib/investor-research.ts` |
| Tabs | `src/components/shell.tsx` |
| Seats | `src/lib/founders.ts` |
| One program feature | `src/features/<name>/server.ts` then `view.tsx` |
| Network graph | `src/features/network/model.ts`, `canvas.tsx`, `server.ts` |
