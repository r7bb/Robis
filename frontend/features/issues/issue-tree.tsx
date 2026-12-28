'use client';

import { contracts, type IssueStatus, isClosed } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { type FormEvent, useMemo, useState } from 'react';
import { Avatar } from '../../components/ui/avatar.tsx';
import { StatusBadge } from '../../components/ui/badges.tsx';
import { DueChip } from '../../components/ui/due-chip.tsx';
import { call } from '../../lib/api.ts';
import { lateCount, localToday } from '../../lib/due-date.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { usePeople } from '../../lib/use-people.ts';
import { SOLID_DISABLED } from '../board/board-classes.ts';
import { SubIssuesFromList } from './sub-issues-from-list.tsx';

/**
 * An issue's place in its project's tree (C1): the issue it is part of,
 * chosen from the same project, and the sub-issues that are part of it.
 * The server refuses a parent that would make a loop; this only offers
 * the obvious choices.
 */

type Relative = { id: string; key: string; title: string; status: IssueStatus };
/** A sub-issue also says, where known, when it is due and who has it. */
type SubIssue = Relative & { dueOn?: string | null; assigneeId?: string | null };

const FIELD_CLASS =
  'w-full rounded-md border border-line bg-surface px-2 py-1.5 text-sm text-content outline-none transition focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-60';

/** How many of the project's issues the parent list offers. */
const PARENT_CHOICES = 100;

export function ParentPicker({
  workspaceId,
  projectId,
  issueId,
  parent,
  subIssues,
  canEdit,
  onChange,
}: {
  workspaceId: string;
  projectId: string;
  issueId: string;
  parent: Relative | null;
  subIssues: readonly Relative[];
  canEdit: boolean;
  onChange: (parentId: string | null) => void;
}) {
  const { t } = useT();
  const candidates = useQuery({
    queryKey: ['issues', workspaceId, projectId, 'parents'],
    queryFn: () =>
      call(contracts['issues.list'], {
        params: { workspaceId, projectId },
        query: { limit: PARENT_CHOICES },
      }),
    enabled: canEdit,
  });
  // Itself and its own sub-issues are never a parent; deeper loops the
  // server refuses with a reason.
  const ruledOut = new Set([issueId, ...subIssues.map((c) => c.id)]);
  const listed = (candidates.data?.issues ?? []).filter((i) => !ruledOut.has(i.id));
  // The current parent is always a choice, even past the first page, so the
  // field never claims there is none.
  const options = parent && !listed.some((i) => i.id === parent.id) ? [parent, ...listed] : listed;

  return (
    <select
      value={parent?.id ?? ''}
      disabled={!canEdit}
      onChange={(event) => onChange(event.target.value || null)}
      aria-label={t('issue.prop.partOf')}
      // Cut short where the list is narrow, the choice is whole on a hover.
      title={parent ? `${parent.key} · ${parent.title}` : t('issue.notPartOf')}
      className={FIELD_CLASS}
    >
      <option value="">{t('issue.notPartOf')}</option>
      {options.map((option) => (
        <option key={option.id} value={option.id}>
          {option.key} · {option.title}
        </option>
      ))}
    </select>
  );
}

export function SubIssues({
  workspaceId,
  projectId,
  issueId,
  parent,
  items,
  canEdit,
  description = null,
  canMakeFromList = false,
}: {
  workspaceId: string;
  projectId: string;
  issueId: string;
  parent: Relative | null;
  items: readonly SubIssue[];
  canEdit: boolean;
  /** The issue's description, whose list can be made sub-issues. */
  description?: string | null;
  /** Whether this person may file issues, which making them from its list takes. */
  canMakeFromList?: boolean;
}) {
  const queryClient = useQueryClient();
  const { t, plural } = useT();
  const { list: people } = usePeople(workspaceId);
  const [title, setTitle] = useState('');
  const add = useMutation({
    mutationFn: () =>
      call(contracts['issues.create'], {
        params: { workspaceId, projectId },
        body: { title: title.trim(), parentId: issueId },
      }),
    onSuccess: () => {
      setTitle('');
      queryClient.invalidateQueries({ queryKey: ['issue', workspaceId, issueId] });
    },
  });

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (title.trim()) add.mutate();
  }

  // One list per set of sub-issues, so the list below parses only on a change.
  const titles = useMemo(() => items.map((item) => item.title), [items]);

  if (!canEdit && items.length === 0 && !parent) return null;
  const done = items.filter((i) => isClosed(i.status)).length;
  const late = lateCount(items, localToday());
  const byId = new Map(people.map((member) => [member.userId, member]));

  return (
    <section className="mt-8" aria-labelledby="sub-issues-heading">
      <h2 id="sub-issues-heading" className="text-sm font-semibold text-content">
        {t('issue.subIssues')}
        {items.length > 0 && (
          <span className="ml-2 font-normal tabular-nums text-faint">
            {plural('issue.subDone', items.length, { done, total: items.length })}
          </span>
        )}
        {late > 0 && (
          <span className="ml-2 font-normal tabular-nums text-rose-300">
            {t('issue.late', { count: late })}
          </span>
        )}
      </h2>
      {parent && (
        <p className="mt-2 text-sm text-muted">
          {t('issue.prop.partOf')}{' '}
          <Link
            href={`/workspaces/${workspaceId}/issues/${parent.id}`}
            className="text-content hover:underline"
          >
            <span className="font-mono text-xs text-faint">{parent.key}</span> {parent.title}
          </Link>
        </p>
      )}
      {items.length > 0 && (
        <ul className="mt-2 divide-y divide-line rounded-lg border border-line bg-raised">
          {items.map((item) => {
            const owner = item.assigneeId ? byId.get(item.assigneeId) : undefined;
            return (
              <li key={item.id}>
                <Link
                  href={`/workspaces/${workspaceId}/issues/${item.id}`}
                  className="flex items-center gap-3 px-3 py-2 text-sm transition-colors hover:bg-surface"
                >
                  <span className="shrink-0 font-mono text-[0.625rem] text-faint">{item.key}</span>
                  <span className="min-w-0 flex-1 truncate text-content">{item.title}</span>
                  {item.dueOn ? (
                    <span className="hidden shrink-0 sm:inline-flex">
                      <DueChip dueOn={item.dueOn} finished={isClosed(item.status)} />
                    </span>
                  ) : null}
                  {owner ? (
                    <span title={owner.name} className="shrink-0">
                      <Avatar
                        name={owner.name}
                        seed={owner.userId}
                        avatar={owner.avatar}
                        size="sm"
                      />
                      <span className="sr-only">{owner.name}</span>
                    </span>
                  ) : null}
                  <StatusBadge status={item.status} />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {canEdit && (
        <form onSubmit={onSubmit} className="mt-2 flex gap-2">
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            name="sub-issue-title"
            autoComplete="off"
            maxLength={200}
            placeholder={t('issue.addSub')}
            aria-label={t('issue.newSubLabel')}
            className={`${FIELD_CLASS} min-w-0 flex-1`}
          />
          <button
            type="submit"
            disabled={add.isPending || !title.trim()}
            className={`rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-accent-contrast hover:bg-accent-hover ${SOLID_DISABLED}`}
          >
            {add.isPending ? t('issue.adding') : t('issue.add')}
          </button>
        </form>
      )}
      {add.error && (
        <p role="alert" className="mt-2 text-sm text-danger-soft">
          {(add.error as Error).message}
        </p>
      )}
      {canMakeFromList && (
        <SubIssuesFromList
          workspaceId={workspaceId}
          issueId={issueId}
          description={description}
          existingTitles={titles}
        />
      )}
    </section>
  );
}
