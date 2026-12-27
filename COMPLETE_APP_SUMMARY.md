# Robis: complete feature inventory

Everything the application does today, what it deliberately does not do, and
where each thing lives. [The README](README.md) is the short tour;
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) is the reasoning.

Written to be checkable. Every row names a file you can open.

---

## At a glance

| | |
| --- | --- |
| Services | 5 (web, API, realtime gateway, worker, MCP server for agents) plus an optional ML service |
| Database tables | 117 |
| HTTP routes with a contract | 433, listed in [docs/API.md](docs/API.md) |
| Tests | Counted in [docs/ROADMAP.md](docs/ROADMAP.md), the one place they are kept |
| Screenshots | 37, all captured from the running app (between 29 October and 21 November 2026) |
| Measured throughput | ~3,600 req/s, zero errors |

---

## Accounts and access

| Feature | Where |
| --- | --- |
| Register, sign in, sign out | `backend/api/src/routes/auth.ts` |
| Email-first sign-up: always "check your inbox", finished from a mailed link that confirms the address | `backend/api/src/routes/signup.ts`, `frontend/app/signup/` |
| Argon2id password hashing | `backend/auth/src/password.ts` |
| One configuration loader for every service and CLI, failing closed in production | `shared/contracts/src/config.ts` |
| Demo accounts seeded on the container stack's first start (owner rohit@robis.test) | `scripts/db/seed.ts`, `deploy/compose.yaml` |
| Security headers: nonce-based Content-Security-Policy, no framing, HSTS in production, camera for this origin only | `frontend/middleware.ts`, `frontend/lib/security-headers.ts`, `scripts/smoke/browser.ts` |
| Opaque server-side sessions (SHA-256 token hash) | `backend/auth/src/sessions.ts` |
| Login timing equalisation | `backend/api/src/routes/auth.ts` |
| Two-factor sign-in with an authenticator app: QR set-up, codes that work once in their window, ten recovery codes kept only as hashes, secrets sealed with a key outside the database | `backend/auth/src/totp.ts`, `backend/auth/src/two-factor.ts`, `backend/api/src/routes/two-factor.ts`, `frontend/features/account/two-factor.tsx` |
| Password reset by email, single-use token | `backend/api/src/routes/auth-recovery.ts` |
| Email verification | same |
| Change name, username or password | `backend/api/src/routes/auth.ts` |
| Change email address through a link sent to the new one, and an email whenever how you sign in changes | `backend/auth/src/email-change.ts`, `backend/api/src/routes/email-change.ts`, `backend/worker/src/account-change-mail.ts` |
| Rate limiting, per caller (IPv6 by its /64) and per recipient address, with growing waits after wrong passwords; counted in Postgres in production, so every API instance shares one budget | `backend/api/src/plugins/rate-limit.ts`, `backend/api/src/plugins/rate-store.ts`, `backend/api/src/plugins/sign-in-waits.ts` |
| App-specific `@usernames`, checked as you type, changeable | `shared/contracts/src/usernames.ts`, `backend/api/src/routes/auth.ts` |
| Lookalike usernames refused, released names held 90 days, mentions kept pointing at the person meant | `backend/database/src/usernames.ts`, `backend/api/src/routes/comments.ts` |
| Age confirmation at sign-up, enforced by the API (threshold is a placeholder for legal review) | `shared/contracts/src/schemas.ts` |
| What each account agreed to and when, asked again when the terms change; given usernames confirmed once | `shared/contracts/src/consent.ts`, `backend/api/src/routes/consent.ts`, `frontend/features/account/consent-flow.tsx` |
| Draft terms and privacy pages, marked for legal review | `frontend/app/terms/`, `frontend/app/privacy/` |
| A picture before anything else: upload, camera, or initials on a tint of the colour family, and the same picker in Account to change it later | `frontend/app/welcome/`, `frontend/features/welcome/avatar-picker.tsx`, `backend/api/src/routes/avatars.ts` |
| An operator-set password (`grant:owner`) replaced by the owner's own at their first sign-in | `scripts/db/grant-owner.ts`, `frontend/features/account/password-step.tsx`, `backend/api/src/routes/auth.ts` |
| Photos re-encoded to 512 px WebP with all metadata removed, location included | `backend/api/src/media/images.ts` |
| Photos served only to people who share a workspace (404 otherwise) | `backend/api/src/routes/avatars.ts` |

Sessions are opaque rather than JWTs so that changing a password kills every
existing session immediately. Reset tokens are stored only as a SHA-256 hash,
expire in 30 minutes, and are spent by `DELETE … RETURNING`, so there is no
second "consumed" state to get wrong.

## Workspaces, roles and tenancy

| Feature | Where |
| --- | --- |
| Live home after sign-in: a greeting with live counts beside a low river of two weeks of activity across your workspaces, one band per workspace, rippling as teammates work; then Today (cards each person shows, hides and orders with Edit home, kept with the account: Catch me up, Needs you, Your day, Mentions, Meetings today, Yours by board, each with a title band in its own tint) and Workspaces | `frontend/app/workspaces/page.tsx`, `frontend/features/home/home-hero.tsx`, `frontend/features/home/home-widgets.ts`, `backend/api/src/routes/overview.ts` |
| Your day: the working day from nine to six (opened earlier, it waits for the morning), meetings in their places and fifty-minute focus blocks on your open issues between them, the first five shown and the rest behind Show more | `frontend/features/home/day-plan.ts`, `frontend/features/home/your-day.tsx` |
| Next up in the top bar: the meeting under way or starting within the hour, with Join | `frontend/lib/next-meeting.ts`, `frontend/features/workspace/next-meeting-chip.tsx` |
| On a phone a workspace is an app: a tab bar for Feed, Boards, Chat, Inbox and Search, in an order each person can change on the account page (Phone tabs), a one-row top bar, only the middle scrolls, 16px text boxes so Safari does not zoom | `frontend/features/workspace/app-tabs.tsx`, `frontend/lib/app-tabs.ts`, `frontend/app/globals.css` |
| A board's filters behind one Filter button, the filters in use shown as words you can remove | `frontend/features/board/board-filters.tsx`, `frontend/features/board/filter-chips.ts` |
| A Download page for the installable app | `frontend/app/download/` |
| Create workspaces, invite members, set roles | `backend/api/src/routes/workspaces.ts`, `members.ts` |
| Invitations the invited person accepts or declines; joining needs a confirmed email | `backend/api/src/routes/invitations.ts`, `frontend/components/my-invitations.tsx` |
| Email invitations that answer the same whether or not the address has an account; cap per sender | `backend/api/src/routes/invitation-helpers.ts`, `backend/worker/src/mail.ts` |
| A workspace can require two-factor sign-in of everyone: members without it are refused on every workspace route and the live feed (open tabs are cut off within 30 seconds), its notices, meetings, mail and pushes are held back from them, and its admins keep their own two-factor on | `backend/api/src/plugins/authz.ts`, `backend/realtime/src/gateway.ts`, `frontend/features/workspace/two-factor-policy.tsx` |
| Growing waits after wrong passwords: per address and network address the fifth starts a 30 second wait, doubling to 15 minutes, with a looser hourly cap per address from anywhere; counted before the password is checked, alike for addresses with and without an account, cleared by a right password or a reset | `backend/api/src/plugins/sign-in-waits.ts`, `backend/api/src/routes/auth.ts` |
| An email on a sign-in from a new browser (a random per-browser cookie, kept as a hash), with a one-time link to a page that signs out everywhere and forgets every browser | `backend/auth/src/devices.ts`, `backend/api/src/session-cookie.ts`, `backend/worker/src/mail.ts`, `frontend/app/not-me/page.tsx` |
| Passkeys: add from the account page, sign in without a password or address; user verification required, so a passkey sign-in counts as two factors; @simplewebauthn 14.0.x | `backend/api/src/routes/passkeys.ts`, `backend/auth/src/passkeys.ts`, `frontend/features/account/passkeys.tsx`, `frontend/app/login/passkey-button.tsx` |
| Four roles (OWNER, ADMIN, MEMBER, GUEST) | `shared/contracts/src/rbac.ts` |
| One declarative permission matrix, 30+ permissions | same |
| 404-not-403 for non-members | `backend/api/src/plugins/authz.ts` |
| Nine per-workspace themes: five dark (Midnight, the default for a new workspace, with a lime accent; Graphite, Forest, Ember, Orchid) and four light (Paper, black on a soft grey-white, which the public pages also wear; Daylight; Mist and Meadow, tinted rather than white), each held to 4.5:1 | `shared/contracts/src/themes.ts`, `tests/themes.test.ts` |
| The colour family: six tints (lime, coral, sky, sage, amber, lilac), each a block and an ink held over 7:1, deep in dark schemes and bright in light ones; avatars without a photo show initials on their tint, boards and spaces wear a tinted square with their first letter, home cards a tinted title band, calendar meetings solid tint blocks; a tint comes from an id, so a thing has the same colour everywhere | `frontend/lib/tints.ts`, `frontend/app/globals.css`, `tests/tints.test.ts` |
| Tamper-evident audit trail: per-workspace sequence, chain signed with an HMAC key held outside the database, append-only by trigger and by the app's database role | `backend/database/src/audit.ts`, `audit-keys.ts`, `roles.ts` |
| Signed verification checkpoints, so a check walks only what is new; reads, exports and checks recorded | `backend/database/src/audit-checkpoints.ts`, `backend/api/src/routes/audit.ts` |
| Tombstone of a deleted workspace's trail (length and last hash) | migration 0017 |
| A six-slide tour at `/start` before sign-up: sourced quotes, a desk to sort, a tunnel that holds notes, trackpad swipes | `frontend/features/start/` |
| The landing page: opens dark on the name, whose letters answer the pointer, while the R's tiles gather into the mark and the name docks into the header as the page turns to day; then "Where your team ..." with its last words changing, over a board whose tiles can be dragged between lanes; a dark chapter of the questions a team asks; a lime chapter with the answers; four feature tiles with small scenes of the app; a grid of the rest of the app; questions as folder tabs; the way in. Motion pauses off screen and in hidden tabs, and nothing moves under reduced motion | `frontend/app/page.tsx`, `frontend/features/landing/` |
| Security view for admins: filter, chain check, export as JSON lines | `frontend/features/security/` |
| SIEM stream over HTTPS, at-least-once with an idempotency key per event | `backend/worker/src/audit-stream.ts` |
| Emails shown only to admins; teammates see usernames | `backend/api/src/routes/members.ts` |
| No workspace access, over HTTP or the live feed, until a picture is chosen | `backend/api/src/plugins/authz.ts`, `backend/realtime/src/gateway.ts` |
| Agents marked wherever they appear (team list, members, comments, activity, an issue's delegate); admins manage, rename and give tokens to agents from the Team panel, a token shown once | `frontend/components/agent-list.tsx`, `frontend/components/ui/primitives.tsx` |
| Watching agents: every agent call recorded as a step of a run (tool, outcome, time, never what was sent), changes judged kept, edited or reverted after seven days, MCP tool metrics, an admin page of runs and counts, and one-click undo of an agent’s change while nobody has changed it since | `frontend/features/agents/`, `backend/database/src/agent-runs.ts`, `agent-changes.ts`, `backend/mcp/src/metrics.ts` |
| Hint feedback: using or setting aside a duplicate or priority hint counted with no person named, beside the offline evaluation | `backend/api/src/routes/feedback.ts`, `frontend/features/issues/` |
| A scripted triage agent: on each new issue it comments suggested duplicates and a priority with their scores, through the MCP server with a five-minute token, and changes nothing | `backend/worker/src/triage.ts` |
| An MCP server for agents at `/mcp/<workspace id>`: search, suggest, list projects, read, create and update issues, comment; it holds no authority and calls the API with the agent's own token | `backend/mcp/` |
| Stories: a photo or a few words, seen by the workspace for 24 hours and a 404 on every route after, before the job that deletes the row and queues the file has run; photos re-encoded without metadata and served to members only; posting and taking down audited without the words; an owner can turn them off, which hides them and refuses new ones. In the app: a strip atop the chat, rings on pictures, a full-screen viewer and a composer (photo chosen, taken or pasted, or words); a photo posted offline posts once on reconnect | `backend/api/src/routes/stories.ts`, `backend/database/src/stories.ts`, `frontend/features/stories/`, `shared/sync/src/engine.ts` |
| Project health on the Feed: a card per active project with open, done this week, overdue and urgent, and a state from written rules (needs a look, on track, quiet, finished) in words, never colour alone; worked out from the issues on each read, with done stamped by a database trigger | `backend/api/src/routes/feed-highlights.ts`, `backend/api/src/feed/health.ts`, `frontend/features/feed/project-health.tsx` |
| Insights: each active project's median cycle time with its spread (half took between, one in ten over) and the number of issues behind it, and twelve weeks of throughput, from the status changes in the audit trail; below ten finished issues the counts and no figures. Rules written on the page; nothing stored | `backend/api/src/insights/flow.ts`, `backend/api/src/insights/finished-moves.ts`, `backend/api/src/routes/insights.ts`, `frontend/features/insights/` |
| System health on Insights: for workspace admins, a month of hint acceptance (used out of answered, from ten answers); for the server's operators (`HEALTH_OPERATORS`), the job queue and a day of sync lag and live-update latency, timed as the services work and kept as bucket counts per minute that add across instances, shown as bucket edges with the count behind them | `backend/database/src/instruments.ts`, `backend/api/src/plugins/sync-lag.ts`, `backend/api/src/insights/health.ts`, `frontend/features/insights/health-view.tsx` |
| Celebrations on the Feed: a project finished, a 10th (25th...) issue done, an anniversary, a new teammate, from the last seven days, with Say well done starting a post and Celebrate, Support and Thanks reactions kept against the milestone's stable id; never for agents or anyone who opted out on their profile, a choice only they can see | `backend/api/src/feed/celebrations.ts`, `backend/api/src/routes/feed-highlights.ts`, `frontend/features/feed/celebrations.tsx` |
| Spaces: topics within the workspace where a question, idea, discussion or tip gets a thread; replies nest six deep; whoever asked (or an admin) marks the answer; reactions on threads and replies; sort by active, new, top or unanswered; Most helpful this week, month or of all time, counting Helpful marks and answers from other people only; live updates, audited, in the export | `backend/api/src/routes/spaces.ts`, `backend/api/src/spaces/`, `frontend/features/spaces/` |
| A picture a day from public image libraries (NASA, Wikimedia Commons, Openverse): an agent posts an openly licensed, credited picture, sometimes as a meme drawn by Robis; HTTPS to named hosts only, nothing sent | `backend/worker/src/pictures/` |
| A weekly check-in on the Feed: the answer is a post and your profile's Working on line; optional, no streaks, nobody told who has not answered | `backend/api/src/routes/posts.ts`, `frontend/features/feed/check-in.tsx` |
| Different shots: a chosen agent posts an idea a day as a story with a Try it that opens a place in Robis, scripted from a written list, through the MCP tool post_shot with a one-run token | `backend/worker/src/shots.ts`, `backend/mcp/src/tools.ts` |
| Your day at the top of the feed: what is overdue and due today for you in this workspace, and how many more this week; the home shows the same across workspaces | `backend/api/src/routes/today.ts`, `frontend/features/feed/your-day.tsx` |
| Assistance, off by default: Summarise a thread or channel with each point linked to its sources, Draft agenda from the issues a meeting names, Make an issue from a chat message; needs the server's provider key and an admin's switch; marked as generated; saved only by a person's button; each ask a short-lived request the worker answers and clears | `backend/api/src/routes/assist.ts`, `backend/worker/src/assist-job.ts`, `frontend/features/assist/` |
| Who is where: faces beside each board and document in the sidebar for whoever has it open, and agents able to edit documents live from a server with their token (never from a browser) | `frontend/features/workspace/here-stack.tsx`, `backend/realtime/src/gateway.ts` |
| A feed in two tabs: Following (only the people and spaces you follow, and you, newest first) and Everyone (the workspace less anyone you muted, with the check-in, Different shots, celebrations and project health above the posts), under a Here now strip of who is online, on which board, and the agents at work; follow from a post, a profile, the People page or an empty Following tab; follow a space and its new threads come to Following (whoever starts a space follows it); following and muting are yours alone, nobody is told | `backend/api/src/routes/follows.ts`, `frontend/features/feed/feed-tabs.tsx`, `frontend/features/feed/follow-button.tsx` |
| A feed that ends: posts of words or photos with five reactions (Celebrate, Helpful, Support, Thanks, Insightful; faces, not totals) and comments, pictures from rooms mixed in, newest first a page at a time, ending at "You're all caught up" with older posts behind Show earlier | `backend/api/src/routes/feed.ts`, `backend/api/src/routes/posts.ts`, `frontend/features/feed/` |
| Pictures in chat: a pasted screenshot or a photo (chosen, or taken with the camera on phone or desktop) posts as its own message, stripped, members only, audited, counted in storage, removed with its message, room or workspace | `backend/api/src/routes/message-images.ts`, `frontend/features/chat/picture-buttons.tsx` |
| Profiles, per workspace: a title, a "working on" line and a cover photo (members only, removed with the membership), recent work of the kinds the viewer may read, and a grid of the images they shared; your own to edit | `backend/api/src/routes/profiles.ts`, `backend/api/src/profile-activity.ts`, `frontend/features/profiles/` |
| More about you, as GitHub has it: a bio, pronouns (beside the name, on the People page and on a name's hover), when you joined, where you work, study and are, a website and up to four links (http or https only, shown by site name), and an intro read as a README (# headings, - lists, links; split from plain text, never parsed as markup) with Write and Preview; optional, per workspace, members only, left out of the admin export; an empty profile of your own offers Add an intro | `shared/contracts/src/http/profiles.ts`, `frontend/features/profiles/profile-about.tsx`, `frontend/features/profiles/intro-blocks.ts` |
| A profile's year: a square a day that fits its width, the total, the longest run and the run going now; point at, tap or arrow to a day for its count, Enter or click for that day's activity (`profiles.activityOn`, the viewer's calendar and role) | `frontend/features/profiles/activity-grid.tsx`, `frontend/features/profiles/day-activity.tsx` |
| Who someone is, where you meet them: the People page shows each member's title and bio (and finds people by them from six members), names in chat and comments say title, bio and local time when pointed at, and @mentions show and match titles | `frontend/components/member-list.tsx`, `frontend/lib/person-title.ts`, `frontend/features/feed/mention-suggest-model.ts` |
| Agents as workspace members (member or guest only) with revocable bearer tokens, shown once and kept as hashes; recorded as agents in the audit trail and as the delegate on issues they touch, never as an assignee | `backend/api/src/routes/agents.ts`, `backend/auth/src/agent-tokens.ts` |

A non-member gets **404, not 403**, because a 403 confirms the workspace
exists. Rules that depend on more than the actor's role (an admin may not
demote an owner; a workspace may not lose its last owner) live beside the data
they need rather than in the matrix.

## Projects and issues

| Feature | Where |
| --- | --- |
| Projects with generated keys (`REL-41`) | `backend/api/src/routes/projects.ts` |
| Issues: status, priority, assignee, description | `backend/api/src/routes/issues.ts` |
| Per-project issue numbering | same |
| Board view by status | `frontend/features/board/project-board.tsx` |
| Time spent on issues: quick +15m/+30m/+1h or typed ("1h 30m") with a day and note, a day at most an entry; the total and the asker's part; logged by whoever may edit, removed by its logger or an admin; Export time on a board saves a CSV for this month, last month or 30 days, formula-looking cells kept as text | `backend/api/src/routes/time-entries.ts`, `frontend/lib/time-csv.ts`, `shared/contracts/src/durations.ts`, `frontend/features/issues/time-spent.tsx` |
| Estimates: typed like logged time, up to 500 hours, on the issue with a logged-of-estimate bar, and logged / estimated on each card, amber once over | `frontend/features/issues/estimate-field.tsx`, `frontend/lib/estimate.ts`, `backend/api/src/routes/issues.ts` |
| Swipe through stories: left for the next person, right for the one before, down to close; a tap still moves one story | `frontend/features/stories/story-model.ts`, `frontend/features/stories/story-viewer.tsx` |
| The last year on profiles: a grid of days shaded by how much the person did, by the activity list’s rules and on the viewer’s calendar | `backend/api/src/routes/profiles.ts`, `frontend/features/profiles/activity-grid.tsx` |
| Whiteboards: a document of its own kind with notes, boxes, ovals, text and arrows on a pan and zoom board, live for everyone in it with named pointers, its words kept as the document’s text; cursor details checked, message size and rate limited, by the live server | `frontend/features/whiteboard/`, `backend/realtime/src/awareness.ts`, `backend/realtime/src/message-budget.ts`, `backend/api/src/routes/documents.ts` |
| Share cards: a link picture for the site, What’s new and shared release notes, drawn on the server in Geist, with whole links from the server’s public address | `frontend/features/share-card/`, `frontend/app/opengraph-image.tsx`, `frontend/lib/site-origin.ts` |
| Year in review: your own year as story-like slides, ending on a numbers-only card saved as a picture | `frontend/features/year-review/`, `backend/api/src/routes/my-year.ts` |
| Try without an account: a sandbox with the demo workspace for 24 hours, refused anything reaching outside it (`SANDBOX_REFUSED`), removed by the API | `frontend/app/try/`, `frontend/features/sandbox/`, `backend/api/src/routes/sandbox.ts`, `backend/database/src/sandbox.ts`, `shared/contracts/src/sandbox.ts` |
| Status page: public robis.me/status, each part's state now and 90 days of uptime from a beat a minute | `frontend/app/status/`, `frontend/features/status/`, `backend/database/src/status.ts`, `backend/api/src/routes/status.ts` |
| Highlights: keep your story on your profile past its day; replies and reactions still go at the end of the day | `backend/api/src/routes/stories.ts`, `backend/database/src/stories.ts`, `frontend/features/stories/highlights-row.tsx` |
| Saved posts: Save on any post, a Saved tab on the feed, newest first; only you see what you saved | `backend/api/src/routes/feed.ts`, `backend/api/src/feed/post-wire.ts`, `frontend/features/feed/post-card.tsx` |
| Cards glide on the board: each card that moves when the board redraws plays from its old place to its new one; scrolling never counts as a move | `frontend/features/board/use-card-flip.ts` |
| Editing your own chat messages and issue comments: in place, marked (edited) for everyone, live; only the author may; a comment's newly mentioned are told once | `backend/api/src/routes/channels.ts`, `backend/api/src/routes/comments.ts`, `frontend/components/inline-edit.tsx` |
| Comment reactions: the six chat reactions on comments on issues, counted, yours marked, live to whoever has the issue open | `backend/api/src/routes/comment-reactions.ts`, `frontend/components/comment-reactions.tsx`, `frontend/components/reactions.tsx` |
| Duplicate an issue: a copy as new work (words, priority, labels, estimate, parent; Todo, unassigned, no due date), opened once filed | `backend/api/src/routes/issue-duplicate.ts`, `frontend/features/issues/duplicate-issue.tsx` |
| Sub-issue progress on a parent's card, done of all | `frontend/features/board/sub-issue-progress.ts`, `frontend/features/board/card-footer.tsx` |
| Close the parent when every sub-issue is done: a board setting (off by default, for whoever may change the board) that moves a parent to Done once all its sub-issues are done or cancelled, at least one done, then its grandparent, a few levels at most; every status change path checks it in the same transaction, recorded as Robis's own with the reason; a reopened sub-issue never reopens its parent (migration 0184) | `shared/contracts/src/parent-close.ts`, `backend/api/src/issues/close-parent.ts`, `frontend/features/board/close-parent-panel.tsx` |
| Issue history: who changed what on an issue and its comments, newest first, for anyone who can read it, from the audit trail without any words written | `backend/api/src/routes/issue-history.ts`, `frontend/features/issues/issue-history.tsx`, `frontend/features/issues/history-lines.ts` |
| Watching issues: Watch on an issue tells you of each new comment, as its filer and assignee are told | `backend/api/src/routes/stars.ts`, `backend/worker/src/notify.ts`, `frontend/features/issues/watch-issue.tsx` |
| Starred issues: Star on an issue keeps it in a Starred list at the top of the sidebar, per person, on every device, up to 50 a workspace | `backend/api/src/routes/stars.ts`, `frontend/features/issues/star-issue.tsx`, `frontend/features/workspace/starred-issues.tsx` |
| Favourites: Favourite on a board, a document or the saved view in use keeps it in a Favourites list at the top of the sidebar, per person, in an order of your own (move up and down), up to 50 a workspace; one whose target is deleted or not this workspace's drops out; in the account copy, gone with the account | `backend/api/src/routes/favourites.ts`, `frontend/features/favourites/`, `frontend/features/workspace/favourites-section.tsx` |
| Recent issues: the palette lists the last eight issues opened in the workspace before anything is typed, kept on this device only | `frontend/lib/recent-issues.ts`, `frontend/features/issues/use-note-visit.ts`, `frontend/lib/workspace-commands.ts` |
| Share an issue: Copy link on its page and in the peek (Share, with the phone's own share sheet, on a phone), and Copy link in the palette | `frontend/features/issues/share-issue.tsx`, `frontend/features/issues/share-link.ts` |
| Quick capture: C on any page without its own new issue field, the top bar's New, or the palette's New issue opens a sheet (title, board, add another) that files through the offline queue, with a note and Open | `frontend/features/capture/quick-capture.tsx`, `frontend/features/capture/capture.ts` |
| Column work-in-progress limits: count / limit in each heading, amber once past it, set per board | `frontend/features/board/wip-limit-control.tsx`, `frontend/features/board/wip-limits.ts`, `backend/api/src/routes/projects.ts` |
| Fold a board column into a slim strip with its count, per board on this device, still a drop target; from a laptop's width up | `frontend/features/board/folded-columns.ts`, `frontend/features/board/folded-column.tsx` |
| The Done column keeps to the last two weeks: past twelve done issues, those finished more than fourteen days ago fold behind Show older at the column's foot (and below the table) for the session, nothing archived; counts stay whole, a narrow filter shows every match, and a card just moved into Done stays in view, offline too | `frontend/features/board/done-fold.ts`, `frontend/features/board/use-done-fold.ts`, `frontend/features/board/done-fold-button.tsx` |
| Comment counts on board cards | `frontend/features/board/card-footer.tsx`, `backend/api/src/routes/issues.ts` |
| Undo a card's move to another column: a note at the bottom of the board with Undo, or Command-Z / Control-Z outside a field, putting it back at its old place | `frontend/features/board/move-undo-toast.tsx`, `frontend/features/board/move-undo.ts`, `frontend/features/board/board-drag.ts` |
| Feed mentions: @ suggests teammates in the post box, handles in posts and comments link to profiles, and whoever is named is told once as a mention | `backend/api/src/feed/post-mentions.ts`, `frontend/features/feed/mention-suggest.tsx`, `frontend/features/feed/mention-text.tsx` |
| Story replies: a word to a story’s author, seen by the two of them alone and gone with the story; the author told in the Inbox without the words | `backend/api/src/routes/stories.ts`, `frontend/features/stories/story-replies.tsx` |
| Polls on the feed: two to four answers, one vote each, changed or taken back, results as bars once you vote, who chose what on hover | `backend/api/src/routes/posts.ts`, `backend/api/src/feed/post-wire.ts`, `frontend/features/feed/poll-view.tsx` |
| Story reactions: six quick ones under someone else’s story, one each, changed or taken back; only the author sees who reacted | `backend/api/src/routes/stories.ts`, `frontend/features/stories/story-reactions.tsx` |
| Words and stickers on story photos (six colours, bare or boxed, dragged and sized), the photo editor for feed posts in 4:5, and Edit carrying on from the last edit | `frontend/lib/photo-edit/overlays.ts`, `frontend/features/photo-editor/text-panel.tsx`, `frontend/features/photo-editor/preview.tsx` |
| Typing in chat: who is typing in the open channel, passed through the gateway and never stored, never to guests | `backend/realtime/src/typing.ts`, `frontend/features/chat/use-typing.ts` |
| Live arrivals: new posts and messages slide in with a thin ring that fades over 900ms, cards changed by others show the same ring on the board, the Inbox count bumps as it rises, and a double-tap celebrates a photo post; all once, none looping | `frontend/lib/use-arrivals.ts`, `frontend/features/board/card-motion.ts`, `frontend/features/feed/post-card.tsx` |
| On a phone, a board's columns sit side by side, each nearly the screen's width, snapping a column at a time (not while a card is carried), with their names and counts above to jump between them | `frontend/features/board/project-board.tsx`, `frontend/features/board/column-jump.tsx` |
| Move a card with a finger: a held press lifts it, a copy follows the finger, the slot opens where it will land, the board scrolls near an edge, and a quick swipe still scrolls | `frontend/features/board/touch-drag.ts`, `frontend/features/board/board-drag.ts` |
| On a phone, the issue peek, the chat and Sapha swiped towards the right edge, and the menu towards the left, follow the finger and close when let go far enough or flicked; a scroll, a field or a sideways strip keep their touches | `frontend/lib/swipe-away.ts`, `frontend/lib/use-swipe-away.ts` |
| A board card held on a phone and let go without moving opens a bottom menu: the board's columns to move it to in one tap, Open and Cancel; swiped down by its handle it goes | `frontend/features/board/card-menu.tsx`, `frontend/features/board/held-card.ts` |
| A dropped card glides from where it was let go into its place, by mouse or finger, and home again if let go beside it | `frontend/features/board/let-go.ts`, `frontend/features/board/use-card-flip.ts` |
| Dialogs, side panels, the delete confirmation and the picture viewer ease away when closed, a little quicker than they came; at once under reduced motion | `frontend/lib/leaving.ts`, `frontend/lib/use-leaving.ts`, `frontend/lib/use-modal-dialog.ts` |
| Live updates end with the sign-in: signed out elsewhere, expired, or a sandbox past its time, the connection closes within 30 seconds and the page finds out | `backend/realtime/src/gateway.ts`, `backend/auth/src/sessions.ts` |
| Small motions: a reaction pops once when you add it, segmented tabs slide their pill, a dropped board card settles; each ends, and none play under reduced motion | `frontend/lib/press-pop.ts`, `frontend/lib/segmented.ts`, `frontend/features/board/board-drag.ts` |
| Camera face filters (Puppy, Kitten, Bunny, Shades, Blush, Crown) that follow up to two faces and are drawn into the picture, tracked on the device with MediaPipe served from this site | `frontend/lib/face/`, `frontend/features/welcome/use-face-filter.ts`, `frontend/features/welcome/camera-capture.tsx` |
| Photo editor for profile pictures and stories: crop in a circle or a tall frame, zoom, turn, ten looks plus a cartoon drawn on the device, five sliders, and a saved picture edited again | `frontend/lib/photo-edit/`, `frontend/features/photo-editor/` |
| Ask Sapha how many hours are left in the cycle: the estimated work still to do in each running cycle, what is done of it, the days left, and open work with no estimate linked to be sized | `shared/contracts/src/sapha.ts`, `frontend/features/sapha/cycle-answer-model.ts`, `frontend/features/sapha/sapha-cycle-answer.tsx` |
| Sort a board by priority, estimate, due day or newest as well as by hand, kept in the address; dragging is put away while sorted | `frontend/lib/board-sort.ts`, `frontend/features/board/project-board.tsx` |
| Filter a board by estimate: estimated, no estimate, or over it (more logged than estimated), on the device and the server alike, kept in the address and in saved views | `shared/contracts/src/estimate-filter.ts`, `frontend/lib/board-filter.ts`, `backend/api/src/routes/issues.ts` |
| Sub-issues from a list: the bullets, numbers or checkboxes in a description made sub-issues in one press, up to 25, those already there skipped | `shared/contracts/src/list-items.ts`, `backend/api/src/routes/sub-issues-from-list.ts`, `frontend/features/issues/sub-issues-from-list.tsx` |
| Due filter on the board: overdue (open work only), today, this week (today and six days on) or none, on the asker's calendar, in the link and saved views, the API's list reading it the same way | `shared/contracts/src/due-filter.ts`, `frontend/lib/board-filter.ts`, `backend/api/src/routes/issues.ts` |
| Comment threads with `@mentions` | `backend/api/src/routes/comments.ts` |
| A board as a table or a timeline as well as columns: the table sorts, groups by status, priority, assignee or cycle, folds a group with its estimate total in the heading and shows the columns chosen per board; the timeline lays due days and cycles week by week; the view is kept in the link | `frontend/features/board/board-table.tsx`, `frontend/features/board/table-group.ts`, `frontend/features/board/table-columns.ts`, `frontend/features/board/board-timeline.tsx` |
| Saved views keep every filter and the layout (view, order, grouping), are renamed in place and open from the command palette | `backend/api/src/routes/saved-views.ts`, `frontend/features/board/saved-views.tsx`, `frontend/features/board/use-saved-views.ts` |
| A shorter board header: the name and description on one line, then quick add, Mine, Filter and Order, with the board's other actions under More; each column's options button holds its limit and fold | `frontend/features/board/column-head.tsx`, `frontend/lib/overflow-fit.ts` |
| Issues that wait on others: Blocked and what it waits on on a card, Holds up N on a card others wait on, a Blocked filter, order by what frees the most, where a chain of waiting starts, and a notice when your issue becomes blocked or free to start | `frontend/features/board/board-blocks.ts`, `frontend/features/issues/block-link.ts`, `frontend/features/issues/blocked-by.tsx`, `backend/api/src/issues/` |
| Watch a board to hear of each issue that arrives on it, filed there or accepted from triage; the boards you watch are listed on the account page | `backend/api/src/routes/board-watch.ts`, `backend/api/src/issues/board-arrival.ts`, `frontend/features/board/watch-board.tsx` |
| The issue page in the workspace frame, its properties in a rail of quiet rows, sticky on the right when the issue has room for two columns; time in each status from the audit trail | `frontend/features/issues/issue-properties.tsx`, `backend/api/src/issues/status-times.ts` |
| Pin a comment to the top of an issue | `backend/api/src/routes/comment-pins.ts`, `frontend/features/issues/pinned-comment.tsx` |
| Labels page: descriptions, usage counts, the issues with a label, merge one label into another | `backend/api/src/routes/labels.ts`, `frontend/features/labels/` |
| Customers: name who asked for an issue on its Requested by, with a note; a Customers page lists them with the most open requests first and opens each to the issues it asked for with status, board and note; a board filters by customer and orders by most requested | `backend/api/src/routes/customers.ts`, `frontend/features/customers/`, `frontend/features/issues/customer-requests.tsx`, `frontend/lib/board-filter.ts`, `frontend/lib/board-sort.ts` |
| Plan a project: describe an app and the people, answer the planner's questions, edit a lane per person, then file it as an issue with sub-issues, assignees, estimates, due days in working days and blocked-by links | `frontend/features/plans/`, `backend/api/src/routes/plans.ts`, `robis-ml/robis_ml/planner/` |
| Days off and time away: a workspace's days off kept by an admin, each person's own days away on their account page, shown on the calendar, on name hovers and in assignee lists; plans and due days step round them | `frontend/features/work-days/`, `backend/api/src/routes/time-off.ts` |
| Images, PDFs and text files (.txt, .log, .csv, .md) on issues and comments: upload, camera, paste, drop onto the page, share from a phone, members only; a PDF rewritten without its metadata, a text file checked as UTF-8, both downloaded under their names | `backend/api/src/routes/attachments.ts`, `backend/api/src/media/pdf.ts`, `frontend/features/issues/attachments.tsx` |
| Images added offline wait on the device and upload exactly once | `shared/sync/src/engine.ts` |
| Storage port: local disk or any S3-compatible store, no public URLs | `backend/storage/src/index.ts` (`@robis/storage`) |
| Deleting an issue, comment or workspace queues removal of its files | `backend/database/src/files.ts`, `backend/worker/src/storage-purge.ts` |
| Offline data is bound to its account and cleared on sign-out | `shared/sync/src/engine.ts` |
| Keyset pagination | `backend/database/src/pagination.ts` |
| Typed route contracts: the API serves, the web app calls and OpenAPI describes each route from one definition | `shared/contracts/src/http/`, `backend/api/src/contract.ts`, `docs/openapi.json` |

## Chat

| Feature | Where |
| --- | --- |
| Workspace channels, unique name per workspace | `backend/api/src/routes/channels.ts` |
| `#general` created with every workspace, same transaction | `backend/api/src/routes/workspaces.ts` |
| Message history, paged backwards | `backend/api/src/routes/channels.ts` |
| Author deletes own, admin moderates any | same |
| Day separators and author grouping | `frontend/features/chat/message-list.tsx` |
| Rooms as tabs along the top of the chat panel, each tab's hover card the room's last message, Alt-Up and Alt-Down to step along them, and an All rooms arrow once they overflow | `frontend/features/chat/room-tabs.tsx`, `frontend/features/chat/room-tab-tools.tsx` |
| A card for issue keys in messages: resting on a key, or reaching it with Tab, shows its title, status, assignee, due day and Blocked, reading the issue only while the card shows | `frontend/features/chat/issue-hover-card.ts`, `frontend/features/chat/issue-hover-card.tsx` |
| Direct messages, one to one or in groups of three to eight, behind an owner's switch: their own tables, never readable by admins in the app or the export, search over your own, a one-time download, retention an owner may set, blocking and reports | `backend/api/src/direct/`, `frontend/features/direct/` |
| Realtime delivery | `shared/contracts/src/events.ts` |
| Web addresses in messages, posts, comments, descriptions and threads are links (http and https only, split from the text, opened with noopener) | `frontend/lib/web-links.ts`, `frontend/components/linked-text.tsx` |
| Reading up a room: a way back to the newest message counting what arrived meanwhile; Copy text and Copy link on each message | `frontend/features/chat/message-list.tsx`, `frontend/features/chat/copy-message-link.tsx` |
| Room insights: messages a day for two weeks, the most-reacted messages and who writes most in thirty days, for anyone who may read the room | `backend/api/src/routes/channel-insights.ts`, `frontend/features/chat/room-insights.tsx` |

Realtime chat events carry **ids only, never message bodies**. The client
re-reads each message through the authorised endpoint, so exactly one place
decides who may see what. It costs a round trip and buys a single
authorisation path.

## Documents

| Feature | Where |
| --- | --- |
| Collaborative editing via Yjs CRDTs | `shared/sync/`, `backend/realtime/` |
| The document page in the workspace frame (sidebar, top bar, search, the phone's tab bar), its parent pages above the title when nested, and Share, Follow, Favourite, Comments (shown or hidden on this device), Move to, Save as template, Templates and Delete in one More menu beside the title; the editor stays a plain text box over the shared text, with a copy of its words drawn behind it so a `#` line reads as a heading as it is typed and a first line that only repeats the title reads quietly, the stored text unchanged | `frontend/app/workspaces/[workspaceId]/(board)/documents/`, `frontend/features/documents/document-header.tsx`, `frontend/features/documents/document-editor.tsx`, `frontend/features/documents/editor-lines.ts` |
| Binary updates stored as `bytea` | `backend/database/src/schema.ts` |
| Append-only update log with compaction | `backend/database/src/documents.ts` |
| Live cursors and presence | `backend/realtime/src/presence.ts` |
| Comments at the foot of a document, with @mentions, edited by their author and removed by them or an admin, live for whoever has it open; Follow tells you of each new comment, and whoever starts a document or comments on it follows already | `backend/api/src/routes/document-comments.ts`, `backend/worker/src/notify-document-comment.ts`, `frontend/features/documents/document-comments.tsx`, `frontend/features/documents/follow-document.tsx` |

## Meetings

| Feature | Where |
| --- | --- |
| A first run for new accounts: name a workspace or accept an invitation, pick its look and invite a teammate, start a first project from a template (software, event planning, coursework) with five starter issues | `frontend/features/first-run/`, `shared/contracts/src/project-templates.ts` |
| Empty views that say what goes there, with the one button that fills them and a link to the matching guide | `frontend/components/empty-view.tsx`, `frontend/lib/empty-views.ts` |
| A demo workspace from the first run: a board of example issues, a document, a channel and a meeting, labelled Demo, one per person | `backend/api/src/workspaces/demo.ts`, `shared/contracts/src/demo-workspace.ts` |
| Workspace export for admins: everything the workspace owns as JSON lines plus its images, in a zip built by a job, downloaded once through a five-minute single-use link, each step audited | `backend/api/src/exports/`, `backend/api/src/routes/exports.ts`, `backend/storage/src/zip.ts` |
| Issue import into a board from a CSV file, a Robis export or a GitHub repository, statuses and labels mapped, a rerun adding nothing | `backend/api/src/imports/`, `backend/api/src/routes/imports.ts`, `frontend/features/imports/` |
| Outgoing webhooks per workspace: chosen events, HMAC-signed deliveries with an idempotency id, retries with backoff, a delivery log for admins | `backend/api/src/routes/webhooks.ts`, `backend/worker/src/workspace-webhook.ts` |
| Personal access tokens for the REST API: read or read and write, shown once, stored hashed, revocable, last use shown, workspace routes only | `backend/auth/src/personal-tokens.ts`, `backend/api/src/routes/personal-tokens.ts`, `frontend/features/account/api-tokens.tsx` |
| GitHub pull requests on issues: a signed webhook links pull requests by the issue key in their title or branch, shows their state, and can move the issue to done on merge | `backend/api/src/github/pull-requests.ts`, `backend/api/src/routes/github.ts` |
| An API reference (docs/API.md) and OpenAPI document written from the route contracts, the document also served at /api/openapi.json | `shared/contracts/src/http/reference.ts`, `scripts/docs/openapi.ts` |
| Installable on a phone: a web app manifest, generated icons (maskable and Apple), and every page checked at phone width | `frontend/app/manifest.ts`, `scripts/brand/icons.ts`, `scripts/journeys/phone.ts` |
| Issues and comments offline: kept answers in IndexedDB, comments written offline queued and sent once on reconnect; chat online only, and saying so | `frontend/lib/remembered.ts`, `frontend/lib/use-pending-comments.ts`, `shared/sync/src/engine.ts` |
| Share to Robis from a phone: the manifest's share target, caught by the service worker offline or on, made into an issue with photos and a comment through the offline queue | `frontend/public/sw.js`, `frontend/features/share/share-view.tsx` |
| Accessibility checked by axe-core on every captured page and theme in CI, failing on serious findings; theme contrast held to 4.5:1 by tests | `scripts/journeys/a11y.ts`, `tests/themes.test.ts` |
| Languages: English and Spanish from typed message files (every key, placeholder and plural pair checked), chosen on the account page or from the browser, with the page's lang set; every date, time and number formatted in the viewer's locale through one module; shell, calendar and Spaces translated so far | `frontend/lib/i18n/`, `docs/LANGUAGES.md` |
| Automation rules (Automations, for admins): a trigger from the audit trail, conditions that must all hold, one action (status, priority, assign, comment, notify, post in a channel, an outgoing webhook signed per rule to public https addresses only); run once per change on the API's own job runner, never on a rule's own change, chains stopped three deep with a note; the trail names the rule | `backend/api/src/automation/`, `backend/api/src/routes/automations.ts`, `backend/worker/src/webhook.ts`, `frontend/features/automations/` |
| A week view (Calendar): the month and ISO week, today marked, a line for now that moves each minute, each meeting in its own colour week after week, weekends shaded; meetings and repeats in the viewer's zone, overlaps side by side, issues due each day along the top, a list of days on a phone | `frontend/features/calendar/`, `backend/api/src/routes/week.ts` |
| Meetings imported from an .ics file: timed events in UTC, a named zone or floating time, weekly repeats with a count or end, invitees matched to the roster by address for admins only; anything else left out with a reason | `backend/api/src/calendar/parse.ts`, `backend/api/src/routes/calendar-import.ts`, `frontend/features/meetings/import-calendar.tsx` |
| A private calendar feed per person (Account, Calendar feed): every meeting they are in, each weekly occurrence its own event at its UTC instant, revocable, a 404 once revoked; weekly repeats kept at the organiser's wall-clock time across clock changes | `backend/api/src/routes/calendar.ts`, `backend/api/src/calendar/ics.ts`, `shared/contracts/src/calendar.ts` |
| Schedule with title, agenda, start, duration | `backend/api/src/routes/meetings.ts` |
| Invite attendees, intersected with the workspace roster | same |
| RSVP yes / no / maybe, always for the caller | same |
| Rescheduling clears everyone else's answer | same |
| Cancel marks the row rather than deleting it | same |
| Optional `https` join link | `shared/contracts/src/schemas.ts` |

Robis stores the plan and never the call. `joinUrl` is organiser-supplied and
validated as `https`, so Robis takes on no conferencing provider and no
third-party data flow. Invitee ids are intersected with the roster, which stops
a member attaching strangers and stops the endpoint confirming that a given
user id exists.

## Offline and sync

| Feature | Where |
| --- | --- |
| IndexedDB-backed durable mutation queue | `shared/sync/src/queue.ts` |
| Exactly-once via client ids plus a server ledger | `backend/api/src/plugins/idempotency.ts` |
| Optimistic board that works offline | `frontend/lib/use-offline-board.ts` |
| Service worker: network-first pages, cache-first assets | `frontend/public/sw.js` |
| Sync status indicator | `frontend/components/sync-status.tsx` |

The service worker never caches API or WebSocket traffic. It is off under
`next dev` unless `NEXT_PUBLIC_ENABLE_SW=1`, because dev chunk filenames are
stable rather than fingerprinted and a cache-first rule would serve stale
JavaScript.

## Search, notifications, jobs

| Feature | Where |
| --- | --- |
| Full-text search over issues, documents, comments, chat messages, space threads and replies, and meetings | `backend/database/src/search.ts` |
| Stored generated `tsvector` columns | `backend/database/src/schema.ts` |
| Notification inbox with dedupe | `backend/api/src/routes/notifications.ts` |
| The inbox in three tabs: Priority (what needs you, ranked, with why each entry is there), Other and Later; an empty Priority tab, once read, says "You're clear" and what lands there next | `frontend/lib/inbox-tabs.ts`, `frontend/lib/priority-inbox.ts` |
| Search from anywhere: / puts the caret in the search box (a board keeps / for its palette), and the box offers your last five searches when opened empty, kept on the device and gone at sign-out | `frontend/features/workspace/search-key.tsx`, `frontend/lib/recent-searches.ts` |
| Notifications that land where they point: a mention in a post opens the feed at the post, a comment opens the issue at the comment (inbox and email), and an issue, cycle or release due is worded as it is read (tomorrow, today, past) | `frontend/lib/notification-text.ts`, `backend/worker/src/notification-mail.ts` |
| Snooze and Remind me: an entry put off waits under Later and comes back unread; a reminder of an issue, message or thread is a snoozed note to yourself, pushed at its time; times in plain words | `backend/api/src/routes/reminders.ts`, `shared/contracts/src/when.ts`, `frontend/components/inbox-entry.tsx` |
| Sapha in the command palette: plain requests read in the browser into a dozen intents (status, priority, assignee, due day, new issue, reminder, meeting, open, search, go), changes shown on a card and done as the person only after Do it | `shared/contracts/src/sapha.ts`, `frontend/features/sapha/` |
| Ask Sapha (tier 1): the provider reads a request into one action's parts, checked in the browser; still used by the assistant's reading of requests | `backend/worker/src/assist.ts`, `shared/contracts/src/sapha.ts` |
| Sapha, the agent: a conversation in a side panel (Ctrl J, or Ask Sapha in the palette) where assistance is on; up to eight steps of read-only lookups as the asker (search, an issue with its comments and blockers, running cycles, releases, the asker's work, people), then an answer linking only issues it looked at; changes only proposed, each on a card made on Do it as the person; conversations the owner's alone, kept 30 days, cleared on request; 60 questions a day | `backend/api/src/routes/sapha-chat.ts`, `backend/worker/src/sapha-agent.ts`, `backend/worker/src/sapha-tools.ts`, `backend/worker/src/sapha-reply.ts`, `frontend/features/sapha/panel/` |
| Sapha on cycles: "how is the cycle going" or "what is left in the sprint on Web" answered in the palette from the cycles running today on boards not archived, with done of planned, days left and the first five issues still open, work under way first | `backend/api/src/routes/cycles-current.ts`, `frontend/features/sapha/sapha-cycle-answer.tsx` |
| Chat that keeps your place: unread counts per room, a New line, marking read while in view, and quick reactions on messages | `backend/api/src/routes/chat-reads.ts`, `frontend/features/chat/use-reads.ts`, `frontend/features/chat/message-reactions.tsx` |
| Asked before? Up to five threads sharing two or more words with a draft title, answered first | `backend/api/src/spaces/similar.ts`, `frontend/features/spaces/asked-before.tsx` |
| Meeting notes: written by whoever is in the meeting, a save over a newer one refused; checklist, TODO and Action lines are follow-ups filed as issues and ticked with their key | `backend/api/src/meetings/notes.ts`, `shared/contracts/src/follow-ups.ts`, `frontend/features/meetings/meeting-notes.tsx` |
| Document history: a version kept as a document changes (at most every ten minutes, the latest fifty), read whole and put back as one edit after the current text is kept | `backend/database/src/documents.ts`, `backend/api/src/routes/document-versions.ts`, `frontend/features/documents/document-history.tsx` |
| The team's week on the feed: the last seven days counted across the workspace, with who finished most | `backend/api/src/feed/team-week.ts`, `frontend/features/feed/team-week.tsx` |
| Blocked by: an issue waits on others by key, loops refused, the board marking cards Blocked until their blockers are done | `backend/api/src/routes/issue-blocks.ts`, `frontend/features/issues/blocked-by.tsx` |
| Cycles running now on Insights: every board's running cycle side by side, done of planned, days left, added and carried, each opening its board filtered to it | `frontend/features/insights/cycles-now-view.tsx`, `frontend/features/insights/cycles-now-model.ts` |
| Workload on Insights: each person's open issues by state, the team's median, and a word where someone is well above it; while a cycle runs, a switch counts only what is planned in the cycles running now; where the team estimates, the hours estimated and logged on each person's open issues and how many lack an estimate | `backend/api/src/routes/workload.ts`, `frontend/features/insights/workload-view.tsx` |
| Dashboards: Insights views pinned in a person's own order (flow, finished each week, cycles now, workload, breakdown, triage, health), each optionally kept to one board and a breakdown to its measure, slice and period; private to the maker until shared, a shared one read by the workspace and changed by its maker or an admin; Edit adds, removes and moves views; a pin on each Insights view adds it to a dashboard; up to 20 views and 50 dashboards a workspace; widgets checked by a zod catalogue in shared contracts, boards checked against the workspace; erasing an account deletes its private dashboards and keeps shared ones with no maker; in the account copy and (shared ones) the workspace export | `backend/api/src/routes/dashboards.ts`, `shared/contracts/src/dashboards.ts`, `frontend/features/dashboards/` |
| Break it down on Insights: open issues now, issues finished in the last 2, 4 or 12 weeks, or their median cycle time, by label, priority, person or board, as a ranked bar list that is a table underneath; the top twenty named, the rest as Other with each issue once; no label, no priority and unassigned as their own rows; an issue with several labels counts under each; finished and cycle time by the flow figures' rules, a median only from ten timed issues; archived boards and triage left out; nothing stored | `backend/api/src/routes/insights-breakdown.ts`, `backend/api/src/insights/breakdown.ts`, `backend/api/src/insights/finished-moves.ts`, `frontend/features/insights/breakdown-view.tsx`, `frontend/features/insights/breakdown-model.ts` |
| Contribution records: one person's record for 7, 30 or 90 days or 12 months (whole UTC days), worked out when asked from the audit trail and existing tables, never stored: issues finished (moved to Done while theirs), filed, reviews (comments while in review, moves out of review and approvals on someone else's issue), unblocked (issues they finished that someone else waited on), documents (characters put in and taken out, from per author counts), decisions (the audit actions in `CONTRIBUTION_DECISION_ACTIONS`), answers (Spaces answers, asks answered), meetings said yes to (never "attended"), meeting notes, and time as logged. Below ten events a category gives the list and no figure; no total, weighting or ranking. Your own with `contribution:read_own`, a teammate's (not a guest's) with `contribution:read_team`; guests have neither, decided in one function (`mayReadContribution`) for observers to join later. Downloadable as JSON naming the audit sequence range and chain head it was built from (one repeatable read snapshot) and a SHA-256 digest of the record (not a signature), with a range verify (at most 50,000 events, ending at or before the head, read only with a statement timeout, 2 a minute per person and 10 per workspace) that names the first changed event; only finished, filed, reviews, decisions and meeting notes are audit events the check covers, the file lists which. Document counts capped at 20,000 characters each way per update, at most 25 unfolded documents replayed per request (`partial` past that) | `backend/api/src/contribution/`, `backend/api/src/routes/contribution.ts`, `backend/database/src/audit.ts` (`verifyAuditRange`), `shared/contracts/src/contribution.ts`, `frontend/features/contribution/` |
| Document authors: the live gateway stores each batch of edits with the session's person (`document_updates.author_id`, null for an agent's socket and for edits from before), one batch per author; compaction, in one transaction holding the document row, folds the log into the snapshot and keeps per person per day counts of characters put in and taken out (`document_author_counts`), counting each edit once even when two compactions race; in the account copy | `backend/database/src/document-authors.ts`, `backend/database/src/documents.ts`, `backend/realtime/src/documents.ts` |
| Repeats: issues filed on a board on a schedule at an hour on the creator's clock, by the API's runner, once each time due | `shared/contracts/src/repeats.ts`, `backend/api/src/repeats/run.ts`, `backend/api/src/routes/repeats.ts`, `frontend/features/board/repeats-panel.tsx` |
| Project updates: a short written status marked on track, at risk or off track, above the board and on the feed's project card | `backend/api/src/routes/project-updates.ts`, `frontend/features/projects/` |
| Cycles: a board's work planned in stretches of days, by hand or automatically, issues put in one of their own board's, progress and days left on the board, and a cycle filter | `backend/api/src/routes/cycles.ts`, `frontend/features/cycles/` |
| Sapha plans cycles and releases: "plan a two week cycle on Web" plans one from today on the asker's calendar, and "plan a release Version 3 for friday" plans a release with its day read on the asker's clock, each after Do it | `shared/contracts/src/sapha.ts`, `frontend/features/sapha/run-intent.ts` |
| Sapha plans issues: "put REL-4 in the current cycle", "add WEB-3 to the release Version 2.0" or "take REL-4 out of the release" proposed on the card and, after Do it, done through the issue's own update, the cycle being its board's running one or one by name and the release the next to ship or one by name | `shared/contracts/src/sapha.ts`, `frontend/features/sapha/run-intent.ts` |
| Sapha files from templates: "use the bug report template for Login loops" proposes the issue on the card and, after Do it, files it from the template found by name (a question back when two start alike), on the only board or the one named after a quoted title | `shared/contracts/src/sapha.ts`, `frontend/features/sapha/run-intent.ts`, `frontend/features/sapha/resolve.ts` |
| Sapha on the week: "how was the week on Web", "what shipped this week" or "weekly summary" answered in the palette with each board's last seven days, or one board's: shipped, still open past a due day in the week, blocked, filed and time logged, the first five of each linked; quiet boards left out, no one named | `backend/api/src/routes/board-week.ts`, `shared/contracts/src/sapha.ts`, `frontend/features/sapha/sapha-week-answer.tsx` |
| Sapha on releases: "how is the release going" or "what's left for the release Version 2" answered in the palette for the release named, else the next to ship: done of planned, its day, and the first five issues still open | `shared/contracts/src/sapha.ts`, `frontend/features/sapha/sapha-release-answer.tsx` |
| Triage inbox: a board can turn triage on (off by default); issues filed with a token, by an agent, or shared to Robis then wait on the board's Triage page, off the board and unplanned (a database check keeps them without assignee, cycle or release), until a member accepts (priority, assignee), declines with a reason, marks a copy (the duplicate model's likely originals with how alike, or a search by key or words), or snoozes; J/K and A D R S on the page; the board and sidebar show how many wait; rules for new issues run on accept; whoever filed it is told the outcome (a notice kind of its own); agents read it through MCP `list_triage`, Sapha through its triage tool; turning triage off puts what waits onto the board; guests may suggest an issue into a board's triage (title and description only, never onto the board); a rota names who watches triage (members who can decide, not guests), a week each by UTC, and that person hears of each arrival (`triage_arrival`); work past its priority's target (urgent 4 hours, high a day, the rest two days) is marked; Insights shows each board's month of decisions, typical wait and what waits; guests suggest but do not read the inbox | `backend/api/src/routes/triage.ts`, `backend/api/src/routes/triage-rules.ts`, `backend/worker/src/notify-triage.ts`, `shared/contracts/src/http/triage.ts`, `backend/database/src/triage-rota.ts`, `shared/contracts/src/triage-rota.ts`, `frontend/features/triage/` |
| Releases: versions of the work gathered from any board, aimed at a day, with done of planned; an issue's Release field takes one not yet shipped; Ship it stamps a release once and keeps notes written from its done issues, by board; a board can be narrowed to one release, and each board name on the Releases page opens it so; a release still to ship can be renamed or its day moved | `backend/api/src/routes/releases.ts`, `shared/contracts/src/releases.ts`, `frontend/features/releases/` |
| Board templates: Save as template on a board keeps its open issues (title, description, priority, labels) and triage setting under a name; New board offers saved ones beside the built-in three, and a board made from one starts with those issues, to do, in order, with the labels still there; a snapshot, removed by whoever saved it or an admin; up to 20 a workspace, 50 issues each | `backend/api/src/routes/board-templates.ts`, `backend/api/src/routes/projects.ts`, `frontend/features/board/save-board-template.tsx`, `frontend/features/workspace/board-start-choice.tsx` |
| Issue templates: a starting point for a kind of issue (title, description, priority, labels) kept for the workspace, saved from any issue and filed onto any board from Templates, its labels set in the same transaction; a label removed since is left off; whoever made one or an admin removes it | `backend/api/src/routes/issue-templates.ts`, `frontend/features/templates/` |
| Document templates: the words a new text document starts with, kept for the workspace (up to 50); written in the Templates panel in a document’s header or saved from a text document’s current text (read server-side from its stored state), offered under New doc as Start from, a doc made from one seeded with its text server-side; whoever made one or an admin changes or removes it; guests read only; whiteboards start blank; no built-ins | `backend/api/src/routes/document-templates.ts`, `shared/contracts/src/http/document-templates.ts`, `frontend/features/doc-templates/` |
| Cycle burn-up: on the cycle bar, Chart draws done by the end of each day so far, from when each issue was last moved to done on the person's own calendar, against a dashed even pace to all of it by the last day; hover names a day, screen readers get a sentence and every day | `backend/api/src/routes/cycle-burnup.ts`, `shared/contracts/src/burn-up.ts`, `frontend/features/cycles/burn-up-chart.tsx` |
| Public release notes: an admin with a confirmed address publishes a shipped release's notes on a page anyone with its address can read without an account, editing them first from a draft of the done titles alone (no keys, board names or people) with a preview, asked twice; plain text, no links, web addresses refused, hidden characters removed; a 256-bit token address kept across edits, ended at once on take-down and new on republishing; the page is rendered on the server, never cached, noindex and no-referrer, rate limited per page and overall, and every non-page is the same 404; the token stays out of logs and the audit trail | `backend/api/src/routes/release-publications.ts`, `shared/contracts/src/releases.ts`, `frontend/app/release-notes/`, `frontend/features/release-notes/`, `frontend/features/releases/publish-panel.tsx` |
| Release due notice: the day before a release's day, from nine on its planner's clock, each person with an issue still open in it, on any board, is told once for that day, under Priority, linking to Releases; a shipped release or one with no day tells nobody; shares its timing and who-has-open-work query with the cycle notice | `backend/worker/src/release-due.ts`, `backend/worker/src/day-before.ts` |
| Cycle ending notice: the day before a cycle's last day, from nine on the planner's clock, each person with an issue still open in it is told once for that end date, in the inbox and by their mail and push settings, with how many are theirs; a setting turns it off | `backend/worker/src/cycle-ending.ts`, `frontend/components/inbox-entry.tsx` |
| Left over: when a cycle ended with issues neither done nor canceled, the board says how many, and one press moves them to the cycle running or the next, each move recorded as an edit | `backend/api/src/routes/cycles.ts`, `backend/api/src/cycles/move-unfinished.ts`, `frontend/features/cycles/left-over.ts`, `frontend/features/cycles/left-over-line.tsx` |
| Automatic cycles: a board's Automatic cycles panel (whoever may change the board) sets each cycle's length (1 to 8 weeks), the first one's day (the first day no cycle covers if left out), rest between cycles (0 to 14 days), how many to keep ahead (1 to 6) and whether unfinished work moves on; saving with it on plans the current cycle and those ahead at once; an hourly job in the API makes the next as each ends, never over a cycle already there (a hand-planned one keeps its slot), names them on from the board's count in the board maker's language, and moves the cycle that ended last's unfinished issues to the next as the manual move does, only for a cycle ending on or after the day automatic cycles were turned on (`projects.cycles_auto_since`), so an older cycle keeps its issues; made and moved as Robis's own in the trail; off leaves what was made; idempotent | `shared/contracts/src/auto-cycles.ts`, `backend/api/src/cycles/auto.ts`, `backend/api/src/cycles/auto-settings.ts`, `backend/api/src/cycles/move-unfinished.ts`, `frontend/features/cycles/auto-cycles-panel.tsx` |
| Space notifications: a reply tells the thread's author and the reply it answers, a marked answer tells its author once; stale news tells no one | `backend/worker/src/notify-spaces.ts` |
| Weekly summary: off until the person turns it on in Account; on Monday mornings (UTC) one plain-text email per week listing, per workspace, what they finished in the last seven days, their open work due in the next seven or overdue, and any board whose triage rota makes it their week, with what waits, and the time they logged; only to a confirmed address, nothing from a workspace requiring two-factor they lack, none in an empty week, an unsubscribe link in each | `backend/database/src/weekly-summary.ts`, `backend/worker/src/weekly-summary-mail.ts`, `backend/mailer/src/weekly-summary.ts`, `frontend/features/account/weekly-summary.tsx` |
| Go to keys: G then a letter on any workspace page opens Home, Feed, Spaces, Meetings, Calendar, Activity, Insights, Releases, Automations or People, read before the page's own keys; a note lists them while G waits; resting while typing or with a dialog open | `frontend/lib/go-to-keys.ts`, `frontend/features/workspace/go-to-keys.tsx` |
| Asked for on cards: a board card shows +N asked when issues from any board were marked a copy of it, in triage or from their own page | `backend/api/src/routes/asked-for.ts`, `frontend/features/board/use-asked-for.ts`, `frontend/features/board/project-board.tsx` |
| Mark as duplicate: any issue, from its page, for whoever may change the board's issues: the triage picker finds the original on any board of the workspace; the issue closes as Cancelled (a status change like any other), its customer requests move to the original (one the original lists already, or past its limit, stays) and its watchers watch the original too, in one transaction; never itself, never a loop through a chain, never an issue in triage, another workspace's not found; the duplicate's page says Duplicate of, linked, with Undo, which puts it back in the status it had if still cancelled; both issues' history and audit trail record it | `backend/api/src/routes/issue-duplicate-of.ts`, `backend/api/src/issues/duplicate-rules.ts`, `shared/contracts/src/http/issue-duplicates.ts`, `frontend/features/issues/mark-duplicate.tsx` |
| Mention notifications | `backend/worker/src/handlers.ts` |
| Stale-issue nudges | `backend/worker/src/nudges.ts` |
| `SKIP LOCKED` job queue with retries | `backend/database/src/queue.ts` |

## Operations

| Feature | Where |
| --- | --- |
| Prometheus `/metrics` on internal ports of the API, gateway, MCP server and worker, off the public ports; the worker reads the queue and the audit stream's lag at each scrape | `backend/metrics/`, `backend/api/src/metrics.ts`, `backend/worker/src/metrics.ts` |
| Traces across every service with OpenTelemetry: a request, the jobs it queued and the mail they sent are one trace, through the realtime fan-out and the ML service too | `backend/telemetry/`, `backend/api/src/plugins/tracing.ts`, `robis-ml/robis_ml/telemetry.py` |
| Structured JSON logs in every service, each line naming its trace | `backend/telemetry/src/log.ts` |
| Security checks in CI: Trivy over the repository and every image, an OWASP ZAP baseline scan of the stack with its findings triaged, a strict nonce policy with a deny-all fallback at the proxy, and cross-origin isolation headers | `.github/workflows/ci.yml`, `deploy/zap/baseline.conf`, `deploy/caddy-routes`, `docs/SECURITY_CHECKS.md` |
| Daily backups of a copy on this computer (database and files, private, fourteen kept) with a restore check into the stack's own Postgres | `scripts/deploy/backup.sh`, `docs/DEPLOY.md` |
| Online for free: one server (`server-setup.sh`), or this computer through a Cloudflare quick tunnel as a separate production copy with fresh keys, invite-only sign-up, no port published on the computer, rate limits on the visitor's own address and an optional email lock, and a fixed address of your own through a named tunnel (`use-domain`) | `scripts/deploy/`, `deploy/compose.server.yaml`, `deploy/compose.tunnel.yaml`, `deploy/compose.tunnel-named.yaml`, `deploy/Caddyfile.tunnel`, `docs/DEPLOY.md` |
| Light on a laptop's battery: every animation comes to rest, the landing and /start canvases draw 30 a second at rest (60 under the pointer) rather than the screen's rate, the marquee pauses off screen, and the tunnel watch keeps the computer awake only while charging | `frontend/lib/frame-budget.ts`, `frontend/app/workspaces/home.css`, `scripts/deploy/tunnel.sh`, `.vscode/settings.json` |
| Alert rules with promtool tests in CI, and a runbook for each | `deploy/prometheus/`, `docs/RUNBOOK.md` |
| Route-pattern labels (cardinality-safe) | `backend/api/src/metrics.ts` |
| Health endpoints | `backend/api/src/app.ts` |
| Load harness, run in CI against the last three main runs with a margin from their spread, and a soak test (1,000 sockets, 30 minutes) | `scripts/bench/` |
| Failure drills in CI: the worker killed mid-burst, the gateway killed under an open board, Postgres restarted under writes, the ML service stopped; each recovers with no write lost and nothing done twice | `scripts/drills/run.ts` |
| Screenshot capture over CDP | `scripts/capture/screenshots.ts` |
| A lively demo: the seeded teammates stay present and, with two agents (a triage agent and a Different shots agent), chat, post, react, comment, file and move issues every half minute or so, from written lines, through the API; development only, in compose under `--profile demo` | `scripts/demo/` |
| Browser journeys in real Chrome against the container stack, in CI on every push and pull request: sign-up through the mail sink, an offline board write and reconnect, two people on one document, chat delivery, a reschedule clearing answers, a guest with no write controls, a stranger getting not found | `scripts/journeys/` |
| CI: lint, typecheck, test, build | `.github/workflows/ci.yml` |

## Machine learning

| Feature | Where |
| --- | --- |
| Duplicate issue detection: MiniLM sentence embeddings on the CPU (ONNX Runtime, weights hash-checked at image build), word TF-IDF as the fallback; cosine nearest neighbours | `robis-ml/robis_ml/model.py`, `robis-ml/robis_ml/embeddings.py` |
| Priority triage (logistic regression) | same |
| Refuses to predict below 40 triaged issues | same |
| Repeated stratified k-fold against a stratified-random baseline | `robis-ml/robis_ml/evaluate.py` |
| Duplicate precision and recall on a labelled set, dev/test split | `robis-ml/robis_ml/duplicate_eval.py` |
| FastAPI service, per-workspace models | `robis-ml/robis_ml/service.py` |
| Shared bearer token, refuses to start without one | `robis-ml/robis_ml/auth.py` |
| Duplicate hints and a suggested priority in the issue composer | `backend/api/src/suggestions.ts` |

Advisory only. A missing or broken ML service degrades to no hints and never
blocks filing an issue.

---

## Where the rest is written

Kept in one place, [docs/ROADMAP.md](docs/ROADMAP.md): what is left, the
known gaps, and what Robis deliberately does not do. This document is the
inventory of what exists; the reasoning is in
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). What is checked for security,
and the ZAP triage, is in [docs/SECURITY_CHECKS.md](docs/SECURITY_CHECKS.md);
the threat model for uploads, stories, agents, outbound calls and tokens in
[docs/THREAT_MODEL.md](docs/THREAT_MODEL.md); how to report a problem in
[SECURITY.md](SECURITY.md).
