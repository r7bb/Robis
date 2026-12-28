'use client';

import { RETRO_CARD_MAX, type RetroColumn } from '@robis/shared';
import Link from 'next/link';
import { type FormEvent, useId, useState } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { issueHref } from '../../lib/links.ts';
import { decisionHref } from '../decisions/decision-model.ts';
import type { RetroCard, RetroDetail, useRetroActions } from './use-retros.ts';

/** Each column's name. */
const COLUMN_NAMES: Record<RetroColumn, MessageKey> = {
  went_well: 'retro.column.went_well',
  went_badly: 'retro.column.went_badly',
  try_next: 'retro.column.try_next',
};

/** Small beside a card's words, but a finger's height on a phone. */
const SMALL_ACTION =
  'inline-flex min-h-9 items-center rounded px-1.5 py-0.5 text-[0.6875rem] sm:min-h-6 text-muted transition-colors hover:bg-content/5 hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50';

type Actions = ReturnType<typeof useRetroActions>;

/** One column: its name and count, a field to add to it, and its cards, most +1'd first. */
export function RetroColumnView({
  workspaceId,
  column,
  cards,
  may,
  actions,
}: {
  workspaceId: string;
  column: RetroColumn;
  cards: RetroCard[];
  may: RetroDetail['may'];
  actions: Actions;
}) {
  const { t } = useT();
  const headingId = useId();
  return (
    <section
      aria-labelledby={headingId}
      className="flex flex-col rounded-xl border border-line/50 bg-raised/40 p-2"
    >
      <h2
        id={headingId}
        className="flex items-baseline gap-2 px-1 pb-2 pt-1 text-sm font-medium text-content"
      >
        {t(COLUMN_NAMES[column])}
        <span className="text-xs tabular-nums text-faint">{cards.length}</span>
      </h2>
      {may.write ? <AddCard column={column} actions={actions} /> : null}
      {cards.length > 0 ? (
        <ul className="mt-2 space-y-2">
          {cards.map((card) => (
            <li key={card.id}>
              <CardView workspaceId={workspaceId} card={card} may={may} actions={actions} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-1 py-3 text-xs text-faint">{t('retro.empty')}</p>
      )}
    </section>
  );
}

/** A short line added to the column; Enter adds it, Shift+Enter starts a new line. */
function AddCard({ column, actions }: { column: RetroColumn; actions: Actions }) {
  const { t } = useT();
  const fieldId = useId();
  const [body, setBody] = useState('');
  const adding = actions.addCard;
  // Only this column's add shows its own refusal.
  const failed = adding.isError && adding.variables?.column === column;

  function submit(event?: FormEvent) {
    event?.preventDefault();
    const text = body.trim();
    if (!text || adding.isPending) return;
    adding.mutate({ column, body: text }, { onSuccess: () => setBody('') });
  }

  return (
    <form onSubmit={submit} className="space-y-1.5">
      <label htmlFor={fieldId} className="sr-only">
        {t('retro.addLabel', { column: t(COLUMN_NAMES[column]) })}
      </label>
      <textarea
        id={fieldId}
        value={body}
        rows={2}
        maxLength={RETRO_CARD_MAX}
        placeholder={t('retro.addPlaceholder')}
        onChange={(event) => setBody(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault();
            submit();
          }
        }}
        className="w-full resize-none rounded-md border border-line bg-raised px-2.5 py-1.5 text-base text-content outline-none placeholder:text-faint focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 sm:text-sm"
      />
      {body.trim() ? (
        <button
          type="submit"
          disabled={adding.isPending}
          className="rounded-md bg-accent px-2.5 py-1 text-xs font-medium text-accent-contrast shadow-card transition-[background-color,transform] hover:bg-accent-hover motion-safe:active:scale-[0.98] disabled:opacity-50"
        >
          {t('retro.add')}
        </button>
      ) : null}
      {failed ? (
        <p role="alert" className="text-xs text-danger-soft">
          {(adding.error as Error).message}
        </p>
      ) : null}
    </form>
  );
}

/** A card: its words, who wrote it, its +1s, and the issue or decision it is or may become. */
function CardView({
  workspaceId,
  card,
  may,
  actions,
}: {
  workspaceId: string;
  card: RetroCard;
  may: RetroDetail['may'];
  actions: Actions;
}) {
  const { t, plural } = useT();
  const busy =
    (actions.makeIssue.isPending && actions.makeIssue.variables === card.id) ||
    (actions.makeDecision.isPending && actions.makeDecision.variables === card.id);
  const failed =
    (actions.makeIssue.isError && actions.makeIssue.variables === card.id
      ? actions.makeIssue.error
      : null) ??
    (actions.makeDecision.isError && actions.makeDecision.variables === card.id
      ? actions.makeDecision.error
      : null);
  return (
    <article className="rounded-lg border border-line/70 bg-raised px-3 py-2 shadow-card">
      <p className="whitespace-pre-wrap break-words text-sm text-content">{card.body}</p>
      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.6875rem] text-faint">
        <span className="min-w-0 truncate">{card.authorName ?? t('retro.someone')}</span>
        <button
          type="button"
          aria-pressed={card.votedByMe}
          disabled={!may.write || actions.vote.isPending}
          onClick={() => actions.vote.mutate({ cardId: card.id, voted: !card.votedByMe })}
          className={`ml-auto inline-flex min-h-9 items-center rounded-full px-2.5 py-0.5 tabular-nums sm:min-h-6 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:cursor-default ${
            card.votedByMe
              ? 'bg-accent/20 font-medium text-accent-soft'
              : 'text-muted enabled:hover:bg-content/5 enabled:hover:text-content'
          }`}
        >
          +1
          {card.votes > 0 ? <span aria-hidden="true"> · {card.votes}</span> : null}
          <span className="sr-only">, {plural('retro.votes', card.votes)}</span>
        </button>
      </div>
      <Made workspaceId={workspaceId} card={card} may={may} actions={actions} busy={busy} />
      {failed ? (
        <p role="alert" className="mt-1 text-xs text-danger-soft">
          {(failed as Error).message}
        </p>
      ) : null}
    </article>
  );
}

/** What the card became, as links; and for whoever may, what it can still become. */
function Made({
  workspaceId,
  card,
  may,
  actions,
  busy,
}: {
  workspaceId: string;
  card: RetroCard;
  may: RetroDetail['may'];
  actions: Actions;
  busy: boolean;
}) {
  const { t } = useT();
  const canIssue = !card.issue && may.makeIssue;
  const canDecide = !card.decision && may.makeDecision;
  if (!card.issue && !card.decision && !canIssue && !canDecide) return null;
  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-1 border-t border-line/50 pt-1.5">
      {card.issue ? (
        <Link
          href={issueHref(workspaceId, card.issue.id)}
          className="rounded px-1.5 py-0.5 font-mono text-[0.6875rem] text-accent-soft hover:underline"
        >
          {card.issue.key}
        </Link>
      ) : null}
      {card.decision ? (
        <Link
          href={decisionHref(workspaceId, card.decision.id)}
          className="rounded px-1.5 py-0.5 font-mono text-[0.6875rem] text-accent-soft hover:underline"
        >
          {card.decision.key}
        </Link>
      ) : null}
      {canIssue ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => actions.makeIssue.mutate(card.id)}
          className={SMALL_ACTION}
        >
          {t('retro.makeIssue')}
        </button>
      ) : null}
      {canDecide ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => actions.makeDecision.mutate(card.id)}
          className={SMALL_ACTION}
        >
          {t('retro.makeDecision')}
        </button>
      ) : null}
    </div>
  );
}
