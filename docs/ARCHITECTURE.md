# Robis architecture

The long version. [The README](../README.md) is the short one.

This document is the reasoning behind the code: what was chosen, what was
rejected, and what the trade-off was. Every claim here is checkable against
the repository, and the screenshots are captured from the running app by
`bun run screenshots`.

Image paths below are relative to the repository root.

## See the interesting parts

### Live updates

Open the board in two windows. Create an issue in one and it appears in the
other with no reload: the WebSocket event triggers a reconcile directly, so
propagation is immediate rather than waiting on a poll.

![Realtime](../imgs/05-realtime.webp)

The presence bar counts distinct people, not tabs, so two windows signed in as
the same account correctly read `1 online`.

### Issues, comments and mentions

Click a card to open the issue: status, priority and assignee are editable
inline, and the title edits in place.

![Issue detail](../imgs/10-issue-detail.webp)

`@handle` in a comment resolves against workspace members and produces a
notification, delivered by the background worker rather than inline, so a slow
or failing delivery cannot make posting a comment slow or fail.

![Notification inbox](../imgs/11-notification-inbox.webp)

The inbox above is showing a nudge rather than a mention, for an honest reason:
mentioning yourself is not a notification, and the default seed is a single
account, so there is nobody to mention. Run `bun run db:seed --team` and
mention a teammate to see that path. The rules themselves are covered by
[`mentions.test.ts`](../tests/mentions.test.ts) and
[`queue.test.ts`](../tests/queue.test.ts).

### Issue descriptions and the activity trail

The issue detail page edits its description in place. Plain text with line
breaks preserved, not Markdown: claiming to render Markdown and then only
handling some of it is worse than plainly not doing it. Two things in it do
mean something: checklist lines written as GitHub has them (`- [ ] Write
the migration`), which tick from the page (`features/issues/checklist.ts`),
and web addresses, which become links.

![Issue description](../imgs/22-issue-description.webp)

Every mutation writes an append-only audit row, and the workspace page renders
them.

![Activity feed](../imgs/20-activity-feed.webp)

Entries describe themselves from payloads recorded at the time rather than by
joining the rows they mention, so the trail stays truthful after an issue is
deleted or a member renamed. The status-change entry above still names its
issue because the key was stored with the event, not looked up.

### Account recovery

Forgotten passwords and address confirmation, both built on the same one-time
token.

![Forgot password](../imgs/24-forgot-password.webp)

The confirmation never says whether the address has an account:

![Link sent](../imgs/25-forgot-password-sent.webp)

**Mail is sent by the worker.** The API queues a job naming the account, and
the worker issues the link and sends it over SMTP. With no `SMTP_HOST` it uses
the console driver, which prints the message to the worker's log, and
`bun run mail:start` runs a local SMTP inbox to send to instead:

```
  --- mail ------------------------------------------
  to:      rohit@robis.test
  subject: Reset your Robis password
  ---------------------------------------------------
  Open this link to choose a new one:
  http://localhost:3000/reset-password?token=...
```

In production the API and the worker **refuse to start** with no mail driver
configured rather than fall back to the console driver, because that would
mean nobody receives a reset link and anyone with log access could take over
any account. See
[Mail is a port, and production refuses the console driver](#mail-is-a-port-and-production-refuses-the-console-driver).

![Address confirmed](../imgs/27-verify-email.webp)

Verification records that the address reaches you. Everyday work is not
gated on it: an unconfirmed account works normally. A confirmed address is
asked for only where an address is what counts: publishing release notes
or a changelog anyone can read, being a server operator for the health
figures, and receiving invitations or account-change mail by email. Since
sign-up became email first (below), a new account starts confirmed.

### Your account

![Account](../imgs/23-account.webp)

Change your display name, password or email address, and see every browser
signed in to your account, signing out any one of them or all the others.
Two-factor sign-in, passkeys, API tokens, a download of your account and
its deletion are here too. Sessions are server-side, so revoking one takes
effect on the next request rather than waiting for a token to expire.

Changing a password requires the current one even though you are already
signed in (a stolen session should not be upgradeable into permanent account
takeover) and revokes every session including your own, issuing a fresh one.
If the password is being changed *because* a token leaked, sparing the current
session would defeat the exercise.

### Deleting things

Every entity has a trash control (workspace, project, issue, document,
comment, membership, notification) behind a confirmation that names what
cascades rather than asking a generic "are you sure?". Cancel takes focus when
the dialog opens, so a stray Enter deletes nothing.

The controls resolve against the same permission matrix the API enforces, so a
hidden button and a refused request always agree. On the board, deletes go
through the offline mutation queue like every other write: remove an issue with
no network and the removal queues, flushes on reconnect, and a `404` counts as
success because the desired state already holds.

### Search

Full-text search across issues, comments, documents, chat messages, space
threads and their replies, and meetings, scoped to one workspace and to
what you are allowed to read.

![Search](../imgs/18-search.webp)

### Managing people

Invite by email, change roles, remove members. The controls mirror the server's
rules rather than reimplementing them: an admin sees no option to promote
someone to owner, and the last owner has no remove button.

![Members](../imgs/19-members.webp)

### Themes

Each workspace picks its own theme, and everyone in it sees the same one.
Nine palettes (`shared/contracts/src/themes.ts`), four of them light,
Paper among them; a new workspace starts on Midnight, dark with a lime
accent. The public pages wear Paper's values.

![Daylight theme](../imgs/13-theme-daylight.webp)

Colours resolve through CSS variables, so switching is a variable swap rather
than a class rewrite. Only surfaces and the accent are themed. Status colours
stay fixed, because a red that shifts per workspace is a red nobody learns to
read.

### Nudges and guides

A background scan looks for people who could use a prompt: no workspace yet, a
project with no issues, a workspace with no documents. Clicking one opens a
short guide that ends in a button which does the thing.

![Guide page](../imgs/15-guide-page.webp)

The interesting constraint is not sending them: one nudge per person per scan,
and a weekly bucket in the dedupe key so the same prompt cannot arrive twice in
a week but *can* come back later if nothing changed.

### Collaborative documents

Create a document from the workspace page and open it in two windows. Both
edit the same paragraph at once, and **both edits survive**: this is a Yjs
CRDT, so the server never picks a winner.

![Collaborative document](../imgs/08-document-collab.webp)

Issue fields merge under last-write-wins, which is fine for a status but
catastrophic for prose: two people typing in the same sentence would lose one
of the changes. Documents are the one place that genuinely needs a CRDT, which
is why they are the only place one is used.

### Working offline

On the board, cut the network (DevTools → Network → Offline, or turn off
Wi-Fi). The board keeps working: it renders from IndexedDB rather than
fetching.

Create issues with no connection. They appear immediately, outlined in amber
and marked **Unsynced**, and the header counts what is waiting.

![Unsynced issues](../frontend/public/shots/offline.webp)

Reconnect and the queue drains by itself. The placeholder keys become real
`REL-8` / `REL-9` and the amber outlines clear.

![After reconnect](../frontend/public/shots/reconnected.webp)

Reload the page while still offline and the board comes back: a service worker
serves the app shell from cache, and the issue store and mutation queue are read
from IndexedDB.

![Offline cold reload](../imgs/09-offline-cold-reload.webp)

**Scope, honestly:** the board is the offline-capable route. Other pages still
fetch and will show the offline fallback if visited cold with no connection.
The service worker is network-first for navigations and cache-first for
fingerprinted assets; API and WebSocket traffic is never cached, because those
responses depend on who is asking.

### Metrics

The API and the gateway serve Prometheus text at `/metrics` on a port of
their own, apart from the public one, bound to `127.0.0.1` by default
(`METRICS_PORT` and `REALTIME_METRICS_PORT`, `METRICS_HOST`); `/health`
stays on the public port. No scraper required to look, from the same machine:

```bash
curl -s localhost:9464/metrics | grep robis_http_requests_total
curl -s localhost:9465/metrics | grep robis_ws
```

The API reports request counts, a latency histogram and an in-flight gauge,
and each call to the ML service by outcome (it has no metrics of its own); the
gateway reports open sockets, document rooms, fan-out deliveries and upgrade
outcomes; the worker (`:9467`, A5) reads the queue at each scrape (jobs due,
the oldest one's wait, dead letters, the audit stream's lag) and counts each
job's outcome and duration by kind; the MCP server (`:9466`, B6) counts
each tool call's duration and outcome, labelled only by tool name. Alert
rules over these are in
`deploy/prometheus/alerts.yml`, each with a promtool test that fires it and
one that must not, and a section in [RUNBOOK.md](RUNBOOK.md). One write reaching fifty subscribed sockets counts as fifty
deliveries, because that is the quantity that describes fan-out cost.

Two timings are also kept where the app can read them without a
Prometheus (Phase 6): fan-out latency, from an event's write to its reaching
the tabs that hear it (`robis_ws_fanout_latency_seconds`, measured across the
writer's clock and the gateway's), and sync lag, how long a change waited in
a browser's offline queue before it was accepted (`robis_sync_lag_seconds`,
on the browser's own clock, sent with the replayed write). Each process
counts them into fixed buckets per minute and adds them to the unlogged
`instrument_readings` table, so every instance's minutes add up; the
Insights page reads a day of them, with the job queue, as bucket edges
("within 250 ms"). Sync lag is the browser's word, so only accepted writes
by someone signed in count, never a replay, and at most thirty a minute
from one person. Server-wide figures go only to `HEALTH_OPERATORS`, since
anyone can sign up and own a workspace.

### Traces

Every service starts OpenTelemetry tracing (A5, `backend/telemetry`), and
sends spans over OTLP/HTTP to the collector `OTEL_EXPORTER_OTLP_ENDPOINT`
names; unset, tracing is off and costs next to nothing. W3C trace context
joins the services: the API continues a caller's `traceparent`, the MCP
server sends its tool call's on to the API, and every queued job keeps the
trace that queued it in its own `trace_parent` column (beside the payload,
which is what de-duplicates mail), so the worker's run is a child of the
request, and a job it queues is a child of that run. One comment that
mentions someone is one trace: the request, the notify job, and the mail job
that sends the email. Spans are named by route pattern and job kind and
carry ids and status codes, never what anyone wrote; the API's request
span carries the request id the response and log lines share. The write's
trace also travels beside the realtime event in the database notification,
so the gateway's fan-out to sockets is a span in it (browsers get the event
alone), and the API sends it to the ML service, whose request span (FastAPI's
own) continues it; that service exports with a small OTLP-JSON exporter
rather than the SDK's protobuf one. The web app's server is not traced: it
renders pages and calls the API from the browser, where nothing is sent.

### Logs

Every service writes one JSON object per line (A5): `time`, `level` by
name, `service`, `msg`, and, while tracing is on, the `traceId` and
`spanId` of the span it was written in, so a line leads to its trace and a
trace to its lines. With tracing off there are no ids to give, and the
request id is what joins a request's lines across the API and ML service. The
API's lines come from Fastify's logger in the same shape, each with the
request's `reqId` as well; its request and response lines are written
inside the request's span, not before it. The worker, gateway and MCP
server write through `log` in `@robis/telemetry/log`. Messages are the
code's words, never a user's: errors are logged by name, message and
stack. The command-line tools (migrations, roles, the audit seal and
erasure) still print plain text, as they are read by a person at a
terminal.

### Roles and permissions

The seed creates one account, so there is nothing to see in the role model out
of the box. To exercise it:

```bash
bun run db:seed --team
```

That adds an admin, a member and a guest (all `@robis.test`, same password).
Signing in as the guest shows the same board with the add-issue field and every
status dropdown gone, and the API returns `403` even if you send the request by
hand with `curl`.

The rules themselves are covered by
[`authorization.test.ts`](../tests/authorization.test.ts) regardless of what is
seeded.

---

## Commands

| Command                 | What it does                                  |
| ----------------------- | --------------------------------------------- |
| `bun run db:start`      | Provision and start the local Postgres        |
| `bun run db:stop`       | Stop it, keeping data                         |
| `bun run db:reset`      | Destroy the data directory and re-provision   |
| `bun run db:migrate`    | Apply the migration files                     |
| `bun run db:push`       | Diff the schema straight on (fast iteration)  |
| `bun run db:seed`       | Load demo data (one account)                  |
| `bun run db:seed --team`| Add an admin, member and guest for role demos |
| `bun run grant:owner`   | Make an account OWNER of every workspace      |
| `bun run release-notes:take-down <address>` | Take a public release page down for abuse, as an operator |
| `bun run dev:api`       | REST API on :4000                             |
| `bun run dev:realtime`  | WebSocket gateway on :4001                    |
| `bun run dev:web`       | Next.js client on :3000                       |
| `bun run dev:worker`    | Background job worker                         |
| `bun test`              | Full suite against a real Postgres            |
| `bun run typecheck`     | Typecheck every package                       |
| `bun run lint`          | Biome lint + format check                     |
| `bun run lint:fix`      | Apply safe lint and format fixes              |
| `bun run loadtest`      | Measure API throughput and realtime fan-out   |
| `bun run screenshots`   | Recapture every screenshot in these docs      |

Bootstrap yourself into a fresh database:

```bash
bun run grant:owner you@example.com "Your Name" your-password
```

If you *do* have Docker, `docker compose up -d` starts the same Postgres on the
same port; skip `db:start` in that case. The whole stack, every service from
its container image, is `docker compose -f deploy/compose.yaml up --build
--wait`; CI's `containers` job runs it and drives it with
`scripts/smoke/stack.ts`.

---

## Architecture

```
        ┌──────────────┐
        │   Next.js    │  React 19 · TanStack Query
        │    :3000     │  presence · offline board
        └──┬────────┬──┘
           │  reads/writes go to IndexedDB first
        ┌──▼───────────┐
        │  sync engine │  durable mutation queue
        └──┬────────┬──┘
   REST +  │        │  WebSocket
   cookie  │        │  (same cookie)
        ┌──▼───┐ ┌──▼──────────┐
        │ API  │ │  Realtime   │
        │:4000 │ │  gateway    │
        │Fastify│ │   :4001    │
        └──┬───┘ └──┬──────────┘
           │        │  LISTEN
     write │        │  robis_events
           └───┬────┘
        ┌──────▼───────┐
        │  PostgreSQL  │  :5433
        │              │  NOTIFY on commit
        └──────────────┘
```

```
frontend/       Next.js client
backend/
  api/          Fastify: routes, guards, mutations, uploads
  realtime/     Bun WebSocket gateway: fan-out, presence, document rooms
  worker/       Background job runner and handlers, audit stream, Sapha
  database/     Drizzle schema, migrations, event bus, audit trail, CRDT persistence
  auth/         Argon2 hashing, sessions, one-time links, two-factor, passkeys, tokens
  mailer/       Mail port and drivers
  metrics/      Prometheus registry
  telemetry/    OpenTelemetry tracing and JSON logs
  storage/      Uploaded files on local disk or an S3-compatible store; zip
  mcp/          MCP server: each tool a call to the API with the caller's token
shared/
  contracts/    Permission matrix, domain enums, wire contracts (@robis/shared)
  sync/         Offline store, mutation queue, reconciliation (@robis/sync)
robis-ml/       Duplicate detection, priority suggestions and a project planner (Python)
deploy/         Compose files, Dockerfiles, edge proxy, alert rules, ZAP rules
scripts/        Dev database, seeding, smoke tests, journeys, drills, deploy, docs checks
tests/          Integration tests against real Postgres
docs/           This document, the roadmap and the platform plan
```

The diagram leaves out the worker, the MCP server and the ML service: the
worker and the API share the job queue in Postgres, the MCP server calls
the API like any client, and the API calls the ML service.

`shared/contracts` is imported by the frontend and every backend service, so
changing an event shape or a request contract is a compile error everywhere
rather than a runtime surprise.

---

## Engineering notes

The product surface is deliberately ordinary. These are the parts that weren't.

### Non-members get 404, not 403

The obvious rejection for someone else's workspace is `403 Forbidden`. That
answer confirms the workspace exists, turning the endpoint into an oracle:
iterate over ids and the 403/404 split maps out the tenant space.

[`requireMembership`](../backend/api/src/plugins/authz.ts) returns **404** when there
is no membership row, and 403 only when a member lacks a specific permission,
at which point they already know the workspace exists.

### Keys that carry the workspace

Every query filters by `workspace_id`, but a key on one column alone would
still take another workspace's row: an issue could be filed onto a board in a
different workspace if a route forgot to check. So wherever one table of a
workspace points at another, a second key on `(workspace_id, column)` points
at the parent's `(workspace_id, id)`, and the database refuses the mismatch
whatever the code above it does. The plain key stays and keeps what happens
on delete; the twin only refuses. Migration
[`0220_workspace_bound_keys.sql`](../backend/database/migrations/0220_workspace_bound_keys.sql)
added 107 of them, and
[`workspace-bound-keys.test.ts`](../tests/workspace-bound-keys.test.ts) fails
when a new key between workspace tables arrives without its twin.

### Authorisation is a matrix, not scattered conditionals

Every check resolves to `can(role, permission)` against a table in
[`rbac.ts`](../shared/contracts/src/rbac.ts). Roles are built by extension, and a
test asserts they stay cumulative, so no role can ever do something its senior
cannot. Rules needing more than the actor's role live beside their data: an
admin cannot promote to owner, nobody can change their own role, and the last
owner cannot be demoted, removed, or leave.

The gateway and the API share one
[`findMembership`](../backend/database/src/queries.ts), because two copies
of an authorisation query is how they drift apart. For the same reason one
[`admissionRefusal`](../shared/contracts/src/admission.ts) decides what a
member must settle before going in, in order: the current terms, a
picture, then two-factor sign-in where the workspace requires it. The API
answers 403 with its code and the gateway refuses the subscription in the
same words. Which statuses count as finished is one list too
(`CLOSED_STATUSES` and `isClosed` in `shared/contracts/src/domain.ts`, with
`closedStatusList` for raw SQL), read by the API, the worker and the
database package.

### Realtime runs on Postgres NOTIFY, not Redis

The plan called for Redis pub/sub. Postgres does it here, for one principled
reason and one practical one.

**`NOTIFY` is transactional.** A notification emitted inside a transaction is
delivered only if that transaction commits. Publishing to Redis from inside a
database transaction has no such guarantee: the message can go out and then the
write can roll back, leaving every client refetching stale data. Getting that
right against Redis needs an outbox table and a relay process; here it is free.
There is [a test](../tests/realtime.test.ts) asserting a rejected write emits no
event.

**Practically**, it is one fewer service, and this machine has no Redis.

The cost is real: notifications are fire-and-forget with no persistence, the
payload caps at 8000 bytes, and each listener holds an idle connection. At high
fan-out Redis is the right replacement, but only
[two functions](../backend/database/src/events.ts) would change.

### Events carry ids, never row contents

A payload would have to be filtered per recipient (an event about an issue must
not leak fields to someone whose role cannot read them) and would go stale
between publish and delivery. Sending an id and letting the client refetch
through the normal authorised endpoint keeps **one** authorisation path instead
of two, and makes a missed event during reconnect self-healing.

### Presence is in memory, gossiped between instances

Presence changes on every navigation and heartbeat, and none of it is worth
durability. Writing it to Postgres would turn a read-mostly database into a
write-heavy one for data that is meaningless in thirty seconds.

So it lives in memory per gateway instance, and instances exchange deltas over
the same NOTIFY channel. A gateway that dies would leave ghosts, so every entry
carries a `lastSeenAt` refreshed by the client heartbeat and
[a sweeper](../backend/realtime/src/presence.ts) drops stale ones. Redis with per-key
TTLs would remove the sweep.

### Huddles are a mesh, and the gateway only introduces

A voice huddle in a room or a direct conversation is a WebRTC mesh: each
browser holds a connection to every other one, so the sound never passes
through Robis and there is no media server to run or pay for. The price is
upload: each person sends their voice once per other person, which is why a
huddle holds six at most. The gateway passes the handshake (session
descriptions and network candidates) between two connections only when both
are in the same huddle of the same workspace, and only after checking that
each may be in that room or conversation
([huddle-relay.ts](../backend/realtime/src/huddle-relay.ts)). Who is in which
huddle is kept in memory and gossiped between instances like presence
([huddles.ts](../backend/realtime/src/huddles.ts)); a handshake for someone on
another instance crosses NOTIFY too, deflated when it is long. Browsers find
each other through public STUN servers. People behind strict networks may not
connect without a relay (TURN), which an operator can add
([DEPLOY.md](DEPLOY.md)); none is run by default.

### The gateway is a separate process

Long-lived sockets and short request/response traffic scale differently (one is
bounded by memory and file descriptors, the other by CPU), and separating them
means deploying the API does not drop every open connection.

### Issue numbering is a row lock, not a read-then-write

Human-readable keys (`REL-104`) need a per-project counter. Reading the maximum
and adding one races. Instead each create runs
`UPDATE projects SET issue_counter = issue_counter + 1 ... RETURNING` inside the
insert transaction, taking a row-level lock. A test fires 25 simultaneous
creates and asserts the results are exactly `1..25`: contiguous, proving
nothing collided *and* nothing was skipped.

### Check-then-write runs under a named lock

Where a write depends on a check (a cap on pins, tokens or webhooks, the
order of sub-issues, a cycle that must not overlap another), two writers could both
pass the check before either writes. Each such place takes
`holdLock(tx, key)` (`backend/database/src/xact-lock.ts`), a
transaction-scoped advisory lock on a hashed name, before it checks.
Places that must wait on each other share a key on purpose: sub-issues,
plans and lists all name `issue-tree:<board>`. Two different names can
hash alike, which only makes a writer wait, never lets two through. The
audit trail and the spaces keep their own two-key form of the same lock.

### The local store is the source of truth for the UI

The board reads from IndexedDB and writes to it, then reconciles. Nothing in the
render path awaits the network, which is what makes it work offline rather than
merely degrade gracefully.

The inversion that makes this safe: **the local store is authoritative for the
UI, the server is authoritative for the world.** Reconciliation overwrites local
rows with server state, except rows with unflushed mutations, which keep their
local values, because discarding them would silently destroy work the user can
see on screen. There is
[a test](../tests/sync.test.ts) for exactly that.

The engine talks to a
[`StorageAdapter`](../shared/sync/src/storage.ts) and a `SyncTransport` rather
than to IndexedDB and `fetch`, so the interesting logic (queue ordering, retry
policy, convergence) is unit-testable with no browser and no server.

### Offline writes need exactly-once delivery, not at-least-once

A queued mutation that is replayed after an ambiguous failure (request sent,
response lost) must not apply twice. "Create issue" retried naively produces
two issues.

Two mechanisms together give exactly-once:

**The client names the row.** An offline create generates its own uuid, so the
issue can be rendered, referenced and edited before the server has heard of it.
A replayed insert then collides on the primary key instead of producing a second
row.

**The server keeps an idempotency ledger.** Each mutation carries a stable key;
[`withIdempotency`](../backend/api/src/plugins/idempotency.ts) claims it with an
atomic `INSERT ... ON CONFLICT DO NOTHING`, and a replay returns the stored
response instead of re-running the handler. Reusing a key with a *different*
body is a 409 rather than a silent replay, because that is a client bug worth
surfacing. A failed attempt releases its key, so a transient error does not
poison it permanently. A key replays for 30 days
([`IDEMPOTENCY_REPLAY_DAYS`](../backend/database/src/retention.ts)), which
covers a long offline spell with room to spare; the worker's hourly cleanup
then forgets it, and the same key would count as new. Read notifications go
after 90 days; unread ones stay.

### A poison message must not wedge the queue

The queue flushes in order and stops at the first transient failure: a create
that has not landed must not be overtaken by an edit against it.

But a 4xx means the server understood and refused, and retrying forever would
block every later mutation behind it. Those are dropped and the local change
rolled back. 408 and 429 are explicitly treated as transient, since they mean
"later", not "no".

### Documents are stored as CRDT bytes, not text

`documents` holds a compacted Yjs snapshot; `document_updates` is an
append-only log of updates recorded after it. Writing a full snapshot per
keystroke would rewrite the whole document for a one-character change, so
appending keeps a write proportional to the edit. Compaction folds the log back
in past a threshold.

It needs no transaction. Compaction is bounded by the highest sequence number
it read, so an edit arriving mid-compaction survives; and if the process dies
between writing the snapshot and deleting the log, the log is simply reapplied
on load. Yjs updates are idempotent, so the result is identical.

The content column is `bytea` rather than text because the merge rules live in
the data structure. Storing plain text would force the server to choose a
winner, which is the thing CRDTs exist to avoid.

### The gateway serialises messages per connection

Handlers are async, and the runtime does not wait for one to finish before
delivering the next. A client sending `subscribe` immediately followed by
`doc.open` raced: the second ran while the first was still awaiting its
membership lookup, saw no workspace on the socket, and was rejected, leaving
the editor stuck on "Connecting…". Messages are now chained per connection so
observable order matches wire order.

### "Online" means reachable, not connected

`navigator.onLine` is false only when there is no network interface at all.
Behind a captive portal, or against a server that is down, it happily reports
true, which showed up in testing as the UI claiming "Synced" while every
request was failing.

The indicator now requires both signals: an interface *and* a sync attempt that
actually succeeded. Retries keep running whenever an interface exists, because
a failure is exactly the state that needs re-testing and a recovering server
emits no `online` event to wake anything up.

### The job queue is Postgres, for the same reason the event bus is

`SKIP LOCKED` gives multi-worker claiming without a broker: each worker's
transaction locks the rows it selects and skips rows another worker already
holds, so batches are disjoint with no coordinator.

The reason to prefer it here is the same one that chose `NOTIFY` over Redis:
**enqueue can join the transaction that caused it**. Posting a comment inserts
the row and schedules its notification job atomically, so there is no window
where the comment exists and the job was lost, and no job for a comment that
rolled back. An external broker needs an outbox table to match that, which is
what this already is.

Delivery is at-least-once: a worker that stalls past the visibility timeout has
its job reclaimed and re-run, so handlers must be idempotent. The mention
handler relies on a unique index over `(user_id, dedupe_key)` to make a
redelivery a no-op rather than a second notification: there is
[a test](../tests/queue.test.ts) that runs it three times and asserts one row.

A worker claims only the job kinds it has handlers for (`ownKinds` in
`backend/worker/src/runner.ts`). During a deploy the API can restart first
and queue a kind the old worker does not know; that job now waits for the
new worker instead of being dead-lettered by the old one.

What Postgres does not give: this polls rather than blocking on a socket, and
throughput is bounded by the database. Those are the numbers to watch before
reaching for a broker.

### Development runs migrations, not `push`

`drizzle-kit push` diffs the schema straight onto the database, which is
convenient while iterating and dangerous as a default: it means development
executes SQL that CI and the tests never run.

That divergence hid a real bug. A unique index existed in the migration and in
`schema.ts`, the tests applied the migration and passed, and a pushed dev
database was missing it, so the mention handler failed on `ON CONFLICT` in
dev while every test stayed green. `bun run db:migrate` is now the documented
path, so all three environments execute the same statements.

### Nudges are rate-limited by their dedupe key, not by a timer

The only real failure mode for engagement prompts is becoming noise. Two rules
handle it. A scan sends **one** nudge per person even when they trip several
rules, ordered by how early they are in the funnel: suggesting they invite a
teammate to an empty workspace is worse than useless. And the dedupe key
carries an ISO week, so `(user, dedupe_key)` being unique means the same prompt
cannot arrive twice in a week but *can* return later if nothing improved.

That also makes the scan job safely re-runnable, which matters because the
queue is at-least-once. A cooldown checked with a read-then-write would let two
concurrent scans both decide the nudge was missing.

### Search is Postgres, and the index cannot drift

`search_vector` is a **stored generated column**, so Postgres recomputes it
inside the same write that changes the row. There is no indexing pipeline to
fall behind, fail quietly, or reconcile after a restore, and a freshly created
issue is findable in the same transaction that made it. Titles carry weight A
and bodies weight B, so a term in the title outranks the same term buried in a
description.

Queries go through `websearch_to_tsquery`, which accepts quoted phrases and
leading `-` for exclusion and, unlike `to_tsquery`, never throws on
punctuation a user happens to type into a search box.

The word still being typed is matched as a prefix, so results arrive
before it is finished, and a query that runs past three seconds is stopped
rather than left holding a connection.

What this does not give you: fuzzy matching, typo tolerance, or ranking as
tunable as a purpose-built engine. Those are the reasons to adopt one. The word
"search" is not.

### Mail is a port, and production refuses the console driver

Sending is a `Mailer` port with three drivers: SMTP through `nodemailer` for
anything real, a console one for development, and an in-memory one so tests
can read the token out of the message a user would have received. One test
file sends through the SMTP driver to a local `smtp-server` instead.

Every send is a job. The API inserts one row naming the account; the worker
issues the token at send time and builds the link from its own `WEB_ORIGIN`.
That keeps SMTP latency out of every request, turns a provider outage into
retries and then a dead letter rather than a lost email, and means a reset
link is never written to the jobs table, where a dead letter would keep it.
A retry issues a fresh link, which replaces the one before it.

The part worth keeping is what happens when the driver is wrong for the
environment. The console driver is right for local work and catastrophic in
production: no user receives a link, and anyone who can read the logs can
take over any account by requesting a reset for its address. So
`mailerFromEnv` refuses production with no `SMTP_HOST`, and both the API and
the worker call it at startup. `WEB_ORIGIN` must be an `https` origin there
too, because it is what every mailed link is built from.

A fail-fast startup error is better than a system whose recovery flow is a
credential leak, and it keeps the missing piece visible rather than implied.

### One-time tokens are sessions with a shorter rope

Reset and verification tokens reuse the session primitives: 256 bits of
randomness, stored only as its SHA-256. What differs is lifetime and reach. A
session proves who you are; a reset token can *change* who controls the
account, so it expires in 30 minutes, works once, and is scoped to the single
purpose it was issued for.

Four details carry more weight than they look like they should:

- **`purpose` is part of the redeem predicate, not a label.** A verification
  link sits in an inbox and is the easiest token to obtain, so it must not be
  spendable as a password reset.
- **The delete *is* the check.** `DELETE ... RETURNING` with the hash, purpose
  and expiry in the `WHERE` either removes one row or none, so two requests
  arriving together cannot both succeed. Reading the row and then deleting it
  leaves that race open.
- **One live token per user per purpose, enforced by a unique index.** Issuing
  used to delete the old row and insert a new one, which under `READ COMMITTED`
  lets two concurrent requests both insert and leave two live links. It is an
  upsert now.
- **Every redemption failure returns one generic error.** Telling "expired"
  apart from "no such token" confirms a token once existed for that account.

### Not leaking which addresses have accounts

Three places could say whether an address is registered, and none does:

- **Sign-up is email first.** `POST /auth/signup` takes only the address and
  always answers `202 { status: "check_inbox" }`, after the same floor as a
  reset request, limited per caller and per address. A new address is mailed
  a link that finishes signing up (`POST /auth/register` with its token);
  an address that already has an account is mailed a reminder to sign in
  instead. Only the owner of the inbox learns which it was. The link is
  issued by the worker at send time and stored only as a hash, works once
  and for 24 hours; opening it proves the address, so the account starts
  confirmed. Each request is its own `signups` row with its own link, so
  someone typing your address cannot cancel the link you already hold.
  Finishing claims every row for the address in one `DELETE ... RETURNING`
  inside the transaction that makes the account (`claimSignup`), so two
  finishes racing with one link make one account, and a refused username
  rolls the claim back. The hourly housekeeping job drops sign-ups a week
  after their link ran out, so an unfinished one does not name an address
  forever.
- **Invitations by email** answer the same whether or not the address has
  an account, send the same email either way, and appear in the pending
  list as the address typed (`routes/invitations.ts`).
- **Reset requests**, as follows.

`POST /auth/password/forgot` always answers `202` with the same body: unknown
address, malformed address, or real account. The schema is parsed permissively
so a bad address cannot even produce a validation error, because that would
also be an answer.

Status and body being identical is not enough on its own. The work for a known
address is strictly more than for an unknown one, so the *response time* says
whether the account exists. Every reply is therefore held to a floor. Sending
happens later, in the worker, so SMTP latency never reaches the reply; the
floor covers the one queue insert that is left.

The endpoint is also limited per **recipient address**, not only per caller.
The caller-keyed limit protects the server; it does nothing for the person
being mailed, because the attacker chooses the address and a handful of
addresses is enough to flood one mailbox.

### One origin, behind an edge proxy

The web app, the API and the gateway share one address: an edge proxy
(Caddy, [deploy/Caddyfile](../deploy/Caddyfile)) serves the app at `/`, the
API at `/api` with the prefix removed, and the gateway at `/ws`. The web
image holds no addresses (`frontend/lib/endpoints.ts` uses `/api`, and
works out `ws:` or `wss:` for `/ws` from the page), so one built image
runs anywhere, and `next.config.ts` refuses a production build whose
overrides name localhost. With one origin there is no CORS at all: the API
no longer registers it, and a test checks no response grants another site
access. Development has no proxy, so Next rewrites `/api` to the API and
the gateway is reached directly. The topology and a database connection
budget are in [DEPLOY.md](DEPLOY.md).

The live copy at robis.me runs the same stack on one computer behind a
Cloudflare tunnel, with an edge configuration of its own
(`deploy/Caddyfile.tunnel`): no port is published, plain HTTP is sent to
HTTPS before anything is served, and the visitor's address Cloudflare
appends to `X-Forwarded-For` is trusted only from the private network the
proxy shares with the tunnel, so the API (`TRUST_PROXY=2`) rate-limits by
the real caller and not by an address a visitor wrote in front of it.

### Configuration fails closed

Every service and CLI starts from one loader, `loadConfig` in
`shared/contracts/src/config.ts` (imported as `@robis/shared/config`, so
the web bundle never sees it). NODE_ENV must be development, test or
production; nothing guesses. Outside production the database and the web
app fall back to their local addresses; in production nothing falls back
to anything, and a missing `DATABASE_URL` or `WEB_ORIGIN`, or a plain-http
`WEB_ORIGIN`, refuses to start, naming every problem at once. The migrator
and the roles CLI connect as the owner: in production they require
`MIGRATION_DATABASE_URL` and will not try the runtime role's URL, which
cannot create tables or roles; locally the two are one account. A rejected
`WEB_ORIGIN` is named but never repeated, since it may hold a password. Before this, the CLIs fell back to a localhost database
even in production, and the gateway to a localhost web origin.

The API keeps its own schema for what only it reads (ports, storage, the
ML service) and takes the shared values from the loader. Tests start every
entry point in production with no database and check it refuses, with
`--no-env-file` so a developer's own `.env` cannot answer for it.

### The security policy trusts the server, not the page

Every page carries a Content-Security-Policy with a fresh nonce
(`frontend/middleware.ts`): `script-src 'self' 'nonce-…' 'strict-dynamic'`,
`frame-ancestors 'none'`, connections only to the app, the API and the
gateway. Next stamps its own scripts with the nonce while rendering, which
is why every page renders per request rather than ahead of time. Scripts
may also compile WebAssembly (`'wasm-unsafe-eval'`), for the camera's face
tracker (MediaPipe, served from this site, `frontend/lib/face/tracker.ts`);
that allows no `eval`, and with connections held to this origin the
tracker cannot send its own usage logging anywhere. The fixed headers
(HSTS in production, `nosniff`, cross-origin isolation, a
Permissions-Policy allowing only the camera and the microphone, for this
origin, the microphone for voice notes) are set in
`next.config.ts`; both read `frontend/lib/security-headers.ts`. HSTS covers this host only, without
`includeSubDomains`, because nothing here knows every subdomain of the
deployed domain serves HTTPS. The API sends its own: `nosniff`, HSTS in
production, and `default-src 'none'; frame-ancestors 'none'; sandbox`, so
a file it serves, opened directly, cannot run anything on its origin.

Every page now sends `no-store`, as Next does for pages rendered per
request, so the service worker no longer decides what to keep by that
header: it keeps pages for offline use and skips, by path, the pages whose
URL carries a one-time link (`TOKEN_PAGES` in both `sw.js` and
`next.config.ts`).

What it stops is injected markup: a `<script>` or `onclick` that reaches
the page through its HTML, as a stored cross-site script would, does not
run. What it does not stop, by design of `'strict-dynamic'`, is script the
page itself already runs adding more. Styles allow inline, because the
server-rendered HTML carries `style` attributes for the landing's motion,
and a style cannot run code.

`bun run smoke:browser` checks this in a real Chrome against the running
stack, and CI runs it. It fails on any reported violation on the public
pages and a signed-in workspace, which is how zod's eval probe was found
(the shared package now turns it off in browsers, in `no-eval.ts`), and it
rewrites one page's HTML on the way in to prove that injected script and
handlers are refused.

### Metrics label the route pattern, never the URL

`/metrics` on the API's and the gateway's internal ports serves Prometheus text, written by hand
rather than pulled from `prom-client`: the exposition format is a few hundred
lines, and writing it keeps the parts that are easy to get subtly wrong (label
ordering, escaping, cumulative buckets) visible and tested.

The decision that actually matters is what goes in a label. Every distinct set
of label values is a separate time series, held in memory for the life of the
process and indexed forever by whatever scrapes it. So the `route` label
carries the *pattern* (`/workspaces/:workspaceId/issues/:issueId`) and never
the requested path. Labelling the path would mint a series per issue anyone
has ever opened: unbounded memory, an unbounded index, and a dashboard that
cannot aggregate because no two requests share a series. Requests matching no
route collapse to `__unmatched__` for the same reason; a 404 sweep is exactly
the traffic that would otherwise explode the registry.

The same rule applies on the gateway, where the message `type` arrives from
the client: it is checked against the known kinds and anything else counts as
`unknown`, so `{"type":"<random>"}` in a loop cannot grow the registry.

Metrics therefore declare their label names up front and reject anything else.
A typo raises at the call site instead of silently opening a parallel series
that never merges with the real one. No label carries a workspace id, user id
or email: metrics tend to be the least access-controlled surface a service
has, so they hold operational shape and nothing about who was asking, which is
also why the endpoint needs no session.

### Rate limits are shared in Postgres, one budget for every instance

A fixed window and a counter, per account when signed in and per address when
not, which is where credential stuffing lives; an IPv6 caller counts by its
/64, which one household or server usually holds whole and could otherwise
rotate inside. Argon2 makes each login deliberately expensive, which protects
the password and simultaneously makes login a cheap way to burn server CPU;
the limit protects the server.

The counts live behind a small store (A6, `backend/api/src/plugins/rate-store.ts`).
In production it is Postgres: one unlogged table, one atomic upsert per hit
timed by the database's clock, so several API instances enforce one combined
budget instead of each allowing the whole of it. Unlogged because a counter
rewritten on every request needs no write-ahead log; a crash empties it, which
only forgives a few counts. No Redis: the counts are small, and the database
is already there. Keys are kept hashed, so no email or address sits in the
table in plain text (not secret, as anyone who can read the database could
confirm a guessed address; it keeps them from being read off). In tests and a
single instance in development the store is memory (`RATE_LIMIT_STORE`).

The growing waits after wrong passwords use the same store, judged on the
count before each try in the same upsert (`RETURNING old`, Postgres 18), so
tries sent all at once, to however many instances, are counted one by one. A
try refused during a wait is taken back, unless another try counted in the
meantime, so a patient owner's early retry does not lengthen the wait but a
burst is not forgiven.

The counts have a pool of their own (four connections, a one-second
statement timeout), so a flood that fills the main pool does not leave them
queueing behind it, and a memory store stands behind the shared one: what
Postgres cannot answer, the instance counts itself, so a database that is
slow or down loosens the limits to per instance rather than switching them
off. A count made inside a transaction (the cap on new-browser alerts) uses
that transaction's connection, never a second one from the pool it holds.
Expired rows are swept a minute apart, in batches, off the request's path;
the table has no index but its key, so each hit's update stays in place.
Only if no store at all can count does a request go ahead, logged. The
wrong-code counts on two-factor fail closed, as a guess that cannot be
counted must not be checked.

Two things it does not do. A password guesser spread over about twenty
networks can still use up an address's hourly cap and make its owner wait
for the hour or reset the password; that trade (from C4) bounds guessing
from many machines at the price of that wait. And keys are hashed without a
secret, so someone who can read the database could test a guessed address
against them. The limits are injectable, so the tests exercise the limiter
with a budget of three instead of switching it off.

### Trim before validate, not after

Every text schema was written `z.string().min(1).max(80).trim()`. Zod applies
`.trim()` as a *transform*, after the checks, so `"   "` passed `min(1)`, was
then trimmed, and stored as `""`. Whitespace-only names, issue titles and
comment bodies were all accepted and silently became empty.

The fix is ordering: `z.string().trim().min(1).max(80)`. The bug was found by
a test asserting a blank display name is rejected, which is the argument for
writing the rejection cases rather than only the happy path.

### Paging by cursor, and why the cursor holds only an id

`OFFSET n` re-counts from the start on every page. That is slower as pages
deepen and, more importantly, wrong under concurrent writes: a row inserted
before the current page shifts everything down, so the reader skips one row and
sees another twice, with nothing in the response admitting it.

The cursor names the last row seen instead. What it deliberately does *not*
carry is that row's timestamp. Postgres stores `timestamptz` to microseconds
and a JavaScript `Date` holds milliseconds, so round-tripping the sort key
through JSON truncates it: the cursor lands fractionally before the row it
names and the next page steps over everything in the gap. Invisible until
several rows share a millisecond, which is exactly what a burst of concurrent
inserts produces. Resolving the sort key from the id inside the query costs one
primary-key lookup and removes the conversion entirely.

### Sessions are opaque, not JWTs

Session lookup costs one indexed read per request. In exchange, signing out
actually invalidates the session. Only the SHA-256 of the token is stored, so a
database leak doesn't hand out usable cookies, and the same session logic
authenticates the WebSocket upgrade.

Plain SHA-256 rather than Argon2 is deliberate: the token is already 256 bits of
CSPRNG output, so there is nothing to brute-force. Passwords, which *are*
low-entropy, use Argon2id.

### Login doesn't leak which emails are registered

A failed login verifies a throwaway Argon2 digest when no user matches, so the
response takes the same time either way and both failures return an identical
body.

### A visitor sandbox is refused by contract, not by screen

Anyone may try Robis without an invite code where `SANDBOX_ENABLED` is set:
one click makes an account with an undeliverable address and the demo
workspace, removed with everything in it after 24 hours. Everything that
would reach outside it (invitations, webhooks, automations, push, public
pages, calendar feeds, tokens, agents, passkeys, two-factor, exports,
imports, the model provider) is named once in `SANDBOX_REFUSED`
(`shared/contracts/src/sandbox.ts`) and refused in `serve()`, the one
function every contract route goes through, so the app hiding a button is
never what stops it. A sandbox's other writes are counted, 600 an hour,
and its files capped at 25 MB. An expired sandbox's session resolves to
nobody before the job that removes it has run.

---

## Testing

The tests run against a real Postgres rather than mocks (current counts are in
[ROADMAP.md](ROADMAP.md), the one place they are kept). The behaviour under test
(unique constraints, cascades, row locks, transactional `NOTIFY`) is behaviour
the database provides, so a fake would only prove the fake works.

```bash
bun test
```

| Suite                   | Covers                                                          |
| ----------------------- | --------------------------------------------------------------- |
| `rbac.test.ts`          | Permission matrix, role cumulativity, rank ordering              |
| `auth.test.ts`          | Registration, login, session revocation, enumeration resistance  |
| `authorization.test.ts` | Cross-tenant access, role boundaries, escalation, last owner     |
| `issues.test.ts`        | Numbering under concurrency, assignment, cascades                |
| `realtime.test.ts`      | Socket auth, fan-out, cross-workspace isolation, presence        |
| `sync.test.ts`          | Offline queue, retry, poison messages, convergence               |
| `documents.test.ts`     | CRDT convergence, compaction, persistence round-trips            |
| `text.test.ts`          | Textarea-to-CRDT edit extraction, 500 randomised round-trips     |
| `queue.test.ts`         | `SKIP LOCKED` claiming, backoff, dead-letter, mention delivery   |
| `mentions.test.ts`      | Mention parsing, ambiguity, emails-in-prose false positives      |
| `themes.test.ts`        | Token completeness, WCAG contrast, palette-bypass guard          |
| `nudges.test.ts`        | Rule ordering, weekly dedupe, redelivery, spam resistance        |
| `search.test.ts`        | Stemming, ranking, index freshness, tenant isolation             |
| `rate-limit.test.ts`    | Budgets, headers, per-caller isolation, retryability             |
| `pagination.test.ts`    | Keyset paging, stability under concurrent inserts and deletes    |
| `stats.test.ts`         | Percentile and summary arithmetic behind the load-test numbers   |
| `metrics.test.ts`       | Exposition format, label cardinality guards, cumulative buckets   |
| `account.test.ts`       | Password change, session revocation, audit payloads, blank input  |
| `auth-tokens.test.ts`   | One-time tokens: single use, expiry, cross-purpose refusal         |
| `password-reset.test.ts`| Enumeration, timing floor, mail-bombing, link retirement           |
| `email-verification.test.ts` | Confirmation, single use, resend, cross-purpose misuse        |
| `mailer.test.ts`        | Mail port drivers and message bodies                              |
| `mail.test.ts`          | SMTP to a local server, retries to a dead letter, startup refusal |
| `uuid.test.ts`          | The id guard every route runs before touching the database       |
| `idempotency.test.ts`   | Exactly-once mutations, key misuse, client-generated ids         |

The table is a selection; the directory holds a few hundred files. A few
more that guard the rules above:

| Suite                   | Covers                                                          |
| ----------------------- | --------------------------------------------------------------- |
| `admission.test.ts`     | Terms, then a picture, then two-factor; agents asked only for a picture |
| `xact-lock.test.ts`     | A second writer with the same lock key waits; another key does not |
| `service-roles.test.ts` | What the gateway's and worker's roles may not do, password hashes included |
| `attack-list.test.ts`   | Fourteen common attacks, each tried ([SECURITY_CHECKS.md](SECURITY_CHECKS.md)) |
| `sandbox.test.ts`       | Visitor sandboxes: limits, expiry, every refused action          |
| `direct-access.test.ts` | Every direct message route refused alike to everyone outside it  |
| `workspace-bound-keys.test.ts` | Every key between workspace tables has a twin that carries the workspace |

The ones worth reading are adversarial: pasting another tenant's project id into
a URL you *do* have access to, an admin trying to promote itself past its
ceiling, a socket subscribing to a workspace it doesn't belong to, and the
25-way concurrent create.

---

## Measured performance

Numbers from `bun run loadtest`, which spawns the API and gateway as separate
processes and drives them from a third. **These are laptop numbers, not a
capacity plan**: one machine, loopback networking, local Postgres, and a CPU
that throttles. They are here because the alternative was describing behaviour
and quietly implying throughput.

Median of three consecutive runs on an M-series MacBook Pro (14 cores, Bun
1.4.2, Postgres 18). Full spread is given where it is wide.

**REST API**: 32 concurrent connections, 4 projects, 20% writes, 10s measured
after a 3s warmup:

| Operation             | p50     | p95     | p99     |
| --------------------- | ------- | ------- | ------- |
| Read (list 25 issues) | 7.0 ms  | 11.0 ms | 12.2 ms |
| Write (create issue)  | 14.0 ms | 18.9 ms | 21.1 ms |

**~3,600 req/s**, zero errors (3,675 / 3,565 / 3,543 across the three runs).
These are slower than the 6.4 ms, 9.8 ms and ~4,400 req/s published from
an earlier session on the same machine; this one ran while the machine was
busy with other work, and the cause has not been isolated, so both are
recorded rather than either explained away.

**Realtime fan-out**: 50 subscribed sockets, 20 events/s offered for 10s,
measured from the moment the write is issued to the moment each subscriber has
the event. Each subscriber now also acts as an open board (stage 3, item 32):
scoped to its project, it re-reads the issue list on each new issue, after
the web app's own 150 ms coalescing.

| Stage                     | p50     | p95     | p99     |
| ------------------------- | ------- | ------- | ------- |
| Write acknowledged (HTTP) | 3.8 ms  | 34.2 ms | 38.0 ms |
| First subscriber has it   | 3.8 ms  | 34.2 ms | 38.1 ms |
| *All 50* subscribers      | 4.1 ms  | 34.5 ms | 38.4 ms |
| Follow-up read            | 24.4 ms | 33.2 ms | 36.0 ms |

**100% delivery**: 29,500 of 29,500 expected receipts across the three runs,
none dropped. **14 follow-up reads per write** across the 50 boards: without
coalescing it would be 50. The tail is longer than before because those
reads now land on the API alongside the writes, which is the cost the
measurement exists to show.

### Reading these honestly

- **The API phase is closed-loop**, so it describes latency *at that
  concurrency* and structurally cannot show queue collapse. The fan-out phase
  is open-loop (events are offered on a fixed schedule regardless of whether
  the last one finished), because coordinated omission would otherwise hide the
  backlog the test exists to find.
- **Throughput is flat in concurrency; latency is linear in it.** A sweep from
  4 to 64 connections held throughput near its ceiling while p50 tracked
  Little's Law almost exactly (64 connections: 29.5 ms predicted, 28.3 ms
  measured). Past roughly 8 connections this machine buys queueing delay, not
  work.
- **The load generator is not the bottleneck.** It reports its own event-loop
  lag every run (p99 under 2 ms throughout), which is what makes the delivery
  figures the gateway's rather than the harness's. The subscribers share a
  process with the generator, so that lag is *inside* the fan-out numbers.
- **A larger database pool did not help.** Raising it from 10 to 60 looked like
  a 2× win until the runs were interleaved, at which point the effect vanished
  into run-to-run variance. It is not a finding, so it is not claimed as one.

The harness is Bun rather than k6: k6 ships as a Go binary and this machine has
no way to install one. The trade-off k6 would have removed is that the generator
runs on the same runtime as the system under test, which is exactly why the
event-loop lag is reported alongside every result.

---

## Agents as teammates

An agent is an account with `kind = 'agent'` that an admin adds to one
workspace, as a member or a guest and never higher, so a leaked token can
never manage people. It never signs in: sign-in, password reset and
invitations by username look for people only. It acts with bearer tokens
(`rba_` and 256 random bits), shown once and kept as SHA-256 hashes the way
sessions are; every request looks its token up, which is why a revoked one
fails on the next call rather than at some later expiry. A token is honoured
only on workspace routes and only when no session cookie is sent, and on a
workspace other than its own it resolves to no membership, so the answer is
the same 404 a stranger gets.

**The MCP server holds no authority.** `backend/mcp` is a thin adapter: each
tool is a call to the API with the caller's own token, so the permission
matrix, the idempotency ledger and the audit trail are the API's, unchanged,
and a refusal reaches the agent with the API's status and code. The server
has no database account and no secrets, which keeps the one new public
surface from becoming a second place where authorisation is decided. It is
stateless (a fresh server per request, JSON answers), so any instance can
take any call. Writes take a client-chosen key, sent to the ledger, so a
retried tool call happens once.

**A person answers for the work.** An agent is never an assignee; an issue
it creates or edits records it as `delegate_id` beside the human assignee,
and the trail records `actor_kind = 'agent'`. Agents are marked wherever
they appear in the app.

**The triage agent is an ordinary agent.** It has no special path: the
worker mints it a token for one run (five minutes, revoked at the end),
and it calls the same MCP tools any agent would, including `suggest`, which
returns the same hints the composer shows a person. It comments and changes
nothing, because a suggestion is only advice until a person acts on it.
When a hint names a priority it also proposes it, for the person on the
board's triage rota to make so with one press.

**Sapha, the assistant, has no account of its own.** It answers a person in
the worker (`backend/worker/src/sapha-agent.ts`), off until the operator
sets a model provider key and an admin turns assistance on. Each turn is a
few steps of looking things up through fixed tools that read only inside
the asker's workspace (`sapha-tools.ts`), at most eight steps and 90
seconds, then an answer. It writes nothing: a change becomes a proposal,
and the app makes it only when the person says yes, through the same API
route its button uses, as them, so their role decides and the trail names
them.

**Two deliberate exceptions.** Adding an agent and issuing a token stay out
of the idempotency ledger, which stores answers to replay them: the secret
must exist nowhere but in the one answer that shows it, so a retried request
makes a second, revocable token instead. And the worker's database account
may insert tokens, cut to the columns it needs; what that leaves open is
listed in [PLATFORM_PLAN.md](PLATFORM_PLAN.md), Phase 3.

**Watching them.** Every call an agent makes in its own workspace becomes a
step of a run once it has been answered: the tool, whether it worked or was
refused, its status and duration, and never what was sent. The write happens
after the answer, so watching costs a caller nothing; a failure to record is
logged, never returned. Whether an agent helped is judged from what people
did with its work, not from what it says about itself: each change is stored
with the value before and after (the audit trail keeps the names of the
fields and, since Rewind, the new values of enumerated ones, but never the
value before, so it cannot tell an edit from an undo) and judged after
seven days. Hint
feedback names nobody and stays out of the audit trail, which records
changes to the workspace, not opinions about hints; the live figures are
shown beside the offline evaluation and labelled as a different measurement.

---

## Why only documents use CRDTs

What is built and what is left are kept in [ROADMAP.md](ROADMAP.md).

Collaborative text is the one remaining piece that genuinely needs CRDTs. Issue
fields converge fine under last-write-wins per field (two people editing
different fields of the same issue both keep their change), but concurrent edits
to the *same* paragraph do not, which is what Yjs is for.

---

## Notes on the local toolchain

The dev database uses
[`embedded-postgres`](https://www.npmjs.com/package/embedded-postgres), which
ships real Postgres binaries through npm, so the repo runs with no container
runtime and no admin rights. Two wrinkles are handled in `scripts/`:

- The npm tarball loses the shared-library version symlinks the binaries link
  against, so `initdb` fails with a dyld error.
  [`fix-pg-dylibs.ts`](../scripts/db/fix-pg-dylibs.ts) recreates them from
  `postinstall`.
- The package ships only `initdb`, `pg_ctl` and `postgres` (no `createdb`), and
  its JS wrapper spawns Postgres as a direct child, so the server dies with the
  script. [`dev-db.ts`](../scripts/db/dev-db.ts) drives `pg_ctl` directly for a
  properly detached server and creates the database over the wire.

CI uses a plain Postgres service container instead, since it already has one.


### The audit trail is a hash chain per workspace, not a ledger service

Each workspace's events are numbered 1, 2, 3 and chained: an event's hash
covers its own fields and the previous event's hash. Edit a stored event and
its hash stops matching; delete one and the numbering has a hole; rewrite one
with a fresh hash and the next event no longer points at it.
`verifyAuditChain` walks the chain and names the first of those it finds.

The append runs inside the transaction that makes the change, under a
per-workspace advisory lock held to commit. That one lock does two jobs: two
writers cannot both claim event 42, and event 43 cannot be numbered until 42
is committed and visible, so numbers follow commit order. That ordering is
what lets the SIEM stream keep a simple "delivered up to N" cursor without
skipping a late-committing event, which is the usual trap with
sequence-numbered outboxes. The cost is that writes in one workspace queue
behind each other for the audit insert, which is why it comes last in each
transaction.

Two things keep someone with database access from rewriting the trail
quietly. The application does not connect as the tables' owner but as a
runtime role (`roles.ts`, set up by `bun run db:roles`), which can only read
and insert audit events: no update, no removal, no emptying of any table,
and, not being the owner, no way to switch off the trigger that refuses
edits. The gateway, the worker and the ML service connect as narrower
roles still, each granted only the tables it uses; the worker's and the
gateway's read people through a column grant that leaves out
`password_hash` (`tests/service-roles.test.ts`). And every new event is
signed: its hash is an HMAC with a key held
outside the database (`AUDIT_HMAC_KEYS`), and the event records which key
signed it, so keys can rotate. Rewriting events consistently now needs the
key as well as the owner's password.

Events from before signing stay as they were, an unkeyed SHA-256, and
verify as such, but only before the first signed event in their chain.
Upgrading runs `bun run audit:seal` once, which appends one signed
`audit.keyed` event to each chain that is intact and wholly unsigned. It is
deliberately never automatic: a chain rewritten without the key looks
exactly like an old one, and sealing it on every start would turn that
rewrite into a chain that verifies. After the seal, a chain with an
unsigned event after a signed one, or with no signed event at all, was
rewritten without the key, and verification says so. A key id is either
null or a real id, by constraint, so no value sits between the two.

Looking at the trail is recorded in it: reads (once a minute per
person), each page exported and each check append an `audit.read`,
`audit.exported` or `audit.verified` event naming who did it. The activity
feed members see leaves these out. Because a read now writes, the reads
refuse a cross-site page navigation (`Sec-Fetch-*`), and a check is a POST,
so a link elsewhere cannot add events in an admin's name. An export page
must hold at least ten events, since each page adds one.

Checks start from a checkpoint: where the last clean check ended, stored
with an HMAC over its position, so one changed or invented in the database
fails and the whole chain is walked instead. A trigger lets it only move
forward, so an older genuine one cannot be put back after the trail is cut
short; a trail now shorter than its checkpoint is reported as truncated.
The event at the checkpoint is re-checked each time. Events before it are
not: an edit there is what the full check (`?full=1`, under a smaller rate
limit) is for.

Each account has a trail of its own too (`account-trail.ts`): sign-ins,
failed sign-ins, sign-outs, password changes and resets, sessions signed
out. It is a chain per account, signed with the same keys under its own
tag, append-only for the runtime role, and readable only by its holder in
Account settings. A failed sign-in exists only for a real account, so it
is written after the reply: written before, the extra insert would make a
wrong password for a real address measurably slower to refuse than one for
an unknown address. Nothing about where a sign-in came from is kept.

Erasure, as designed (a draft for legal review, claiming nothing about any
law): personal fields about someone, today a member's username, are not
put in an event's hashed payload. They are stored beside it with a random
salt and the person's id, and the hash covers only a commitment, SHA-256 of
the salt and the fields. `bun run audit:erase -- <user id>` nulls the
fields, the salt and the id; the commitment stays, so the chain verifies,
and without the salt it cannot be used to test a guess. A trigger allows
that update and no other, and the runtime role may update only those
three columns. The person's id is part of the commitment, so fields
re-pointed at someone else fail verification. Events written before this
hold usernames inside the hash.

What erasure does not reach, stated: the SIEM stream and the JSON export
carry the commitment but not the fields, so they hold no copy to erase;
but database backups, the write-ahead log and replicas taken before an
erasure still hold the fields and their salt. The ids that stay (the
member's id as the event's entity, the actor's id) make the event
pseudonymous, not anonymous.

Deleting a workspace still takes its trail with it, but no longer silently:
a trigger running with the owner's rights first writes a tombstone with the
trail's length and last hash, into a table the runtime role can only read.
The SIEM stream's cursor, the outside copy verification compares against,
may only move forward and never past the newest event.

What it still does not stop: someone holding both the owner's password and
the key, or anyone dropping the newest events, which leaves a consistent
chain. The defence there is a copy held elsewhere: the head hash the
Security view offers to copy, or the SIEM stream.

The hash is computed in TypeScript for every new row. A SQL copy of the
unsigned form, `robis_audit_hash`, exists only to backfill rows written
before the chain, and a test holds the two to the same answer, Unicode
included. Timestamps are
stored at millisecond precision so the value hashed is exactly the value a
JavaScript `Date` reads back.
