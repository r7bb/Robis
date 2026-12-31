import { type Executor, risks } from '@robis/database';
import { riskKey } from '@robis/shared';
import { asc, eq } from 'drizzle-orm';

/**
 * The risk register in a workspace export: every risk with its key, its
 * ratings, owner, status and review day, as everyone in the workspace
 * reads it in the app.
 */
export async function riskRows(db: Executor, workspaceId: string) {
  const rows = await db
    .select()
    .from(risks)
    .where(eq(risks.workspaceId, workspaceId))
    .orderBy(asc(risks.number));
  return { 'risks.jsonl': rows.map((row) => ({ key: riskKey(row.number), ...row })) };
}
