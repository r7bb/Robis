import { z } from 'zod';
import { HOME_WIDGET_ID_MAX, HOME_WIDGETS } from '../home-layout.ts';
import { contract } from './contract.ts';

/**
 * As saved: a card the API knows. As read back, any short id, so a page
 * open from before a card was added or removed still reads the answer; the
 * home merges it with the cards it knows (`mergeHomeLayout`).
 */
const savedEntry = z.object({ id: z.enum(HOME_WIDGETS), shown: z.boolean() });
const readEntry = z.object({ id: z.string().max(HOME_WIDGET_ID_MAX), shown: z.boolean() });

/** Null: never arranged, so the home shows every card in the usual order. */
const layoutResponse = z.object({ widgets: z.array(readEntry).nullable() });

/** Your own home's arrangement, kept with your account so every device shows the same. */
export const homeLayoutContracts = {
  'homeLayout.get': contract({
    method: 'GET',
    path: '/auth/me/home-layout',
    summary:
      'How you arranged your home: which cards show, in what order. Null until you change it. Nobody else reads it.',
    response: layoutResponse,
  }),
  'homeLayout.set': contract({
    method: 'PUT',
    path: '/auth/me/home-layout',
    summary:
      'Arrange your home: the cards in order, each shown or hidden. Each card at most once; a card left out appears in its usual place.',
    body: z.object({
      widgets: z
        .array(savedEntry)
        .max(HOME_WIDGETS.length)
        .refine((list) => new Set(list.map((entry) => entry.id)).size === list.length, {
          message: 'Each card can be listed once',
        }),
    }),
    response: layoutResponse,
  }),
  'homeLayout.reset': contract({
    method: 'DELETE',
    path: '/auth/me/home-layout',
    summary: 'Put your home back as it was: every card, in the usual order.',
    response: layoutResponse,
  }),
} as const;
