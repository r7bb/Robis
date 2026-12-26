import { z } from 'zod';
import { ISSUE_STATUSES } from '../domain.ts';
import { uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract } from './contract.ts';

/**
 * Related to: two issues that bear on each other without either waiting on
 * the other. The link has no direction, so it shows on both issues.
 */

/** The most issues one issue may be linked to as related. */
export const RELATED_MAX = 20;

const issueParams = workspaceParams.extend({ issueId: z.string() });

const relatedIssue = z.object({
  id: uuid,
  key: z.string(),
  title: z.string(),
  status: z.enum(ISSUE_STATUSES),
});

const relatedList = z.object({ related: z.array(relatedIssue) });

export const issueRelationContracts = {
  'issues.related': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/issues/:issueId/related',
    summary: 'The issues linked to this one as related.',
    params: issueParams,
    response: relatedList,
  }),
  'issues.addRelated': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/issues/:issueId/related',
    summary:
      'Link two issues in this workspace as related; linking them again changes nothing, and an issue is never related to itself.',
    params: issueParams,
    body: z.object({ otherId: uuid }),
    status: 201,
    response: relatedList,
  }),
  'issues.removeRelated': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/issues/:issueId/related/:otherId',
    summary: 'Unlink two related issues, from either side.',
    params: issueParams.extend({ otherId: z.string() }),
    response: relatedList,
  }),
} as const;
