import {
  BOARD_FIELD_KINDS,
  BOARD_FIELD_NAME_MAX,
  BOARD_STATE_NAME_MAX,
  ISSUE_PRIORITIES,
  ISSUE_STATUSES,
  ISSUE_TYPE_NAME_MAX,
} from '@robis/shared';
import { readZip, ZipError } from '@robis/storage';
import { z } from 'zod';
import {
  colourFrom,
  type ImportedFieldValue,
  type ImportedIssue,
  type ImportProblem,
  PROBLEMS_KEPT,
  sourceKey,
} from './model.ts';

/**
 * Issues from a Robis workspace export (C6): every issue in it, with its
 * labels and comments, keyed by the workspace and issue it came from, so
 * importing the same export twice creates nothing new. Lines that do not
 * read as what they should be are reported, not guessed at.
 */

/** The most content one export may unpack to, as read for import. */
const ROBIS_IMPORT_MAX_BYTES = 64 * 1024 * 1024;

const manifest = z.object({
  format: z.literal('robis-export'),
  version: z.literal(1),
  workspace: z.object({ id: z.string() }),
});
const issueLine = z.object({
  id: z.string(),
  title: z.string().trim().min(1).max(200),
  description: z.string().max(20_000).nullable().optional(),
  status: z.enum(ISSUE_STATUSES),
  priority: z.enum(ISSUE_PRIORITIES),
  stateId: z.string().nullable().optional(),
  typeId: z.string().nullable().optional(),
  createdAt: z.string().optional(),
});
const typeLine = z.object({
  id: z.string(),
  name: z.string().trim().min(1).max(ISSUE_TYPE_NAME_MAX),
});
const stateLine = z.object({
  id: z.string(),
  category: z.enum(ISSUE_STATUSES),
  name: z.string().trim().min(1).max(BOARD_STATE_NAME_MAX),
  colour: z.unknown(),
});
const fieldLine = z.object({
  id: z.string(),
  name: z.string().trim().min(1).max(BOARD_FIELD_NAME_MAX),
  kind: z.enum(BOARD_FIELD_KINDS),
  description: z.string().nullable().optional(),
  options: z.array(z.object({ id: z.string(), name: z.string(), colour: z.unknown() })).optional(),
  numberMin: z.number().nullable().optional(),
  numberMax: z.number().nullable().optional(),
});
const fieldValueLine = z.object({ issueId: z.string(), fieldId: z.string(), value: z.unknown() });
const labelLine = z.object({
  id: z.string(),
  name: z.string().trim().min(1).max(40),
  colour: z.unknown(),
});
const issueLabelLine = z.object({ issueId: z.string(), labelId: z.string() });
const commentLine = z.object({
  issueId: z.string(),
  body: z.string().min(1),
  createdAt: z.string().optional(),
});

export class NotAnExport extends Error {}

/** A value as it travels: a choice by its name, several by theirs; a person not at all. */
function portable(field: z.infer<typeof fieldLine>, value: unknown): unknown {
  const nameOf = (id: unknown) => field.options?.find((o) => o.id === id)?.name;
  if (field.kind === 'person') return undefined;
  if (field.kind === 'select') return nameOf(value);
  if (field.kind === 'multi_select') {
    return Array.isArray(value) ? value.map(nameOf).filter((n) => n !== undefined) : undefined;
  }
  return value;
}

/** Each issue's values for its board's fields, by the issue's id in the export. */
function issueFieldValues(files: Map<string, string>, problems: ImportProblem[]) {
  const fieldsById = new Map(
    lines(files, 'board-fields.jsonl', fieldLine, problems).map((f) => [f.id, f]),
  );
  const out = new Map<string, ImportedFieldValue[]>();
  for (const row of lines(files, 'issue-field-values.jsonl', fieldValueLine, problems)) {
    const field = fieldsById.get(row.fieldId);
    const value = field ? portable(field, row.value) : undefined;
    if (!field || value === undefined) continue;
    const imported: ImportedFieldValue = {
      field: {
        name: field.name,
        kind: field.kind,
        description: field.description ?? null,
        options: (field.options ?? []).map((o) => ({ name: o.name, colour: colourFrom(o.colour) })),
        min: field.numberMin ?? null,
        max: field.numberMax ?? null,
      },
      value,
    };
    out.set(row.issueId, [...(out.get(row.issueId) ?? []), imported]);
  }
  return out;
}

export function lines<T>(
  files: Map<string, string>,
  name: string,
  schema: z.ZodType<T>,
  problems: ImportProblem[],
): T[] {
  const text = files.get(name) ?? '';
  const out: T[] = [];
  for (const [i, line] of text.split('\n').entries()) {
    if (!line.trim()) continue;
    let value: unknown;
    try {
      value = JSON.parse(line);
    } catch {
      if (problems.length < PROBLEMS_KEPT)
        problems.push({ row: i + 1, reason: `${name}: not JSON` });
      continue;
    }
    const parsed = schema.safeParse(value);
    if (parsed.success) out.push(parsed.data);
    else if (problems.length < PROBLEMS_KEPT)
      problems.push({
        row: i + 1,
        reason: `${name}: ${parsed.error.issues[0]?.message ?? 'unreadable'}`,
      });
  }
  return out;
}

/** An export's manifest and its JSON files by name, or NotAnExport. */
export function readExport(archive: Uint8Array): {
  head: z.infer<typeof manifest>;
  files: Map<string, string>;
} {
  let entries: ReturnType<typeof readZip>;
  try {
    entries = readZip(archive, ROBIS_IMPORT_MAX_BYTES);
  } catch (error) {
    if (error instanceof ZipError) throw new NotAnExport(error.message);
    throw error;
  }
  const decoder = new TextDecoder();
  const files = new Map(
    entries
      .filter((e) => e.name.endsWith('.json') || e.name.endsWith('.jsonl'))
      .map((e) => [e.name, decoder.decode(e.data)]),
  );
  let head: z.infer<typeof manifest>;
  try {
    head = manifest.parse(JSON.parse(files.get('manifest.json') ?? 'null'));
  } catch {
    throw new NotAnExport('That zip is not a Robis workspace export');
  }
  return { head, files };
}

export function robisIssues(archive: Uint8Array): {
  issues: ImportedIssue[];
  problems: ImportProblem[];
} {
  const { head, files } = readExport(archive);
  const problems: ImportProblem[] = [];
  const labelsById = new Map(
    lines(files, 'labels.jsonl', labelLine, problems).map((l) => [
      l.id,
      { name: l.name, colour: colourFrom(l.colour) },
    ]),
  );
  const labelsOf = new Map<string, ImportedIssue['labels']>();
  for (const link of lines(files, 'issue-labels.jsonl', issueLabelLine, problems)) {
    const label = labelsById.get(link.labelId);
    if (label) labelsOf.set(link.issueId, [...(labelsOf.get(link.issueId) ?? []), label]);
  }
  // Each board's own statuses, which an issue keeps by name while it is in that category.
  const statesById = new Map(
    lines(files, 'board-states.jsonl', stateLine, problems).map((state) => [state.id, state]),
  );
  const stateOf = (issue: z.infer<typeof issueLine>) => {
    const state = issue.stateId ? statesById.get(issue.stateId) : undefined;
    return state && state.category === issue.status
      ? { name: state.name, colour: colourFrom(state.colour) }
      : null;
  };
  const fieldsOf = issueFieldValues(files, problems);
  // The workspace's types, which an issue keeps by name.
  const typeNames = new Map(
    lines(files, 'issue-types.jsonl', typeLine, problems).map((type) => [type.id, type.name]),
  );
  const commentsOf = new Map<string, { body: string; at: string }[]>();
  for (const comment of lines(files, 'comments.jsonl', commentLine, problems)) {
    const list = commentsOf.get(comment.issueId) ?? [];
    list.push({ body: comment.body, at: comment.createdAt ?? '' });
    commentsOf.set(comment.issueId, list);
  }

  const issues = lines(files, 'issues.jsonl', issueLine, problems)
    .sort((a, b) => (a.createdAt ?? '').localeCompare(b.createdAt ?? ''))
    .map((issue) => ({
      key: sourceKey('robis', `${head.workspace.id}:${issue.id}`),
      title: issue.title,
      description: issue.description ?? null,
      status: issue.status,
      priority: issue.priority,
      labels: labelsOf.get(issue.id) ?? [],
      state: stateOf(issue),
      type: issue.typeId ? (typeNames.get(issue.typeId) ?? null) : null,
      fields: fieldsOf.get(issue.id) ?? [],
      comments: (commentsOf.get(issue.id) ?? [])
        .sort((a, b) => a.at.localeCompare(b.at))
        .map((c) => c.body),
    }));
  return { issues, problems };
}
