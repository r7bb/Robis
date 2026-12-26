'use client';

import { APPROVERS_MAX, contracts, type UpdateProjectInput } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { TOOL_BUTTON } from './board-classes.ts';
import { ToolDialog } from './tool-dialog.tsx';

/**
 * The board's rule for finishing work, for whoever may change the board:
 * ask for approval before an issue counts as done. Moved to Done, an issue
 * then waits in In review until an approver approves it or sends it back.
 * The approvers are the people picked here, or with nobody picked, any
 * admin of the workspace.
 */
export function ApprovalPanel({
  workspaceId,
  projectId,
  setting,
  allowed,
}: {
  workspaceId: string;
  projectId: string;
  /** As the workspace's list has it; undefined while that loads. */
  setting: { requireApproval: boolean; approverIds: readonly string[] } | undefined;
  /** Whether this person may change the board's settings. */
  allowed: boolean;
}) {
  const [open, setOpen] = useState(false);
  const { t } = useT();
  if (!allowed || setting === undefined) return null;
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className={TOOL_BUTTON}
      >
        {t('approval.button')}
      </button>
      {open ? (
        <ToolDialog title={t('approval.button')} onClose={() => setOpen(false)}>
          <ApprovalForm workspaceId={workspaceId} projectId={projectId} setting={setting} />
        </ToolDialog>
      ) : null}
    </>
  );
}

function ApprovalForm({
  workspaceId,
  projectId,
  setting,
}: {
  workspaceId: string;
  projectId: string;
  setting: { requireApproval: boolean; approverIds: readonly string[] };
}) {
  const { t } = useT();
  const explainId = useId();
  const queryClient = useQueryClient();
  const members = useQuery({
    queryKey: ['members', workspaceId],
    queryFn: () => call(contracts['members.list'], { params: { workspaceId } }),
  });
  const save = useMutation({
    mutationFn: (body: Pick<UpdateProjectInput, 'requireApproval' | 'approverIds'>) =>
      call(contracts['projects.update'], { params: { workspaceId, projectId }, body }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['projects', workspaceId] }),
  });
  // What was asked for while it saves, then what the board says.
  const on = save.isPending
    ? (save.variables.requireApproval ?? setting.requireApproval)
    : setting.requireApproval;
  const picked = save.isPending
    ? (save.variables.approverIds ?? setting.approverIds)
    : setting.approverIds;
  // People who can decide: not guests, and not agents.
  const people = (members.data?.members ?? []).filter(
    (member) => member.kind === 'human' && member.role !== 'GUEST',
  );
  const toggle = (userId: string, checked: boolean) =>
    save.mutate({
      approverIds: checked ? [...picked, userId] : picked.filter((id) => id !== userId),
    });

  return (
    <div className="space-y-3">
      <label className="flex min-h-9 items-start gap-2 text-sm text-content">
        <input
          type="checkbox"
          data-require-approval
          checked={on}
          disabled={save.isPending}
          onChange={(event) => save.mutate({ requireApproval: event.target.checked })}
          aria-describedby={explainId}
          className="mt-0.5 h-4 w-4 shrink-0 accent-accent"
        />
        {t('approval.label')}
      </label>
      <p id={explainId} className="text-xs text-faint">
        {t('approval.explain')}
      </p>
      {on ? (
        <fieldset className="space-y-1.5">
          <legend className="text-xs font-medium text-content">{t('approval.who')}</legend>
          <p className="text-xs text-faint">
            {picked.length === 0 ? t('approval.anyAdmin') : t('approval.onlyThese')}
          </p>
          <ul className="max-h-56 space-y-0.5 overflow-y-auto">
            {people.map((person) => {
              const chosen = picked.includes(person.userId);
              return (
                <li key={person.userId}>
                  <label className="flex min-h-9 items-center gap-2 text-sm text-content sm:min-h-7 sm:text-xs">
                    <input
                      type="checkbox"
                      checked={chosen}
                      disabled={save.isPending || (!chosen && picked.length >= APPROVERS_MAX)}
                      onChange={(event) => toggle(person.userId, event.target.checked)}
                      className="h-4 w-4 shrink-0 accent-accent"
                    />
                    <span className="truncate">{person.name}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        </fieldset>
      ) : null}
      {save.isError ? (
        <p role="alert" className="text-xs text-danger-soft">
          {t('approval.notSaved')}
        </p>
      ) : null}
    </div>
  );
}
