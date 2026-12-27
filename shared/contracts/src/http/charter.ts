import { z } from 'zod';
import { CHARTER_VERSION_PATTERN } from '../charter.ts';
import { contract, timestamp } from './contract.ts';
import { documentParams } from './documents.ts';

/**
 * The team charter (D4): a text document an admin chooses as the
 * workspace's charter, one at a time. Each person in the team agrees to
 * it; an agreement names the words it agreed to (`version`, a fingerprint
 * of them), so once the words change it no longer counts and they are
 * asked again. Guests and agents read it and are never asked.
 */

const version = z.string().regex(CHARTER_VERSION_PATTERN, 'Not a charter version');

const person = z.object({
  userId: z.string(),
  name: z.string(),
  /** When they last agreed, to these words or earlier ones; null if never. */
  agreedAt: timestamp.nullable(),
  /** The version they agreed to; null if never. */
  agreedVersion: z.string().nullable(),
});

const charter = z.object({
  documentId: z.string(),
  title: z.string(),
  /** The words as they read now, by fingerprint (`charterVersion`). */
  version: z.string(),
  chosenAt: timestamp,
  chosenByName: z.string().nullable(),
  /** When the team was last asked to agree: chosen, or its words changed. */
  askedAt: timestamp,
  /** Everyone asked to agree: the people in the team, by name. */
  people: z.array(person),
});

const charterState = z.object({
  /** Null when this document is not the workspace's charter. */
  charter: charter.nullable(),
  /** Whether the reader may choose a charter, or stop using one (an admin). */
  mayChoose: z.boolean(),
  /** Whether the reader is asked to agree: a person in the team, not a guest or an agent. */
  mayAgree: z.boolean(),
});

export const charterContracts = {
  'charter.get': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/documents/:documentId/charter',
    summary:
      'Whether this document is the team charter, and if so who has agreed to its words as they read now and who has not yet.',
    params: documentParams,
    response: charterState,
  }),
  'charter.choose': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/documents/:documentId/charter',
    summary:
      'Make this text document the team charter, in place of any other; everyone in the team is asked to agree to it.',
    params: documentParams,
    response: charterState,
  }),
  'charter.clear': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/documents/:documentId/charter',
    summary: 'Stop using this document as the team charter; it stays as a document.',
    params: documentParams,
    response: charterState,
  }),
  'charter.agree': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/documents/:documentId/charter/agree',
    summary:
      'Agree to the charter’s words as you read them (`version`); refused with 409 when they have changed since.',
    params: documentParams,
    body: z.object({ version }),
    response: charterState,
  }),
} as const;
