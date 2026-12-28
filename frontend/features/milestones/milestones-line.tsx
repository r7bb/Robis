'use client';

import { contracts } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { DeleteButton } from '../../components/delete-button.tsx';
import { call } from '../../lib/api.ts';
import { localToday } from '../../lib/due-date.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { ROW_OF_TOOLS, SOLID_DISABLED, TOOL_BUTTON } from '../board/board-classes.ts';
import { RetroEntry } from '../retros/retro-entry.tsx';
import {
  dayStanding,
  dayWords,
  movedOrder,
  nextMilestone,
  openLine,
  progressLine,
} from './milestone-model.ts';
import { type Milestone, milestonesKey, useMilestones } from './use-milestones.ts';

const FIELD =
  'rounded-md border border-line bg-surface px-2 py-1 text-xs text-content outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60';

/**
 * A board's milestones: the next one in a quiet line above the board (its
 * name, a thin bar and in words how much is done and what its day says),
 * and every one of them when opened, to add, rename, move, order and
 * delete. With none there is no line; Milestones, among the board's
 * actions, opens it to add the first.
 */
export function MilestonesLine({
  workspaceId,
  projectId,
  canEdit,
  canDelete,
  open,
  onOpenChange,
  showingOnly,
  onShowOnly,
}: {
  workspaceId: string;
  projectId: string;
  /** May add, rename, move and order them: whoever may edit the board's issues. */
  canEdit: boolean;
  /** May delete them: whoever may manage the board. */
  canDelete: boolean;
  /** Whether every milestone shows: kept by the board, whose actions open it too. */
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The milestone the board is filtered to, if any. */
  showingOnly: string | undefined;
  onShowOnly: (milestoneId: string | undefined) => void;
}) {
  const milestones = useMilestones(workspaceId, projectId);
  const { t } = useT();
  const today = localToday();
  const list = milestones.data?.milestones ?? [];
  const next = nextMilestone(list);
  if (!open && !next) return null;
  const toggle = (id: string) => onShowOnly(showingOnly === id ? undefined : id);

  return (
    <div>
      <div className="flex min-h-8 flex-wrap items-center gap-x-3 text-xs">
        <span className="text-muted">{t('milestone.title')}</span>
        {next && !open ? <Standing milestone={next} today={today} /> : null}
        <span className={ROW_OF_TOOLS}>
          {next && !open ? (
            <OnlyThis showing={showingOnly === next.id} onToggle={() => toggle(next.id)} />
          ) : null}
          <button
            type="button"
            aria-expanded={open}
            onClick={() => onOpenChange(!open)}
            className={TOOL_BUTTON}
          >
            {t(open ? 'milestone.hide' : 'milestone.showAll')}
          </button>
        </span>
      </div>
      {open ? (
        <section
          aria-label={t('milestone.label')}
          className="mt-1 mb-2 space-y-3 rounded-lg border border-line bg-raised p-3"
        >
          {list.length > 0 ? (
            <ol className="divide-y divide-line">
              {list.map((milestone, place) => (
                <MilestoneRow
                  key={milestone.id}
                  workspaceId={workspaceId}
                  projectId={projectId}
                  milestone={milestone}
                  order={list.map((m) => m.id)}
                  first={place === 0}
                  last={place === list.length - 1}
                  today={today}
                  canEdit={canEdit}
                  canDelete={canDelete}
                  showingOnly={showingOnly === milestone.id}
                  onToggle={() => toggle(milestone.id)}
                  onRemoved={() => {
                    // The board was showing only this one: show everything again.
                    if (showingOnly === milestone.id) onShowOnly(undefined);
                  }}
                />
              ))}
            </ol>
          ) : (
            <p className="text-xs text-faint">{t('milestone.none')}</p>
          )}
          {canEdit ? <AddMilestone workspaceId={workspaceId} projectId={projectId} /> : null}
        </section>
      ) : null}
    </div>
  );
}

/** Its name, a thin bar of what is done, and in words how much and what its day says. */
function Standing({ milestone, today }: { milestone: Milestone; today: string }) {
  const { locale } = useT();
  const standing = dayStanding(milestone, today);
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-x-3">
      <span className="min-w-0 truncate font-medium text-content">{milestone.name}</span>
      {/* The words beside it say the same, so the bar itself is not read aloud. */}
      <span aria-hidden="true" className="h-1 w-20 shrink-0 rounded-full bg-surface sm:w-28">
        <span
          className="block h-full rounded-full bg-accent"
          style={{ width: `${milestone.doneShare}%` }}
        />
      </span>
      <span className="tabular-nums text-faint">
        {progressLine(milestone, locale)}
        {' · '}
        <span
          data-milestone-standing={standing}
          className={standing === 'overdue' ? 'font-medium text-rose-300' : undefined}
        >
          {dayWords(milestone, today, locale)}
          {standing === 'overdue' ? `, ${openLine(milestone, locale)}` : ''}
        </span>
      </span>
    </span>
  );
}

function OnlyThis({ showing, onToggle }: { showing: boolean; onToggle: () => void }) {
  const { t } = useT();
  return (
    <button type="button" aria-pressed={showing} onClick={onToggle} className={TOOL_BUTTON}>
      {t(showing ? 'milestone.showEvery' : 'milestone.onlyThis')}
    </button>
  );
}

function MilestoneRow({
  workspaceId,
  projectId,
  milestone,
  order,
  first,
  last,
  today,
  canEdit,
  canDelete,
  showingOnly,
  onToggle,
  onRemoved,
}: {
  workspaceId: string;
  projectId: string;
  milestone: Milestone;
  /** Every milestone's id, in the board's order, to move this one within. */
  order: readonly string[];
  first: boolean;
  last: boolean;
  today: string;
  canEdit: boolean;
  canDelete: boolean;
  showingOnly: boolean;
  onToggle: () => void;
  onRemoved: () => void;
}) {
  const [editing, setEditing] = useState(false);
  // Closing the form puts the keyboard back on the Edit button it came from.
  const editButton = useRef<HTMLButtonElement>(null);
  const backToEdit = useRef(false);
  useEffect(() => {
    if (editing || !backToEdit.current) return;
    backToEdit.current = false;
    editButton.current?.focus();
  }, [editing]);
  const queryClient = useQueryClient();
  const { t } = useT();
  const key = milestonesKey(workspaceId, projectId);
  const reorder = useMutation({
    mutationFn: (milestoneIds: string[]) =>
      call(contracts['milestones.reorder'], {
        params: { workspaceId, projectId },
        body: { milestoneIds },
      }),
    onSuccess: (answer) => queryClient.setQueryData(key, answer),
    // Someone else added or deleted one meanwhile: read them again.
    onError: () => queryClient.invalidateQueries({ queryKey: key }),
  });
  const remove = useMutation({
    mutationFn: () =>
      call(contracts['milestones.remove'], {
        params: { workspaceId, milestoneId: milestone.id },
      }),
    onSuccess: async () => {
      onRemoved();
      await queryClient.invalidateQueries({ queryKey: key });
      // Its issues are in no milestone now.
      await queryClient.invalidateQueries({ queryKey: ['issues', workspaceId, projectId] });
    },
  });
  function move(direction: 'up' | 'down') {
    const next = movedOrder(order, milestone.id, direction);
    if (next && !reorder.isPending) reorder.mutate(next);
  }

  if (editing) {
    return (
      <li className="py-2">
        <MilestoneForm
          workspaceId={workspaceId}
          projectId={projectId}
          milestone={milestone}
          onDone={() => {
            backToEdit.current = true;
            setEditing(false);
          }}
        />
      </li>
    );
  }
  return (
    <li
      data-milestone-id={milestone.id}
      className="flex flex-wrap items-center gap-x-3 py-1.5 text-xs"
    >
      <Standing milestone={milestone} today={today} />
      <span className={`${ROW_OF_TOOLS} ml-auto`}>
        <OnlyThis showing={showingOnly} onToggle={onToggle} />
        <RetroEntry
          workspaceId={workspaceId}
          projectId={projectId}
          subjectKind="milestone"
          subjectId={milestone.id}
          subjectName={milestone.name}
          canStart={canEdit}
        />
        {canEdit ? (
          <>
            <button
              type="button"
              aria-label={t('milestone.moveUp', { name: milestone.name })}
              title={t('milestone.moveUp', { name: milestone.name })}
              disabled={first || reorder.isPending}
              onClick={() => move('up')}
              className={TOOL_BUTTON}
            >
              <span aria-hidden="true">↑</span>
            </button>
            <button
              type="button"
              aria-label={t('milestone.moveDown', { name: milestone.name })}
              title={t('milestone.moveDown', { name: milestone.name })}
              disabled={last || reorder.isPending}
              onClick={() => move('down')}
              className={TOOL_BUTTON}
            >
              <span aria-hidden="true">↓</span>
            </button>
            <button
              ref={editButton}
              type="button"
              aria-label={t('milestone.editLabel', { name: milestone.name })}
              onClick={() => setEditing(true)}
              className={TOOL_BUTTON}
            >
              {t('milestone.edit')}
            </button>
          </>
        ) : null}
        <DeleteButton
          name={milestone.name}
          kind="milestone"
          cascade={t('milestone.deleteCascade')}
          allowed={canDelete}
          onConfirm={async () => {
            await remove.mutateAsync();
          }}
        />
      </span>
      {reorder.isError ? (
        <p role="alert" className="basis-full text-xs text-danger-soft">
          {(reorder.error as Error).message}
        </p>
      ) : null}
    </li>
  );
}

/** Add a milestone, last in the board's order: a name and, if wanted, its day. */
function AddMilestone({ workspaceId, projectId }: { workspaceId: string; projectId: string }) {
  const [adding, setAdding] = useState(false);
  const { t } = useT();
  if (!adding) {
    return (
      <button type="button" onClick={() => setAdding(true)} className={`${TOOL_BUTTON} -mx-1.5`}>
        {t('milestone.add')}
      </button>
    );
  }
  return (
    <MilestoneForm
      workspaceId={workspaceId}
      projectId={projectId}
      milestone={null}
      onDone={() => setAdding(false)}
    />
  );
}

/** The one form for a new milestone and for changing one: its name and its day. */
function MilestoneForm({
  workspaceId,
  projectId,
  milestone,
  onDone,
}: {
  workspaceId: string;
  projectId: string;
  /** The one being changed, or null for a new one. */
  milestone: Milestone | null;
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  const { t } = useT();
  const [name, setName] = useState(milestone?.name ?? '');
  const [targetOn, setTargetOn] = useState(milestone?.targetOn ?? '');
  const nameField = useRef<HTMLInputElement>(null);
  useEffect(() => nameField.current?.focus(), []);
  const save = useMutation({
    mutationFn: () => {
      const day = targetOn || null;
      return milestone
        ? call(contracts['milestones.update'], {
            params: { workspaceId, milestoneId: milestone.id },
            body: { name: name.trim(), targetOn: day },
          })
        : call(contracts['milestones.create'], {
            params: { workspaceId, projectId },
            body: { name: name.trim(), targetOn: day },
          });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: milestonesKey(workspaceId, projectId) });
      onDone();
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (name.trim() && !save.isPending) save.mutate();
  }
  return (
    <form
      onSubmit={submit}
      aria-label={
        milestone ? t('milestone.editLabel', { name: milestone.name }) : t('milestone.add')
      }
      data-milestone-form={milestone ? 'edit' : 'new'}
      onKeyDown={(event) => {
        if (event.key === 'Escape') onDone();
      }}
      className="flex min-h-8 flex-wrap items-center gap-2"
    >
      <input
        ref={nameField}
        value={name}
        onChange={(event) => setName(event.target.value)}
        aria-label={t('milestone.name')}
        placeholder={t('milestone.namePlaceholder')}
        maxLength={80}
        data-milestone-name=""
        className={`${FIELD} w-40`}
      />
      <input
        type="date"
        value={targetOn}
        onChange={(event) => setTargetOn(event.target.value)}
        aria-label={t('milestone.day')}
        className={FIELD}
      />
      <button
        type="submit"
        disabled={save.isPending || !name.trim()}
        className={`rounded-md bg-accent px-2.5 py-1 text-xs font-medium text-accent-contrast hover:bg-accent-hover ${SOLID_DISABLED}`}
      >
        {t(milestone ? 'milestone.save' : 'milestone.addIt')}
      </button>
      <button type="button" onClick={onDone} className="text-xs text-faint hover:text-content">
        {t('milestone.cancel')}
      </button>
      {save.isError ? (
        <p role="alert" className="basis-full text-xs text-danger-soft">
          {(save.error as Error).message}
        </p>
      ) : null}
    </form>
  );
}
