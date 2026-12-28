'use client';

import type { Role } from '@robis/shared';
import { useEffect, useId, useState } from 'react';
import { Kbd, useModKey } from '../../components/ui/kbd.tsx';
import { GO_TO, goToName } from '../../lib/go-to-keys.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { boardIsHere, busyElsewhere } from '../../lib/key-guard.ts';
import { type KeyLine, keyCap } from '../../lib/key-lines.ts';
import { useModalDialog } from '../../lib/use-modal-dialog.ts';
import { anywhereShortcuts, isHelpKey } from '../../lib/workspace-keys.ts';
import { pageShortcutsFor } from '../calendar/calendar-keys.ts';

/** What asks for the list from elsewhere: the palette. */
const ASKED = 'robis:shortcuts';

/** Ask for the list of shortcuts, as the palette does. */
export function openShortcuts() {
  window.dispatchEvent(new Event(ASKED));
}

/** A page's own keys, shown first under its own heading. */
type PageKeys = { title: string; shortcuts: readonly KeyLine[] };

function ShortcutSheet({
  role,
  pathname,
  onClose,
}: {
  role: Role | undefined;
  /** Where you are, for the page's own keys (pageShortcutsFor). */
  pathname: string;
  onClose: () => void;
}) {
  const { leave, dialogProps } = useModalDialog(onClose);
  const titleId = useId();
  const mod = useModKey();
  const { t, locale } = useT();
  const cap = (key: string) => (key === 'mod' ? mod : keyCap(key, locale));
  const page: PageKeys | undefined = pageShortcutsFor(pathname, locale);
  return (
    <dialog
      {...dialogProps}
      aria-labelledby={titleId}
      className="palette m-0 mx-auto mt-[10vh] max-h-[80vh] w-[min(34rem,calc(100%-2rem))] overflow-y-auto rounded-2xl border border-line bg-raised p-0 text-content shadow-2xl backdrop:bg-black/55 backdrop:backdrop-blur-[2px]"
    >
      <div className="flex items-center justify-between border-b border-line px-5 py-3">
        <h2 id={titleId} className="text-sm font-semibold">
          {t('keys.title')}
        </h2>
        <button
          type="button"
          onClick={leave}
          className="rounded px-1.5 py-0.5 text-xs text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
        >
          {t('keys.close')}
        </button>
      </div>
      <div className="grid gap-5 px-5 py-4">
        {page ? (
          <section>
            <h3 className="text-[0.6875rem] font-medium text-faint">{page.title}</h3>
            <dl className="mt-2 space-y-2">
              {page.shortcuts.map((shortcut) => (
                <div key={shortcut.does} className="flex items-start justify-between gap-3 text-sm">
                  <dt className="text-muted">{shortcut.does}</dt>
                  <dd className="flex shrink-0 gap-1">
                    {shortcut.keys.map((k) => (
                      <Kbd key={k}>{cap(k)}</Kbd>
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ) : null}
        <section>
          <h3 className="text-[0.6875rem] font-medium text-faint">{t('keys.anyPage')}</h3>
          <dl className="mt-2 space-y-2">
            {anywhereShortcuts(role, locale).map((shortcut) => (
              <div key={shortcut.does} className="flex items-start justify-between gap-3 text-sm">
                <dt className="text-muted">{shortcut.does}</dt>
                <dd className="flex shrink-0 gap-1">
                  {shortcut.keys.map((k) => (
                    <Kbd key={k}>{cap(k)}</Kbd>
                  ))}
                </dd>
              </div>
            ))}
          </dl>
        </section>
        <section>
          <h3 className="text-[0.6875rem] font-medium text-faint">{t('keys.goToShort')}</h3>
          <dl className="mt-2 grid gap-x-6 gap-y-2 sm:grid-cols-2">
            {GO_TO.map((target) => (
              <div key={target.key} className="flex items-start justify-between gap-3 text-sm">
                <dt className="text-muted">{goToName(target, locale)}</dt>
                <dd className="flex shrink-0 items-center gap-1 text-[0.6875rem] text-faint">
                  <Kbd>G</Kbd>
                  {t('keys.then')}
                  <Kbd>{target.key.toUpperCase()}</Kbd>
                </dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
      <p className="border-t border-line px-5 py-2.5 text-[0.6875rem] text-faint">
        {t('keys.boardHasMore')}
      </p>
    </dialog>
  );
}

/**
 * The keyboard shortcuts that work on any workspace page, on ? (or from
 * the palette). A board answers ? with its own fuller list instead.
 */
export function WorkspaceShortcuts({
  role,
  pathname,
}: {
  role: Role | undefined;
  pathname: string;
}) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const ask = () => setOpen(true);
    window.addEventListener(ASKED, ask);
    return () => window.removeEventListener(ASKED, ask);
  }, []);
  useEffect(() => {
    if (open) return;
    function onKey(event: KeyboardEvent) {
      if (!isHelpKey(event) || busyElsewhere(event)) return;
      // On a board, ? opens the board's own list, which has these too.
      if (boardIsHere()) return;
      event.preventDefault();
      setOpen(true);
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);
  return open ? (
    <ShortcutSheet role={role} pathname={pathname} onClose={() => setOpen(false)} />
  ) : null;
}
