import { auditEvents, issues } from '@robis/database';
import { STUCK_AFTER_DAYS, STUCK_STATUSES } from '@robis/shared';
import { and, inArray, type SQL, sql } from 'drizzle-orm';

/**
 * Since when an issue has been in its status: its last move, read from the
 * partial index audit_events_status_moves_idx, or when it was filed if it
 * never moved. Read alongside the issue row, so the query must select from
 * `issues`.
 */
export function statusSinceSql(): SQL<Date> {
  return sql<Date>`coalesce((
    select ae.created_at from ${auditEvents} ae
    where ae.workspace_id = ${issues.workspaceId} and ae.entity_id = ${issues.id}
      and ae.event_type = 'issue.status_changed'
    order by ae.seq desc limit 1
  ), ${issues.createdAt})`.mapWith(issues.createdAt);
}

/** Work a week or more in progress or in review, by the same rule as the card's mark. */
export function stuckCondition(): SQL {
  return and(
    inArray(issues.status, [...STUCK_STATUSES]),
    sql`${statusSinceSql()} <= now() - make_interval(days => ${STUCK_AFTER_DAYS})`,
  ) as SQL;
}
