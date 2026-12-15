# Proposal: direct messages and agent workflows

A draft for the owner to decide on, written 2026-12-14 from the code as it
stands. Part 1 was approved with every decision answered yes and is now
built (2026-12-15), as [ROADMAP.md](../ROADMAP.md) describes; Part 2 is
not built. It describes what the design would do and
what would check it; it claims nothing about being secure, private in any
legal sense or compliant with any standard. The parts that read like
policy (retention, reports, erasure, account deletion) are a draft for
lawyer review.

---

## Part 1. Direct messages

[ROADMAP.md](../ROADMAP.md) holds direct messages back until they have a
privacy story of their own. This is one.

### The access model

- A conversation belongs to one workspace and has a fixed set of 2 to 8
  current members; one 1:1 per pair. Adding someone starts a new
  conversation, so nobody reads words not written to them.
- Only a current participant can read it, whatever their role.
- Agents cannot take part. Agent tokens and personal access tokens get 404
  on every direct route.
- Admins and owners cannot read DMs: not in the app, the export or the
  audit trail. An owner can turn DMs off, as with stories.

The honest trade-off: an admin cannot investigate harassment by looking,
only through what a participant reports. A team that needs every
conversation retrievable should leave DMs off. And this is about the app:
the words are plain Postgres rows, so whoever runs the server, and every
backup, holds them. The screen that starts a DM should say so.

### Schema and routes: separate tables, failing closed

About a dozen reads take `messages` by `workspace_id` alone, so DMs flagged
in that table would leak through each. New tables miss them all by
construction:

- `direct_conversations` (workspace_id, pair_key unique for 1:1);
  `direct_participants` (user_id, joined_at, left_at, last_read_at, muted).
- `direct_messages`, shaped like `messages` (edits, replies, pins, picture,
  `search_vector`); `direct_reactions`; `direct_blocks`; `direct_reports`.
- `workspaces.direct_messages_enabled`, off by default; a `direct_message`
  notification kind; `direct:create` and `direct:reports`. No permission
  reads another person's DMs.

Routes under `/workspaces/:id/direct` (list, start, messages, read, mute,
leave, search), `/direct-messages/:messageId` (edit, delete, pin, react,
picture, report), `/blocks` and `/direct-reports`. Every one goes through a
single `loadConversation`, 404 unless the caller is a current participant,
as `loadChannel` is for rooms. The cost: reply, reaction and picture logic
twice, best shared as functions taking a table.

### Leaving, exports and erasure

- Leaving or removal ends access to that workspace's DMs at once
  (`left_at`); rejoining does not restore it. Their messages stay for the
  others; a 1:1 with someone gone turns read-only.
- Deleting an account deletes that person's DMs (room messages stay as
  "Deleted user"): nobody else chose to keep them.
- The workspace export (`exports/build.ts`) holds no DMs. Each participant
  may download their own, under the export's single-use link rules.
- Deleting a message deletes the row and queues its picture's removal;
  backups and the write-ahead log keep it until they roll over. An
  optional retention period runs in the hourly cleanup.

### Search, realtime, notifications, pins, abuse

- Search: its own query, joined to the caller's participant rows;
  workspace search, MCP `search` and Sapha never run it.
- Realtime: one personal event per participant, ids only, via the
  gateway's `recipientOf`. Typing goes to participants only; `typing.ts`
  today passes it to every socket that reads channels.
- Notifications: "Sam sent you a message", no excerpt in inbox, mail or
  push; removed when the message goes or the reader leaves.
- Pins, reactions, saves, reminders, scheduled sends: participants only.
- Block: no new conversations from them, a shared 1:1 closes, their group
  messages fold. Report: copies one message, and up to five before it the
  reporter ticks, to the admins' queue; the only way an admin sees DM
  words. Limits: 20 new conversations a day; the room message budget;
  guests answer but do not start.

### Surfaces that would leak a DM if forgotten

- Search index (`database/src/search.ts`), behind MCP `search` too.
- Exports: `messages.jsonl` and `files/messages/`.
- Audit trail and SIEM stream: `recordAudit` payloads carry room names and
  author ids. DMs write no workspace events; reports do, without words.
- Sapha (`sapha-tools.ts`) and Assist's `channelSnippets`, which sends a
  room's words to the model provider.
- Notifications: the 140-character excerpt (`message-mentions.ts`),
  `notification-mail.ts`, push.
- Previews: Feed and profile pictures, an issue's In chat list
  (`discussion.ts`), reminders, reply quotes, Catch me up, room Insights,
  year counts, the unread tab title.
- Routes keyed by message id and workspace alone: picture, save, react,
  pin.
- Typing, `post_to_channel` rule actions, workspace webhooks, logs.

### Tests that prove the access model

1. An access table: every direct route, as a non-participant member, an
   admin, an owner, a guest, an outsider, a removed participant, an agent
   token and a participant's personal token, answers 404 with the body an
   unknown id gets; a contract route missing from it fails the test.
2. A canary: a DM with a unique word, an issue key and a picture; every
   surface above read as an admin (export unpacked, a rendered mail, a
   webhook delivery) holds none of them.
3. A non-participant's socket hears nothing while a DM is sent, edited or
   typed in.
4. Leaving, blocking, reports, retention and deletion, each by name.

### Slices for direct messages

1. Tables, `loadConversation`, 1:1 start, list, read and send behind the
   switch; the access table and canary tests land here.
2. Sidebar, unread, personal events, typing, notifications.
3. Edit, delete, replies, reactions, pins, pictures.
4. Groups of 3 to 8, leaving, removal.
5. Block, reports, rate limits.
6. Search, personal download, retention, account deletion.
7. A THREAT_MODEL section; the roadmap updated.

### Decisions needed from you

1. Admins and owners can never read DMs, in the app or the export?
2. Agent tokens and personal access tokens are refused on every DM route?
3. Guests may answer DMs but not start them?
4. Deleting an account deletes that person's DMs?
5. A workspace may set a retention period for DMs?
6. DMs start switched off until an owner turns them on?
7. Rejoining a workspace does not restore access to old DMs?

---

## Part 2. Agent workflows

Robis already has the parts: rules (one trigger, up to five conditions,
one action, chains stopped three deep), agents as members acting through
MCP with tokens, the scripted triage agent (a five-minute token per run;
it comments and never sets anything), runs and steps, `agent_changes` with
values before and after, one-click Undo and the seven-day kept, edited or
reverted judgement, and Sapha's proposals that wait for a person's yes.

An agent workflow joins them: a named sequence of steps, run by an agent
member from a trigger or a schedule, whose writes are proposals a person
approves, or small changes an admin let it make directly, each recorded.

### Three to build first

1. **Triage new issues.** On an issue created on a board with triage on:
   the duplicate and priority hints, as today; a label from similar
   issues; whoever `onTriageDuty` names. One comment with the reasoning,
   and one proposal for the person on duty: "Priority High, label Bug,
   assign Sam". One press applies it.
2. **Draft the weekly update.** Friday 15:00 in the workspace's zone, per
   project: what finished this week (from the trail, as Insights reads
   it), what is held up and by what (as the standup), the cycle's burn-up,
   releases due, and a health from the project health card. A draft
   project update for an approver the admin names per project (projects
   have no lead field). Posted only when that person presses Post, as
   them, with the agent as delegate.
3. **Chase stale reviews.** A daily scan for issues `IN_REVIEW` with no
   change for three working days, or with a linked pull request still
   open. Day 3, a nudge to the assignee (their settings and quiet hours
   apply); day 5, a comment naming them; day 7, an inbox entry for the
   approver. Once per issue in three days, at most five a person a day,
   and it stops when the issue moves.

### Approval points

A comment or a nudge is advice and goes straight out. A write is a
proposal by default, in a `workflow_proposals` table: workflow, step,
entity, the change checked against the schema the API itself uses,
approver, and an expiry of seven days. It shows in the approver's inbox
and on the issue. Approve runs it through the normal route as the
approver, with the agent as `delegate_id`; Decline keeps a reason. An
admin may let a step write directly for priority and labels only.
Assignment, status, deletion and anything posted under a person's name
always wait for a person.

### Permissions and limits

- A workflow runs as its own agent member, member role at most, with a
  five-minute token per run, so the permission matrix, the idempotency
  ledger and the 404 rules apply as they do to the triage agent.
- Only admins (`automation:manage`) create, change or pause workflows.
  Members see each as one sentence on the Automations page.
- Bounds per run (steps, writes, a time limit) and per workspace per day
  (runs, proposals). A workflow that hits one stops and says so in its
  runs.
- It never reads DMs, never sends words in a webhook, and never acts on
  its own change: the rules' loop guard covers workflow writes.
- A pause switch per workflow and one for all. A workflow whose proposals
  were mostly declined over thirty days pauses itself, with a note.

### Trace

Each run is an `agent_runs` row with `source` naming the workflow and a run
key, so runs are exact rather than grouped by a quiet spell. Each step is
an `agent_steps` row: tool, outcome, status, duration, never content. Each
direct write is an `agent_changes` row, so Undo and the seven-day
judgement work unchanged. An approved proposal is recorded the same way,
attributed to the approver with the agent as delegate. The audit trail
names actor kind `agent` or `human`, as now. The Agents page groups runs
by workflow and shows proposals approved, declined and expired.

### Cost

No paid model calls by default. All three workflows are deterministic:
the ML hints, the trail, the rota, counts and templates. If an operator
set a provider key and an admin turned it on, the model may only reword
the weekly update's text, labelled as generated, within the existing daily
caps, falling back to the template text when off or over budget. Each
workflow's page shows its provider calls this month.

### Slices for agent workflows

1. Proposals: the table, the inbox card, approve and decline through the
   normal routes, recorded in the trail and `agent_changes`; first used by
   the triage agent's priority hint.
2. A fixed catalogue of workflows, each with its agent member, runs by
   workflow, and the pause switches.
3. The triage workflow.
4. The stale review chaser, with its caps and quiet hours.
5. The weekly update draft, template only.
6. Optional rewording by the provider, behind the existing switch.
7. A builder for workspace-defined steps, only if the catalogue proves too
   narrow.

### Decisions needed from you

1. Writes wait for a person's approval by default?
2. Admins may allow direct writes for priority and labels only?
3. A fixed catalogue of workflows first, with no builder?
4. Each workflow runs as its own agent member, marked as one everywhere?
5. A workflow is paused automatically when most of its proposals over
   thirty days are declined?
6. The weekly update may be reworded by the language model when an admin
   turns it on?
