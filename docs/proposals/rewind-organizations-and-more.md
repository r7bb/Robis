# Proposal: Rewind, organization mode, and what makes Robis one of a kind

A draft for the owner to decide on, written 2026-12-28 from `main` at
migration `0229_course_schedules.sql`. Nothing here is built. Meant to live
at `docs/proposals/rewind-organizations-and-more.md`.

---

## The one sentence

*Nothing your team decides gets lost, and anyone can check it.*

Every part of this proposal serves that sentence. Robis already has the
pieces no rival has together: offline work that lands exactly once, a
signed audit trail, decisions that cannot be quietly rewritten,
verifiable contribution and signed proofs. What follows turns those
pieces into things people can see, feel and talk about.

## What users need, from research

- **Teams lose decisions in chat.** Decisions made in Slack rarely reach
  the tracker, and a crop of Slack add ons exists only to fix that.
- **Student organizations lose their memory every year.** Campus guides
  say one of the greatest complaints of student leaders is that they never
  got a proper transition (Minnesota State Mankato); that every
  organization is one generation away from extinction if knowledge is not
  passed down (University of Nebraska); and recommend a living transition
  packet updated by each officer, with at least two weeks of overlap
  between outgoing and incoming officers (Washington University).
- **Student governments run on Robert's Rules,** with motions, seconds,
  quorum, votes and minutes as the permanent record of a meeting, and
  members often find the procedure confusing.
- **Advisors are the continuity.** Every transition guide names the
  advisor as the one stable person across years, which maps onto Robis's
  observer.

---

## Part 1. Rewind

### What it is

A control on a board, a document and a decision that shows it **exactly
as it was** at any past moment, rebuilt from the record, with a
*Verified* mark when the signed chain checks over that range. Scrub a
slider or pick a day; see the board on the Tuesday a decision was made;
compare it with now.

No rival can do this honestly: a history list is common, a tamper evident
replay is not. This is the screenshot people share.

### What the record can rebuild today, and the gap

From reading the code:

- `issue.created`, `issue.deleted` and `issue.status_changed` (with `from`
  and `to`) give **which issues existed and which column each was in**.
- Each issue event carries the issue's **title at that moment**.
- `issue.updated` records the **names** of the fields touched, not their
  values (`backend/api/src/routes/issue-writes.ts`, by design: "not their
  new text"). So assignee, priority, labels, due day, cycle and milestone
  **cannot be replayed** from the trail as it is.
- Documents have `document_versions` and `document_updates`, so a
  document's text at a past time can be rebuilt up to the granularity
  compaction keeps.
- Decisions are immutable once decided and have state events.

**The change:** from the migration on, `issue.updated` also records the
new value for enumerated, non prose fields: priority, status, state,
assignee, delegate, labels, due day, estimate, cycle, milestone, release,
parent. Prose (titles stay as now; descriptions and comments) is not
copied. A person's id goes in the personal fields
(`audit-redaction.ts`), so erasure still works and an erased person shows
as "a former member". Rewind says plainly where its knowledge starts:
"Columns and titles from the beginning; owners and priorities from
January 4."

### How it looks

- **Board:** a *Rewind* button in the board header's overflow menu opens a
  slim timeline under the header, with a tick for each day that had
  changes and a handle to drag. The board turns read only and slightly
  tinted, a banner says "Board as it was on Tue, Dec 15, 4:12 PM", and a
  *Verified* or *Could not verify* badge sits beside it. *Compare with
  now* marks cards that were added, removed or moved since.
- **Document:** Rewind replaces History's list with the same timeline;
  *Restore this version* makes a new version (never rewrites the past).
- **Decision:** a timeline of its states, and the board as it was the
  moment it was decided, one click away.
- **Links:** a Rewind view has a URL with the moment in it, so "here is
  the board when we decided this" can be pasted into chat.
- **Phone:** the timeline becomes a date and time picker with previous
  and next change buttons.

### Speed

Rebuilding from the first event every time would be slow on a busy board.
Keep a daily snapshot per board (issue ids, column, title, and the
enumerated fields) computed by the worker, and replay forward from the
nearest snapshot. Snapshots are a cache, rebuilt from the chain on demand
and never trusted over it; verification always runs over the chain.

### Access

- Rewind shows only what the reader can read now. A board they cannot
  see has no Rewind for them.
- Deleted and trashed issues appear in past views to people who can read
  the board.
- Direct messages are never part of any Rewind.
- Outsiders get 404, as everywhere.

### Schema and routes

- Migration: `board_snapshots` (board_id, day, payload, built_from_seq,
  built_at), unique (board_id, day).
- `GET /projects/:id/rewind?at=` returns the board at that moment, the
  sequence range used, and the verify result.
- `GET /projects/:id/rewind/changes?from=&to=` returns the ticks for the
  timeline (count of changes per day).
- `GET /documents/:id/rewind?at=` and `GET /decisions/:id/rewind`.

---

## Part 2. Organization mode

For student organizations, student governments and clubs: groups that
change their leaders every year and must not lose what they know. The
first pilot can be a graduate student government.

### Roles with terms, not people

- A **seat** (President, Treasurer, Secretary, Senator for a school) is a
  first class thing with a description, duties and a term (start and end
  dates). People hold seats for a term.
- Each seat has a **binder**: a living document of how to do the job,
  contacts, recurring dates, passwords *not* (a line in the binder template
  says where they are kept instead), and links to the decisions and
  issues it owns.
- Issues, decisions and documents can be owned by a seat, so they pass
  to the next holder automatically.

### Handover

- When a term nears its end, Robis opens a **handover** for each seat:
  outgoing and incoming holders overlap (default two weeks, as transition
  guides suggest), with a checklist built from the binder.
- The outgoing holder writes a short **letter to my successor**: what went
  well, what to stop, what to watch. A *Stop, Start, Continue*
  retrospective for the whole board runs alongside.
- On the term's last day, ownership of the seat's work moves to the new
  holder, recorded in the trail; the old holder keeps read access as an
  alumnus unless the organization says otherwise.
- The **advisor** is an observer across terms, as in course mode.

### Motions, votes and quorum

- In a meeting, anyone with a voting seat can **move** a motion; another
  can **second** it. The chair opens debate, amendments are motions on the
  motion, and the chair calls the vote.
- **Quorum** comes from the meeting's attendance against the
  organization's rule (a number or a share of voting seats). Without
  quorum, the vote button explains why it is unavailable.
- Votes are **voice, show of hands (counted by the secretary), roll call
  or secret ballot**. Roll call records each seat's vote; secret ballot
  records only totals, with the same "fewer than three, no breakdown"
  rule Robis uses elsewhere.
- An **adopted motion becomes a decision** automatically, with the vote
  attached and signed. A failed motion is kept too, so "we voted on that
  in March" can be checked.
- A small **"what can I do now?"** helper beside the motion explains the
  options in plain words (second, amend, call the question), for members
  new to Robert's Rules. It is guidance, not a ruling; the chair decides.

### Minutes

- Robis drafts the **minutes** from the meeting: attendance and quorum,
  agenda, reports, motions with movers, seconders and results, and
  decisions. The secretary edits and submits them.
- Minutes are **approved at the next meeting** by motion, and approval
  signs them. After that they change only by a correcting motion.

### A public record (optional)

An organization can publish its adopted motions, approved minutes and
decisions on a public page, each with *Verify*. For a student government,
that is real transparency to the students it represents.

### Organization calendar

Recurring dates every organization forgets: reregistration, involvement
fairs, budget deadlines, elections, training. Set once, they repeat each
year and land on the right seat's Your day.

### Schema and routes (outline)

- `seats` (id, workspace_id, name, description, voting, term_months),
  `seat_terms` (seat_id, user_id, starts_on, ends_on),
  `handovers` (seat_id, from_term, to_term, opens_on, closes_on, letter_doc_id).
- `motions` (id, meeting_id, text, moved_by_seat, seconded_by_seat, parent_motion_id,
  state, method, result, decision_id), `motion_votes` (motion_id, seat_id, vote)
  for roll call only, `motion_totals` (motion_id, yes, no, abstain).
- `minutes` (meeting_id, document_id, approved_by_motion_id, approved_at).
- `org_dates` (workspace_id, name, month, day or rule, seat_id).
- Audit events for every step: `motion.moved`, `motion.seconded`,
  `motion.vote_opened`, `motion.adopted`, `motion.failed`,
  `minutes.approved`, `seat.term_started`, `handover.completed`.

---

## Part 3. More to make Robis distinct

Each is small and comes straight from the one sentence.

### 3.1 Recorded dissent on decisions

Anyone in the workspace can attach a short, signed **objection or
concern** to a decision ("I disagree because…", or "I commit, but watch
for…"). It never blocks the decision; it is kept beside it. Robert's Rules
protect the right of the minority to be heard; this protects the right to
have been right. When a decision is revisited, its dissent is the first
thing shown.

### 3.2 A welcome brief for newcomers

When someone joins a workspace or takes a seat, Robis builds a **brief**
from the record, with links, not prose: the charter, the ten decisions
still in force that touch their boards, who owns what, open questions, and
the binder for their seat. Sapha can add a summary on top, marked as such.
Joining a team stops meaning "scroll back through months of chat".

### 3.3 Record a decision from Slack or Discord

Robis already posts board news to Slack and Discord and files issues from
there. Add a message action, **Record as decision in Robis**, that creates a
proposed decision with the message as its source. Most student
organizations live on Discord; this meets them where they are.

### 3.4 A yearbook: a signed archive that outlives the workspace

At the end of a term or course, export a **static, signed archive** of the
workspace: boards as they ended, decisions, minutes, proofs, contribution
records, readable in any browser with no server, and verifiable offline.
Graduating teams keep something permanent; organizations hand a sealed
year to the next board.

### 3.5 Honest usage counts

Opt in, aggregate counts of which features are used, per workspace and
overall, with the "nothing under ten" rule and no content ever counted.
Reviewed monthly to decide what to polish, hide or remove. Today Robis
traces requests but cannot say which features people use.

### 3.6 An outside review, published

Invite an outside group, such as a campus security club, to try to break
the signed record, offline sync and access rules; publish what they found
and what was fixed on How it works. This fits the roadmap's refusal to
claim compliance, and makes its honesty visible.

### 3.7 Prune toward the sentence

Move the social extras that do not serve the sentence (stories, picture of
the day, Different shots, memes) into an optional pack, off by default for
new workspaces and in course and organization mode. Nothing is deleted;
the front of the product just says one thing.

---

## Decisions for the owner

1. Record values for enumerated fields in `issue.updated` from now on, so
   Rewind can replay owners and priorities? (Proposed: yes; prose is never
   copied.)
2. Rewind on boards first, then documents and decisions? (Proposed: yes.)
3. Organization mode as its own mode beside course mode, sharing the
   observer and check ins? (Proposed: yes.)
4. Secret ballots record totals only? (Proposed: yes.)
5. Public record off by default, turned on by the organization? (Proposed: yes.)
6. Social extras off by default for new workspaces? (Proposed: yes.)
7. Pilot organization mode with one student government in the new term?
   (Proposed: yes.)

---

## Issue list

For Claude Code, in order. Each issue lands with its tests, its line in
WHATS_NEW.md, and any doc still calling it missing corrected in the same
commit, as ROADMAP.md asks.

### Milestone R: Rewind

**R1. Record enumerated values in issue updates.** Add new values for the
fields listed in Part 1 to the `issue.updated` payload, people's ids in
personal fields. Done when: a test updates each field and reads the value
back from the trail, and erasing a person leaves the chain verifying.

**R2. Board state at a moment.** A pure function that replays a board's
events from a snapshot to a sequence number: issues, column, title, and
the enumerated fields where known, plus "known from" dates per field. Done
when: a seeded history with hand worked answers matches at ten moments.

**R3. Daily snapshots.** Worker job and `board_snapshots`; rebuild on
demand; never trusted over the chain. Done when: replay from a snapshot
equals replay from the first event for the same moment.

**R4. Rewind API.** `rewind` and `rewind/changes` routes with access rules
and the verify result. Done when: outsiders get 404, a board the reader
cannot see gives 404, and an edited event in range turns the badge to
*Could not verify* and names it.

**R5. Rewind on the board.** Timeline, read only tinted board, banner,
badge, *Compare with now*, URL with the moment, phone picker. Done when: a
browser journey rewinds to before a card moved and back, on desktop and
phone, and axe passes on three themes.

**R6. Rewind on documents and decisions.** Document timeline with *Restore
this version* as a new version; decision state timeline linking to the
board at the moment of deciding. Done when: restoring never removes a
version, and the decision link opens the right board moment.

### Milestone O: organization mode

**O1. Seats and terms.** Schema, permissions, seat pages, ownership of
issues, decisions and documents by seat. Done when: changing a seat's
holder moves what it owns without touching the items' history.

**O2. Binders.** A binder document per seat from a template; linked from
the seat and the welcome brief. Done when: a new seat gets its binder.

**O3. Handover.** Opening by term end, overlap, checklist, letter to my
successor, board level Stop Start Continue retro, ownership moved on the
last day, alumni access. Done when: a frozen clock test runs a handover
end to end.

**O4. Motions and votes.** Move, second, amend, open vote, quorum from
attendance, four voting methods, adopted motion to decision, failed
motions kept, the "what can I do now?" helper. Done when: tests cover
quorum missing, a secret ballot with two voters showing no breakdown, and
an amended motion adopted.

**O5. Minutes.** Draft from the meeting, edit, approve by motion at the
next meeting, signed, corrections only by motion. Done when: approved
minutes cannot be edited without a correcting motion.

**O6. Public record.** Opt in page of adopted motions, approved minutes
and decisions, each with Verify. Done when: turning it off removes the
page and a DM's words can never appear on it (canary).

**O7. Organization calendar.** Yearly dates assigned to seats. Done when:
a date lands on the right seat holder's Your day each year.

**O8. Mode and templates.** *This is a student organization* setting,
templates for a club and a student government, landing page section.
Done when: the setting turns on seats, handover, motions and the calendar
together, and the docs say what it does.

### Milestone X: distinct touches

**X1. Recorded dissent.** Signed objections and concerns on decisions,
shown first on revisit. Done when: dissent cannot be edited after posting
and appears in the decision's history.

**X2. Welcome brief.** Built from the record for a new member or seat
holder; optional Sapha summary marked as such. Done when: the brief lists
only items the newcomer can read.

**X3. Record a decision from Slack or Discord.** Message action creating a
proposed decision with the message as source. Done when: the decision
links back to the message and the linking rules for apps still hold.

**X4. Yearbook.** Static signed archive, verifiable offline. Done when: the
archive opens from a folder with no network and its verify page passes,
and editing one file makes it fail.

**X5. Honest usage counts.** Opt in, aggregate, the ten rule, no content.
Done when: a workspace that has not opted in sends nothing, and counts
below ten never appear.

**X6. Social extras pack.** Off by default for new workspaces and in course
and organization mode. Done when: existing workspaces keep what they had.

---

## Decisions taken (2026-12-29)

The owner pasted this proposal under their standing instruction to go with
the best decisions and say yes to the proposed answers.

1. Yes. From the migration on, `issue.updated` records the new value of
   enumerated fields; people's ids sit in the personal fields so erasure
   still works. This adds who-was-assigned history to the audit trail,
   which is personal data kept for as long as the trail is.
2. Yes, boards first.
3. Yes.
4. Yes, totals only.
5. Yes, off by default.
6. Yes, for new workspaces only; existing workspaces keep what they have.
7. A pilot is the owner's to arrange; the build makes it possible.
3.6 (an outside review) is the owner's to arrange; nothing is built for it.
