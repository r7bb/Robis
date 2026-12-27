<p align="center">
  <img src="imgs/motion-landing.webp" alt="The Robis landing page, scrolled: the name in the dark, then day rising as columns of tiles into the board below" width="100%">
</p>

<h1 align="center">Robis</h1>

<p align="center">
  <b>Issues, documents, chat and meetings, live for everyone and working offline.</b><br>
  Every change reaches everyone as it happens, and anything you do offline<br>
  is sent once, in order, when you reconnect.
</p>

<p align="center">
  <a href="https://robis.me"><b>Open robis.me</b></a>
  &nbsp;&nbsp;|&nbsp;&nbsp;
  <a href="docs/HOW_IT_WORKS.md">How it works</a>
  &nbsp;&nbsp;|&nbsp;&nbsp;
  <a href="docs/ARCHITECTURE.md">Architecture</a>
  &nbsp;&nbsp;|&nbsp;&nbsp;
  <a href="docs/API.md">API</a>
  &nbsp;&nbsp;|&nbsp;&nbsp;
  <a href="docs/WHATS_NEW.md">What's new</a>
  &nbsp;&nbsp;|&nbsp;&nbsp;
  <a href="SECURITY.md">Security</a>
</p>

<p align="center">
  <a href="https://github.com/r7bb/Robis/actions/workflows/ci.yml"><img src="https://github.com/r7bb/Robis/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
</p>

<br>

## Your team, live

Signing in opens a home that greets you, with live counts under the
greeting and, beside it, a low river of the last two weeks of activity
across your workspaces, one band per workspace, that ripples when a
teammate changes something.

Under it, a switch picks Today or Workspaces. Today is a set of cards, each
with a title band in its own colour: Catch me up (what others did since you
last looked: issues filed, moved or finished, new comments on issues you
follow, where you were mentioned and the rooms with messages waiting, each
a link), Needs you (what was asked of you, then your open issues, due
first), Your day, Mentions, Meetings today and Yours by board. Your day
lays out the working day from nine to six, meetings at their times and the
gaps between them given to what is due first, in fifty-minute focus blocks;
opened early, it waits for the morning rather than planning the night.
Workspaces keeps every workspace in a section of its own. And at the top of
every workspace page, Next up names the meeting under way or starting
within the hour, in any of your workspaces, with Join near its time. Edit
home lets each person choose which cards show and in what order, kept with
their account so every device shows the same home.

The inbox's Priority tab ranks what needs you first (overdue, due today,
work others wait on, mentions, assignments), says why on each entry, and
clears with E, H and Undo on a laptop or a swipe on a phone; when nothing
is left it says "You're clear" and what lands there next. Each Monday
every busy board gets a status draft written from its week, with a
suggested health and why, which a member edits and approves before it is
posted. Releases and cycles forecast when their open work is likely done,
from a Monte Carlo run over the team's own weekly throughput, and say so
plainly when there is too little history.

Any chat message can become an ask of one teammate, with a day it is
needed by; they are told, the message shows who it was asked of, and it
waits in their Needs you until they mark it answered. Every board can also
be shown as a sortable table or on a week-by-week timeline of due days and
cycles, and the view is kept in the link.

<p align="center">
  <img src="imgs/motion-home.webp" alt="An earlier version of the signed-in home: a teammate opens an issue in another session, a spark flies to the Engineering workspace and the live feed updates" width="100%">
</p>

<br>

## Keep working when the network does not

Pull the cable mid-sentence. Your edits wait on the device and land exactly
once when you reconnect, in order, with nothing doubled.

<table>
  <tr>
    <td width="50%"><img src="frontend/public/shots/offline.webp" alt="Offline, with changes waiting to sync"></td>
    <td width="50%"><img src="frontend/public/shots/reconnected.webp" alt="Back online, everything synced"></td>
  </tr>
  <tr>
    <td align="center"><sub>Offline: changes wait on the device</sub></td>
    <td align="center"><sub>Reconnected: each one lands once</sub></td>
  </tr>
</table>

<br>

## Write in the same sentence

Two people, one paragraph, no locks. Edits merge as you type, and nobody
loses a keystroke.

![Two people editing one document](imgs/08-document-collab.webp)

<br>

## Plan on a board that moves with you

Projects, statuses, priorities and assignees, with comments and
`@mentions`. Drag an issue and everyone sees it move.

The filters sit behind one Filter button, and the ones in use read as words
along the bar (Status: Done), each taken off with a tap. Right-click a card
for its menu: open it, take it, copy its link, move it or give it another
priority, with Undo for either.

![The issue board](frontend/public/shots/board.webp)

<br>

## Talk, meet and decide where the work is

Rooms for the conversation, shown as tabs along the top of the chat
panel, direct messages for one to one, meetings you can answer on a week
calendar, and search across issues, documents, comments, messages, threads
and meetings. Right-click a message, or hold it on a phone, for every
reaction and action in one menu; right-click a room to mark it read or mute
it. Rest the pointer on an issue key in a message, such as REL-4, for a
small card with its title, status, assignee, due day and whether it is
blocked. Spaces hold questions, ideas and tips as threads, with the answer
marked and the issues a thread raised linked to it.

<table>
  <tr>
    <td width="50%"><img src="imgs/03-workspace.webp" alt="A workspace with its channels and team"></td>
    <td width="50%"><img src="imgs/28-meetings.webp" alt="The meetings panel"></td>
  </tr>
  <tr>
    <td colspan="2"><img src="imgs/18-search.webp" alt="Search across issues, documents and comments"></td>
  </tr>
</table>

<br>

## Get to know the team

A social side that stays out of the way of the work. Stories: a photo or a
few words the workspace sees for 24 hours, shown as rings on people's
pictures. Profiles: a cover, what each person does there and what they are
working on, their recent work and what they have shared. A Feed of posts,
pictures from rooms, three reactions shown as faces rather than totals, and
an end: "You're all caught up", with a weekly check-in that asks what you
are working on and puts the answer on your profile. Pictures pasted or
taken straight into chat.
And Different shots: an agent can post an idea a day to try, with a Try it
that opens that part of Robis, in a small stack on the Feed you swipe right
to try and left to set aside (with a button and a key for every swipe).
An agent can also post a picture a day from NASA, Wikimedia Commons or
Openverse, openly licensed and credited, and now and then as a meme.
Project health cards say how each project is doing, from its issues, and
the week's milestones get a Say well done (a project finished, a 10th
issue, a year with the team), never for anyone who opts out.
Insights show how long work takes on each project and how much gets done
each week, from the status changes the audit trail keeps, with the number
of issues behind every figure, and no figure at all below ten. For the
people who run the server, they also show its job queue and how quickly
changes sync and reach open tabs, from timings the services keep as they
work.
Everything stays inside the workspace, and photos are stored without their
location.

<table>
  <tr>
    <td width="50%"><img src="imgs/29-feed.webp" alt="The Feed: stories along the top, a composer, the caught-up line and a photo post"></td>
    <td width="50%"><img src="imgs/30-story.webp" alt="A Different shot from an agent, full screen, with its Open the chat button"></td>
  </tr>
  <tr>
    <td width="50%"><img src="imgs/31-profile.webp" alt="A profile: cover, title, working-on line, recent activity and shared pictures"></td>
    <td width="50%"><img src="imgs/32-chat-picture.webp" alt="A picture posted in chat, beside the board"></td>
  </tr>
  <tr>
    <td colspan="2"><img src="imgs/33-feed-week.webp" alt="The Feed's celebrations, each with Say well done, above project health cards: Web App needs a look, Mobile on track, Launch Plan finished"></td>
  </tr>
  <tr>
    <td colspan="2"><img src="imgs/34-insights.webp" alt="Insights: Web App's median cycle time of 3.3 days with its spread and twelve weeks of finished issues as bars; Mobile, with two finished, says it has too few to chart"></td>
  </tr>
  <tr>
    <td colspan="2"><img src="imgs/35-health.webp" alt="System health on Insights: the job queue clear, sync lag with too few timings to show, live updates within 10 ms from 28 timings, and hint tiles waiting for ten answers"></td>
  </tr>
</table>

<br>

## Make each workspace its own

Nine themes, chosen per workspace, so the team you are looking at is the
team you are working in. New workspaces start on Midnight, near-black with
a lime accent; Paper is black on a soft grey-white. Boards, spaces, people
and home cards each wear one of six tints, so a thing has the same colour
on every screen.

<table>
  <tr>
    <td width="33%"><img src="imgs/12-theme-midnight.webp" alt="The midnight theme"></td>
    <td width="33%"><img src="imgs/13-theme-daylight.webp" alt="The daylight theme"></td>
    <td width="33%"><img src="imgs/14-theme-forest-board.webp" alt="The forest theme on the board"></td>
  </tr>
</table>

<br>

## And the rest

- **Plan:** the same board as a table or a timeline, saved views that keep
  every filter and the layout, cycles that never overlap, releases,
  sub-issues, issues that wait on others, workload and time off before
  you assign anything, and a drafted plan for a new project, reviewed
  before it is filed as issues.
- **Talk:** direct messages, Spaces, a week calendar, the Feed and
  stories.
- **Know:** documents with contents that download as Markdown, a command
  palette for going anywhere from the keyboard, an inbox with snooze,
  Insights on where work waits and how long each status takes, and a
  contribution record for each person: separate counts with the events
  behind them, reviews and answers as well as issues finished, never a
  score or a ranking.
- **Run:** automation rules (tried on the last two weeks before they are
  added, with a log of what each run did), time logged on issues and taken
  away as CSV, passkeys, the phone's five screens, and agents that read and
  file issues over MCP with only the access a workspace gives them.

<br>

## Built to be trusted

- **An audit trail you can check.** Every change is recorded in the same
  transaction, numbered, chained and signed with a key the database never
  holds. Edit a row behind the app's back and the check names the event.
- **Nothing to learn about who has an account.** Sign-up starts with your
  email and always says "check your inbox"; invitations answer the same.
- **A strict security policy on every page.** Only scripts the server
  stamped for that response run, nothing may frame the app, and a browser
  test in CI fails on any violation.
- **Outsiders get a 404, not a 403.** A workspace you are not in does not
  admit that it exists.

The details, and what each of these does not cover, are in
[How it works](docs/HOW_IT_WORKS.md). Nothing here is a security or
compliance claim: it describes what the code does and what was measured.

<br>

## Fast, and measured

<table>
  <tr>
    <td align="center"><h3>7.0 ms</h3><sub>median read, 25 issues</sub></td>
    <td align="center"><h3>9.8 ms</h3><sub>median write</sub></td>
    <td align="center"><h3>~3,600</h3><sub>requests a second, zero errors</sub></td>
    <td align="center"><h3>4.1 ms</h3><sub>for a write to reach 50 live clients</sub></td>
  </tr>
</table>

From the load harness in this repository (`bun run loadtest`), on one laptop
with Postgres on the same machine. Method and percentiles in
[How it works](docs/HOW_IT_WORKS.md), with the
[failure drills](docs/HOW_IT_WORKS.md#failure-drills) CI runs on every
push: the worker, the gateway and Postgres each broken on purpose, with
no write lost and nothing done twice.

<br>

## Latest

<!-- latest:start -->

- **The landing says what Robis is on its first screen, and Try it first
  leads.** The landing’s first screen now shows the headline, the line under
  it and both buttons without scrolling, on a laptop and on a phone, over a
  small board of example issue cards you can drag. Try it first is the main
  button everywhere on the site, since signing up needs an invite code for
  now.
- **Chat tabs show the open room, inbox rows say each thing once, and the
  Feed stays social.** In the chat, the room you have open is now the one
  that stands out; rooms with new messages are bold with their count. Inbox
  entries no longer repeat themselves, and the Feed no longer shows Your
  day, which lives on Home.
- **A calmer frame: boards first in the sidebar, the chat out of the way, a
  quieter Home.** The sidebar now starts with your favourites, boards and
  docs, and folds everything else into Talk, Plan and Know, which you can
  open, fold or hide. The chat panel opens by itself only beside a board or
  an issue, narrower on a laptop, and Home’s cards and top bar are calmer.

<!-- latest:end -->

Everything else, newest first, with how each was checked:
[What's new](docs/WHATS_NEW.md).

<br>

## Use it

Robis is live at **[robis.me](https://robis.me)**. Its landing page opens
dark on the name, which docks into the header as you scroll while day
rises as a row of columns, each capped with a tile of the mark and fading
into the page below; then "Where your team fixes the bug" (the last words
change) over a small board whose tiles you can drag, the questions a team
asks all day, what Robis does in four tiles with small moving scenes of
the app, how to start in three steps, a few plain questions and the way
in. It is kept short on purpose; the hands-on parts are on
**[How it works](https://robis.me/how-it-works)**: a card you can edit
offline and watch merge when you reconnect, a rule you can build and
watch act on sample issues, the duplicate finder and the planner to try
on your own words, everything Robis does at a glance, the newer
parts in four groups by the job they do (plan and track, talk and
decide, bring work in, connect your tools), and the engineering
questions. Cmd K,
Ctrl K or a slash searches every public page, part and question. It is a
web app, so there is no app store:
open it in a browser, on a computer or a phone, or install it from the
**[Download page](https://robis.me/download)**, which shows the way for the
device in hand. On a phone a workspace works like an app: a tab bar at the
bottom for Feed, Boards, Chat, Inbox and Search (in an order you can
change on the account page), a one-row bar at the top, and only the middle
scrolls; tapping a text box does not zoom the page.
Sign-up is by invite code while it
is small, so ask the owner of this repository for one, or
**[try it without an account](https://robis.me/try)**: a sandbox with a
workspace already in use, yours for a day, then removed.

<br>

---

<sub>
Every picture above is captured from the running app by scripts in this
repository (<code>bun run screenshots</code> and <code>bun run capture:motion</code>);
none is a mockup. They were taken between 29 October and 21 November 2026,
so the landing page, the home, the board's header and the theme colours
have changed since. Robis is a portfolio project, live at
<a href="https://robis.me">robis.me</a> on a single computer behind Cloudflare,
and tested in CI on every push, with browser checks in Chrome and in Safari's
engine (WebKit). Where it stands, and what needs a legal review before
real users, is in <a href="docs/HOW_IT_WORKS.md">How it works</a>; what comes next is in
<a href="docs/ROADMAP.md">the roadmap</a>; adding a language is in
<a href="docs/LANGUAGES.md">Languages</a>; working on the code itself is in
<a href="docs/GETTING_STARTED.md">Developing Robis</a>.
</sub>
