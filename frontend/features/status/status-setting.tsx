'use client';

import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { call } from '../../lib/api.ts';
import { StatusDialog } from './status-dialog.tsx';
import { statusLine } from './status-line.ts';

/** Your status on the account page: what teammates see now, and a way to change it. */
export function StatusSetting() {
  const me = useQuery({
    queryKey: ['me'],
    queryFn: () => call(contracts['auth.me']),
    retry: false,
  });
  const [open, setOpen] = useState(false);
  if (me.isPending) {
    return <div className="h-16 animate-pulse rounded-lg border border-line bg-raised" />;
  }
  const status = me.data?.user.status ?? null;
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">
        {status
          ? `Teammates see “${statusLine(status, new Date())}” beside your name.`
          : 'Let teammates know you are in a meeting, out sick or away, beside your name in chat and on your profile.'}
      </p>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="rounded-md border border-line px-3 py-1.5 text-sm text-content transition-colors hover:border-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
      >
        {status ? 'Change status' : 'Set a status'}
      </button>
      {open ? <StatusDialog current={status} onClose={() => setOpen(false)} /> : null}
    </div>
  );
}
