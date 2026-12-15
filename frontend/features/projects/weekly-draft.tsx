'use client';

import { NotePencilIcon } from '@phosphor-icons/react';
import {
  contracts,
  PROJECT_UPDATE_MAX_LENGTH,
  type ProjectUpdateHealth,
  type ResponseOf,
} from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { call } from '../../lib/api.ts';
import { localToday } from '../../lib/due-date.ts';
import { formatRelative } from '../../lib/time.ts';
import { TOOL_BUTTON } from '../board/board-classes.ts';
import { HealthPicker, UpdateHealth } from './update-health.tsx';

type Draft = NonNullable<ResponseOf<(typeof contracts)['updateDrafts.current']>['draft']>;

const draftKey = (workspaceId: string, projectId: string) => [
  'update-draft',
  workspaceId,
  projectId,
];

/** The weekly draft waiting on a board, for those who may write updates; never asked for otherwise. */
export function useWeeklyDraft(workspaceId: string, projectId: string, canWrite: boolean) {
  const draft = useQuery({
    queryKey: draftKey(workspaceId, projectId),
    queryFn: () => call(contracts['updateDrafts.current'], { params: { workspaceId, projectId } }),
    enabled: canWrite,
  });
  return canWrite ? (draft.data?.draft ?? null) : null;
}

/** Ask for a draft from the board's last seven days: written at once, posted only once approved. */
function usePrepare(workspaceId: string, projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      call(contracts['updateDrafts.prepare'], {
        params: { workspaceId, projectId },
        body: { today: localToday() },
      }),
    onSuccess: (made) => queryClient.setQueryData(draftKey(workspaceId, projectId), made),
  });
}

/** Where no draft waits: a way to have the week written out, beside writing by hand. */
export function PrepareDraft({
  workspaceId,
  projectId,
}: {
  workspaceId: string;
  projectId: string;
}) {
  const prepare = usePrepare(workspaceId, projectId);
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-line pb-3">
      <p className="min-w-0 flex-1 basis-56 text-xs text-muted">
        Start from the week: what shipped, started, slipped and is blocked, with a suggested health.
        Nothing is posted until you approve it.
      </p>
      <button
        type="button"
        onClick={() => prepare.mutate()}
        disabled={prepare.isPending}
        className={`${TOOL_BUTTON} -ml-1.5 shrink-0 sm:ml-0`}
      >
        <NotePencilIcon size={14} aria-hidden="true" />
        {prepare.isPending ? 'Drafting…' : 'Draft this week'}
      </button>
      {prepare.isError ? (
        <p role="alert" className="basis-full text-xs text-danger-soft">
          {(prepare.error as Error).message}
        </p>
      ) : null}
    </div>
  );
}

/**
 * The waiting draft, to read, edit and approve, or discard. Its text and
 * health start as drafted; asked for again, it starts over from the week.
 */
export function DraftReview({
  workspaceId,
  projectId,
  draft,
}: {
  workspaceId: string;
  projectId: string;
  draft: Draft;
}) {
  // A fresh draft, or the same one written again, starts from what it says.
  return (
    <DraftForm
      key={`${draft.id}:${draft.preparedAt}`}
      workspaceId={workspaceId}
      projectId={projectId}
      draft={draft}
    />
  );
}

function preparedLine(draft: Draft): string {
  const when = formatRelative(draft.preparedAt);
  if (draft.agentName && draft.approverName) {
    return `Drafted by ${draft.agentName} for ${draft.approverName}, ${when}. Not posted yet.`;
  }
  const by = draft.preparedByName ?? 'the weekly look';
  return `Prepared by ${by}, ${when}. Not posted yet.`;
}

type Wording = 'template' | 'generated';

/**
 * The template text or the language model's rewording of it, when
 * rewording is on: the choice fills the box, and the reworded text is
 * marked as generated and unchecked.
 */
function WordingChoice({
  value,
  onChange,
}: {
  value: Wording;
  onChange: (wording: Wording) => void;
}) {
  const options: { wording: Wording; label: string }[] = [
    { wording: 'template', label: 'Template text' },
    { wording: 'generated', label: 'Reworded' },
  ];
  return (
    <div className="space-y-1">
      <fieldset className="inline-flex rounded-md border border-line bg-surface p-0.5">
        <legend className="sr-only">Wording to start from</legend>
        {options.map((option) => (
          <button
            key={option.wording}
            type="button"
            aria-pressed={value === option.wording}
            onClick={() => onChange(option.wording)}
            className={`min-h-11 rounded px-2.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 sm:min-h-7 ${
              value === option.wording
                ? 'bg-accent/10 font-medium text-content'
                : 'text-muted hover:text-content'
            }`}
          >
            {option.label}
          </button>
        ))}
      </fieldset>
      <p className="text-[11px] text-faint">
        {value === 'generated'
          ? 'Generated by a language model from the template. Nobody has checked it: read it against the week before posting.'
          : 'Written from the board’s issues. A reworded version, generated by a language model, is there to compare.'}
      </p>
    </div>
  );
}

function DraftForm({
  workspaceId,
  projectId,
  draft,
}: {
  workspaceId: string;
  projectId: string;
  draft: Draft;
}) {
  const queryClient = useQueryClient();
  const [health, setHealth] = useState<ProjectUpdateHealth>(draft.health);
  const [body, setBody] = useState(draft.body);
  const [wording, setWording] = useState<Wording>('template');
  const choose = (next: Wording) => {
    setWording(next);
    setBody(next === 'generated' && draft.generatedBody ? draft.generatedBody : draft.body);
  };
  const prepare = usePrepare(workspaceId, projectId);
  const settle = () => {
    void queryClient.invalidateQueries({ queryKey: ['project-updates-latest', workspaceId] });
    void queryClient.invalidateQueries({ queryKey: ['project-updates', workspaceId, projectId] });
    return queryClient.invalidateQueries({ queryKey: draftKey(workspaceId, projectId) });
  };
  const approve = useMutation({
    mutationFn: () =>
      call(contracts['updateDrafts.approve'], {
        params: { workspaceId, draftId: draft.id },
        body: { health, body: body.trim() },
      }),
    onSuccess: settle,
  });
  const discard = useMutation({
    mutationFn: () =>
      call(contracts['updateDrafts.discard'], { params: { workspaceId, draftId: draft.id } }),
    onSuccess: settle,
  });
  const busy = approve.isPending || discard.isPending || prepare.isPending;
  const failed = approve.error ?? discard.error ?? prepare.error;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (body.trim() && draft.canPost) approve.mutate();
  }

  return (
    <form
      onSubmit={submit}
      aria-label="Review the weekly draft"
      className="space-y-2.5 rounded-lg border border-accent/30 bg-accent/5 p-3"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <p className="text-sm font-medium text-content">Weekly draft</p>
        <p className="text-[11px] text-faint">{preparedLine(draft)}</p>
      </div>
      <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted">
        <span className="text-faint">Suggested</span>
        <UpdateHealth health={draft.health} />
        <span className="min-w-0">{draft.reason}</span>
      </p>
      <HealthPicker value={health} onChange={setHealth} />
      {draft.generatedBody ? <WordingChoice value={wording} onChange={choose} /> : null}
      <textarea
        value={body}
        onChange={(event) => setBody(event.target.value)}
        maxLength={PROJECT_UPDATE_MAX_LENGTH}
        aria-label="The update to post"
        rows={7}
        className="w-full resize-y rounded-md border border-line bg-surface px-2.5 py-2 text-sm leading-relaxed text-content outline-none placeholder:text-faint focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60"
      />
      {failed ? (
        <p role="alert" className="text-xs text-danger-soft">
          {(failed as Error).message}
        </p>
      ) : null}
      {draft.canPost ? null : (
        <p className="text-xs text-muted">
          Only {draft.approverName ?? 'the person it was drafted for'} can post it. You can still
          discard it or draft it again.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => discard.mutate()}
          disabled={busy}
          className={`${TOOL_BUTTON} -ml-1.5`}
        >
          Discard
        </button>
        <button
          type="button"
          onClick={() => prepare.mutate()}
          disabled={busy}
          className={TOOL_BUTTON}
        >
          {prepare.isPending ? 'Drafting…' : 'Draft again'}
        </button>
        <button
          type="submit"
          disabled={!body.trim() || busy || !draft.canPost}
          className="ml-auto min-h-11 rounded-md bg-accent px-3 text-xs font-medium text-accent-contrast transition-colors hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50 sm:min-h-7"
        >
          {approve.isPending ? 'Posting…' : 'Approve and post'}
        </button>
      </div>
    </form>
  );
}
