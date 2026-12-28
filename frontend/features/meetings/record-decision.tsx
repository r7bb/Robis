'use client';

import {
  contracts,
  DECISION_STATEMENT_MAX,
  DECISION_TITLE_MAX,
  type DecisionLine,
} from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useId, useState } from 'react';
import { Button } from '../../components/ui/primitives.tsx';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { useMyId } from '../../lib/use-people.ts';
import { DecisionKeyLink } from '../decisions/decision-key-link.tsx';
import { decisionsKey } from '../decisions/use-decisions.ts';

const FIELD =
  'w-full rounded-md border border-line bg-raised px-2.5 py-1.5 text-base text-content outline-none placeholder:text-faint focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 sm:text-sm';

/**
 * Record a decision from a line of a meeting's notes: a short form, its
 * title and statement prefilled from the line, proposed through the same
 * path as any decision with the meeting as its source. Once made, the
 * caller marks the line with its key. Reasons, options and the rest are
 * added on the decision's own page while it is proposed.
 */
export function RecordDecisionForm({
  workspaceId,
  meetingId,
  from,
  onRecorded,
  onCancel,
}: {
  workspaceId: string;
  meetingId: string;
  from: DecisionLine;
  onRecorded: (key: string) => void;
  onCancel: () => void;
}) {
  const { t } = useT();
  const queryClient = useQueryClient();
  const myId = useMyId();
  const id = useId();
  const [title, setTitle] = useState(from.title);
  const [statement, setStatement] = useState(from.statement);

  const propose = useMutation({
    mutationFn: () =>
      call(contracts['decisions.create'], {
        params: { workspaceId },
        body: {
          title: title.trim(),
          statement: statement.trim(),
          ownerId: myId ?? null,
          sources: [{ kind: 'meeting', refId: meetingId }],
        },
      }),
    onSuccess: async (made) => {
      await queryClient.invalidateQueries({ queryKey: decisionsKey(workspaceId) });
      onRecorded(made.decision.key);
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (title.trim() && statement.trim() && !propose.isPending) propose.mutate();
  }

  if (from.key) {
    return (
      <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
        {t('meeting.alreadyDecided')}
        <DecisionKeyLink workspaceId={workspaceId} decisionKey={from.key} />
        <button type="button" onClick={onCancel} className="text-faint hover:text-content">
          {t('meeting.close')}
        </button>
      </p>
    );
  }

  return (
    <form
      onSubmit={submit}
      aria-label={t('meeting.recordDecision')}
      className="space-y-2 rounded-md border border-line/70 bg-raised/60 p-2.5"
    >
      <div>
        <label htmlFor={`${id}-title`} className="mb-1 block text-xs font-medium text-muted">
          {t('decision.titleLabel')}
        </label>
        <input
          id={`${id}-title`}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          maxLength={DECISION_TITLE_MAX}
          required
          // biome-ignore lint/a11y/noAutofocus: opened by pressing Record decision, to write in it
          autoFocus
          className={FIELD}
        />
      </div>
      <div>
        <label htmlFor={`${id}-statement`} className="mb-1 block text-xs font-medium text-muted">
          {t('decision.statementLabel')}
        </label>
        <textarea
          id={`${id}-statement`}
          value={statement}
          onChange={(event) => setStatement(event.target.value)}
          maxLength={DECISION_STATEMENT_MAX}
          required
          rows={2}
          className={`${FIELD} resize-y`}
        />
      </div>
      <p className="text-[0.6875rem] text-faint">{t('meeting.recordDecisionHint')}</p>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="submit"
          variant="primary"
          size="sm"
          disabled={!title.trim() || !statement.trim() || propose.isPending}
        >
          {propose.isPending ? t('meeting.recording') : t('meeting.propose')}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onCancel}>
          {t('meeting.cancelRecord')}
        </Button>
      </div>
      {propose.isError ? (
        <p role="alert" className="text-xs text-danger-soft">
          {(propose.error as Error).message}
        </p>
      ) : null}
    </form>
  );
}
