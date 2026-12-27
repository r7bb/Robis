import { z } from 'zod';
import { uuid } from '../schemas.ts';
import { contract } from './contract.ts';

/**
 * Importing issues into a board (C6): from a CSV file or a Robis workspace
 * export, each sent as the file itself, or from a GitHub repository, a
 * Linear team or a Jira Cloud project.
 * Statuses and labels are mapped; an issue the project has imported before
 * is skipped, so running the same import twice creates nothing new.
 */

/** The largest CSV file taken. */
export const IMPORT_CSV_MAX_BYTES = 1024 * 1024;
/** The largest export zip taken for import. */
export const IMPORT_ZIP_MAX_BYTES = 20 * 1024 * 1024;
/** How many rows that could not be read are listed back. */
export const IMPORT_PROBLEMS_SHOWN = 50;
/** The most issues one import from Linear or Jira brings. */
export const IMPORT_REMOTE_MAX_ISSUES = 5000;

const projectParams = z.object({ workspaceId: uuid, projectId: uuid });

const importResult = z.object({
  found: z.number().int().nonnegative(),
  created: z.number().int().nonnegative(),
  skipped: z.number().int().nonnegative(),
  labelsCreated: z.number().int().nonnegative(),
  comments: z.number().int().nonnegative(),
  /** Rows or lines that could not be read, with why; at most IMPORT_PROBLEMS_SHOWN. */
  problems: z.array(z.object({ row: z.number().int(), reason: z.string() })),
});

/** What an import from a tracker adds: links made between its issues, and assignees no member matched. */
const remoteResult = importResult.extend({
  linked: z.number().int().nonnegative(),
  /** Different people assigned there who are not in this workspace, so left unassigned. */
  peopleNotMatched: z.number().int().nonnegative(),
});

/** A key or token, sent for one request and never kept. */
const secret = z.string().trim().min(1).max(500);

const linearBody = z.object({ apiKey: secret });

const jiraBody = z.object({
  /** The site, as `acme.atlassian.net` or any https address on it; nothing else is asked. */
  site: z.string().trim().min(1).max(300),
  email: z.string().trim().min(3).max(320),
  apiToken: secret,
  projectKey: z
    .string()
    .trim()
    .regex(/^[A-Za-z][A-Za-z0-9_]{0,49}$/, 'A project key, such as ABC')
    .transform((key) => key.toUpperCase()),
});

export const importContracts = {
  'imports.csv': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/projects/:projectId/import/csv',
    summary:
      'Import issues from a CSV file whose first row names its columns (title, description, status, priority, labels, id).',
    params: projectParams,
    rawBody: 'text/csv',
    response: importResult,
  }),
  'imports.github': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/projects/:projectId/import/github',
    summary:
      "Import a GitHub repository's issues (not its pull requests), with labels and comments. The token, for a private repository or a higher rate limit, is used for this import alone and never kept.",
    params: projectParams,
    body: z.object({
      repo: z
        .string()
        .trim()
        .regex(/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9._-]{1,100}$/, 'As owner/name')
        // Never "." or "..", which a URL would read as a step up GitHub's paths.
        .refine((repo) => !/\/\.{1,2}$/.test(repo), 'As owner/name'),
      token: z.string().trim().min(1).max(255).optional(),
    }),
    response: importResult,
  }),
  'imports.linearTeams': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/projects/:projectId/import/linear/teams',
    summary:
      'The Linear teams a personal API key can read, each with how many issues it has. The key is used for this request alone and never kept.',
    params: projectParams,
    body: linearBody,
    response: z.object({
      teams: z.array(
        z.object({
          id: z.string(),
          name: z.string(),
          key: z.string(),
          issues: z.number().int().nonnegative(),
        }),
      ),
    }),
  }),
  'imports.linear': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/projects/:projectId/import/linear',
    summary:
      "Import a Linear team's issues (up to 5000), with labels, comments, assignees who are members here, due days, estimates, sub-issues and links. The key is used for this import alone and never kept.",
    params: projectParams,
    body: linearBody.extend({ teamId: z.string().trim().min(1).max(100) }),
    response: remoteResult,
  }),
  'imports.jiraPreview': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/projects/:projectId/import/jira/preview',
    summary:
      'A Jira Cloud project’s name and about how many issues it has, before importing. The token is used for this request alone and never kept.',
    params: projectParams,
    body: jiraBody,
    response: z.object({
      key: z.string(),
      name: z.string(),
      issues: z.number().int().nonnegative(),
    }),
  }),
  'imports.jira': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/projects/:projectId/import/jira',
    summary:
      "Import a Jira Cloud project's issues (up to 5000), with labels, comments, assignees who are members here, due days, story points, sub-tasks and links. The token is used for this import alone and never kept.",
    params: projectParams,
    body: jiraBody,
    response: remoteResult,
  }),
  'imports.robis': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/projects/:projectId/import/robis',
    summary:
      'Import the issues of a Robis workspace export, with their labels and comments, into this board, and its decisions, with their options, into this workspace.',
    params: projectParams,
    rawBody: 'application/zip',
    response: importResult.extend({
      /** Decisions made from the export; none for ones an earlier import already brought. */
      decisions: z.number().int().nonnegative(),
    }),
  }),
};
