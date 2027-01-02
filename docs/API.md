# Robis API reference

Every route the API serves through a contract, grouped by what it is for.
Generated from the Zod contracts that the server validates against, by
`bun run openapi`; the same contracts make [openapi.json](openapi.json),
which a running server also serves at `/api/openapi.json`. Do not edit
this file by hand.

**Address.** Every path is under `/api` on the site's own address.

**Signing in.** A browser sends its session cookie. A script sends a
personal access token, made on the account page, as
`Authorization: Bearer rbp_…`: it acts as its owner on routes under
`/workspaces/{workspaceId}` only, and without the write scope it may only
read (any other method answers 403). Agents send their own tokens the same
way.

**Answers.** JSON, with the status shown. A refusal is
`{ "error": "<code>", "message": "<words for people>" }`. A stranger to a
workspace gets 404, never 403, so its existence is not given away.

850 routes.

## activity

### `GET /workspaces/{workspaceId}/activity`

The last 100 things that happened in a workspace, newest first.

- Answers: 200
- Name: `workspaces.activity`

## agent

### `GET /workspaces/{workspaceId}/agent/handoffs`

For an agent: the hand-offs to it here that are waiting or picked up, oldest first. Agents only.

- Answers: 200
- Name: `handoffs.mine`

### `POST /workspaces/{workspaceId}/agent/handoffs/{handoffId}/finish`

For an agent: finish a hand-off with a summary, posted on the issue, and its GitHub pull request if there is one. The pull request shows on the issue as a linked one does only when it is in a repository GitHub’s webhook has told this workspace about. Agents only.

- Body: `summary` (required), `pullRequestUrl`
- Answers: 200
- Name: `handoffs.finish`

### `POST /workspaces/{workspaceId}/agent/handoffs/{handoffId}/pick-up`

For an agent: take a hand-off to it, and get the full brief. Asking again for one already picked up gives the brief again. Agents only.

- Answers: 200
- Name: `handoffs.pickUp`

### `POST /workspaces/{workspaceId}/agent/handoffs/{handoffId}/report`

For an agent: a progress note on a hand-off it picked up, posted on the issue as its comment. At most 200 a hand-off. Agents only.

- Body: `note` (required)
- Answers: 201
- Name: `handoffs.report`

## agents

### `GET /workspaces/{workspaceId}/agents`

A workspace's agents and their tokens, for its admins.

- Answers: 200
- Name: `agents.list`

### `POST /workspaces/{workspaceId}/agents`

Add an agent as a member or guest, with a first token shown once.

- Body: `name` (required), `role` (required), `tokenLabel`, `triage`, `summaries`, `shots`, `pictures`
- Answers: 201
- Name: `agents.create`

### `DELETE /workspaces/{workspaceId}/agents/{agentId}`

Remove an agent: its tokens stop working and it leaves the workspace.

- Answers: 204
- Name: `agents.remove`

### `PATCH /workspaces/{workspaceId}/agents/{agentId}`

Rename an agent; its username, tokens and history stay as they are.

- Body: `name` (required)
- Answers: 200
- Name: `agents.rename`

### `POST /workspaces/{workspaceId}/agents/{agentId}/tokens`

Give an agent another token, shown once.

- Body: `label` (required)
- Answers: 201
- Name: `agents.issueToken`

### `DELETE /workspaces/{workspaceId}/agents/{agentId}/tokens/{tokenId}`

Revoke one of an agent's tokens; the next call carrying it is refused.

- Answers: 204
- Name: `agents.revokeToken`

### `GET /workspaces/{workspaceId}/agents/activity`

What the workspace's agents did: their latest runs step by step, and what people did with their changes.

- Answers: 200
- Name: `agents.activity`

### `GET /workspaces/{workspaceId}/agents/changes`

The agents' latest changes, newest first: what each set from what to what, and whether it can be undone.

- Answers: 200
- Name: `agents.changes`

### `POST /workspaces/{workspaceId}/agents/changes/{changeId}/undo`

Undo an agent's change: put a field back, or remove a comment it wrote; refused once someone has changed it since.

- Answers: 200
- Name: `agents.undoChange`

## answer-reminders

### `GET /workspaces/{workspaceId}/answer-reminders`

Your reminders still waiting in this workspace, soonest first. One whose message has been answered is not listed.

- Answers: 200
- Name: `answerReminders.list`

### `DELETE /workspaces/{workspaceId}/answer-reminders/{reminderId}`

Cancel one of your reminders; you are not told.

- Answers: 200
- Name: `answerReminders.cancel`

## asks

### `GET /asks/mine`

The open asks of you in chat, across every workspace you may see into: what is due first, then the newest.

- Answers: 200
- Name: `asks.mine`

### `PATCH /workspaces/{workspaceId}/asks/{askId}`

Close an ask (the one asked marks it answered; the asker resolves it) or open it again; nobody else may.

- Body: `resolved` (required)
- Answers: 200
- Name: `asks.update`

## assist

### `GET /workspaces/{workspaceId}/assist`

Whether assistance is on here: turned on by an admin, and given a key by whoever runs the server.

- Answers: 200
- Name: `assist.status`

### `PUT /workspaces/{workspaceId}/assist`

Turn assistance on or off for this workspace (admins).

- Body: `enabled` (required)
- Answers: 200
- Name: `assist.configure`

### `POST /workspaces/{workspaceId}/assist/agenda`

A draft agenda for a meeting from the issues its title and agenda name by key, for its organiser to use or not.

- Body: `meetingId` (required)
- Answers: 201
- Name: `assist.agenda`

### `POST /workspaces/{workspaceId}/assist/brief`

A short summary of the asker’s welcome brief, made only from its items (titles and counts the asker may read), each point linked to the items it came from.

- Answers: 201
- Name: `assist.brief`

### `POST /workspaces/{workspaceId}/assist/decision`

Sapha drafts a decision from a Space thread or a room message and its replies: a title, what was chosen, why, and the options weighed. Only a draft: nothing is recorded until the person confirms it.

- Body: `kind` (required), `id` (required)
- Answers: 201
- Name: `assist.decision`

### `POST /workspaces/{workspaceId}/assist/interpret`

Sapha, tier 1: a request the browser could not read, read by the provider into the parts of one action, for the asker to check and confirm.

- Body: `request` (required)
- Answers: 201
- Name: `assist.interpret`

### `POST /workspaces/{workspaceId}/assist/issue`

A suggested title and priority for turning a chat message into an issue.

- Body: `messageId` (required)
- Answers: 201
- Name: `assist.issue`

### `GET /workspaces/{workspaceId}/assist/requests/{requestId}`

An ask’s answer once the worker has it: pending, done with the checked result, or failed. Only whoever asked can read it.

- Answers: 200
- Name: `assist.result`

### `POST /workspaces/{workspaceId}/assist/summary`

A summary of an issue’s comments or a channel’s recent messages, each point linked to what it came from.

- Body: `kind` (required), `id` (required)
- Answers: 201
- Name: `assist.summary`

## attachments

### `DELETE /workspaces/{workspaceId}/attachments/{attachmentId}`

Remove an image or PDF you added, or as an admin, any.

- Answers: 204
- Name: `attachments.delete`

## attendance

### `GET /workspaces/{workspaceId}/attendance`

Across a range of days (UTC, both ends included, at most 400 apart): the meetings where attendance was taken, and how many of them you were marked present at. Owners and admins also get every member’s count.

- Query: `from` (required), `to` (required)
- Answers: 200
- Name: `attendance.record`

## attendance-expectation

### `PUT /workspaces/{workspaceId}/attendance-expectation`

Set the share of meetings with attendance taken a member is asked to be at, a whole percentage from 1 to 100, or clear it with null. Owners and admins, never an agent.

- Body: `expectation` (required)
- Answers: 200
- Name: `attendance.expectation`

## audit

### `GET /workspaces/{workspaceId}/audit/actors`

Everyone who appears in the trail, members first, former members after.

- Answers: 200
- Name: `audit.actors`

### `GET /workspaces/{workspaceId}/audit/events`

A page of a workspace's audit trail: newest first, or from a sequence number onwards for an export.

- Query: `after`, `before`, `limit`, `actorId`, `entityType`
- Answers: 200
- Name: `audit.events`

### `POST /workspaces/{workspaceId}/audit/verify`

Check the chain, from the last signed checkpoint, or from the start with full=1; names the first bad link.

- Query: `full`
- Answers: 200
- Name: `audit.verify`

## auth

### `POST /auth/email/change`

Confirm a new email address from the link mailed to it. From then on you sign in with it.

- Body: `token` (required)
- Answers: 200
- Name: `auth.confirmEmailChange`

### `POST /auth/email/resend`

Mail the confirmation link again, unless the address is confirmed already.

- Answers: 200
- Name: `auth.resendVerification`

### `POST /auth/email/verify`

Confirm your address from the link that was mailed to it.

- Body: `token` (required)
- Answers: 200
- Name: `auth.verifyEmail`

### `POST /auth/login`

Sign in; the session is a cookie. With two-factor on, a challenge comes back instead.

- Body: `email` (required), `password` (required)
- Answers: 200
- Name: `auth.login`

### `POST /auth/login/two-factor`

Finish a sign-in with a code from the app or a recovery code.

- Body: `challenge` (required), `code` (required)
- Answers: 200
- Name: `auth.loginTwoFactor`

### `POST /auth/logout`

Sign out of this browser.

- Answers: 200
- Name: `auth.logout`

### `DELETE /auth/me`

Delete your account, with your password and a decision for every workspace you alone own (409 lists the undecided).

- Body: `password`, `code`, `workspaces`
- Answers: 204
- Name: `auth.deleteAccount`

### `GET /auth/me`

Your own account.

- Answers: 200
- Name: `auth.me`

### `PATCH /auth/me`

Change your name or username; an old username is held for 90 days.

- Body: `name`, `username`
- Answers: 200
- Name: `auth.updateMe`

### `PUT /auth/me/avatar`

Use a photo as your picture; it is re-encoded small and stripped of metadata.

- Body: the file itself, as `image/*`
- Answers: 200
- Name: `auth.uploadAvatar`

### `PUT /auth/me/avatar/generated`

Use a generated picture, drawn by the web app from its seed.

- Body: `seed` (required)
- Answers: 200
- Name: `auth.generatedAvatar`

### `POST /auth/me/consent`

Agree to the current terms.

- Body: `termsVersion` (required), `ageConfirmed` (required)
- Answers: 200
- Name: `auth.consent`

### `DELETE /auth/me/email`

Stop a change of email address still waiting for its link.

- Answers: 200
- Name: `auth.cancelEmailChange`

### `POST /auth/me/email`

Ask to move your account to a new email address, with your password. A link goes to the new address and a warning to the old one; you sign in with the old one until the link is opened.

- Body: `email` (required), `password` (required)
- Answers: 200
- Name: `auth.changeEmail`

### `GET /auth/me/events`

A page of your own account's trail: sign-ins, password and username changes.

- Query: `before`, `limit`
- Answers: 200
- Name: `auth.events`

### `POST /auth/me/events/verify`

Check your account trail's chain; names the first bad link.

- Answers: 200
- Name: `auth.verifyEvents`

### `DELETE /auth/me/home-layout`

Put your home back as it was: every card, in the usual order.

- Answers: 200
- Name: `homeLayout.reset`

### `GET /auth/me/home-layout`

How you arranged your home: which cards show, in what order. Null until you change it. Nobody else reads it.

- Answers: 200
- Name: `homeLayout.get`

### `PUT /auth/me/home-layout`

Arrange your home: the cards in order, each shown or hidden. Each card at most once; a card left out appears in its usual place.

- Body: `widgets` (required)
- Answers: 200
- Name: `homeLayout.set`

### `PUT /auth/me/local-time`

Share your time zone, so people in your workspaces see your local time, or stop with null. Off until you choose it.

- Body: `timeZone` (required)
- Answers: 200
- Name: `auth.setLocalTime`

### `PUT /auth/me/locale`

Choose the language Robis speaks to you, on every device you sign in on, or follow each browser with null.

- Body: `locale` (required)
- Answers: 200
- Name: `auth.setLocale`

### `DELETE /auth/me/mail-stop`

Send mail to your confirmed address again, after Robis stopped because of a bounce or a spam complaint.

- Answers: 200
- Name: `auth.resumeMail`

### `GET /auth/me/mail-stop`

Whether Robis stopped mailing your confirmed address after a bounce or a spam complaint, and since when.

- Answers: 200
- Name: `auth.mailStop`

### `GET /auth/me/sidebar-groups`

Which of the sidebar’s groups (Plan, Know) you keep open and which you hid. Both empty until you change them. Nobody else reads it.

- Answers: 200
- Name: `sidebarGroups.get`

### `PUT /auth/me/sidebar-groups`

Choose which of the sidebar’s groups are open and which are hidden. A group left out of both is folded and shown.

- Body: `open` (required), `hidden` (required)
- Answers: 200
- Name: `sidebarGroups.set`

### `DELETE /auth/me/status`

Clear your status.

- Answers: 200
- Name: `auth.clearStatus`

### `PUT /auth/me/status`

Set your status: an emoji and a few words shown beside your name, clearing by itself at `until`, or never with null.

- Body: `emoji` (required), `text` (required), `until` (required)
- Answers: 200
- Name: `auth.setStatus`

### `POST /auth/me/username/confirm`

Keep the username an account was given, once asked.

- Answers: 200
- Name: `auth.confirmUsername`

### `PUT /auth/me/weekly-summary`

Turn the Monday summary email on or off: what you finished, what is due, and any triage week. Off until you choose it.

- Body: `enabled` (required)
- Answers: 200
- Name: `auth.setWeeklySummary`

### `POST /auth/not-me`

From a warning mail: it was not me. Every session ends, every browser is forgotten and every passkey removed; a change of email address waiting is stopped, and one made in the last week is undone.

- Body: `token` (required)
- Answers: 200
- Name: `auth.notMe`

### `POST /auth/passkey`

Sign in with a passkey’s answer; the session is a cookie.

- Body: `challengeId` (required), `response` (required)
- Answers: 200
- Name: `auth.passkeyLogin`

### `POST /auth/passkey/options`

Start signing in with a passkey: a challenge for any of them to answer.

- Answers: 200
- Name: `auth.passkeyOptions`

### `GET /auth/passkeys`

Your passkeys, without their keys.

- Answers: 200
- Name: `passkeys.list`

### `POST /auth/passkeys`

Finish adding a passkey with the authenticator’s answer.

- Body: `challengeId` (required), `name` (required), `response` (required)
- Answers: 200
- Name: `passkeys.register`

### `DELETE /auth/passkeys/{passkeyId}`

Remove one of your passkeys.

- Answers: 200
- Name: `passkeys.remove`

### `PATCH /auth/passkeys/{passkeyId}`

Rename one of your passkeys; nothing else about it changes.

- Body: `name` (required)
- Answers: 200
- Name: `passkeys.rename`

### `POST /auth/passkeys/options`

Start adding a passkey: asks for the password again, and a code too when two-factor is on.

- Body: `password` (required), `code`
- Answers: 200
- Name: `passkeys.registerOptions`

### `POST /auth/password`

Change your password; every other session ends.

- Body: `currentPassword` (required), `newPassword` (required)
- Answers: 200
- Name: `auth.changePassword`

### `POST /auth/password/forgot`

Ask for a reset link. Always 202, whatever was sent, so the answer never says whether an address has an account.

- Body: `email` (required)
- Answers: 202
- Name: `auth.forgotPassword`

### `POST /auth/password/reset`

Set a new password from a reset link; every session ends.

- Body: `token` (required), `newPassword` (required)
- Answers: 200
- Name: `auth.resetPassword`

### `GET /auth/providers/{provider}/callback`

Where the provider sends the browser back: on to the app, the sign-up form, or the page it came from.

- Query: `code`, `state`, `error`
- Answers: 302
- Name: `auth.providerCallback`

### `POST /auth/providers/{provider}/start`

Start signing in with a provider: a short-lived cookie ties the answer to this browser.

- Answers: 200
- Name: `auth.providerStart`

### `GET /auth/providers/sign-up`

Who a provider said a new person is, for the sign-up form this browser was sent to.

- Answers: 200
- Name: `auth.providerSignup`

### `POST /auth/providers/sign-up`

Make an account for someone new from a provider, after the age and terms question, and sign in.

- Body: `termsVersion` (required), `ageConfirmed` (required), `name` (required), `username` (required)
- Answers: 201
- Name: `auth.providerRegister`

### `POST /auth/register`

Make an account from a sign-up link, and sign in.

- Body: `token` (required), `name` (required), `username` (required), `password` (required), `ageConfirmed` (required), `termsVersion`
- Answers: 201
- Name: `auth.register`

### `POST /auth/sandbox`

Try Robis without an account: a sandbox with the demo workspace in it, signed in at once, removed with everything in it after 24 hours.

- Body: `termsVersion` (required), `ageConfirmed` (required), `timeZone`
- Answers: 201
- Name: `auth.startSandbox`

### `POST /auth/sandbox/end`

Remove your sandbox and everything in it now, and sign out.

- Answers: 200
- Name: `auth.endSandbox`

### `GET /auth/session`

Whether this browser is signed in, and nothing more: always 200, for pages anyone may visit.

- Answers: 200
- Name: `auth.session`

### `DELETE /auth/sessions`

Sign out everywhere but here.

- Answers: 200
- Name: `auth.revokeSessions`

### `GET /auth/sessions`

Where you are signed in.

- Answers: 200
- Name: `auth.sessions`

### `DELETE /auth/sessions/{sessionId}`

Sign out one of your other sessions, such as a lost phone. Not this one, nor anyone else’s: both answer 404.

- Answers: 200
- Name: `auth.revokeSession`

### `GET /auth/sign-in-methods`

How you sign in: whether you have a password, how many passkeys, and the providers linked.

- Answers: 200
- Name: `signInMethods.list`

### `DELETE /auth/sign-in-methods/{provider}`

Unlink a provider, while another way to sign in remains.

- Answers: 200
- Name: `signInMethods.unlink`

### `POST /auth/sign-in-methods/{provider}`

Start linking a provider to your account: asks for the password again, and a code too when two-factor is on.

- Body: `password`, `code`
- Answers: 200
- Name: `signInMethods.link`

### `POST /auth/sign-in-methods/{provider}/confirm`

For an account with no password: confirm it is you by signing in again with a provider linked to it (not GitHub, which answers 409 cannot_confirm_with_provider). The provider must ask you to sign in again; then, once within five minutes, this session may delete the account, take a copy of it or link another provider without the password (with two-factor on, still with a code).

- Answers: 200
- Name: `signInMethods.confirm`

### `POST /auth/signup`

Start signing up: a link goes to the address, and the answer is the same whether or not it has an account.

- Body: `email` (required), `inviteCode`
- Answers: 202
- Name: `auth.signup`

### `GET /auth/signup-mode`

Whether signing up takes an invite code for now, so the form can ask for one. An invitation to a workspace counts as one.

- Answers: 200
- Name: `auth.signupMode`

### `GET /auth/two-factor`

Whether two-factor sign-in is on, and how many recovery codes are left.

- Answers: 200
- Name: `twoFactor.state`

### `POST /auth/two-factor/disable`

Turn two-factor off.

- Body: `password` (required), `code` (required)
- Answers: 200
- Name: `twoFactor.disable`

### `POST /auth/two-factor/enable`

Turn two-factor on with a first code from the app; answers with recovery codes.

- Body: `code` (required)
- Answers: 200
- Name: `twoFactor.enable`

### `POST /auth/two-factor/recovery-codes`

Replace every recovery code with a new set.

- Body: `password` (required), `code` (required)
- Answers: 200
- Name: `twoFactor.recoveryCodes`

### `POST /auth/two-factor/setup`

Start setting up an authenticator app: a new secret, shown once.

- Body: `password` (required)
- Answers: 200
- Name: `twoFactor.setup`

### `GET /auth/username-available`

Whether a username can be had, and if not, why.

- Query: `username`
- Answers: 200
- Name: `auth.usernameAvailable`

## automations

### `GET /workspaces/{workspaceId}/automations`

The workspace's automation rules, with a month of their runs by outcome.

- Answers: 200
- Name: `automations.list`

### `POST /workspaces/{workspaceId}/automations`

Add an automation rule: a trigger, conditions, its actions and any branches. An incoming webhook rule answers with its token, once.

- Body: `name` (required), `trigger` (required), `conditions`, `action` (required), `moreActions`, `branches`, `schedule`, `enabled`
- Answers: 201
- Name: `automations.create`

### `DELETE /workspaces/{workspaceId}/automations/{ruleId}`

Remove a rule; what it already did stays in the trail.

- Answers: 204
- Name: `automations.delete`

### `PATCH /workspaces/{workspaceId}/automations/{ruleId}`

Change a rule, or turn it off or on. A rule changed to an incoming webhook answers with its new token, once.

- Body: `name`, `trigger`, `conditions`, `action`, `moreActions`, `branches`, `schedule`, `enabled`
- Answers: 200
- Name: `automations.update`

### `DELETE /workspaces/{workspaceId}/automations/{ruleId}/hook-token`

Turn an incoming webhook rule's address off until a new one is made.

- Answers: 204
- Name: `automations.revokeHook`

### `POST /workspaces/{workspaceId}/automations/{ruleId}/hook-token`

Make a new address for an incoming webhook rule; the old one stops working. The token is shown only in this answer.

- Answers: 200
- Name: `automations.rotateHook`

### `GET /workspaces/{workspaceId}/automations/{ruleId}/runs`

A rule's last fifty runs, newest first, with any note (a chain stopped, an action that failed).

- Answers: 200
- Name: `automations.runs`

### `POST /workspaces/{workspaceId}/automations/preview`

Try a rule before saving it: which issues it would have acted on in the last two weeks, or what its next scheduled run or a sample payload would do. Changes nothing.

- Body: `trigger` (required), `conditions`, `action`, `moreActions`, `branches`, `schedule`, `sample`
- Answers: 200
- Name: `automations.preview`

## board-templates

### `GET /workspaces/{workspaceId}/board-templates`

The workspace’s saved board templates, by name.

- Answers: 200
- Name: `boardTemplates.list`

### `DELETE /workspaces/{workspaceId}/board-templates/{templateId}`

Remove a board template; boards made from it stay as they are.

- Answers: 204
- Name: `boardTemplates.remove`

## budget-lines

### `GET /workspaces/{workspaceId}/budget-lines`

The spending lines of the budgets in use, by budget, for picking the line a reimbursement request counts against.

- Answers: 200
- Name: `budgets.lines`

## budgets

### `GET /workspaces/{workspaceId}/budgets`

The term budgets, those in use first and newest first, each with its totals: planned spending, committed, paid and what remains, planned income and dues collected.

- Answers: 200
- Name: `budgets.list`

### `POST /workspaces/{workspaceId}/budgets`

Make a budget: its name, its days (at most a year), and 1 to 40 lines, each spending or income with what is planned in cents. It counts in the workspace’s reimbursement currency. Owners and admins.

- Body: `name` (required), `startsOn` (required), `endsOn` (required), `lines` (required)
- Answers: 201
- Name: `budgets.create`

### `DELETE /workspaces/{workspaceId}/budgets/{budgetId}`

Delete a budget no reimbursement request counts against; one with requests on its lines is archived instead. Owners and admins.

- Answers: 204
- Name: `budgets.delete`

### `GET /workspaces/{workspaceId}/budgets/{budgetId}`

One budget with its lines: what each plans and, for spending, what is committed, paid and waiting; for income linked to dues, what was collected. Owners and admins also see the requests on each line and those waiting for a line.

- Answers: 200
- Name: `budgets.get`

### `PUT /workspaces/{workspaceId}/budgets/{budgetId}`

Change a budget in use and its lines. A line kept names its id; one left out is removed, and the requests on it count against no line. Owners and admins.

- Body: `name` (required), `startsOn` (required), `endsOn` (required), `lines` (required)
- Answers: 200
- Name: `budgets.update`

### `POST /workspaces/{workspaceId}/budgets/{budgetId}/archive`

Archive a budget once its term is over: it is kept, read only. Owners and admins.

- Answers: 200
- Name: `budgets.archive`

### `POST /workspaces/{workspaceId}/budgets/{budgetId}/unarchive`

Bring an archived budget back into use. Owners and admins.

- Answers: 200
- Name: `budgets.unarchive`

## calendar

### `GET /workspaces/{workspaceId}/calendar`

The workspace's meeting occurrences in a window of at most nine days, and the issues due, the organization calendar's yearly dates and the volunteer sign-up sheets on the dates it covers.

- Query: `from` (required), `to` (required), `firstDay` (required), `lastDay` (required)
- Answers: 200
- Name: `calendar.week`

## catch-up

### `GET /workspaces/{workspaceId}/catch-up`

Catching up as someone new: the team charter, the last decisions, the last retrospective’s Try next cards, open issues with nobody on them, meetings to come and handover notes from the last 60 days. Read only, as the reader may read each.

- Answers: 200
- Name: `joining.catchUp`

## changelog

### `DELETE /workspaces/{workspaceId}/changelog`

Turn the public changelog off: its address answers not found at once.

- Answers: 204
- Name: `releases.unpublishChangelog`

### `GET /workspaces/{workspaceId}/changelog`

Whether the workspace has a public changelog (every published release’s notes on one page) and its address.

- Answers: 200
- Name: `releases.changelog`

### `PUT /workspaces/{workspaceId}/changelog`

Turn the public changelog on: one page listing every published release’s notes, newest first. Admins only; already on, the address stays.

- Answers: 200
- Name: `releases.publishChangelog`

## channel-reads

### `GET /workspaces/{workspaceId}/channel-reads`

For each room, how many messages by others came after you last read it (at most 99), and when that was.

- Answers: 200
- Name: `channels.unread`

## channels

### `GET /workspaces/{workspaceId}/channels`

A workspace's channels, by name.

- Answers: 200
- Name: `channels.list`

### `POST /workspaces/{workspaceId}/channels`

Open a channel; its name is normalised, and must be free.

- Body: `name` (required), `topic`
- Answers: 201
- Name: `channels.create`

### `DELETE /workspaces/{workspaceId}/channels/{channelId}`

Delete a channel and its messages.

- Answers: 204
- Name: `channels.delete`

### `PATCH /workspaces/{workspaceId}/channels/{channelId}`

Rename a channel or change its topic.

- Body: `name`, `topic`
- Answers: 200
- Name: `channels.update`

### `POST /workspaces/{workspaceId}/channels/{channelId}/images`

Post a picture to a channel as its own message; re-encoded and stripped of metadata, within the workspace’s storage limit.

- Body: the file itself, as `image/*`
- Answers: 201
- Name: `messages.createImage`

### `GET /workspaces/{workspaceId}/channels/{channelId}/insights`

How a room has been going: messages each of the last 14 days (UTC, oldest first), and over the last 30 days its most-reacted messages and who wrote most. Anyone who may read the room.

- Answers: 200
- Name: `channels.insights`

### `GET /workspaces/{workspaceId}/channels/{channelId}/messages`

A page of a channel's messages, newest first, with a cursor for the next.

- Query: `limit`, `cursor`
- Answers: 200
- Name: `messages.list`

### `POST /workspaces/{workspaceId}/channels/{channelId}/messages`

Post a message to a channel, optionally as a reply to one of its messages, which is quoted above it.

- Body: `body` (required), `replyToId`
- Answers: 201
- Name: `messages.create`

### `DELETE /workspaces/{workspaceId}/channels/{channelId}/mute`

Unmute a room you muted.

- Answers: 204
- Name: `channels.unmute`

### `PUT /workspaces/{workspaceId}/channels/{channelId}/mute`

Mute a room for yourself: its messages stop counting as waiting; a mention there still tells you. Twice is once.

- Answers: 204
- Name: `channels.mute`

### `GET /workspaces/{workspaceId}/channels/{channelId}/pins`

A room's pinned messages, the latest pinned first.

- Answers: 200
- Name: `channels.pins`

### `POST /workspaces/{workspaceId}/channels/{channelId}/polls`

Start a poll in a room: a question with two to ten answers, posted as a message. One pick each unless more are allowed; closes at a time if one is given, otherwise when you close it.

- Body: `question` (required), `options` (required), `multiple`, `closesAt`
- Answers: 201
- Name: `roomPolls.create`

### `PUT /workspaces/{workspaceId}/channels/{channelId}/read`

Mark a room read up to its newest message.

- Answers: 200
- Name: `channels.markRead`

### `GET /workspaces/{workspaceId}/channels/{channelId}/readers`

How far each other member has read a room, for read receipts: when they last read it, newest first.

- Answers: 200
- Name: `channels.readers`

### `POST /workspaces/{workspaceId}/channels/{channelId}/scheduled`

Write a message now and send it later: at `sendAt`, between a minute and 60 days ahead. Only you see it until then.

- Body: `body` (required), `sendAt` (required)
- Answers: 200
- Name: `scheduledMessages.create`

### `PUT /workspaces/{workspaceId}/channels/{channelId}/unread`

Mark a room unread from one of its messages: it and what came after count as unread again, to come back to.

- Body: `messageId` (required)
- Answers: 200
- Name: `channels.markUnread`

## chat

### `GET /workspaces/{workspaceId}/chat`

How this workspace is connected to Slack and Discord, and its board feeds, never a key or address in full. Admins only.

- Answers: 200
- Name: `chat.settings`

### `DELETE /workspaces/{workspaceId}/chat/{provider}`

Disconnect Slack or Discord: its commands are refused and every link to a person there is forgotten. Admins only.

- Answers: 204
- Name: `chat.disconnect`

### `PUT /workspaces/{workspaceId}/chat/{provider}`

Connect Slack or Discord with its app's signing secret or public key, or change the board issues are filed on. Admins only.

- Body: `verifyKey`, `defaultProjectId` (required)
- Answers: 200
- Name: `chat.connect`

### `POST /workspaces/{workspaceId}/chat/feeds`

Post a board's chosen news to a Slack or Discord channel through the channel's incoming webhook. Admins only.

- Body: `projectId` (required), `provider` (required), `webhookUrl` (required), `events` (required)
- Answers: 201
- Name: `chat.feeds.create`

### `DELETE /workspaces/{workspaceId}/chat/feeds/{feedId}`

Remove a feed. Admins only.

- Answers: 204
- Name: `chat.feeds.delete`

### `PATCH /workspaces/{workspaceId}/chat/feeds/{feedId}`

Turn a feed on or off, or change its news. Admins only.

- Body: `enabled`, `events`
- Answers: 200
- Name: `chat.feeds.update`

### `GET /workspaces/{workspaceId}/chat/link`

Which of Slack and Discord your account here is linked to.

- Answers: 200
- Name: `chat.link.mine`

### `POST /workspaces/{workspaceId}/chat/link`

Link your Slack or Discord account to you here, from the link and code `/robis link` gave you: it works once, for ten minutes, and five wrong codes void it.

- Body: `token` (required), `code` (required)
- Answers: 200
- Name: `chat.link.confirm`

### `DELETE /workspaces/{workspaceId}/chat/link/{provider}`

Unlink your own Slack or Discord account here.

- Answers: 204
- Name: `chat.link.forget`

### `POST /workspaces/{workspaceId}/chat/link/preview`

Which app and which name there asked for a link with `/robis link`, before you confirm it. Spends nothing.

- Body: `token` (required)
- Answers: 200
- Name: `chat.link.preview`

## check-in

### `POST /workspaces/{workspaceId}/check-in`

Answer this week's check-in: a post the team sees, and your profile's Working on line here.

- Body: `body` (required)
- Answers: 201
- Name: `posts.checkIn`

## checkins

### `GET /workspaces/{workspaceId}/checkins`

The check in round open now, if any, with your own answer to it, and the first day of the stretch it covers (to fill in what you did from your contribution record). Members only.

- Answers: 200
- Name: `checkins.get`

### `PUT /workspaces/{workspaceId}/checkins/{roundId}/answer`

Answer the open round, or change your answer while it is open: what you did, what got in your way, for each teammate yes, partly or no with an optional note, and the same question about yourself (kept apart from the ratings: a value sets it, null clears it, and left out it stays as stored, so an older client or an answer queued offline never wipes it). Members only; send an Idempotency-Key so a retry lands once.

- Body: `did` (required), `blockedBy` (required), `ratings` (required), `selfAnswer`
- Answers: 200
- Name: `checkins.answer`

### `DELETE /workspaces/{workspaceId}/checkins/answers`

Delete every check in answer and rating in the workspace; the rounds stay, so one open now still takes answers. The workspace's owners only; it cannot be undone.

- Answers: 200
- Name: `checkins.clear`

### `PUT /workspaces/{workspaceId}/checkins/practice`

Say you finished the rater practice (three made-up teammates) in this workspace. Only that it was done is kept, never the practice answers. Members only; doing it again is fine.

- Answers: 200
- Name: `checkins.practised`

### `GET /workspaces/{workspaceId}/checkins/results`

Your own results from the last round that is over: counts of yes, partly and no with the notes, never who gave which, and only from three ratings; how the counts moved since the round before; and your own answer about yourself, with how your teammates' answers compare once their counts are shown. Ratings are readable only here, and only one's own.

- Answers: 200
- Name: `checkins.results`

### `GET /workspaces/{workspaceId}/checkins/settings`

The workspace's check in schedule: how many weeks apart, which weekday, on which clock, and when the next round opens. Admins only.

- Answers: 200
- Name: `checkins.settings`

### `PUT /workspaces/{workspaceId}/checkins/settings`

Turn check ins on (every N weeks, on a weekday, on a named time zone) or off (everyWeeks null), admins only. Off closes a round that is open; answers already given are kept.

- Body: `everyWeeks` (required), `weekday` (required), `timeZone` (required)
- Answers: 200
- Name: `checkins.setSettings`

## comments

### `DELETE /workspaces/{workspaceId}/comments/{commentId}`

Delete your own comment, or as an admin, anyone's.

- Answers: 204
- Name: `comments.delete`

### `PATCH /workspaces/{workspaceId}/comments/{commentId}`

Change the words of your own comment; it is marked as edited. Anyone it newly @mentions is told; only its author may, admins included.

- Body: `body` (required)
- Answers: 200
- Name: `comments.update`

### `DELETE /workspaces/{workspaceId}/comments/{commentId}/pin`

Take a comment off the top of its issue. Members and admins.

- Answers: 200
- Name: `comments.unpin`

### `PUT /workspaces/{workspaceId}/comments/{commentId}/pin`

Pin a comment to the top of its issue, in place of any comment pinned there before. Members and admins.

- Answers: 200
- Name: `comments.pin`

### `DELETE /workspaces/{workspaceId}/comments/{commentId}/reactions/{reaction}`

Take your reaction off a comment on an issue.

- Answers: 200
- Name: `comments.unreact`

### `PUT /workspaces/{workspaceId}/comments/{commentId}/reactions/{reaction}`

Add your reaction to a comment on an issue; adding it twice is one.

- Answers: 200
- Name: `comments.react`

## committees

### `GET /workspaces/{workspaceId}/committees`

The register of board committees, in the order added, each with its chair and members, its next meeting and how many it has held.

- Answers: 200
- Name: `committees.list`

### `POST /workspaces/{workspaceId}/committees`

Add a committee to the register, at most 40, one name once whatever its case.

- Body: `name` (required), `purpose`, `chairId`, `memberIds`, `termsDocumentId`, `termsReviewOn`
- Answers: 201
- Name: `committees.create`

### `DELETE /workspaces/{workspaceId}/committees/{committeeId}`

Take a committee off the register, its membership with it.

- Answers: 204
- Name: `committees.remove`

### `PATCH /workspaces/{workspaceId}/committees/{committeeId}`

Change a committee: its name, purpose, chair, terms of reference or review day, or set its members.

- Body: `name`, `purpose`, `chairId`, `memberIds`, `termsDocumentId`, `termsReviewOn`
- Answers: 200
- Name: `committees.update`

## contribution

### `GET /workspaces/{workspaceId}/contribution`

One person's contribution record for a period (whole days on the clock of timeZone, UTC if none): counts per category with the events behind them, below ten events the list alone. Your own, or a teammate's with contribution:read_team. Worked out when asked, never stored.

- Query: `user`, `from`, `to`, `timeZone`
- Answers: 200
- Name: `contribution.get`

### `GET /workspaces/{workspaceId}/contribution/export`

The same record as a file, naming the stretch of the audit trail it was built from and the chain head at that moment, to check later with contribution/verify, and a SHA-256 digest of the record to recompute. The check covers the categories in audit.covers (their events are audit events); the others come from tables that can change and are not covered. The digest is not a signature.

- Query: `user`, `from`, `to`, `timeZone`
- Answers: 200
- Name: `contribution.export`

### `GET /workspaces/{workspaceId}/contribution/verify`

Check a stretch of the audit trail a record names: every event present, unchanged and linked, ending where it did. Names the first event that is not, by its sequence number and a reason (with its id and the detail for those who may read the audit trail). At most 50000 events past the first, ending at or before the chain's head: 400 range_too_large or bad_range otherwise.

- Query: `fromSeq` (required), `toSeq` (required), `toHash` (required)
- Answers: 200
- Name: `contribution.verify`

## customers

### `GET /workspaces/{workspaceId}/customers`

A workspace's customers, by name, each with how many open issues they asked for and how many in all.

- Answers: 200
- Name: `customers.list`

### `DELETE /workspaces/{workspaceId}/customers/{customerId}`

Delete a customer; it comes off every issue it asked for.

- Answers: 204
- Name: `customers.delete`

### `PATCH /workspaces/{workspaceId}/customers/{customerId}`

Rename a customer; names stay unique in the workspace, whatever their case.

- Body: `name` (required)
- Answers: 200
- Name: `customers.rename`

### `GET /workspaces/{workspaceId}/customers/{customerId}/requests`

The issues one customer asked for, across every board, each with its note: open work first, then the newest asked.

- Answers: 200
- Name: `customers.requests`

## cycles

### `DELETE /workspaces/{workspaceId}/cycles/{cycleId}`

Remove a cycle; its issues stay on the board, unplanned.

- Answers: 204
- Name: `cycles.remove`

### `PATCH /workspaces/{workspaceId}/cycles/{cycleId}`

Rename a cycle or move its days.

- Body: `name`, `startsOn`, `endsOn`
- Answers: 200
- Name: `cycles.update`

### `GET /workspaces/{workspaceId}/cycles/{cycleId}/burnup`

How many of a cycle’s issues were done, and how many were planned, by the end of each of its days so far, on the asker’s calendar, out of how many are planned now (canceled ones left out).

- Query: `timeZone`
- Answers: 200
- Name: `cycles.burnup`

### `GET /workspaces/{workspaceId}/cycles/{cycleId}/forecast`

The chance a cycle’s open issues are done by its last day, and the days they are likely and almost surely done by, from how many issues its board finished each week over up to twelve weeks.

- Query: `timeZone`
- Answers: 200
- Name: `cycles.forecast`

### `POST /workspaces/{workspaceId}/cycles/{cycleId}/rollover`

Move a cycle’s unfinished issues, those not done or canceled, to another cycle on the same board.

- Body: `toCycleId` (required)
- Answers: 200
- Name: `cycles.rollover`

### `GET /workspaces/{workspaceId}/cycles/current`

The cycles running today on the workspace’s boards, each with how its issues stand and the first few still open, work under way first.

- Query: `today`
- Answers: 200
- Name: `cycles.current`

## dashboards

### `GET /workspaces/{workspaceId}/dashboards`

Your dashboards and those shared with the workspace, by name.

- Answers: 200
- Name: `dashboards.list`

### `POST /workspaces/{workspaceId}/dashboards`

Make a dashboard, kept for you unless shared, with the views to start with.

- Body: `name` (required), `shared`, `widgets`
- Answers: 201
- Name: `dashboards.create`

### `DELETE /workspaces/{workspaceId}/dashboards/{dashboardId}`

Delete a dashboard; the views it showed stay on Insights.

- Answers: 204
- Name: `dashboards.delete`

### `GET /workspaces/{workspaceId}/dashboards/{dashboardId}`

One dashboard: yours, or one shared with the workspace.

- Answers: 200
- Name: `dashboards.get`

### `PATCH /workspaces/{workspaceId}/dashboards/{dashboardId}`

Rename a dashboard, share it or keep it to yourself, or change its views and their order.

- Body: `name`, `shared`, `widgets`
- Answers: 200
- Name: `dashboards.update`

## days-off

### `PUT /workspaces/{workspaceId}/days-off`

Set the days nobody in the workspace works besides weekends, such as public holidays; admins only. Plans and moved due days step over them.

- Body: `days` (required)
- Answers: 200
- Name: `workspaces.setDaysOff`

## decision-keys

### `GET /workspaces/{workspaceId}/decision-keys/{key}`

A decision by its key, as `DEC-12`, for a card where the key is written.

- Answers: 200
- Name: `decisions.byKey`

## decisions

### `GET /decisions/revisit`

The decided decisions you own that have a day to look again, across your workspaces, soonest first.

- Answers: 200
- Name: `decisions.revisitMine`

### `GET /workspaces/{workspaceId}/decisions`

A workspace’s decisions, newest first, filtered by board, status, owner or a revisit day that has come; with `q`, the ones whose title, statement or reasons match, best first.

- Query: `projectId`, `status`, `ownerId`, `revisitBy`, `q`
- Answers: 200
- Name: `decisions.list`

### `POST /workspaces/{workspaceId}/decisions`

Propose a decision: a title and a statement, and if wanted the reasons, the options weighed, an owner, a board, a day to look again and where it came from. Never a direct message as a source.

- Body: `title` (required), `statement` (required), `rationale`, `confidence`, `ownerId`, `projectId`, `revisitOn`, `options`, `sources`
- Answers: 201
- Name: `decisions.create`

### `GET /workspaces/{workspaceId}/decisions/{decisionId}`

One decision with its options, the sources the reader may read, its history and whether its words still match what was decided.

- Answers: 200
- Name: `decisions.get`

### `PATCH /workspaces/{workspaceId}/decisions/{decisionId}`

Change a proposed decision’s words, options, confidence or board; its owner and revisit day change at any time. Once decided its words never change.

- Body: `title`, `statement`, `rationale`, `confidence`, `ownerId`, `projectId`, `revisitOn`, `options`
- Answers: 200
- Name: `decisions.update`

### `POST /workspaces/{workspaceId}/decisions/{decisionId}/decide`

Mark a proposed decision decided: its owner or an admin, never an agent. Its words are fixed from here, and a decision it replaces is superseded or reversed.

- Answers: 200
- Name: `decisions.decide`

### `POST /workspaces/{workspaceId}/decisions/{decisionId}/dissent`

Record an objection or a concern on a proposed or decided decision. It never blocks the decision, is committed to in the audit trail by a hash of its words, and cannot be edited or taken back. Not an agent.

- Body: `kind` (required), `body` (required)
- Answers: 201
- Name: `decisions.dissent`

### `PUT /workspaces/{workspaceId}/decisions/{decisionId}/follow`

Follow a decision, to hear when it is superseded or reversed, or stop.

- Body: `following` (required)
- Answers: 200
- Name: `decisions.follow`

### `POST /workspaces/{workspaceId}/decisions/{decisionId}/reverse`

Propose a decision that reverses a decided one, linked both ways. The old one stands until the new one is decided.

- Body: `title` (required), `statement` (required), `rationale`, `confidence`, `ownerId`, `projectId`, `revisitOn`, `options`, `sources`
- Answers: 201
- Name: `decisions.reverse`

### `GET /workspaces/{workspaceId}/decisions/{decisionId}/sources`

Where a decision came from, as the reader may see it.

- Answers: 200
- Name: `decisions.sources`

### `POST /workspaces/{workspaceId}/decisions/{decisionId}/sources`

Link a decision to where it came from: a room message, a Space thread or reply, a meeting, an issue, a document or a comment. A direct message is refused. Adding one already there changes nothing.

- Body: `kind` (required), `refId` (required)
- Answers: 201
- Name: `decisions.addSource`

### `POST /workspaces/{workspaceId}/decisions/{decisionId}/supersede`

Propose a decision that supersedes a decided one. The old one stands until the new one is decided.

- Body: `title` (required), `statement` (required), `rationale`, `confidence`, `ownerId`, `projectId`, `revisitOn`, `options`, `sources`
- Answers: 201
- Name: `decisions.supersede`

### `GET /workspaces/{workspaceId}/decisions/{decisionId}/verify`

Check a decided decision’s words against the hash its `decision.decided` audit event holds, and that event against its own hash.

- Answers: 200
- Name: `decisions.verify`

## decisions-linked

### `GET /workspaces/{workspaceId}/decisions-linked`

The decisions that name one issue, document, meeting or thread as a source, for its page.

- Query: `kind` (required), `refId` (required)
- Answers: 200
- Name: `decisions.linked`

## delegations

### `GET /workspaces/{workspaceId}/delegations`

The register of delegated authority: in force first, then not yet started, then ended, each with who holds it today.

- Answers: 200
- Name: `delegations.list`

### `POST /workspaces/{workspaceId}/delegations`

Add a delegation to the register, to a seat or a person. At most 200 not yet ended. The person named, or the seat’s holder today, is told.

- Body: `what` (required), `limit`, `to` (required), `mayPassOn`, `decisionId`, `sourceText`, `startsOn` (required), `endsOn`, `reviewOn` (required)
- Answers: 201
- Name: `delegations.create`

### `PATCH /workspaces/{workspaceId}/delegations/{delegationId}`

Change a delegation that has not been ended. Made to someone new, they are told; an ended one is kept as it was.

- Body: `what`, `limit`, `to`, `mayPassOn`, `decisionId`, `sourceText`, `startsOn`, `endsOn`, `reviewOn`
- Answers: 200
- Name: `delegations.update`

### `POST /workspaces/{workspaceId}/delegations/{delegationId}/end`

End a delegation today. It stays in the register, marked ended on the day; one already ended is refused.

- Answers: 200
- Name: `delegations.end`

## direct

### `GET /workspaces/{workspaceId}/direct`

Your conversations here, the latest first. Only ever your own.

- Answers: 200
- Name: `direct.list`

### `POST /workspaces/{workspaceId}/direct`

Start a conversation: with one other member, a pair already talking is given its conversation back; with two to seven, a new group every time, so nobody reads words written before they were in it. Members and up; guests answer but do not start.

- Body: `userIds` (required)
- Answers: 200
- Name: `direct.start`

### `GET /workspaces/{workspaceId}/direct/{conversationId}`

One of your conversations.

- Answers: 200
- Name: `direct.get`

### `POST /workspaces/{workspaceId}/direct/{conversationId}/images`

Send a picture in a conversation as its own message; re-encoded and stripped of metadata, within the workspace’s storage limit. Served to its participants only.

- Body: the file itself, as `image/*`
- Answers: 201
- Name: `direct.createImage`

### `POST /workspaces/{workspaceId}/direct/{conversationId}/leave`

Leave a conversation: it is gone from your list for good and nothing more reaches you. Your words stay for the others; a pair, or a group left with one person, turns read-only.

- Answers: 204
- Name: `direct.leave`

### `GET /workspaces/{workspaceId}/direct/{conversationId}/messages`

A page of a conversation's messages, newest first, with a cursor for the next.

- Query: `limit`, `cursor`
- Answers: 200
- Name: `direct.messages`

### `POST /workspaces/{workspaceId}/direct/{conversationId}/messages`

Write in a conversation, optionally as a reply to one of its messages, which is quoted above it.

- Body: `body` (required), `replyToId`
- Answers: 201
- Name: `direct.send`

### `DELETE /workspaces/{workspaceId}/direct/{conversationId}/mute`

Unmute a conversation you muted.

- Answers: 204
- Name: `direct.unmute`

### `PUT /workspaces/{workspaceId}/direct/{conversationId}/mute`

Mute a conversation for yourself: its messages wait unread but tell you nothing. Twice is once.

- Answers: 204
- Name: `direct.mute`

### `GET /workspaces/{workspaceId}/direct/{conversationId}/pins`

A conversation's pinned messages, the latest pinned first.

- Answers: 200
- Name: `direct.pins`

### `PUT /workspaces/{workspaceId}/direct/{conversationId}/read`

Mark a conversation read up to its newest message.

- Answers: 200
- Name: `direct.markRead`

### `GET /workspaces/{workspaceId}/direct/{conversationId}/readers`

How far each other person still in your conversation has read it, for read receipts: when they last read it, newest first. Nobody you blocked or who blocked you is listed.

- Answers: 200
- Name: `direct.readers`

### `PUT /workspaces/{workspaceId}/direct/{conversationId}/unread`

Mark a conversation unread from one of its messages, for yourself: it and what came after count as unread again, to come back to.

- Body: `messageId` (required)
- Answers: 200
- Name: `direct.markUnread`

### `GET /workspaces/{workspaceId}/direct/blocks`

The people you blocked here. Nobody else sees it.

- Answers: 200
- Name: `direct.blocks`

### `DELETE /workspaces/{workspaceId}/direct/blocks/{userId}`

Unblock someone. A 1:1 the block closed stays closed; a new one starts afresh.

- Answers: 204
- Name: `direct.unblock`

### `PUT /workspaces/{workspaceId}/direct/blocks/{userId}`

Block someone in direct messages here: no new conversation either way, your 1:1 with them closes, their words in a group fold away and nothing of theirs tells you. They are not told. Twice is once.

- Answers: 204
- Name: `direct.block`

### `POST /workspaces/{workspaceId}/direct/download`

A download address for your own direct messages here as JSON: it works once, for 5 minutes, and only in your own browser session. Pictures are marked, not included. Refused (409) past 50000 messages.

- Answers: 201
- Name: `direct.downloadLink`

### `GET /workspaces/{workspaceId}/direct/search`

Search your own conversations here, the latest first. Only ever yours: workspace search never includes direct messages.

- Query: `q` (required)
- Answers: 200
- Name: `direct.search`

## direct-messages

### `DELETE /workspaces/{workspaceId}/direct-messages/{messageId}`

Delete your own direct message, and its picture. Nobody else may, admins and owners included.

- Answers: 204
- Name: `direct.delete`

### `PATCH /workspaces/{workspaceId}/direct-messages/{messageId}`

Change the words of your own direct message; it is marked as edited.

- Body: `body` (required)
- Answers: 200
- Name: `direct.update`

### `POST /workspaces/{workspaceId}/direct-messages/{messageId}/answer-reminder`

The same for a direct message of your own: told if nobody else in the conversation has written since.

- Body: `after` (required), `timeZone`
- Answers: 201
- Name: `answerReminders.setDirect`

### `DELETE /workspaces/{workspaceId}/direct-messages/{messageId}/pin`

Take a pin off a message in your conversation.

- Answers: 200
- Name: `direct.unpin`

### `PUT /workspaces/{workspaceId}/direct-messages/{messageId}/pin`

Pin a message to its conversation for everyone in it.

- Answers: 200
- Name: `direct.pin`

### `DELETE /workspaces/{workspaceId}/direct-messages/{messageId}/reactions/{reaction}`

Take your reaction off a direct message.

- Answers: 200
- Name: `direct.unreact`

### `PUT /workspaces/{workspaceId}/direct-messages/{messageId}/reactions/{reaction}`

Add your reaction to a direct message; adding it twice is one.

- Answers: 200
- Name: `direct.react`

### `POST /workspaces/{workspaceId}/direct-messages/{messageId}/report`

Report someone else's direct message to the workspace's admins: a copy of it, and of up to 5 of the messages just before it that you tick, goes to their queue. Pictures are not copied.

- Body: `includeIds`, `note`
- Answers: 201
- Name: `direct.report`

## direct-messages-enabled

### `PUT /workspaces/{workspaceId}/direct-messages-enabled`

Turn direct messages on or off for the workspace; owners only, in a browser. Off hides every conversation; none is deleted.

- Body: `enabled` (required)
- Answers: 200
- Name: `workspaces.setDirectMessagesEnabled`

## direct-reports

### `GET /workspaces/{workspaceId}/direct-reports`

Reports of direct messages, open first and then the latest: what participants chose to show. Admins and owners, in a browser.

- Answers: 200
- Name: `direct.reports`

### `PUT /workspaces/{workspaceId}/direct-reports/{reportId}/resolve`

Mark a report dealt with. Admins and owners, in a browser.

- Answers: 200
- Name: `direct.resolveReport`

## direct-retention

### `PUT /workspaces/{workspaceId}/direct-retention`

Keep direct messages here for a number of days (1 to 3650), or until their authors delete them (null). Older ones are deleted within the hour, pictures and all, and so are reports resolved longer ago than that (90 days where no period is set). Owners only, in a browser.

- Body: `days` (required)
- Answers: 200
- Name: `workspaces.setDirectRetention`

## document-comments

### `DELETE /workspaces/{workspaceId}/document-comments/{commentId}`

Delete your own comment on a document, or as an admin, anyone's.

- Answers: 204
- Name: `documentComments.delete`

### `PATCH /workspaces/{workspaceId}/document-comments/{commentId}`

Change the words of your own comment on a document; it is marked as edited. Anyone it newly @mentions is told; only its author may, admins included.

- Body: `body` (required)
- Answers: 200
- Name: `documentComments.update`

## document-links

### `GET /workspaces/{workspaceId}/document-links`

Every document in the workspace anyone with a link can read, newest link first, for admins to check and turn off.

- Answers: 200
- Name: `documents.links`

## document-templates

### `GET /workspaces/{workspaceId}/document-templates`

The workspace’s document templates, by name.

- Answers: 200
- Name: `documentTemplates.list`

### `POST /workspaces/{workspaceId}/document-templates`

Keep a template: a name, a line on what it is for, and the text to start from.

- Body: `name` (required), `description`, `content`
- Answers: 201
- Name: `documentTemplates.create`

### `DELETE /workspaces/{workspaceId}/document-templates/{templateId}`

Remove a template; documents made from it stay as they are.

- Answers: 204
- Name: `documentTemplates.remove`

### `PATCH /workspaces/{workspaceId}/document-templates/{templateId}`

Change a template’s name, line or text; documents already made from it stay as they are.

- Body: `name`, `description`, `content`
- Answers: 200
- Name: `documentTemplates.update`

### `POST /workspaces/{workspaceId}/document-templates/{templateId}/documents`

Start a text document from a template, with its words already in it: titled as the template unless a title is given, and inside another document if a parent is given.

- Body: `title`, `parentId`, `draft`
- Answers: 201
- Name: `documentTemplates.start`

## documents

### `GET /workspaces/{workspaceId}/documents`

A workspace's documents, most recently changed first.

- Answers: 200
- Name: `documents.list`

### `POST /workspaces/{workspaceId}/documents`

Start a document, in the workspace or under one of its projects, and inside another document if a parent is given.

- Body: `title` (required), `projectId`, `kind`, `parentId`, `draft`
- Answers: 201
- Name: `documents.create`

### `DELETE /workspaces/{workspaceId}/documents/{documentId}`

Delete a document and its history. The pages inside it are kept, moved up to the top level. Approved minutes are never deleted (409 minutes_approved).

- Answers: 204
- Name: `documents.delete`

### `GET /workspaces/{workspaceId}/documents/{documentId}`

One document, with its text as it stands.

- Answers: 200
- Name: `documents.get`

### `PATCH /workspaces/{workspaceId}/documents/{documentId}`

Rename a document. Approved minutes are refused (409 minutes_approved).

- Body: `title`
- Answers: 200
- Name: `documents.update`

### `DELETE /workspaces/{workspaceId}/documents/{documentId}/charter`

Stop using this document as the team charter; it stays as a document.

- Answers: 200
- Name: `charter.clear`

### `GET /workspaces/{workspaceId}/documents/{documentId}/charter`

Whether this document is the team charter, and if so who has agreed to its words as they read now and who has not yet.

- Answers: 200
- Name: `charter.get`

### `PUT /workspaces/{workspaceId}/documents/{documentId}/charter`

Make this text document the team charter, in place of any other; everyone in the team is asked to agree to it.

- Answers: 200
- Name: `charter.choose`

### `POST /workspaces/{workspaceId}/documents/{documentId}/charter/agree`

Agree to the charter’s words as you read them (`version`); refused with 409 when they have changed since.

- Body: `version` (required)
- Answers: 200
- Name: `charter.agree`

### `GET /workspaces/{workspaceId}/documents/{documentId}/comments`

A document's comments, oldest first.

- Answers: 200
- Name: `documentComments.list`

### `POST /workspaces/{workspaceId}/documents/{documentId}/comments`

Comment on a document; you follow it from then on. Its followers and anyone it @mentions are told.

- Body: `body` (required)
- Answers: 201
- Name: `documentComments.create`

### `GET /workspaces/{workspaceId}/documents/{documentId}/confirmations`

A document’s read and confirm round: the open one, or else the last one closed. You see whether you are asked; whoever may edit the document also sees who has confirmed and whether the text changed since.

- Answers: 200
- Name: `documentConfirmations.get`

### `POST /workspaces/{workspaceId}/documents/{documentId}/confirmations`

Ask people to confirm they have read a published document as it reads now: every member who may open it, or up to 500 people named, with an optional due day. For whoever may edit it. One open round per document (409 round_open); not for a draft (409 draft_not_asked).

- Body: `everyone`, `userIds`, `dueOn`
- Answers: 201
- Name: `documentConfirmations.ask`

### `POST /workspaces/{workspaceId}/documents/{documentId}/confirmations/again`

Ask again after the text changed: the open round closes (and is kept) and a new one asks the same people about the text as it reads now, by the same due day unless another (or null for none) is given and while that day has not passed. Only when it changed (409 text_unchanged).

- Body: `dueOn`
- Answers: 201
- Name: `documentConfirmations.again`

### `POST /workspaces/{workspaceId}/documents/{documentId}/confirmations/close`

Close the open round. It is kept, with who confirmed, and nobody more may confirm it.

- Answers: 200
- Name: `documentConfirmations.close`

### `POST /workspaces/{workspaceId}/documents/{documentId}/confirmations/confirm`

Confirm you have read the document: records when, and the hash of the text as it reads now. Only for someone asked in the open round (403 not_asked). Already confirmed changes nothing.

- Answers: 200
- Name: `documentConfirmations.confirm`

### `GET /workspaces/{workspaceId}/documents/{documentId}/confirmations/csv`

The round shown as CSV, for whoever may edit the document: each person counted, when they confirmed and the version they confirmed. A cell that would be a formula is kept as text.

- Answers: 200
- Name: `documentConfirmations.csv`

### `POST /workspaces/{workspaceId}/documents/{documentId}/confirmations/remind`

Remind everyone asked who has not confirmed, by a notification. At most once a day per round (409 reminded_recently).

- Answers: 200
- Name: `documentConfirmations.remind`

### `DELETE /workspaces/{workspaceId}/documents/{documentId}/follow`

Stop following a document.

- Answers: 200
- Name: `documents.unfollow`

### `GET /workspaces/{workspaceId}/documents/{documentId}/follow`

Whether you follow this document: told of each new comment on it.

- Answers: 200
- Name: `documents.following`

### `PUT /workspaces/{workspaceId}/documents/{documentId}/follow`

Follow a document: be told of each new comment on it.

- Answers: 200
- Name: `documents.follow`

### `DELETE /workspaces/{workspaceId}/documents/{documentId}/link`

Stop sharing a document by link: its address answers not found at once.

- Answers: 204
- Name: `documents.unshare`

### `GET /workspaces/{workspaceId}/documents/{documentId}/link`

Whether anyone with a link can read this document, and its address. For those who may edit documents.

- Answers: 200
- Name: `documents.link`

### `PUT /workspaces/{workspaceId}/documents/{documentId}/link`

Let anyone with the link read this document, read only, or change whether its page names the workspace. Already on, the address stays. Never for a draft or a whiteboard.

- Body: `showWorkspace`
- Answers: 200
- Name: `documents.share`

### `POST /workspaces/{workspaceId}/documents/{documentId}/link/renew`

Make a new link for a document already shared: the old address stops working at once.

- Answers: 200
- Name: `documents.renewLink`

### `PUT /workspaces/{workspaceId}/documents/{documentId}/parent`

Put a document inside another one in the workspace, or back at the top level with null. Never inside itself or one of its own pages, and at most 5 levels deep counting the pages it brings. Approved minutes stay where they are (409 minutes_approved).

- Body: `parentId` (required)
- Answers: 200
- Name: `documents.move`

### `POST /workspaces/{workspaceId}/documents/{documentId}/publish`

Publish a draft to the workspace: everyone who can read documents sees it from now on. Its writer only; once published it stays published. A draft inside another draft moves to the top level.

- Answers: 200
- Name: `documents.publish`

### `PUT /workspaces/{workspaceId}/documents/{documentId}/review`

How often a document is reviewed, in months, or null to stop. Setting it starts the cycle now unless one is running; changing the months keeps its start. Not for a draft (409 draft_not_reviewed).

- Body: `everyMonths` (required)
- Answers: 200
- Name: `documents.review`

### `POST /workspaces/{workspaceId}/documents/{documentId}/reviewed`

Mark a document reviewed today: it records who and when, and starts the next cycle. Only while it has a review cycle (409 no_review_cycle).

- Answers: 200
- Name: `documents.reviewed`

### `POST /workspaces/{workspaceId}/documents/{documentId}/template`

Keep a text document’s words as they read now as a template, under a name.

- Body: `name` (required), `description`
- Answers: 201
- Name: `documentTemplates.save`

### `GET /workspaces/{workspaceId}/documents/{documentId}/versions`

How a document read at moments while it changed, newest first: at most one every ten minutes, the latest fifty.

- Answers: 200
- Name: `documents.versions`

### `POST /workspaces/{workspaceId}/documents/{documentId}/versions`

Keep the document as it reads now as a version, before putting another back, so that can be undone too.

- Answers: 200
- Name: `documents.keepVersion`

### `GET /workspaces/{workspaceId}/documents/{documentId}/versions/{versionId}`

One version of a document, whole, to read or put back.

- Answers: 200
- Name: `documents.version`

### `POST /workspaces/{workspaceId}/documents/{documentId}/versions/{versionId}/restore`

Restore this version: its words go into the document as one edit, which everyone editing sees, and are kept as a new version, after the words they replace. No version is ever removed or changed. For whoever may edit the document; refused when the document already reads so, and with 409 minutes_approved when it is approved minutes.

- Answers: 200
- Name: `documents.restoreVersion`

## dues

### `GET /workspaces/{workspaceId}/dues`

The dues periods, those in use first and newest first, each with your own mark. Whoever keeps the record also gets how each roster stands.

- Answers: 200
- Name: `dues.list`

### `POST /workspaces/{workspaceId}/dues`

Add a dues period: its name, the amount each member owes in cents in one of the allowed currencies, and if wanted the day it is due.

- Body: `name` (required), `amountMinor` (required), `currency` (required), `dueOn` (required)
- Answers: 201
- Name: `dues.create`

### `GET /workspaces/{workspaceId}/dues/{periodId}`

One period’s roster, for whoever keeps the record: every member of the workspace today (members and up, people only) by name, with their mark and who made it when.

- Answers: 200
- Name: `dues.roster`

### `PATCH /workspaces/{workspaceId}/dues/{periodId}`

Change a period’s name, amount, currency or due day; an archived period stays as it was.

- Body: `name`, `amountMinor`, `currency`, `dueOn`
- Answers: 200
- Name: `dues.update`

### `POST /workspaces/{workspaceId}/dues/{periodId}/archive`

Archive a period once it is over: it is kept, read only, with every mark.

- Answers: 200
- Name: `dues.archive`

### `DELETE /workspaces/{workspaceId}/dues/{periodId}/marks/{memberId}`

Undo a member’s mark for a period, so it reads as not marked yet.

- Answers: 204
- Name: `dues.unmark`

### `PUT /workspaces/{workspaceId}/dues/{periodId}/marks/{memberId}`

Mark a member paid or waived for a period, with a short note if wanted; marking again changes it. A record only: no money moves through Robis.

- Body: `status` (required), `note`
- Answers: 200
- Name: `dues.mark`

## email-in-domain

### `PUT /workspaces/{workspaceId}/email-in-domain`

The domain the workspace's boards take mail at, as its Cloudflare Email Routing serves it, or null to clear it. Every board's address changes with it.

- Body: `domain` (required)
- Answers: 200
- Name: `emailIn.setDomain`

## exports

### `GET /workspaces/{workspaceId}/exports`

The latest exports of this workspace, newest first. Admins only.

- Answers: 200
- Name: `exports.list`

### `POST /workspaces/{workspaceId}/exports`

Ask for an export of everything the workspace owns; built by a job. Refused while one is being built. Admins only.

- Answers: 202
- Name: `exports.create`

### `POST /workspaces/{workspaceId}/exports/{exportId}/link`

A download address for a ready export: it works once, for 5 minutes, and only signed in as an admin of the workspace. Making another replaces it.

- Answers: 200
- Name: `exports.link`

### `POST /workspaces/{workspaceId}/exports/yearbook`

Ask for a yearbook: boards as they ended, decisions with dissent, approved minutes, listed proof of work pages and contribution records as static pages, with a manifest of SHA-256 hashes signed with the proof key and a page that checks it offline. Built by a job, downloaded like an export. Refused while an export or yearbook is being built. Admins only.

- Answers: 202
- Name: `exports.yearbook`

## favourites

### `GET /workspaces/{workspaceId}/favourites`

The boards, documents and saved views you keep as favourites here, in your order. Nobody else sees them.

- Answers: 200
- Name: `favourites.list`

### `DELETE /workspaces/{workspaceId}/favourites/{kind}/{targetId}`

Take a board, document or saved view out of your favourites.

- Answers: 204
- Name: `favourites.remove`

### `PUT /workspaces/{workspaceId}/favourites/{kind}/{targetId}`

Keep a board, document or saved view as a favourite, last in your order; keeping it twice is once. At most 50 here.

- Answers: 204
- Name: `favourites.add`

### `PUT /workspaces/{workspaceId}/favourites/order`

Put your favourites in a new order: every one of them, each once, first to last.

- Body: `favouriteIds` (required)
- Answers: 200
- Name: `favourites.reorder`

## feed

### `GET /workspaces/{workspaceId}/feed`

The feed, newest first: posts and pictures from rooms, a page at a time; `seenAt` is where you last caught up.

- Query: `before`, `scope`
- Answers: 200
- Name: `feed.list`

### `GET /workspaces/{workspaceId}/feed/celebrations`

Milestones from the last seven days worth a well done: a project finished, a cycle cleared, an issue milestone, an anniversary, a new teammate. Never for anyone who turned celebrations off, nor for agents.

- Answers: 200
- Name: `feed.celebrations`

### `DELETE /workspaces/{workspaceId}/feed/celebrations/{celebrationId}/reactions/{reaction}`

Take back a reaction to a celebration.

- Answers: 204
- Name: `feed.unreactToCelebration`

### `PUT /workspaces/{workspaceId}/feed/celebrations/{celebrationId}/reactions/{reaction}`

React to one of this week’s celebrations, the same reactions a post has.

- Answers: 204
- Name: `feed.reactToCelebration`

### `GET /workspaces/{workspaceId}/feed/news`

Whether the feed has something new for you since you last caught up: a post or a picture from a room by someone else you have not muted.

- Answers: 200
- Name: `feed.news`

### `GET /workspaces/{workspaceId}/feed/projects`

How each active project is doing, from its issues: open, done in the last seven days, overdue, urgent, and a state worked out from those (needs a look, on track, quiet or finished).

- Query: `today`
- Answers: 200
- Name: `feed.projects`

### `POST /workspaces/{workspaceId}/feed/seen`

Mark the feed caught up to now, for you.

- Answers: 200
- Name: `feed.seen`

### `GET /workspaces/{workspaceId}/feed/week`

The team’s last seven days across the workspace: issues finished and opened, questions answered, threads started, meetings held, documents changed and messages, with who finished most. People only, never agents.

- Answers: 200
- Name: `feed.week`

## feedback-emails

### `POST /workspaces/{workspaceId}/feedback-emails/forget`

Remove an email address from every idea in the workspace that has it, for someone who asks: the ideas stay, without it. Says how many had it.

- Body: `email` (required)
- Answers: 200
- Name: `ideas.forgetEmail`

## fields

### `DELETE /workspaces/{workspaceId}/fields/{fieldId}`

Delete a board’s field, and every issue’s value for it.

- Answers: 204
- Name: `boardFields.remove`

### `PATCH /workspaces/{workspaceId}/fields/{fieldId}`

Change a board’s field: its name, description, choices (send each to keep with its id; one left out is taken off every issue), bounds, whether it is required or on the cards. Its kind stays.

- Body: `name`, `description`, `options`, `min`, `max`, `required`, `onCard`, `typeIds`
- Answers: 200
- Name: `boardFields.update`

## first-week

### `GET /workspaces/{workspaceId}/first-week`

Your first week here, if you joined this workspace rather than made it: each step and whether you have done it, read from what you have already done here. Nobody else reads it.

- Answers: 200
- Name: `firstWeek.get`

### `POST /workspaces/{workspaceId}/first-week/marks`

Tell your first week what nothing else records: you opened a board, this device is set up (or you skipped that step), or you put the list away.

- Body: `mark` (required)
- Answers: 200
- Name: `firstWeek.mark`

## follows

### `GET /workspaces/{workspaceId}/follows`

Whom you follow and whom you muted here: yours alone to see.

- Answers: 200
- Name: `follows.list`

### `DELETE /workspaces/{workspaceId}/follows/{userId}`

Stop following someone here.

- Answers: 204
- Name: `follows.unfollow`

### `PUT /workspaces/{workspaceId}/follows/{userId}`

Follow someone here, so the Following feed shows their posts.

- Answers: 204
- Name: `follows.follow`

## github

### `DELETE /workspaces/{workspaceId}/github`

Disconnect from GitHub; its webhook is refused from then on. Admins only.

- Answers: 204
- Name: `github.disconnect`

### `GET /workspaces/{workspaceId}/github`

Whether this workspace is connected to GitHub, and how. Admins only.

- Answers: 200
- Name: `github.link`

### `PATCH /workspaces/{workspaceId}/github`

Choose whether merging a linked pull request moves the issue to done. Admins only.

- Body: `moveToDone` (required)
- Answers: 200
- Name: `github.update`

### `POST /workspaces/{workspaceId}/github`

Connect to GitHub, or make a new secret: the secret for the repository webhook is in this answer and never again. Admins only.

- Body: `moveToDone` (required)
- Answers: 201
- Name: `github.connect`

## handoffs

### `POST /workspaces/{workspaceId}/handoffs/{handoffId}/cancel`

Call off a hand-off that is still waiting or being worked on. People only.

- Answers: 200
- Name: `handoffs.cancel`

## initiatives

### `GET /workspaces/{workspaceId}/initiatives`

A workspace’s initiatives, by name, each with how many boards it groups, how many of their issues are closed out of all, and how many boards last said they were on track, at risk or off track.

- Answers: 200
- Name: `initiatives.list`

### `POST /workspaces/{workspaceId}/initiatives`

Start an initiative: a name and, if wanted, what it is for, who owns it, the day it is aimed at and where it stands (active unless told).

- Body: `name` (required), `description`, `ownerId`, `targetOn`, `status`
- Answers: 201
- Name: `initiatives.create`

### `DELETE /workspaces/{workspaceId}/initiatives/{initiativeId}`

Delete an initiative; its boards stay as they are.

- Answers: 204
- Name: `initiatives.delete`

### `GET /workspaces/{workspaceId}/initiatives/{initiativeId}`

One initiative with its boards, each with its progress and latest health.

- Answers: 200
- Name: `initiatives.get`

### `PATCH /workspaces/{workspaceId}/initiatives/{initiativeId}`

Change an initiative’s name, description, owner, day or status.

- Body: `name`, `description`, `ownerId`, `targetOn`, `status`
- Answers: 200
- Name: `initiatives.update`

### `POST /workspaces/{workspaceId}/initiatives/{initiativeId}/projects`

Put one of this workspace’s boards under an initiative. Adding one already there changes nothing.

- Body: `projectId` (required)
- Answers: 201
- Name: `initiatives.addProject`

### `DELETE /workspaces/{workspaceId}/initiatives/{initiativeId}/projects/{projectId}`

Take a board out of an initiative; the board stays as it is.

- Answers: 200
- Name: `initiatives.removeProject`

## insights

### `GET /workspaces/{workspaceId}/insights/breakdown`

One measure (open now, finished in the period, or median cycle time) by label, priority, person or board, largest first, the top twenty named and the rest as Other.

- Query: `measure` (required), `slice` (required), `period` (required), `projectId`
- Answers: 200
- Name: `insights.breakdown`

### `GET /workspaces/{workspaceId}/insights/flow`

Each active project's cycle time and weekly throughput over twelve weeks, from status changes.

- Answers: 200
- Name: `insights.flow`

### `GET /workspaces/{workspaceId}/insights/health`

This workspace's hint acceptance and, for the server's operators, its job queue and a day of sync lag and live-update latency.

- Answers: 200
- Name: `insights.health`

### `GET /workspaces/{workspaceId}/insights/triage`

How triage is going on each board that uses it, over thirty days: how much was decided and how, the typical wait for a decision, and what waits now.

- Answers: 200
- Name: `insights.triage`

### `GET /workspaces/{workspaceId}/insights/workload`

Each person’s open issues here, or only those in cycles running today: in progress, overdue, due in the next seven days and urgent, most open first, with the team’s median.

- Query: `today`, `scope`
- Answers: 200
- Name: `insights.workload`

## interests

### `GET /workspaces/{workspaceId}/interests`

The register of interests: each member today with an entry or a confirmation, and you always, by name, with their entries and when they last confirmed.

- Answers: 200
- Name: `interests.list`

### `POST /workspaces/{workspaceId}/interests`

Add an entry to your own register: its kind, a description and if wanted the day it began and a name to watch for. At most 30 each.

- Body: `kind` (required), `description` (required), `since`, `watchFor`
- Answers: 201
- Name: `interests.create`

### `DELETE /workspaces/{workspaceId}/interests/{entryId}`

Remove one of your own entries.

- Answers: 204
- Name: `interests.remove`

### `PATCH /workspaces/{workspaceId}/interests/{entryId}`

Change one of your own entries: its kind, description, the day it began or the name it watches for.

- Body: `kind`, `description`, `since`, `watchFor`
- Answers: 200
- Name: `interests.update`

### `POST /workspaces/{workspaceId}/interests/confirm`

Say your register is complete and up to date as of now.

- Answers: 200
- Name: `interests.confirm`

## invitations

### `GET /invitations`

The invitations waiting for you, from any workspace.

- Answers: 200
- Name: `invitations.mine`

### `POST /invitations/{invitationId}/accept`

Join the workspace an invitation is for.

- Answers: 200
- Name: `invitations.accept`

### `POST /invitations/{invitationId}/decline`

Turn an invitation down.

- Answers: 204
- Name: `invitations.decline`

### `GET /workspaces/{workspaceId}/invitations`

Invitations from a workspace that have not been answered.

- Answers: 200
- Name: `invitations.sent`

### `DELETE /workspaces/{workspaceId}/invitations/{invitationId}`

Withdraw an invitation that has not been answered.

- Answers: 204
- Name: `invitations.withdraw`

## invite-requests

### `GET /invite-requests`

The invite requests waiting, newest first, for the server’s operators only (HEALTH_OPERATORS); 403 for anyone else.

- Answers: 200
- Name: `invites.requests`

### `DELETE /invite-requests/{requestId}`

Remove an invite request once it is answered or turned down, for the server’s operators only.

- Answers: 204
- Name: `invites.removeRequest`

## issue-keys

### `GET /workspaces/{workspaceId}/issue-keys/{key}`

The issue a key such as REL-4 names in this workspace, in any case.

- Answers: 200
- Name: `issues.byKey`

## issue-templates

### `GET /workspaces/{workspaceId}/issue-templates`

The workspace’s issue templates, by name.

- Answers: 200
- Name: `issueTemplates.list`

### `POST /workspaces/{workspaceId}/issue-templates`

Keep a template: a name, the title to start from, a description, a priority and labels.

- Body: `name` (required), `title` (required), `description`, `priority`, `labelIds`
- Answers: 201
- Name: `issueTemplates.create`

### `DELETE /workspaces/{workspaceId}/issue-templates/{templateId}`

Remove a template; issues filed from it stay as they are.

- Answers: 204
- Name: `issueTemplates.remove`

### `POST /workspaces/{workspaceId}/issue-templates/{templateId}/issues`

File an issue from a template onto a board: its title (or the one given), description, priority and labels.

- Body: `projectId` (required), `title`
- Answers: 201
- Name: `issueTemplates.file`

## issue-types

### `GET /workspaces/{workspaceId}/issue-types`

The workspace’s issue types in their order, archived ones too, each with how many issues have it. None until someone first opens the types or makes one.

- Answers: 200
- Name: `issueTypes.list`

### `POST /workspaces/{workspaceId}/issue-types`

Add a type, last in the order; a workspace with none gets the starting three first. Names are unique whatever their case; at most 20 in use and 50 kept.

- Body: `locale`, `name` (required), `icon` (required), `colour` (required), `description`, `templateId`
- Answers: 201
- Name: `issueTypes.create`

### `PATCH /workspaces/{workspaceId}/issue-types/{typeId}`

Rename a type, change its icon, colour, description or starting template, or archive it or put it back. An archived type stays on its issues but cannot be picked.

- Body: `name`, `icon`, `colour`, `description`, `templateId`, `archived`
- Answers: 200
- Name: `issueTypes.update`

### `PUT /workspaces/{workspaceId}/issue-types/order`

Put the workspace’s types in a new order: every one of them, each once, first to last.

- Body: `typeIds` (required)
- Answers: 200
- Name: `issueTypes.reorder`

### `POST /workspaces/{workspaceId}/issue-types/start`

Give a workspace with no types yet the starting three, Task, Bug and Feature, in the language asked for; a workspace that has types keeps them as they are. No issue is given a type.

- Body: `locale`
- Answers: 200
- Name: `issueTypes.start`

## issues

### `DELETE /workspaces/{workspaceId}/issues/{issueId}`

Delete an issue: it waits in the Trash, with its comments and files, for 30 days before it is gone for good.

- Answers: 204
- Name: `issues.delete`

### `GET /workspaces/{workspaceId}/issues/{issueId}`

One issue, with its labels, the issue it is part of, and its sub-issues.

- Answers: 200
- Name: `issues.get`

### `PATCH /workspaces/{workspaceId}/issues/{issueId}`

Change an issue: its title, description, status, priority, assignee, place on the board, due day, estimate (minutes, or points 1, 2, 3, 5, 8 or 13; other points are refused with 400 on any board, and both are kept whatever the board shows) or parent.

- Body: `title`, `description`, `status`, `stateId`, `priority`, `assigneeId`, `position`, `dueOn`, `estimateMinutes`, `estimatePoints`, `parentId`, `typeId`, `cycleId`, `milestoneId`, `releaseId`, `fields`
- Answers: 200
- Name: `issues.update`

### `GET /workspaces/{workspaceId}/issues/{issueId}/approval`

Whether an issue waits for approval, who moved it to Done, who may approve its board’s work, and whether the asker may approve it or send it back.

- Answers: 200
- Name: `approvals.get`

### `POST /workspaces/{workspaceId}/issues/{issueId}/approval/approve`

Approve work waiting for approval: it moves to Done, recorded. Refused with 403 for someone who is not an approver, or who did the work while others may approve it.

- Answers: 200
- Name: `approvals.approve`

### `POST /workspaces/{workspaceId}/issues/{issueId}/approval/send-back`

Send work waiting for approval back to In progress, with the reason posted as a comment. Any of its approvers may.

- Body: `reason` (required)
- Answers: 200
- Name: `approvals.sendBack`

### `GET /workspaces/{workspaceId}/issues/{issueId}/attachments`

An issue's images and PDFs, its comments' included.

- Answers: 200
- Name: `attachments.list`

### `POST /workspaces/{workspaceId}/issues/{issueId}/attachments`

Add an image, a PDF, a text file (.txt, .log, .csv, .md) or a voice note (WebM, MP4 or Ogg sound, up to 8 MB) to an issue, or to one of its comments, within the workspace's storage limit. An image is re-encoded and a PDF rewritten, both without their metadata; a PDF also loses its scripts, actions other than links, and embedded files; a text file is kept as it came once it is shown to be UTF-8 text; a voice note is kept as it came once its first bytes show it is sound. `name` is the file name a PDF, text file or voice note downloads under.

- Body: the file itself, as `image/*, application/pdf, text/plain, text/csv, text/markdown, audio/webm, audio/mp4 or audio/ogg`
- Query: `commentId`, `name`
- Answers: 201
- Name: `attachments.upload`

### `POST /workspaces/{workspaceId}/issues/{issueId}/blocked-by`

Say an issue waits on another in this workspace; refused if it is itself, or would make a loop.

- Body: `blockerId` (required)
- Answers: 201
- Name: `issues.addBlocker`

### `DELETE /workspaces/{workspaceId}/issues/{issueId}/blocked-by/{blockerId}`

Say an issue no longer waits on another.

- Answers: 200
- Name: `issues.removeBlocker`

### `GET /workspaces/{workspaceId}/issues/{issueId}/blocks`

What an issue waits on, and what waits on it.

- Answers: 200
- Name: `issues.blocks`

### `GET /workspaces/{workspaceId}/issues/{issueId}/comments`

An issue's comments, oldest first.

- Answers: 200
- Name: `comments.list`

### `POST /workspaces/{workspaceId}/issues/{issueId}/comments`

Comment on an issue; anyone it @mentions is told.

- Body: `body` (required)
- Answers: 201
- Name: `comments.create`

### `GET /workspaces/{workspaceId}/issues/{issueId}/customer-requests`

The customers who asked for this issue, by name, each with its note.

- Answers: 200
- Name: `issues.customerRequests`

### `POST /workspaces/{workspaceId}/issues/{issueId}/customer-requests`

Say a customer asked for this issue, by name: the customer is found whatever its case, or made. Adding the same customer again changes its note.

- Body: `name` (required), `note`
- Answers: 201
- Name: `issues.addCustomerRequest`

### `DELETE /workspaces/{workspaceId}/issues/{issueId}/customer-requests/{customerId}`

Take a customer off this issue; the customer stays in the workspace.

- Answers: 200
- Name: `issues.removeCustomerRequest`

### `GET /workspaces/{workspaceId}/issues/{issueId}/discussion`

The newest chat messages that name this issue by its key, with their rooms.

- Answers: 200
- Name: `issues.discussion`

### `POST /workspaces/{workspaceId}/issues/{issueId}/duplicate`

File a copy of an issue on its board, as new work: its title marked a copy, its description, priority, labels, estimate and parent; in To do, with no one assigned and no due date.

- Answers: 201
- Name: `issues.duplicate`

### `DELETE /workspaces/{workspaceId}/issues/{issueId}/duplicate-of`

Say an issue is not a duplicate after all: the mark is cleared, and a duplicate still cancelled goes back to the status it had before it was marked. Customer requests and watchers stay on the original.

- Answers: 200
- Name: `issues.unmarkDuplicate`

### `POST /workspaces/{workspaceId}/issues/{issueId}/duplicate-of`

Mark an issue a duplicate of another in the workspace and close it as Cancelled; its customer requests and watchers go to the original. Never itself, never one waiting in triage, and never one that is already, through any chain, a duplicate of this issue.

- Body: `duplicateOfId` (required)
- Answers: 200
- Name: `issues.markDuplicate`

### `GET /workspaces/{workspaceId}/issues/{issueId}/handoffs`

The hand-offs of this issue to coding agents, newest first, and the agents it may be handed to.

- Answers: 200
- Name: `handoffs.forIssue`

### `POST /workspaces/{workspaceId}/issues/{issueId}/handoffs`

Hand this issue to one of the workspace’s agents, with instructions if you like. The agent becomes its delegate. People only, and only to an agent they added (admins: any); one open hand-off per issue, and none on an issue that is done or cancelled.

- Body: `agentId` (required), `instructions`
- Answers: 201
- Name: `handoffs.create`

### `GET /workspaces/{workspaceId}/issues/{issueId}/history`

An issue's latest 50 changes, newest first, for anyone who can read it: who made each, and what it changed, never what was written.

- Answers: 200
- Name: `issues.history`

### `PUT /workspaces/{workspaceId}/issues/{issueId}/labels`

Set an issue's labels: exactly these, replacing what it had.

- Body: `labelIds` (required)
- Answers: 200
- Name: `issues.setLabels`

### `GET /workspaces/{workspaceId}/issues/{issueId}/proposals`

Changes proposed for an issue and still waiting for a person.

- Answers: 200
- Name: `proposals.forIssue`

### `POST /workspaces/{workspaceId}/issues/{issueId}/proposals`

For a workflow agent or the triage agent: propose a change to an issue. What an admin let the workflow set directly (priority, labels) is applied at once; the rest waits for a person.

- Body: `step` (required), `change` (required)
- Answers: 201
- Name: `proposals.create`

### `GET /workspaces/{workspaceId}/issues/{issueId}/pull-requests`

The pull requests that name this issue's key, with each one's state.

- Answers: 200
- Name: `issues.pullRequests`

### `GET /workspaces/{workspaceId}/issues/{issueId}/related`

The issues linked to this one as related.

- Answers: 200
- Name: `issues.related`

### `POST /workspaces/{workspaceId}/issues/{issueId}/related`

Link two issues in this workspace as related; linking them again changes nothing, and an issue is never related to itself.

- Body: `otherId` (required)
- Answers: 201
- Name: `issues.addRelated`

### `DELETE /workspaces/{workspaceId}/issues/{issueId}/related/{otherId}`

Unlink two related issues, from either side.

- Answers: 200
- Name: `issues.removeRelated`

### `DELETE /workspaces/{workspaceId}/issues/{issueId}/star`

Unstar an issue.

- Answers: 204
- Name: `stars.remove`

### `PUT /workspaces/{workspaceId}/issues/{issueId}/star`

Star an issue; starring it twice is once. At most 50 here.

- Answers: 204
- Name: `stars.add`

### `POST /workspaces/{workspaceId}/issues/{issueId}/sub-issues/from-list`

Make sub-issues of an issue from the items of a list, on its board, skipping any it already has by title; at most 25 at once.

- Body: `titles` (required)
- Answers: 201
- Name: `issues.subIssuesFromList`

### `GET /workspaces/{workspaceId}/issues/{issueId}/time`

The time logged on an issue: the latest entries, the total, and the asker’s part.

- Answers: 200
- Name: `time.forIssue`

### `POST /workspaces/{workspaceId}/issues/{issueId}/time`

Log time spent on an issue: minutes (a day at most), the day, and a short note.

- Body: `minutes` (required), `spentOn` (required), `note`
- Answers: 201
- Name: `time.log`

### `POST /workspaces/{workspaceId}/issues/{issueId}/triage/accept`

Take an issue from triage onto its board, at the top, optionally with a priority, an assignee and a cycle.

- Body: `priority`, `assigneeId`, `cycleId`
- Answers: 200
- Name: `triage.accept`

### `POST /workspaces/{workspaceId}/issues/{issueId}/triage/decline`

Decline an issue from triage, with a reason told to whoever filed it.

- Body: `reason` (required)
- Answers: 200
- Name: `triage.decline`

### `POST /workspaces/{workspaceId}/issues/{issueId}/triage/duplicate`

Decline an issue from triage as a copy of another issue in the workspace.

- Body: `duplicateOfId` (required)
- Answers: 200
- Name: `triage.duplicate`

### `GET /workspaces/{workspaceId}/issues/{issueId}/triage/similar`

Issues this one in triage may be a copy of: the duplicate model’s matches with their scores, or with q, issues whose key or title match.

- Query: `q`
- Answers: 200
- Name: `triage.similar`

### `DELETE /workspaces/{workspaceId}/issues/{issueId}/triage/snooze`

Show a snoozed issue in triage again now.

- Answers: 204
- Name: `triage.unsnooze`

### `POST /workspaces/{workspaceId}/issues/{issueId}/triage/snooze`

Hide an issue in triage until a moment up to 90 days ahead.

- Body: `until` (required)
- Answers: 200
- Name: `triage.snooze`

### `GET /workspaces/{workspaceId}/issues/{issueId}/waiting-due`

The open issues with a due day that wait on this one, however far round: what would move if its due day moved.

- Answers: 200
- Name: `issues.waitingDue`

### `POST /workspaces/{workspaceId}/issues/{issueId}/waiting-due`

Move the due days of open issues waiting on this one later by working days. Each is named with the due day it was seen with, and only moved if it still waits on this one and is still due then, so sending it twice moves nothing twice.

- Body: `workDays` (required), `issues` (required)
- Answers: 200
- Name: `issues.shiftWaitingDue`

### `DELETE /workspaces/{workspaceId}/issues/{issueId}/watch`

Stop watching an issue.

- Answers: 200
- Name: `issues.unwatch`

### `GET /workspaces/{workspaceId}/issues/{issueId}/watch`

Whether you watch this issue: told of each new comment on it.

- Answers: 200
- Name: `issues.watching`

### `PUT /workspaces/{workspaceId}/issues/{issueId}/watch`

Watch an issue: be told of each new comment on it, as its filer and assignee are.

- Answers: 200
- Name: `issues.watch`

### `POST /workspaces/{workspaceId}/issues/bulk`

Apply one change to many issues: a status, priority, assignee, a label on or off, a type, or delete. Issues the caller may not change are skipped and reported with the reason.

- Body: `issueIds` (required), `change` (required)
- Answers: 200
- Name: `issues.bulk`

### `GET /workspaces/{workspaceId}/issues/suggestions`

Hints for a draft, from one call to the suggestion service: issues it may duplicate, and a suggested priority (or a refusal with the counts it needs, or null for nothing to say).

- Query: `title` (required), `description`
- Answers: 200
- Name: `issues.suggestions`

## labels

### `GET /workspaces/{workspaceId}/labels`

A workspace's labels, by name, each with how many issues carry it and, asked with=rules, how many automation rules name it.

- Query: `with`
- Answers: 200
- Name: `labels.list`

### `POST /workspaces/{workspaceId}/labels`

Make a label; names are unique in a workspace, whatever their case.

- Body: `name` (required), `colour` (required), `description`
- Answers: 201
- Name: `labels.create`

### `DELETE /workspaces/{workspaceId}/labels/{labelId}`

Delete a label; it comes off every issue that had it.

- Answers: 204
- Name: `labels.delete`

### `PATCH /workspaces/{workspaceId}/labels/{labelId}`

Change a label: its name (still unique in the workspace, whatever the case; rules naming it follow), colour or description.

- Body: `name`, `colour`, `description`
- Answers: 200
- Name: `labels.update`

### `GET /workspaces/{workspaceId}/labels/{labelId}/issues`

The issues a label is on, across every project: open work first, then most recently changed.

- Answers: 200
- Name: `labels.issues`

### `POST /workspaces/{workspaceId}/labels/{labelId}/merge`

Merge a label into another: every issue with it gets the other instead, rules naming it name the other, and it is deleted.

- Body: `into` (required)
- Answers: 200
- Name: `labels.merge`

## me

### `GET /me/board-watches`

The boards you watch, in every workspace you are still in, by workspace then board name; archived boards are left out.

- Answers: 200
- Name: `boardWatches.list`

### `DELETE /me/calendar-feed`

Revoke your calendar feed: its address answers 404 from now on.

- Answers: 204
- Name: `calendar.revokeFeed`

### `GET /me/calendar-feed`

Whether you have a calendar feed, and since when; never its address.

- Answers: 200
- Name: `calendar.feed`

### `PATCH /me/calendar-feed`

Choose whether your calendar feed also carries your open issues, each on the day it is due, the time you planned on issues, and your yearly organization dates; any of them.

- Body: `dueIssues`, `plannedTime`, `orgDates`
- Answers: 200
- Name: `calendar.updateFeed`

### `POST /me/calendar-feed`

Make your calendar feed, replacing any other; its address is shown this once.

- Answers: 201
- Name: `calendar.createFeed`

### `GET /me/delegation-reviews`

For owners and admins: delegations whose review day is on or before your day and that have not ended, in every workspace where you keep the register, the longest waiting first, at most 20. An agent has none.

- Query: `on` (required)
- Answers: 200
- Name: `delegations.reviewsMine`

### `GET /me/document-confirmations`

Documents you are asked to confirm you have read and have not, in every workspace you are in, soonest due first, at most 20. Only those you may still open. An agent has none.

- Answers: 200
- Name: `documentConfirmations.mine`

### `GET /me/document-reviews`

Documents whose review is due or comes up within about two weeks of your day, in every workspace you are in, soonest first: those you started, last reviewed, or own through a seat you hold that day. Only where you may mark them reviewed. An agent has none.

- Query: `on` (required)
- Answers: 200
- Name: `documents.reviewsMine`

### `POST /me/export`

A copy of your account details, settings, workspaces, sign-ins, tokens and trail, as JSON, after your password: never a password, hash or secret. Workspace content leaves in its workspace export.

- Body: `password`, `code`
- Answers: 200
- Name: `account.export`

### `GET /me/interest-confirmations`

Every workspace in organization mode where you are a member and due to confirm your register of interests: never confirmed, last confirmed 365 days or more ago, or an entry changed since. By workspace name, at most 20. An agent has none.

- Answers: 200
- Name: `interests.dueMine`

### `GET /me/meeting-papers`

Meetings you are asked to and have not declined, in every workspace you are in, starting within 7 days, that carry papers you may open and have not marked as read; soonest first. Called-off meetings are left out. An agent has none.

- Answers: 200
- Name: `meetingPapers.mine`

### `GET /me/meetings`

Your meetings in a window (at most two days), in every workspace you are in, soonest first; called-off ones left out.

- Query: `from` (required), `to` (required)
- Answers: 200
- Name: `meetings.mine`

### `GET /me/notification-settings`

Your notification settings: each kind, on or off in the app, by email and by push.

- Answers: 200
- Name: `notificationSettings.get`

### `PUT /me/notification-settings`

Turn one kind on or off in one channel; returns every setting.

- Body: `kind` (required), `channel` (required), `enabled` (required)
- Answers: 200
- Name: `notificationSettings.set`

### `GET /me/org-dates`

The yearly dates on your day, in every workspace you are in: those of the seats you hold on each date, and those for everyone, from their heads up to the day itself.

- Query: `on` (required)
- Answers: 200
- Name: `orgDates.mine`

### `GET /me/papers-changed`

Meetings whose papers you may send (their organiser, or an admin) and were sent, in every workspace you are in today, next starting within 7 days, neither called off nor started (for a weekly meeting, its last week), with a paper you may open whose words changed since it was sent or since the people asked were last told it changed; soonest first. Only the 10 soonest such meetings with a sent paper you may open are checked. Each with how many papers changed, never which. An agent has none.

- Answers: 200
- Name: `meetingPapers.changedMine`

### `GET /me/papers-due`

The agenda items you present that still wait for their paper, in every workspace you are in today, from 7 days before their meeting’s papers deadline on: items with no document, of meetings neither called off nor started; a closed session item only if you may read it. Soonest deadline first. An agent has none.

- Answers: 200
- Name: `meetingAgenda.papersDueMine`

### `GET /me/papers-to-send`

Meetings whose papers you may send (their organiser, or an admin) and have not been sent, in every workspace you are in today, next starting within 7 days, neither called off nor started (for a weekly meeting, its last week), that carry a paper or an agenda item still waiting for its paper; soonest first. Each with how many papers you may open, and how many items wait and are late, a closed session item counted only if you may read it in full and never named, and how many people sending them would tell now (asked, not declined, a person in the workspace today, not you, and able to open at least one paper, that part left out while it has none). An agent has none.

- Answers: 200
- Name: `meetingPapers.toSendMine`

### `DELETE /me/push-pause`

Resume pushes now.

- Answers: 200
- Name: `pushPause.clear`

### `GET /me/push-pause`

Whether your pushes are paused for now, and until when.

- Answers: 200
- Name: `pushPause.get`

### `PUT /me/push-pause`

Pause pushes until a moment at most a week ahead. Notifications still reach your inbox; pushes start again by themselves.

- Body: `until` (required)
- Answers: 200
- Name: `pushPause.set`

### `DELETE /me/push-subscriptions`

Stop pushes to this device.

- Body: `endpoint` (required)
- Answers: 204
- Name: `pushSubscriptions.remove`

### `POST /me/push-subscriptions`

Take pushes on this device; a device someone else had moves to you.

- Body: `endpoint` (required)
- Answers: 204
- Name: `pushSubscriptions.add`

### `DELETE /me/quiet-hours`

No quiet hours: pushes arrive at any time again.

- Answers: 200
- Name: `quietHours.clear`

### `GET /me/quiet-hours`

Your quiet hours, when nothing pings your phone, or null for none.

- Answers: 200
- Name: `quietHours.get`

### `PUT /me/quiet-hours`

Set your quiet hours: from and until as clock times in your time zone; a stretch may run past midnight. Notifications still reach your inbox; only pushes are held back.

- Body: `from` (required), `until` (required), `zone` (required)
- Answers: 200
- Name: `quietHours.set`

### `GET /me/quorum-risks`

Meetings you organise, or run as an owner or admin, in every workspace in organization mode you are in, starting today or tomorrow on the meeting’s clock, where fewer voting seats said yes than quorum needs; from the answers so far, soonest first, at most 10. An agent has none.

- Answers: 200
- Name: `meetings.quorumRisks`

### `GET /me/resolutions`

Open written resolutions waiting on a seat you hold today, in every workspace in organization mode where you may answer: the seat has neither answered nor declared an interest. Soonest to close first, at most 10. An agent has none.

- Answers: 200
- Name: `resolutions.mine`

### `GET /me/risk-reviews`

Risks you own whose review day is on or before your day and that are not closed, in every workspace you are in, the longest waiting first, at most 20. An agent has none.

- Query: `on` (required)
- Answers: 200
- Name: `risks.reviewsMine`

### `GET /me/saved-replies`

Your saved replies, by name.

- Answers: 200
- Name: `savedReplies.list`

### `POST /me/saved-replies`

Keep words to use again, under a name. At most 50.

- Body: `title` (required), `body` (required)
- Answers: 200
- Name: `savedReplies.create`

### `DELETE /me/saved-replies/{replyId}`

Forget a saved reply.

- Answers: 204
- Name: `savedReplies.delete`

### `PATCH /me/saved-replies/{replyId}`

Change a saved reply’s name or words.

- Body: `title`, `body`
- Answers: 200
- Name: `savedReplies.update`

### `GET /me/signup-shifts`

The sign-up shifts you hold a place on (never a waitlist) on your day and the day after, in every workspace you are in, by day and then start time. An agent holds none.

- Query: `on` (required)
- Answers: 200
- Name: `signupSheets.mine`

### `GET /me/surveys`

Surveys you are asked and have not answered, still open, in every workspace you are in, the soonest closing first, at most 20. An agent has none.

- Answers: 200
- Name: `surveys.mine`

### `GET /me/time-off`

The days you are away, in order.

- Answers: 200
- Name: `timeOff.get`

### `PUT /me/time-off`

Set the days you are away, such as a holiday; kept each once and in order, and shown to the members of workspaces you share.

- Body: `days` (required)
- Answers: 200
- Name: `timeOff.set`

### `GET /me/tokens`

Your live personal access tokens, never their secrets, with when each was last used.

- Answers: 200
- Name: `tokens.list`

### `POST /me/tokens`

Make a personal access token, with your password: read only, or read and write. Its secret is in this answer and never again.

- Body: `name` (required), `write` (required), `password` (required), `lifetimeDays` (required), `workspaceIds`
- Answers: 201
- Name: `tokens.create`

### `DELETE /me/tokens/{tokenId}`

Revoke one of your tokens; the next request that carries it is refused.

- Answers: 204
- Name: `tokens.revoke`

## meetings

### `GET /workspaces/{workspaceId}/meetings`

Upcoming meetings, soonest first (and those that ended in the last half hour), or past and called-off ones, latest first; only one committee’s when asked.

- Query: `scope`, `committeeId`
- Answers: 200
- Name: `meetings.list`

### `POST /workspaces/{workspaceId}/meetings`

Schedule a meeting; the organiser is an attendee who has said yes.

- Body: `title` (required), `agenda`, `startsAt` (required), `durationMinutes`, `joinUrl`, `attendeeIds`, `timeZone`, `repeatCount`, `committeeId`
- Answers: 201
- Name: `meetings.create`

### `DELETE /workspaces/{workspaceId}/meetings/{meetingId}`

Delete a meeting you organise.

- Answers: 204
- Name: `meetings.delete`

### `PATCH /workspaces/{workspaceId}/meetings/{meetingId}`

Change a meeting you organise, or call it off. A new title or agenda takes its notice off the public record, to be published again by choice; a new time alone keeps it up.

- Body: `title`, `agenda`, `startsAt`, `durationMinutes`, `joinUrl`, `timeZone`, `repeatCount`, `committeeId`
- Answers: 200
- Name: `meetings.update`

### `GET /workspaces/{workspaceId}/meetings/{meetingId}/actions-arising`

Actions from the last meeting: the follow-ups in the notes of the latest earlier meeting in the workspace whose notes hold any, one of the same title first, each with its issue as it stands now (open, done or canceled, its assignee, and whether it was done after that meeting ended). An issue on a private board you are not on reads only as hidden; a key no issue has any more reads as missing. Counts leave out cancelled, hidden and missing ones. Null `previous` when no earlier meeting has follow-ups.

- Answers: 200
- Name: `meetingActions.arising`

### `GET /workspaces/{workspaceId}/meetings/{meetingId}/agenda`

A meeting’s agenda in order, each item with when it starts; an item’s document shows only if you may open it, and a closed session item’s title, notes, presenter and document only to members and up.

- Answers: 200
- Name: `meetingAgenda.list`

### `PUT /workspaces/{workspaceId}/meetings/{meetingId}/agenda`

Set a meeting’s agenda, in order, at most 30 items, replacing the one before: for its organiser or an admin, never an agent. A presenter must be in the workspace; a document must be a published one of the workspace you may open. An item is marked closed only in organization mode (400 closed_needs_organization; one already closed may stay so) and never also as a consent item (400 closed_not_consent); an editor who may not read closed items edits no agenda that has or would have one (403 closed_needs_member). An item sent back with its id and no document keeps a document you may not open, and stays taken out of the consent agenda while it stays on it. `papersDueOn` sets the day the papers are due, on or before the meeting’s day (400 papers_due_after_meeting), null clears it, and left out it stays as it was.

- Body: `papersDueOn`, `items` (required)
- Answers: 200
- Name: `meetingAgenda.set`

### `PUT /workspaces/{workspaceId}/meetings/{meetingId}/agenda/{itemId}/paper`

Link the document an agenda item rests on, change it, or take it off (`documentId` null): for the item’s presenter, and for whoever sets the agenda (its organiser or an admin); never an agent (403), anyone else (403 not_presenter), or someone who may not read a closed session item in full (403 closed_needs_member, whoever presents it). Not for a meeting called off (409 meeting_canceled) or started, for a weekly meeting its last week (409 meeting_started). The document must be a published one of the workspace you may open (400 agenda_document_not_found, agenda_document_is_draft); one linked that you may not open stays unless you name another (403 agenda_document_hidden). The meeting’s papers list is left as it is. The same document again changes nothing. When it is not the organiser who adds it, the organiser hears once for each document, a closed item named only by its meeting. An item of another meeting, or none, is a 404. Answers with the agenda as it now stands.

- Body: `documentId` (required)
- Answers: 200
- Name: `meetingAgenda.setPaper`

### `POST /workspaces/{workspaceId}/meetings/{meetingId}/agenda/{itemId}/pull`

Take an item off the consent agenda to discuss it: any member who takes part in motions, never a guest or an agent; not for a cancelled meeting (409 meeting_canceled). 409 not_consent for an item not on it; 409 consent_moved once a motion to adopt the consent agenda stands. Taking out an item already taken out changes nothing. Answers with the agenda as it now stands.

- Answers: 200
- Name: `meetingAgenda.pull`

### `POST /workspaces/{workspaceId}/meetings/{meetingId}/agenda/consent-motion`

Move one motion to adopt the consent agenda, in organization mode, as the holder of a voting seat, through the same checks as any motion. Robis writes its words in your language, listing the consent items not taken out, in order. 409 consent_empty with none; 409 consent_moved while one stands (not failed or withdrawn); 409 consent_too_long when the list is longer than a motion holds. It is then seconded, debated and voted on like any motion, and never amended. Answers with the agenda as it now stands.

- Body: `seatId`
- Answers: 201
- Name: `meetingAgenda.moveConsent`

### `GET /workspaces/{workspaceId}/meetings/{meetingId}/agenda/previous`

The agenda of the meeting before, to copy into this one’s: the items of the latest earlier meeting in the workspace that has any, one of the same title first; null `from` when there is none. Without documents, and without a presenter no longer in the workspace; closed session items only for whoever may read them. Nothing is saved. For the meeting’s organiser or an admin, never an agent.

- Answers: 200
- Name: `meetingAgenda.previous`

### `POST /workspaces/{workspaceId}/meetings/{meetingId}/agenda/step`

Run the agenda in the meeting: `start` starts the first item (409 agenda_running once any has started); `next` ends the running item and starts the next not yet started, or only ends it after the last; `finish` ends the running item and starts none; both need one running (409 agenda_not_running); `reset` clears every item’s times. For the meeting’s organiser or an admin, never an agent; not for a cancelled meeting (409 meeting_canceled) or one without items (409 agenda_empty). Answers with the agenda as it now stands.

- Body: `action` (required)
- Answers: 200
- Name: `meetingAgenda.step`

### `PUT /workspaces/{workspaceId}/meetings/{meetingId}/attendance`

Mark a member present at the meeting, or not: the chair’s. Quorum is counted from it.

- Body: `userId` (required), `present` (required)
- Answers: 200
- Name: `motions.attendance`

### `POST /workspaces/{workspaceId}/meetings/{meetingId}/check-in`

Check yourself in with the code the chair shows the room, and be marked present: a person in the workspace, never an agent. Spaces, dashes and small letters in the code are ignored. 400 wrong_code for a code that is not this meeting’s, 409 check_in_closed when check-in is not open (closed, or three hours gone), 429 too_many_codes after five wrong codes for one meeting.

- Body: `code` (required)
- Answers: 200
- Name: `motions.checkIn`

### `POST /workspaces/{workspaceId}/meetings/{meetingId}/check-in/close`

Close self check-in: the chair’s. The code stops working; whoever checked in stays present.

- Answers: 200
- Name: `motions.checkInClose`

### `POST /workspaces/{workspaceId}/meetings/{meetingId}/check-in/open`

Open self check-in, or open it again: the chair’s. Answers with a new six-character code, given only this once (Robis keeps a hash of it), to show the room, and when it stops working (three hours on). Opening again replaces the code; the old one stops working. 409 meeting_canceled for a meeting called off.

- Answers: 201
- Name: `motions.checkInOpen`

### `GET /workspaces/{workspaceId}/meetings/{meetingId}/interest-hints`

The agenda items (title or notes) and papers (title) of a meeting that mention a name you watch for in your own register of interests, for you alone. None where organization mode is off, and none for a guest, an observer or an agent.

- Answers: 200
- Name: `interests.meetingHints`

### `GET /workspaces/{workspaceId}/meetings/{meetingId}/minutes`

A meeting’s minutes, if drafted: their state, document, approval and every approved version, with the check run again as they are read.

- Answers: 200
- Name: `minutes.get`

### `POST /workspaces/{workspaceId}/meetings/{meetingId}/minutes`

Draft the meeting’s minutes: a text document written from the record (date, attendance with apologies, absent voting seat holders by name and the seats that voted by proxy (seat and proxy, never the instructions), quorum, and whether it was called at short notice when the workspace asks for days of notice, agenda with its items numbered, notes, motions and decisions, then any written resolutions that passed, failed or lapsed since the last meeting, with their counts and never their notes) in your language. The chair’s; once per meeting (409 minutes_exist).

- Answers: 201
- Name: `minutes.draft`

### `GET /workspaces/{workspaceId}/meetings/{meetingId}/motions`

A meeting’s motions, oldest first, with who is present, quorum and the reader’s voting seats. A secret ballot shows only how many have voted while open, and only totals once closed; fewer than three votes show no totals.

- Answers: 200
- Name: `motions.list`

### `POST /workspaces/{workspaceId}/meetings/{meetingId}/motions`

Move a motion, as the holder of a voting seat, with its text; or an amendment, naming the motion in debate it amends (its words replace the motion’s if adopted); or a motion to approve or correct minutes of an earlier meeting, whose words Robis writes (400 motion_text_generated if text is given; 409 not_a_later_meeting, minutes_not_submitted, minutes_not_approved, minutes_motion_open).

- Body: `seatId`, `text`, `parentMotionId`, `minutes`
- Answers: 201
- Name: `motions.create`

### `GET /workspaces/{workspaceId}/meetings/{meetingId}/notes`

A meeting’s notes, who last saved them and when, and whether you may write them.

- Answers: 200
- Name: `meetings.notes`

### `PUT /workspaces/{workspaceId}/meetings/{meetingId}/notes`

Save a meeting’s notes, for anyone in it. With the time they were read, a save over someone else’s since is refused, not lost.

- Body: `notes` (required), `basedOn` (required)
- Answers: 200
- Name: `meetings.saveNotes`

### `PUT /workspaces/{workspaceId}/meetings/{meetingId}/notice`

Put a meeting’s notice on the workspace’s public record, or take it off: its title, start and time zone, whether it is online, and its agenda as written, never the join link. For its organiser or an admin; publishing needs a person (not an agent) with a confirmed email address, the record on and the meeting not cancelled. Taking it off works at any time. Already as asked changes nothing. A new title or agenda, or the record turned off, takes it off too.

- Body: `published` (required)
- Answers: 200
- Name: `meetings.notice`

### `GET /workspaces/{workspaceId}/meetings/{meetingId}/papers`

A meeting’s papers in order, each with whether you have read it and how many have (for its words as they are now), whether its words changed since you read it, your own note and the notes others shared on it, leaving out any document you may not open.

- Answers: 200
- Name: `meetingPapers.list`

### `PUT /workspaces/{workspaceId}/meetings/{meetingId}/papers`

Set a meeting’s papers, in order, at most 20: for its organiser or an admin. Each must be a published document of the workspace you may open. Papers kept keep their reads; a paper taken off loses them.

- Body: `documentIds` (required)
- Answers: 200
- Name: `meetingPapers.set`

### `PUT /workspaces/{workspaceId}/meetings/{meetingId}/papers/{documentId}/note`

Save your own notes on a paper, at most 4000 characters; blank clears them. Unshared, only you read them. Shared, the others who may open the paper read them under it (people, not agents), at most 50 a paper, newest first; shared = false makes them yours alone again at once, and leaving shared out keeps the choice as it was, and leaving text out changes only the sharing (nothing when there is no note). Notes are in no workspace export, trail or realtime event. For people who may open the paper, not agents.

- Body: `text`, `shared`
- Answers: 200
- Name: `meetingPapers.note`

### `DELETE /workspaces/{workspaceId}/meetings/{meetingId}/papers/{documentId}/read`

Take back your mark that a paper was read. Not marked changes nothing.

- Answers: 204
- Name: `meetingPapers.unread`

### `POST /workspaces/{workspaceId}/meetings/{meetingId}/papers/{documentId}/read`

Mark a paper as read by you, for its words as they are now. Already marked for the same words changes nothing; marked before its words changed, it is read again for the new words.

- Answers: 204
- Name: `meetingPapers.read`

### `POST /workspaces/{workspaceId}/meetings/{meetingId}/papers/{documentId}/tell-changed`

Tell the people asked to a meeting that one of its papers changed since the papers were sent, in the inbox and by email, naming the meeting and the paper: the people sending tells (not declined, still in the workspace, not you), but only those who may open that paper. For whoever may send the papers, never an agent, while the meeting stands and has not started. Once for each version of the words; then the paper no longer shows as changed since sent. 404 for a paper not on the meeting or one you may not open; 409 papers_not_sent before the papers were sent, paper_not_changed when its words are as sent (or it was added after sending), no_recipients when nobody would be told, and then it still shows as changed.

- Answers: 200
- Name: `meetingPapers.tellChanged`

### `POST /workspaces/{workspaceId}/meetings/{meetingId}/papers/send`

Tell the people asked to a meeting, who have not declined and are still in the workspace, that its papers are ready, in the inbox and by email, each with how many they may open; nobody who may open none is told. For its organiser or an admin, never an agent, while the meeting has papers, stands and has not started (for a weekly meeting, its last week); once every 24 hours. 409 no_recipients when nobody would be told, and then the wait does not start. The told count is everyone it was for, whatever their own notice settings.

- Answers: 200
- Name: `meetingPapers.send`

### `POST /workspaces/{workspaceId}/meetings/{meetingId}/proxies`

Appoint a proxy for a voting seat you hold on the meeting’s day: another person who holds a voting seat that day, never yourself, a guest or an agent (400 proxy_self, bad_proxy), with optional instructions of up to 500 characters, read only by you, the proxy, and owners and admins. One per seat per meeting (409 proxy_exists: change it instead). 409 proxies_off unless the workspace allows proxies, meeting_over once the meeting has ended.

- Body: `seatId`, `proxyUserId` (required), `instructions`
- Answers: 201
- Name: `motions.proxyAppoint`

### `DELETE /workspaces/{workspaceId}/meetings/{meetingId}/proxies/{seatId}`

Revoke the proxy for a voting seat you hold, until the seat has voted on any of the meeting’s motions (409 proxy_locked). Allowed even while proxies are turned off.

- Answers: 200
- Name: `motions.proxyRevoke`

### `PUT /workspaces/{workspaceId}/meetings/{meetingId}/proxies/{seatId}`

Change the proxy for a voting seat you hold, or their instructions, until the seat has voted on any of the meeting’s motions (409 proxy_locked). 404 when the seat has no proxy here.

- Body: `proxyUserId` (required), `instructions`
- Answers: 200
- Name: `motions.proxyChange`

### `POST /workspaces/{workspaceId}/meetings/{meetingId}/response`

Say whether you are coming.

- Body: `response` (required)
- Answers: 200
- Name: `meetings.respond`

### `POST /workspaces/{workspaceId}/meetings/import`

Schedule the meetings in an .ics file, invitees matched to the roster by address; what cannot be taken is listed with why.

- Body: the file itself, as `text/calendar`
- Query: `timeZone`
- Answers: 201
- Name: `meetings.import`

## members

### `GET /workspaces/{workspaceId}/members`

A workspace's members, in the order they joined.

- Answers: 200
- Name: `members.list`

### `POST /workspaces/{workspaceId}/members`

Invite someone by username (201, the invitation) or by address (202, sent whether or not it has an account).

- Body: `email`, `username`, `role` (required)
- Answers: 201, 202
- Name: `members.invite`

### `DELETE /workspaces/{workspaceId}/members/{userId}`

Remove a member, within your own authority.

- Answers: 204
- Name: `members.remove`

### `PATCH /workspaces/{workspaceId}/members/{userId}`

Change a member's role, within your own authority.

- Body: `role` (required)
- Answers: 200
- Name: `members.setRole`

### `POST /workspaces/{workspaceId}/members/{userId}/handover`

Hand on what a member holds, each piece to a teammate or to nobody, through the usual write paths, and post an optional handover note on the feed. Pieces the asker may not change, or that are no longer theirs, are skipped and reported.

- Body: `issues`, `decisions`, `meetings`, `note`
- Answers: 200
- Name: `members.handover`

### `GET /workspaces/{workspaceId}/members/{userId}/holdings`

What a member holds here before they leave or are removed: their open issues, the decisions they own with a day to look again, and the meetings they organise. For the member, or an admin who may remove them.

- Answers: 200
- Name: `members.holdings`

### `DELETE /workspaces/{workspaceId}/members/me`

Leave a workspace; the last owner cannot.

- Answers: 204
- Name: `members.leave`

## messages

### `DELETE /workspaces/{workspaceId}/messages/{messageId}`

Delete your own message, or as an admin, anyone's.

- Answers: 204
- Name: `messages.delete`

### `PATCH /workspaces/{workspaceId}/messages/{messageId}`

Change the words of your own message; it is marked as edited. Only its author may, admins included.

- Body: `body` (required)
- Answers: 200
- Name: `messages.update`

### `POST /workspaces/{workspaceId}/messages/{messageId}/answer-reminder`

On a room message of your own: be told in your inbox in an hour, in three, or tomorrow at 9:00 on your clock if nobody else has written in the room since. Setting it again replaces it.

- Body: `after` (required), `timeZone`
- Answers: 201
- Name: `answerReminders.set`

### `POST /workspaces/{workspaceId}/messages/{messageId}/ask`

Turn a chat message into an ask of one member, optionally needed by a day. They are told, and it waits in their Needs you. One open ask per message; a closed one is replaced.

- Body: `askedOfId` (required), `dueOn`
- Answers: 201
- Name: `asks.create`

### `DELETE /workspaces/{workspaceId}/messages/{messageId}/pin`

Take a pin off a message; members and up may, guests may not.

- Answers: 200
- Name: `messages.unpin`

### `PUT /workspaces/{workspaceId}/messages/{messageId}/pin`

Pin a message to its room for everyone in it; members and up may, guests may not.

- Answers: 200
- Name: `messages.pin`

### `POST /workspaces/{workspaceId}/messages/{messageId}/poll/close`

Close a poll you started, before its time; votes then stay as they are.

- Answers: 200
- Name: `roomPolls.close`

### `PUT /workspaces/{workspaceId}/messages/{messageId}/poll/vote`

Set your picks in a room poll while it is open: they replace any you had; none takes your vote back.

- Body: `optionIds` (required)
- Answers: 200
- Name: `roomPolls.vote`

### `DELETE /workspaces/{workspaceId}/messages/{messageId}/reactions/{reaction}`

Take your reaction off a chat message.

- Answers: 200
- Name: `messages.unreact`

### `PUT /workspaces/{workspaceId}/messages/{messageId}/reactions/{reaction}`

Add your reaction to a chat message; adding it twice is one.

- Answers: 200
- Name: `messages.react`

### `DELETE /workspaces/{workspaceId}/messages/{messageId}/save`

Take a message off your saved list.

- Answers: 204
- Name: `messages.unsave`

### `PUT /workspaces/{workspaceId}/messages/{messageId}/save`

Save a message to come back to; saving it twice is once. At most 200 here. Nobody else sees it.

- Answers: 204
- Name: `messages.save`

### `POST /workspaces/{workspaceId}/messages/broadcast`

Post the same words to several rooms at once, at most 10, each as a message of its own: all of them land, or none does. Words only; a room outside the workspace refuses the lot.

- Body: `body` (required), `channelIds` (required)
- Answers: 201
- Name: `messages.broadcast`

## milestones

### `DELETE /workspaces/{workspaceId}/milestones/{milestoneId}`

Delete a milestone; its issues stay on the board, in no milestone.

- Answers: 204
- Name: `milestones.remove`

### `PATCH /workspaces/{workspaceId}/milestones/{milestoneId}`

Rename a milestone, or move or clear the day it is aimed at.

- Body: `name`, `targetOn`
- Answers: 200
- Name: `milestones.update`

## minutes

### `GET /workspaces/{workspaceId}/minutes`

The workspace’s minutes, newest meeting first: what a motion at a later meeting may approve (submitted) or correct (approved).

- Answers: 200
- Name: `minutes.list`

### `POST /workspaces/{workspaceId}/minutes/{minutesId}/submit`

Submit drafted minutes for approval at a later meeting: the chair’s. Their text is hashed and their document turns read only (409 minutes_submitted to any write) until a motion approves them or the chair takes them back to draft. Refused at a cancelled meeting (409 meeting_canceled).

- Answers: 200
- Name: `minutes.submit`

### `POST /workspaces/{workspaceId}/minutes/{minutesId}/withdraw`

Take submitted minutes back to draft, to edit them again: the chair’s, and not while a motion on them is open (409 minutes_motion_open).

- Answers: 200
- Name: `minutes.withdraw`

## motions

### `POST /workspaces/{workspaceId}/motions/{motionId}/close`

Close the vote: the chair’s. A voice vote or show of hands needs the totals counted, at most one vote per voting seat present that has not declared an interest; a roll call or secret ballot is counted from the votes cast, and closes only with quorum. A secret ballot with fewer than three ballots is refused (409 too_few_ballots): void it instead. Adopted (more yes than no) becomes a decided decision linked to the meeting.

- Body: `totals`
- Answers: 200
- Name: `motions.close`

### `POST /workspaces/{workspaceId}/motions/{motionId}/debate`

Open debate on a seconded motion: the chair’s.

- Answers: 200
- Name: `motions.debate`

### `POST /workspaces/{workspaceId}/motions/{motionId}/interests`

Declare an interest (a conflict of interest) on an open motion for a voting seat you hold, with an optional note of up to 280 characters; you need not be marked present. It is kept for good and shown to everyone who reads the meeting, and the seat does not vote on the motion (a vote from it is 409 declared_interest). 409 already_voted for a seat that has voted on it, already_declared for a second declaration, not_open once the motion is settled.

- Body: `seatId`, `note`
- Answers: 200
- Name: `motions.declareInterest`

### `POST /workspaces/{workspaceId}/motions/{motionId}/proxy-votes`

Vote once for a seat whose proxy you hold at this meeting, in a roll call or secret ballot, apart from your own seat’s vote. Only while proxies are allowed (409 proxies_off), you are marked present, and the seat’s holder is not (409 holder_present). A seat that declared an interest does not vote (409 declared_interest); your own seat’s declaration does not stop it. 403 not_your_proxy when you do not hold its proxy here.

- Body: `seatId` (required), `vote` (required)
- Answers: 200
- Name: `motions.castByProxy`

### `POST /workspaces/{workspaceId}/motions/{motionId}/second`

Second a motion, as the holder of a voting seat other than the one that moved it.

- Body: `seatId`
- Answers: 200
- Name: `motions.second`

### `POST /workspaces/{workspaceId}/motions/{motionId}/void`

Void the vote under way: the chair’s. Its votes, ballots and totals are deleted unread, and the motion goes back to debate, where the vote may be called again.

- Answers: 200
- Name: `motions.void`

### `POST /workspaces/{workspaceId}/motions/{motionId}/vote`

Call the vote on a motion in debate, by a method: the chair’s. Refused (409 no_quorum, with the reason) without quorum, and (409 amendment_open) while an amendment on it is open.

- Body: `method` (required)
- Answers: 200
- Name: `motions.openVote`

### `POST /workspaces/{workspaceId}/motions/{motionId}/votes`

Vote once for a voting seat you hold, in a roll call or secret ballot. A roll call records the seat’s vote; a secret ballot records only that the seat voted, and adds the vote to the totals.

- Body: `seatId`, `vote` (required)
- Answers: 200
- Name: `motions.cast`

### `POST /workspaces/{workspaceId}/motions/{motionId}/withdraw`

Withdraw a motion before its vote: by the holder of the seat that moved it, or the chair. Its open amendments go with it.

- Answers: 200
- Name: `motions.withdraw`

## mutes

### `DELETE /workspaces/{workspaceId}/mutes/{userId}`

Show someone’s posts on your Everyone feed again.

- Answers: 204
- Name: `follows.unmute`

### `PUT /workspaces/{workspaceId}/mutes/{userId}`

Hide someone’s posts from your Everyone feed. Nobody is told.

- Answers: 204
- Name: `follows.mute`

## my-year

### `GET /workspaces/{workspaceId}/my-year`

Your own year here, for the year in review: each day with something done, issues finished and opened, comments, messages, documents and posts, and the projects you finished most in. Your calendar (an IANA time zone, UTC if left out); this year if no year is given. Only ever your own.

- Query: `year`, `tz`
- Answers: 200
- Name: `profiles.myYear`

## notifications

### `GET /notifications`

Your last 100 notifications, newest first (one back from a snooze counts from then), with how many are unread; snoozed ones are listed but not counted.

- Query: `unread`
- Answers: 200
- Name: `notifications.list`

### `DELETE /notifications/{notificationId}`

Dismiss a notification.

- Answers: 204
- Name: `notifications.delete`

### `POST /notifications/{notificationId}/read`

Mark one notification read.

- Answers: 200
- Name: `notifications.read`

### `PUT /notifications/{notificationId}/snooze`

Put a notification off until a time up to 90 days ahead, back as unread then; null brings it back now.

- Body: `until` (required)
- Answers: 200
- Name: `notifications.snooze`

### `POST /notifications/read-all`

Mark every notification read.

- Answers: 200
- Name: `notifications.readAll`

## org-dates

### `GET /workspaces/{workspaceId}/org-dates`

The organization calendar’s yearly dates, those in use soonest first, then the archived; each with its next day and who holds its seat then.

- Answers: 200
- Name: `orgDates.list`

### `POST /workspaces/{workspaceId}/org-dates`

Add a yearly date: its name, its rule, and if wanted a heads up so many days before, a seat it belongs to (the whole workspace unless told) and notes.

- Body: `name` (required), `rule` (required), `leadDays`, `seatId`, `notes`
- Answers: 201
- Name: `orgDates.create`

### `PATCH /workspaces/{workspaceId}/org-dates/{dateId}`

Change a yearly date’s name, rule, heads up, seat or notes; an archived date stays as it was.

- Body: `name`, `rule`, `leadDays`, `seatId`, `notes`
- Answers: 200
- Name: `orgDates.update`

### `POST /workspaces/{workspaceId}/org-dates/{dateId}/archive`

Archive a yearly date: it is kept, and lands on nobody’s day from now on.

- Answers: 200
- Name: `orgDates.archive`

## organization

### `PUT /workspaces/{workspaceId}/organization`

Turn organization mode on or off (workspace:update; never an agent). On offers seats and their binders, handovers, motions and votes, minutes and the organization calendar together, and turns the Social extras pack off unless an owner already chose. With a template (on only), adds its seats, each with a binder, its yearly dates and its quorum, skipping any already there by name. Off hides them and deletes nothing.

- Body: `on` (required), `template`
- Answers: 200
- Name: `organization.set`

### `PUT /workspaces/{workspaceId}/organization/meeting-notice`

Set the days of notice a meeting asks for under the body’s own rules, 1 to 60, or null for none (workspace:update; never an agent; organization mode only). Robis then marks a meeting called with fewer days’ notice, counted from when it was made or last moved to its start; it never stops one.

- Body: `days` (required)
- Answers: 200
- Name: `organization.meetingNotice`

### `PUT /workspaces/{workspaceId}/organization/proxies`

Allow proxies, or stop allowing them (workspace:update; never an agent; organization mode only). Allowed, the holder of a voting seat may appoint another holder to cast the seat’s vote at a meeting they cannot attend. Off by default; turning it off stops new appointments and proxy votes, and takes back no vote already cast.

- Body: `allow` (required)
- Answers: 200
- Name: `organization.proxies`

## people

### `GET /workspaces/{workspaceId}/people/{userId}`

A member's profile here: title, what they are working on, recent activity the viewer may read, and the images they shared.

- Answers: 200
- Name: `profiles.get`

### `GET /workspaces/{workspaceId}/people/{userId}/activity-days`

How much someone did here each day of the last year, of the kinds the viewer may read, on the viewer’s calendar (an IANA time zone, UTC if left out). Only days with something in them.

- Query: `tz`
- Answers: 200
- Name: `profiles.activityDays`

### `GET /workspaces/{workspaceId}/people/{userId}/activity-on`

What someone did here on one day, of the kinds the viewer may read, newest first: the day picked on their year, on the viewer’s calendar (an IANA time zone, UTC if left out).

- Query: `day` (required), `tz`
- Answers: 200
- Name: `profiles.activityOn`

### `GET /workspaces/{workspaceId}/people/{userId}/highlights`

The stories someone keeps on their profile, newest kept first.

- Answers: 200
- Name: `stories.highlights`

### `PATCH /workspaces/{workspaceId}/people/me`

Change your title, what you are working on, your bio, where you work, study and are, your website and intro, or whether the Feed may celebrate you, in this workspace.

- Body: `title`, `workingOn`, `bio`, `pronouns`, `company`, `school`, `location`, `website`, `links`, `intro`, `celebrate`
- Answers: 200
- Name: `profiles.update`

### `DELETE /workspaces/{workspaceId}/people/me/cover`

Remove the cover photo from your profile here.

- Answers: 204
- Name: `profiles.removeCover`

### `PUT /workspaces/{workspaceId}/people/me/cover`

Set the cover photo on your profile here; re-encoded and stripped of metadata.

- Body: the file itself, as `image/*`
- Answers: 200
- Name: `profiles.setCover`

## plans

### `POST /workspaces/{workspaceId}/plans/draft`

Draft a project plan from a description of an app and the members building it: tasks, who does each, what waits for what, and when. Files nothing.

- Body: `description` (required), `platform`, `answers`, `people`, `extras`
- Answers: 200
- Name: `plans.draft`

## post-comments

### `DELETE /workspaces/{workspaceId}/post-comments/{commentId}`

Take down your comment, or as an admin, any.

- Answers: 204
- Name: `posts.deleteComment`

## posts

### `POST /workspaces/{workspaceId}/posts`

Post a few words to the feed, with a poll of two to four answers if you like.

- Body: `body` (required), `poll`
- Answers: 201
- Name: `posts.create`

### `DELETE /workspaces/{workspaceId}/posts/{postId}`

Take down your post, or as an admin, any.

- Answers: 204
- Name: `posts.delete`

### `PATCH /workspaces/{workspaceId}/posts/{postId}`

Change your post's words, or a photo's caption (empty clears it).

- Body: `body` (required)
- Answers: 200
- Name: `posts.update`

### `GET /workspaces/{workspaceId}/posts/{postId}/comments`

A post's comments, oldest first.

- Answers: 200
- Name: `posts.comments`

### `POST /workspaces/{workspaceId}/posts/{postId}/comments`

Comment on a post.

- Body: `body` (required)
- Answers: 201
- Name: `posts.comment`

### `DELETE /workspaces/{workspaceId}/posts/{postId}/reactions/{reaction}`

Take back a reaction.

- Answers: 204
- Name: `posts.unreact`

### `PUT /workspaces/{workspaceId}/posts/{postId}/reactions/{reaction}`

React to a post: celebrate, helpful, support, thanks or insightful.

- Answers: 204
- Name: `posts.react`

### `DELETE /workspaces/{workspaceId}/posts/{postId}/save`

Take a post off your saved ones; one never saved is the same.

- Answers: 204
- Name: `posts.unsave`

### `PUT /workspaces/{workspaceId}/posts/{postId}/save`

Save a post for later, under the feed’s Saved tab; only you see it.

- Answers: 204
- Name: `posts.save`

### `DELETE /workspaces/{workspaceId}/posts/{postId}/vote`

Take back your vote in a post’s poll; nothing to take back is the same.

- Answers: 204
- Name: `posts.unvote`

### `PUT /workspaces/{workspaceId}/posts/{postId}/vote`

Vote in a post’s poll, or change your vote; one each.

- Body: `optionId` (required)
- Answers: 200
- Name: `posts.vote`

### `POST /workspaces/{workspaceId}/posts/photo`

Post a photo to the feed; re-encoded and stripped of metadata, within the workspace’s storage. Add words with posts.update. An X-Robis-Meme-Caption header (URI-encoded, up to 80 characters) draws it across the photo as a meme.

- Body: the file itself, as `image/*`
- Answers: 201
- Name: `posts.createPhoto`

## private-boards

### `GET /workspaces/{workspaceId}/private-boards`

The workspace’s private boards, by name only, with how many people are on each and whether you are. Admins only; nothing on them is read here.

- Answers: 200
- Name: `privateBoards.list`

### `POST /workspaces/{workspaceId}/private-boards/{projectId}/join`

Add yourself to a private board, as an admin. Recorded, and shown to the board’s people.

- Answers: 200
- Name: `privateBoards.join`

## project-updates

### `DELETE /workspaces/{workspaceId}/project-updates/{updateId}`

Take down an update you wrote, or as an admin, any.

- Answers: 204
- Name: `projectUpdates.remove`

### `GET /workspaces/{workspaceId}/project-updates/latest`

Each board’s latest written update from the last thirty days, for the feed.

- Answers: 200
- Name: `projectUpdates.latest`

## projects

### `GET /workspaces/{workspaceId}/projects`

A workspace's projects you may read, oldest first, each with its count of open issues: a private board you are not on is left out, an admin's list included.

- Answers: 200
- Name: `projects.list`

### `POST /workspaces/{workspaceId}/projects`

Make a project; its key is derived from the name unless given.

- Body: `name` (required), `key`, `description`, `template`, `boardTemplateId`, `private`
- Answers: 201
- Name: `projects.create`

### `DELETE /workspaces/{workspaceId}/projects/{projectId}`

Delete a project and its issues.

- Answers: 204
- Name: `projects.delete`

### `GET /workspaces/{workspaceId}/projects/{projectId}`

One project.

- Answers: 200
- Name: `projects.get`

### `PATCH /workspaces/{workspaceId}/projects/{projectId}`

Rename a project, change its description, archive it, turn its triage inbox on or off, set how many cards each column should hold, have a parent close once every sub-issue is done, turn automatic cycles on, off or to another schedule (turning them on plans the current cycle and those ahead at once), have issues left untouched in To do for 30, 60, 90 or 180 days cancelled by themselves (counted from when it is turned on), choose whether the board estimates in time, points or sizes (every issue keeps its minutes and points either way), or give the board its own response times per priority (null follows the workspace’s).

- Body: `name`, `description`, `archived`, `triageEnabled`, `triageRota`, `wipLimits`, `closeParentWhenDone`, `cycleWeeks`, `cycleCooldownDays`, `cycleStartsOn`, `cyclesAhead`, `cycleAutoRollover`, `cycleTimeZone`, `autoCloseAfterDays`, `autoCloseOlderToo`, `estimateScale`, `resolveTargets`, `requireApproval`, `approverIds`
- Answers: 200
- Name: `projects.update`

### `GET /workspaces/{workspaceId}/projects/{projectId}/asked-for`

How many times each issue on a board was asked for again: issues from any board marked a copy of it, in triage or from their own page. Only issues with one or more.

- Answers: 200
- Name: `triage.askedFor`

### `GET /workspaces/{workspaceId}/projects/{projectId}/blocked`

The issues on a board that still wait on an issue not yet done or canceled, and the open links touching the board.

- Answers: 200
- Name: `projects.blocked`

### `POST /workspaces/{workspaceId}/projects/{projectId}/board-template`

Save a board as a template: its open issues (title, description, priority, labels) and whether it uses triage. A snapshot; the board is not changed.

- Body: `name` (required), `description`
- Answers: 201
- Name: `boardTemplates.save`

### `GET /workspaces/{workspaceId}/projects/{projectId}/cycles`

A board’s cycles, earliest first, each with how many of its issues are done.

- Answers: 200
- Name: `cycles.list`

### `POST /workspaces/{workspaceId}/projects/{projectId}/cycles`

Plan a cycle on a board: a name and the days it runs, at most eight weeks.

- Body: `name` (required), `startsOn` (required), `endsOn` (required), `timeZone`
- Answers: 201
- Name: `cycles.create`

### `GET /workspaces/{workspaceId}/projects/{projectId}/dependencies`

The boards this board waits on and the boards waiting on it, each with its open issues, latest health and milestone days, and this board’s next milestone day.

- Answers: 200
- Name: `boardDependencies.list`

### `POST /workspaces/{workspaceId}/projects/{projectId}/dependencies`

Have this board wait on another board in the workspace. Adding it again changes nothing; a board never waits on itself, and a link that would make a loop is refused.

- Body: `blockerId` (required)
- Answers: 201
- Name: `boardDependencies.add`

### `DELETE /workspaces/{workspaceId}/projects/{projectId}/dependencies/{otherId}`

Remove the link between this board and another, whichever of the two waits on the other.

- Answers: 200
- Name: `boardDependencies.remove`

### `GET /workspaces/{workspaceId}/projects/{projectId}/email-in`

A board's email address, for workspace admins: whether it is on, the address and where the Worker posts its mail, or null before it was first turned on; and the workspace's domain. Never the signing secret.

- Answers: 200
- Name: `emailIn.get`

### `POST /workspaces/{workspaceId}/projects/{projectId}/email-in/disable`

Turn the board's email address off: mail sent to it is refused until it is on again.

- Answers: 200
- Name: `emailIn.disable`

### `POST /workspaces/{workspaceId}/projects/{projectId}/email-in/enable`

Turn the board's email address on. The first time makes the address and the signing secret, shown once; after that, the address and secret it had work again.

- Answers: 200
- Name: `emailIn.enable`

### `POST /workspaces/{workspaceId}/projects/{projectId}/email-in/rotate`

Give the board a new address, hook and signing secret, shown once. The old ones stop working at once.

- Answers: 200
- Name: `emailIn.rotate`

### `GET /workspaces/{workspaceId}/projects/{projectId}/feedback-ideas`

The ideas sent through a board's feedback page, newest first whatever their votes, a page at a time with a cursor for the next, each with its votes (all, and in the last 24 hours) and the issue it is linked to. The address someone left is shown to the workspace's admins only.

- Query: `cursor`
- Answers: 200
- Name: `ideas.ideas`

### `DELETE /workspaces/{workspaceId}/projects/{projectId}/feedback-ideas/{ideaId}`

Delete an idea for good, with its votes and the address left with it. The issue it filed stays.

- Answers: 204
- Name: `ideas.deleteIdea`

### `PATCH /workspaces/{workspaceId}/projects/{projectId}/feedback-ideas/{ideaId}`

Show an idea on the public page or hide it, change the words the page shows, or link it to an issue by its key (null unlinks). Shown only as plain text, without web or mail addresses; once its issue is done, the page says it has shipped.

- Body: `state`, `title`, `details`, `issueKey`
- Answers: 200
- Name: `ideas.updateIdea`

### `GET /workspaces/{workspaceId}/projects/{projectId}/feedback-page`

A board's public feedback page, for its admins: whether it is on and its address, or null before it was first turned on; and the address of the workspace's What’s new widget, or null while its public changelog is off. While the board's triage is off or it is archived, the page is closed whatever this says.

- Answers: 200
- Name: `ideas.page`

### `POST /workspaces/{workspaceId}/projects/{projectId}/feedback-page/disable`

Turn the feedback page off: its address answers not found until it is on again.

- Answers: 200
- Name: `ideas.disable`

### `POST /workspaces/{workspaceId}/projects/{projectId}/feedback-page/enable`

Turn the feedback page on. The first time makes its address; after that, the address it had works again.

- Answers: 200
- Name: `ideas.enable`

### `POST /workspaces/{workspaceId}/projects/{projectId}/feedback-page/rotate`

Give the feedback page a new address. The old one stops working at once.

- Answers: 200
- Name: `ideas.rotate`

### `GET /workspaces/{workspaceId}/projects/{projectId}/fields`

A board’s own fields in their order, each with how many of its issues have a value for it.

- Answers: 200
- Name: `boardFields.list`

### `POST /workspaces/{workspaceId}/projects/{projectId}/fields`

Add a field to a board, last in its order: text, number, select, multi select, date, person, checkbox or link. Names are unique on a board whatever their case; at most 25 a board, 2 of them on its cards. A required field must have a value before an issue moves to Done (400 field_required).

- Body: `name` (required), `kind` (required), `description`, `options`, `min`, `max`, `required`, `onCard`, `typeIds`
- Answers: 201
- Name: `boardFields.create`

### `PUT /workspaces/{workspaceId}/projects/{projectId}/fields/order`

Put a board’s fields in a new order: every one of them, each once, first to last.

- Body: `fieldIds` (required)
- Answers: 200
- Name: `boardFields.reorder`

### `GET /workspaces/{workspaceId}/projects/{projectId}/graph`

The issues on a board that wait on another or hold one up, the issues they are linked to on other boards, and each link, at most a few hundred issues.

- Answers: 200
- Name: `projects.graph`

### `GET /workspaces/{workspaceId}/projects/{projectId}/hill`

The board’s hill: each milestone (or, with none, each open parent issue) with where it stands from 0 to 100, where it stood a week ago, and the latest moves.

- Answers: 200
- Name: `hillCharts.get`

### `POST /workspaces/{workspaceId}/projects/{projectId}/hill`

Place one of the board’s milestones or open parent issues on its hill. Each move is kept; one to where it already stands changes nothing.

- Body: `kind` (required), `subjectId` (required), `position` (required)
- Answers: 201
- Name: `hillCharts.move`

### `POST /workspaces/{workspaceId}/projects/{projectId}/import/csv`

Import issues from a CSV file whose first row names its columns (title, description, status, priority, labels, id).

- Body: the file itself, as `text/csv`
- Answers: 200
- Name: `imports.csv`

### `POST /workspaces/{workspaceId}/projects/{projectId}/import/github`

Import a GitHub repository's issues (not its pull requests), with labels and comments. The token, for a private repository or a higher rate limit, is used for this import alone and never kept.

- Body: `repo` (required), `token`
- Answers: 200
- Name: `imports.github`

### `POST /workspaces/{workspaceId}/projects/{projectId}/import/jira`

Import a Jira Cloud project's issues (up to 5000), with labels, comments, assignees who are members here, due days, story points, sub-tasks and links. The token is used for this import alone and never kept.

- Body: `site` (required), `email` (required), `apiToken` (required), `projectKey` (required)
- Answers: 200
- Name: `imports.jira`

### `POST /workspaces/{workspaceId}/projects/{projectId}/import/jira/preview`

A Jira Cloud project’s name and about how many issues it has, before importing. The token is used for this request alone and never kept.

- Body: `site` (required), `email` (required), `apiToken` (required), `projectKey` (required)
- Answers: 200
- Name: `imports.jiraPreview`

### `POST /workspaces/{workspaceId}/projects/{projectId}/import/linear`

Import a Linear team's issues (up to 5000), with labels, comments, assignees who are members here, due days, estimates, sub-issues and links. The key is used for this import alone and never kept.

- Body: `apiKey` (required), `teamId` (required)
- Answers: 200
- Name: `imports.linear`

### `POST /workspaces/{workspaceId}/projects/{projectId}/import/linear/teams`

The Linear teams a personal API key can read, each with how many issues it has. The key is used for this request alone and never kept.

- Body: `apiKey` (required)
- Answers: 200
- Name: `imports.linearTeams`

### `POST /workspaces/{workspaceId}/projects/{projectId}/import/robis`

Import the issues of a Robis workspace export, with their labels and comments, into this board, and its decisions, with their options, into this workspace.

- Body: the file itself, as `application/zip`
- Answers: 200
- Name: `imports.robis`

### `PUT /workspaces/{workspaceId}/projects/{projectId}/issue-types`

Say which types a board uses: those named, or every type for none. Issues already there keep the type they have.

- Body: `typeIds` (required)
- Answers: 200
- Name: `issueTypes.forBoard`

### `GET /workspaces/{workspaceId}/projects/{projectId}/issues`

A page of a project's issues, newest first, with a cursor for the next.

- Query: `status`, `assigneeId`, `priority`, `labelId`, `cycleId`, `releaseId`, `milestoneId`, `customerId`, `type`, `carried`, `stuck`, `blocked`, `due`, `estimate`, `awaiting`, `today`, `limit`, `cursor`, `field`, `fieldValue`
- Answers: 200
- Name: `issues.list`

### `POST /workspaces/{workspaceId}/projects/{projectId}/issues`

File an issue; it takes the next number in its project.

- Body: `id`, `title` (required), `description`, `status`, `priority`, `assigneeId`, `dueOn`, `estimateMinutes`, `estimatePoints`, `parentId`, `typeId`, `position`, `triage`, `fields`, `labelIds`, `riskId`
- Answers: 201
- Name: `issues.create`

### `GET /workspaces/{workspaceId}/projects/{projectId}/milestones`

A board’s milestones, in its order, each with how many of its issues are done out of all (the cancelled left out).

- Answers: 200
- Name: `milestones.list`

### `POST /workspaces/{workspaceId}/projects/{projectId}/milestones`

Add a milestone to a board, last in its order: a name and, if wanted, its day.

- Body: `name` (required), `targetOn`
- Answers: 201
- Name: `milestones.create`

### `PUT /workspaces/{workspaceId}/projects/{projectId}/milestones/order`

Put a board’s milestones in a new order: every one of them, each once, first to last.

- Body: `milestoneIds` (required)
- Answers: 200
- Name: `milestones.reorder`

### `GET /workspaces/{workspaceId}/projects/{projectId}/people`

Who is on a board, whether it is private, and who changed who may read it. On a public board the list grants nothing more than the workspace has.

- Answers: 200
- Name: `boardPeople.list`

### `POST /workspaces/{workspaceId}/projects/{projectId}/people`

Add someone in the workspace to a board: a member, a guest or an agent. On a private board they are the only ones who read it.

- Body: `userId` (required)
- Answers: 200
- Name: `boardPeople.add`

### `DELETE /workspaces/{workspaceId}/projects/{projectId}/people/{userId}`

Take someone off a board, or leave it yourself. The last person on a private board stays.

- Answers: 200
- Name: `boardPeople.remove`

### `POST /workspaces/{workspaceId}/projects/{projectId}/plans`

File a plan on a board in one step: an issue, its tasks as sub-issues with assignees, estimates and due days, and blocked-by links between them; refused if the links make a loop, and with 409 if a plan with the same planId is already filed.

- Body: `planId`, `title` (required), `description`, `dueOn`, `tasks` (required)
- Answers: 201
- Name: `plans.create`

### `PUT /workspaces/{workspaceId}/projects/{projectId}/privacy`

Make a board private, keeping on it whoever is named (and you), or public again. Admins only; recorded, and shown to the board’s people. Made private, its documents’ public links are turned off and whoever is not on it stops following it and its documents.

- Body: `private` (required), `keep`
- Answers: 200
- Name: `boardPeople.setPrivacy`

### `GET /workspaces/{workspaceId}/projects/{projectId}/privacy/would-lose`

Before a public board is made private: everyone who has touched it (filed, been given, said something on or watched its issues, or watched the board) and is not on it, so would stop reading it, and what it shows outside the workspace. Admins only.

- Answers: 200
- Name: `boardPeople.wouldLose`

### `GET /workspaces/{workspaceId}/projects/{projectId}/repeats`

A board’s repeating issues, soonest first, with when each is next filed.

- Answers: 200
- Name: `repeats.list`

### `POST /workspaces/{workspaceId}/projects/{projectId}/repeats`

File an issue on this board on a schedule: daily, on weekdays, weekly on a day or monthly on a date, at an hour on your clock.

- Body: `title` (required), `description` (required), `priority` (required), `assigneeId` (required), `cadence` (required), `weekday` (required), `monthDay` (required), `hour` (required), `timeZone` (required)
- Answers: 201
- Name: `repeats.create`

### `GET /workspaces/{workspaceId}/projects/{projectId}/report`

A board’s report for a period (its life so far unless from and to are given): milestones, decisions made, issues finished counted by label and type, cycles planned against finished, retrospectives with their Try next cards, and what is open now. Never a count per person.

- Query: `from`, `to`
- Answers: 200
- Name: `projects.report`

### `GET /workspaces/{workspaceId}/projects/{projectId}/request-form`

A project's public request form, for its admins: its words, whether it is on and its address, or null before it was first turned on. While the project's triage is off or it is archived, the form is closed whatever this says.

- Answers: 200
- Name: `requestForms.get`

### `PATCH /workspaces/{workspaceId}/projects/{projectId}/request-form`

Change the form's title or the few lines above it: plain text, no web or mail addresses.

- Body: `title`, `intro`
- Answers: 200
- Name: `requestForms.update`

### `POST /workspaces/{workspaceId}/projects/{projectId}/request-form/disable`

Turn the request form off: its address answers not found until it is on again.

- Answers: 200
- Name: `requestForms.disable`

### `POST /workspaces/{workspaceId}/projects/{projectId}/request-form/enable`

Turn the request form on. The first time makes its address; after that, the address it had works again.

- Answers: 200
- Name: `requestForms.enable`

### `POST /workspaces/{workspaceId}/projects/{projectId}/request-form/rotate`

Give the form a new address. The old one stops working at once.

- Answers: 200
- Name: `requestForms.rotate`

### `GET /workspaces/{workspaceId}/projects/{projectId}/retros`

A board’s retrospectives, one per cycle or milestone, newest first.

- Answers: 200
- Name: `retros.list`

### `POST /workspaces/{workspaceId}/projects/{projectId}/retros`

Start the retrospective for one of the board’s cycles or milestones. A second for the same one is refused.

- Body: `subjectKind` (required), `subjectId` (required)
- Answers: 201
- Name: `retros.create`

### `GET /workspaces/{workspaceId}/projects/{projectId}/rewind`

A board as it was at a past moment, rebuilt from the audit trail: its issues, their columns, titles and the fields the trail recorded, from when each is known, and whether the trail it was rebuilt from verifies.

- Query: `at` (required)
- Answers: 200
- Name: `projects.rewind`

### `GET /workspaces/{workspaceId}/projects/{projectId}/rewind/changes`

How many changes a board had each day (UTC) of a period, for Rewind’s timeline: its life so far unless from and to are given.

- Query: `from`, `to`
- Answers: 200
- Name: `projects.rewindChanges`

### `GET /workspaces/{workspaceId}/projects/{projectId}/states`

A board’s own statuses, by category and then their order, each with how many issues are in it.

- Answers: 200
- Name: `boardStates.list`

### `POST /workspaces/{workspaceId}/projects/{projectId}/states`

Add a status of the board’s own inside one of the five, last among that one’s; names are unique on a board whatever their case, at most 30 a board.

- Body: `category` (required), `name` (required), `colour` (required)
- Answers: 201
- Name: `boardStates.create`

### `PUT /workspaces/{workspaceId}/projects/{projectId}/states/order`

Put one category’s statuses of the board’s own in a new order: every one of them, each once, first to last.

- Body: `category` (required), `stateIds` (required)
- Answers: 200
- Name: `boardStates.reorder`

### `GET /workspaces/{workspaceId}/projects/{projectId}/time`

The time logged on a board’s issues between two days, oldest first, for an export: day, person, issue, minutes and note.

- Query: `from` (required), `to` (required)
- Answers: 200
- Name: `time.forBoard`

### `GET /workspaces/{workspaceId}/projects/{projectId}/triage`

A project's triage inbox, oldest first: issues waiting for someone to decide. Snoozed ones only with snoozed=yes.

- Query: `snoozed`
- Answers: 200
- Name: `triage.list`

### `GET /workspaces/{workspaceId}/projects/{projectId}/update-draft`

The weekly status draft waiting on a board, if any, for those who may write updates.

- Answers: 200
- Name: `updateDrafts.current`

### `POST /workspaces/{workspaceId}/projects/{projectId}/update-draft`

Write a status draft from the board’s last seven days, to today: what shipped, slipped, is blocked and was started, with a suggested health. Replaces the one waiting, if any. Nothing is posted.

- Body: `today`
- Answers: 201
- Name: `updateDrafts.prepare`

### `GET /workspaces/{workspaceId}/projects/{projectId}/updates`

A board’s written updates, newest first, the latest twenty.

- Answers: 200
- Name: `projectUpdates.list`

### `POST /workspaces/{workspaceId}/projects/{projectId}/updates`

Write how a board is going, and whether it is on track, at risk or off track.

- Body: `health` (required), `body` (required)
- Answers: 201
- Name: `projectUpdates.create`

### `GET /workspaces/{workspaceId}/projects/{projectId}/views`

A project's saved board views, by name.

- Answers: 200
- Name: `savedViews.list`

### `POST /workspaces/{workspaceId}/projects/{projectId}/views`

Name and keep a board filter and layout; names are unique in a project whatever their case, and so are filter and layout together.

- Body: `name` (required), `filter` (required), `layout`
- Answers: 201
- Name: `savedViews.create`

### `DELETE /workspaces/{workspaceId}/projects/{projectId}/watch`

Stop watching a board.

- Answers: 200
- Name: `projects.unwatch`

### `GET /workspaces/{workspaceId}/projects/{projectId}/watch`

Whether you watch this board: told of each issue that arrives on it.

- Answers: 200
- Name: `projects.watching`

### `PUT /workspaces/{workspaceId}/projects/{projectId}/watch`

Watch a board: be told of each issue filed straight onto it or accepted from its triage.

- Answers: 200
- Name: `projects.watch`

## proof

### `DELETE /workspaces/{workspaceId}/proof`

Take your page down: its address answers 410 from then on, and the summary and signature are deleted.

- Answers: 204
- Name: `proofs.unpublish`

### `GET /workspaces/{workspaceId}/proof`

Your own proof of work page in this workspace while it is up, or null; and whether this server can sign one (publishing is off until it has a signing key).

- Answers: 200
- Name: `proofs.mine`

### `POST /workspaces/{workspaceId}/proof`

Publish a signed summary of your own contribution record for a period as a public page: your name and handle, the workspace’s name, the period and each category’s count, never a title or a teammate. Stored as it is now, so the page never shows later work. Publishing again replaces your page, at a new address. 503 proof_signing_off without a signing key; 403 proof_off_here where the workspace has turned pages off; 422 proof_not_valid when the summary would not read back (a name too long).

- Body: `from` (required), `to` (required), `timeZone` (required), `listed`
- Answers: 201
- Name: `proofs.publish`

## proof-pages-enabled

### `PUT /workspaces/{workspaceId}/proof-pages-enabled`

Let members publish proof of work pages naming this workspace, or not; admins and owners. Off takes every page here down (they answer 410) and refuses new ones.

- Body: `enabled` (required)
- Answers: 200
- Name: `workspaces.setProofPagesEnabled`

## proposals

### `GET /proposals/mine`

Changes waiting for you to approve or decline, across every workspace you may see into: those you were asked, those anyone who may edit issues may answer, and all of them for an admin. Oldest first, at most fifty a workspace.

- Answers: 200
- Name: `proposals.mine`

### `GET /workspaces/{workspaceId}/proposals/{proposalId}`

One proposal, as it stands.

- Answers: 200
- Name: `proposals.get`

### `POST /workspaces/{workspaceId}/proposals/{proposalId}/approve`

Approve a proposal: its change is made as you, through the same writes as your own edit, with the agent named as delegate.

- Answers: 200
- Name: `proposals.approve`

### `POST /workspaces/{workspaceId}/proposals/{proposalId}/decline`

Decline a proposal, with a reason if you like; nothing changes.

- Body: `reason`
- Answers: 200
- Name: `proposals.decline`

## public

### `GET /public/changelog/{token}`

A workspace’s public changelog, for anyone with the address: each published release’s title, the day it shipped and its notes, newest first, nothing more.

- Answers: 200
- Name: `releaseNotes.changelog`

### `GET /public/documents/{token}`

A document shared by link, for anyone with the address: its title, its text as it reads now, when it last changed, and the workspace’s name if its editors chose to show it. Nothing else. Not found for any address that is not a live link.

- Answers: 200
- Name: `publicDocuments.read`

### `GET /public/feedback/{token}`

A feedback page, for anyone with its address: the names of its board and workspace, and the ideas its team chose to show with their votes, nothing more. Not found for any address that is not a page that is on.

- Answers: 200
- Name: `ideas.public`

### `POST /public/feedback/{token}/ideas`

Post an idea, without an account: it waits in the board's triage and is not shown on the page until a member shows it. Always 201 with the same answer once accepted, even for one taken for a script's, which is not kept. 404 for any address that is not a page that is on; 429 past the limits.

- Body: `title` (required), `details`, `email`, `website`, `startedAt` (required)
- Answers: 201
- Name: `ideas.post`

### `POST /public/feedback/{token}/ideas/{ideaId}/vote`

Vote for an idea on the page, or take the vote back, with a pass from this page (`ideas.pass`). One vote per pass's voter, kept only as a salted hash. Says the idea's votes now and whether this browser's is among them. 403 for a pass that is not this page's, too new or over a day old; 404, the same for a page and an idea that are not there; 429 once an idea or the page has had many new votes in the hour.

- Body: `pass` (required), `vote` (required)
- Answers: 200
- Name: `ideas.vote`

### `POST /public/feedback/{token}/voter-pass`

A voting pass for this browser: signed by the API, naming the page, good for votes from a few seconds after it is made until a day after. Send the last pass this browser had to keep its voter, so it stays one voter. 404 for any address that is not a page that is on; 429 past one network's limit.

- Body: `previous`
- Answers: 200
- Name: `ideas.pass`

### `POST /public/invite-requests`

Ask for an invite code without an account: an address and, optionally, a line about yourself. Always 202 with the same answer, asked before or not.

- Body: `email` (required), `note`, `website`
- Answers: 202
- Name: `invites.ask`

### `POST /public/plan`

Try the project planner without an account: a draft plan from a short description, with its tasks, what waits for what, the critical path and the questions it would ask. Files nothing and keeps nothing; 503 when the model is not answering.

- Body: `description` (required)
- Answers: 200
- Name: `public.plan`

### `GET /public/proof-keys`

The public keys that check proof of work files, by key id: the one new pages are signed with and any retired ones still listed. Also served at /.well-known/robis-proof-keys.json.

- Answers: 200
- Name: `proofs.keys`

### `GET /public/proofs/{slug}`

A published proof of work page, for anyone with the address: the summary as it was signed, and the file to download. 404 for an address that never was a page, 410 for one taken down.

- Answers: 200
- Name: `proofs.public`

### `POST /public/proofs/check`

Check a downloaded proof of work file: whether its summary is exactly what one of this server’s keys signed. Says nothing about the work beyond what the summary says. key_retired: signed by a retired key after its notAfter.

- Body: `file`
- Answers: 200
- Name: `proofs.check`

### `GET /public/record/{token}`

An organization’s public record, for anyone with the address: its name, the notices of its upcoming meetings that their organisers published (soonest first, never a join link), its adopted main motions by seat, its approved minutes as approved with their hash and signature, and its decided decisions not on a private board, newest first, at most 100 of each. Not found for any address that is not a live page.

- Answers: 200
- Name: `publicRecord.public`

### `GET /public/record/{token}/verify/{kind}/{id}`

Check one item on a public record again: approved minutes against their hash and signature, or a decided decision against the hash its audit event holds. Not found for anything not on the page.

- Answers: 200
- Name: `publicRecord.verify`

### `GET /public/release-notes/{token}`

A published release’s notes, for anyone with the address: its title, the day it shipped and its notes, nothing more. Not found for any address that is not a live page.

- Answers: 200
- Name: `releaseNotes.public`

### `GET /public/request-forms/{token}`

A request form, for anyone with its address: its title and intro, and the names of its project and workspace, nothing more. Not found for any address that is not a form that is on.

- Answers: 200
- Name: `requestForms.public`

### `POST /public/request-forms/{token}`

Send a request through a form, without an account: it waits in the project's triage. Always 201 with the same answer once accepted, even for a request taken for a script's, which is not kept. 404 for any address that is not a form that is on; 429 past the limits.

- Body: `title` (required), `details`, `email`, `website`, `startedAt` (required)
- Answers: 201
- Name: `requestForms.send`

### `POST /public/similar`

Try the duplicate finder without an account: the issues from a fixed public sample that a title may repeat, with their scores and the threshold. Reads no workspace and keeps nothing; 503 when the model is not answering.

- Body: `title` (required)
- Answers: 200
- Name: `public.similar`

## public-record

### `GET /workspaces/{workspaceId}/public-record`

Whether this workspace’s record is public, and the page’s address while it is. Owners only.

- Answers: 200
- Name: `publicRecord.get`

### `PUT /workspaces/{workspaceId}/public-record`

Turn the public record on or off; owners with a confirmed email address only. On puts adopted motions, approved minutes, decided decisions not on a private board and the meeting notices organisers chose to publish on a page anyone with its address reads; already on, the address stays. Off answers not found at that address at once and takes every meeting notice down; on again makes a new one and publishes no notice until an organiser does again.

- Body: `enabled` (required)
- Answers: 200
- Name: `publicRecord.set`

### `GET /workspaces/{workspaceId}/public-record/preview`

How many adopted motions, approved minutes, decided decisions and upcoming meeting notices the public record lists, or would list if turned on now: the same reads as the page, so the numbers match it. Owners only; changes nothing.

- Answers: 200
- Name: `publicRecord.preview`

### `POST /workspaces/{workspaceId}/public-record/renew`

Give the public record a new address while it is on; owners with a confirmed email address only. The old address answers not found at once, as does every check under it. Conflict while the record is off.

- Answers: 200
- Name: `publicRecord.renew`

## push

### `GET /push/key`

The server's public push key, or null when web push is not set up.

- Answers: 200
- Name: `push.key`

## quorum-rule

### `PUT /workspaces/{workspaceId}/quorum-rule`

Set the workspace’s quorum: a majority of voting seats, a number of them, or a share (a percentage). Admins and owners.

- Body: `rule` (required)
- Answers: 200
- Name: `motions.quorumRule`

## reimbursement-settings

### `GET /workspaces/{workspaceId}/reimbursement-settings`

The approving seats in order, each with who holds it today, the first also the paying seat; whether it is the default chain; and the currency requests start in.

- Answers: 200
- Name: `reimbursements.settings`

### `PUT /workspaces/{workspaceId}/reimbursement-settings`

Set the approving seats in order (the first also pays) and the currency requests start in. Requests already submitted keep the chain they were submitted with.

- Body: `seatIds` (required), `currency` (required)
- Answers: 200
- Name: `reimbursements.setSettings`

## reimbursements

### `GET /workspaces/{workspaceId}/reimbursements`

Reimbursement requests: your own (`mine`), those waiting for you to decide (`queue`), or every one you may read (`all`), newest first, filtered by status and the day spent.

- Query: `view`, `state`, `from`, `to`
- Answers: 200
- Name: `reimbursements.list`

### `POST /workspaces/{workspaceId}/reimbursements`

Start a request as a draft: what it was for, the amount in cents in one of the allowed currencies, and the day it was spent. Add its receipts, then submit it.

- Body: `purpose` (required), `amountMinor` (required), `currency` (required), `spentOn` (required), `budgetLineId`
- Answers: 201
- Name: `reimbursements.create`

### `GET /workspaces/{workspaceId}/reimbursements/{requestId}`

One request, with its steps and receipts, and what you may do with it now.

- Answers: 200
- Name: `reimbursements.get`

### `PATCH /workspaces/{workspaceId}/reimbursements/{requestId}`

Change your draft, or a request sent back to you, before submitting it again.

- Body: `purpose`, `amountMinor`, `currency`, `spentOn`, `budgetLineId`
- Answers: 200
- Name: `reimbursements.update`

### `POST /workspaces/{workspaceId}/reimbursements/{requestId}/approve`

Approve the step a request waits on, as its seat’s holder today (or an admin where they may not), for the amount and currency you saw: a request changed since is refused with 409.

- Body: `amountMinor` (required), `currency` (required)
- Answers: 200
- Name: `reimbursements.approve`

### `PUT /workspaces/{workspaceId}/reimbursements/{requestId}/budget-line`

Set or clear the budget line a request counts against: a spending line of a budget in use. An owner or admin or an approving seat, at any time; its requester while it is a draft or sent back.

- Body: `budgetLineId` (required)
- Answers: 200
- Name: `reimbursements.setBudgetLine`

### `POST /workspaces/{workspaceId}/reimbursements/{requestId}/paid`

Record an approved request as paid on a day, as the holder of the paying seat (the first in its chain), or an admin where they may not. Robis moves no money.

- Body: `paidOn` (required)
- Answers: 200
- Name: `reimbursements.markPaid`

### `POST /workspaces/{workspaceId}/reimbursements/{requestId}/receipts`

Add a receipt to your draft or a request sent back to you: an image (re-encoded without its metadata) or a PDF (rewritten without its metadata, scripts and embedded files), up to 8 MB, within the workspace's storage limit. `name` is the file name a PDF downloads under.

- Body: the file itself, as `image/* or application/pdf`
- Query: `name`
- Answers: 201
- Name: `reimbursements.addReceipt`

### `DELETE /workspaces/{workspaceId}/reimbursements/{requestId}/receipts/{receiptId}`

Take a receipt off your draft or a request sent back to you.

- Answers: 204
- Name: `reimbursements.removeReceipt`

### `POST /workspaces/{workspaceId}/reimbursements/{requestId}/send-back`

Send a request back to its requester with a reason, as the holder of the seat it waits on (or an admin where they may not).

- Body: `reason` (required)
- Answers: 200
- Name: `reimbursements.sendBack`

### `POST /workspaces/{workspaceId}/reimbursements/{requestId}/submit`

Submit your request, with at least one receipt: it goes to the first approving seat, and starts the chain again when it was sent back.

- Answers: 200
- Name: `reimbursements.submit`

### `POST /workspaces/{workspaceId}/reimbursements/{requestId}/withdraw`

Withdraw your request, any time before it is approved.

- Answers: 200
- Name: `reimbursements.withdraw`

### `GET /workspaces/{workspaceId}/reimbursements/csv`

The approved and paid requests you may read as CSV, for a spreadsheet: amount, currency, purpose, day, status, requester and each approving seat with who held it. A cell that would be a formula is kept as text.

- Query: `state`, `from`, `to`
- Answers: 200
- Name: `reimbursements.csv`

## releases

### `GET /workspaces/{workspaceId}/releases`

The workspace’s releases: those still to ship by the day they are aimed at, then those shipped, latest first, each with how its issues stand.

- Answers: 200
- Name: `releases.list`

### `POST /workspaces/{workspaceId}/releases`

Plan a release: a name and, if it has one, the day it is aimed at.

- Body: `name` (required), `targetOn`, `timeZone`
- Answers: 201
- Name: `releases.create`

### `DELETE /workspaces/{workspaceId}/releases/{releaseId}`

Remove a release; its issues stay where they are, in no release.

- Answers: 204
- Name: `releases.remove`

### `GET /workspaces/{workspaceId}/releases/{releaseId}`

One release with its issues from every board, by board and number.

- Answers: 200
- Name: `releases.get`

### `PATCH /workspaces/{workspaceId}/releases/{releaseId}`

Rename a release or move its day, until it ships.

- Body: `name`, `targetOn`
- Answers: 200
- Name: `releases.update`

### `GET /workspaces/{workspaceId}/releases/{releaseId}/forecast`

When a release’s open issues are likely to be done: the days half and 85 in 100 of 2,000 simulated futures finish by, drawn from how many issues its boards finished each week over up to twelve weeks, and the chance of being done by the day it is aimed at.

- Query: `timeZone`
- Answers: 200
- Name: `releases.forecast`

### `DELETE /workspaces/{workspaceId}/releases/{releaseId}/publication`

Take a release’s public page down: its address answers not found at once.

- Answers: 204
- Name: `releases.unpublish`

### `GET /workspaces/{workspaceId}/releases/{releaseId}/publication`

A shipped release’s public page, if it has one, and the draft to start one from: its done issues’ titles, without keys or board names.

- Answers: 200
- Name: `releases.publication`

### `PUT /workspaces/{workspaceId}/releases/{releaseId}/publication`

Put a shipped release’s notes on a public page, or change what it says. Plain text, no web addresses; admins only. Publishing again after taking it down makes a new address.

- Body: `title` (required), `notes` (required)
- Answers: 200
- Name: `releases.publish`

### `POST /workspaces/{workspaceId}/releases/{releaseId}/ship`

Ship a release: stamp it and keep its notes, written from what was done in it. Once only.

- Answers: 200
- Name: `releases.ship`

## reminders

### `POST /workspaces/{workspaceId}/reminders`

Be reminded of an issue, a chat message or a space thread at a time up to 90 days ahead, in your own inbox.

- Body: `about` (required), `id` (required), `at` (required)
- Answers: 201
- Name: `reminders.create`

## repeats

### `DELETE /workspaces/{workspaceId}/repeats/{repeatId}`

Stop a repeat for good; the issues it filed stay.

- Answers: 204
- Name: `repeats.remove`

### `PATCH /workspaces/{workspaceId}/repeats/{repeatId}`

Pause, resume or change a repeat; its next run is worked out again.

- Body: `title`, `description`, `priority`, `assigneeId`, `cadence`, `weekday`, `monthDay`, `hour`, `timeZone`, `paused`
- Answers: 200
- Name: `repeats.update`

## resolutions

### `GET /workspaces/{workspaceId}/resolutions`

Every open written resolution, soonest to close first, then the latest closed, 50 in all. One whose closing time has passed is settled first.

- Answers: 200
- Name: `resolutions.list`

### `POST /workspaces/{workspaceId}/resolutions`

Propose a written resolution to the voting seats held now, which are fixed on it: by a holder of one, an owner or an admin. It passes when every seat that has not declared an interest agrees (unanimous), or when more than half of all its seats agree (majority), and closes between an hour and 30 days from now. 409 no_voting_seats when nobody holds one; 400 closing_time for a time out of range. The holders are told.

- Body: `text` (required), `note`, `rule` (required), `closesAt` (required)
- Answers: 201
- Name: `resolutions.create`

### `GET /workspaces/{workspaceId}/resolutions/{resolutionId}`

One written resolution, settled first if its closing time has passed.

- Answers: 200
- Name: `resolutions.get`

### `POST /workspaces/{workspaceId}/resolutions/{resolutionId}/answers`

Answer for a seat fixed on an open resolution that you hold today (Agree, Disagree or Abstain), or change its answer; or declare an interest for it instead, with a note of up to 280 characters, kept for good and clearing any answer. Settles it at once when the outcome is clear: passed, it becomes a decided decision. 409 declared_interest for a seat that declared, not_open once settled, closed when its closing time has passed (it is settled then).

- Answers: 200
- Name: `resolutions.answer`

### `POST /workspaces/{workspaceId}/resolutions/{resolutionId}/withdraw`

Withdraw an open written resolution: its proposer’s, an owner’s or an admin’s. It is kept, read only.

- Answers: 200
- Name: `resolutions.withdraw`

## resolve-targets

### `PUT /workspaces/{workspaceId}/resolve-targets`

Set how long an open issue of each priority may take to resolve, in hours; a priority left out has no target. Admins only.

- Body: `targets` (required)
- Answers: 200
- Name: `workspaces.setResolveTargets`

## retros

### `GET /workspaces/{workspaceId}/retros/{retroId}`

One retrospective with its cards, their +1s and what each became.

- Answers: 200
- Name: `retros.get`

### `POST /workspaces/{workspaceId}/retros/{retroId}/cards`

Add a card to a column of an open retrospective.

- Body: `column` (required), `body` (required)
- Answers: 201
- Name: `retros.addCard`

### `POST /workspaces/{workspaceId}/retros/{retroId}/cards/{cardId}/decision`

Propose a decision from a card, which then links to it.

- Answers: 201
- Name: `retros.cardToDecision`

### `POST /workspaces/{workspaceId}/retros/{retroId}/cards/{cardId}/issue`

File an issue on the retrospective’s board from a card, which then links to it.

- Answers: 201
- Name: `retros.cardToIssue`

### `PUT /workspaces/{workspaceId}/retros/{retroId}/cards/{cardId}/vote`

+1 a card, once per person, or take the +1 back, while the retrospective is open.

- Body: `voted` (required)
- Answers: 200
- Name: `retros.vote`

### `POST /workspaces/{workspaceId}/retros/{retroId}/close`

Close a retrospective: from then on it is read only.

- Answers: 200
- Name: `retros.close`

## risks

### `GET /workspaces/{workspaceId}/risks`

A workspace’s risks, the highest score (likelihood times impact) first, then the soonest review day, at most 500. Filtered by status (`standing` is every status but closed) and owner.

- Query: `status`, `ownerId`
- Answers: 200
- Name: `risks.list`

### `POST /workspaces/{workspaceId}/risks`

Add a risk to the register: a title, its likelihood and impact from 1 to 5, and if wanted a description, an owner (a person in the workspace), what is done about it, a status (open unless said) and a day to review it. For members, admins and owners; an owner other than you is told.

- Body: `title` (required), `description`, `likelihood` (required), `impact` (required), `ownerId`, `mitigation`, `status`, `reviewOn`
- Answers: 201
- Name: `risks.create`

### `GET /workspaces/{workspaceId}/risks/{riskId}`

One risk, with its owner, what is done about it and its review day, and the issues that reduce it (at most 50, oldest link first). An issue on a private board the reader is not on says only that it is hidden.

- Answers: 200
- Name: `risks.get`

### `PATCH /workspaces/{workspaceId}/risks/{riskId}`

Change a risk: any of its fields. Closing it records when; opening it again clears that. A new owner other than you is told.

- Body: `title`, `description`, `likelihood`, `impact`, `ownerId`, `mitigation`, `status`, `reviewOn`
- Answers: 200
- Name: `risks.update`

### `POST /workspaces/{workspaceId}/risks/{riskId}/issues`

Link an issue that reduces the risk: one of this workspace you can open, or 404. Linking one already linked changes nothing. 50 issues at most to a risk. For members, admins and owners.

- Body: `issueId` (required)
- Answers: 204
- Name: `risks.linkIssue`

### `DELETE /workspaces/{workspaceId}/risks/{riskId}/issues/{issueId}`

Take an issue off the risk; the issue itself stays. One not linked, or one you cannot open, changes nothing. For members, admins and owners.

- Answers: 204
- Name: `risks.unlinkIssue`

## sapha

### `DELETE /workspaces/{workspaceId}/sapha/conversations`

Clear every conversation the asker has had with Sapha here, for good.

- Answers: 204
- Name: `sapha.forgetAll`

### `GET /workspaces/{workspaceId}/sapha/conversations`

The asker’s conversations with Sapha here, most recent first.

- Answers: 200
- Name: `sapha.conversations`

### `POST /workspaces/{workspaceId}/sapha/conversations`

Start a conversation with Sapha: what is asked, and the turn Sapha will answer, worked out by the worker.

- Body: `text` (required)
- Answers: 201
- Name: `sapha.start`

### `DELETE /workspaces/{workspaceId}/sapha/conversations/{conversationId}`

Clear one conversation, for good.

- Answers: 204
- Name: `sapha.forget`

### `GET /workspaces/{workspaceId}/sapha/conversations/{conversationId}`

A conversation, oldest turn first: what was asked, and each answer with the steps Sapha took, the changes it proposes and the issues it looked at.

- Answers: 200
- Name: `sapha.conversation`

### `POST /workspaces/{workspaceId}/sapha/conversations/{conversationId}/messages`

Say more in a conversation; Sapha answers with what was said before in mind.

- Body: `text` (required)
- Answers: 201
- Name: `sapha.say`

## saved-messages

### `GET /workspaces/{workspaceId}/saved-messages`

The messages you saved here, the latest saved first.

- Answers: 200
- Name: `savedMessages.list`

## scheduled

### `GET /workspaces/{workspaceId}/scheduled`

Your messages waiting to be sent in this workspace, soonest first.

- Answers: 200
- Name: `scheduledMessages.list`

### `DELETE /workspaces/{workspaceId}/scheduled/{scheduledId}`

Cancel one of your scheduled messages; it is never sent.

- Answers: 200
- Name: `scheduledMessages.delete`

### `POST /workspaces/{workspaceId}/scheduled/{scheduledId}/send`

Send one of your scheduled messages now instead of later.

- Answers: 200
- Name: `scheduledMessages.sendNow`

## search

### `GET /workspaces/{workspaceId}/search`

Issues, documents, comments, chat, space threads and replies, and meetings matching a query, best first; one kind with type (thread includes replies), more with limit. Filters typed in q (from:@name, assignee:@name, in:#room, on:KEY, is:open|done, before:/after:YYYY-MM-DD, during:today|week|month) narrow it; with filters alone, the newest first.

- Query: `q`, `type`, `limit`, `timeZone`
- Answers: 200
- Name: `search.workspace`

## seat-owner

### `PUT /workspaces/{workspaceId}/seat-owner`

Give an issue, decision or document to a seat, or take it back with null; whoever may change the item may. It is then shown as owned by the seat’s holder, whoever that is.

- Body: `kind` (required), `id` (required), `seatId` (required)
- Answers: 200
- Name: `seats.setOwner`

## seats

### `GET /workspaces/{workspaceId}/seats`

The workspace’s seats, those in use first by name, then the archived; each with who holds it today and until when.

- Answers: 200
- Name: `seats.list`

### `POST /workspaces/{workspaceId}/seats`

Add a seat: its name, and if wanted what it is for, its duties, whether it votes, how long a term runs (12 months unless told) and the most years in a row one person may hold it (no limit unless told). Its binder is made with it, from the binder template.

- Body: `name` (required), `description`, `duties`, `voting`, `termMonths`, `limitYears`
- Answers: 201
- Name: `seats.create`

### `GET /workspaces/{workspaceId}/seats/{seatId}`

One seat: what it is for, its duties, who holds it, its terms past and to come, its binder, its handovers, and what it owns that the reader may read.

- Answers: 200
- Name: `seats.get`

### `PATCH /workspaces/{workspaceId}/seats/{seatId}`

Change a seat’s name, what it is for, its duties, whether it votes, how long a term runs, or its limit of years in a row (null for none); terms already set keep their days.

- Body: `name`, `description`, `duties`, `voting`, `termMonths`, `limitYears`
- Answers: 200
- Name: `seats.update`

### `POST /workspaces/{workspaceId}/seats/{seatId}/archive`

Archive a seat nobody holds now or later: it is kept with its terms and what it owns, and has no holder.

- Answers: 200
- Name: `seats.archive`

### `POST /workspaces/{workspaceId}/seats/{seatId}/handovers`

Open a handover from the seat’s current holder by hand. Name the incoming member to start their term the day after (refused with 409 past_term_limit where that carries them past the seat’s limit, unless pastLimit is true); whether the outgoing holder is made a guest at the end is off unless chosen. Robis opens one by itself two weeks before a term ends.

- Body: `incomingUserId`, `removeAccess`, `pastLimit`
- Answers: 201
- Name: `seatHandovers.open`

### `GET /workspaces/{workspaceId}/seats/{seatId}/handovers/{handoverId}`

One handover: its days, both holders, its checklist, the letter and the retrospective, and what the reader may do.

- Answers: 200
- Name: `seatHandovers.get`

### `PATCH /workspaces/{workspaceId}/seats/{seatId}/handovers/{handoverId}`

Choose whether the outgoing holder is made a guest when an open handover completes. An admin or owner keeps their role either way.

- Body: `removeAccess` (required)
- Answers: 200
- Name: `seatHandovers.update`

### `POST /workspaces/{workspaceId}/seats/{seatId}/handovers/{handoverId}/cancel`

Cancel an open handover. Robis does not open another for the same term by itself.

- Answers: 200
- Name: `seatHandovers.cancel`

### `PUT /workspaces/{workspaceId}/seats/{seatId}/handovers/{handoverId}/items/{itemId}`

Tick a line of an open handover’s checklist, or untick it.

- Body: `done` (required)
- Answers: 200
- Name: `seatHandovers.tick`

### `POST /workspaces/{workspaceId}/seats/{seatId}/handovers/{handoverId}/letter`

The outgoing holder’s letter to the next one: what went well, what to stop, what to watch. It becomes a document owned by the seat, edited like any other from then on.

- Body: `wentWell` (required), `stop` (required), `watch` (required)
- Answers: 201
- Name: `seatHandovers.writeLetter`

### `PUT /workspaces/{workspaceId}/seats/{seatId}/handovers/{handoverId}/retro`

Link a retrospective to an open handover: one already started, by id, or one started now for a board’s cycle or milestone, with the rules of any retrospective.

- Body: `retroId`, `subjectKind`, `subjectId`
- Answers: 200
- Name: `seatHandovers.setRetro`

### `POST /workspaces/{workspaceId}/seats/{seatId}/move`

Move a seat in use one place up or down the list, swapping with the seat in use next to it. Refused with 409 for an archived seat, or one already at that end.

- Body: `direction` (required)
- Answers: 200
- Name: `seats.move`

### `POST /workspaces/{workspaceId}/seats/{seatId}/terms`

Give a seat to a member from a day (today unless told) to a day (a usual term on unless told). A term running then ends the day before; one that would overlap otherwise is refused with 409. On a seat with a limit, a term that carries the member’s back-to-back terms on to or past the day the limit is reached is refused with 409 past_term_limit, unless pastLimit is true: Robis records the exception, and whether one is allowed is for the body’s own rules. What the seat owns moves to them with no change to it.

- Body: `userId` (required), `startsOn`, `endsOn`, `pastLimit`
- Answers: 201
- Name: `seats.startTerm`

### `POST /workspaces/{workspaceId}/seats/{seatId}/terms/{termId}/end`

End a term early: on the day given (today unless told), never before it started or after it was to end.

- Body: `endsOn`
- Answers: 200
- Name: `seats.endTerm`

## service-hours

### `GET /workspaces/{workspaceId}/service-hours`

Across a range of days (UTC, both ends included): your own service hours entries and totals. Owners and admins also get everyone’s approved hours, every entry still waiting, and the entries decided in the range.

- Query: `from` (required), `to` (required)
- Answers: 200
- Name: `serviceHours.record`

### `POST /workspaces/{workspaceId}/service-hours`

Log your own service hours: the day (not one still to come), how long in quarter hours from 0.25 to 24, what you did, and a note if wanted. It waits for an owner or admin; one an owner or admin logs for themselves counts at once.

- Body: `servedOn` (required), `hours` (required), `what` (required), `note`
- Answers: 201
- Name: `serviceHours.log`

### `DELETE /workspaces/{workspaceId}/service-hours/{entryId}`

Withdraw your own entry while it waits; an owner or admin may also withdraw one they logged for themselves.

- Answers: 204
- Name: `serviceHours.withdraw`

### `POST /workspaces/{workspaceId}/service-hours/{entryId}/approve`

Approve someone else’s waiting entry, so its hours count. Owners and admins.

- Answers: 200
- Name: `serviceHours.approve`

### `POST /workspaces/{workspaceId}/service-hours/{entryId}/decline`

Decline someone else’s waiting entry, with a short reason if wanted; it does not count. Owners and admins.

- Body: `reason`
- Answers: 200
- Name: `serviceHours.decline`

### `POST /workspaces/{workspaceId}/service-hours/{entryId}/undo`

Take back the decision on someone else’s entry, so it waits again. Owners and admins.

- Answers: 200
- Name: `serviceHours.undo`

## service-hours-goal

### `PUT /workspaces/{workspaceId}/service-hours-goal`

Set the approved service hours each member is asked to reach, in whole hours from 1 to 500, or clear it with null. Owners and admins, never an agent.

- Body: `hours` (required)
- Answers: 200
- Name: `serviceHours.goal`

## signals

### `GET /workspaces/{workspaceId}/signals`

The workspace's customer requests grouped into themes, most asked for first, optionally only one board's: each with its requests, customers, newest request and whether it is rising.

- Query: `projectId`
- Answers: 200
- Name: `signals.list`

### `POST /workspaces/{workspaceId}/signals/issue`

File one issue for a theme on a board, listing every customer who asked for any of the theme's issues and related to each of them.

- Body: `projectId` (required), `title` (required), `issueIds` (required)
- Answers: 201
- Name: `signals.createIssue`

### `POST /workspaces/{workspaceId}/signals/link`

Gather a theme onto an issue already there: it lists every customer who asked for any of the theme's issues and is related to each of them.

- Body: `issueId` (required), `issueIds` (required)
- Answers: 200
- Name: `signals.link`

## signup-sheets

### `GET /workspaces/{workspaceId}/signup-sheets`

Sign-up sheets whose day is to come or passed in the last 60 days, soonest first, with each shift’s places, who has one, and your own place. Owners and admins also see each waitlist.

- Answers: 200
- Name: `signupSheets.list`

### `POST /workspaces/{workspaceId}/signup-sheets`

Make a sign-up sheet: a title, the day (today or later), a place and a note if wanted, and 1 to 20 shifts, each with a label, a start and end time if wanted, 1 to 200 places and the hours it credits. Owners and admins.

- Body: `title` (required), `heldOn` (required), `place`, `note`, `shifts` (required)
- Answers: 201
- Name: `signupSheets.create`

### `DELETE /workspaces/{workspaceId}/signup-sheets/{sheetId}`

Delete a sheet nobody has signed up for; one with sign-ups is closed instead. Owners and admins.

- Answers: 204
- Name: `signupSheets.delete`

### `PUT /workspaces/{workspaceId}/signup-sheets/{sheetId}`

Change a sheet and its shifts. A shift kept names its id; one left out is removed, unless someone signed up for it. Places never shrink below those taken; more places move the waitlist up. Owners and admins.

- Body: `title` (required), `heldOn` (required), `place`, `note`, `shifts` (required)
- Answers: 200
- Name: `signupSheets.update`

### `POST /workspaces/{workspaceId}/signup-sheets/{sheetId}/close`

Close a sheet to new sign-ups and leaving. Owners and admins.

- Answers: 200
- Name: `signupSheets.close`

### `POST /workspaces/{workspaceId}/signup-sheets/{sheetId}/credit`

Once its day has come: credit the hours of those who showed up, as approved service hours. Names sign-ups with a place; each is credited once, and a repeat changes nothing. Owners and admins.

- Body: `signupIds` (required)
- Answers: 200
- Name: `signupSheets.credit`

### `POST /workspaces/{workspaceId}/signup-sheets/{sheetId}/reopen`

Open a closed sheet to sign-ups again. Owners and admins.

- Answers: 200
- Name: `signupSheets.reopen`

### `DELETE /workspaces/{workspaceId}/signup-sheets/{sheetId}/shifts/{shiftId}/signup`

Leave a shift, or its waitlist, while the sheet is open. The first on the waitlist moves up into a place you leave, and is told.

- Answers: 200
- Name: `signupSheets.leave`

### `POST /workspaces/{workspaceId}/signup-sheets/{sheetId}/shifts/{shiftId}/signup`

Sign up for a shift, or join its waitlist when it is full, while the sheet is open. Once a shift; never two whose times overlap on one sheet.

- Answers: 200
- Name: `signupSheets.join`

## skills

### `GET /workspaces/{workspaceId}/skills`

The skills matrix: the list of skills in order, each with its cover, and every member today by name with their own ratings.

- Answers: 200
- Name: `skills.list`

### `POST /workspaces/{workspaceId}/skills`

Add a skill to the list, with a short description if wanted. At most 30; a name already on it is refused.

- Body: `name` (required), `description`
- Answers: 201
- Name: `skills.create`

### `DELETE /workspaces/{workspaceId}/skills/{skillId}`

Take a skill off the list, and everyone’s ratings of it with it.

- Answers: 204
- Name: `skills.remove`

### `PATCH /workspaces/{workspaceId}/skills/{skillId}`

Change a skill’s name or description; everyone’s ratings stay with it.

- Body: `name`, `description`
- Answers: 200
- Name: `skills.update`

### `PUT /workspaces/{workspaceId}/skills/{skillId}/rating`

Rate yourself on a skill: 0 None, 1 Some or 2 Strong, or null to take your rating off. Only ever your own.

- Body: `level` (required)
- Answers: 200
- Name: `skills.rate`

### `POST /workspaces/{workspaceId}/skills/batch`

Add several skills at once, as from a template: those already on the list are passed over, and no more are added than the 30 the list holds.

- Body: `skills` (required)
- Answers: 200
- Name: `skills.addMany`

## social-extras

### `PUT /workspaces/{workspaceId}/social-extras`

Turn the Social extras pack (stories, a picture a day and its memes, Different shots) on or off; owners only. Off hides them and refuses their routes; nothing is deleted.

- Body: `enabled` (required)
- Answers: 200
- Name: `workspaces.setSocialExtras`

## space-reactions

### `DELETE /workspaces/{workspaceId}/space-reactions/{targetId}/{reaction}`

Take back a reaction in a space.

- Answers: 204
- Name: `spaces.unreact`

### `PUT /workspaces/{workspaceId}/space-reactions/{targetId}/{reaction}`

React to a thread or a reply in a space.

- Answers: 204
- Name: `spaces.react`

## space-replies

### `DELETE /workspaces/{workspaceId}/space-replies/{replyId}`

Take down a reply you wrote, or as an admin, any. Its words go; the replies under it stay.

- Answers: 204
- Name: `spaces.deleteReply`

### `PATCH /workspaces/{workspaceId}/space-replies/{replyId}`

Change the words of a reply you wrote; it is marked as edited. Anyone it newly @mentions is told. Only its writer may, admins included, and not in an archived space.

- Body: `body` (required)
- Answers: 200
- Name: `spaces.editReply`

## space-threads

### `DELETE /workspaces/{workspaceId}/space-threads/{threadId}`

Take down a thread you started, or as an admin, any, with its replies.

- Answers: 204
- Name: `spaces.deleteThread`

### `GET /workspaces/{workspaceId}/space-threads/{threadId}`

A thread and its replies, oldest first, each with the reply it answers.

- Answers: 200
- Name: `spaces.thread`

### `PATCH /workspaces/{workspaceId}/space-threads/{threadId}`

Change the title or words of a thread you started; it is marked as edited. Anyone it newly @mentions is told. Only its writer may, admins included, and not in an archived space.

- Body: `title`, `body`
- Answers: 200
- Name: `spaces.editThread`

### `PUT /workspaces/{workspaceId}/space-threads/{threadId}/answer`

Mark the reply that answered a question, or clear it: for whoever asked, or an admin.

- Body: `replyId` (required)
- Answers: 200
- Name: `spaces.solve`

### `DELETE /workspaces/{workspaceId}/space-threads/{threadId}/duplicate`

Say a thread is not a duplicate after all, so it takes replies again: whoever started it, or an admin.

- Answers: 204
- Name: `spaces.unmarkDuplicate`

### `PUT /workspaces/{workspaceId}/space-threads/{threadId}/duplicate`

Mark a thread as a duplicate of one that asked it first, in this workspace: whoever started it, or an admin. It then points there and takes no new replies. The first thread cannot itself be a duplicate.

- Body: `of` (required)
- Answers: 200
- Name: `spaces.markDuplicate`

### `DELETE /workspaces/{workspaceId}/space-threads/{threadId}/follow`

Stop following a thread; its replies no longer come to your inbox.

- Answers: 204
- Name: `spaces.unfollowThread`

### `PUT /workspaces/{workspaceId}/space-threads/{threadId}/follow`

Follow a thread, so each new reply in it comes to your inbox, as it does for whoever asked; following twice is once.

- Answers: 204
- Name: `spaces.followThread`

### `DELETE /workspaces/{workspaceId}/space-threads/{threadId}/issues/{issueId}`

Take an issue off a thread: whoever linked it, whoever started the thread, or an admin. The issue itself stays.

- Answers: 204
- Name: `spaces.unlinkIssue`

### `PUT /workspaces/{workspaceId}/space-threads/{threadId}/issues/{issueId}`

Link an issue in this workspace to a thread, so its readers can follow the work; linking twice is once. Anyone who may reply may link, 10 issues at most, and not in an archived space.

- Answers: 204
- Name: `spaces.linkIssue`

### `DELETE /workspaces/{workspaceId}/space-threads/{threadId}/pin`

Unpin a thread, for an admin.

- Answers: 204
- Name: `spaces.unpin`

### `PUT /workspaces/{workspaceId}/space-threads/{threadId}/pin`

Pin a thread to the top of its space, for an admin; pinning it twice is once. At most 3 a space.

- Answers: 200
- Name: `spaces.pin`

### `POST /workspaces/{workspaceId}/space-threads/{threadId}/replies`

Reply to a thread, or to a reply in it.

- Body: `body` (required), `parentId`
- Answers: 201
- Name: `spaces.reply`

### `GET /workspaces/{workspaceId}/space-threads/similar`

Threads in any space here sharing words with a draft title, answered ones first: asked before? At most five.

- Query: `q`
- Answers: 200
- Name: `spaces.similar`

## spaces

### `GET /workspaces/{workspaceId}/spaces`

Every space in the workspace, the most recently active first.

- Answers: 200
- Name: `spaces.list`

### `POST /workspaces/{workspaceId}/spaces`

Start a space: a topic for threads, named once per workspace.

- Body: `name` (required), `description`
- Answers: 201
- Name: `spaces.create`

### `PATCH /workspaces/{workspaceId}/spaces/{spaceId}`

Rename a space or change its description: for admins, and the name still once per workspace, whatever the case.

- Body: `name`, `description`
- Answers: 200
- Name: `spaces.update`

### `DELETE /workspaces/{workspaceId}/spaces/{spaceId}/archive`

Open an archived space again, for admins.

- Answers: 204
- Name: `spaces.unarchive`

### `PUT /workspaces/{workspaceId}/spaces/{spaceId}/archive`

Archive a space, for admins: its threads still read and are found by search, but nobody starts a thread or replies there until it is opened again.

- Answers: 200
- Name: `spaces.archive`

### `DELETE /workspaces/{workspaceId}/spaces/{spaceId}/follow`

Stop following a space.

- Answers: 204
- Name: `spaces.unfollow`

### `PUT /workspaces/{workspaceId}/spaces/{spaceId}/follow`

Follow a space, so its new threads come to your Following feed.

- Answers: 204
- Name: `spaces.follow`

### `GET /workspaces/{workspaceId}/spaces/{spaceId}/threads`

A space’s threads: most recently active, newest, most reacted to, or questions with no answer yet.

- Query: `sort`
- Answers: 200
- Name: `spaces.threads`

### `POST /workspaces/{workspaceId}/spaces/{spaceId}/threads`

Start a thread in a space: a question, an idea, a discussion or a tip.

- Body: `kind` (required), `title` (required), `body`
- Answers: 201
- Name: `spaces.createThread`

## spaces-leaders

### `GET /workspaces/{workspaceId}/spaces-leaders`

The most helpful people and replies across every space: Helpful marks received and answers given, this week, this month or of all time.

- Query: `period`
- Answers: 200
- Name: `spaces.leaders`

## standup

### `GET /workspaces/{workspaceId}/standup`

Your standup here: issues of yours finished since a moment (the last working day’s start on your clock), those under way, and those held up, with what each waits on.

- Query: `since` (required)
- Answers: 200
- Name: `today.standup`

## stars

### `GET /workspaces/{workspaceId}/stars`

The issues you starred here, newest first. Nobody else sees them.

- Answers: 200
- Name: `stars.list`

## states

### `DELETE /workspaces/{workspaceId}/states/{stateId}`

Delete one of a board’s own statuses; its issues stay in its category, in the category’s own status.

- Answers: 204
- Name: `boardStates.remove`

### `PATCH /workspaces/{workspaceId}/states/{stateId}`

Rename or recolour one of a board’s own statuses; its category stays.

- Body: `name`, `colour`
- Answers: 200
- Name: `boardStates.update`

## status

### `GET /status`

Whether each part of Robis is up now, and how much of each of the last 90 days (UTC) it was, from a beat each service writes a minute. Public; nothing about anyone.

- Answers: 200
- Name: `status.get`

## stories

### `GET /workspaces/{workspaceId}/stories`

The workspace's stories from the last 24 hours, oldest first.

- Answers: 200
- Name: `stories.list`

### `POST /workspaces/{workspaceId}/stories`

Post a few words as a story.

- Body: `body` (required), `tone` (required), `tryPath`, `tryLabel`
- Answers: 201
- Name: `stories.createText`

### `DELETE /workspaces/{workspaceId}/stories/{storyId}`

Take down a story you posted, or as an admin, any.

- Answers: 204
- Name: `stories.delete`

### `DELETE /workspaces/{workspaceId}/stories/{storyId}/highlight`

Stop keeping a story; past its day, it then goes as any story does.

- Answers: 204
- Name: `stories.unhighlight`

### `PUT /workspaces/{workspaceId}/stories/{storyId}/highlight`

Keep a story of yours on your profile past its day, while it is still up.

- Answers: 204
- Name: `stories.highlight`

### `DELETE /workspaces/{workspaceId}/stories/{storyId}/reaction`

Take back your reaction to a story; nothing to take back is the same.

- Answers: 204
- Name: `stories.unreact`

### `PUT /workspaces/{workspaceId}/stories/{storyId}/reaction`

React to someone else’s story, or change your reaction; one each, seen only by its author.

- Body: `reaction` (required)
- Answers: 200
- Name: `stories.react`

### `POST /workspaces/{workspaceId}/stories/{storyId}/replies`

Reply to someone else’s story: seen only by its author and you, gone with the story.

- Body: `body` (required)
- Answers: 201
- Name: `stories.reply`

### `POST /workspaces/{workspaceId}/stories/photo`

Post a photo story; it is re-encoded and stripped of metadata, within the workspace’s storage limit.

- Body: the file itself, as `image/*`
- Answers: 201
- Name: `stories.createPhoto`

## stories-enabled

### `PUT /workspaces/{workspaceId}/stories-enabled`

Turn stories on or off for the workspace; owners only. Off hides the ones there are.

- Body: `enabled` (required)
- Answers: 200
- Name: `workspaces.setStoriesEnabled`

## suggestions

### `POST /workspaces/{workspaceId}/suggestions/feedback`

Record that a hint was used or set aside; nobody is named.

- Body: `kind` (required), `action` (required), `score`
- Answers: 204
- Name: `suggestions.feedback`

### `GET /workspaces/{workspaceId}/suggestions/stats`

How often this workspace's people used each kind of hint, beside the offline evaluation.

- Answers: 200
- Name: `suggestions.stats`

## surveys

### `GET /workspaces/{workspaceId}/surveys`

A workspace’s surveys, open ones first by closing day, then the latest closed, at most 100. Owners and admins see every survey; a member sees those they are asked. Not for guests or agents.

- Answers: 200
- Name: `surveys.list`

### `POST /workspaces/{workspaceId}/surveys`

Open a survey: a title, an optional introduction, 1 to 20 questions (each a rating from 1 to 5 or a written answer), who is asked (every member, the holders of voting seats today, or members named) and its closing day, today or later (400 closing_day). Who is asked is fixed now, and each is told. For owners and admins.

- Body: `title` (required), `intro`, `audience` (required), `userIds`, `closesOn` (required), `questions` (required)
- Answers: 201
- Name: `surveys.create`

### `GET /workspaces/{workspaceId}/surveys/{surveyId}`

One survey, with its questions and whether you have answered. Owners and admins also see how many have answered and who has not; they read the results at any time, and the people asked once it has closed. Results are totals only, and say nothing but how many answered until 3 have. A survey you are not asked and may not manage is not found.

- Answers: 200
- Name: `surveys.get`

### `POST /workspaces/{workspaceId}/surveys/{surveyId}/answers`

Send your answers, once (409 already_answered): one per question at most, every required one answered, a rating for a rating question and words for a written one (400 bad_answers). Only for someone asked (an owner or admin not asked gets 403 not_asked; anyone else, not found) while it is open (409 closed). Your answers are kept without your name.

- Body: `answers` (required)
- Answers: 200
- Name: `surveys.answer`

### `POST /workspaces/{workspaceId}/surveys/{surveyId}/close`

Close the survey before its closing day: nobody more may answer, and the people asked may read the results. For owners and admins.

- Answers: 200
- Name: `surveys.close`

### `POST /workspaces/{workspaceId}/surveys/{surveyId}/remind`

Remind everyone asked who has not answered, by a notification. At most once a day (409 reminded_recently). For owners and admins.

- Answers: 200
- Name: `surveys.remind`

## time

### `DELETE /workspaces/{workspaceId}/time/{entryId}`

Remove a time entry: whoever logged it, or an admin.

- Answers: 204
- Name: `time.remove`

## time-blocks

### `GET /workspaces/{workspaceId}/time-blocks`

Your own time blocks here that touch a span of days (nine at most), earliest first, with each issue’s key, title and status.

- Query: `from` (required), `to` (required)
- Answers: 200
- Name: `timeBlocks.list`

### `POST /workspaces/{workspaceId}/time-blocks`

Plan time on an issue: a block on quarter hours, twelve hours at most, not over another of yours.

- Body: `startsAt` (required), `endsAt` (required), `issueId` (required)
- Answers: 201
- Name: `timeBlocks.create`

### `DELETE /workspaces/{workspaceId}/time-blocks/{blockId}`

Remove one of your time blocks.

- Answers: 204
- Name: `timeBlocks.remove`

### `PATCH /workspaces/{workspaceId}/time-blocks/{blockId}`

Move one of your time blocks, or change how long it is.

- Body: `startsAt` (required), `endsAt` (required)
- Answers: 200
- Name: `timeBlocks.update`

## time-polls

### `GET /workspaces/{workspaceId}/time-polls`

The polls you are asked to: every open one, and those closed in the last 14 days; open ones first, newest first.

- Answers: 200
- Name: `timePolls.list`

### `POST /workspaces/{workspaceId}/time-polls`

Offer 2 to 12 candidate times for a meeting, each still to come and named once, to people in the workspace (at most 50). For whoever may schedule a meeting; its maker is always asked. The people asked are told.

- Body: `title` (required), `note`, `durationMinutes` (required), `timeZone` (required), `options` (required), `peopleIds` (required)
- Answers: 201
- Name: `timePolls.create`

### `DELETE /workspaces/{workspaceId}/time-polls/{pollId}`

Delete a poll and its answers. For its maker or an admin; a meeting made from it stays.

- Answers: 204
- Name: `timePolls.delete`

### `PUT /workspaces/{workspaceId}/time-polls/{pollId}/answers`

Say Yes, If need be or No to some of an open poll’s times, for yourself; for the people asked, never an agent. A time left out keeps the answer it had.

- Body: `answers` (required)
- Answers: 200
- Name: `timePolls.answer`

### `POST /workspaces/{workspaceId}/time-polls/{pollId}/close`

Close an open poll without making a meeting. For its maker or an admin.

- Answers: 200
- Name: `timePolls.close`

### `POST /workspaces/{workspaceId}/time-polls/{pollId}/schedule`

Make the meeting at one of an open poll’s times, with its title, note as the agenda, length and zone, and the people asked who are still in the workspace; the poll closes. For its maker or an admin.

- Body: `optionId` (required)
- Answers: 200
- Name: `timePolls.schedule`

## today

### `GET /workspaces/{workspaceId}/today`

The open issues assigned to you in this workspace, soonest due first, then by priority: what the Today page groups.

- Answers: 200
- Name: `today.mine`

## trash

### `DELETE /workspaces/{workspaceId}/trash`

Delete everything in the Trash for good. Returns how many went.

- Answers: 200
- Name: `trash.empty`

### `GET /workspaces/{workspaceId}/trash`

Deleted issues still in the Trash, newest first: at most 200. Each is kept 30 days.

- Answers: 200
- Name: `trash.list`

### `DELETE /workspaces/{workspaceId}/trash/{issueId}`

Delete one issue in the Trash for good, files and all. It cannot be brought back.

- Answers: 204
- Name: `trash.purge`

### `POST /workspaces/{workspaceId}/trash/{issueId}/restore`

Bring a deleted issue back to its board, with its key, comments, labels and the rest that still make sense. 409 when its board has gone or is archived.

- Answers: 200
- Name: `trash.restore`

## two-factor-required

### `PUT /workspaces/{workspaceId}/two-factor-required`

Require two-factor sign-in of everyone in the workspace, or stop; turning it on needs it on your own account.

- Body: `required` (required)
- Answers: 200
- Name: `workspaces.setTwoFactorRequired`

## unsubscribe

### `POST /unsubscribe`

Use an unsubscribe link: email off for the kinds it names (or the weekly summary). Works once.

- Body: `token` (required)
- Answers: 200
- Name: `unsubscribe.confirm`

### `POST /unsubscribe/preview`

What an unsubscribe link would stop, without using it.

- Body: `token` (required)
- Answers: 200
- Name: `unsubscribe.preview`

## update-drafts

### `DELETE /workspaces/{workspaceId}/update-drafts/{draftId}`

Discard a waiting draft without posting it.

- Answers: 204
- Name: `updateDrafts.discard`

### `POST /workspaces/{workspaceId}/update-drafts/{draftId}/approve`

Post a waiting draft, as edited, as a project update approved by you. The draft is kept as approved.

- Body: `health` (required), `body` (required)
- Answers: 201
- Name: `updateDrafts.approve`

## usage-counts

### `GET /workspaces/{workspaceId}/usage-counts`

Whether this workspace shares feature usage counts, and, while it does, its counts per feature over the last 30 days; a count below ten shows only as fewer than ten. Owners only.

- Answers: 200
- Name: `workspaces.usageCounts`

### `PUT /workspaces/{workspaceId}/usage-counts`

Turn feature usage counts on or off; owners only. On counts which features are used, per day, with no content and nothing about anyone; off stops at once and deletes every count kept for this workspace.

- Body: `enabled` (required)
- Answers: 200
- Name: `workspaces.setUsageCounts`

## views

### `DELETE /workspaces/{workspaceId}/views/{viewId}`

Delete a saved view.

- Answers: 204
- Name: `savedViews.delete`

### `PATCH /workspaces/{workspaceId}/views/{viewId}`

Rename a saved view; names stay unique in its project whatever their case.

- Body: `name` (required)
- Answers: 200
- Name: `savedViews.update`

## webhooks

### `GET /workspaces/{workspaceId}/webhooks`

The workspace's outgoing webhooks, never their secrets. Admins only.

- Answers: 200
- Name: `webhooks.list`

### `POST /workspaces/{workspaceId}/webhooks`

Add an outgoing webhook for chosen events; its signing secret is in this answer and never again. Admins only.

- Body: `url` (required), `events` (required)
- Answers: 201
- Name: `webhooks.create`

### `DELETE /workspaces/{workspaceId}/webhooks/{webhookId}`

Remove a webhook and its delivery log. Admins only.

- Answers: 204
- Name: `webhooks.delete`

### `PATCH /workspaces/{workspaceId}/webhooks/{webhookId}`

Turn a webhook on or off, or change its events. Admins only.

- Body: `enabled`, `events`
- Answers: 200
- Name: `webhooks.update`

### `GET /workspaces/{workspaceId}/webhooks/{webhookId}/deliveries`

A webhook's latest deliveries, with each one's attempts and last answer. Admins only.

- Answers: 200
- Name: `webhooks.deliveries`

## week

### `GET /workspaces/{workspaceId}/week`

Each board’s last seven days, for Sapha’s weekly summary: what shipped, what slipped past its due day, what is blocked, how much was filed and how much time was logged. Boards with nothing to say are left out.

- Query: `today`
- Answers: 200
- Name: `boards.week`

## welcome-brief

### `GET /workspaces/{workspaceId}/welcome-brief`

A welcome brief for someone new here or new to a seat: the charter, decisions in force with their dissent counts, open work by board, meetings to come, key documents, who holds which seat, the reader’s own seats with their binders and owned work, and the dues in use with the reader’s own mark, the club’s attendance expectation, its service hours goal, and this term’s budgets with their totals. Read only, each part as the reader may read it.

- Answers: 200
- Name: `joining.welcomeBrief`

## workflows

### `GET /workspaces/{workspaceId}/workflows`

The catalogue of agent workflows: each in a sentence, whether it is on or paused, its agent, and a month of its proposals and runs.

- Answers: 200
- Name: `workflows.list`

### `PATCH /workspaces/{workspaceId}/workflows/{key}`

For admins: turn a workflow on (which adds its agent member) or off, pause or resume it, let it set priority or labels directly, and let a language model reword the weekly update.

- Body: `enabled`, `paused`, `directPriority`, `directLabels`, `zone`, `reword`
- Answers: 200
- Name: `workflows.update`

### `GET /workspaces/{workspaceId}/workflows/approvers`

Each board and who approves its workflow work: the weekly update draft is for them, and the stale review chaser tells them on day 7.

- Answers: 200
- Name: `workflows.approvers`

### `PUT /workspaces/{workspaceId}/workflows/approvers/{projectId}`

For admins: name the person who approves a board’s workflow work, a member who is not a guest, or nobody.

- Body: `userId` (required)
- Answers: 200
- Name: `workflows.setApprover`

### `PUT /workspaces/{workspaceId}/workflows/paused`

For admins: pause every workflow here at once, or let them run again.

- Body: `paused` (required)
- Answers: 200
- Name: `workflows.pauseAll`

## workspaces

### `GET /workspaces`

The workspaces you are a member of, oldest first.

- Answers: 200
- Name: `workspaces.list`

### `POST /workspaces`

Make a workspace, with you as its owner and a #general channel. With `organization`, it is a member organization: organization mode on and, with a template, its seats (each with a binder), yearly dates and quorum, in the same transaction and audited as the switch in Settings is (never an agent). Left out, it is a team, as before.

- Body: `name` (required), `slug`, `organization`
- Answers: 201
- Name: `workspaces.create`

### `DELETE /workspaces/{workspaceId}`

Delete a workspace and everything in it, confirmed with your password.

- Body: `password` (required)
- Answers: 204
- Name: `workspaces.delete`

### `GET /workspaces/{workspaceId}`

One workspace you are a member of.

- Answers: 200
- Name: `workspaces.get`

### `PATCH /workspaces/{workspaceId}`

Rename a workspace or change its theme.

- Body: `name`, `theme`
- Answers: 200
- Name: `workspaces.update`

### `GET /workspaces/catch-up`

Catch me up: across your workspaces, the issues others filed, moved or closed since a moment (at most a week back), the comments on issues you watch or are assigned, and the rooms with messages waiting.

- Query: `since` (required)
- Answers: 200
- Name: `workspaces.catchUp`

### `POST /workspaces/demo`

Make a demo workspace with example issues, a document, a channel and a meeting, or return the one you already own.

- Body: `timeZone`
- Answers: 201
- Name: `workspaces.createDemo`

### `GET /workspaces/overview`

The home in one read: every workspace you are in, and the open issues assigned to you.

- Answers: 200
- Name: `workspaces.overview`
