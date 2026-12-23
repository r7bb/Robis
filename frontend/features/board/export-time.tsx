'use client';

import { contracts, slugify } from '@robis/shared';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { call } from '../../lib/api.ts';
import { localToday } from '../../lib/due-date.ts';
import { saveFile } from '../../lib/save-file.ts';
import { exportRange, timeCsv } from '../../lib/time-csv.ts';
import { TOOL_BUTTON } from './board-classes.ts';
import { ToolDialog } from './tool-dialog.tsx';

const SPANS = [
  { id: 'this-month', name: 'This month' },
  { id: 'last-month', name: 'Last month' },
  { id: 'last-30', name: 'The last 30 days' },
] as const;
type Span = (typeof SPANS)[number]['id'];

/** What came of an export, in a sentence. */
function resultLine(time: { entries: readonly unknown[]; truncated: boolean }): string {
  const n = time.entries.length;
  if (n === 0) return 'No time was logged here in those days.';
  if (time.truncated) return `Saved the first ${n} entries; pick a shorter span for the rest.`;
  return `Saved ${n} ${n === 1 ? 'entry' : 'entries'}.`;
}

/**
 * Export the time logged on this board as CSV, for a span of days on your
 * own calendar: one row an entry, ready for a spreadsheet or an invoice.
 */
export function ExportTime({
  workspaceId,
  projectId,
  boardName,
}: {
  workspaceId: string;
  projectId: string;
  boardName: string;
}) {
  const [open, setOpen] = useState(false);
  const exported = useMutation({
    mutationFn: async (span: Span) => {
      const range = exportRange(span, localToday());
      const time = await call(contracts['time.forBoard'], {
        params: { workspaceId, projectId },
        query: range,
      });
      if (time.entries.length > 0) {
        saveFile(
          `time-${slugify(boardName) || 'board'}-${range.from}-to-${range.to}.csv`,
          timeCsv(time.entries),
          'text/csv;charset=utf-8',
        );
      }
      return time;
    },
  });

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => {
          setOpen(true);
          exported.reset();
        }}
        className={TOOL_BUTTON}
      >
        Export time
      </button>
      {open ? (
        <ToolDialog
          title="Export time"
          onClose={() => setOpen(false)}
          width="w-[min(22rem,calc(100%-2rem))]"
        >
          <p className="text-xs text-faint">The time logged on this board, as a CSV file.</p>
          <div className="flex flex-wrap gap-1">
            {SPANS.map((span) => (
              <button
                key={span.id}
                type="button"
                disabled={exported.isPending}
                onClick={() => exported.mutate(span.id)}
                className="rounded-full border border-line px-2.5 py-1 text-xs text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50"
              >
                {span.name}
              </button>
            ))}
          </div>
          <p className="min-h-4 text-xs text-faint" aria-live="polite">
            {exported.isError ? (
              <span className="text-danger-soft">{(exported.error as Error).message}</span>
            ) : exported.data ? (
              resultLine(exported.data)
            ) : null}
          </p>
        </ToolDialog>
      ) : null}
    </>
  );
}
