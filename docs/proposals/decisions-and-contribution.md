# Proposal: decisions and contribution records

**Status (2026-12-26):** Part 1 (Decisions, milestones A1 to A6 and B1 to
B6) is built; Part 2 (contribution records and check ins) is in progress.
Part 1 follows the owner’s answers to questions 1 to 3 below: yes, guests
read decisions as they read issues; yes, agents propose decisions over MCP
and never decide them; yes, Sapha drafts a decision only as a proposal
card, and only when assistance is on. Two changes from the text as
written: migrations are no longer numbered here (the schema change is
generated from `backend/database/src/schema.ts`), and the assistant is
Sapha in the code. The text below is the proposal as it was written.

A draft for the owner to decide on, written 2026-12-26 from the code as it
stands (main at migration `0191_board_dependencies.sql`). Nothing here is
built. It describes what the design would do and what would check it; it
claims nothing about fairness in grading, privacy in any legal sense or
compliance with any standard. The parts that read like policy (what an
instructor may see, how long check in answers are kept) are a draft for
review, as the DMs proposal was.

Meant to live at `docs/proposals/decisions-and-contribution.md`, beside
[dms-and-agent-workflows.md](dms-and-agent-workflows.md).

---

## Why

Robis already holds the conversation (rooms, Spaces, meetings), the work
(issues, documents) and a signed audit trail in one place. Two things teams
lose all the time sit exactly between those:

1. **Why something was decided.** The choice is made in a room or a
   meeting, and a month later nobody can find it or say what was rejected.
   Other tools fix this with Slack add ons; Robis can do it natively,
   because the message, the issue and the audit chain are already its own.
2. **Who did what, in a way the team trusts.** Student teams in particular
   fight over free riding, and research on peer evaluation points at two
   things that help: an automatic record of activity, and check ins held
   every few weeks rather than once at the end. The audit trail is that
   record, and it is tamper evident, which nothing else in this space has.

One line for the landing page, if both ship: *Where your team's decisions
and contributions are on the record.*

---

## Part 1. Decisions

### What a decision is

A decision belongs to one workspace and optionally one board. It has a key
like an issue (`DEC-12`), numbered per workspace.

| Field | Notes |
| --- | --- |
| Title | Short, as a heading |
| Statement | What was chosen, in a sentence or two |
| Why | The reasoning |
| Options | Each option considered, marked chosen or not, with a reason for each one set aside |
| Owner | The member accountable for it |
| Confidence | Low, medium or high. A low confidence decision is the first to look at again |
| Revisit on | Optional day; the owner hears of it then |
| Status | Proposed, decided, superseded, reversed |
| Sources | Links to what it came from: a room message, a Space thread or reply, a meeting, an issue, a document, a comment |
| Superseded by | The decision that replaced it, if any |

### Lifecycle

- **Proposed.** Any member may propose. Text is editable while proposed.
- **Decided.** The owner, an admin or the workspace owner marks it decided.
  From then on the statement, why and options never change. A correction is
  a new decision that supersedes it.
- **Superseded.** Set automatically when a newer decision names it.
- **Reversed.** A new decision whose statement undoes it, linked both ways.

The state machine is pure and shared, as `shared/contracts/src/asks.ts` is
for asks: `shared/contracts/src/decisions.ts` with `DECISION_STATES`,
`DecisionAction` and a `decisionState()` read from the row, so the server
and the web app decide the same way.

### Where decisions come from

- **A room message:** the message menu gains *Record as decision*, next to
  making an ask. The message becomes the first source.
- **A Space thread:** *Record as decision* on the thread or on the marked
  answer.
- **A meeting:** each meeting card gains a Decisions section; a decision
  made there lists the meeting as its source.
- **An issue or document:** *Record a decision* in the header, linking back.
- **The palette:** *New decision*.
- **Sapha (optional):** with assistance on, Sapha may draft a decision
  from a selected thread, filling statement, why and options from what was
  said. It arrives as a proposal card the person edits and confirms, like
  every other Sapha change. Off unless assistance is on.

Agents may propose decisions over MCP but never mark one decided.

### The audit trail

Each step writes an event in the same transaction, through the existing
`audit.ts` path: `decision.proposed`, `decision.edited` (proposed only),
`decision.decided`, `decision.superseded`, `decision.reversed`,
`decision.source_added`.

`decision.decided` carries a SHA-256 of the statement, why and options in
its payload. A new check, `verifyDecision(id)`, recomputes it from the row:
if the text was changed behind the app's back, the decision page says so
and names the event. Names go in the personal fields
(`audit-redaction.ts`), so erasure keeps working.

### Where decisions show

- A **Decisions** page per workspace: filter by board, status, owner and
  "revisit due"; search.
- A **hover card** for `DEC-` keys in chat, comments and documents, as
  issue keys have now.
- On an **issue or document**: the decisions linked to it.
- A **Home card**, *Decisions to revisit*, for the owner.
- **Notifications:** revisit due (owner), superseded or reversed (anyone
  following the decision; whoever proposed, decided or is a source author
  follows already).
- **Search** over title, statement and why.
- **Export:** decisions, options and sources in the workspace export, and
  restored by import.
- **Webhooks and MCP:** the events above as webhook kinds; MCP tools
  `list_decisions`, `read_decision`, `propose_decision`.

### Access

- A decision is readable by anyone who can read the workspace, guests
  included, unless it is on a board they cannot see.
- A source link shows only to people who can read the source. A message
  in a room you cannot read shows as "a message in a room you are not in".
- **Direct messages can never be a source.** The route refuses a DM id,
  and the existing DM canary test is extended to read the Decisions page,
  its search and its export for a DM's words.
- Outsiders get 404, as everywhere else.

### Schema and routes

Migration `0192_decisions.sql`:

- `decisions` (id, workspace_id, project_id null, number, title, statement,
  rationale, confidence, status, owner_id, proposed_by_id, decided_by_id,
  decided_at, revisit_on, superseded_by_id, content_hash, search_vector,
  created_at, updated_at); unique (workspace_id, number).
- `decision_options` (id, decision_id, position, label, chosen, reason).
- `decision_sources` (decision_id, kind, ref_id, added_by_id, added_at);
  kind in message, thread, reply, meeting, issue, document, comment.
- `decision_follows` (decision_id, user_id).

Permissions in `shared/contracts/src/rbac.ts`: `decision:read`,
`decision:propose`, `decision:decide`, `decision:supersede`. Agents get
read and propose only.

Routes under `/workspaces/:id/decisions` (list, create, search),
`/decisions/:decisionId` (read, edit while proposed, decide, supersede,
reverse, follow, verify), `/decisions/:decisionId/sources`.

---

## Part 2. Contribution records and team check ins

### Principles

These come first because this part can easily turn into surveillance.

- **The team's own record.** Each person always sees their own record.
  The team sees the team's. Anyone outside sees it only if the team turns
  that on.
- **Counts, not scores.** No single number, no weighting, no ranking, no
  leaderboard. Each category is a count with the events behind it one
  click away.
- **The ten rule.** As in Insights, below ten events in a category the
  record shows the list itself, not a figure or a chart.
- **Glue work counts.** Reviews, unblocking, answering questions in Spaces,
  recording decisions and writing meeting notes are categories of their
  own, so the person who keeps the team moving is visible, not only the
  person who closes the most issues.
- **Honest labels.** Robis records that someone said yes to a meeting, not
  that they attended. The record says "said yes to 6 meetings".
- **No hours, no keystrokes, no after hours tracking.** Time logged on
  issues appears only as the person logged it.

### The contribution record

Computed from the audit trail for a person and a period, never stored as a
judgment. Categories:

| Category | From |
| --- | --- |
| Issues finished | Moved to Done while they were the assignee |
| Issues filed | Created by them |
| Reviews | Comments or status changes by them on someone else's issue while it was In review |
| Unblocked | Issues of theirs finished that others were waiting on |
| Documents | Documents they edited, with how much they wrote (needs the change below) |
| Decisions | Proposed or decided by them |
| Answers | Replies of theirs marked as the answer in Spaces, and asks they answered |
| Meetings | Meetings they said yes to |
| Time logged | As they logged it |

**One real gap to fix first:** `document_updates` has no author column, so
today Robis cannot say who wrote what in a document. The live gateway
knows the session user for every update, so the change is to add
`author_id` (null for agents run from the server, which already record
themselves) and keep it through compaction as per author counts of
characters inserted and removed. This also opens a later feature: showing
in a document which passages a person wrote and which an agent wrote.

**Verifiable.** A record can be downloaded as JSON that names the audit
sequence range it was built from and the chain head at that moment. Anyone
with read access to the workspace can run verify against that range and
confirm nothing in it was changed afterwards.

### Team check ins

A workspace can turn on check ins (off by default).

- **Rounds:** every N weeks (default 4), opened on a chosen weekday, open
  for 5 days. Research suggests regular rounds reduce free riding and give
  someone who fell behind a chance to recover; a single end of term round
  does not.
- **Each member answers:** what I did (prefilled from their contribution
  record, editable), what got in my way, and for each teammate: *did they
  do what they agreed?* Yes, partly or no, with an optional note.
- **What people see:** each person sees their own ratings only as counts
  of yes, partly and no, with notes, never who gave which. With fewer than
  three raters, only "your teammates answered" is shown.
- **Between rounds:** the next round shows each person how their own
  counts moved.
- Who else may see answers is a decision for the owner (below).

### Team charter

A document template, *Team charter*: roles, how often the team meets, how
decisions are made, what happens when someone misses a deadline. Each
member marks it agreed; each agreement is an audit event
(`charter.agreed`). When the charter changes, agreements reset and members
are asked again.

### Course mode

One workspace setting, *This team is for a course*, that turns on together:
the charter template, check ins every 4 weeks, contribution records and an
observer. The existing coursework board template offers it at the first run.

**Observer.** A guest who can read the contribution records, check in
summaries and decisions, and nothing else they would not already read as a
guest. They cannot see individual check in ratings unless the owner
decides otherwise. Every observer view is an audit event, so the team can
see when and what the instructor looked at.

**Consent.** Turning on course mode or check ins shows every member what
will be recorded and who can see it, and records each member's yes through
the existing `consent.ts` path. A member who has not said yes is listed as
"not yet agreed" and their record is not shown to the observer.

### Schema and routes

Migration `0193_contribution.sql` (and `0194_document_update_author.sql`
for the author column):

- `workspaces.course_mode`, `workspaces.checkin_every_weeks` (null when off),
  `workspaces.checkin_weekday`.
- `checkin_rounds` (id, workspace_id, opens_at, closes_at).
- `checkin_responses` (round_id, user_id, did, blocked_by, submitted_at).
- `checkin_ratings` (round_id, rater_id, ratee_id, answer, note); readable
  by the ratee only through an aggregate route, never row by row.
- `charter_agreements` (document_id, user_id, document_version_id, agreed_at).

Permissions: `contribution:read_own`, `contribution:read_team`,
`checkin:answer`, `checkin:configure`, `observer:read`.

Routes: `/workspaces/:id/contribution?user=&from=&to=` (with the ten rule
applied server side), `/workspaces/:id/contribution/export`,
`/workspaces/:id/checkins` (rounds, answer, my results),
`/documents/:id/charter/agree`.

---

## Decisions for the owner

Answer each yes or no, as for the DMs proposal.

1. Decisions readable by guests, as issues are? (Proposed: yes.)
2. Agents may propose decisions over MCP? (Proposed: yes, never decide.)
3. Sapha may draft a decision from a thread when assistance is on?
   (Proposed: yes, as a proposal card.)
4. Add an author to `document_updates`, starting from the migration with no
   backfill? (Proposed: yes; older edits show as "before authors were kept".)
5. The observer sees individual check in ratings? (Proposed: no, only
   counts per person; notes only if the ratee chooses to share them.)
6. A member who declines consent can still be in a course mode workspace?
   (Proposed: yes, with their record hidden from the observer.)
7. Check in answers kept for how long after a round? (Proposed: until the
   workspace is deleted or the owner clears them; a draft for review.)

---

## Later, not in this proposal

- **Canvas through LTI 1.3:** install Robis in a course, pull the roster
  and its groups through Names and Roles Provisioning to make one workspace
  per group, and report check in completion (not grades) back through
  Assignment and Grading Services. Needs a university administrator to
  install the tool, so it waits for a real course.
- **Who wrote this passage:** using the new document author column to mark
  passages by person and by agent in a document's margin.

---

## Issue list

In build order. Each issue lands with its tests, its docs line
in WHATS_NEW.md, and any doc still calling it missing corrected in the same
commit, as ROADMAP.md asks.

### Milestone A: decisions core

**A1. Decision state machine.** `shared/contracts/src/decisions.ts`: states,
actions, `decisionState()`, which actions each role may take, a content hash
function over statement, why and options. Done when: unit tests cover every
transition and refusal, including "decided text cannot change".

**A2. Schema and migration.** `0192_decisions.sql` and the Drizzle tables
above, per workspace numbering, search vector. Done when: migrate up runs
clean in CI and numbering is gapless under concurrent creates (test).

**A3. Permissions.** The four `decision:` permissions in the matrix, agent
roles limited to read and propose. Done when: matrix tests cover every role,
and an agent token deciding gets refused.

**A4. API routes.** Create, read, list, search, edit while proposed, decide,
supersede, reverse, follow, verify. 404 for non members. Audit events in the
same transaction. Done when: route tests pass for each, and editing a
decided row directly in SQL makes verify name the event.

**A5. Sources.** Add and list sources; refuse DM ids; hide sources the
reader cannot read. Done when: the DM canary reads the Decisions page,
search and export and finds no DM words.

**A6. Decisions page.** List with filters, a decision page with its options,
sources, status history and verify result. Phone layout at 390 by 844. Done
when: axe passes on three themes and a browser journey files, decides and
supersedes a decision.

### Milestone B: decisions everywhere

**B1. Record as decision from a message and a Space thread.** Done when:
the menu item appears in both, and the new decision lists the message or
thread as its first source.

**B2. Decisions on meetings, issues and documents.** Done when: each shows
its linked decisions and can start a new one.

**B3. DEC keys and hover cards.** `DEC-12` in chat, comments and documents
links and shows a card, as issue keys do. Done when: the card shows
title, status, owner and confidence.

**B4. Revisit notices and the Home card.** Worker job for revisit days;
*Decisions to revisit* card in Edit home. Done when: the notice arrives on
the day in the owner's zone and dedupes.

**B5. Export, import, webhooks, MCP.** Done when: an export imported into a
fresh workspace reproduces decisions with options and sources, the webhook
kinds fire signed, and MCP `propose_decision` creates a proposed decision
only.

**B6. Sapha drafts a decision (behind assistance).** Done when: the draft
arrives as a proposal card and nothing is written until the person confirms.

### Milestone C: contribution records

**C1. Document update authors.** `0194_document_update_author.sql`, the
gateway writing the session user, compaction keeping per author counts.
Done when: two people editing one document produce correct per author
counts after compaction (test).

**C2. Contribution query.** Server side computation of every category for a
person and period from the audit trail, the ten rule applied. Done when:
tested against a seeded history with hand worked answers, as Insights is.

**C3. Contribution page.** Own record always; team record for members;
each count opens its events. Done when: journey checks a member sees their
own and the team's, and a guest sees neither unless observer.

**C4. Verifiable export.** JSON with the sequence range and chain head, and
verify over that range. Done when: changing one event in the range makes
verify fail and name it.

### Milestone D: check ins, charter, course mode

**D1. Check in schema, settings and rounds job.** Done when: rounds open
and close on schedule in the workspace's zone (test with a frozen clock).

**D2. Answering a check in.** Prefilled from C2, ratings per teammate,
autosave like half written replies. Done when: journey answers a round on a
phone with the network off and it lands once on reconnect.

**D3. My results.** Counts per answer, notes, never who; fewer than three
raters shows only "your teammates answered"; change since last round. Done
when: tests prove no route returns a rater id to a ratee.

**D4. Team charter.** Template, agree button, agreements reset on change,
audit events. Done when: changing the charter asks every member again.

**D5. Course mode and observer.** One setting, consent flow through
`consent.ts`, observer guest with read on records, summaries and decisions,
every observer view audited. Done when: an observer cannot reach individual
ratings by any route (test), and a member who has not consented is hidden
from them.

**D6. Landing and docs.** A tile on the landing page and a section on How
it works for decisions and course mode; ROADMAP.md and
COMPLETE_APP_SUMMARY.md updated. Done when: the doc tests pass and every
public page still passes axe.
