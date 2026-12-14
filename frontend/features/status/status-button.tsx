'use client';

import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { call } from '../../lib/api.ts';
import { StatusDialog } from './status-dialog.tsx';
import { statusLine } from './status-line.ts';

/**
 * Your status, in the top bar: its emoji when one is set, or a quiet way to
 * set one; either opens the dialog to change it.
 */
export function StatusButton({ className = '' }: { className?: string }) {
  const me = useQuery({
    queryKey: ['me'],
    queryFn: () => call(contracts['auth.me']),
    retry: false,
  });
  const [open, setOpen] = useState(false);
  const status = me.data?.user.status ?? null;
  if (!me.data) return null;

  const said = status ? statusLine(status, new Date()) : null;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title={said ? `Your status: ${said}` : 'Set a status'}
        // Named by its visible words when there is no status, so the two never disagree.
        aria-label={said ? `Your status: ${said}. Change it` : undefined}
        className={`min-h-8 whitespace-nowrap rounded-md px-2 text-xs text-muted transition-colors hover:bg-surface hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft ${className}`}
      >
        {status ? (
          <span className="inline-flex max-w-40 items-center gap-1.5">
            {status.emoji ? (
              <span aria-hidden="true" className="text-sm leading-none">
                {status.emoji}
              </span>
            ) : null}
            <span className="hidden truncate lg:inline">{status.text}</span>
          </span>
        ) : (
          'Set status'
        )}
      </button>
      {open ? <StatusDialog current={status} onClose={() => setOpen(false)} /> : null}
    </>
  );
}
