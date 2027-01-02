# What's new

Newest first. The same list is the site's What's new page, where each entry
opens to show how it was checked and, for features, where to find it and
what each layer does. Back to the [README](../README.md).

<!-- whats-new:start -->

- **Snug rows in the table** (2027-01-02). A board’s table on a wide screen
  can now show its rows snug, with less room above and below each, to see
  more of a long board at once.
- **A card’s menu copies its branch name** (2027-01-02). Right-clicking a
  card now offers Copy branch name beside Copy link, with the Y and Shift-Y
  keys that do the same printed next to each.
- **Shift-Y copies a card’s branch name** (2027-01-02). With a card focused
  on a board, Shift-Y now copies the git branch name for the issue, its key
  first, as it already did on the issue’s own page.
- **Y copies a card’s link on the board** (2027-01-02). With a card focused
  on a board, in the table or on the timeline, Y now copies the issue’s
  link, as it already did on the issue’s own page.
- **Copy an automation rule** (2027-01-02). Each rule on the automations
  page has a Copy, which fills the new-rule form with everything the rule
  does, ready to change and add as a second rule.
- **Deleting a rule asks first** (2027-01-02). An automation rule’s delete
  now opens the same confirmation as every other delete, naming the rule and
  suggesting turning it off to keep it.
- **Rules say when a label they name is gone** (2027-01-02). On the
  automations page, a rule that waits for a label no longer in the workspace
  now says so under its sentence, since it cannot match until that label
  exists again.
- **Rules offer your labels by name** (2027-01-02). When a rule’s condition
  is about a label, the field now offers the workspace’s labels as you type,
  and says so when no label is called what you typed.
- **Automation rules follow a renamed or merged label** (2027-01-02). A rule
  that names a label, such as when Bug is added, now keeps working when that
  label is renamed or merged into another, and the Labels page says which
  labels rules use.
- **Sub-issue progress in the table** (2027-01-02). A parent’s row in a
  board’s table now shows how many of its sub-issues are done, as its card
  on the board already did.
- **Fold a parent’s sub-issues in the table** (2027-01-02). With sub-issues
  under their parent, a parent row in the table now has a caret that folds
  its sub-issues away, so a long piece of work can be read as one line.
- **Sub-issues under their parent in the table** (2027-01-02). A board’s
  table can now put each sub-issue right under its parent, indented, so a
  piece of work and its parts read together instead of scattered by the
  sort.
- **The sign-in and try tabs have their names back in English**
  (2027-01-02). The change that named these two tabs in Spanish left them
  reading just Robis in English. They read Sign in · Robis and Try it ·
  Robis again.
- **The sign-in and try tabs say so in Spanish** (2027-01-01). With Spanish
  chosen, the browser tab of the sign-in page now reads Iniciar sesión ·
  Robis, and the tab for trying Robis reads Probar · Robis, instead of their
  English names.
- **Trying Robis reads in Spanish** (2027-01-01). With Spanish chosen, the
  page for trying Robis without an account is now in Spanish too, from what
  a sandbox holds to the age and terms question and the start button.
- **Erasing a deleted account no longer fails at random** (2027-01-01).
  Clearing a deleted account’s details from the audit trail could sometimes
  fail with a permission error. The check that keeps the trail unchanged now
  only looks where it needs to, so the clearing goes through.
- **Thirty more fields named in Spanish** (2027-01-01). With Spanish chosen,
  30 more fields a form can send back, such as Agenda, Summary, Website and
  Duration minutes, are now named in Spanish in the reason, which makes 57.
- **A field refused is named in Spanish** (2027-01-01). With Spanish chosen,
  a form sent back now names the field in Spanish too, such as Fecha de
  vencimiento: es obligatorio, where it used to keep the English name Due
  on.
- **Almost every refusal now speaks Spanish** (2027-01-01). With Spanish
  chosen, 142 more of Robis’s reasons for not doing something, such as This
  survey is closed or Accept the issue from triage first, now read in
  Spanish, which leaves almost none in English.
- **A board field’s value refused says why in Spanish** (2027-01-01). With
  Spanish chosen, a value a board’s own field will not take, such as
  Estimate: Give a number or Due: Pick a day, now reads in Spanish with the
  field’s name kept.
- **A check’s own reason reads as a sentence, in Spanish too** (2027-01-01).
  Reasons a check writes itself, such as Name the agent or A day is
  YYYY-MM-DD, no longer come with the field written as code in front (name:
  Name the agent), and with Spanish chosen all 115 of them read in Spanish.
- **Why a request was turned away, in Spanish too** (2027-01-01). With
  Spanish chosen, the plain reasons Robis gives when something sent does not
  pass its checks, such as Title is too long: at most 200 characters, now
  read in Spanish with the field’s name kept.
- **A request Robis turns away says why in plain words** (2027-01-01). When
  something sent to Robis does not pass its checks, the reason now reads
  Title is too long: at most 200 characters. instead of title: Too big:
  expected string to have <=200 characters.
- **Losing the connection says so in plain words** (2027-01-01). When Robis
  cannot be reached, screens that showed Failed to fetch now say so and ask
  you to check your connection, and a moment while Robis restarts reads
  Robis is not answering just now instead of Request failed with 502.
- **Refusals that name a limit speak Spanish too** (2027-01-01). With
  Spanish chosen, 41 more refusals whose words change with what was refused,
  such as You can star up to 20 issues here or There is already a #design
  channel, now read in Spanish with the number or name kept.
- **A deploy that changes the edge’s rules starts it afresh** (2027-01-01).
  When a deploy changes only the rules of the proxy in front of Robis, the
  deploy script now restarts that proxy, so the new rules take effect
  instead of waiting for the next time it happens to restart.
- **Pages are no longer changed on the way to you** (2027-01-01). Robis now
  asks the network in front of it not to change its pages, which stops
  Cloudflare adding its Web Analytics script to every page of robis.me.
- **Two hundred more refusals speak Spanish** (2027-01-01). With Spanish
  chosen, 209 more of the reasons Robis gives for not doing something, such
  as That user is already a member or Settle the open amendment first, now
  read in Spanish.
- **A page that could not open says why in its browser tab** (2027-01-01).
  When an issue, document, board or profile cannot be opened, the browser
  tab now says why, such as Issue not found · Robis, instead of Robis alone.
- **Everyday refusals speak Spanish** (2027-01-01). With Spanish chosen,
  being asked to sign in, not being allowed, something not found, a clash
  with someone else’s change, a failure on the server and too many requests
  now read in Spanish instead of the server’s English.
- **Too many requests says how long to wait** (2027-01-01). When Robis turns
  a request away for coming too often, it now says how long to wait, such as
  Try again in 9 minutes, in English or Spanish, instead of Try again
  shortly.
- **Calendar and Activity name their own browser tab** (2027-01-01). The
  Calendar tab of Meetings now names the browser tab Calendar · Meetings,
  and the Activity tab of Insights names it Activity · Insights, so each can
  be told from the page beside it.
- **Your day says when nobody is asked to hear of the papers** (2027-01-01).
  A meeting on Your day whose papers would reach nobody now says Nobody
  would get them yet, and opens the meeting, where people are asked, instead
  of offering a Send that would be refused.
- **The sidebar’s More link says More pages** (2027-01-01). The sidebar link
  to the rest of a workspace’s pages now reads More pages, so it says where
  it goes when read on its own, as a screen reader or a search engine reads
  links.
- **Your day says which sent papers changed** (2027-01-01). Whoever may send
  a meeting’s papers now finds a row on Your day when a paper changed after
  the papers went out, such as 2 papers changed since you sent the papers
  for Board, January.
- **Your day says when a paper is back because it changed** (2027-01-01). A
  meeting paper back on Your day because its words changed since you read it
  is now named there as changed since you read it, so it does not look like
  one you missed.
- **Add the agenda’s papers to a meeting’s papers in one press**
  (2027-01-01). Editing a meeting’s papers now offers Add the agenda’s
  papers, which puts in the documents the agenda’s items rest on that are
  not papers yet, in agenda order.
- **Tell people a sent paper changed** (2027-01-01). Once a meeting’s papers
  are sent, whoever sent them sees Changed since sent on a paper whose words
  changed after, and can tell everyone asked who may open it, once for each
  change.
- **A meeting paper says when it changed since you read it** (2027-01-01).
  When a meeting paper’s words change after you marked it as read, it now
  says Changed since you read it and shows as not read, so you can read it
  again and mark it; until you do, your read leaves the count and the paper
  is back on Your day’s papers to read.
- **Your day says which meetings’ papers to send** (2027-01-01). Whoever may
  send a meeting’s papers now finds each meeting in the week ahead whose
  papers are still to chase or send on Your day, with how many papers it has
  and how many are still due or late.
- **A presenter adds their own paper** (2027-01-01). The person who brings
  an agenda item can now link its paper themselves, change it or take it
  off, straight from the agenda card or from Your day, and the organiser
  hears when they do.
- **A papers deadline for meetings** (2027-01-01). Whoever sets a meeting’s
  agenda can now set the day its papers are due: each item still waiting for
  its paper is marked Paper due, then Paper late, its presenter finds it on
  Your day from a week before, and is reminded the day before.
- **A printed meeting pack names who it is for** (2027-01-01). Every printed
  sheet of a meeting’s pack now names who it was printed for and the day, in
  its bottom margin, so a copy left behind says whose it was.
- **Share a note on a meeting paper** (2026-12-31). A note of yours on a
  meeting paper can now be shared with the others reading the same paper:
  tick Share with the others reading this paper and Save, and it shows under
  Shared notes for everyone who may open that paper.
- **Send the papers** (2026-12-31). A meeting’s organiser or an admin can
  Send the papers from its Papers panel: everyone asked who has not declined
  hears they are ready, in the inbox and by email, with how many of them
  they may open.
- **Ask how a meeting went** (2026-12-31). Owners and admins can ask how a
  meeting went from its card once it has started: the new survey form opens
  filled in as a short review of that meeting, for those invited, to change
  before it opens.
- **Closed session agenda items** (2026-12-31). In organization mode,
  whoever edits a meeting’s agenda can mark an item Closed session: members
  and up see its title and notes, and guests and agents see only that a
  closed item is on the agenda.
- **Quorum at risk, before the meeting** (2026-12-31). In organization mode,
  a meeting’s card says when fewer voting seats have said yes than quorum
  needs, and the organiser, owners and admins see it on Your day the day
  before and on the day.
- **Edit a meeting** (2026-12-31). A meeting’s card has Edit, so its
  organiser, an owner or an admin can change its title, start, length or
  join link without cancelling it and making it again.
- **A notice period for meetings** (2026-12-31). An owner or admin can write
  down how many days’ notice the board’s rules ask a meeting to have, and
  Robis marks a meeting called with less, on its card, in its pack and in
  its drafted minutes.
- **Hints from your register of interests** (2026-12-31). An entry in your
  register of interests can name a company or person to watch for, and Robis
  tells you, and only you, when a motion, an agenda item or a meeting paper
  mentions it.
- **Proxy voting at meetings, off unless turned on** (2026-12-31). Where an
  owner or admin allows proxies, the holder of a voting seat can name
  another holder to cast the seat’s vote at a meeting they cannot attend,
  with instructions only the two of them and owners and admins read.
- **A yearly reminder to confirm your register of interests** (2026-12-31).
  Your day now lists each workspace where you are due to confirm your
  register of interests, and owners and admins see on the register how many
  members have not confirmed in the last year.
- **Meetings that belong to a committee** (2026-12-31). A meeting can now
  belong to one of the board’s committees. The meeting card, its pack and
  its drafted minutes name the committee, Meetings filters by it, and each
  committee shows its next meeting and how many it has held.
- **Term limits on seats** (2026-12-31). A seat can now have a most years in
  a row. Robis counts each person’s back-to-back terms, shows the day they
  reach the limit, and asks before recording a term past it.
- **A workspace keeps at most 10 surveys open at once** (2026-12-31).
  Opening an eleventh survey while ten are open is refused with a message to
  close one first, so the people asked are not flooded with notices.
- **A register of board committees** (2026-12-31). Committees, beside Skills
  and Delegations, lists the board’s committees with what each is for, its
  chair and members, its terms of reference and when they are next reviewed.
- **Private notes on meeting papers** (2026-12-31). Each meeting paper now
  has My notes, your own words while you prepare, which only you can see in
  Robis, on the meeting card and under the paper in its pack.
- **A register of delegated authority** (2026-12-31). Delegations, beside
  Seats and Skills, records who may decide or approve what, up to what limit
  and on whose authority, made to a seat or to a person.
- **A skills matrix for the board** (2026-12-31). Skills, beside Seats,
  keeps the skills a board needs and how each member rates themselves on
  them, with each skill’s cover and a Thin cover mark where no voting seat
  holder is strong.
- **Surveys, starting with a board self-evaluation** (2026-12-31). Surveys,
  beside Decisions and Risks, asks the team questions to rate from 1 to 5 or
  answer in words, with a ready-made board self-evaluation, and keeps the
  answers without names.
- **A risk register** (2026-12-31). Risks, beside Decisions, keeps what
  could go wrong: likelihood and impact from 1 to 5, an owner, what is done
  about it, a review day and the issues that reduce it, with a 5 by 5 heat
  map.
- **Apologies and absent in the minutes** (2026-12-31). Drafted minutes now
  list Apologies and Absent after Present, as board minutes usually do.
- **Actions from the last meeting** (2026-12-31). A meeting’s agenda now
  opens with the actions agreed at the meeting before, each with how its
  issue stands today.
- **Read and confirm for documents** (2026-12-31). Ask people to confirm
  they have read a document such as a handbook or a code of conduct, and see
  who has, tied to the version of the text they read.
- **A consent agenda for routine items** (2026-12-31). Routine agenda items
  can now be marked as consent items and adopted together by one motion,
  unless a member asks for one to be discussed.
- **Minutes note the written resolutions since the last meeting**
  (2026-12-31). In organization mode, drafted minutes now end with the
  written resolutions that passed, failed or lapsed since the last meeting,
  each with its count.
- **A reminder a day before a written resolution closes** (2026-12-31). In
  organization mode, a seat holder who has not answered a written resolution
  is now reminded once, a day before it closes.
- **Written resolutions: decide without meeting** (2026-12-31). In
  organization mode, the voting seats can now decide a matter in writing by
  a closing time, unanimously or by a majority of every seat, and a
  resolution that passes becomes a decision.
- **Run the agenda during the meeting** (2026-12-31). The chair can now run
  a meeting’s agenda item by item, and everyone sees the item running, what
  each finished item took and whether the meeting is behind.
- **Minutes follow the agenda, and an agenda can start from the last one**
  (2026-12-31). Drafted minutes now list a meeting’s agenda items in order,
  and Edit agenda can copy the items of the meeting before.
- **A structured agenda for meetings** (2026-12-31). A meeting’s agenda can
  now list its items in order, each with what it is for, its minutes, who
  presents it and its document, and shows when each item starts.
- **The inbox no longer fails after a reimbursement or sign-up notice**
  (2026-12-31). A notice about a reimbursement request, or a sign-up sheet’s
  reminder the day before, could stop your notifications list from loading.
  It now loads with them.
- **Find a time for a meeting** (2026-12-31). Offer a few times for a
  meeting, let the people you ask say which suit them, and turn the best one
  into the meeting with one press.
- **Papers to read on Your day** (2026-12-31). Your day now lists the
  meetings in the next week that carry papers you have not read yet, in
  every workspace, soonest first.
- **A register of interests** (2026-12-31). In organization mode, each
  member keeps a standing register of their interests (jobs, directorships,
  shares, gifts, close relationships) and confirms when it is up to date.
- **Print a meeting’s papers** (2026-12-31). A meeting with papers now has a
  pack to print or save as a PDF: the meeting, its agenda and each paper in
  full, in reading order.
- **Papers for a meeting** (2026-12-31). A meeting can carry its papers: the
  documents to read before it, in order, each with a Mark as read button and
  how many of the people asked have read it.
- **A register of document reviews** (2026-12-31). In an organization, the
  Yearly dates page now lists every document on a review cycle, the one due
  first at the top, with its owner and its next and last review.
- **Documents to review on Your day** (2026-12-31). Your day now lists the
  documents yours to review whose review is past its day or due within two
  weeks, in every workspace you are in.
- **Review dates for documents** (2026-12-31). A policy, a handbook or any
  document can say how often it is read again, show when it was last
  reviewed and by whom, and be marked reviewed.
- **Declare an interest on a motion** (2026-12-31). A board member with a
  stake in a motion can declare an interest, with a short note, and then
  does not vote on it; everyone who reads the meeting sees the declaration.
- **Robis is for working teams: courses are gone** (2026-12-31). Course
  mode, course pages and the course landing page are removed, and
  organization mode is worded for associations, nonprofits and boards of
  directors.
- **Add a shift or a meeting to your calendar** (2026-12-31). A shift you
  have a place on, or a meeting still to come, can be saved as a calendar
  file, for anyone who does not subscribe to the calendar feed.
- **Copy a budget for next period** (2026-12-30). An owner or admin can
  start the next period’s budget from this one, with the same lines and
  planned amounts and nothing spent carried over.
- **Copy a sign-up sheet for next time** (2026-12-30). An owner or admin can
  copy a sign-up sheet for its next time, a week on, with the same shifts
  and nobody’s place carried over.
- **Events in the yearbook** (2026-12-30). A club’s yearbook now has an
  Events page listing each sign-up sheet held that year, with its shifts,
  places taken and hours credited.
- **Who signed up, as CSV** (2026-12-30). Owners and admins can download who
  has a place on a sign-up sheet as a CSV file, with each shift’s hours and
  who was credited, for reporting volunteer hours.
- **See the budget line before approving** (2026-12-30). Whoever decides a
  reimbursement now sees what its budget line has left, and what approving
  would leave or how far over it would go.
- **How full a sign-up sheet is, at a glance** (2026-12-30). Each sign-up
  sheet now says under its title how many places are taken of all its
  shifts, and once the day has passed, how many people were credited.
- **Download a budget as CSV** (2026-12-30). A term budget can be downloaded
  as a CSV file, one row a line, for a treasurer’s spreadsheet or a report
  to the student activities office.
- **This term’s budget in the welcome brief** (2026-12-30). The welcome
  brief now shows the budgets in use this term, with what is left to spend
  and the income collected so far.
- **Term budgets for clubs** (2026-12-30). Seats has a Budget tab: plan a
  term’s spending and income line by line, and see approved and paid
  reimbursements and collected dues held against the plan.
- **Your sign-up shifts on Your day** (2026-12-30). Your day on the home
  page now lists the volunteer shifts you have a place on today and
  tomorrow, across your workspaces.
- **Sign-up sheets on the calendar week** (2026-12-30). The Calendar week
  now shows each volunteer sign-up sheet on its day, marked when you have a
  place or it is closed.
- **Sign-up shifts in your calendar feed** (2026-12-30). Each volunteer
  shift you have a place on now shows in your calendar app at its times,
  beside your meetings and organization dates.
- **Sign-up sheets: clearer credits and safer edits** (2026-12-30).
  Crediting hours now says how many ticked people were passed over, and
  changing a sheet can no longer make two shifts one person holds overlap.
- **A reminder the day before a sign-up shift** (2026-12-30). Everyone with
  a place on a volunteer shift is now reminded the day before: which shift,
  on which sheet, when and where.
- **Volunteer sign-up sheets for clubs** (2026-12-30). With organization
  mode on, a Sign-ups tab after Service hours lets owners and admins post an
  event’s shifts for members to claim, with a waitlist when a shift is full,
  and credit the hours of those who came.
- **A service hours goal for the term** (2026-12-30). On the Service hours
  tab, owners and admins can set the approved hours each member is asked to
  reach, see who met it and who is below it, and every member sees where
  they stand.
- **A service hours record for clubs and honour societies** (2026-12-30).
  With organization mode on, a Service hours tab beside Attendance lets each
  member log their volunteer hours for an owner or admin to approve, and
  keeps everyone’s approved totals.
- **Motions say when nobody holds a voting seat** (2026-12-30). A meeting’s
  Motions no longer read 0 of 0 voting seats present when no voting seat is
  held; they say nobody holds one yet, with Fill a seat for an owner or
  admin.
- **A meeting’s card says when check-in is open** (2026-12-30). While the
  chair has check-in open, the meeting’s card on Meetings shows Check-in is
  open beside Motions, one tap from the code field.
- **The welcome brief tells a newcomer the attendance expectation**
  (2026-12-30). Where the club has set an attendance expectation, a
  newcomer’s welcome brief now says how many meetings they are asked to be
  at, with a link to their own count.
- **Copy the @names below the attendance expectation** (2026-12-30). When
  some members are below the club’s attendance expectation, the Attendance
  tab offers Copy @names below it, for a friendly reminder in chat.
- **An attendance expectation for the term** (2026-12-30). On the Attendance
  tab, owners and admins can set the share of meetings members are asked to
  be at, see who is below it, and every member sees where they stand.
- **Members check themselves in to a meeting** (2026-12-30). The chair of a
  meeting can open check-in and show the room a six-character code; each
  person who types it is marked present, instead of the chair ticking every
  name.
- **Dues and seats fit a phone** (2026-12-30). On a phone the dues roster
  keeps its Paid and Waived buttons in view, and the seats table shows every
  seat without scrolling sideways.
- **The tab you are on stays in sight on a phone** (2026-12-30). Where a row
  of tabs is wider than a phone screen, it now scrolls to show the one you
  are on, and the attendance table fits a phone without hiding the share.
- **An attendance record across a term** (2026-12-30). With organization
  mode on, an Attendance tab beside Dues counts how many meetings each
  member was marked present at between two days you pick.
- **Copy who has not paid yet, for a reminder** (2026-12-30). On a dues
  roster, Copy @names not marked puts everyone left to mark on your
  clipboard as @names, ready to paste into a reminder.
- **The welcome brief tells a newcomer about dues** (2026-12-30). Someone
  new to a club now sees the dues in use in their welcome brief: what each
  costs, when it is due, and whether they have paid or who to ask.
- **The Treasurer’s handover names the dues records** (2026-12-30). When the
  paying seat’s handover opens, its checklist ends with each dues record
  still in use, so the next Treasurer knows which rosters are theirs to
  finish.
- **Download a dues roster as CSV** (2026-12-30). Whoever keeps the dues
  record can download a period’s roster as a CSV file for a spreadsheet or a
  committee report.
- **A dues record that stays when the Treasurer changes** (2026-12-30). With
  organization mode on, a Dues tab beside Seats keeps who paid each term’s
  membership dues: the Treasurer, owners and admins mark people paid or
  waived, and every member sees their own line.
- **Move a seat up or down the list** (2026-12-30). Admins and owners now
  put the Seats list in the order their group uses: each seat has Move up
  and Move down, and every seat picker follows the same order.
- **Seats list in the order they were added, President first** (2026-12-29).
  The Seats page and every seat picker now list seats in the order they were
  added, so a template’s come as it sets them out, President first and the
  senators after, rather than A to Z.
- **Seat binders fold into one row of the sidebar** (2026-12-29). With
  organization mode on, the documents each seat owns sit under one Seat
  binders row in the sidebar instead of filling the Docs list, and the Seats
  table links each seat’s binder.
- **A reimbursement step says who really decides it** (2026-12-29). When the
  Treasurer files her own request, or one officer already approved an
  earlier step, the request no longer says it is waiting for them: it says
  an owner or admin decides that step, as they do.
- **Receipts you can see and take out before a request goes** (2026-12-29).
  Filing a reimbursement request now lists the receipts you picked, each
  with its size and a Remove button, and a second pick adds to the first.
  The day spent starts on today.
- **Whoever pays is told a reimbursement is ready, and your requests are in
  your account copy** (2026-12-29). When a reimbursement request gets its
  last approval, whoever holds the paying seat is told it is theirs to pay,
  in the inbox and by email. A copy of your account now holds the requests
  you filed and the seats you were given.
- **The workspace export takes the organization with it** (2026-12-29). A
  workspace export now holds organization mode’s seats and their terms,
  handovers, yearly dates, motions and roll call votes, minutes with every
  approved version, retrospectives and reimbursement requests with their
  receipts.
- **Reimbursement requests that go through the officers’ seats**
  (2026-12-29). In organization mode a member asks to be paid back with
  their receipts; the Treasurer, then the President, approve or send it back
  in turn, whoever holds each seat today, and the Treasurer records it paid.
  No money moves through Robis.
- **Meeting notices on the public record, and Your day links to the date**
  (2026-12-29). An organiser can publish a meeting’s notice and agenda on
  the public record, never its join link; and a yearly date on Your day now
  opens at that date, with the seat it is for linking to the seat.
- **A new address for the public record, and three smaller fixes**
  (2026-12-29). An owner can give the public record a new address while it
  stays on; misses on the page are counted per network; a ready yearbook’s
  note says yearbook; and a decision recorded from a Slack thread reply
  links into the thread.
- **Choose whether your calendar feed carries organization dates**
  (2026-12-29). Your calendar feed has a switch for your yearly organization
  dates, on unless you turn it off, beside the ones for due issues and
  planned time. The note on Seats and Yearly dates while organization mode
  is off links to the setting only for whoever may change it.
- **Start a workspace as a student organization** (2026-12-29). New
  workspace now asks what kind it is: a team, as before, or a student
  organization starting from the Club or Student government template, or
  from no template.
- **Organization dates in your calendar feed** (2026-12-29). Where
  organization mode is on, the yearly dates that are yours now show in your
  calendar feed as all-day events, this year’s and next year’s, so your
  calendar app always has the next one.
- **Record a decision from Slack or Discord** (2026-12-29). On a message in
  Slack or Discord, Record as decision in Robis proposes a decision from it,
  as you, and replies with its link that only you see. The decision page
  links back to the message.
- **Organization mode, with a club and a student government template**
  (2026-12-29). Settings, Features has This is a student organization: one
  switch that turns on seats with terms and binders, handovers, motions and
  votes, minutes and the yearly dates together, with a Club and a Student
  government template to start from. A workspace is a course team or an
  organization, never both.
- **A public record, if an owner turns it on** (2026-12-29). Settings,
  Access has Public record, off for every workspace: an owner can put the
  organization’s adopted motions, approved minutes and decisions on a page
  anyone with its address can read, each with Verify, and turning it off
  ends the page at once.
- **A yearbook you can check offline** (2026-12-29). Settings, General has
  Make a yearbook for owners and admins: at the end of a term or course, a
  folder of plain pages with boards as they ended, decisions with their
  dissent, approved minutes, listed proof of work pages and contribution
  records, signed with Robis’s proof key, and a verify page that checks
  every file with no network.
- **Honest usage counts, only if an owner shares them** (2026-12-29).
  Settings, Features has Share feature usage counts, off for every
  workspace: while an owner has it on, Robis counts which features are used
  here as one number per feature per day, never what anything says or who
  did it, and no number below ten is ever shown.
- **Yearly dates for seats and for everyone** (2026-12-29). Seats has a
  Yearly dates tab: add the dates your group forgets, such as
  reregistration, the involvement fair or a budget deadline, once. Each year
  a seat’s date lands on the Your day of whoever holds the seat on that
  date, and a date for everyone lands on everyone’s.
- **Minutes drafted from the meeting, approved by a motion** (2026-12-29). A
  meeting card has Minutes: the chair drafts them from the record, edits and
  submits them, and a motion at a later meeting approves exactly the text
  submitted. Submitted and approved minutes are read only, the approved text
  hashed and signed; only a correcting motion, its text shown to everyone,
  changes them, and every earlier version is kept.
- **Motions and votes in a meeting** (2026-12-29). A meeting card has
  Motions: a voting seat holder moves a motion, someone else seconds it, the
  chair opens debate and calls a vote by voice, show of hands, roll call or
  secret ballot, and an adopted motion becomes a decided decision with the
  result attached.
- **Rewind a document, and see the board when a decision was made**
  (2026-12-29). A document’s History is now Rewind: the same timeline as the
  board, the document read only as it was, and Restore this version, which
  adds a new version and never removes one. A decision shows its timeline
  and links to its board as it was when it was decided.
- **Rewind a board to any past moment** (2026-12-29). A board’s More menu
  has Rewind: the board as it was at any moment, rebuilt from the record,
  with a Verified mark when the signed record checks, and a link that opens
  it at that moment.
- **A welcome brief for someone new to a team or a seat** (2026-12-29).
  Someone who has just joined, or just taken a seat, gets a short brief
  built from the record: decisions in force with how much dissent each has,
  open work by board, meetings coming up, key documents, who holds which
  seat, and for a seat holder its binder and open work. It lists only what
  they can open.
- **Handovers: the outgoing and incoming holders of a seat, side by side**
  (2026-12-29). Two weeks before a term ends, a seat with a next holder gets
  a handover: both people work side by side until the new term starts, with
  a checklist from the binder, a letter to the next holder and a link to the
  board’s Stop, Start, Continue look back.
- **Every seat has a binder** (2026-12-29). A new seat comes with its own
  binder: a document made from a template with how to do the job, contacts,
  recurring dates, where passwords are kept and what the seat owns.
- **Seats and terms: work that belongs to a role, not a person**
  (2026-12-29). A workspace can name its seats, such as Treasurer or
  Secretary, give each a holder for a term, and let an issue, decision or
  document be owned by the seat. The work then shows as Treasurer (Dana),
  and moves to the next holder by itself.
- **Rewind, underneath: a board as it was, rebuilt from the record**
  (2026-12-29). The audit trail now records the new value of an issue’s
  priority, column, due day, estimate, cycle, milestone, release, parent and
  who it is given to, and Robis can rebuild any board as it was at a past
  moment from the trail alone, saying whether the trail it used still checks
  out.
- **Social extras: stories, a picture a day and Different shots as one
  optional pack** (2026-12-29). Stories, the picture a day with its memes,
  and Different shots are now one Social extras switch on the Features
  settings page. A new workspace starts with it off, and so does one that
  turns on course mode; a workspace that already had them keeps exactly what
  it had.
- **Record a concern or an objection on a decision** (2026-12-29). Anyone
  who reads a decision can now add a short objection (“I disagree because…”)
  or concern (“I commit, but watch for…”). It never blocks the decision,
  cannot be edited once recorded, and is the first thing shown when the
  decision is looked at again.
- **Your account on four tabs instead of one long page** (2026-12-29).
  Account was twenty-two sections on one page with a Jump to list. It is now
  four tabs: You, Sign-in, Notifications and Your data, each its own page.
- **Workspace settings on three pages instead of one long one**
  (2026-12-29). The workspace’s settings were thirteen cards on one page.
  They are now three tabs: General for the theme, days off, resolve targets
  and the export; Access for sign-in, private boards and shared document
  links; and Features for what the team turns on.
- **A quieter sidebar: the main pages, your boards and docs, and More**
  (2026-12-28). The sidebar now holds only what people open every day: Feed,
  Chat, Calendar, Meetings and Spaces, then your boards and docs. Everything
  else is on one More page, each with a line on what it is for.
- **A theme that follows the day** (2026-12-28). Account, Appearance has a
  new choice, Follow the day: light from seven in the morning, warmer from
  five in the evening and dark from nine at night, by your device’s clock.
- **Focus outlines are no longer cut off or drawn twice** (2026-12-28).
  Moving through Robis by keyboard, the outline around tabs on Meetings,
  Insights and Search, a space’s title, the first room tab and the chat
  panel’s width handle had edges cut off. They now show whole, and things
  with a focus ring of their own no longer get a second outline around it.
- **The pattern behind chat is back, for those who want it** (2026-12-28).
  Chat stays plain by default. Account, Appearance now has Pattern behind
  chat, which brings back the faint Robis marks behind the messages on that
  device, drawn fainter than before.
- **Download is back in the site’s header, and the palette’s box is no
  longer cut off** (2026-12-28). The Download link in the public pages’
  header had been hidden at every width, and the command palette’s search
  box drew a focus outline its edge cut off. Both are fixed, with checks so
  neither returns.
- **Course setup from a syllabus: the term’s dates, added by each team that
  wants them** (2026-12-28). An instructor can paste the term’s dates, or
  read a calendar file, and publish them as the course’s schedule. Each
  team’s owners or admins see it and choose to add it: its milestones go on
  a board they pick and their check ins follow its rhythm. Nothing in a team
  changes until they do.
- **An accessibility page: what works, how it is checked and what is
  missing** (2026-12-28). A new page, linked from every footer, says what
  Robis does for people who see, move and read in different ways, how that
  is checked on every change, and what is not there yet, such as captions in
  live calls.
- **Ask Sapha why, and it answers from the decision records** (2026-12-28).
  Type “why did we choose Postgres?” or “what did we decide about pricing?”
  in the command palette, in English or Spanish, and Sapha shows the
  decisions on the record that mention it, each with what was decided, why,
  who and when, linked to the decision and to where it was said. When none
  mentions it, Sapha says so.
- **Proofs of work can go on LinkedIn and into a README as a badge**
  (2026-12-28). A published proof of work page now has a Share section: copy
  its link, add it to LinkedIn as a certification, or copy a small README
  badge that links to it and shows the months it covers.
- **A page for course teams, linked from the header** (2026-12-28). For
  courses, in the site’s header, shows an instructor what a term in Robis
  looks like: setting up the course, forming teams, the work, check ins and
  handing it in. It says what an instructor sees and never sees, what
  students keep, and the limits, plainly.
- **Your own theme, text size and contrast** (2026-12-28). Account has a new
  Appearance section: keep the workspace’s theme or always use light, dark
  or your system’s, make the text larger in two steps, and turn on more
  contrast. It is kept on this device and goes nowhere.
- **Calmer motion: only what explains something moves** (2026-12-28). Motion
  in the app now settles without a bounce, and the bits that moved only for
  show are gone. A finished cycle’s bar turns green instead of shimmering.
- **The sidebar steps back so the page stands out** (2026-12-28). The
  workspace sidebar is now a shade darker than the page, and its small marks
  sit back until you point at them, so what you are working on is what
  catches the eye.
- **The label picker keeps still and finds by typing** (2026-12-28). An
  issue’s label picker now lists the labels it has first, decided as it
  opens, and never moves a row while you tick. Typing finds a label, and
  Enter ticks the one left.
- **Tooltips wait once, then keep up** (2026-12-28). Tooltips now come from
  one place with one timing: the first waits a moment, and the next ones
  show at once as you move along a row of buttons. They also show for
  keyboard focus, and Escape puts them away.
- **Menus show the key that does the same** (2026-12-28). A card’s
  right-click menu and the command palette now print the keyboard shortcut
  beside each action that has one, so the slow way teaches the fast one.
- **Pages load less: the Spanish words come only to people who read in
  Spanish** (2026-12-28). Every page used to download the app’s words in
  both English and Spanish. Spanish now comes in its own file the first time
  someone reads in it, so everyone else loads less on every first visit.
- **Small grey words stay readable on the row you have chosen**
  (2026-12-28). The open direct message, the version picked in a document’s
  history and the highlighted choice in the issue picker and slash menu now
  show their small grey words a shade darker, so they stay readable on the
  selection colour in every theme.
- **Every page names its browser tab** (2026-12-28). Account, Share, the
  guides, first run, an empty Boards page and the steps such as resetting a
  password or verifying an email now name the tab, so you can tell your tabs
  apart and a screen reader says where you are.
- **The list of rooms in Chat reads the way it looks** (2026-12-28). A
  screen reader now hears each room in the list as it shows: its name, when
  its newest message came, that message, the unread count and whether it is
  open, pinned or muted. The open room’s time and preview are easier to
  read.
- **Small controls are easier to press, and the accessibility check now
  covers WCAG 2.2** (2026-12-28). The sidebar group and theme toggles, the
  quick due days, Clear, Edit labels, the quick time buttons and Saved
  replies are now at least 24px to press with a mouse, and meeting and space
  cards use headings in order.
- **The try-it workspace now has a held meeting and a retrospective to look
  through** (2026-12-28). Try it first now opens on a workspace with a
  meeting that already happened, its notes, the decision recorded in them
  and the issue made from them, and a retrospective with cards, votes and
  one card turned into a decision.
- **Third design review: phone board, comments, files, check ins and
  decision badges** (2026-12-28). A phone board opens on the column with
  work in it, a comment’s name and time no longer overlap on a phone,
  quieter comments and an issue with no files, the board’s name shown in
  full on a phone, check ins say the time the next round opens, and decided
  decisions stand out.
- **Courses: many teams under one instructor, teams formed from a roster,
  and each team’s health** (2026-12-28). An instructor can now make a
  course, link the teams in it with each team owner’s yes, and read every
  team the way a course observer does. Form teams from a roster by skills
  and free times alone, and see four plain signals per team, with no names,
  that the team sees too.
- **A board’s report to hand in, and handing on your work when you join or
  leave** (2026-12-28). Report in a board’s menu makes a printable summary
  of a period: milestones, decisions, finished work, cycles, retrospectives
  and what is open, to print, save as a PDF or download as Markdown. Leaving
  a workspace now offers to hand your open work to a teammate with a note,
  and newcomers get a Catch up page.
- **Publish a signed proof of your work that anyone can check**
  (2026-12-28). From your contribution page you can publish a public page of
  your own counts in one workspace, for a CV or an application. Robis signs
  it with a published key, so anyone can check a downloaded copy without
  asking Robis. It is off until you publish, and you can take it down at any
  time.
- **Decisions from meeting notes, retrospectives, and your own answer in a
  check in** (2026-12-28). Record a decision straight from a line in a
  meeting’s notes. Look back on a cycle or milestone with a retrospective
  whose cards become issues or decisions. In a check in, answer about
  yourself too and see it beside your teammates’ counts, after an optional
  practice round.
- **Fixes from the second look round: the board, issues, contribution and
  Try it first** (2026-12-27). Try it first is now the website’s button for
  everyone, signed in or not. Four board columns fit beside the chat, issue
  details move above the words when space is short, and the contribution
  page leads with its counts. Try Robis now arrives with decisions to look
  at.
- **Search filters, and light formatting in messages and comments**
  (2026-12-27). Search understands from:@name, in:#room, on:BOARD, is:open,
  assignee:me and dates, each shown as a chip you can remove. Messages,
  direct messages and comments show bold, italic, code, quotes and lists.
  The front page leads with Try it first, with Sign in beside it.
- **Documents read as they will look while you write them, and joiners get a
  first-week list** (2026-12-27). Documents now show headings, lists,
  ticking checklists and issue chips as you type, with a toolbar and a /
  menu, while the words stay plain Markdown underneath. Someone who joins a
  workspace gets a short list of first steps that ticks itself as they do
  them.
- **Quick capture reads the whole line: a date, @person, +board, #label and
  !priority** (2026-12-27). Type “Fix login fri @ana +Web #bug !high” into
  quick capture and the issue is filed on Web, due Friday, for Ana, labelled
  bug, at high priority. Each piece shows as a chip under the line, and its
  × puts it back into the title. The team charter names itself once, and
  calendar lines scroll under the glass top bar.
- **The sidebar shows the everyday pages up front, and the top bar is
  frosted glass** (2026-12-27). Feed, Chat, Direct messages, Meetings and
  Spaces now sit at the top of the sidebar, always open, with their counts,
  so nothing everyday hides behind a folded heading. Plan and Know still
  fold below your boards and docs. The top bar is see-through glass that the
  page scrolls under, blurred.
- **Mail stops going to an address that bounces or marks it as spam**
  (2026-12-27). When the server’s operator turns it on, Robis listens to
  Brevo, its mail provider: an address whose mail bounces for good or is
  marked as spam is no longer mailed, and its owner can turn mail back on
  from Account.
- **The landing opens on the black Robis screen again, and scrolls into the
  task screen** (2026-12-27). The landing opens on the dark screen with the
  Robis name and its loose coloured tiles again. Scrolling gathers the tiles
  into the mark, sends the name up into the header and turns the page to
  day, onto the headline, Try it first and the board of cards. The header’s
  glass is lighter, so the page shows through it blurred.
- **The database keeps each workspace’s rows apart, and background jobs read
  no document’s words** (2026-12-27). Wherever one thing in a workspace
  points at another, the database itself now refuses a pointer into another
  workspace, and the background worker reads what a document is (its title,
  board and dates) but never what it says.
- **Private boards** (2026-12-27). A board can be private: only the people
  added to it see it and its issues. Admins see its name in Settings and can
  add themselves, which the board’s people see. Boards stay open to the
  whole workspace unless made private.
- **The landing and How it works show decisions and course mode**
  (2026-12-27). The landing has a fifth tile, for a team working together
  for a course or a project. How it works has a new section on decisions,
  contribution records, check ins, the team charter and course mode: what
  each keeps, who sees it, and what an instructor sees.
- **Course mode, with an observer who sees counts only** (2026-12-27). An
  admin can say a team is for a course. That turns on check ins, offers a
  team charter and lets them make a guest, such as the instructor, the
  observer, who reads counts only for members who said yes. Every look the
  observer takes shows in the team’s activity.
- **A team charter everyone agrees to, and agrees to again when it changes**
  (2026-12-27). An admin can make a document the team charter. Everyone in
  the team sees an I agree button on it, with who has agreed and who has not
  yet. When its words change, earlier agreements stop counting and the team
  is asked again.
- **Team check ins every few weeks, with results as counts and never who**
  (2026-12-27). An admin can turn on team check ins: every few weeks each
  member says what they did, what got in their way and whether each teammate
  did what they agreed. Once the round closes you see how your teammates
  answered about you as counts with their notes, never who said what.
- **The landing says what Robis is on its first screen, and Try it first
  leads** (2026-12-27). The landing’s first screen now shows the headline,
  the line under it and both buttons without scrolling, on a laptop and on a
  phone, over a small board of example issue cards you can drag. Try it
  first is the main button everywhere on the site, since signing up needs an
  invite code for now.
- **Chat tabs show the open room, inbox rows say each thing once, and the
  Feed stays social** (2026-12-27). In the chat, the room you have open is
  now the one that stands out; rooms with new messages are bold with their
  count. Inbox entries no longer repeat themselves, and the Feed no longer
  shows Your day, which lives on Home.
- **A calmer frame: boards first in the sidebar, the chat out of the way, a
  quieter Home** (2026-12-27). The sidebar now starts with your favourites,
  boards and docs, and folds everything else into Talk, Plan and Know, which
  you can open, fold or hide. The chat panel opens by itself only beside a
  board or an issue, narrower on a laptop, and Home’s cards and top bar are
  calmer.
- **Documents sit in the app, and # lines read as headings** (2026-12-27). A
  document now opens inside the app like every other page, with the sidebar,
  the top bar, search and, on a phone, the tab bar. A line starting with #
  reads as a heading as you type it, and the actions on a document sit in
  one More menu beside its title.
- **Boards and issues get to the work sooner** (2026-12-26). A board’s
  header is now two short rows, so its cards start near the top, and on a
  phone it opens on a column with cards in it. A card shows at most three
  marks, the most urgent first. An issue reads title, description, then
  comments, with fewer empty rows around them.
- **How it works shows the newer parts, and the sign-in buttons read
  clearly** (2026-12-26). How it works has a new section of the newer parts
  in four tiles by the job they do, each linked to its entry here. On the
  sign-in and sign-up pages, the Google, GitHub, company sign-in and passkey
  buttons are edged and filled like the fields, in light and dark.
- **A contribution record for each person, in counts, never a score**
  (2026-12-26). A new Contribution page, beside Insights, shows what someone
  did over a period: issues finished and filed, reviews, unblocking,
  documents, decisions, answers, meetings said yes to, meeting notes and
  time logged, each with the events behind it. Nothing is added up or
  ranked, and documents now keep who wrote what.
- **Decisions: what was chosen, why, and where it came from** (2026-12-26).
  A team can now record a decision, DEC-12, with its reasons and the options
  it set aside, from a message, a Space thread, a meeting, an issue or a
  document. Once its owner decides it, its words are fixed, and the page
  checks them against the activity trail.
- **Linking Slack or Discord takes a code, and each app answers one team**
  (2026-12-26). A link from /robis link now needs the short code shown
  beside it, so a link someone else sends you cannot tie their chat account
  to you, and each app answers only the Slack team or Discord server it was
  first used from.
- **Hand an issue to your own coding agent** (2026-12-26). An issue can now
  be handed to a coding agent you run yourself: it picks the work up through
  Robis’s MCP server, reports progress as comments and finishes with a
  summary and its pull request. Robis calls no model and charges nothing for
  it.
- **Sign in with Google, GitHub or your company’s own sign-in**
  (2026-12-26). Where the people who run Robis turn them on, Continue with
  Google, GitHub or your company’s own sign-in sits on the sign-in and
  sign-up pages, and Account has a Sign-in methods section to link and
  unlink them.
- **Feedback page votes need a pass from the page, and new ideas always
  reach the team** (2026-12-26). A vote on a feedback page now needs a pass
  the page gives the browser, and each idea and page takes only so many new
  votes an hour, so a script cannot stuff the count. The team’s list shows
  votes in the last 24 hours and every new idea, newest first.
- **Board news in Slack or Discord, and issues filed from there**
  (2026-12-26). An admin can post a board’s news to a Slack or Discord
  channel, and people can file issues from there by typing /robis new, as
  themselves once they link their account.
- **Email a board to file an issue** (2026-12-26). A board can now have its
  own email address at your domain: a new email becomes an issue, and a
  reply to it becomes a comment, through Cloudflare’s free Email Routing and
  no paid mail service.
- **Issue types, such as bug, feature and task** (2026-12-26). An issue can
  now be a Task, a Bug, a Feature or a type of your own, shown by a small
  icon on its card. A board can use only some types, a board’s field can
  apply to only some, and a type can start each new issue from a template.
- **A board can set its own response times** (2026-12-26). A board can now
  set how long an open issue of each priority may stay open, instead of
  using the workspace’s times. Cards, the issue page and the reminder to the
  assignee follow the board’s own.
- **Start a voice huddle in any chat** (2026-12-26). Start a quick voice
  huddle in a chat room or a direct conversation, with up to six people:
  mute, hold Space to talk, share a screen and pick your microphone. The
  sound goes straight between browsers and nothing is recorded.
- **A public feedback page where people post and vote on ideas**
  (2026-12-26). A board can have a public feedback page: people without an
  account read the ideas you choose to show, vote for them and post their
  own, and each new idea waits in triage. A small What’s new widget puts
  your latest public release notes on your own website.
- **Signals: see which customer problems keep coming up** (2026-12-26). A
  new Signals page groups customer requests by what they are about, with how
  many requests and customers each theme has, the latest one and whether it
  is coming up more, and makes one issue of a theme or adds it to one you
  have.
- **Plan when you will work on each issue** (2026-12-26). Plan my week shows
  your open issues beside your week: drag one onto a time to plan it, move
  and stretch the blocks, and start a timer from one. Only you see your
  plan.
- **See how issues block each other as a graph** (2026-12-26). A board can
  now be shown as a graph: its issues as cards, with arrows from the issue
  waited on to the one waiting, so you can see what holds up what at a
  glance.
- **Voice notes on comments, with the words typed out** (2026-12-26). A
  comment can now be a voice note: record up to five minutes, listen back,
  and where the browser can type out speech, the words become the comment’s
  text.
- **Automations can run on a schedule, from a webhook, and with branches**
  (2026-12-26). An automation can now run every day, weekday or week at a
  time, or every few hours, or when another tool posts to its own webhook
  address, and a rule can say if this, else if that, otherwise something
  else.
- **Boards can have their own fields** (2026-12-26). A board can now keep
  fields of its own on every issue, such as a customer tier, a sprint goal,
  a reviewer or a link to a design.
- **A board can ask for approval before work counts as done** (2026-12-26).
  An admin can set a board to ask for approval: work moved to Done waits in
  In review until an approver approves it or sends it back with a reason.
- **Hill charts for a board’s milestones** (2026-12-26). A board can now
  show its milestones as dots on a hill: uphill while the work is still
  being figured out, downhill once it is being made, with where each dot was
  a week ago.
- **Share a doc by link, and keep drafts to yourself** (2026-12-26). Let
  anyone with a link read a document, without an account, and start a
  document as Only me so nobody else sees it until you publish it.
- **Bring issues straight from Linear or Jira** (2026-12-26). Import issues
  now takes a Linear team or a Jira Cloud project directly: paste a key or
  token, see what it reaches, and bring up to 5000 issues with their
  comments, labels, assignees, sub-issues and links.
- **Boards can have their own statuses** (2026-12-26). A board can now add
  statuses of its own inside the usual five, such as In design inside In
  progress or Won’t fix inside Cancelled, each with its own column.
- **Dashboards that keep the insights you check most** (2026-12-26). Pin the
  Insights views you look at every day onto a dashboard of your own, in your
  own order, and keep it to yourself or share it with the workspace.
- **Estimate in points or sizes** (2026-12-26). A board can now estimate its
  issues in points (1, 2, 3, 5, 8, 13) or sizes (XS to XL) as well as in
  time. Cards, sums and the estimate filter and order follow the board’s
  choice, and switching keeps every estimate already given.
- **A board can wait on another board** (2026-12-26). A board can now wait
  on another board in the workspace, such as Website relaunch waiting on
  Brand refresh, and says so when the board it waits on looks late.
- **Close old issues, including ones already old** (2026-12-26). Close old
  issues on a board can now also take issues that were already untouched
  that long, rather than only counting from the day it was turned on.
- **Bring a deleted issue back from the note** (2026-12-26). Deleting an
  issue now leaves a small note at the bottom of the screen saying it went
  to the Trash, with Restore to bring it straight back and a link to the
  Trash.
- **A Trash for deleted issues** (2026-12-26). A deleted issue now waits in
  the Trash for 30 days, with its comments, labels and files, so it can be
  brought back to its board; after that it is gone for good.
- **Close old issues by themselves** (2026-12-26). A board can now close
  issues nobody has touched in a long while: choose 30, 60, 90 or 180 days,
  and Robis moves what has waited that long in To do to Cancelled, saying
  why in its history.
- **Document templates** (2026-12-26). Keep the words a document starts with
  as a template: write one, or save a doc as one, and New doc offers Blank
  or any of the workspace’s templates.
- **Comment on documents, and follow them** (2026-12-26). Every document now
  has a thread of comments at its foot, with @mentions, and a Follow button
  in its header to hear of each new comment; whoever starts a document or
  comments on it follows already.
- **Automatic cycles** (2026-12-26). A board can now plan its own cycles:
  choose how many weeks each lasts, the day the first starts, any rest
  between them and how many to keep ahead, and Robis keeps them planned and
  moves unfinished work on when one ends.
- **Insights break down by label, priority, person or board** (2026-12-26).
  Insights has a new Break it down section: pick open issues, issues
  finished or the median cycle time, split it by label, priority, person or
  board, and see a ranked list of bars with every value written beside its
  bar.
- **The Done column keeps to the last two weeks** (2026-12-26). A long Done
  column now shows the issues finished in the last two weeks, with the older
  ones a click away under Show 23 older; nothing is archived, and the count
  still says all of them.
- **Favourite boards, documents and saved views** (2026-12-26). Boards,
  documents and saved views can be kept as favourites, in a Favourites list
  of your own in the sidebar, beside the issues you starred.
- **Mark any issue as a duplicate** (2026-12-26). Any issue can be marked a
  duplicate of another from its own page, not only in triage: it closes, and
  the customers who asked for it and the people watching it go to the
  original.
- **A Customers page, and boards filter by customer** (2026-12-26). A new
  Customers page lists who asked for what, most open requests first, and
  opens each to the issues they asked for; a board can show only one
  customer’s issues or put the most requested first.
- **A parent closes when its sub-issues are done** (2026-12-26). A board can
  close a parent issue by itself once every one of its sub-issues is done or
  cancelled, and the grandparent after it.
- **Milestones on a board** (2026-12-26). A board can name the points its
  work is heading for, such as Beta or Launch, each with a day; issues go
  under one, and the board shows how far along each is.
- **Emails arrive in your language** (2026-12-26). With Spanish kept on your
  account, every email Robis sends you now arrives in Spanish: sign-in
  warnings, links, invitations, mentions and both summaries.
- **The Agents page, planning a project and importing issues speak Spanish**
  (2026-12-26). With Spanish chosen under Account, the Agents page, the Plan
  a project wizard and the Import issues page now read in Spanish.
- **Your language follows your account to every device** (2026-12-26). The
  language you choose under Account is now kept on your account, so a phone
  or another computer you sign in on speaks it too.
- **Direct messages, polls and the last everyday screens speak Spanish**
  (2026-12-26). With Spanish chosen under Account, direct messages, polls in
  a room, quick capture, the whiteboard, the empty pages and the small words
  around the sidebar now read in Spanish.
- **Making a board and the labels page speak Spanish** (2026-12-26). With
  Spanish chosen under Account, making a new board, the built-in templates,
  the theme names, the labels page and the camera for a picture now read in
  Spanish.
- **Signing in, signing up and the welcome steps speak Spanish**
  (2026-12-26). With Spanish chosen, or before signing in with a browser set
  to Spanish, the pages for signing in and signing up, the welcome steps and
  the full year in review now read in Spanish.
- **The board’s timeline, templates and cycle details speak Spanish**
  (2026-12-26). With Spanish chosen under Account, the board’s Timeline,
  Templates and Repeats, a cycle’s chart and forecast, the weekly draft and
  a card’s marks now read in Spanish.
- **The palette, shortcuts, notifications and stories speak Spanish**
  (2026-12-26). With Spanish chosen under Account, the command palette, the
  keyboard shortcuts, the card over a name, stories and the photo editor now
  read in Spanish.
- **Choosing a picture speaks Spanish** (2026-12-26). With Spanish chosen,
  picking your profile picture on the account page and in the welcome step
  reads in Spanish: uploading, the camera, the patterns by their colour and
  editing the picture.
- **Automations, Releases and Spaces speak Spanish** (2026-12-26). With
  Spanish chosen under Account, the Automations page, the Releases page and
  every space and thread now read in Spanish.
- **Spanish counts agree with one or many** (2026-12-26). In Spanish, a
  count of one now reads in the singular: “1 vencida”, “1 seleccionada”,
  “Queda 1”, not the plural. A few English lines read better at one too.
- **Security, Activity and Insights speak Spanish** (2026-12-26). With
  Spanish chosen under Account, the security page, the Activity page, each
  line of activity on a profile and the Insights page now read in Spanish.
- **The account page and profiles speak Spanish** (2026-12-26). With Spanish
  chosen under Account, the whole account page, a person’s profile, the
  agents and workspace settings on the People page, and Approve and Decline
  on an agent’s proposal now read in Spanish.
- **The Feed and Home speak Spanish** (2026-12-26). With Spanish chosen
  under Account, the last English on the Feed and on Home now reads in
  Spanish: the end of the new posts, the Saved tab, pictures from rooms,
  Follow and Mute, the poll’s answers and the workspace tiles.
- **Meetings, the calendar and People speak Spanish** (2026-12-26). With
  Spanish chosen under Account, the Meetings page, the People page,
  Workload, your time off and your calendar feed now read in Spanish, beside
  the calendar that already did.
- **The inbox, Search and Saved speak Spanish** (2026-12-26). With Spanish
  chosen under Account, answering from the inbox, the Catch up cards, the
  Search page and the Saved page now read in Spanish.
- **Issues speak Spanish** (2026-12-26). With Spanish chosen under Account,
  an issue’s page and its peek over the board now read in Spanish: its
  properties, sections, comments and every action beside it.
- **Boards speak Spanish** (2026-12-26). With Spanish chosen under Account,
  a board now reads in Spanish: its controls, columns, cards, table,
  shortcuts and every menu a card opens.
- **The top bar and chat speak Spanish** (2026-12-26). With Spanish chosen
  under Account, the bar across the top of every workspace page and the chat
  beside the board now read in Spanish, down to each message’s menu.
- **Documents, initiatives and Triage speak Spanish** (2026-12-26). With
  Spanish chosen under Account, a document’s page, the Initiatives pages and
  a board’s Triage page now read in Spanish, and so do the words of every
  delete confirmation.
- **Initiatives group boards under one goal** (2026-12-26). A new
  Initiatives page in the side bar. Name a goal, add the boards that work
  towards it, and see how many of their issues are closed and how each board
  says it is going, all in one place.
- **People without an account can send a board a request** (2026-12-26).
  Admins can turn on a request form for a board from its Triage page and
  share the link. Anyone with the link can send a title, some details and,
  if they like, an email to be answered at. Each request waits in Triage
  marked From the request form.
- **The footer knows when you are signed in** (2026-12-26). Signed in, the
  footer on the public pages offers Open your workspaces instead of Try it
  without an account and Sign in.
- **Documents can sit inside other documents** (2026-12-26). A document can
  now hold pages, like chapters in a handbook. Each document lists its Pages
  inside with a New page inside button, the trail above the title shows the
  pages it sits in, and Move to… puts it inside another document or back at
  the top level. The Docs list in the side bar shows each page a step in
  under the one it sits in.
- **See which customers asked for an issue** (2026-12-26). An issue now has
  a Requested by list under Related to. Type a customer’s name, and a short
  note of what they said if you like, to record that they asked for it. A
  board card says how many customers asked, such as “3 customers”, so the
  most wanted work is easy to spot.
- **Snooze and reminders understand Spanish** (2026-12-26). With Spanish
  chosen, the snooze and Remind me boxes read in Spanish and understand
  times typed in it: “mañana a las 15:00”, “viernes”, “en 3 días”, “pasado
  mañana” or “la semana que viene”, with or without accents. English times
  work as before.
- **The sandbox banner follows the chosen language** (2026-12-26). With
  Spanish chosen in a sandbox, the banner across the top reads in Spanish
  too: that you are trying Robis, when it is removed, and Create an account,
  End it now and the question before it ends.
- **Resolve targets for each priority** (2026-12-26). Admins can now say how
  long open issues of each priority may take, such as urgent within 4 hours
  and high within a day, under Workspace settings on the People page. A card
  close to its target says “Target in 3h” in amber, one past it says “Past
  target” in red, and the issue page says when it should be resolved by.
  Whoever has the issue hears once when it passes its target.
- **Link issues as related** (2026-12-26). An issue now has a Related to
  list under Blocked by. Type another issue’s key, like WEB-12, to link the
  two when they touch the same thing but neither waits on the other. The
  link shows on both issues, and either side can remove it.
- **Due days and statuses follow the chosen language everywhere**
  (2026-12-26). With Spanish chosen, “Due in 2 days”, “Overdue by 3 days”
  and the status beside an issue, such as “In progress”, read in Spanish on
  Home, on board cards and everywhere else they show. So do Edit home,
  Account and Sign out.
- **The site glides as it scrolls, and the questions come sooner**
  (2026-12-26). On the public pages a turn of the wheel or a trackpad swipe
  now eases the page along instead of stepping it, and the opening on the
  home page takes about half the scrolling, so the questions arrive in two
  turns of the wheel rather than five.
- **Trying Robis looks like signing in, and the intro wears the logo**
  (2026-12-26). The Try it page was the one way in left on a dark page of
  its own. It now sits in the same frame as signing in and signing up, and
  the intro’s top bar shows the same logo as the rest of the site.
- **The public pages are one website: one header and footer that stay put**
  (2026-12-26). Moving between Home, How it works, What’s new, Download,
  Status, Privacy and Terms now changes only the middle of the page. The
  header stays where it is with the new page lit, and the footer links every
  page.
- **How long until a meeting or a poll closes follows the chosen language**
  (2026-12-26). The countdowns on the meetings list and on a poll in a room,
  such as “in 2 hours” or “tomorrow”, now read in Spanish when Spanish is
  chosen.
- **The dark chapter plays by itself, and its questions can be played with**
  (2026-12-26). On the home page, the dark part with the questions now plays
  like a short clip as it arrives, with less scrolling, and the questions
  light up, lean toward the mouse and can be dragged around.
- **Just now follows the chosen language** (2026-12-26). The short time
  beside messages, comments and inbox entries said “just now” in English
  even with Spanish chosen. It now says “ahora mismo”.
- **What’s new scrolls smoothly on a phone** (2026-12-26). The What’s new
  page holds hundreds of entries. Entries off the screen are now left
  undrawn until you near them, and the month headings no longer blur what
  passes under them, so the page scrolls as smoothly as the rest of the
  site.
- **Edit home follows the chosen language** (2026-12-26). With Spanish
  chosen, Edit home (each card’s name and what it shows, the switches and
  arrows, Reset to default, Cancel and Done, the preview, and what a screen
  reader hears as cards move) now reads in Spanish.
- **Your day on Home follows the chosen language** (2026-12-26). With
  Spanish chosen, the Your day card on Home (the plan for the rest of today,
  with meetings at their times and focus blocks for your issues between
  them) now reads in Spanish.
- **Home’s activity river and sparklines follow the chosen language**
  (2026-12-26). With Spanish chosen, the river of activity on Home (its
  tooltip, busiest day, legend, range switch and the summary a screen reader
  hears) and the sparkline on each workspace tile now read in Spanish.
- **Home’s live line follows the chosen language** (2026-12-26). With
  Spanish chosen, the line under the greeting on Home that shows the latest
  change across your workspaces (who opened, updated or commented on what,
  and where), its Earlier list and whether it is connected now read in
  Spanish.
- **Catch me up and Meetings today follow the chosen language**
  (2026-12-26). With Spanish chosen, the Catch me up card on Home (how long
  ago it reaches back, its groups, who filed, moved or finished each issue
  and the column it went to, new comments, mentions and rooms with messages
  waiting) and the Meetings today card (how many are left, under way until
  when, in how many minutes, Join) now read in Spanish.
- **Due while you are away follows the chosen language** (2026-12-26). With
  Spanish chosen, the note on Home that lists issues due on a day you are
  away, its Move to when I am back button, what it says after the move, the
  days it names and its Undo now read in Spanish.
- **Empty cards no longer show the chat pattern through them** (2026-12-26).
  The card that says a place is empty, such as a channel with no messages
  yet, is now solid, so the pattern behind chat no longer shows through its
  words. The check-in note under the Feed post box no longer leaves one word
  alone on its last line.
- **Home greets you in the chosen language** (2026-12-26). With Spanish
  chosen, Home’s greeting (Buenos días), the line under it about who is here
  and what waits on you, the switch between Today and Workspaces, and the
  Needs you and Mentions cards now read in Spanish.
- **Each Inbox entry says who did what in the chosen language**
  (2026-12-26). With Spanish chosen, an Inbox entry’s line (Ana te asignó
  REL-4, Vence hoy:, El ciclo termina mañana) and the words under it now
  read in Spanish, in the Inbox and on the catch-up cards. Names, titles and
  what people wrote stay as written.
- **The Inbox follows the chosen language** (2026-12-26). With Spanish
  chosen, the Inbox’s tabs (Priority, Other, Later), its empty states, the
  line saying what comes first, why each entry is in Priority, Mark all
  read, Undo and the keys under the list now read in Spanish.
- **No invite code? Ask for one** (2026-12-26). While Robis is invite only,
  the sign-up page lets someone without a code ask for one, with their
  address and a line about themselves. The people who run the server see the
  requests on Account and write back with a code.
- **A held tab’s menu follows the chosen language** (2026-12-26). On a
  phone, holding a tab opens a menu of places beside it. Its headings and
  words (Recent searches, New search, Boards and the names read aloud) were
  in English with Spanish chosen. They now read in Spanish.
- **On a phone, Robis moves like an app: a bar that tightens, titles that
  fold up and a swipe back from anywhere** (2026-12-26). The tab bar
  tightens to its marks as you read down and opens out as you head back up.
  A held tab’s menu grows out of it, and Feed and Inbox now have one too.
  The menu pushes the screen aside, a screen’s title folds into the top bar,
  Search’s box sits by your thumb, and a swipe right from anywhere on a
  screen goes back.
- **Search engines get a clearer picture of the site** (2026-12-26). The
  home page’s title in a search result said only Robis. It now says what
  Robis is, each public page names its one address, the home page tells
  search engines what the site and app are, and Google’s and Bing’s
  ownership codes can be set without a code change.
- **Who is away says so in the chosen language** (2026-12-26). Beside a
  name, Robis says when someone is away today and when they are back, or
  away tomorrow. With Spanish chosen it still said this in English, with an
  English day. It now reads in Spanish, day included, in the list of people
  to mention and in the workspace’s member list.
- **New threads, Different shots and mentions on the Feed follow the chosen
  language** (2026-12-26). With Spanish chosen, a new thread on the Feed
  still said who started it in English, the Different shots stack kept its
  buttons and hints in English, and the list of people to mention was named
  in English for a screen reader. All three now read in Spanish.
- **The Feed’s project health, Here now, team’s week and well done cards
  follow the chosen language** (2026-12-26). With Spanish chosen, the cards
  around the Feed (how each project is going, who is here now, the team’s
  week and the people worth a well done) were still in English. They now
  read in Spanish, and so do the well done words they put in the post box.
- **Reactions, polls and the empty Following tab follow the chosen
  language** (2026-12-26). With Spanish chosen, the reactions under a post
  (Celebrate, Helpful and the rest), who gave them, a poll’s votes and the
  empty Following tab were still in English. They now read in Spanish, with
  one or many said by number.
- **Posts on the Feed and their comments follow the chosen language**
  (2026-12-26). With Spanish chosen, each post on the Feed still said Save,
  Comment and Delete in English, and the comment box asked you to Write a
  comment. Each post and its comments now read in Spanish, and the comment
  count says one or many as it should.
- **The Feed’s Replies button, Your day and the weekly check-in follow the
  chosen language** (2026-12-26). With Spanish chosen, the Feed still showed
  the Replies button in the post box, the Your day card and the weekly
  check-in in English. They now read in Spanish, and the count of what else
  is due says one or many as it should.
- **Trying Robis on a phone, the tabs can be put in your order**
  (2026-12-26). The order of the five tabs along the foot of a phone is set
  under Account, Phone tabs. Someone trying Robis for a day could not see
  it, though it is kept on the phone, not the account. It is now offered
  there too.
- **The top of the Feed speaks Spanish** (2026-12-26). For someone reading
  Robis in Spanish, the Feed’s heading, its Following, Everyone and Saved
  tabs, and the box for a new post (Photo, Poll, Story, Post) now follow the
  language chosen. The posts themselves stay in the words their authors
  wrote.
- **The phone’s tab bar speaks Spanish too** (2026-12-26). Someone reading
  Robis in Spanish saw the sidebar in Spanish on a computer, but the five
  tabs along the bottom of a phone stayed in English. They now follow the
  language chosen, as the sidebar does.
- **An unsaved description asks before it is left behind** (2026-12-26).
  Changing an issue’s description and then closing the tab, reloading or
  following a link used to drop the change without a word. Robis now asks
  first, as it already did for a plan not yet on the board.
- **A phone’s keyboard suits issue keys, times and web addresses**
  (2026-12-25). Three boxes now tell a phone what goes in them. An issue key
  like WR-12 types in capitals, a time like 1h 30m is left as typed, and a
  webhook’s address gets the keyboard for addresses without a capital at the
  start.
- **A dead link fits a phone and leads back to its workspace** (2026-12-25).
  The page for an address with nothing at it showed the address on one
  unbroken line, so on a phone a long one pushed the page off the side of
  the screen. It now wraps, and a dead link inside a workspace offers a way
  back to that workspace.
- **An issue shows who else is here, not you** (2026-12-25). At the top of
  an issue, the faces of the people online used to include your own, so on
  your own it read 1 online beside your face. It now shows the others only,
  and Just you when nobody else is online.
- **On a phone, empty places take less room** (2026-12-25). A place with
  nothing in it yet, like the comments on a new issue, says what goes there
  and offers the button that starts it. On a phone that card now has less
  space around it, so the page under it comes sooner.
- **On a phone, logging time starts with the quick amounts** (2026-12-25).
  Under Time spent, a phone showed the quick amounts (+15m, +30m, +1h) and
  then a box for your own amount, a note, a day and Log, two rows on every
  issue. It now shows the quick amounts with Other… beside them, which
  brings up the rest and puts you in the amount box.
- **On a phone, an issue’s empty Attachments and Time spent say less**
  (2026-12-25). On a phone, an issue with nothing attached showed a tall box
  saying to drop a file there or paste a screenshot, neither of which a
  touch screen does. It now says only what you can do there, in a shorter
  box. The note beside Log time, which was cut off as “What on (o”, now
  hints Note.
- **On a phone, Search shows there are more kinds to pick** (2026-12-25).
  The Search page’s seven kinds of result (All, Issues, Documents and so on)
  run past a phone’s edge, and nothing said Spaces and Meetings were there.
  The edge now fades while more lie beyond it, as a board’s columns and
  chat’s rooms do, and the kind you pick is scrolled into view.
- **The Search page offers your recent searches** (2026-12-25). Recent
  searches were offered only by the search box in the top bar, which a phone
  does not show, so on a phone the Search screen started empty every time.
  It now lists your last five searches before you type, one tap to run
  again, with Clear beside them, and its box hint is short enough to fit.
- **A linked issue shows its status** (2026-12-25). A link to an issue,
  shown by its name, now carries the issue’s status as the same coloured dot
  its card has, and a done or cancelled issue reads quieter, so a message
  saying “fixed in WR-4” shows at a glance whether it is.
- **On a phone, a board column no longer repeats its name** (2026-12-25). On
  a phone the tabs above a board already name each column with its count,
  and the column below said To do 3 again. That second heading is now left
  to screen readers, so the first card sits higher.
- **Named links in comments, descriptions and updates too** (2026-12-25). A
  link to one of this workspace’s issues, documents or boards now shows by
  its name everywhere people write in a workspace: issue comments and
  descriptions, checklist items, project updates, a board’s about text and
  profiles, as well as chat and the feed.
- **A link to an issue, document or board here shows its name**
  (2026-12-25). Pasting a link to one of this workspace’s issues, documents
  or boards into chat or the feed used to show the long address and open a
  new tab. It now shows as a small chip with the item’s name, such as WR-4
  Fix the contact form on small phones, and opens in place.
- **On a phone, the Feed’s line under its title fits on one line**
  (2026-12-25). Under Feed, a phone showed What the team has been sharing.
  It ends where you last caught up. over two lines. It now shows the first
  sentence alone, on one line, and a wider screen keeps both.
- **With no stories up, the feed offers one from the post box**
  (2026-12-25). The Feed opened with a whole card for stories even when
  nobody had one, holding only your picture and Add yours, which pushed the
  posts down, most of all on a phone. While nobody has a story up, a Story
  button now sits beside Photo and Poll instead, and the strip comes back as
  soon as anyone posts one.
- **A clear Priority tab says when Other still has something unread**
  (2026-12-25). Inbox opens on Priority, and when nothing there needed you
  it said You’re clear, even while Other held an unread comment and the
  Inbox button showed a 1. It now adds how many are unread in Other, with a
  button to open it.
- **On a phone, a board’s latest update and its Updates button share a
  line** (2026-12-25). Above a board’s columns, the latest project update is
  cut to one line, yet on a phone its Updates button still took a line of
  its own below it. It now sits beside the update there too, and the cards
  start a row higher.
- **On a phone, the sandbox banner says it in fewer words** (2026-12-25).
  Trying Robis on a phone, the note at the top of every page took three
  lines. There it now reads You are trying Robis. It is removed at 09:44
  tomorrow, with Create an account and End it now beside it, in two lines.
- **On a phone, the board’s Mine, Filter and Order share one line**
  (2026-12-25). On a phone the board’s Order list took a line to itself,
  only because it was as wide as its longest choice, Holding up others. It
  is now held a little narrower there, so Mine, Filter and Order sit on one
  line and the cards start higher.
- **On a phone, the demo board’s invitation to try a second tab is shorter**
  (2026-12-25). Trying the demo on a phone, the invitation to open the board
  in a second tab, with its three numbered steps, stood taller than
  everything else above the cards. Now it says what it is and offers the
  button, and the steps appear once the second tab is open, when they are
  what to do next.
- **On a phone, an issue’s words come before its settings** (2026-12-25).
  Opening an issue on a phone showed eleven rows of settings, from status to
  template, and the description began below the first screen. Now the
  settings fold into one line, such as In progress · Urgent · Visitor · Due
  today, and Details opens every row.
- **Board cards count their checklists, as they were meant to**
  (2026-12-25). Since checklists came in on 7 December, a card was meant to
  show how many items were ticked, such as ☑ 2/4. It never did on the board,
  because the board’s list of issues leaves descriptions out. The server now
  counts each checklist and sends just the count.
- **The demo’s first issues open with words in them** (2026-12-25). Every
  issue in the demo opened on an empty description, so a visitor never saw
  what a written one looks like. The urgent bug is now written in the demo’s
  own bug template, and the navigation issue holds a checklist with two of
  four items ticked, so its card shows the count.
- **Cards name their labels instead of showing only a coloured dot**
  (2026-12-25). A label on a board card was a coloured dot, named only when
  the pointer rested on it, so on a phone or for anyone who cannot tell
  colours apart it said nothing. Each card now names up to three labels
  beside their dots, then says how many more.
- **Apostrophes are curly everywhere, and a straight one typed in a search
  still finds them** (2026-12-25). About a hundred and twenty bits of text
  still used a straight apostrophe, most of them on What’s new, along with
  the header’s What’s new link and a few hints in the app. All are curly
  now, and the search boxes treat the two the same.
- **A year in review is offered only to someone who was there for the year**
  (2026-12-25). Someone trying Robis for an hour was told their year in
  review was ready. The feed now offers it only to accounts made at least
  thirty days before the year ends.
- **The demo has a space with a question waiting for an answer**
  (2026-12-25). Spaces was empty in a demo workspace. It now arrives with
  Relaunch questions: one of the relaunch plan’s open questions, waiting for
  someone to answer it, and a tip.
- **The demo’s issues carry labels, so you can see them and narrow the board
  by one** (2026-12-25). A demo workspace had no labels, so its cards showed
  none and the board’s label filter had nothing in it. It now arrives with
  three, Bug, Copy and Design, each described, on eight of its nine issues.
- **The demo’s open work has due days and some of it is yours, so Today and
  the Timeline show something** (2026-12-25). A demo workspace arrived with
  no due days and nothing assigned, so its Timeline, Calendar and Today were
  empty. Its six open issues now fall due over the next two weeks, starting
  with the urgent one today, and four of them are yours.
- **The table’s Sort by and Group by sit side by side beside the chat**
  (2026-12-25). With the chat open, the board’s table lists issues and
  offers Sort by and Group by. Each box stretched across the whole page and
  the two started at different places; now they sit side by side, lined up,
  and stack only on a phone.
- **An issue’s sections share one heading style, and Blocked by suggests a
  key from your board** (2026-12-25). Sub-issues, Attachments, Pull requests
  and In chat now have headings the size and colour of Description, Blocked
  by and Comments, and the Blocked by box suggests a key from the issue’s
  own board, such as WR-12, instead of REL-12.
- **Columns have one name everywhere** (2026-12-25). The board said “In
  Progress” and “Todo” while Saphi, the landing and the stuck marks said “In
  progress” and “To do”. Every screen now uses one set of names: To do, In
  progress, In review, Done and Cancelled.
- **Spaces and Feed open like every other page** (2026-12-25). The Spaces
  and Feed titles were a step smaller and sat higher than on Releases,
  People, Insights and the rest of the sidebar pages. They now match: same
  title size, same lead line, same space above.
- **An empty Saved page says how to fill it** (2026-12-25). With nothing
  kept yet, the Saved page now says “No saved messages yet” and tells you to
  choose Save on a chat message or star an issue, in plain words.
- **Every line of activity reads as a sentence** (2026-12-25). Sixty-eight
  kinds of activity, from labels and logged time to releases, workflows and
  imports, showed their internal names such as “project.demo_filled”. Each
  now reads as a short sentence.
- **The demo document shows its contents** (2026-12-25). The demo
  workspace’s “Relaunch plan” now writes its title and sections as headings,
  so its contents list appears, and a document’s History button lines up
  with the status above it.
- **Chat bubbles keep off the edges** (2026-12-25). In a room or a direct
  conversation, messages now keep a margin from the sides that grows with
  the width, so on a wide screen they no longer run to the edges.
- **The calendar’s hours follow your clock** (2026-12-25). The hours down
  the side of the calendar now follow your clock, “9 AM” or “09:00”, and the
  time now beside them shows in full.
- **Adding an agent reads top to bottom** (2026-12-25). The form for adding
  an agent on People now puts its name and role on one line, what it does as
  a list under “What it does”, then the button.
- **People leaves out placeholder addresses** (2026-12-25). The list of
  members no longer shows an address that can never receive mail, such as
  the long placeholder a demo visitor has.
- **Meetings’ two buttons sit side by side** (2026-12-25). On a wide screen,
  “Schedule a meeting” and “Import from an .ics file” now sit side by side
  at their own width, not as two bars across the page.
- **The team’s week reads number first** (2026-12-25). Each count in “The
  team’s week” on the feed now shows its number above its words, so a tile
  reads “1 document changed”.
- **The feed’s “waiting” mark sits by its tab’s name** (2026-12-25). The
  small mark on the feed’s Everyone tab, for something waiting there, now
  sits just after the word instead of in the tab’s far corner.
- **An empty room says so quietly** (2026-12-25). A room with no messages
  yet shows a small card in the middle of the conversation, not a wide band
  across it.
- **Find a room from the top of the list** (2026-12-25). The list of rooms
  on the Chat page has a “Find a room” box: type part of a room’s name or
  topic and the list narrows to match.
- **A room you wrote in last says “You”** (2026-12-24). In the list of rooms
  and a room tab’s preview, your own newest message now reads “You: …”
  instead of your name, as chat apps list it.
- **Chat has a page of its own, laid out like a chat app** (2026-12-24).
  Chat is now in the sidebar. On a wide screen it lists every room down the
  left with its newest message, and the open room has a proper header. In
  every room, a person’s face now sits beside the first of their messages,
  level with their name.
- **A poll closing at a time you pick starts at a real time** (2026-12-24).
  Choosing “At a time I pick” for when a poll closes showed an empty field
  reading “mm/dd/yyyy, --:--”. It now starts at nine tomorrow morning, ready
  to change or keep.
- **Two more day fields say what they are for** (2026-12-24). Adding a day
  off and asking for something from a chat message both had a day field that
  showed only “mm/dd/yyyy”. They now read “Pick a day” and “No day yet”,
  like the due and release fields.
- **The day field for a release says what it is for** (2026-12-24). Planning
  a release, the day field showed only “mm/dd/yyyy”, with nothing saying
  what the day was. It now reads “Aim for a day”, the same way an issue with
  no due day says “No due day”.
- **Cycles and releases name their days plainly** (2026-12-24). On an issue,
  the Cycle and Release lists said their days as “2026-12-07 to 2026-12-20”,
  and were cut off. They now read “Cycle 1 (7 Dec to 20 Dec)” and “Design
  1.0 (aimed at 18 Jan)”, in your language, with the year only when it is
  not this one.
- **An issue with no due day says so** (2026-12-24). An issue without a due
  day showed the browser’s own “mm/dd/yyyy” in its Due row. It now says “No
  due day”, as quietly as “None” and “No labels” beside it. Click it or use
  the calendar to pick a day, or tap Today, Tomorrow or Monday.
- **Every part of the landing’s answer card is readable** (2026-12-24). On
  the landing’s answer card, the parts not answering the question in view
  were faded so much that their small grey labels were hard to read. They
  now stay at full colour and step back by size, while the part that answers
  still lights up in lime.
- **The questions on the landing play like a short clip** (2026-12-24). On
  the dark part of the landing, the sentence starts on its own, your first
  scroll plays the questions in with a light running across them by itself,
  and scrolling on finishes the sentence. Less scrolling, and it fits a
  short laptop screen.
- **An issue’s title is its page heading again for screen readers**
  (2026-12-24). On an issue you can edit, the title was a heading made to
  act as a button, so screen readers stopped treating it as the heading. It
  is now a heading holding a button, and clicking it still lets you rename
  the issue.
- **A shorter, plainer landing page** (2026-12-24). The landing now tells
  the story in a few screens: what Robis is for, what it does, how to start
  in three steps and a few plain questions. The hands-on demos, the full
  list of what it does and the engineering questions moved to How it works.
- **See further back on the Activity page** (2026-12-24). The Activity page
  stopped at twenty lines. Show more now adds twenty at a time until the
  latest hundred changes kept there are all showing.
- **A burst of edits is one line on the Activity page too** (2026-12-24). On
  a workspace’s Activity page, several edits or moves one person makes to
  the same issue within ten minutes of each other now read as one line with
  a count, so the twenty lines shown reach further back.
- **A burst of edits is one line in an issue’s history** (2026-12-24). When
  one person makes several edits or moves to an issue within ten minutes of
  each other, its history shows them as one line naming everything they
  changed, instead of a stack of near copies.
- **Every public page names itself in its tab** (2026-12-24). How it works,
  What’s new, sign in and finishing a sign-up each had a tab that said only
  Robis. Each now names its page, and the sign-in tab follows a switch to
  creating an account.
- **File a checked title on a real board** (2026-12-24). After Catch the
  duplicate checks a title, File it on a board starts a sandbox for a day
  whose board opens with that title in the new issue field, where the same
  model checks it against the demo board’s own issues.
- **Try a rule from the landing on a real board** (2026-12-24). After Make a
  rule acts on the sample issues, Use this rule starts a sandbox for a day
  whose rules page opens with the same rule filled in, to see what it would
  have done on the demo board’s last two weeks.
- **Build a drafted plan on a board** (2026-12-24). Under a plan drafted on
  the landing, Build it on a board starts a sandbox for a day whose planner
  opens with the same description, ready to assign the tasks and put them on
  a board.
- **A mistyped address is offered the page it meant** (2026-12-24). When an
  address is a near miss for a public page, such as /whatsnew or /dowload,
  the not-found page now asks whether you meant that page and links to it.
- **The site search finds the things to try** (2026-12-24). Make a rule,
  Catch the duplicate and Plan a project are now in the site search, and a
  link to any of them lands on it before its code has loaded.
- **Try the duplicate finder and the planner on the landing** (2026-12-24).
  Two new spots on the landing run the real models: type an issue title to
  see which sample issues the duplicate finder flags, or describe a small
  project to see the plan the planner drafts.
- **Make a rule, on the landing** (2026-12-24). The landing now lets you
  build an automation rule and watch it act: pick a condition and an action,
  file five sample issues, and see which cards the rule changes and why it
  left the others alone.
- **Two windows, one board, in the sandbox** (2026-12-24). The one-day
  sandbox now invites you to open its board in a second window, move a card
  in one, and watch it arrive in the other, with a note when it does.
- **A page for addresses with nothing at them** (2026-12-24). A mistyped or
  old link now lands on a page of its own instead of the bare default: it
  shows the address you asked for and the likeliest ways back.
- **Search the public pages from the keyboard** (2026-12-24). Cmd K, Ctrl K
  or a slash now opens a search over the public pages: the pages themselves,
  every part of Robis, the common questions and what shipped lately, each
  one a press of Enter away.
- **Cut the wire on the landing itself** (2026-12-24). The hands-on offline
  demo from How it works is now on the landing too: edit a card, cut the
  network, keep typing while Mia does, and watch both edits merge when you
  join it again.
- **Shipped lately, on the landing** (2026-12-24). The landing now ends with
  the three newest things that shipped, in the changelog’s own words and
  dates, each opening its entry and how it was checked.
- **No line between the dark opening and the page below** (2026-12-24). The
  tile columns that rise out of the dark opening now fade into the page
  below, with no hard line at their feet, on large screens and phones.
- **A new profile picture shows in your account history** (2026-12-23).
  Changing your profile picture is now listed in your account history, so a
  picture you did not change yourself is easy to spot.
- **Phones get the row of tile columns too** (2026-12-23). On phones and
  small windows, the dark Robis opening now ends on the same row of tile
  columns, which sway as you scroll past, in place of a grey blur.
- **Day rises over the landing as a row of tile columns** (2026-12-23).
  Scrolling from the dark Robis opening to the page below now raises day as
  a row of paper columns, each capped with a tile of the mark, rising and
  falling at its own pace.
- **The waiting steps on How it works read clearly** (2026-12-23). On How it
  works, the steps beside the one being read are now quieter in colour
  instead of faded, so their words stay readable.
- **The Direct page says when direct messages are off** (2026-12-23). An old
  link to direct messages in a workspace that has them off now says they are
  off, and shows whoever may turn them on the way to the switch.
- **Going back from a workspace no longer repaints the public pages**
  (2026-12-23). Going back from your workspace to the landing page or the
  sign in page now shows them in their own colours, not in your workspace
  theme.
- **Chat leaves the page room on a smaller window** (2026-12-23). On a
  laptop sized window, the chat beside the page now narrows so the page
  keeps room for itself, instead of hiding its right side.
- **Still pages report their first paint again** (2026-12-23). Quiet pages
  such as Privacy and the guides now tell the browser they have drawn their
  words as soon as they have, so speed checks and search engines see a fast
  page.
- **The How it works heading reads clearly on the light page** (2026-12-23).
  The quieter lines of the big heading on How it works were a shade too
  faint on the light page. They are a little darker now.
- **The example card on the landing reads clearly when a part is lit**
  (2026-12-23). The small labels on the landing page example issue card were
  a shade too faint on the lime of a lit part. They are darker now and read
  clearly on lime and on white.
- **A board with more columns than fit fades at the edge** (2026-12-23).
  When a board has more columns than the room beside it, its edge now fades
  where more columns wait, as the chat room tabs already did, so it is plain
  that the board scrolls sideways.
- **The chat panel no longer hides the end of a board** (2026-12-23). With
  the chat panel open beside a board, the last column was cut off under it.
  Now the columns narrow a little to fit, and a board too wide for the room
  scrolls sideways within itself.
- **Each reading page now has a look of its own** (2026-12-23). What’s new,
  How it works, Status, Download, the guides, and the privacy and terms
  pages no longer share one template. Each has its own layout and one faint
  background of its own, with the same header, footer, type and lime marks.
- **Signing in and signing up have a look of their own** (2026-12-23). The
  pages for signing in, signing up, a forgotten password and confirming an
  address now share one look: the form on white paper, and beside it a dark
  panel of lime rings with one line about the step.
- **Everything around the work has a quiet field of marks behind it**
  (2026-12-23). The landing’s Everything around the work section now has a
  faint field of the app’s own small marks behind it: a room’s #, a day, a
  message and a done box, a few of them in lime.
- **A tab left open across an update loads the next page cleanly**
  (2026-12-23). A Robis tab opened before an update no longer half-loads the
  next page after it. The first click after an update loads that page in
  full, with the new version.
- **A mention sent to several rooms is one notice, not one a room**
  (2026-12-23). Someone named in a message sent to several rooms at once now
  gets one notice, not one for each room. It opens the message in the first
  room and says how many more rooms the words went to.
- **Send one message to several rooms at once** (2026-12-23). Also send to,
  under a room’s message box, picks up to nine other rooms for the next
  message. The same words land in each of them as a message of their own,
  all together or not at all.
- **Reply to a mention straight from the inbox** (2026-12-23). A mention, a
  comment on your issue, a reply in a space, an ask in chat or a direct
  message now has Reply in the inbox, or R from the keyboard: the answer
  goes where it was said, the entry is marked read and See it there opens
  the answer.
- **Pause everything on the landing page that moves by itself**
  (2026-12-23). The landing page’s header now has a Pause motion button. One
  press holds everything that moves on its own, from the opening’s drifting
  tiles to the progress lines that move the panels on, and the page
  remembers it on the next visit.
- **A soft light follows the pointer across the landing tiles**
  (2026-12-23). On the landing page, a mouse moving over the feature tiles
  and the rest-of-Robis panel now carries a faint light with it, and the
  edge of a tile brightens a little where the pointer is near.
- **Drag the catch-up cards with a mouse** (2026-12-23). On a computer, the
  top card of "Catch up one at a time" can now be dragged with a mouse or a
  pen just as a finger swipes it: right for done, left to snooze, up to
  open, and a short drag springs back.
- **A heads-up before a meeting starts** (2026-12-23). About ten minutes
  before a meeting you are in starts, your inbox says so, such as "Design
  review starts in 10 minutes", with Join when the meeting has a link. Every
  week of a repeating meeting gets its own.
- **Add an issue right where it goes on the board** (2026-12-23). On a board
  ordered by hand, point at the gap between two cards and a thin line with a
  + appears: press it, type a title and press Enter, and the issue lands in
  that column at exactly that place, for everyone, offline too.
- **Catch up one card at a time** (2026-12-23). The Inbox page offers Catch
  up one at a time: every unread entry as a card in a stack, what needs you
  first. Swipe right for done, left to snooze till tomorrow, up or tap to
  open it, with buttons and keys for the same.
- **Issues open out of their card** (2026-12-23). Opening an issue from a
  board card or a table row now grows the card into the issue, its title
  flying up to the heading, and closing it shrinks it back into the same
  card.
- **Polls in chat rooms** (2026-12-23). Start a poll from the message box in
  any room: a question, two to ten answers, one pick each or more if you
  allow it, and a closing time if you want one. Everyone in the room votes
  and sees the count change as votes come in.
- **Remind me if no one answers** (2026-12-23). On a chat message of your
  own, in a room or a direct conversation, you can ask to be reminded in an
  hour, in three hours or tomorrow at 9:00 if nobody answers. If someone
  does first, the reminder quietly goes.
- **Direct messages in bubbles too** (2026-12-23). Direct messages now look
  and move like the team chat: your messages in lime bubbles on the right,
  theirs on the left, ticks and "Read by" on yours, and the Robis wallpaper
  behind them.
- **The answers open in one move, on an issue card you can ask**
  (2026-12-23). On the landing page the dark chapter now ends with a lime
  circle that opens over the answers, the heading rising inside it, and the
  screenshots gave way to an issue card that lights up the part each
  question asks about.
- **The rest of Robis plays one part at a time** (2026-12-23). The landing
  page’s "And the rest of what a team needs" now shows one part at a time,
  large, and moves on by itself, with every part’s name as a pill under it,
  instead of a grid of twenty cards.
- **Quick look in the command palette** (2026-12-23). In the command
  palette, Right arrow on an issue, a document or a person opens a pane
  beside the list that shows it, and Left arrow or Escape closes it.
- **Share free time from the calendar** (2026-12-23). Share free time on the
  calendar lets you drag over open time in the week and copy it as one line,
  such as "Tue 14:00 to 16:00, Wed 10:00 to 11:00 (Europe/London)".
- **Chat in bubbles, with a colour for each person, read receipts and a
  Robis wallpaper** (2026-12-23). Team chat now reads like a messaging app:
  your messages in lime bubbles on the right, everyone else on the left with
  their name in their own colour, ticks and "Read by" on yours, and the
  Robis mark as a faint wallpaper behind it all.
- **A calm "You’re clear" when the inbox’s Priority tab is empty**
  (2026-12-23). When nothing is left in the inbox’s Priority tab, it now
  shows a tick and "You’re clear" with what lands there next, instead of one
  grey line.
- **A card for issue keys in chat** (2026-12-23). Resting the pointer on an
  issue key in a chat message, or reaching it with Tab, now shows a small
  card with the title, status, assignee, due day and a Blocked mark.
- **Questions that play like a clip, answers that slide open, and the rest
  of Robis at a glance** (2026-12-23). The questions a team asks all day now
  play in by themselves and a glow moves along them as you scroll, the
  answers slide open, and a new grid shows every other part of Robis, which
  you can narrow to one group.
- **The name leads the opening, and the board takes a hand** (2026-12-23).
  Robis now stands large at the left of the first screen and wakes under the
  pointer, with its R in loose pieces beside it, and the tiles on the board
  can be dragged from lane to lane.
- **Scenes instead of screenshots, a bigger board, and questions as coloured
  tabs** (2026-12-23). The landing page shows what Robis does in four small
  scenes that play on their own, the board under the promise fills the lower
  half of the screen, and the questions sit in a stack of coloured tabs.
- **Your day waits for the morning** (2026-12-23). Opened in the small
  hours, Your day on the home now plans from nine instead of filling the
  night with focus blocks, and it shows the first five with the rest a click
  away.
- **A new mark, a night-to-day opening, and pages that move on by
  themselves** (2026-12-23). Robis has a new logo, an R built from four
  coloured tiles, and the landing page opens at night with the name alone,
  then docks it into the header as day rises over the page.
- **Paper: a white Robis, and a landing page with some life in it**
  (2026-12-23). New workspaces start on Paper, off-white with black words
  and lime marks, and the landing page now runs from a moving tile mosaic
  through a dark chapter of questions into the real app.
- **Lime instead of blue, and a landing page that tells one story**
  (2026-12-23). The blue accent is gone: Robis is now black with a bright
  lime, and the landing page follows one issue from filed to done instead of
  ten separate sections.
- **A colour family in the workspace: tinted home cards, boards, people and
  meetings** (2026-12-23). The signed-in app now speaks six tints: home
  cards carry a coloured title band, boards and people get a colour of their
  own, and meetings on the calendar are solid blocks.
- **Small questions, answered, and a stack of bright cards on the landing
  page** (2026-12-23). A new chapter turns nine everyday questions into the
  answers Robis keeps on the work, as you scroll, and the list of other
  features is now a pile of bright cards.
- **A calmer workspace: a shorter board header, the issue page in the frame,
  a plainer home** (2026-12-23). The board header is two rows, each column
  has one options button, the issue page keeps the sidebar with its details
  in a rail, and the home drops the moving backdrop.
- **Move to when I am back says which issues cannot move** (2026-12-23).
  When some issues do not move, the home now says which are no longer yours
  to change and which may move on a second try, instead of asking you to try
  them all again.
- **One header and a plainer first screen on every public page**
  (2026-12-23). The landing page shows what Robis is and how to start under
  the name straight away, and every public page shares one header, one set
  of links and one look.
- **Keyboard hints read once, and quieter details in the app** (2026-12-23).
  Buttons with a key say it to screen readers once instead of reading the
  keycap aloud, loading boxes say they are loading, and the browser bar
  takes the colour of your theme.
- **A blocker declined in triage frees what waited on it** (2026-12-23).
  Declining an issue in triage, or marking it a copy, now tells whoever has
  the work it was blocking that they can start, as cancelling any other
  issue does.
- **Every public page reread for slogans** (2026-12-23). The landing page,
  the start slides, How it works, the download page, sign-in mail and error
  messages now say plainly what happens, without slogans or promises nobody
  can keep.
- **Plainer words on the landing page** (2026-12-23). Three lines on the
  landing page now say what they mean instead of reaching for a slogan: the
  speed figure, the sync paragraph and the decisions heading.
- **Cobalt in place of indigo** (2026-12-23). The default look trades its
  indigo for cobalt: the Midnight and Daylight themes, the logo, the app
  icons and the landing page’s field.
- **Rename a saved view** (2026-12-23). A saved view can now be renamed in
  place: Rename beside the view in use, where before it had to be deleted
  and saved again.
- **Open a saved view from the palette** (2026-12-22). On a board, the
  command palette now offers its saved views: Open a saved view lists them,
  and typing a view’s name finds it straight away.
- **Saved views keep their layout** (2026-12-22). A saved view now keeps how
  the board was laid out as well as its filters: board, table or timeline,
  the order, and the table’s sort and grouping.
- **Saved views keep every filter** (2026-12-22). A saved view now keeps
  every filter it was saved with, including cycle, release, stuck, blocked,
  due and estimate, where before only status, priority, person and label
  were kept.
- **Choose the table view’s columns** (2026-12-22). Columns above a board’s
  table view now hides the columns a board does not use, such as Estimate or
  Cycle, kept per board on this device.
- **Fold a group in the table view** (2026-12-22). A group in the board’s
  table view now folds to its heading, kept per board on this device, and
  the heading shows the group’s estimate total.
- **Group the table view** (2026-12-22). A board’s table view can now be
  split into groups by status, priority, assignee or cycle, each with a
  heading and how many issues it holds.
- **Change an automation rule** (2026-12-22). An automation rule can now be
  changed in place: Edit opens it in the same form it was written in, and
  Try it works there too before saving.
- **The sandbox says what it cannot do before you try** (2026-12-22). In a
  visitor sandbox the Automations page now says up front that rules cannot
  be added there, instead of after a filled-in form is sent, and a rule’s
  buttons say when they fail.
- **The demo workspace comes with an automation** (2026-12-22). A new demo
  workspace, and the visitor sandbox, now has one automation rule that has
  already run, so its Automations page shows what a rule does.
- **See what an automation did** (2026-12-22). Each rule on the Automations
  page now opens to its last runs: what it did, to which issue, when, and
  why when it failed.
- **Try an automation before adding it** (2026-12-22). A new automation rule
  can be tried on the last two weeks first: Robis says how often it would
  have acted, and on which issues, without changing anything.
- **Pin a comment to the top of an issue** (2026-12-22). A member can pin
  one comment to the top of an issue, so the answer a long thread came to is
  the first thing anyone reads.
- **Change your email address** (2026-12-22). Your account page can now move
  your account to a new email address: a link goes to the new one, and the
  old one is warned with a way to stop it.
- **An email when how you sign in changes** (2026-12-22). A new password,
  two-factor turned on or off, new recovery codes, a passkey added or an API
  token made: each is emailed to you, with a link to undo every way in if it
  was not you.
- **Rename a passkey** (2026-12-22). Each passkey on your account page has
  Rename, so “Phone” can become “Work phone” without removing it and adding
  it again.
- **Sign out one session** (2026-12-22). Each other browser in Active
  sessions has its own Sign out, so a lost phone can be signed out without
  signing out everywhere else.
- **Find a setting on your account page** (2026-12-22). Your account page
  opens with Jump to a setting, its sections now sit in four groups, and the
  command palette finds every one of them by name.
- **Download a copy of your account** (2026-12-22). Your account page can
  hand you one JSON file with the details Robis keeps on your account, after
  your password.
- **The worker and the live gateway no longer read password hashes**
  (2026-12-22). The two background services that look people up may read
  every column of an account but the password hash, which only the API
  needs.
- **An email a week before a token stops** (2026-12-22). When one of your
  personal access tokens is a week from stopping, you get one email naming
  it, so a script that uses it can get a new one in time.
- **Keep a token to the workspaces it is for** (2026-12-22). A personal
  access token can be kept to some of your workspaces; anywhere else it is
  refused as if it were no token.
- **Move an issue to when its assignee is back** (2026-12-22). On an issue
  whose assignee is away on its due day, one click moves the day to the
  first working day they are back.
- **Board cards say when the assignee is away on the due day** (2026-12-22).
  An open card whose assignee said they are away on its due day carries an
  Away mark beside the date.
- **Move what falls due while you are away** (2026-12-22). One button on the
  home page moves each of your issues due on a day away to the first working
  day you are back, with Undo.
- **Issues due to you in your calendar app** (2026-12-22). Your calendar
  feed can carry the open issues assigned to you, each as an all-day event
  on its due day.
- **Workload says who is away this week** (2026-12-22). Each person’s load
  in Insights says how many working days they are away in the week ahead.
- **See what falls due while you are away** (2026-12-22). Needs you, on the
  home page, says which of your issues are due on a day you said you are
  away.
- **Pause pushes until you are back** (2026-12-22). On a day you said you
  are away, pausing pushes offers “Until I am back”, which ends at nine in
  the morning of your first working day back.
- **Know who is away before you write to them** (2026-12-22). A direct
  conversation says when someone in it is away, and the people suggested for
  an @mention say so too.
- **See who is away on the People page** (2026-12-22). The People page marks
  who is away today, and when they are back, or away tomorrow.
- **See who is away when you assign and date an issue** (2026-12-22). The
  assignee list on an issue says who is away today or tomorrow, and an open
  issue’s page says when its assignee is away on the day it is due.
- **Plans work round days away** (2026-12-22). A new plan dates each
  person’s tasks round the days they said they are away, and says whose days
  it worked round.
- **Say when you are away** (2026-12-22). Add your holiday and other days
  away on your account page; your teammates see who is away on the calendar
  and when they point at your name.
- **Keep the workspace’s days off in one place** (2026-12-22). An admin
  lists the workspace’s public holidays and other days off once; the
  calendar marks them, new plans start with them and due days moved along
  with what they wait on step over them.
- **Move what waits on an issue when its due day slips** (2026-12-22).
  Moving an issue’s due day later offers to move the issues waiting on it by
  the same number of working days, once you have seen which.
- **See when each sub-issue is due and who has it** (2026-12-22). An issue’s
  list of sub-issues now shows each one’s due day and who has it, and counts
  those running late beside how many are done.
- **Plan a project from a description of the app** (2026-12-22). Describe
  the app and who is building it, answer a few questions, and get the tasks,
  who does each, what waits for what and a finish day, to change before it
  goes on the board as an issue with its tasks as sub-issues.
- **Move between meetings on the calendar with the arrow keys**
  (2026-12-22). With a meeting on the calendar in focus, the arrow keys go
  to the meeting above or below it that day, or on the nearest day beside
  it.
- **A message of emoji alone is shown large** (2026-12-22). In chat rooms
  and direct messages, a message of one to three emoji and nothing else is
  now shown larger.
- **Join a meeting from its card on the calendar** (2026-12-21). A meeting’s
  card on the calendar now has a Join button when the meeting has a link,
  until the meeting is over.
- **Join the meeting starting now from the palette** (2026-12-21). When a
  meeting with a join link is under way or about to start, the palette
  offers Join first, saying how soon.
- **M starts a new meeting on the calendar** (2026-12-21). On the calendar,
  M opens a new meeting, as C does in Google Calendar, for anyone who may
  schedule one.
- **Every room in one list when the tabs run out of room** (2026-12-21).
  When a workspace has more rooms than fit across the chat, a small arrow
  after the tabs lists them all, with what waits in each.
- **Alt-Up and Alt-Down move between chat rooms** (2026-12-21). With the
  chat open, Alt-Up and Alt-Down open the room before or after this one,
  along the tabs, as in Slack.
- **The time now beside the calendar’s hours** (2026-12-21). On this week’s
  calendar the time now sits in the column of hours, level with its red
  line, so it no longer covers a meeting.
- **The calendar’s week on one screen** (2026-12-21). The calendar’s week
  now fits on one screen: it shows the working day, widened for early or
  late meetings, and folds busy due days under +N more.
- **Go straight to any week from a small month** (2026-12-21). The
  calendar’s title opens a small month to jump to any week, and the week now
  slides in from the side it came from.
- **Draw a meeting on the calendar, answer it from its card** (2026-12-21).
  Press and drag on empty time in the calendar to make a meeting, and open
  any meeting as a card to answer yes, maybe or no.
- **Chat rooms as tabs, with #general always first** (2026-12-21). Every
  chat room is now a tab along the top of the chat: #general first, then the
  rooms you pin, then the ones with messages waiting, in colour with a
  count.
- **Stop watching a board from the inbox** (2026-12-21). A notice that a
  board you watch has a new issue now offers to stop watching that board,
  right there.
- **The sidebar marks the boards you watch** (2026-12-21). Boards you watch
  now show a small eye beside their name in the sidebar.
- **Leaving a workspace ends your board watches there** (2026-12-21). When
  you leave a workspace, or are removed, the boards you watched there are no
  longer watched.
- **See every board you watch in one place** (2026-12-20). Your account page
  now lists the boards you watch, with a way to stop watching each one.
- **Watch a board from the command palette** (2026-12-20). On a board, the
  command palette now offers Watch, or Stop watching, by the board’s name.
- **Say what a board is for** (2026-12-18). A board can now carry a line or
  two under its name on what it is for, written by any member and read by
  everyone.
- **Watch a board to hear of new issues** (2026-12-17). A Watch button on
  each board tells you of every issue that arrives on it, filed straight
  onto the board or accepted from its triage.
- **Insights shows where work waits** (2026-12-17). Each board’s card on
  Insights now gives the median time its finished issues spent in progress
  and in review.
- **See how long an issue spent in each status** (2026-12-17). Under an
  issue’s status, the line saying how long it has been there now opens to
  the time it has spent in each status, all told.
- **B goes to Blocked by on an issue** (2026-12-17). On an issue’s page, or
  in its peek over the board, pressing B now jumps to Blocked by, ready to
  type the key of what it waits on.
- **Your blocked work is marked on the home page** (2026-12-17). Issues of
  yours on the home page that still wait on another now carry the same
  Blocked mark as on the board.
- **Hear when an issue of yours becomes blocked** (2026-12-17). When someone
  makes an issue given to you wait on another, you now hear what it waits
  on, with a link to it.
- **Agents read what an issue waits on** (2026-12-17). An agent reading an
  issue through the MCP server now also learns what it waits on, what waits
  on it, and where a chain of waiting starts.
- **See when a blocker is due after your issue** (2026-12-17). On an issue
  with a due day, anything it waits on that is due later is now marked Due
  later, so a date that cannot hold shows early.
- **Order a board by what holds others up** (2026-12-17). Boards can now be
  ordered by Holding up others, so the cards that free the most waiting work
  sit at the top of each column.
- **See where a chain of blocked work starts** (2026-12-17). When what an
  issue waits on is waiting too, the issue page and Sapha now name the issue
  at the start of the chain.
- **Cards say what they wait on and what they hold up** (2026-12-17). A
  Blocked card now names what it waits on, and a card others wait on says
  Holds up 2, so the work to finish first stands out.
- **Blocked, stuck and overdue work from the palette** (2026-12-17). On a
  board, the command palette now has Show blocked issues, Show stuck work
  and Show overdue issues.
- **Link blocked work from either side** (2026-12-17). On an issue you can
  now say what it holds up, not only what it waits on, and take either kind
  of link off again.
- **Filter a board by what is blocked** (2026-12-17). The board’s filters
  now have Blocked: show only the cards waiting on others, or only those
  waiting on nothing.
- **Hear when an issue of yours is no longer blocked** (2026-12-17). When
  the last issue blocking one of yours is done or cancelled, you now hear it
  can start, with a link straight to it.
- **Reply to a thread and you follow it** (2026-12-16). Replying to a thread
  in Spaces now follows it, so you hear how it ends, and unfollowing sticks
  even if you reply again.
- **Hear when your question is marked as asked before** (2026-12-16). When
  someone else marks your question in Spaces as asked before, you now hear
  of it, with the thread it was first asked in.
- **Follow a thread to hear of its replies** (2026-12-16). Any thread in
  Spaces can now be followed, so each new reply comes to your inbox even if
  you did not ask the question.
- **Send a repeated question to where it was asked first** (2026-12-16).
  Whoever asked a question in Spaces, or an admin, can now mark it as asked
  before, so readers go to the first thread and its answer.
- **Share a thread or one reply** (2026-12-16). Threads and replies in
  Spaces now have Copy link, so you can point a colleague straight at the
  answer.
- **Link the issues a question led to** (2026-12-16). A thread in Spaces can
  now link existing issues, so whoever asked can see the work their question
  started and where it stands.
- **Edit your own questions and replies** (2026-12-16). In Spaces you can
  now fix a typo or add a detail to a thread you started or a reply you
  wrote, and it is marked as edited.
- **Half-written questions and replies wait for you** (2026-12-16). A
  question or reply you started in Spaces is kept on your device, so leaving
  the page, reloading or closing the box no longer loses it.
- **See where questions are waiting** (2026-12-16). Each space on the Spaces
  page now says how many of its questions are waiting for an answer, and a
  click on that opens just those questions.
- **Archive a space** (2026-12-16). Admins can archive a space that has run
  its course: its threads still read and turn up in search, but nobody can
  start a thread or reply until it is opened again.
- **One message tells at most twenty people** (2026-12-16). A comment, post,
  chat message, thread or reply now tells at most the first twenty people it
  @names, so one message cannot send a notice to everyone in a workspace.
- **Search from the Spaces page** (2026-12-16). The Spaces page has its own
  search box, which looks through every space’s threads and replies and
  opens the results on search’s Spaces tab.
- **Mention someone in a space** (2026-12-16). Writing @ and a name in a new
  thread or a reply in a space suggests teammates, and whoever is named
  hears of it in their inbox, leading straight there.
- **Rename a space** (2026-12-16). Admins can rename a space or change what
  it is for from the pencil beside its name, and the change is written to
  the audit log with the old name.
- **Pin a thread to the top of a space** (2026-12-16). Admins can pin up to
  three threads to the top of a space, such as a welcome or a question
  everyone asks, and they stay first whichever way the space is sorted.
- **Make an issue from a thread in a space** (2026-12-16). A thread in a
  space now has Make an issue, which opens quick capture with the thread’s
  title ready to edit and a link back to the thread in the new issue’s
  description.
- **Put the phone’s tabs in your own order** (2026-12-16). Your account page
  has a new Phone tabs setting: move Feed, Boards, Chat, Inbox and Search up
  or down, and the bar along the foot of the screen, and the order a swipe
  moves in, follow.
- **Steadier menus on the phone’s tabs** (2026-12-16). Holding a phone tab
  before its list has loaded no longer swallows the tap or opens a menu
  seconds later, and the menus go away and give focus back as they should.
- **Hold the phone’s Search tab to search again** (2026-12-16). On a phone,
  holding the Search tab lists your recent searches in the workspace, so
  running one again is a hold and a tap, with New search to start afresh.
- **Hold the phone’s Chat tab to go to a room** (2026-12-16). On a phone,
  holding the Chat tab lists the rooms, those with messages waiting first,
  so the room that needs you is a hold and a tap away.
- **Hold the Robis icon for Inbox, Chat, Feed or Search** (2026-12-16). With
  Robis added to a phone’s home screen, holding its icon now offers Inbox,
  Chat, Feed and Search, each opening straight into the workspace you last
  had open.
- **What’s new marks what arrived since your last visit** (2026-12-16).
  Coming back to this page, the entries added since you last opened it on
  that device carry a small New mark, so catching up does not mean reading
  dates.
- **Robis says when a new version is ready** (2026-12-16). A Robis left
  open, on a phone’s home screen above all, now says when a newer version
  has been released and offers to reload, so fixes show without guessing.
- **Share a comment or a message from the phone** (2026-12-16). On a phone,
  a comment’s link and a chat message’s link now open the phone’s share
  sheet too, so every link button in Robis shares the same way.
- **Share a post or a profile from the phone** (2026-12-16). On a phone, a
  feed post’s link and a profile’s link now open the phone’s own share
  sheet, as an issue’s already did; elsewhere they are copied as before.
- **Hold Boards to switch board** (2026-12-16). On a phone, holding the
  Boards tab opens a list of the workspace’s boards above it, the one open
  marked, so moving to another board is a hold and a tap.
- **Tap Search again to type** (2026-12-16). On a phone, tapping the Search
  tab while on Search goes straight to the search box, with the keyboard up
  and the last words picked to replace.
- **A dot on the Feed tab when there is something new** (2026-12-16). On a
  phone, the Feed tab shows a dot when someone has posted since you last
  caught up, as Chat and Inbox show their counts.
- **Pull down to refresh on the phone** (2026-12-16). On a phone, pulling
  the top of a screen down fetches it afresh: an arrow comes down as you
  pull and turns while the screen catches up.
- **The inbox opens above everything on the home page** (2026-12-16). On a
  phone, the inbox opened from the home page no longer shows behind Catch me
  up and the activity river; it opens on top, just under its button.
- **Tap a tab to go back to the top** (2026-12-16). On a phone, tapping the
  tab of the screen you are on scrolls it back to the top; on a board,
  tapping Boards scrolls the board back up.
- **Five screens on the phone** (2026-12-16). On a phone, Feed, Boards,
  Chat, Inbox and Search are now five full screens: swipe sideways between
  them, or tap the bar at the bottom, which shows where you are.
- **A link that starts an issue** (2026-12-15). Opening /share with a title,
  words or a web address in the link fills in a new issue, ready to pick a
  board for, as a share from another app does.
- **Label an issue from the palette** (2026-12-15). On an issue’s page, the
  palette offers Add label and Remove label for each of the workspace’s
  labels, found by typing the label’s name.
- **L opens an issue’s labels** (2026-12-15). On an issue’s page, or in its
  peek over the board, L opens its labels with the first one ready to tick,
  and Escape closes them.
- **Find a label, or see the most used first** (2026-12-15). Once a
  workspace has six labels or more, the Labels page has a box to find one by
  name or description, and can list the most used first.
- **See which issues carry a label** (2026-12-15). On the Labels page, the
  count beside a label opens the issues that carry it, across every project,
  open work first.
- **Merge two labels that mean the same** (2026-12-15). On the Labels page,
  Merge folds one label into another: its issues get the other label
  instead, and the first one goes.
- **The Labels page says how much each label is used** (2026-12-15). Each
  label on the Labels page says how many issues carry it, and deleting one
  says how many it comes off.
- **Label names keep only the marks you can see** (2026-12-15). Invisible
  marks that turn text around or take no space are taken out of label names
  and descriptions, so a label cannot look blank or read as something else.
- **Label changes show at once on every open board** (2026-12-15). Making,
  renaming, recolouring, describing or deleting a label now shows at once on
  everyone’s open boards and issues, without a reload.
- **Make a label, with what it is for, from the Labels page** (2026-12-15).
  The Labels page has New label: a name, a colour and what it is for, in one
  go, without opening an issue first.
- **Filter a board to work in no cycle or no release** (2026-12-15). The
  Cycle and Release filters start with No cycle and No release, to see what
  is not planned yet.
- **Your stuck work on the home page** (2026-12-15). In Needs you on the
  home page, an issue of yours a week or more in progress or in review
  carries the same 9d here mark as its card.
- **A Stuck filter on the board** (2026-12-15). Filter a board to Stuck a
  week or more: only the cards a week or more in progress or in review, the
  ones carrying a 9d here mark.
- **Labels you can rename, recolour and describe** (2026-12-15). A Labels
  page lists every label with what it is for; members rename, recolour,
  describe or delete them, and the description shows on hover wherever the
  label is.
- **Cards say when they have been stuck a while** (2026-12-15). A card a
  week or more in progress or in review shows how long, such as 9d here, so
  work that has stalled stands out on the board.
- **How long an issue has been in its status** (2026-12-15). Under an
  issue’s status the page says how long it has been there, such as for 3
  days, read from its last move.
- **Mark all direct messages read at once** (2026-12-15). Direct messages
  has Mark all read above the list while anything waits, as a room list
  does, muted conversations included.
- **G then D opens your direct messages** (2026-12-15). Press G, then D, on
  any workspace page to open Direct messages, as G then F opens the Feed.
  The ? list of shortcuts shows it too.
- **Approve an agent’s changes from your home page** (2026-12-15). Needs you
  on the home page now starts with the changes an agent asks you to approve,
  across your workspaces, with Approve and Decline right there.
- **Mark a direct message unread to come back to it** (2026-12-15). Mark
  unread on someone’s direct message sets the conversation aside: it and
  what follows count as unread again, for you alone, until you open it.
- **Message anyone from the command palette** (2026-12-15). Type a name in
  the command palette and "Message" them opens New message with them picked,
  where the workspace has direct messages on.
- **I twice on an issue takes you back off it, however quickly**
  (2026-12-15). Pressing I on a board card, an issue page or the peek, and
  then again straight away, now takes you off it, as it should, instead of
  giving it to you a second time.
- **Message someone from their profile** (2026-12-15). A Message button on a
  teammate’s profile, and on their row on People, opens New message with
  them already picked. It still says who can read the conversation before
  anything is sent.
- **The command palette finds Automations, and Direct messages where they
  are on** (2026-12-15). Typing "automations", "rules" or "dm" in the
  command palette now goes straight to the page. Direct messages show up
  only in a workspace that has them on.
- **Agent workflows: triage, a review chaser and a weekly update, each
  asking before it changes anything** (2026-12-15). Three workflows from a
  fixed catalogue, each running as its own agent member. A change they want
  waits for a person to approve it, and a workflow mostly declined pauses
  itself.
- **Direct messages, read by the people in them and nobody else**
  (2026-12-15). Write to one person or a small group privately. Admins and
  owners cannot read it, it is off until an owner turns it on, and it can be
  searched, downloaded, blocked and reported.
- **A calmer, sharper look across the app** (2026-12-15). The signed-in app
  has a new coat: Geist type, softer corners, cards that lift off the page,
  quieter lines and focus rings in your theme’s colour.
- **The landing page starts with the name, and scrolling tells the rest**
  (2026-12-15). The first screen is ROBIS and nothing else. Scrolling walks
  through its letters, and after S the promise and the way in rise under the
  whole word and stay.
- **A board opens cleanly in Safari** (2026-12-15). Opening a board in
  Safari no longer makes the page throw itself away and draw again.
- **Table and timeline views of a board** (2026-12-15). See a board as a
  sortable table or on a week-by-week timeline, filters kept, in a link you
  can share.
- **Ask someone from chat, and it waits in their Needs you** (2026-12-15).
  Turn a chat message into an ask of one person, with a day if it has one;
  it waits on their home until it is answered.
- **Forecasts for releases and cycles** (2026-12-15). A release still to
  ship now says when its open work is likely done, and a running cycle says
  the chance of finishing by its last day, both worked out from how much its
  boards actually finished each week.
- **A priority inbox you can trust first thing** (2026-12-15). Priority now
  ranks what needs you, says why, and clears with a key or a swipe.
- **A weekly status draft for each board, posted only once someone approves
  it** (2026-12-15). Every Monday each busy board gets a draft update
  written from its week, with a suggested health and why. Edit it, approve
  it, and it posts; or discard it.
- **Make the home yours** (2026-12-15). Choose which cards your home shows
  and in what order; it follows you to every device. Two new cards: Meetings
  today and Yours by board.
- **The landing page opens on the name, with the way in beneath it**
  (2026-12-15). The first screen shows ROBIS, and a moment later the promise
  and the way in rise beneath it, with no scrolling; they stay for a whole
  screen before the letters take over. The button to start or open your
  workspaces works again.
- **Quieter labels and tidier edges** (2026-12-14). Drop-down lists, roles,
  tags and headings no longer shout in capitals, and every screen lines up
  on one edge on a phone: home cards, the board toolbar, chat, the feed and
  the issue page.
- **The phone app, finished off** (2026-12-14). On a phone, Search now opens
  inside the app with the tab bar still under it, the inbox opens as a card
  above the tab bar, and the top bar shows only the round plus. The calendar
  no longer redraws itself as it opens.
- **Catch me up** (2026-12-14). Back after a while? A Catch me up card on
  the home says what changed since you last looked: issues filed, moved or
  finished, new comments on issues you follow, where you were mentioned, and
  the rooms with messages waiting.
- **An app on your phone** (2026-12-14). On a phone a workspace now works
  like an app: a tab bar at the bottom for Feed, Boards, Chat, Inbox and
  Search, a one-line bar at the top, and only the middle scrolls. Tapping a
  text box no longer zooms the page in and leaves it stuck there.
- **Checked in Safari** (2026-12-14). Every change is now checked in
  Safari’s own engine, as an iPhone and on a Mac. Its first run found two
  faults, both fixed: a board’s first load briefly redrew itself, and on an
  iPhone the site’s Get started button broke over two lines.
- **The first screen says it all** (2026-12-14). The landing page now opens
  with the promise, what Robis is and the way in under the name, so a
  visitor knows all three without scrolling; the letters still take their
  turns as the page moves, and the live demo further down asks you to cut
  the network and try to lose something.
- **Next up, in the top bar** (2026-12-14). Beside the workspace’s name at
  the top of every workspace page, the meeting under way or starting within
  the hour, in any of your workspaces: its name, how long until it starts or
  ends, and Join near its time.
- **Your day, at a glance** (2026-12-14). The home now fits one screen on a
  laptop or desktop: what is assigned to you, a plan for the rest of your
  day and your mentions side by side, each scrolling inside itself; your
  workspaces moved to a section of their own beside Today.
- **One line of filters, and a message box that fits** (2026-12-14). A
  board’s filters now sit behind one Filter button: the ones in use show as
  words along the bar (Status: Done), each taken off with a tap, with Order
  at the end; the chat’s message box keeps its hint on one line, drops the
  keyboard tip where there is no room for it, and its buttons stand level.
- **Download Robis** (2026-12-14). A Download page (linked along the top and
  the foot of the site) installs Robis on the device you are on: one button
  where the browser offers it, the two taps on an iPhone, Add to Dock on a
  Mac, and the steps for every other device.
- **A roomier, readable home** (2026-12-14). The home now scrolls like a
  page instead of squeezing onto one screen: Assigned to you takes the wide
  side with each issue’s whole title, key, workspace and due day, Mentions
  and Today’s meetings sit beside it, and the activity river is taller,
  shows its busiest day, pins a day on a click and switches between two
  weeks and one.
- **A board no longer jumps as it opens** (2026-12-14). Opening a board, the
  page no longer jumps down as its parts arrive: the box for a new issue,
  the cycle’s bar, the filters, the chat’s stories and room topic, the
  feed’s stories and, when trying Robis, the sandbox’s notice all have their
  room from the start.
- **What’s new shows every entry at once** (2026-12-14). On What’s new, only
  the first few entries now rise in one after another; the rest show
  straight away, where an entry a hundred down used to stay blank for
  seconds. Its feed link is underlined, and its buttons and the tour’s notes
  are named by the words they show.
- **Finishing a cycle is cheered** (2026-12-14). When the last issue in a
  board’s cycle is done while you are looking, the cycle’s bar glows and a
  line says everything in it is done, for a few seconds.
- **A room stays at its newest message** (2026-12-14). Opening a chat room
  lands on its newest message even when something appears under the list
  just after, such as a tip, the reply bar or a message waiting to send.
- **Link to a chapter of the tour** (2026-12-14). The Get started tour now
  keeps the chapter you are on in its address (robis.me/start?slide=desk),
  so a link opens that chapter and a reload stays where you were.
- **Right-click a chat room** (2026-12-14). In the chat’s list of rooms,
  right-click a room, or press Shift-F10 on it, to open it, mark it read,
  mute or unmute it, or copy its link, without leaving the room you are in.
- **Undo a new priority** (2026-12-14). Giving a card another priority on a
  board, from its menu or with P and a number, now offers Undo at the foot
  of the screen, as moving a card does; Command-Z or Control-Z takes it back
  too.
- **Finishing a card feels like it** (2026-12-14). Moving a card into Done,
  by dragging it, from its menu or with a key, now plays a short ring in
  Done’s green and a tick at its corner, once, after it lands.
- **Right-click a card** (2026-12-14). Right-click a card on a board, or
  press Shift-F10 on it, for a menu at the pointer: open it here or in a new
  tab, take it, copy its link, move it to another column or give it another
  priority, its own column and priority ticked.
- **A message’s actions on a right click** (2026-12-14). A chat message’s
  actions no longer pop up as you move the pointer over it. Right-click a
  message, press and hold it on a phone, or press Shift-F10, for a menu with
  every reaction in one row, then Reply, Edit, Remind me, Pin, Save, Mark
  unread, Copy text, Copy link, Make an issue and Delete.
- **Toolbars that fit their room** (2026-12-14). The actions above an issue
  and in the chat’s header now fit whatever room they have: each stays on
  one line, and those that do not fit go into a More menu (⋯), coming back
  as the window or the chat panel widens. The room’s name in the chat header
  no longer runs over Mute, and the bar along the top no longer lets the
  search box cover New or a badge cover Chat on a tablet or phone.
- **The activity river keeps its shape** (2026-12-14). The two-week river on
  your home page is now drawn at its real size, so it keeps its shape as the
  window changes, with rounded crests and room above the busiest day. Point
  at a band or a workspace’s name to light it, press the name to hide or
  show it, and step through the days with the arrow keys.
- **E edits your profile** (2026-12-12). On your own profile, E now opens
  Edit profile, as E on an issue opens its description; it keeps out of the
  way while you type or a dialog is open.
- **Pronouns on a profile** (2026-12-12). A profile can now say its person’s
  pronouns (she/her, they/them), beside their name, written as they choose,
  as GitHub has them.
- **A profile says when someone joined** (2026-12-12). Every profile now
  says when its person joined the workspace (Joined December 2026), on the
  row under the name, as GitHub does.
- **G then Y goes to your profile** (2026-12-12). G then Y now opens your
  own profile in the workspace, beside G then P for People and the rest; the
  note that shows after G lists it.
- **Closing a dialog on a board gives focus back where it was**
  (2026-12-12). A card moved by keyboard and then a dialog opened (the
  shortcut help, the palette) no longer pulls focus onto the card when the
  dialog closes; it goes back to what opened the dialog.
- **Recent searches, one press to run again** (2026-12-12). Opening the
  search box empty (a click, or /) now offers your last few searches in that
  workspace, one press to run again, with Clear to forget them; they stay on
  your device and go when you sign out.
- **A due day says today when it is today** (2026-12-12). The inbox notes
  that an issue or a release is due, or a cycle ends, now say tomorrow,
  today or past as you read them, where before they said tomorrow even on
  the day itself.
- **A board on a phone comes back to the column you were on** (2026-12-12).
  On a phone, where a board shows a column at a time, leaving it and coming
  back now opens it on the column you were on, rather than the first.
- **A comment notification opens at the comment** (2026-12-12). Being told
  of a comment on an issue, or of a mention in one, now opens the issue at
  that comment, from the inbox or the email, rather than at the top of a
  long discussion.
- **A link to a feed post opens at it** (2026-12-12). Feed posts now have
  Copy link, and a link to a post (from Copy link, the inbox, or the email
  that says someone mentioned you there) opens the feed at that post, where
  before it opened at the top, or from the inbox at the workspace’s home.
- **Find someone on the People page** (2026-12-12). Once a workspace has six
  or more members, the People page has a box to find someone by name,
  username, what they do or their bio, so @design finds the designers.
- **See how a chat room is going** (2026-12-12). A chat room’s header now
  has Insights: its last two weeks a bar a day, the messages people reacted
  to most, and who writes there most, as Slack shows a channel’s.
- **Copy the words of a chat message or a comment** (2026-12-12). A chat
  message’s actions, and an issue comment’s, now include Copy text beside
  Copy link, for its words as written without picking them out by hand.
- **Copy a link to someone’s profile** (2026-12-11). A profile now has Copy
  link beside its buttons, for pointing a teammate at someone; the link
  opens only for members of the workspace, as the profile does.
- **Preview your intro before you save it** (2026-12-11). Writing your
  profile’s intro, Preview now shows it as it will read (headings, lists and
  links), as GitHub previews a README, and Write goes back to the words.
- **The tab names the issue open in the peek** (2026-12-11). With an issue
  open in the peek over a board, the browser tab now names that issue, and
  goes back to the board’s name when the peek closes.
- **Links on a profile: your GitHub, LinkedIn and more** (2026-12-11). A
  profile can now carry up to four links besides its website, as GitHub has
  social accounts, each shown by its site’s name (GitHub, LinkedIn, X) and
  its address.
- **The stalled first visit in the smoke test, found** (2026-12-11). The
  smoke test’s occasional unhydrated first page came from the test browser
  updating its own certificate list mid-load; it no longer fetches updates
  while testing.
- **A profile’s year says the run going now** (2026-12-11). Beside the total
  and the longest run, a profile’s year now says how many days in a row
  someone has been at it up to now (5 days running now), the way a streak
  does.
- **Pick a day on a profile’s year to see what was done** (2026-12-11).
  Clicking or tapping a day on someone’s year of activity, or pressing Enter
  on it, now lists what they did that day underneath, not only how much.
- **Mention someone by what they do** (2026-12-11). Typing @ to mention
  someone now shows what each person does beside their name, and finds
  people by it too, so @design offers the design lead even if you have
  forgotten their name.
- **Point at a name to see who it is** (2026-12-11). Pointing at someone’s
  name in chat, on a comment, on a feed post or its replies, in a Space or
  under a story now says what they do here and their bio, as well as their
  local time, so you know who you are talking to without opening their
  profile.
- **An empty profile offers to say who you are** (2026-12-11). While your
  own profile has no bio and no intro, it now offers Add an intro, which
  opens the editor at the new fields; nobody else sees the offer, and it
  goes once either is written.
- **The People page says what each person does** (2026-12-11). Each name on
  the People page now has a quiet line under it with what that person does
  here and their bio, from their profile, so the list reads as a team rather
  than a column of usernames.
- **Say who you are: a bio, where you work and study, and an intro like a
  README** (2026-12-11). A profile can now carry a line about you, where you
  work, your school, where you are based, a website, and a longer intro read
  as a GitHub README is, with headings, lists and links.
- **The year on a profile fits, and answers when pointed at** (2026-12-11).
  A profile’s year of activity now shrinks to fit its space instead of
  running off the edge, says what was done on any day you point at, tap or
  reach with the arrow keys, and shows what its shades mean; the picture
  sits in front of the cover again.
- **A way back to the latest message, counting what came in** (2026-12-11).
  Reading up through a chat room, a button now offers the way back to the
  newest message and counts what has come in meanwhile (2 new messages), as
  in Slack.
- **Every tab says what it is** (2026-12-11). A browser tab on Robis now
  names its page (an issue’s key and title, a board, a document, a search,
  the feed or the calendar) rather than only Robis, so tabs and history tell
  pages apart.
- **/ goes to search** (2026-12-11). On any workspace page, / now puts the
  caret in the search box with what was there selected, as on GitHub, Linear
  and Slack; the ? list says so.
- **H snoozes an inbox entry from the keyboard** (2026-12-11). Moving
  through the inbox by keyboard, H now opens the snooze choices for the
  entry in hand, focus on the first, as in Linear; on one already snoozed it
  brings it back.
- **Move through the calendar by keyboard** (2026-12-11). On the calendar, J
  or N goes to the next week, K or P to the one before and T back to this
  week, as in Google Calendar; the buttons and the ? list name their keys.
- **Copy the cards you picked as a list** (2026-12-11). With cards picked on
  a board, Copy in the bar now gives them as lines, each key and title,
  ready for a stand-up note or a chat message, where every key opens its
  issue again.
- **The last words typed survive a reload** (2026-12-11). A half-written
  message or comment is now written down as the page is left, so words typed
  just before a reload are not lost, and a box you emptied does not come
  back with its old words.
- **Up edits your last comment, as in chat** (2026-12-11). Pressing Up in an
  issue’s empty comment box now opens the last comment you wrote there to
  edit, the way it already opens your last chat message.
- **Press an issue’s key to copy it** (2026-12-11). The key at the top of an
  issue (REL-4), on its page and in the peek, now copies itself when
  pressed, the shortest way to name it in chat, a commit or a call.
- **J and K go through issues in the peek** (2026-12-11). With an issue open
  in the peek over a board, J and K show the next or previous issue in its
  column there, and H and L the one beside it, so a column can be read
  through without closing the peek.
- **Set a due day in one tap** (2026-12-11). Under an issue’s due day are
  Today, Tomorrow, Friday and Monday, so the days people pick most no longer
  mean opening a calendar; the one set now is marked.
- **The command palette forgives a typo** (2026-12-11). Ctrl K or Cmd K now
  finds what you meant through one slip of the finger, so "calender" still
  goes to the calendar, while anything spelt right always comes first.
- **Filter a board to the cards with no labels** (2026-12-11). The board’s
  Label filter now has No labels, for finding the work nobody has sorted
  yet; like any filter it lives in the link and a saved view can keep it.
- **R answers in a comment, quoting what you selected; E edits the
  description** (2026-12-11). On an issue, or in its peek over the board, R
  takes you to a new comment with any words you selected quoted at its top,
  as on GitHub, and E opens the description to edit.
- **Web addresses you write are links** (2026-12-11). A web address in a
  chat message, a post, a comment, a space thread, a project update or an
  issue description now opens in a new tab when you click it, instead of
  sitting there as text to copy.
- **A board loads in one trip to the database** (2026-12-10). A board’s
  cards, with their labels, time logged and comment counts, are now read in
  one query rather than four in turn: fewer trips to the database for every
  board, each time it refreshes.
- **Print a page, or save it as a PDF** (2026-12-10). Printing a page of
  Robis (or saving it as a PDF) now gives the page alone, without the top
  bar, the side rail or the chat, and a document prints its whole text
  rather than what fits in its box.
- **A sitemap for search engines** (2026-12-10). robis.me now has a sitemap
  of its public pages, What’s new dated by its newest entry, and robots.txt
  points to it on whichever address serves the site.
- **How it works and Status, read right by a screen reader** (2026-12-09).
  An accessibility audit of the public pages found How it works’ steps not
  read as a list and the Status page skipping a heading level; both are
  fixed.
- **A first visit that does not stall** (2026-12-09). The offline helper now
  asks once more for a script that fails to arrive, where a dropped
  connection on a first visit could leave the page loaded but dead.
- **Follow what’s new in a feed reader** (2026-12-09). What’s new now has an
  Atom feed at /whats-new/feed.xml with the newest fifty entries, each
  linked to its own place on the page; the page says so, and feed readers
  find it on their own.
- **Link to one entry of what’s new** (2026-12-09). Each entry on the What’s
  new page has an anchor of its own, and the page keeps its search, its area
  and the open entry in the address, so a link opens just as it was shared.
- **Search what’s new** (2026-12-09). The What’s new page has a search:
  every word typed is looked for in each entry’s title and summary, and the
  area counts follow it.
- **P sets a card’s priority** (2026-12-09). On the board, P then a number
  sets the focused card’s priority, as Linear has it: 1 urgent, 2 high, 3
  medium, 4 low, 0 none.
- **A pull request only related to an issue leaves it open** (2026-12-09).
  An issue a pull request’s title names as only related (“part of WEB-12”,
  “related to WEB-12”, “refs WEB-12”, “see WEB-12”) is linked, but merging
  no longer moves it to done.
- **A board’s cycles never overlap** (2026-12-09). Planning or moving a
  cycle onto days another cycle on the same board already has is now
  refused, naming the one in the way, so the current cycle is always one.
- **Comments on one issue are one inbox entry** (2026-12-09). Several new
  comments on one issue now show in the inbox as one entry, the newest, with
  how many more there are; opening it reads them all, dismissing it clears
  them all.
- **Search results by keyboard** (2026-12-09). On the search page, Down from
  the field goes into the results, the arrow keys (or J and K) move through
  them, Enter opens one, and Up from the first goes back to the field.
- **The inbox hears at once** (2026-12-09). A new notification now shows in
  your inbox the moment it is made, not at the inbox’s next look up to
  twenty seconds later; only you are told.
- **The inbox by keyboard** (2026-12-09). In the inbox, the arrow keys (or J
  and K) move between notifications, Enter opens one, and Delete dismisses
  it, as Linear has it.
- **Shift-Escape marks every room read** (2026-12-09). With the chat open,
  Shift-Escape marks every other room with messages waiting as read, as
  Slack has it; Escape alone still closes things.
- **Mute a chat room** (2026-12-09). Mute, in a chat room’s header, quiets a
  busy room for you alone: its messages stop counting as waiting, and a
  mention there still tells you.
- **An issue’s keys work in its peek** (2026-12-09). S, W, I, Y and Shift-Y
  now work in the issue peek over the board, as on the issue’s own page:
  star it, watch it, take it, copy its link or its branch name.
- **Chat’s new parts, for keyboards and screen readers** (2026-12-09). A
  message’s Reply, Unread, Edit and Delete show where the keyboard is;
  Replying to is read out as it appears; and a message that names you says
  so, not only by its colour.
- **A cleaner first visit** (2026-12-09). The landing page no longer leaves
  an error in a visitor’s console, and its description is in the page’s
  head, where link previews and audits look for it.
- **I takes an issue** (2026-12-09). Press I on a board card, or on an
  issue’s page, to give it to yourself; press it again to take yourself off,
  as Linear has it.
- **Chat messages that name you stand out** (2026-12-09). In chat, each
  @name of a member is marked and links to their profile, and a message that
  names you is marked with an accent edge, as Slack has it, so it is not
  lost in a busy room.
- **Mention someone in chat** (2026-12-09). An @name in a chat message now
  tells that person, in their inbox and by mail as they have chosen, opening
  at the message; the message box suggests people as you type @.
- **Swipe a chat message left to reply** (2026-12-09). On a phone, swiping a
  chat message to the left answers it, as Telegram has it: the message
  follows the finger, is marked once far enough, and Replying to opens over
  the box.
- **A reply’s quote finds a message further back** (2026-12-09). Pressing
  the quote on a chat reply now finds the message it answers even when it is
  further back than what is loaded, and brings it into view.
- **Reply to a chat message** (2026-12-08). Reply on a chat message answers
  that one: Replying to sits over the box while you write, and the message
  sent carries a quote of the one it answers, which jumps back to it.
- **Mark a chat room unread from a message** (2026-12-08). Unread on a chat
  message puts your place back to it: New moves there and the room counts as
  unread again, to come back to when there is time.
- **Undo send in chat** (2026-12-08). For a few seconds after a chat message
  goes, Sent · Undo takes it back from the room and puts its words back in
  the box, for the wrong room or the typo seen too late.
- **Cards with a comment started say Draft** (2026-12-08). A card on the
  board now says Draft when you started a comment on its issue and did not
  send it, so the thought is never left behind.
- **Filter a board to the issues nobody has taken** (2026-12-08). The
  Assignee filter now starts with No one, showing only the issues given to
  nobody yet, for triage and planning; it can be kept as a saved view.
- **Keys on an issue’s page: S, W and Y** (2026-12-07). On an issue’s own
  page, S stars it, W watches it, Y copies its link and Shift-Y its branch
  name, as in Linear and GitHub.
- **A teammate’s local time on their name in chat** (2026-12-07). Hover a
  name in chat to see what time it is for them, “22:40 for them”, when they
  share their time zone, so a late message is seen for what it is.
- **Link straight to a comment** (2026-12-07). Each comment on an issue now
  has Copy link, and its time is its own link: either opens the issue
  scrolled to that comment, marked.
- **Alt-Shift-Down goes to the next unread room** (2026-12-07). With the
  chat open, Alt-Shift-Down moves to the next room with messages waiting,
  from anywhere, even mid-message, as in Slack.
- **Mark every chat room read at once** (2026-12-07). When other rooms have
  messages waiting, the chat’s list of rooms offers Mark all read, clearing
  every count at once after time away.
- **Assigned to you puts what is due first** (2026-12-07). On the home page,
  Assigned to you now lists what is due soonest first, overdue at the top,
  each with its due day, then everything undated by what changed last.
- **Mine: your issues on a board in one tap** (2026-12-07). Mine, at the
  start of a board’s filters, narrows the board to the issues given to you,
  and a second tap shows everyone’s again; on a phone too.
- **Paused pushes say so beside the bell** (2026-12-07). While your pushes
  are paused, a quiet “Paused” sits beside the bell with until when, so a
  pause is never forgotten; it opens the setting to resume.
- **The palette knows your status, pauses and saved things** (2026-12-07).
  The command palette now opens Saved messages, Set a status, Pause
  notifications and quiet hours, and Saved replies, found by the words
  people use: away, do not disturb, snippets.
- **Copy an issue as a Markdown link** (2026-12-07). Copy Markdown, beside
  Copy branch on an issue, gives a Markdown link with the issue’s key and
  title as its words, ready for a doc, a pull request or any chat that shows
  Markdown.
- **A reminder the day before an issue is due** (2026-12-07). The morning
  before an issue given to you is due, Robis tells you, in the inbox, by
  email or on your phone as you have chosen, so a due date is never a
  surprise.
- **Unread notifications in the tab title** (2026-12-07). The browser tab
  now says how many notifications wait, “(3) Robis”, so a glance at another
  tab is enough; on an installed app, the icon shows it too.
- **Download a document as Markdown** (2026-12-07). Download .md, under a
  document, saves its text as a Markdown file named after its title, to
  keep, send or open in another editor.
- **Checklists in issue descriptions** (2026-12-07). Write “- [ ] item” in
  an issue’s description and it becomes a box to tick in place; the issue
  shows how many are done, and its card on the board does too.
- **Contents for long documents** (2026-12-07). A document with headings
  written the Markdown way (# Plan, ## Risks) now shows its contents above
  the text; choosing one jumps straight to it.
- **Saved replies for comments and chat** (2026-12-07). Keep words you write
  again and again under a name on Account, then put one into any comment or
  chat message from Replies beside the box.
- **Save chat messages to come back to** (2026-12-07). Save, among a chat
  message’s actions, keeps it on your own Saved page, a link away from the
  conversation it came from. Nobody else sees your list.
- **Schedule a chat message for later** (2026-12-07). Write a message now
  and send it later: Later, beside Send, offers in an hour, tomorrow at
  nine, Monday at nine or a time you pick, and the message waits above the
  box until then.
- **Rooms with a message started say Draft** (2026-12-07). In the chat’s
  list of rooms, a room where you started a message and did not send it now
  says Draft, so half a thought is never forgotten.
- **Copy a link to a chat message** (2026-12-07). Copy link, among a chat
  message’s actions, gives a link that opens its room scrolled to the
  message and marked, to paste into an issue, a doc or another room.
- **Pause pushes for now** (2026-12-07). Pause push notifications for an
  hour, four hours or until morning from Account; they start again by
  themselves, and the inbox fills as ever meanwhile.
- **Pin messages in a chat room** (2026-12-07). Pin the messages a room
  keeps coming back to, a link, a decision, a date; everyone in the room
  sees them marked and listed under Pinned.
- **Set a status that clears itself** (2026-12-07). Set an emoji and a few
  words, “🗓️ In a meeting”, that teammates see beside your name in chat and
  on your profile, gone by itself when the time you chose passes.
- **Emoji by name, as you type** (2026-12-06). Type a colon and a couple of
  letters in a comment, a chat message, a post or an issue’s description, or
  while editing a message or comment, and Robis offers emoji by name; a
  whole :tada: turns into 🎉 on its own.
- **Copy a git branch name from an issue** (2026-12-06). An issue now offers
  Copy branch: a git branch name led by its key, so a pull request from that
  branch links itself to the issue.
- **Half-written words are kept** (2026-12-06). A comment, a chat message or
  a post you have started is kept on your device, so a reload or a look at
  another page no longer loses it.
- **Quiet hours: nothing pings your phone overnight** (2026-12-06). Set
  quiet hours on your account and Robis stops sending push notifications in
  that window. Everything still waits in your inbox for the morning.
- **A document says how long it is** (2026-12-06). Under a document, a quiet
  line now gives its word count and about how long it takes to read, kept up
  as anyone types.
- **Drag an issue to another day on the calendar** (2026-12-06). On the
  calendar, an issue due one day can be dragged to another, and its due date
  moves with it; the day it is over lights up as it goes.
- **Up in the chat box edits your last message** (2026-12-06). Press Up in
  an empty chat box and the last message you sent opens to edit, as in
  Slack; Escape or saving brings you back to the box.
- **Command-Enter sends a comment or a post** (2026-12-06). In a comment on
  an issue, or a post on the feed, Command-Enter (Control-Enter) now sends
  it, as replies in Spaces already did; Enter alone still starts a new line.
- **Attach logs, CSVs and notes to an issue** (2026-12-06). An issue now
  takes text files as well as images and PDFs: a crash log, a CSV export or
  Markdown notes sit with the work and download by their names.
- **Limits on how fast the newest actions can be repeated** (2026-12-06).
  Duplicating issues, starring and watching them, and editing comments each
  now have a per-person limit a minute, as reactions do, so none can be run
  in a loop.
- **Duplicate an issue** (2026-12-06). Duplicate on an issue files a copy as
  new work, with its words, priority, labels, estimate and parent, and opens
  it; the palette offers it too.
- **A parent issue’s card shows how far its sub-issues have got**
  (2026-12-06). A card with sub-issues on the board now says how many are
  done, of how many, as 2/5, and turns green once they all are.
- **An agent’s calls made together stay in one run** (2026-12-06). Two calls
  an agent made at almost the same moment could each start a run of their
  own, splitting one piece of its work in two on its page; they now join the
  same run.
- **Limit how much work each column holds** (2026-12-06). A board’s column
  can have a work-in-progress limit: its heading says 3 / 4, and turns amber
  once there are more cards than the limit, so the team finishes before it
  starts more.
- **Teammates suggested as you @mention them in a comment** (2026-12-06).
  Typing @ in a comment on an issue now suggests teammates by name, as a
  feed post does, so a mention no longer needs someone’s exact username.
- **Comment on an issue and hear the replies** (2026-12-06). Commenting on
  an issue now watches it, so the answer to your question reaches you;
  Watching on the issue turns it off.
- **Watch an issue to hear of every comment** (2026-12-06). Watch on an
  issue tells you of each new comment on it, as its filer and assignee are
  told, so the issues you care about but do not own no longer need checking.
- **Every page lists its keyboard shortcuts on ?** (2026-12-06). Press ? on
  any page, or choose Keyboard shortcuts in the palette, for the keys that
  work everywhere: the palette, a new issue, focus mode, the chat and going
  to each page.
- **Fold a board column out of the way** (2026-12-06). Fold a column, a long
  Done say, into a slim strip with its count, so the columns you work in get
  the room; it stays folded on this device until opened again.
- **Board cards say how much an issue is talked about** (2026-12-06). A card
  on the board now says how many comments its issue has, so the issues
  people are discussing stand out without opening each.
- **See an issue’s history** (2026-12-06). Every issue has a History under
  its comments: who moved it, changed its priority or assignee, or
  commented, and when, newest first.
- **Star issues to keep them in your sidebar** (2026-12-06). Star an issue
  from its page or the peek and it sits at the top of your sidebar under
  Starred, one click away, on every device you sign in on.
- **Edit your own comments on issues** (2026-12-06). A comment you wrote on
  an issue has Edit, as chat messages now do: change its words in place, and
  it shows as edited, live.
- **Edit your own chat messages** (2026-12-06). A message you wrote has
  Edit: change its words in place, Enter to save, and it shows as edited for
  everyone, live.
- **Set a priority as you type in quick capture** (2026-12-06). Type
  !urgent, !high, !medium or !low anywhere in a quick capture title and the
  issue is filed at that priority, the word taken out of its title.
- **A deleted account takes all its reactions with it** (2026-12-06).
  Deleting an account now removes its reactions everywhere, in chat, on
  comments, stories, celebrations and Spaces, not only on feed posts.
- **React to a comment** (2026-12-06). A comment on an issue takes the same
  quick reactions as chat, so agreeing or saying it is seen no longer needs
  a reply of its own.
- **Jump back to issues you opened lately** (2026-12-06). Open the palette
  and the issues you opened lately are at the top, newest first, so going
  back to one is a key and Enter.
- **Share an issue in one tap** (2026-12-06). An issue has a Copy link
  button, and on a phone a Share button that opens the phone’s own share
  sheet; the palette copies the link too.
- **Quick capture: a new issue from anywhere** (2026-12-06). Press C on any
  page, choose New in the top bar, or New issue in the palette: a title and
  a board, and the issue is filed without leaving where you are.
- **Undo a card’s move** (2026-12-06). After a card moves to another column,
  a note at the bottom of the board says where it went, with Undo; Command-Z
  or Control-Z does the same.
- **Drop files on an issue, and share PDFs to Robis** (2026-12-06). Images
  and PDFs dragged from the desktop can be dropped anywhere on an issue to
  attach them, and a PDF shared from another app on a phone arrives with the
  photo and the link.
- **Attach a PDF to an issue** (2026-12-06). An issue now takes PDFs as well
  as images: a spec, an invoice or a signed form sits beside the work it
  belongs to, and downloads under its own name.
- **Fixes from a sweep for bugs** (2026-12-05). A second finger no longer
  leaves a lifted card or a half-swiped panel stuck; F on a narrow board
  opens its filters; What’s new no longer stumbles as it loads; and the site
  has its icon in the tab.
- **Hold a card on a phone to move it in one tap** (2026-12-05). On a phone,
  a board card held for a moment and let go opens a menu of the board’s
  columns, so moving it to Done is one tap rather than a carry across the
  screen.
- **Swipe the chat, Sapha and the menu away on a phone** (2026-12-05). On a
  phone the chat and Sapha swipe back to the right to close, and the menu
  back to the left, as the issue peek already did; each slides away rather
  than vanishing.
- **A release’s name has room on a phone** (2026-12-05). On a phone,
  planning or renaming a release gives its name a row of its own instead of
  squeezing it beside the date.
- **A quiet week on the calendar fits a phone’s screen** (2026-12-05). On a
  phone, a day on the calendar with nothing in it is now a slim line, so a
  quiet week fits on one screen; today keeps its full card.
- **Work queued during a deploy is no longer lost** (2026-12-05). The worker
  now takes only the jobs it knows how to do, so one queued by a newer API
  in the minutes before the worker restarts waits for it instead of being
  given up.
- **An issue’s fields two to a row on a phone** (2026-12-05). On a phone an
  issue’s status, priority, assignee, due day, estimate and the rest now sit
  two to a row instead of one, so the description is reached sooner.
- **A board’s columns side by side on a phone** (2026-12-05). On a phone a
  board’s columns now sit side by side, each nearly the screen’s width,
  snapping into place as you swipe, with their names above to jump between
  them.
- **Move cards with a finger, and dialogs that ease away** (2026-12-05). On
  a phone, hold a card to lift it and carry it to another column; every
  dialog and side panel now eases away when closed, and a signed-out tab
  stops hearing live updates.
- **Cards land where you drop them, and everything moves more smoothly**
  (2026-12-04). A card dropped anywhere in a column now moves there, with a
  slot opening where it will land; dialogs, side panels, menus and pages
  ease in.
- **Try Robis without an account** (2026-12-03). Visitors without an invite
  code can try Robis in a sandbox: the demo workspace for a day, signed in
  with one click, then removed with everything in it.
- **A share card for the status page** (2026-12-03). A robis.me/status link
  pasted elsewhere now shows whether Robis is working and each part’s
  uptime, read when the picture is drawn.
- **Your year, offered at the year’s turn** (2026-12-03). In December and
  January the feed offers your year in review with a card, and in January it
  looks back on the year just finished rather than one that has barely
  started.
- **Go anywhere from the command palette** (2026-12-03). The command palette
  (Ctrl K) now finds every place in a workspace by name, your own profile,
  your year in review and the status page, as well as boards, issues and
  people.
- **A public status page** (2026-12-03). robis.me/status shows, to anyone
  and before signing in, whether each part of Robis is working now and how
  much of each of the last 90 days it was up.
- **Your year in review** (2026-12-03). Your own profile now has a button
  for your year: a few slides, like stories, with the days you showed up,
  the work you finished, what you had to say and your busiest month, ending
  on a card you can save as a picture.
- **Share cards for Robis links** (2026-12-02). A Robis link pasted into a
  chat app or a social post now shows a picture with it: the site’s own
  card, the latest change for What’s new, and a shared release’s title and
  date for its release notes.
- **A live whiteboard** (2026-12-02). A document can now be a whiteboard:
  notes, boxes, ovals, words and arrows on an endless board that everyone in
  it changes together, with each person’s pointer and name in view. Its
  words are searchable like any document’s.
- **A year of work on every profile** (2026-12-02). Profiles now show the
  last year as a grid of days, shaded by how much the person did here, with
  the year’s total and their longest run of days. It counts only what you
  may read, on your own calendar.
- **Swipe through stories** (2026-12-02). In the story viewer, swipe left
  for the next person, right for the one before, and down to put the stories
  away; a tap still moves one story.
- **See who is typing in chat** (2026-12-02). In a channel, “Sam is typing…”
  now shows while someone writes, and goes a few seconds after they stop.
  Nothing about it is stored, and guests are never told.
- **Sort a board** (2026-12-02). A board’s columns can now be ordered by
  priority, estimate, due day or newest as well as by hand; the order is
  kept in the address with the filter, and while sorted, cards are not
  dragged into place.
- **Keep a story on your profile** (2026-12-02). On your own story, Keep
  puts it on your profile under Highlights, where teammates can see it after
  its day is up. Its replies and reactions still go at the end of the day: a
  highlight keeps the picture, not the conversation.
- **Save posts for later** (2026-12-02). Every post has a Save button now,
  and the feed a Saved tab listing what you kept, newest first. Only you see
  what you saved.
- **Cards glide to where they belong** (2026-12-02). When a board redraws,
  because someone moved a card, a filter changed or an issue came in, each
  card that moved glides from where it was to where it now is, instead of
  jumping.
- **Mention people on the feed** (2026-12-02). Type @ in a post and Robis
  suggests teammates; the one you pick is told, as a mention on an issue is,
  and their handle in the post links to their profile. Comments on posts
  mention people too.
- **Reply to a story, just to its author** (2026-12-02). Under someone
  else’s story there is now a box to reply. The reply is seen only by the
  story’s author and you, and goes when the story does; the author is told
  in the Inbox, without the words.
- **Polls on the feed** (2026-12-02). A post can ask a question with two to
  four answers. Everyone votes once, can change their vote or take it back,
  and sees the results as bars once they have voted; who chose what shows on
  hover.
- **A livelier feed, chat and board** (2026-12-02). What happens while you
  watch now shows itself: a new post or message slides in with a glow, a
  card someone else changes glows on the board, the Inbox count bumps as it
  rises, and a double-tap on a photo post celebrates it with a burst.
- **React to a story** (2026-12-02). Under someone’s story there are now six
  quick reactions: love, fire, laugh, wow, clap and sad. One each, changed
  or taken back with a press. Only the story’s author sees who reacted,
  under their own story.
- **Words and stickers on a story, and the editor for posts** (2026-12-02).
  A story photo can now carry words, in six colours, bare or on a box, and
  stickers, each dragged into place and sized. A photo for a feed post opens
  in the editor too, in a 4:5 frame, and Edit carries on from where the last
  edit left off.
- **Small motions that say something happened** (2026-12-02). A reaction you
  add pops once, the chosen tab’s pill slides to the one you pick, and a
  board card you drop settles where it lands. Each is a fraction of a
  second, plays only on your own action, and does nothing under reduced
  motion.
- **Face filters on the camera: puppy, kitten, bunny and more**
  (2026-12-02). The camera, for a profile picture or a story, now has face
  filters that follow your face: Puppy, Kitten, Bunny, Shades, Blush and
  Crown, drawn into the photo when it is taken. The tracking runs on the
  device.
- **Edit a photo before it goes up: crop, looks, a cartoon** (2026-12-02). A
  profile picture or a story photo now opens in an editor first: move and
  zoom it in its frame, turn it, pick one of ten looks or a cartoon drawing
  of it, and adjust brightness, contrast, saturation, warmth and fade. A
  saved picture can be edited again.
- **What’s new is less than half the JavaScript** (2026-12-02). The What’s
  new page now writes its entries on the server instead of shipping the
  whole changelog as JavaScript: 107 KB compressed instead of 230 KB, its
  own part 9 KB instead of 407 KB.
- **Ask Sapha how many hours are left in the cycle** (2026-12-02). How many
  hours are left in the sprint, or how much work is left on Web, now has
  Sapha say the estimated hours still to do in each running cycle, what is
  done of them, the days to go, and how much open work has no estimate yet.
- **Filter a board by estimate** (2026-12-02). A board’s filters gain
  Estimate: the issues with one, the issues without one, and the issues over
  theirs, with more time logged than estimated.
- **Lighter on a laptop’s battery** (2026-12-02). Robis now comes to rest:
  the workspace home stops moving a minute in, the landing page and /start
  draw half as often (a quarter on a 120 Hz screen), and the site’s watch
  lets the computer sleep when it is on the battery.
- **A list in a description becomes sub-issues in one press** (2026-12-02).
  Type a list into an issue’s description ("- Book the room", "1. Send
  invites", "[ ] Test the projector") and Sub-issues offers to make each
  item a sub-issue at once; anything already a sub-issue is skipped.
- **Cycles count the hours too** (2026-12-02). A cycle whose issues carry
  estimates now says how many of its estimated hours are done, on the
  board’s cycle bar and on Insights, beside how many issues are.
- **Workload counts the hours, where the team estimates** (2026-12-02).
  Workload on Insights now says how many hours each person’s open issues are
  estimated at and how much is logged on them, and how many of those issues
  have no estimate, wherever the team uses estimates at all.
- **Escape in an issue’s field no longer goes dead** (2026-12-02). In the
  issue peek, Escape in an empty field now closes the peek, and in a field
  with something typed it first leaves the field, keeping the words, then
  closes on the next press.
- **Logged time reaches open boards as it is logged** (2026-12-02). Logging
  or removing time on an issue now tells every open board and issue page, so
  the card’s logged / estimated follows at once instead of at the next
  reload.
- **Estimates, set against the time logged** (2026-12-02). An issue can now
  carry an estimate, typed as time is logged ("3h", "1h 30m"), and the board
  card shows the time logged against it, amber once it runs over.
- **Daily backups of robis.me, restored to prove them** (2026-12-02). The
  copy at robis.me is now backed up once a day, database and files, into a
  folder only its owner can open, and a check restores the newest into a
  throwaway Postgres to show it works. Making boards is limited per minute.
- **Change your picture in Account, and choose your own password**
  (2026-12-01). Account now has a Profile picture section with the same
  three ways in as the welcome step, and an account whose password an
  operator set asks its owner for their own at sign-in.
- **Signing out, pictures, importing and the delete dialog work at
  robis.me** (2026-12-01). Faults the public copy showed: signing out did
  nothing behind Cloudflare, uploaded pictures failed to save, the delete
  dialog was cut off inside its card, and an import kept its button busy
  until every list had reloaded.
- **The tunnel comes back by itself after the computer sleeps**
  (2026-12-01). After the computer slept, the tunnel could stay up with no
  connection to Cloudflare and never try again; it now reports itself
  unhealthy, and a watch restarts it.
- **Plain http goes to https, and the tunnel script fails safe**
  (2026-12-01). Robis at its own domain now sends anyone who arrives over
  plain http to https first, and the tunnel script can no longer lose its
  passwords to a failed rewrite or trust a wider range than its own.
- **A fixed address for the copy on your computer** (2026-12-01). The copy
  of Robis that runs from your own computer can now keep one address of your
  own through every restart, through a named tunnel on a free Cloudflare
  account, with its accounts and data carried over.
- **The mail library moved past five advisories** (2026-12-01). Dependency
  alerts are now on for the repository, and the first five they raised, all
  in the library that sends Robis’s mail, are fixed by moving it to 10.1.7.
- **Online from your own computer, through a tunnel** (2026-12-01). Robis
  can now go online for free from the computer it is built on, through a
  Cloudflare quick tunnel: a separate production copy with fresh keys,
  invite-only sign-up and no port open on the computer.
- **Chat stays on its latest message, and push off fails nothing**
  (2026-12-01). A chat room now stays on its newest message while pictures
  and avatars load in; and with web push turned off, notifications for
  anyone who once subscribed no longer pile up as failed jobs.
- **A dependency moved past a new advisory** (2026-12-01). The dependency
  scan found a newly published critical advisory in cross-spawn, which the
  MCP server’s library brings in; it is now held at the fixed release.
- **Every running cycle on Insights** (2026-12-01). Insights now shows the
  cycle running on every board side by side: done of planned, days left,
  what was added and what was carried over.
- **Export a board’s time as CSV** (2026-12-01). Export time on a board
  saves the time logged on it as a CSV file, for this month, last month or
  the last 30 days, ready for a spreadsheet or an invoice.
- **Logged time in the week’s summaries** (2026-12-01). The Monday email now
  says how much time you logged in each workspace, and Sapha’s "how was the
  week" says how much was logged on each board.
- **Log time on issues** (2026-12-01). An issue’s page now has Time spent:
  +15m, +30m or +1h in one press, or typed as 1h 30m with a note and a day,
  with the total and your part.
- **Filter a board by due day** (2026-12-01). A board’s filters now include
  Due: overdue, due today, due this week, or no due day, on your own
  calendar, in the board’s link and its saved views.
- **Save a board as a template** (2026-12-01). Save as template on a board
  keeps its open issues and its triage setting; New board then offers it
  beside Software, Event planning and Coursework.
- **Ask Sapha how the week went** (2026-11-30). Ask Sapha "how was the week
  on Web" or "weekly summary" for each board’s last seven days: what
  shipped, what slipped past its day, what is blocked, and how much was
  filed.
- **Cards say how often they were asked for** (2026-11-30). A card on the
  board now shows +2 asked when two issues from triage, on any board, were
  marked a copy of it, so the work people keep asking for stands out.
- **Go anywhere with G** (2026-11-30). Press G, then a letter, to jump
  between workspace pages: F for Feed, R for Releases, P for People and
  more. A small note lists the choices while G waits.
- **A weekly summary by email** (2026-11-30). Turn on Account > Weekly
  summary for a Monday email: what you finished last week, what is due or
  overdue, and any board whose triage is yours that week.
- **Chat scrolls again, and opens on the latest message** (2026-11-30). A
  long conversation in the chat panel could not be scrolled: earlier
  messages were cut off above the top. Now it scrolls all the way back, and
  a room opens on its newest message.
- **A public changelog** (2026-11-30). An admin can turn on one public page
  listing every release whose notes the workspace published, newest first,
  from the Releases page.
- **Triage targets by priority** (2026-11-30). In triage, urgent work is
  marked as past its target after four hours, high after a day, and the rest
  after two days, with the count at the top.
- **Teammates’ local time, if they share it** (2026-11-30). You can show
  your local time to people in your workspaces from Account; your profile
  and the People page then say what time it is for you.
- **Sapha drafts your standup** (2026-11-30). Typing standup, draft my
  standup or what did I do yesterday into the palette gives a standup
  written from your real work: what you finished, what is under way, and
  what is blocked and by what.
- **Ready-made decline reasons, and how often something is asked for**
  (2026-11-30). Declining from triage offers the reasons teams give most, a
  tap away; and an issue shows how many times it was asked for again, from
  the copies triage folded into it.
- **Sign-up by invitation, for going live early** (2026-11-30). A server can
  take sign-ups by invitation only: with invite codes set, a sign-up link
  goes only to someone with a code, or whose address a workspace invited.
- **Sapha decides triage, with a yes** (2026-11-30). Typing accept WEB-4, or
  decline WEB-5 because it is already in Settings, into the palette proposes
  that triage decision, made only once it is confirmed; Sapha’s panel can
  propose them too.
- **Triage from the command palette** (2026-11-30). On a board with triage
  on, the command palette offers Triage for that board, so its inbox is a
  few keys away.
- **The demo shows triage** (2026-11-30). The demo workspace’s board now has
  triage on, with its owner watching this week and two suggestions from
  outside waiting to be decided.
- **Operators can take a public page down** (2026-11-30). The people who run
  Robis can take a public release notes page down for abuse without the
  workspace, with one command naming its address.
- **Triage on Insights, and a rota that keeps working** (2026-11-30).
  Insights shows, for each board that uses triage, the month’s decisions,
  how long one typically takes and what waits now; the rota holds only
  members who can decide, and survives someone leaving.
- **A triage rota, and work waiting too long marked** (2026-11-30). A board
  can name who watches its triage, a week each in turn, and whoever’s week
  it is hears of each arrival; anything waiting over two days is marked.
- **Triage, smoothed** (2026-11-30). An issue sent to triage from a phone
  leaves the offline board at once, the Feed and the team’s week no longer
  count waiting work as opened, and the copy-of picker takes the arrow keys.
- **Guests can suggest issues into triage** (2026-11-30). On a board with
  triage on, a guest sees Suggest an issue: what they send waits in triage,
  title and description only, until a member accepts or declines it, and the
  guest hears which.
- **Release notes on a public page** (2026-11-30). An admin can put a
  shipped release’s notes on a page anyone with its address can read,
  without an account, after choosing and editing exactly what it says.
- **A triage inbox for work from outside** (2026-11-30). A board can hold
  issues filed by tokens, agents or the share sheet in a Triage inbox, where
  a member accepts, declines, marks a copy or snoozes each one before it
  reaches the board.
- **Releases and issue templates are on the audit trail** (2026-11-30).
  Making, renaming, shipping and removing a release, and making or removing
  an issue template, now each write an event to the workspace’s audit trail.
- **Phones keep the keyboard down, and sign-up keeps its address**
  (2026-11-30). On a phone, Sapha’s panel opens without pulling up the
  keyboard, and switching to sign-up on the sign-in page now shows in the
  address, so a reload or a shared link opens the same form.
- **Sapha’s panel is kinder to keyboards and screen readers** (2026-11-27).
  Closing Sapha’s panel puts focus back where it was, its confirmations keep
  the keyboard’s place, and a screen reader hears one short line per answer.
- **Sapha’s answers show their sources, and copy** (2026-11-27). Under each
  of Sapha’s answers, the issues it looked at are listed as links, so each
  claim can be checked at its source, and Copy puts the answer on the
  clipboard.
- **Signing in and up match the other account pages** (2026-11-27). The
  sign-in and finish-sign-up pages now use the same frame, fields, button
  and error as the reset, verify and unsubscribe pages.
- **Try again when Sapha could not answer** (2026-11-27). When Sapha’s
  latest answer failed, a Try again button asks the same question again,
  with no retyping.
- **Enter in the palette runs the command typed** (2026-11-27). When the
  words typed in the command palette name a command, Enter runs it; asking
  Sapha in those words waits at the end of the list instead of coming first.
- **Ask Sapha about an issue** (2026-11-27). An issue’s page has Ask Sapha:
  the panel opens with the issue named, and its suggestions ask what it
  waits on, for a summary, or who could take it.
- **Sapha’s lookups cost less** (2026-11-27). Each step Sapha takes reads
  its rules, its tools and the conversation so far back from the provider’s
  cache, so a step pays in full only for what is new.
- **Sapha is a full assistant now** (2026-11-25). Talk to Sapha in a side
  panel (Ctrl J): it looks things up as you in a few steps, answers with
  links to what it found, and proposes changes for you to approve.
- **Sapha’s assistant asks what keeps slipping too** (2026-11-25). With the
  assistant on, other wordings, such as which tickets keep rolling over on
  web, now reach the answer about work carried from earlier cycles.
- **Ask Sapha what keeps slipping** (2026-11-25). What keeps slipping, or
  what is stuck on Web, now has Sapha list the open work carried on from
  earlier cycles in each running cycle, with a link to all of it.
- **Filter a board to the work that keeps slipping** (2026-11-25). Boards
  with cycles have a new Carried over filter, showing only the work moved on
  unfinished from an earlier cycle, to talk through what keeps slipping.
- **Planning a cycle says when its days overlap another** (2026-11-25). The
  board’s Plan a cycle form now says, as the days are chosen, when they
  share days with a cycle already planned, naming it and its days.
- **The demo has a cycle cleared to celebrate** (2026-11-25). A new demo
  workspace now has the two weeks just ended, Groundwork, with all its work
  done, so its Feed opens with a cycle cleared and a well done to send.
- **A cycle is only cleared when it really was** (2026-11-25). A cycle whose
  unfinished work was moved on, or finished late, is no longer celebrated as
  cleared, and the burn-up never shows more done than planned.
- **The Feed celebrates a cycle cleared** (2026-11-25). When a cycle ends
  with every planned issue done, the Feed now says so, such as Web cleared
  Relaunch: all 8 done, with a well done to send.
- **How long ago reads true again** (2026-11-25). Times like 5 minutes ago
  on the Feed, in Spaces and on the security page were shown one unit too
  small, such as 5 seconds ago; they now read as they should.
- **The burn-up shows a cycle growing** (2026-11-25). When work is added to
  a cycle after its first day, its burn-up chart now draws what was planned
  by each day as grey steps, so growth is seen beside progress.
- **Cycle days read as days, in your language** (2026-11-25). Sapha’s answer
  after planning a cycle and a cycle that has not started yet now say Sun 6
  Dec rather than 2026-12-06.
- **Sapha points out work carried from earlier cycles** (2026-11-25). Asked
  how the cycle is going, Sapha now marks open issues carried on from
  earlier cycles, such as 2nd cycle, and lists them right after work under
  way.
- **Cards show work carried from cycle to cycle** (2026-11-25). An
  unfinished issue moved on from earlier cycles now shows which cycle it is
  in, such as 3rd cycle, on its card.
- **See how much was added to a cycle after it began** (2026-11-25). The
  cycle bar and Sapha’s cycle answer now say how many issues were added
  mid-cycle, after its first day.
- **Plan a cycle on a board opens after the ones already planned**
  (2026-11-25). The board’s Plan a cycle form now starts its days after the
  cycle running there, as Sapha does, and they can still be changed.
- **Ask Sapha to make a board** (2026-11-25). Create a board called Summer
  party from the event template: Sapha proposes it, and Do it makes the
  board with its starter issues.
- **Start any new board from a template** (2026-11-25). New board in the
  sidebar now offers Software, Event planning and Coursework, each with five
  starter issues, as well as an empty board.
- **A cycle Sapha plans starts after the ones already planned**
  (2026-11-25). Plan a two week cycle on Web now starts the day after the
  cycle running there, rather than on top of it.
- **Sapha’s assistant plans cycles and releases too** (2026-11-25). With the
  assistant on, requests in your own words can put an issue in a cycle or
  release, take it out, or plan a cycle or a release.
- **Sapha reads more of what is meant, and less of what is not**
  (2026-11-25). Put ABC-1 in cycle 3 now finds Cycle 3, a release can be
  called Launch for customers, polite words reach Sapha, and talk of release
  notes stays a search.
- **Ask Sapha to plan a cycle or a release** (2026-11-25). Type “plan a two
  week cycle on Web” or “plan a release Version 3 for friday”, and Sapha
  plans it once you say Do it.
- **Ask Sapha to put an issue in a cycle or a release** (2026-11-25). Type
  “put REL-4 in the current cycle”, “add WEB-3 to the release Version 2.0”
  or “take REL-4 out of the release”, and Sapha does it once you say Do it.
- **Ask Sapha to file from a template** (2026-11-25). Type “use the bug
  report template for Login loops” in the command palette, and Sapha files
  it from that template, with its description, priority and labels, once you
  say Do it.
- **Rename a release or move its day** (2026-11-25). A release still to ship
  can now be renamed, or its day moved or cleared, from Rename or move its
  day on the Releases page.
- **Confirmations that keyboards and screen readers can follow**
  (2026-11-25). Ship it and removing a template now move focus to the safe
  answer and say the question aloud, Escape cancels only the question, and
  Sapha leaves ordinary words about releases to search.
- **A notice the day before a release is due** (2026-11-25). The day before
  a release’s day, everyone with an issue still open in it, on any board,
  hears that it is due tomorrow and how many of theirs are open.
- **Narrow a board to a release** (2026-11-25). A board’s filters now
  include Release, and each board named on the Releases page opens that
  board narrowed to the release.
- **Shipping and removing ask first** (2026-11-24). Ship it on a release now
  asks once more, since shipping cannot be undone, and removing a release or
  a template asks before it goes for everyone.
- **Ask Sapha how the release is going** (2026-11-24). Type “how is the
  release going” or “what’s left for the release Version 2” in the command
  palette, and Sapha answers there with done of planned, its day and what is
  still open.
- **The demo arrives with a template and a release** (2026-11-24). A new
  demo workspace now keeps a Bug report template to file from, and a release
  three weeks out carrying four of the board’s issues.
- **Releases, with notes written when they ship** (2026-11-24). Plan a
  release, put issues from any board in it, watch how much is done, and Ship
  it to stamp it and get its notes, written from what was done, ready to
  copy.
- **Issue templates** (2026-11-24). Save any issue as a template, then file
  from it on any board: its title to finish, its description to fill in, its
  priority and labels come along.
- **A notice the day before a cycle ends** (2026-11-24). The day before a
  cycle’s last day, everyone with an issue still open in it hears that it
  ends tomorrow and how many of theirs are open, with a link to the board
  narrowed to the cycle.
- **Workload for the cycles running now** (2026-11-24). While a cycle runs,
  Workload on Insights can count only what each person has planned in the
  cycles running now, rather than everything open.
- **A burn-up chart for the cycle** (2026-11-24). Chart on the cycle bar
  draws how much of the cycle was done by the end of each day so far,
  against a dashed line of an even pace to all of it by the last day.
- **Ask Sapha how the cycle is going** (2026-11-24). Type “how is the cycle
  going” or “what’s left in the sprint on Web” in the command palette, and
  Sapha answers there: done of planned, days left and what is still open.
- **Move a cycle’s unfinished issues on** (2026-11-24). When a cycle ends
  with issues still open, the board says how many, and one press moves them
  into the cycle running now or the next one planned.
- **The demo board arrives with a cycle planned** (2026-11-24). A new demo
  workspace plans its unfinished work in a two-week cycle from the day it is
  made, so the board opens with the cycle’s progress and days left.
- **Cycles: plan a board’s work in stretches of days** (2026-11-24). A board
  can plan cycles, such as two weeks at a time; an issue is planned for one,
  the board shows the current cycle’s progress and days left, and Only this
  cycle narrows the board to it.
- **The demo shows the new things at work** (2026-11-24). A demo workspace
  now arrives with the team’s update on its board, one issue waiting on
  another, a weekly repeat and last week’s meeting notes with follow-ups;
  and the demo’s people react to chat and write the odd project update.
- **Sapha answers: who has an issue, and how it stands** (2026-11-24). Ask
  the palette “who has REL-4?”, “status of REL-4” or “how’s REL-4 going?”
  and Sapha answers there: its status, who has it, when it is due, its
  priority, and what it waits on.
- **Project updates: the team’s word on how a board is going** (2026-11-24).
  A board can carry a short written update, marked on track, at risk or off
  track; the latest shows above the board and on the feed’s project card
  beside the health worked out from its issues.
- **Fixes from a review of the day’s work** (2026-11-24). Six fixes from an
  independent review: a repeat that fails no longer holds up the rest,
  repeats stop for people who may no longer file issues, two opposite
  blocked-by links at once cannot make a loop, and assistance switched off
  sends nothing still waiting.
- **Repeats: issues filed on a schedule** (2026-11-24). A board can file an
  issue on a schedule (every day, every weekday, every week on a day or
  every month on a date) at an hour on the clock of whoever set it up, such
  as a weekly release check.
- **Workload: who is carrying what** (2026-11-24). Insights now shows each
  person’s open issues as a bar, with what is in progress, overdue, due this
  week or urgent, and says when someone is carrying well above the team’s
  typical load.
- **Sapha answers: what is blocking an issue?** (2026-11-24). Ask the
  palette “what’s blocking REL-4?” or “what is REL-4 waiting on?” and Sapha
  answers there, each blocker a link and finished ones struck through.
- **Blocked by: issues that wait on others** (2026-11-24). An issue can say
  what it waits on, by key; the board marks a waiting card Blocked until
  what it waits on is done, and the other issue shows what it is holding up.
- **Ask Sapha: requests in your own words, read by the assistant**
  (2026-11-24). Where assistance is on, a request Sapha does not read by
  itself gets an Ask Sapha row; only the words typed are sent, and what
  comes back goes to the same card that waits for Do it.
- **The team’s week, on the feed** (2026-11-24). A card on the feed counts
  the last seven days across the workspace (issues finished, questions
  answered, meetings held, documents changed, messages) and names who
  finished most.
- **A shared picture no longer goes missing from the issue made of it**
  (2026-11-24). Sharing a picture to Robis made the issue and the link but,
  about half the time, dropped the picture; changes waiting to be sent now
  always go in the order they were made.
- **Document history: see earlier versions, and put one back** (2026-11-24).
  A document keeps how it read as it changed, at most one version every ten
  minutes and the latest fifty; History shows them, and Put this back
  restores one for everyone, keeping what was there first so it can be
  undone.
- **Meeting notes, with follow-ups that become issues** (2026-11-24). Each
  meeting has notes that anyone in it can write and everyone can read;
  checklist, TODO and Action lines are follow-ups, and Make an issue files
  one and ticks its line with the new key.
- **Asked before? Similar threads while you write one** (2026-11-24). As a
  thread’s title is typed, threads anywhere in the workspace that share at
  least two of its words appear under it, answered ones first, so a question
  asked before is found instead of asked again.
- **Chat keeps your place: unread counts, a New line, and quick reactions**
  (2026-11-24). Each room shows how many messages wait for you, the room
  name carries a dot when another room has news, a New line marks where you
  stopped reading, and any message takes a quick reaction.
- **Ask Sapha in the command palette: plain requests, done once you say
  yes** (2026-11-24). Type “move REL-4 to done”, “give REL-4 to Ana”,
  “remind me about REL-12 tomorrow 9am”, “schedule Retro friday 3pm” or
  “what’s due today” into the palette; Sapha says what it will do, and
  changes nothing until Do it.
- **Snooze anything in your inbox, and Remind me on issues, messages and
  threads** (2026-11-24). Put an inbox entry off until later today,
  tomorrow, next week or a time you type in plain words, and it comes back
  unread then; Remind me on an issue, a chat message or a space thread does
  the same for something nobody told you about.
- **Search finds chat, spaces and meetings too** (2026-11-24). The search
  box, the search page and the command palette now find chat messages, space
  threads and their replies, and meetings, each opening right where it is.
- **Spaces tell you when someone replies, and when your answer is marked**
  (2026-11-24). Whoever asks hears of each reply, whoever is replied to
  hears too, and whoever answered hears once their reply is marked as the
  answer; each can be turned off like any other notification.
- **Assistance you can turn on: summaries, draft agendas and issues from
  chat** (2026-11-24). With a provider key on the server and an admin
  switching it on, a long thread or busy channel gets a Summarise button, a
  meeting a Draft agenda, and a chat message Make an issue; all marked as
  generated and saved nowhere until someone uses them.
- **Today, faces on every board and document, and agents writing beside
  you** (2026-11-24). A Today page gathers what is yours to do; the sidebar
  shows who has each board and document open; and an agent can now edit a
  document live with its own caret, as the demo’s Saphi does.
- **A livelier feed: who is here now, and Everyone back as it was**
  (2026-11-24). The feed opens on who is here now and the agents at work;
  Everyone again shows the check-in, the day’s shots, celebrations and
  project health above the posts; and in the demo, two teammates write in
  the same document at once.
- **Follow a space, and its new threads come to Following** (2026-11-24).
  Follow a space from its page and every new question, idea or tip there
  shows in your Following tab as one line that opens the thread.
- **Duplicate hints now come from a sentence model, served from the ML
  image** (2026-11-24). The composer’s duplicate hints and the triage agent
  now use the small sentence model that doubled recall in the measurement,
  fetched and hash-checked when the image is built, with word TF-IDF as the
  fallback.
- **Follow people, and a feed in three tidy tabs** (2026-11-24). Follow
  teammates and the Following tab shows only them; mute someone to quiet
  Everyone; the check-in, celebrations and project health move to
  Highlights, so posts are no longer buried under cards.
- **Sentence embeddings double duplicate recall on the new set; stemming
  does not help** (2026-11-24). Stemming, a small sentence model and a blend
  were compared on the new set’s dev half under a rule fixed in advance;
  only the sentence model met it, and on the test half it found 66% of
  duplicates against 34%, with fewer false alarms.
- **A second labelled duplicate set, scored on a test half fixed in
  advance** (2026-11-24). A new set of 120 queries tagged by kind of wording
  gap, split before any score and read once: character n-grams raised more
  alarms on nothing new, but neither model found a single reworded
  duplicate.
- **Robis in Spanish, and dates and numbers in your own locale**
  (2026-11-24). Choose Español under Account and the sidebar, calendar and
  Spaces read in Spanish; every date, time and number now follows your
  locale, so an American reader sees the month first.
- **Spaces for questions and answers, reactions on celebrations, a livelier
  calendar and two tinted light themes** (2026-11-24). Spaces bring
  forum-style topics into the workspace: ask, reply in nested threads, mark
  the answer and see who has been most helpful. Celebrations take reactions,
  the calendar marks today and now in colour, Mist and Meadow are light
  themes that are not all white, and the agent is now called RoRo.
- **Every dialog by keyboard, and Robis that says when it cannot be
  reached** (2026-11-24). Each dialog now opens from the keyboard, keeps
  focus inside, has a name, and closes on Escape with focus back where it
  was; and the page shown when Robis is down says so instead of blaming the
  connection.
- **Fourteen common attacks, each tried against Robis** (2026-11-24). The
  usual attacks on a new web app, from typing /admin to guessing the login
  code, are each tried in a test, and the one that found a gap is fixed.
- **Accessibility checked on every page, and what it found fixed**
  (2026-11-24). axe now checks every page the screenshots capture, on three
  themes, in CI, and the contrast, naming and keyboard problems it found are
  fixed.
- **Share a photo or link to Robis from a phone** (2026-11-24). With Robis
  installed, a photo, a link or some words shared from another app become an
  issue on the board you pick, with or without a signal.
- **Issues and comments offline** (2026-11-24). An issue seen once opens
  again with no network, and a comment written then waits on the device and
  is sent once when the connection is back.
- **Install Robis on a phone** (2026-11-24). Robis can be added to a phone’s
  home screen and opened as an app of its own, and every page has been
  checked at phone width.
- **An API reference, generated from the contracts** (2026-11-24). A
  readable API reference sits beside the OpenAPI document, both written from
  the contracts the server validates against, and a running server serves
  its own document.
- **GitHub pull requests on issues** (2026-11-24). A pull request whose
  title or branch names an issue key shows on that issue with its state, and
  merging it can move the issue to done.
- **Personal access tokens for the API, read only unless allowed to write**
  (2026-11-24). A person can make tokens for scripts that use the API as
  them: read only unless allowed to write, shown once, stored as a hash,
  revoked at once, with the last time each was used.
- **Outgoing webhooks, signed, retried and logged** (2026-11-24). Admins can
  send chosen events to another system: each delivery signed with HMAC,
  carrying an id a receiver can drop repeats by, retried over two and a half
  hours and shown in a delivery log.
- **Import issues from CSV, a Robis export or GitHub** (2026-11-23). A board
  can take issues from a CSV file, a Robis workspace export or a GitHub
  repository, with statuses and labels mapped, and running the same import
  again adds nothing.
- **Export a whole workspace** (2026-11-23). An admin can export everything
  a workspace holds, as JSON lines with its images in one zip, built in the
  background and downloaded once.
- **Empty views that say what goes there, and a demo workspace**
  (2026-11-23). Every empty view now says what belongs in it and offers the
  one button that fills it, and a demo workspace with example work can be
  opened from the first run.
- **A first run, and projects from templates** (2026-11-23). A new account
  goes straight from sign-up to a board with work on it: name a workspace,
  pick its look, invite a teammate, and start from a template.
- **A soak test, and the load test judged in CI** (2026-11-23). A thousand
  live connections held for half an hour with no growth and no ghosts, and
  every pull request’s load test held against the last three runs on main.
- **Failure drills, run on every push** (2026-11-23). CI now breaks the
  stack on purpose: the worker killed mid-send, the gateway killed under an
  open board, Postgres restarted under writes, the ML service stopped.
  Nothing is lost and nothing happens twice.
- **Automations: a page for rules, and more they can do** (2026-11-23). An
  Automations page where admins write rules in plain words, and rules that
  can tell someone, post in a channel or send a signed webhook.
- **Automation rules: the engine** (2026-11-23). Rules that act on issues by
  themselves: a trigger, conditions that must all hold, and one action, run
  once per change and named in the audit trail.
- **A week view of meetings and due dates** (2026-11-23). A Calendar page:
  the week’s meetings laid out in your own time zone, repeats included, with
  the issues due each day along the top.
- **Import meetings from an .ics file** (2026-11-23). Bring meetings in from
  any calendar app’s .ics file: times land right in any zone, weekly repeats
  come along, and for admins, invitees are matched to the workspace by
  address.
- **Your meetings in your calendar app, and weekly repeats** (2026-11-23). A
  private calendar feed for your meetings in every workspace, revocable at
  any moment, and meetings that repeat weekly at the same local time across
  clock changes.
- **Security checks in CI, a threat model, and how to report** (2026-11-22).
  An OWASP ZAP scan of the stack runs in CI with its findings triaged, every
  response now carries a policy, pages are cross-origin isolated, and a
  threat model and SECURITY.md are written.
- **A demo that is busy, not still** (2026-11-22). Run the stack with the
  demo profile and the seeded teammates stay online while they and two
  agents chat, post, react, comment and move work along.
- **The repository scanned in CI, and one header fewer** (2026-11-22). CI
  now scans the repository’s lockfiles for critical vulnerabilities with a
  fix and its files for secrets, and the web app no longer names its
  framework in a header.
- **Whole journeys, tested in a real browser** (2026-11-21). Seven journeys
  run in real Chrome against the container stack on every push and pull
  request, from sign-up through the mail sink to a stranger getting not
  found.
- **System health on Insights** (2026-11-21). Insights now show how often
  the hints are used and, for the people who run the server, its job queue
  and how quickly changes sync and reach open tabs, timed as the services
  work.
- **Insights: cycle time and throughput** (2026-11-21). An Insights page:
  how long work takes on each project and how much gets done each week, from
  the status changes the audit trail keeps, with the number of issues behind
  every figure.
- **Alert rules, tested, with a runbook** (2026-11-20). Prometheus alert
  rules for errors, slow requests, the job queue, the audit stream, the live
  connections and the ML service, each tested in CI and explained in a
  runbook.
- **Traces through the live updates and the duplicate hints** (2026-11-20).
  A write’s trace now reaches the realtime gateway’s fan-out to open tabs
  and the ML service’s duplicate hints, so each is a span in the request
  that caused it.
- **Log lines that lead to their trace** (2026-11-20). Every service now
  writes structured JSON logs, each line with its service, level, and the
  trace and span it was written in; the API’s carry the request id too.
- **One trace from a request to the mail it sends** (2026-11-20). Requests,
  the jobs they queue and the mail those send are now traced with
  OpenTelemetry as one trace, from the API through the queue to the worker,
  and through the MCP server for agents.
- **Rate limits that hold across instances** (2026-11-20). Rate limits and
  the waits after wrong passwords are now counted in Postgres, so several
  API instances share one budget, and IPv6 callers count by their /64.
- **Celebrations, with a way to opt out** (2026-11-20). The Feed marks the
  week’s milestones (a project finished, a 10th issue done, a year with the
  team, a new teammate), with a Say well done, and never for anyone who opts
  out.
- **Project health on the Feed** (2026-11-20). The Feed shows how each
  project is doing, from its issues: needs a look, on track, quiet or
  finished, with the numbers that led there.
- **A picture a day, from public image libraries** (2026-11-20). An agent
  can post an openly licensed, credited picture to the feed each day from
  NASA, Wikimedia Commons or Openverse, and now and then a meme.
- **A weekly check-in** (2026-11-20). Once a week the Feed asks what you are
  working on; your answer is a post, and your profile’s Working on line.
- **Swipe through Different shots** (2026-11-20). The Feed has a small stack
  of the day’s Different shots: swipe right to try one, left to set it
  aside, tap to read it all.
- **Different shots** (2026-11-20). An agent can post an idea a day for the
  team to try, as a story with a Try it button that opens that part of
  Robis.
- **A feed that ends** (2026-11-20). A Feed page for the team: posts of
  words or photos, three reactions and comments, pictures from rooms mixed
  in, and a clear "You’re all caught up" where it ends.
- **Pictures in chat** (2026-11-20). Paste a screenshot into the message
  box, or choose or take a photo, and it posts to the room as a picture.
- **Profiles** (2026-11-20). Each person has a profile in each workspace: a
  cover, what they do there, what they are working on, what they have been
  doing, and the images they have shared.
- **Stories** (2026-11-20). Share a photo or a few words with your workspace
  for 24 hours: rings on faces, a full-screen viewer, and a photo taken with
  no signal posts itself once you are back.
- **Passkeys** (2026-11-19). Sign in with your phone, laptop or a security
  key instead of a password: no address to type, nothing a fake site can
  use.
- **An email when you sign in from a new browser** (2026-11-19). A sign-in
  from a browser your account has not used mails you, with a link that signs
  you out everywhere if it was not you.
- **Growing waits after wrong passwords** (2026-11-19). The fifth wrong
  password for an address from one place starts a 30 second wait there, and
  each one after doubles it, up to a quarter of an hour.
- **Workspaces that require two-factor** (2026-11-19). An admin can require
  two-factor sign-in of everyone in a workspace; a member without it is told
  why, and how to turn it on.
- **Two-factor sign-in** (2026-11-19). Turn on two-factor sign-in from your
  account page: after your password, Robis asks for a code from an
  authenticator app, or one of ten recovery codes.
- **Undo an agent’s change** (2026-11-19). The agents page lists what each
  agent changed, in plain words, with Undo while nobody has changed it
  since.
- **Warmer greys** (2026-11-19). The default Midnight theme moves from a
  blue slate to softer, warmer greys, so the work reads first.
- **Priority and Other in the inbox** (2026-11-19). The inbox opens on
  Priority, what asks something of you, with everything else under Other,
  each with its unread count.
- **Today on the home** (2026-11-19). The home after signing in opens on
  Today: the issues assigned to you, where you were mentioned, and today’s
  meetings across every workspace.
- **Focus mode** (2026-11-19). Press the backslash key, or Focus in the top
  bar, to put the side panels away and leave only the board.
- **Discuss an issue in chat** (2026-11-19). Discuss on an issue starts a
  chat message about it, issue keys in chat open the issue, and each issue
  lists where it was talked about.
- **Issue peek** (2026-11-19). Open an issue over the board without leaving
  it: click a card or press Enter, and Escape or Back takes you straight
  back.
- **The home on one screen** (2026-11-19). The home after signing in now
  fits on one screen on a laptop or larger, with no scrolling: the greeting,
  what needs you, the live feed and your workspaces.
- **Quieter cards** (2026-11-19). Board cards drop their status menu and
  show a label dot, the due date and the assignee’s face, with Move and
  Delete appearing on hover.
- **One place for each thing** (2026-11-19). Chat moves to the right of the
  board, and everything in a workspace now shows in one place only: boards
  and docs on the left, rooms and people at the top of the chat.
- **The board at the centre** (2026-11-19). A workspace now opens on its
  board, with chat docked underneath like a terminal that you can resize,
  hide and bring back with Ctrl `.
- **Push notifications** (2026-11-18). Turn on push for a device from your
  account page, and get a prompt to open Robis when something new arrives,
  with nothing about it on the lock screen.
- **Notifications by email** (2026-11-18). Get mentions by email as they
  happen and everything else in one summary a day, each with a link that
  stops it without signing in.
- **Choose what you hear about** (2026-11-18). Turn each kind of
  notification on or off from your account, and hear when you are given an
  issue, someone comments on yours, or a meeting you are in moves.
- **The board by keyboard** (2026-11-18). Run the whole board from the
  keyboard: single keys to file, move between, change, select and delete
  issues, and a list of them on the question mark key.
- **A command palette** (2026-11-18). Press Ctrl K or Cmd K anywhere in a
  workspace to find an issue, a document, a channel or a person, or to file
  an issue, open a board or change the open issue’s status.
- **Due dates and sub-issues** (2026-11-18). Give an issue a day it is due,
  shown on its card as it nears and once it passes, and break an issue into
  sub-issues in the same project.
- **A page of search results** (2026-11-18). Press Enter in the search box
  for every match on its own page, narrowed to issues, documents or
  comments, with the matched words marked.
- **Change many issues at once** (2026-11-18). Pick cards on the board and
  move, prioritise, assign, label or delete them together; anything you may
  not change is left alone and named.
- **Board filters and saved views** (2026-11-18). Narrow the board by
  status, priority, assignee or label, share it as a link, and keep a filter
  by name for the whole workspace.
- **Labels on issues** (2026-11-18). Make labels in six fixed colours, put
  them on issues from the issue page, and see them as chips on the board.
- **Cards move by dragging, or by keyboard** (2026-11-18). Drag a card
  within or between columns, or lift it with Space and move it with the
  arrow keys; it works offline like every other change.
- **A page of what the agents did** (2026-11-18). Admins see each agent’s
  latest runs call by call, how many of its changes people kept, edited or
  reverted, and how the hints fare in use.
- **The composer’s hints are measured in use** (2026-11-18). Using or
  setting aside a duplicate or priority hint is counted, without naming
  anyone, beside the offline evaluation it differs from.
- **Whether people kept what an agent did** (2026-11-18). Each change an
  agent makes is judged after seven days: kept, edited by a person, or
  reverted, from the values before and after.
- **Every call an agent makes is recorded** (2026-11-18). Each agent call in
  its workspace becomes a step of a run: the tool, whether it worked or was
  refused, and how long it took; the MCP server has metrics too.
- **An optional one-line summary on triage comments** (2026-11-17). With a
  provider key set and a workspace’s consent, the triage agent adds a
  one-line summary from a language model; without either, nothing is sent
  anywhere.
- **Agents are marked wherever they appear** (2026-11-17). An Agent mark
  beside every agent in the team list, comments, activity and an issue’s
  delegate; admins add agents and their tokens from the Team panel.
- **A triage agent that suggests and changes nothing** (2026-11-17). A
  workspace can choose a triage agent; on each new issue it comments likely
  duplicates and a priority with their scores, and leaves every field to
  people.
- **Agents work through an MCP server** (2026-11-17). An agent connects at
  /mcp with its token and can search, read, file and update issues, and
  comment, as itself and no more.
- **Agents can join a workspace, on a short leash** (2026-11-17). Admins add
  an agent as a member or guest with a token shown once; it acts through the
  same permissions, retries and audit trail as anyone.
- **A page that does not start says why** (2026-11-16). The browser check
  now reports how long each page took to start, and for one that never does,
  what it was waiting on.
- **An edited issue keeps its assignee’s name** (2026-11-02). After an edit
  made on the board synced, the card lost the assignee’s name until the next
  full refresh; it keeps it now.
- **Base images are re-pinned on a schedule** (2026-10-31). Dependabot
  proposes new base image digests weekly and CI rebuilds and scans every
  Monday; the security upgrade step stays until a new base scans clean.
- **Each topic is written in one place** (2026-10-31). Status, known gaps
  and what is not being built live in the roadmap alone; stale lines saying
  account events are not recorded are corrected.
- **What’s new is written from one list** (2026-10-31). The README’s Latest
  and docs/WHATS_NEW.md are generated from the site’s changelog, and CI
  refuses them out of date.
- **Unused code is found, and refused** (2026-10-31). Dead definitions
  removed; CI checks for unused files, exports and dependencies.
- **Screenshots are kept once, as WebP** (2026-10-31). One copy of each at
  display size, written by the screenshot script; the web build no longer
  converts images.
- **The landing loads its heavy parts as you reach them** (2026-10-31). The
  field and the live demo are separate downloads, fetched near the screen.
- **The benchmark counts what a write costs afterwards** (2026-10-31). 14
  follow-up reads per write across 50 open boards; figures refreshed.
- **Image uploads hold their line** (2026-10-31). A capped line for
  decoding, a 503 with Retry-After past it, and the upload limit checked
  before the bytes arrive.
- **Old records are let go on a schedule** (2026-10-31). Retry records
  replay for 30 days, read notifications go after 90.
- **Indexes for the work that runs on a clock** (2026-10-31). A small index
  over pending jobs only, and one for removing expired sessions.
- **One query to know who you are and where you are** (2026-10-31). The
  session and your workspace role come from one database query.
- **One call for both composer hints** (2026-10-31). Duplicate hints and the
  suggested priority come from one request and one model load.
- **Mail goes out the moment it is queued** (2026-10-30). Queueing a job
  wakes the worker at once; it no longer polls every second.
- **Editing together works across gateways** (2026-10-30). Gateways tell
  each other which stored edit to read, so editors on different gateways see
  each other live.
- **The live connection sends only what a page shows** (2026-10-30). Pages
  name their project, issue or channel, and the gateway sends only those
  events.
- **A board reads only when its issues change** (2026-10-30). No more
  reading on every chat message or every five seconds; bursts of events are
  handled once.
- **Every route described once** (2026-10-29). One definition per route
  types the API, the web app and a generated [OpenAPI
  document](openapi.json); describing them found and fixed real drift
  between what the API sent and what the web app expected.
- **The database library is current** (2026-10-29). Drizzle 0.38 to 0.45,
  with error codes read through its new error wrapping.
- **CI installs exactly what is locked, and runs the Python tests**
  (2026-10-29). Frozen installs, a Python 3.11 job from a hashed lock, and
  caching for downloads and image layers.
- **One image library, and none in the web app** (2026-10-29). One sharp
  version across the repository; the landing’s screenshots are WebP made at
  build, and the web image carries no image library.
- **Every package lists what it uses** (2026-10-29). The top level installs
  only tooling; the tests and scripts are packages that declare their
  imports, checked in CI.
- **Each image carries only its own service** (2026-10-29). The gateway and
  worker images no longer hold the API’s web server or image library, and CI
  checks each image after building it.
- **No service reaches into another** (2026-10-29). File storage is a
  package of its own, the worker no longer depends on the API, and a test in
  CI refuses any import from one service into another.
- **Every workspace has a storage limit** (2026-10-29). Each workspace can
  store up to 1 GB of images; an upload past it is refused before it is
  read, and owners see the usage on the home.
- **Delete your own account** (2026-10-29). Delete your account from Account
  settings, with your password and a choice for each workspace you own; your
  details are removed and your work stays under "Deleted user".
- **Erasure has its own key, and leaves a receipt** (2026-10-29). Only
  `audit:erase`'s own account can blank the audit trail’s personal fields,
  and each erasure records counts and a commitment, never the person.
- **A database account per service** (2026-10-29). The gateway and the
  worker each connect as their own database account, granted only what their
  code does.
- **The ML service can read one view, and nothing else** (2026-10-29). The
  duplicate and priority service has a database account that can read one
  view of issue fields, owned by the migrations, and nothing else.
- **The whole stack tested as production runs it** (2026-10-29). CI now also
  runs the stack in production mode: HTTPS through the proxy with a
  throwaway certificate, mail over TLS, a fresh audit key and no demo data,
  driven by the same end-to-end and browser tests.
- **One address for the whole app** (2026-10-29). The app, the API and the
  live gateway share one address behind an edge proxy: one web image runs
  anywhere, a production build pointing at localhost is refused, and no
  other site is allowed to read the API. See [DEPLOY.md](DEPLOY.md).
- **A live river of your team’s two weeks** (2026-10-23). Two weeks of
  activity as a river, one band per workspace in its colour; hover a day for
  counts, and each live change ripples from today.
- **A live home after you sign in** (2026-10-23). The first page after
  signing in now greets you over the landing’s field of points, which
  ripples with your teammates' changes, and shows what is assigned to you, a
  live feed, and a tile per workspace with its open issues, activity and who
  is here now.
- **One configuration loader that fails closed** (2026-10-23). Every service
  and command-line tool reads its settings the same way, and in production a
  missing database or web address, or a plain-http one, stops it at start-up
  instead of falling back to localhost.
- **The demo account is ready in the container stack** (2026-10-23). The
  stack now seeds a demo account (its sign-in is in docs/GETTING_STARTED.md)
  as owner of a populated workspace, with a confirmed address and a picture,
  so it can be tried without signing up.
- **A strict security policy for every page** (2026-10-23). Pages run only
  scripts the server stamped for that response, so injected script cannot
  run; nothing may frame Robis; HTTPS is pinned in production; and only the
  camera is allowed, for Robis itself. A browser test in CI loads the real
  pages and fails on any violation.
- **Sign up with your email first** (2026-10-23). Creating an account now
  starts with just your address and always says "check your inbox", so the
  form never reveals who already has an account. The link in that email
  finishes signing up, works once for 24 hours, and confirms your address as
  it does. Asking again never cancels a link already sent.
- **Email invitations that give nothing away** (2026-10-20). Inviting by
  email answers the same whether or not the address has an account, sends
  the same email either way, and the pending list shows the address as
  typed. Whoever owns the address sees the invitation once it is confirmed.
  The cap on unanswered invitations now counts per sender, so throwaway
  workspaces cannot block a real one, and a reserved name spelled with a 1
  for an i (adm1n) is refused.
- **Safer by default before going live** (2026-10-20). Every service refuses
  to start without being told which environment it is in. In production the
  session cookie is always Secure and host-only. Writes from another site
  are refused. Metrics moved off the public port. A session unused for 7
  days ends, and deleting a workspace asks for your password.
- **Asked again when the terms change** (2026-10-20). Sign-up now keeps when
  you confirmed your age and which version of the terms you agreed to. When
  the terms change, you are asked again before you go back into a workspace.
  Accounts whose username was given to them are asked once to keep it or
  pick their own.
- **Invitations you answer** (2026-10-16). Adding someone to a workspace now
  sends them an invitation. It shows in their inbox and on their workspaces
  page, and nothing joins their list until they accept. Joining needs a
  confirmed email address; admins see who has not answered and can withdraw
  an invitation.
- **A username nobody else can wear** (2026-10-16). Lookalike names (`ada.l`
  and `ada_l`, `b0b` and `bob`) count as the same name. A name you let go is
  held for 90 days, and only you can take it back. A mention points at the
  person it meant when it was written, so an old `@name` never reaches
  whoever takes that name later.
- **A short tour before you sign up** (2026-10-16). Get started opens six
  slides of their own first: sourced quotes from Grace Hopper, Eisenhower
  and Fred Brooks, a messy desk to sort into a board, a tunnel where notes
  wait for signal, what signing up asks for, then the form, over a loom of
  slow threads. A two-finger trackpad swipe turns the slide.
- **Your own sign-in history, and a way to erase someone** (2026-10-15).
  Account settings show your sign-ins, failed attempts, password changes and
  sessions signed out, signed and seen only by you. Member events keep
  usernames beside the trail, so a person can be erased without breaking the
  chain (a design, for legal review).
- **An audit trail that records who reads it** (2026-10-15). Reading,
  exporting and checking the trail are events in it, and a link on another
  site cannot add one in an admin’s name. Checks start from a signed
  checkpoint, so they stay quick, with a full check one click away, and the
  who filter lists former members by username.
- **An audit trail the database cannot quietly rewrite** (2026-10-15). The
  app connects as a role that can add audit events but not change, remove or
  empty them, and new events are signed with a key kept outside the
  database. A rewrite without the key is caught, even of a whole chain.
- **Every service as a container, checked on every push** (2026-10-15).
  Images for the web app, API, gateway, worker and ML service, and one
  compose file that runs them with Postgres, object storage and a mail
  catcher. CI builds them, waits for every health check, drives the stack
  end to end, and fails on fixable critical vulnerabilities.
- **Reset and confirmation emails over real mail** (2026-10-13). Password
  resets and address confirmations go out over SMTP, sent by the worker so a
  slow mail server never slows a request. Failed sends retry, then stay
  visible as dead letters. `bun run mail:start` runs a local inbox.
- **The demo password works only in development** (2026-10-13). Outside
  development the API refuses the README’s demo password everywhere, and the
  seed script refuses to run against production.
- **Images on issues and comments** (2026-10-13). Attach a photo, take one
  with the camera, or paste a screenshot. Images are stripped of metadata,
  screenshots stay lossless, and only members can open them. One added with
  no network waits on the device and uploads exactly once on reconnect.
  Storage is local disk or any S3-compatible store, and deleting an issue,
  comment or workspace removes its files.
- **Documentation that agrees with the code** (2026-10-13). Every relative
  link in every Markdown file resolves, test counts live in one place (the
  roadmap), and CI checks both on every push, including proving the check
  fails on a deliberately broken link.
- **A picture before you start** (2026-10-13). New members upload a photo,
  take one with the camera, paste a screenshot or pick a generated pattern
  before using a workspace; the API and the live feed hold that line too.
  Photos are re-encoded with all metadata removed, location included, and
  are shown only to people who share a workspace.
- **Usernames** (2026-10-09). Everyone picks an `@username` at sign-up;
  teammates add and mention each other by it. Email addresses are shown only
  to workspace admins, and the audit trail names people by username, not
  email. Sign-up now asks for an age confirmation and links draft terms and
  privacy pages, both marked for legal review.
- **A tamper-evident audit trail** (2026-10-09). Every change in a workspace
  is recorded in the same transaction, numbered, and chained with SHA-256,
  so an edited or deleted event is named when the chain is checked. Admins
  get a security view and an export; an operator can stream the trail to a
  SIEM over HTTPS, with an idempotency key per event.
- **Request hardening** (2026-10-09). The API no longer trusts any client to
  name its own address (`TRUST_PROXY` now defaults to no proxy), every
  request carries an id from the API through to the ML service, and pages
  with a token in the link send no referrer and are never cached.
- **Priority suggestions in the composer** (2026-10-09). Typing an issue
  title offers a suggested priority with its score, filed only if you press
  Use. Below 40 triaged issues the model says so instead of guessing.
- **Duplicate detection, measured** (2026-10-09). A labelled set of 84
  queries, threshold chosen on one half and reported on the other: precision
  0.79, recall 0.62, and none of the 7 duplicates that share almost no
  words.
- **Character n-grams tried, and not adopted** (2026-10-09). None of five
  representations found more reworded duplicates without more false alarms.
- **A live landing page** (2026-10-09). The name letter by letter over a
  WebGL field, and a demo where you cut the network and watch it merge.
- **An authenticated ML service** (2026-10-08). A token it refuses to start
  without, and duplicate hints that degrade to nothing when it is down.

<!-- whats-new:end -->

What comes next, and what is deliberately not being built, is in the
[roadmap](ROADMAP.md); the platform plan that came before it is
[PLATFORM_PLAN.md](PLATFORM_PLAN.md).
