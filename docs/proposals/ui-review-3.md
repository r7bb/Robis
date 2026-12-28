# UI review, third pass

A follow up to [ui-review-2.md](ui-review-2.md), written 2026-12-28 from
`main` at migration `0228_report_handover_and_courses.sql`, run and
captured the same way (production build, `db:seed -- --team`, `demo:day`,
Chromium at 1440 by 900 and 390 by 844). The seed now includes the Group
project course workspace, so its pages were captured too. The screenshots
named in each finding were kept with the review, outside the repository.

---

## What landed from the second pass

| # | Finding | Now |
| --- | --- | --- |
| A | Two writers scrambled a document line | Fixed in the demo writer (relative positions) with `tests/write-together.test.ts`. This run's demo wrote no notes into the launch plan, so it could not be seen live |
| B | Landing first screen only the logo | Header button is now Try it first. **The first screen is still only the logo**, and the header logo is still faint |
| C | Board's fourth column hidden | Done: four columns fit, the empty one narrows |
| D | Issue page cramped beside chat | Done: properties sit above the description in two columns, nothing cut |
| E | Contribution buried in text | Done: summary strip, Verifiable badges, info buttons, time zone named |
| F | Two features called check in | Done: the Feed's prompt is now Working on this week |
| G | Smaller items | Phone card delete gone, chat marks and hint gone, Home Mentions fixed. Owner button on check ins and the revisit date picker not checked this time |

Also new since then and looking good: check in practice rounds, "your
view beside theirs", course mode consent on Contribution, and a decisions
list with superseded shown.

---

## Still open

### 1. The phone board still opens on an empty column

**Seen in** `phone-app-board`. Engineering's Web App opens on To do with 0
issues; the In progress cards sit off to the right. (Finding 6 of the
first pass; last time To do happened to have an issue, so it could not be
checked.) Open on the first column with issues, or the one holding the
person's own.

### 2. The landing still opens on the logo alone

**Seen in** `desk-pub-landing`, first 900px. Headline, the line under it
and both buttons into the first screen; header logo at full contrast.

---

## New findings

### 3. On a phone, a comment's name runs into its date

**Seen in** `phone-app-issue`. "Mia Lindqvist" and "Dec 16, 2026, 1:08 PM"
are drawn on top of each other in the comment header. Let the date wrap
under the name below about 420px wide, or truncate the name.

**Done when** no text overlaps in any comment header at 390 wide, with a
long name.

### 4. Check ins says the next round opens today while none is open

**Seen in** `desk-gp-checkins` (captured Monday, December 28, UTC). "No
round is open right now. The next one opens on Monday, December 28."
Either the round should be open, or the line should give the time it
opens ("later today at 9:00 AM") in the workspace's time zone. Likely a
day boundary or time zone slip in the round schedule; worth a test with a
frozen clock just before and after the opening hour.

### 5. Proposed and Decided look the same in lists

**Seen in** `desk-gp-decisions`. Both are small grey chips; only
Superseded stands out (struck through). Make Decided the strongest
(filled, accent), Proposed outlined, Superseded and Reversed muted.

### 6. Smaller

- **Comment buttons:** Copy link and Pin are still visible text on every
  comment on desktop (`desk-app-issue`). Into the comment's menu.
- **Empty attachments box** takes a large dashed area on every issue
  (`desk-app-issue`). When empty, show only the Add file button and keep
  drop and paste working on the whole page.
- **Board name truncated on a phone** ("Usability s...") because the view
  switch takes the row (`phone-gp-board`). Put the view switch in the
  overflow menu on a phone, or on its own row.

---

## Demo data

The course workspace is a big step: decisions with one superseded, a
charter, a closed check in round, consent. Three things the landing or
the new work points at are still missing from it:

- **A meeting with notes** in Group project (`desk-gp-meetings` is empty),
  with an agenda, one recorded decision and one issue made from the notes.
- **A retrospective** (the `retros` table is empty), with a few cards, one
  turned into a decision.
- **A published proof** for one teammate, so `/proof/...` has something to
  open from the sandbox.

---

## Decisions for the owner

1. Fix the phone board's opening column now? (Proposed: yes, it is small.)
2. Fix the landing's first screen now? (Proposed: yes, it is the first
   thing every visitor sees.)
3. Seed a meeting, a retro and a proof into Group project? (Proposed: yes.)

## Decisions taken (2026-12-28)

1. Yes.
2. No. The owner asked earlier for the landing's first screen to be the
   name alone, with Try it first in the header; that stays.
3. Yes.

Findings 3 to 6 are taken as written.
