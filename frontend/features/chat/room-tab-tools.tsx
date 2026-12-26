'use client';

import { CaretDownIcon, PlusIcon } from '@phosphor-icons/react';
import { CHANNEL_NAME_MAX_LENGTH } from '@robis/shared/limits';
import { type FormEvent, useEffect, useId, useRef, useState } from 'react';
import { ActionMenu, type MenuPoint } from '../../components/action-menu.tsx';
import { InlineError } from '../../components/ui/primitives.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { listedLabelOf, type RoomTab } from './room-tabs.ts';

/** The buttons after the room tabs: every room in a list, and a new room. */

/**
 * When the tabs run past the edge of the chat, a list of every room in the
 * same order, each with what waits there, as a browser lists its tabs; a
 * room picked opens. Not shown while every tab is in view.
 */
export function AllRooms({
  tabs,
  onSelect,
}: {
  tabs: readonly RoomTab[];
  onSelect: (id: string) => void;
}) {
  const [at, setAt] = useState<MenuPoint | null>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const { t, locale } = useT();
  return (
    <div className="flex shrink-0 items-center">
      <button
        ref={opener}
        type="button"
        aria-label={t('chat.allRooms')}
        title={t('chat.allRooms')}
        aria-haspopup="menu"
        aria-expanded={at !== null}
        onClick={(event) => {
          if (at) {
            setAt(null);
            return;
          }
          const box = event.currentTarget.getBoundingClientRect();
          setAt({ x: box.left, y: box.bottom + 4 });
        }}
        className="grid h-7 w-7 place-items-center rounded-md text-muted transition-colors hover:bg-content/5 hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft aria-expanded:bg-content/5 aria-expanded:text-content"
      >
        <CaretDownIcon aria-hidden="true" size={14} weight="bold" />
      </button>
      <ActionMenu
        at={at}
        opener={opener}
        label={t('chat.allRooms')}
        actions={tabs.map((tab) => ({
          label: listedLabelOf(tab, locale),
          pressed: tab.here ? true : undefined,
          run: () => onSelect(tab.id),
        }))}
        onClose={() => setAt(null)}
      />
    </div>
  );
}

/** + after the tabs: a name, then Enter, makes the room and opens it. */
export function NewRoom({
  creating,
  createError,
  onCreate,
}: {
  creating: boolean;
  createError: string | null;
  onCreate: (name: string) => Promise<unknown>;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const fieldId = useId();
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const { t } = useT();

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    return () => document.removeEventListener('pointerdown', onPointer);
  }, [open]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || creating) return;
    try {
      await onCreate(trimmed);
      setName('');
      setOpen(false);
    } catch {
      // The reason shows below the field; it stays open to fix it.
    }
  }

  return (
    <div ref={box} className="relative flex shrink-0 items-center">
      <button
        ref={trigger}
        type="button"
        aria-expanded={open}
        aria-label={t('chat.newRoom')}
        title={t('chat.newRoom')}
        onClick={() => setOpen((was) => !was)}
        className="grid h-7 w-7 place-items-center rounded-md text-muted transition-colors hover:bg-content/5 hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
      >
        <PlusIcon aria-hidden="true" size={14} weight="bold" />
      </button>
      {open ? (
        <form
          onSubmit={submit}
          onKeyDown={(event) => {
            if (event.key !== 'Escape') return;
            event.preventDefault();
            event.stopPropagation();
            setOpen(false);
            trigger.current?.focus();
          }}
          className="pop-in absolute right-0 top-full z-30 mt-1 w-60 rounded-lg border border-line bg-raised p-2 shadow-pop"
        >
          <label htmlFor={fieldId} className="mb-1 block text-xs font-medium text-muted">
            {t('chat.newRoom')}
          </label>
          <input
            id={fieldId}
            // biome-ignore lint/a11y/noAutofocus: opened by asking for it, so the name is typed at once
            autoFocus
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={CHANNEL_NAME_MAX_LENGTH}
            name="room"
            autoComplete="off"
            placeholder={t('chat.newRoomPlaceholder')}
            className="w-full rounded-md border border-line bg-surface px-2 py-1.5 text-sm text-content placeholder:text-faint focus:border-accent-soft focus:outline-none"
          />
          <div aria-live="polite">
            {createError ? <InlineError>{createError}</InlineError> : null}
          </div>
        </form>
      ) : null}
    </div>
  );
}
