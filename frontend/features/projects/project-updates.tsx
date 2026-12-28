'use client';

import { SealCheckIcon } from '@phosphor-icons/react';
import {
  contracts,
  PROJECT_UPDATE_MAX_LENGTH,
  type ProjectUpdateHealth,
  type ResponseOf,
} from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { LinkedText } from '../../components/linked-text.tsx';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { formatRelative } from '../../lib/time.ts';
import { TOOL_BUTTON } from '../board/board-classes.ts';
import { HealthPicker, UpdateHealth } from './update-health.tsx';
import { DraftReview, PrepareDraft, useWeeklyDraft } from './weekly-draft.tsx';

/**
 * A board's written updates: the latest in one quiet line above the board,
 * the rest and a way to write one when opened. With nothing written and no
 * weekly draft waiting there is no line at all; Write an update, among the
 * board's actions, opens it. Members write, or review and approve the
 * week's draft; everyone reads.
 */
export function ProjectUpdates({
  workspaceId,
  projectId,
  canWrite,
  open,
  onOpenChange,
}: {
  workspaceId: string;
  projectId: string;
  canWrite: boolean;
  /** Whether the updates are open: kept by the board, whose actions open them too. */
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const updates = useQuery({
    queryKey: ['project-updates', workspaceId, projectId],
    queryFn: () => call(contracts['projectUpdates.list'], { params: { workspaceId, projectId } }),
  });
  const draft = useWeeklyDraft(workspaceId, projectId, canWrite);
  const { t } = useT();
  const list = updates.data?.updates ?? [];
  const latest = list[0];
  if (!open && !latest && !draft) return null;

  return (
    <div>
      {/* The latest update keeps to one line, cut short, with its buttons
          beside it: on a phone too, where a line of their own cost a row. */}
      <div className="flex min-h-8 flex-wrap items-center gap-x-2 text-xs">
        <span className="flex min-w-0 flex-1 basis-0 items-center gap-2">
          {latest ? (
            <>
              <UpdateHealth health={latest.health} />
              <span className="min-w-0 flex-1 truncate text-muted">
                {latest.body}
                <span className="text-faint">
                  {' '}
                  · {latest.authorName}, {formatRelative(latest.createdAt)}
                </span>
              </span>
            </>
          ) : (
            <span className="text-faint">{t('updates.none')}</span>
          )}
        </span>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => onOpenChange(!open)}
          className={`${TOOL_BUTTON} shrink-0`}
        >
          {t(open ? 'updates.close' : canWrite ? 'updates.open' : 'updates.all')}
        </button>
        {draft && !open ? (
          <button
            type="button"
            onClick={() => onOpenChange(true)}
            className="group inline-flex min-h-11 shrink-0 items-center rounded-full focus-visible:outline-none sm:min-h-7"
          >
            <span className="inline-flex items-center gap-1.5 rounded-full border border-accent/40 bg-accent/10 px-2.5 py-0.5 text-[0.6875rem] font-medium text-content transition-colors group-hover:bg-accent/20 group-focus-visible:ring-2 group-focus-visible:ring-accent-soft">
              <span aria-hidden="true" className="size-1.5 rounded-full bg-accent" />
              {t('updates.draftToReview')}
            </span>
          </button>
        ) : null}
      </div>
      {open ? (
        <section
          aria-label={t('updates.label')}
          className="mt-2 space-y-3 rounded-lg border border-line bg-raised p-3"
        >
          {canWrite ? (
            <Writing workspaceId={workspaceId} projectId={projectId} draft={draft} />
          ) : null}
          <ul className="divide-y divide-line">
            {list.map((update) => (
              <UpdateItem key={update.id} update={update} />
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

type Update = ResponseOf<(typeof contracts)['projectUpdates.list']>['updates'][number];

/** Who wrote it, or who approved it from a weekly draft, and when. */
function UpdateItem({ update }: { update: Update }) {
  const when = formatRelative(update.createdAt);
  const { t } = useT();
  return (
    <li className="py-2">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.6875rem] text-faint">
        <UpdateHealth health={update.health} />
        {update.approvedByName ? (
          <span className="inline-flex items-center gap-1">
            <SealCheckIcon size={12} aria-hidden="true" className="text-accent" />
            {update.draftedByName
              ? t('updates.draftedBy', {
                  drafter: update.draftedByName,
                  approver: update.approvedByName,
                  when,
                })
              : t('updates.approvedBy', { approver: update.approvedByName, when })}
          </span>
        ) : (
          <span>
            {update.authorName}, {when}
          </span>
        )}
      </div>
      <p className="mt-1 whitespace-pre-wrap break-words text-sm text-content">
        <LinkedText text={update.body} />
      </p>
    </li>
  );
}

/** The waiting weekly draft to review, or else a way to have one drafted and to write by hand. */
function Writing({
  workspaceId,
  projectId,
  draft,
}: {
  workspaceId: string;
  projectId: string;
  draft: ReturnType<typeof useWeeklyDraft>;
}) {
  if (draft) return <DraftReview workspaceId={workspaceId} projectId={projectId} draft={draft} />;
  return (
    <>
      <PrepareDraft workspaceId={workspaceId} projectId={projectId} />
      <WriteUpdate workspaceId={workspaceId} projectId={projectId} />
    </>
  );
}

function WriteUpdate({ workspaceId, projectId }: { workspaceId: string; projectId: string }) {
  const queryClient = useQueryClient();
  const { t } = useT();
  const [health, setHealth] = useState<ProjectUpdateHealth>('on_track');
  const [body, setBody] = useState('');
  const write = useMutation({
    mutationFn: () =>
      call(contracts['projectUpdates.create'], {
        params: { workspaceId, projectId },
        body: { health, body: body.trim() },
      }),
    onSuccess: () => {
      setBody('');
      void queryClient.invalidateQueries({ queryKey: ['project-updates-latest', workspaceId] });
      return queryClient.invalidateQueries({
        queryKey: ['project-updates', workspaceId, projectId],
      });
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (body.trim()) write.mutate();
  }

  return (
    <form onSubmit={submit} aria-label={t('updates.write')} className="space-y-2">
      <HealthPicker value={health} onChange={setHealth} />
      <textarea
        value={body}
        onChange={(event) => setBody(event.target.value)}
        maxLength={PROJECT_UPDATE_MAX_LENGTH}
        aria-label={t('updates.how')}
        placeholder={t('updates.placeholder')}
        className="min-h-20 w-full resize-y rounded-md border border-line bg-surface px-2.5 py-2 text-sm text-content outline-none placeholder:text-faint focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60"
      />
      <div className="flex items-center justify-end gap-2">
        {write.isError ? (
          <p role="alert" className="mr-auto text-xs text-danger-soft">
            {(write.error as Error).message}
          </p>
        ) : null}
        <button
          type="submit"
          disabled={!body.trim() || write.isPending}
          className="rounded-md bg-accent px-2.5 py-1 text-xs font-medium text-accent-contrast hover:bg-accent-hover disabled:opacity-50"
        >
          {t('updates.post')}
        </button>
      </div>
    </form>
  );
}
