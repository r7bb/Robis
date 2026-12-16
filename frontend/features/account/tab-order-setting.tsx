'use client';

import { ArrowDownIcon, ArrowUpIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { APP_TABS, type AppTab, TAB_NAMES } from '../../lib/app-tabs.ts';
import { isUsualOrder, moveTab, saveTabOrder, useTabOrder } from '../../lib/tab-order.ts';

const MOVE =
  'grid size-9 place-items-center rounded-md text-muted transition-colors hover:bg-surface hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-30 disabled:hover:bg-transparent';

/**
 * The order of the phone's five tabs, kept on this device: the bar along
 * the foot of the screen, and the order a finger swipes between screens.
 */
export function TabOrderSetting() {
  const order = useTabOrder();
  const [said, setSaid] = useState('');

  const move = (tab: AppTab, way: 'earlier' | 'later') => {
    const next = moveTab(order, tab, way);
    saveTabOrder(next);
    setSaid(`${TAB_NAMES[tab]} is now ${ordinal(next.indexOf(tab))}.`);
  };

  return (
    <div>
      <p className="text-sm text-muted">
        The order of the tabs along the foot of the screen on a phone, and of the screens a swipe
        moves between. Kept on this device.
      </p>
      <ol className="mt-3 divide-y divide-line rounded-lg border border-line">
        {order.map((tab, at) => (
          <li key={tab} className="flex items-center gap-2 py-1 pl-3 pr-1">
            <span className="w-5 font-mono text-xs tabular-nums text-faint">{at + 1}</span>
            <span className="flex-1 text-sm text-content">{TAB_NAMES[tab]}</span>
            <button
              type="button"
              onClick={() => move(tab, 'earlier')}
              disabled={at === 0}
              aria-label={`Move ${TAB_NAMES[tab]} earlier`}
              className={MOVE}
            >
              <ArrowUpIcon aria-hidden="true" className="size-4" />
            </button>
            <button
              type="button"
              onClick={() => move(tab, 'later')}
              disabled={at === order.length - 1}
              aria-label={`Move ${TAB_NAMES[tab]} later`}
              className={MOVE}
            >
              <ArrowDownIcon aria-hidden="true" className="size-4" />
            </button>
          </li>
        ))}
      </ol>
      <div className="mt-3 flex items-center gap-3">
        <button
          type="button"
          onClick={() => {
            saveTabOrder(APP_TABS);
            setSaid('The tabs are back in their usual order.');
          }}
          disabled={isUsualOrder(order)}
          className="rounded-md border border-line px-3 py-1.5 text-sm text-content hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-40"
        >
          Usual order
        </button>
        <p aria-live="polite" className="text-sm text-muted">
          {said}
        </p>
      </div>
    </div>
  );
}

const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth'];

function ordinal(at: number): string {
  return ORDINALS[at] ?? `number ${at + 1}`;
}
