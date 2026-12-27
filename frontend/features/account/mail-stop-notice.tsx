'use client';

import { contracts, isComplaint } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useId } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { ApiError, call } from '../../lib/api.ts';
import { formatDate } from '../../lib/i18n/format.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { ACCOUNT_EVENTS_KEY } from './account-activity.tsx';

const MAIL_STOP_KEY = ['mail-stop'];

/**
 * When Robis stopped mailing your confirmed address, because the mail
 * provider said it could not be delivered or it was marked as spam: what
 * happened, since when, and a way to turn mail back on. Calm rather than
 * alarming: nothing else in the account is affected. Nothing at all when
 * mail is going out as usual.
 */
export function MailStopNotice() {
  const { t } = useT();
  const client = useQueryClient();
  const titleId = useId();

  const stop = useQuery({
    queryKey: MAIL_STOP_KEY,
    queryFn: () => call(contracts['auth.mailStop']),
  });

  const resume = useMutation({
    mutationFn: () => call(contracts['auth.resumeMail']),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: MAIL_STOP_KEY });
      client.invalidateQueries({ queryKey: ACCOUNT_EVENTS_KEY });
    },
  });

  if (resume.isSuccess) {
    return (
      <p role="status" className="mt-3 text-xs text-muted">
        {t('mailStop.resumed')}
      </p>
    );
  }

  const stopped = stop.data?.stopped;
  if (!stopped) return null;
  const date = formatDate(stopped.since);

  return (
    <section
      aria-labelledby={titleId}
      className="mt-3 rounded-xl border border-line bg-raised p-4 shadow-card"
    >
      <h3 id={titleId} className="text-sm font-medium text-content">
        {t('mailStop.title')}
      </h3>
      <p className="mt-1 max-w-prose text-sm text-muted">
        {isComplaint(stopped.reason)
          ? t('mailStop.spam', { date })
          : t('mailStop.bounced', { date })}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button size="sm" onClick={() => resume.mutate()} disabled={resume.isPending}>
          {resume.isPending ? t('mailStop.resuming') : t('mailStop.resume')}
        </Button>
        {resume.error ? (
          <InlineError>
            {resume.error instanceof ApiError ? resume.error.message : t('account.failed')}
          </InlineError>
        ) : null}
      </div>
    </section>
  );
}
