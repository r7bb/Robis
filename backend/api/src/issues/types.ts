import {
  type AuditActor,
  type Executor,
  holdLock,
  issues,
  issueTemplates,
  issueTypes,
  projects,
  type Tx,
} from '@robis/database';
import {
  type CreateIssueInput,
  defaultTypesFor,
  fromTypeTemplate,
  ISSUE_LABELS_MAX,
  type IssuePriority,
  type Locale,
  typeRefusal,
} from '@robis/shared';
import { and, asc, count, eq, sql } from 'drizzle-orm';
import { ApiError } from '../errors.ts';
import { labelsStillHere, replaceLabels } from '../routes/labels.ts';

/**
 * An issue's type (issue-types.ts in the contracts): the workspace's types
 * read, started and checked here, for the types' own routes, for filing
 * and changing an issue, the bulk change and imports.
 */

/** Changes to a workspace's types, one at a time: the count, the order, the start. */
export const typesLockKey = (workspaceId: string) => `issue-types:${workspaceId}`;

/** A type as the API answers with it, with how many issues have it. */
const TYPE_ROW = {
  id: issueTypes.id,
  name: issueTypes.name,
  icon: issueTypes.icon,
  colour: issueTypes.colour,
  description: issueTypes.description,
  position: issueTypes.position,
  archived: issueTypes.archived,
  templateId: issueTypes.templateId,
  createdAt: issueTypes.createdAt,
  issues: sql<number>`(select count(*) from ${issues} i where i.type_id = ${issueTypes}.id)::int`,
};

/** The workspace's types in their order, or only the one named. */
export async function typesOf(db: Executor, workspaceId: string, onlyId?: string) {
  return db
    .select(TYPE_ROW)
    .from(issueTypes)
    .where(
      and(eq(issueTypes.workspaceId, workspaceId), onlyId ? eq(issueTypes.id, onlyId) : undefined),
    )
    .orderBy(asc(issueTypes.position), asc(issueTypes.createdAt));
}

/**
 * Give a workspace with no types the starting three, in the caller's
 * transaction and under the types' lock (taken here). True when it made
 * them; a workspace that has any, archived or not, is left as it is.
 */
export async function startTypes(tx: Tx, workspaceId: string, locale: Locale = 'en') {
  await holdLock(tx, typesLockKey(workspaceId));
  const [{ n } = { n: 0 }] = await tx
    .select({ n: count() })
    .from(issueTypes)
    .where(eq(issueTypes.workspaceId, workspaceId));
  if (n > 0) return false;
  await tx
    .insert(issueTypes)
    .values(defaultTypesFor(locale).map((type) => ({ ...type, workspaceId })));
  return true;
}

/** The types a board uses, by id; none for every type. */
async function boardTypeIds(db: Executor, workspaceId: string, projectId: string) {
  const [board] = await db
    .select({ typeIds: projects.typeIds })
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.workspaceId, workspaceId)));
  return board?.typeIds ?? [];
}

const REFUSALS = {
  unknown: 'That type is not one of this workspace’s',
  archived: 'That type is archived: put it back to use it',
  not_on_board: 'This board does not use that type',
} as const;

/**
 * A type an issue on this board may be given, held until the change
 * commits so it is not archived meanwhile: the workspace's, in use, and
 * one the board takes. Anything else is refused plainly (400 `bad_type`).
 */
export async function heldType(
  tx: Tx,
  workspaceId: string,
  projectId: string,
  typeId: string,
): Promise<{ id: string; name: string; templateId: string | null }> {
  const [type] = await tx
    .select({
      id: issueTypes.id,
      name: issueTypes.name,
      archived: issueTypes.archived,
      templateId: issueTypes.templateId,
    })
    .from(issueTypes)
    .where(and(eq(issueTypes.id, typeId), eq(issueTypes.workspaceId, workspaceId)))
    .for('share');
  const refused = typeRefusal(type, await boardTypeIds(tx, workspaceId, projectId));
  if (refused || !type) throw ApiError.badRequest(REFUSALS[refused ?? 'unknown'], 'bad_type');
  return type;
}

/** A type's name, or null for none or one not here: what an issue's history says it had. */
export async function typeNameOf(db: Executor, workspaceId: string, typeId: string | null) {
  if (!typeId) return null;
  const [type] = await db
    .select({ name: issueTypes.name })
    .from(issueTypes)
    .where(and(eq(issueTypes.id, typeId), eq(issueTypes.workspaceId, workspaceId)));
  return type?.name ?? null;
}

/** What an issue of a type starts with from the type's template, if it has one. */
type TypeStart = {
  description: string | null;
  priority: IssuePriority;
  labelIds: string[];
};

/** The workspace's template a type starts from, or null for none or one removed since. */
async function typeStartOf(
  db: Executor,
  workspaceId: string,
  templateId: string | null,
): Promise<TypeStart | null> {
  if (!templateId) return null;
  const [template] = await db
    .select({
      description: issueTemplates.description,
      priority: issueTemplates.priority,
      labelIds: issueTemplates.labelIds,
    })
    .from(issueTemplates)
    .where(and(eq(issueTemplates.id, templateId), eq(issueTemplates.workspaceId, workspaceId)));
  return template ?? null;
}

/** A template of this workspace, for a type to start from; refused otherwise. */
export async function assertTemplateHere(db: Executor, workspaceId: string, templateId: string) {
  const [template] = await db
    .select({ id: issueTemplates.id })
    .from(issueTemplates)
    .where(and(eq(issueTemplates.id, templateId), eq(issueTemplates.workspaceId, workspaceId)));
  if (!template) {
    throw ApiError.badRequest('That template is not one of this workspace’s', 'bad_template');
  }
}

/** Of `ids`, how many are this workspace's types: every one, or the list is refused. */
export async function assertTypesHere(db: Executor, workspaceId: string, ids: readonly string[]) {
  if (ids.length === 0) return;
  const rows = await db
    .select({ id: issueTypes.id })
    .from(issueTypes)
    .where(eq(issueTypes.workspaceId, workspaceId));
  const here = new Set(rows.map((row) => row.id));
  if (ids.some((id) => !here.has(id.toLowerCase()))) {
    throw ApiError.badRequest('A type is not one of this workspace’s', 'bad_type');
  }
}

/**
 * A new issue's type, checked, and the issue as it is to be filed: from
 * the type's starting template too when `fromTemplate` (a person's or
 * client's filing, not an import), with the template's labels to add once
 * it is filed.
 */
export async function typeOnFiling(
  tx: Tx,
  at: { workspaceId: string; projectId: string },
  input: CreateIssueInput,
  fromTemplate: boolean,
): Promise<{ input: CreateIssueInput; typeId: string | null; labelIds: string[] }> {
  if (!input.typeId) return { input, typeId: null, labelIds: [] };
  const type = await heldType(tx, at.workspaceId, at.projectId, input.typeId);
  const start = fromTemplate ? await typeStartOf(tx, at.workspaceId, type.templateId) : null;
  return {
    input: fromTypeTemplate(input, start),
    typeId: type.id,
    labelIds: start ? await labelsStillHere(tx, at.workspaceId, start.labelIds, true) : [],
  };
}

/**
 * Labels on a new issue (any asked for, then its type's template's),
 * recorded as any labels set. Over the limit, the template's give way: the
 * labels the person chose are kept.
 */
export async function labelFromType(
  tx: Tx,
  actor: AuditActor,
  at: { workspaceId: string; issueId: string },
  labelIds: readonly string[],
  asked: readonly string[] = [],
) {
  const wanted = [...new Set([...asked, ...labelIds])];
  if (wanted.length === 0) return;
  await replaceLabels(tx, actor, {
    workspaceId: at.workspaceId,
    issueId: at.issueId,
    wanted: wanted.slice(0, ISSUE_LABELS_MAX),
  });
}
