<p align="center">
  <img src="imgs/motion-landing.webp" alt="The Robis landing page: the name over a moving field of points" width="100%">
</p>

<h1 align="center">Robis</h1>

<p align="center">
  <b>Your team's work, live. Even when the network is not.</b><br>
  Issues, documents, chat and meetings in one place. Every change reaches everyone as it happens,<br>
  and anything you do offline lands exactly once when you are back.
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

Sign in to a sky of your workspaces, each in its own colour. When a
teammate changes something, a spark flies to where it happened, while it
happens.

Under it, a switch picks Today or Workspaces. Today fits one screen on a
laptop: what is assigned to you, Your day and your mentions side by side,
each scrolling inside itself. Above them, Catch me up says what others did
since you last looked: issues filed, moved or finished, new comments on
issues you follow, where you were mentioned and the rooms with messages
waiting, each a link. Your day lays out the rest of the day to six
o'clock, meetings at their times and the gaps between them given to what is
due first, in fifty-minute focus blocks. Workspaces keeps every workspace
in a section of its own. And at the top of every workspace page, Next up
names the meeting under way or starting within the hour, in any of your
workspaces, with Join near its time. Edit home lets each person choose
which cards show and in what order, kept with their account so every
device shows the same home.

The inbox's Priority tab ranks what needs you first (overdue, due today,
work others wait on, mentions, assignments), says why on each entry, and
clears with E, H and Undo on a laptop or a swipe on a phone. Each Monday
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
  <img src="imgs/motion-home.webp" alt="The signed-in home: a teammate opens an issue in another session, a spark flies to the Engineering workspace and the live feed updates" width="100%">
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

Channels for the conversation, meetings you can answer, and search across
every issue, document and comment. Right-click a message, or hold it on a
phone, for every reaction and action in one menu; right-click a room to mark
it read or mute it. The message box keeps to one line, even in a narrow
room.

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

Six themes, chosen per workspace, so the team you are looking at is the
team you are working in.

<table>
  <tr>
    <td width="33%"><img src="imgs/12-theme-midnight.webp" alt="The midnight theme"></td>
    <td width="33%"><img src="imgs/13-theme-daylight.webp" alt="The daylight theme"></td>
    <td width="33%"><img src="imgs/14-theme-forest-board.webp" alt="The forest theme on the board"></td>
  </tr>
</table>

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

- **The command palette finds Automations, and Direct messages where they
  are on.** Typing "automations", "rules" or "dm" in the command palette now
  goes straight to the page. Direct messages show up only in a workspace
  that has them on.
- **Agent workflows: triage, a review chaser and a weekly update, each
  asking before it changes anything.** Three workflows from a fixed
  catalogue, each running as its own agent member. A change they want waits
  for a person to approve it, and a workflow mostly declined pauses itself.
- **Direct messages, read by the people in them and nobody else.** Write to
  one person or a small group privately. Admins and owners cannot read it,
  it is off until an owner turns it on, and it can be searched, downloaded,
  blocked and reported.

<!-- latest:end -->

Everything else, newest first, with how each was checked:
[What's new](docs/WHATS_NEW.md).

<br>

## Use it

Robis is live at **[robis.me](https://robis.me)**, whose first screen says
what it is and how to start. It is a web app, so there is no app store:
open it in a browser, on a computer or a phone, or install it from the
**[Download page](https://robis.me/download)**, which shows the way for the
device in hand. On a phone a workspace works like an app: a tab bar at the
bottom for Feed, Boards, Chat, Inbox and Search, a one-row bar at the top,
and only the middle scrolls; tapping a text box no longer zooms the page.
Sign-up is by invite code while it
is small, so ask the owner of this repository for one, or
**[try it without an account](https://robis.me/try)**: a sandbox with a
workspace already in use, yours for a day, then removed.

<br>

---

<sub>
Every picture above is captured from the running app by scripts in this
repository (<code>bun run screenshots</code> and <code>bun run capture:motion</code>);
none is a mockup. Robis is a portfolio project, live at
<a href="https://robis.me">robis.me</a> on a single computer behind Cloudflare,
and tested in CI on every push, with browser checks in Chrome and in Safari's
engine (WebKit). Where it stands, and what needs a legal review before
real users, is in <a href="docs/HOW_IT_WORKS.md">How it works</a>; what comes next is in
<a href="docs/ROADMAP.md">the roadmap</a>; adding a language is in
<a href="docs/LANGUAGES.md">Languages</a>; working on the code itself is in
<a href="docs/GETTING_STARTED.md">Developing Robis</a>.
</sub>
