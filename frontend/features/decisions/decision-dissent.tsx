'use client';

import {
  contracts,
  DECISION_DISSENT_KINDS,
  DECISION_DISSENT_MAX,
  type DecisionDissentKind,
} from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useId, useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { ApiError, call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { formatExact } from '../../lib/time.ts';
import { DISSENT_WORDS } from './decision-model.ts';
import { type DecisionDetail, decisionsKey } from './use-decisions.ts';

type Dissent = DecisionDetail['dissent'][number];

const FIELD =
  'w-full rounded-md border border-line bg-surface px-2.5 py-2 text-base text-content outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 sm:text-sm';

/**
 * The objections and concerns recorded on a decision, oldest first: who,
 * which kind, when, and their words as written. Read only: nobody edits
 * or takes one back.
 */
export function DissentList({ dissent }: { dissent: readonly Dissent[] }) {
  const { t } = useT();
  return (
    <ul className="space-y-2">
      {dissent.map((entry) => (
        <li key={entry.id} className="rounded-lg border border-line/70 bg-raised px-3 py-2.5">
          <p className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-sm">
            <span className="font-medium text-content">
              {entry.authorHidden
                ? t('decision.dissentSomeone')
                : (entry.authorName ?? t('decision.formerMember'))}
            </span>
            <span className="text-xs text-muted">{t(DISSENT_WORDS[entry.kind].name)}</span>
            <time
              dateTime={new Date(entry.createdAt).toISOString()}
              className="text-xs tabular-nums text-faint"
            >
              {formatExact(entry.createdAt)}
            </time>
          </p>
          <p className="mt-1 max-w-[65ch] whitespace-pre-wrap break-words text-pretty text-sm leading-relaxed text-content">
            {entry.body}
          </p>
        </li>
      ))}
    </ul>
  );
}

/**
 * A decision's dissent on its page. With some recorded it is a section of
 * its own, read first; with none, only the quiet Add a concern, which opens
 * a short form: objection or concern, the words, and a reminder that what
 * is recorded stays as written.
 */
export function DissentSection({
  workspaceId,
  detail,
  first,
}: {
  workspaceId: string;
  detail: DecisionDetail;
  /** Shown as the first section, under the title; otherwise among the actions. */
  first: boolean;
}) {
  const { t } = useT();
  const [writing, setWriting] = useState(false);
  const { dissent, may } = detail;
  const add = may.dissent ? (
    writing ? (
      <DissentForm
        workspaceId={workspaceId}
        decisionId={detail.decision.id}
        onDone={() => setWriting(false)}
      />
    ) : (
      <Button variant="ghost" size="sm" onClick={() => setWriting(true)}>
        {t('decision.dissentAdd')}
      </Button>
    )
  ) : null;
  if (!first) return add ? <div className="mt-3">{add}</div> : null;
  return (
    <section aria-labelledby="decision-dissent" className="mt-5">
      <h2 id="decision-dissent" className="text-sm font-semibold text-content">
        {t('decision.dissentHeading')}
      </h2>
      <p className="mb-2 mt-0.5 text-xs text-faint">{t('decision.dissentLead')}</p>
      <DissentList dissent={dissent} />
      {add ? <div className="mt-2">{add}</div> : null}
    </section>
  );
}

function DissentForm({
  workspaceId,
  decisionId,
  onDone,
}: {
  workspaceId: string;
  decisionId: string;
  onDone: () => void;
}) {
  const { t } = useT();
  const queryClient = useQueryClient();
  const ids = useId();
  const [kind, setKind] = useState<DecisionDissentKind>('concern');
  const [body, setBody] = useState('');
  const record = useMutation({
    mutationFn: () =>
      call(contracts['decisions.dissent'], {
        params: { workspaceId, decisionId },
        body: { kind, body: body.trim() },
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: decisionsKey(workspaceId) });
      onDone();
    },
  });
  function submit(event: FormEvent) {
    event.preventDefault();
    if (body.trim() && !record.isPending) record.mutate();
  }
  return (
    <form
      onSubmit={submit}
      aria-label={t('decision.dissentAdd')}
      className="space-y-3 rounded-lg border border-line bg-raised p-3"
    >
      <fieldset>
        <legend className="mb-1.5 text-xs text-muted">{t('decision.dissentKindLabel')}</legend>
        <div className="flex flex-wrap gap-2">
          {DECISION_DISSENT_KINDS.map((option) => (
            <label
              key={option}
              className={`flex min-h-6 cursor-pointer items-start gap-2 rounded-md border px-2.5 py-1.5 text-sm transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent-soft ${kind === option ? 'border-accent/50 bg-accent/5' : 'border-line hover:border-muted/50'}`}
            >
              <input
                type="radio"
                name={`${ids}-kind`}
                value={option}
                checked={kind === option}
                onChange={() => setKind(option)}
                className="mt-1 h-4 w-4 accent-accent focus-visible:outline-none"
              />
              <span className="flex flex-col">
                <span className="font-medium text-content">{t(DISSENT_WORDS[option].name)}</span>
                <span className="text-xs text-muted">{t(DISSENT_WORDS[option].hint)}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <div>
        <label htmlFor={`${ids}-words`} className="mb-1 block text-xs text-muted">
          {t('decision.dissentWordsLabel')}
        </label>
        <textarea
          id={`${ids}-words`}
          value={body}
          onChange={(event) => setBody(event.target.value)}
          maxLength={DECISION_DISSENT_MAX}
          rows={3}
          placeholder={t(DISSENT_WORDS[kind].hint)}
          aria-describedby={`${ids}-stays`}
          className={`${FIELD} resize-y`}
        />
        <p id={`${ids}-stays`} className="mt-1 text-xs text-faint">
          {t('decision.dissentStays')}
        </p>
      </div>
      {record.error ? (
        <InlineError>
          {record.error instanceof ApiError ? record.error.message : t('decision.dissentFailed')}
        </InlineError>
      ) : null}
      <div className="flex gap-2">
        <Button
          type="submit"
          variant="primary"
          size="sm"
          disabled={record.isPending || !body.trim()}
        >
          {record.isPending ? t('decision.dissentRecording') : t('decision.dissentRecord')}
        </Button>
        <Button variant="ghost" size="sm" onClick={onDone}>
          {t('decision.cancel')}
        </Button>
      </div>
    </form>
  );
}
