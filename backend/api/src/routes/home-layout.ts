import { type Database, users } from '@robis/database';
import { contracts, readHomeLayout } from '@robis/shared';
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { serve } from '../contract.ts';
import { currentUser, requireAuth } from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';

/** Saves a minute: a person arranging their home, not a script. */
const SAVES_PER_MINUTE = 30;
/** Reads a minute: every home opened in every tab, with room to spare. */
const READS_PER_MINUTE = 120;

/**
 * Your home's arrangement: which cards show and in what order, kept with
 * your account so every device shows the same. Each route reads and
 * writes the signed-in person's own row only; there is no way to name
 * anyone else's.
 */
export async function homeLayoutRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const reading = rateLimit({
    name: 'home-layout-read',
    limit: READS_PER_MINUTE,
    windowMs: 60_000,
  });
  const saving = rateLimit({ name: 'home-layout', limit: SAVES_PER_MINUTE, windowMs: 60_000 });

  serve(
    app,
    contracts['homeLayout.get'],
    { preHandler: [requireAuth, reading] },
    async (request) => {
      const [row] = await db
        .select({ layout: users.homeLayout })
        .from(users)
        .where(eq(users.id, currentUser(request).id))
        .limit(1);
      // Stored before a card was removed, or by hand: only what still reads.
      return { widgets: readHomeLayout(row?.layout ?? null) };
    },
  );

  serve(
    app,
    contracts['homeLayout.set'],
    { preHandler: [requireAuth, saving] },
    async (request, { body }) => {
      const widgets = body.widgets.map(({ id, shown }) => ({ id, shown }));
      await db
        .update(users)
        .set({ homeLayout: widgets, updatedAt: new Date() })
        .where(eq(users.id, currentUser(request).id));
      return { widgets };
    },
  );

  serve(
    app,
    contracts['homeLayout.reset'],
    { preHandler: [requireAuth, saving] },
    async (request) => {
      await db
        .update(users)
        .set({ homeLayout: null, updatedAt: new Date() })
        .where(eq(users.id, currentUser(request).id));
      return { widgets: null };
    },
  );
}
