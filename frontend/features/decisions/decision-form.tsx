'use client';

import {
  contracts,
  DECISION_CONFIDENCE,
  DECISION_OPTION_LABEL_MAX,
  DECISION_OPTION_REASON_MAX,
  DECISION_OPTIONS_MAX,
  DECISION_RATIONALE_MAX,
  DECISION_STATEMENT_MAX,
  DECISION_TITLE_MAX,
  type DecisionConfidence,
  type DecisionReplaceKind,
  type DecisionSourceKind,
} from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { type FormEvent, useId, useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { ApiError, call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { useMyId, usePeople } from '../../lib/use-people.ts';
import { Generated } from '../assist/generated.tsx';
import { useAssist, waitForAnswer } from '../assist/use-assist.ts';
import {
  CONFIDENCE_WORDS,
  decisionHref,
  type OptionDraft,
  optionsToSend,
  SOURCE_WORDS,
} from './decision-model.ts';
import { RevisitDayField } from './decision-parts.tsx';
import { decisionsKey } from './use-decisions.ts';

const FIELD =
  'w-full rounded-md border border-line bg-surface px-2.5 py-2 text-base text-content outline-none placeholder:text-faint focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 sm:text-sm';
const LABEL = 'mb-1 block text-xs font-medium text-muted';

const NEW_OPTION: OptionDraft = { label: '', chosen: false, reason: '' };

type Draft = {
  title: string;
  statement: string;
  rationale: string | null;
  options: { label: string; chosen: boolean; reason: string | null }[];
};

/**
 * Propose a decision: a title, what is chosen, why, the options weighed,
 * how sure, who owns it, its board and a day to look again. Started from a
 * message, thread, meeting, issue or document, that is its first source.
 * Started as a correction, it supersedes or reverses a decided one once it
 * is itself decided. With assistance on, Sapha may draft the words from a
 * thread or a message; the draft is a card the person uses or not, and
 * nothing is kept until they press Propose.
 */
export function DecisionForm({
  workspaceId,
  from,
  replaces,
}: {
  workspaceId: string;
  from: { kind: DecisionSourceKind; refId: string } | null;
  replaces: { id: string; key: string; title: string; how: DecisionReplaceKind } | null;
}) {
  const { t } = useT();
  const router = useRouter();
  const queryClient = useQueryClient();
  const myId = useMyId();
  const { list: members } = usePeople(workspaceId);
  const boards = useQuery({
    queryKey: ['projects', workspaceId],
    queryFn: () => call(contracts['projects.list'], { params: { workspaceId } }),
    staleTime: 60_000,
  });
  const id = useId();
  const [title, setTitle] = useState('');
  const [statement, setStatement] = useState('');
  const [rationale, setRationale] = useState('');
  const [options, setOptions] = useState<OptionDraft[]>([]);
  const [confidence, setConfidence] = useState<DecisionConfidence>('medium');
  const [ownerId, setOwnerId] = useState<string | null>(null);
  const [projectId, setProjectId] = useState('');
  const [revisitOn, setRevisitOn] = useState('');
  const owner = ownerId ?? myId ?? '';

  const propose = useMutation({
    mutationFn: () => {
      const body = {
        title: title.trim(),
        statement: statement.trim(),
        rationale: rationale.trim() || null,
        confidence,
        ownerId: owner || null,
        projectId: projectId || null,
        revisitOn: revisitOn || null,
        options: optionsToSend(options),
        ...(from ? { sources: [from] } : {}),
      };
      if (!replaces) return call(contracts['decisions.create'], { params: { workspaceId }, body });
      const route = replaces.how === 'reverse' ? 'decisions.reverse' : 'decisions.supersede';
      return call(contracts[route], { params: { workspaceId, decisionId: replaces.id }, body });
    },
    onSuccess: async (made) => {
      await queryClient.invalidateQueries({ queryKey: decisionsKey(workspaceId) });
      router.push(decisionHref(workspaceId, made.decision.id));
    },
  });

  function takeDraft(draft: Draft) {
    setTitle(draft.title);
    setStatement(draft.statement);
    setRationale(draft.rationale ?? '');
    setOptions(draft.options.map((option) => ({ ...option, reason: option.reason ?? '' })));
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (title.trim() && statement.trim() && !propose.isPending) propose.mutate();
  }

  const setOption = (index: number, change: Partial<OptionDraft>) =>
    setOptions((now) => now.map((option, i) => (i === index ? { ...option, ...change } : option)));

  return (
    <form onSubmit={submit} className="space-y-5" aria-label={t('decision.formLabel')}>
      {replaces ? (
        <p className="rounded-lg border border-line/70 bg-raised px-3 py-2 text-sm text-muted">
          {t(replaces.how === 'reverse' ? 'decision.reversing' : 'decision.superseding', {
            key: replaces.key,
            title: replaces.title,
          })}
        </p>
      ) : null}
      {from ? (
        <p className="text-sm text-muted">
          {t('decision.startsFrom', { what: t(SOURCE_WORDS[from.kind]) })}
        </p>
      ) : null}
      {from && (from.kind === 'thread' || from.kind === 'message') ? (
        <SaphaDraft
          workspaceId={workspaceId}
          from={{ kind: from.kind, id: from.refId }}
          onUse={takeDraft}
        />
      ) : null}
      <div>
        <label htmlFor={`${id}-title`} className={LABEL}>
          {t('decision.titleLabel')}
        </label>
        <input
          id={`${id}-title`}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          maxLength={DECISION_TITLE_MAX}
          required
          className={FIELD}
        />
      </div>
      <div>
        <label htmlFor={`${id}-statement`} className={LABEL}>
          {t('decision.statementLabel')}
        </label>
        <textarea
          id={`${id}-statement`}
          value={statement}
          onChange={(event) => setStatement(event.target.value)}
          maxLength={DECISION_STATEMENT_MAX}
          rows={3}
          required
          placeholder={t('decision.statementPlaceholder')}
          className={`${FIELD} resize-y leading-relaxed`}
        />
      </div>
      <div>
        <label htmlFor={`${id}-why`} className={LABEL}>
          {t('decision.whyLabel')}
        </label>
        <textarea
          id={`${id}-why`}
          value={rationale}
          onChange={(event) => setRationale(event.target.value)}
          maxLength={DECISION_RATIONALE_MAX}
          rows={4}
          className={`${FIELD} resize-y leading-relaxed`}
        />
      </div>
      <fieldset className="space-y-2">
        <legend className={LABEL}>{t('decision.optionsLabel')}</legend>
        {options.map((option, index) => (
          <div
            // Options have no id until kept; their place is who they are here.
            // biome-ignore lint/suspicious/noArrayIndexKey: an option being written has no other identity.
            key={index}
            className="space-y-2 rounded-lg border border-line/70 bg-raised p-3"
          >
            <div className="flex items-center gap-2">
              <input
                aria-label={t('decision.optionLabel', { n: index + 1 })}
                value={option.label}
                onChange={(event) => setOption(index, { label: event.target.value })}
                maxLength={DECISION_OPTION_LABEL_MAX}
                placeholder={t('decision.optionPlaceholder')}
                className={FIELD}
              />
              <label className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 text-sm text-muted">
                <input
                  type="checkbox"
                  checked={option.chosen}
                  onChange={(event) => setOption(index, { chosen: event.target.checked })}
                  className="size-4 accent-[rgb(var(--accent))]"
                />
                {t('decision.chosen')}
              </label>
            </div>
            <input
              aria-label={t('decision.optionReason', { n: index + 1 })}
              value={option.reason}
              onChange={(event) => setOption(index, { reason: event.target.value })}
              maxLength={DECISION_OPTION_REASON_MAX}
              placeholder={
                option.chosen ? t('decision.reasonChosen') : t('decision.reasonSetAside')
              }
              className={FIELD}
            />
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setOptions((now) => now.filter((_, i) => i !== index))}
            >
              {t('decision.removeOption')}
            </Button>
          </div>
        ))}
        {options.length < DECISION_OPTIONS_MAX ? (
          <Button size="sm" onClick={() => setOptions((now) => [...now, NEW_OPTION])}>
            {t('decision.addOption')}
          </Button>
        ) : null}
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor={`${id}-owner`} className={LABEL}>
            {t('decision.ownerLabel')}
          </label>
          <select
            id={`${id}-owner`}
            value={owner}
            onChange={(event) => setOwnerId(event.target.value)}
            className={FIELD}
          >
            <option value="">{t('decision.noOwner')}</option>
            {members
              .filter((member) => member.kind === 'human')
              .map((member) => (
                <option key={member.userId} value={member.userId}>
                  {member.name}
                </option>
              ))}
          </select>
        </div>
        <div>
          <label htmlFor={`${id}-confidence`} className={LABEL}>
            {t('decision.confidenceLabel')}
          </label>
          <select
            id={`${id}-confidence`}
            value={confidence}
            onChange={(event) => setConfidence(event.target.value as DecisionConfidence)}
            className={FIELD}
          >
            {DECISION_CONFIDENCE.map((level) => (
              <option key={level} value={level}>
                {t(CONFIDENCE_WORDS[level])}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={`${id}-board`} className={LABEL}>
            {t('decision.boardLabel')}
          </label>
          <select
            id={`${id}-board`}
            value={projectId}
            onChange={(event) => setProjectId(event.target.value)}
            className={FIELD}
          >
            <option value="">{t('decision.noBoard')}</option>
            {(boards.data?.projects ?? [])
              .filter((board) => !board.archived)
              .map((board) => (
                <option key={board.id} value={board.id}>
                  {board.name}
                </option>
              ))}
          </select>
        </div>
        <div>
          <label htmlFor={`${id}-revisit`} className={LABEL}>
            {t('decision.revisitLabel')}
          </label>
          <RevisitDayField
            id={`${id}-revisit`}
            value={revisitOn}
            onDay={setRevisitOn}
            inset="px-2.5"
            className={FIELD}
          />
        </div>
      </div>
      {propose.error ? (
        <InlineError>
          {propose.error instanceof ApiError ? propose.error.message : t('decision.saveFailed')}
        </InlineError>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="submit"
          variant="primary"
          disabled={propose.isPending || !title.trim() || !statement.trim()}
        >
          {propose.isPending ? t('decision.proposing') : t('decision.propose')}
        </Button>
        <p className="text-xs text-faint">{t('decision.proposeHint')}</p>
      </div>
    </form>
  );
}

/**
 * Sapha's draft of the decision, from the thread or message it started
 * from: shown only where assistance is on, asked for only when pressed,
 * and arriving as a card the person uses, changes or ignores.
 */
function SaphaDraft({
  workspaceId,
  from,
  onUse,
}: {
  workspaceId: string;
  from: { kind: 'thread' | 'message'; id: string };
  onUse: (draft: Draft) => void;
}) {
  const { t } = useT();
  const { available } = useAssist(workspaceId);
  const [open, setOpen] = useState(false);
  const ask = useMutation({
    mutationFn: async () => {
      const { request } = await call(contracts['assist.decision'], {
        params: { workspaceId },
        body: from,
      });
      return waitForAnswer(workspaceId, request.id, 'decision');
    },
  });
  if (!available) return null;
  if (!open) {
    return (
      <Button
        size="sm"
        onClick={() => {
          setOpen(true);
          ask.mutate();
        }}
      >
        {t('decision.draftWithSapha')}
      </Button>
    );
  }
  const draft = ask.data;
  return (
    <Generated title={t('decision.saphaDraft')} onClose={() => setOpen(false)}>
      {ask.isPending ? <p className="text-muted">{t('assist.drafting')}</p> : null}
      {ask.error ? (
        <p role="alert" className="text-xs text-danger-soft">
          {ask.error instanceof Error ? ask.error.message : t('assist.noSuggestion')}
        </p>
      ) : null}
      {draft ? (
        <div className="space-y-2">
          <p className="font-medium text-content">{draft.title}</p>
          <p className="whitespace-pre-wrap text-content">{draft.statement}</p>
          {draft.rationale ? (
            <p className="whitespace-pre-wrap text-muted">{draft.rationale}</p>
          ) : null}
          {draft.options.length > 0 ? (
            <ul className="list-disc space-y-0.5 pl-5 text-muted">
              {draft.options.map((option) => (
                <li key={option.label}>
                  {option.label}
                  {option.chosen ? ` (${t('decision.chosen')})` : ''}
                  {option.reason ? `: ${option.reason}` : ''}
                </li>
              ))}
            </ul>
          ) : null}
          <div className="flex flex-wrap gap-2 pt-1">
            <Button
              size="sm"
              variant="primary"
              onClick={() => {
                onUse(draft);
                setOpen(false);
              }}
            >
              {t('decision.useDraft')}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
              {t('decision.notNow')}
            </Button>
          </div>
        </div>
      ) : null}
    </Generated>
  );
}
