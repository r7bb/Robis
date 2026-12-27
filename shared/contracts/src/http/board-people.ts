import { z } from 'zod';
import { uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

/**
 * Private boards: who is on one, and the admins' view of them by name.
 * A private board is read only by its people (`board-access.ts`).
 */

/** Ids stay plain strings: one that is not a board you may read is a 404, not a 400. */
const boardParams = workspaceParams.extend({ projectId: z.string() });

/** Someone on a board, as its People section shows them. */
const boardPerson = z.object({
  userId: uuid,
  name: z.string(),
  username: z.string().nullable(),
  kind: z.enum(['human', 'agent']),
  /** Their role in the workspace: a guest is on a board as anyone else is. */
  role: z.enum(['OWNER', 'ADMIN', 'MEMBER', 'GUEST']),
  addedAt: timestamp,
});

/** A change to who may read the board, as its people see it. */
const accessEvent = z.object({
  id: z.string(),
  kind: z.enum(['made_private', 'made_public', 'added', 'removed', 'admin_joined']),
  actorName: z.string().nullable(),
  /** Who was added or removed; null for a change to the board itself. */
  personName: z.string().nullable(),
  at: timestamp,
});

const people = z.object({
  private: z.boolean(),
  people: z.array(boardPerson),
  /** Who changed who may read it, newest first: an admin joining shows here. */
  events: z.array(accessEvent),
  /** Whether you may add and remove people. */
  canManage: z.boolean(),
  /** Whether you may make it private or public (an admin). */
  canChangePrivacy: z.boolean(),
});

/** Someone who would stop reading the board if it were made private. */
const losing = z.object({ userId: uuid, name: z.string(), username: z.string().nullable() });

/**
 * What the board shows outside the workspace. A public ideas page or
 * request form stays open when the board is made private, so the admin is
 * warned; links to its documents are turned off.
 */
const openToAnyone = z.object({
  /** Its public ideas page is on. */
  ideaPage: z.boolean(),
  /** Its public request form is on. */
  requestForm: z.boolean(),
  /** How many of its documents are shared by link: those links stop working. */
  sharedDocuments: z.number().int().nonnegative(),
});

export const boardPeopleContracts = {
  'boardPeople.list': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/projects/:projectId/people',
    summary:
      'Who is on a board, whether it is private, and who changed who may read it. On a public board the list grants nothing more than the workspace has.',
    params: boardParams,
    response: people,
  }),
  'boardPeople.add': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/projects/:projectId/people',
    summary:
      'Add someone in the workspace to a board: a member, a guest or an agent. On a private board they are the only ones who read it.',
    params: boardParams,
    body: z.object({ userId: uuid }),
    response: people,
  }),
  'boardPeople.remove': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/projects/:projectId/people/:userId',
    summary:
      'Take someone off a board, or leave it yourself. The last person on a private board stays.',
    params: boardParams.extend({ userId: z.string() }),
    response: people,
  }),
  'boardPeople.wouldLose': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/projects/:projectId/privacy/would-lose',
    summary:
      'Before a public board is made private: everyone who has touched it (filed, been given, said something on or watched its issues, or watched the board) and is not on it, so would stop reading it, and what it shows outside the workspace. Admins only.',
    params: boardParams,
    response: z.object({ people: z.array(losing), openToAnyone }),
  }),
  'boardPeople.setPrivacy': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/projects/:projectId/privacy',
    summary:
      'Make a board private, keeping on it whoever is named (and you), or public again. Admins only; recorded, and shown to the board’s people. Made private, its documents’ public links are turned off and whoever is not on it stops following it and its documents.',
    params: boardParams,
    body: z.object({
      private: z.boolean(),
      /** On making it private: who stays on it besides you. */
      keep: z.array(uuid).max(500).default([]),
    }),
    response: people,
  }),
  'privateBoards.list': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/private-boards',
    summary:
      'The workspace’s private boards, by name only, with how many people are on each and whether you are. Admins only; nothing on them is read here.',
    params: workspaceParams,
    response: z.object({
      boards: z.array(
        z.object({ id: uuid, name: z.string(), people: z.number().int(), joined: z.boolean() }),
      ),
    }),
  }),
  'privateBoards.join': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/private-boards/:projectId/join',
    summary:
      'Add yourself to a private board, as an admin. Recorded, and shown to the board’s people.',
    params: boardParams,
    response: z.object({ joined: z.literal(true) }),
  }),
} as const;
