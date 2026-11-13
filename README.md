# Programs reference

A Next.js example of a program client for the [Narro Programs API](https://thenarro.com/docs/api/programs/endpoints). Base URL: `https://api.thenarro.com/programs/v1`. Contract: `standard.v1`.

It is a reference, not a production app. Sign in as a demo seat, walk every screen, and copy the files for the feature you want. The partner key and founder tokens stay on the server.

## Run

```bash
npm install
cp .env.example .env
npm run dev
```

Open http://localhost:3040. The dev server is port **3040**.

Sign in as the operator `operator@example.test`, then use **View as** to switch seats. Or sign in directly as a seat. Seats are `EX-01` through `EX-10`, `alex.rivera@example.test` through `drew.alvarez@example.test`. Names and companies are fictional. They live in `src/lib/founders.ts`.

A signed-in seat is sent to `/investors`. The operator with no seat selected stays on the sign-in page.

## Environment

`narro.ts` reads only these two variables:

```
NARRO_PROGRAMS_API_KEY=
NARRO_PROGRAMS_API_BASE_URL=https://api.thenarro.com/programs/v1
```

`.env` is gitignored. Never print the key, commit it, or send it to the browser.

If `NARRO_PROGRAMS_API_KEY` is set, the app is in **live** mode: lists come from Narro and sample rows are not used. If it is unset, investor and customer lists use the local sample in `src/lib/sample.ts`. Restart the dev server after changing `.env`.

`PORTAL_SESSION_SECRET` signs the `portal_session` cookie. `.env.example` also lists older names (`NARRO_PROGRAMS_KEY`, `NARRO_PROGRAMS_API_BASE`, `PORTAL_DATA`). The client does not read those.

## How a call moves

```
screen (client component)
  -> fetch /api/...          cookie session, no API key
    -> src/app/api/.../route.ts
      -> src/lib/portal.ts   or src/features/<feature>/server.ts
        -> narro.ts          Authorization: Bearer <founder token or partner key>
          -> Programs API
```

The browser never sees the partner key or a founder token. `src/lib/portal.ts` mints a founder token with `createFounderToken({ program_email })` and caches it in memory until `refresh_after`. Concurrent mints for the same email share one in-flight request.

JSON calls use Node `http`/`https`, not the patched `fetch` inside Next.js. Multipart uploads (intake documents, deliverable files) use `fetch`.

Errors are `NarroError` with `status`, `code`, and `message`. A 429 waits only when `Retry-After` is 240 seconds or less. A longer wait is shown as “try again in N minutes.” Reloading does not shorten it.

`/catalog` redirects to `/matches`. Do not add a catalog page back. Every feature is a tab.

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
| Modules | `/modules` | Cohort modules. Open one to load its materials |
| Profile | `/profile` | Account link and the seat profile you submit |

**Program** (the rest of the API, same seat or the partner key):

| Tab | Route | What it is |
| --- | --- | --- |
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

Filters for type, tier, cheque, sector, geography, and status run in the browser on the page that was loaded. **Topic** is sent to `GET /me/investors?topic=` when you leave the field or press Enter. Do not send it on every keystroke. The deployed API does not accept `topic` yet; a value there can fail the list until that query exists.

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

**What the deployed profile actually returns today:** name, role, firm, type, tier, cheque min/max/range, stages, sectors, region and country, why matched, status, warm intro, `recent_deals`, `location` (including city), and `last_verified`. It does **not** return bio, thesis, headline, website, fund size, founding year, investment count, portfolio, news, hosted events, interests, or last post. The seven research routes return **404**. Topics and posts also stay empty on live investors until `research.dossier` is switched on in production. Test keys are meant to return made-up rows once those routes exist.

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

If one question is rate-limited, compose stops and does not fire the rest. Sandbox network queries have a daily cap. Do not reload this page in a loop.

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

A screen that says the key lacks a scope is working. Show that error. Do not hide the button. Scopes this sandbox key has been seen to refuse: events read/full, meetings, records, rounds, all `network.*`, and `request_not_permitted` on intake, roster load, codes, and widget tokens. The set can change. Trust the response.

## Copying one feature

1. Copy `narro.ts` to the server of your app. Do not import it from a client component.
2. Copy `src/features/<feature>/server.ts`, `view.tsx`, and `src/app/api/<feature>/route.ts`.
3. Keep `src/features/bind-route.ts`, `feature-frame.tsx`, and `record-list.tsx` if the screen uses them.
4. For investors, introductions, and pipeline, start from `src/lib/portal.ts`, `src/lib/engagement.ts`, `src/lib/investor-research.ts`, and the components named above. Those are not inside `src/features`.
5. Mint the founder token on your server. Pass `founderToken` into the `narro.ts` function. Partner-key calls omit it.

`narro.ts` is one function per endpoint. Path params come from the argument object by name. Query names are declared on the function. Writes send `Idempotency-Key`. Public routes (magic link, redeem, connector and investor intro replies) set `anon` and `pub` and use `https://api.thenarro.com/public/standard/v1` with no credential. Do not call accept or decline from this server. Those links are for the person Narro emailed.

## Limits

Sandbox and live share the same limit behavior. A test key is synthetic and free. It is not unlimited, except where Narro’s own docs say a new read is unlimited on test keys.

Do not run the full endpoint list, reload every page at once, or mint a founder token per request. Normal use reuses one cached token per seat. Network questions stop on the first rate limit. Opening an investor record calls the profile, five research reads, and posts. When those routes exist on a live key, posts and content cost more than the other reads (3 points versus 1 or 2, inside a 600-point daily allowance per founder). Do not prefetch posts for every row of the list.

## Layout

Authenticated pages use the existing shell: ink `#14202b`, green `#0f6e56`, 16px gutters, cards in `panel` / `table-card`. A list of equal items is a wrapping grid. A page with a primary column and a rail is a two-column grid (the investor record, pipeline, and the feature `Split`). Do not put the network canvas inside a card gallery.

## Files an agent should open first

| Question | File |
| --- | --- |
| Which endpoint function? | `narro.ts` |
| Live or sample, token cache, intros, pipeline, profile mapping | `src/lib/portal.ts` |
| When an intro blocks another request | `src/lib/engagement.ts` |
| Investor page sections | `src/components/investor-record.tsx` |
| Research routes and private-field stripping | `src/lib/investor-research.ts` |
| Tabs | `src/components/shell.tsx` |
| Seats | `src/lib/founders.ts` |
| One program feature | `src/features/<name>/server.ts` then `view.tsx` |
| Network graph | `src/features/network/model.ts`, `canvas.tsx`, `server.ts` |
