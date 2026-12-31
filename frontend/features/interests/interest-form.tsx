'use client';

import {
  INTEREST_DESCRIPTION_MAX,
  INTEREST_ENTRIES_MAX,
  INTEREST_KINDS,
  INTEREST_SINCE_YEAR_MIN,
  INTEREST_WATCH_FOR_MAX,
  INTEREST_WATCH_FOR_MIN,
  type InterestKind,
} from '@robis/shared';
import { type FormEvent, useId, useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { ApiError } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { kindWords } from './interest-model.ts';
import { type InterestEntry, useSaveInterest } from './use-interests.ts';

const FIELD =
  'w-full rounded-md border border-line bg-surface px-2.5 py-2 text-base text-content outline-none placeholder:text-faint focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 sm:text-sm';
const LABEL = 'mb-1 block text-xs font-medium text-muted';
const SINCE_MIN = `${INTEREST_SINCE_YEAR_MIN}-01-01`;

type Draft = { kind: InterestKind; description: string; since: string; watchFor: string };

const draftOf = (entry: InterestEntry | undefined): Draft => ({
  kind: entry?.kind ?? 'employment',
  description: entry?.description ?? '',
  since: entry?.since ?? '',
  watchFor: entry?.watchFor ?? '',
});

/**
 * Add one of your interests, or change one: its kind, description, the day
 * it began and a name to watch for in meetings.
 */
export function InterestForm({
  workspaceId,
  entry,
  onDone,
}: {
  workspaceId: string;
  /** The entry to change; a new one when not given. */
  entry?: InterestEntry;
  onDone: () => void;
}) {
  const { t, locale } = useT();
  const id = useId();
  const [draft, setDraft] = useState<Draft>(() => draftOf(entry));
  const save = useSaveInterest(workspaceId, entry?.id);
  const editing = Boolean(entry);
  const blank = draft.description.trim() === '';
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (save.isPending || blank) return;
    save.mutate(
      {
        kind: draft.kind,
        description: draft.description,
        since: draft.since || null,
        watchFor: draft.watchFor.trim() || null,
      },
      { onSuccess: onDone },
    );
  };
  const full = save.error instanceof ApiError && save.error.code === 'register_full';
  return (
    <form
      onSubmit={submit}
      aria-label={editing ? t('interests.form.editLabel') : t('interests.add')}
      className="space-y-4 rounded-xl border border-line/70 bg-raised p-4 shadow-card sm:p-5"
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor={`${id}-kind`} className={LABEL}>
            {t('interests.form.kind')}
          </label>
          <select
            id={`${id}-kind`}
            value={draft.kind}
            onChange={(event) => setDraft({ ...draft, kind: event.target.value as InterestKind })}
            className={FIELD}
          >
            {INTEREST_KINDS.map((kind) => (
              <option key={kind} value={kind}>
                {kindWords(kind, locale)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={`${id}-since`} className={LABEL}>
            {t('interests.form.since')}
          </label>
          <input
            id={`${id}-since`}
            type="date"
            min={SINCE_MIN}
            value={draft.since}
            onChange={(event) => setDraft({ ...draft, since: event.target.value })}
            className={FIELD}
          />
        </div>
      </div>
      <div>
        <label htmlFor={`${id}-description`} className={LABEL}>
          {t('interests.form.description')}
        </label>
        <textarea
          id={`${id}-description`}
          required
          rows={3}
          maxLength={INTEREST_DESCRIPTION_MAX}
          value={draft.description}
          aria-describedby={`${id}-hint`}
          onChange={(event) => setDraft({ ...draft, description: event.target.value })}
          className={FIELD}
        />
        <p id={`${id}-hint`} className="mt-1 text-pretty text-xs text-faint">
          {t('interests.form.hint')}
        </p>
      </div>
      <WatchForField
        id={`${id}-watch`}
        value={draft.watchFor}
        onChange={(watchFor) => setDraft({ ...draft, watchFor })}
      />
      {save.isError ? (
        <InlineError>
          {full
            ? t('interests.form.full', { max: INTEREST_ENTRIES_MAX })
            : t('interests.form.failed')}
        </InlineError>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" disabled={save.isPending || blank}>
          {editing
            ? t(save.isPending ? 'interests.form.saving' : 'interests.form.save')
            : t(save.isPending ? 'interests.form.adding' : 'interests.form.add')}
        </Button>
        <Button variant="ghost" onClick={onDone}>
          {t('interests.form.cancel')}
        </Button>
      </div>
    </form>
  );
}

/** The name to watch for: optional, and its hints go to you alone. */
function WatchForField({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useT();
  return (
    <div>
      <label htmlFor={id} className={LABEL}>
        {t('interests.form.watchFor')}
      </label>
      <input
        id={id}
        type="text"
        autoComplete="off"
        minLength={INTEREST_WATCH_FOR_MIN}
        maxLength={INTEREST_WATCH_FOR_MAX}
        value={value}
        aria-describedby={`${id}-help`}
        onChange={(event) => onChange(event.target.value)}
        className={FIELD}
      />
      <p id={`${id}-help`} className="mt-1 text-pretty text-xs text-faint">
        {t('interests.form.watchForHelp')}
      </p>
    </div>
  );
}
