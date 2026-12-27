import {
  type Database,
  holdLock,
  issues,
  issueVisibleTo,
  publishEvent,
  type Tx,
  workflowProposals,
  workspaces,
} from '@robis/database';
import {
  can,
  contracts,
  isUuid,
  type ProposalField,
  WORKFLOW_LIMITS,
  type WorkflowKey,
} from '@robis/shared';
import { and, eq, gt, isNull, or } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import {
  auditActor,
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
  requirePicture,
} from '../plugins/authz.ts';
import { withIdempotency } from '../plugins/idempotency.ts';
import { rateLimit } from '../plugins/rate-limit.ts';
import { proposalsToday, workflowOfAgent } from '../workflows/catalogue.ts';
import {
  approveProposal,
  approverForIssue,
  declineProposal,
  fileProposal,
  makeChange,
  readProposals,
  splitChange,
} from '../workflows/proposals.ts';
import { assertAssignable } from './issue-writes.ts';
import { labelsStillHere } from './labels.ts';
import { readableWorkspaces } from './overview.ts';

/** Answers to proposals one person may give in a minute. */
const DECISIONS_PER_MINUTE = 60;
/** Proposals one agent may file in a minute. */
const FILINGS_PER_MINUTE = 60;
/** Reads of proposals one person may make in a minute. */
const READS_PER_MINUTE = 120;

/** Who may propose here, and what it may set at once: null for anyone else. */
type Proposer = {
  workflow: WorkflowKey | null;
  direct: { priority: boolean; labels: boolean };
};

/**
 * Who may propose: a workflow's agent while its workflow is on and not
 * paused, within the workspace's proposals for the day, with what an admin
 * let it set at once; and the workspace's triage agent, which sets nothing
 * at once. Anyone else is refused.
 */
async function proposerOf(db: Database, workspaceId: string, agentId: string): Promise<Proposer> {
  const workflow = await workflowOfAgent(db, workspaceId, agentId);
  if (workflow) {
    if (!workflow.active) {
      throw ApiError.conflict(
        'This workflow is off or paused; nothing was proposed',
        'workflow_paused',
      );
    }
    return {
      workflow: workflow.key,
      direct: { priority: workflow.directPriority, labels: workflow.directLabels },
    };
  }
  const [workspace] = await db
    .select({ triageAgentId: workspaces.triageAgentId })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId));
  if (workspace?.triageAgentId === agentId) {
    return { workflow: null, direct: { priority: false, labels: false } };
  }
  throw ApiError.forbidden('Only a workflow or the triage agent proposes changes');
}

/**
 * The day's bound on proposals here, for every agent that files them: one
 * filing at a time per workspace counts and files, so a burst cannot pass
 * the bound together.
 */
async function withinDailyProposals(tx: Tx, workspaceId: string) {
  await holdLock(tx, `proposals:${workspaceId}`);
  if ((await proposalsToday(tx, workspaceId, new Date())) >= WORKFLOW_LIMITS.proposalsPerDay) {
    throw new ApiError(
      429,
      'workflow_cap',
      `This workspace’s agents have made their ${WORKFLOW_LIMITS.proposalsPerDay} proposals for today`,
    );
  }
}

function viewerOf(request: FastifyRequest) {
  const user = currentUser(request);
  return { id: user.id, kind: user.kind, role: currentMembership(request).role };
}

/** A proposal's id from the path, or not found. */
function proposalIdOf(proposalId: string) {
  if (!isUuid(proposalId)) throw ApiError.notFound('Proposal not found');
  return proposalId;
}

/**
 * Proposals (agent workflows): an agent asks, a person answers. Filing is
 * for the workspace's triage agent and its workflows' agents alone, each
 * through its own token, so the permission matrix, the idempotency ledger
 * and the 404 rules apply to it as to any agent. Answering is for a
 * person: the one asked, an admin, or anyone who may edit issues when
 * nobody in particular was asked.
 */
export async function proposalRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const readers = [requireAuth, requireMembership(db, 'issue:read')];
  const readLimit = rateLimit({
    name: 'proposal-reads',
    limit: READS_PER_MINUTE,
    windowMs: 60_000,
  });
  const decideLimit = rateLimit({
    name: 'proposal-decisions',
    limit: DECISIONS_PER_MINUTE,
    windowMs: 60_000,
  });

  serve(
    app,
    contracts['proposals.create'],
    {
      preHandler: [
        requireAuth,
        requireMembership(db, 'issue:update'),
        rateLimit({ name: 'proposal-filings', limit: FILINGS_PER_MINUTE, windowMs: 60_000 }),
      ],
    },
    async (request, { params: { issueId }, body }, reply) => {
      const user = currentUser(request);
      const { workspaceId } = currentMembership(request);
      if (user.kind !== 'agent') {
        throw ApiError.forbidden('Only an agent proposes; make the change yourself');
      }
      const proposer = await proposerOf(db, workspaceId, user.id);
      if (!isUuid(issueId)) throw ApiError.notFound('Issue not found');
      const [issue] = await db
        .select({ id: issues.id, projectId: issues.projectId })
        .from(issues)
        .where(
          and(
            eq(issues.id, issueId),
            eq(issues.workspaceId, workspaceId),
            issueVisibleTo(user.id, issues.id),
          ),
        );
      if (!issue) throw ApiError.notFound('Issue not found');

      const { change } = body;
      if (change.labelIds) {
        const unique = [...new Set(change.labelIds)];
        const known = await labelsStillHere(db, workspaceId, unique);
        if (known.length !== unique.length) {
          throw ApiError.badRequest('A label is not one of this workspace’s', 'bad_label');
        }
      }
      if (change.assigneeId) await assertAssignable(db, workspaceId, change.assigneeId);
      const approverId = await approverForIssue(db, workspaceId, issue, new Date());
      const { direct, waiting } = splitChange(change, proposer.direct);

      return withIdempotency(db, request, reply, 201, async () => {
        const { proposalId, applied } = await db.transaction(async (tx) => {
          if (waiting) await withinDailyProposals(tx, workspaceId);
          const made: ProposalField[] = direct
            ? await makeChange(tx, auditActor(request), {
                workspaceId,
                issueId,
                agentId: user.id,
                change: direct,
              })
            : [];
          const id = waiting
            ? await fileProposal(tx, auditActor(request), {
                workspaceId,
                agentId: user.id,
                workflow: proposer.workflow,
                step: body.step,
                issueId,
                change: waiting,
                approverId,
              })
            : null;
          return { proposalId: id, applied: made };
        });
        if (applied.length > 0) {
          await publishEvent(db, {
            type: 'issue.updated',
            workspaceId,
            projectId: issue.projectId,
            issueId,
            actorId: user.id,
          });
        }
        const [proposal] = proposalId
          ? await readProposals(
              db,
              workspaceId,
              eq(workflowProposals.id, proposalId),
              viewerOf(request),
            )
          : [];
        return { proposal: proposal ?? null, applied };
      });
    },
  );

  serve(
    app,
    contracts['proposals.forIssue'],
    { preHandler: [...readers, readLimit] },
    async (request, { params: { issueId } }) => {
      const { workspaceId } = currentMembership(request);
      if (!isUuid(issueId)) throw ApiError.notFound('Issue not found');
      const proposals = await readProposals(
        db,
        workspaceId,
        and(
          eq(workflowProposals.issueId, issueId),
          eq(workflowProposals.status, 'pending'),
          gt(workflowProposals.expiresAt, new Date()),
        ),
        viewerOf(request),
      );
      return { proposals };
    },
  );

  serve(
    app,
    contracts['proposals.mine'],
    // Ready first, as a workspace's own routes are: terms agreed, a picture set.
    { preHandler: [requireAuth, requirePicture, readLimit] },
    async (request) => {
      const user = currentUser(request);
      // A person decides: an agent's own token is waiting on nothing.
      if (user.kind === 'agent') return { proposals: [] };
      const now = new Date();
      const lists = await Promise.all(
        (await readableWorkspaces(db, user))
          .filter((w) => can(w.role, 'issue:update'))
          .map(async (w) => {
            const viewer = { id: user.id, kind: user.kind, role: w.role };
            // As mayDecide answers: an admin anything, the rest what they
            // were asked or what nobody in particular was.
            const mine = can(w.role, 'automation:manage')
              ? undefined
              : or(isNull(workflowProposals.approverId), eq(workflowProposals.approverId, user.id));
            const waiting = await readProposals(
              db,
              w.id,
              and(
                eq(workflowProposals.status, 'pending'),
                gt(workflowProposals.expiresAt, now),
                mine,
              ),
              viewer,
            );
            return waiting
              .filter((proposal) => proposal.canDecide)
              .map((proposal) => ({ ...proposal, workspaceId: w.id, workspaceName: w.name }));
          }),
      );
      return { proposals: lists.flat() };
    },
  );

  serve(
    app,
    contracts['proposals.get'],
    { preHandler: [...readers, readLimit] },
    async (request, { params: { proposalId } }) => {
      const { workspaceId } = currentMembership(request);
      const [proposal] = await readProposals(
        db,
        workspaceId,
        eq(workflowProposals.id, proposalIdOf(proposalId)),
        viewerOf(request),
      );
      if (!proposal) throw ApiError.notFound('Proposal not found');
      return { proposal };
    },
  );

  /** After a decision: the proposal as it now stands, and the issue for open pages. */
  async function decided(request: FastifyRequest, proposalId: string, issueChanged: boolean) {
    const { workspaceId } = currentMembership(request);
    const [proposal] = await readProposals(
      db,
      workspaceId,
      eq(workflowProposals.id, proposalId),
      viewerOf(request),
    );
    if (!proposal) throw ApiError.notFound('Proposal not found');
    if (issueChanged) {
      const [issue] = await db
        .select({ projectId: issues.projectId })
        .from(issues)
        .where(eq(issues.id, proposal.issueId));
      if (issue) {
        await publishEvent(db, {
          type: 'issue.updated',
          workspaceId,
          projectId: issue.projectId,
          issueId: proposal.issueId,
          actorId: currentUser(request).id,
        });
      }
    }
    return { proposal };
  }

  serve(
    app,
    contracts['proposals.approve'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:update'), decideLimit] },
    async (request, { params: { proposalId } }, reply) => {
      const { workspaceId } = currentMembership(request);
      const id = proposalIdOf(proposalId);
      return withIdempotency(db, request, reply, 200, async () => {
        await db.transaction((tx) =>
          approveProposal(tx, auditActor(request), viewerOf(request), {
            workspaceId,
            proposalId: id,
          }),
        );
        return decided(request, id, true);
      });
    },
  );

  serve(
    app,
    contracts['proposals.decline'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:update'), decideLimit] },
    async (request, { params: { proposalId }, body }, reply) => {
      const { workspaceId } = currentMembership(request);
      const id = proposalIdOf(proposalId);
      return withIdempotency(db, request, reply, 200, async () => {
        await db.transaction((tx) =>
          declineProposal(tx, auditActor(request), viewerOf(request), {
            workspaceId,
            proposalId: id,
            reason: body.reason || null,
          }),
        );
        return decided(request, id, false);
      });
    },
  );
}
