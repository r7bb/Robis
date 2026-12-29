'use client';

import { LightningIcon } from '@phosphor-icons/react';
import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';
import { accountHref } from '../../lib/account-sections.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { useSavedReplies } from './use-saved-replies.ts';

/**
 * Saved replies beside a box: a short list by name, each showing the start
 * of its words; choosing one puts it in. Escape or a press outside closes
 * it. `above` opens it over the button, for a box at the foot of the screen.
 */
const PLAIN =
  'inline-flex min-h-6 items-center rounded px-1.5 text-xs text-faint transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50';
/** Framed, beside a post box. */
const FRAMED =
  'inline-flex min-h-6 items-center rounded-md border border-line px-2 text-[0.6875rem] text-muted transition-colors hover:bg-surface hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50';
/** A 28px icon, like the Photo and Camera buttons it sits beside in chat. */
const ICON =
  'inline-flex size-7 items-center justify-center rounded-md text-faint transition-colors hover:bg-surface hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50';

type Look = 'plain' | 'framed' | 'icon';
const LOOKS: Record<Look, string> = { plain: PLAIN, framed: FRAMED, icon: ICON };

export function ReplyPicker({
  onPick,
  above = false,
  look = 'plain',
  disabled = false,
}: {
  onPick: (words: string) => void;
  above?: boolean;
  look?: Look;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const { t } = useT();
  const replies = useSavedReplies();
  const menuId = useId();
  const wrap = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    const onPress = (event: PointerEvent) => {
      if (!wrap.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPress);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPress);
    };
  }, [open]);

  const list = replies.data?.replies ?? [];
  return (
    <div ref={wrap} className="relative">
      <button
        type="button"
        disabled={disabled}
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => {
          // Read again on opening: one added on Account in another tab shows at once.
          if (!open) void replies.refetch();
          setOpen(!open);
        }}
        title={t('replies.title')}
        className={LOOKS[look]}
      >
        {look === 'icon' ? (
          <>
            <LightningIcon size={16} aria-hidden="true" />
            {/* The word stays for its name, and for anything that finds the button by it. */}
            <span className="sr-only">{t('replies.button')}</span>
          </>
        ) : (
          t('replies.button')
        )}
      </button>
      {open ? (
        <div
          id={menuId}
          data-reply-picker
          className={`absolute left-0 z-30 w-72 rounded-lg border border-line bg-raised p-1.5 shadow-xl ${
            above ? 'bottom-full mb-2' : 'top-full mt-1'
          }`}
        >
          <p className="px-2.5 pb-1 pt-0.5 text-[0.6875rem] font-medium text-faint">
            {t('replies.title')}
          </p>
          {list.length === 0 ? (
            <p className="px-2.5 py-1.5 text-sm text-muted">{t('replies.none')}</p>
          ) : (
            <ul className="max-h-60 overflow-y-auto overscroll-contain">
              {list.map((reply) => (
                <li key={reply.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      onPick(reply.body);
                    }}
                    className="block w-full rounded-md px-2.5 py-1.5 text-left transition-colors hover:bg-surface focus-visible:bg-surface focus-visible:outline-none"
                  >
                    <span className="block text-sm text-content">{reply.title}</span>
                    <span className="block truncate text-xs text-faint">{reply.body}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <Link
            href={accountHref('saved-replies')}
            className="mt-1 block border-t border-line px-2.5 pt-1.5 text-xs text-accent-soft hover:underline"
          >
            {t('reply.manage')}
          </Link>
        </div>
      ) : null}
    </div>
  );
}
