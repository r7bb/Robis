/**
 * The usage report for the people who run this server (X5): which
 * features the workspaces that chose to share their counts used over the
 * last 30 days, added up across all of them. Below ten a figure shows as
 * "fewer than 10"; no workspace is ever shown on its own.
 *
 *   bun run usage:report
 *
 * Reads the server's own database and prints; nothing is sent anywhere.
 */
import { createDatabase, usageReport } from '@robis/database';
import { loadConfig } from '@robis/shared/config';
import { usageReportLines } from './report-table.ts';

// Before anything else, and failing closed: see `loadConfig`.
const { databaseUrl } = loadConfig();

const { db, close } = createDatabase(databaseUrl);
try {
  console.log(usageReportLines(await usageReport(db)).join('\n'));
} finally {
  await close();
}
