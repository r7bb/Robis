'use client';

import { TreeStructureIcon } from '@phosphor-icons/react';
import { contracts, isClosed, type ResponseOf } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { type FormEvent, useRef, useState } from 'react';
import { call } from '../../lib/api.ts';
import { dateFormat } from '../../lib/i18n/format.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { graphHref, issueHref } from '../../lib/links.ts';
import { BLOCK_WAYS, type BlockWay, blockHint, blockLink } from './block-link.ts';
import { dueAfterThis } from './due-risk.ts';
import { useOnIssueKey } from './use-issue-keys.ts';

type Blocks = ResponseOf<(typeof contracts)['issues.blocks']>;
type Related = Blocks['blockedBy'][number];

/** "Fri 9 Jan", read at midday so no time zone moves the day; made when asked, so it follows the language. */
const dayName = (day: string) =>
  dateFormat({ weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(`${day}T12:00`));

/**
 * Blocked by, on an issue: what it waits on and what waits on it, either
 * added by key (like REL-12) from this side. A blocker done or canceled is
 * struck through: it no longer holds anything up. A loop, or the issue
 * itself, is refused with the reason.
 */
export function BlockedBy({
  workspaceId,
  issueId,
  projectId,
  canEdit,
  dueOn = null,
  ownKey,
}: {
  workspaceId: string;
  issueId: string;
  /** Its board, whose graph Show in graph opens on it. */
  projectId?: string;
  canEdit: boolean;
  /** This issue's own due day, to point out a blocker due after it. */
  dueOn?: string | null;
  /** This issue's key, so the box's hint names a key from the same board. */
  ownKey?: string;
}) {
  const queryClient = useQueryClient();
  const { t, locale } = useT();
  const key = ['issue-blocks', workspaceId, issueId];
  const blocks = useQuery({
    queryKey: key,
    queryFn: () => call(contracts['issues.blocks'], { params: { workspaceId, issueId } }),
  });
  const [typed, setTyped] = useState('');
  const [way, setWay] = useState<BlockWay>('waits');
  const field = useRef<HTMLInputElement>(null);
  // B, from anywhere on the issue: straight to the box, scrolled into view.
  useOnIssueKey('blocked-by', () => {
    if (!canEdit) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    field.current?.focus({ preventScroll: true });
    field.current?.scrollIntoView({ block: 'center', behavior: still ? 'auto' : 'smooth' });
  });
  // Both ends of a link change, and so do the board's blocked marks.
  const settle = () => {
    void queryClient.invalidateQueries({ queryKey: ['issue-blocks', workspaceId] });
    void queryClient.invalidateQueries({ queryKey: ['project-blocked', workspaceId] });
    void queryClient.invalidateQueries({ queryKey: ['project-graph', workspaceId] });
  };
  const add = useMutation({
    mutationFn: async (issueKey: string) => {
      const found = await call(contracts['issues.byKey'], {
        params: { workspaceId, key: issueKey },
      }).catch(() => {
        throw new Error(t('issue.noIssueKey', { key: issueKey.toUpperCase() }));
      });
      const { blockedId, blockerId } = blockLink(way, issueId, found.issue.id);
      return call(contracts['issues.addBlocker'], {
        params: { workspaceId, issueId: blockedId },
        body: { blockerId },
      });
    },
    onSuccess: () => {
      setTyped('');
      settle();
    },
  });
  const remove = useMutation({
    mutationFn: (link: { blockedId: string; blockerId: string }) =>
      call(contracts['issues.removeBlocker'], {
        params: { workspaceId, issueId: link.blockedId, blockerId: link.blockerId },
      }),
    onSuccess: settle,
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (typed.trim()) add.mutate(typed.trim());
  }

  const waitingOn = blocks.data?.blockedBy ?? [];
  const holdingUp = blocks.data?.blocking ?? [];
  const atRoot = blocks.data?.atRoot ?? [];
  const chosen = BLOCK_WAYS.find((option) => option.way === way) ?? BLOCK_WAYS[0];
  return (
    <div className="space-y-1.5">
      {waitingOn.length > 0 ? (
        <ul className="space-y-1">
          {waitingOn.map((issue) => (
            <RelatedRow
              key={issue.id}
              workspaceId={workspaceId}
              issue={issue}
              ownDueOn={dueOn}
              removeLabel={t('issue.noLongerWaitsOn', { key: issue.key })}
              onRemove={
                canEdit ? () => remove.mutate(blockLink('waits', issueId, issue.id)) : undefined
              }
            />
          ))}
        </ul>
      ) : (
        <p className="text-xs text-faint">{t('issue.notWaiting')}</p>
      )}
      {atRoot.length > 0 ? (
        <div className="space-y-1">
          <p className="text-xs text-faint">{t('issue.furtherBack')}</p>
          <ul className="space-y-1">
            {atRoot.map((issue) => (
              <RelatedRow key={issue.id} workspaceId={workspaceId} issue={issue} ownDueOn={dueOn} />
            ))}
          </ul>
        </div>
      ) : null}
      {holdingUp.length > 0 ? (
        <div className="space-y-1">
          <p className="text-xs text-faint">{t('issue.holdingUp')}</p>
          <ul className="space-y-1">
            {holdingUp.map((issue) => (
              <RelatedRow
                key={issue.id}
                workspaceId={workspaceId}
                issue={issue}
                removeLabel={t('issue.noLongerHoldsUp', { key: issue.key })}
                onRemove={
                  canEdit ? () => remove.mutate(blockLink('holds', issueId, issue.id)) : undefined
                }
              />
            ))}
          </ul>
        </div>
      ) : null}
      {canEdit ? (
        <form onSubmit={submit} className="flex gap-1.5">
          <select
            value={way}
            onChange={(event) => setWay(event.target.value as BlockWay)}
            aria-label={t('issue.whichWay')}
            className="shrink-0 rounded-md border border-line bg-surface px-1.5 py-1 text-xs text-muted outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60"
          >
            {BLOCK_WAYS.map((option) => (
              <option key={option.way} value={option.way}>
                {t(option.label)}
              </option>
            ))}
          </select>
          <input
            ref={field}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            placeholder={blockHint(chosen.way, ownKey, locale)}
            aria-label={t(chosen.field)}
            maxLength={24}
            autoComplete="off"
            // A key like WR-12: capitals on a phone's keyboard, and nothing to correct.
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            className="min-w-0 flex-1 rounded-md border border-line bg-surface px-2 py-1 text-xs text-content outline-none placeholder:text-faint focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60"
          />
          <button
            type="submit"
            disabled={!typed.trim() || add.isPending}
            className="rounded-md px-2 py-1 text-xs text-muted hover:bg-surface hover:text-content disabled:opacity-50"
          >
            {t('issue.add')}
          </button>
        </form>
      ) : null}
      {add.isError ? (
        <p role="alert" className="text-xs text-danger-soft">
          {(add.error as Error).message}
        </p>
      ) : null}
      {projectId && (waitingOn.length > 0 || holdingUp.length > 0) ? (
        <Link
          href={graphHref(workspaceId, projectId, issueId)}
          className="inline-flex min-h-11 items-center gap-1.5 rounded text-xs text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft sm:min-h-7"
        >
          <TreeStructureIcon size={14} aria-hidden="true" />
          {t('graph.showIn')}
        </Link>
      ) : null}
    </div>
  );
}

function RelatedRow({
  workspaceId,
  issue,
  ownDueOn,
  removeLabel,
  onRemove,
}: {
  workspaceId: string;
  issue: Related;
  /** The waiting issue's due day: a blocker due after it is marked. */
  ownDueOn?: string | null;
  removeLabel?: string;
  onRemove?: () => void;
}) {
  const { t } = useT();
  const finished = isClosed(issue.status);
  const late = dueAfterThis(issue, ownDueOn) && issue.dueOn && ownDueOn;
  return (
    <li className="flex items-baseline gap-2 text-sm">
      <Link
        href={issueHref(workspaceId, issue.id)}
        className={`min-w-0 flex-1 truncate hover:underline ${finished ? 'text-faint line-through' : 'text-content'}`}
      >
        <span className="mr-1.5 font-mono text-xs text-faint">{issue.key}</span>
        {issue.title}
      </Link>
      {late ? (
        <span
          title={t('issue.dueLaterTitle', {
            day: dayName(issue.dueOn ?? ''),
            own: dayName(ownDueOn ?? ''),
          })}
          className="shrink-0 rounded-full bg-amber-400/10 px-1.5 py-0.5 text-[0.625rem] font-medium text-amber-200"
        >
          {t('issue.dueLater')}
          <span className="sr-only">
            {t('issue.dueLaterSaid', { day: dayName(issue.dueOn ?? '') })}
          </span>
        </span>
      ) : null}
      {onRemove ? (
        <button
          type="button"
          onClick={onRemove}
          aria-label={removeLabel}
          className="shrink-0 rounded px-1 text-xs text-faint hover:text-danger-soft"
        >
          {t('issue.remove')}
        </button>
      ) : null}
    </li>
  );
}
