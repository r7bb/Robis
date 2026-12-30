import type { Database } from '@robis/database';
import { can, contracts } from '@robis/shared';
import type { FastifyInstance } from 'fastify';
import { attendanceRecord } from '../attendance/store.ts';
import { serve } from '../contract.ts';
import { requireSeats } from '../organization/store.ts';
import {
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';

/**
 * The attendance record (organization mode), read only. The route needs
 * `reimbursement:file`: members and up, never a guest or an agent. A
 * stranger finds no workspace (404); where seats are not offered, nor is
 * this (`requireSeats`, 404). The owners and admins read everyone's count;
 * every other member reads only their own.
 */
export async function attendanceRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const reading = [requireAuth, requireMembership(db, 'reimbursement:file'), requireSeats(db)];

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
}
