import { z } from 'zod';
import { ISSUE_STATUSES } from '../domain.ts';
import { withoutHiddenMarks } from '../hidden-marks.ts';
import { uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

/**
 * Customer requests: which customers asked for an issue. A workspace keeps
 * its customers by business name only, with no emails or contact details;
 * a name typed on an issue finds the customer whatever its case, or makes
 * one. Ids in paths stay plain strings: one that is not here is a 404.
 */

/** The most customers one issue may list as asking for it. */
export const CUSTOMERS_PER_ISSUE_MAX = 50;

/** The most customers one workspace keeps. */
export const CUSTOMERS_MAX = 500;

/** The longest a customer's name may be. */
export const CUSTOMER_NAME_MAX = 80;

/** The longest note on a request may be. */
export const CUSTOMER_NOTE_MAX = 280;

/** The most requests one customer's list shows; `total` says how many in all. */
export const CUSTOMER_REQUESTS_SHOWN = 100;

/** A name, trimmed and without hidden marks; one that is nothing but those is blank. */
const customerName = z
  .string()
  .trim()
  .min(1, 'Name the customer')
  .max(CUSTOMER_NAME_MAX, `Keep it to ${CUSTOMER_NAME_MAX} characters`)
  .transform((text) => withoutHiddenMarks(text).trim())
  .pipe(z.string().min(1, 'Name the customer'));

/** A note as written, without hidden marks: trimmed, and blank means none. */
const customerNote = z
  .string()
  .trim()
  .max(CUSTOMER_NOTE_MAX, `Keep it to ${CUSTOMER_NOTE_MAX} characters`)
  .transform((text) => withoutHiddenMarks(text).trim() || null)
  .nullable();

const customer = z.object({
  id: uuid,
  name: z.string(),
  createdAt: timestamp,
});

const customerParams = workspaceParams.extend({ customerId: z.string() });
const issueParams = workspaceParams.extend({ issueId: z.string() });

const requestList = z.object({
  requests: z.array(
    z.object({
      customerId: uuid,
      name: z.string(),
      note: z.string().nullable(),
      createdAt: timestamp,
    }),
  ),
});

export const customerContracts = {
  'customers.list': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/customers',
    summary:
      "A workspace's customers, by name, each with how many open issues they asked for and how many in all.",
    params: workspaceParams,
    response: z.object({
      customers: z.array(
        customer.extend({
          openIssues: z.number().int().nonnegative(),
          issues: z.number().int().nonnegative(),
        }),
      ),
    }),
  }),
  'customers.requests': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/customers/:customerId/requests',
    summary:
      'The issues one customer asked for, across every board, each with its note: open work first, then the newest asked.',
    params: customerParams,
    response: z.object({
      customer: customer.pick({ id: true, name: true }),
      requests: z.array(
        z.object({
          issueId: uuid,
          key: z.string(),
          title: z.string(),
          status: z.enum(ISSUE_STATUSES),
          projectId: uuid,
          projectName: z.string(),
          note: z.string().nullable(),
          createdAt: timestamp,
        }),
      ),
      /** All of them; the list stops at CUSTOMER_REQUESTS_SHOWN. */
      total: z.number().int().nonnegative(),
    }),
  }),
  'customers.rename': contract({
    method: 'PATCH',
    path: '/workspaces/:workspaceId/customers/:customerId',
    summary: 'Rename a customer; names stay unique in the workspace, whatever their case.',
    params: customerParams,
    body: z.object({ name: customerName }),
    response: z.object({ customer }),
  }),
  'customers.delete': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/customers/:customerId',
    summary: 'Delete a customer; it comes off every issue it asked for.',
    params: customerParams,
    status: 204,
    response: null,
  }),
  'issues.customerRequests': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/issues/:issueId/customer-requests',
    summary: 'The customers who asked for this issue, by name, each with its note.',
    params: issueParams,
    response: requestList,
  }),
  'issues.addCustomerRequest': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/issues/:issueId/customer-requests',
    summary:
      'Say a customer asked for this issue, by name: the customer is found whatever its case, or made. Adding the same customer again changes its note.',
    params: issueParams,
    body: z.object({ name: customerName, note: customerNote.optional() }),
    status: 201,
    response: requestList,
  }),
  'issues.removeCustomerRequest': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/issues/:issueId/customer-requests/:customerId',
    summary: 'Take a customer off this issue; the customer stays in the workspace.',
    params: issueParams.extend({ customerId: z.string() }),
    response: requestList,
  }),
} as const;
