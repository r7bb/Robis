'use client';

import { type KeyboardEvent, useCallback, useEffect, useRef, useState } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import {
  HOME_SECTIONS,
  type HomeSection,
  hashFor,
  sectionFromHash,
  stepSection,
} from './home-section.ts';

const NAMES: Record<HomeSection, MessageKey> = {
  today: 'home.section.today',
  workspaces: 'home.section.workspaces',
};

/** The id of a section's panel, for the tab that shows it. */
const panelId = (section: HomeSection) => `home-panel-${section}`;
const tabId = (section: HomeSection) => `home-tab-${section}`;

/**
 * Which section the home shows, kept in the address (`#workspaces`) so a
 * reload or a shared link opens the same one. Today until the browser says
 * otherwise, so the server's page and the first paint agree.
 */
export function useHomeSection(): [HomeSection, (next: HomeSection) => void] {
  const [section, setSection] = useState<HomeSection>('today');
  useEffect(() => {
    const read = () => setSection(sectionFromHash(window.location.hash));
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);
  const choose = useCallback((next: HomeSection) => {
    setSection(next);
    const { pathname, search } = window.location;
    window.history.replaceState(window.history.state, '', `${pathname}${search}${hashFor(next)}`);
  }, []);
  return [section, choose];
}

/** Today and Workspaces, as tabs: click, or the arrow keys once one has focus. */
export function HomeSections({
  section,
  onChange,
  workspaces,
}: {
  section: HomeSection;
  onChange: (next: HomeSection) => void;
  /** How many workspaces, shown on their tab once known. */
  workspaces: number | null;
}) {
  const tabs = useRef<Partial<Record<HomeSection, HTMLButtonElement | null>>>({});
  function onKeyDown(event: KeyboardEvent) {
    const next = stepSection(section, event.key);
    if (!next) return;
    event.preventDefault();
    onChange(next);
    tabs.current[next]?.focus();
  }
  const { t } = useT();
  return (
    <div
      role="tablist"
      aria-label={t('home.sections')}
      onKeyDown={onKeyDown}
      className="inline-flex rounded-full border border-line bg-surface/60 p-1"
    >
      {HOME_SECTIONS.map((name) => {
        const on = name === section;
        return (
          <button
            key={name}
            ref={(element) => {
              tabs.current[name] = element;
            }}
            id={tabId(name)}
            type="button"
            role="tab"
            aria-selected={on}
            aria-controls={panelId(name)}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(name)}
            className={`rounded-full px-4 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${
              on ? 'bg-raised text-content shadow-sm' : 'text-muted hover:text-content'
            }`}
          >
            {t(NAMES[name])}
            {name === 'workspaces' && workspaces !== null ? (
              <span className="ml-1.5 tabular-nums text-faint">{workspaces}</span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

/** A section's panel, named by its tab; only the chosen one is shown. */
export function HomePanel({
  section,
  shown,
  className,
  children,
}: {
  section: HomeSection;
  shown: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      role="tabpanel"
      id={panelId(section)}
      aria-labelledby={tabId(section)}
      hidden={!shown}
      className={className}
    >
      {children}
    </div>
  );
}
