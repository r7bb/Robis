'use client';

import { ArrowDownIcon, ArrowUpIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { APP_TABS, type AppTab, TAB_NAMES } from '../../lib/app-tabs.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { isUsualOrder, moveTab, saveTabOrder, useTabOrder } from '../../lib/tab-order.ts';

const MOVE =
  'grid size-9 place-items-center rounded-md text-muted transition-colors hover:bg-surface hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-30 disabled:hover:bg-transparent';

/** Where a tab now sits, said in words: first to fifth, one for each tab. */
const PLACES: readonly MessageKey[] = [
  'tabOrder.place.1',
  'tabOrder.place.2',
  'tabOrder.place.3',
  'tabOrder.place.4',
  'tabOrder.place.5',
];

/**
 * The order of the phone's five tabs, kept on this device: the bar along
 * the foot of the screen, and the order a finger swipes between screens.
 * Named in the reader's language, as the bar itself is.
 */
export function TabOrderSetting() {
  const order = useTabOrder();
  const { t } = useT();
  const [said, setSaid] = useState('');

  const move = (tab: AppTab, way: 'earlier' | 'later') => {
    const next = moveTab(order, tab, way);
    saveTabOrder(next);
    const place = PLACES[next.indexOf(tab)];
    if (place) setSaid(t('tabOrder.moved', { tab: t(TAB_NAMES[tab]), place: t(place) }));
  };

  return (
    <div>
      <p className="text-sm text-muted">{t('tabOrder.lead')}</p>
      <ol className="mt-3 divide-y divide-line rounded-lg border border-line">
        {order.map((tab, at) => {
          const name = t(TAB_NAMES[tab]);
          return (
            <li key={tab} className="flex items-center gap-2 py-1 pl-3 pr-1">
              <span className="w-5 font-mono text-xs tabular-nums text-faint">{at + 1}</span>
              <span className="flex-1 text-sm text-content">{name}</span>
              <button
                type="button"
                onClick={() => move(tab, 'earlier')}
                disabled={at === 0}
                aria-label={t('tabOrder.earlier', { tab: name })}
                className={MOVE}
              >
                <ArrowUpIcon aria-hidden="true" className="size-4" />
              </button>
              <button
                type="button"
                onClick={() => move(tab, 'later')}
                disabled={at === order.length - 1}
                aria-label={t('tabOrder.later', { tab: name })}
                className={MOVE}
              >
                <ArrowDownIcon aria-hidden="true" className="size-4" />
              </button>
            </li>
          );
        })}
      </ol>
      <div className="mt-3 flex items-center gap-3">
        <button
          type="button"
          onClick={() => {
            saveTabOrder(APP_TABS);
            setSaid(t('tabOrder.reset'));
          }}
          disabled={isUsualOrder(order)}
          className="rounded-md border border-line px-3 py-1.5 text-sm text-content hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-40"
        >
          {t('tabOrder.usual')}
        </button>
        <p aria-live="polite" className="text-sm text-muted">
          {said}
        </p>
      </div>
    </div>
  );
}
