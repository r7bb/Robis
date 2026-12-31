# Roadmap

Where Robis is, what is left, and what is deliberately not being built.

Status (2026-12-29): **10199 TypeScript tests, 230 Python tests (two of
them skipped in CI), lint and typecheck clean, production build passing.** This is the one place test counts are kept; a
test (`tests/doc-links.test.ts`) refuses a count anywhere else, so the other
documents point here instead of drifting.

A full inventory of what exists is in
[COMPLETE_APP_SUMMARY.md](../COMPLETE_APP_SUMMARY.md). The reasoning behind
each choice is in [ARCHITECTURE.md](ARCHITECTURE.md).

**One home per topic.** Status, the known gaps and what is deliberately not
being built are written here and nowhere else; the reasoning lives in
ARCHITECTURE.md and the inventory in COMPLETE_APP_SUMMARY.md, and the other
documents link to them. `tests/doc-homes.test.ts` refuses those sections
anywhere else. **When a feature lands**, search the docs for anything still
calling it missing (`git grep -n -iE "not yet|no .* yet|missing|gap"` over
`*.md`) and correct it in the same commit.

---

## Shipped

**Foundation.** Bun monorepo, Fastify API, Drizzle and Postgres, Next.js web
app, CI running lint, typecheck, tests, the Python suite from its lock and a
production build, installing exactly what the lockfiles record.

**Tenancy and authorisation.** Workspaces, four roles, one declarative
permission matrix, 404-not-403 for non-members, and keys that carry the
workspace, so the database itself refuses a row pointing into another
workspace.

**Audit trail.** Every workspace change recorded in the transaction that
makes it, numbered per workspace and chained, each event signed with an
HMAC key held outside the database; an app database role that can only
append to it; an append-only trigger; a verify endpoint that names the
first broken link and starts from a signed checkpoint; reads, exports and
checks recorded as events; a keyset-paged
export; an at-least-once HTTPS stream to a SIEM with an idempotency key per
event; a Security view for admins. Gaps and limits are listed in
`docs/PLATFORM_PLAN.md`, Phase 2.

**Accounts.** Argon2id passwords, opaque sessions, login timing equalisation,
password reset and email verification sent by the worker over SMTP, account
settings.

**Realtime.** Postgres `LISTEN/NOTIFY` as the backplane, a separate Bun
WebSocket gateway, presence with TTL sweep, live board and comment updates.

**Offline.** IndexedDB mutation queue, exactly-once via client ids plus a
server-side idempotency ledger, an optimistic board that works with the
network off, a service worker, a sync status indicator.

**Documents.** Yjs CRDTs over the gateway, `bytea` storage, an append-only
update log with compaction, live cursors.

**Chat.** Workspace channels, message history with keyset paging, moderation,
day separators and author grouping, realtime delivery carrying ids only.

**Insights.** Cycle time and throughput per project from the status
changes in the audit trail: the median, its spread and the issues behind
it, the median time spent in progress and in review, and below ten
finished issues the counts instead of a figure. Tested against a seeded
history with hand-worked answers. System health beside
it: hint acceptance for admins, and for the server's operators the job
queue, sync lag and live-update latency, from timings the services record
as they work.

**Meetings.** Scheduling, invitations intersected with the roster, RSVP,
reschedule-clears-answers, cancel-not-delete. Next up in the top bar names
the meeting under way or within the hour, in any of your workspaces.

**Home.** Today and Workspaces as two sections under the greeting, beside a
low river of the last two weeks of activity across your workspaces. Today
is a set of cards each person may show, hide and order (Catch me up, Needs
you, Your day, Mentions, Meetings today, Yours by board), kept with the
account. Your day plans the working day from nine to six around meetings
in fifty-minute focus blocks, and opened early it waits for the morning.

**Search, notifications, background work.** Postgres full-text search over
issues, documents, comments, chat, space threads and replies, and meetings; a
notification inbox with dedupe; mention, space reply and answer notifications
and stale-issue nudges on a `SKIP LOCKED` job queue.

**First run and empty views (C5).** A new account goes from sign-up to a
board with work on it in nine clicks: a workspace, its look and a teammate,
then a first project from a template (software or event planning).
Every empty view says what goes there, in its guide's words,
with the one button that fills it, and a demo workspace with a board, a
document, a channel and a meeting can be opened from the first run.

**Data in and out (C6).** An admin exports a whole workspace as JSON
lines with its images in one zip, built by a job and downloaded once
through a five-minute single-use link, each step audited. A board imports
issues from a CSV file, a Robis export or a GitHub repository, statuses
and labels mapped, and a rerun adds nothing; an export imported into a
fresh workspace reproduces issues, comments and labels. Account deletion
(transfer or delete each owned workspace) came with B3.

**Accessibility and languages (C9).** axe-core checks every
page the screenshot script captures, on three themes, in CI, and fails on
serious or critical findings; the contrast, naming and keyboard problems
it found are fixed. Nothing on the landing page moves when reduced motion
is turned on, even with the page open, and the journey checks that its
tiles stay still. Every dialog works by keyboard and is named
for screen readers, checked by a journey. Strings live in typed message
files, English and Spanish (written during the build, not yet read by a
native speaker), chosen on the account page or from the browser; every
date, time and number follows the viewer's locale through one module. The
shell, calendar and Spaces are translated; other screens move a key at a
time ([Languages](LANGUAGES.md)).

**Phone and installable app (C8).** A manifest and icons so
a phone installs Robis to its home screen, and every page checked at
390 by 844 by a browser journey. An issue seen once opens with no network
and a comment written then is sent once on reconnect, checked at phone
size with the network off. A photo, link or words shared from another
app become an issue on the board picked, through the same offline queue.
On a phone a workspace works like an app: a tab bar at the bottom for
Feed, Boards, Chat, Inbox and Search, in an order each person can change
on the account page, a one-row bar at the top and only the middle
scrolling, with text boxes at 16px so iOS does not zoom in. A
Download page shows how to install Robis on the device in hand.

**Integrations (C7).** Outgoing webhooks per workspace:
chosen events, HTTPS only, signed with HMAC over a timestamp and the body,
a delivery id that stays the same across retries, five tries over two and
a half hours and a delivery log for admins; payloads hold ids and only what the
webhook's maker may still read. Personal access tokens for the API:
read only unless allowed to write, shown once, stored as a hash, honoured
on workspace routes only, revoked at once, with their last use. GitHub
pull requests show on the issues their title or branch names, and a
merge can move the issue to done. An API reference, docs/API.md, is
written with the OpenAPI document from the same contracts, and a running
server serves that document at /api/openapi.json.

**Load, soak and failure drills (E2).** The worker, gateway, Postgres and
ML service each broken on purpose in CI, recovering with no lost write
and nothing done twice; the load harness in CI against a baseline of the
last three main runs; a thousand sockets held for half an hour with no
growth and no ghosts.

**Automation rules (B9).** Rules with a trigger, conditions and an action
(field changes, comments, notices, channel posts, signed webhooks to public
https addresses), run once per change as a recorded actor, never on their
own change, chains stopped three deep, managed on the Automations page.

**Agent workflows.** A fixed catalogue of three, each running as its own
agent member with a token made per run and bounds on steps, writes and runs
a day: triage (a comment with its reasons, then priority, a label and the
person on duty proposed as one change), a stale review chaser (nudge on day
3, comment on day 5, the board's approver on day 7) and a weekly update
drafted on Friday afternoon for the approver an admin named per board, who
alone posts it. Changes wait as proposals for a person to approve or
decline and lapse after seven days; admins may let triage set priority or
labels directly, pause any or all, and a workflow mostly declined over
thirty days pauses itself. Rewording the weekly draft with a language model
is off by default, shown as generated beside the template and counted per
month ([proposal](proposals/dms-and-agent-workflows.md), Part 2). No
workflow builder, by decision.

**Calendar (B8).** A private feed per person, revocable; weekly
repeating meetings kept at the organiser's local time across clock
changes; .ics import, with invitees matched to the roster for admins; and
a week view of meetings and due issues in the viewer's own zone, where
pressing and dragging on empty time draws a meeting in quarter hours and
a meeting opens as a card to answer yes, maybe or no.

**Direct messages.** One to one, or groups of three to eight, behind an
owner's switch that starts off. Their own tables, reached only through
the caller's current place in a conversation: admins and owners cannot
read them in the app or the export, agent tokens and personal access
tokens are refused, guests answer but do not start, and rejoining a
workspace does not bring old conversations back. Unread counts, typing,
notices that say who wrote but never what, edits, replies, reactions,
pins and pictures; leaving, blocking, and reports that copy only what a
participant chooses to show. Search over your own conversations, a
download of them by a link that works once, a retention period an owner
may set, and an account's messages deleted with it. A canary test reads
every other surface for a direct message's words. The design and the
owner's decisions are in
[proposals/dms-and-agent-workflows.md](proposals/dms-and-agent-workflows.md);
the threats in [THREAT_MODEL.md](THREAT_MODEL.md). The retention, report
and deletion rules are a draft for legal review.

**Decisions.** What a team chose, why, and what it set aside, keyed
`DEC-12` per workspace with no gaps, linked to the room message, Space
thread or reply, meeting, issue, document or comment it came from, and
never to a direct message. Proposed by members and agents, decided by its
owner or an admin and never by an agent; once decided its words do not
change, and the decision page checks them against the hash its audit event
holds and names that event when they differ. A correction supersedes or
reverses it. Guests read decisions as they read issues; a source the
reader cannot open shows only its kind. Followers hear when one is
replaced, its owner on the day set to look again, on a Home card too.
Search, filters, `DEC-12` links with a card in chat and comments, the
export, the Robis import, webhooks, three MCP tools (list, read, propose)
and a draft from Sapha when assistance is on
([proposal](proposals/decisions-and-contribution.md), Part 1).

**Contribution records.** One person's record for a period, worked out
when it is opened from the audit trail and the tables already kept, never
stored as a judgement: issues finished and filed, reviews, unblocking,
documents (characters put in and taken out, now that each batch of edits
keeps its author), decisions, answers, meetings said yes to (never
"attended"), meeting notes and time as logged. Counts only, never added
up, weighed or ranked; below ten events a category shows the list rather
than a figure. Everyone sees their own and members a teammate's; guests
neither. A record downloads as JSON naming the audit range and chain head
it came from, and a check walks that range and names the first changed
event; it covers only the categories that are audit events, and the file
says which.

**Check ins and the team charter (D1 to D4).** Off until an admin turns
them on: rounds every few weeks (four to start) on a chosen weekday in the
workspace's zone, open five days, opened and closed by the worker. Each
member says what they did (prefilled from their record, editable), what
got in their way, and yes, partly or no for each teammate, with a note if
they want; answers wait on the device offline and land once. Results reach
the person rated as counts with notes, never who gave them, and with fewer
than three raters only that the team answered. Guests and agents never
answer and are never rated. A document can be made the team charter, from
a ready made template; each member's agreement keeps the version of the
words and is an audit event, and when the words change everyone is asked
again, once the text has settled.

**Course mode and the observer (D5).** One setting, This team is for a
course, turns on check ins, offers the charter and lets an admin make one
guest the observer. Every member is first shown what is recorded and who
can see it and answers yes or no, kept with the version of the words; a no
keeps them in the team. The observer reads, for members who said yes,
contribution records as counts, each closed check in round as counts for
the whole team, and decisions without who made them: never a rating, a
note or who rated whom. Anyone who has not said yes is a name marked not
yet agreed, left out of the rest. Every observer read is an
`observer.viewed` audit event the team sees in Activity, and turning
course mode off ends the observer at once. Agents are never observers
([proposal](proposals/decisions-and-contribution.md), Part 2). **Removed
on 2026-12-30**, with every other course feature, when Robis turned to
professional teams; the tables stay with their rows (see
[THREAT_MODEL.md](THREAT_MODEL.md#course-data-left-behind)).

**Organization mode (O8).** One setting, This is a student organization,
turns on seats with terms and binders, handovers, motions and votes,
minutes and the organization calendar together. Club and Student
government templates add seats, yearly dates and, for a student
government, a quorum, once; off hides it all and deletes nothing
([HOW_IT_WORKS.md](HOW_IT_WORKS.md#organization-mode),
[proposal](proposals/rewind-organizations-and-more.md), Part 2).

**Security checks (E3).** Trivy scans the repository and the images, an
OWASP ZAP baseline scan of the stack runs in CI against triaged rules, and
a threat model covers uploads, stories, agents, outbound calls, tokens and direct messages
([SECURITY_CHECKS.md](SECURITY_CHECKS.md), [THREAT_MODEL.md](THREAT_MODEL.md),
[SECURITY.md](../SECURITY.md)). What is checked, not a claim of security.
No active scan yet, and nobody outside the project has tested it.

**A lively demo.** `bun run demo:life`, or the stack with `--profile
demo`, keeps the seeded teammates present and has them and two agents
chat, post, react, comment and move work along from written lines,
through the API. `bun run demo:day` fills the local stack once with a
full working day in every demo workspace. Development only.

**Browser journeys (E1).** Twenty-six whole journeys in real Chrome against
the container stack, in CI on every push and pull request, each with
fresh accounts in Chromes of their own. A queue made to send nothing
fails the offline journey. A WebKit smoke test opens the landing page, the
tour, What's new and a sandbox board in Safari's engine, as an iPhone 15
and as desktop Safari.

**Operations.** Prometheus metrics on the API and gateway, a load harness with
published numbers, a screenshot script that drives a real browser.

**Presentation.** A landing page rebuilt on 2026-12-23: it opens dark on
the name, whose letters answer the pointer and which docks into the header
as the page turns to day; then the promise over a board whose tiles can be
dragged, a dark chapter of the questions a team asks, a lime chapter with
the answers, four feature tiles with small moving scenes of the app, how
to start in three steps, a few plain questions as folder tabs, and the way
in. Since 2026-12-24 the landing is kept short and plain, and the
hands-on parts are on How it works: cut the network while editing a card
and watch both edits merge, make an automation rule and watch it act on
sample issues, try the duplicate finder and the planner against the live
models (rate limited per network address, text not stored), the rest of
the app at a glance, the newer parts grouped by the job they do, each
linked to its What's new entry, what decisions, contribution records,
check ins, the charter and organization mode keep and who sees each, and
the engineering questions. The public pages share a search
(Cmd K, Ctrl K or a slash), and the not-found page offers the page a
mistyped address meant. Its
motion pauses off screen and in hidden tabs and stops under reduced
motion. Also a README and 37 screenshots captured from the running app
(between 29 October and 21 November, so some screens have changed since).

**The look (2026-12-22 and 23).** Nine themes; new workspaces start on
Midnight with a lime accent, and the public pages wear Paper, black on a
soft grey-white. A colour family of six tints, each a block and an ink
held over 7:1, gives avatars, boards, spaces, home cards and calendar
meetings a colour of their own. Priority is a plain word so red means
overdue. The rules are in [DESIGN.md](DESIGN.md).

**Visitor sandbox.** `/try` makes a workspace already in use, for a day,
with no account. By contract it may not reach people outside it, send to
an address or URL, make anything public, outlive itself, store a lot or
cost money (`shared/contracts/src/sandbox.ts`), and its other writes are
counted an hour.

**Machine learning.** `robis-ml/`: duplicate detection and priority triage,
behind a service token, wired into the issue composer. Typing a title shows
possible duplicates with a match percentage; a missing or broken ML service
degrades to no hints and never blocks filing. The priority model is wired in
the same way: the composer offers a suggested priority with its score, filed
only if somebody presses Use, and below the 40-issue training minimum it says
so with the counts instead of guessing. Triage evaluation is repeated
stratified k-fold against a stratified-random baseline with a margin gate, a
time-ordered holdout, and a Brier score. Duplicate detection is measured
against a labelled set of 84 queries: pair-level precision and recall, with a
threshold chosen on a dev half and reported on a test half with Wilson
intervals. On the test half: precision 0.79, recall 0.62, and 0 of 7 on
lexical-gap duplicates. The set is small and written by the project author,
so these are not production figures. The dev-chosen 0.40 was not confirmed
as better than the old 0.35 on test; the difference is inside the noise. A
test keeps the default threshold equal to the dev choice. Cached models are invalidated by a `(count, max(updated_at))`
fingerprint rather than a timer.

A project planner (`robis-ml/robis_ml/planner/`, `POST /plan`) drafts a plan
from a description of an app and the people on it: tasks from a hand-written
catalogue, a self-trained feature model that asks where it is unsure, and
plain scheduling with contract-first arrows so frontend and backend work side
by side. On hand-written sets by the same author, the feature model is not
shown to beat keyword matching (its questions do most of the work), and
the arrows for a task added by hand score 0.80 F1 against 0.66 for the
template alone. A first model for "does task A wait for task B" lost to the
plain template (0.49) and was removed. The API drafts a plan through it and files an
edited plan on a board in one step (an issue, its tasks as sub-issues with
assignees, estimates and due days counted in working days from the day work
starts, blocked-by links). A board's Plan a project button, the command
palette and Sapha ("plan a calculator app on Web") open it: describe the app
and the people, answer its questions, then edit a lane per person before
adding it. Working days skip weekends and days off: an admin keeps the
workspace's (People page), a plan starts with those from its start day and
may change its own, and moving what waits on a late issue steps over them.
Nothing knows public holidays by itself. People add their own days away on
their account page (shown on the calendar and on name hovers to those who
share a workspace with them), a plan dates each person's tasks round
them, and an issue's page says when it is due on its assignee's day away and
marks who is away in its assignee list.

---

## Pick up here next session

### 1. A labelled set somebody else wrote

**Partly done (D1, 2026-11-24).** A second set of 120 queries, tagged by gap
kind, with its split stratified by kind and topic and committed before the
report; a test freezes the test half to the report alone. Results are in
the ML README: `char_wb 3-5` again had fewer hard-negative false alarms (1 of
15 against 5 of 15) and neither model found a lexical gap (0 of 10). It was
written by the same author as the model, at the owner's request, so it
is not independent. What remains is a second author following
`robis-ml/robis_ml/datasets/independent/GUIDE.md` without seeing the model.

### 2. Stemming, then embeddings, for the lexical gap

**Measured (D2, 2026-11-24).** On the second set's dev half, stemming and a
words-plus-embeddings blend failed the rule; MiniLM sentence embeddings met
it (lexical gap 3 of 10 against 1, hard-negative alarms 9 of 15 against
14), and on the test half had recall 0.66 against 0.34 and 1 of 15 alarms
against 5. **Served** from the ML image since 2026-11-24 (fetched and
hash-checked at build; 3.8 ms a query at the median), with word TF-IDF as
the fallback where the model is absent.

### 3. Mail beyond the first driver

SMTP is in, and account mail goes through the job queue. A mail job that
dead-letters raises the RobisDeadLetters alert, with its runbook entry, and
shows on Insights. Production relays through Brevo, and since 2026-12-27
its bounce and complaint reports stop mail to an address when
`MAIL_EVENTS_TOKEN` is set. What is left: another provider's reports, and
soft bounces that never end.

### 4. Decide what a verified address gates

Settled (B4, 2026-10-16): joining a workspace. Adding someone is now an
invitation they accept or decline, and accepting needs a confirmed address;
the workspaces page says so and offers the link again. Everything else a
new account does still works before the address is confirmed.

### 5. Deferred review findings

- (Done 2026-11-27: the login page is on `AuthShell`, with the other auth surfaces.)
- (Done: `trustProxy` pinned, and no-referrer / no-store on token pages.)

---

## A quality fix each week

From the fourth UI review ([ui-review-4.md](proposals/ui-review-4.md)):
alongside whatever else a week holds, ship one small fix to something
that already works, a rough edge or a paper cut rather than a feature.
Issues for it carry the `quality` label on GitHub (made 2026-12-28), and
each week takes one from there. The craft pass of 2026-12-28 (menu keys,
one tooltip, a picker that keeps still, a quieter sidebar, calmer motion)
is the first batch; its rules are under Craft rules in
[DESIGN.md](DESIGN.md).

## Remaining backlog

**Operations.** A5 is done: traces join every service, logs are JSON
lines naming their trace, and alert rules have promtool tests and a
runbook. Not yet tried against a real collector or Prometheus, since none
runs here. The images still run
`apt-get upgrade` over their pinned bases: on 2026-10-31 the newest
`oven/bun:1.4.2-slim` digest had three critical findings with a fix, which
the upgrade removes and the image scan would otherwise fail on. Drop the
step once a digest Dependabot proposes scans clean (stage 4, item 38).

**Product.** Sapha reads a dozen kinds of request in the palette at once,
and with assistance on is a full assistant in a side panel: it looks things
up as the person in a few steps, answers with links to what it looked at,
and proposes changes for a yes. Boards can hold work from outside in a
triage inbox until someone decides, and a shipped release's notes can go
on a public page an admin chooses the words for; guests may suggest
issues into triage. Next: trying Sapha on a real provider key (paid calls,
waits on the owner). (Drag and drop on the board, the search results page,
filtering by label and bulk actions, once listed here, are built: see
`frontend/features/board/` and the search page.)

**ML.** Sentence embeddings are served for duplicates, with TF-IDF as the
fallback (`robis-ml/README.md`); the next step is a labelled set large enough
to tune the threshold per workspace rather than once.

---

## Blocked by this machine

Not skipped, blocked. Each is stated rather than disguised.

| Blocked | Needs |
| --- | --- |
| Deployment | A host and accounts, chosen by the owner (A4) |

The container build is no longer blocked. It is verified in CI, by the
`containers` job on every push: every image built, the stack started with
every health check passing, a smoke test through sign-up, email, a
workspace, a live issue and an upload, and an image scan. It has also been
run on the development machine.

---

## Known gaps

| Gap | Why |
| --- | --- |
| Attachments beyond images, PDFs and text | Images, PDFs and text files (.txt, .log, .csv, .md) are accepted (a PDF is rewritten without its metadata, scripts or embedded files, pictures inside it kept as they are; a text file is kept as it came once shown to be UTF-8 text); other files, such as office documents and archives, are not, because they cannot be read and cleaned the same way |
| Mail deliverability | Sent over SMTP; plain text by choice. Notification mail carries an unsubscribe link and a `List-Unsubscribe` header. With `MAIL_EVENTS_TOKEN` set and Brevo's webhook pointed at `/api/mail/events`, a hard bounce, an invalid address, a block or a spam complaint stops mail to that address until its owner turns it back on (docs/DEPLOY.md). Only Brevo is tried, as the SMTP relay and for these reports; no other provider's reports are read. Soft bounces are ignored, so a mailbox that keeps filling up is still mailed. The webhook itself has been tested with requests shaped like Brevo's documented events, not yet with Brevo calling it |
| Object storage | The S3 driver is tested in CI against S3Mock, not against a cloud provider |
| Deployment | Live at robis.me, run from one computer through a Cloudflare tunnel (`docs/DEPLOY.md`), so it is up only while that computer is. No hosted server yet |
| Project planner accuracy | Measured only on small sets by the author of its training lists, partly read while it was built; not shown to beat keyword matching on features; real input not measured; see `robis-ml/README.md` |
| Duplicate detection, reworded intent | The served sentence model finds 1 of 10 lexical-gap duplicates on the second labelled set's test half (recall 0.66 overall, against 0.34 for word TF-IDF), and that set's author is not independent; see `robis-ml/README.md` |

A hosted server waits on choosing a host and accounts. Other attachment
kinds, and duplicate recall for intent reworded with almost no shared words,
are real work that has not been done.

## Waiting on legal review

The audit trail is built to outlive the accounts it names. New member events
record a username rather than an email or real name, kept beside the hashed
trail so `bun run audit:erase -- <user id>` can remove it while the chain
still verifies. That erasure is a technical design marked for legal review,
not a claim about any law. Events written before it hold their username,
or before usernames their email, inside the hashed payload, where erasing
it would break the chain. How long to keep the trail, and how that sits
with a request to erase someone's data, needs a legal review before any
real users. The terms and privacy pages are drafts for the same review, and
the minimum age (16) is a placeholder. What each account agreed to is
stored (the age confirmation, the terms version and when), and so is its
answer when the terms change; how long those records are kept is part of
the same review. The privacy notice's paragraphs on contribution records,
check ins and the course data left behind are drafts for the same review,
and so is how long check in answers are kept (today, until the
workspace is deleted, an owner clears them or the person deletes
their account).

---

## Deliberately not doing

**Any compliance claim.** The code does what these documents describe. That
is not the same as being certified, secure or compliant, and they do not say
it is.

**A public project directory with match percentages.** Robis workspaces are
private tenancies with invite-only membership, and the 404-not-403 rule is
tested. A public discovery surface would contradict that access model rather
than extend it. If it is ever wanted, it belongs as a separate public surface
with its own threat model, not as a flag on `workspaces`.

**Conferencing.** Robis stores a link. Minting rooms would put a third party
in the request path and imply a provider relationship that does not exist.

**Microservices beyond those that exist.** The API, gateway, worker and MCP
server are split because they have genuinely different runtime shapes. Splitting further
would add network calls between things that share a transaction today.

**Kubernetes manifests nobody has run.** Writing deployment configuration that
has never been applied produces documentation that is wrong in ways no one can
see. It stays out until there is somewhere to deploy to.
