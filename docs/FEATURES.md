# Everything Robis does

The long tour, part by part. The short version is the
[README](../README.md); how each part works underneath is in
[How it works](HOW_IT_WORKS.md), and what changed lately is in
[What's new](WHATS_NEW.md).

Some pictures here were taken in late 2026 and show an earlier look; the
README's pictures are the current ones.

## The frame around it all

The sidebar starts with the pages you open every day, Feed, Chat, Direct
messages, Meetings and Spaces, always in sight with new messages counted
beside them. Then come your favourites, boards and documents, and the rest
folds into Plan and Know, each of which you can open, fold or hide. The chat panel opens by itself only beside a board or an issue;
elsewhere it waits behind its button. Calendar sits inside Meetings,
Activity inside Insights, and Automations, People and Trash in the
workspace settings.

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
  <img src="../imgs/motion-home.webp" alt="An earlier version of the signed-in home: a teammate opens an issue in another session, a spark flies to the Engineering workspace and the live feed updates" width="100%">
</p>

<br>

## Keep working when the network does not

Pull the cable mid-sentence. Your edits wait on the device and land exactly
once when you reconnect, in order, with nothing doubled.

<table>
  <tr>
    <td width="50%"><img src="../frontend/public/shots/offline.webp" alt="Offline, with changes waiting to sync"></td>
    <td width="50%"><img src="../frontend/public/shots/reconnected.webp" alt="Back online, everything synced"></td>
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

![Two people editing one document](../imgs/08-document-collab.webp)

<br>

## Plan on a board that moves with you

Projects, statuses, priorities and assignees, with comments and
`@mentions`. Drag an issue and everyone sees it move.

The filters sit behind one Filter button, and the ones in use read as words
along the bar (Status: Done), each taken off with a tap. Right-click a card
for its menu: open it, take it, copy its link, move it or give it another
priority, with Undo for either.

Press C on any page for quick capture and type the whole issue on one
line: `Fix login fri @ana +Web #bug !high` is filed as "Fix login", due
Friday, for Ana, on the Web board, labelled bug, at high priority. Days
read in words (today, tomorrow, fri, next week, in 3 days, dec 30, 30/12,
and in Spanish for those who read Robis in Spanish), and only at the end of
the line, so "Release 2.0 friday notes" keeps its Friday. Each piece shows
as a chip under the field as you type; tap its × and those words stay in
the title. A name two people share asks which one, a name or label not
found stays as words (no label is made), and a backslash keeps a sign as
typed (`\#3`). The server checks the board, person and labels again as the
issue is filed.

![The issue board](../frontend/public/shots/board.webp)

<br>

## Talk, meet and decide where the work is

Rooms for the conversation, shown as tabs along the top of the chat
panel, direct messages for one to one, meetings you can answer on a week
calendar, and search across issues, documents, comments, messages, threads
and meetings. Right-click a message, or hold it on a phone, for every
reaction and action in one menu; right-click a room to mark it read or mute
it. Rest the pointer on an issue key in a message, such as REL-4, for a
small card with its title, status, assignee, due day and whether it is
blocked. Messages, direct messages and comments take light formatting:
**bold**, *italic*, `code` and [links](https://example.com) in a line
(Mod+B and Mod+I mark the selected words), and fenced code, `> ` quotes and
`- ` or `1. ` lists as blocks; a link whose words show another site names
the real one beside it, and previews, notifications and mail read without
the marks. An @name tells someone only where it shows as a name: one inside
code, a fence or a link is words. Spaces hold questions, ideas and tips as threads, with the answer
marked and the issues a thread raised linked to it.

### Search filters

Type filters in the search box with your words, as Slack and Linear have
them, and each shows as a chip under the box with a × to take it out:

- `from:@name` (or `from:me`): who wrote it. The issue's or document's
  creator, the author of a comment, message, thread or reply, the
  meeting's organiser.
- `assignee:@name` (or `assignee:me`): issues assigned to someone.
- `in:#room`: chat in one room. `on:KEY`: issues on one board and their comments.
- `is:open` or `is:done`: open issues (not done or cancelled), or done ones.
- `before:2026-12-01`, `after:2026-12-01`, `during:today`, `during:week`
  (from Monday) and `during:month`: when it was made, on your own clock.

Filters together all hold; two of the same (`in:#ops in:#web`) mean either.
A filter alone lists the newest first. Anything not understood, and a name
that matches no one here, is searched as a word. The Filters button lists
them, and after `from:@`, `assignee:@`, `in:#` or `on:` the box suggests
people, rooms and boards. Filters only narrow: a private board you are not
on stays out of sight, and so do other workspaces.

<table>
  <tr>
    <td width="50%"><img src="../imgs/03-workspace.webp" alt="A workspace with its channels and team"></td>
    <td width="50%"><img src="../imgs/28-meetings.webp" alt="The meetings panel"></td>
  </tr>
  <tr>
    <td colspan="2"><img src="../imgs/18-search.webp" alt="Search across issues, documents and comments"></td>
  </tr>
</table>

<br>

## Get to know the team

A social side that stays out of the way of the work. Stories: a photo or a
few words the workspace sees for 24 hours, shown as rings on people's
pictures. Profiles: a cover, what each person does there and what they are
working on, their recent work and what they have shared. A Feed of posts,
pictures from rooms, three reactions shown as faces rather than totals, and
an end: "You're all caught up", with a weekly Working on that asks what you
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
Someone who joins a workspace finds Your first week at the top of its
boards: add a photo or a line about you, open a board, take an issue, say
hello in chat, turn on notifications or put Robis on your phone, and try
quick capture. Each step ticks itself as it happens, from what they did in
that workspace, and the list goes with a short "Done, nice" once every step
is done, or whenever they hide it. A guest gets the four steps a guest can
do; the person who made the workspace never sees it.
Everything stays inside the workspace, and photos are stored without their
location.

<table>
  <tr>
    <td width="50%"><img src="../imgs/29-feed.webp" alt="The Feed: stories along the top, a composer, the caught-up line and a photo post"></td>
    <td width="50%"><img src="../imgs/30-story.webp" alt="A Different shot from an agent, full screen, with its Open the chat button"></td>
  </tr>
  <tr>
    <td width="50%"><img src="../imgs/31-profile.webp" alt="A profile: cover, title, working-on line, recent activity and shared pictures"></td>
    <td width="50%"><img src="../imgs/32-chat-picture.webp" alt="A picture posted in chat, beside the board"></td>
  </tr>
  <tr>
    <td colspan="2"><img src="../imgs/33-feed-week.webp" alt="The Feed's celebrations, each with Say well done, above project health cards: Web App needs a look, Mobile on track, Launch Plan finished"></td>
  </tr>
  <tr>
    <td colspan="2"><img src="../imgs/34-insights.webp" alt="Insights: Web App's median cycle time of 3.3 days with its spread and twelve weeks of finished issues as bars; Mobile, with two finished, says it has too few to chart"></td>
  </tr>
  <tr>
    <td colspan="2"><img src="../imgs/35-health.webp" alt="System health on Insights: the job queue clear, sync lag with too few timings to show, live updates within 10 ms from 28 timings, and hint tiles waiting for ten answers"></td>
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
    <td width="33%"><img src="../imgs/12-theme-midnight.webp" alt="The midnight theme"></td>
    <td width="33%"><img src="../imgs/13-theme-daylight.webp" alt="The daylight theme"></td>
    <td width="33%"><img src="../imgs/14-theme-forest-board.webp" alt="The forest theme on the board"></td>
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
- **Know:** documents that read as the page while you write them
  (headings, lists, checklists you tick, links, quotes, code, and issue
  keys as chips that open the issue), with a `/` menu and a formatting bar,
  contents, and a download as Markdown; a command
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

## Where to find it

Robis is live at **[robis.me](https://robis.me)**. Its landing page is kept
short on purpose; the hands-on parts are on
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
