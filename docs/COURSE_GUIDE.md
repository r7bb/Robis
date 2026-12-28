# Running a course on Robis

A walk through one term for an instructor: making a course, forming the
teams, and following how they work without reading over anyone’s shoulder.
What each step records, and who can see it, is in the app beside each step;
this guide is the order to do them in.

## Before the term

1. **Make an account and confirm your address.** Forming teams sends
   invitations by email, so an account needs to be at least three days old
   before it can do that. Make it early.
2. **Make the course.** On the workspaces page, open **Courses you teach**,
   then **Create course**: a name, the term, and a code if your school uses
   one.
3. **Ask your co-instructors.** Add them by the address they use on Robis.
   They see the ask under **Asked to teach** and say yes themselves; until
   then they are not on the course. Someone who is a student on one of the
   course’s teams cannot also teach it.

## Forming the teams

4. **Write the roster.** One person a line, after a header line:

   ```
   name,email,skills,free
   Ada Lovelace,ada@example.edu,design;python,Mon 9-12;Wed 14-17
   ```

   Skills and free times are optional. Skills are split by semicolons; free
   times are a weekday and whole hours, split by semicolons. Any other
   column is listed back as not read and is never stored. Teams are formed
   from skills and free times alone: never gender, race or anything else.
   A roster holds 400 people at most.
5. **Confirm you may share it.** Before reading a roster, you confirm you
   are allowed to share these students’ names and addresses with Robis for
   forming teams, and that they are 16 or older. (That wording is a draft,
   still to be reviewed.)
6. **Propose teams.** Choose the smallest and largest team. Each proposed
   team shows the skills it covers and the hours all its members are free.
   Someone who shares no free hour with a teammate is pointed out. Move
   people between teams by hand if you like, and rename the teams.
7. **Create teams.** Robis says how many invitations will be sent before
   you press the button. It makes one workspace per team, in course mode,
   and invites each student by address. The first student to join a team
   owns it; an instructor never does. The roster is then deleted; only the
   invitations remain. A roster you never use is deleted after seven days.

Invitations go out within limits: a daily budget per account (smaller for
new accounts), one team-making run per course a day, a daily total for the
whole server, and at most two course invitations a week to any one address.
Whatever waits goes out on the following days, and the course page shows
how many are sent and how many wait. A student who signs in sees their
invitation whether or not its email has gone yet.

## Teams that already exist

8. **Ask a team to join.** A team already working in course mode can join
   your course; you ask, and its owner says yes or no. Until they say yes
   you see nothing of it. A team can leave the course at any time, and
   turning course mode off takes it off the course too.

## The term’s dates

9. **Publish the schedule.** On the course page, under **Schedule**, write
   the term’s dates, one a line: a date, then what happens that day.

   ```
   # Software Studio, spring
   2027-02-01 Check in
   2027-02-03 Project proposal
   17 Feb 2027 First prototype
   Mar 3: Final demo
   ```

   A date may be written 2027-02-03, 3 Feb 2027 or Feb 3 (Spanish month
   names work too); a date without a year takes the year that puts it
   nearest after the line above. A line starting “Check in” (or
   “Revisión”) is a check in round, any other a milestone, and lines
   starting # are notes. You can also read a calendar file (.ics): each
   event’s first day and title become a line in the box, and anything
   left out (a cancelled event, a date that could not be read) is named
   with its line in the file. A repeating event gives its first day only,
   so add the others as lines. **Check schedule** lists every item in
   date order and names each line it could not read; nothing is published
   while any line has a problem. A schedule holds 60 items at most, and
   at most 50 milestones, as many as one board keeps.
10. **Teams choose to add it.** Publishing changes no team. Each linked
    team’s owners or admins see **Your course has a schedule** beside the
    course, in the team’s settings and on its Contribution page, with what
    adding it would do to a board they choose: each milestone new, moved to its date (one of the same name
    already there) or already there. **Add to this team** puts the
    milestones on that board and sets the team’s check ins. Nothing on
    the board is removed, and adding the same version again changes
    nothing.

    Robis opens check in rounds at an even rhythm (every so many weeks on
    one weekday), not on a list of days. Evenly spaced check in dates are
    kept exactly; uneven ones become the nearest rhythm, and both pages
    say which. Rounds go on at that rhythm until the team turns check ins
    off.
11. **Changing it.** Publish again and the schedule’s version counts up.
    Teams that added an earlier version see **Your course changed its
    schedule** with the changes, and choose again: nothing is rewritten by
    itself. The course page shows how many teams added the current
    version; each team’s activity shows when its course published one and
    who added it.

## During the term

12. **Read a team as its observer does.** Opening a team from the course
    page shows what a course observer sees: team level only, with the
    privacy floor the team agreed to. Each look is written in the team’s
    activity, so they can see when you looked.
13. **Watch the four signals.** Each team’s row shows, each with a day:
    - **Check in:** most of the team missed the last round.
    - **Charter:** the team has not agreed its charter.
    - **Board:** nothing moved on the board in a week.
    - **Decisions:** no decision proposed or made in two weeks.

    Below the privacy floor a signal reads *too few to show*. The team sees
    exactly these signals under **What your instructor sees**, so nothing
    is hidden from them. A signal is a reason to talk to a team, not a mark.
14. **Peer check ins.** Teams rate whether each teammate did what they
    agreed, see the counts (never who), and now answer about themselves too,
    with their own answer shown beside their teammates’. Before their first
    round they can practise on three made-up teammates.

## At the end of the term

15. **Reports.** Any team can make its board’s report for the term (in the
    board’s menu: **Report**) and print it, save it as a PDF or download it
    as Markdown, to hand in.
16. **Proof of work.** A student can publish a signed page of their own
    counts for a CV. It is off until they publish, shows no titles or
    teammates, and anyone can check it (see
    [PROOF_OF_WORK.md](PROOF_OF_WORK.md)).
17. **Closing the course.** Deleting the course removes the teams nobody
    ever joined. Teams someone joined stay with their members, who own them.

Robis describes what it records and shows; it is not a grading system, and
the signals and counts are not grades.
