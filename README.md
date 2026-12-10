# Programs reference (Partner API v2)

A sandbox-only partner demo for **Narro Partner API release 2.0**. It is a Next.js app, a one-file client (`narro.ts`) and a check harness that show how a partner builds a founder experience on the API: profile, documents, round, matches, acting on them, and statuses by webhook.

| | |
| --- | --- |
| Status | As of 2026-12-10 on branch `v2-update`. Not merged, not deployed. API release 2.0 is built on the OM branch `feat/opp-p` and not released yet. |
| Scope | Shows only working, intended features: the founder flow below plus the program features that are still supported (roster and codes, modules and deliverables, records, intake, billing, Ask Narro, pipeline). Nothing removed or deprecated is called or shown. |
| Data | Sandbox only. Every name, id and value is fictional (companies are "(sample)"). Answers carry `synthetic: true`. |
| Base URL | `https://api.thenarro.com/public/standard/v1` (the URL and the `standard.v1` contract are unchanged in 2.0). |
| Docs | Partner Hub docs (they need a partner sign-in): <https://partner.thenarro.com/docs>, with the pages under `/docs/programs/<page>` (errors, webhooks, sandbox, endpoints, pairs, intake, records, changelog). The public site docs are private; do not use them. |
| OpenAPI | `GET /public/standard/v1/openapi.json` needs a partner key (no credential is `401`): `curl -H "Authorization: Bearer $NARRO_PROGRAMS_API_KEY" "$NARRO_PROGRAMS_API_BASE_URL/openapi.json"`. The checks fetch it the same way. |

## Setup

```bash
npm install
cp .env.example .env     # .env is gitignored
# edit .env: set NARRO_PROGRAMS_API_KEY to a SANDBOX key (narro_pk_test_...)
npm run dev              # next dev -p 3040
```

- Open <http://localhost:3040>. Do not use ports 3000, 8080 or 8081; other Narro apps use them.
- Create a sandbox key in the Partner Hub. Never print, log or commit a key, and never send it to a browser: the app calls Narro from the server only.
- Node 22.18 or newer (the harness runs TypeScript directly).

## Environment variables

| Variable | What it does |
| --- | --- |
| `NARRO_PROGRAMS_API_KEY` | Your partner key. Use a sandbox key (`narro_pk_test_...`) while you build; the key alone decides which data you reach. |
| `NARRO_PROGRAMS_API_BASE_URL` | `https://api.thenarro.com/public/standard/v1`. The same value for sandbox and live. |
| `NARRO_PROGRAMS_API_TEST_KEY` | Optional. A sandbox key for `npm run check`. Not needed when `NARRO_PROGRAMS_API_KEY` is already a test key. |
| `NARRO_WEBHOOK_SECRET` | Optional. The `whsec_...` signing secret of a webhook endpoint you registered elsewhere (for example in the Hub). The receiver verifies against it, and against the secret of any endpoint registered through this app. Server only: the secret is never sent to a browser. |

## The ten screens

Each screen mirrors a page of the Partner Hub docs (base `https://partner.thenarro.com/docs`; the Programs pages live at `/docs/programs/<page>`). The sign-in docs are at `/docs` itself. The Hub does not have dedicated pages yet for the opportunities, pilots and profile calls of release 2.0, so those screens point to the closest page; the contract for them is `docs/partners/PROGRAMS_API_V2.md` in the OM repo (branch `feat/opp-p`).

| # | Screen (route) | What it shows | Operations it calls | Docs page it mirrors |
| --- | --- | --- | --- | --- |
| 1 | Sign in (`/`) | Mint a founder token for a sandbox founder (company block and consent). | `createFounderToken` | [Founder access](https://partner.thenarro.com/docs) |
| 2 | Company profile (`/profile`) | Grouped, all-optional profile form with inline "needs X to unlock Y" from the readiness read. | `getMyCompany`, `updateMyCompany`, `getMyProfileReadiness`, `getMyRequirements` | [Records and rounds](https://partner.thenarro.com/docs/programs/records), [Endpoints](https://partner.thenarro.com/docs/programs/endpoints) |
| 3 | Documents (`/documents`) | Upload with a kind picker, per-file status, proposals to accept or decline. | `uploadDocument`, `listDocuments`, `getDocument`, `listDocumentProposals`, `acceptDocumentProposal`, `declineDocumentProposal` | [Intake and documents](https://partner.thenarro.com/docs/programs/intake) |
| 4 | Round (`/round`) | Create a draft, fix what `round_not_ready` names, activate; workspace, money records, requests to Narro. | `startRound`, `changeRound`, `activateRound`, `getRoundWorkspace`, `updateRoundWorkspace`, `listRoundInvestments`, `createRoundInvestment`, `listRoundRequests`, `createRoundRequest` | [Records and rounds](https://partner.thenarro.com/docs/programs/records) |
| 5 | Matches (`/matches`) | One feed with tabs: Introductions, Grants and programs, Pilots, Services. Cards show an image (logo, photo or initials), cited reasons, a deadline and the status of what the founder did. | `listOpportunities`, `getOpportunitiesStatus`, `listPairs`, `getPairsStatus`, `getOpportunity` | [Introduction pairs](https://partner.thenarro.com/docs/programs/pairs), [Matches](https://partner.thenarro.com/docs/programs/matches) |
| 6 | Act (on the Matches cards) | Request Intro on one match of a pair; application (save, then submit); pilot request; service request; dismiss with a reason. | `requestPairIntro`, `saveOpportunityApplication`, `submitOpportunityApplication`, `saveOpportunityPilotRequest`, `submitOpportunityPilotRequest`, `requestOpportunityService`, `dismissOpportunity` | [Intros and states](https://partner.thenarro.com/docs/programs/intros), [Introduction pairs](https://partner.thenarro.com/docs/programs/pairs) |
| 7 | Pilots (`/pilots`) | Pilots the founder qualifies for, detail, and their pilot requests with statuses. | `listPilots`, `getPilot`, `startPilotRequest`, `listPilotRequests`, `getPilotRequest`, `submitPilotRequest` | [Endpoints](https://partner.thenarro.com/docs/programs/endpoints) |
| 8 | Statuses (`/statuses`) | Intro, application, pilot and service request statuses with their labels. | `listIntros`, `listStatuses`, `getOpportunity` | [Intros and states](https://partner.thenarro.com/docs/programs/intros) |
| 9 | Webhooks (`/webhooks`) | Register an endpoint, verified receiver, event log, replay, trigger sandbox events. | `createWebhook`, `listWebhooks`, `deleteWebhook`, `listWebhookEvents`, `replayWebhookEvent`, `triggerSandboxEvent` | [Webhooks](https://partner.thenarro.com/docs/programs/webhooks), [Events](https://partner.thenarro.com/docs/programs/events) |
| 10 | Sandbox (`/sandbox`) | Reset the workspace and advance an intro so a reviewer can see every status. | `resetSandbox`, `getSandboxWorkspace`, `advanceSandboxIntro` | [Sandbox](https://partner.thenarro.com/docs/programs/sandbox) |

### Program screens (still supported, so they stay)

These are working, non-deprecated features of the API that are not among the ten design screens. They sit on the second row of the header. Program calls use the partner key; records and Ask Narro use the signed-in founder's token. All of it runs on the server.

| Screen (route) | What it shows | Operations it calls | Docs page |
| --- | --- | --- | --- |
| Pipeline (`/pipeline`) | The founder's cards and introduction requests; move a card by hand, withdraw a request. Investor cards only (customers are removed). | `listPipeline`, `updatePipelineItem`, `listIntros`, `withdrawIntro` | [Intros and states](https://partner.thenarro.com/docs/programs/intros) |
| Ask Narro (`/ask-narro`) | The founder's personalised answers: ask, poll, history, cancel, retry, regenerate, thumbs. A question always ends answered, failed or cancelled. | `getAccount`, `createQuery`, `getQuery`, `listQueries`, `cancelQuery`, `retryQuery`, `regenerateQuery`, `queryFeedback` | [Endpoints](https://partner.thenarro.com/docs/programs/endpoints) (guide: `docs/partners/ASK_NARRO.md` in the OM repo) |
| Roster and codes (`/roster`) | Add this seat to the roster, send details, issue a one-day access code, revoke it. | `loadRoster`, `updateFounderDetails`, `issueCodes`, `revokeCode` | [Founder access](https://partner.thenarro.com/docs) |
| Modules (`/modules`) | Modules on the key's cohort, their materials, and deliverables; create or delete a module. | `listModules`, `listModuleMaterials`, `createModule`, `deleteModule`, `listCohortDeliverables`, `listModuleDeliverables`, `getDeliverable` | [Endpoints](https://partner.thenarro.com/docs/programs/endpoints) |
| Records (`/records`) | Deep dives, pitches, screenings and meetings Narro keeps for the founder. | `listDeepDives`, `listPitches`, `listScreenings`, `listFounderMeetings` | [Records](https://partner.thenarro.com/docs/programs/records) |
| Intake (`/intake`) | Send a metric or a one-pager as a program intake record and watch its receipt. (Founder files go through Documents.) | `submitIntake`, `submitIntakeDocument`, `getIntake` | [Intake](https://partner.thenarro.com/docs/programs/intake) |
| Billing (`/billing`) | Intro charges and cohort usage (sandbox charges stay void). | `listIntroCharges`, `getCohortUsage` | [Endpoints](https://partner.thenarro.com/docs/programs/endpoints) |

## End-to-end flow

Profile, documents, round, matches, act, then statuses by webhook, all for a founder the partner created (an "API founder"). Narro sends such a founder no email: the partner reads the matches by API and webhook and draws its own UI.

Short path for a first run: put a sandbox key in `.env`, run `npm run dev`, sign in as a demo founder, fill the profile and upload a deck, start and activate a round (fix what `round_not_ready` lists), open Matches (when it is empty, the status read says what is missing), act on a card, register the webhook endpoint and send a sandbox event, then read Statuses.

1. **Sign in.** `createFounderToken` (company block and consent) creates the founder, their Narro account and company, and returns a founder token (15 minutes; refresh at `refresh_after`). The token stays on the server in the session cookie. Founder scopes: `portal.read`, `deliverables.write`, `intros.request`, `opportunities.act`.
2. **Company profile and readiness.** `updateMyCompany` writes the listing fields. `getMyProfileReadiness` says per field whether it is required, recommended or optional, why it matters, what it unlocks and the call that sends it. `getMyRequirements` lists what a feature still needs.
3. **Documents and proposals.** `uploadDocument` (pitch deck, financial statements, cap table) stores a typed file in the data room, which Narro scans and reads. Empty profile fields are filled at once (confidence 0.8 or more). Fields that already hold a value become proposals: `listDocumentProposals`, then `acceptDocumentProposal` or `declineDocumentProposal`. The webhook `document.review_ready` says proposals are waiting.
4. **Round.** `startRound` with `draft: true`, then `activateRound`. If it is not ready, the `round_not_ready` error lists what is missing (`missing[]`, each with the call that sends it); fix those and retry. `updateRoundWorkspace` and `changeRound` take `If-Match` with the `version` you read (a stale one is `409 version_conflict`). Money records: `createRoundInvestment`. Requests to Narro: `createRoundRequest`. An active round is what introduction pairs need.
5. **Matches.** One feed: `listOpportunities` (grants and programs, pilots, services; filter with `kind`) and `listPairs` (introductions: one or two investors, firms or angel groups at a time, each with checked reasons and the facts they cite). When a list is empty, `getPairsStatus` and `getOpportunitiesStatus` say what is missing. The API never returns an investor list, investor id or contact data.
6. **Act.** Introduction: `requestPairIntro` (Request Intro on a pair slot). Grant or program: `saveOpportunityApplication`, then `submitOpportunityApplication`. Pilot: `saveOpportunityPilotRequest`, then `submitOpportunityPilotRequest` (or `startPilotRequest` from the Pilots screen). Service: `requestOpportunityService`. Not interested: `dismissOpportunity`. Narro staff handle the resulting requests as they do for a founder on the platform.
7. **Pipeline.** `listPipeline` and `updatePipelineItem` keep the founder's own cards; `withdrawIntro` withdraws a request before it is made. A pair match is requested through `requestPairIntro`; `requestIntro` (`POST /me/intros`) accepts an investor only as the `match_ref` of an offered pair (anything else is `403 intro_target_not_on_list`).
8. **Statuses by webhook.** `intro.status_changed` and `opportunity.status_changed` carry ids and states only; fetch the object (`getOpportunity`, `listIntros`) for the rest. `listStatuses` gives the label for every status.

Conventions the client already follows: every write sends an `Idempotency-Key` (8 to 128 characters; results cached 24 hours; the same key with another body is `409 idempotency_conflict`); lists page with `limit` and `cursor` (`next_cursor` in the answer); enums are open, so tolerate values you do not know; money is `{ amount_minor, currency }` in the profile; show visible text as it comes (it carries an invisible per-founder watermark); images are only `image_url` or `initials`.

## Errors and rate limits

Errors are `application/problem+json` with a stable `code`. Branch on `code` and `status`; `title` and `detail` are for people. Actionable errors carry `field`, `detail`, a `send` list (what to send and with which call) and a `next_step`. `narro.ts` turns every failure into a `NarroError` (`code`, `status`, `requestId`, `retryAfter`, `missing`, `nextStep`). What the screens do with them: `401` (key or founder token refused) says to sign in again and re-mints the founder token once; `409` states what is missing (`round_not_ready` and `company_profile_incomplete` list `missing[]` and the call that sends each, with `feature`, `recommended` and the fix call; `program_facts_missing` names the four facts; `version_conflict` and `idempotency_conflict` say to read the state and retry); `410` shows the replacement (`replaced_by`). Every failure shows the code, the hints and the request id to quote. New in 2.0: `opportunity_not_offered` (403), `opportunity_closed` (409), `already_acted` (409), `program_facts_missing` (409), `investor_not_from_pairs` (422), `document_not_found` (404), `document_rejected` (422), and `round_not_ready` with `missing[]`.

The client retries only what cannot apply twice (reads and keyed writes), at most five attempts, honoring `Retry-After`, otherwise exponential backoff with jitter. A sandbox key is not rate limited; live limits are announced by Narro before they are enforced. Docs: [Errors and retries](https://partner.thenarro.com/docs/programs/errors), [Rate limits](https://partner.thenarro.com/docs/programs/rate-limits).

## Webhooks

Deliveries are signed. The example verifies every one in `src/app/api/webhooks/receiver/route.ts` before it records or acts on anything.

- **The signing secret stays on the server.** Narro returns a `whsec_...` secret once, when an endpoint is created. This app's server keeps it in memory for the receiver (`src/features/webhooks/secrets.ts`) and strips it from every answer, so it is never in a page, a response or a client bundle. The console says so and shows no secret. For your own deployment, keep the secret in the server environment as `NARRO_WEBHOOK_SECRET` (or a secret store). Memory is lost on restart: register the endpoint again, or set the variable.
- **The challenge.** The endpoint is verified while it is being created, before the secret is returned, so the receiver echoes `endpoint.verification` challenges (they carry nothing to act on) and checks the signature of that one when a secret is already known. Every other delivery needs a valid signature.

- **Signature.** Header `Narro-Signature: t=<unix seconds>,v1=<hex>`. The `v1` value is the HMAC-SHA256, in hex, of `<timestamp>.<raw body>` with your `whsec_...` secret. During a secret rotation the header carries one `v1` per live secret (new first); accept a match on any of them. Verify against the raw body, compare in constant time and reject a timestamp more than 5 minutes from now.
- **Other headers.** `Narro-Timestamp` (the same as `t=`), `Narro-Event-Id` (`evt_...`) and `Narro-Schema-Version`.
- **Deduplicate on the event id.** Narro retries; the same event id can arrive again. Take it from the signed body's `id` (it must equal `Narro-Event-Id`), record it durably, answer 2xx within 10 seconds, then process.
- **Endpoint verification.** A new endpoint is `pending_verification`. Narro posts a signed `{ "type": "endpoint.verification", "challenge": "..." }`; answer 2xx within 10 seconds echoing the challenge (`{"challenge":"..."}` or the bare text). Only then is it active.
- **Events the console shows** (a subset of what an endpoint can subscribe to; at most 20 per endpoint). Founder flow: `pair.offered`, `pair.reminder`, `opportunity.offered`, `opportunity.closing`, `opportunity.reminder`, `opportunity.status_changed`, `intro.status_changed`, `document.review_ready`, `document.processed`, `round.status_changed`, `round.updated`, `round.request_updated`; program: `deliverable.status_changed`, `account.provisioned`, `intake.processed`, `query.completed` and the other non-deprecated types. `data` carries ids and states only, never a name, reason, image or contact data. Each event is turned into a refresh of the matching screen.
- **Sandbox.** `triggerSandboxEvent` sends any of these to your endpoint; `replayWebhookEvent` re-sends a logged one.

Docs: [Webhooks](https://partner.thenarro.com/docs/programs/webhooks), [Events](https://partner.thenarro.com/docs/programs/events).

## Removed in 2.0 (do not call)

These answer `410` or are gone. The demo calls none of them and `narro.ts` has no function for them.

| Removed | Answer | Use instead |
| --- | --- | --- |
| Investor directories and lists: `GET /me/investors`, `GET /me/matches/investors`, `POST /matches`, `GET /me/investors/{ref}/similar` | `410 investor_lists_removed` | `listPairs` |
| Investor research reads: `GET /me/investors/{ref}`, `.../interests`, `.../topics`, `.../posts`, `.../content`, `.../activity`, `.../fit` | `410 investor_lists_removed` | `getPair` (each match carries its reasons and the facts they cite) |
| Network routes: `POST /network/path`, `/rooms`, `/gaps`, `/meet-first`, `/introducers`, `/raise-pathway`, `/changes` | `410 investor_lists_removed` | `listPairs` |
| Customers: `GET /me/customers`, `GET /me/customers/{ref}`, `GET /me/targets/customers` (and their screens) | `410 customers_removed` | `listPilots`, or `listOpportunities` with `kind=pilot` |
| Questions that list investors (`POST /founders/{ref}/query`) | `410 investor_lists_removed` | `listPairs` |
| Introductions to an investor that is not on a pair | `403 intro_target_not_on_list` | `requestPairIntro` |
| Events `matches.published`, `matches.updated` (no longer sent) | none | `pair.offered`, `opportunity.offered` |
| Events (`GET/POST /events`, registrations) and widget tokens: closed products (owner decision 2026-11-13) | `403 product_unavailable` for every key | none; the webhook types `event.added`, `event.changed`, `registration.*` are not offered either |
| MCP tools `answers.investors`, `answers.investor`, `answers.customers`, `answers.customer` | error result | `pairs.list`, `pairs.get`, `pilots.list`, `pilots.get` |

Deprecated (still answer, with `Deprecation` and `Link: rel="successor-version"` headers; at least 90 days notice before a sunset): `GET /me/matches/status`, `GET /cohorts/{id}/founders/{founder_id}/matching`, `POST .../matching:refresh` and the event `founder.matches_ready`. Use `getOpportunitiesStatus`, `getPairsStatus`, `pair.offered` and `opportunity.offered`. `POST /intake/documents` stays for program intake records only; founder files go through `uploadDocument`.

Why each earlier screen went or stayed: investors, research, network and customers went because the API removed them (410). Events went because Events is a closed product (403 `product_unavailable`). Records, roster and codes, modules and deliverables, billing, intake and Ask Narro are supported and not deprecated, so they are back, updated to v2 (partner-key calls and founder-token calls separated, errors showing what is missing). The old overview, resources and connect pages only wrapped removed features and are gone.

## Checks

```bash
npm run typecheck   # tsc for the app and for scripts/
npm run build       # next build
npm run check       # the harness (scripts/check-endpoints.ts)
```

`npm run check` walks the sandbox with a **sandbox key only**. It reads `NARRO_PROGRAMS_API_TEST_KEY` (or `NARRO_PROGRAMS_API_KEY` when that is a test key), refuses to run with anything that is not `narro_pk_test_`, fetches the OpenAPI document with the key (`getOpenApiDocument`, `GET /openapi.json`; it needs a partner key), never prints a key or a token, and writes `docs/endpoint-report.md`. It writes data (founders, rounds, requests, webhooks) into the key's sandbox workspace, which Narro erases after the key goes unused. **Never run it, or this app, against production without a sandbox key.** Environment variable `CHECK_ONLY=<area>` limits a run to one area.

## Files to open first

1. `narro.ts`: the client. One exported function per `operationId`; founder calls take the founder token first. Read the error class and the retry rules at the top.
2. `.env.example`: the four variables (two required, two optional).
3. `src/lib/nav.ts`: the screens and their routes (the header shows both rows).
4. `src/features/`: one folder per screen, with its server actions (`bind-route.ts` is the shared POST route).
5. `src/lib/session.ts` and `src/lib/founder-token.ts`: how the founder token is held server-side.
6. `src/app/api/webhooks/receiver/route.ts`: signature check and event-id deduplication.
7. `scripts/check-endpoints.ts`: the harness. `docs/endpoint-report.md`: its last output.
8. The v2 contract: `docs/partners/PROGRAMS_API_V2.md` in the OM repo on `feat/opp-p`, and the Partner Hub docs above.
