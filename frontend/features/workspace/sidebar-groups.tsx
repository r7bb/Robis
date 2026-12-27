'use client';

import { CaretRightIcon } from '@phosphor-icons/react';
import {
  can,
  foldSidebarGroup,
  hideSidebarGroup,
  type Role,
  SIDEBAR_GROUPS,
  type SidebarGroup,
  UNREAD_SHOWN_MAX,
} from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useId } from 'react';
import { keyshortcutFor } from '../../lib/go-to-keys.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { isAt, linksFor, SIDEBAR_GROUP_NAMES, type SidebarLink } from '../../lib/sidebar-nav.ts';
import { workspaceQuery } from '../../lib/workspace-query.ts';
import { useCourse } from '../course/use-course.ts';
import { waitingCount } from '../direct/direct-model.ts';
import { useConversations } from '../direct/use-direct.ts';
import { useSidebarGroups } from './use-sidebar-groups.ts';

/** A row in the rail, as the sidebar draws its own (sidebar.tsx); a finger's height in the phone's drawer. */
const ROW =
  'flex h-11 md:h-8 w-full items-center justify-between gap-2 rounded-md px-2 text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';
const rowTone = (active: boolean) =>
  active
    ? 'bg-content/[0.06] font-medium text-content'
    : 'text-muted hover:bg-raised hover:text-content';

/** Direct messages waiting for you, where they are on; none where they are off. */
function useDirectWaiting(workspaceId: string) {
  const workspace = useQuery({ ...workspaceQuery(workspaceId) });
  const on = workspace.data?.workspace.directMessagesEnabled ?? false;
  const conversations = useConversations(workspaceId, on);
  return { on, waiting: on ? waitingCount(conversations.data?.conversations ?? []) : 0 };
}

function WaitingCount({ count }: { count: number }) {
  const { t } = useT();
  if (count <= 0) return null;
  return (
    <span className="shrink-0 rounded-full bg-accent px-1.5 text-[11px] font-medium tabular-nums text-accent-contrast">
      {Math.min(count, UNREAD_SHOWN_MAX)}
      <span className="sr-only"> {t('inbox.unread')}</span>
    </span>
  );
}

function GroupLink({
  workspaceId,
  link,
  waiting,
}: {
  workspaceId: string;
  link: SidebarLink;
  waiting: number;
}) {
  const pathname = usePathname();
  const { t } = useT();
  const href = `/workspaces/${workspaceId}/${link.path}`;
  const keys = keyshortcutFor(link.path);
  const count = link.path === 'direct' ? waiting : 0;
  return (
    <li>
      <Link
        href={href}
        aria-current={pathname === href ? 'page' : undefined}
        aria-keyshortcuts={keys}
        title={keys ? `G ${t('keys.then')} ${keys.slice(2).toUpperCase()}` : undefined}
        className={`${ROW} ${rowTone(isAt(pathname, href))}`}
      >
        <span className={`min-w-0 flex-1 truncate ${count > 0 ? 'font-medium text-content' : ''}`}>
          {t(link.label)}
        </span>
        <WaitingCount count={count} />
      </Link>
    </li>
  );
}

/**
 * One folding group: its name, which opens and folds it, then its links.
 * Folded, its heading is marked while you are on one of its pages, and
 * carries Talk's waiting messages, so nothing is lost by folding. It
 * unfolds rather than snaps, where motion is welcome (globals.css has no
 * part in it: grid rows from 0fr to 1fr).
 */
function Group({
  workspaceId,
  group,
  links,
  open,
  waiting,
  onToggle,
}: {
  workspaceId: string;
  group: SidebarGroup;
  links: readonly SidebarLink[];
  open: boolean;
  waiting: number;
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
        className={`${ROW} ${rowTone(!open && inside)}`}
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
        {open ? null : <WaitingCount count={waiting} />}
      </button>
      <div
        id={listId}
        // Folded, its links are out of reach as well as out of sight.
        inert={!open}
        className={`grid transition-[grid-template-rows,opacity] duration-[var(--micro)] ease-[var(--ease)] motion-reduce:transition-none ${open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`}
      >
        <ul className="min-h-0 space-y-px overflow-hidden pl-3">
          {links.map((link) => (
            <GroupLink key={link.path} workspaceId={workspaceId} link={link} waiting={waiting} />
          ))}
        </ul>
      </div>
    </li>
  );
}

/** Talk, Plan and Know, each folding, less any the person hid. */
export function SidebarGroups({
  workspaceId,
  role,
}: {
  workspaceId: string;
  role: Role | undefined;
}) {
  const { state, change } = useSidebarGroups();
  const direct = useDirectWaiting(workspaceId);
  const workspace = useQuery({ ...workspaceQuery(workspaceId) });
  const course = useCourse(
    workspaceId,
    role === 'GUEST' && workspace.data?.workspace.courseMode === true,
  );
  // Contribution records are the team's: a guest has none to open. Check
  // ins are too, and show only where an admin turned them on.
  const allowed = {
    contribution: role !== undefined && can(role, 'contribution:read_own'),
    direct: direct.on,
    checkins:
      role !== undefined &&
      can(role, 'checkin:answer') &&
      workspace.data?.workspace.checkinEveryWeeks != null,
    // The course's observer, a guest, has a page of their own (D5).
    observer: course.data?.me.observer === true,
  };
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
            waiting={group === 'talk' ? direct.waiting : 0}
            onToggle={() => change(foldSidebarGroup(state, group, !open))}
          />
        );
      })}
    </ul>
  );
}

/** At the foot of the rail: which groups show, a choice made now and then, so it is folded away. */
export function SidebarGroupChoice() {
  const { state, change } = useSidebarGroups();
  const { t } = useT();
  return (
    <details className="px-2">
      <summary className="cursor-pointer rounded text-xs text-faint transition-colors hover:text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft">
        {t('sidebar.groups')}
      </summary>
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
