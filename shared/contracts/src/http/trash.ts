import { z } from 'zod';
import { TRASH_KEEP_DAYS, TRASH_SHOWN_MAX } from '../issue-trash.ts';
import { uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

/** Ids stay plain strings: one that is not in the Trash is a 404, not a 400. */
const itemParams = workspaceParams.extend({ issueId: z.string() });

const trashed = z.object({
  issueId: uuid,
  key: z.string(),
  title: z.string(),
  /** The board it comes back to; null once that board has been deleted. */
  projectId: uuid.nullable(),
  boardName: z.string().nullable(),
  /** Whether its board is archived, so it cannot come back until the board does. */
  boardArchived: z.boolean(),
  deletedBy: z.object({ id: uuid, name: z.string() }).nullable(),
  deletedAt: timestamp,
  purgeAfter: timestamp,
  /** Whole days before it is gone for good. */
  daysLeft: z.number().int().nonnegative(),
});

/**
 * The Trash: deleted issues, kept for `TRASH_KEEP_DAYS` days so they can
 * be brought back. For whoever may delete issues.
 */
export const trashContracts = {
  'trash.list': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/trash',
    summary: `Deleted issues still in the Trash, newest first: at most ${TRASH_SHOWN_MAX}. Each is kept ${TRASH_KEEP_DAYS} days.`,
    params: workspaceParams,
    response: z.object({ items: z.array(trashed), total: z.number().int().nonnegative() }),
  }),
  'trash.restore': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/trash/:issueId/restore',
    summary:
      'Bring a deleted issue back to its board, with its key, comments, labels and the rest that still make sense. 409 when its board has gone or is archived.',
    params: itemParams,
    response: z.object({
      issue: z.object({ id: uuid, key: z.string(), projectId: uuid, title: z.string() }),
    }),
  }),
  'trash.purge': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/trash/:issueId',
    summary: 'Delete one issue in the Trash for good, files and all. It cannot be brought back.',
    params: itemParams,
    status: 204,
    response: null,
  }),
  'trash.empty': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/trash',
    summary: 'Delete everything in the Trash for good. Returns how many went.',
    params: workspaceParams,
    response: z.object({ purged: z.number().int().nonnegative() }),
  }),
} as const;
