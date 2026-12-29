import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema.ts';

export * from './account-trail.ts';
export * from './agent-changes.ts';
export * from './agent-runs.ts';
export * from './answer-reminders.ts';
export * from './assist-jobs.ts';
export * from './audit.ts';
export * from './audit-checkpoints.ts';
export * from './audit-keys.ts';
export * from './audit-redaction.ts';
export * from './audit-seal.ts';
export * from './automation.ts';
export * from './board-access.ts';
export * from './board-rewind.ts';
export * from './board-snapshots.ts';
export * from './charters.ts';
export * from './chat-feeds.ts';
export * from './direct.ts';
export * from './discussion.ts';
export * from './document-authors.ts';
export * from './document-comments.ts';
export * from './document-drafts.ts';
export * from './documents.ts';
export * from './erasure.ts';
export * from './errors.ts';
export * from './events.ts';
export * from './exports.ts';
export * from './files.ts';
export * from './instruments.ts';
export * from './issue-state.ts';
export * from './mail-jobs.ts';
export * from './mail-suppressions.ts';
export * from './minutes-lock.ts';
export * from './notification-email.ts';
export * from './notify.ts';
export * from './pagination.ts';
export * from './presence-bus.ts';
export * from './profiles.ts';
export * from './published-proofs.ts';
export * from './queries.ts';
export * from './queue.ts';
export * from './release-publications.ts';
export * from './retention.ts';
export * from './roles.ts';
export * from './sandbox.ts';
export * from './scheduled-messages.ts';
export * from './schema.ts';
export * from './search.ts';
export * from './search-scope.ts';
export * from './seats.ts';
export * from './signups.ts';
export * from './status.ts';
export * from './stories.ts';
export * from './triage-rota.ts';
export * from './usage-counts.ts';
export * from './usernames.ts';
export * from './weekly-summary.ts';
export * from './workflows.ts';
export * from './workspace-removal.ts';
export { schema };

export type Database = ReturnType<typeof createDatabase>['db'];

/** A transaction handle. Services accept `Database | Tx` so they compose. */
export type Tx = Parameters<Parameters<Database['transaction']>[0]>[0];

export type Executor = Database | Tx;

export function createDatabase(
  url: string,
  options: {
    max?: number;
    /** Called with each statement's SQL: for a test that counts round trips. */
    onQuery?: (sql: string) => void;
    /**
     * Give up on any statement after this long, and on connecting after a
     * few seconds: for a pool whose callers would rather fail fast than
     * queue, such as the rate counts (A6). None by default.
     */
    statementTimeoutMs?: number;
  } = {},
) {
  const timeout = options.statementTimeoutMs;
  const client = postgres(url, {
    max: options.max ?? 10,
    ...(timeout
      ? {
          connection: { statement_timeout: timeout },
          connect_timeout: Math.ceil(timeout / 1000) + 2,
        }
      : {}),
    // Prepared statements are per-connection; disabling them keeps behaviour
    // identical if this ever sits behind a transaction-mode pooler (PgBouncer).
    prepare: false,
    onnotice: () => {},
  });

  // Column names are spelled out explicitly in schema.ts, so no casing
  // strategy is configured here -- there is nothing left to infer.
  const { onQuery } = options;
  const db = drizzle(client, {
    schema,
    ...(onQuery ? { logger: { logQuery: (query: string) => onQuery(query) } } : {}),
  });

  return { db, client, close: () => client.end({ timeout: 5 }) };
}
export * from './webhooks.ts';
export * from './xact-lock.ts';
