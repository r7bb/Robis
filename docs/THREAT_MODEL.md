# Threat model: the newest surfaces

Uploads, stories, agents, workspace exports, outbound calls, Slack and
Discord, tokens, direct messages, contribution records, visitor sandboxes,
motions and votes, minutes, usage counts, yearbooks, the public record, and changes to how someone signs in: what
someone might try, what stands in the way today, and what is left open.
Written from the code (first on 2026-11-22, last checked against it on
2026-12-29), not from a test by anyone outside the project, so it
describes what is checked, not a guarantee. The checks themselves
are in [SECURITY_CHECKS.md](SECURITY_CHECKS.md).

**Who might try.** A stranger on the internet with no account. Someone
with an account who is not in the workspace. A guest or member who wants
more than their role allows. A leaked agent token. A browser extension or
a compromised device of a member is out of scope: it holds that member's
session and can do what they can.

**What is worth protecting.** Each workspace's work and talk, kept from
other workspaces; who did what (the audit trail); accounts; and the server
itself, which must not be turned against its own network.

---

## Uploads

Pictures on issues, comments, chat and Feed posts, avatars, and story
photos; PDFs and text files on issues.

| Threat | In the way today | Where |
| --- | --- | --- |
| A file that is not an image, or a decoder exploit | Only JPEG, PNG, WebP and AVIF are taken as pictures, at most 8 MB; each is decoded with a pixel limit and re-encoded, so what is stored is the server's own output, never the upload | `backend/api/src/media/images.ts`, `shared/contracts/src/images.ts` |
| A PDF that carries script, or is built to exhaust the parser | Rewritten in a process of its own with a ten-second limit and a 32 MB cap on what comes out, keeping only what its pages reach: no scripts, no actions but links, no embedded files, no metadata. It takes one of the pictures' decoding slots | `backend/api/src/media/pdf.ts` |
| A text file opened as a page | Only plain text, CSV and Markdown, UTF-8 throughout with no NUL byte; served only as a download | `backend/api/src/media/text-file.ts` |
| Location or camera details leaking from a photo | Re-encoding drops every piece of metadata; orientation is applied first | `backend/api/src/media/images.ts` |
| A stored file opened as a page to run script | Files are served through the API with `default-src 'none'; sandbox`, `nosniff` and `Cross-Origin-Resource-Policy: same-site` (other API answers carry `same-origin`) | `backend/api/src/hardening.ts`, `backend/api/src/routes/attachments.ts` |
| Reading another workspace's pictures | Every picture route checks membership of the workspace the file belongs to; storage keys are random UUIDs under the workspace's prefix | `backend/api/src/routes/attachments.ts` |
| Filling the disk, or tying up the decoder | A storage limit per workspace (1 GB; 25 MB for a visitor sandbox), checked before an upload is read and again with its real size; per-account upload rates (30 a minute for attachments, 10 for avatars); decoding at capacity answers 503 rather than queueing without bound | `backend/database/src/files.ts`, `backend/api/src/media/admit-upload.ts`, `routes/avatars.ts` |
| A deleted file left behind | Every delete queues the file's removal as a job, retried until it is gone | `backend/worker/src/storage-purge.ts` |

**Left open.** No virus scanning: pictures are re-encoded and PDFs
rewritten, but pictures inside a PDF are kept as they came, and a text
file is kept exactly as sent. A file uploaded in the instant between a
parent's lookup and its delete can be missed by the purge.

## Stories

A photo or a few words, seen by the workspace for 24 hours.

| Threat | In the way today | Where |
| --- | --- | --- |
| A story outliving its 24 hours | Every route answers 404 once it is past, before the job that deletes the row and queues the file has run | `backend/database/src/stories.ts` |
| A guest using stories to reach the team socially | Guests see stories but cannot post them; an owner can turn stories off for the workspace, which hides them and refuses new ones | `shared/contracts/src/rbac.ts` |
| What was said living on in the trail | Posting and taking down are audited without the words | `backend/api/src/routes/stories.ts` |
| Photo metadata | As uploads, above | |

**Left open.** A member can screenshot a story; 24 hours is a convention
between people, not something software can enforce.

## Agents

Members of kind agent, acting with tokens, directly or through the MCP
server.

| Threat | In the way today | Where |
| --- | --- | --- |
| A leaked agent token used as an administrator | Agents can only be members or guests, never admins or owners, so a token cannot add people, remove them or make more agents | `shared/contracts/src/rbac.ts` (`AGENT_ROLES`) |
| A token reaching beyond its workspace | A token is honoured on its own workspace's routes only; account routes and the workspace list answer it as they answer nobody | `backend/api/src/plugins/authz.ts` |
| Stealing tokens from the database | Tokens are shown once and stored only as a hash; the worker's role cannot read the hash column | `backend/auth/src/agent-tokens.ts`, `backend/database/src/roles.ts` |
| The MCP server as a way round the API | It holds no authority of its own: every tool calls the API with the agent's own token, so the same permissions, rate limits and audit apply | `backend/mcp/` |
| The worker's own agents (triage, shots) kept in power | Each run mints a token that lasts five minutes and is revoked when the run ends | `backend/worker/src/triage.ts`, `shots.ts` |
| An agent's change going unnoticed | Every write is audited as an agent's; each change is recorded with the value before, can be undone in one click while nobody has changed it since, and is judged kept, edited or reverted after a week | `backend/database/src/agent-changes.ts` |
| A leaked personal access token (C7) | It acts only as its owner, with their role, on workspace routes; never on account routes, so it cannot make another, change a password or keep itself alive; read only unless its owner chose write; optionally kept to some of its owner's workspaces, and refused elsewhere as if it were no token (leaving a workspace takes it off, and revokes a token kept to that one alone); made only with the password, and its owner is mailed when one is made; stored as a hash, shown once, revoked at once and by any password change or sign-out everywhere, optionally expiring (its owner is mailed a week before), and its last use is shown | `backend/auth/src/personal-tokens.ts`, `backend/api/src/plugins/authz.ts`, `backend/worker/src/token-expiry.ts` |
| An agent skewing the hint figures | Hint feedback refuses agents | `backend/api/src/routes/feedback.ts` |
| A prompt-injected agent | Robis runs no model on agents' behalf by default; an agent outside Robis is as trustworthy as whoever runs it, and is bounded by its role above | |
| Words in an issue turning a coding agent it was handed to | The brief fences every part people wrote (description, each comment, linked issue titles, pull request titles) between markers with a code made for that brief alone, which the fenced words cannot contain; Markdown headings inside are made plain text; the description and comments are clipped in the text and the JSON; each comment names its author's role and marks guests and agents; a guard before and after says the fenced words never cause shell commands, network calls or reading secrets; the JSON marks those parts `trust: 'untrusted'`; the asker's instructions are their own section, in their name. This lowers the risk; it cannot stop an agent that ignores it | `backend/api/src/handoffs/brief.ts` |
| Someone driving another person's coding agent | Only the person who added an agent, or an admin, may hand it work (403 otherwise), and the picker lists only those agents with their owner; an agent whose owner's account went is for admins alone; a guest-role agent is not offered and cannot pick up, which needs `issue:update` | `backend/api/src/routes/handoffs.ts`, `shared/contracts/src/handoffs.ts` (`mayHandTo`) |
| An agent planting a pull request on an issue | `handoff_finish` takes only a GitHub pull request address, kept in one form without a query or fragment; it shows on the issue only when its repository is one GitHub's signed webhook has told the connected workspace about, otherwise it stays on the hand-off alone; the brief's repositories come from the same list | `backend/api/src/github/connected-repos.ts`, `backend/api/src/routes/handoffs.ts` |
| A hand-off agent flooding an issue | 200 notes a hand-off (409 `too_many_notes`), on top of the agent's rate limit; a report or finish re-reads the hand-off under a lock, so one called off meanwhile is refused | `backend/api/src/routes/handoffs.ts` |
| Sapha, the assistant, turned by words in the workspace | Off until the operator sets a provider key and an admin turns assistance on; a conversation is its owner's alone (anyone else, admins too, gets 404). It reads through fixed tools, inside the asker's workspace and only what they may read, and what the tools return is quoted to the model as data. It writes nothing: a change becomes a proposal card, at most five an answer, made only when the person says yes, through the same API route as its button, as them. Eight steps and 90 seconds a turn, and a bound on a day's questions | `backend/worker/src/sapha-agent.ts`, `sapha-tools.ts`, `backend/api/src/routes/sapha-chat.ts`, `frontend/features/sapha/run-intent.ts` |

**Left open.** The audit trail names the person behind a personal token, not
the token, so a change made through one reads as theirs. A write token held
by an admin can do anything that admin can in the workspaces it reaches,
including make webhooks and agent tokens that outlive it; there is no
narrower scope than read or write and which workspaces. Only admins add agents, so a member can hand work only
to an agent they added while an admin. A member-role agent can do anything a member can,
including deleting issues; there is no narrower agent role yet. Revoking a
token is immediate, but a request already in flight finishes.

## Workspace exports and imports

An admin can take everything a workspace holds out of Robis as one zip,
and a member can bring issues in from a CSV file or such a zip (C6). The
export is the largest single read in the app and the import the largest
single write, so both are fenced in.

| Threat | In the way today | Where |
| --- | --- | --- |
| Someone outside the workspace, or a member, getting the file | Asking, making a link and downloading all need `workspace:export` (admins and owners); agents can never hold it; every query is scoped to the workspace in the path | `backend/api/src/routes/exports.ts`, `shared/contracts/src/rbac.ts` |
| A copied, logged or prefetched link | The link is a 256-bit token stored only as a hash; it lasts five minutes, works once and only with an admin's session; HEAD and cross-site requests are refused; the token is replaced in logged URLs | same, and `backend/api/src/plugins/tracing.ts` |
| Credentials or addresses travelling in the file | Webhook secrets are dropped and webhook addresses cut to their origin; members appear by name and username, never email; storage keys and search indexes stay behind | `backend/api/src/exports/build.ts` |
| An organization's record saying more than members see | Seats, terms, handovers, yearly dates, motions, minutes, retrospectives and reimbursements leave with the workspace. A secret ballot's record of which seats voted (`motion_ballots`) never does, and a vote's totals only once it is settled and where the members' view shows them (`showsBreakdown`); roll call votes leave by seat and person, as the trail keeps them, and so do interests declared on motions, with their notes. A retrospective card keeps its writer, shown on the board, and a count of its +1s, never who gave them. Retrospectives and minutes on a private board the admin is not on stay out, and a handover's or card's link to them is emptied. Reimbursement requests leave as admins and owners read them (every one submitted, never a draft), each receipt as a file under `files/` without its storage key. The dues record leaves whole, every period and mark with its note, as its keepers read it. A person's own requests, drafts included but no receipt, the seats they were given and their own dues marks are in their account copy, never anyone else's | `backend/api/src/exports/organization.ts`, `backend/api/src/account/export-org.ts`, `tests/exports.test.ts`, `tests/account-export.test.ts` |
| The file outliving the workspace or the need | Purged half an hour after its download, after seven days if never fetched, and with its workspace or its owner's account | `backend/api/src/exports/job.ts`, `backend/database/src/files.ts` |
| A crafted import file | CSV and export files are size-limited as they stream in; every export line is validated against the schema (statuses and priorities from the fixed lists, lengths capped); ids are bounded or hashed; labels, comments and issues per import are capped; an import is one transaction under a per-board lock, and needs the role that makes labels | `backend/api/src/imports/`, `backend/storage/src/zip.ts` |
| One build exhausting the API | Capped at 256 MB, checked against stored file sizes before anything is read; one build at a time per API instance, on a loop of its own | `backend/api/src/exports/build.ts`, `backend/api/src/automation/runner.ts` |

**Left open.** The export is built in memory inside the API process, so
the cap bounds it rather than streaming it. Meeting join links travel as
members see them, and may carry a passcode.

## Outbound calls

Robis takes one inbound webhook: GitHub's, for pull requests on issues
(C7), at a public address per workspace, believed only when signed with
that workspace's secret (HMAC-SHA256 over the exact bytes, compared in
constant time); an unsigned delivery, a wrong signature and a workspace
not connected all get the same 401, the body is capped at 1 MB, and it
can only link pull requests (with https links only) and, if an admin
chose it, move an issue to done on its first merge. GitHub's signature
carries no time, so each pull request keeps GitHub's own last-changed
time and an older or replayed delivery changes nothing. Left open: any
repository given the secret may name any issue key in the workspace. Otherwise nothing outside calls in except people's browsers, agents
and personal tokens. It does call out, and each call could be
turned against the server's own network if its address came from a user.

| Call | Who chooses the address | In the way today | Where |
| --- | --- | --- | --- |
| The audit stream to a SIEM | The operator, in `AUDIT_STREAM_URL`; never a workspace | HTTPS only (plain HTTP only to localhost), no credentials in the URL, a bearer token apart from it | `backend/worker/src/audit-stream.ts` |
| Web push | The browser, so the client | Only the browsers' own push services (Google, Mozilla, Apple, Microsoft hosts), HTTPS on the default port; at most ten devices per account; a push carries no content, only a nudge to look | `shared/contracts/src/push.ts` |
| The pictures agent | Robis, from a fixed list | HTTPS to named hosts only (NASA, Wikimedia Commons, Openverse); nothing about the workspace is sent | `backend/worker/src/pictures/` |
| A rule's webhook (B9) | An administrator, per rule | HTTPS on the default port only; every address the name resolves to must be global (IPv4 outside every reserved range, IPv6 only in global unicast and not 6to4, NAT64, Teredo or documentation; an IPv4 address written as IPv6 is judged as the IPv4 address it is); the name must resolve within three seconds; no redirects followed; five seconds; the body holds ids, never words, signed with a secret the server made for that rule. Left open: the name is resolved for the check and again to connect, so DNS rebinding between the two is not caught | `backend/worker/src/webhook.ts` |
| A workspace webhook (C7) | An administrator, per webhook | As a rule's webhook: HTTPS on the default port, every resolved address public, no redirects, five seconds; the body holds ids and an issue's key and status, never words, and only events the webhook's maker can still read; signed over a timestamp and the body, with a delivery id for dropping repeats. Left open: the same DNS rebinding gap as above | `backend/worker/src/workspace-webhook.ts` |
| A GitHub issue import (C6) | A member, choosing the repository; the host is fixed | Only `https://api.github.com`; the repository name is checked as owner/name and may not be `.` or `..`; ten seconds a request and a bounded number of pages; the person's token goes only to GitHub, for that import, and is never stored or logged | `backend/api/src/imports/github.ts` |
| A Linear import | A member, choosing the team; the host is fixed | Only `https://api.linear.app/graphql`; no redirects followed; twenty seconds a request and at most a hundred pages (5000 issues); ten imports an hour and thirty lookups every ten minutes per workspace; the person's API key goes only to Linear, in a header, for that import, and is never stored, logged (the API's logger redacts `apiKey`, `apiToken`, `token` and `authorization` wherever they sit) or written to the trail | `backend/api/src/imports/linear.ts`, `remote.ts` |
| A Jira import | A member, giving their Jira Cloud address | HTTPS only, and only a single-label name under `atlassian.net` with no port and no name or password in it; anything else is refused before a request is made; the project key is letters, digits and underscores only, so the JQL cannot be widened; no redirects followed; twenty seconds a request and at most fifty pages; the same limits per workspace and the same handling of the token as Linear's | `backend/api/src/imports/jira.ts`, `remote.ts` |
| The ML service | The operator | Inside the network, behind a service token | `backend/api/src/suggestions.ts` |
| A language model | The operator, and only when a provider key is set and an admin turns the feature on for the workspace | Off by default. When on: the triage agent's one-line summary sends an issue's title and description; assistance sends what a person asked it to summarise or draft from (a comment thread, a channel, a meeting's issues, a chat message); Sapha sends the conversation and what its tools found; the weekly update's rewording sends the drafted text and is kept only if it names exactly the same issue keys. Workspace text goes as quoted data, never as instructions, and what comes back is checked by Robis and labelled as not checked by a person; only the triage summary is posted without a person pressing a button, as one plain line in the agent's comment. The background calls share one daily bound per workspace | `backend/worker/src/summary-provider.ts`, `provider-budget.ts`, `assist.ts`, `sapha-agent.ts` |

**Left open.** GitHub's, and Slack's and Discord's commands (below), are
the only inbound webhooks that act on a workspace; any other needs its own
signature check and replay window before it is enabled. The mail
provider's bounce reports (below) are the one exception: Brevo signs
nothing, so they are believed by a bearer token, and a replay changes
nothing.

## Slack and Discord

An admin connects the workspace's own Slack or Discord app with its key
(Slack's signing secret, or Discord's public key) and chooses a board.
Then `/robis new <title>` typed there files an issue as the member the
person there linked themselves to, the message action **Record as decision
in Robis** (a Slack message shortcut, a Discord message command) proposes a
decision from a message as that member (X3), and a board's feed posts
chosen news to a channel through the channel's incoming webhook.

| Threat | In the way today | Where |
| --- | --- | --- |
| A forged or replayed command | Believed only when signed by the workspace's own app over the exact bytes, within five minutes either way; a request already seen in the last eleven minutes is refused, known by its app, workspace, time and bytes rather than its signature, so the same signature written another way (Discord's hexadecimal in capitals) is still a replay; an unsigned request, a wrong signature, a stale one and a workspace not connected all get the same 401 | `backend/api/src/routes/chat-inbound.ts`, `backend/api/src/chat/verify.ts` |
| The same app used from another Slack team or Discord server | The first signed command pins the bridge to its `team_id` or `guild_id`, shown in the admin's panel; a command from any other gets the same 401; a Discord direct message names no server and is told to use a channel; a new key clears the pin | same, `chat_bridges.team_id` |
| Link confusion: someone in the team sends their own `/robis link` link to a member, who confirms it and so binds the sender's chat account to the member | The link alone confirms nothing: the reply there also shows a six-character code (no 0, O, 1, I or L) that the page asks for, and only a hash of the link and code together is kept, compared in constant time. A wrong code spends one of five tries, kept even though the request fails, and the fifth voids the link. The page shows which app and which name there asked, and says to confirm only a link you asked for yourself. Left open: a member who is talked into typing someone else's code as well | `backend/api/src/chat/link-code.ts`, `backend/api/src/routes/chat-bridge.ts`, `frontend/app/workspaces/[workspaceId]/chat-link/page.tsx` |
| An account there silently moved from one member to another | Confirming a link for an account already linked to another member answers 409 `chat_account_linked_elsewhere` and changes nothing; two confirms at once that meet on the unique key answer 409 `chat_link_conflict`, never 500 | `backend/api/src/routes/chat-bridge.ts` |
| A command acting for a member who has not settled in | `/robis new` runs the same gate as every workspace route (`settledInRefusal`: the current terms, a picture, and two-factor where the workspace requires it), then the member's role, then the board, which must be open; an archived board is refused when it is chosen and when a command arrives | `backend/api/src/plugins/authz.ts`, `backend/api/src/chat/answer.ts` |
| Spam from a linked account | Ten issues and ten decisions a minute per member; five links per person there each ten minutes; 120 commands a minute per network, signed or not | `backend/api/src/chat/answer.ts`, `routes/chat-inbound.ts` |
| A forged or replayed "Record as decision" | The same address, signature check, five-minute window, replay memory and team pin as every command: a shortcut or message command is read only after all of them pass, and anything wrong gets the same 401 | `backend/api/src/routes/chat-inbound.ts`, `backend/api/src/chat/commands.ts` |
| A decision recorded into the wrong workspace, or by someone who may not | The workspace comes from the address, whose app's key signed the request, and the team or server must be the one pinned; the person there must be linked to a member, settled in (`settledInRefusal`), and in a role that may propose decisions; it is proposed through the same `proposeDecision` as in Robis, as that member, with `decision.proposed` and `decision.source_added` in the trail under their name. The board is the admin's chosen one only while it is open and the member may read it; otherwise the decision is about the workspace | `backend/api/src/chat/decision.ts`, `backend/api/src/chat/member.ts` |
| A decision from a direct message | Refused before anything is looked up: a Slack channel id starting D or a group named `mpdm-`, and a Discord interaction with no server. Left open: a Slack private channel is not told apart, so a member can record a message from one; the decision is then readable by the whole workspace, as anything they paste into Robis would be | `backend/api/src/chat/commands.ts`, `backend/api/src/chat/decision.ts` |
| A huge or crafted message | The request body is capped at 64 KB (a longer Slack message is refused); at most 8,000 characters are read; the title is the first line cut to 120 and the statement cut to 2,000, as the decision's own checks count them, never splitting a character; control characters and hidden marks are dropped; each app's markup is undone into plain text, so a mention keeps no one's id; every id is checked for its shape | `backend/api/src/chat/decision-words.ts`, `backend/api/src/chat/commands.ts` |
| The link back pointing somewhere else | Never taken from the request: built from ids of the right shape as `https://<team domain>.slack.com/archives/<channel>/p<ts>` (for a reply in a thread, with `?thread_ts=<thread ts>&cid=<channel>` after it, the thread's time of the same shape and the same channel, only when the whole link fits the 200 characters the database keeps; otherwise the message alone) or `https://discord.com/channels/<server>/<channel>/<message>`, held to that shape by a database check, checked again when the decision is read and again before the page links it (a thread link must name the channel its path names and carry nothing else), and opened in a new tab with `noopener noreferrer`. Left open: a Slack team domain is as Slack sent it, inside a signed request | `shared/contracts/src/chat-bridge.ts`, `backend/api/src/decisions/store.ts`, `frontend/features/decisions/decision-chat-source.tsx` |
| Slack's answer posted somewhere else | Slack takes no words in the reply to a shortcut, so the answer goes to the `response_url` it sent; only `https://hooks.slack.com/app-actions/…` or `/actions/…` on the default port, with no name, password, query or fragment, is ever posted to (a request with any other is refused before anything is recorded); no redirect followed, five seconds; the address is never logged | `backend/api/src/chat/slack-reply.ts` |
| One message recorded twice, or spam | One decision per message (a unique key on the app, team, channel and message, looked up under the workspace's decision lock): the second time answers with the decision already made. Ten decisions a minute per member, besides the 120 requests a minute per network | `backend/api/src/chat/decision.ts`, `backend/database/src/schema.ts` |
| Personal data from the message | Kept: the words as the statement (a mention as "@someone", or the name Slack wrote beside it), and the ids of the team, channel and message with the link. Never kept: who wrote the message, their id or name, or the id of whoever used the action beyond the link they already made. In the workspace's export and gone with the decision; said in the privacy notice | `backend/database/src/schema.ts` (`decision_chat_sources`), `frontend/app/privacy/page.tsx` |
| A post turned into a phishing link or a mention | Everything a person wrote is escaped for each app (Slack's `&`, `<`, `>`; Discord's markdown and `<`, so `<@id>` and `<#id>` read as text), any address in it is broken with a zero-width space after its `://`, Discord is told to ping nobody, and Slack unfurls nothing; only the issue's own link is whole | `backend/worker/src/chat-messages.ts`, `shared/contracts/src/chat-bridge.ts` |
| A feed posting somewhere else | Only Slack's `hooks.slack.com/services/…` or Discord's `discord.com/api/webhooks/…`, HTTPS on the default port, with no name, password, query or fragment | `shared/contracts/src/chat-bridge.ts` |
| A key or webhook address leaking | Only its last four characters are ever shown again; never in the audit trail; the logs redact `verifyKey`, `webhookUrl` (the field a feed's address is sent in) and both signature headers | `backend/telemetry/src/log.ts` |
| A waiting link, and the name kept beside it, outliving its use | Ten minutes and once; swept hourly by the worker, whose role may only read and delete those rows; a new key, or disconnecting, deletes every link waiting | `backend/database/src/chat-feeds.ts`, `backend/database/src/roles.ts` |

**Known, kept as it is.** The app keys and webhook addresses are stored in
plain text, as a GitHub connection's secret and a rule's or workspace
webhook's secret are: the server needs Slack's signing secret itself to
check each command, and a copy of the database would expose them. Sealing
them with a key kept apart, as authenticator secrets are, is the way to
close it.

## Mail bounces and complaints

With `MAIL_EVENTS_TOKEN` set, Brevo's transactional webhook posts to
`POST /mail/events` when mail to an address bounced for good, the address
is invalid, Brevo blocked it, or it was marked as spam; Robis then stops
mailing that address.

| Threat | In the way today | Where |
| --- | --- | --- |
| A forged report stopping someone's mail (a reset link, an invitation) | Not served at all (404) unless the operator sets the token; believed only with `Authorization: Bearer <token>` of 32 characters or more, compared in constant time over hashes of both sides, checked before the body is read; a missing or wrong token gets a bare 401; 120 requests a minute per network. A report can only stop mail, never start it or change anything else, and the address's owner sees a notice on the account page and can turn mail back on; opening a reset, confirmation or change of address link turns it back on too | `backend/api/src/routes/mail-events.ts`, `backend/api/src/mail-events/events.ts`, `backend/api/src/routes/mail-stop.ts` |
| A stranger turning mail back on for an address that complained | Only for the signed-in person's own address, read from the account, never from the request, and only once confirmed; five times an hour; recorded on the account's trail | `backend/api/src/routes/mail-stop.ts` |
| A replayed or repeated report | Idempotent: the same report twice leaves the same row; the reason and last time move only forward | `backend/database/src/mail-suppressions.ts` |
| A copy of the database listing who bounced or complained | No address is stored: only an HMAC-SHA256 of it, trimmed and lowercased, under a key derived from `AUDIT_HMAC_KEYS`, held outside the database; looked up under every key held, so rotating forgets nothing until an old key is retired | same |
| A flood of reports | The body is capped at 1 MB and 500 events; an unreadable event is skipped and counted, never stored; the body is never logged, and the token header is redacted from logs | `backend/api/src/routes/mail-events.ts`, `backend/telemetry/src/log.ts` |
| A stopped address learnt from the worker's log | A skipped send logs the kind of mail only, never the address | `backend/worker/src/mail-suppression.ts` |

**Left open.** A token leaked from Brevo or the API's environment lets its
holder stop mail to any address until each owner turns it back on;
replacing the token in both places closes it. Soft bounces are ignored.

## Tokens

| Token | Stored as | Lifetime | Where |
| --- | --- | --- | --- |
| Session cookie | a hash; the cookie is HttpOnly, SameSite=Lax, `__Host-` and Secure in production | 30 days, or 7 without use, unless signed out first; each other session can be signed out on its own, and "sign out everywhere" ends the rest | `backend/auth/src/sessions.ts`, `backend/api/src/session-cookie.ts` |
| Password reset link | a hash, single use | 30 minutes | `backend/auth/src/auth-tokens.ts` |
| Sign-up and verification link | a hash, single use | 24 hours | same |
| "Not me" link, from a new-browser email or an account-change email | a hash; up to 20 kept side by side, and spending one spends them all | 7 days | same |
| Email change link, sent to the new address | a hash, single use, bound to the request it was made for | 24 hours | same, and `backend/auth/src/email-change.ts` |
| Two-factor challenge (between password and code) | a hash | short-lived, removed once expired | `backend/auth/src/two-factor.ts` |
| A sign-in with Google, GitHub or a company's sign-in under way (PKCE verifier, `state`, `nonce`, then for someone new the id and address the provider gave) | in the database, found by the hash of a random HttpOnly cookie; spent once | 10 minutes, removed once expired | `backend/auth/src/sign-in-links.ts` |
| Provider client secrets (`SIGN_IN_*_CLIENT_SECRET`) | the operator's environment, never sent to a browser | until the operator changes them at the provider | `backend/api/src/sign-in/providers.ts` |
| Authenticator secret | sealed with `TWO_FACTOR_KEY` | while two-factor is on | same |
| Agent token | a hash, shown once | until revoked; the worker's run tokens five minutes | `backend/auth/src/agent-tokens.ts` |
| Personal access token | a hash, shown once | until revoked, its optional expiry, a password change or a sign-out everywhere | `backend/auth/src/personal-tokens.ts` |
| Calendar feed address | a hash, shown once; a new one replaces the old | until replaced or revoked; a deleted account's feed opens nothing | `backend/api/src/routes/calendar.ts` |
| A link from `/robis link` in Slack or Discord, and its code | a hash of the link, and a hash of the link and code together; shown only to the person who asked, there | 10 minutes, once; five wrong codes void it | `backend/api/src/chat/link-code.ts` |
| Audit signing keys | the operator's secret store, by key id | rotated by the operator | `backend/database/src/audit-keys.ts` |
| Public release notes address, and a workspace's public changelog | in plain text, so the team can copy the link again; it opens only text an admin chose to publish | until taken down or turned off (the address goes with it); a new one each time it is published or turned on again | `backend/api/src/routes/release-publications.ts` |

| Threat | In the way today |
| --- | --- |
| Guessing a token | Every one is random; sign-in, sign-up and reset are rate-limited per address and per network, across every API instance (A6) |
| A token in a URL leaking by Referer or cache | Token pages send `no-referrer` and `no-store` |
| Cross-site writes riding a session | A write from another origin is refused before its body is read, whatever it carries; SameSite=Lax as well |
| A stolen database dump | Sessions, links, agent and personal tokens and calendar feed addresses are hashes; authenticator secrets are sealed with a key kept apart; the public release and changelog addresses are not, and open only what was published |

**Public release notes and changelogs.** The pages anyone may read without
an account that hold a workspace's words (a workspace's changelog gathers
its published notes on one page; the public status page shows only
whether each service is up). In the way: only an admin or owner with a confirmed address publishes, from
a draft of done titles alone, seen before it goes; plain text with hidden
characters removed, nothing a link, and web and mail addresses refused
(found in a copy with look-alike characters folded: a speed bump, since
"evil dot com" still passes), so the page is hard to use to point readers
elsewhere under the product's name; the same 404 for
every address that is not a live page, checked for shape before the
database; `no-store`, `no-referrer` and `noindex`; reads counted per live
page under a hash, every miss in one shared bucket, so guessing adds no rows;
the service worker never keeps the page; the address kept out of logs and the audit trail. Turning
the changelog on takes the same admin with a confirmed address. A dump of
the database holds these addresses, which open only what was published.

**Left open.** No hardware-bound sessions. A reset link's 30 minutes is a
window someone reading the inbox has too. A self-serve workspace can still
publish text of its own choosing under the product's domain; caps, noindex
and the confirmed-address rule limit this. An operator takes a reported page
down without the workspace with `bun run release-notes:take-down <address>`,
which the workspace's trail records as Robis's doing; there is no report
link on the page yet.

## Direct messages

Conversations of two to eight people in one workspace, read by their
current participants and nobody else. Off until an owner turns them on.

| Threat | In the way today | Where |
| --- | --- | --- |
| An admin or owner reading other people's conversations | Separate tables that no workspace query names; every route finds a conversation only through the caller's own participant row (not left, no older than their membership), so the role never enters it; the workspace export, search, activity, the trail, mail and webhooks never read these tables. A canary test writes a unique word and reads every other surface, and then every other table row by row, for it | `backend/api/src/direct/access.ts`, `tests/direct-canary.test.ts` |
| Telling a conversation that exists from one that does not | Every refusal is the same 404 with the same body, for a member not in it, an admin, an owner, a guest, an outsider, someone removed, an agent token and a personal token; a table test asks every direct route as each, and fails when a route is added without an entry | `tests/direct-access.test.ts` |
| A program reading someone's private words | Agent tokens and personal access tokens are refused on every direct route; agents cannot be added to a conversation | `backend/api/src/direct/access.ts` |
| Someone who left, or was removed and came back, reading on | Leaving or removal sets their place as left for good; a rejoin makes a newer membership, which no old participant row satisfies; the live connection checks participation on each typing event and personal events go to participants alone | `backend/database/src/direct.ts`, `backend/realtime/src/gateway.ts` |
| Words reaching people through notices, mail or push | A notice names who wrote, never what, and holds no message id; mail says "X sent you a message"; push carries nothing; muted conversations and blocked people send nothing | `backend/api/src/direct/tell.ts` |
| Harassment | Blocking closes a shared 1:1, folds the blocked person's words in groups and stops their notices, without telling them; reports copy only the message and up to five before it that the reporter ticks; 20 new conversations a day and 60 messages a minute per person, and every other direct route rate limited per person | `backend/api/src/direct/blocks.ts`, `reports.ts`, `routes.ts` |
| A picture fetched by someone outside the conversation | Uploads are checked for participation before the body is read; served only through a participant check with `private, no-store` | `backend/api/src/direct/images.ts` |
| A download link copied, logged or replayed | Only its hash is kept; it works once, for five minutes, in the session of the person who asked, never from another site or by HEAD; the token and any direct search are replaced in the request log, and a failed query is logged by its name and code alone; a download past 50,000 messages is refused rather than built | `backend/api/src/direct/archive.ts`, `backend/api/src/plugins/tracing.ts` |
| Words kept longer than wanted | An owner may set a retention period, enforced hourly with pictures queued for removal; a resolved report's copy goes at the same period, or 90 days after it was resolved where no period is set, while an open report stays until an admin resolves it; the worker that does this cannot read a message's words; deleting an account deletes that person's messages, reactions, blocks and the reports about them, and their words copied into other reports | `backend/worker/src/direct-retention.ts`, `backend/database/src/direct.ts` |

**Left open.** A block is not fully hidden: the person blocked gets a
plain 404 when they try to start a conversation with whoever blocked them,
which they can tell from the answer they would get before, and their
shared 1:1 turns read-only. This is accepted; hiding it would mean
letting them write words nobody reads. Messages are not end-to-end encrypted: the server, and
anyone with the database or its backups, can read them. Backups keep
deleted and expired messages until the backups themselves age out. A
participant can screenshot or copy what they read, and a report shows the
admins exactly what the reporter chose. Search sees only plain words in
English stemming, and a message's picture is not searchable. Nobody is
told when someone deletes their account and their words vanish from a
conversation. The retention, report and deletion rules are a draft for
legal review.

## Signing up and changing how you sign in

| Threat | In the way today | Where |
| --- | --- | --- |
| Strangers signing up to a copy meant for a few people | With `SIGNUP_INVITE_CODES` set, a sign-up link goes only to someone with a known code (compared in constant time) or an address a workspace invited in the last 30 days; codes must be 16 to 64 characters or the API will not start; twenty wrong codes an hour from one network and none of its codes count; the answer is the same either way | `backend/api/src/routes/signup.ts` |
| Someone with a session, or a password, quietly taking the account | A new password or reset, two-factor on or off, new recovery codes, a passkey added, an API token made, or another sign-in linked or unlinked mails the confirmed address, with a "not me" link that ends every session, revokes every API token, removes every passkey, unlinks every other sign-in and stops or undoes an email change | `backend/worker/src/account-change-mail.ts`, `backend/api/src/routes/auth-recovery.ts` |
| Moving the account to an address the attacker holds | Asked with the password; the old address is warned with a "not me" link that stops the change or, for a week, puts the old address back; the new address gets a link bound to that request. Confirming revokes reset and confirmation links. An address that already has an account gets a note, not a link, and the asker sees the same answer | `backend/api/src/routes/email-change.ts`, `backend/auth/src/email-change.ts` |
| Taking over an address someone just moved away from, so its owner cannot move back | For a week, a sign-up started for that address sends nothing (with the same answer as ever), and one finished with a link from before is refused | `backend/auth/src/email-change.ts`, `tests/email-change.test.ts` |
| Signing in with Google, GitHub or a company's sign-in to someone else's account | A provider account reaches only the account it was linked to, found by the provider's own id for the person at its issuer, never by address. One whose address matches an account is sent to sign in the usual way and link it from the account page, which asks for the password (and a code with two-factor on). The flow is the authorization code flow with S256 PKCE, `state` and `nonce` held server-side and tied to the browser by an HttpOnly SameSite=Lax cookie; the ID token's RS256 or ES256 signature is checked against the provider's published keys (`none` and HMAC refused), with its issuer, audience, times (a minute of skew) and nonce; only an address the provider says it verified (GitHub: the primary one) is used. Two-factor still asks for its code. Linking and unlinking are in the account's trail and mailed; "not me" unlinks every provider; the last way in cannot be unlinked. An account with no password of its own (made through a provider) confirms deleting itself, a copy of itself or linking another provider by signing in again with a provider already linked to it; an account with a password is always asked for the password. The provider is sent `prompt=login` and `max_age=0`, so a provider session left open in the same browser is not enough, and the ID token must carry an `auth_time` no more than two minutes old (15 seconds of skew), or the person is sent back with `reauth_needed`. GitHub cannot be made to ask again, so it never confirms (409 `cannot_confirm_with_provider`); an account whose only provider is GitHub is told to set a password from a reset link. The answer must be for the same issuer and subject, to the session that asked, and marks only that session (`sessions.confirmed_until`) for five minutes and one action: the action clears it in the same `UPDATE ... WHERE confirmed_until > now() RETURNING` that finds it still good, so two requests at once cannot both use it, and unlinking any provider clears it for every session of the account. With two-factor on, deleting the account and taking a copy also ask for the code when the confirmation came from a provider (linking always does), checked before the confirmation is used so a wrong code does not spend it. An API token is never confirmed this way. Unlinking asks only for the session, unlike linking: it can only take a way in away, it is mailed with the "not me" link, and it never removes the last one. Discovery endpoints on this machine or a private network are refused in production, and an answer over 1 MB is given up on while it is still being read | `backend/api/src/routes/sign-in-providers.ts`, `backend/auth/src/oidc.ts`, `backend/auth/src/provider-confirmation.ts`, `backend/api/src/confirm-password.ts`, `tests/oidc.test.ts`, `tests/provider-confirmation.test.ts`, `tests/sign-in-client.test.ts`, `tests/sign-in-links.test.ts` |
| The background services reading password hashes | The worker's and gateway's database roles read people through a column grant that leaves out `password_hash` | `backend/database/src/roles.ts`, `tests/service-roles.test.ts` |
| The worker reading what documents say | The worker's role reads documents through a column grant that leaves out their words (the stored state and the text kept for search) and cannot read their edits; the one scan that needs words, a team charter's, reads them through two views that hold charters and nothing else | `backend/database/src/roles.ts`, `backend/database/migrations/0221_charter_documents.sql`, `tests/service-roles.test.ts` |

**Left open.** The mail and its link go to the confirmed address, so
someone who already controls that inbox can read and spend them too, and
an account with no confirmed address is mailed nothing.

## Visitor sandboxes

Anyone can try Robis without an invite code, where the operator turns it on
(`SANDBOX_ENABLED`): one click, after the same age and terms question as
signing up, makes an account named Visitor with an address that receives
no mail (mail to `.invalid` is never sent), signed in to the demo
workspace. It and everything in it are removed after 24 hours.

| Threat | In the way today | Where |
| --- | --- | --- |
| A sandbox reaching people outside it | Every action that does is refused on the server, by contract, from one list: invitations either way, webhooks, automations, GitHub, push, public release notes and changelogs, calendar feeds, tokens, agents, passkeys, two-factor, exports, imports, new workspaces, the paid assistant and Sapha, and changes to the account itself (name, username, address, password, picture, deletion: "End it now" removes it instead) | `shared/contracts/src/sandbox.ts`, `tests/sandbox.test.ts` |
| Filling the database or the disk | 600 writes an hour per sandbox; a 25 MB storage limit | same, and `backend/database/src/files.ts` |
| Starting sandboxes in bulk | Three an hour per network, 40 an hour across everyone, and at most 200 alive at once, counted under a lock | `backend/api/src/routes/sandbox.ts` |
| A sandbox outliving its day | An expired one resolves to nobody; the API removes those past their time every 15 minutes, with their workspaces and files | same |

**Left open.** A sandbox can type anything into its own workspace for a
day; nobody outside it sees that unless they are shown the screen.

## Public model demos

The landing page lets anyone try two models without an account:
`POST /public/similar` (the duplicate finder over a fixed sample) and
`POST /public/plan` (the planner from a short description).

| Threat | In the way today | Where |
| --- | --- | --- |
| Reading a workspace through the demo | The duplicate search sends the ML service only the fixed public sample of made-up issues (`PUBLIC_SAMPLE_ISSUES`), never a workspace id; the service's `/sample/similar` reads no database, and a match is kept only if it is one of the sample's own issues under its own title. The planner is sent no people and no workspace | `backend/api/src/routes/public-demos.ts`, `robis-ml/robis_ml/sample.py` |
| Odd or oversized input | A body over 4 KB is refused before it is parsed. Strict bodies (an unknown field is refused): a title of one line up to 140 characters, a description of plain text up to 600, both trimmed, with no control or formatting characters (no reversed direction, no zero width space), no line or paragraph separators and no lone half of a surrogate pair; the service checks looser caps of its own again, as a backstop | `shared/contracts/src/http/public-demos.ts`, `backend/api/src/routes/public-demos.ts` |
| Keeping the ML service busy | 10 searches and 5 plans a minute per network, 300 and 60 a minute across everyone; at most 2 searches and 2 plans running at once on each API instance, any more turned away at once, so the signed-in composer and planner on the same service keep most of it; at least 2 seconds for a search and the plan timeout for a plan, then a 503 the page shows as "try the sandbox". A browser POST from another site is refused like any other; a script sending no `Origin` is not, and is held to the same counts | same |
| A visitor's words kept | Nothing they type is written to the database. The rate count, in production, holds the visitor's network address (an IPv4 address or an IPv6 /64) and the route's name, for the minute it counts and until the sweep removes it. The clients log a status, never a body; the service logs its route and status only, and neither the title nor the sample enters the sentence model's shared cache. The planner may use a few of the visitor's words to name the app in task titles, which come back to that visitor only, as text | `backend/api/src/suggestions.ts`, `robis-ml/robis_ml/sample.py` |
| Reaching another address through the demo | The ML service's address is the operator's (`ML_SERVICE_URL`); nothing a visitor sends is part of a URL | `backend/api/src/suggestions.ts`, `backend/api/src/planner.ts` |

**Left open.** The per-network count can be spread across many addresses,
and the overall count that bounds that can be used up by one actor holding
a few dozen of them: the demos then answer "try again in a minute" to
everyone until they stop. Nothing is exposed and the rest of Robis is not
affected, but the demos are out of reach meanwhile. A rate rule at
Cloudflare on `/api/public/*`, or a challenge token on these two routes,
would close it; neither is in place.

## The live copy

The copy at robis.me runs on one computer behind a Cloudflare tunnel; no
port is published on the machine. The edge proxy trusts the visitor's
address from Cloudflare only on the small private network it shares with
the tunnel, and sends plain HTTP to HTTPS before serving anything; sign-up
there is by invitation. Daily backups of the database and uploads are kept
on the same machine, in a folder only its user can open, fourteen at a
time. They hold everything the copy holds, password hashes and messages
included, and are lost with the machine unless `ROBIS_BACKUP_DIR` points
elsewhere. The setup is in [DEPLOY.md](DEPLOY.md).

---

## Contribution records

What one person did over a period, read from the audit trail and the
tables the workspace already keeps, and the per author counts compaction
keeps of document edits.

| Threat | In the way today | Where |
| --- | --- | --- |
| A record turned into surveillance or a league table | Each category is a separate count with the events behind it; nothing adds, weighs or ranks them, and below ten events only the list is given. Meetings say who said yes, never who went; time is as the person logged it; no hours online, keystrokes or after hours figures exist to read | `backend/api/src/contribution/record.ts`, `shared/contracts/src/contribution.ts` |
| A guest, an outsider or a stranger reading someone's record | `contribution:read_own` and `contribution:read_team` are members' and above; who may read whose is decided in `mayReadContribution` alone; a person not in the workspace, or a guest, is not found as a subject; every query keeps to the workspace | `backend/api/src/routes/contribution.ts`, `tests/contribution.test.ts` |
| A record showing what the reader may not see | Documents are filtered by what the reader may open (someone's draft is theirs); an ask in chat is named by where it is, never its words or its room | `backend/api/src/contribution/other-sources.ts` |
| A record edited after the fact to say something else | The file names the audit sequence range and chain head it was read from, in one repeatable read snapshot; verify walks that range with the trail's own link and hash checks and names the first event that changed or went missing. The file carries a SHA-256 digest of the record, which the check recomputes in the browser. Only finished, filed, reviews, decisions and meeting notes are audit events, and the file lists them under `audit.covers`; documents, time, meetings, answers, who was waiting (unblocked), titles and assignees come from tables that can change and are listed under `audit.notCovered`. The digest is not a signature: whoever edits a file can write a new one, so it catches a change made by mistake, not on purpose. The check proves nothing beyond that | `backend/database/src/audit.ts`, `backend/api/src/routes/contribution.ts`, `tests/contribution.test.ts` |
| A check used to make the database walk the whole trail | A range covers at most 50,000 events past its first and must end at or before the chain head (400 `range_too_large` or `bad_range`); numbers past the safe integer range are refused; the walk runs in one read only repeatable read transaction with a 5 second statement timeout (503 `check_timed_out`) | `shared/contracts/src/contribution.ts`, `backend/api/src/routes/contribution.ts` |
| A check telling a member more of the trail than they may read | For anyone without `audit:read`, a break carries only its sequence number and reason, never the event's id or the detail (which can name a signing key). The file and the check do carry sequence numbers and the chain head's hash, for everyone who may read the record: they are needed to check it, and say how many events the workspace has recorded, not what they were | `backend/api/src/routes/contribution.ts` |
| Edits credited to the wrong person | The gateway takes the author from the session it authenticated, never from the client; an agent's socket is credited to nobody; compaction counts in one transaction holding the document row, so two at once count each edit once. The gateway may update only `inserted` and `removed` of `document_author_counts`, never whose counts they are, the document or the day | `backend/realtime/src/gateway.ts`, `backend/database/src/documents.ts`, `backend/database/src/roles.ts`, `tests/document-authors.test.ts`, `tests/service-roles.test.ts` |
| Counts padded by the author | One stored update counts for at most 20,000 characters in and 20,000 out, however large it is; the page says these are counts of activity, not evidence of quality or effort | `backend/database/src/document-authors.ts` |
| A record made slow, or showing documents the reader may not open | The folded counts and the log not yet folded are read in one repeatable read transaction; the reader's visibility filter is applied before any log is replayed; at most 25 documents are replayed a request, four at a time, the most recently edited first, and the category says `partial` when more were left out | `backend/database/src/document-authors.ts`, `tests/document-authors.test.ts` |
| Reading records in bulk | Rate limited per person: 30 records, 6 files and 2 checks a minute; checks also 10 a minute per workspace | `backend/api/src/routes/contribution.ts` |
| An account copy naming workspaces you have left | Writing counts in the account copy give the workspace's name and the document's title only where you are still a member; otherwise the ids and the counts | `backend/api/src/account/export.ts`, `tests/account-export.test.ts` |

**Left open.** Any member can read any other member's record: that is the
design (the team's own record), but it is still a view of one person's
work, and whether it should be narrower is for review. "Finished" goes by
the issue's assignee now, not at the moment it was finished: the
`issue.status_changed` event records the move (from, to, fields) but not
the assignee. Since Rewind (R1) each change of assignee is kept beside its
event, but the record does not read that yet, so it keeps the current
assignee. A record's range covers events by everyone in the
period, so verifying it walks them all, up to the cap. Counts of characters
are counts of edits: pasting a page counts as much as writing it, up to the
cap per update.

## Course data left behind

Courses (course mode, its observer, instructors' course pages, Form teams
and course schedules) were removed from the app on 2026-12-31. Their
tables and columns are kept, with the rows made while they were offered,
and nothing in the app reads or writes them except as below.

| Threat | In the way today | Where |
| --- | --- | --- |
| A seat still flagged as an observer reading the team's work, or counted as one of the team | The team agreed only to an observer who saw counts, so the flag opens nothing and the seat counts as no member anywhere, exactly as for a stranger. Every query that asks who is in a workspace, or which workspaces someone is in, adds the one shared condition `memberNow` (`observer_since is null`): the workspace is not listed for them, every route and the live socket answer not found, and they are left out of member lists, profiles, mention and assignee checks, direct messages, Your day meetings and organization dates, the calendar feed, the weekly summary, nudges, worker reminders and webhooks, and every count of members. `notify` also drops any notice of the workspace for them, an invitation aside. Only an admin's own handling of the seat still finds it (remove, change role, hand on their work); inviting them again takes the seat over as a new one | `backend/database/src/queries.ts` (`memberNow`, `findMembership`), `backend/database/src/notify.ts`, `backend/auth/src/sessions.ts`, `backend/auth/src/personal-tokens.ts`, `backend/api/src/routes/invitations.ts`, `tests/former-observer.test.ts` |
| A course invitation still waiting letting someone in | It stands only on its sender's word, and whoever sent it from a course is not in the team, so accepting it lapses and records `member.invite_lapsed` | `backend/api/src/routes/invitations.ts` |
| Names and addresses on a roster, or old invitations, lingering | The hourly tidy still runs on what is left, on the same days as before: invitations after 30 days, rosters after 7, the record of sends after 8, and teams a course made that nobody joined | `backend/api/src/account/course-leftovers-sweep.ts`, `tests/course-leftovers-sweep.test.ts` |
| Someone's course rows outliving their account | Deleting an account deletes their answers to course mode and their place teaching any course; a course they owned passes to another instructor or, with nobody left, goes, with the teams it made that nobody ever joined. Leaving a workspace deletes their answer there | `backend/api/src/account/course-leftovers.ts`, `backend/api/src/issues/board-watches.ts` |

**Left open.**

- The course rows themselves (courses, their teams' links, consents) stay
  until the owner decides to drop the tables.
- The account copy no longer lists answers to course mode or an observer
  flag, though those rows may still exist.

## Rewind

A board as it was at a past moment, rebuilt from the audit trail (R1 to
R4). Issue events record the new values of enumerated fields (priority,
status, column, due day, estimate, cycle, milestone, release, parent,
type, position, delegate, labels), never a description or a comment.

| Threat | In the way today | Where |
| --- | --- | --- |
| Rewind showing a board the reader may not read now | Both routes take the board through `mayReadBoard` (`board-access.ts`) first: another workspace's board, a private board the reader is not on and an outsider are the same 404 as no board; guests read what they may read of boards today. Only the board's own issues and events are read; direct messages are never touched. Issues then in triage are left off every rewound board, a guest's included | `backend/api/src/routes/rewind.ts`, `tests/rewind-routes.test.ts` |
| Who was assigned what, kept for good in the chain | The person an issue is given to is not in the hashed payload: their id is kept beside the event in its personal fields, with them as the subject, so `audit:erase` blanks it and the chain still verifies; Rewind then shows "a former member". Taking an issue from everyone (null) names nobody and is written plainly. This is still who-was-assigned history kept as long as the trail is, personal data the owner chose to keep (decision 1 of the Rewind proposal) | `backend/api/src/issues/audit-values.ts`, `tests/rewind-values.test.ts` |
| A snapshot edited to show a board that never was | Snapshots are a cache, signed with the audit key over the board, day, the event they were built up to and its hash, and the payload; before one is used its signature is checked and that event must still carry the hash and hash to it. One that fails is passed over, the board replayed from the first event and its rebuild queued: a rebuild throws away and builds again only the days that fail, and is asked at most once an hour per board (counted in the shared rate store), the ask and its check holding one lock per board so readers at once queue one. One is only written once the stretch it was built from verifies; a board that did not change gets a signed marker instead, so the scan every six hours does not look at it again that day. Snapshots hold no one's id, only the sequence number of the event naming them | `backend/database/src/board-snapshots.ts`, `tests/rewind-snapshots.test.ts` |
| A rewound board passed off as verified when the trail was changed | Every answer names the stretch replayed (from the snapshot's event, or the first) and walks it with the trail's own link and hash checks; a column read from an issue's later move has that event's hash checked too. A change names the event and the badge reads could not verify. Where in the workspace's trail the stretch lies, how many events were walked, and a break in another board's event are told only to readers of the audit trail (`audit:read`); anyone else gets the verdict, the board's own event count, and a break named only when it is this board's event | `backend/api/src/reports/rewind.ts`, `tests/rewind-routes.test.ts` |
| Rewinds used to make the database walk the trail | 30 rewinds and 30 timelines a minute per person; replays read the board's events 2,000 at a time; one rewind checks at most the newest 20,000 events of the stretch, and past that says its check is partial (`verify.complete` false) | `backend/api/src/routes/rewind.ts`, `backend/database/src/board-rewind.ts` |

**Left open.** An edit made to an event before a trusted snapshot's own
event, after the snapshot was built, is not seen by a rewind that goes on
from that snapshot: as with the trail's checkpoints, the full check in
Security settings walks everything. The actor of every event is in the
hashed chain, as it always was; only the assignee is kept apart. Columns
of issues filed before values were recorded are read from their next move,
and stay unknown for an issue that never moved. A board with no snapshot
behind a long stretch (more than 20,000 events) has only the newest part of
that stretch checked by a rewind, and says so; the full check walks it all.

## Motions and votes

Motions moved, seconded and voted on in a meeting by holders of voting
seats (O4). The chair (the meeting's organiser, or an admin) opens debate,
calls the vote and closes it.

| Threat | In the way today | Where |
| --- | --- | --- |
| Someone without a vote voting, moving or seconding | `motion:take_part` is a member permission withheld from agents; on top of it the seat acting must be a voting seat held today by the caller, so a member without one, the holder of a non-voting seat, a guest and an observer are refused with 403, an agent too, and an outsider gets 404 like any other workspace route. Seconding from the mover's own seat is refused, in the API and by a check on the table, and so is seconding by the person who moved it from another seat they hold (409). Only someone the chair marked present votes (409 otherwise). A seat held by an agent (the API never gives one) neither votes nor counts toward quorum | `backend/api/src/motions/write.ts`, `backend/api/src/motions/vote.ts`, `shared/contracts/src/rbac.ts`, `tests/motions.test.ts` |
| A seat voting twice, or two votes racing | The motion is read `FOR SHARE` while a vote is cast and `FOR UPDATE` while the vote is closed or voided, so no vote lands after the count; each vote is a row with the primary key (motion, seat) inserted with `ON CONFLICT DO NOTHING`, and a second try is 409; totals are added to in the same statement (`yes = yes + 1`). A write that holds a motion and its amendment locks the motion first, so a withdrawal and an amendment's close never wait on each other in a circle; a motion is not withdrawn while an amendment of it is being voted on (409). Nothing happens at a meeting that was called off (409) | `backend/api/src/motions/vote.ts`, `backend/api/src/motions/store.ts`, `tests/motions.test.ts` |
| A vote called without enough people | The chair marks who is present; calling the vote counts the present holders of voting seats against the workspace's quorum rule (a majority by default, or a number or a share an admin sets) and refuses with 409 and the numbers when it falls short; a roll call or secret ballot is closed only while quorum still holds. A chair's totals for a voice vote or a show of hands may not add up to more than the voting seats present, and the result, its audit event (`countedBy: chair`) and the decision it becomes say the chair counted it | `backend/api/src/motions/store.ts`, `backend/api/src/motions/vote.ts`, `shared/contracts/src/motions.ts` |
| How someone voted in a secret ballot, read back | What is stored is the three totals (`motion_totals`) and, per seat, only that it voted (`motion_ballots`, which has no column for the choice, the person or a time). The `motion.vote_cast` audit event names the actor and the seat and carries no choice; the live event `motions.changed` carries no actor. The vote routes do not keep an idempotency fingerprint of the request. The totals are shown only once the vote is closed. A secret ballot with fewer than three ballots is not closed at all (409 `too_few_ballots`), since adopted or failed alone would tell one voter how the other chose; the chair voids it instead, which deletes its ballots and totals unread, records only how many seats had voted, and puts the motion back in debate. A roll call says before the vote buttons that everyone who can read the meeting will see each seat's vote | `backend/database/src/schema.ts`, `backend/api/src/motions/vote.ts`, `backend/api/src/motions/store.ts`, `tests/motions.test.ts` |
| The words of an adopted motion changed afterwards | An adopted amendment replaces the parent's words with a `motion.amended` event holding before and after, and the first words are kept beside them; an adopted main motion becomes a decided decision whose content hash is in the trail, like any other | `backend/api/src/motions/write.ts`, `backend/api/src/motions/adopt.ts` |
| A member with a stake in a motion voting on it anyway, or a declaration quietly taken back | A voting seat that declared an interest is refused a vote on that motion (409 `declared_interest`), and a seat that has voted may not declare afterwards (409 `already_voted`). The declaration is a row keyed (motion, seat), inserted with `ON CONFLICT DO NOTHING` (a second is 409 `already_declared`); there is no route to change or remove it. Declaring holds the motion `FOR UPDATE` while votes hold it `FOR SHARE`, so a declaration and a vote from one seat never both go in. A chair's count by voice or hands may not hold more votes than the voting seats present less those present that declared. The note is capped at 280 characters, by the contract and a check on the table; the `motion.interest_declared` audit event names the seat and whether a note was given, never the note | `backend/api/src/motions/interest.ts`, `backend/api/src/motions/vote.ts`, `tests/motion-interests.test.ts` |
| A proxy voting where the holder is here, voting twice, outvoting quorum, or reading instructions not theirs | Proxies are off until an owner or admin allows them (`workspace:update`, never an agent; 409 `proxies_off` for appointing and proxy votes while off, revoking still allowed). A holder appoints only for a voting seat they hold on the meeting’s day, and only another person holding a voting seat that day (never themselves, a guest, an agent or someone of another workspace: 400 `proxy_self`, `bad_proxy`), once per seat per meeting (primary key (meeting, seat), 409 `proxy_exists`), with the proxy’s membership row held `FOR SHARE` so a removal waits and then ends it. Changing or revoking holds the proxy row `FOR UPDATE` and is refused once the seat has voted on any of the meeting’s motions (409 `proxy_locked`); a proxy vote holds the row `FOR SHARE` and the motion `FOR SHARE`. A proxy vote is refused unless the caller holds that proxy and a voting seat today (403 `not_your_proxy`), the seat’s holder today is the one who appointed (409 `proxy_ended`), the holder is not present (409 `holder_present`), the seat declared no interest (409 `declared_interest`; the proxy’s own seat’s declaration does not apply) and the proxy is present; the vote is a row of that seat, so a seat still votes once. Quorum counts only people present; a chair’s count by voice or hands may hold the seats present plus those voting by proxy, less declared seats. Instructions are at most 500 characters without control characters (contract and a check on the table), returned only to the holder who appointed, the proxy and owners and admins (never an agent), and kept out of the minutes, the `meeting.proxy_*` audit events (which name the seat and the proxy), the live event and the workspace export; the account copy holds only the instructions you gave. Leaving, removal, being made a guest, losing the seat and account deletion end them. Twin keys on (`workspace_id`, meeting) and (`workspace_id`, seat) keep every row in its workspace. Robis records who voted for whom; whether a proxy vote stands is for the body’s own rules | `backend/api/src/motions/proxy.ts`, `backend/api/src/motions/proxy-read.ts`, `backend/api/src/motions/vote.ts`, `backend/database/migrations/0274_meeting_proxies.sql`, `tests/meeting-proxies.test.ts`, `tests/meeting-proxies-ends.test.ts` |
| Someone else’s register of interests changed, or read from outside | Each person adds, changes and removes only their own entries: another member, an admin or the owner gets 403, and an entry of another workspace is 404. Only members and above read the register, and only in organization mode (`reimbursement:file` with `requireSeats`); guests and agents get 403, a stranger 404. A person keeps at most 30 entries, counted with their membership row locked, and each description is 1 to 500 characters by the contract and a check on the table. The `interest.*` audit events carry the kind, never the words. The workspace export holds the whole register; a person’s account copy holds only their own entries and confirmation; deleting an account removes both | `backend/api/src/interests/write.ts`, `backend/api/src/routes/interest-register.ts`, `backend/api/src/account/export-org.ts`, `backend/database/migrations/0258_member_interests.sql`, `tests/interest-register.test.ts`, `tests/account-export.test.ts` |
| Another person reading my notes on a meeting paper | No route takes whose notes they are: a save and a read are always the caller’s own, so another member, an admin, the organiser or the owner sees only their own (or none) in the papers list, the pack and the answer to setting papers. Notes are in no workspace export, no audit event (not even that one was written) and no realtime event. Only someone who may read the meeting and open the paper’s document (`documentVisibleTo`, so a private board’s paper is refused to outsiders) writes one; agents get 403, a paper of another workspace or not on the meeting 404. A note is 4,000 characters at most, by the contract and a check on the table, and 30 saves a minute per person. The note row carries the workspace in its key to the paper (`meeting_paper_notes_paper_ws_fk`). Leaving or being removed deletes the person’s notes in the same transaction as the membership, and a save takes the membership row first, so a save at that moment is not left behind; deleting an account deletes them all. The person’s account copy holds their own notes. Operators with database access could still read them, as any stored text | `backend/api/src/meetings/paper-notes.ts`, `backend/api/src/routes/meeting-papers.ts`, `backend/api/src/account/export-paper-notes.ts`, `backend/database/migrations/0270_paper_notes.sql`, `tests/meeting-paper-notes.test.ts` |
| Someone else’s skills rating set, or the matrix read from outside | No route takes whose rating it is: a rating is always the caller’s own, so another member, an admin or the owner cannot set it, and an extra `userId` in the body is dropped by the contract. Only members and above read the matrix and rate, only in organization mode (`reimbursement:file` with `requireSeats`); the list of skills is kept by owners and admins (`seat:manage`); guests and agents get 403, a stranger 404, a skill of another workspace 404. A list holds at most 30 skills, one name once, counted and checked under a per-workspace advisory lock and a unique index on the lowered name; a level is 0 to 2 by the contract and a check on the table. The `skill.*` audit events carry the skill’s name, never a level. Leaving or being removed deletes that person’s ratings in the same transaction as the membership, and rating takes the membership row first, so a rating saved at that moment is not left behind. The workspace export holds the list and the ratings of members today; a person’s account copy holds only their own ratings; deleting an account removes them | `backend/api/src/skills/write.ts`, `backend/api/src/routes/skills-matrix.ts`, `backend/api/src/account/export-skills.ts`, `backend/database/migrations/0268_skills.sql`, `tests/skills-matrix.test.ts`, `tests/skills-matrix-export.test.ts` |
| A board committee written or read from outside, or pointed at another workspace | Only members and above read the register, only in organization mode (`reimbursement:file` with `requireSeats`); owners and admins add, change and remove committees and set their members (`seat:manage`), never an agent whatever its role; guests and agents get 403, a stranger 404, a committee of another workspace 404. A chair or member must be on the roster today (members and up, people only), or the write is refused (400 `bad_person`); terms of reference must be a published document of the workspace the writer may open (400 `bad_document`), and the list shows the link only to readers `documentVisibleTo` allows. The database holds a committee’s places and its document to its workspace with checked twin keys. At most 40 committees, one name once whatever its case, counted and checked under a per-workspace advisory lock and a unique index on the lowered name; at most 30 members a committee by the contract. Writes take the named people's membership rows `FOR SHARE` before the committee row, and leaving or removal takes the membership row `FOR UPDATE`, clears the chair, then deletes the places, in the same transaction as the membership, so nobody removed at that moment is left on a committee. The `committee.*` audit events carry the committee’s name only. The workspace export holds the committees and members on the roster today; the account copy lists only the caller’s own committees; deleting an account deletes their places and clears them as chair | `backend/api/src/committees/write.ts`, `backend/api/src/committees/store.ts`, `backend/api/src/routes/committees.ts`, `backend/database/migrations/0271_committees.sql`, `tests/committees.test.ts`, `tests/committees-export.test.ts` |
| A delegation of authority written or read from outside, or pointed at another workspace | Only members and above read the register, only in organization mode (`reimbursement:file` with `requireSeats`); owners and admins add, change and end delegations (`seat:manage`), never an agent whatever its role; guests and agents get 403, a stranger 404, a delegation of another workspace 404. A seat must be in use in the workspace, a person on its roster today (members and up, people only), and a decision in its record and readable by every member, or the write is refused (400); the database holds the seat and the decision to the delegation’s workspace with checked twin keys. At most 200 not yet ended a workspace, counted under a per-workspace advisory lock. An ended delegation cannot be changed (409). A delegation to someone who leaves stays as written and reads as held by nobody; deleting an account empties the person. The `delegation.*` audit events carry what is delegated, never the limit or source. Your day’s list reads only workspaces where the caller is an owner or admin today with organization mode on | `backend/api/src/delegations/write.ts`, `backend/api/src/delegations/store.ts`, `backend/api/src/routes/delegations.ts`, `backend/database/migrations/0269_delegations.sql`, `tests/delegations.test.ts`, `tests/delegations-day.test.ts`, `tests/delegations-export.test.ts` |
| A written resolution passed on a count that shifted, answered for a seat by someone else, or reopened | The voting seats are fixed in `resolution_seats` when it opens; a seat added, archived or handed on later does not change the count. An answer is accepted only from whoever holds that fixed seat today (`seatHolders`, members now; 403 otherwise), a member's `motion:take_part` (never a guest or an agent), with the resolution held `FOR UPDATE`, so answers, withdrawal and settling take turns and the outcome is read inside the same transaction. A declared seat is refused an answer (409 `declared_interest`), and a check on the table refuses a row both declared and answered. Once settled it is never open again (`not_open`); one past its closing time is settled as lapsed before any answer is looked at (409 `closed`). Passing makes a decided decision through the decision writes, its words hashed into the trail. Twin keys on (`workspace_id`, id) keep every row in its workspace; another workspace's resolution is 404, and where organization mode is off the routes are 404. 60 writes a minute per person | `backend/api/src/resolutions/write.ts`, `backend/api/src/resolutions/settle.ts`, `backend/api/src/routes/resolutions.ts`, `backend/database/migrations/0262_written_resolutions.sql`, `tests/resolutions.test.ts`, `tests/resolutions-closing.test.ts` |
| Motions used to flood a meeting | 200 motions per meeting, 2,000 characters each, and 60 motion actions a minute per person | `shared/contracts/src/motions.ts`, `backend/api/src/routes/motions.ts` |

**Left open.** A secret ballot is not anonymous to everyone. The totals
change as each ballot is counted, and each ballot's audit event carries a
time, so someone who can read the database, or watch the totals between
ballots, can match a seat to a choice. A ballot where every seat voted the
same way tells everyone how each seat voted once the result is out, as on
paper. The chair's totals for a voice vote or show of hands are trusted
as given, within the seats present. Roll call votes are kept by seat and
by person on purpose, and are in the trail. A personal access token with
the write scope acts as its owner, so it can move, second and vote for
them like any other request they make; an agent token cannot.

## Minutes

Minutes of a meeting (O5): drafted by the chair from the record, edited
and submitted, approved by a motion adopted at a later meeting. Submitted
and approved minutes are read only; the chair may take submitted minutes
back to draft, and approved minutes change only by a correcting motion.

| Threat | In the way today | Where |
| --- | --- | --- |
| Someone other than the chair drafting, submitting or taking back minutes | Reading needs `meeting:read`; drafting, submitting and taking back also need the caller to be the meeting's chair (its organiser, or an admin), never an agent, so a member who is not the chair, a guest, an observer and an agent token get 403, and an outsider gets 404 like any other workspace route. Approving and correcting are motions, so only holders of voting seats move them and only an adopted vote settles them | `backend/api/src/minutes/write.ts`, `backend/api/src/routes/minutes.ts`, `tests/minutes.test.ts` |
| A secret ballot's choices, or a small vote's breakdown, written into the draft | The draft is built from the same motions board the meeting shows: a secret ballot has no per seat choice to read, totals of fewer than three votes are not given except for a roll call, and a roll call's votes only once it is settled; minutes are not drafted while a vote is under way (409 `motion_voting`) | `backend/api/src/minutes/record.ts`, `shared/contracts/src/minutes.ts`, `tests/minutes.test.ts` |
| Voters approving text they never saw | Submitting hashes the text as stored and freezes the document, so the approving motion, whose words Robis writes (a mover's own words are refused, 400 `motion_text_generated`), names the start of that hash, and on adoption the stored text must still hash to it (409 `minutes_changed` otherwise). A correcting motion's whole text and its hash are in the motions board for everyone who reads the meeting, with a line by line view against the minutes now, and on adoption the text must still hash to what was moved. The later-meeting rule is checked again on adoption | `backend/api/src/minutes/write.ts`, `backend/api/src/motions/write.ts`, `backend/api/src/motions/store.ts`, `tests/minutes.test.ts` |
| Submitted or approved minutes edited afterwards through the app | Triggers (migrations 0237 and 0239) refuse, whoever the database role: a stored edit to their document (SQLSTATE `RM002` submitted, `RM001` approved); an update or delete of its update log or a change to its snapshot or title, except by compaction (the transaction-local `robis.compacting`, which keeps the words) or a cascade the database makes itself; and an update or delete of approved minutes or of any kept version, except by the motion settling them (the transaction-local `robis.minutes_settling`, set to their id) or a cascade. Their meeting and document cannot be deleted from under them (foreign keys checked at the end of the statement, so a workspace's deletion still takes all three). The API asks first and answers 409 `minutes_submitted` or `minutes_approved` to rename, move, delete and restore from history, and maps a trigger refusal from any other path to the same 409; the gateway marks the room read only on open, on the `minutes.changed` event and on a trigger refusal, drops edits, reloads its copy and tells editors. Reading, keeping a version and making a template from them change nothing and stay allowed | `backend/database/src/minutes-lock.ts`, `backend/api/src/minutes/store.ts`, `backend/api/src/routes/documents.ts`, `backend/api/src/routes/document-versions.ts`, `backend/realtime/src/documents.ts`, `tests/minutes.test.ts`, `tests/minutes-live.test.ts` |
| Two writers waiting on each other | The minutes row is locked before the document's row on every path (settling, submitting, the routes that ask first, a restore), and compaction never locks the minutes row; a deadlock that still happens is answered 409 `try_again` with nothing changed | `backend/api/src/minutes/write.ts`, `backend/api/src/app.ts` |
| History rewritten by a correction | A correcting motion carries the whole corrected text; once adopted it is written in one transaction as the next version (the document's row held, the words read back and compared), signed again, and the versions before it stay in `minutes_versions` as they were approved | `backend/api/src/minutes/write.ts`, `tests/minutes.test.ts` |
| Changed text passed off as approved | Each approved version stores a SHA-256 of its exact text and an Ed25519 signature, with the proof key, over a statement of the minutes id, version, hash and approval time. The Minutes panel checks on every read that the document, the version row and the hash agree and that the signature holds, and says changed, signature does not hold, or signed by a key this server does not know (or retired before them) otherwise | `backend/api/src/minutes/sign.ts`, `backend/api/src/minutes/store.ts`, `tests/minutes.test.ts` |

**Left open.** The lock is a rule the app and its database keep, not a
seal: the database's owner can disable the triggers or edit the tables,
and any code that connects as the app's roles can set the two
transaction-local settings, so the check on read is what notices, by the
hash and the signature (unless the signing key is taken too). Compaction
is trusted to keep the words; the trigger does not read them. With no
proof key configured the minutes are hashed but unsigned, and the panel
says so. Edits typed into the live gateway but not yet stored when the
chair submits are refused and dropped. Minutes submitted before migration
0239 go back to draft, and an approval moved before it cannot be adopted
(its hash matches nothing): it is withdrawn or its vote voided. A motion
deleted later leaves its approval standing, with the motion no longer
named. Minutes are readable by everyone who can read the meeting, guests
included.

## Usage counts

Which features a workspace uses, counted per day only while its owner
has Share feature usage counts on (X5), and kept in the server's own
database. There is no analytics service and nothing is sent anywhere.

| Threat | In the way today | Where |
| --- | --- | --- |
| A workspace counted without its owner choosing it | `workspaces.usage_counts_opt_in` is false for every workspace, existing and new. A count is one `INSERT ... SELECT` that finds the workspace only while the switch is on, so a workspace that has not opted in gets no row and no log line; a route's count reads the switch first and stops there. Only `usage:configure`, an owner's permission, turns it or reads the counts: admins, members, guests and agents are refused (403), a stranger gets 404 | `backend/database/src/usage-counting.ts`, `backend/api/src/routes/usage-counts.ts`, `tests/usage-counts.test.ts` |
| Content or a person carried in a count | A row is four columns: workspace, day, feature and count. The feature must be one of a fixed list of twenty (a check on the table), so no title or words can be stored in its place; there is no user id, network address or request detail. The counts come from audit event types and two routes, never from a payload | `backend/database/src/schema.ts`, `shared/contracts/src/usage-counts.ts` |
| A small number pointing at one team or one person | The owner's view adds up 30 days per feature; the operator's report adds every opted in workspace together, with how many workspaces used each feature. Every figure below ten, totals and workspace counts alike, is held back in the SQL itself and shown as fewer than 10. The report has no per-workspace breakdown and is a script run on the server (`bun run usage:report`), not a route | `backend/database/src/usage-counts.ts`, `scripts/usage/report.ts` |
| Counts left behind after an owner turns it off | Off deletes the workspace's rows after its own audit event, so while holding the workspace's audit chain lock; every count holds the same lock (an audited change already does, a route's count takes it), so a count racing the switch either lands before the delete or finds the switch off | `backend/database/src/usage-counts.ts` |
| Counts kept for good | The worker's hourly cleanup deletes counts older than 13 months, reading only the day; deleting the workspace deletes its counts with it | `backend/worker/src/handlers.ts`, `backend/database/src/roles.ts` |

**Left open.** Whoever can read the database can read the table, one
workspace at a time: the ten rule binds what Robis shows, not a database
administrator. Two reports, before and after one workspace starts
sharing, can be subtracted once ten or more share; an owner can likewise
watch a 30 day total cross ten. A count says that something happened on
a day, so in a very small team a count of one, were it ever shown, could
point at a person; that is why nothing below ten is. Whether these counts
need more than the owner's choice, such as telling members, is for
review.

## Yearbook

A static archive of a workspace at the end of a term or course (X4):
boards as they ended, decisions with their dissent, approved minutes,
listed proof of work pages and contribution records as counts, as plain
HTML pages, with `manifest.json` listing every file's SHA-256 and
`signature.json` holding an Ed25519 signature over the manifest's exact
bytes with the proof key, its key id and public key. `verify.html` checks
the folder in the browser it is opened in, with no network. Built by the
workspace export job and downloaded through the same once-only link.

| Threat | In the way today | Where |
| --- | --- | --- |
| Someone other than an admin making or downloading one | The same routes, permission (`workspace:export`), rate limit, one-at-a-time lock, once-only five-minute link that needs an admin's session, purge after a week or after the download, and audit events as a workspace export; a member gets 403, a stranger 404. Refused in visitor sandboxes | `backend/api/src/routes/exports.ts`, `backend/api/src/exports/job.ts`, `shared/contracts/src/sandbox.ts`, `tests/yearbook.test.ts` |
| Words that were never the admin's to take: direct messages, chat, private boards | The reader never touches direct message or chat tables. Boards, issues, decisions and minutes kept in a document are left out when they sit on a private board the admin who asked is not on, by `hiddenBoardIds`, as the export does. Every read is held to the workspace. A test writes a canary into a direct message and a private board, and finds neither in any file | `backend/api/src/yearbook/read.ts`, `tests/yearbook.test.ts` |
| Personal data beyond what is needed | People are named by name alone: no email address, username or id. Contribution records are counts with the ten rule, read as the admin may read them. Proof of work pages are included only when their maker let search engines list them, since an unlisted page's signed text holds its address | `backend/api/src/yearbook/read.ts`, `backend/api/src/yearbook/pages.ts` |
| A page that runs someone's words as code, or reaches out when opened | Every word is escaped; no page loads a script, style, font or image from anywhere, and each carries a Content Security Policy in a meta tag (`default-src 'none'`, the one inline style and verify.html's one script allowed by hash, everything else's scripts `'none'`); verify.html sets its results as text, never as HTML | `backend/api/src/yearbook/html.ts`, `backend/api/src/yearbook/verify-page.ts`, `tests/yearbook-check.test.ts` |
| A file edited, added or removed after it was made | `verify.html` hashes every file the reader hands it and compares with the manifest; a changed, missing or unlisted file fails, and an edited manifest breaks the signature. The page runs the very functions the tests run (written into its script from `verify.ts`), and the key id is worked out again from the public key | `backend/api/src/yearbook/verify.ts`, `tests/yearbook-check.test.ts`, `tests/yearbook.test.ts` |
| A browser without Ed25519 in WebCrypto | The hashes are still checked and the page says plainly that the signature was not, and how to check it by hand (README.txt, with OpenSSL) | `backend/api/src/yearbook/verify-page.ts`, `backend/api/src/yearbook/assemble.ts` |

**Left open.** A yearbook carries its own public key, so the check shows
its files are as they were signed, not who signed them: someone who
rewrites it can sign it again with a key of their own, and verify.html,
which they can also rewrite, will pass it. Only comparing the key id
with the site's list at `/.well-known/robis-proof-keys.json` shows the
key is the site's; the page and README say so. With no proof key
configured a yearbook is made unsigned and checks as files only. Once
downloaded, a copy is outside Robis: deleting the workspace, an account
or a decision does not reach it, and the people in it cannot have their
names taken out of a copy someone already holds. The pages are in
English only. A yearbook is built in memory in the API, as an export is,
and refused past 64 MB.

## Public record

An organization's adopted motions, approved minutes and decided
decisions on one page anyone with its address reads, each with Verify
(O6), and the notices of upcoming meetings their organisers chose to
publish there. Off for every workspace until an owner turns it on.

| Threat | In the way today | Where |
| --- | --- | --- |
| A workspace's record made public without its owner choosing it | `workspaces.public_record_token` is null for every workspace, existing and new, and the page is found only by that token. Only `record:publish`, an owner's permission, reads the address or turns it on or off, and turning it on also needs a person (not an agent) with a confirmed email address: admins, members, guests and agents get 403, a stranger 404. On and off are audited (`workspace.public_record_on`, `workspace.public_record_off`). Before turning it on, the owner sees how many adopted motions, approved minutes, decided decisions and upcoming meeting notices would be public at once (the page's own reads, so the counts match it), is told that minutes are shown word for word with people's display names, and must confirm | `backend/api/src/routes/public-record.ts`, `backend/api/src/may-publish.ts`, `shared/contracts/src/rbac.ts`, `frontend/features/workspace/public-record-policy.tsx`, `tests/public-record.test.ts` |
| The page still served after it is turned off | Off sets the token to null in the same transaction as its audit event; the page and every check under it look the workspace up by token on each request, so the old address answers 404 at once. The web page is rendered on every request with `no-store`, and on again gives a new token, so an old address never comes back | `backend/api/src/routes/public-record.ts`, `frontend/app/record/[token]/page.tsx`, `frontend/next.config.ts`, `tests/public-record.test.ts` |
| An address that has leaked, moved only by taking the page down | While it is on, the owner can give it a new address (`POST .../public-record/renew`): the same `record:publish` permission and the same check that a person (not an agent) with a confirmed email address asks, within the switch's hourly limit of 20 per owner. It replaces the token in one transaction with its audit event (`workspace.public_record_rotated`, whose payload holds neither address), so the old address and every check under it answer 404 at once; while off it is a 409 and changes nothing. The settings confirm first, saying the old address and its Verify links stop working. Left open: anyone who copied the page before the move keeps their copy | `backend/api/src/routes/public-record.ts`, `backend/api/src/may-publish.ts`, `frontend/features/workspace/public-record-policy.tsx`, `tests/public-record.test.ts` |
| A direct message, chat, a document or a private board's words reaching the page | The page reads only four tables' named columns: adopted main motions with their meeting's title and date and seat names, the standing version of approved minutes from `minutes_versions`, and decided decisions with their options and owning seat, where the decision is on no board or on a board that is not private (`decisionOpenToAll`: the same `boardVisibleTo` check every member read uses, asked as someone on no private board, so a private board's decisions stay off even after the board is deleted). Minutes are drafted with the same rule, so a deleted private board's decision title never enters minutes that may later be published word for word. Of meetings it reads the title and date of those its motions and minutes come from, and the notices published (below). It never reads documents, rooms, direct messages, comments or email addresses. A canary test writes a unique word into a direct message, a room, a private board's decision and document, draft minutes, a failed and a withdrawn motion and a proposed decision, and finds none of them in the page or any check | `backend/api/src/public-record/read.ts`, `backend/api/src/minutes/record.ts`, `backend/api/src/decisions/store.ts`, `tests/public-record.test.ts` |
| A meeting published without its organiser choosing it, or by someone who may not speak for it | Every meeting's `notice_published_at` is null until someone publishes it. `PUT .../meetings/:id/notice` needs the right to manage that meeting (its organiser with `meeting:manage_own`, or `meeting:manage_any`, an admin's): another member or a guest gets 403, a stranger or another workspace's meeting 404. Publishing also needs a person (not an agent) with a confirmed email address (`assertMayPublish`), the record on (409 `public_record_off` while off) and the meeting not cancelled (409 `meeting_canceled`), checked in one transaction with the meeting row locked; taking it down needs only the right to manage it, at any time. Each change is audited (`meeting.notice_published`, `meeting.notice_withdrawn`), limited to 60 an hour per person; already as asked changes nothing and records nothing. Turning the record off clears every meeting's `notice_published_at` in the same transaction as the switch and its audit event (`workspace.public_record_off`, whose payload counts them as `noticesWithdrawn`), so turning it on again publishes no notice until an organiser chooses again; a new address keeps them up, since the record stays on | `backend/api/src/routes/meeting-notice.ts`, `backend/api/src/routes/meetings.ts`, `backend/api/src/may-publish.ts`, `tests/meeting-notices.test.ts` |
| A meeting's join link, attendees or notes reaching the page | A notice is read from named columns only: title, start, length, zone, agenda and `join_url is not null` worked out in the database, so the link itself is never read for the page, which says only "Online". Never read: the organiser, attendees and their answers, notes, or any meeting not published. A canary test puts a unique word in an unpublished meeting's agenda, a published meeting's notes and its join link, and an invitee's name, and finds none of them on the page. The agenda is shown as text with its line breaks (`white-space: pre-wrap`), never as markup, and is at most 5,000 characters (`MEETING_AGENDA_MAX_LENGTH`) | `backend/api/src/public-record/notices.ts`, `frontend/features/public-record/notice-item.tsx`, `shared/contracts/src/schemas.ts`, `tests/meeting-notices.test.ts` |
| A published notice's words changed without a fresh decision to publish them | The meeting update route locks the row, and when a published meeting's title or agenda changes it clears `notice_published_at` in the same transaction as the edit, audited as `meeting.notice_withdrawn` with `reason: 'edited'`; the card then shows it unpublished, and the organiser publishes the new words again by choice. A new time or length alone keeps it up (the people it was for need the new time), and saving the same words changes nothing. Left open: a join link added or removed changes only whether the page says Online, and keeps it up | `backend/api/src/meetings/notice.ts`, `backend/api/src/routes/meetings.ts`, `tests/meeting-notices.test.ts` |
| A notice left up after its meeting | Worked out on every read: a notice shows until its meeting (a weekly one's next occurrence) ends; a cancelled one shows as cancelled until it would have started, then drops. Taking it down, editing its title or agenda, or turning the record off removes it at once | `backend/api/src/public-record/notices.ts`, `tests/meeting-notices.test.ts` |
| A secret ballot or a small vote exposed | A motion shows its totals only where the members' view does (`showsBreakdown`: a roll call, or three votes or more) and a roll call's votes by seat; a secret ballot keeps no choices to show. Motions name the seats that moved and seconded them, never the people | `backend/api/src/public-record/read.ts`, `shared/contracts/src/motions.ts`, `tests/public-record.test.ts` |
| A visitor told an item is genuine when it was changed | Verify runs the same checks the members' pages run, again on each request: minutes' document, standing version and hash must agree and the signature must hold; a decision's words are hashed again and compared with the hash its `decision.decided` audit event holds, and that event with its own hash. Approved minutes also carry the signed statement, the signature and the key id, so anyone can check them with the key list alone | `backend/api/src/minutes/store.ts`, `backend/api/src/decisions/verify.ts`, `tests/public-record.test.ts` |
| One workspace's address used to check or read another's items | Every query and check is held to the workspace the token found; an id that is not on that workspace's page, or a kind that is not minutes or a decision, is 404 | `backend/api/src/routes/public-record.ts`, `tests/public-record.test.ts` |
| The address guessed, or the page scraped | The token is 256 random bits; each route is limited per network before it reads anything (120 reads, 30 checks a minute), and reads of a live page are counted in a bucket of their own under a hash of the address. A miss (an address that is no live page) is also counted in a bucket per network, 30 a minute, so one client guessing addresses spends only its own budget and never blocks another network's readers, nor its own reads of a live page. Answers carry `no-store`, `no-referrer` and `noindex`; the web page passes the reader's network on, so the limit is per reader. The request log keeps `/public/record/[token]` and the rest of the path, never the token, and the web server logs no address | `backend/api/src/routes/public-record.ts`, `backend/api/src/plugins/tracing.ts`, `frontend/lib/server-api.ts`, `tests/public-record-rules.test.ts`, `tests/public-record.test.ts` |

**Left open.** Approved minutes are shown word for word, because their
signature covers that text: whatever they record is public with them,
the display names of the people marked present and of seat holders,
and failed or withdrawn motions included. The settings say so before
the switch is turned on, but nothing redacts them. Motion texts,
decision titles, statements and reasons are whatever people wrote; a
person's name or private matter written there is published with them,
as is anything written in a published meeting's title or agenda.
A decision that was later superseded or reversed says so, which shows
that a later decision exists even when that one is on a private board.
The page lists at most 100 of each kind. Once a page has been read, a
copy may outlive turning it off.

## Reimbursements

A member asks to be paid back for something bought for the group, with
its receipts; the request goes through the workspace's approving seats
in order, each step decided by whoever holds that seat today, and the
paying seat records it paid (organization mode only). No money moves
through Robis.

| Threat | In the way today | Where |
| --- | --- | --- |
| Someone approving their own request, or one person approving it twice | `stepDecider` refuses the requester at every step, and anyone who approved an earlier step of the same round, the seat's holder included. Where the holder may not (or nobody holds the seat), only an owner or admin who did neither decides that step; the same rule decides who records it paid, so a treasurer never pays themselves. Each decision runs with the request row locked | `shared/contracts/src/reimbursements.ts`, `backend/api/src/reimbursements/access.ts`, `backend/api/src/reimbursements/write.ts`, `tests/reimbursements.test.ts`, `tests/reimbursement-model.test.ts` |
| Approving for a seat you no longer hold | The holder is read on every request from `seat_terms` for today (`seatHolders`), never stored on the request; a term that ended, or a holder no longer a member above guest, holds nothing. A former holder who never decided a step can no longer even read the request (404); the new holder decides from their first day | `backend/database/src/seats.ts`, `backend/api/src/reimbursements/access.ts`, `tests/reimbursements.test.ts` |
| Receipt files: a script, a tracker or a hidden location in a file | Uploaded through the same path as issue attachments (`storedAs`): the size limit before the body is read, the workspace's storage limit, images re-encoded and PDFs rewritten without metadata, scripts, actions and embedded files; anything that is not an image or a PDF is refused. A receipt is added or taken off with the request row locked and its state checked again, so it never changes a request already submitted; a file stored for a refused upload is deleted. Served from a route that checks who may read the request on every request, with `nosniff`, a sandboxing Content Security Policy and `no-store` caching; the storage key never leaves the server. Removed and deleted files are queued for purge with their rows | `backend/api/src/routes/reimbursement-receipts.ts`, `backend/api/src/media/stored-file.ts`, `backend/database/src/files.ts`, `tests/reimbursements.test.ts` |
| A formula in the treasurer's CSV | Every cell starting with `=`, `+`, `-`, `@`, a tab or a return is written with a leading apostrophe, and quoted where it holds a comma, a quote or a line break; amounts are plain numbers Robis writes itself | `shared/contracts/src/csv.ts`, `shared/contracts/src/reimbursements.ts`, `tests/reimbursement-model.test.ts`, `tests/reimbursements.test.ts` |
| An amount changed after it was approved, or a tampered amount | Amounts are whole cents within a fixed range in one of a short list of currencies, checked by the contract and by the database. A request changes only as a draft or once sent back, and submitting again starts the chain from the first seat, so every approval in the standing round was given on the amount it holds. An approval names the amount and currency the approver saw and is refused (409) if they differ. Each step's decision and the amount are audit events | `shared/contracts/src/http/reimbursements.ts`, `backend/database/src/schema.ts`, `backend/api/src/reimbursements/write.ts`, `tests/reimbursements.test.ts` |
| Who can read a request | Its requester; once submitted, whoever decided a step of it, whoever holds a seat in its chain today, and owners and admins; a draft its requester alone. Everyone else, a stranger or another workspace gets the same 404. Guests and agents take no part (`reimbursement:file` is a member's and withheld from agents). Every query is held to the workspace. Its audit events are kept out of the activity feed every member reads, and it is not on the public record or in the yearbook, and no webhook carries it | `backend/api/src/reimbursements/access.ts`, `backend/api/src/routes/workspaces.ts`, `shared/contracts/src/rbac.ts`, `tests/reimbursements.test.ts` |

**Left open.** Receipts often hold personal data (names, addresses, the
last digits of a card) and are kept with the request for the group's
accounts; nothing redacts them. Whoever may read a request may download
its receipts and the CSV, and a copy outside Robis is beyond its reach.
Admins and owners read every submitted request, and the workspace export
an admin downloads holds them all with their receipts; drafts stay out of
it. An account's own data download does not include reimbursement
requests yet. A notice names the request's purpose, as an issue's names its
title, and goes by email where the reader has that on; only human
members who may file requests are told, and the notices go with a
request deleted with its requester's account. Approved and paid
requests outlive that account with their purpose and receipts, for the
group's accounts, though the purpose is erased from the audit trail. Robis records
that a request was paid; it does not check that the money moved.

## Dues record

For each dues period, a mark per member of paid or waived, with who
marked it, when and a short note (organization mode only). No money
moves through Robis.

| Threat | In the way today | Where |
| --- | --- | --- |
| A member reading who else has paid, or marking themselves paid | Only owners and admins and whoever holds the paying seat today (`seatHolders`, read on every request) read a roster or mark anyone; every other member gets their own line from the list and a 403 for the rest. Guests and agents take no part (`reimbursement:file`), a stranger or another workspace gets a 404, and every query is held to the workspace, with a workspace-bound key from a mark to its period. A former holder stops keeping the record the day their term ends. Its audit events are kept out of the activity feed; the member is in the event's personal fields, erased with their account, and the keeper's note is never in the trail | `backend/api/src/dues/store.ts`, `backend/api/src/routes/dues.ts`, `backend/api/src/routes/workspaces.ts`, `backend/database/migrations/0248_dues.sql`, `tests/dues.test.ts` |
| Changing an old period's record | An archived period is read only (409 on every change), and a workspace keeps at most 20 periods in use. Every period change and every mark, change or undo is an audit event | `backend/api/src/dues/write.ts`, `tests/dues.test.ts` |

**Left open.** Whether someone paid is personal data. A member's marks
are deleted when they leave the workspace or are removed from it
(`forgetDuesMarks`, beside the other things a leaver takes), and with
their account; a keeper can undo a mark on someone made a guest since.
The workspace export an admin downloads holds every mark with its note,
and each member's account copy holds their own. A
keeper's note is free text and nothing stops personal detail in it
beyond its 200 characters. Robis records that someone paid; it does not
check that the money moved.

## Attendance record

Across a range of days, how many meetings with attendance taken each
member was marked present at (organization mode only). Read only: it
adds up the presence the chair already marks on a meeting's motions,
and stores nothing new.

| Threat | In the way today | Where |
| --- | --- | --- |
| A member reading how often everyone else came | Only owners and admins (`seat:manage`, never an agent) get everyone's count; every other member gets `people: []` and their own count alone. Guests and agents take no part (`reimbursement:file`), a stranger gets a 404, so does a workspace with organization mode off, and every query is held to the workspace, the presence rows included. The range is checked (both days, from no later than to, at most 400 days) and the meetings and people listed are capped | `backend/api/src/attendance/store.ts`, `backend/api/src/routes/attendance.ts`, `shared/contracts/src/http/attendance.ts`, `tests/attendance.test.ts` |

**Left open.** How often someone came to meetings is personal data, and
a keeper can download it as CSV, made in their browser from what is on
screen. Who was present at each meeting is already shown by name to
everyone who reads that meeting's motions; this page only counts it.
Someone who leaves the workspace is no longer listed, but the presence
rows that name them stay with each meeting until their account is
deleted.

## Service hours record

Each member logs their own volunteer hours (a day, how long in quarter
hours, what they did and a note), and an owner or admin approves or
declines each; an owner's or admin's own hours are approved on entry
(organization mode only).

| Threat | In the way today | Where |
| --- | --- | --- |
| A member reading someone else's hours, or approving their own | Only owners and admins (`seat:manage`, never an agent) read everyone's hours, the waiting queue and the decisions; every other member gets empty lists and their own entries alone, and a 403 on approve, decline and undo. Nobody decides on their own entry (403), and a member withdraws only their own while it waits (someone else's is a 404). Guests and agents take no part (`reimbursement:file`), a stranger gets a 404, so does a workspace with organization mode off, and every query is held to the workspace, so another workspace's entry is a 404 | `backend/api/src/service-hours/store.ts`, `backend/api/src/service-hours/write.ts`, `backend/api/src/routes/service-hours.ts`, `tests/service-hours.test.ts` |
| One member burying everyone else's waiting hours, or a log racing a removal | A member keeps at most 50 entries waiting at once (409 `too_many_waiting`), counted under a lock on their membership row, so the owners' and admins' queue cannot be flooded past its read limit. Logging takes that row shared and `forgetServiceHours` takes it for update before deleting a leaver's hours, so an entry logged as someone is removed either goes with their other hours or finds them gone (404) | `backend/api/src/service-hours/write.ts`, `tests/service-hours.test.ts` |
| Inflating hours or rewriting a decision | Hours are whole quarters from one to 96 and a day no later than tomorrow in UTC, checked by the contract and by database checks; a decided entry changes only through Undo, and a member cannot withdraw it. Each approval (an owner's or admin's own on entry included), decline, undo and withdrawal of approved hours is an audit event with the day and hours only, the member in its personal fields; what was done, the note and a decline's reason stay out of the trail, and the events are kept out of the activity feed. Writes are rate limited (120 a minute) | `backend/api/src/service-hours/write.ts`, `backend/database/migrations/0251_service_hours.sql`, `backend/api/src/routes/workspaces.ts`, `tests/service-hours.test.ts` |
| Someone other than a keeper setting the service hours goal, or one club's goal reaching another | Only owners and admins (`seat:manage`, never an agent) set or clear it (`PUT .../service-hours-goal`); a member or guest gets a 403, a stranger and a workspace with organization mode off a 404. It is a whole number of hours from 1 to 500, checked by the contract and a database check, kept one row a workspace and read by workspace id alone. Each change is one `workspace.service_hours_goal_set` audit event with the hours only, and a repeat of the same value writes none. The welcome brief tells it only to members (not a guest or a course's observer). Writes share the service hours rate limit | `backend/api/src/service-hours/goal.ts`, `backend/api/src/routes/service-hours.ts`, `backend/database/migrations/0252_service_hours_goals.sql`, `tests/service-hours-goal.test.ts` |

**Left open.** What someone did with their time is personal data, and
the note and a decline's reason are free text, held only by their
lengths. A member's entries are deleted when they leave the workspace or
are removed from it (`forgetServiceHours`), and with their account. The
workspace export an admin downloads holds every entry, and each member's
account copy holds their own. An owner's or admin's own hours count
without anyone else looking at them; the record shows them as logged by
a keeper. The realtime event that refreshes open pages names no one, but
a member could still notice that something changed. Reading the record
is limited to 120 times a minute for one person, and each write to 120.
Robis records the hours given; it does not check that the service
happened.

## Volunteer sign-up sheets

An owner or admin posts a sheet for an event on a day, with shifts; each
member claims a place on a shift, or a place in line on a full shift's
waitlist, while the sheet is open and its day has not passed. After the
day an owner or admin marks who showed up, and their hours go to the
service hours record as approved (organization mode only).

| Threat | In the way today | Where |
| --- | --- | --- |
| A member running a sheet, crediting hours, or reading the waitlists | Only owners and admins (`seat:manage`, never an agent) make, change, close, reopen and delete sheets and credit hours; anyone else gets a 403. Every member sees who has a place on each shift (names, as on a paper sheet) and their own place in line; the waitlist itself, and which sign-ups were credited, are listed only to owners and admins. Guests and agents take no part (`reimbursement:file`), a stranger and a workspace with organization mode off get a 404, and every query is held to the workspace, so another workspace's sheet or shift, or a shift of another sheet, is a 404. The keys between sheets, shifts, sign-ups and the service hours entry a credit made carry the workspace (`*_ws_fk`), so the database refuses a row that points across workspaces | `backend/api/src/signup-sheets/store.ts`, `backend/api/src/routes/signup-sheets.ts`, `backend/database/migrations/0253_signup_sheets.sql`, `tests/signup-sheets.test.ts` |
| Over-filling a shift, or jumping the waitlist | Signing up and leaving lock the sheet's row and then the shift's row for update before its places are counted, so sign-ups at once fill a shift to its places and the rest wait in the order they wrote (`signed_up_at`, from the clock at the moment of writing). A place left goes to the first in line in the same transaction. Places never drop below those taken (409 `spots_below_taken`), a shift someone signed up for is not removed (409), and a sheet with sign-ups is not deleted (409 `has_signups`): it is closed instead. One person signs up once a shift (a unique key), never for two shifts whose times overlap on a sheet (409 `overlap`), and an edit cannot move two shifts one person holds into overlapping times (409 `overlap_held`), and not at all once the sheet is closed or its day has passed (409) | `backend/api/src/signup-sheets/places.ts`, `backend/api/src/signup-sheets/sheets.ts`, `tests/signup-sheets.test.ts` |
| Crediting hours twice, to the waitlist, or to someone who left | A credit names sign-ups; only those with a place and not yet credited count, each once: the moment and the service hours entry made are stored on the sign-up, so a repeat credits nothing. Hours are credited only once the sheet's day has come (409 `not_yet`), at the shift's hours in whole quarters, as approved entries decided by the owner or admin who credited them; an owner's or admin's own sign-up is credited as their own logged hours are, and shows as logged by a keeper. The credit holds each named member's place in the workspace before the sheet, as a removal takes it, so hours credited to someone being removed go with their other hours or are not made. Each credit is a `service_hours.approved` audit event with the day and the hours only, the member in its personal fields | `backend/api/src/signup-sheets/credit.ts`, `tests/signup-sheets.test.ts` |
| A leaver's place blocking a shift | `forgetSignups` deletes a leaver's sign-ups when they leave or are removed, under a lock on their membership row and then each sheet and shift in id order, and the first in line on each shift they had a place on moves up and is told | `backend/api/src/signup-sheets/places.ts`, `backend/api/src/routes/members.ts`, `tests/signup-sheets.test.ts` |
| A place held by someone who may no longer sign up, or a credited place freed for a second credit | A member made a guest gives up their places in the same change of role (`writeRoleChange` calls `forgetSignups`), so the waitlist moves up and nobody waits behind a place its holder cannot leave. A place whose hours are credited cannot be left (409 `credited`); hours credited and then withdrawn may be credited again, once | `backend/api/src/workspaces/role-change.ts`, `backend/api/src/signup-sheets/places.ts`, `backend/api/src/signup-sheets/credit.ts`, `tests/signup-sheets.test.ts` |
| A reminder told to someone no longer taking part, or told twice | A worker sweep every 15 minutes reads, at the moment of telling, only people holding a place (not on the waitlist, not yet credited) on a shift of an open sheet whose day is tomorrow, who are still on the roster (owner, admin or member, a person and not an agent, account not deleted) of a workspace still in organization mode. Each reminder carries a key of the sign-up and the day, so it is made once however often the sweep runs or the worker restarts; someone who turned `signup_sheet` notices off gets nothing. The worker's role reads only the sheet, shift and sign-up columns it needs, never the keeper's note | `backend/worker/src/signup-tomorrow.ts`, `backend/database/src/roles.ts`, `tests/signup-tomorrow.test.ts` |

**Left open.** Who signed up for which shift is shown to every member of
the workspace, by design. Reading the sheets is limited to 120 times a
minute for one person, and each change to 120. The shifts someone holds
a place on, with the sheet's title, place and times, reach their own
calendar feed (its private address) unless they turn organization dates
off there; never the waitlist or anyone else's place. A sheet's title, place and note are free text,
held only by their lengths. A member's sign-ups go when they leave the
workspace, are made a guest, or delete their account, and in each case
the waitlist behind them moves up at once (`forgetSignups`). Moving up
from the waitlist is told by the `signup_sheet` notification, which
names the sheet and the shift and never who left. Sheet changes are
audit events with the title and day, kept out of the activity feed;
signing up and leaving are not in the audit trail. A sheet's day is a
calendar day in UTC, so near midnight a member far from UTC may find it
closed a few hours early or still open a few hours late. The reminder
the day before goes by the same UTC day, early in it, so for a member
far west of UTC it comes the afternoon or evening two days before by
their clock. It names the sheet, the shift, its times and the sheet's
place, by the same `signup_sheet` notification; days off do not hold it
back (a shift is often done on a day off), quiet hours and paused pushes
keep it from pinging a phone, and by email it waits for the daily
digest. Writes are rate limited (120 a minute). Robis records who said
they would come and who an owner or admin marked as there; it does not
check that the service happened.

## Term budgets

An owner or admin plans a budget for a term: spending lines and income
lines with planned amounts, in the workspace's reimbursement currency.
Reimbursement requests count against a spending line, and an income line
can collect a dues period (organization mode only). No money moves
through Robis.

| Threat | In the way today | Where |
| --- | --- | --- |
| A member running a budget, or reading who asked for what | Only owners and admins (`seat:manage`, never an agent) make, change, archive, bring back and delete budgets; anyone else gets a 403. Every member reads the lines and their totals; the requests behind each line and the list of approved or paid requests on no line are listed only to owners and admins (`requests: null`, `unassigned: null` for everyone else). Guests and agents take no part (`reimbursement:file`), a stranger and a workspace with organization mode off get a 404, and every query is held to the workspace | `backend/api/src/budgets/store.ts`, `backend/api/src/routes/budgets.ts`, `tests/budgets.test.ts` |
| A request put on another workspace's line, or on a line someone may not touch | A line is taken only if it is a spending line of a budget in use in the request's workspace, read with the line shared so an archive or delete waits (400 `line_unknown` otherwise). The keys from a line to its budget and dues period, and from a request to its line, carry the workspace (`*_ws_fk`), so the database refuses a row that points across workspaces. Who may move a request's line follows who may read and act on it: its requester while they may still edit it, whoever decided a step or holds a seat in its chain today, and owners and admins; a draft only its requester | `backend/api/src/budgets/store.ts`, `backend/api/src/reimbursements/access.ts`, `backend/api/src/reimbursements/write.ts`, `backend/database/migrations/0254_budgets.sql`, `tests/budgets.test.ts`, `tests/workspace-bound-keys.test.ts` |
| Totals that mislead | Committed counts approved requests, paid counts paid ones, waiting counts submitted ones, each only in the budget's currency; a request in another currency is counted by number and never added in. Collected on a dues line is paid marks times the period's amount, only when the period is in the budget's currency. Amounts are whole cents within a fixed range, checked by the contract and by database checks, as are the dates (an end on or after the start, within a year) | `shared/contracts/src/budgets.ts`, `backend/api/src/budgets/store.ts`, `backend/database/src/schema.ts`, `tests/budgets.test.ts`, `tests/budgets-model.test.ts` |
| Losing the history behind a budget | A budget that requests count against is not deleted (409 `in_use`): it is archived, and an archived budget is read only (409 on every change). A line turned from spending to income while requests count against it is refused (409 `line_in_use`); a line removed in an edit leaves its requests on no line, which the form says before saving. A workspace keeps at most 20 budgets in use, counted under an advisory lock, so two creates at once cannot pass it. Every create, change, archive, bring back and delete is an audit event with the name and dates, and every line set on a request is one with the line and budget names; they are kept out of the activity feed | `backend/api/src/budgets/write.ts`, `backend/api/src/routes/workspaces.ts`, `tests/budgets.test.ts` |

**Left open.** A budget and its lines hold amounts and names, and who
made it (`created_by`, cleared with their account); no other personal
data. Members see every line's totals by design, so a small line with
one request on it says roughly what that request was for. The workspace
export an admin downloads holds every budget and line; an account's own
data download holds none. The realtime event that refreshes open pages
names no one and carries no amount, but it goes to every open page in
the workspace, guests' included, so someone watching could notice when a
reimbursement moves; and it is not sent when an account deletion or a
removed dues period changes the totals, which show at the next read.
Dropping a line leaves its requests on no line, listed for a keeper to
place again; the trail records the budget's change, not each request.
Dues collected count the period's paid marks at its current amount, so
changing the amount changes what was collected, and marks of people who
have since left still count. Reading budgets is limited to 120 times a
minute for one person, and each change to 60. Robis adds up what the
reimbursements and dues records say; it does not check that the money
moved.

## Self check-in at a meeting

The chair of a meeting (its organiser, or an admin; never an agent)
opens check-in and gets a six-character code to show the room. A person
in the workspace who types it is marked present, as if the chair had
ticked them (organization mode only).

| Threat | In the way today | Where |
| --- | --- | --- |
| Reading the code from the database or the trail | Only a SHA-256 of the meeting id and the code together is kept; the code is given out once, in the answer to the chair who opened it (`cache-control: no-store`), and is never in the audit trail or in what anyone else reads, who sees only that check-in is open | `backend/api/src/motions/check-in.ts`, `backend/api/src/routes/motions.ts`, `tests/meeting-check-in.test.ts` |
| Guessing the code | Codes are drawn with `crypto.randomInt` from 31 characters (about 887 million codes). Five wrong codes for one meeting stop that person checking in to it for the three hours a code lasts. Each try is counted before the code is compared (and taken back if it matched), so a burst sent at once gets no more than five; the count is kept in the shared rate store (Postgres in production) so every API instance sees the same count; if that store fails, each instance counts on its own, which loosens the limit without turning it off. The motions write limit (60 a minute) applies as well. Comparison is in constant time, and a code of the wrong shape is hashed and compared all the same | `backend/api/src/routes/motions.ts`, `backend/api/src/plugins/rate-limit.ts`, `tests/meeting-check-in.test.ts`, `tests/meeting-check-in-code.test.ts` |
| A code used after the meeting, or at another meeting | A code works for three hours from opening, by the database's clock, until the chair closes check-in, or until they open it again, which replaces it. The hash covers the meeting id, so a code (or a copied hash) from one meeting matches no other; a meeting called off takes no check-ins; another workspace finds no meeting | `backend/api/src/motions/check-in.ts`, `tests/meeting-check-in.test.ts` |
| An agent, or someone outside the workspace, marked present | Only a person (`users.kind = 'human'`) who is a member of the workspace checks in, and only themselves; an agent is refused even with the right code | `backend/api/src/motions/check-in.ts`, `backend/api/src/motions/common.ts`, `tests/meeting-check-in.test.ts` |

**Left open.** The code is shown to the room on purpose, so anyone who
can see it checks in: someone in the room for another reason, someone
looking at a shared screen or a photo of it, or a member who is sent it
by a friend. That is the point and the limit of a room code: it saves
the chair ticking names, and it says that the person had the code, not
that they were there. The chair still sees every name marked present
and can untick anyone. A database copy taken while a code works can be
searched for it offline (six characters is a small space), which is why
codes last three hours at most.

## Finding a time for a meeting

Whoever may schedule a meeting offers two to twelve times to people in
the workspace; the people asked say Yes, If need be or No to each, and
its maker or an admin makes the meeting at one.

| Threat | In the way today | Where |
| --- | --- | --- |
| A poll read, answered or settled by someone it does not concern | Only the people asked (the maker always among them) list a poll or answer it, each for themselves; anyone else in the workspace gets a 404 for it, and an admin who was not asked may schedule, close or delete it but not answer (403). Scheduling, closing and deleting need its maker (`meeting:manage_own`) or an admin (`meeting:manage_any`); another person asked gets 403. People answer, never agents (403), and an agent cannot be asked. Everyone asked must be in the workspace today and a person (400 `person_not_found`, the same for an id that is nobody), so a poll cannot put a stranger's name on a list or confirm that an account exists. A stranger finds no workspace (404); a poll of another workspace is a 404 | `backend/api/src/time-polls/read.ts`, `backend/api/src/routes/time-polls.ts`, `tests/time-polls.test.ts` |
| A poll settled twice, or answered after it closed | Scheduling and closing hold the poll `FOR UPDATE` and answering holds it `FOR SHARE`, so an answer waits for a schedule under way and then finds it closed (409 `poll_closed`); a second schedule or close is 409 too. The meeting is made by the same `insertMeeting` as one scheduled by hand, in the same transaction that closes the poll, with only the people asked who are still in the workspace. A time of another poll is refused (400 `option_not_found`), and the database refuses an answer whose time is not its poll's, or a row that points across workspaces (`*_ws_fk`) | `backend/api/src/time-polls/write.ts`, `backend/database/migrations/0259_time_polls.sql`, `tests/time-polls.test.ts`, `tests/workspace-bound-keys.test.ts` |
| Who said what, told to more people than need it | Everyone asked sees the counts for each time and who has answered at all, never anyone else's answers; the `time_poll.*` audit events carry the title, never an answer, and answers are not on the trail; the workspace's activity feed leaves polls out. The workspace export keeps each poll with its counts, not who said which. A person's account copy holds their own answers without the poll's words, and deleting an account removes their place on every poll and their answers | `backend/api/src/exports/time-polls.ts`, `backend/api/src/account/export-time-polls.ts`, `backend/api/src/routes/account-deletion.ts`, `tests/time-polls-export.test.ts` |

## Meeting agendas

A meeting's organiser or an admin sets its agenda: items in order, each
with a purpose, minutes, a presenter and a document it rests on.

| Threat | In the way today | Where |
| --- | --- | --- |
| An agenda set by someone who does not run the meeting, or a document's title shown to someone who may not open it | Whoever reads the meeting reads its agenda; only its organiser (`meeting:manage_own`) or an admin (`meeting:manage_any`) sets it, never an agent (403), with the meeting held `FOR UPDATE` so two saves queue. A presenter must be in the workspace today (400 `presenter_not_member`), unless the item already named them; a document must be a published one of the workspace the editor may open (400 `agenda_document_not_found`, `agenda_document_is_draft`). Each reader sees an item's document only where `documentVisibleTo` lets them, else the item without it; an editor who cannot open a linked document keeps it by sending the item back with its id, and cannot name it. A meeting of another workspace is a 404, and the database refuses an item that points at another workspace's meeting or document (`*_ws_fk`). The `meeting.agenda_set` audit event carries the meeting's title and the count of items, never their words. The workspace export holds every item, its document named only where the export holds that document; deleting an account takes its person off every item they present, and the item stays | `backend/api/src/meetings/agenda.ts`, `backend/api/src/routes/meeting-agenda.ts`, `backend/api/src/routes/account-deletion.ts`, `backend/api/src/exports/meeting-agenda.ts`, `backend/database/migrations/0260_meeting_agenda_items.sql`, `tests/meeting-agenda.test.ts`, `tests/workspace-bound-keys.test.ts` |
| The agenda run, or its times rewritten, by someone who does not chair the meeting, or a run left in a broken state | `POST .../agenda/step` is for the organiser or an admin only, never an agent (403), with the meeting held `FOR UPDATE` so two steps queue and each reads the items as the last left them; a cancelled meeting is refused (409 `meeting_canceled`), and so is a step that does not fit (409 `agenda_empty`, `agenda_running`, `agenda_not_running`). Times come from the database's `now()`, never the client. The database holds one running item per meeting (partial unique index `meeting_agenda_items_one_running`) and an end only after a start (`meeting_agenda_items_times`). A save of the agenda keeps an item's times only when it comes back with its id. The `meeting.agenda_step` audit event carries the meeting's title and the step, never an item's words | `backend/api/src/meetings/agenda-run.ts`, `backend/api/src/routes/meeting-agenda.ts`, `backend/database/migrations/0261_agenda_item_times.sql`, `tests/meeting-agenda-live.test.ts` |
| A consent item slipped through after someone asked to discuss it, or the consent agenda adopted by someone who may not move motions | `POST .../agenda/:itemId/pull` needs `motion:take_part` (never a guest, 403) and a person (an agent is refused, 403), with the meeting held `FOR UPDATE`, so a take-out and a move queue; an item not on the consent agenda is refused (409 `not_consent`), a cancelled meeting too (409 `meeting_canceled`), and once a motion to adopt the consent agenda stands no item comes out (409 `consent_moved`). `POST .../agenda/consent-motion` is only where organization mode offers motions (404 otherwise), refuses anyone without a voting seat held today (403) before reading the agenda, and goes through the same `moveMotion` write as any motion; its words are Robis's, listing only the consent items not taken out, read under the same lock, and a list longer than a motion holds is refused (409 `consent_too_long`) rather than cut. The database holds one standing consent motion per meeting (partial unique index `motions_one_consent_agenda`), that it is a main motion not about minutes (`motions_consent_agenda_main`), and a take-out only on a consent item (`meeting_agenda_items_pulled`); such a motion is never amended (409 `consent_motion_not_amended`). The `meeting.agenda_pulled` event carries the meeting's and the item's titles, which every reader of the meeting already sees; deleting an account leaves its take-outs, no longer saying by whom | `backend/api/src/meetings/agenda-consent.ts`, `backend/api/src/routes/meeting-agenda.ts`, `backend/api/src/motions/write.ts`, `backend/database/migrations/0263_consent_agenda.sql`, `tests/meeting-agenda-consent.test.ts` |
| A presenter's own paper used to change someone else's item, to link a document the caller may not open, to learn a closed item's title, or to save over an agenda being edited | `PUT .../agenda/:itemId/paper` runs with the meeting held `FOR UPDATE`, the same lock an agenda save takes, so the two queue; the item is read under it on that meeting and workspace (404 otherwise, a malformed id too). Only the item's presenter, or whoever sets the agenda (`meeting:manage_own` for its organiser, `meeting:manage_any`), changes it (403 `not_presenter`), never an agent (403); a closed session item only for someone who reads it in full (403 `closed_needs_member`, asked before whose item it is, so a guest learns nothing of it). Not for a meeting called off (409 `meeting_canceled`) or started, for a weekly meeting its last week (409 `meeting_started`). The document must be a published one of the workspace the caller may open under `documentVisibleTo` (400 `agenda_document_not_found`, `agenda_document_is_draft`), and one linked that the caller may not open stays unless they name another (403 `agenda_document_hidden`). Only the item changes: the meeting's papers list is left as it is. The `meeting.agenda_paper_set` event carries the meeting's title, whether a paper was linked and the item's title, never the document and never a closed item's title; the organiser's `paper_added` notice names who added it, the meeting and, for an open item, the item, once for each document, through `notify` and its settings | `backend/api/src/meetings/agenda-paper.ts`, `backend/api/src/routes/meeting-agenda.ts`, `shared/contracts/src/own-paper.ts`, `tests/own-paper.test.ts` |
| A changed paper's title told to someone who may not open it, or people told of a change over and over | `POST .../papers/:documentId/tell-changed` is for whoever may send the papers (`meeting:manage_own` for the organiser, `meeting:manage_any`), never an agent (403), with the meeting held `FOR UPDATE` so two tells queue and the second finds the words already told (409 `paper_not_changed`). The paper must be on the meeting and open to the caller under `documentVisibleTo` (404 otherwise, a malformed id too). Refused before the papers are sent (409 `papers_not_sent`), for a meeting called off or started (409 `meeting_canceled`, `meeting_started`), and when the words are as sent or none were kept (409 `paper_not_changed`). Those told are the people sending tells (asked, not declined, in the workspace today, people not agents, not the sender), each checked under `documentVisibleTo` for that document, so nobody who cannot open it learns its title; with none left it is refused (409 `no_recipients`) and nothing is kept. The notice's dedupe key carries the first 16 characters of the sha256 of the words, so each version is told once. Only whoever may send the papers is shown `changedSinceSent`, and only papers they may open are hashed. Your day's `GET /me/papers-changed` gives the same people, as persons (an agent gets none), only a count of such papers per meeting, never a title, for meetings they may send in workspaces they are in today (`memberNow`, two-factor where required), from papers they may open under `documentVisibleTo`; it hashes at most the ten soonest meetings' sent papers, each document once, and is limited to 30 reads a minute per person The `meeting.paper_change_told` event carries the meeting's title and a count, never the paper's title or words | `backend/api/src/meetings/paper-change-told.ts`, `backend/api/src/meetings/paper-sent-versions.ts`, `backend/api/src/meetings/papers-changed.ts`, `backend/api/src/routes/meeting-papers.ts`, `backend/database/migrations/0282_paper_sent_versions.sql`, `tests/meeting-paper-change-told.test.ts`, `tests/papers-changed.test.ts` |

## Read and confirm

Whoever may edit a published document asks people to confirm they have
read it; each person asked confirms for themselves, and the confirmation
names the version of the text it was for.

| Threat | In the way today | Where |
| --- | --- | --- |
| A round asked, reminded or closed, or its names read, by someone who may not manage it | Every route checks the document is in the workspace and that the caller may open it (`documentVisibleTo`, so a draft or a private board's document is a 404 to anyone else); asking, asking again, reminding, closing and the CSV need `project:update` and a person (a guest or an agent gets 403); a reader who may not manage it sees only whether they are asked, never who else was or who confirmed | `backend/api/src/routes/document-confirmations.ts`, `tests/document-confirmations.test.ts` |
| Someone confirming for another person, or confirming when not asked | `POST .../confirm` only ever writes the caller's own row in the open round, never an agent's (403); someone not asked, or a closed round, gets 403 `not_asked`; a second confirm changes nothing | `backend/api/src/document-confirmations/write.ts`, `tests/document-confirmations.test.ts` |
| A confirmation carried silently to a changed text | A round stores the sha256 of the text as a reader is given it when asked; each confirmation stores the sha256 of the text when confirmed; a changed text is flagged to the manager, and asking again closes the round (kept) and asks everyone afresh in a new one; two open rounds on one document are refused by a partial unique index | `backend/api/src/document-confirmations/store.ts`, migration `0264_document_confirmations.sql` |
| Names shown to, or people asked who may not open, a private board's document | Asking everyone takes only members who may open it; naming anyone else is a 400; anyone taken off the board or out of the workspace drops out of the count, the list, the CSV and Your day | `backend/api/src/document-confirmations/store.ts`, `tests/document-confirmations-people.test.ts` |
| Reminders used to flood people | A reminder goes only to those counted who have not confirmed, at most once a day per round (409 `reminded_recently`, decided by one conditional update), and every write is rate limited | `backend/api/src/document-confirmations/write.ts` |
| A formula run from the CSV | Each cell goes through `csvCell`, which keeps a cell starting =, +, - or @ (or a tab or return) as text | `shared/contracts/src/document-confirmations.ts`, `tests/document-confirmations-model.test.ts` |

What this records is who pressed I have read this, when, and for which
text. It is not a signature, and it says nothing about whether anyone
understood or agreed with what they read.

## The demo

`demo:life` signs the seeded teammates in with the public demo password
and creates agents. It is bounded by the same rules as anyone: the API
refuses that password outside development, and the runner refuses any
address that is not this machine or the compose network.

`demo:day` does the same once, as the owner too, and then, as its last
step, rewrites timestamps of the rows it just made in the local stack's
own database container (`robis-postgres-1`) to spread them over the past
two weeks. It has no remote override, and it names only that container,
never the public stack's.

## Review

This model should be read again whenever one of these surfaces changes,
and checked against the first real incident. Marked as a draft: nothing
in it has been reviewed by a security professional.
