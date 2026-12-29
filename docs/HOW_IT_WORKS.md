# How Robis works

The working details behind the [README](../README.md): what each part does
and how, what was measured, how the code is laid out and why, the machine
learning, and an honest account of where it stands. The long version of the
design decisions, with the rejected alternatives, is
[ARCHITECTURE.md](ARCHITECTURE.md).

## What it does

**Chat in rooms, and one to one.** Workspace rooms with history,
moderation, and the same permission rules as everything else, shown as tabs
along the top of the chat panel, with direct messages beside them. An issue
key in a message, such as REL-4, opens a small card with the issue's title,
status, assignee, due day and whether it is blocked when the pointer rests
on it or Tab reaches it; the issue is read only while the card shows. A
room can hold a poll: a question with two to ten answers, posted as a
message, where everyone votes, sees who chose what as votes come in, and
whoever started it can close it. One message can go to up to ten rooms at
once, each copy landing as a message of its own, all of them or none.

**Spaces.** Topics where a question, idea, discussion or tip gets a
thread, replies nest, whoever asked marks the answer, and a thread can link
the issues it raised.

**An inbox that puts what needs you first.** Mentions, work given to you and
anything due or waiting on you sit under Priority, most pressing first, each
with the reason it is there; the rest is under Other, and what you snoozed
waits under Later until its time. On the Inbox page, Catch up one at a time
deals every unread entry as a card in a stack: swipe right for done, left to
snooze till tomorrow, up or tap to open it, or use the buttons or keys, and
Undo puts the last card back. A mention, a comment on your issue, a reply in a
space or a message to you has Reply (or R): the answer is posted where it was
said, and the entry is marked read.

**Documents that merge.** Two people can type in the same paragraph. Yjs CRDTs
over a WebSocket gateway, so edits converge without a lock and without losing a
keystroke.
A thread of comments sits at the foot of each document, and Follow tells you of
each new one; whoever starts a document or comments on it follows already.

![Two people editing one document](../imgs/08-document-collab.webp)

**Issues on a board.** Projects, statuses, priorities, assignees, comments with
`@mentions`, and a full audit trail. An issue can wait on others: its card says
Blocked and what it waits on, a card others wait on says Holds up 2, and the
board can be filtered to blocked work or ordered by what frees the most. The
issue page names where a chain of waiting starts and any blocker due after the
issue, and whoever has the issue hears when it becomes blocked and when it is
free to start. Under its status, the issue page says how long it has been there
and opens to the time spent in each status all told, read from the moves the
audit trail keeps.
An issue is added from the field at the top of a board, or, on a board ordered
by hand, right where it goes: point at the gap between two cards (or Tab to it
from a card) and press the + there. It takes that column's status and the place
a card dropped in that gap would take, works offline like the field at the top,
and shows in the same place for everyone.
Anyone can watch a board to hear of each issue that arrives on it, filed
straight onto it or accepted from its triage.

![The issue board](../frontend/public/shots/board.webp)

**Milestones on a board.** A board can name the points its work is heading
for, such as Beta or Launch, each with a day it is aimed at if wanted. An
issue goes under one of its own board's milestones from the Milestone row on
its page, and its card names it. Above the board, one quiet line shows the
next milestone not yet reached: a thin bar and, in words, how many of its
issues are done out of all (cancelled ones left out, as a cycle counts them)
and whether it is on its way, reached, or overdue with work still open.
Opened, the line lists every milestone to add, rename, move to another day,
put in order with up and down, show only its issues, or delete. Members
plan them and guests read them; deleting one, for whoever may manage the
board, leaves its issues on the board in no milestone. Each change is in the
audit trail and reaches everyone with the board open at once.

**Meetings.** Schedule, invite, answer. Moving the time clears everyone else's
yes, because a yes was for a time. Next up in the top bar names the meeting
under way or starting within the hour, with Join near its time, and the
home's Your day plans the rest of the day around your meetings.
About ten minutes before a meeting starts, and before each week of a
repeating one, everyone in it who has not said no gets a heads-up in their
inbox, such as "Design review starts in 10 minutes", with Join when the
meeting has a link. It sits at the top of Priority until the meeting ends.
The worker looks each minute and reads the meeting afresh each time, so one
called off or moved is never announced at its old time, nobody who has left
the meeting or the workspace hears, and after a stop it says nothing of a
meeting already under way. It is never emailed, a day you marked as away
gets none, paused pushes leave it waiting in the inbox, and Meetings
starting can be turned off on the account page.

![The meetings panel](../imgs/28-meetings.webp)

**Search across everything.** Issues, documents, comments, chat messages,
Spaces threads and replies, and meetings, through Postgres full-text
search.

![Search](../imgs/18-search.webp)

**An audit trail you can check.** Every change is written in the same
transaction as the change itself, so a rolled-back edit leaves no event. Each
workspace's events are numbered 1, 2, 3 and chained: every event stores a
hash of itself and of the one before, signed with a key the database never
holds. The app connects as a database role that can add audit events but
never change or remove them. Admins open **Security** from
the Activity tab to see who did what, filter it, check the chain, and export
it as JSON lines. Edit a row behind the app's back and the check names the
event and says how it was changed. Reading, exporting and checking the
trail are recorded in it too, and checks start where the last one ended,
from a checkpoint stored with a signature, so they stay quick as the trail
grows; a full check walks every event again.

What it does not catch on its own: someone with database access who rewrites
every event from the edit onwards, or drops the newest ones. That is what an
outside copy is for: the head hash shown in the security view, or the SIEM
stream described in [GETTING_STARTED.md](GETTING_STARTED.md).

**The look.** Nine themes, chosen per workspace; a new workspace starts on
Midnight, near-black with a lime accent, and the public pages wear Paper,
black on a soft grey-white. Boards, spaces, people and the home's cards
each wear one of six tints from a colour family, chosen from their id so a
thing has the same colour everywhere. The rules are in
[DESIGN.md](DESIGN.md).

---

## Organization mode

For a club, a society or a student government: a group that changes its
officers every year and must not lose what it knows. One setting, **This
is a student organization**, under Workspace settings, Features, beside
course mode. Admins and owners turn it on or off; agents never do. It is
off for every workspace until someone turns it on, and every change is an
audit event (`workspace.organization_mode`).

**What it turns on, together:**

- **Seats with terms** (President, Treasurer and so on), each held by one
  person at a time for a term, each with a binder: a document of how to do
  the job, owned by the seat. Issues, decisions and documents can belong to
  a seat, and pass to whoever holds it next.
- **Handovers**: when a term ends, an overlap between the outgoing and
  incoming holders, a checklist, a letter to the next holder, and a Stop,
  Start, Continue retro for the board.
- **Motions and votes** in meetings: move, second, amend and vote by
  voice, show of hands, roll call or secret ballot, with quorum counted
  from who is marked present. An adopted motion becomes a decision.
- **Minutes**, drafted from the meeting and approved by a motion at the
  next one; after that they change only by a correcting motion.
- **The organization calendar**: yearly dates, such as the involvement
  fair or a budget deadline, that land on the Your day of whoever holds the
  seat on the date. By the same rule they reach each person's calendar
  feed, if they have one: this year's day and next year's, all day, titled
  with the date's name and the seat it is for, never who holds it. An
  everyone's date reaches every member's feed, guests included.

Without it none of these are there: the Seats page is not listed, the
meeting card has no Motions or Minutes, and their routes answer not found,
as they do for someone outside the workspace. Turning it on also turns the
Social extras pack off, unless an owner already chose, as course mode does.

**Not a course as well.** A workspace is a course team or an organization,
never both: while course mode is on the setting waits, and the other way
round, with a plain reason (`course_on`, `organization_on`). Both stay
free to use check ins, which any workspace can turn on. The course
observer is course mode's alone for now.

**Two templates.** With the mode on, an admin may start from one:

- **Club**: President, Treasurer, Secretary and Events lead, each with a
  vote.
- **Student government**: President, Vice president, Treasurer and
  Secretary, and Senator 1 to 3 as the voting seats, with a majority of
  voting seats for quorum (set only where no quorum was set before).

Both add five yearly dates: registering the organization again, the
involvement fair, the budget request deadline, elections and training for
new officers, each on a seat or on everyone, and each a starting point to
move to the school's own day. Names are in the language of whoever applies
it (English or Spanish). A template runs in one transaction, adds only
what is missing (seats and dates in use, matched by name in any case), and
records one `workspace.organization_template` event beside each seat's and
date's own; used again, it adds nothing and records nothing.

**Chosen at the start.** New workspace, on the home and in the first run,
asks what kind it is: a team (the default, as before) or a student
organization starting from Club, Student government or no template. An
organization is made with the mode on and its template applied in the
same transaction as the workspace, audited as the setting is; if any
step fails, no workspace is made.

**Off again.** Turning it off hides all of it and deletes nothing; turning
it on brings seats, terms, binders, handovers, motions, minutes and dates
back as they were. Approved minutes stay read only while it is off.

---

## Works offline

Pull the network out mid-sentence. Writes land in a durable queue in IndexedDB
and the board keeps working.

![Offline, with unsynced changes](../frontend/public/shots/offline.webp)

On reconnect the queue drains in order. A server-side ledger keyed by a
client-generated id means a retry after an ambiguous failure cannot create the
same issue twice.

![After reconnecting](../frontend/public/shots/reconnected.webp)

The same holds beyond the board. An issue seen once opens again with no
network, its page from the service worker and its fields, comments and
images from IndexedDB; a comment written then waits in the same queue,
marked not sent yet, and goes once on reconnect under the same kind of
key. Chat is online only and says so, rather than keeping words it cannot
send. Robis installs to a phone's home screen from its manifest, and a
photo or link shared to it from another app is kept by the service worker
until it is made into an issue, signal or none.

---

## Measured, not estimated

From the load harness in this repository (`bun run loadtest`), on one laptop
with Postgres on the same machine.

| Operation             | p50     | p95     | p99     |
| --------------------- | ------- | ------- | ------- |
| Read (list 25 issues) | 7.0 ms  | 11.0 ms | 12.2 ms |
| Write (create issue)  | 14.0 ms | 18.9 ms | 21.1 ms |

**~3,600 requests/second, zero errors.** A write reaches all 50 subscribed
clients in 4.1 ms at p50, and costs 14 follow-up reads across those 50 open
boards, each one 24 ms at p50. Details, and how to read them, in
[ARCHITECTURE.md](ARCHITECTURE.md).

### Failure drills

`bun run drills` breaks one part of the running stack at a time and checks
it recovers with no lost write and nothing done twice. It runs in CI on
every push and pull request, after the browser journeys. First results,
on the compose stack here (2026-11-23), all passing:

| Drill | What is broken | What is checked |
| --- | --- | --- |
| Worker | killed (SIGKILL) while sending a burst of six sign-up emails | every address got its email after the restart, and none got it twice (a job claimed before the kill is taken back after its 60-second lease) |
| Gateway | killed with a board open in Chrome; an issue filed while it is down | the open board shows the issue once the gateway is back, without a reload, and syncs again |
| Postgres | restarted while keyed writes keep arriving | the API answers again, every write it acknowledged is there, and none is there twice (32 writes in the run recorded) |
| ML service | stopped | the composer's hints answer within two seconds, empty, and come back when it starts |

### Soak

`bun run soak -- --sockets=1000 --minutes=30` holds a thousand sockets on
one gateway, all subscribed and pinging as the web app does, and reads its
memory, open files and presence once a minute; then half drop without a
goodbye and half close politely. On this laptop (2026-11-23):

| | Start | After 30 minutes |
| --- | --- | --- |
| Sockets held, and present | 1,000 | 1,000 |
| Gateway memory (RSS) | 134 MB | 128 MB (between 123 and 135 throughout) |
| Open file descriptors | 1,022 | 1,022 |
| Presence entries a minute after every socket closed | | 0 |

No growth and no ghosts. One machine, loopback networking: a check for
leaks, not a capacity figure.

### Load against a baseline in CI

Every CI run also runs the load harness. On main, its p99s for a read, a
write and the fan-out join the last three main runs, kept in CI's cache.
A pull request fails when a p99 passes the median of those three by more
than twice their spread, and never by less than half again, since CI
runners are noisy; until three runs exist, it reports without judging
(`scripts/bench/baseline.ts`).

---

## How it is put together

```text
frontend/        Next.js 15, React 19, Tailwind
backend/
  api/           Fastify HTTP API
  realtime/      Bun WebSocket gateway: fan-out, presence, document rooms
  worker/        background jobs
  auth/          Argon2id passwords, opaque sessions, two-factor, passkeys
  database/      Drizzle schema and migrations
  mailer/        mail port plus drivers
  mcp/           the MCP server agents call, with their own tokens
  metrics/       Prometheus registry
  storage/       uploaded files
  telemetry/     traces and logs
shared/
  contracts/     Zod schemas, the permission matrix, wire events
  sync/          offline queue, CRDT glue
robis-ml/        duplicate detection, priority triage, project plans (Python)
```

`shared/` is a third top-level directory rather than a folder inside
`backend/`, because the frontend genuinely imports it: `@robis/shared` and
`@robis/sync` are its only two workspace dependencies. Filing them under the
backend would misdescribe who uses them. The package is still named
`@robis/shared`; the directory is `contracts` because that is what is in it.

Four roles, one declarative permission matrix. Non-members get **404, not
403**. A 403 confirms the workspace exists, which is half of what an attacker
wants.

### A few decisions, and why

| Choice                    | Instead of     | Because                                                                                                          |
| ------------------------- | -------------- | ---------------------------------------------------------------------------------------------------------------- |
| Postgres `LISTEN/NOTIFY`  | Redis pub/sub  | The event publishes in the same transaction as the write, so an event cannot exist for a change that rolled back |
| Postgres `SKIP LOCKED`    | a queue broker | Jobs enqueue transactionally with the work that causes them. One fewer service to run                            |
| Keyset pagination         | `OFFSET`       | `OFFSET` re-counts every page and shifts under concurrent inserts, so readers skip rows and see others twice     |
| Opaque sessions           | JWTs           | A session dies the moment a password changes. A signed token stays valid until it expires                        |
| Postgres full-text search | Elasticsearch  | A stored generated `tsvector` cannot drift from the row it describes                                             |

Several of these also mean one fewer thing to run, which mattered on a laptop
with no Docker.

The long version, with the rejected alternatives spelled out, is in
**[docs/ARCHITECTURE.md](ARCHITECTURE.md)**.

---

## Webhooks

A workspace admin can send chosen events to another system (Automations,
Webhooks). Each delivery is a `POST` with a JSON body of ids, never words,
and four headers:

| Header | Holds |
| --- | --- |
| `x-robis-delivery` | The delivery id, the same on every retry: drop one already seen |
| `x-robis-event` | The event, such as `issue.created` |
| `x-robis-timestamp` | Seconds since 1970 when this attempt was signed |
| `x-robis-signature` | `sha256=` and the HMAC-SHA256 of `<timestamp>.<body>` with the secret shown when the webhook was made |

A receiver should compute the signature itself and compare it in constant
time, refuse a timestamp more than five minutes off, and keep the delivery
ids it has handled. `receive` in `backend/worker/src/workspace-webhook.ts`
does exactly that, and the tests use it as the receiver; a real receiver
keeps the ids in its own store for about three hours, as long as retries
can come. A delivery not answered with a 2xx is tried again after a
minute, five, thirty and a hundred and twenty, five tries in all, and each
attempt is in the admin's delivery log. The body names who acted by their
account id and kind, never by name or address; that id is still personal
data to the receiver, so a webhook should go only somewhere the workspace
would share its member list. Before every attempt the
address is checked again (https, and every address it resolves to public),
and the admin who made the webhook must still be able to read the event;
if not, it is skipped and logged as such.

## Machine learning

`robis-ml/` finds possible duplicate issues, suggests a priority, and
drafts a project plan from a description of an app. All three are
advisory; nothing acts on a prediction, and a plan is a draft a person
edits before it is filed.

Duplicates were found with word TF-IDF first, because one workspace's
issues are short and full of shared project vocabulary, and the limit was
written down: "auth" matched at 0.64 where "authentication" matched at
0.26 for the same intent. Since 2026-11-24 the service uses a small
sentence model (all-MiniLM-L6-v2, Apache 2.0, on the CPU) wherever its
files are present and match their recorded hashes, and falls back to
TF-IDF where they are not. On the held-out half of a labelled set it
raised recall from 12 of 35 to 23 of 35 and cut false alarms on
near-misses from 5 of 15 to 1 of 15. The set was written by the author,
so these are not production figures. Below 40 triaged issues the priority
model **declines to predict** rather than returning a confident-looking
guess.

It sits behind a shared service token and is wired into the issue composer:
typing a title shows possible duplicates and a suggested priority. The
landing page lets anyone try the duplicate finder over a fixed sample of
made-up issues and the planner from a short description, through two
rate-limited routes that read no workspace and keep nothing
(`POST /public/similar` and `POST /public/plan`). If the
service is missing, slow or broken, the hints disappear and filing still
works; drafting a plan then says the planner is unavailable.

The planner reads no workspace data and uses no paid service: a
hand-written catalogue of building blocks, a feature model trained on
generated descriptions, and plain scheduling for the order, who does what
and the days. Details and figures are in
**[robis-ml/README.md](../robis-ml/README.md)**.

---

## Built to be read

A portfolio project, built to be read. It is live at
[robis.me](https://robis.me) on a single computer behind Cloudflare, and
every service's container is built, started and driven end to end by CI on
every push. Nothing here is a security or
compliance claim: it describes what the code does and what was measured.

What is left, the known gaps, what waits on legal review and what is
deliberately not being built are in **[docs/ROADMAP.md](ROADMAP.md)**.
