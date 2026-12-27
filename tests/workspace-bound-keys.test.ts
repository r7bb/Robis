import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { issues } from '@robis/database';
import { and, eq, sql } from 'drizzle-orm';
import {
  closeHarness,
  createActor,
  createProject,
  createWorkspace,
  getHarness,
  refusal,
  request,
  resetDatabase,
} from './harness.ts';

/**
 * Keys that carry the workspace (migration 0220): wherever one table of a
 * workspace points at another, the database itself refuses a row that
 * points into another workspace, whatever the code above it does. The
 * plain key keeps what happens on delete; its twin on (workspace_id, the
 * column) only refuses a mismatch. A table added later without its twin
 * fails the first test, which says what to add.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

/** The single-column keys between two tables that both hold a workspace. */
const BETWEEN_WORKSPACE_TABLES = sql`
  from pg_constraint c
  join pg_class ch on ch.oid = c.conrelid
  join pg_class pa on pa.oid = c.confrelid
  join pg_namespace n on n.oid = ch.relnamespace and n.nspname = 'public'
  join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
  where c.contype = 'f' and array_length(c.conkey, 1) = 1
    and a.attname <> 'workspace_id'
    and exists (select 1 from pg_attribute x
      where x.attrelid = c.conrelid and x.attname = 'workspace_id' and not x.attisdropped)
    and exists (select 1 from pg_attribute x
      where x.attrelid = c.confrelid and x.attname = 'workspace_id' and not x.attisdropped)`;

describe('keys between tables of one workspace', () => {
  test('each has a checked twin that carries the workspace', async () => {
    const { ownerDb } = await getHarness();
    const [counted] = (await ownerDb.execute(
      sql`select count(*)::int as n ${BETWEEN_WORKSPACE_TABLES}`,
    )) as unknown as { n: number }[];
    // The query itself still finds the keys: well over a hundred today.
    expect(counted?.n ?? 0).toBeGreaterThan(100);

    const missing = (await ownerDb.execute(sql`
      select ch.relname || '.' || a.attname || ' -> ' || pa.relname as key
      ${BETWEEN_WORKSPACE_TABLES}
      and not exists (
        select 1 from pg_constraint t
        where t.contype = 'f' and t.convalidated and t.condeferred
          and t.conrelid = c.conrelid and t.confrelid = c.confrelid
          and t.conkey = array[
            (select attnum from pg_attribute where attrelid = c.conrelid and attname = 'workspace_id'),
            c.conkey[1]]::smallint[]
          and t.confkey = array[
            (select attnum from pg_attribute where attrelid = c.confrelid and attname = 'workspace_id'),
            c.confkey[1]]::smallint[])
      order by 1`)) as unknown as { key: string }[];
    // A new key between workspace tables needs its twin in a migration:
    // UNIQUE (workspace_id, id) on the parent, then
    // FOREIGN KEY (workspace_id, <column>) REFERENCES <parent> (workspace_id, id)
    // DEFERRABLE INITIALLY DEFERRED. Deferred, because Postgres fires key
    // triggers in the order of their names, which can put the twin's check
    // before the plain key's cascade; at commit every cascade has run.
    expect(missing.map((row) => row.key)).toEqual([]);
  });

  test('an issue cannot be moved onto another workspace’s board, only onto one of its own', async () => {
    const { ownerDb } = await getHarness();
    const owner = await createActor('Ines Duarte');
    const home = await createWorkspace(owner, 'Home');
    const away = await createWorkspace(owner, 'Away');
    const board = await createProject(owner, home.id, 'Web');
    const sibling = await createProject(owner, home.id, 'Mobile');
    const elsewhere = await createProject(owner, away.id, 'Elsewhere');
    const filed = await request(`/workspaces/${home.id}/projects/${board.id}/issues`, {
      method: 'POST',
      actor: owner,
      payload: { title: 'Stays at home' },
    });
    expect(filed.statusCode).toBe(201);
    const issueId = filed.json().issue.id as string;
    const mine = and(eq(issues.id, issueId), eq(issues.workspaceId, home.id));

    const refused = await refusal(
      ownerDb.update(issues).set({ projectId: elsewhere.id }).where(mine),
    );
    expect(refused).toContain('issues_project_id_ws_fk');

    await ownerDb.update(issues).set({ projectId: sibling.id }).where(mine);
    const [row] = await ownerDb.select({ projectId: issues.projectId }).from(issues).where(mine);
    expect(row?.projectId).toBe(sibling.id);
  });

  test('deleting an issue still takes or frees its sub-issues as before', async () => {
    const { ownerDb } = await getHarness();
    const owner = await createActor('Amara Okafor');
    const space = await createWorkspace(owner, 'Space');
    const board = await createProject(owner, space.id, 'Web');
    const file = async (title: string, parentId?: string) => {
      const filed = await request(`/workspaces/${space.id}/projects/${board.id}/issues`, {
        method: 'POST',
        actor: owner,
        payload: parentId ? { title, parentId } : { title },
      });
      expect(filed.statusCode).toBe(201);
      return filed.json().issue.id as string;
    };
    const parent = await file('Parent');
    const child = await file('Child', parent);

    await ownerDb
      .delete(issues)
      .where(and(eq(issues.id, parent), eq(issues.workspaceId, space.id)));
    const left = await ownerDb
      .select({ id: issues.id })
      .from(issues)
      .where(and(eq(issues.workspaceId, space.id), eq(issues.id, parent)));
    expect(left).toEqual([]);
    // The child either went with it or stays without a parent, as the
    // plain key says; the twin never stops the delete.
    const [kept] = await ownerDb
      .select({ parentId: issues.parentId })
      .from(issues)
      .where(and(eq(issues.workspaceId, space.id), eq(issues.id, child)));
    expect(kept === undefined || kept.parentId === null).toBe(true);
  });

  test('deleting a workspace still takes everything in it', async () => {
    const { ownerDb } = await getHarness();
    const owner = await createActor('Tomas Reyes');
    const gone = await createWorkspace(owner, 'Gone');
    const board = await createProject(owner, gone.id, 'Web');
    const filed = await request(`/workspaces/${gone.id}/projects/${board.id}/issues`, {
      method: 'POST',
      actor: owner,
      payload: { title: 'Goes with it' },
    });
    expect(filed.statusCode).toBe(201);

    await ownerDb.execute(sql`delete from workspaces where id = ${gone.id}`);
    const left = await ownerDb
      .select({ id: issues.id })
      .from(issues)
      .where(eq(issues.workspaceId, gone.id));
    expect(left).toEqual([]);
  });
});
