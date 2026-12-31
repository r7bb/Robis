'use client';

import {
  RESOLUTION_NOTE_MAX,
  RESOLUTION_RULES,
  RESOLUTION_TEXT_MAX,
  type ResolutionRule,
} from '@robis/shared';
import { type FormEvent, useId, useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { ApiError } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { closingBounds, defaultClosing } from './resolution-model.ts';
import { useProposeResolution } from './use-resolutions.ts';

const FIELD =
  'w-full rounded-md border border-line bg-surface px-2.5 py-2 text-base text-content outline-none placeholder:text-faint focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 sm:text-sm';
const LABEL = 'mb-1 block text-xs font-medium text-muted';

const RULE_WORDS: Record<ResolutionRule, { label: MessageKey; hint: MessageKey }> = {
  unanimous: { label: 'resolutions.rule.unanimous', hint: 'resolutions.rule.unanimousHint' },
  majority: { label: 'resolutions.rule.majority', hint: 'resolutions.rule.majorityHint' },
};

type Draft = { text: string; note: string; rule: ResolutionRule; closes: string };

/** Which rule it passes by: two radios, each with one plain line. */
function RulePicker({
  rule,
  onChange,
}: {
  rule: ResolutionRule;
  onChange: (rule: ResolutionRule) => void;
}) {
  const { t } = useT();
  const name = useId();
  return (
    <fieldset>
      <legend className={LABEL}>{t('resolutions.form.rule')}</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {RESOLUTION_RULES.map((value) => (
          <label
            key={value}
            className={`flex min-h-6 cursor-pointer gap-2 rounded-md border px-2.5 py-2 ${
              rule === value ? 'border-accent/60 bg-accent/10' : 'border-line/70'
            }`}
          >
            <input
              type="radio"
              name={name}
              value={value}
              checked={rule === value}
              onChange={() => onChange(value)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-accent"
            />
            <span className="min-w-0">
              <span className="block text-sm text-content">{t(RULE_WORDS[value].label)}</span>
              <span className="block text-pretty text-xs text-muted">
                {t(RULE_WORDS[value].hint)}
              </span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** The error the server gave, in plain words. */
function failedWords(error: unknown): MessageKey {
  if (!(error instanceof ApiError)) return 'resolutions.form.failed';
  if (error.code === 'closing_time') return 'resolutions.form.closingRange';
  if (error.code === 'no_voting_seats') return 'resolutions.form.noSeats';
  return 'resolutions.form.failed';
}

/** Propose a written resolution: what is resolved, a note, the rule, and when it closes. */
export function ResolutionForm({
  workspaceId,
  onDone,
}: {
  workspaceId: string;
  onDone: () => void;
}) {
  const { t } = useT();
  const id = useId();
  const [now] = useState(() => new Date());
  const [draft, setDraft] = useState<Draft>(() => ({
    text: '',
    note: '',
    rule: 'unanimous',
    closes: defaultClosing(now),
  }));
  const propose = useProposeResolution(workspaceId);
  const bounds = closingBounds(now);
  const blank = draft.text.trim() === '' || draft.closes === '';
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (propose.isPending || blank) return;
    propose.mutate(
      {
        text: draft.text,
        note: draft.note.trim() ? draft.note : null,
        rule: draft.rule,
        closesAt: new Date(draft.closes),
      },
      { onSuccess: onDone },
    );
  };
  return (
    <form
      onSubmit={submit}
      aria-label={t('resolutions.propose')}
      className="space-y-4 rounded-xl border border-line/70 bg-raised p-4 shadow-card sm:p-5"
    >
      <div>
        <label htmlFor={`${id}-text`} className={LABEL}>
          {t('resolutions.form.text')}
        </label>
        <textarea
          id={`${id}-text`}
          required
          rows={3}
          maxLength={RESOLUTION_TEXT_MAX}
          value={draft.text}
          placeholder={t('resolutions.form.textPlaceholder')}
          onChange={(event) => setDraft({ ...draft, text: event.target.value })}
          className={FIELD}
        />
      </div>
      <div>
        <label htmlFor={`${id}-note`} className={LABEL}>
          {t('resolutions.form.note')}
        </label>
        <textarea
          id={`${id}-note`}
          rows={2}
          maxLength={RESOLUTION_NOTE_MAX}
          value={draft.note}
          onChange={(event) => setDraft({ ...draft, note: event.target.value })}
          className={FIELD}
        />
      </div>
      <RulePicker rule={draft.rule} onChange={(rule) => setDraft({ ...draft, rule })} />
      <div className="max-w-xs">
        <label htmlFor={`${id}-closes`} className={LABEL}>
          {t('resolutions.form.closes')}
        </label>
        <input
          id={`${id}-closes`}
          type="datetime-local"
          required
          min={bounds.min}
          max={bounds.max}
          value={draft.closes}
          onChange={(event) => setDraft({ ...draft, closes: event.target.value })}
          className={FIELD}
        />
      </div>
      {propose.isError ? <InlineError>{t(failedWords(propose.error))}</InlineError> : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" disabled={propose.isPending || blank}>
          {t(propose.isPending ? 'resolutions.form.proposing' : 'resolutions.form.submit')}
        </Button>
        <Button variant="ghost" onClick={onDone}>
          {t('resolutions.form.cancel')}
        </Button>
      </div>
    </form>
  );
}
