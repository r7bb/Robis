'use client';

import {
  type BodyOf,
  boardColumns,
  columnKeyOf,
  type contracts,
  ISSUE_PRIORITIES,
  type IssuePriority,
  isClosed,
  type ResponseOf,
  type Role,
} from '@robis/shared';
import type { ReactNode } from 'react';
import { AgentBadge } from '../../components/ui/primitives.tsx';
import type { Member } from '../../lib/api.ts';
import { localToday } from '../../lib/due-date.ts';
import { useProjectEstimateScale } from '../../lib/estimate-scale.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { may } from '../../lib/permissions.ts';
import { priorityLabel } from '../../lib/priority-names.ts';
import { statusLabel } from '../../lib/status-names.ts';
import { pickerName } from '../../lib/time-off.ts';
import { useBoardStates } from '../board/use-board-states.ts';
import { CyclePicker } from '../cycles/cycle-picker.tsx';
import { TypePicker } from '../issue-types/type-picker.tsx';
import { usePickableTypes } from '../issue-types/use-issue-types.ts';
import { MilestonePicker } from '../milestones/milestone-picker.tsx';
import { ReleasePicker } from '../releases/release-picker.tsx';
import { RemindMe } from '../reminders/remind-me.tsx';
import { SaveAsTemplate } from '../templates/save-as-template.tsx';
import { AssignMeKey, PriorityKey } from './assign-me-key.tsx';
import { DueAndWaiting } from './due-and-waiting.tsx';
import { EstimateField } from './estimate-field.tsx';
import { EstimatePointsField } from './estimate-points-field.tsx';
import { ParentPicker } from './issue-tree.tsx';
import { LabelPicker } from './label-picker.tsx';
import { VALUE_CELL, VALUE_SELECT } from './property-look.ts';
import { ResolveTargetLine } from './resolve-target-line.tsx';
import { StatusSince } from './status-since.tsx';

type Issue = ResponseOf<(typeof contracts)['issues.get']>['issue'];
type Patch = BodyOf<(typeof contracts)['issues.update']>;

/**
 * An issue's properties as a rail of rows, a name on the left and its value
 * on the right, each changed where it stands: status, priority, who has it,
 * when it is due, how long or how big it should be (as its board estimates), its cycle, milestone, release, parent and
 * labels, then a reminder and saving it as a template. Beside the issue on
 * a wide page; above its description on a phone and in the peek, two rows
 * to a line where there is room for them.
 */
export function IssueProperties({
  workspaceId,
  issueId,
  issue,
  role,
  members,
  twoUp = false,
  onPatch,
  onDue,
}: {
  workspaceId: string;
  issueId: string;
  issue: Issue;
  role: Role | undefined;
  members: readonly Member[] | undefined;
  /** Two rows to a line: above the description, where there is room. */
  twoUp?: boolean;
  onPatch: (patch: Patch) => void;
  /** Saves the due day; rejects when it could not, which the page shows. */
  onDue: (dueOn: string | null) => Promise<unknown>;
}) {
  const { t, locale } = useT();
  const canEdit = may(role, 'editIssue');
  // Time, points or sizes, as its board estimates; the other is kept, not shown.
  const scale = useProjectEstimateScale(workspaceId, issue.projectId);
  // The board's columns: the usual ones, and its own statuses beside their categories.
  const columns = boardColumns(useBoardStates(workspaceId, issue.projectId).states);
  // Its type, where the workspace has types and the board uses some.
  const typed = usePickableTypes(workspaceId, issue.projectId, issue.typeId).pickable.length > 0;
  const delegate = issue.delegateId
    ? (members?.find((m) => m.userId === issue.delegateId)?.name ?? t('issue.removedAgent'))
    : null;

  return (
    <dl className={`grid gap-x-6 gap-y-0.5 ${twoUp ? 'grid-cols-2' : ''}`}>
      {typed ? (
        <Row label={t('types.field')}>
          <TypePicker
            workspaceId={workspaceId}
            projectId={issue.projectId}
            value={issue.typeId}
            canEdit={canEdit}
            onChange={(typeId) => onPatch({ typeId })}
            className={VALUE_SELECT}
          />
        </Row>
      ) : null}

      <Row label={t('issue.prop.status')}>
        <Select
          label={t('issue.prop.status')}
          value={columnKeyOf(issue, columns)}
          disabled={!canEdit}
          onChange={(value) => {
            const column = columns.find((c) => c.key === value);
            if (column) onPatch({ status: column.status, stateId: column.stateId });
          }}
          options={columns.map((column) => ({
            value: column.key,
            label: column.name ?? statusLabel(column.status, locale),
          }))}
        />
        <div className="px-2 pb-1 empty:hidden">
          <StatusSince
            since={issue.statusSince}
            status={issue.status}
            earlier={issue.statusTimes}
          />
        </div>
      </Row>

      <Row label={t('issue.prop.priority')}>
        <PriorityKey
          canEdit={canEdit}
          priority={issue.priority}
          onPriority={(priority) => onPatch({ priority })}
        />
        <Select
          label={t('issue.prop.priority')}
          value={issue.priority}
          disabled={!canEdit}
          onChange={(value) => onPatch({ priority: value as IssuePriority })}
          options={ISSUE_PRIORITIES.map((priority) => ({
            value: priority,
            label: priorityLabel(priority, locale),
          }))}
        />
        <ResolveTargetLine workspaceId={workspaceId} issue={issue} />
      </Row>

      <Row label={t('issue.prop.assignee')}>
        <AssignMeKey
          canEdit={canEdit}
          assigneeId={issue.assigneeId}
          onAssign={(assigneeId) => onPatch({ assigneeId })}
        />
        <Select
          label={t('issue.prop.assignee')}
          value={issue.assigneeId ?? ''}
          disabled={!canEdit}
          onChange={(value) => onPatch({ assigneeId: value || null })}
          options={[
            { value: '', label: t('issue.unassigned') },
            // A person answers for the work; an agent is its delegate at most.
            ...(members ?? [])
              .filter((member) => member.kind === 'human')
              .map((member) => ({
                value: member.userId,
                label: pickerName(member, localToday(), locale),
              })),
          ]}
        />
      </Row>

      {delegate !== null && (
        <Row label={t('issue.prop.delegate')}>
          <span className="flex min-h-8 items-center gap-2 px-2 text-sm text-content">
            <span className="min-w-0 truncate">{delegate}</span>
            <AgentBadge />
          </span>
        </Row>
      )}

      <Row label={t('issue.prop.due')}>
        <DueAndWaiting
          workspaceId={workspaceId}
          issueId={issueId}
          dueOn={issue.dueOn}
          finished={isClosed(issue.status)}
          canEdit={canEdit}
          onChange={onDue}
          assignee={members?.find((m) => m.userId === issue.assigneeId)}
        />
      </Row>

      <Row label={t('issue.prop.estimate')}>
        {scale === 'time' ? (
          <EstimateField
            estimateMinutes={issue.estimateMinutes}
            canEdit={canEdit}
            onChange={(estimateMinutes) => onPatch({ estimateMinutes })}
          />
        ) : (
          <EstimatePointsField
            scale={scale}
            estimatePoints={issue.estimatePoints}
            canEdit={canEdit}
            onChange={(estimatePoints) => onPatch({ estimatePoints })}
          />
        )}
      </Row>

      <Row label={t('issue.prop.cycle')}>
        <CyclePicker
          workspaceId={workspaceId}
          projectId={issue.projectId}
          value={issue.cycleId}
          canEdit={canEdit}
          onChange={(cycleId) => onPatch({ cycleId })}
        />
      </Row>

      <Row label={t('issue.prop.milestone')}>
        <MilestonePicker
          workspaceId={workspaceId}
          projectId={issue.projectId}
          value={issue.milestoneId}
          canEdit={canEdit}
          onChange={(milestoneId) => onPatch({ milestoneId })}
        />
      </Row>

      <Row label={t('issue.prop.release')}>
        <ReleasePicker
          workspaceId={workspaceId}
          value={issue.releaseId}
          canEdit={canEdit}
          onChange={(releaseId) => onPatch({ releaseId })}
        />
      </Row>

      <Row label={t('issue.prop.partOf')}>
        <ParentPicker
          workspaceId={workspaceId}
          projectId={issue.projectId}
          issueId={issueId}
          parent={issue.parent}
          subIssues={issue.children}
          canEdit={canEdit}
          onChange={(parentId) => onPatch({ parentId })}
        />
      </Row>

      <Row label={t('issue.prop.labels')}>
        <LabelPicker
          workspaceId={workspaceId}
          issueId={issueId}
          current={issue.labelIds}
          canEdit={canEdit}
        />
      </Row>

      <Row label={t('issue.prop.reminder')}>
        <RemindMe workspaceId={workspaceId} about="issue" id={issueId} />
      </Row>

      {may(role, 'newIssue') ? (
        <Row label={t('issue.prop.template')}>
          <SaveAsTemplate workspaceId={workspaceId} issue={issue} />
        </Row>
      ) : null}
    </dl>
  );
}

/** One property: its name, lined up with the first line of its value, and the value. */
function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid min-h-8 grid-cols-[6rem_minmax(0,1fr)] items-start gap-x-2">
      <dt className="flex h-8 items-center text-xs text-muted">{label}</dt>
      <dd className={`min-w-0 ${VALUE_CELL}`}>{children}</dd>
    </div>
  );
}

function Select({
  label,
  value,
  options,
  onChange,
  disabled,
}: {
  /** Its name for assistive technology: the property's own name (C9). */
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  return (
    <select
      aria-label={label}
      value={value}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value)}
      className={VALUE_SELECT}
    >
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}
