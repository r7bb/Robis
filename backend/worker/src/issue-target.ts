import { closedStatusList, type Database, notify } from '@robis/database';
import { log } from '@robis/telemetry/log';
import { sql } from 'drizzle-orm';

/** The job that looks for open issues past their resolve target. */
export const ISSUE_TARGET_JOB = 'issues.target';

/**
 * How far back a target passed is still news. A pass that missed one (the
 * worker was down) still tells within this; older ones the card already shows.
 */
const NEWS_FOR_HOURS = 24 * 7;

type Past = {
  id: string;
  workspace_id: string;
  title: string;
  assignee_id: string;
  key: string;
  priority_since: string;
};

/**
 * Each hour, the assignee of an open issue that has passed the time its
 * priority allows on its board (the board's own targets, or else its
 * workspace's) hears it, once for each time the
 * priority was set: the key holds when, so a new priority starts afresh.
 * Unassigned issues, agents, demo workspaces and done or canceled issues
 * are left out. One that fails is logged and the rest still go.
 */
export async function runIssueTargetScan(db: Database, now: Date = new Date()) {
  // As text: the driver sends a timestamp parameter as it is given, unconverted.
  const at = now.toISOString();
  const rows = await db.execute<Past>(sql`
    select i.id, i.workspace_id, i.title, i.assignee_id,
           p.key || '-' || i.number as key,
           to_char(i.priority_since at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as priority_since
      from issues i
      join workspaces w on w.id = i.workspace_id and w.demo = false
      join projects p on p.id = i.project_id and p.workspace_id = i.workspace_id
      join users u on u.id = i.assignee_id and u.kind = 'human'
      join workspace_members m on m.workspace_id = i.workspace_id and m.user_id = u.id
       and m.observer_since is null
      -- The board's own targets when it sets any, else the workspace's.
      cross join lateral (select coalesce(p.resolve_targets, w.resolve_targets) as targets) t
     where t.targets <> '{}'::jsonb
       and i.status not in ${closedStatusList}
       and (t.targets ->> i.priority::text) is not null
       and i.priority_since + make_interval(hours => (t.targets ->> i.priority::text)::int)
           between ${at}::timestamptz - make_interval(hours => ${sql.raw(String(NEWS_FOR_HOURS))}) and ${at}::timestamptz
  `);

  for (const issue of rows) {
    try {
      await notify(db, [
        {
          userId: issue.assignee_id,
          workspaceId: issue.workspace_id,
          actorId: null,
          kind: 'issue_target',
          entityType: 'issue',
          entityId: issue.id,
          dedupeKey: `issue_target:${issue.id}:${issue.priority_since}`,
          payload: { issueId: issue.id, issueKey: issue.key, issueTitle: issue.title },
        },
      ]);
    } catch (error) {
      log.error('issues.target: one issue failed; the rest go on', {
        err: error,
        issueId: issue.id,
      });
    }
  }
}
