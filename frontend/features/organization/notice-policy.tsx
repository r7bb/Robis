'use client';

import { useQuery } from '@tanstack/react-query';
import { type FormEvent, useId, useState } from 'react';
import { Button } from '../../components/ui/primitives.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { workspaceQuery } from '../../lib/workspace-query.ts';
import { FIELD } from '../reimbursements/field.tsx';
import { parseNoticeDays } from './notice-model.ts';
import { useSetMeetingNotice } from './use-organization.ts';

/**
 * Days of notice for meetings (organization mode): what the body's rules
 * ask, for an owner or admin to write down. Robis warns when a meeting is
 * called with less and never stops one. Empty is none. Drawn once the
 * workspace is loaded, so the field starts from what is saved, and kept
 * mounted across a save, so "Saved" is announced.
 */
export function NoticePolicy({ workspaceId }: { workspaceId: string }) {
  const workspace = useQuery({ ...workspaceQuery(workspaceId) });
  const loaded = workspace.data?.workspace;
  if (!loaded) return null;
  return <NoticeForm workspaceId={workspaceId} saved={loaded.meetingNoticeDays} />;
}

function NoticeForm({ workspaceId, saved }: { workspaceId: string; saved: number | null }) {
  const { t } = useT();
  const id = useId();
  const inputId = `${id}-days`;
  const helpId = `${id}-help`;
  const errorId = `${id}-error`;
  const set = useSetMeetingNotice(workspaceId);
  const [typed, setTyped] = useState(saved === null ? '' : String(saved));
  const [invalid, setInvalid] = useState(false);
  const [done, setDone] = useState(false);

  function submit(event: FormEvent) {
    event.preventDefault();
    const days = parseNoticeDays(typed);
    setInvalid(days === 'invalid');
    setDone(false);
    if (days === 'invalid') return;
    set.mutate(days, { onSuccess: () => setDone(true) });
  }

  const error = invalid
    ? t('organization.notice.invalid')
    : set.isError
      ? t('organization.notice.failed')
      : null;
  return (
    <form onSubmit={submit} noValidate className="mt-4 border-t border-line pt-4">
      <label htmlFor={inputId} className="block text-xs font-medium text-content">
        {t('organization.notice.field')}{' '}
        <span className="font-normal text-faint">{t('meeting.optional')}</span>
      </label>
      <p id={helpId} className="mt-1 max-w-[60ch] text-xs leading-relaxed text-muted">
        {t('organization.notice.help')}
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <input
          id={inputId}
          type="number"
          inputMode="numeric"
          min={1}
          max={60}
          step={1}
          value={typed}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${helpId} ${errorId}` : helpId}
          onChange={(event) => {
            setTyped(event.target.value);
            setDone(false);
          }}
          className={`${FIELD} w-24 tabular-nums`}
        />
        <Button size="sm" type="submit" className="min-h-6" disabled={set.isPending}>
          {t('organization.notice.save')}
        </Button>
      </div>
      {error ? (
        <p id={errorId} className="mt-1 text-xs text-danger-soft">
          {error}
        </p>
      ) : null}
      <p role="status" className="sr-only">
        {done ? t('organization.notice.saved') : ''}
      </p>
    </form>
  );
}
