import { createHash } from 'node:crypto';
import {
  type BoardFieldKind,
  ESTIMATE_POINTS,
  ISSUE_PRIORITIES,
  ISSUE_STATUSES,
  type IssuePriority,
  type IssueStatus,
  LABEL_COLOURS,
  type LabelColour,
} from '@robis/shared';

/**
 * An issue on its way in (C6), whatever it came from: its key in the
 * source, so a rerun can recognise it, and what it carries. Comments come
 * in as their text alone; authors in the source are not people here.
 */
export type ImportedIssue = {
  key: string;
  title: string;
  description: string | null;
  status: IssueStatus;
  priority: IssuePriority;
  labels: { name: string; colour: LabelColour | null }[];
  comments: string[];
  /** One of its board's own statuses inside `status`, by name (a Robis export); none for the category's own. */
  state?: { name: string; colour: LabelColour | null } | null;
  /**
   * The rest only a tracker brings (Linear, Jira): the assignee's address,
   * matched to a member of the workspace and otherwise left out; the day it
   * is due; its estimate in points; and, by their keys in the same source,
   * the issue it is part of, the ones it blocks and the ones it relates to.
   */
  assigneeEmail?: string | null;
  dueOn?: string | null;
  estimatePoints?: number | null;
  parentKey?: string | null;
  blocksKeys?: string[];
  relatedKeys?: string[];
  /** Its values for its board's own fields (a Robis export), each with its field. */
  fields?: ImportedFieldValue[];
  /**
   * Its type by name (Jira's issue type, a Linear label named Bug or
   * Feature, a Robis export's type): matched to the workspace's, made while
   * there is room. None leaves it without one.
   */
  type?: string | null;
};

/**
 * A field's value on its way in, with the field it belongs to: matched on
 * the board by name and kind, made where it has none. A choice comes by its
 * name; a person never does, as people in the source are not people here.
 */
export type ImportedFieldValue = {
  field: {
    name: string;
    kind: BoardFieldKind;
    description: string | null;
    options: { name: string; colour: LabelColour | null }[];
    min: number | null;
    max: number | null;
  };
  /** As kept, but a choice by its name, several by theirs. */
  value: unknown;
};

export type ImportProblem = { row: number; reason: string };

/**
 * The most issues one import takes; a bigger source is split by the person
 * importing. An import holds the board's numbering for its length, so this
 * keeps that short.
 */
export const IMPORT_MAX_ISSUES = 1000;
/** Problems kept while reading a source; past this, more are not listed. */
export const PROBLEMS_KEPT = 50;
/** Longer source ids are kept as a hash, so any id fits the key. */
const KEY_MAX = 120;

/** An issue's key from its source and its id there, of a bounded length. */
export function sourceKey(source: string, id: string): string {
  const key = `${source}:${id}`;
  return key.length <= KEY_MAX
    ? key
    : `${source}:#${createHash('sha256').update(id).digest('base64url')}`;
}

const STATUS_WORDS: Record<string, IssueStatus> = {
  todo: 'TODO',
  'to do': 'TODO',
  open: 'TODO',
  backlog: 'TODO',
  new: 'TODO',
  'in progress': 'IN_PROGRESS',
  in_progress: 'IN_PROGRESS',
  doing: 'IN_PROGRESS',
  started: 'IN_PROGRESS',
  review: 'IN_REVIEW',
  'in review': 'IN_REVIEW',
  in_review: 'IN_REVIEW',
  done: 'DONE',
  closed: 'DONE',
  complete: 'DONE',
  completed: 'DONE',
  resolved: 'DONE',
  canceled: 'CANCELED',
  cancelled: 'CANCELED',
  "won't do": 'CANCELED',
  wontfix: 'CANCELED',
};

/** A status in a source's words, or to do when it says nothing this knows. */
export function statusFrom(value: string): IssueStatus {
  const word = value.trim().toLowerCase();
  const exact = ISSUE_STATUSES.find((status) => status.toLowerCase() === word);
  return exact ?? STATUS_WORDS[word] ?? 'TODO';
}

const PRIORITY_WORDS: Record<string, IssuePriority> = {
  'no priority': 'NONE',
  critical: 'URGENT',
  blocker: 'URGENT',
  highest: 'URGENT',
  p0: 'URGENT',
  p1: 'HIGH',
  p2: 'MEDIUM',
  normal: 'MEDIUM',
  p3: 'LOW',
  lowest: 'LOW',
};

/** A priority in a source's words, or none. */
export function priorityFrom(value: string): IssuePriority {
  const word = value.trim().toLowerCase();
  const exact = ISSUE_PRIORITIES.find((priority) => priority.toLowerCase() === word);
  return exact ?? PRIORITY_WORDS[word] ?? 'NONE';
}

/** A label colour this app has, from a source's own, or none to pick one. */
export function colourFrom(value: unknown): LabelColour | null {
  return typeof value === 'string' && (LABEL_COLOURS as readonly string[]).includes(value)
    ? (value as LabelColour)
    : null;
}

/**
 * An estimate from a source as the points this app takes: the same when it
 * is one of them, else the next above it (a 4 reads as 5), at most the
 * largest. None for nothing, zero or anything not a number.
 */
export function pointsFrom(value: unknown): number | null {
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isFinite(n) || n <= 0) return null;
  return ESTIMATE_POINTS.find((points) => points >= n) ?? ESTIMATE_POINTS.at(-1)!;
}

/** A calendar day from the start of a source's date (`2026-03-01` or a time on it); none otherwise. */
export function dayFrom(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const day = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
  if (!day) return null;
  const date = new Date(`${day[1]}-${day[2]}-${day[3]}T00:00:00Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== day[0] ? null : day[0];
}

/**
 * A comment from a tracker as it is kept here, written by the person
 * importing: who wrote it there and when, then what they wrote.
 */
export function originally(author: string | null | undefined, at: unknown, body: string): string {
  const who = author?.trim() || 'someone';
  const day = dayFrom(at);
  return `Originally by ${who}${day ? ` on ${day}` : ''}\n\n${body.trim()}`;
}
