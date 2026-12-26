import { z } from 'zod';
import { ISSUE_STATUSES } from '../domain.ts';
import { uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract } from './contract.ts';

/**
 * A board's issues as a graph of who waits on whom: every issue on the
 * board that waits on another or holds one up, the issues on other boards
 * they are linked to directly, and the links between them. At most
 * `ISSUE_GRAPH_NODES_MAX` issues; past that the answer says how many there
 * were, so the page can say what it left out.
 */

const graphIssue = z.object({
  id: uuid,
  key: z.string(),
  title: z.string(),
  status: z.enum(ISSUE_STATUSES),
  /** On the board asked for; otherwise on another board, linked to one that is. */
  onBoard: z.boolean(),
});

export const issueGraphContracts = {
  'projects.graph': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/projects/:projectId/graph',
    summary:
      'The issues on a board that wait on another or hold one up, the issues they are linked to on other boards, and each link, at most a few hundred issues.',
    params: workspaceParams.extend({ projectId: z.string() }),
    response: z.object({
      /** In key order, the board’s own unfinished work first kept when there are too many. */
      issues: z.array(graphIssue),
      /** Each link between two of the issues sent: `blockedId` waits on `blockerId`. */
      links: z.array(z.object({ blockerId: uuid, blockedId: uuid })),
      /** How many issues there were before any were left out. */
      total: z.number().int().nonnegative(),
      /** Whether some issues or links were left out because the board has too many. */
      capped: z.boolean(),
    }),
  }),
} as const;
