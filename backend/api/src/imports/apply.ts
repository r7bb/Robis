import {
  type AuditActor,
  comments,
  type Database,
  holdLock,
  issueImports,
  issueLabels,
  issues,
  labels,
  recordAudit,
  type Tx,
} from '@robis/database';
import {
  type BoardFieldLike,
  dueDateSchema,
  type EstimatePoints,
  ISSUE_LABELS_MAX,
  isEstimatePoints,
  LABEL_COLOURS,
} from '@robis/shared';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { ApiError } from '../errors.ts';
import { writeFieldValues } from '../issues/field-values.ts';
import { fileIssue } from '../routes/issues.ts';
import { importedValues, importFields } from './fields.ts';
import { IMPORT_MAX_ISSUES, type ImportedIssue } from './model.ts';
import { importStateIds, stateKey } from './states.ts';
import { importedTypeName, importTypeIds } from './types.ts';

/**
 * Put imported issues on a board (C6), all in one transaction, so an import
 * lands whole or not at all. An issue whose source key this project has
 * seen before is skipped, so running the same import again creates
 * nothing; labels are matched by name, ignoring case, and made when
 * missing. Each issue is filed the way the board files one, so it is
 * audited and numbered like any other; the import itself is one more
 * entry in the trail.
 */

const TITLE_MAX = 200;
const DESCRIPTION_MAX = 20_000;
const COMMENT_MAX = 10_000;
const LABEL_MAX = 40;
/** New labels one import may make; a source with more is refused, not half taken. */
const NEW_LABELS_MAX = 100;
const COMMENTS_PER_ISSUE = 200;
const COMMENTS_PER_IMPORT = 10_000;
/** Rows per insert, well inside Postgres's limit on bound values. */
const CHUNK = 500;

export type ImportResult = {
  found: number;
  created: number;
  skipped: number;
  labelsCreated: number;
  comments: number;
};

type Owner = { id: string; kind: string };

/** How an import fits what it brings to the board; the defaults are how a file is imported. */
export type ImportOptions = {
  /** One entry in the trail for this call; off when the caller writes one for several. */
  audit?: boolean;
  /** The most issues this call takes. */
  max?: number;
  /** Members who can be assignees, by lower-case email; an address not here assigns no one. */
  members?: ReadonlyMap<string, string>;
  /** Whether the board estimates in points (or sizes), so an issue's points are kept. */
  points?: boolean;
  /** Whether a status the board lacks is made; off, an issue only joins one of that name. */
  makeStates?: boolean;
};

/** Label ids by lower-case name, made where the workspace has none of that name. */
async function labelIds(tx: Tx, workspaceId: string, wanted: ImportedIssue['labels']) {
  const byName = new Map<string, ImportedIssue['labels'][number]>();
  for (const label of wanted) {
    const name = label.name.slice(0, LABEL_MAX).trim();
    if (name && !byName.has(name.toLowerCase())) byName.set(name.toLowerCase(), { ...label, name });
  }
  if (byName.size === 0) return { ids: new Map<string, string>(), made: 0 };
  const have = await tx
    .select({ id: labels.id, name: labels.name })
    .from(labels)
    .where(
      and(
        eq(labels.workspaceId, workspaceId),
        inArray(sql`lower(${labels.name})`, [...byName.keys()]),
      ),
    );
  const ids = new Map(have.map((label) => [label.name.toLowerCase(), label.id]));
  const missing = [...byName].filter(([lower]) => !ids.has(lower));
  if (missing.length > NEW_LABELS_MAX) {
    throw ApiError.badRequest(
      `That would make ${missing.length} new labels; an import makes at most ${NEW_LABELS_MAX}.`,
      'import_too_many_labels',
    );
  }
  let made = 0;
  for (const [lower, label] of missing) {
    const colour = label.colour ?? LABEL_COLOURS[made % LABEL_COLOURS.length]!;
    // Someone may make the same label meanwhile: keep theirs rather than fail.
    const [row] = await tx
      .insert(labels)
      .values({ workspaceId, name: label.name, colour })
      .onConflictDoNothing()
      .returning({ id: labels.id });
    if (row) {
      ids.set(lower, row.id);
      made++;
      continue;
    }
    const [theirs] = await tx
      .select({ id: labels.id })
      .from(labels)
      .where(and(eq(labels.workspaceId, workspaceId), eq(sql`lower(${labels.name})`, lower)));
    if (theirs) ids.set(lower, theirs.id);
  }
  return { ids, made };
}

/** The issues this project has not imported before, each once. */
async function freshIssues(tx: Tx, projectId: string, issues: ImportedIssue[]) {
  const keys = [...new Set(issues.map((issue) => issue.key))];
  const rows =
    keys.length === 0
      ? []
      : await tx
          .select({ key: issueImports.sourceKey })
          .from(issueImports)
          .where(and(eq(issueImports.projectId, projectId), inArray(issueImports.sourceKey, keys)));
  const seen = new Set(rows.map((row) => row.key));
  return issues.filter((issue) => {
    if (seen.has(issue.key)) return false;
    seen.add(issue.key);
    return true;
  });
}

type Target = {
  workspaceId: string;
  projectId: string;
  owner: Owner;
  labelIds: Map<string, string>;
  /** The board's own statuses by `stateKey`. */
  stateIds: Map<string, string>;
  members: ReadonlyMap<string, string>;
  points: boolean;
  /** The board's own fields by lower-case name. */
  fields: Map<string, BoardFieldLike>;
  /** The workspace's types by the imported name, lower case. */
  typeIds: Map<string, string>;
};

/** A due day the board can hold. */
const dueOf = (day: string | null | undefined) =>
  day && dueDateSchema.safeParse(day).success ? day : null;

/**
 * What is set on a filed issue after it is made: its status inside the
 * category, its assignee and its type (history coming in, so whatever the
 * board uses now).
 */
function afterFiling(target: Target, issue: ImportedIssue) {
  const stateId = issue.state && target.stateIds.get(stateKey(issue.status, issue.state.name));
  const assigneeId = issue.assigneeEmail
    ? target.members.get(issue.assigneeEmail.toLowerCase())
    : undefined;
  const typeId = issue.type
    ? target.typeIds.get(importedTypeName(issue.type).toLowerCase())
    : undefined;
  return {
    ...(stateId ? { stateId } : {}),
    ...(assigneeId ? { assigneeId } : {}),
    ...(typeId ? { typeId } : {}),
  };
}

/** File one issue with its labels and comments; how many comments it brought. */
async function fileOne(tx: Tx, actor: AuditActor, target: Target, issue: ImportedIssue) {
  const { workspaceId, projectId, owner } = target;
  const created = await fileIssue(tx, actor, {
    user: owner,
    workspaceId,
    projectId,
    input: {
      title: issue.title.slice(0, TITLE_MAX),
      ...(issue.description ? { description: issue.description.slice(0, DESCRIPTION_MAX) } : {}),
      status: issue.status,
      priority: issue.priority,
      dueOn: dueOf(issue.dueOn),
      ...(target.points && isEstimatePoints(issue.estimatePoints)
        ? { estimatePoints: issue.estimatePoints as EstimatePoints }
        : {}),
    },
    quiet: true,
  });
  await tx
    .insert(issueImports)
    .values({ projectId, sourceKey: issue.key, issueId: created.id, workspaceId });
  // Set after filing, so a member given a thousand issues at once is not sent a notice for each.
  const later = afterFiling(target, issue);
  if (Object.keys(later).length > 0) {
    await tx
      .update(issues)
      .set(later)
      .where(and(eq(issues.id, created.id), eq(issues.workspaceId, workspaceId)));
  }
  await writeFieldValues(
    tx,
    actor,
    {
      workspaceId,
      projectId,
      issueId: created.id,
      issueKey: created.key,
      title: created.title,
      record: false,
    },
    importedValues(issue, target.fields),
  );
  const labelRows = [
    ...new Set(
      issue.labels.map((l) => target.labelIds.get(l.name.slice(0, LABEL_MAX).trim().toLowerCase())),
    ),
  ]
    .flatMap((labelId) => (labelId ? [{ issueId: created.id, labelId, workspaceId }] : []))
    .slice(0, ISSUE_LABELS_MAX);
  if (labelRows.length > 0) await tx.insert(issueLabels).values(labelRows);
  const bodies = issue.comments
    .map((body) => body.trim().slice(0, COMMENT_MAX))
    .filter(Boolean)
    .slice(0, COMMENTS_PER_ISSUE);
  // A millisecond apart, so they read in the source's order.
  const started = Date.now();
  for (let at = 0; at < bodies.length; at += CHUNK) {
    await tx.insert(comments).values(
      bodies.slice(at, at + CHUNK).map((body, i) => ({
        workspaceId,
        issueId: created.id,
        authorId: owner.id,
        body,
        createdAt: new Date(started + at + i),
      })),
    );
  }
  return bodies.length;
}

export async function applyImport(
  db: Database,
  actor: AuditActor,
  owner: Owner,
  input: { workspaceId: string; projectId: string; source: string; issues: ImportedIssue[] },
  options: ImportOptions = {},
): Promise<ImportResult> {
  const { workspaceId, projectId, source, issues } = input;
  const max = options.max ?? IMPORT_MAX_ISSUES;
  const commentTotal = issues.reduce(
    (sum, issue) => sum + Math.min(issue.comments.length, COMMENTS_PER_ISSUE),
    0,
  );
  if (commentTotal > COMMENTS_PER_IMPORT) {
    throw ApiError.badRequest(
      `An import takes at most ${COMMENTS_PER_IMPORT} comments; split the source.`,
      'import_too_large',
    );
  }
  if (issues.length > max) {
    throw ApiError.badRequest(
      `An import takes at most ${max} issues; split the file.`,
      'import_too_large',
    );
  }
  return db.transaction(async (tx) => {
    // One import into a project at a time, so two runs of one file cannot both see it as new.
    await holdLock(tx, `import:${projectId}`);
    const fresh = await freshIssues(tx, projectId, issues);
    const { ids, made } = await labelIds(
      tx,
      workspaceId,
      fresh.flatMap((issue) => issue.labels),
    );
    const stateIds = await importStateIds(tx, { workspaceId, projectId }, fresh, {
      make: options.makeStates ?? true,
    });
    const fields = await importFields(tx, { workspaceId, projectId }, fresh);
    const typeIds = await importTypeIds(tx, workspaceId, fresh);
    const target: Target = {
      workspaceId,
      projectId,
      owner,
      labelIds: ids,
      stateIds,
      members: options.members ?? new Map(),
      points: options.points ?? false,
      fields,
      typeIds,
    };
    let commentCount = 0;
    // Last first, so the board reads them in the source's order from the top.
    for (const issue of [...fresh].reverse())
      commentCount += await fileOne(tx, actor, target, issue);

    const result = {
      found: issues.length,
      created: fresh.length,
      skipped: issues.length - fresh.length,
      labelsCreated: made,
      comments: commentCount,
    };
    if (options.audit ?? true) {
      await recordAudit(tx, actor, {
        workspaceId,
        entityType: 'project',
        entityId: projectId,
        eventType: 'issues.imported',
        payload: { source, ...result },
      });
    }
    return result;
  });
}
