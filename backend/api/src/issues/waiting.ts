import { closedStatusList, issueBlocks, issues } from '@robis/database';
import { type SQL, sql } from 'drizzle-orm';

/**
 * Whether an issue still waits on another not yet done or canceled: the
 * rule behind the board's Blocked mark (`projects.blocked`), its filter and
 * the home's mark. Read alongside the issue row, so the query must select
 * from `issues`.
 */
export function waitingSql(): SQL<boolean> {
  return sql<boolean>`exists (
    select 1 from ${issueBlocks}
      join issues blocker on blocker.id = ${issueBlocks.blockerId}
     where ${issueBlocks.blockedId} = ${issues.id}
       and ${issueBlocks.workspaceId} = ${issues.workspaceId}
       and blocker.status not in ${closedStatusList}
  )`;
}
