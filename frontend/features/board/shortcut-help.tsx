'use client';

import type { Role } from '@robis/shared';
import { useId } from 'react';
import { Kbd, useModKey } from '../../components/ui/kbd.tsx';
import { type BoardKeyId, shortcutsFor } from '../../lib/board-keys.ts';
import { GO_TO, type GoTo } from '../../lib/go-to-keys.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { useModalDialog } from '../../lib/use-modal-dialog.ts';

/** What each key does, in the reader's language; the table keeps the English. */
const DOES: Record<BoardKeyId, MessageKey> = {
  compose: 'keys.does.compose',
  next: 'keys.does.next',
  previous: 'keys.does.previous',
  left: 'keys.does.left',
  right: 'keys.does.right',
  open: 'keys.does.open',
  menu: 'keys.does.menu',
  status: 'keys.does.status',
  lift: 'keys.does.lift',
  select: 'keys.does.select',
  'assign-me': 'keys.does.assignMe',
  priority: 'keys.does.priority',
  delete: 'keys.does.delete',
  filter: 'keys.does.filter',
  views: 'keys.does.views',
  palette: 'keys.does.palette',
  help: 'keys.does.help',
  escape: 'keys.does.escape',
};

/** Keycaps whose names a keyboard in another language prints differently. */
const CAPS: Readonly<Record<string, MessageKey>> = {
  Enter: 'keys.cap.Enter',
  Shift: 'keys.cap.Shift',
  Delete: 'keys.cap.Delete',
};

/** Each page as the sidebar names it; Home and your profile, which it does not list, by their own. */
const PAGES: Readonly<Record<string, MessageKey>> = {
  '': 'keys.home',
  feed: 'nav.feed',
  spaces: 'nav.spaces',
  meetings: 'nav.meetings',
  calendar: 'nav.calendar',
  activity: 'nav.activity',
  saved: 'nav.saved',
  insights: 'nav.insights',
  releases: 'nav.releases',
  automations: 'nav.automations',
  people: 'nav.people',
  direct: 'nav.direct',
  'people/@me': 'keys.profile',
};

/** A page's name in the reader's language, or as the table has it for one not listed here. */
function pageName(target: GoTo, t: (key: MessageKey) => string): string {
  const key = PAGES[target.path];
  return key ? t(key) : target.name;
}

/**
 * The board's shortcuts (C2), on the question mark key. Lists only what this
 * role may do, from the same table the keys are read from, so the help
 * cannot promise a key that does nothing.
 */
export function ShortcutHelp({ role, onClose }: { role: Role | undefined; onClose: () => void }) {
  const { leave, dialogProps } = useModalDialog(onClose);
  const titleId = useId();
  const mod = useModKey();
  const shortcuts = shortcutsFor(role);
  const { t } = useT();
  const cap = (key: string) => {
    const word = CAPS[key];
    return word ? t(word) : key;
  };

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

      <div className="grid gap-5 px-5 py-4 sm:grid-cols-2">
        {(['Cards', 'Board'] as const).map((section) => (
          <section key={section}>
            <h3 className="text-xs font-semibold text-faint">
              {t(section === 'Cards' ? 'keys.cards' : 'keys.board')}
            </h3>
            <dl className="mt-2 space-y-2">
              {shortcuts
                .filter((s) => s.section === section)
                .map((s) => (
                  <div key={s.id} className="flex items-start justify-between gap-3 text-sm">
                    <dt className="text-muted">{t(DOES[s.id])}</dt>
                    <dd className="flex shrink-0 gap-1">
                      {s.keys.map((k) => (
                        <Kbd key={k}>{cap(k)}</Kbd>
                      ))}
                    </dd>
                  </div>
                ))}
              {section === 'Board' && (
                <div className="flex items-start justify-between gap-3 text-sm">
                  <dt className="text-muted">{t('keys.palette')}</dt>
                  <dd className="flex shrink-0 gap-1">
                    <Kbd>{mod}</Kbd>
                    <Kbd>K</Kbd>
                  </dd>
                </div>
              )}
            </dl>
          </section>
        ))}
        <section className="sm:col-span-2">
          <h3 className="text-xs font-semibold text-faint">{t('keys.goTo')}</h3>
          <dl className="mt-2 grid gap-x-6 gap-y-2 sm:grid-cols-2">
            {GO_TO.map((target) => (
              <div key={target.key} className="flex items-start justify-between gap-3 text-sm">
                <dt className="text-muted">{pageName(target, t)}</dt>
                <dd className="flex shrink-0 items-center gap-1 text-[11px] text-faint">
                  <Kbd>G</Kbd>
                  {t('keys.then')}
                  <Kbd>{target.key.toUpperCase()}</Kbd>
                </dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
      <p className="border-t border-line px-5 py-2.5 text-[11px] text-faint">{t('keys.rest')}</p>
    </dialog>
  );
}
