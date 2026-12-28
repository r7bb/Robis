<p align="center">
  <img src="imgs/00-landing.webp" alt="The Robis landing page: the headline The task, the talk and the decision, on one card, with Try it first and Get started beside a small board of cards" width="100%">
</p>

<h1 align="center">Robis</h1>

<p align="center">
  <b>The task, the talk and the decision, on one card.</b><br>
  Issues, documents, chat, meetings and decisions for a small team, live for<br>
  everyone and still working when the network is not.
</p>

<p align="center">
  <a href="https://robis.me/try"><b>Try it without an account</b></a>
  &nbsp;&nbsp;|&nbsp;&nbsp;
  <a href="https://robis.me">robis.me</a>
  &nbsp;&nbsp;|&nbsp;&nbsp;
  <a href="docs/FEATURES.md">Everything it does</a>
  &nbsp;&nbsp;|&nbsp;&nbsp;
  <a href="docs/HOW_IT_WORKS.md">How it works</a>
  &nbsp;&nbsp;|&nbsp;&nbsp;
  <a href="docs/WHATS_NEW.md">What's new</a>
</p>

<p align="center">
  <a href="https://github.com/r7bb/Robis/actions/workflows/ci.yml"><img src="https://github.com/r7bb/Robis/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
</p>

<br>

## Why Robis

Most small teams keep the plan in one tool, the conversation in another and
the decision in someone’s head. A week later nobody can say why the work
went the way it did. Robis keeps the three together.

- **One card holds the story.** An issue carries its discussion, and a
  decision shows on the issue, document or meeting it came from, with the
  reasons and the options weighed. The chat opens beside the board, so the
  talk sits next to the work.
- **Live, and fine offline.** Every change reaches everyone as it happens.
  Pull the cable mid-sentence: your edits wait on the device and land once,
  in order, when you are back.
- **Open about itself.** Every change goes into a signed audit trail you
  can check, the speed figures come from a load harness in this repository,
  and CI breaks the worker, the gateway and the database on purpose on
  every push.

<p align="center">
  <img src="frontend/public/shots/board.webp" alt="A board with To do, In progress and In review columns, and the chat open beside it on the general room" width="100%">
</p>

<br>

## A look around

<table>
  <tr>
    <td width="50%"><img src="imgs/02-workspaces.webp" alt="Home: a greeting with live counts, two weeks of activity as a river, then Catch me up, Needs you, Mentions, Meetings today and Yours by board"></td>
    <td width="50%"><img src="imgs/10-issue-detail.webp" alt="An issue opened beside its board: title, description, the four properties that always show and quiet buttons for sub-issues and links"></td>
  </tr>
  <tr>
    <td align="center"><sub><b>Home</b>: what changed, what needs you, what is next</sub></td>
    <td align="center"><sub><b>An issue</b>: the work first, the rest when it has a value</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="imgs/08-document-collab.webp" alt="A document two windows wrote at once, merged, with a heading line marked by a lime bar"></td>
    <td width="50%"><img src="imgs/36-decision.webp" alt="A decided decision: what was decided, why, the two options weighed with one chosen, and the issue it came from"></td>
  </tr>
  <tr>
    <td align="center"><sub><b>Documents</b>: two people, one paragraph, no locks</sub></td>
    <td align="center"><sub><b>Decisions</b>: what was chosen, why, and where it came from</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="frontend/public/shots/offline.webp" alt="The board offline: two new cards marked Unsynced and a note that two changes are saved on this device"></td>
    <td width="50%"><img src="imgs/28-meetings.webp" alt="Meetings: upcoming meetings with who is going, notes and the decisions recorded in them"></td>
  </tr>
  <tr>
    <td align="center"><sub><b>Offline</b>: changes wait on the device, then land once</sub></td>
    <td align="center"><sub><b>Meetings</b>: the agenda, the notes and what was decided</sub></td>
  </tr>
</table>

<table>
  <tr>
    <td width="34%"><img src="imgs/37-phone-board.webp" alt="The board on a phone: one column at a time, with Feed, Boards, Chat, Inbox and Search along the bottom"></td>
    <td>
      <b>On a phone it works like an app.</b> Five screens along the bottom
      (Feed, Boards, Chat, Inbox and Search), one row at the top, and the
      board opens on the column with your work in it. It is a web app, so
      there is no store: open it in the browser or add it to the home
      screen from the <a href="https://robis.me/download">Download page</a>.
      <br><br>
      <b>And the rest:</b> a table, timeline and graph of every board,
      cycles and releases with forecasts from your own pace, an inbox that
      ranks what needs you, Spaces for questions and ideas, a Feed and
      stories, nine themes, automation rules you try before you keep,
      passkeys and company sign-in, Slack and Discord, and agents that work
      over MCP with only the access a workspace gives them. The whole tour
      is in <a href="docs/FEATURES.md">Everything Robis does</a>.
    </td>
  </tr>
</table>

<br>

## Try it

- **[Try it without an account](https://robis.me/try)**: a workspace
  already in use, yours for a day, then removed.
- **[robis.me](https://robis.me)**: sign-up is by invite code while it is
  small, so ask the owner of this repository for one.
- **Run it yourself**: `docker compose -f deploy/compose.yaml up --build --wait`,
  then open `localhost:3000`. The full guide is
  [Developing Robis](docs/GETTING_STARTED.md).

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
with Postgres on the same machine. Method and percentiles are in
[How it works](docs/HOW_IT_WORKS.md), with the
[failure drills](docs/HOW_IT_WORKS.md#failure-drills) CI runs on every push.

<br>

## Built to be trusted

- **An audit trail you can check.** Every change is recorded in the same
  transaction, numbered, chained and signed with a key the database never
  holds. Edit a row behind the app’s back and the check names the event.
- **Outsiders get a 404, not a 403.** A workspace you are not in does not
  admit that it exists, and sign-up never says who has an account.
- **A strict content security policy on every page**, checked by a browser
  test in CI.

What each of these covers, and what it does not, is in
[How it works](docs/HOW_IT_WORKS.md). Nothing here is a security or
compliance claim: it describes what the code does and what was measured.

<br>

## Built with

Next.js 15 and React 19 on the web; Fastify, zod and Drizzle on Postgres for
the API; Yjs for documents that merge; Bun for everything that runs
TypeScript; and small models trained here, in [robis-ml](robis-ml/README.md),
for spotting duplicate issues and drafting plans. The whole test suite runs
in CI on every push, with browser checks in Chrome and in Safari’s engine.

<br>

## Latest

<!-- latest:start -->

- **Third design review: phone board, comments, files, check ins and
  decision badges.** A phone board opens on the column with work in it, a
  comment’s name and time no longer overlap on a phone, quieter comments and
  an issue with no files, the board’s name shown in full on a phone, check
  ins say the time the next round opens, and decided decisions stand out.
- **Courses: many teams under one instructor, teams formed from a roster,
  and each team’s health.** An instructor can now make a course, link the
  teams in it with each team owner’s yes, and read every team the way a
  course observer does. Form teams from a roster by skills and free times
  alone, and see four plain signals per team, with no names, that the team
  sees too.
- **A board’s report to hand in, and handing on your work when you join or
  leave.** Report in a board’s menu makes a printable summary of a period:
  milestones, decisions, finished work, cycles, retrospectives and what is
  open, to print, save as a PDF or download as Markdown. Leaving a workspace
  now offers to hand your open work to a teammate with a note, and newcomers
  get a Catch up page.

<!-- latest:end -->

Everything else, newest first, with how each was checked:
[What's new](docs/WHATS_NEW.md).

<br>

---

<sub>
Every picture above is captured from the running app by
<code>bun run screenshots</code> in this repository, taken on 27 December
2026; none is a mockup. Robis is a portfolio project, live at
<a href="https://robis.me">robis.me</a> on a single computer behind Cloudflare.
Where it stands, and what needs a legal review before real users, is in
<a href="docs/HOW_IT_WORKS.md">How it works</a>; what comes next is in
<a href="docs/ROADMAP.md">the roadmap</a>; adding a language is in
<a href="docs/LANGUAGES.md">Languages</a>; running a course is in
<a href="docs/COURSE_GUIDE.md">the course guide</a>; working on the code is in
<a href="docs/GETTING_STARTED.md">Developing Robis</a>.
</sub>
