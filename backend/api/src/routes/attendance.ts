import type { Database } from '@robis/database';
import { can, contracts } from '@robis/shared';
import type { FastifyInstance } from 'fastify';
import { attendanceRecord } from '../attendance/store.ts';
import { setAttendanceExpectation } from '../attendance/write.ts';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import { requireSeats } from '../organization/store.ts';
import {
  auditActor,
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';

/** Expectation saves a person may make a minute: far more than anyone types. */
const WRITES_PER_MINUTE = 60;

/**
 * The attendance record (organization mode). Reading needs
 * `reimbursement:file`: members and up, never a guest or an agent. A
 * stranger finds no workspace (404); where seats are not offered, nor is
 * this (`requireSeats`, 404). The owners and admins read everyone's count;
 * every other member reads only their own. Every reader reads the
 * attendance expectation; only the owners and admins (`seat:manage`,
 * never an agent) set it.
 */
export async function attendanceRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const reading = [requireAuth, requireMembership(db, 'reimbursement:file'), requireSeats(db)];
  const limited = rateLimit({ name: 'attendance', limit: WRITES_PER_MINUTE, windowMs: 60_000 });

  serve(
    app,
    contracts['attendance.record'],
    { preHandler: reading },
    async (request, { query }) => {
      const { workspaceId, role } = currentMembership(request);
      const user = currentUser(request);
      const mayKeep = can(role, 'seat:manage') && user.kind !== 'agent';
      return attendanceRecord(db, workspaceId, { userId: user.id, mayKeep }, query);
    },
  );

  serve(
    app,
    contracts['attendance.expectation'],
    {
      preHandler: [requireAuth, requireMembership(db, 'seat:manage'), requireSeats(db), limited],
    },
    async (request, { body: { expectation } }) => {
      const user = currentUser(request);
      if (user.kind === 'agent') throw ApiError.forbidden();
      const actor = { ...auditActor(request), id: user.id };
      const { workspaceId } = currentMembership(request);
      await db.transaction((tx) =>
        setAttendanceExpectation(tx, actor, { workspaceId, expectation }),
      );
      return { expectation };
    },
  );
}
