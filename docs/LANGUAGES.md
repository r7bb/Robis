# Languages

Robis speaks English and Spanish (C9). The viewer gets the language they
chose under Account, Language; otherwise the first of their browser's
languages that Robis has; otherwise English. Dates, times and numbers
follow the browser's own regional form within that language, so an
American reader still sees the month first.

## Where the choice is kept

On the account: `users.locale` (migration 0182), `en`, `es` or null for
"As my browser", set with `PUT /auth/me/locale` and read back on
`GET /auth/me`, so it follows the person to every device they sign in on.
It is one more preference stored about the person; it leaves with a copy
of their account and is emptied when the account is deleted. The browser
keeps a copy in `localStorage` (`robis-locale`) for the pages before
sign-in and for anyone signed out.

`LocaleProvider` (`frontend/lib/i18n/locale-context.tsx`) takes, in order:
the account's language when signed in and one is kept there, else this
browser's stored choice, else the browser's languages, else English
(`chosenLocale` and `resolveLocale` in `frontend/lib/i18n/locales.ts`).
It only watches the `me` query, so a signed-out page asks the server
nothing. When `me` arrives with a language other than the browser's copy,
the browser takes it on (`adoptedLocale`); an account that keeps none never
clears a browser's own choice. Choosing on the account page saves to both
at once; if the account refuses, both are put back and the picker says so.
A visitor's sandbox may choose too, like its local time. The list of
languages lives in `shared/contracts/src/locales.ts`, used by the app, the
contract and (by hand) the `users_locale_known` check.

## Where the words live

- `frontend/lib/i18n/messages/en.ts`: every string that has moved, keyed
  by where it is used. `{name}` is filled in when shown; a pair ending in
  `.one` and `.other` is chosen by the language's own plural rules.
- `frontend/lib/i18n/messages/es.ts`: the same keys in Spanish. Written
  during the build and not yet read by a native speaker. Not in the page
  script: `loadMessages` in `frontend/lib/i18n/translate.ts` fetches it the
  first time someone reads in Spanish, and the locale provider switches
  once it is here (English if it cannot be fetched). A new language adds
  its file to `FETCH` there. Tests fetch every language first
  (`tests/preload.ts`, named in `bunfig.toml`).
- `frontend/lib/i18n/format.ts`: dates, times and numbers in the viewer's
  locale. A screen that has moved formats through it; many screens not yet
  moved still call `Intl` or `toLocaleString` themselves, most with a fixed
  `en-GB`, and change to `format.ts` as they move.

The sidebar, the phone's tab bar and its order under Account, the Feed's
heading, tabs, post box with its Replies button, poll answers and the
note when a post fails, the card where the new posts end, Show earlier,
the empty Saved tab, pictures from rooms, Follow and Mute, the Working on
card, each post with its comments, reactions and poll, the
empty Following tab, the Projects, Here now, team’s week and well done
cards beside it, new threads, Different shots and the list of people
to mention with its away note, the menus a held tab opens, the Inbox's
tabs, empty states, first-up line, keys, why an entry is in Priority and what each entry says, the box that answers an entry where it was said (its label, keys, Sent and why it failed), Join and Stop watching under an entry, Catch up with where each card is from, the Search page (its tabs, recent searches, the line on how searching works, each result's kind and the count of results), the Saved page (starred issues and saved messages), the top of Home with what is due while you are away, the live line and activity river, Your day, Catch me up and Meetings today, Edit home, the asks and changes
waiting on you, Your workspaces with each tile and the empty list, the Account and Sign out links, the sandbox banner, snooze and Remind me (which also understand times typed in Spanish), how an issue's due day and status read wherever they are shown, the calendar, Spaces, a
document's page (its trail, Move to…, Pages inside, history, contents,
live line and word count), the Initiatives pages, a board's Triage page
with its rota and request form settings, the Triage link and a guest's
Suggest an issue box, the workspace's top bar (search and its recent
searches, Focus, New, Set status with the dialog it opens, and the account
link), the chat beside the board and on the Chat page (the room tabs and
the list of rooms, New room, All rooms, who is here, Hide chat, Mute,
Insights, pins, the empty room, the message box with its tools, Send
later, Also send to, Remind me if no one answers, replies, reactions, read
receipts and each message's menu; room names and topics stay as written),
Today and Yesterday over a day's messages, a board (its name line and
description, Board, Table, Timeline and Graph, the new issue box, Mine, Filter
and its panel, saved views, Order, its actions and More, Watch, Export
time, the column headings with their options, limits and folding, each
card with its chips, the empty board, adding between cards, the menus a
held or right-clicked card opens, the undo note, the bar for picked
cards, the table with its columns, groups and sorting, the shortcuts, the
sync line, the cycle line with planning a cycle, the Automatic cycles
panel (an automatic cycle is named Ciclo when whoever made the board
reads Robis in Spanish, Cycle otherwise), the milestones line
with adding, editing, ordering and deleting one and each card's
milestone (`features/milestones/milestone-model.ts`, given the language,
says how far along one is and what its day says), the line of project
updates, and the demo's invitation to open a second window), an
issue's page and its peek over the board (the trail back to its board,
who else is here, the actions and More, the title, description and
checklist, each property with its status, priority, assignee, due day
with its quick days and the offer to move what waits, estimate, cycle,
milestone, release, parent and labels, how long it has been in its status, the
resolve target, Blocked by, Related to, Requested by, sub-issues,
attachments, time spent, pull requests, In chat, the history and the
comments with their pin, edit and unsent marks), the Meetings page (the
list and its tabs, each meeting's card with Join, its answers, notes and
follow-ups, scheduling a meeting, importing an .ics file and what the
import says it did, apart from the server's reasons for leaving an event
out), the People page (the members with their roles and local time,
inviting, the invitations waiting for an answer, finding someone, the
empty list, the agents, and the workspace's settings: two-factor, assist,
stories, direct messages with their reports and blocked people, days off,
resolve targets and exports), a person's profile (its about lines, intro,
year of activity, a day's activity and the editor), your invitations, the
account page (its Jump to list and every section heading; profile, email
change, username, password, two-factor, passkeys, sessions, API tokens,
sign-in history, notifications and the boards you watch, push, quiet
hours, the weekly summary, local time, status, saved replies, time off,
the calendar feed, a copy of your account, invite requests and deleting
the account, and choosing a picture there and in the welcome step), Approve and Decline on an agent's proposal and how a decided
one reads, the whole Insights page (cycle time and throughput with how
they are worked out, cycles running now, triage, Workload and system
health), the Activity page, every line of activity there, on a profile and
in the security trail (`lib/audit-events.ts`, given the language, with a
status, role or health named as the screens name it), the security page
(the chain check, the Who and What filters, the export and each entry),
the Automations page (each rule as one sentence with its month of runs,
trying a rule, the rule form, what a rule did lately, webhooks with their
deliveries, GitHub, and the workflows with their month in numbers and who
approves on each board), the Releases page (each release with its day and
how much is done, shipping, renaming, its notes, its forecast and how that
is worked out, the public changelog and a release's public page), a
space's page and each thread (kinds, sorts, replies with the answer marked,
following, pinning, editing and taking down, starting a thread, Asked
before?, linked issues and marking a thread asked before), the command
palette (its groups, field, keys and every command, the account page's
sections among them, and its quick look; `lib/commands.ts`'s `titled`
gives a command its title in the reader's language and, in any other
language than English, its English title as one more keyword, so a search
finds it by either name), the ? list on any page with each page's own keys
(the calendar's, a profile's, an issue's and the inbox's, built once per
language by `lib/key-lines.ts`) and the board's, G then a letter, the next
meeting in the top bar, the card over a person's name (their local time
and time away, `lib/person-title.ts`, given the language) and who is away
over a conversation, the stories strip, viewer, replies, reactions and
composer, the year in review's card in the feed and the photo editor's
controls (its tabs, looks and sliders by `lib/photo-edit/names.ts`, words
and stickers), the Agent and Rule marks beside a name, the names of the roles wherever a
badge or picker shows them (`lib/role-label.ts`, given the language), the
sidebar's Theme, the names of the statuses and priorities, which every
screen takes from `lib/status-names.ts` and `lib/priority-names.ts`, the
words of the confirmation before anything is deleted (the note on what
goes with it follows its own screen), the pages around signing in (signing
in with a password, a passkey or a code, asking for an invite code, signing
up with its age and terms question, whose links still go to the same terms
and privacy pages, a forgotten or reset password, confirming an address,
the consent steps, the unsubscribe page and the line on every front door
page's panel), the welcome step and the first run, the whole year in
review (its slides, its summary and the picture it saves, by
`features/year-review/year-review-model.ts` and `year-picture.ts`, given
the language), the board's Timeline (its count,
grouping, rows and the issues with no date), the Templates and Repeats
panels and Save as template on an issue and a board (a repeat's schedule
by `features/board/repeat-words.ts`, given the language, its days named by
the browser and its day of the month counted as the language counts it),
a cycle's Details (its chart in a sentence by `burn-up-model.ts` and its
forecast by `cycleChanceLine`, both given the language), the weekly draft
of an update (`weekly-draft-words.ts`), a card's away and stuck marks
(`cardAwayLine` and `stuckMark`, given the language), the changes a
workflow proposes on an issue with how long each waits
(`proposal-lapse.ts`), the whole labels page (finding, ordering, adding, editing and merging
a label, how many issues have it and what deleting or merging takes
with it, by `lib/label-title.ts`, given the language), making a board
(the sidebar's New board and New doc with their choices, the line on
what each start brings by `lib/new-board.ts`, given the language, and
the form that names the first board in an empty workspace), the built-in
templates' names and descriptions there and on the first run (message
keys `template.<id>.label` and `.description`; the shared
`TEMPLATE_DETAILS` keeps the English the server uses), the theme names
on the first run and under Theme, the camera for a picture, a story or
chat with its face filters, and the language picker are in the message
files. So, after the last sweep, are the sidebar's marks (watching, waiting
in triage, open issues, the board mark on a whiteboard, Starred), the
frame's skip link, the new version note, the Demo badge, every empty view
(`components/empty-view.tsx` gives each its keys; `lib/empty-views.ts`
keeps the English), quick capture, direct messages from the list to a
conversation's header, tools and search (a conversation's name and why it
is read-only by `direct-model.ts`, given the language), asking someone
about a message, a room's polls (what stops one, its closing choices, who
voted and who chose an answer by `poll-model.ts`, given the language), the
card over an issue key (`issueCardFacts`, given the language, which now
names who has it, or that nobody does), the whiteboard, the duplicate and
priority hints under a new issue's title, sharing to Robis, the frames
assistance makes (Summarise, Draft agenda, Make an issue), the pull to
refresh's spoken words and the suggested first project's name on the
first run. So are the Agents page (what people did with each agent's
changes, the workflows' proposals, what agents changed with Undo, each
change in a sentence by `lib/agent-change-text.ts`, the latest runs with
their steps by `runGroupLabel`, and the composer's hints in use, all
given the language), Plan a project (every step of the wizard: what you
are building and who, the questions' frame, the start day and days off,
the review with its lanes, tasks, days away and why it cannot be added
yet, by `features/plans/plan-words.ts` and `notReadyReason`, given the
language) and Import issues (each source, the GitHub form and what an
import did, by `features/imports/import-words.ts`, given the language).
The planner's own questions, the app it names, its task names and the
reasons it gives for each wait stay as it writes them, as does the plan's
suggested title (Build the …, made from the app the planner names and
filed as written); a workflow's name and the server's reasons for an
import row it left out stay as written too. A repeat kept on another clock names that clock's city as
the zone database writes it (London, New York), in English. A line of activity keeps
names, keys, titles and a workflow's own name as they were written, and
the security page shows why a check failed or where the chain broke as the
server says it, in English. The public request form itself stays in
English, as do messages the server sends back. In the command palette,
a request Sapha reads (move REL-4 to done) is read in English and the
line it says back is English. Before anyone signs in there is
no account to ask, so the pages around signing in follow the browser's
language (a choice made earlier in the same browser still wins) and offer
no picker of their own; their first paint, like every page's, is English
until the browser is read. Their tab titles, set on the server, stay
English, as do the
starter issues a built-in template brings (made on the server from
`TEMPLATE_DETAILS`, wherever the board is made), Sapha's line when it
makes a board,
and the forms on the change email, not me and try pages (their panel line
follows the language). On the Automations page a
workflow's name, its sentence and why it paused come from the server as
written, and GitHub's own names for its settings (Settings, Webhooks,
Payload URL, Pull requests) stay as GitHub shows them. Why
a release's public words are refused (a title missing, a web address)
comes in English. Code that looks for something on the page never
goes by its words, which change with the language: the board's new issue
field is found by `data-new-issue`, the delete button by `data-delete-kind`,
an issue's comment box by `data-comment-box`, the People page's invite
field by `data-invite-field`, the agent name field by `data-agent-name`,
the field that names the first board by `data-new-board` and an import's
Import button by `data-import-send`. One
signed-in screen still holds its English in place: Sapha's panel and
its answers (it reads and answers in English, so its frame stays with
it). What a poll's
shared rules refuse (too few answers, a closing time past) and the server's
own messages stay English too. Each moves the same way, a key at a time,
and a screen half moved still reads, since a missing translation falls
back to English. The `languages`
journey (`scripts/journeys/languages.ts`) picks Spanish on the account page
in Chrome and checks the sidebar, the calendar, the page's `lang` and the
dates follow, and stay after a reload.

## Emails

Every email follows the language kept on its reader's account
(`users.locale`): Spanish for `es`, English for `en`, none, or an address
with no account behind it. The worker reads the language in the query that
already loads the recipient and passes it to the builder
(`backend/mailer/src/messages.ts` and `weekly-summary.ts`); each builder
takes a last `locale` argument that defaults to English. Their words live in
`backend/mailer/src/words.ts`, `en` and `es` with the same keys (the type
refuses a Spanish table with one missing), `{name}` filled in by `fill` and
`.one` and `.other` pairs chosen by the language's plural rules. Dates and
times are written with `Intl`, `en-GB` for English as before and `es-ES` for
Spanish, in UTC as before. The mailer does not depend on
`shared/contracts`, so it keeps its own `MAIL_LOCALES`;
`tests/mail-locale.test.ts` refuses a list that differs from `LOCALES`.

Who gets which: a sign-up link goes to an address with no account yet, so
it is English. An invitation by email is in the language of the account
that has confirmed that address, if one has, else English. A change of
address writes both the warning to the old address and the link to the new
one in the asking account's language (they chose the new address for
themselves); the note to an address that already has an account is in that
account's language. Every link and the `List-Unsubscribe` header are the
same in every language. Nothing new is stored. `describeBrowser` also
names a browser in the security trail when a session is signed out; there
it stays English, as the rest of the trail does.

## Adding a language

1. Add its code to `LOCALES` in `shared/contracts/src/locales.ts`, widen
   the `users_locale_known` check in the schema with a migration, and add
   its own name to `LOCALE_NAMES` in `frontend/lib/i18n/locales.ts`, with a
   fallback region.
2. Copy `es.ts` to the new code and translate every value. The type
   refuses a file with a key missing. `tests/i18n.test.ts` names Spanish
   alone, so add the new file to its checks: they refuse a key missing or
   extra, placeholders that differ from the English, half a plural pair, an
   empty value or a long dash.
3. Register it in `MESSAGES` in `frontend/lib/i18n/translate.ts`.
4. Add it to `MAIL_LOCALES` in `backend/mailer/src/words.ts` with a table
   of its own, and its date tag to `dateTag`.

## Using it in a component

```tsx
const { t, plural } = useT();
t('calendar.week', { number: 48 }); // "Week 48", "Semana 48"
plural('calendar.meetings', count); // "1 meeting", "3 meetings"
```
