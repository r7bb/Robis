import {
  type AuditActor,
  type Database,
  decisionOptions,
  decisionSources,
  decisions,
  issueImports,
  memberNow,
  recordAudit,
  type Tx,
  users,
  workspaceMembers,
} from '@robis/database';
import {
  DECISION_CONFIDENCE,
  DECISION_OPTION_LABEL_MAX,
  DECISION_OPTION_REASON_MAX,
  DECISION_RATIONALE_MAX,
  DECISION_REPLACE_KINDS,
  DECISION_SOURCE_KINDS,
  DECISION_STATEMENT_MAX,
  DECISION_STATES,
  DECISION_TITLE_MAX,
  decisionKey,
  withoutHiddenMarks,
} from '@robis/shared';
import { and, eq, inArray, isNotNull } from 'drizzle-orm';
import { z } from 'zod';
import { decisionContentHash } from '../decisions/verify.ts';
import { holdDecisionLock, nextNumber } from '../decisions/write.ts';
import { type ImportProblem, sourceKey } from './model.ts';
import { lines, readExport } from './robis.ts';

/**
 * Decisions from a Robis workspace export, into the workspace the export
 * is imported to: each with its options, its state and the links between
 * them (which one superseded or reversed which), keyed by where it came
 * from so importing twice creates nothing new. Numbers are this
 * workspace's own, taken in the export's order.
 *
 * What travels and what does not: a source that is an issue in the same
 * export points at the issue the import made of it; any other source (a
 * message, a thread, a meeting, a document, a comment) points at something
 * the import does not bring, so it stays behind. Owners are kept when they
 * are people in this workspace too. When an admin imports, a decided
 * decision is recorded as decided by the import, with its words hashed
 * again, so checking it later checks it against that event; anyone else's
 * import (a member, an agent) brings every decision in as proposed, for
 * its owner or an admin to decide here.
 */

/** The most decisions one export brings in. */
const IMPORT_MAX_DECISIONS = 1000;

/** Text as the API would take it: hidden marks out, trimmed; blank is none. */
const clean = (text: string) => withoutHiddenMarks(text).trim();
const words = (max: number) => z.string().max(max).transform(clean).pipe(z.string().min(1));
const prose = (max: number) =>
  z
    .string()
    .max(max)
    .transform((text) => clean(text) || null)
    .nullable()
    .optional();

const decisionLine = z.object({
  id: z.string(),
  number: z.number().int().positive(),
  title: words(DECISION_TITLE_MAX),
  statement: words(DECISION_STATEMENT_MAX),
  rationale: prose(DECISION_RATIONALE_MAX),
  confidence: z.enum(DECISION_CONFIDENCE).catch('medium'),
  status: z.enum(DECISION_STATES).catch('proposed'),
  ownerId: z.string().nullable().optional(),
  revisitOn: z.iso.date().nullable().optional(),
  replacesId: z.string().nullable().optional(),
  replaceKind: z.enum(DECISION_REPLACE_KINDS).nullable().optional(),
  supersededById: z.string().nullable().optional(),
  projectId: z.string().nullable().optional(),
});
const optionLine = z.object({
  decisionId: z.string(),
  position: z.number().int().nonnegative(),
  label: words(DECISION_OPTION_LABEL_MAX),
  chosen: z.boolean(),
  reason: prose(DECISION_OPTION_REASON_MAX),
});
const sourceLine = z.object({
  decisionId: z.string(),
  kind: z.enum(DECISION_SOURCE_KINDS),
  refId: z.string(),
});

type DecisionLine = z.infer<typeof decisionLine>;
type OptionLine = z.infer<typeof optionLine>;

/** Each decision once, the first line for an id kept: an export never repeats one. */
function onceEach<T extends { id: string }>(items: readonly T[]): T[] {
  const seen = new Set<string>();
  return items.filter((item) => !seen.has(item.id) && Boolean(seen.add(item.id)));
}

/** The decisions an export holds, with their options and sources, as read. */
export function robisDecisions(archive: Uint8Array) {
  const { head, files } = readExport(archive);
  const problems: ImportProblem[] = [];
  const read = {
    exportedFrom: head.workspace.id,
    decisions: onceEach(lines(files, 'decisions.jsonl', decisionLine, problems))
      .sort((a, b) => a.number - b.number)
      .slice(0, IMPORT_MAX_DECISIONS),
    options: lines(files, 'decision-options.jsonl', optionLine, problems),
    sources: lines(files, 'decision-sources.jsonl', sourceLine, problems),
  };
  return { ...read, problems };
}

type Read = ReturnType<typeof robisDecisions>;

/** Who of these is a person in this workspace. */
async function peopleHere(tx: Tx, workspaceId: string, ids: readonly string[]) {
  const wanted = ids.filter((id) => z.uuid().safeParse(id).success);
  if (wanted.length === 0) return new Set<string>();
  const rows = await tx
    .select({ id: users.id })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        inArray(workspaceMembers.userId, [...new Set(wanted)]),
        memberNow(),
        eq(users.kind, 'human'),
      ),
    );
  return new Set(rows.map((row) => row.id));
}

/** The issues this import made, by their id in the export. */
async function importedIssues(tx: Tx, projectId: string, exportedFrom: string, ids: string[]) {
  if (ids.length === 0) return new Map<string, string>();
  const keyOf = (id: string) => sourceKey('robis', `${exportedFrom}:${id}`);
  const rows = await tx
    .select({ key: issueImports.sourceKey, issueId: issueImports.issueId })
    .from(issueImports)
    .where(
      and(eq(issueImports.projectId, projectId), inArray(issueImports.sourceKey, ids.map(keyOf))),
    );
  const byKey = new Map(rows.map((row) => [row.key, row.issueId]));
  return new Map(
    ids.flatMap((id) => {
      const made = byKey.get(keyOf(id));
      return made ? [[id, made] as const] : [];
    }),
  );
}

/** One decision in, with its options; returns its new id and number. */
async function landOne(
  tx: Tx,
  actor: AuditActor,
  target: { workspaceId: string; projectId: string },
  line: DecisionLine,
  options: OptionLine[],
  owners: Set<string>,
  importKey: string,
  mayDecide: boolean,
) {
  const number = await nextNumber(tx, target.workspaceId);
  const words = {
    title: line.title,
    statement: line.statement,
    rationale: line.rationale ?? null,
    confidence: line.confidence,
    options: options.map((o, position) => ({ ...o, position, reason: o.reason ?? null })),
  };
  // Only someone who could decide it here lands it decided; anyone else's import proposes it.
  const decided = mayDecide && line.status !== 'proposed';
  const contentHash = decided ? decisionContentHash(words) : null;
  const now = new Date();
  const [made] = await tx
    .insert(decisions)
    .values({
      workspaceId: target.workspaceId,
      projectId: line.projectId ? target.projectId : null,
      number,
      title: line.title,
      statement: line.statement,
      rationale: line.rationale ?? null,
      confidence: line.confidence,
      // Replaced ones are marked so once their links are in, below.
      status: decided ? 'decided' : 'proposed',
      ownerId: line.ownerId && owners.has(line.ownerId) ? line.ownerId : null,
      decidedAt: decided ? now : null,
      contentHash,
      revisitOn: line.revisitOn ?? null,
      importKey,
    })
    .returning({ id: decisions.id });
  const id = made!.id;
  if (options.length > 0) {
    await tx.insert(decisionOptions).values(
      words.options.map((o) => ({
        decisionId: id,
        workspaceId: target.workspaceId,
        position: o.position,
        label: o.label,
        chosen: o.chosen,
        reason: o.reason,
      })),
    );
  }
  const about = { workspaceId: target.workspaceId, entityType: 'decision', entityId: id };
  const named = { number, key: decisionKey(number), title: line.title, imported: true };
  await recordAudit(tx, actor, { ...about, eventType: 'decision.proposed', payload: named });
  if (decided) {
    await recordAudit(tx, actor, {
      ...about,
      eventType: 'decision.decided',
      payload: { ...named, contentHash },
    });
  }
  return id;
}

/**
 * Bring an export's decisions into this workspace, after its issues were
 * put on `projectId`, in one transaction. Says how many were made.
 */
export async function landDecisions(
  db: Database,
  actor: AuditActor,
  target: { workspaceId: string; projectId: string },
  read: Read,
  /** Whether the importer may decide here (a person who is an admin): else all land proposed. */
  mayDecide: boolean,
): Promise<number> {
  if (read.decisions.length === 0) return 0;
  return db.transaction(async (tx) => {
    await holdDecisionLock(tx, target.workspaceId);
    const keyOf = (id: string) => sourceKey('robis', `${read.exportedFrom}:${id}`);
    const existing = await tx
      .select({ key: decisions.importKey, id: decisions.id })
      .from(decisions)
      .where(
        and(
          eq(decisions.workspaceId, target.workspaceId),
          isNotNull(decisions.importKey),
          inArray(
            decisions.importKey,
            read.decisions.map((d) => keyOf(d.id)),
          ),
        ),
      );
    const already = new Set(existing.map((row) => row.key));
    const owners = await peopleHere(
      tx,
      target.workspaceId,
      read.decisions.flatMap((d) => (d.ownerId ? [d.ownerId] : [])),
    );
    const newIds = new Map<string, string>();
    for (const line of read.decisions) {
      if (already.has(keyOf(line.id))) continue;
      const options = read.options
        .filter((o) => o.decisionId === line.id)
        .sort((a, b) => a.position - b.position);
      newIds.set(
        line.id,
        await landOne(tx, actor, target, line, options, owners, keyOf(line.id), mayDecide),
      );
    }
    await linkReplacements(tx, target.workspaceId, read, newIds, mayDecide);
    await linkIssueSources(tx, actor, target, read, newIds);
    return newIds.size;
  });
}

/** Which decision replaced which, among those this import made, and the old ones marked so. */
async function linkReplacements(
  tx: Tx,
  workspaceId: string,
  read: Read,
  newIds: Map<string, string>,
  mayDecide: boolean,
) {
  for (const line of read.decisions) {
    const id = newIds.get(line.id);
    const replaces = line.replacesId ? newIds.get(line.replacesId) : undefined;
    if (!id || !replaces || !line.replaceKind) continue;
    await tx
      .update(decisions)
      .set({ replacesId: replaces, replaceKind: line.replaceKind })
      .where(and(eq(decisions.id, id), eq(decisions.workspaceId, workspaceId)));
    if (line.status === 'proposed' || !mayDecide) continue;
    await tx
      .update(decisions)
      .set({
        supersededById: id,
        status: line.replaceKind === 'reverse' ? 'reversed' : 'superseded',
      })
      .where(and(eq(decisions.id, replaces), eq(decisions.workspaceId, workspaceId)));
  }
}

/** Sources that are issues this import made, pointed at those issues. */
async function linkIssueSources(
  tx: Tx,
  actor: AuditActor,
  target: { workspaceId: string; projectId: string },
  read: Read,
  newIds: Map<string, string>,
) {
  const issueSources = read.sources.filter((s) => s.kind === 'issue' && newIds.has(s.decisionId));
  const issuesMade = await importedIssues(
    tx,
    target.projectId,
    read.exportedFrom,
    issueSources.map((s) => s.refId),
  );
  const rows = issueSources.flatMap((s) => {
    const refId = issuesMade.get(s.refId);
    const decisionId = newIds.get(s.decisionId);
    return refId && decisionId
      ? [
          {
            decisionId,
            workspaceId: target.workspaceId,
            kind: 'issue' as const,
            refId,
            addedById: actor.id,
          },
        ]
      : [];
  });
  if (rows.length > 0) await tx.insert(decisionSources).values(rows).onConflictDoNothing();
}
