'use client';

import type { Role } from '@robis/shared';
import Link from 'next/link';
import { useParams, usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import {
  type PageTab,
  pageTabHref,
  scrollToShowTab,
  settingsTabs,
  tabFor,
} from '../../lib/page-tabs.ts';

/**
 * Pages side by side under one heading, as tabs (lib/page-tabs.ts): links,
 * each its own address, so the back button and a bookmark work as ever.
 * The one showing is marked by its words and a rule under it in the text
 * colour, not the accent, which is kept for what asks for action. On a
 * phone each is a finger's height and the row scrolls sideways within
 * itself rather than widen the page.
 */
export function PageTabs({
  tabs,
  label,
  root,
}: {
  tabs: readonly PageTab[];
  label: string;
  /** Where the tabs' paths start; the workspace's own address unless given (Account's are under /account). */
  root?: string;
}) {
  const { workspaceId } = useParams<{ workspaceId?: string }>();
  const pathname = usePathname();
  const { t } = useT();
  const base = root ?? `/workspaces/${workspaceId}`;
  const current = tabFor(tabs, pathname, base);
  const row = useRef<HTMLElement>(null);
  // On a phone the row may be wider than the screen: bring the tab showing
  // into view, at once and sideways only, so the page itself never moves.
  useEffect(() => {
    const nav = row.current;
    const link = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!current || !nav || !link) return;
    const to = scrollToShowTab(
      { scrollLeft: nav.scrollLeft, width: nav.clientWidth },
      { left: link.offsetLeft, width: link.offsetWidth },
    );
    if (to !== null) nav.scrollLeft = to;
  }, [current]);
  if (tabs.length < 2) return null;
  return (
    <nav
      ref={row}
      aria-label={label}
      className="relative -mx-4 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden"
    >
      <ul className="flex min-w-max gap-1 border-b border-line">
        {tabs.map((tab) => {
          const here = tab === current;
          return (
            <li key={tab.path}>
              <Link
                href={pageTabHref(base, tab)}
                aria-current={here ? 'page' : undefined}
                className={`-mb-px inline-flex min-h-11 items-center border-b-2 px-3 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-soft sm:min-h-9 ${
                  here
                    ? 'border-content font-medium text-content'
                    : 'border-transparent text-muted hover:text-content'
                }`}
              >
                {t(tab.label)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** The workspace's settings as tabs: General, People, Automations and Trash, as the role may see them. */
export function SettingsTabs({ role }: { role: Role | undefined }) {
  const { t } = useT();
  return <PageTabs tabs={settingsTabs(role)} label={t('settings.title')} />;
}
