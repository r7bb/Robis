import type { Database } from '@robis/database';
import {
  contracts,
  IMPORT_CSV_MAX_BYTES,
  IMPORT_PROBLEMS_SHOWN,
  IMPORT_ZIP_MAX_BYTES,
} from '@robis/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import { applyImport } from '../imports/apply.ts';
import { csvIssues } from '../imports/csv.ts';
import { GitHubRefused, githubIssues } from '../imports/github.ts';
import { type JiraAccess, jiraIssues, jiraPreview, jiraSite } from '../imports/jira.ts';
import { linearIssues, linearTeams } from '../imports/linear.ts';
import type { ImportedIssue, ImportProblem } from '../imports/model.ts';
import { RemoteRefused } from '../imports/remote.ts';
import { applyRemoteImport } from '../imports/remote-apply.ts';
import { NotAnExport, robisIssues } from '../imports/robis.ts';
import { landDecisions, robisDecisions } from '../imports/robis-decisions.ts';
import {
  auditActor,
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';
import { loadProject } from './projects.ts';

/**
 * Import issues into a board (C6), from a CSV file or a Robis export, each
 * sent as the file itself, or straight from GitHub, Linear or Jira, with a
 * key or token used for that import alone and never kept. Anyone who may make issues and labels may import; the
 * import is one transaction and one entry in the trail.
 */

const IMPORTS_PER_MINUTE = 6;
/** Imports from Linear or Jira a workspace runs an hour, whoever runs them: each asks a tracker many times. */
const REMOTE_IMPORTS_PER_HOUR = 10;
/** Looks at a tracker (its teams, a project's count) a workspace makes in ten minutes. */
const REMOTE_LOOKS_PER_TEN_MINUTES = 30;

/** A rate limit counted for the whole workspace, so its members share it. */
const perWorkspace = (name: string, limit: number, windowMs: number) =>
  rateLimit({
    name,
    limit,
    windowMs,
    key: (request) => `workspace:${(request.params as { workspaceId?: string }).workspaceId ?? ''}`,
  });

/** A tracker's refusal as the API's own answer; its words never hold the key. */
async function asking<T>(tracker: 'linear' | 'jira', run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (!(error instanceof RemoteRefused)) throw error;
    const status = error.status === 429 || error.status === 502 ? error.status : 400;
    throw new ApiError(status, `${tracker}_refused`, error.message);
  }
}

/** A Jira site and the person's access to it, the site checked to be Jira Cloud's own. */
function jiraAccess(body: { site: string; email: string; apiToken: string }): JiraAccess {
  const site = jiraSite(body.site);
  if (!site) {
    throw ApiError.badRequest(
      'Give your Jira Cloud address, such as https://your-team.atlassian.net',
      'bad_site',
    );
  }
  return { site, email: body.email, apiToken: body.apiToken };
}

/** Turned away before the body is read: no credentials, or a file over the limit. */
const admit = (limit: number) => async (request: FastifyRequest) => {
  if (Number(request.headers['content-length'] ?? 0) > limit) {
    throw new ApiError(
      413,
      'payload_too_large',
      `That file is larger than ${limit / 1024 / 1024} MB`,
    );
  }
  if (!request.headers.cookie && !request.headers.authorization) throw ApiError.unauthorized();
};

export async function importRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  app.addContentTypeParser(
    'text/csv',
    { parseAs: 'string', bodyLimit: IMPORT_CSV_MAX_BYTES },
    (_request, body, done) => done(null, body),
  );
  app.addContentTypeParser(
    'application/zip',
    { parseAs: 'buffer', bodyLimit: IMPORT_ZIP_MAX_BYTES },
    (_request, body, done) => done(null, body),
  );
  const guards = [
    requireAuth,
    // It may make labels as well as issues, so it asks what making a label asks.
    requireMembership(db, 'project:update'),
    rateLimit({ name: 'issues-import', limit: IMPORTS_PER_MINUTE, windowMs: 60_000 }),
  ];

  async function land(
    request: FastifyRequest,
    projectId: string,
    source: string,
    read: { issues: ImportedIssue[]; problems: ImportProblem[] },
  ) {
    const { workspaceId } = currentMembership(request);
    await loadProject(db, workspaceId, projectId, currentUser(request).id);
    const result = await applyImport(db, auditActor(request), currentUser(request), {
      workspaceId,
      projectId,
      source,
      issues: read.issues,
    });
    return { ...result, problems: read.problems.slice(0, IMPORT_PROBLEMS_SHOWN) };
  }

  serve(
    app,
    contracts['imports.csv'],
    { onRequest: [admit(IMPORT_CSV_MAX_BYTES)], preHandler: guards },
    async (request, { params }) => {
      if (typeof request.body !== 'string' || request.body.length === 0) {
        throw ApiError.badRequest('Send the CSV file as text/csv', 'not_csv');
      }
      return land(request, params.projectId, 'csv', csvIssues(request.body));
    },
  );

  serve(
    app,
    contracts['imports.github'],
    { preHandler: guards },
    async (request, { params, body }) => {
      let read: Awaited<ReturnType<typeof githubIssues>>;
      try {
        read = await githubIssues(body.repo, body.token);
      } catch (error) {
        if (!(error instanceof GitHubRefused)) throw error;
        const status = error.status === 429 || error.status === 502 ? error.status : 400;
        throw new ApiError(status, 'github_refused', error.message);
      }
      return land(request, params.projectId, 'github', read);
    },
  );

  // A tracker's routes count apart from files brought in: one does not use up the other.
  const trackerGuards = [
    requireAuth,
    requireMembership(db, 'project:update'),
    rateLimit({ name: 'issues-import-tracker', limit: IMPORTS_PER_MINUTE, windowMs: 60_000 }),
  ];
  const remoteGuards = [
    ...trackerGuards,
    perWorkspace('issues-import-remote', REMOTE_IMPORTS_PER_HOUR, 60 * 60_000),
  ];
  const lookGuards = [
    ...trackerGuards,
    perWorkspace('issues-import-look', REMOTE_LOOKS_PER_TEN_MINUTES, 10 * 60_000),
  ];

  /** A tracker's issues onto the board, a batch at a time, then the links between them. */
  async function landRemote(
    request: FastifyRequest,
    projectId: string,
    source: string,
    read: { issues: ImportedIssue[]; problems: ImportProblem[] },
  ) {
    const { workspaceId } = currentMembership(request);
    const result = await applyRemoteImport(db, auditActor(request), currentUser(request), {
      workspaceId,
      projectId,
      source,
      issues: read.issues,
    });
    return { ...result, problems: read.problems.slice(0, IMPORT_PROBLEMS_SHOWN) };
  }

  serve(
    app,
    contracts['imports.linearTeams'],
    { preHandler: lookGuards },
    async (request, { params, body }) => {
      await loadProject(
        db,
        currentMembership(request).workspaceId,
        params.projectId,
        currentUser(request).id,
      );
      return { teams: await asking('linear', () => linearTeams(body.apiKey)) };
    },
  );

  serve(
    app,
    contracts['imports.linear'],
    { preHandler: remoteGuards },
    async (request, { params, body }) => {
      await loadProject(
        db,
        currentMembership(request).workspaceId,
        params.projectId,
        currentUser(request).id,
      );
      const read = await asking('linear', () => linearIssues(body.apiKey, body.teamId));
      return landRemote(request, params.projectId, 'linear', read);
    },
  );

  serve(
    app,
    contracts['imports.jiraPreview'],
    { preHandler: lookGuards },
    async (request, { params, body }) => {
      await loadProject(
        db,
        currentMembership(request).workspaceId,
        params.projectId,
        currentUser(request).id,
      );
      const access = jiraAccess(body);
      return asking('jira', () => jiraPreview(access, body.projectKey));
    },
  );

  serve(
    app,
    contracts['imports.jira'],
    { preHandler: remoteGuards },
    async (request, { params, body }) => {
      await loadProject(
        db,
        currentMembership(request).workspaceId,
        params.projectId,
        currentUser(request).id,
      );
      const access = jiraAccess(body);
      const read = await asking('jira', () => jiraIssues(access, body.projectKey));
      return landRemote(request, params.projectId, 'jira', read);
    },
  );

  serve(
    app,
    contracts['imports.robis'],
    { onRequest: [admit(IMPORT_ZIP_MAX_BYTES)], preHandler: guards },
    async (request, { params }) => {
      if (!(request.body instanceof Buffer) || request.body.length === 0) {
        throw ApiError.badRequest('Send the export as application/zip', 'not_zip');
      }
      let read: ReturnType<typeof robisIssues>;
      let decided: ReturnType<typeof robisDecisions>;
      try {
        read = robisIssues(new Uint8Array(request.body));
        decided = robisDecisions(new Uint8Array(request.body));
      } catch (error) {
        if (error instanceof NotAnExport) throw ApiError.badRequest(error.message, 'not_an_export');
        throw error;
      }
      const landed = await land(request, params.projectId, 'robis', read);
      // After the issues, so a decision made from one of them points at the issue made here.
      const membership = currentMembership(request);
      const decisions = await landDecisions(
        db,
        auditActor(request),
        { workspaceId: membership.workspaceId, projectId: params.projectId },
        decided,
        // Landing one decided is deciding it: an admin's call, and never an agent's.
        currentUser(request).kind === 'human' &&
          (membership.role === 'ADMIN' || membership.role === 'OWNER'),
      );
      return {
        ...landed,
        decisions,
        problems: [...landed.problems, ...decided.problems].slice(0, IMPORT_PROBLEMS_SHOWN),
      };
    },
  );
}
