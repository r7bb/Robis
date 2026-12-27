'use client';

import { CaretDownIcon } from '@phosphor-icons/react';
import type { Role } from '@robis/shared';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { ActionMenu, type MenuClose, type MenuPoint } from '../../components/action-menu.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { settingsTabs } from '../../lib/page-tabs.ts';
import type { MenuAction } from '../../lib/proxy-actions.ts';

/**
 * The workspace's name in the top bar, from a tablet's width up, and the
 * way to its settings: General, People, Automations and Trash, as the
 * role may open them (lib/page-tabs.ts). On a phone the name opens the
 * drawer instead, which ends with the same settings.
 */
export function WorkspaceMenu({
  workspaceId,
  name,
  role,
}: {
  workspaceId: string;
  name: string;
  role: Role | undefined;
}) {
  const router = useRouter();
  const { t } = useT();
  const button = useRef<HTMLButtonElement>(null);
  const [at, setAt] = useState<MenuPoint | null>(null);
  const actions: MenuAction[] = settingsTabs(role).map((tab) => ({
    label: tab.path === 'settings' ? t('settings.title') : t(tab.label),
    run: () => router.push(`/workspaces/${workspaceId}/${tab.path}`),
  }));

  const open = () => {
    const box = button.current?.getBoundingClientRect();
    if (box) setAt({ x: box.left, y: box.bottom + 4, align: 'start' });
  };
  const onClose = (how: MenuClose) => {
    setAt(null);
    if (how === 'dismissed') button.current?.focus();
  };

  return (
    <span className="hidden min-w-0 md:inline-flex">
      <button
        ref={button}
        type="button"
        aria-haspopup="menu"
        aria-expanded={at !== null}
        aria-label={t('top.workspaceMenu', { name })}
        title={name}
        disabled={actions.length === 0}
        onClick={() => (at ? setAt(null) : open())}
        className="-mx-1.5 inline-flex min-h-8 min-w-0 items-center gap-1 rounded-md px-1.5 font-medium text-content transition-colors hover:bg-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:hover:bg-transparent"
      >
        <span className="truncate">{name}</span>
        <CaretDownIcon size={12} weight="bold" aria-hidden="true" className="shrink-0 text-muted" />
      </button>
      <ActionMenu
        at={at}
        actions={actions}
        label={t('top.workspaceMenu', { name })}
        onClose={onClose}
        opener={button}
      />
    </span>
  );
}
