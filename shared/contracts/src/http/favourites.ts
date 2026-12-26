import { z } from 'zod';
import { boardLayoutSchema } from '../board-layout.ts';
import { DOCUMENT_KINDS } from '../domain.ts';
import { boardFilterSchema, uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract } from './contract.ts';

/**
 * Favourites: boards, documents and saved views a person keeps within reach
 * in their sidebar, in an order of their own. Theirs alone: nobody else sees
 * them. Whoever can read a thing may keep it; one that is deleted, or no
 * longer theirs to read, drops out of the list. Ids in paths stay plain
 * strings: one that is not here is a 404, not a 400.
 */

/** What can be a favourite: a board, a document, or a board's saved view. */
export const FAVOURITE_KINDS = ['project', 'document', 'view'] as const;
export type FavouriteKind = (typeof FAVOURITE_KINDS)[number];

/** The most favourites one person keeps in a workspace: a short list within reach. */
export const FAVOURITES_MAX = 50;

const favouriteParams = workspaceParams.extend({
  kind: z.enum(FAVOURITE_KINDS),
  targetId: z.string(),
});

const favourite = z.object({
  id: uuid,
  kind: z.enum(FAVOURITE_KINDS),
  /** The board, document or saved view kept. */
  targetId: uuid,
  /** Its name or title now, so a rename shows here too. */
  name: z.string(),
  /** Its place in your order, lowest first. */
  position: z.number().int(),
  /** A document's kind: words or a whiteboard; null for the rest. */
  documentKind: z.enum(DOCUMENT_KINDS).nullable(),
  /** A saved view's board, filter and layout, to open it as kept; null for the rest. */
  view: z
    .object({
      projectId: uuid,
      projectName: z.string(),
      filter: boardFilterSchema,
      layout: boardLayoutSchema,
    })
    .nullable(),
});

export const favouriteContracts = {
  'favourites.list': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/favourites',
    summary:
      'The boards, documents and saved views you keep as favourites here, in your order. Nobody else sees them.',
    params: workspaceParams,
    response: z.object({ favourites: z.array(favourite) }),
  }),
  'favourites.add': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/favourites/:kind/:targetId',
    summary: `Keep a board, document or saved view as a favourite, last in your order; keeping it twice is once. At most ${FAVOURITES_MAX} here.`,
    params: favouriteParams,
    status: 204,
    response: null,
  }),
  'favourites.remove': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/favourites/:kind/:targetId',
    summary: 'Take a board, document or saved view out of your favourites.',
    params: favouriteParams,
    status: 204,
    response: null,
  }),
  'favourites.reorder': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/favourites/order',
    summary: 'Put your favourites in a new order: every one of them, each once, first to last.',
    params: workspaceParams,
    body: z.object({
      favouriteIds: z
        .array(uuid)
        .max(FAVOURITES_MAX)
        .refine((ids) => new Set(ids).size === ids.length, 'Name each favourite once'),
    }),
    response: z.object({ favourites: z.array(favourite) }),
  }),
} as const;
