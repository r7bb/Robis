'use client';

import { XIcon } from '@phosphor-icons/react';
import { useEffect, useState } from 'react';
import { priorityLabel } from '../../components/ui/badges.tsx';
import { dateFormat } from '../../lib/i18n/format.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { Locale } from '../../lib/i18n/locales.ts';
import type { CapturePiece, CaptureRead } from './quick-add.ts';

type T = ReturnType<typeof useT>['t'];

/** A due day in full, "Friday 25 December", with its year when it is not this one. */
function dueWords(day: string, now: Date): string {
  const when = new Date(`${day}T12:00`);
  const otherYear = when.getFullYear() !== now.getFullYear();
  return dateFormat({
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    ...(otherYear ? { year: 'numeric' } : {}),
  }).format(when);
}

/** What a chip says: "Due Friday 25 December", "For Ana López", "Which @sam?". */
function pieceWords(piece: CapturePiece, t: T, locale: Locale, now: Date): string {
  switch (piece.kind) {
    case 'due':
      return t('capture.chip.due', { day: dueWords(piece.dueOn, now) });
    case 'assignee':
      return t('capture.chip.assignee', { name: piece.name });
    case 'board':
      return t('capture.chip.board', { board: piece.name });
    case 'label':
      return t('capture.chip.label', { label: piece.name });
    case 'priority':
      return t('capture.chip.priority', { priority: priorityLabel(piece.priority, locale) });
    case 'choose':
      return t('capture.chip.choose', { name: piece.raw });
  }
}

/**
 * What will be filed, said in one line for a screen reader: "Will file on
 * Web, due Friday 25 December, for Ana López, labelled bug, High priority."
 */
export function captureSummary(
  read: CaptureRead,
  boardName: string,
  t: T,
  locale: Locale,
  now: Date,
): string {
  const named = <K extends CapturePiece['kind']>(kind: K) =>
    read.pieces.filter((p): p is Extract<CapturePiece, { kind: K }> => p.kind === kind);
  const assignee = named('assignee')[0];
  const labels = named('label').map((label) => label.name);
  const parts = [
    t('capture.will.board', { board: boardName }),
    read.dueOn ? t('capture.will.due', { day: dueWords(read.dueOn, now) }) : null,
    assignee ? t('capture.will.assignee', { name: assignee.name }) : null,
    labels.length ? t('capture.will.labels', { labels: labels.join(', ') }) : null,
    read.priority
      ? t('capture.will.priority', { priority: priorityLabel(read.priority, locale) })
      : null,
  ];
  return `${parts.filter(Boolean).join(', ')}.`;
}

/** A chip's look, shared with search's filter chips. */
export const CHIP =
  'inline-flex max-w-full items-center gap-1 rounded-full border border-line bg-surface py-0.5 pl-2.5 pr-0.5 text-xs text-content';
export const CHIP_BUTTON =
  'grid h-6 w-6 shrink-0 place-items-center rounded-full text-faint transition-colors hover:bg-raised hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';
const CHOICE_BUTTON =
  'min-h-6 rounded-full px-2 text-xs font-medium text-accent-soft transition-colors hover:bg-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

/** The matches for a name that matched several, each a button that picks it. */
function Choices({
  piece,
  t,
  onPick,
}: {
  piece: Extract<CapturePiece, { kind: 'choose' }>;
  t: T;
  onPick: (piece: CapturePiece, id: string) => void;
}) {
  return piece.options.map((option) => (
    <button
      key={option.id}
      type="button"
      onClick={() => onPick(piece, option.id)}
      aria-label={
        piece.of === 'board'
          ? t('capture.chip.board', { board: option.name })
          : t('capture.chip.assignee', { name: option.name })
      }
      className={CHOICE_BUTTON}
    >
      {option.name}
    </button>
  ));
}

/**
 * Each piece read from the title, as a chip under the field; its × keeps
 * those words in the title instead. They wrap, so a phone never scrolls sideways.
 */
export function CapturePieces({
  read,
  now,
  onKeepText,
  onPick,
}: {
  read: CaptureRead;
  now: Date;
  onKeepText: (piece: CapturePiece) => void;
  onPick: (piece: CapturePiece, id: string) => void;
}) {
  const { t, locale } = useT();
  if (read.pieces.length === 0) return null;
  return (
    <ul aria-label={t('capture.pieces')} className="flex flex-wrap gap-1.5">
      {read.pieces.map((piece) => {
        const words = pieceWords(piece, t, locale, now);
        const away = piece.kind === 'choose' ? 'capture.chip.keepText' : 'capture.chip.remove';
        return (
          <li
            key={piece.key}
            className={piece.kind === 'choose' ? `${CHIP} flex-wrap rounded-2xl` : CHIP}
          >
            <span className="min-w-0 truncate">{words}</span>
            {piece.kind === 'choose' ? <Choices piece={piece} t={t} onPick={onPick} /> : null}
            <button
              type="button"
              onClick={() => onKeepText(piece)}
              aria-label={t(away, { piece: words })}
              className={CHIP_BUTTON}
            >
              <XIcon aria-hidden="true" className="h-3 w-3" weight="bold" />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

const HINT_KEY = 'robis:capture-hint';
/** How many times the sheet opens with the tip, unless it is put away sooner. */
const HINT_SHOWS = 5;
const HINT_HIDDEN = 'hidden';

/** Whether to show the tip this time, counting this showing; kept on this device. */
function hintThisTime(): boolean {
  try {
    const kept = localStorage.getItem(HINT_KEY);
    if (kept === HINT_HIDDEN) return false;
    const shown = Number(kept ?? 0) || 0;
    if (shown >= HINT_SHOWS) return false;
    localStorage.setItem(HINT_KEY, String(shown + 1));
    return true;
  } catch {
    // Blocked storage: the tip shows, as nothing can say it was seen.
    return true;
  }
}

function hideHint() {
  try {
    localStorage.setItem(HINT_KEY, HINT_HIDDEN);
  } catch {
    // Blocked storage: it goes for this sheet only.
  }
}

/** A one-line tip the first few times the sheet opens, until put away. */
export function CaptureHint() {
  const { t } = useT();
  const [shown, setShown] = useState(false);
  useEffect(() => setShown(hintThisTime()), []);
  if (!shown) return null;
  return (
    <p className="flex flex-wrap items-center gap-x-2 text-xs text-faint">
      <span>{t('capture.hint')}</span>
      <button
        type="button"
        onClick={() => {
          hideHint();
          setShown(false);
        }}
        className="min-h-6 rounded px-1 text-accent-soft hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
      >
        {t('capture.hintHide')}
      </button>
    </p>
  );
}
