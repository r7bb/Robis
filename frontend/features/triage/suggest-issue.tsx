'use client';

import { can, contracts, type Role } from '@robis/shared';
import { useMutation } from '@tanstack/react-query';
import { type FormEvent, useId, useState } from 'react';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';

const FIELD =
  'w-full rounded-md border border-line bg-raised px-3 py-2 text-sm text-content outline-none transition focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60';

/**
 * For a guest on a board with triage on: suggest an issue, which waits in
 * the board's triage until a member accepts or declines it. Only its words
 * are kept; the guest hears what is decided.
 */
export function SuggestIssue({
  workspaceId,
  projectId,
  role,
  triageOn,
}: {
  workspaceId: string;
  projectId: string;
  role: Role | undefined;
  triageOn: boolean;
}) {
  const { t } = useT();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [sent, setSent] = useState<string | null>(null);
  const ids = useId();
  const suggest = useMutation({
    mutationFn: () =>
      call(contracts['issues.create'], {
        params: { workspaceId, projectId },
        body: {
          title: title.trim(),
          ...(description.trim() ? { description: description.trim() } : {}),
          triage: true,
        },
      }),
    onSuccess: () => {
      setSent(title.trim());
      setTitle('');
      setDescription('');
    },
  });

  const suggests =
    role !== undefined && !can(role, 'issue:create') && can(role, 'issue:submit') && triageOn;
  if (!suggests) return null;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (title.trim() && !suggest.isPending) suggest.mutate();
  }

  return (
    <form
      onSubmit={submit}
      aria-labelledby={`${ids}-heading`}
      className="mt-6 space-y-2 rounded-lg border border-line px-4 py-3"
    >
      <h2 id={`${ids}-heading`} className="text-sm font-medium text-content">
        {t('triage.suggest')}
      </h2>
      <p className="text-xs text-muted">{t('triage.suggestLead')}</p>
      <label htmlFor={`${ids}-title`} className="sr-only">
        {t('triage.suggestTitle')}
      </label>
      <input
        id={`${ids}-title`}
        value={title}
        maxLength={200}
        onChange={(event) => setTitle(event.target.value)}
        placeholder={t('triage.suggestPlaceholder')}
        className={FIELD}
      />
      <label htmlFor={`${ids}-description`} className="sr-only">
        {t('triage.suggestDescription')}
      </label>
      <textarea
        id={`${ids}-description`}
        rows={2}
        value={description}
        maxLength={20_000}
        onChange={(event) => setDescription(event.target.value)}
        placeholder={t('triage.suggestMore')}
        className={`${FIELD} resize-y`}
      />
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={!title.trim() || suggest.isPending}
          className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-accent-contrast hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-50"
        >
          {suggest.isPending ? t('triage.sending') : t('triage.send')}
        </button>
        <p role="status" className="text-xs text-muted">
          {sent ? t('triage.sent', { title: sent }) : ''}
        </p>
      </div>
      {suggest.isError ? (
        <p role="alert" className="text-xs text-danger-soft">
          {(suggest.error as Error).message}
        </p>
      ) : null}
    </form>
  );
}
