import type { Tint } from '../../lib/tints.ts';

/**
 * The engineering half of How it works, as data: the pieces, the
 * decisions, the two answers to one request, and what is still missing.
 * Every line is checkable in the repository (`docs/HOW_IT_WORKS.md`,
 * `docs/ARCHITECTURE.md`), and the gaps are listed for the same reason the
 * page lists anything: a page that only describes what works is an
 * advertisement, not an explanation.
 */

export type Piece = { name: string; role: string; body: string; tint: Tint };

/** The services, in the order a request meets them. */
export const PIECES: readonly Piece[] = [
  {
    name: 'frontend',
    role: 'Next.js and React',
    body: 'Reads from IndexedDB, not the network, and keeps the outbox.',
    tint: 'lime',
  },
  {
    name: 'backend/api',
    role: 'Fastify',
    body: 'Every request resolves a session and checks membership.',
    tint: 'sky',
  },
  {
    name: 'backend/realtime',
    role: 'Bun WebSockets',
    body: 'Fan-out, presence, and the rooms documents are edited in.',
    tint: 'amber',
  },
  {
    name: 'backend/worker',
    role: 'Background jobs',
    body: 'Takes its work from a table in the same Postgres.',
    tint: 'sage',
  },
  {
    name: 'shared/contracts',
    role: 'Zod and the matrix',
    body: 'The schemas and the permission matrix, used by both sides.',
    tint: 'lilac',
  },
  {
    name: 'robis-ml',
    role: 'Python, optional',
    body: 'Duplicate detection and triage. Advisory: the app carries on without it.',
    tint: 'coral',
  },
];

export type Decision = { choice: string; instead: string; reason: string };

export const DECISIONS: readonly Decision[] = [
  {
    choice: 'Postgres LISTEN/NOTIFY',
    instead: 'Redis pub/sub',
    reason:
      'The event is published inside the same transaction as the write it describes. An event therefore cannot exist for a change that rolled back, and there is no second system to keep in step.',
  },
  {
    choice: 'A SKIP LOCKED job table',
    instead: 'a queue broker',
    reason:
      'Jobs are enqueued in the same transaction as the work that causes them, so there is no window where a comment exists but nobody has been told about it. One fewer service to run.',
  },
  {
    choice: 'Keyset pagination',
    instead: 'OFFSET',
    reason:
      'OFFSET re-counts from the start on every page, so an insert between requests shifts every later row: the reader silently skips one and sees another twice. A cursor names the last row seen.',
  },
  {
    choice: 'Opaque server-side sessions',
    instead: 'JWTs',
    reason:
      'A session can be revoked the moment a password changes. A signed token stays valid until it expires, whatever has happened in between.',
  },
  {
    choice: 'Postgres full-text search',
    instead: 'Elasticsearch',
    reason:
      'A stored generated tsvector column is recomputed by the database inside the same write, so the index cannot drift from the row it describes and there is nothing to backfill after a bug.',
  },
  {
    choice: 'Yjs CRDTs',
    instead: 'operational transform',
    reason:
      'Two people typing in one paragraph converge without a central authority deciding an order, which means a document keeps working while a client is offline.',
  },
];

export type Exchange = {
  who: string;
  status: string;
  ok: boolean;
  note: string;
};

/** The same request, from a member and from somebody who is not one. */
export const REQUEST = 'GET /workspaces/4c84…/issues\ncookie: robis_session=…';

export const EXCHANGES: readonly Exchange[] = [
  {
    who: 'A member of the workspace',
    status: '200 OK',
    ok: true,
    note: 'Membership resolved, permission checked against the matrix, rows returned.',
  },
  {
    who: 'Everybody else',
    status: '404 Not Found',
    ok: false,
    note: 'Not forbidden. As far as this caller is concerned, the workspace is not there.',
  },
];

export const GAPS: readonly { title: string; body: string }[] = [
  {
    title: 'A second server',
    body: 'robis.me runs on one computer through a Cloudflare tunnel, so it is down whenever that computer is, and nobody is on call.',
  },
  {
    title: 'Backups kept elsewhere',
    body: 'robis.me is backed up daily and the backup is restored to check it, but the copies stay on the same computer.',
  },
  {
    title: 'A legal review',
    body: 'Terms, privacy and data handling are drafts until a lawyer has read them.',
  },
];
