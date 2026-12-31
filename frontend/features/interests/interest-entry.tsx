'use client';

import { useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { InterestForm } from './interest-form.tsx';
import { interestDay, kindWords, shortDescription } from './interest-model.ts';
import { type InterestEntry, useRemoveInterest } from './use-interests.ts';

/**
 * What an entry says: its kind, the description in full, the day it began
 * and, on your own, the name it watches for.
 */
function EntryWords({ entry }: { entry: InterestEntry }) {
  const { t, locale } = useT();
  return (
    <div className="min-w-0 flex-1 basis-60">
      <p className="text-xs font-medium text-muted">{kindWords(entry.kind, locale)}</p>
      <p className="mt-0.5 whitespace-pre-line text-pretty break-words text-sm text-content">
        {entry.description}
      </p>
      {entry.since ? (
        <p className="mt-0.5 text-xs text-faint">
          {t('interests.since', { day: interestDay(entry.since, locale) })}
        </p>
      ) : null}
      {entry.watchFor ? (
        <p className="mt-0.5 break-words text-xs text-faint">
          {t('interests.watchingFor', { name: entry.watchFor })}
        </p>
      ) : null}
    </div>
  );
}

/** Someone else's entry, read only. */
export function ReadEntry({ entry }: { entry: InterestEntry }) {
  return (
    <li className="flex px-4 py-3">
      <EntryWords entry={entry} />
    </li>
  );
}

/** One of your own entries, with Edit and Remove. */
export function OwnEntry({ workspaceId, entry }: { workspaceId: string; entry: InterestEntry }) {
  const { t } = useT();
  const [editing, setEditing] = useState(false);
  const remove = useRemoveInterest(workspaceId);
  if (editing) {
    return (
      <li className="p-3 sm:p-4">
        <InterestForm workspaceId={workspaceId} entry={entry} onDone={() => setEditing(false)} />
      </li>
    );
  }
  const name = shortDescription(entry.description);
  return (
    <li className="flex flex-wrap items-start gap-x-4 gap-y-2 px-4 py-3">
      <EntryWords entry={entry} />
      <div className="flex shrink-0 gap-1">
        <Button
          size="sm"
          variant="ghost"
          aria-label={t('interests.editNamed', { name })}
          onClick={() => setEditing(true)}
        >
          {t('interests.edit')}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          disabled={remove.isPending}
          aria-label={t('interests.removeNamed', { name })}
          onClick={() => remove.mutate(entry.id)}
        >
          {t('interests.remove')}
        </Button>
      </div>
      {remove.isError ? (
        <div className="basis-full">
          <InlineError>{t('interests.removeFailed')}</InlineError>
        </div>
      ) : null}
    </li>
  );
}
