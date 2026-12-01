import { z } from 'zod';
import { uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

/**
 * Board templates: a board saved as a starting point, its open issues
 * (title, description, priority, labels) and whether it used triage, for
 * new boards in the workspace to begin from. Whoever may make boards saves
 * and uses them; whoever saved one, or an admin, removes it.
 */

/** Board templates a workspace keeps at most. */
export const BOARD_TEMPLATES_MAX = 20;
/** Open issues a board may have to be saved as a template. */
export const BOARD_TEMPLATE_ISSUES_MAX = 50;

const boardTemplate = z.object({
  id: uuid,
  name: z.string(),
  description: z.string().nullable(),
  issueCount: z.number().int().nonnegative(),
  triageEnabled: z.boolean(),
  createdBy: uuid.nullable(),
  createdAt: timestamp,
});

export const boardTemplateContracts = {
  'boardTemplates.list': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/board-templates',
    summary: 'The workspace’s saved board templates, by name.',
    params: workspaceParams,
    response: z.object({ templates: z.array(boardTemplate) }),
  }),
  'boardTemplates.save': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/projects/:projectId/board-template',
    summary:
      'Save a board as a template: its open issues (title, description, priority, labels) and whether it uses triage. A snapshot; the board is not changed.',
    params: workspaceParams.extend({ projectId: z.string() }),
    body: z.object({
      name: z.string().trim().min(1).max(60),
      description: z.string().trim().max(200).optional(),
    }),
    status: 201,
    response: z.object({ template: boardTemplate }),
  }),
  'boardTemplates.remove': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/board-templates/:templateId',
    summary: 'Remove a board template; boards made from it stay as they are.',
    params: workspaceParams.extend({ templateId: z.string() }),
    status: 204,
    response: null,
  }),
} as const;
