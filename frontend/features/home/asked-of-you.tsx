'use client';

import { ArrowBendUpLeftIcon, CheckIcon } from '@phosphor-icons/react';
import Link from 'next/link';
import { useState } from 'react';
import { localToday } from '../../lib/due-date.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { messageHref } from '../../lib/links.ts';
import { useReducedMotion } from '../../lib/use-reduced-motion.ts';
import { askDueWords, needsYouAsks } from '../asks/ask-model.ts';
import { type MyAsk, useCloseAsk } from '../asks/use-asks.ts';

/** How long a closed ask takes to fade from the list. */
const FADE_MS = 280;
const NONE: ReadonlySet<string> = new Set();

/**
 * The asks of you from chat, in Needs you: what was asked, by whom and
 * where, by when, and Mark answered beside it. One marked answered fades
 * out at once, before the list is read again; opening one goes to the
 * message in its room, to reply.
 */
export function AskedOfYou({
  asks,
  accentBy,
}: {
  asks: readonly MyAsk[];
  /** Each workspace's accent, as `r g b`. */
  accentBy: ReadonlyMap<string, string>;
}) {
  const { t } = useT();
  // Closed here: fading (leaving), then gone (closed) until the list is read again.
  const [leaving, setLeaving] = useState<ReadonlySet<string>>(NONE);
  const [closed, setClosed] = useState<ReadonlySet<string>>(NONE);
  const still = useReducedMotion();
  // The list read again holds what is open now, so what was closed here is
  // let go: one opened again elsewhere comes back.
  const [read, setRead] = useState(asks);
  if (read !== asks) {
    setRead(asks);
    setLeaving(NONE);
    setClosed(NONE);
  }
  // Here, not in each row: a row is gone before its answer comes, and a
  // failure still has to bring it back.
  const answer = useCloseAsk();
  const shown = needsYouAsks(asks, closed);
  if (shown.length === 0) return null;

  const without = (id: string) => (was: ReadonlySet<string>) =>
    new Set([...was].filter((one) => one !== id));
  const markAnswered = (ask: MyAsk) => {
    setLeaving((was) => new Set(was).add(ask.id));
    window.setTimeout(() => setClosed((was) => new Set(was).add(ask.id)), still ? 0 : FADE_MS);
    answer.mutate(
      {
        workspaceId: ask.workspaceId,
        askId: ask.id,
        channelId: ask.channelId,
        resolved: true,
      },
      {
        onError: () => {
          setLeaving(without(ask.id));
          setClosed(without(ask.id));
        },
      },
    );
  };

  return (
    <>
      {answer.isError ? (
        <p role="alert" className="mb-2 text-xs text-danger-soft">
          {t('home.askFailed')}
        </p>
      ) : null}
      <ul className="-mx-3 space-y-1">
        {shown.map((ask) => (
          <li
            key={ask.id}
            data-leaving={leaving.has(ask.id) || undefined}
            className="transition-[opacity,transform] duration-300 data-[leaving]:-translate-x-2 data-[leaving]:opacity-0"
          >
            <AskRow
              ask={ask}
              accent={accentBy.get(ask.workspaceId)}
              onAnswered={() => markAnswered(ask)}
            />
          </li>
        ))}
      </ul>
    </>
  );
}

function AskRow({
  ask,
  accent,
  onAnswered,
}: {
  ask: MyAsk;
  accent: string | undefined;
  onAnswered: () => void;
}) {
  const { t, locale } = useT();
  const due = ask.dueOn ? askDueWords(ask.dueOn, localToday(), locale) : null;
  const asker = ask.askedByName ?? t('note.someone');
  const what = ask.excerpt || t('home.aPicture');
  return (
    <div className="group flex items-start gap-3 rounded-lg px-3 py-3 transition-colors duration-200 hover:bg-content/5 focus-within:bg-content/5">
      <span
        aria-hidden="true"
        className="mt-1 h-9 w-1 shrink-0 rounded-full opacity-80 transition-opacity group-hover:opacity-100"
        style={{ backgroundColor: accent ? `rgb(${accent})` : undefined }}
      />
      <Link
        href={messageHref(ask.workspaceId, ask.channelId, ask.messageId)}
        className="min-w-0 flex-1 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
      >
        <span className="line-clamp-2 text-[0.9375rem] leading-snug text-content">{what}</span>
        <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
          <span>
            {asker} {t('home.askedIn')} <span className="text-faint">#{ask.channelName}</span>
          </span>
          <span className="truncate text-faint">{ask.workspaceName}</span>
          {due ? (
            <span
              className={`rounded border px-1.5 py-0.5 text-[0.625rem] font-medium tabular-nums ${
                due.late
                  ? 'border-rose-400/40 bg-rose-400/10 text-rose-300'
                  : 'border-amber-400/35 bg-amber-400/10 text-amber-300'
              }`}
            >
              {due.text.charAt(0).toUpperCase() + due.text.slice(1)}
            </span>
          ) : null}
          {ask.replied ? (
            <span className="inline-flex items-center gap-1 text-accent-soft">
              <ArrowBendUpLeftIcon aria-hidden="true" className="h-3 w-3" />
              {t('home.youReplied')}
            </span>
          ) : null}
        </span>
      </Link>
      <button
        type="button"
        onClick={onAnswered}
        aria-label={t('home.markAnsweredOf', { what })}
        title={t('home.markAnswered')}
        // A finger's width and height on a phone; a small pill beside the words on a laptop.
        className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-line text-muted transition-colors hover:border-accent/60 hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-50 sm:h-8 sm:w-auto sm:grid-flow-col sm:gap-1 sm:px-2.5 sm:text-xs"
      >
        <CheckIcon aria-hidden="true" weight="bold" className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
        <span className="hidden sm:inline">{t('home.markAnswered')}</span>
      </button>
    </div>
  );
}
