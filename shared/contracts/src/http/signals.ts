import { z } from 'zod';
import { ISSUE_STATUSES } from '../domain.ts';
import { uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

/**
 * Signals: a workspace's customer requests grouped by what they are about,
 * so a team sees which problems keep coming up. Worked out when read, never
 * kept: the groups come from the titles of the issues customers asked for,
 * compared by the ML service when it answers, else by their words.
 */

/**
 * The newest requests Signals reads. Past this it groups only these, and
 * says how many there are in all.
 */
export const SIGNALS_REQUESTS_MAX = 3000;

/** The most themes the page shows, most asked for first. */
export const SIGNALS_THEMES_SHOWN = 100;

/** The most issues one theme lists, and one action takes. */
export const SIGNAL_THEME_ISSUES_MAX = 200;

/** The most customers a theme names; `customers` says how many in all. */
export const SIGNAL_THEME_NAMES_SHOWN = 5;

const theme = z.object({
  /** The title most like the rest of the theme's, as its name. */
  label: z.string(),
  requests: z.number().int().nonnegative(),
  customers: z.number().int().nonnegative(),
  /** Some of the customers, the newest asking first. */
  customerNames: z.array(z.string()),
  newestAt: timestamp,
  /** Requests in the last 14 days, and in the 14 before. */
  recent: z.number().int().nonnegative(),
  previous: z.number().int().nonnegative(),
  /** More in the last 14 days than the 14 before. */
  rising: z.boolean(),
  /** All its issues; `issues` stops at SIGNAL_THEME_ISSUES_MAX. */
  issueCount: z.number().int().nonnegative(),
  issues: z.array(
    z.object({
      id: uuid,
      key: z.string(),
      title: z.string(),
      status: z.enum(ISSUE_STATUSES),
      projectId: uuid,
      projectName: z.string(),
      requests: z.number().int().nonnegative(),
    }),
  ),
});

const themeIssueIds = z.array(uuid).min(1).max(SIGNAL_THEME_ISSUES_MAX);

/** What gathering a theme onto one issue did. */
const gathered = z.object({
  issue: z.object({ id: uuid, key: z.string(), title: z.string(), projectId: uuid }),
  /** Customers newly listed on the issue. */
  customersAdded: z.number().int().nonnegative(),
  /** Customers left off: the issue already lists as many as it may. */
  customersSkipped: z.number().int().nonnegative(),
  /** The theme's other issues newly related to it. */
  related: z.number().int().nonnegative(),
  /** Left unrelated: one side already has as many related issues as it may. */
  relatedSkipped: z.number().int().nonnegative(),
});

export const signalContracts = {
  'signals.list': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/signals',
    summary:
      "The workspace's customer requests grouped into themes, most asked for first, optionally only one board's: each with its requests, customers, newest request and whether it is rising.",
    params: workspaceParams,
    query: z.object({ projectId: uuid.optional() }),
    response: z.object({
      themes: z.array(theme),
      /** How the titles were compared, and the likeness two had to reach. */
      similarity: z.object({
        by: z.enum(['embeddings', 'service-words', 'words']),
        threshold: z.number().min(0).max(1),
      }),
      /** Requests grouped, and in all: past SIGNALS_REQUESTS_MAX only the newest are. */
      considered: z.number().int().nonnegative(),
      total: z.number().int().nonnegative(),
    }),
  }),
  'signals.createIssue': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/signals/issue',
    summary:
      "File one issue for a theme on a board, listing every customer who asked for any of the theme's issues and related to each of them.",
    params: workspaceParams,
    body: z.object({
      projectId: uuid,
      title: z.string().trim().min(1).max(200),
      issueIds: themeIssueIds,
    }),
    status: 201,
    response: gathered,
  }),
  'signals.link': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/signals/link',
    summary:
      "Gather a theme onto an issue already there: it lists every customer who asked for any of the theme's issues and is related to each of them.",
    params: workspaceParams,
    body: z.object({ issueId: uuid, issueIds: themeIssueIds }),
    response: gathered,
  }),
} as const;
