'use client';

import { PlusIcon } from '@phosphor-icons/react';
import type { BodyOf, contracts, FieldValue, ResponseOf, Role } from '@robis/shared';
import { useEffect, useRef, useState } from 'react';
import { ActionMenu, type MenuClose, type MenuPoint } from '../../components/action-menu.tsx';
import type { Member } from '../../lib/api.ts';
import { useProjectEstimateScale } from '../../lib/estimate-scale.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { may } from '../../lib/permissions.ts';
import type { MenuAction } from '../../lib/proxy-actions.ts';
import { useCycles } from '../cycles/use-cycles.ts';
import { usePickableTypes } from '../issue-types/use-issue-types.ts';
import { useMilestones } from '../milestones/use-milestones.ts';
import { RemindMe } from '../reminders/remind-me.tsx';
import { SaveAsTemplate } from '../templates/save-as-template.tsx';
import { IssueFields, useIssueFieldRows } from './issue-fields.tsx';
import { IssueProperties } from './issue-properties.tsx';
import { PropertiesFold } from './properties-fold.tsx';
import { fieldKey, type PropertyName, propertyRows } from './property-rows.ts';
import { useOnIssueKey } from './use-issue-keys.ts';

type Issue = ResponseOf<(typeof contracts)['issues.get']>['issue'];
type Patch = BodyOf<(typeof contracts)['issues.update']>;

/** Each property's name as its row says it. */
const NAMES: Record<PropertyName, MessageKey> = {
  type: 'types.field',
  status: 'issue.prop.status',
  priority: 'issue.prop.priority',
  assignee: 'issue.prop.assignee',
  delegate: 'issue.prop.delegate',
  due: 'issue.prop.due',
  estimate: 'issue.prop.estimate',
  cycle: 'issue.prop.cycle',
  milestone: 'issue.prop.milestone',
  release: 'issue.prop.release',
  partOf: 'issue.prop.partOf',
  labels: 'issue.prop.labels',
};

/** A quiet action at the rail's foot, as Remind me and Save as template are. */
const FOOT_BUTTON =
  'inline-flex min-h-8 items-center gap-1 rounded-md px-2 py-1 text-xs text-muted transition-colors hover:bg-surface hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft aria-expanded:bg-surface aria-expanded:text-content [@media(pointer:coarse)]:min-h-11';

/**
 * An issue's properties (UI review, finding 7): Status, Priority, Assignee
 * and Due always, any other once it has a value, the board's own fields
 * likewise; Add property opens a menu of the rest, and the one picked shows
 * in place with focus in it. At the foot, beside Add property, the
 * actions that were rows: Remind me and Save as template. On a phone the
 * properties fold into one line (`PropertiesFold`).
 */
export function PropertyRail({
  workspaceId,
  issueId,
  issue,
  role,
  members,
  folded,
  twoUp,
  onPatch,
  onDue,
  onField,
}: {
  workspaceId: string;
  issueId: string;
  issue: Issue;
  role: Role | undefined;
  members: readonly Member[] | undefined;
  /** Too little room for the rows: one line that opens them. */
  folded: boolean;
  /** Two rows to a line, where there is room. */
  twoUp: boolean;
  onPatch: (patch: Patch) => void;
  onDue: (dueOn: string | null) => Promise<unknown>;
  onField: (fieldId: string, value: FieldValue | null) => void;
}) {
  const { t } = useT();
  const rail = useRef<HTMLDivElement>(null);
  const [added, setAdded] = useState<ReadonlySet<string>>(() => new Set());
  const [focusing, setFocusing] = useState<string | null>(null);
  const rows = propertyRows(usePropertyFacts(workspaceId, issue), added);
  const fields = useIssueFieldRows(workspaceId, issue.projectId, issue.typeId, issue.fields, added);
  const canEdit = may(role, 'editIssue');

  const reveal = (key: string, focus = true) => {
    setAdded((was) => new Set([...was, key]));
    if (focus) setFocusing(key);
  };
  // L opens the labels, which must be seen to be picked.
  useOnIssueKey('labels', () => {
    if (rows.addable.includes('labels')) reveal('labels', false);
  });
  // The row just added takes focus once it shows.
  useEffect(() => {
    if (!focusing) return;
    const row = rail.current?.querySelector(`[data-property="${focusing}"]`);
    row?.querySelector<HTMLElement>('select, input, textarea, button')?.focus();
    setFocusing(null);
  }, [focusing]);

  const offers: MenuAction[] = canEdit
    ? [
        ...rows.addable.map((name) => ({ label: t(NAMES[name]), run: () => reveal(name) })),
        ...fields.addable.map((field) => ({
          label: field.name,
          run: () => reveal(fieldKey(field.id)),
        })),
      ]
    : [];

  return (
    <div ref={rail}>
      <PropertiesFold folded={folded} issue={issue} members={members}>
        <IssueProperties
          workspaceId={workspaceId}
          issueId={issueId}
          issue={issue}
          role={role}
          members={members}
          twoUp={twoUp}
          rows={rows}
          onPatch={onPatch}
          onDue={onDue}
        />
        <IssueFields
          workspaceId={workspaceId}
          projectId={issue.projectId}
          typeId={issue.typeId}
          values={issue.fields}
          role={role}
          members={members}
          added={added}
          onChange={onField}
        />
        <div className="mt-1 flex flex-wrap items-start gap-1">
          <AddProperty offers={offers} />
          <RemindMe workspaceId={workspaceId} about="issue" id={issueId} />
          {may(role, 'newIssue') ? (
            <SaveAsTemplate workspaceId={workspaceId} issue={issue} />
          ) : null}
        </div>
      </PropertiesFold>
    </div>
  );
}

/** Add property: a menu of the properties and fields not shown yet; nothing when there are none. */
function AddProperty({ offers }: { offers: readonly MenuAction[] }) {
  const { t } = useT();
  const button = useRef<HTMLButtonElement>(null);
  const [at, setAt] = useState<MenuPoint | null>(null);
  if (offers.length === 0) return null;
  const open = () => {
    const box = button.current?.getBoundingClientRect();
    if (box) setAt({ x: box.left, y: box.bottom + 4, align: 'start' });
  };
  const onClose = (how: MenuClose) => {
    setAt(null);
    // Picked, focus is in the new row; let go of, it comes back here.
    if (how === 'dismissed') button.current?.focus();
  };
  return (
    <>
      <button
        ref={button}
        type="button"
        aria-haspopup="menu"
        aria-expanded={at !== null}
        onClick={() => (at ? setAt(null) : open())}
        data-add-property=""
        className={FOOT_BUTTON}
      >
        <PlusIcon aria-hidden="true" size={12} weight="bold" />
        {t('issue.addProperty')}
      </button>
      <ActionMenu
        at={at}
        actions={offers}
        label={t('issue.addProperty')}
        onClose={onClose}
        opener={button}
      />
    </>
  );
}

/** What the rail needs to know of the issue and its board to choose its rows. */
function usePropertyFacts(workspaceId: string, issue: Issue) {
  const scale = useProjectEstimateScale(workspaceId, issue.projectId);
  const typed = usePickableTypes(workspaceId, issue.projectId, issue.typeId).pickable.length > 0;
  const cycles = useCycles(workspaceId, issue.projectId).data?.cycles ?? [];
  const milestones = useMilestones(workspaceId, issue.projectId).data?.milestones ?? [];
  return {
    typed,
    typeId: issue.typeId,
    delegateId: issue.delegateId,
    estimated: scale === 'time' ? issue.estimateMinutes !== null : issue.estimatePoints !== null,
    cycleId: issue.cycleId,
    boardCycles: cycles.length > 0,
    milestoneId: issue.milestoneId,
    boardMilestones: milestones.length > 0,
    releaseId: issue.releaseId,
    hasParent: issue.parent !== null,
    labels: issue.labelIds.length,
  };
}
