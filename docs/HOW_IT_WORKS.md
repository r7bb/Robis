# How Robis works

The working details behind the [README](../README.md): what each part does
and how, what was measured, how the code is laid out and why, the machine
learning, and an honest account of where it stands. The long version of the
design decisions, with the rejected alternatives, is
[ARCHITECTURE.md](ARCHITECTURE.md).

## What it does

**Chat in rooms, and one to one.** Workspace rooms with history,
moderation, and the same permission rules as everything else, shown as tabs
along the top of the chat panel, with direct messages beside them. An issue
key in a message, such as REL-4, opens a small card with the issue's title,
status, assignee, due day and whether it is blocked when the pointer rests
on it or Tab reaches it; the issue is read only while the card shows. A
room can hold a poll: a question with two to ten answers, posted as a
message, where everyone votes, sees who chose what as votes come in, and
whoever started it can close it. One message can go to up to ten rooms at
once, each copy landing as a message of its own, all of them or none.

**Spaces.** Topics where a question, idea, discussion or tip gets a
thread, replies nest, whoever asked marks the answer, and a thread can link
the issues it raised.

**An inbox that puts what needs you first.** Mentions, work given to you and
anything due or waiting on you sit under Priority, most pressing first, each
with the reason it is there; the rest is under Other, and what you snoozed
waits under Later until its time. On the Inbox page, Catch up one at a time
deals every unread entry as a card in a stack: swipe right for done, left to
snooze till tomorrow, up or tap to open it, or use the buttons or keys, and
Undo puts the last card back. A mention, a comment on your issue, a reply in a
space or a message to you has Reply (or R): the answer is posted where it was
said, and the entry is marked read.

**Documents that merge.** Two people can type in the same paragraph. Yjs CRDTs
over a WebSocket gateway, so edits converge without a lock and without losing a
keystroke.
A thread of comments sits at the foot of each document, and Follow tells you of
each new one; whoever starts a document or comments on it follows already.
A policy or a handbook can carry review dates: how often it is read again
(every 3, 6, 12 or 24 months), who last reviewed it and when, and when the next
review is due. Marking it reviewed starts the next cycle and goes in the audit
log; it changes neither the words nor when the document last changed.
When a review is due within two weeks, Your day lists the document for whoever
started it, last reviewed it or holds the seat that owns it. In an organization,
the Yearly dates page lists every document on a review cycle under the dates,
the one due first at the top, with the seat that owns it and its next and last
review.
Whoever may edit a published document can ask people to read and confirm it:
everyone in the workspace who can open it, or chosen people, guests among them,
with a due day if wanted. Each person asked sees who asked and an I have read
this button, and Your day lists it under To confirm. Whoever manages it sees
7 of 12 confirmed and who has and has not, reminds those who have not (once a
day), closes the round or downloads it as CSV. A round is tied to the text as it
read when asked by a sha256 of its words, and each confirmation records the
hash of the text it was for; when the words change, the page says so and Ask
again opens a new round, so nobody's confirmation carries to a text they did
not read. It records who confirmed and when; it is not a signature. The rounds
are in the workspace export, and each person's own account copy holds what
they were asked to confirm and whether they did.

![Two people editing one document](../imgs/08-document-collab.webp)

**Issues on a board.** Projects, statuses, priorities, assignees, comments with
`@mentions`, and a full audit trail. An issue can wait on others: its card says
Blocked and what it waits on, a card others wait on says Holds up 2, and the
board can be filtered to blocked work or ordered by what frees the most. The
issue page names where a chain of waiting starts and any blocker due after the
issue, and whoever has the issue hears when it becomes blocked and when it is
free to start. Under its status, the issue page says how long it has been there
and opens to the time spent in each status all told, read from the moves the
audit trail keeps.
An issue is added from the field at the top of a board, or, on a board ordered
by hand, right where it goes: point at the gap between two cards (or Tab to it
from a card) and press the + there. It takes that column's status and the place
a card dropped in that gap would take, works offline like the field at the top,
and shows in the same place for everyone.
Anyone can watch a board to hear of each issue that arrives on it, filed
straight onto it or accepted from its triage.

![The issue board](../frontend/public/shots/board.webp)

**Milestones on a board.** A board can name the points its work is heading
for, such as Beta or Launch, each with a day it is aimed at if wanted. An
issue goes under one of its own board's milestones from the Milestone row on
its page, and its card names it. Above the board, one quiet line shows the
next milestone not yet reached: a thin bar and, in words, how many of its
issues are done out of all (cancelled ones left out, as a cycle counts them)
and whether it is on its way, reached, or overdue with work still open.
Opened, the line lists every milestone to add, rename, move to another day,
put in order with up and down, show only its issues, or delete. Members
plan them and guests read them; deleting one, for whoever may manage the
board, leaves its issues on the board in no milestone. Each change is in the
audit trail and reaches everyone with the board open at once.

**Meetings.** Schedule, invite, answer. Edit on a meeting's card, for its
organiser, an owner or an admin while it is neither cancelled nor over,
changes its title, start, length or join link; only what changed is sent,
and a new start or length tells its invitees, never whoever changed it.
Moving the time clears everyone else's yes, because a yes was for a time.
Next up in the top bar names the meeting
under way or starting within the hour, with Join near its time, and the
home's Your day plans the rest of the day around your meetings.
About ten minutes before a meeting starts, and before each week of a
repeating one, everyone in it who has not said no gets a heads-up in their
inbox, such as "Design review starts in 10 minutes", with Join when the
meeting has a link. It sits at the top of Priority until the meeting ends.
The worker looks each minute and reads the meeting afresh each time, so one
called off or moved is never announced at its old time, nobody who has left
the meeting or the workspace hears, and after a stop it says nothing of a
meeting already under way. It is never emailed, a day you marked as away
gets none, paused pushes leave it waiting in the inbox, and Meetings
starting can be turned off on the account page.
In organization mode, a meeting may belong to one of the workspace’s
committees: Schedule a meeting offers a Committee choice (None unless
chosen) where there are committees, and whoever may manage the meeting
(its organiser, an owner or an admin) changes it on the meeting’s card,
where a new choice waits for Save. Only members and up choose one, and
only while organization mode is on; anyone who may edit the meeting can
clear it. Guests and agents never see which committee a meeting is for,
on the card, in the filter or in the pack, as the register itself is kept
from them. The card names the committee in a quiet line, a Committee filter above the
list shows one committee’s meetings, the meeting pack names it under the
title, and drafted minutes name it under their heading. Only a committee
of the same workspace can be chosen: the API refuses any other, and the
database refuses one too. A committee taken off the register leaves its
meetings as they were, without the link. The workspace export carries
each meeting’s committeeId.

**Find a time.** When nobody knows yet which time suits everyone, Find a
time beside Schedule a meeting offers two to twelve candidate times, each
still to come, to the people you ask. They see the poll above the meetings
and say Yes, If need be or No to each time; everyone asked sees the counts
and how many have answered, never who said what, and only people still in
the workspace count. The time with the most yes, then the most if need be,
is marked as the best so far. Its maker or an admin picks Schedule at this
time, and the meeting is made as one scheduled by hand, with the poll's
note as its agenda and the people asked invited; the poll closes. The
people asked are told when a poll asks them and when its meeting is set.
Closed polls stay listed for two weeks.

**Meeting papers.** A meeting can carry its papers, the documents to read
before it, in order. Its organiser or an admin adds up to 20 of the
workspace's published documents by title, orders and removes them, and
saves them at once; Add the agenda's papers puts in, with one press and in
agenda order, the documents the agenda's items rest on that are not papers
yet. Everyone who reads the meeting sees the papers whose
documents they may open, each a link with Mark as read, and how many of the
people asked have read it; only people still in the workspace count, and
who read what is never listed. A read is for the words as they were: once
a paper's words change, whoever marked it read sees Changed since you read
it, the button shows it as not read, their read leaves the count and the
paper is back on Your day's papers to read, named there as changed since they read it, until they mark it again. A paper on a private board shows only to its
people, and an editor who cannot see it does not remove it by saving. Taking
a paper off clears its reads. The workspace export keeps the papers with
their counts. Print the papers opens the meeting's pack: its time,
agenda and list of papers, then each paper in full on a sheet of its own, to
print or save as a PDF. In browsers that print page margin boxes, such as
Chrome and Edge, each printed sheet has a small line in its bottom margin
naming who it was printed for and the day, such as Printed for Ana Lopez on
Fri, Jan 1. Please do not pass it on. In the margin it never covers a line
of a paper. The name is yours, or your @username if you have set none; the
line is not shown on screen, and no other page prints it. Your day lists the meetings in the next week, in every
workspace, that you are asked to and have not declined, with the papers you
may open and have not marked as read; marking the last one read takes the
meeting off. Until the meeting starts (for a weekly meeting, its last
week), its organiser or an admin, as a
person and never an agent, can Send the papers: everyone asked who has not
declined and is still in the workspace hears that they are ready, in the
inbox and, as their settings for meetings say, by email, with how many of
them they may open; someone who may open none is not told, and if that
leaves nobody, nothing is sent and the wait does not start. The panel then
shows when they were sent, and Send them again waits a day from then. A
meeting called off cannot have them sent. Sending keeps each paper's words
as sent. If a paper's words change after that, whoever may send the papers
(and nobody else) sees Changed since sent on it, with Tell people it
changed: after a confirm, everyone asked who has not declined, is still in
the workspace and may open that paper hears, in the inbox and by email as
their settings say, that the paper changed, with the meeting and the
paper's title; nobody who cannot open the paper is told or learns its
title. Each version of the words is told once, then the mark clears until
the words change again. A paper added after sending has no mark. If
nobody could be told, nothing is kept and the mark stays. It is refused
before the papers are sent, and once the meeting is called off or has
started. The audit trail records it with the meeting and how many were
told, never the paper's title or words. The sending is on the audit
trail with how many were told, and the export keeps papersSentAt with the
meeting. Whoever may send a meeting's papers, as a person, finds it on
their Your day from a week before it starts while its papers have not
been sent, if it has a paper on it or an agenda item still waiting for
its paper: Send the papers for Board meeting, with its day, its
workspace and a line such as 3 papers, 1 still due, or 2 late in a
warning tone once the papers deadline has passed, or 3 papers ready to
send when nothing waits. The row opens the meeting's papers. While
sending would tell nobody (nobody else is asked, or everyone asked has
declined, left or may open none of its papers), the line says Nobody else
is asked who would get them yet instead, whatever waits, and the row
opens the meeting, where people are asked, not its papers. It counts
only the papers they may open and names no paper or item, so a closed
session item is counted for those who read it in full and its title never
shown. Sending the papers, or the meeting being called off or starting,
takes it off. Once they are sent, the same person finds the meeting there
again while a paper they may open has changed since: 2 papers changed
since you sent the papers for Board meeting, with its day and workspace,
opening the meeting's papers, where Tell people it changed is. Telling
people of each, or sending the papers again, takes it off. It counts and
never names the papers, and to keep Your day quick it checks only the ten
soonest such meetings with a sent paper they may open.

**Notes on papers.** Each paper on a meeting has My notes, on the meeting
card and under the paper in its pack: plain words of your own, up to 4,000
characters, kept with Save, and a filled mark on the paper once you have
some. Until you share them, only you can see them in Robis: no other member,
admin or owner reads them through the app. Tick Share with the others
reading this paper and Save, and the note shows under Shared notes, with
your name and when you last changed it, to everyone else who may open that
paper, guests included; agents never read it, and people who cannot open
the document never see it. Unticking Share makes the note yours alone again
at once. A shared note stops showing once its writer can no longer open the
paper or has left the workspace, and your own note is never repeated in
your Shared notes. Each paper lists at most 50 shared notes, newest first.
Shared or not, notes are left out of the workspace export, the audit trail
and the realtime events (not even that a note was written or shared is
recorded), so others see a shared note when they next open the papers.
Anyone who may open the paper keeps notes on it, guests included; agents do
not. Notes on a paper whose document you can no longer open are hidden
there but stay in your account copy, which also says which ones you
shared. Taking the paper off the meeting, or its document or meeting going,
clears the notes on it; leaving or being removed from the workspace clears
yours there, and deleting your account clears them all. The pack prints
without notes, yours or shared.

**Meeting agendas.** A meeting's agenda lists its items in order, for every
meeting; the agenda text written with the meeting stays as its summary.
Its organiser or an admin adds up to 30 items, each with a title, a
purpose (For decision, For discussion or For information), the minutes it
should take, who presents it and a document it rests on, the meeting's
papers offered first, and notes; moves them up or down; and saves them at
once. Agents may not. Everyone who reads the meeting sees each item with
the time it starts, counted on from the meeting's start by the minutes of
the items before it, and a line such as Runs 75 of 60 minutes, in a
warning tone when the items run over. A presenter must be in the
workspace. An item's document shows only to people who may open it, and
an editor who cannot see it keeps it by saving. The meeting's pack shows
the agenda as a numbered list with times, purposes, presenters and the
paper each item rests on, below the summary. The workspace export keeps
every item. Minutes drafted for the meeting follow its agenda: the agenda
text, then each item numbered with its purpose, minutes and presenter,
never its document, which may be one not everyone may open. While the list
is empty, Copy the last agenda fills it with the items of the latest
earlier meeting in the workspace that has any, one of the same title first,
and says which meeting and day they came from. Documents stay behind, as
each meeting has its own papers, and so does a presenter who has left the
workspace; nothing is saved until Save. In the meeting, the organiser or an
admin runs the agenda from its panel: Start the agenda starts the first
item, Next item ends the one running and starts the next not yet run, and
Finish ends it; Start again, after a check, clears every item's times.
Everyone reading the agenda sees the item running highlighted, as Now 12 of
20 minutes or, in a warning tone, Now 4 minutes over; finished items muted
with what they took; and a line such as Running 6 minutes behind, Running 3
minutes ahead or On time, counted from the running item's planned start, or
Finished 5 minutes late once it stops. The times come from the database's
clock, one item runs at a time, and every open page follows each step at
once. The clock on the page reads the time every 30 seconds, only while an
item runs and the tab is in view. Editing the agenda keeps the times of the
items kept, and drafted minutes add what each item run took, such as took
24 minutes. A cancelled meeting's agenda cannot be run. An item may be a
consent item, ticked in Edit agenda: routine business such as last
minutes, reports for information or routine appointments, adopted with
the others in one vote unless someone asks to discuss it. The agenda
groups those first under Consent agenda, with how many there are, and any
member who takes part in motions (never a guest or an agent) may press Ask
to discuss on one; it then reads Taken out for discussion by its name and
joins the ordinary list, and the trail records who took which out. Saving
the agenda keeps a take-out while the item stays a consent item;
unticking it clears the take-out. In organization mode a holder of a
voting seat presses Move the consent agenda, which moves one motion whose
words Robis writes in the mover's language, such as That the consent
agenda be adopted: 1. Minutes of December; 2. Appoint the auditor, listing
the consent items not taken out, in order, and opens Motions. From then on
no item comes out, and the agenda says the consent agenda was moved, with
the motion's state; a motion that fails or is withdrawn lets items come
out again and another be moved. The meeting's pack lists the consent items
under their own heading, the drafted minutes mark each one, and one taken
out, and the export keeps both. In organization mode an item may instead
be a closed session item (also called in camera or executive session),
for matters such as personnel, legal advice or negotiations: whoever
edits the agenda ticks Closed session, and the item leaves the consent
agenda, as it cannot be on both. Members, admins and owners see its title,
notes, presenter and document, with a lock and Closed session beside it.
A guest or an agent reading the meeting gets the item with none of those,
and sees Closed session item in its place, with its purpose, minutes and
start time, in the agenda, the pack and while the agenda runs. A guest
never sets or copies an agenda. A linked document keeps its own
visibility, so a paper for a closed item belongs on a private board. Search
does not index agenda items, and interest hints only ever reach members.
Drafted minutes never name a closed item: a Closed session part after
the agenda says only how many there were, such as 2 items were discussed
in closed session, so approved minutes on the public record carry none of
their words either. Copy the last agenda keeps the flag while organization mode
is on; an item already closed stays closed if the mode is turned off,
but no new item can be marked closed then. The workspace export, which
only owners and admins take, keeps closed items whole. Above the items, Actions from the last
meeting lists the follow-ups in the notes of the meeting before (found as
Copy the last agenda finds it, among meetings whose notes hold any), with
how many are open and done; each reads Open, Done or Cancelled as its
issue stands today, with the issue's key, whose it is and whether it was
done since, and one on a private board the reader is not on reads only as
Private. The pack prints the same list. Whoever sets the agenda may also
set Papers due, a day on or before the meeting's day (for a weekly
meeting, its last week's), read in the meeting's own time zone; No
deadline clears it, and the trail records each change. An item waits for
its paper while it has a presenter and no linked document and the meeting
is neither called off nor started. The agenda card and the pack then mark
it Paper due Fri 8 Jan, and Paper late in a warning tone from the day
after the deadline; an item with its document shows nothing new, and a
closed session item shows the mark only to those who read it in full.
The line Papers due Fri 8 Jan sits under the items. From a week before
the deadline, each presenter's Your day lists their own items still
waiting, such as Add your paper for Budget, with the meeting and the day,
and opens the meeting's agenda at that item's document search; linking
the document takes it off. A presenter does not wait for the organiser:
under each item they bring, the agenda card offers Add your paper, or
Change paper and Take it off once one is linked, with the same search the
agenda editor uses and the meeting's papers first. Only a published
document of the workspace they can open is offered and accepted, and one
linked that they cannot open stays unless they name another. The
organiser or an admin may do the same on any item, never an agent, and a
guest only on an open item they present. Nobody may once the meeting is
called off or has started (for a weekly meeting, its last week). The
item's document is its own link: the meeting's papers list stays as the
organiser set it. When someone other than the organiser adds a paper, the
organiser gets one meeting notice, Ana added a paper for Board meeting:
Budget, once for the item and by their meeting notice settings; for
a closed item it names only the meeting. The trail records each link and
removal with the meeting and the item, never the document, and never a
closed item's title. The
day before the deadline, in the meeting's time zone, each presenter whose
item still waits gets one meeting notice, Your paper for Board meeting is
due tomorrow: Budget, in the inbox and by email as their meeting notice
settings say. It goes once for each item and deadline, never to someone
who has left the workspace, and never names a closed item to a presenter
who may not read it; for a closed item it names only the meeting, so its
title stays out of the inbox and email. A meeting moved earlier than its
deadline marks, lists and reminds nothing until the deadline is set again.
The workspace export keeps the deadline as each
meeting's papersDueOn.

![The meetings panel](../imgs/28-meetings.webp)

**Risks.** Risks, beside Decisions, is the workspace's risk register: what
could go wrong, how likely it is and how much it would hurt (each 1 to 5),
who owns it, what is being done about it, a status (Open, Mitigating,
Accepted or Closed) and a day to look at it again. Each is keyed RISK-1,
RISK-2 in its workspace and scored likelihood times impact, low up to 4,
medium up to 9 and high from 10; the list puts the highest score first, then
the soonest review. A 5 by 5 heat map counts the risks not closed by
likelihood and impact; it is a table, numbers in every cell, and pressing a
count narrows the list to that cell. Members, admins and owners add and
change risks; guests and agents only read them. An owner must be a person
in the workspace and is told when someone else names them; Your day lists
the risks you own whose review day has come. The list downloads as CSV, the
register is in the workspace export, each change is in the audit trail, and
when an account is deleted its risks stay with no owner. A risk's page lists
the issues that reduce it, from any board, each with its key, title, whether
it is open, done or cancelled, and who has it: Link an issue finds one by key
or words, Make an issue opens quick capture with "Reduce RISK-3:" and the
risk's title, linked as it is filed, and Unlink takes one off, at most 50 to
a risk. An issue keeps its board's access, so one on a private board you are
not on shows only as an issue you cannot open; an issue's own page says
which risks it reduces. An issue deleted to the Trash takes its links with
it and brings them back if restored, unless its risk has filled up meanwhile.

**Surveys.** Surveys, beside Decisions and Risks, asks the team questions:
1 to 20 of them, each a statement to rate from 1 to 5 or a question to
answer in words. An owner or admin opens one with a title, an introduction,
who is asked (every member, whoever holds a voting seat today, or chosen
members; never guests or agents) and the last day to answer, or starts from
Board self-evaluation, 8 statements and 2 written questions, or Meeting
review, 4 statements and 1 written question, in English or Spanish. On a
meeting that has started or ended, Ask how it went opens the same form for
owners and admins as a review of that meeting (for a weekly meeting, its
latest week begun): titled for it, introduced with its day, asking those invited who are members, admins or owners now
(every member when none are) and closing a week on, all of it theirs to
change before it opens. Who is asked is fixed when it opens; each is told in the inbox and
by email, and Your day lists Answer the survey until they do. Each person
answers once. Robis keeps the day they answered, so it knows who has not,
and writes the answers to a separate table with no name, user id or time,
in a random order and outside the audit trail; a key across question and
kind means a rating can only answer a rating question. Owners and admins see
who has not answered, remind them at most once a day, and may close it
early; otherwise it closes the day after its last day, the next time anyone
reads it. A workspace keeps at most 10 open at once. Results are totals and averages, with written answers in a new
order on every read, and say only how many answered until 3 have; a question
fewer than 3 answered shows only its count. Results wait until the survey
has closed, so totals never move as people answer; then owners, admins and
the people asked read them, and the totals download as CSV. While it is
open, owners and admins see only how many have answered. The workspace
export holds each survey's questions and counts, and a closed survey's
results, never who answered what. In a small group totals can still hint
at an answer, which the form and the privacy page say, so Robis does not
call the answers anonymous. The answers and the day someone answered are
written in one transaction, and database backups and server logs may keep
technical traces, so someone with direct access to the database could still
work out who answered what; Robis itself never does.

**Skills matrix.** In organization mode, Skills sits beside Seats and the
register of interests: the skills a board needs, and how each member rates
themselves on them, so a gap shows before the one person who covers it
steps down. Owners and admins keep the list, up to 30 skills, each a name
and an optional short description, one name once whatever its case; while
it is empty, Start from the board template adds eight (Finance and audit,
Legal and governance, Risk, Strategy, Technology and data, People and
culture, Fundraising or commercial, Sector knowledge) in English or
Spanish. Each member rates only themselves, None, Some or Strong, and may
change or clear a rating at any time; no route takes whose rating it is,
so an owner or admin rates nobody else either. Every member reads the
whole matrix, guests and agents do not. The page lists each skill's cover,
"2 strong, 1 some", with a Thin cover mark where no voting seat holder
today rates themselves Strong (or no member, when nobody holds a voting
seat), then the matrix itself, people by skills, filtered to voting seat
holders or everyone; on a phone the table scrolls sideways with names
kept in view. Someone who leaves, is removed or is made a guest drops out
of it and their ratings are deleted, so none wait to show again if they rejoin. Owners and
admins may rename a skill, which keeps its ratings, or take it off the
list, which deletes them. The trail names the
skill, never a rating. The workspace export holds the list and the ratings
of members today by person, your account copy holds your own ratings, and
deleting an account removes them.

**Committees.** In organization mode, Committees sits beside Skills and
Delegations: a register of the board’s committees, such as Audit,
Remuneration and Nominations. Owners and admins add a committee (a name,
one name once whatever its case, and an optional purpose), choose its
chair and up to 30 members from the people on the roster, link its terms
of reference to a published document of the workspace, and set a day to
review them; they may change it, set its members again, or remove it, its
membership with it. The register holds at most 40 committees, in the order
they were added. Every member reads it; guests and agents do not. Each
card shows the chair, the members by name, the terms of reference and
their review day, with a Your committee mark on the ones you sit on, and a
Review due mark once the review day has come. Each card also shows the
committee’s next meeting, by title and day and linked to it on Meetings,
and how many of its meetings have been held (begun and not called off, a
weekly one counted once), read as the meetings themselves are read. The
terms of reference link
shows only to readers who may open that document: someone not on the
private board it sits on sees Not linked. Someone who leaves, is removed or
is made a guest is taken off every committee there and cleared as chair, in the same
transaction, so nothing of theirs waits to show again if they rejoin;
deleting an account does the same everywhere. The trail names the
committee, never who sits on it. The workspace export holds the
committees and their members today by person, and your account copy lists
the committees you sit on and whether you chair them.

**Delegations.** In organization mode, Delegations sits beside Seats and
Skills: a register of delegated authority, saying who may decide or
approve what, up to what limit, and on whose authority. Owners and admins
add a delegation (what is delegated, an optional limit in words such as
"up to £5,000 a payment", never a sum the app reads), made to a seat or to
a named member; whether it may be passed on; its source, a decision in the
record that every member may read, words such as "Board meeting 12 March",
or both; a start day, an optional end day and a review day. Made to a
seat, it follows whoever holds the seat on the day, read from the seat’s
terms, so a new holder takes it on with no change to it; the register says
who holds it today, or that the seat is vacant. Every member reads the
register, grouped In force today, Not yet started and Ended; guests and
agents do not. Ending one keeps it, marked ended on the day, and an ended
one is kept as it was; the register holds at most 200 not yet ended, so
ending one frees its place. The person named, or the seat’s holder today, is told in the
inbox and by email, never the one who made it, and again only when it is
made to someone new. Your day lists to owners and admins the delegations
whose review day has come and that have not ended, and a seat holder’s
welcome brief lists the authority delegated to their seat. A delegation to
someone who leaves or is removed is left as it is, a governance record,
and reads as made to someone who has left; nothing is deleted when someone
leaves, so leaving takes no lock on the register. Deleting an account
empties the person from their delegations, which then read the same way.
The trail names what is delegated, never its limit or source. The
workspace export holds the whole register, and your account copy lists the
delegations made to you by name.

**Search across everything.** Issues, documents, comments, chat messages,
Spaces threads and replies, and meetings, through Postgres full-text
search.

![Search](../imgs/18-search.webp)

**An audit trail you can check.** Every change is written in the same
transaction as the change itself, so a rolled-back edit leaves no event. Each
workspace's events are numbered 1, 2, 3 and chained: every event stores a
hash of itself and of the one before, signed with a key the database never
holds. The app connects as a database role that can add audit events but
never change or remove them. Admins open **Security** from
the Activity tab to see who did what, filter it, check the chain, and export
it as JSON lines. Edit a row behind the app's back and the check names the
event and says how it was changed. Reading, exporting and checking the
trail are recorded in it too, and checks start where the last one ended,
from a checkpoint stored with a signature, so they stay quick as the trail
grows; a full check walks every event again.

What it does not catch on its own: someone with database access who rewrites
every event from the edit onwards, or drops the newest ones. That is what an
outside copy is for: the head hash shown in the security view, or the SIEM
stream described in [GETTING_STARTED.md](GETTING_STARTED.md).

**The look.** Nine themes, chosen per workspace; a new workspace starts on
Midnight, near-black with a lime accent, and the public pages wear Paper,
black on a soft grey-white. Boards, spaces, people and the home's cards
each wear one of six tints from a colour family, chosen from their id so a
thing has the same colour everywhere. The rules are in
[DESIGN.md](DESIGN.md).

---

## Organization mode

For an association, a nonprofit or a board of directors: a group whose
officers change and must not lose what it knows. One setting, **This
is a member organization**, under Workspace settings, Features. Admins
and owners turn it on or off; agents never do. It is off for every
workspace until someone turns it on, and every change is an audit event
(`workspace.organization_mode`).

**What it turns on, together:**

- **Seats with terms** (President, Treasurer and so on), each held by one
  person at a time for a term, each with a binder: a document of how to do
  the job, owned by the seat. Issues, decisions and documents can belong to
  a seat, and pass to whoever holds it next.
- **Term limits**: a seat can have a most years in a row, from 1 to 20,
  set by an owner or admin in the seat's form. Robis counts a person's
  back-to-back terms on that seat as one run (a term that starts the day
  after the last one ends carries it on; a gap of a single day starts it
  again) and shows the day the run reaches the limit beside the holder, and
  in a warning tone when a term runs past it. Adding a term that would
  carry someone past the limit is refused with the reason, and the form
  offers Add it anyway: Robis records the limit and any exception in the
  trail, and whether an exception is allowed is for the body's own rules.
- **Handovers**: when a term ends, an overlap between the outgoing and
  incoming holders, a checklist, a letter to the next holder, and a Stop,
  Start, Continue retro for the board.
- **Motions and votes** in meetings: move, second, amend and vote by
  voice, show of hands, roll call or secret ballot, with quorum counted
  from who is marked present. An adopted motion becomes a decision. A
  meeting's consent agenda is adopted by one motion, moved from the agenda
  with words Robis writes; it is seconded and voted on like any other, and
  never amended: an item to change is taken out for discussion first.
- **Declaring an interest**: a holder of a voting seat with a stake in a
  motion (a conflict of interest) declares it while the motion is open and
  before voting, with a short note if they wish. The declaration is kept
  for good, everyone who reads the meeting sees it, and that seat does not
  vote on the motion. A chair's count by voice or hands may hold no more
  votes than the seats present that did not declare; quorum still counts
  them. The minutes name the seats that declared and did not vote.
- **Proxies**: off until an owner or admin turns on Allow proxies in the
  organization settings. Then the holder of a voting seat on a meeting’s
  day may appoint one proxy for that seat at that meeting: another person
  who holds a voting seat that day (never themselves, a guest or an
  agent), with instructions if they wish. The holder changes or revokes
  it until the seat has voted on any of the meeting’s motions. A proxy is
  used only while the seat’s holder is not present: a holder who is
  present votes themselves. In a roll call or secret ballot the proxy
  casts the seat’s vote as its own separate vote, and a secret ballot
  still records only that the seat voted, never how. By voice or show of
  hands the chair’s count may hold one vote for each voting seat present
  and each voting by proxy, less the seats that declared an interest.
  Quorum counts only people present: a seat voting by proxy never adds to
  it. A seat that declared an interest on a motion does not vote on it,
  by proxy or otherwise; a proxy’s own declared interest belongs to their
  own seat and does not stop them casting the other seat’s vote. Everyone
  who reads the meeting sees which seat votes by proxy and through whom;
  the instructions are read only by the holder, the proxy and owners and
  admins, and stay out of the minutes, the trail and the workspace
  export. The minutes list each seat that voted by proxy, such as
  "Treasurer, by proxy (Jane Doe)". Leaving the workspace, being made a
  guest or losing the voting seat ends the proxies a person gave or holds
  for meetings not yet started; deleting an account removes them all.
  Turning Allow proxies off stops new appointments and proxy votes and
  takes back no vote already cast. Robis records who voted for whom; the
  body’s own rules decide whether a proxy vote stands.
- **Quorum at risk**: before a meeting starts, Robis reads the answers
  so far from the holders of voting seats on the meeting’s day, counted
  per seat as quorum is. Only a yes counts as expected; maybe, no answer
  and not asked are uncertain, and a vacant seat is never a yes. When
  fewer seats said yes than quorum needs, the meeting’s card says so in
  the week before it starts (earlier, few have answered yet) in
  counts, such as "Quorum at risk: 2 of 5 voting seats said yes, 3
  needed. 3 have not answered.", and the organiser, owners and admins see
  it on Your day the day before and on the day, on the meeting’s clock.
  No email or push is sent. It is a heads-up from the answers, not a
  forecast: quorum is still counted at the meeting from who is present,
  and a proxy never adds to it.
- **Notice of meetings**: off until an owner or admin fills in Days of
  notice for meetings in the organization settings, a whole number from 1
  to 60, to say what the body’s rules ask. Robis remembers when notice of
  each meeting was given: when it was made, and again whenever its start
  moves. Days given are the whole days from then to the first start,
  counted down on the clock in the meeting’s time zone, so six days and
  23 hours is six days, a week across a change of the clocks is still
  seven, and exactly the days asked is enough. Every meeting, past ones
  included, is read against the days asked as they stand now. A meeting called with fewer shows a quiet Short notice
  (3 of 7 days) on its card and in its pack, to everyone who reads it; the
  form that makes a meeting says so under the start as the start changes,
  and saves all the same. Drafted minutes add "Called at short notice: 3
  days given, 7 asked." after the quorum line. Meetings made before this
  setting existed count notice from when they were made. Robis records
  and warns, and never stops a meeting; the body’s own rules decide what
  short notice means and whether a meeting so called stands. Every change
  of the setting is an audit event, and it leaves with the workspace
  export.
- **The register of interests**: beside the seats, each member keeps a
  standing list of what could bear on the group's decisions: jobs,
  directorships, shareholdings, gifts and hospitality, close relationships
  and anything else, each with a short description and, if wanted, the day
  it began. Only the person themselves adds, changes or removes their
  entries, an owner or admin included; every member reads the whole
  register, guests and agents do not. A Confirm button records when each
  person last said their register was complete and up to date, and the page
  says when an entry changed after that. A person is due to confirm again
  when they never have, when their last confirmation is 365 days old or
  more, or when an entry of theirs changed after it: Your day then lists
  each such workspace with a link to its register and a plain line, such
  as last confirmed 14 months ago, and confirming takes it off. Owners and
  admins see a quiet line saying how many members have not confirmed in
  the last year or since an entry changed, and a Due to confirm mark on
  each person listed; everyone else sees only their own mark. Only members
  and up are counted, never a guest, an agent or someone who left, and
  only while organization mode is on. No notice or email is sent. The
  trail names the kind of entry, never the description. An entry may also
  carry a name to watch for, such as a company or a person, of 2 to 80
  characters. Where a motion, an agenda item's title or notes, or the title
  of a meeting paper the person may open mentions that name as a whole
  phrase (whatever its case, accents or spacing), Robis tells that person
  and nobody else: a quiet line on the motion, with Declare it while their
  voting seat may still declare, and a From your register note in the
  meeting pack that is never printed. Nobody else sees the name in the app,
  an owner or admin included; guests, observers and agents get no hints,
  and a hint blocks nothing. The register leaves with a workspace export
  without the names to watch for, which leave only with each person's own
  account copy, and it goes with a deleted account. It is the
  group's own record, not a filing with anyone else.
- **Written resolutions**: deciding a matter without meeting. A holder of a
  voting seat, an owner or an admin proposes one, with a note if wanted, a
  closing time an hour to 30 days ahead, and the rule it passes by:
  unanimous (every voting seat agrees) or majority (more than half of all
  the voting seats agree, counted of every seat, not only those who
  answer). The voting seats held at that moment are fixed on it, and
  whoever holds each seat today answers for it: Agree, Disagree or
  Abstain, changed at will while it is open, or an interest declared
  instead, kept for good while they hold the seat (an interest is the
  person's own, so a new holder answers afresh). Under unanimous an abstention fails it, as it is
  not agreement, and a seat that declared is left out of "every", as a
  motion's count leaves it out; under majority a declared seat still
  counts among the seats and cannot agree. It closes as soon as the
  outcome is settled either way, or at its closing time, when it lapses
  (settled the next time anyone reads or answers it). The proposer or an
  admin may withdraw it while it is open. Passed, it becomes a decided
  decision with the resolution as its source; however it ends, it is kept,
  read only. Every member reads each seat's answer and who gave it, as a
  roll call is read, and the holders are told when one opens and how it
  ended. A day before one closes, each holder whose seat has neither
  answered nor declared is reminded once, unless it opened a day or less
  before closing (`backend/worker/src/resolution-closing.ts`). Your day
  lists the ones waiting on your seat. Robis records the
  answers and the count; whether that is a valid written consent for your
  body is for its own rules to say.
- **Minutes**, drafted from the meeting and approved by a motion at the
  next one; after that they change only by a correcting motion. The draft
  lists the agenda items in order, with purpose, minutes and presenter,
  each consent item marked as on the consent agenda and, if so, taken out
  for discussion, and never a linked document's title; closed session
  items are only counted, in a Closed session part, never named. Under attendance it
  lists, after who was present, the apologies (members who said before the
  meeting began that they would not come, and did not) and the absent
  (holders of a voting seat on the meeting's day who neither came nor sent
  apologies), by name alone; with no voting seats nobody is listed absent.
  It ends with the written resolutions
  that passed, failed or lapsed since the last meeting that was not called
  off, each with its count and how many declared an interest, never who or
  the resolution's note.
- **The organization calendar**: yearly dates, such as the annual general
  meeting or next year's budget, that land on the Your day of whoever holds the
  seat on the date. By the same rule they reach each person's calendar
  feed, if they have one: this year's day and next year's, all day, titled
  with the date's name and the seat it is for, never who holds it. An
  everyone's date reaches every member's feed, guests included.

Without it none of these are there: the Seats page is not listed, the
meeting card has no Motions or Minutes, there are no reimbursements, and
their routes answer not found, as they do for someone outside the
workspace. Turning it on also turns the Social extras pack off, unless an
owner already chose.

**Two templates.** With the mode on, an admin may start from one:

- **Association** (stored as `club`): President, Treasurer, Secretary and
  Events lead, each with a vote.
- **Board of directors** (stored as `student_government`): President, Vice
  president, Treasurer and Secretary, and Director 1 to 3 as the voting seats, with a majority of
  voting seats for quorum (set only where no quorum was set before).

Both add five yearly dates: the annual return, the annual general
meeting, next year's budget, elections and the induction of new officers,
each on a seat or on everyone, and each a starting point to move to the
organization's own day. Names are in the language of whoever applies
it (English or Spanish). A template runs in one transaction, adds only
what is missing (seats and dates in use, matched by name in any case), and
records one `workspace.organization_template` event beside each seat's and
date's own; used again, it adds nothing and records nothing.

**Chosen at the start.** New workspace, on the home and in the first run,
asks what kind it is: a team (the default, as before) or a member
organization starting from Association, Board of directors or no template. An
organization is made with the mode on and its template applied in the
same transaction as the workspace, audited as the setting is; if any
step fails, no workspace is made.

**A public record, if the owner wants one.** An owner may put the
organization's adopted motions, approved minutes and decided decisions on
a page anyone with its address can read, each with Verify. It is off until
the owner turns it on, after seeing how many of each would be public at
once. While it is on, a meeting's organiser (or an admin) may publish that
meeting's notice there, so the people the organization represents can come
or comment: its title, when it starts in its own time zone, "online" if it
has a join link (never the link itself) and the agenda as written, line
breaks kept and shown as plain text. A notice stays until the meeting
ends; a cancelled one shows as cancelled until it would have started. It
can be taken down at any time, and publishing or taking it down is in the
audit trail (`meeting.notice_published`, `meeting.notice_withdrawn`).
Changing a published meeting's title or agenda takes its notice down, so
new words go public only when someone publishes them again; moving it to
a new time keeps it up, at the new time, since that is what its readers
most need. Turning the record off takes every notice down, and turning it
on again publishes none until organisers do.
Nothing else of any meeting is there: not who is invited, not its notes,
and nothing of a meeting nobody published.

**Reimbursements.** A member who bought something for the group files a
request under Seats, Reimbursements: what it was for, the amount and its
currency (one of a short list, kept as a whole number of cents, never
converted), the day it was spent, and at least one receipt (no receipt,
no request). Receipts are images or PDFs stored exactly as an issue's
attachments are: the same size limit, rewritten without their metadata,
counted in the workspace's storage. Submitted, it goes through the
workspace's approving seats in order, by default the Treasurer and then
the President where those seats exist; an admin can set another order of
up to five seats, and the currency requests start in. Each step is
approved or sent back with a reason by whoever holds that seat today, so
a new officer takes over the queue the day their term starts, and the
former holder can no longer decide. Two rules keep it honest, the same
for every step: nobody decides their own request, and nobody approves
one twice (one person holding two seats approves once). Where the
holder may not, or nobody holds the seat, the step goes to an owner or
admin who may. The last approval marks it approved; then the first seat
of the chain (the Treasurer by default) records it paid with the day. No
money moves through Robis, and the page says so. Sent back, it returns
to the requester to change and submit again, from the first seat; they
can withdraw it any time before it is approved. An approver approves the
amount they saw: if it changed since, the approval is refused.

The requester sees where it is at every step ("With the Treasurer since
Tuesday"). Whoever a step waits on is told; the requester is told when
it is approved, sent back (with the reason) or paid, by the
`reimbursement` notification kind, which each person can turn off like
any other. A request is read by its requester, by whoever holds a seat
in its chain or decided a step of it, and by owners and admins; a draft
by its requester alone; nobody else, and never by a guest or an agent,
who take no part. It is not in the activity feed, on the public record
or in the yearbook. The treasurer's view lists every request the reader
may read, filtered by status and the day spent, and downloads the
approved and paid ones as CSV (amount, currency, purpose, day, status,
requester, and each approving seat with who held it), with any cell a
spreadsheet would read as a formula kept as text. Every step is an
audit event (`reimbursement.*`) without a receipt's contents; what a
request was for is kept as a personal field of its requester, outside
the hashed payload, so the erasure that follows a deleted account clears
it. A deleted account's requests go with it, receipts and the notices
that named them too, unless the group already approved or paid them:
those stay for the group's accounts, from "Deleted user". Receipts are
added and taken off with the request row locked, so a submit or an
approval in between is never undone by a late receipt.

**Off again.** Turning it off hides all of it and deletes nothing; turning
it on brings seats, terms, binders, handovers, motions, minutes, dates and
reimbursement requests back as they were. Approved minutes stay read only
while it is off.

---

## Works offline

Pull the network out mid-sentence. Writes land in a durable queue in IndexedDB
and the board keeps working.

![Offline, with unsynced changes](../frontend/public/shots/offline.webp)

On reconnect the queue drains in order. A server-side ledger keyed by a
client-generated id means a retry after an ambiguous failure cannot create the
same issue twice.

![After reconnecting](../frontend/public/shots/reconnected.webp)

The same holds beyond the board. An issue seen once opens again with no
network, its page from the service worker and its fields, comments and
images from IndexedDB; a comment written then waits in the same queue,
marked not sent yet, and goes once on reconnect under the same kind of
key. Chat is online only and says so, rather than keeping words it cannot
send. Robis installs to a phone's home screen from its manifest, and a
photo or link shared to it from another app is kept by the service worker
until it is made into an issue, signal or none.

---

## Measured, not estimated

From the load harness in this repository (`bun run loadtest`), on one laptop
with Postgres on the same machine.

| Operation             | p50     | p95     | p99     |
| --------------------- | ------- | ------- | ------- |
| Read (list 25 issues) | 7.0 ms  | 11.0 ms | 12.2 ms |
| Write (create issue)  | 14.0 ms | 18.9 ms | 21.1 ms |

**~3,600 requests/second, zero errors.** A write reaches all 50 subscribed
clients in 4.1 ms at p50, and costs 14 follow-up reads across those 50 open
boards, each one 24 ms at p50. Details, and how to read them, in
[ARCHITECTURE.md](ARCHITECTURE.md).

### Failure drills

`bun run drills` breaks one part of the running stack at a time and checks
it recovers with no lost write and nothing done twice. It runs in CI on
every push and pull request, after the browser journeys. First results,
on the compose stack here (2026-11-23), all passing:

| Drill | What is broken | What is checked |
| --- | --- | --- |
| Worker | killed (SIGKILL) while sending a burst of six sign-up emails | every address got its email after the restart, and none got it twice (a job claimed before the kill is taken back after its 60-second lease) |
| Gateway | killed with a board open in Chrome; an issue filed while it is down | the open board shows the issue once the gateway is back, without a reload, and syncs again |
| Postgres | restarted while keyed writes keep arriving | the API answers again, every write it acknowledged is there, and none is there twice (32 writes in the run recorded) |
| ML service | stopped | the composer's hints answer within two seconds, empty, and come back when it starts |

### Soak

`bun run soak -- --sockets=1000 --minutes=30` holds a thousand sockets on
one gateway, all subscribed and pinging as the web app does, and reads its
memory, open files and presence once a minute; then half drop without a
goodbye and half close politely. On this laptop (2026-11-23):

| | Start | After 30 minutes |
| --- | --- | --- |
| Sockets held, and present | 1,000 | 1,000 |
| Gateway memory (RSS) | 134 MB | 128 MB (between 123 and 135 throughout) |
| Open file descriptors | 1,022 | 1,022 |
| Presence entries a minute after every socket closed | | 0 |

No growth and no ghosts. One machine, loopback networking: a check for
leaks, not a capacity figure.

### Load against a baseline in CI

Every CI run also runs the load harness. On main, its p99s for a read, a
write and the fan-out join the last three main runs, kept in CI's cache.
A pull request fails when a p99 passes the median of those three by more
than twice their spread, and never by less than half again, since CI
runners are noisy; until three runs exist, it reports without judging
(`scripts/bench/baseline.ts`).

---

## How it is put together

```text
frontend/        Next.js 15, React 19, Tailwind
backend/
  api/           Fastify HTTP API
  realtime/      Bun WebSocket gateway: fan-out, presence, document rooms
  worker/        background jobs
  auth/          Argon2id passwords, opaque sessions, two-factor, passkeys
  database/      Drizzle schema and migrations
  mailer/        mail port plus drivers
  mcp/           the MCP server agents call, with their own tokens
  metrics/       Prometheus registry
  storage/       uploaded files
  telemetry/     traces and logs
shared/
  contracts/     Zod schemas, the permission matrix, wire events
  sync/          offline queue, CRDT glue
robis-ml/        duplicate detection, priority triage, project plans (Python)
```

`shared/` is a third top-level directory rather than a folder inside
`backend/`, because the frontend genuinely imports it: `@robis/shared` and
`@robis/sync` are its only two workspace dependencies. Filing them under the
backend would misdescribe who uses them. The package is still named
`@robis/shared`; the directory is `contracts` because that is what is in it.

Four roles, one declarative permission matrix. Non-members get **404, not
403**. A 403 confirms the workspace exists, which is half of what an attacker
wants.

### A few decisions, and why

| Choice                    | Instead of     | Because                                                                                                          |
| ------------------------- | -------------- | ---------------------------------------------------------------------------------------------------------------- |
| Postgres `LISTEN/NOTIFY`  | Redis pub/sub  | The event publishes in the same transaction as the write, so an event cannot exist for a change that rolled back |
| Postgres `SKIP LOCKED`    | a queue broker | Jobs enqueue transactionally with the work that causes them. One fewer service to run                            |
| Keyset pagination         | `OFFSET`       | `OFFSET` re-counts every page and shifts under concurrent inserts, so readers skip rows and see others twice     |
| Opaque sessions           | JWTs           | A session dies the moment a password changes. A signed token stays valid until it expires                        |
| Postgres full-text search | Elasticsearch  | A stored generated `tsvector` cannot drift from the row it describes                                             |

Several of these also mean one fewer thing to run, which mattered on a laptop
with no Docker.

The long version, with the rejected alternatives spelled out, is in
**[docs/ARCHITECTURE.md](ARCHITECTURE.md)**.

---

## Webhooks

A workspace admin can send chosen events to another system (Automations,
Webhooks). Each delivery is a `POST` with a JSON body of ids, never words,
and four headers:

| Header | Holds |
| --- | --- |
| `x-robis-delivery` | The delivery id, the same on every retry: drop one already seen |
| `x-robis-event` | The event, such as `issue.created` |
| `x-robis-timestamp` | Seconds since 1970 when this attempt was signed |
| `x-robis-signature` | `sha256=` and the HMAC-SHA256 of `<timestamp>.<body>` with the secret shown when the webhook was made |

A receiver should compute the signature itself and compare it in constant
time, refuse a timestamp more than five minutes off, and keep the delivery
ids it has handled. `receive` in `backend/worker/src/workspace-webhook.ts`
does exactly that, and the tests use it as the receiver; a real receiver
keeps the ids in its own store for about three hours, as long as retries
can come. A delivery not answered with a 2xx is tried again after a
minute, five, thirty and a hundred and twenty, five tries in all, and each
attempt is in the admin's delivery log. The body names who acted by their
account id and kind, never by name or address; that id is still personal
data to the receiver, so a webhook should go only somewhere the workspace
would share its member list. Before every attempt the
address is checked again (https, and every address it resolves to public),
and the admin who made the webhook must still be able to read the event;
if not, it is skipped and logged as such.

## Machine learning

`robis-ml/` finds possible duplicate issues, suggests a priority, and
drafts a project plan from a description of an app. All three are
advisory; nothing acts on a prediction, and a plan is a draft a person
edits before it is filed.

Duplicates were found with word TF-IDF first, because one workspace's
issues are short and full of shared project vocabulary, and the limit was
written down: "auth" matched at 0.64 where "authentication" matched at
0.26 for the same intent. Since 2026-11-24 the service uses a small
sentence model (all-MiniLM-L6-v2, Apache 2.0, on the CPU) wherever its
files are present and match their recorded hashes, and falls back to
TF-IDF where they are not. On the held-out half of a labelled set it
raised recall from 12 of 35 to 23 of 35 and cut false alarms on
near-misses from 5 of 15 to 1 of 15. The set was written by the author,
so these are not production figures. Below 40 triaged issues the priority
model **declines to predict** rather than returning a confident-looking
guess.

It sits behind a shared service token and is wired into the issue composer:
typing a title shows possible duplicates and a suggested priority. The
landing page lets anyone try the duplicate finder over a fixed sample of
made-up issues and the planner from a short description, through two
rate-limited routes that read no workspace and keep nothing
(`POST /public/similar` and `POST /public/plan`). If the
service is missing, slow or broken, the hints disappear and filing still
works; drafting a plan then says the planner is unavailable.

The planner reads no workspace data and uses no paid service: a
hand-written catalogue of building blocks, a feature model trained on
generated descriptions, and plain scheduling for the order, who does what
and the days. Details and figures are in
**[robis-ml/README.md](../robis-ml/README.md)**.

---

## Built to be read

A portfolio project, built to be read. It is live at
[robis.me](https://robis.me) on a single computer behind Cloudflare, and
every service's container is built, started and driven end to end by CI on
every push. Nothing here is a security or
compliance claim: it describes what the code does and what was measured.

What is left, the known gaps, what waits on legal review and what is
deliberately not being built are in **[docs/ROADMAP.md](ROADMAP.md)**.
