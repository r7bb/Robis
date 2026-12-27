# UI review: the website and the app

A review for the owner to decide on and to build from, written 2026-12-27.
Every finding below comes from a screenshot taken on the reviewing machine
(`ui-review-shots/`, not kept in the repository), named in each finding.

**Status:** accepted by the owner on 2026-12-27, all five decisions as
proposed (see the end). Being built in this order: the app shell (1, 4, 8,
11), boards and issues (5, 6, 7, 12), documents (2), chat, inbox and feed
(9, 10, 13), then the website (3, 14).

## How the screenshots were taken

robis.me could not be driven from the reviewing machine, so the same code
was run locally instead:

- `main` at migration `0191_board_dependencies.sql`, a production build of
  the web app behind a small proxy standing in for Caddy (`/api` to the
  API, `/ws` to the gateway).
- Data from `bun run db:seed -- --team` then `bun run demo:day`, signed in
  as `rohit@robis.test`, Engineering workspace, Midnight theme.
- Chromium at 1440 by 900 (`desk-*`) and 390 by 844 with touch (`phone-*`),
  reduced motion on. Public pages on desktop were captured signed out and
  full height; on phone, signed in.
- The sandbox is off on a local server, so `desk-pub-try` shows "not
  offered on this server". Judge the Try page's layout from it, not its
  words.

What robis.me shows can differ slightly (its data, the sandbox, the time of
day), but the layout and components are the same code.

---

## Priorities at a glance

| # | Finding | Where | Size |
| --- | --- | --- | --- |
| 1 | Chat panel open at 480px on every page squeezes the work | App, desktop | Small |
| 2 | Documents leave the app's frame and are a plain text box | App, both | Small, then large |
| 3 | The landing's first screen is only the logo | Website | Small |
| 4 | Sidebar: 13 loose links above Boards and Docs | App | Medium |
| 5 | Board header: five rows of controls before the cards | App, both | Medium |
| 6 | Phone board opens on an empty column | App, phone | Small |
| 7 | Issue page shows every empty field and section | App, both | Medium |
| 8 | Home: five coloured headers and wrapping times | App | Small |
| 9 | Chat tabs: unread looks more selected than selected | App | Small |
| 10 | Inbox rows repeat themselves | App | Small |
| 11 | Top bar carries low value buttons | App | Small |
| 12 | Card chip "10d here" is unclear | App | Small |
| 13 | Feed repeats Your day from Home | App | Small |
| 14 | Website copy and calls to action | Website | Small |

Do 1 to 3 first: each is small and changes the first impression the most.

---

## The app

### 1. The chat panel takes a third of every page

**Seen in** `desk-app-board`, `desk-app-issue`, `desk-app-inbox`,
`desk-app-insights`, `desk-app-feed`.

The panel opens by default at 480px (`DEFAULT_STATE` in
`frontend/features/workspace/use-chat-panel.ts`). At 1440 wide, with the
224px sidebar, the board gets about 700px: four columns of 150px cards,
titles wrapping to three lines, two of the columns empty. On Insights and
the Inbox the panel has nothing to do with the page.

**Change**

- Open by default only where the conversation is the point: the board and
  an issue. Shut by default elsewhere; the person's own choice per device
  still wins, as now.
- Default width 360 below a 1600px window, 480 above.
- When open beside a board, let empty columns shrink to their header
  width so cards keep at least 240px.

**Done when** `desk-app-board` at 1440 by 900 shows cards at 240px or more
with titles on at most two lines, and Insights opens with the panel shut.

### 2. Documents leave the app and are a plain text box

**Seen in** `desk-app-doc`, `phone-app-doc`.

The document route sits outside the `(board)` group
(`app/workspaces/[workspaceId]/documents/[documentId]`), so it loses the
sidebar, top bar, search and the phone's tab bar, and gains an older style
breadcrumb. The editor is a textarea over `Y.Text`: "Launch plan" and
"Notes" are headings in intent but render as plain lines, and the title is
repeated as the first line. On a phone the *Move to* select runs off the
right edge, so the page scrolls sideways.

**Change, now**

- Move the route into `(board)` so a document wears the same frame as every
  other page, tab bar included on a phone.
- Style lines that start with `#` as headings in the editor itself (the
  outline already finds them), and stop repeating the title.
- Put Follow, Favourite, Move to, Templates and Delete in one overflow menu
  beside the title; fix the overflow on a phone.

**Change, later (larger)** A rich text editor bound to Yjs, such as
ProseMirror with `y-prosemirror`, for headings, lists, links, checklists
and issue keys inline. This is the biggest gap against any tool Robis is
compared with, and it would also give the author column in the decisions
proposal somewhere to show.

**Done when** `phone-app-doc` has the tab bar and no sideways scroll, and a
`#` line reads as a heading while typing.

### 4. The sidebar puts 13 loose links before the work

**Seen in** `desk-app-board` and every other `desk-app-*`.

Feed, Chat, Spaces, Meetings, Calendar, Activity, Saved, Initiatives,
Customers, Insights, Releases, Automations and People sit ungrouped at the
top (`MoreLinks` in `frontend/features/workspace/sidebar.tsx`), so Boards
and Docs, the things people open most, start halfway down.

**Change**

- Order: Favourites, Boards, Docs, then three labelled groups.
  - **Talk:** Chat, Spaces, Direct, Meetings (Calendar becomes a view
    inside Meetings, not its own link), Feed.
  - **Plan:** Initiatives, Releases, Customers.
  - **Know:** Insights (Activity moves in as a tab), Saved.
- Automations, People and Trash move to workspace settings, reached from
  the workspace name.
- Each group folds, and a person can hide groups, kept with the account
  like Edit home.

**Done when** Boards is the first section after Favourites and the rail
shows at most 12 rows before any group is opened.

### 5. The board header has five rows of controls

**Seen in** `desk-app-board`, `phone-app-board`.

Before the first card: title, Favourite, description and Edit; Synced and
the view switch; the add box, Mine, Filter and Order; Triage, Select
issues, Watch and more; then the cycle line. On a phone that is over half
the screen.

**Change**

- Row 1: board name, the view switch, Synced as a dot beside the name.
- Row 2: the add box, Mine, Filter, Order, and one overflow menu holding
  Triage, Select issues, Watch, Favourite and Edit.
- The cycle becomes a chip in row 2 ("Cycle 1, 6 days left") that opens
  its details. The description moves into the board's name tooltip.
- On a phone the add box becomes the existing lime New button's first
  choice, so row 2 is only Mine, Filter, Order.

**Done when** the first card starts within 200px of the top bar on
desktop and within 260px on a phone.

### 6. The phone board opens on an empty column

**Seen in** `phone-app-board`.

The status tabs open on To do with 0 issues, so the screen is an empty
column while the four In progress cards sit off to the right.

**Change** Open on the first column with issues, or on the one holding the
person's own issues if any. Keep the choice in the URL as the view is now.

**Done when** `phone-app-board` shows cards on first load.

### 7. The issue page shows every empty field and section

**Seen in** `desk-app-issue`, `phone-app-issue`.

Fourteen properties are shown whether set or not, several saying what does
not exist ("No cycles on this board yet", "No milestones on this board
yet"). Below them, Sub-issues, Blocked by, Related to and Requested by each
show a full input while empty. The description, the most important text,
starts below them.

**Change**

- Title, then description, then comments, as the main column.
- Properties: show those that are set, plus Status, Priority, Assignee and
  Due always; the rest behind *Add property*. Hide Cycle and Milestone
  when the board has none.
- Empty relations collapse into one row of quiet buttons: *Add sub-issue*,
  *Blocked by*, *Related*, *Requested by*. Each opens its input in place.
- Header actions (Watch, Star, Copy link, Duplicate, Mark as duplicate)
  become Star plus an overflow menu.

**Done when** a fresh issue's description starts within 260px of the top
on desktop.

### 8. Home: five coloured headers, wrapping times

**Seen in** `desk-app-home`, `phone-app-home`.

The card headers are filled purple, blue, green, brown and mustard at once.
`docs/DESIGN.md` says one accent with colour as identity, not decoration;
five filled bands make every card shout equally. In Your day the times
wrap to two lines ("7:26 / AM"), and Meetings shows its times in lime mono
while Your day shows grey, for the same kind of fact. "Your day starts at
9:00 AM" sits above an entry marked Now at 7:26, which reads as a
contradiction. The top bar offers Sign out as a top level link and no
search.

**Change**

- Card headers on `raised` with a small tint dot or left rule for identity;
  keep the fill only for a card that needs action (Needs you, with items).
- Times `whitespace-nowrap tabular-nums`, one style for every time on Home.
- When a meeting is under way before the working day starts, say "Before
  your day: Release planning, now" instead of "Your day starts at 9:00 AM".
- Top bar: search (Ctrl K) and Inbox; Account and Sign out in the avatar
  menu.

**Done when** the Home screenshot shows at most one filled header and no
time wraps at 1440 or 390 wide.

### 9. Chat tabs: an unread room looks more selected than the open one

**Seen in** `desk-app-board`, `phone-app-chat`.

`#general` is open with a thin underline; `#offline-sync` has unread
messages and a filled lime tab with a badge, so the eye reads it as the
selected one. Behind the messages, the decorative field of marks reduces
legibility of the bubbles. A hint ("Right-click a message, or press
Shift-F10, for its actions. Got it") sits above the composer until
dismissed.

**Change** The open room gets the strongest treatment (filled, `content`
text); unread rooms get only a badge and bold name. Turn the marks off
behind the conversation or drop them to a few percent opacity. Show the
actions hint once, then only on first hover of a message.

### 10. Inbox rows repeat themselves

**Seen in** `desk-app-inbox`, `phone-app-inbox`.

Each row says "Mentioned you" and then "John Okafor mentioned you". The
unread dot floats mid row, away from both the text and the edge. The
source ("#general", "a comment on a post") is set in mono, which elsewhere
means an issue key or code.

**Change** Drop the small label and keep an icon; move the unread dot to
the row's left edge; set the source in the body face, with `#room` linked.

### 11. The top bar carries low value buttons

**Seen in** every `desk-app-*` and `phone-app-*`.

Focus and Set status are full buttons beside New and Inbox. On a phone the
New button is a large lime circle in the top bar that outweighs the page
title.

**Change** Status into the avatar menu; Focus as an icon with its key in
the tooltip. On a phone, New at the size of the other top bar controls,
still lime.

### 12. The card chip "10d here" is unclear

**Seen in** `desk-app-board` (REL-3).

It means ten days in this status, but reads like presence. Use a clock icon
with "10d" and the tooltip "In progress for 10 days", in
`frontend/features/board/card-footer.tsx`.

While there: cap a card at three marks, ordered overdue, blocked, due,
then the rest as "+2" with a tooltip. The footer can show milestone,
draft, stuck, target, blocked, waiting, away, checklist, labels, customers,
comments and due day; on a busy board that is noise.

### 13. The Feed repeats Your day

**Seen in** `desk-app-feed`, `phone-app-feed`.

Your day with Overdue and Today issues appears on the Feed as well as on
Home. The Feed is the social side; keep work there out, so each place has
one job.

---

## The website

### 3. The first screen is only the logo

**Seen in** `desk-pub-landing` (first 900px), `phone-pub-landing`.

At 1440 by 900 the whole first screen is the mark, the name and floating
shapes. The headline, the line under it and both buttons appear only on
the second screen. The logo in the header is nearly invisible on the dark
band. The "board" under the headline is abstract shapes in columns, so
nothing above the fold shows what the product looks like.

**Change**

- Put the headline, the line under it and both buttons inside the first
  viewport on desktop and phone. The dark name sequence can stay, shorter,
  or move behind the headline.
- Header logo at full contrast at every scroll position.
- Replace the shape tiles with small real cards (key, title, owner, a due
  mark), like the answer card further down, still draggable.

**Done when** a signed out visit at 1440 by 900 and 390 by 844 shows the
headline and both buttons without scrolling.

### 14. Copy and calls to action

From the live robis.me text, unchanged by the local run:

- **Make Try the main button.** Sign up needs an invite code, so "Get
  started" sends most visitors to a wall. "Try it first" should be the
  filled button in the hero and the header; "Get started" a secondary one.
- **Say what is different.** "Where your team does the work" fits any
  rival. Lead with the card that answers "What did we decide on Tuesday?"
  and with offline, for example: "The work, the talk and the decisions, on
  one card. Even offline."
- **Order the hard answers.** "Is my data safe?" opens with "Robis makes
  no promise about that." Say first what is done (signed audit trail,
  daily backups, members only), then the caveat; keep the full
  disclaimer on How it works.
- **Show it is built in the open.** A small band with the test count, CI on
  every push, the failure drills and the measured latency, linking to the
  repository.

### Smaller

- `desk-pub-try`: in the right hand illustration the top band is a
  different black from the rest, which reads as a seam at about a quarter
  height. Check at 1440 and 1280.

---

## Checks for every change

- `bun run screenshots` again, then compare against the review's shots.
- axe on three themes, as CI runs it, and the phone journeys at 390 by 844.
- No sideways scroll on any page at 390 wide.
- Update WHATS_NEW.md, COMPLETE_APP_SUMMARY.md and `docs/DESIGN.md` where a
  rule changes (card headers, the chat panel default, the sidebar order).

## Decisions for the owner

Answered 2026-12-27: yes to all five, as proposed.

1. Chat panel shut by default outside the board and issue pages? (Proposed: yes.)
2. Calendar folded into Meetings, and Activity into Insights? (Proposed: yes.)
3. Automations, People and Trash moved to workspace settings? (Proposed: yes.)
4. Start a rich text editor for documents now, or after the decisions work?
   (Proposed: style headings now, editor after decisions.)
5. Try as the main call to action while sign up needs an invite? (Proposed: yes.)
