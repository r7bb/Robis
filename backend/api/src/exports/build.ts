import {
  agentHandoffs,
  attachments,
  automationRules,
  boardFields,
  boardStates,
  channels,
  comments,
  type Database,
  dashboards,
  decisionChatSources,
  decisionDissents,
  decisionOptions,
  decisionSources,
  decisions,
  documentComments,
  documents,
  type Executor,
  hiddenBoardIds,
  ideas,
  ideaVotes,
  issueFieldValues,
  issueLabels,
  issues,
  issueTypes,
  labels,
  loadDocument,
  meetings,
  memberNow,
  messages,
  projectMembers,
  projects,
  savedViews,
  spaceReplies,
  spaces,
  spaceThreads,
  trashedIssues,
  users,
  workspaceMembers,
  workspaces,
} from '@robis/database';
import { readDashboardWidgets, type SnapshotRow, widgetProjectIds } from '@robis/shared';
import { type MediaStorage, writeZip, type ZipEntry } from '@robis/storage';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { committeeRows } from './committees.ts';
import { delegationRows } from './delegations.ts';
import { documentConfirmationRows } from './document-confirmations.ts';
import { interestRegisterRows } from './interest-register.ts';
import { meetingAgendaRows } from './meeting-agenda.ts';
import { meetingPaperRows } from './meeting-papers.ts';
import { organizationRows } from './organization.ts';
import { resolutionRows } from './resolutions.ts';
import { riskRows } from './risks.ts';
import { type ExportFile, extensionOf, without } from './rows.ts';
import { skillRows } from './skills.ts';
import { surveyRows } from './surveys.ts';
import { timePollRows } from './time-polls.ts';

/**
 * What a workspace export holds (C6), as JSON lines, one file per kind,
 * plus every attached image and chat picture under `files/`.
 *
 * Left out on purpose: search indexes and storage keys (internal, and
 * rebuilt on import), webhook secrets (a secret leaves only by being shown
 * once to an admin), and members' email addresses (the export names people
 * by name and username; an address is personal data the importer does not
 * need). Stories expire within a day and the audit trail has its own
 * export, so neither is here. Ideas from a feedback page keep the address
 * their sender left, as a request form's stays in its issue's description:
 * it is the workspace's to answer, and leaves with the workspace's data.
 * Votes are counted, never listed, and a page's address and salt stay out.
 * The organization layer (seats, handovers, yearly dates, motions, minutes,
 * retrospectives, reimbursements and dues) is read in `organization.ts`, with
 * what it leaves out and why.
 */

const EXPORT_FORMAT = 'robis-export';
const EXPORT_VERSION = 1;
/**
 * An export larger than this fails with a message rather than filling
 * memory: it is built in memory, in the API process, so this bounds what
 * one build can hold (about twice this at its peak, while the zip is
 * assembled). Runs one at a time per API instance, on a runner of its own.
 */
const MAX_EXPORT_BYTES = 256 * 1024 * 1024;

export class ExportTooLarge extends Error {}

const encoder = new TextEncoder();
const jsonl = (rows: readonly object[]) =>
  encoder.encode(rows.map((row) => JSON.stringify(row)).join('\n') + (rows.length ? '\n' : ''));

/** Who asked for an export that nobody now owns: on no board, so no private board leaves. */
export const NOBODY = '00000000-0000-0000-0000-000000000000';

type OnBoard = { projectId: string | null };
type OnIssue = { issueId: string | null };
type RuleRow = typeof automationRules.$inferSelect;

/** What a rule does and when: everything that may name a board. */
const ruleParts = (row: RuleRow) => [row.conditions, row.action, row.moreActions, row.branches];

/** Every board id named as `projectId` anywhere in a rule's JSON. */
function boardsNamedIn(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(boardsNamedIn);
  if (value === null || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([field, inner]) =>
    field === 'projectId' && typeof inner === 'string' ? [inner] : boardsNamedIn(inner),
  );
}

/** The board a Trash row was on: its column, else the id its copy kept once the board went. */
function trashedOn(row: { projectId: string | null; snapshot: { issue: SnapshotRow } }) {
  const kept = row.snapshot.issue.project_id;
  return { projectId: row.projectId ?? (typeof kept === 'string' ? kept : null) };
}

/**
 * What of a private board stays out: a private board the person who asked
 * is not on leaves nothing in the export, not its row, its issues, their
 * comments, files, fields and labels, its documents, nor a dashboard tile
 * or decision source naming it. An admin's export is still only what that
 * admin may read (board-access.ts).
 */
async function keptOut(db: Executor, workspaceId: string, viewerId: string) {
  const boards = await hiddenBoardIds(db, workspaceId, viewerId);
  const ids = [...boards];
  const of = async (table: typeof issues | typeof documents) =>
    ids.length === 0
      ? new Set<string>()
      : new Set(
          (
            await db
              .select({ id: table.id })
              .from(table)
              .where(and(eq(table.workspaceId, workspaceId), inArray(table.projectId, ids)))
          ).map((row) => row.id),
        );
  const hiddenIssues = await of(issues);
  const hiddenDocs = await of(documents);
  const hiddenComments =
    hiddenIssues.size === 0
      ? new Set<string>()
      : new Set(
          (
            await db
              .select({ id: comments.id })
              .from(comments)
              .where(
                and(
                  eq(comments.workspaceId, workspaceId),
                  inArray(
                    comments.issueId,
                    db.select({ id: issues.id }).from(issues).where(inArray(issues.projectId, ids)),
                  ),
                ),
              )
          ).map((row) => row.id),
        );
  const hiddenOf: Record<string, ReadonlySet<string>> = {
    issue: hiddenIssues,
    comment: hiddenComments,
    document: hiddenDocs,
  };
  // People on a private board the exporter is not on: their rules may be about it.
  const insiders = new Set(
    (
      await db
        .select({ userId: projectMembers.userId })
        .from(projectMembers)
        .where(
          and(eq(projectMembers.workspaceId, workspaceId), inArray(projectMembers.projectId, ids)),
        )
    ).map((row) => row.userId),
  );
  return {
    board: <T extends OnBoard>(row: T) => !row.projectId || !boards.has(row.projectId),
    /** A rule acting on no hidden board. */
    ruleShown: (row: RuleRow) => boardsNamedIn(ruleParts(row)).every((id) => !boards.has(id)),
    /** A rule whose maker is on a hidden board: its conditions and actions may be about it. */
    ruleRedacted: (row: RuleRow) => row.createdBy !== null && insiders.has(row.createdBy),
    issue: <T extends OnIssue>(row: T) => !row.issueId || !hiddenIssues.has(row.issueId),
    doc: (row: { documentId: string }) => !hiddenDocs.has(row.documentId),
    source: (row: { kind: string; refId: string }) => !hiddenOf[row.kind]?.has(row.refId),
    widgets: (row: { widgets: unknown }) =>
      readDashboardWidgets(row.widgets).filter((widget) =>
        widgetProjectIds([widget]).every((id) => !boards.has(id)),
      ),
  };
}

/** The rows, by file name, with the files they point at. */
async function collect(db: Executor, workspaceId: string, viewerId: string) {
  const keep = await keptOut(db, workspaceId, viewerId);
  const [workspace] = await db
    .select({
      id: workspaces.id,
      name: workspaces.name,
      slug: workspaces.slug,
      theme: workspaces.theme,
      // The days of notice its rules ask a meeting to have; null for none.
      meetingNoticeDays: workspaces.meetingNoticeDays,
      createdAt: workspaces.createdAt,
    })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId));
  if (!workspace) throw new Error('workspace not found');

  const members = await db
    .select({
      userId: workspaceMembers.userId,
      username: users.username,
      name: users.name,
      kind: users.kind,
      role: workspaceMembers.role,
      title: workspaceMembers.title,
      joinedAt: workspaceMembers.createdAt,
    })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(and(eq(workspaceMembers.workspaceId, workspaceId), memberNow()));

  // Drafts are their writers' alone: they leave in each writer's account copy, never here.
  const docRows = await db
    .select()
    .from(documents)
    .where(and(eq(documents.workspaceId, workspaceId), eq(documents.draft, false)));
  const docs = [];
  for (const doc of docRows.filter(keep.board)) {
    const text = (await loadDocument(db, doc.id)).getText('content').toString();
    docs.push({ ...without(doc, 'snapshot', 'searchText', 'searchVector'), text });
  }

  const attachmentRows = (
    await db.select().from(attachments).where(eq(attachments.workspaceId, workspaceId))
  ).filter(keep.issue);
  const messageRows = await db.select().from(messages).where(eq(messages.workspaceId, workspaceId));
  // A rule aimed at a hidden board stays out; one by someone on it keeps only its name.
  const ruleRows = (
    await db.select().from(automationRules).where(eq(automationRules.workspaceId, workspaceId))
  )
    .filter(keep.ruleShown)
    .map((rule) =>
      keep.ruleRedacted(rule)
        ? { ...rule, conditions: [], action: { kind: 'redacted' }, moreActions: [], branches: [] }
        : rule,
    );
  // Decisions on a hidden board stay out, and their options and sources with them.
  const decisionRows = (
    await db.select().from(decisions).where(eq(decisions.workspaceId, workspaceId))
  ).filter((d) => keep.board({ projectId: d.projectId ?? d.formerBoardId }));
  const decisionIds = new Set(decisionRows.map((d) => d.id));

  // Minutes leave only with a document the export holds: never one on a
  // board the exporter is not on, nor anyone's unpublished draft.
  const docIds = new Set(docs.map((doc) => doc.id));
  const organization = await organizationRows(db, workspaceId, {
    ...keep,
    doc: (row) => docIds.has(row.documentId),
    decisionIds,
  });

  const files: ExportFile[] = [
    ...attachmentRows.map((a) => ({
      key: a.storageKey,
      path: `files/attachments/${a.id}.${extensionOf(a.contentType)}`,
    })),
    ...messageRows
      .filter((m) => m.imageKey && m.imageContentType)
      .map((m) => ({
        key: m.imageKey!,
        path: `files/messages/${m.id}.${extensionOf(m.imageContentType!)}`,
      })),
    ...organization.files,
  ];
  const fileOf = new Map(files.map((f) => [f.key, f.path]));

  const rows: Record<string, readonly object[]> = {
    'members.jsonl': members,
    'projects.jsonl': (
      await db.select().from(projects).where(eq(projects.workspaceId, workspaceId))
    ).filter((p) => keep.board({ projectId: p.id })),
    'labels.jsonl': await db.select().from(labels).where(eq(labels.workspaceId, workspaceId)),
    // The workspace's issue types, which its issues' `typeId` names.
    'issue-types.jsonl': await db
      .select()
      .from(issueTypes)
      .where(eq(issueTypes.workspaceId, workspaceId)),
    // Each board's own statuses, which its issues' `stateId` names.
    'board-states.jsonl': (
      await db.select().from(boardStates).where(eq(boardStates.workspaceId, workspaceId))
    ).filter(keep.board),
    'issues.jsonl': (await db.select().from(issues).where(eq(issues.workspaceId, workspaceId)))
      .filter(keep.board)
      .map((i) => without(i, 'searchVector')),
    'issue-labels.jsonl': (
      await db.select().from(issueLabels).where(eq(issueLabels.workspaceId, workspaceId))
    ).filter(keep.issue),
    // Each board's own fields, and its issues' values for them.
    'board-fields.jsonl': (
      await db.select().from(boardFields).where(eq(boardFields.workspaceId, workspaceId))
    ).filter(keep.board),
    'issue-field-values.jsonl': (
      await db.select().from(issueFieldValues).where(eq(issueFieldValues.workspaceId, workspaceId))
    ).filter(keep.issue),
    // Deleted issues still in the Trash, with what went with them, less
    // where their files are kept.
    'trashed-issues.jsonl': (
      await db.select().from(trashedIssues).where(eq(trashedIssues.workspaceId, workspaceId))
    )
      .filter((row) => keep.board(trashedOn(row)))
      .map((row) => ({
        ...without(row, 'fileBytes'),
        snapshot: {
          ...row.snapshot,
          attachments: row.snapshot.attachments.map((a) => without({ ...a }, 'storage_key')),
        },
      })),
    'comments.jsonl': (
      await db.select().from(comments).where(eq(comments.workspaceId, workspaceId))
    )
      .filter(keep.issue)
      .map((c) => without(c, 'searchVector')),
    'documents.jsonl': docs,
    // Read and confirm rounds, only on documents the export holds.
    ...(await documentConfirmationRows(db, workspaceId, docIds)),
    'document-comments.jsonl': (
      await db.select().from(documentComments).where(eq(documentComments.workspaceId, workspaceId))
    ).filter(keep.doc),
    'channels.jsonl': await db.select().from(channels).where(eq(channels.workspaceId, workspaceId)),
    'messages.jsonl': messageRows.map((m) => ({
      ...without(m, 'searchVector', 'imageKey'),
      file: m.imageKey ? (fileOf.get(m.imageKey) ?? null) : null,
    })),
    'meetings.jsonl': (
      await db.select().from(meetings).where(eq(meetings.workspaceId, workspaceId))
    ).map((m) => without(m, 'searchVector')),
    // A meeting's papers, only where the export holds their documents.
    ...(await meetingPaperRows(db, workspaceId, (row) => docIds.has(row.documentId))),
    // Agendas, each item's document named only where the export holds it.
    ...(await meetingAgendaRows(db, workspaceId, docIds)),
    // "Find a time" polls, their times counted, never who answered what.
    ...(await timePollRows(db, workspaceId)),
    // The register of interests, as every member reads it in the app.
    ...(await interestRegisterRows(db, workspaceId)),
    // Written resolutions with each seat's answer, as every member reads them.
    ...(await resolutionRows(db, workspaceId, decisionIds)),
    // Surveys with their totals from three answers, never who answered what.
    ...(await surveyRows(db, workspaceId)),
    // The skills matrix: the list, and each member's own ratings by person.
    ...(await skillRows(db, workspaceId)),
    // Board committees, and who sits on each by person; never anyone who has left.
    ...(await committeeRows(db, workspaceId, docIds)),
    // The register of delegated authority, ended delegations included.
    ...(await delegationRows(db, workspaceId)),
    'attachments.jsonl': attachmentRows.map((a) => ({
      ...without(a, 'storageKey'),
      file: fileOf.get(a.storageKey) ?? null,
    })),
    // An incoming webhook's token is kept only hashed, and left out even so.
    'automation-rules.jsonl': ruleRows.map((r) => ({
      ...without(r, 'hookTokenHash'),
      action: safeAction(r.action as { secret?: string; url?: string }),
    })),
    'saved-views.jsonl': (
      await db.select().from(savedViews).where(eq(savedViews.workspaceId, workspaceId))
    ).filter(keep.board),
    // Shared dashboards are the workspace's; a private one is its maker's, in their account copy.
    'dashboards.jsonl': (
      await db
        .select()
        .from(dashboards)
        .where(and(eq(dashboards.workspaceId, workspaceId), eq(dashboards.shared, true)))
    ).map((d) => ({ ...d, widgets: keep.widgets(d) })),
    'spaces.jsonl': await db.select().from(spaces).where(eq(spaces.workspaceId, workspaceId)),
    'space-threads.jsonl': (
      await db.select().from(spaceThreads).where(eq(spaceThreads.workspaceId, workspaceId))
    ).map((t) => without(t, 'searchVector')),
    'space-replies.jsonl': (
      await db.select().from(spaceReplies).where(eq(spaceReplies.workspaceId, workspaceId))
    ).map((r) => without(r, 'searchVector')),
    'ideas.jsonl': await db
      .select({
        id: ideas.id,
        projectId: ideas.projectId,
        title: ideas.title,
        details: ideas.details,
        email: ideas.email,
        state: ideas.state,
        issueId: ideas.issueId,
        votes:
          sql<number>`(select count(*) from ${ideaVotes} where ${ideaVotes}.idea_id = ${ideas}.id)`.mapWith(
            Number,
          ),
        reviewedBy: ideas.reviewedBy,
        reviewedAt: ideas.reviewedAt,
        createdAt: ideas.createdAt,
      })
      .from(ideas)
      .where(eq(ideas.workspaceId, workspaceId))
      .then((rows) => rows.filter(keep.board)),
    // Issues handed to coding agents: who asked, what they asked for, and how it ended.
    'agent-handoffs.jsonl': (
      await db.select().from(agentHandoffs).where(eq(agentHandoffs.workspaceId, workspaceId))
    ).filter(keep.issue),
    // Decisions with what they weighed and where they came from. Who follows
    // one is that person's own, in their account copy, not the workspace's.
    'decisions.jsonl': decisionRows.map((d) => without(d, 'searchVector')),
    'decision-options.jsonl': (
      await db.select().from(decisionOptions).where(eq(decisionOptions.workspaceId, workspaceId))
    ).filter((option) => decisionIds.has(option.decisionId)),
    'decision-sources.jsonl': (
      await db.select().from(decisionSources).where(eq(decisionSources.workspaceId, workspaceId))
    )
      .filter((source) => decisionIds.has(source.decisionId))
      .filter(keep.source),
    // The Slack or Discord message one was recorded from: the app, its ids there and the link back.
    'decision-chat-sources.jsonl': (
      await db
        .select()
        .from(decisionChatSources)
        .where(eq(decisionChatSources.workspaceId, workspaceId))
    ).filter((source) => decisionIds.has(source.decisionId)),
    // Objections and concerns recorded on them, as written, with who wrote each.
    'decision-dissent.jsonl': (
      await db.select().from(decisionDissents).where(eq(decisionDissents.workspaceId, workspaceId))
    ).filter((dissent) => decisionIds.has(dissent.decisionId)),
    // The risk register, as everyone in the workspace reads it.
    ...(await riskRows(db, workspaceId)),
    // Seats, handovers, yearly dates, motions, minutes, retrospectives, reimbursements, dues,
    // service hours, sign-up sheets and term budgets.
    ...organization.rows,
  };
  return { workspace, rows, files };
}

/**
 * A rule's action without its credentials: never the signing secret, and
 * of a webhook's address only its origin, since for many services the full
 * address is itself the key.
 */
function safeAction(action: { secret?: string; url?: string }) {
  const { secret: _secret, ...rest } = action;
  if (typeof rest.url !== 'string') return rest;
  try {
    return { ...rest, url: `${new URL(rest.url).origin}/…` };
  } catch {
    return { ...rest, url: null };
  }
}

/**
 * What the files will weigh, read before anything is loaded, so an export
 * far too large fails at once instead of after filling memory.
 */
async function fileBytes(db: Executor, workspaceId: string): Promise<number> {
  const [row] = await db.execute<{ total: string | null }>(sql`
    select coalesce((select sum(bytes) from attachments where workspace_id = ${workspaceId}), 0)
         + coalesce((select sum(image_bytes) from messages where workspace_id = ${workspaceId}), 0)
         + coalesce((select sum(r.bytes) from reimbursement_receipts r
             join reimbursement_requests q on q.id = r.request_id
             where r.workspace_id = ${workspaceId} and q.state <> 'draft'), 0)
           as total`);
  return Number(row?.total ?? 0);
}

const README = `A Robis workspace export.

manifest.json says what is here and how many of each. Every other .jsonl
file holds one JSON object per line, one file per kind: projects, issues,
issues in the Trash, comments, documents (with their text), comments on
documents, channels, messages, meetings, issues handed to coding agents
and the rest. Ids connect them: an issue's projectId is a project's id.
Attached images and chat pictures are under files/, named by the id of
the row that points at them.

Members are named by name and username; email addresses are not included.
Ideas from a board's feedback page keep the email address their sender
left for updates, if any, and their number of votes.
Decisions keep their options and the sources they came from, by kind and
id, and the objections and concerns recorded on them; who follows a
decision is not included.
The risk register is in risks.jsonl: each risk with its key (RISK-3), its
likelihood and impact from 1 to 5, its owner (ownerId), what is done about
it (mitigation), its status, its review day (reviewOn) and when it was
closed.
Private boards the person who asked for this export is not on are left
out, with all that belongs to them.
Webhook rules keep only the origin of their address, and never their secret.
Meeting join links are included as members see them in the app.
Meeting papers are in meeting-papers.jsonl, in their order, with how many
people marked each as read, not who.
Meeting agendas are in meeting-agenda.jsonl: each item in its order, with
its purpose, minutes, presenter, notes and document, the document left out
where this export does not hold it, and when it started and ended in the
meeting (startedAt, endedAt; null when it was not run). An item on the
consent agenda has consent true, and pulledBy and pulledAt once a member
took it out for discussion. A closed session item has closed true and
keeps its title and notes here, as an export is taken by owners and admins.
A motion moved to adopt a consent agenda has consentAgenda true in
motions.jsonl.
Read and confirm rounds are in document-confirm-rounds.jsonl: each time
people were asked to confirm they had read a document, the sha256 of its
text then (contentHash), who asked, the due day and when it closed. Each
person asked is in document-confirm-people.jsonl, with when they
confirmed and the sha256 of the text they confirmed (confirmedHash).
"Find a time" polls are in time-polls.jsonl: each poll, how many people it
asked, and its candidate times with how many said yes, if need be or no,
not who said which.
Surveys are in surveys.jsonl: each survey with its questions, how many
people it asked and how many answered, and each question's result as
owners and admins read it in the app: for a rating, how many gave each of
1 to 5 and the average; for a written question, the answers in a random
order. A result is null until three people have answered, and shown is
false on a question fewer than three answered. Who was asked, who answered
and what any one person said are not included: answers are kept without
a name.

The organization layer is here too: seats and their terms, handovers and
their checklists, the yearly dates, the quorum rule and who was present,
motions with roll call votes, their totals and the interests declared on
them, the proxies at meetings in meeting-proxies.jsonl (the seat, who
appointed, who votes for it, never the instructions), minutes with every approved version, retrospectives with their cards, and reimbursement settings,
approving seats, requests, their steps and receipts (the receipt files are
under files/reimbursement-receipts/), and the dues record: each dues period
and each member's mark of paid or waived, with who marked it, when, and
any note. Robis moves no money; the dues record is what the group's
keepers wrote down.
The register of interests is in interest-register.jsonl: each entry a
member keeps about themselves (its kind, their description and the day it
began; never the name each keeps to watch for), and when each member
last confirmed their register was complete and up to date.
The skills matrix is in skills.jsonl: each skill on the list (type
skill) in its order, with its description, then each rating (type
rating) a member on the roster today gave themselves, by person, with the
skill and the level: none, some or strong. A skill a person has not rated
has no line.
Board committees are in committees.jsonl: each committee (type
committee) in the order added, with its purpose, its chair (chairId and
chairName, while they are a member here), its terms of reference
(termsDocumentId, only where documents.jsonl holds that document) and
the day they are next reviewed (termsReviewOn), then each place on a
committee by person (type member), for members here today. A meeting of
a committee carries its committeeId in meetings.jsonl; null for none.
A meeting's noticeGivenAt in meetings.jsonl is when notice of it was
given: when it was made, or last moved to a new start. Its papersSentAt
is when its papers were last sent to the people asked; null if never.
Its papersDueOn is the day its papers are due, in its own time zone
(timeZone); null for none. The workspace in
manifest.json carries meetingNoticeDays, the days of notice its rules ask
a meeting to have; null for none.
The register of delegated authority is in delegations.jsonl: each
delegation, ended ones included, with what is delegated, its limit as
written, to whom (holderKind seat with seatId and seatName, or person
with personId), whether it may be passed on (mayPassOn), its source
(decisionId and decisionKey, sourceText), its days (startsOn, endsOn,
reviewOn) and the day it was ended (endedOn).
Service hours are in service-hours.jsonl: each entry a member logged, the
day, the hours in quarters of an hour, what they did and their note, and
whether it waits, was approved or was declined, by whom and when. The
hours each member is asked to reach, if a goal is set, are in
service-hours-goals.jsonl.
Sign-up sheets are in signup-sheets.jsonl, their shifts in
signup-shifts.jsonl, and who signed up for each in signup-entries.jsonl,
with whether they had a place or waited for one, when they signed up, and
when their hours were credited to the service hours record.
Term budgets are in budgets.jsonl, with their days and the currency they
count in, and their lines in budget-lines.jsonl, each spending or income
with what it plans in cents and, for income, the dues period it collects.
A reimbursement request's budgetLineId says which line it counts against.
A secret ballot's record of which seats voted is not included, and a
vote's totals are only where members see them: once it is settled, for a
roll call or three votes or more. A retrospective card gives its number of
+1s, not who gave them. Reimbursement drafts are their requester's alone
and are not included.
`;

/** The export of one workspace, as zip bytes, and how many rows of each kind. */
export async function buildExport(
  db: Database,
  storage: MediaStorage,
  workspaceId: string,
  viewerId: string,
) {
  const tooLarge = () =>
    new ExportTooLarge(
      `The export passed ${MAX_EXPORT_BYTES / 1024 / 1024} MB, the most one can hold.`,
    );
  if ((await fileBytes(db, workspaceId)) > MAX_EXPORT_BYTES) throw tooLarge();
  // Every table read from one snapshot, so a comment never points at an
  // issue made after the issues were read.
  const { workspace, rows, files } = await db.transaction(
    (tx) => collect(tx, workspaceId, viewerId),
    {
      isolationLevel: 'repeatable read',
      accessMode: 'read only',
    },
  );
  const entries: ZipEntry[] = [];
  let total = 0;
  const add = (name: string, data: Uint8Array) => {
    total += data.byteLength;
    if (total > MAX_EXPORT_BYTES) throw tooLarge();
    entries.push({ name, data });
  };

  for (const [name, list] of Object.entries(rows)) add(name, jsonl(list));
  const missing: string[] = [];
  for (const file of files) {
    const object = await storage.open(file.key);
    if (!object) {
      missing.push(file.path);
      continue;
    }
    add(file.path, new Uint8Array(await new Response(object.stream).arrayBuffer()));
  }

  const counts = Object.fromEntries(
    Object.entries(rows).map(([name, list]) => [name, list.length]),
  );
  const manifest = {
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    workspace,
    exportedAt: new Date().toISOString(),
    counts,
    files: files.length - missing.length,
    missingFiles: missing,
  };
  entries.unshift(
    { name: 'manifest.json', data: encoder.encode(`${JSON.stringify(manifest, null, 2)}\n`) },
    { name: 'README.txt', data: encoder.encode(README) },
  );
  return { bytes: writeZip(entries), counts };
}
