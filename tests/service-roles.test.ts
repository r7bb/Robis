import { afterAll, describe, expect, test } from 'bun:test';
import type { Database } from '@robis/database';
import { type SQL, sql } from 'drizzle-orm';
import { closeHarness, databaseMessage, GENERIC_PLANS, getHarness } from './harness.ts';

/**
 * The gateway and the worker each connect as a role of their own (stage 1,
 * item 8), granted what their code does and nothing else. Their test suites
 * already run as them, so a missing grant fails there; this checks the
 * other side: what each is refused.
 */

afterAll(closeHarness);

async function refused(db: Database, query: SQL): Promise<boolean> {
  try {
    await db.execute(query);
    return false;
  } catch (error) {
    return /permission denied/.test(databaseMessage(error));
  }
}

describe('the narrow roles', () => {
  test('run on generic plans here, so a trigger naming a table they may not read fails every time', async () => {
    const { gatewayDb, workerDb, eraserDb } = await getHarness();
    for (const db of [gatewayDb, workerDb, eraserDb]) {
      const [row] = (await db.execute(
        sql.raw("select current_setting('plan_cache_mode') as mode"),
      )) as unknown as { mode: string }[];
      expect(row!.mode).toBe(GENERIC_PLANS);
    }
  });
});

describe('the gateway', () => {
  test('cannot change issues, people or memberships, nor read the audit trail', async () => {
    const { gatewayDb } = await getHarness();
    for (const query of [
      sql.raw('update issues set title = title'),
      sql.raw('update users set name = name'),
      sql.raw(
        'insert into workspace_members (workspace_id, user_id) values (gen_random_uuid(), gen_random_uuid())',
      ),
      sql.raw('select count(*) from audit_events'),
      sql.raw('select count(*) from jobs'),
    ]) {
      expect(await refused(gatewayDb, query)).toBe(true);
    }
  });

  test('may change document author counts, never whose, which document or which day', async () => {
    const { gatewayDb } = await getHarness();
    for (const column of ['user_id', 'document_id', 'workspace_id', 'day']) {
      const query = sql.raw(`update document_author_counts set ${column} = ${column}`);
      expect(await refused(gatewayDb, query)).toBe(true);
    }
    const counts = sql.raw(
      'update document_author_counts set inserted = inserted, removed = removed',
    );
    expect(await refused(gatewayDb, counts)).toBe(false);
  });
});

describe('the worker', () => {
  test('cannot change issues, people or the audit trail, nor read document contents', async () => {
    const { workerDb } = await getHarness();
    for (const query of [
      sql.raw('update issues set title = title'),
      sql.raw('update users set name = name'),
      sql.raw('update audit_events set seq = seq'),
      sql.raw('update workspace_members set role = role'),
      sql.raw('select count(*) from document_updates'),
      sql.raw('select snapshot from documents limit 1'),
      sql.raw('select search_text from documents limit 1'),
      sql.raw('select search_vector from documents limit 1'),
      sql.raw('select * from documents limit 1'),
    ]) {
      expect(await refused(workerDb, query)).toBe(true);
    }
  });

  test('reads what a document is, its title and board, but not what it says', async () => {
    const { workerDb } = await getHarness();
    const facts = sql.raw(
      'select id, workspace_id, project_id, parent_id, title, kind, draft, created_by, created_at, updated_at from documents limit 1',
    );
    expect(await refused(workerDb, facts)).toBe(false);
  });

  test('reads a team charter’s edits through their view, and only a charter’s', async () => {
    const { workerDb, ownerDb } = await getHarness();
    expect(await refused(workerDb, sql.raw('select count(*) from charter_document_updates'))).toBe(
      false,
    );
    // The view is the edits of chosen charters and nothing else.
    const [definition] = await ownerDb.execute<{ body: string }>(
      sql.raw(`select pg_get_viewdef('charter_document_updates') as body`),
    );
    expect(definition?.body).toContain('workspace_charters');
  });

  test('reads a team charter’s stored state through its view, and only a charter’s', async () => {
    const { workerDb, ownerDb } = await getHarness();
    expect(await refused(workerDb, sql.raw('select count(*) from charter_documents'))).toBe(false);
    const [definition] = await ownerDb.execute<{ body: string }>(
      sql.raw(`select pg_get_viewdef('charter_documents') as body`),
    );
    expect(definition?.body).toContain('workspace_charters');
  });
});

describe('password hashes', () => {
  test('neither the gateway nor the worker can read one, though both read people', async () => {
    const { gatewayDb, workerDb } = await getHarness();
    for (const db of [gatewayDb, workerDb]) {
      expect(await refused(db, sql.raw('select password_hash from users limit 1'))).toBe(true);
      expect(await refused(db, sql.raw('select * from users limit 1'))).toBe(true);
      expect(await refused(db, sql.raw('select id, email, deleted_at from users limit 1'))).toBe(
        false,
      );
    }
  });
});
