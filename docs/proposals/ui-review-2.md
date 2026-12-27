# UI review, second pass

A follow up to [ui-review.md](ui-review.md), written 2026-12-27 from `main`
at migration `0223_first_week.sql`, run and captured the same way as the
first pass (production build, `db:seed -- --team`, `demo:day`, Chromium at
1440 by 900 and 390 by 844). Two decisions were added through the API so
the decision pages had something on them. Screenshots were kept outside the
repository (`ui-review-2-shots/`), named in each finding.

**Owner decisions (2026-12-27):** all four taken as proposed: fix A first,
rename the Feed's weekly prompt to "Working on", seed decisions and a course
workspace into the demo and the sandbox, and hold new features for two weeks
while these are fixed.

---

## What landed from the first pass

| # | Finding | Now |
| --- | --- | --- |
| 1 | Chat panel squeezing pages | Done: 345px, shut on documents, decisions, contribution and check ins |
| 2 | Documents outside the app, plain text | Done: in the frame, toolbar, real headings and lists. See new finding A |
| 3 | Landing first screen only the logo | **Not done.** Same first screen, header logo still faint, hero buttons unchanged |
| 4 | Sidebar | Done: grouped, Plan and Know fold |
| 5 | Board header | Done: two rows and an update line |
| 6 | Phone board on an empty column | Could not check: To do had an issue this time |
| 7 | Issue page | Done: description first, relation buttons, property rail. See finding D |
| 8 | Home headers and times | Done: neutral headers, search in the top bar, sign out moved |
| 9 | Chat tabs | Selected tab fixed. The field of marks and the actions hint are still there |
| 10 | Inbox rows | Done |
| 11 | Top bar | Done |
| 12 | Card chip | Done ("7d") |
| 13 | Feed repeating Your day | Done |
| 14 | Website copy | FAQ data answer reordered. Hero headline and main button unchanged |

---

## New findings, in order

### A. Two people writing at once scrambled a line of a document

**Seen in** `desk-app-doc`, `phone-app-doc`.

`demo:day` has two teammates write in the launch plan at once
(`scripts/demo/write-together.ts`). The line it meant to add, "- Plan a
rollback if sign-ups drop after the release.", came out as two lines:
"lckif sign-ups drop after the release." and "barol a lan- P". The letters
of the line's start were scattered.

This did not happen before the new editor. Two likely causes, to check in
this order:

1. The editor's shortcut that turns a typed `- ` into a bullet runs on
   text that arrived from someone else, and rewriting it while the other
   person types moves their insert positions.
2. `write-together.ts` types at offsets computed from the text before the
   bullet shortcut removed `- `, so the demo itself types in the wrong
   places.

Either way the merge promise is the product's core, so this comes first.

**Done when** a test has two clients type into one document at the same
time, one of them starting a line with `- `, and both lines arrive whole;
and a fresh `demo:day` leaves the launch plan readable.

### B. The landing still opens on the logo alone

**Seen in** `desk-pub-landing` (first 900px).

Unchanged from finding 3 of the first pass: put the headline, the line
under it and both buttons in the first screen, give the header logo full
contrast, and make Try the filled button while sign up needs an invite.
The landing now names decisions and course mode further down; lead with
them.

### C. The board's fourth column is hidden at 1440 wide

**Seen in** `desk-app-board`.

With the chat open, To do, In progress and In review fill the width and
Done is off to the right with no cue that the board scrolls. Either let
the columns shrink to fit four at 1440 (cards at 200px still read well
now that titles wrap less), or show a fade and an arrow at the edge when
columns are hidden.

### D. The issue page is cramped when the chat is open

**Seen in** `desk-app-issue`.

Three columns at 1440: the main column is about 460px and the property
rail about 270px, so values are cut ("Engineering 1.0 (...", "Not part of
anot..."). Each comment also shows Copy text and React as visible buttons.

- Below 1600px with the chat open, put the property rail above the
  description as two columns, or shut the chat on issues by default.
- Copy text into each comment's menu; React as an icon on hover, always
  shown on touch.

### E. Contribution: the counts are buried in explanation

**Seen in** `desk-app-contribution`, `phone-app-contribution`.

Each card spends three or four lines explaining itself before its count,
and the provenance line ("From the audit trail: a file's check covers
these events") is hard to follow. On a phone the first count is below the
fold. "Days are counted in UTC" is surprising for a team in Boston.

- A strip at the top with every category's count (or "3 events" under the
  ten rule) on one line each, linking down to its card.
- One plain line per card; the longer definition behind an info button.
- Provenance as a small badge: "Verifiable" for audit trail counts,
  "Editable" for documents and time, with the full sentence in its
  tooltip.
- Count days in the workspace's time zone, as the rest of the app does.

### F. Two different features are both called a check in

**Seen in** `desk-app-feed`, `desk-app-checkins`.

The Feed has "This week's check-in: what are you working on this week?"
and the new Check ins page is the peer round every few weeks. People will
mix them up. Rename the Feed one to "This week" or "Working on", and keep
"Check ins" for the peer rounds.

### G. Smaller

- **Check ins, turned off:** the page says "An admin can turn them on in
  Settings" to the workspace owner. Show the owner a *Turn on check ins*
  button there. (`desk-app-checkins`)
- **Decision revisit date** is the browser's own input, showing
  01/20/2027, while the history beside it says Dec 27, 2026. Use the app's
  date picker and format. (`desk-app-decision`)
- **Phone cards** show a delete icon on every card. Move delete into the
  card's menu, where a slip of the thumb cannot reach it. (`phone-app-board`)
- **Home Mentions** still set the source ("a comment on a post",
  "#general") in mono; the Inbox no longer does. (`desk-app-home`)
- **Decisions to revisit** shows an empty card on Home. Hide it until the
  person owns a decision with a revisit day, as Edit home allows.
- **Chat:** the field of marks behind messages and the persistent actions
  hint, from finding 9 of the first pass.

---

## Beyond the screens

1. **Show the new differentiators in the demo data.** `db:seed` and
   `demo:day` make no decisions and no course mode workspace, so the
   sandbox at robis.me/try, the screenshots and anyone trying Robis never
   see the two things the landing now leads with. Seed three or four
   decisions (one decided, one superseded, one with a revisit day, one
   from a chat message) and a small course workspace with a charter, one
   closed check in round and an observer.
2. **Hold new features for a while.** Thirty four entries went into
   WHATS_NEW.md since the first pass. Finding A shows how fast work can
   outrun its tests. A couple of weeks of only fixing, testing and
   polishing would protect the promises Robis makes (merging, offline, the
   signed record).
3. **Put it in front of a real team.** Course mode was built for student
   teams; run it with one for a few weeks and change what they trip on.
4. **Run `bun run screenshots` after each change** and compare against
   `ui-review-2-shots/`, plus axe and the phone journeys, as before.

## Decisions for the owner

1. Fix A before anything else? (Proposed: yes.)
2. Rename the Feed's weekly prompt so "check in" means one thing?
   (Proposed: yes, "Working on".)
3. Seed decisions and a course workspace into the demo and the sandbox?
   (Proposed: yes.)
4. A feature freeze for two weeks? (Proposed: yes.)
