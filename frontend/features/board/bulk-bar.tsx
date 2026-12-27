'use client';

import {
  BOARD_COLUMNS,
  type BulkChange,
  contracts,
  ISSUE_PRIORITIES,
  type IssuePriority,
  type IssueStatus,
  NO_TYPE,
  pickableTypes,
} from '@robis/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { DeleteButton } from '../../components/delete-button.tsx';
import { priorityLabel, statusLabel } from '../../components/ui/badges.tsx';
import { call } from '../../lib/api.ts';
import { describeResult } from '../../lib/bulk-result.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { useCopy } from '../../lib/use-copy.ts';
import { useIssueTypes } from '../issue-types/use-issue-types.ts';

/**
 * Actions for the cards picked on the board (C1): one change to all of
 * them in a single request. The server judges each issue on its own and
 * says which it left alone and why; that is shown here, not hidden.
 */

const FIELD_CLASS =
  'rounded-md border border-line bg-surface px-2 py-1 text-xs text-muted outline-none transition focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-50';

export function BulkBar({
  workspaceId,
  issueIds,
  online,
  canDelete,
  labels,
  boardTypeIds,
  copyText,
  onDone,
  onTrashed,
}: {
  workspaceId: string;
  issueIds: readonly string[];
  online: boolean;
  canDelete: boolean;
  labels: readonly { id: string; name: string }[];
  /** The issue types the board uses; none for every type. */
  boardTypeIds: readonly string[];
  /** The picked cards as lines to paste (key and title); copying needs no connection. */
  copyText: string;
  onDone: () => void;
  /** The picked issues the server moved to the Trash, so a note can offer them back. */
  onTrashed: (issueIds: readonly string[]) => void;
}) {
  const copied = useCopy();
  const { t, plural, locale } = useT();
  const members = useQuery({
    queryKey: ['members', workspaceId],
    queryFn: () => call(contracts['members.list'], { params: { workspaceId } }),
  });
  const people = (members.data?.members ?? []).filter((m) => m.kind !== 'agent');
  // Types in use that this board takes; one it does not is not offered.
  const types = pickableTypes(useIssueTypes(workspaceId).types, boardTypeIds);

  const apply = useMutation({
    mutationFn: (change: BulkChange) =>
      call(contracts['issues.bulk'], {
        params: { workspaceId },
        body: { issueIds: [...issueIds], change },
      }),
    onSuccess: onDone,
  });

  const disabled = !online || issueIds.length === 0 || apply.isPending;
  // Each select is an action, not a setting: it fires and returns to its prompt.
  const act = (change: BulkChange | null) => {
    if (change) apply.mutate(change);
  };

  return (
    <div className="mt-4 rounded-xl border border-accent/30 bg-raised p-3 shadow-pop">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-content tabular-nums">
          {plural('bulk.selected', issueIds.length)}
        </span>
        <ActionSelect
          label={t('bulk.moveLabel')}
          prompt={t('bulk.movePrompt')}
          disabled={disabled}
          options={BOARD_COLUMNS.map((s: IssueStatus) => ({
            value: s,
            label: statusLabel(s, locale),
          }))}
          onPick={(v) => act({ kind: 'status', status: v as IssueStatus })}
        />
        <ActionSelect
          label={t('bulk.priorityLabel')}
          prompt={t('bulk.priorityPrompt')}
          disabled={disabled}
          options={ISSUE_PRIORITIES.map((p: IssuePriority) => ({
            value: p,
            label: priorityLabel(p, locale),
          }))}
          onPick={(v) => act({ kind: 'priority', priority: v as IssuePriority })}
        />
        <ActionSelect
          label={t('bulk.assignLabel')}
          prompt={t('bulk.assignPrompt')}
          disabled={disabled}
          options={[
            { value: 'none', label: t('bulk.nobody') },
            ...people.map((m) => ({ value: m.userId, label: m.name })),
          ]}
          onPick={(v) => act({ kind: 'assignee', assigneeId: v === 'none' ? null : v })}
        />
        {labels.length > 0 && (
          <ActionSelect
            label={t('bulk.labelLabel')}
            prompt={t('bulk.labelPrompt')}
            disabled={disabled}
            options={labels.flatMap((l) => [
              { value: `add:${l.id}`, label: t('bulk.addLabel', { name: l.name }) },
              { value: `remove:${l.id}`, label: t('bulk.removeLabel', { name: l.name }) },
            ])}
            onPick={(v) => {
              const [how, labelId] = v.split(':') as ['add' | 'remove', string];
              act({ kind: how === 'add' ? 'addLabel' : 'removeLabel', labelId });
            }}
          />
        )}
        {types.length > 0 && (
          <ActionSelect
            label={t('bulk.typeLabel')}
            prompt={t('bulk.typePrompt')}
            disabled={disabled}
            options={[
              { value: NO_TYPE, label: t('bulk.noType') },
              ...types.map((type) => ({ value: type.id, label: type.name })),
            ]}
            onPick={(v) => act({ kind: 'type', typeId: v === NO_TYPE ? null : v })}
          />
        )}
        {copyText && (
          <button
            type="button"
            onClick={() => void copied.copy(copyText)}
            title={t('bulk.copyTitle')}
            className="rounded-md border border-line px-2 py-1 text-xs text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
          >
            <span aria-live="polite">
              {t(
                copied.said === 'copied'
                  ? 'bulk.copied'
                  : copied.said === 'failed'
                    ? 'bulk.copyFailed'
                    : 'bulk.copy',
              )}
            </span>
          </button>
        )}
        {issueIds.length > 0 && online && (
          <DeleteButton
            allowed={canDelete}
            kind="selection"
            name={plural('bulk.issues', issueIds.length)}
            outcome={t('bulk.outcome')}
            cascade={t('bulk.cascade')}
            onConfirm={() =>
              apply.mutateAsync({ kind: 'delete' }).then(({ changed }) => onTrashed(changed))
            }
          />
        )}
      </div>
      <p className="mt-2 min-h-4 text-xs text-faint" aria-live="polite">
        {!online && t('bulk.offline')}
        {online && apply.data && describeResult(apply.data, locale)}
      </p>
      {apply.error && (
        <p role="alert" className="mt-1 text-xs text-danger-soft">
          {(apply.error as Error).message}
        </p>
      )}
    </div>
  );
}

function ActionSelect({
  label,
  prompt,
  disabled,
  options,
  onPick,
}: {
  label: string;
  prompt: string;
  disabled: boolean;
  options: readonly { value: string; label: string }[];
  onPick: (value: string) => void;
}) {
  return (
    <select
      value=""
      disabled={disabled}
      aria-label={label}
      onChange={(event) => {
        if (event.target.value) onPick(event.target.value);
      }}
      className={FIELD_CLASS}
    >
      <option value="">{prompt}</option>
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}
