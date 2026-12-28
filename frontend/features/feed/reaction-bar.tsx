'use client';

import { Avatar } from '../../components/ui/avatar.tsx';
import type { Member } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { popEnded, popOnPress } from '../../lib/press-pop.ts';
import { REACTION_MARKS, REACTION_NAMES, type Reaction, reactedBy } from './feed-model.ts';

/**
 * Reactions as faces, never totals: each one pressed when you have, with
 * the first few people who reacted beside it and their names for a screen
 * reader. Posts, celebrations and the replies in a space all use it.
 */

type Reactions = Record<Reaction, readonly string[]>;

const ORDER = Object.keys(REACTION_NAMES) as Reaction[];

const NAME_KEYS: Record<Reaction, MessageKey> = {
  celebrate: 'reaction.celebrate',
  helpful: 'reaction.helpful',
  support: 'reaction.support',
  thanks: 'reaction.thanks',
  insightful: 'reaction.insightful',
};

export function ReactionBar({
  reactions,
  people,
  me,
  pending,
  onToggle,
  only,
}: {
  reactions: Reactions;
  people: ReadonlyMap<string, Member>;
  me: string | null;
  pending?: boolean;
  onToggle: (reaction: Reaction, on: boolean) => void;
  /** A narrower set, where only some make sense. */
  only?: readonly Reaction[];
}) {
  const { t, plural } = useT();
  const names = new Map([...people].map(([id, member]) => [id, member.name]));
  const words = {
    you: t('reacted.you'),
    someone: t('reacted.someone'),
    and: t('reacted.and'),
    others: (count: number) => plural('reacted.others', count),
  };
  const offered = only ?? ORDER;
  return (
    <div className="flex flex-wrap gap-1.5">
      {offered.map((reaction) => {
        const ids = reactions[reaction] ?? [];
        const mine = me !== null && ids.includes(me);
        const who = reactedBy(ids, me, names, words);
        return (
          <button
            key={reaction}
            type="button"
            aria-pressed={mine}
            title={who || undefined}
            disabled={pending}
            onClick={(event) => {
              if (!mine) popOnPress(event);
              onToggle(reaction, !mine);
            }}
            onAnimationEnd={popEnded}
            className={`pop relative flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-[background-color,border-color,color,transform] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft ${
              mine
                ? 'border-accent-soft bg-accent/15 text-content'
                : 'border-line/80 text-muted hover:bg-content/5 hover:text-content'
            }`}
          >
            <span aria-hidden="true" data-pop-target="" className="text-[0.8125rem] leading-none">
              {REACTION_MARKS[reaction]}
            </span>
            {t(NAME_KEYS[reaction])}
            {ids.length > 0 ? (
              <span className="flex -space-x-1.5" aria-hidden="true">
                {ids.slice(0, 3).map((id) => (
                  <span key={id} className="flex shrink-0 rounded-full ring-2 ring-raised">
                    <Avatar
                      name={people.get(id)?.name ?? '?'}
                      seed={id}
                      avatar={people.get(id)?.avatar ?? null}
                      size="sm"
                      className="!h-4 !w-4 !text-[0.4375rem]"
                    />
                  </span>
                ))}
              </span>
            ) : null}
            {who ? <span className="sr-only">: {who}</span> : null}
          </button>
        );
      })}
    </div>
  );
}
