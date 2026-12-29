# Design

How the signed-in app looks, and why. The public pages (the landing page,
How it works, What's new, Download and Status) have their own direction in
`features/landing` and are left out of most of what follows; they wear
Paper's colours (`[data-paper]` in `app/globals.css`) and share the colour
family below.

## Direction: quiet precision

Robis is a place people spend the whole working day in, so the interface
should step back and let the work be the brightest thing on screen. It
borrows from tools that feel calm under load: one typeface used well,
surfaces told apart by tone rather than by lines, one accent, and motion that
answers what you did and then stops.

### Principles

1. **The work reads first.** Titles, names and words people wrote are in
   `content`; everything around them (counts, times, hints) steps down to
   `muted` and `faint`. Chrome never competes with a card's title.
2. **Depth by layering, not by lines.** Three layers: the page (`surface`),
   things on it (`raised`, with a hairline and a card shadow), and things
   over it (menus, popovers, the peek, dialogs, with a deeper shadow). A
   border alone is not a layer.
3. **One accent, three jobs.** The workspace's accent marks the action to
   take, what is selected, and where focus is. It is not decoration. Status,
   priority and label colours keep their fixed meaning in every theme.
4. **Type carries hierarchy.** Size and weight do the work before colour
   does; headings are tight, numbers are tabular.
5. **Motion answers, then stops.** Feedback and state changes only, short,
   on `transform` and `opacity`, never looping, and gone under
   `prefers-reduced-motion`.
6. **Phone first.** Every control has a 44px target on touch, sheets rise
   from the bottom, and nothing sits under the notch or the home bar.

## Scope of the tokens

The signed-in app is marked with `data-app` (on a `display: contents`
wrapper in `app/workspaces/layout.tsx` and on the account page). The type
and the radius scale below are set on that element, so the landing pages,
which sit outside it, keep Tailwind's defaults. Tailwind classes read the
tokens through `var(--token, default)`, so the same `rounded-xl` means 14px in
the app and 12px on the landing.

## Type

Geist Sans for everything, Geist Mono for keys and code (both from the
`geist` package, SIL Open Font License 1.1, already a dependency).

| Role | Class | Size / line | Notes |
| --- | --- | --- | --- |
| Page title | `text-xl font-semibold tracking-tight` | 20 / 28 | One per page, `h1` |
| Content title | `text-2xl font-semibold tracking-tight` | 24 / 32 | A page that is one thing: an issue, a document, a person |
| Section title | `text-sm font-semibold` | 14 / 20 | `h2`, in `content` |
| Body | `text-sm` | 14 / 20 | Titles, comments, rows |
| Meta | `text-xs` | 12 / 16 | Times, counts, helper text |
| Micro | `text-[11px] font-medium` | 11 / 16 | Badges, chips, keycaps |

Headings get a small negative tracking from the base layer (`h1` -0.02em,
`h2`/`h3` -0.01em). Numbers that change or line up use `tabular-nums`.
Never `uppercase`: labels are sentence case.

## Spacing

A 4px grid. Page gutters are `px-4` on a phone and `sm:px-6`; a page's
sections are `mt-8` apart, groups inside a section `gap-4`, rows `gap-2`.
Text measures stop at `max-w-[65ch]`.

## Radius

| Token | Tailwind | App | Used for |
| --- | --- | --- | --- |
| `--radius-xs` | `rounded` | 5px | Keycaps, tiny chips, the drag handle |
| `--radius-md` | `rounded-md` | 8px | Controls: buttons, fields, menu items, cards on the board |
| `--radius-lg` | `rounded-lg` | 10px | Rows and cards in lists |
| `--radius-xl` | `rounded-xl` | 14px | Panels, popovers, board columns, empty states |
| `--radius-2xl` | `rounded-2xl` | 18px | Dialogs and sheets |
| | `rounded-full` | | Avatars, pills, counts, the phone's New button |

A thing inside another thing has the smaller radius of the two steps, so
nested corners stay concentric.

## Elevation

| Layer | Class | Dark themes | Light themes |
| --- | --- | --- | --- |
| Card | `shadow-card` | 1px top highlight, a short dark shadow | A soft shadow tinted with the theme's ink |
| Pop (menus, popovers, the peek) | `shadow-pop` (also `shadow-lg`, `shadow-xl`) | Highlight, a deep diffuse shadow | Tinted, diffuse |
| Dialog | `shadow-dialog` (also `shadow-2xl`) | Highlight, the deepest shadow | Tinted, deepest |

Shadows on light themes are tinted with `--content`, never pure black, so
they belong to the palette. The tokens live in `app/globals.css`, keyed off
`data-scheme`, which the theme hook sets.

## Borders

`border-line` stays the boundary of anything you can type in or press.
Dividers inside a panel use `border-line/60`, so a panel reads as one thing
with quiet rows rather than a grid of boxes.

## Surfaces and states

- **Hover on a row or menu item** is a wash of the theme's ink,
  `hover:bg-content/5`: lighter on a dark theme, darker on a light one, so
  one class works on every surface.
- **A segmented choice** (the board's views, the phone's column strip) is a
  recessed track (`bg-surface`) with the chosen option lifted out of it as a
  `raised` pill with the card shadow.
- **A board** is lanes and cards: each column a quiet lane
  (`bg-raised/40`, `border-line/50`, `rounded-xl`), each card lifted off it
  (`bg-raised`, `shadow-card`, `rounded-lg`), rising a pixel under the
  pointer when nothing is being carried.
- **A board's header** is two rows, so the first card starts high. Row one
  is the name (its description in the name's hint), a green dot for Synced
  (the full words only when offline or waiting) and the view switch. Row
  two is the add box, Mine, Filter, Order, the cycle as a chip ("Cycle 1,
  6 days left") that opens its details, and one More menu for the rarer
  board actions (Triage, Select issues, Watch, Favourite, the description).
  On a phone the add box gives way to the lime New button, unless the board
  is empty, and the board opens on the column with your work, kept in the
  address as `column=`.
- **A rewound board** (Rewind, `?at=` in the address) is the board as it
  was, never taken for the board now: the page a shade tinted
  (`bg-content/[0.035]`), no Move, add box or menus on its cards, and a
  banner on the raised surface saying "Board as it was on Tue 15 Dec,
  16:12" with a Verified (emerald) or Could not verify (amber) pill, what
  the record knows from when, Compare with now and the accent Back to now.
  Above it a slim track with a tick per day of changes and a 24px handle
  the arrow keys step from change to change; on a phone, a date and time
  picker with Previous change and Next change, 44px tall. Compare with now
  puts an amber word on moved and gone cards and draws added ones with a
  dashed edge.
- **A rewound document** (History, `?at=` to the millisecond) uses the
  same track, its steps going version by version, inside one panel
  tinted as the rewound board is, with "Document as it was on …" and the
  accent Back to now. The version is read only on the plain surface and
  the editor is put away until Back to now. Restore this version is a
  quiet bordered button, never the accent: the accent stays Back to now.
  A decision's timeline is its states on a hairline with a dot each, the
  state it reached filled, and See the board when this was decided is a
  bordered link under it.
- **A card says at most three things** below its title besides its labels,
  in order of urgency: overdue, blocked, due, then the rest. Anything more
  is a quiet "+N" whose hint names them. Time in a column is a clock and
  "10d", its hint the sentence ("In progress for 10 days").
- **An issue page** reads title, description, then comments, with the
  properties in a rail beside them. Status, Priority, Assignee and Due
  always show; the others show once set, and the rest wait behind Add
  property. Empty relations are one row of quiet buttons (Add sub-issue,
  Blocked by, Related, Requested by), each opening its box in place. The
  header is Star and one More menu.
- **Settings** are grouped: a plain `h2` over one raised panel per group,
  with lists and fields inside sat in recessed `bg-surface` wells.
- **Trails** (the path above an issue or a document) are `faint` links that
  turn `content` on hover, with the slashes drawn in `line` and hidden from
  screen readers.
- **A document** sits in the workspace frame like every other page. Above
  its title only the pages it sits inside, when it is nested (the frame
  already names the workspace); beside the title one More menu holds every
  action on it. The editor reads as the finished page while it is written:
  headings at heading size, bullets as dots, checklist items as real
  checkboxes, quotes with a rule on the left, code in the mono, links in
  `accent-soft`, and issue keys as lime chips with the issue's title. The
  Markdown marks are tucked away on every line but the one being edited,
  where they show in `faint`. A bar of tools sits above the text, sticky
  under the frosted top bar, and on a phone just above the keyboard; `/` at
  the start of a line opens the same list as a menu. Every read-only copy
  (a shared page, History, a template's preview, paper) is drawn by one
  renderer from the same line shapes, so it reads the same.

- **Formatting in what people say.** A message, a direct message or a
  comment draws its marks with the documents' own reader: bold in
  `font-semibold`, code in the mono on a faint `content/10` wash, links in
  `accent-soft` with an underline, and a link whose words show another
  site followed by the real one in `faint`. Fenced code is a bordered
  `surface` block that scrolls sideways inside the bubble, a quote has a
  2 px `line` rule on the left in `muted`, and lists are indented with
  `muted` markers. A message with none of these draws exactly as plain
  words did. No toolbar: Mod+B and Mod+I in the box are enough.

- **Open against unread.** Whatever is open (a room's tab, its row in the
  list of rooms) gets the strongest look: the selection fill, `accent/15`,
  with its name in `content`, and on a tab the bar under it. Something
  with news gets only a bold name and its count badge, never a fill or
  accent words, so news never reads as the thing that is open.
- **Behind a conversation** is plain by default, so the words between
  the bubbles read as on a page. Pattern behind chat in Appearance brings
  back the Robis mark's tiles on that device only, at two to three
  percent (`WALLPAPER_OPACITY` in `features/chat/wallpaper.ts`); the
  rule that draws them only applies under `data-chat-pattern="on"`
  (`tests/chat-bubbles.test.ts`).
- **Inbox rows** say each thing once. Why an entry is in Priority is an
  icon whose accessible name is the reason, not a label over a headline
  that says the same; the unread dot sits at the row's left edge, level
  with the first line. Mono is for issue keys and code alone: a room or a
  place ("#general", "a comment on a post") is in the body face, a room
  linked to itself.
- **A tip** shows in full once, then only as a short reminder floating
  over the content (so nothing moves) the first time it applies, and
  never again once used or put away. What it says stays reachable without
  it: keys on the element with `aria-keyshortcuts` and the tip's words as
  its description.

## Colour use per theme

The themes themselves (surface, raised, border, three text tones, accent)
are defined in `shared/contracts/src/themes.ts`, and `tests/themes.test.ts`
holds body text and button text to 4.5:1 on the page and on a card. Nine
themes, chosen per workspace; a new workspace starts on `DEFAULT_THEME`,
which is Midnight.

| Theme | Scheme | Accent's job | Notes |
| --- | --- | --- | --- |
| Midnight | dark | Bright lime, near-black words on it (indigo, then briefly cobalt, until 2026-12-23) | The default; warm neutrals |
| Paper | light | Black buttons with near-white words; a deep green for accent words and focus rings | A soft grey-white page with cards a step lighter, so the colour on screen is the work and the colour family; the public pages wear the same values |
| Graphite | dark | Teal | Dark ink on the accent (`accent-contrast`) |
| Forest | dark | Green | Dark ink on the accent |
| Ember | dark | Orange | Dark ink on the accent |
| Orchid | dark | Magenta | Dark ink on the accent |
| Daylight | light | Deep green, Midnight's lime taken dark enough to show as a line on white | Tinted shadows; status colours deepen (C9) |
| Mist | light | Periwinkle | Tinted page, lighter cards |
| Meadow | light | Deep green | Tinted page, lighter cards |

On every theme: selection is `accent/10` to `accent/15` with `content` text,
focus is a 2px `accent-soft` ring, and the one solid accent fill on a screen
is its primary action.

## The colour family

Six tints (lime, coral, sky, sage, amber, lilac) for blocks of colour:
cards, tiles, avatars and calendar meetings, never running text. Each is a
block (`--tint-<name>`) and the ink that goes on it (`--tint-<name>-ink`),
defined in `app/globals.css` and used as `bg-tint-<name>` and
`text-tint-<name>-ink`. Dark schemes get deep blocks with bright ink; light
schemes, the public pages and anything marked `data-tints="bright"` get
bright blocks with near-black ink. `tests/tints.test.ts` holds every pair
over 7:1.

A tint carries identity, not meaning, so none stands for a status.
`lib/tints.ts` chooses one: `tintOf(id)` gives a person, board or space
the same tint on every screen, `tintAt(n)` colours a list in order, and
`markLetter(name)` gives the letter on a tinted mark. In the app:

- **Avatars** without a photo show the person's initials on their tint.
- **Boards and spaces** wear a tinted square with their first letter, in
  the sidebar, at the top of a board, on the home's boards card and on
  Spaces.
- **Home cards** sit on `raised` with a small dot in their own tint by
  the title. Only a card that needs action fills its title band with its
  tint: Needs you, while something waits. Every time on Home is
  `HOME_TIME` (`whitespace-nowrap text-xs tabular-nums text-muted`); a
  time never wraps, and "Now" is a word beside it, not another style.
- **Calendar meetings** are solid tint blocks.

## The frame

Three parts, each in one place: the rail on the left, the page in the
middle, the chat on the right.

- **The rail** lists, in order: the main pages, Feed, Chat, Direct
  messages (where they are on), Calendar, Meetings and Spaces, each with
  a 16 px Phosphor mark, no heading and never folded, Chat and Direct
  messages counting what waits and Feed showing a dot for new posts; then
  Favourites (and starred issues), Boards and Docs; then one More row.
  Nothing else: nothing folds and no choice is made in the rail. More
  opens its own page (`/more`) listing every other page as a card with a
  mark and one sentence on what it is for, under Plan (Initiatives,
  Releases, Customers, Decisions, Signals, Plan my week) and Know
  (Insights, Saved, Dashboards, Contribution, Check ins, the observer
  view), each kept to those who may open it as before. The More row is
  marked while you are on More or any page it lists; the calendar marks
  Calendar, not Meetings. The Inbox and search stay in the top bar and
  are not repeated, and the workspace's theme is chosen on the General
  tab of its settings. Rows are 44 px in the phone's drawer and 32 px
  from `md` up (`rail-link.tsx`). `lib/sidebar-nav.ts` holds the lists.
  The folded and hidden groups a person chose before are still kept with
  the account (`/auth/me/sidebar-groups`), but the rail no longer reads
  them.
- **Pages with views** are tabs under the page's lead (`PageTabs`), each
  its own address: Meetings and its Calendar (`/meetings/calendar`),
  Insights and its Activity (`/insights/activity`). The old `/calendar`
  and `/activity` redirect. The tab showing is marked in `content` with a
  rule under it, not in the accent.
- **Workspace settings** (General, People, Automations, Trash) open from
  the workspace's name in the top bar, and on a phone from the foot of the
  drawer the name opens. They are tabs of one another
  (`lib/page-tabs.ts`).
- **The top bar** keeps to search (Ctrl K), New and the Inbox. Focus is an
  icon with its key in the tooltip. Account, Set status and Sign out are
  in the menu on your picture, on Home as in a workspace. On a phone New
  is drawn at the size of the bar's other controls, still lime, on a 44px
  target.
- **The chat panel** opens by itself only beside a board or an issue, and
  starts shut on every other page; a person's own open or shut, kept on
  the device for each of those two kinds of place, wins. It starts 360px
  wide below a 1600px window and 480px from it. Beside a board, empty
  columns narrow to about their heading so cards keep at least 240px
  (`features/workspace/chat-beside.css`).

## Priority and red

Priority is written as a plain word, rose for Urgent and amber for High,
with no pill around it, so red on a card means overdue and nothing else.

## Motion

One curve (`--ease`, an ease-out quint) and three durations: `--micro` for
colour, `--quick` for something moving a short way, `--entrance` for a
reveal. Inside the app they are 140, 200 and 300ms; the public pages keep
longer ones (230, 280 and 460ms). Presses scale to 0.98; cards lift by 1px
on hover. Nothing overshoots: a card that lands settles without a bounce,
and an item someone else just changed or that just arrived shows a thin
inset ring that fades over 900ms instead of a glow. All of it sits
behind `motion-safe:` or `prefers-reduced-motion: no-preference`, and
nothing loops: an endless animation keeps the screen redrawing and costs
battery.

## Focus

Interactive things carry `focus-visible:ring-2 focus-visible:ring-accent-soft`.
Anything that does not gets a 2px `accent-soft` outline from the base layer
instead of the browser's own, so focus looks the same everywhere. That
outline weighs nothing (`:where`), so `outline-none` on an element that
draws its own ring takes it away, and a test fails on any `outline-none`
that shows focus no other way. Inside a strip that scrolls sideways, or
words cut short with an ellipsis, it is drawn 2px inward, since those clip
whatever leaves their box (`tests/craft-rules.test.ts`).

## Empty states

An empty place says what goes there and offers the one thing that fills it
(`components/empty-view.tsx`, copy in `lib/empty-views.ts`). It sits in a
soft panel with an icon in the accent, a title, one sentence and one button,
not a dashed box.

## The public pages' first screen and ways in

The landing opens on the black name screen: the name alone, its mark in
loose tiles, over dots with light falling down them. On a wide screen with
motion the stage holds for 70svh of scroll while the tiles gather, the name
docks into the header as its logo and day rises as a row of columns; then
the task screen comes up on paper: the headline, the line under it and both
buttons over a board of small made-up issue cards like the app's
(`features/landing/hero.tsx`, `hero.css`). On a phone, under reduced motion
or without scroll timelines, the two screens simply follow one another.
The header's logo waits only while the giant name shows, so one name is on
screen at a time; on every other page it shows at full strength.

While signing up needs an invite code, trying Robis without an account is
the main way in: Try it first is the filled button in the hero, the header
and the closing band, and Sign in is the outlined one beside it
(`features/landing/ways-in.ts`). A visitor already signed in gets one
button, back to their workspaces.

Figures on the public pages come from the repository's own documents
(`features/landing/open-figures.ts`, held to them by
`tests/landing-hero.test.ts`), never written in by hand.

## Craft rules

From the fourth UI review ([ui-review-4.md](proposals/ui-review-4.md)).
Each rule has a test that holds it.

- **Shortcuts are printed where the slow way is.** A menu action or a
  palette command that a key also does shows that key as a keycap on the
  right (`MenuAction.keys`, `Command.keys`), and a single key is named to
  assistive tech with `aria-keyshortcuts`. The key printed is the one the
  page answers to, from the same table: on the board, Enter opens, I
  takes, 1 to 4 move to the four built-in columns, P then 0 to 4 sets the
  priority (`tests/card-choices.test.ts` presses each one). The held-card
  sheet on a phone prints none, because a phone has no keys.
- **One tooltip, one timing.** Every `title` shows through the one
  tooltip in the root layout (`components/tip-layer.tsx`), not the
  browser's own. The first waits 450ms; the next shows at once while one
  is showing or went less than 400ms ago, so a pointer moving along a
  toolbar reads each button without waiting (`lib/tip-timing.ts`). It
  shows for a mouse and for keyboard focus, never for a finger; Escape, a
  press, scrolling or leaving the window put it away, and the pointer can
  move onto it. A title that was a control's only name stays its name
  while it shows, and one that says more becomes its description. Mark
  anything that draws its own tooltip `data-no-tip`.
- **A list in use never reorders.** A picker of several choices (an
  issue's labels) puts the ticked ones first only as it opens; ticking or
  unticking leaves every row where it was until it closes
  (`lib/picker-order.ts`). Opening it, by click or by its key, puts focus
  in its filter, and Enter ticks the one choice left. Pickers of one
  choice (assignee, board, cycle, release) are the browser's own select,
  which never reorders.
- **Menus group; they do not nest.** A long menu (a card's) heads its
  parts (Move to, Priority) instead of opening submenus on hover, so a
  pointer moving diagonally can never close one by mistake, and the
  palette opens its second lists with Enter or a click. A hover submenu,
  if one is ever added, keeps a safe triangle from the pointer to it.
- **Making an issue asks for the least.** Quick capture is one line,
  where typed pieces set the rest (`fri`, `@name`, `+board`, `#label`,
  `!high`), with the board and Keep adding beside it; a board's own new
  issue is a title. Everything else waits on the issue page, one click
  away. `tests/craft-rules.test.ts` holds both.
- **The rail sits back.** The workspace rail is the page's colour mixed
  with black, 4% on a light theme and 30% on a dark one, and its marks
  rest at 70% until pointed at, focused or on the page you are on, so the
  page is what stands out. Its words keep 4.5:1 in every theme
  (`tests/rail-dim.test.ts`).
- **Animate only what explains.** Motion is kept for where something
  lands (a dragged card, a placed shape), what just changed (a finished
  cycle's bar turning green, a tick on a card done), feedback for a press
  or a gesture with no button (a double-tap), and things opening. Nothing
  in the app overshoots, and nothing loops but a spinner while work runs
  and the landing's strip, which stops out of view
  (`tests/craft-rules.test.ts`). The public pages keep their livelier
  curves.
- **Your look, on your device.** Account has an Appearance section
  (`lib/display-prefs.ts`), kept in this browser and sent nowhere: the
  theme (the workspace's, Light, Dark, As the system or Follow the day,
  where the other side is the workspace theme's counterpart, as Forest's
  is Meadow; Follow the day is light from 7:00, warmed toward lamplight
  from 17:00 with grey words stepped back up to 4.5:1, and dark from
  21:00, by the device's clock with one timer to the next change), the
  text size in three steps (100%, 112.5%, 125% of the root, which every
  size follows because all text is in rem; a test fails on any `px`
  text size), Increase contrast, which pulls grey words and lines
  toward the main text and comes on by itself under
  `prefers-contrast: more`, and Pattern behind chat, off unless chosen.
  Under `forced-colors: active` focus and chosen
  rows draw outlines in the system's own colours, since rings drawn as
  shadows vanish there (`tests/display-prefs.test.ts`).
- **The logo is never faint.** The site header's mark and name stand at
  full strength on both glasses: measured on robis.me on 2026-12-28 at
  every 700px down the landing, 17.6:1 on the dark glass and 15.9:1 on
  the light. Only the landing's first screen holds it back, while the
  giant name says the same thing.
- **Say what is missing.** Public pages that describe a quality (the
  accessibility page, the page for course teams) list what is not there
  yet beside what is, tie each claim to the update that shipped it, and
  never claim conformance (`tests/accessibility-page.test.ts`,
  `tests/for-courses.test.ts`).
