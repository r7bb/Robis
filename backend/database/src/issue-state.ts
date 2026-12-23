import { CLOSED_STATUSES } from '@robis/shared';
import { sql } from 'drizzle-orm';

/**
 * `CLOSED_STATUSES` as an SQL list, `('DONE', 'CANCELED')`, for raw queries
 * that name a joined issue by alias: `blocker.status not in ${closedStatusList}`.
 * Built from constants, never from input, so raw is safe here.
 */
export const closedStatusList = sql.raw(
  `(${CLOSED_STATUSES.map((status) => `'${status}'`).join(', ')})`,
);
