import type { UsageReport } from '@robis/database';
import type { ShownUsage } from '@robis/shared';

/**
 * The server's usage report (X5) as lines of text, for `bun run
 * usage:report`. Only what `usageReport` returns: figures added up over
 * every workspace that shares its counts, each below ten already held
 * back by the database and shown here as "fewer than 10". Nothing in it
 * names or belongs to one workspace.
 */

const FEWER = 'fewer than 10';
const FEATURE_WIDTH = 22;
const USES_WIDTH = 16;

function shown(figure: ShownUsage): string {
  return figure.count === null ? FEWER : figure.count.toLocaleString('en-GB');
}

export function usageReportLines(report: UsageReport): string[] {
  return [
    `Feature usage counts, ${report.from} to ${report.to} (UTC), every workspace that shares them together`,
    `Workspaces sharing their counts: ${shown(report.sharing)}`,
    '',
    `${'Feature'.padEnd(FEATURE_WIDTH)}${'Uses'.padEnd(USES_WIDTH)}Workspaces using it`,
    ...report.features.map(
      (row) =>
        `${row.feature.padEnd(FEATURE_WIDTH)}${shown(row.total).padEnd(USES_WIDTH)}${shown(row.workspaces)}`,
    ),
    '',
    'Below ten, a figure shows only as fewer than 10. No figure here is one workspace’s.',
  ];
}
