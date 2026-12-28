'use client';

import { CaretRightIcon } from '@phosphor-icons/react';
import {
  foldSidebarGroup,
  hideSidebarGroup,
  type Role,
  SIDEBAR_GROUPS,
  type SidebarGroup,
} from '@robis/shared';
import { usePathname } from 'next/navigation';
import { useId } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { isAt, linksFor, SIDEBAR_GROUP_NAMES, type SidebarLink } from '../../lib/sidebar-nav.ts';
import { RAIL_ROW, RailLink, rowTone } from './rail-link.tsx';
import { useSidebarAllowed } from './use-sidebar-allowed.ts';
import { useSidebarGroups } from './use-sidebar-groups.ts';

/**
 * One folding group: its name, which opens and folds it, then its links.
 * Folded, its heading is marked while you are on one of its pages, so
 * nothing is lost by folding. Nothing that waits for you is in a group:
 * the pages that count messages are the rail's main pages, always in
 * sight (sidebar-main.tsx). It unfolds rather than snaps, where motion is
 * welcome (globals.css has no part in it: grid rows from 0fr to 1fr).
 */
function Group({
  workspaceId,
  group,
  links,
  open,
  onToggle,
}: {
  workspaceId: string;
  group: SidebarGroup;
  links: readonly SidebarLink[];
  open: boolean;
  onToggle: () => void;
}) {
  const pathname = usePathname();
  const { t } = useT();
  const listId = useId();
  const inside = links.some((link) => isAt(pathname, `/workspaces/${workspaceId}/${link.path}`));
  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={listId}
        onClick={onToggle}
        className={`${RAIL_ROW} ${rowTone(!open && inside)}`}
      >
        <span className="flex min-w-0 flex-1 items-center gap-1.5">
          <CaretRightIcon
            size={11}
            weight="bold"
            aria-hidden="true"
            className={`shrink-0 text-faint transition-transform duration-[var(--micro)] ease-[var(--ease)] motion-reduce:transition-none ${open ? 'rotate-90' : ''}`}
          />
          <span className="truncate">{t(SIDEBAR_GROUP_NAMES[group])}</span>
        </span>
      </button>
      <div
        id={listId}
        // Folded, its links are out of reach as well as out of sight.
        inert={!open}
        className={`grid transition-[grid-template-rows,opacity] duration-[var(--micro)] ease-[var(--ease)] motion-reduce:transition-none ${open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`}
      >
        <ul className="min-h-0 space-y-px overflow-hidden pl-3">
          {links.map((link) => (
            <RailLink key={link.path} workspaceId={workspaceId} link={link} />
          ))}
        </ul>
      </div>
    </li>
  );
}

/** Plan and Know, each folding, less any the person hid. */
export function SidebarGroups({
  workspaceId,
  role,
}: {
  workspaceId: string;
  role: Role | undefined;
}) {
  const { state, change } = useSidebarGroups();
  const allowed = useSidebarAllowed(workspaceId, role);
  const shown = SIDEBAR_GROUPS.filter((group) => !state.hidden.includes(group));
  if (shown.length === 0) return null;
  return (
    <ul className="space-y-px">
      {shown.map((group) => {
        const open = state.open.includes(group);
        return (
          <Group
            key={group}
            workspaceId={workspaceId}
            group={group}
            links={linksFor(group, allowed)}
            open={open}
            onToggle={() => change(foldSidebarGroup(state, group, !open))}
          />
        );
      })}
    </ul>
  );
}

/**
 * A folded choice at the foot of the rail (Sidebar groups, Theme): small
 * words, but a full 24px to press (Lighthouse target size).
 */
export const FOOT_TOGGLE =
  'cursor-pointer rounded py-1 text-xs text-faint transition-colors hover:text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

/** At the foot of the rail: which groups show, a choice made now and then, so it is folded away. */
export function SidebarGroupChoice() {
  const { state, change } = useSidebarGroups();
  const { t } = useT();
  return (
    <details className="px-2">
      <summary className={FOOT_TOGGLE}>{t('sidebar.groups')}</summary>
      <fieldset className="mt-2 space-y-1">
        <legend className="sr-only">{t('sidebar.groupsShown')}</legend>
        {SIDEBAR_GROUPS.map((group) => (
          <label
            key={group}
            className="flex min-h-11 md:min-h-8 cursor-pointer items-center gap-2 text-xs text-muted hover:text-content"
          >
            <input
              type="checkbox"
              checked={!state.hidden.includes(group)}
              onChange={(event) =>
                change(hideSidebarGroup(state, group, !event.currentTarget.checked))
              }
              className="size-4 shrink-0 accent-accent"
            />
            {t(SIDEBAR_GROUP_NAMES[group])}
          </label>
        ))}
      </fieldset>
    </details>
  );
}
