'use client';

import {
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  useCallback,
  useId,
  useState,
} from 'react';
import { Avatar } from '../../components/ui/avatar.tsx';
import type { Member } from '../../lib/api.ts';
import { localToday } from '../../lib/due-date.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { awayLine } from '../../lib/time-off.ts';
import { StatusEmoji } from '../status/status-emoji.tsx';
import {
  activeHandle,
  type Handle,
  insertHandle,
  matchingMembers,
} from './mention-suggest-model.ts';

/**
 * Suggests teammates while an @word is being written in `field`: a short
 * list under it, chosen with the arrow keys and Enter or Tab, or a click;
 * Escape puts it away. Writing on past the word puts it away too.
 */
export function useMentionSuggest({
  field,
  value,
  onChange,
  members,
  me,
  above = false,
}: {
  field: RefObject<HTMLTextAreaElement | null>;
  value: string;
  onChange: (next: string) => void;
  members: readonly Member[];
  me: string | null;
  /** Open upwards, for a box at the foot of the screen (chat). */
  above?: boolean;
}): {
  /** Call as the text or the caret moves. */
  track: () => void;
  onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => boolean;
  menu: ReactNode;
  /** For the field's aria attributes while the list is open. */
  field: { 'aria-controls'?: string; 'aria-activedescendant'?: string };
} {
  const { t } = useT();
  const listId = useId();
  const [handle, setHandle] = useState<Handle | null>(null);
  const [index, setIndex] = useState(0);
  const found = handle ? matchingMembers(members, handle.query, me) : [];
  const open = handle !== null && found.length > 0;

  const track = useCallback(() => {
    const element = field.current;
    if (!element) return;
    const next = activeHandle(element.value, element.selectionStart ?? element.value.length);
    setHandle(next);
    setIndex(0);
  }, [field]);

  function choose(member: Member) {
    if (!handle) return;
    const { text, caret } = insertHandle(value, handle, member.username);
    onChange(text);
    setHandle(null);
    requestAnimationFrame(() => {
      field.current?.focus();
      field.current?.setSelectionRange(caret, caret);
    });
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>): boolean {
    if (!open) return false;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setIndex((at) => (at + step + found.length) % found.length);
      return true;
    }
    if (event.key === 'Enter' || event.key === 'Tab') {
      event.preventDefault();
      choose(found[index] ?? found[0]!);
      return true;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setHandle(null);
      return true;
    }
    return false;
  }

  const menu = open ? (
    <div
      id={listId}
      role="listbox"
      aria-label={t('mention.people')}
      className={`absolute left-3 right-3 z-30 overflow-hidden rounded-lg border border-line bg-raised py-1 shadow-pop ${above ? 'bottom-full mb-1' : 'top-full mt-1'}`}
    >
      {found.map((member, at) => (
        <div
          key={member.userId}
          id={`${listId}-${at}`}
          role="option"
          aria-selected={at === index}
          // Focus stays in the field (aria-activedescendant); never a Tab stop.
          tabIndex={-1}
          // Chosen on press, before the field loses focus to the click.
          onMouseDown={(event) => {
            event.preventDefault();
            choose(member);
          }}
          onMouseEnter={() => setIndex(at)}
          className={`flex cursor-pointer items-center gap-2 px-3 py-1.5 text-sm ${
            at === index ? 'bg-surface text-content' : 'text-muted'
          }`}
        >
          <Avatar name={member.name} seed={member.userId} avatar={member.avatar} size="sm" />
          <span className="truncate text-content">{member.name}</span>
          {member.pronouns ? (
            <span className="shrink-0 text-xs text-faint">{member.pronouns}</span>
          ) : null}
          <StatusEmoji status={member.status} />
          <AwayHint timeOff={member.timeOff} />
          <span className="truncate text-xs text-faint">@{member.username}</span>
          {member.title ? (
            <span className="ml-auto shrink-0 truncate pl-2 text-xs text-faint">
              {member.title}
            </span>
          ) : null}
        </div>
      ))}
    </div>
  ) : null;

  return {
    track,
    onKeyDown,
    menu,
    // A textbox takes these (aria-expanded is a combobox's, not a textbox's).
    field: open ? { 'aria-controls': listId, 'aria-activedescendant': `${listId}-${index}` } : {},
  };
}

/** "Away today, back Wed 23 Dec" or "Away tomorrow" beside a suggested name. */
function AwayHint({ timeOff }: { timeOff: readonly string[] }) {
  const { locale } = useT();
  const line = awayLine(timeOff, localToday(), locale);
  return line ? <span className="shrink-0 text-xs text-muted">{line}</span> : null;
}
