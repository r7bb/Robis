import {
  type AuditActor,
  decisions,
  issues,
  type Tx,
  users,
  workspaceMembers,
} from '@robis/database';
import {
  can,
  type DecisionActor,
  type HANDOVER_KINDS,
  type HANDOVER_SKIP_REASONS,
  isUuid,
  type Role,
} from '@robis/shared';
import { and, eq, inArray } from 'drizzle-orm';
import { ApiError } from '../errors.ts';
import { insertPost } from '../feed/post-insert.ts';
import { applyDecisionUpdate } from '../routes/decisions.ts';
import { applyBulk } from '../routes/issues-bulk.ts';
import { handOverMeeting } from '../routes/meetings.ts';

/**
 * Handing on what someone holds, in one transaction, each piece through the
 * write path it always goes through: issues through the bulk change (so
 * each is audited and its assignee told, as one reassigned by hand is), a
 * decision through its edit, a meeting through its own change. A piece
 * that is no longer theirs, or that the person handing over may not
 * change, is skipped and reported; the rest still move. A note, if
 * written, is a post on the team's feed in the writer's name.
 */

type Kind = (typeof HANDOVER_KINDS)[number];
type Reason = (typeof HANDOVER_SKIP_REASONS)[number];
type HandOn = { id: string; to: string | null };

export type HandoverAsk = {
  workspaceId: string;
  subjectId: string;
  asker: { id: string; role: Role; agent: boolean };
  actor: AuditActor;
  issues: readonly HandOn[];
  decisions: readonly HandOn[];
  meetings: readonly HandOn[];
  note: string;
};

export type HandoverDone = {
  changed: { issues: { id: string; projectId: string }[]; decisions: string[]; meetings: string[] };
  skipped: { kind: Kind; id: string; reason: Reason }[];
  note: { id: string; body: string } | null;
};

/** One entry per piece, the first asked for winning; ids as stored, lower case. */
function once(list: readonly HandOn[]): HandOn[] {
  const seen = new Map<string, HandOn>();
  for (const item of list) {
    const id = item.id.toLowerCase();
    if (!seen.has(id)) seen.set(id, { id, to: item.to });
  }
  return [...seen.values()];
}

/**
 * Everyone named to take something must be a person in this workspace, and
 * not the one leaving: anything else refuses the whole handover, before
 * anything moves.
 */
async function assertTeammates(tx: Tx, ask: HandoverAsk) {
  const named = [
    ...new Set(
      [...ask.issues, ...ask.decisions, ...ask.meetings]
        .map((item) => item.to)
        .filter((to): to is string => to !== null),
    ),
  ];
  if (named.length === 0) return;
  const found = await tx
    .select({ id: workspaceMembers.userId })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(
      and(
        eq(workspaceMembers.workspaceId, ask.workspaceId),
        inArray(workspaceMembers.userId, named),
        eq(users.kind, 'human'),
      ),
    );
  const teammates = new Set(found.map((row) => row.id));
  if (named.some((id) => id === ask.subjectId || !teammates.has(id))) {
    throw ApiError.badRequest(
      'Hand each piece to a person in this workspace other than the one leaving',
      'bad_teammate',
    );
  }
}

/** Why the bulk change left an issue: in the handover's words. */
const issueReason = (reason: string): Reason =>
  reason === 'not_found' || reason === 'unchanged' ? reason : 'forbidden';

async function handOnIssues(tx: Tx, ask: HandoverAsk, done: HandoverDone) {
  const asked = once(ask.issues);
  const ids = asked.map((item) => item.id).filter(isUuid);
  const rows =
    ids.length === 0
      ? []
      : await tx
          .select({ id: issues.id, assigneeId: issues.assigneeId })
          .from(issues)
          .where(and(eq(issues.workspaceId, ask.workspaceId), inArray(issues.id, ids)));
  const holder = new Map(rows.map((row) => [row.id, row.assigneeId]));
  const groups = new Map<string | null, string[]>();
  for (const item of asked) {
    if (!holder.has(item.id)) {
      done.skipped.push({ kind: 'issue', id: item.id, reason: 'not_found' });
    } else if (holder.get(item.id) !== ask.subjectId) {
      done.skipped.push({ kind: 'issue', id: item.id, reason: 'not_theirs' });
    } else {
      groups.set(item.to, [...(groups.get(item.to) ?? []), item.id]);
    }
  }
  for (const [to, group] of groups) {
    const outcome = await applyBulk(tx, ask.actor, {
      workspaceId: ask.workspaceId,
      role: ask.asker.role,
      viewerId: ask.asker.id,
      ids: group,
      change: { kind: 'assignee', assigneeId: to },
      agentId: null,
    });
    done.changed.issues.push(...outcome.changed);
    for (const skip of outcome.skipped) {
      done.skipped.push({ kind: 'issue', id: skip.id, reason: issueReason(skip.reason) });
    }
  }
}

/** A refusal from a piece's own write path, as a reason to skip it; anything else is thrown. */
function refusal(error: unknown): Reason {
  if (error instanceof ApiError && error.statusCode === 404) return 'not_found';
  if (error instanceof ApiError && error.statusCode === 403) return 'forbidden';
  throw error;
}

async function handOnDecisions(tx: Tx, ask: HandoverAsk, done: HandoverDone) {
  const reader: DecisionActor = ask.asker;
  for (const item of once(ask.decisions)) {
    const skip = (reason: Reason) => done.skipped.push({ kind: 'decision', id: item.id, reason });
    if (!isUuid(item.id)) {
      skip('not_found');
      continue;
    }
    if (!can(reader.role, 'decision:propose')) {
      skip('forbidden');
      continue;
    }
    const [row] = await tx
      .select({ ownerId: decisions.ownerId })
      .from(decisions)
      .where(and(eq(decisions.id, item.id), eq(decisions.workspaceId, ask.workspaceId)));
    if (!row) skip('not_found');
    else if (row.ownerId !== ask.subjectId) skip('not_theirs');
    else {
      try {
        await applyDecisionUpdate(tx, ask.actor, reader, {
          workspaceId: ask.workspaceId,
          id: item.id,
          body: { ownerId: item.to },
        });
        done.changed.decisions.push(item.id);
      } catch (error) {
        skip(refusal(error));
      }
    }
  }
}

async function handOnMeetings(tx: Tx, ask: HandoverAsk, done: HandoverDone) {
  for (const item of once(ask.meetings)) {
    const skip = (reason: Reason) => done.skipped.push({ kind: 'meeting', id: item.id, reason });
    if (!isUuid(item.id)) {
      skip('not_found');
      continue;
    }
    try {
      const outcome = await handOverMeeting(tx, ask.actor, {
        workspaceId: ask.workspaceId,
        meetingId: item.id,
        from: ask.subjectId,
        to: item.to,
        by: ask.asker,
      });
      if (outcome === 'changed') done.changed.meetings.push(item.id);
      else skip('not_theirs');
    } catch (error) {
      skip(refusal(error));
    }
  }
}

/** The whole handover, in the caller's transaction. */
export async function handOn(tx: Tx, ask: HandoverAsk): Promise<HandoverDone> {
  await assertTeammates(tx, ask);
  const done: HandoverDone = {
    changed: { issues: [], decisions: [], meetings: [] },
    skipped: [],
    note: null,
  };
  await handOnIssues(tx, ask, done);
  await handOnDecisions(tx, ask, done);
  await handOnMeetings(tx, ask, done);
  if (ask.note) {
    const post = await insertPost(tx, ask.actor, {
      workspaceId: ask.workspaceId,
      authorId: ask.asker.id,
      values: { kind: 'handover', body: ask.note },
    });
    done.note = { id: post.id, body: post.body };
  }
  return done;
}
