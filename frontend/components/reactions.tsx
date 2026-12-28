'use client';

import { SmileyIcon } from '@phosphor-icons/react';
import { MESSAGE_REACTIONS, type MessageReaction } from '@robis/shared';
import { useEffect, useRef, useState } from 'react';
import { MESSAGE_REACTION_FACES } from '../features/chat/chat-place.ts';
import { useT } from '../lib/i18n/locale-context.tsx';
import { popEnded, popOnPress } from '../lib/press-pop.ts';

/**
 * Quick reactions, as chat messages and issue comments show them: what is
 * on something, each a toggle for you, and a picker of six. Only how they
 * look and behave here; each place says what a toggle sends.
 */

export type ReactionSummary = { reaction: MessageReaction; count: number; mine: boolean };

/** What is on it, each a toggle for you; nothing at all when there is none. */
export function ReactionChips({
  reactions,
  canReact,
  pending,
  onToggle,
}: {
  reactions: readonly ReactionSummary[];
  canReact: boolean;
  pending: boolean;
  onToggle: (reaction: MessageReaction, on: boolean) => void;
}) {
  const { t } = useT();
  if (reactions.length === 0) return null;
  return (
    <div className="mt-1 flex flex-wrap items-center gap-1">
      {reactions.map(({ reaction, count, mine }) => (
        <button
          key={reaction}
          type="button"
          aria-pressed={mine}
          disabled={!canReact || pending}
          onClick={(event) => {
            if (!mine) popOnPress(event);
            onToggle(reaction, !mine);
          }}
          onAnimationEnd={popEnded}
          aria-label={`${t(`chat.reaction.${reaction}`)}, ${count}`}
          className={`pop relative flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-xs transition-colors ${
            mine
              ? 'border-accent/60 bg-accent/10 text-content'
              : 'border-line text-muted hover:border-accent/40'
          }`}
        >
          <span aria-hidden="true" data-pop-target="">
            {MESSAGE_REACTION_FACES[reaction].glyph}
          </span>
          <span className="tabular-nums">{count}</span>
        </button>
      ))}
    </div>
  );
}

/**
 * React: six quick choices, closed by a choice, Escape or a click away.
 * `icon` draws a face for the button rather than the word, named for
 * assistive technology and on a hover (an issue comment's).
 */
export function ReactionPicker({
  onPick,
  className = 'rounded px-1.5 py-0.5 text-[0.625rem] text-faint hover:text-content',
  icon = false,
}: {
  onPick: (reaction: MessageReaction) => void;
  className?: string;
  icon?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const { t } = useT();
  useEffect(() => {
    if (!open) return;
    const away = (event: MouseEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    // Caught on the way down, so the panel or peek this sits in does not close too.
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      setOpen(false);
    };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', onEscape, true);
    return () => {
      document.removeEventListener('mousedown', away);
      document.removeEventListener('keydown', onEscape, true);
    };
  }, [open]);

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-label={icon ? t('chat.addReaction') : undefined}
        title={icon ? t('chat.addReaction') : undefined}
        onClick={() => setOpen((was) => !was)}
        className={className}
      >
        {icon ? <SmileyIcon size={16} aria-hidden="true" /> : t('chat.react')}
      </button>
      {open ? (
        <fieldset className="absolute right-0 top-full z-20 mt-1 flex gap-0.5 rounded-xl border border-line bg-raised p-1 shadow-pop">
          <legend className="sr-only">{t('chat.addReaction')}</legend>
          {MESSAGE_REACTIONS.map((reaction) => (
            <button
              key={reaction}
              type="button"
              onClick={() => {
                setOpen(false);
                onPick(reaction);
              }}
              aria-label={t(`chat.reaction.${reaction}`)}
              title={t(`chat.reaction.${reaction}`)}
              className="rounded px-1 text-base hover:bg-surface"
            >
              <span aria-hidden="true">{MESSAGE_REACTION_FACES[reaction].glyph}</span>
            </button>
          ))}
        </fieldset>
      ) : null}
    </div>
  );
}
