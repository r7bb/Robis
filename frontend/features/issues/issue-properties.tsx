'use client';

import {
  BOARD_COLUMNS,
  type BodyOf,
  type contracts,
  ISSUE_PRIORITIES,
  type IssuePriority,
  type IssueStatus,
  isClosed,
  type ResponseOf,
  type Role,
} from '@robis/shared';
import type { ReactNode } from 'react';
import { AgentBadge } from '../../components/ui/primitives.tsx';
import type { Member } from '../../lib/api.ts';
import { localToday } from '../../lib/due-date.ts';
import { may } from '../../lib/permissions.ts';
import { STATUS_NAMES } from '../../lib/status-names.ts';
import { pickerName } from '../../lib/time-off.ts';
import { CyclePicker } from '../cycles/cycle-picker.tsx';
import { ReleasePicker } from '../releases/release-picker.tsx';
import { RemindMe } from '../reminders/remind-me.tsx';
import { SaveAsTemplate } from '../templates/save-as-template.tsx';
import { AssignMeKey, PriorityKey } from './assign-me-key.tsx';
import { DueAndWaiting } from './due-and-waiting.tsx';
import { EstimateField } from './estimate-field.tsx';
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
 * when it is due, how long it should take, its cycle, release, parent and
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
  const canEdit = may(role, 'editIssue');
  const delegate = issue.delegateId
    ? (members?.find((m) => m.userId === issue.delegateId)?.name ?? 'A removed agent')
    : null;

  return (
    <dl className={`grid gap-x-6 gap-y-0.5 ${twoUp ? 'grid-cols-2' : ''}`}>
      <Row label="Status">
        <Select
          label="Status"
          value={issue.status}
          disabled={!canEdit}
          onChange={(value) => onPatch({ status: value as IssueStatus })}
          options={BOARD_COLUMNS.map((status) => ({ value: status, label: STATUS_NAMES[status] }))}
        />
        <div className="px-2 pb-1 empty:hidden">
          <StatusSince
            since={issue.statusSince}
            status={issue.status}
            earlier={issue.statusTimes}
          />
        </div>
      </Row>

      <Row label="Priority">
        <PriorityKey
          canEdit={canEdit}
          priority={issue.priority}
          onPriority={(priority) => onPatch({ priority })}
        />
        <Select
          label="Priority"
          value={issue.priority}
          disabled={!canEdit}
          onChange={(value) => onPatch({ priority: value as IssuePriority })}
          options={ISSUE_PRIORITIES.map((priority) => ({
            value: priority,
            // Cased here, not by CSS, which would change people's names too.
            label: priority.charAt(0) + priority.slice(1).toLowerCase(),
          }))}
        />
        <ResolveTargetLine workspaceId={workspaceId} issue={issue} />
      </Row>

      <Row label="Assignee">
        <AssignMeKey
          canEdit={canEdit}
          assigneeId={issue.assigneeId}
          onAssign={(assigneeId) => onPatch({ assigneeId })}
        />
        <Select
          label="Assignee"
          value={issue.assigneeId ?? ''}
          disabled={!canEdit}
          onChange={(value) => onPatch({ assigneeId: value || null })}
          options={[
            { value: '', label: 'Unassigned' },
            // A person answers for the work; an agent is its delegate at most.
            ...(members ?? [])
              .filter((member) => member.kind === 'human')
              .map((member) => ({ value: member.userId, label: pickerName(member, localToday()) })),
          ]}
        />
      </Row>

      {delegate !== null && (
        <Row label="Delegate">
          <span className="flex min-h-8 items-center gap-2 px-2 text-sm text-content">
            <span className="min-w-0 truncate">{delegate}</span>
            <AgentBadge />
          </span>
        </Row>
      )}

      <Row label="Due">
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

      <Row label="Estimate">
        <EstimateField
          estimateMinutes={issue.estimateMinutes}
          canEdit={canEdit}
          onChange={(estimateMinutes) => onPatch({ estimateMinutes })}
        />
      </Row>

      <Row label="Cycle">
        <CyclePicker
          workspaceId={workspaceId}
          projectId={issue.projectId}
          value={issue.cycleId}
          canEdit={canEdit}
          onChange={(cycleId) => onPatch({ cycleId })}
        />
      </Row>

      <Row label="Release">
        <ReleasePicker
          workspaceId={workspaceId}
          value={issue.releaseId}
          canEdit={canEdit}
          onChange={(releaseId) => onPatch({ releaseId })}
        />
      </Row>

      <Row label="Part of">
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

      <Row label="Labels">
        <LabelPicker
          workspaceId={workspaceId}
          issueId={issueId}
          current={issue.labelIds}
          canEdit={canEdit}
        />
      </Row>

      <Row label="Reminder">
        <RemindMe workspaceId={workspaceId} about="issue" id={issueId} />
      </Row>

      {may(role, 'newIssue') ? (
        <Row label="Template">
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
