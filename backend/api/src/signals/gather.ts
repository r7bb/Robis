import {
  type AuditActor,
  customerRequests,
  customers,
  holdLock,
  issueRelations,
  issues,
  issueVisibleTo,
  recordAudit,
  type Tx,
} from '@robis/database';
import { CUSTOMERS_PER_ISSUE_MAX, RELATED_MAX } from '@robis/shared';
import { and, asc, count, desc, eq, inArray, or } from 'drizzle-orm';
import { ApiError } from '../errors.ts';
import { customersLockKey } from '../routes/customers.ts';

/** One issue, as its board hears of a change to it. */
type Touched = { id: string; projectId: string };

/** What gathering a theme did, and the issues whose boards should hear of it. */
export type Gathered = {
  customersAdded: number;
  customersSkipped: number;
  related: number;
  relatedSkipped: number;
  changed: Touched[];
};

type Gather = {
  workspaceId: string;
  userId: string;
  target: Touched;
  /** The theme's issues; any no longer in this workspace are passed over. */
  memberIds: readonly string[];
};

/**
 * Every customer who asked for one of the theme's issues, once each, the
 * newest asking first, with the newest note any of them left.
 */
async function askedInTheme(tx: Tx, workspaceId: string, memberIds: readonly string[]) {
  const rows = await tx
    .select({
      customerId: customerRequests.customerId,
      name: customers.name,
      note: customerRequests.note,
    })
    .from(customerRequests)
    .innerJoin(customers, eq(customers.id, customerRequests.customerId))
    .innerJoin(issues, eq(issues.id, customerRequests.issueId))
    .where(
      and(
        inArray(customerRequests.issueId, [...memberIds]),
        eq(customerRequests.workspaceId, workspaceId),
        eq(issues.workspaceId, workspaceId),
      ),
    )
    .orderBy(desc(customerRequests.createdAt), asc(customerRequests.customerId));
  const once = new Map<string, { customerId: string; name: string; note: string | null }>();
  for (const row of rows) {
    const known = once.get(row.customerId);
    if (!known) once.set(row.customerId, row);
    else if (!known.note && row.note) once.set(row.customerId, { ...known, note: row.note });
  }
  return [...once.values()];
}

/** List the theme's customers on the target, as many as it has room for. */
async function addCustomers(tx: Tx, actor: AuditActor, gather: Gather) {
  const { workspaceId, target, memberIds, userId } = gather;
  const asked = await askedInTheme(tx, workspaceId, memberIds);
  const listed = await tx
    .select({ customerId: customerRequests.customerId })
    .from(customerRequests)
    .where(eq(customerRequests.issueId, target.id));
  const already = new Set(listed.map((row) => row.customerId));
  const fresh = asked.filter((row) => !already.has(row.customerId));
  const room = Math.max(0, CUSTOMERS_PER_ISSUE_MAX - listed.length);
  const adding = fresh.slice(0, room);
  if (adding.length > 0) {
    await tx.insert(customerRequests).values(
      adding.map((row) => ({
        customerId: row.customerId,
        issueId: target.id,
        workspaceId,
        note: row.note,
        createdBy: userId,
      })),
    );
  }
  for (const row of adding) {
    await recordAudit(tx, actor, {
      workspaceId,
      entityType: 'issue',
      entityId: target.id,
      eventType: 'issue.customer_request_added',
      payload: { customerId: row.customerId, name: row.name },
    });
  }
  return { added: adding.length, skipped: fresh.length - adding.length };
}

/** How many related issues each of these has. */
async function relatedCounts(tx: Tx, ids: readonly string[]) {
  const counts = new Map(ids.map((id) => [id, 0]));
  if (ids.length === 0) return counts;
  const [low, high] = await Promise.all([
    tx
      .select({ id: issueRelations.lowId, n: count() })
      .from(issueRelations)
      .where(inArray(issueRelations.lowId, [...ids]))
      .groupBy(issueRelations.lowId),
    tx
      .select({ id: issueRelations.highId, n: count() })
      .from(issueRelations)
      .where(inArray(issueRelations.highId, [...ids]))
      .groupBy(issueRelations.highId),
  ]);
  for (const row of [...low, ...high]) counts.set(row.id, (counts.get(row.id) ?? 0) + row.n);
  return counts;
}

/** Relate the target to each of the theme's other issues that has room, in id order. */
async function relateMembers(tx: Tx, actor: AuditActor, gather: Gather, members: Touched[]) {
  const { workspaceId, target, userId } = gather;
  const others = members.filter((member) => member.id !== target.id);
  const linked = await tx
    .select({ lowId: issueRelations.lowId, highId: issueRelations.highId })
    .from(issueRelations)
    .where(or(eq(issueRelations.lowId, target.id), eq(issueRelations.highId, target.id)));
  const already = new Set(linked.map((row) => (row.lowId === target.id ? row.highId : row.lowId)));
  const fresh = others.filter((member) => !already.has(member.id));
  const counts = await relatedCounts(tx, [target.id, ...fresh.map((member) => member.id)]);
  const related: Touched[] = [];
  let skipped = 0;
  for (const member of fresh) {
    if (counts.get(target.id)! >= RELATED_MAX || counts.get(member.id)! >= RELATED_MAX) {
      skipped += 1;
      continue;
    }
    const [lowId, highId] = target.id < member.id ? [target.id, member.id] : [member.id, target.id];
    await tx.insert(issueRelations).values({ lowId, highId, workspaceId, createdBy: userId });
    await recordAudit(tx, actor, {
      workspaceId,
      entityType: 'issue',
      entityId: target.id,
      eventType: 'issue.related_added',
      payload: { otherId: member.id },
    });
    counts.set(target.id, counts.get(target.id)! + 1);
    related.push(member);
  }
  return { related, skipped };
}

/**
 * The target, held for the rest of the transaction, and refused if it was
 * marked a duplicate since the route looked: marking one moves its
 * customers away, so none may be added to it after.
 */
async function holdTarget(tx: Tx, workspaceId: string, issueId: string) {
  const [held] = await tx
    .select({ duplicateOfId: issues.duplicateOfId })
    .from(issues)
    .where(and(eq(issues.id, issueId), eq(issues.workspaceId, workspaceId)))
    .for('update');
  if (!held) throw ApiError.notFound('Issue not found');
  if (held.duplicateOfId) throw targetIsDuplicate();
}

/** A theme is gathered onto the issue a duplicate copies, not onto the duplicate. */
export const targetIsDuplicate = () =>
  ApiError.conflict('That issue is marked a duplicate: choose the one it copies', 'is_duplicate');

/**
 * Gather a theme onto one issue, in the caller's transaction: every
 * customer who asked for any of its issues is listed on it (up to
 * CUSTOMERS_PER_ISSUE_MAX, the newest asking first), and it is related to
 * each of the theme's other issues (up to RELATED_MAX on either side). The
 * theme's issues and their requests stay as they were. Both workspace
 * locks the single-link routes take, in the order they are always taken,
 * so the counts cannot be passed by a change made at the same moment.
 */
export async function gatherTheme(tx: Tx, actor: AuditActor, gather: Gather): Promise<Gathered> {
  const { workspaceId, memberIds } = gather;
  await holdLock(tx, customersLockKey(workspaceId));
  await holdLock(tx, `relations:${workspaceId}`);
  await holdTarget(tx, workspaceId, gather.target.id);
  const members = await tx
    .select({ id: issues.id, projectId: issues.projectId })
    .from(issues)
    .where(
      and(
        inArray(issues.id, [...memberIds]),
        eq(issues.workspaceId, workspaceId),
        // One on a private board the gatherer is not on is passed over, as one gone is.
        issueVisibleTo(gather.userId, issues.id),
      ),
    )
    .orderBy(asc(issues.id));
  const ids = members.map((member) => member.id);
  const customersDone =
    ids.length > 0 ? await addCustomers(tx, actor, { ...gather, memberIds: ids }) : null;
  const { related, skipped } = await relateMembers(tx, actor, gather, members);
  const changed = customersDone?.added || related.length ? [gather.target, ...related] : [];
  return {
    customersAdded: customersDone?.added ?? 0,
    customersSkipped: customersDone?.skipped ?? 0,
    related: related.length,
    relatedSkipped: skipped,
    changed,
  };
}
