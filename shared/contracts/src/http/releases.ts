import { z } from 'zod';
import { ISSUE_STATUSES } from '../domain.ts';
import { dueDateSchema, uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

/**
 * Releases: versions of the work, gathered from any of the workspace's
 * boards and aimed at a day. Members plan and ship them; shipping stamps a
 * release and writes its notes from what was done. Whoever made one, or an
 * admin, removes it, leaving its issues in no release.
 */

const releaseParams = workspaceParams.extend({ releaseId: z.string() });

/** A release's public page, as its workspace sees it: what it says and where it is. */
const publication = z.object({
  title: z.string(),
  notes: z.string(),
  /** The page's address under the web app, with its secret: `/release-notes/<token>`. */
  path: z.string(),
  publishedAt: timestamp,
  updatedAt: timestamp,
});

const release = z.object({
  id: uuid,
  name: z.string(),
  targetOn: z.string().nullable(),
  shippedAt: timestamp.nullable(),
  notes: z.string().nullable(),
  createdBy: uuid.nullable(),
  total: z.number().int().nonnegative(),
  done: z.number().int().nonnegative(),
  canceled: z.number().int().nonnegative(),
});

const releaseIssue = z.object({
  id: uuid,
  key: z.string(),
  title: z.string(),
  status: z.enum(ISSUE_STATUSES),
  projectId: uuid,
  projectName: z.string(),
});

export const releaseContracts = {
  'releases.list': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/releases',
    summary:
      'The workspace’s releases: those still to ship by the day they are aimed at, then those shipped, latest first, each with how its issues stand.',
    params: workspaceParams,
    response: z.object({ releases: z.array(release) }),
  }),
  'releases.create': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/releases',
    summary: 'Plan a release: a name and, if it has one, the day it is aimed at.',
    params: workspaceParams,
    body: z.object({
      name: z.string().trim().min(1).max(80),
      targetOn: dueDateSchema.nullable().optional(),
      /** The planner's zone, whose calendar its day is; UTC when not known. */
      timeZone: z.string().max(64).optional(),
    }),
    status: 201,
    response: z.object({ release }),
  }),
  'releases.get': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/releases/:releaseId',
    summary: 'One release with its issues from every board, by board and number.',
    params: releaseParams,
    response: z.object({ release, issues: z.array(releaseIssue) }),
  }),
  'releases.update': contract({
    method: 'PATCH',
    path: '/workspaces/:workspaceId/releases/:releaseId',
    summary: 'Rename a release or move its day, until it ships.',
    params: releaseParams,
    body: z
      .object({
        name: z.string().trim().min(1).max(80),
        targetOn: dueDateSchema.nullable(),
      })
      .partial()
      .refine((v) => Object.keys(v).length > 0, 'No fields to update'),
    response: z.object({ release }),
  }),
  'releases.ship': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/releases/:releaseId/ship',
    summary:
      'Ship a release: stamp it and keep its notes, written from what was done in it. Once only.',
    params: releaseParams,
    body: z.object({}),
    response: z.object({ release }),
  }),
  'releases.publication': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/releases/:releaseId/publication',
    summary:
      'A shipped release’s public page, if it has one, and the draft to start one from: its done issues’ titles, without keys or board names.',
    params: releaseParams,
    response: z.object({
      publication: publication.nullable(),
      draft: z.object({ title: z.string(), notes: z.string() }),
    }),
  }),
  'releases.publish': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/releases/:releaseId/publication',
    summary:
      'Put a shipped release’s notes on a public page, or change what it says. Plain text, no web addresses; admins only. Publishing again after taking it down makes a new address.',
    params: releaseParams,
    // Generous here: the text is cleaned and checked on the server, where the
    // reason it cannot go public is said in words.
    body: z.object({ title: z.string().max(400), notes: z.string().max(20_000) }),
    response: z.object({ publication }),
  }),
  'releases.unpublish': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/releases/:releaseId/publication',
    summary: 'Take a release’s public page down: its address answers not found at once.',
    params: releaseParams,
    status: 204,
    response: null,
  }),
  'releaseNotes.public': contract({
    method: 'GET',
    path: '/public/release-notes/:token',
    summary:
      'A published release’s notes, for anyone with the address: its title, the day it shipped and its notes, nothing more. Not found for any address that is not a live page.',
    params: z.object({ token: z.string() }),
    response: z.object({
      title: z.string(),
      /** The day it shipped, `2026-11-30`, as UTC has it. */
      shippedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      notes: z.string(),
      publishedAt: timestamp,
    }),
  }),
  'releases.changelog': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/changelog',
    summary:
      'Whether the workspace has a public changelog (every published release’s notes on one page) and its address.',
    params: workspaceParams,
    response: z.object({ path: z.string().nullable() }),
  }),
  'releases.publishChangelog': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/changelog',
    summary:
      'Turn the public changelog on: one page listing every published release’s notes, newest first. Admins only; already on, the address stays.',
    params: workspaceParams,
    body: z.object({}),
    response: z.object({ path: z.string() }),
  }),
  'releases.unpublishChangelog': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/changelog',
    summary: 'Turn the public changelog off: its address answers not found at once.',
    params: workspaceParams,
    status: 204,
    response: null,
  }),
  'releaseNotes.changelog': contract({
    method: 'GET',
    path: '/public/changelog/:token',
    summary:
      'A workspace’s public changelog, for anyone with the address: each published release’s title, the day it shipped and its notes, newest first, nothing more.',
    params: z.object({ token: z.string() }),
    response: z.object({
      releases: z.array(
        z.object({
          title: z.string(),
          shippedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
          notes: z.string(),
        }),
      ),
    }),
  }),
  'releases.remove': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/releases/:releaseId',
    summary: 'Remove a release; its issues stay where they are, in no release.',
    params: releaseParams,
    status: 204,
    response: null,
  }),
} as const;
