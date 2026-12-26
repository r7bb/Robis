'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { formatTagInUse } from '../../lib/i18n/format.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { meQuery } from '../../lib/me-query.ts';
import { StatusDialog } from './status-dialog.tsx';
import { statusLine } from './status-line.ts';

/** Your status on the account page: what teammates see now, and a way to change it. */
export function StatusSetting() {
  const { t, locale } = useT();
  const me = useQuery({
    ...meQuery(),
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
          ? t('statusSetting.seen', {
              status: statusLine(status, new Date(), formatTagInUse(), locale),
            })
          : t('statusSetting.none')}
      </p>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="rounded-md border border-line px-3 py-1.5 text-sm text-content transition-colors hover:border-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
      >
        {status ? t('statusSetting.change') : t('myStatus.setA')}
      </button>
      {open ? <StatusDialog current={status} onClose={() => setOpen(false)} /> : null}
    </div>
  );
}
