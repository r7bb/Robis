import { type Database, users } from '@robis/database';
import { contracts, isDefaultSidebarGroups, readSidebarGroups } from '@robis/shared';
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { serve } from '../contract.ts';
import { currentUser, requireAuth } from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';

/** Saves a minute: a person folding and opening groups, not a script. */
const SAVES_PER_MINUTE = 60;
/** Reads a minute: every workspace opened in every tab, with room to spare. */
const READS_PER_MINUTE = 120;

/**
 * Your sidebar's groups: which are open and which hidden, kept with your
 * account so every device shows the same. Each route reads and writes the
 * signed-in person's own row only; there is no way to name anyone else's.
 */
export async function sidebarGroupsRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const reading = rateLimit({
    name: 'sidebar-groups-read',
    limit: READS_PER_MINUTE,
    windowMs: 60_000,
  });
  const saving = rateLimit({ name: 'sidebar-groups', limit: SAVES_PER_MINUTE, windowMs: 60_000 });

  serve(
    app,
    contracts['sidebarGroups.get'],
    { preHandler: [requireAuth, reading] },
    async (request) => {
      const [row] = await db
        .select({ groups: users.sidebarGroups })
        .from(users)
        .where(eq(users.id, currentUser(request).id))
        .limit(1);
      // Stored before a group was removed, or by hand: only what still reads.
      const state = readSidebarGroups(row?.groups ?? null);
      return { open: [...state.open], hidden: [...state.hidden] };
    },
  );

  serve(
    app,
    contracts['sidebarGroups.set'],
    { preHandler: [requireAuth, saving] },
    async (request, { body }) => {
      const state = readSidebarGroups(body);
      // The usual rail is kept as none at all, so a group added later reaches everyone.
      await db
        .update(users)
        .set({ sidebarGroups: isDefaultSidebarGroups(state) ? null : state, updatedAt: new Date() })
        .where(eq(users.id, currentUser(request).id));
      return { open: [...state.open], hidden: [...state.hidden] };
    },
  );
}
