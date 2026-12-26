'use client';

import { contracts, type ResponseOf, TRASH_KEEP_DAYS } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { DeleteButton } from '../../components/delete-button.tsx';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { ApiError, call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { issueHref } from '../../lib/links.ts';
import { ago, formatExact } from '../../lib/time.ts';

type Item = ResponseOf<(typeof contracts)['trash.list']>['items'][number];

/** Why one cannot come back, in the reader's words, by the API's code. */
const REFUSALS: Readonly<Record<string, MessageKey>> = {
  board_gone: 'trash.boardGone',
  board_archived: 'trash.boardArchived',
  issue_taken: 'trash.issueTaken',
};

/** Why bringing one back failed, said plainly. */
function refusal(error: unknown): MessageKey {
  const code = error instanceof ApiError ? error.code : '';
  return REFUSALS[code] ?? 'trash.restoreFailed';
}

/**
 * The Trash: deleted issues, newest first, each kept for 30 days. Bring
 * one back to its board, delete one for good, or empty the lot. Only for
 * whoever may delete issues; the page says so to anyone else.
 */
export function TrashView({
  workspaceId,
  allowed,
  mayPurge,
}: {
  workspaceId: string;
  allowed: boolean;
  /** Whether this person may delete for good: an admin’s, not a member’s. */
  mayPurge: boolean;
}) {
  const { t, plural } = useT();
  const queryClient = useQueryClient();
  const [back, setBack] = useState<{ id: string; key: string } | null>(null);
  const trash = useQuery({
    queryKey: ['trash', workspaceId],
    queryFn: () => call(contracts['trash.list'], { params: { workspaceId } }),
    enabled: allowed,
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['trash', workspaceId] });
  const empty = useMutation({
    mutationFn: () => call(contracts['trash.empty'], { params: { workspaceId } }),
    onSuccess: () => {
      setBack(null);
      void refresh();
    },
  });

  if (!allowed) return <p className="text-sm text-muted">{t('trash.notAllowed')}</p>;
  if (trash.isError) return <InlineError>{t('trash.listFailed')}</InlineError>;
  if (trash.isPending) return <LoadingRows />;

  const { items, total } = trash.data;
  return (
    <div className="space-y-4">
      <p aria-live="polite" className="min-h-5 text-sm text-content">
        {back ? (
          <>
            {t('trash.backOnBoard', { key: back.key })}{' '}
            <Link
              href={issueHref(workspaceId, back.id)}
              className="rounded font-medium text-accent-soft hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
            >
              {t('trash.openIt')}
            </Link>
          </>
        ) : null}
      </p>
      {items.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line px-4 py-8 text-center text-sm text-muted">
          {t('trash.empty', { days: TRASH_KEEP_DAYS })}
        </p>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs tabular-nums text-faint">
              {total > items.length
                ? t('trash.showingSome', { shown: items.length, total })
                : plural('trash.count', total)}
            </p>
            {mayPurge ? (
              <DeleteButton
                kind="selection"
                name={plural('trash.everything', total)}
                cascade={t('trash.emptyCascade')}
                buttonText={t('trash.emptyAll')}
                onConfirm={() => empty.mutateAsync().then(() => undefined)}
              />
            ) : null}
          </div>
          <ul className="space-y-2.5">
            {items.map((item) => (
              <li key={item.issueId} data-trash-row={item.issueId}>
                <TrashRow
                  workspaceId={workspaceId}
                  item={item}
                  mayPurge={mayPurge}
                  onBack={(issue) => {
                    setBack(issue);
                    void refresh();
                  }}
                  onGone={() => void refresh()}
                />
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function TrashRow({
  workspaceId,
  item,
  mayPurge,
  onBack,
  onGone,
}: {
  workspaceId: string;
  item: Item;
  mayPurge: boolean;
  onBack: (issue: { id: string; key: string }) => void;
  onGone: () => void;
}) {
  const { t, plural } = useT();
  const params = { workspaceId, issueId: item.issueId };
  const restore = useMutation({
    mutationFn: () => call(contracts['trash.restore'], { params }),
    onSuccess: ({ issue }) => onBack({ id: issue.id, key: issue.key }),
  });
  const purge = useMutation({
    mutationFn: () => call(contracts['trash.purge'], { params }),
    onSuccess: onGone,
  });
  // Said before it is tried, rather than refused after.
  const stuck: MessageKey | null =
    item.projectId === null ? 'trash.boardGone' : item.boardArchived ? 'trash.boardArchived' : null;
  const deletedBy = item.deletedBy?.name ?? t('trash.someone');

  return (
    <div className="rounded-xl border border-line/70 bg-raised px-4 py-3 shadow-card sm:px-5">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="flex min-w-0 items-baseline gap-2 text-sm">
            <span className="shrink-0 font-mono text-xs tabular-nums text-faint">{item.key}</span>
            <span className="min-w-0 truncate font-medium text-content">{item.title}</span>
          </p>
          <p className="mt-0.5 text-xs text-faint">
            {item.boardName ?? t('trash.noBoard')}
            {' · '}
            <time dateTime={String(item.deletedAt)} title={formatExact(item.deletedAt)}>
              {t('trash.deletedBy', { name: deletedBy, when: ago(item.deletedAt) })}
            </time>
            {' · '}
            <span className="tabular-nums">
              {item.daysLeft === 0 ? t('trash.goesToday') : plural('trash.daysLeft', item.daysLeft)}
            </span>
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Button
            size="sm"
            disabled={stuck !== null || restore.isPending}
            aria-describedby={stuck ? `trash-stuck-${item.issueId}` : undefined}
            onClick={() => restore.mutate()}
          >
            {restore.isPending ? t('trash.restoring') : t('trash.restore')}
          </Button>
          {mayPurge ? (
            <DeleteButton
              kind="issue"
              name={`${item.key} · ${item.title}`}
              cascade={t('trash.purgeCascade')}
              menuLabel={t('trash.purge')}
              onConfirm={() => purge.mutateAsync()}
            />
          ) : null}
        </div>
      </div>
      {stuck ? (
        <p id={`trash-stuck-${item.issueId}`} className="mt-2 text-xs text-muted">
          {t(stuck)}
        </p>
      ) : null}
      {restore.isError ? (
        <div className="mt-2">
          <InlineError>{t(refusal(restore.error))}</InlineError>
        </div>
      ) : null}
    </div>
  );
}

function LoadingRows() {
  return (
    <div className="space-y-2.5" aria-busy="true">
      {[0, 1, 2].map((row) => (
        <div
          key={row}
          className="h-16 animate-pulse rounded-xl bg-surface motion-reduce:animate-none"
        />
      ))}
    </div>
  );
}
