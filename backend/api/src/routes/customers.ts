import {
  boardVisibleTo,
  closedStatusList,
  customerRequests,
  customers,
  type Database,
  holdLock,
  issues,
  issueVisibleTo,
  pgErrorCode,
  projects,
  publishEvent,
  recordAudit,
  type Tx,
} from '@robis/database';
import {
  CUSTOMER_REQUESTS_SHOWN,
  CUSTOMERS_MAX,
  CUSTOMERS_PER_ISSUE_MAX,
  contracts,
  isUuid,
} from '@robis/shared';
import { and, asc, count, desc, eq, sql } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import {
  auditActor,
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';

const UNIQUE_VIOLATION = '23505';

/** A customer as the API answers with it. */
const CUSTOMER_ROW = { id: customers.id, name: customers.name, createdAt: customers.createdAt };

/**
 * Changes to one workspace's customers and their requests, one at a time;
 * marking an issue a duplicate, which moves its requests, takes it too.
 */
export const customersLockKey = (workspaceId: string) => `customers:${workspaceId}`;

/** A name another customer has, in any case, as the conflict the client shows. */
function nameTaken(error: unknown): never {
  if (pgErrorCode(error) === UNIQUE_VIOLATION) {
    throw ApiError.conflict('A customer with that name exists already', 'customer_exists');
  }
  throw error;
}

/** This workspace's customer by name, whatever its case, made if new. */
async function findOrMakeCustomer(
  tx: Tx,
  request: FastifyRequest,
  workspaceId: string,
  name: string,
) {
  const [found] = await tx
    .select({ id: customers.id, name: customers.name })
    .from(customers)
    .where(
      and(eq(customers.workspaceId, workspaceId), sql`lower(${customers.name}) = lower(${name})`),
    );
  if (found) return found;
  const [{ n } = { n: 0 }] = await tx
    .select({ n: count() })
    .from(customers)
    .where(eq(customers.workspaceId, workspaceId));
  if (n >= CUSTOMERS_MAX) {
    throw ApiError.conflict(`A workspace keeps at most ${CUSTOMERS_MAX} customers`, 'too_many');
  }
  const [made] = await tx
    .insert(customers)
    .values({ workspaceId, name, createdBy: currentUser(request).id })
    .returning({ id: customers.id, name: customers.name });
  return made!;
}

/**
 * Link a customer to an issue, or change the note of the link already
 * there. Says whether the link is new.
 */
async function linkCustomer(
  tx: Tx,
  request: FastifyRequest,
  link: { workspaceId: string; issueId: string; customerId: string; note?: string | null },
) {
  const { workspaceId, issueId, customerId, note } = link;
  const pair = and(
    eq(customerRequests.customerId, customerId),
    eq(customerRequests.issueId, issueId),
  );
  const [existing] = await tx
    .select({ issueId: customerRequests.issueId })
    .from(customerRequests)
    .where(pair);
  if (existing) {
    if (note !== undefined) await tx.update(customerRequests).set({ note }).where(pair);
    return false;
  }
  const [{ n } = { n: 0 }] = await tx
    .select({ n: count() })
    .from(customerRequests)
    .where(eq(customerRequests.issueId, issueId));
  if (n >= CUSTOMERS_PER_ISSUE_MAX) {
    throw ApiError.conflict(
      `An issue lists at most ${CUSTOMERS_PER_ISSUE_MAX} customers`,
      'too_many',
    );
  }
  await tx.insert(customerRequests).values({
    customerId,
    issueId,
    workspaceId,
    note: note ?? null,
    createdBy: currentUser(request).id,
  });
  return true;
}

/** A closed issue, to put open work first. */
const FINISHED = sql`${issues.status} in ${closedStatusList}`;

/**
 * The issues one customer asked for, across the workspace's boards: open
 * work first, then the newest asked, up to CUSTOMER_REQUESTS_SHOWN, with
 * how many in all. The issue's own workspace is checked too, not only the
 * request row's.
 */
async function requestsOfCustomer(
  db: Database,
  workspaceId: string,
  customerId: string,
  viewerId: string,
) {
  const asked = and(
    eq(customerRequests.customerId, customerId),
    eq(customerRequests.workspaceId, workspaceId),
    eq(issues.workspaceId, workspaceId),
    // An issue on a private board the viewer is not on is neither listed nor counted.
    boardVisibleTo(viewerId, issues.projectId),
  );
  const [rows, [counted]] = await Promise.all([
    db
      .select({
        issueId: issues.id,
        key: sql<string>`${projects.key} || '-' || ${issues.number}`,
        title: issues.title,
        status: issues.status,
        projectId: projects.id,
        projectName: projects.name,
        note: customerRequests.note,
        createdAt: customerRequests.createdAt,
      })
      .from(customerRequests)
      .innerJoin(issues, eq(issues.id, customerRequests.issueId))
      .innerJoin(projects, eq(projects.id, issues.projectId))
      .where(asked)
      .orderBy(asc(FINISHED), desc(customerRequests.createdAt), asc(issues.id))
      .limit(CUSTOMER_REQUESTS_SHOWN),
    db
      .select({ total: count() })
      .from(customerRequests)
      .innerJoin(issues, eq(issues.id, customerRequests.issueId))
      .where(asked),
  ]);
  return { requests: rows, total: counted?.total ?? 0 };
}

/** The most issues told of one customer's rename or delete. */
const ISSUES_TOLD_MAX = 200;

/**
 * Customer requests: which customers asked for an issue. Anyone who may
 * edit an issue adds or removes them; admins rename or delete a customer.
 * The note is never put in the audit trail, only who was added.
 */
export async function customerRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;

  async function issueIn(workspaceId: string, issueId: string, viewerId: string) {
    if (!isUuid(issueId)) throw ApiError.notFound('Issue not found');
    const [row] = await db
      .select({ id: issues.id, projectId: issues.projectId })
      .from(issues)
      .where(
        and(
          eq(issues.id, issueId),
          eq(issues.workspaceId, workspaceId),
          issueVisibleTo(viewerId, issues.id),
        ),
      );
    if (!row) throw ApiError.notFound('Issue not found');
    return row;
  }

  /** The customers who asked for this issue, by name. */
  async function requestsFor(issueId: string) {
    const requests = await db
      .select({
        customerId: customerRequests.customerId,
        name: customers.name,
        note: customerRequests.note,
        createdAt: customerRequests.createdAt,
      })
      .from(customerRequests)
      .innerJoin(customers, eq(customers.id, customerRequests.customerId))
      .where(eq(customerRequests.issueId, issueId))
      .orderBy(sql`lower(${customers.name})`);
    return { requests };
  }

  /** Each issue's board and page hears of the change. */
  async function issuesChanged(
    request: FastifyRequest,
    changed: readonly { id: string; projectId: string }[],
  ) {
    const { workspaceId } = currentMembership(request);
    const actorId = currentUser(request).id;
    for (const issue of changed) {
      await publishEvent(db, {
        type: 'issue.updated',
        workspaceId,
        projectId: issue.projectId,
        issueId: issue.id,
        actorId,
      });
    }
  }

  /**
   * The issues a customer asked for, to tell their boards of a rename or
   * delete: at most ISSUES_TOLD_MAX, as a card shows only a count; any past
   * that catch up on their board's next refresh.
   */
  function issuesOf(workspaceId: string, customerId: string) {
    return db
      .select({ id: issues.id, projectId: issues.projectId })
      .from(customerRequests)
      .innerJoin(issues, eq(issues.id, customerRequests.issueId))
      .where(
        and(
          eq(customerRequests.customerId, customerId),
          eq(customerRequests.workspaceId, workspaceId),
        ),
      )
      .limit(ISSUES_TOLD_MAX);
  }

  serve(
    app,
    contracts['customers.list'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:read')] },
    async (request) => {
      const { workspaceId } = currentMembership(request);
      // An issue on a private board the viewer is not on is not counted.
      const seen = issueVisibleTo(currentUser(request).id, sql`cr.issue_id`);
      const rows = await db
        .select({
          ...CUSTOMER_ROW,
          // Each an index lookup on the key's leading customer_id. The outer
          // table is named in full: Drizzle writes a lone column in a
          // one-table select as a bare "id", which the join below would take
          // as the issue's id.
          issues: sql<number>`(select count(*) from ${customerRequests} cr where cr.customer_id = ${customers}.id and ${seen})::int`,
          openIssues: sql<number>`(select count(*) from ${customerRequests} cr join ${issues} i on i.id = cr.issue_id where cr.customer_id = ${customers}.id and i.status not in ${closedStatusList} and ${seen})::int`,
        })
        .from(customers)
        .where(eq(customers.workspaceId, workspaceId))
        .orderBy(sql`lower(${customers.name})`, asc(customers.id));
      return { customers: rows };
    },
  );

  serve(
    app,
    contracts['customers.requests'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:read')] },
    async (request, { params: { customerId } }) => {
      const { workspaceId } = currentMembership(request);
      if (!isUuid(customerId)) throw ApiError.notFound('Customer not found');
      const [customer] = await db
        .select({ id: customers.id, name: customers.name })
        .from(customers)
        .where(and(eq(customers.id, customerId), eq(customers.workspaceId, workspaceId)));
      if (!customer) throw ApiError.notFound('Customer not found');
      return {
        customer,
        ...(await requestsOfCustomer(db, workspaceId, customerId, currentUser(request).id)),
      };
    },
  );

  serve(
    app,
    contracts['customers.rename'],
    { preHandler: [requireAuth, requireMembership(db, 'workspace:update')] },
    async (request, { params: { customerId }, body: { name } }) => {
      const { workspaceId } = currentMembership(request);
      if (!isUuid(customerId)) throw ApiError.notFound('Customer not found');
      const customer = await db
        .transaction(async (tx) => {
          await holdLock(tx, customersLockKey(workspaceId));
          const mine = and(eq(customers.id, customerId), eq(customers.workspaceId, workspaceId));
          const [before] = await tx.select({ name: customers.name }).from(customers).where(mine);
          if (!before) throw ApiError.notFound('Customer not found');
          const [row] = await tx
            .update(customers)
            .set({ name })
            .where(mine)
            .returning(CUSTOMER_ROW);
          await recordAudit(tx, auditActor(request), {
            workspaceId,
            entityType: 'customer',
            entityId: customerId,
            eventType: 'customer.renamed',
            payload: { name: row!.name, from: before.name },
          });
          return row!;
        })
        .catch(nameTaken);
      await issuesChanged(request, await issuesOf(workspaceId, customerId));
      return { customer };
    },
  );

  serve(
    app,
    contracts['customers.delete'],
    { preHandler: [requireAuth, requireMembership(db, 'workspace:update')] },
    async (request, { params: { customerId } }) => {
      const { workspaceId } = currentMembership(request);
      if (!isUuid(customerId)) throw ApiError.notFound('Customer not found');
      // Read before the delete takes the links with it.
      const affected = await issuesOf(workspaceId, customerId);
      await db.transaction(async (tx) => {
        await holdLock(tx, customersLockKey(workspaceId));
        const [gone] = await tx
          .delete(customers)
          .where(and(eq(customers.id, customerId), eq(customers.workspaceId, workspaceId)))
          .returning({ name: customers.name });
        if (!gone) throw ApiError.notFound('Customer not found');
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'customer',
          entityId: customerId,
          eventType: 'customer.deleted',
          payload: { name: gone.name },
        });
      });
      await issuesChanged(request, affected);
      return undefined;
    },
  );

  serve(
    app,
    contracts['issues.customerRequests'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:read')] },
    async (request, { params: { issueId } }) => {
      const issue = await issueIn(
        currentMembership(request).workspaceId,
        issueId,
        currentUser(request).id,
      );
      return requestsFor(issue.id);
    },
  );

  serve(
    app,
    contracts['issues.addCustomerRequest'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:update')] },
    async (request, { params: { issueId }, body: { name, note } }) => {
      const { workspaceId } = currentMembership(request);
      const issue = await issueIn(workspaceId, issueId, currentUser(request).id);
      await db.transaction(async (tx) => {
        // One change at a time per workspace, so two made at once cannot
        // both pass the counts, nor both make the same customer.
        await holdLock(tx, customersLockKey(workspaceId));
        const customer = await findOrMakeCustomer(tx, request, workspaceId, name);
        const added = await linkCustomer(tx, request, {
          workspaceId,
          issueId: issue.id,
          customerId: customer.id,
          note,
        });
        if (!added) return;
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'issue',
          entityId: issue.id,
          eventType: 'issue.customer_request_added',
          payload: { customerId: customer.id, name: customer.name },
        });
      });
      await issuesChanged(request, [issue]);
      return requestsFor(issue.id);
    },
  );

  serve(
    app,
    contracts['issues.removeCustomerRequest'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:update')] },
    async (request, { params: { issueId, customerId } }) => {
      const { workspaceId } = currentMembership(request);
      const issue = await issueIn(workspaceId, issueId, currentUser(request).id);
      if (!isUuid(customerId)) throw ApiError.notFound('Not found');
      const gone = await db.transaction(async (tx) => {
        const rows = await tx
          .delete(customerRequests)
          .where(
            and(
              eq(customerRequests.customerId, customerId),
              eq(customerRequests.issueId, issue.id),
              eq(customerRequests.workspaceId, workspaceId),
            ),
          )
          .returning({ customerId: customerRequests.customerId });
        if (rows.length === 0) return false;
        const [customer] = await tx
          .select({ name: customers.name })
          .from(customers)
          .where(and(eq(customers.id, customerId), eq(customers.workspaceId, workspaceId)));
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'issue',
          entityId: issue.id,
          eventType: 'issue.customer_request_removed',
          payload: { customerId, name: customer?.name ?? null },
        });
        return true;
      });
      if (gone) await issuesChanged(request, [issue]);
      return requestsFor(issue.id);
    },
  );
}
