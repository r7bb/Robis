import { DraftLegalPage } from '../../components/legal/draft-page.tsx';
import { canonical } from '../../lib/seo.ts';

export const metadata = { title: 'Privacy (draft) · Robis', ...canonical('/privacy') };

export default function PrivacyPage() {
  return (
    <DraftLegalPage title="Privacy notice">
      <p>
        What the code stores, described plainly. It is not a statement of compliance with any law.
      </p>
      <h2>Your account</h2>
      <p>
        Your email address (to sign in and recover the account), your name, your username, and a
        password hash. Accounts that existed before usernames were given one made from the start of
        their email address; it can be changed in Account. The password itself is never stored.
        Sessions record when they were used and the browser's user agent, so you can see and revoke
        them in Account. Each browser you sign in from also keeps a random cookie of its own, stored
        here only as a hash, so that a sign-in from a browser you have not used before can be
        emailed to you. A browser not seen for 400 days is forgotten. A passkey you add is kept as
        its public key, the name you give it, and when it was added and last used; its private key
        stays on your device. If the mail provider reports that mail to an address bounced for good
        or was marked as spam, Robis keeps a keyed fingerprint of that address (never the address
        itself), the reason and when it was reported, and stops sending mail to it; you can turn
        mail back on in Account, and deleting your account removes the fingerprint.
      </p>
      <h2>Signing in with Google, GitHub or your company</h2>
      <p>
        Where the people who run this server have turned it on, you can sign in with Google, GitHub
        or your company’s own sign-in. Linking one keeps which provider it is, the id that provider
        uses for you, the email address it gave (updated each time you sign in with it), and when it
        was linked and last used. Nothing else from the provider is kept: no password, no token and
        no list of contacts. While a sign-in with a provider is under way, the id and address it
        gave wait for at most ten minutes, then go. These details are in the copy of your account
        you can download, and are deleted when you unlink the provider or delete your account. The
        provider itself learns that you signed in to this server; what it keeps is under its own
        privacy notice.
      </p>
      <h2>Asking for an invite code</h2>
      <p>
        While signing up takes an invite code, the sign-up page lets you ask for one. It keeps the
        email address you give, the line about yourself if you write one, and when you asked. Only
        the people who run this server can see the list; they use it to write back to you with a
        code. Asking again from the same address replaces your earlier line, so there is one request
        per address. A request is deleted once it is answered or turned down, and after 90 days in
        any case. Your network address is counted, briefly, to limit how often one network can ask;
        it is not kept with the request.
      </p>
      <h2>Trying it without an account</h2>
      <p>
        A sandbox asks for no email address, name or password. It keeps your answer to the age and
        terms question, the session with your browser's user agent, and whatever you add to its demo
        workspace. Your network address is counted, briefly, to limit how many sandboxes one network
        starts. After 24 hours, or sooner if you end it, the sandbox and everything in it is
        deleted. Your browser also keeps a small cookie saying only that it is in a sandbox, so the
        page can make room for the sandbox's notice as it loads; it holds nothing about you, and it
        is removed when the sandbox ends or after a day.
      </p>
      <h2>Trying the models on How it works</h2>
      <p>
        The title or description you type into the duplicate finder or the planner on How it works
        is sent to the model to answer you, and then dropped: it is not stored or written to the
        logs. Your network address is counted, for about a minute, to limit how often one network
        can ask. If you choose to take a drafted plan, a rule you made or a title you checked into a
        sandbox, it goes with you to the try page in the part of the address your browser does not
        send. Once you start a sandbox, the sandbox opens with it, and from then on it is treated
        like anything else you do in that sandbox.
      </p>
      <h2>People without an account</h2>
      <p>
        A board can have a request form that anyone with its link can fill in. What they send (a
        title, details if they write any, and an email address if they give one, so they can be
        answered) becomes an issue waiting in that board’s triage, seen by the members of the
        workspace and kept as any issue is. The email address is written into the issue’s
        description and nowhere else, not in a log or the audit trail. The network a request comes
        from is counted for a few minutes to limit how many one network can send, and is not kept
        with the request. How someone who used a form asks for what they sent to be removed is for
        review.
      </p>
      <p>
        A board can also have a feedback page that anyone with its link can read. Someone without an
        account can post an idea there (a title, details if they write any, and an email address if
        they want to hear about it) and vote for the ideas the team chose to show. A new idea
        becomes an issue waiting in that board’s triage and is not shown on the page until a member
        of the workspace shows it. The email address is kept with the idea only: the workspace’s
        admins see it, it is never shown on the page, and it is not written into the issue, a log or
        the audit trail. It is included in the export a workspace admin downloads. An admin can
        remove an address from every idea in the workspace, or delete an idea with its votes and
        address, when someone asks. To count one vote per browser, the page asks Robis for a voting
        pass holding a random code and keeps it in that browser’s storage; Robis keeps only a
        scrambled form of the code (a salted hash) with each vote and its time, never the pass, a
        name or a network address. An idea whose title or details contain an email address is
        refused, so contact details stay in the email box. The network an idea, pass, vote or page
        read comes from is counted for a few minutes, under a hash, to limit how many one network
        can send.
      </p>
      <p>
        A workspace that publishes its changelog can show its latest releases on its own website
        through a small What’s new widget. The widget sets no cookies, runs no scripts and keeps
        nothing about the people who see it.
      </p>
      <p>
        A workspace admin can also give a board an email address, at the workspace’s own domain,
        delivered to Robis by a Cloudflare Worker the admin runs. An email sent to it becomes an
        issue on that board, or a comment on the issue it replies to: its subject, its words with
        any quoted earlier emails cut off, the files attached to it that Robis keeps, and the
        sender’s email address, so they can be answered. These are kept as any issue or comment is,
        seen by the members of the workspace. The sender’s address is written into the issue or
        comment and nowhere else; to recognise the same email sent twice, and replies, Robis keeps a
        one-way fingerprint of each email’s message ID, not the ID itself. How often one sender
        writes is counted for an hour under a fingerprint of their address, not the address. As with
        the request form, how a sender asks for what they sent to be removed is for review.
      </p>
      <p>
        A workspace admin can invite someone by email address before that person has an account. The
        address is kept with the invitation, and the invitation is emailed to it. When the
        invitation is accepted, declined, withdrawn or lapses, it is deleted with its address; the
        audit trail records that it happened, without the address.
      </p>
      <h2>Inside a workspace</h2>
      <p>
        What you create there, and an audit trail of changes. The trail names people by username and
        id, not by email, and is kept for as long as the workspace exists, including after an
        account is deleted. It also records when a workspace admin reads, exports or checks it.
        Admins can still see the usernames of people who have left a workspace, next to their past
        events. For events recorded from October 2026 on, a username can be erased from the trail on
        request; how and when that is done is for review. How long the trail should be kept is an
        open question for review.
      </p>
      <p>
        A member can hand an issue to a coding agent the workspace added. Robis keeps who asked,
        their instructions, and what the agent reported and finished with, as workspace content: in
        the export, and kept as the issue is. If the account of the person who asked is deleted, the
        hand-off stays and no longer says who asked. Robis runs no model for this. The agent is a
        program someone in the workspace runs themselves, and what it reads through its token (the
        issue, its comments and linked issues) goes to wherever that program runs, under the terms
        of whoever provides it.
      </p>
      <p>
        A deleted issue is kept in the workspace’s Trash for 30 days, with its comments, files and
        the rest that went with it, so a member who may delete issues can bring it back. After 30
        days, or sooner if someone deletes it for good or empties the Trash, it is removed with its
        files.
      </p>
      <p>
        A document you start as &ldquo;Only me&rdquo; is a draft: nobody else in the workspace can
        find or open it, admins included, until you publish it. The workspace’s audit log, which
        admins can read, notes that a draft was started, changed or deleted, by whom and when, but
        never its title or words. Drafts leave in your own account copy, not in the workspace’s
        export, and are deleted when you leave the workspace or delete your account. Someone who may
        edit a published document can share it by link: anyone who has that link can read the
        document, without an account, until the link is turned off or replaced. The page shows the
        title, the text and when it last changed, and the workspace’s name only if they choose;
        never comments or who wrote it. The network a page is read from is counted for about a
        minute to limit how often one network can read, and is not kept.
      </p>
      <p>
        From December 2026, when you edit a document, Robis keeps who made each edit and, once the
        edits are folded together, how many characters each person put in and took out on each day.
        It never keeps a judgement of what anyone wrote. Edits from before then are not credited to
        anyone, and an agent run from the server is not counted, as it records its own work. These
        counts are in the copy of your account you can download, with the workspace’s name and the
        document’s title only where you are still a member. If you delete your account they stay in
        the workspace under &ldquo;Deleted user&rdquo;, as time logged does. Whether that is the
        right line is for review.
      </p>
      <p>
        Members of a workspace can see a contribution record for any other member there (guests have
        none): what that person did over a period, such as issues finished and filed, reviews,
        documents written in, decisions, answers, meetings they said yes to and time they logged. It
        is worked out when someone opens it, from the audit trail and what the workspace already
        keeps, and is never stored. It is a set of separate counts with the events behind them, not
        a score, and it does not rank people. Robis records that someone said yes to a meeting, not
        that they went. Guests do not see records, their own included. A record can be downloaded as
        a file that names the part of the audit trail it was built from, so it can be checked later.
        That check covers only the parts that come from the audit trail; documents, time, meetings
        and answers come from records that can change, and the check says nothing about them. The
        counts are counts of activity, not evidence of quality or effort. Who may see records, and
        whether people outside the team ever should, is for review.
      </p>
      <p>
        An admin can turn on team check ins, which are off by default. Every few weeks each member
        is asked what they did, what got in their way, and whether each teammate did what they
        agreed (yes, partly or no, with an optional note). Guests and agents never answer and are
        never rated. Your answers are yours to change while the round is open. The ratings about you
        are shown only to you, only once the round has closed, and only as counts with the notes,
        never who gave which; with fewer than three ratings you are told only that your teammates
        answered. No other route in Robis reads them, admins and owners included, and they are not
        in the workspace’s export. The activity log records that someone answered, never what they
        said or about whom. Answers and ratings are kept until the workspace is deleted, an owner
        clears them, or you delete your account, when your answers and every rating you gave or were
        given go. Your answers, the ratings you gave and your own results are in the copy of your
        account you can download. How long they are kept, and who should ever see more, is a draft
        for review.
      </p>
      <p>
        Robis used to offer course mode, with an observer, and course pages for instructors; it no
        longer does. What was recorded while it was offered (answers to course mode, courses and
        their schedules) is kept, and nothing in Robis shows it. Rosters are still deleted after 7
        days and course invitations after 30, as before. Someone who was a course's observer no
        longer reaches the team's workspace. Your answers go when you leave the workspace or delete
        your account, and deleting your account also ends your place teaching any course. This
        paragraph is a draft for lawyer review.
      </p>
      <p>
        Photos you share (on issues, in chat, as stories, on your profile and on the feed) are
        stored without their location or camera details and shown only to members of that workspace.
        Stories go after 24 hours. When you delete your account, your stories, profile covers, photo
        posts and reactions on the feed go with it; the words you wrote, your chat messages and
        pictures, and images on issues stay in the workspace under &ldquo;Deleted user&rdquo;.
        Whether that is the right line is for review.
      </p>
      <p>
        A voice note you record on a comment is kept as it was recorded and shown only to members of
        that workspace, with the comment. Where your browser can type out speech, the words it typed
        out are the comment’s text; some browsers (Chrome among them) send the sound to their
        maker’s servers to do that, which Robis does not control. The microphone is asked for only
        when you press record. A voice note goes with its comment, its issue or its workspace, is in
        the export a workspace admin downloads, and goes when you delete your account; the words of
        the comment stay under &ldquo;Deleted user&rdquo;, as other comments do. Whether that is the
        right line is for review.
      </p>
      <p>
        A huddle, a voice call in a chat room or a direct conversation, is not recorded and nothing
        said in it is stored. The sound, and a screen someone shares, go directly between the
        browsers of the people in it, not through Robis. To find a way to each other, those browsers
        ask public STUN servers (by default Google’s and Cloudflare’s), which see each person’s IP
        address, as the other people in the huddle can too. Whoever runs Robis may add a relay
        (TURN) server of their own, which would then carry the sound for people who cannot reach
        each other directly. While a huddle is on, Robis keeps in memory only who is in it, muted or
        sharing a screen, shows that to the people who can see the room or conversation, and forgets
        it when they leave. The microphone is asked for only when you join, and a screen only when
        you choose to share one. Whether that is the right line is for review.
      </p>
      <p>
        Your profile in a workspace can say, if you choose to fill them in, what you do there, what
        you are working on, a line about you, your pronouns, where you work, your school, where you
        are based, a website, up to four links and a longer intro. Each is optional, is shown only
        to members of that workspace, and is left out of the export a workspace admin downloads.
        They go when you leave the workspace or delete your account.
      </p>
      <p>
        If you plan time on issues in Plan my week, Robis keeps each block: which issue, when it
        starts and ends, and when you made it. Only you can see your plan: other members, admins
        included, cannot, and it is left out of the workspace’s audit trail and its export. It is in
        the copy of your account you can download. Your blocks go when their issue is deleted, when
        you leave the workspace or are removed from it, and when you delete your account. They show
        in your calendar feed only if you turn that on. A timer started from a block is kept in your
        browser until you stop it; stopping it logs the time on the issue, as any time logged is.
      </p>
      <p>
        A workspace admin can connect the workspace to Slack or Discord. Nothing is sent there until
        they do. Then, for the boards and kinds of news the admin chooses, a short post goes to the
        channel they chose: the issue’s key, title and link, who did it, its status, and at most the
        first 200 characters of a new issue’s description or a comment. Slack or Discord keeps that
        post under their own terms, which Robis does not control. If you type /robis link there,
        Robis keeps your user id and your name there beside the link while it waits for you to
        confirm it here, for ten minutes at most; your name there goes when the link is used, is
        voided or runs out. Once you confirm it, Robis keeps your user id in Slack or Discord beside
        your membership, so you can file issues from there as yourself. It is in your account copy,
        and it goes when you unlink, leave the workspace or delete your account, or when the admin
        disconnects that app. The workspace also keeps the id of the one Slack team or Discord
        server its app answers. Whether that is the right line is for review.
      </p>
      {/* Decisions from Slack or Discord (X3): a draft for lawyer review. */}
      <p>
        Once linked, you can also record a Slack or Discord message as a proposed decision. Robis
        keeps the message’s words, up to 2,000 characters, as the decision’s statement, with its
        first line as the title, as part of the workspace’s content, proposed by you. A mention of
        someone in the message is kept as “@someone”, or as the name Slack wrote beside it, never as
        their id. Beside the decision Robis keeps which app it came from, the ids of the team or
        server, the channel and the message there, and a link back to the message; never who wrote
        the message, and never anything from a direct message, which it refuses. These go with the
        decision, and are in the workspace’s export. Opening the link back takes you to Slack or
        Discord, under their terms. This paragraph is a draft for lawyer review.
      </p>
      <p>
        A decision recorded in a workspace keeps who proposed it, who owns it and who decided it, as
        part of the workspace’s content: its members see them, its export includes them, and if you
        delete your account they stay without your name. Which decisions you follow is yours: it is
        in the copy of your account you can download, not in the workspace’s export, and it goes
        when you leave the workspace or delete your account.
      </p>
      <h2>Your account history</h2>
      <p>
        Robis records when your account is signed in to, a sign-in fails, you sign out, your
        password is changed or reset, and other sessions are signed out. Only you can see this
        history, in Account settings. It does not record where a sign-in came from.
      </p>
      <h2>Who sees what</h2>
      <p>
        Only members of a workspace see its contents. Teammates see each other's name and username;
        email addresses are shown only to the workspace's admins and owners. If you choose to show
        your local time in Account, your time zone is stored and shown to people in your workspaces;
        it is off until you turn it on, and turning it off clears it. Time you log on an issue (how
        long, the day and a note) is seen by the issue's workspace, and can be removed by you or an
        admin; if you delete your account, it stays under "Deleted user" without its notes. A
        dashboard you make is seen only by you until you share it with the workspace. If you delete
        your account, your private dashboards go with it and shared ones stay for the workspace
        without your name; a copy of your account includes your dashboards.
      </p>
      <h2>Feature usage counts</h2>
      <p>
        A workspace owner can turn on Share feature usage counts in the workspace’s settings. It is
        off for every workspace until an owner turns it on. While it is on, Robis counts which
        features are used in that workspace, as one number per feature per day: for example, how
        many issues were filed, documents edited or chat messages sent that day. The features
        counted are a fixed list of twenty, named in the setting. Nothing else is kept with a count:
        never what anything says, a title, a name, a user id, an IP address or anything about one
        person, and a count does not say who did it. No cookie or script is added for this. The
        counts stay in this server’s own database and are not sent to an analytics service or anyone
        else. The workspace’s owner can see its counts for the last 30 days. The people who run this
        server can print a report that adds together every workspace that shares its counts, and
        never shows one workspace on its own. In both, a number below ten shows only as fewer than
        ten. Counts are deleted after 13 months, when the workspace is deleted, and at once when an
        owner turns the setting off, which also stops the counting straight away. The audit trail
        records who turned it on or off. This paragraph is a draft for lawyer review.
      </p>
      {/* Yearbook (X4): drafted for lawyer review, like every paragraph on this page. */}
      <h2>Annual archives</h2>
      <p>
        A workspace owner or admin can make an annual archive: a folder of plain pages, built and
        downloaded the way a workspace export is, and kept for the same week. It holds the
        workspace’s name, every board with its columns and the titles, keys, priority, due days and
        assignee’s name of the issues on it, the workspace’s decisions with their options and the
        objections and concerns recorded on them and who wrote each, approved minutes with every
        approved version, the proof of work pages members published and let search engines list, and
        each member’s contribution record over the last year as counts, where a count below ten
        shows only as fewer than ten. People appear by name alone. It never holds direct messages,
        chat channels or messages, email addresses, usernames, secrets or tokens, private boards the
        person making it is not on, or proof of work pages kept unlisted. It is signed with the
        server’s proof key so anyone can check it has not been changed; it does not contact Robis
        when opened or checked. Once downloaded, the copy is the downloader’s to keep, and deleting
        the workspace or an account does not reach it. Making and downloading one is in the audit
        trail. This paragraph is a draft for lawyer review.
      </p>
      {/*
        Draft for lawyer review: what a public record shows of people, and
        of meetings whose notices are published there (title, start, online
        or not and the agenda as written; never the join link, attendees or
        notes).
      */}
      <h2>An organization’s public record</h2>
      <p>
        A workspace owner can put the organization’s record on a public page, in the workspace’s
        settings. It is off for every workspace until an owner turns it on, and anyone with the
        page’s address can read it without an account. It shows motions adopted by a vote, minutes
        as a motion approved them, and decisions that were decided and are not on a private board.
        Motions and decisions name seats, such as President, not people. Approved minutes are shown
        word for word as they were approved, so they show the display names of the people they
        record as present and of seat holders beside their seats, and anything else written in them.
        Minutes Robis drafts count the agenda items discussed in closed session and never name them.
        While the page is on, a meeting’s organiser or an admin may also publish that meeting’s
        notice there: its title, when it starts, whether it is online and its agenda as written, so
        a name or anything else written in the agenda is public with it. The notice stays until the
        meeting ends, or until it would have started if it was cancelled, and can be taken down at
        any time. Changing the meeting’s title or agenda takes its notice down until it is published
        again, and turning the page off takes every notice down. Never on the page: email addresses,
        usernames, pictures, direct or chat messages, documents, draft minutes, a meeting’s join
        link, who was invited or its notes, or anything on a private board. Search engines are asked
        not to list it. Turning it off ends the page at once; copies someone made before then are
        outside Robis. The audit trail records who turned it on or off, and who published or took
        down each meeting’s notice. This paragraph is a draft for lawyer review.
      </p>
      {/* Draft for lawyer review: reimbursement requests and their receipts. */}
      <h2>Reimbursement requests</h2>
      <p>
        In a workspace with organization mode on, a member can ask to be paid back for something
        they bought for the group. A request keeps what it was for, the amount and currency, the day
        it was spent, who asked, and who approved or sent back each step and when. Its receipts are
        the images and PDFs the member adds, and they can hold personal data: a name, the last
        digits of a card, an address, or what was bought. Pictures are stored without their camera
        details and PDFs without their metadata, as with any file. A request and its receipts are
        read by the person who asked, by whoever holds one of its approving seats today or decided a
        step of it, and by the workspace’s owners and admins; a draft by the person who asked alone.
        They are not in the workspace’s activity feed, on the public record or in an annual archive.
        A submitted request and its receipts are in the export a workspace admin downloads; a draft
        is not. The requests you filed, drafts included but without their receipts, and the seats
        you were given are in the copy of your account you can download. Robis moves no money:
        marking a request paid only records the day. Requests and receipts are kept while the
        workspace stands and go with it. When an account is deleted, its requests go with it,
        receipts and all, unless the group already approved or paid them: those stay for the group’s
        accounts, shown as from &ldquo;Deleted user&rdquo;. A draft, a request still waiting, one
        sent back or one withdrawn is deleted, with the notices that named it. The audit trail
        records each step, never what a receipt shows; what a request was for is kept there as the
        person’s own words and erased with their account. This paragraph is a draft for lawyer
        review.
      </p>
      {/* Draft for lawyer review: the dues record. */}
      <p>
        In a workspace with organization mode on, the group can keep a dues record: whether each
        member paid or was let off each dues period, who marked it and when, and any short note,
        kept while you are in the workspace and deleted when you leave it, read by its owners and
        admins and by whoever holds the paying seat today, while each member sees only their own,
        and included in the workspace’s export and in your own account copy; Robis moves no money.
        This paragraph is a draft for lawyer review.
      </p>
      {/* Draft for lawyer review: the attendance record. */}
      <p>
        In a workspace with organization mode on, the attendance record counts how many meetings
        each member was marked present at between two days. It stores nothing new about anyone: it
        adds up who the chair marked present, which everyone who reads a meeting already sees.
        Owners and admins read everyone’s count and may download it as a CSV file made in their
        browser; each other member sees only their own. Owners and admins may also set an attendance
        expectation, a share of meetings members are asked to be at, kept as a workspace setting and
        included in the workspace’s export: every member sees it beside their own count, and owners
        and admins see who is below it. Someone who leaves the workspace is no longer listed. This
        paragraph is a draft for lawyer review.
      </p>
      {/* Draft for lawyer review: the service hours record. */}
      <p>
        In a workspace with organization mode on, each member can log their own volunteer service
        hours: the day, how long, what they did and an optional note. Owners and admins read
        everyone’s hours and approve or decline them, with an optional short reason the member sees,
        and may download the approved totals as a CSV file made in their browser; each other member
        sees only their own. The entries are kept while you are in the workspace and deleted when
        you leave it, and are included in the workspace’s export and in your own account copy.
        Owners and admins may also set a service hours goal, the approved hours each member is asked
        to reach, kept as a workspace setting and included in the workspace’s export: every member
        sees it beside their own hours, and owners and admins see who is below it. This paragraph is
        a draft for lawyer review.
      </p>
      {/* Draft for lawyer review: volunteer sign-up sheets. */}
      <p>
        In a workspace with organization mode on, owners and admins may post sign-up sheets for
        volunteer events, with shifts members can claim. When you sign up for a shift, every member
        of the workspace sees your name on it, as on a paper sign-up sheet for a club; owners and
        admins also see who waits on a full shift’s waitlist, and you see your own place in line.
        When a place frees and you are first in line, you move up and are told in your inbox (and by
        email or push if you have those on for sign-up sheets). The day before the event, if you
        hold a place, you are reminded of your shift, its times and the place the same way. After
        the event, an owner or admin marks who showed up, and the shift’s hours are added to your
        service hours as approved. Your sign-ups are kept while you are in the workspace and deleted
        when you leave it, and are included in the workspace’s export and in your own account copy.
        This paragraph is a draft for lawyer review.
      </p>
      {/* Draft for lawyer review: read and confirm. */}
      <p>
        Anyone who may edit a document may ask you to confirm you have read it. When you press I
        have read this, Robis records that you did, when, and a fingerprint of the text you were
        shown (a SHA-256 hash of its words), and the audit trail records it too. Whoever may edit
        the document sees your name, whether you have confirmed and when, and may download that
        list. If you have not confirmed, they may send you a reminder, at most once a day. Your
        confirmations are kept with the request, are included in the workspace’s export and in your
        own account copy, and are deleted with your account; once you leave the workspace you are no
        longer shown or counted. They record that you pressed the button, not that you agreed with
        anything. This paragraph is a draft for lawyer review.
      </p>
      {/* Draft for lawyer review: self check-in at a meeting. */}
      <p>
        A meeting’s chair may open check-in, which shows a short code to the room for three hours at
        most. A member who types it is marked present at that meeting, just as if the chair had
        marked them, and the audit trail records that they checked in. Robis keeps only a hash of
        the code (a one-way scrambled form), never the code itself. To slow guessing, it counts each
        member’s wrong codes for that meeting, by account, for three hours, and then forgets them.
        This paragraph is a draft for lawyer review.
      </p>
      {/* Draft for lawyer review: risk register. */}
      <p>
        A member may name you as the owner of a risk in the workspace’s risk register. Everyone in
        the workspace, guests included, then sees your name beside that risk, and you are told
        unless you named yourself or turned those notices off. The register, with who owns each
        risk, is included in the workspace’s export, and your own account copy lists the risks you
        own in workspaces you are still in. When your account is deleted, the risks stay and no
        longer name an owner. This paragraph is a draft for lawyer review.
      </p>
      {/* Draft for lawyer review: surveys. */}
      <p>
        An owner or admin may ask you to answer a survey, such as a board self-evaluation. Robis
        records that you were asked and, once you answer, the day you answered (not the time). Your
        answers are stored in a separate table with no name, user id or time beside them, written in
        a random order. Robis does not look for which answers are yours, and they are not recorded
        in the audit trail, though database backups and server logs may still hold technical traces
        that someone with direct access to them could use. Results show totals only, and only once
        the survey has closed and at least three people have answered; written answers are shown
        word for word, so anything you write that names you, or that others would recognise, may
        still say it was you. While a survey is open, owners and admins can see how many have
        answered and who has not yet, but no results; in a small group, totals may still hint at how
        someone answered, so this is not a guarantee of anonymity. The workspace’s export holds each
        closed survey’s totals, its written answers once three people have answered, and how many
        people it asked, never who answered what; your own account copy lists the surveys you were
        asked and the day you answered. When your account is deleted, the record that you were asked
        goes and your answers stay, still without your name. This paragraph is a draft for lawyer
        review.
      </p>
      {/* Draft for lawyer review: skills matrix. */}
      <p>
        Where a workspace keeps a skills matrix, you may rate yourself on each skill on its list as
        None, Some or Strong. Robis keeps each rating you give with when you last changed it, and
        only you can set, change or clear your own; owners and admins keep the list of skills but
        cannot rate you. Every member of the workspace can read the whole matrix, your ratings
        included, beside whether you hold a voting seat; guests cannot. The audit trail records that
        you rated a skill, not the rating. Owners and admins may rename a skill, which keeps your
        rating of it, or take it off the list, which deletes everyone’s ratings of it. If you leave
        the workspace, are removed or are made a guest, your ratings there are deleted. The
        workspace’s export holds the list and the ratings of its members by name, and your own
        account copy lists your ratings. When your account is deleted, your ratings are deleted with
        it. This paragraph is a draft for lawyer review.
      </p>
      {/* Draft for lawyer review: board committees. */}
      <p>
        Where a workspace keeps a register of board committees, an owner or admin may name you as a
        committee’s chair or one of its members. Robis keeps which committees you sit on and whether
        you chair them, beside each committee’s name, purpose, terms of reference and review day,
        and who added the committee. Every member of the workspace can read the register, your
        places on committees included; guests cannot. The audit trail records the committee’s name
        when it is added, changed or removed, never who sits on it. If you leave the workspace, are
        removed or are made a guest, your places on its committees are deleted and you are no longer
        named as a chair. The workspace’s export holds each committee and its members today by name,
        never people who have left, and your own account copy lists the committees you sit on. When
        your account is deleted, your places on committees are deleted with it. This paragraph is a
        draft for lawyer review.
      </p>
      {/* Draft for lawyer review: proxies at meetings. */}
      <p>
        Where a workspace allows proxies, the holder of a voting seat may name another holder to
        cast the seat’s vote at one meeting, with instructions if they wish. Robis keeps the
        meeting, the seat, who appointed, who the proxy is, the instructions and when it was made or
        changed. Everyone who can read the meeting sees which seat votes by proxy and through whom;
        the instructions are read only by the holder who appointed, the proxy, and the workspace’s
        owners and admins. They are never in the minutes, the audit trail or the workspace’s export.
        The audit trail records that a proxy was named, changed or revoked, with the seat and the
        proxy, and a vote cast by proxy as the proxy’s, saying it was by proxy; for a secret ballot
        it records only that the seat voted. Drafted minutes name the seat and the proxy. If you
        leave the workspace, are removed, are made a guest or no longer hold a voting seat, the
        proxies you gave or hold for meetings not yet started end. The workspace’s export holds each
        proxy without its instructions, and your own account copy lists the proxies you gave, with
        your instructions, and those you hold, without the instructions given to you. When your
        account is deleted, every proxy you gave or held is deleted with it; votes already cast
        stay. This paragraph is a draft for lawyer review.
      </p>
      {/* Draft for lawyer review: delegations. */}
      <p>
        Where a workspace keeps a register of delegated authority, an owner or admin may record a
        delegation made to you by name: what you may decide or approve, any limit, whether you may
        pass it on, its source and its days. Robis keeps each delegation with who added it and, if
        it was ended, who ended it and on which day. You are told when one is made to you, or to a
        seat you hold. Every member of the workspace can read the register; guests cannot. The audit
        trail records what is delegated, not its limit or source. If you leave the workspace or are
        removed, a delegation made to you stays in the register as a record of the workspace, read
        as made to someone who has left. The workspace’s export holds the register, and your own
        account copy lists the delegations made to you by name. When your account is deleted, your
        name is taken off them and the delegations stay. This paragraph is a draft for lawyer
        review.
      </p>
      {/* Draft for lawyer review: paper notes. */}
      <p>
        On a paper of a meeting you may write your own notes, up to 4,000 characters. Robis keeps
        them along with the time you last saved them. Only you can see these notes in Robis: other
        members, admins and owners cannot read them through the app, and they are left out of the
        workspace’s export, the audit trail and live updates to others. They are still stored text
        on the operator’s database, so people operating it with database access could read them, as
        they could any other stored text. Notes on a paper go when the paper is taken off its
        meeting or its document or meeting is deleted. A note on a paper whose document you can no
        longer open stays stored, out of sight, until you leave the workspace. If you leave the
        workspace or are removed, your notes there are deleted. Your own account copy lists your
        notes with the meeting and paper they are on. When your account is deleted, your notes are
        deleted with it. Copies in database backups last until those backups are replaced. This
        paragraph is a draft for lawyer review.
      </p>
      <h2>Sent elsewhere</h2>
      <p>
        Issue titles and descriptions are sent to the project's own ML service for duplicate and
        priority hints. If an operator configures a SIEM stream, the audit trail is sent to it. If
        you turn on the weekly summary in Account, the keys, titles and due days of your issues are
        emailed to your own address on Mondays, through the operator's mail provider; it is off
        until you turn it on. Nothing is sold or shared with advertisers.
      </p>
    </DraftLegalPage>
  );
}
