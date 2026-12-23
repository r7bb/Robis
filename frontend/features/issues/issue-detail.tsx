'use client';

import {
  BOARD_COLUMNS,
  type BodyOf,
  contracts,
  ISSUE_PRIORITIES,
  type IssuePriority,
  type IssueStatus,
  isClosed,
} from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { type FormEvent, type ReactNode, useState } from 'react';
import { CommentThread } from '../../components/comment-thread.tsx';
import { DeleteButton } from '../../components/delete-button.tsx';
import { LinkedText } from '../../components/linked-text.tsx';
import { OverflowBar } from '../../components/overflow-bar.tsx';
import { AgentBadge, ErrorState } from '../../components/ui/primitives.tsx';
import { call } from '../../lib/api.ts';
import { localToday } from '../../lib/due-date.ts';
import { triageHref } from '../../lib/links.ts';
import { issueCommands } from '../../lib/page-commands.ts';
import { may } from '../../lib/permissions.ts';
import { forgetVisit } from '../../lib/recent-issues.ts';
import { remembered } from '../../lib/remembered.ts';
import { STATUS_NAMES } from '../../lib/status-names.ts';
import { pickerName } from '../../lib/time-off.ts';
import { useCommands } from '../command/command-provider.tsx';
import { CyclePicker } from '../cycles/cycle-picker.tsx';
import { ReleasePicker } from '../releases/release-picker.tsx';
import { RemindMe } from '../reminders/remind-me.tsx';
import { useAskSaphaAbout } from '../sapha/panel/sapha-panel-provider.tsx';
import { SaveAsTemplate } from '../templates/save-as-template.tsx';
import { IssueProposals } from '../workflows/issue-proposals.tsx';
import { AssignMeKey, PriorityKey } from './assign-me-key.tsx';
import { IssueAttachments } from './attachments.tsx';
import { BlockedBy } from './blocked-by.tsx';
import { checklistProgress } from './checklist.ts';
import { CopyBranch } from './copy-branch.tsx';
import { CopyKey } from './copy-key.tsx';
import { CopyMarkdown } from './copy-markdown.tsx';
import { ChecklistDescription } from './description-checklist.tsx';
import { DescriptionEditor } from './description-editor.tsx';
import { DueAndWaiting } from './due-and-waiting.tsx';
import { DuplicateIssue, useDuplicateIssue } from './duplicate-issue.tsx';
import { EstimateField } from './estimate-field.tsx';
import { IssueHistory } from './issue-history.tsx';
import { IssueInChat } from './issue-in-chat.tsx';
import { ParentPicker, SubIssues } from './issue-tree.tsx';
import { LabelPicker } from './label-picker.tsx';
import { PullRequests } from './pull-requests.tsx';
import { copyIssueLink, ShareIssue } from './share-issue.tsx';
import { StarIssue } from './star-issue.tsx';
import { StatusSince } from './status-since.tsx';
import { TimeSpent } from './time-spent.tsx';
import { useOnIssueKey } from './use-issue-keys.ts';
import { useIssueLabelCommands } from './use-label-commands.ts';
import { useNoteVisit } from './use-note-visit.ts';
import { WatchIssue } from './watch-issue.tsx';

/**
 * Everything about one issue: its title, fields, labels, description,
 * sub-issues, images and comments. Shown as its own page and in the peek
 * over a board, which differ only in what is around it: `toolbar` is what
 * goes beside the delete control, and `onDeleted` where to go once it is
 * gone. Neither listens for live changes itself; whoever shows it does.
 */
export function IssueDetail({
  workspaceId,
  issueId,
  toolbar,
  actions,
  closer,
  showKey = false,
  onDeleted,
}: {
  workspaceId: string;
  issueId: string;
  /** Beside the actions, never folded into More (who else is here). */
  toolbar?: ReactNode;
  /** Actions of the place it is shown in, first in the row and the last to fold into More. */
  actions?: ReactNode;
  /** At the very end, after Delete (the peek's close). */
  closer?: ReactNode;
  /** The key at the head of the toolbar, where nothing else shows it (the peek). */
  showKey?: boolean;
  /** The issue was deleted from here; its project, if known. */
  onDeleted: (projectId: string | null) => void;
}) {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState<string | null>(null);

  const issueKey = ['issue', workspaceId, issueId] as const;

  const workspace = useQuery({
    queryKey: ['workspace', workspaceId],
    queryFn: remembered(`workspace:${workspaceId}`, () =>
      call(contracts['workspaces.get'], { params: { workspaceId } }),
    ),
  });

  const issue = useQuery({
    queryKey: issueKey,
    queryFn: remembered(`issue:${issueId}`, () =>
      call(contracts['issues.get'], { params: { workspaceId, issueId } }),
    ),
  });

  const members = useQuery({
    queryKey: ['members', workspaceId],
    queryFn: remembered(`members:${workspaceId}`, () =>
      call(contracts['members.list'], { params: { workspaceId } }),
    ),
  });

  const update = useMutation({
    mutationFn: (patch: BodyOf<(typeof contracts)['issues.update']>) =>
      call(contracts['issues.update'], { params: { workspaceId, issueId }, body: patch }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: issueKey }),
  });

  const remove = useMutation({
    mutationFn: () => call(contracts['issues.delete'], { params: { workspaceId, issueId } }),
    onSuccess: () => {
      forgetVisit(workspaceId, issueId);
      // The view is about to 404, so leave before invalidating.
      onDeleted(issue.data?.issue.projectId ?? null);
      queryClient.invalidateQueries({ queryKey: ['issue', workspaceId] });
    },
  });

  const data = issue.data?.issue;
  const role = workspace.data?.workspace.role;
  // The same checks the palette makes for its commands (C2).
  useNoteVisit(workspaceId, issueId, data?.key, data?.title);
  const canEdit = may(role, 'editIssue');
  const canDelete = may(role, 'deleteIssue');
  const askThis = useIssuePageCommands(workspaceId, issueId, data, (status) =>
    update.mutate({ status }),
  );
  useIssueLabelCommands(workspaceId, issueId, data);

  if (issue.isError) return <ErrorState message={(issue.error as Error).message} />;

  return (
    <>
      <div className="flex min-w-0 items-center justify-end gap-2">
        {showKey && data ? <CopyKey issueKey={data.key} /> : null}
        {toolbar}
        <OverflowBar label="issue actions">
          {actions}
          {data ? (
            <>
              <WatchIssue workspaceId={workspaceId} issueId={issueId} />
              <StarIssue workspaceId={workspaceId} issueId={issueId} />
              <ShareIssue
                workspaceId={workspaceId}
                issueId={issueId}
                issueKey={data.key}
                title={data.title}
              />
              <DuplicateIssue workspaceId={workspaceId} issueId={issueId} allowed={canEdit} />
              <CopyBranch issueKey={data.key} title={data.title} />
              <CopyMarkdown
                workspaceId={workspaceId}
                issueId={issueId}
                issueKey={data.key}
                title={data.title}
              />
            </>
          ) : null}
          {askThis ? <AskSaphaAbout onAsk={askThis} /> : null}
        </OverflowBar>

        {data && (
          <DeleteButton
            allowed={canDelete}
            kind="issue"
            name={`${data.key} · ${data.title}`}
            cascade="Comments on this issue are deleted with it."
            onConfirm={() => remove.mutateAsync()}
          />
        )}
        {closer}
      </div>

      {data?.triageEnteredAt ? (
        <WaitingInTriage workspaceId={workspaceId} projectId={data.projectId} />
      ) : null}

      <IssueProposals workspaceId={workspaceId} issueId={issueId} />

      {data && (
        <>
          <EditableTitle
            id={issueTitleId(issueId)}
            title={data.title}
            draft={title}
            canEdit={canEdit}
            onStart={() => setTitle(data.title)}
            onChange={setTitle}
            onSave={(next) => {
              if (next && next !== data.title) update.mutate({ title: next });
              setTitle(null);
            }}
          />

          {/* Two to a row on a phone, so the fields are not a long column;
              those holding a box and a button keep a row to themselves. */}
          <dl className="mt-6 grid grid-cols-2 gap-x-3 gap-y-4 rounded-xl border border-line/60 bg-raised/50 p-4 shadow-card sm:grid-cols-3">
            <Field label="Status">
              <Select
                label="Status"
                value={data.status}
                disabled={!canEdit}
                onChange={(value) => update.mutate({ status: value as IssueStatus })}
                options={BOARD_COLUMNS.map((status) => ({
                  value: status,
                  label: STATUS_NAMES[status],
                }))}
              />
              <StatusSince
                since={data.statusSince}
                status={data.status}
                earlier={data.statusTimes}
              />
            </Field>

            <Field label="Priority">
              <PriorityKey
                canEdit={canEdit}
                priority={data.priority}
                onPriority={(priority) => update.mutate({ priority })}
              />
              <Select
                label="Priority"
                value={data.priority}
                disabled={!canEdit}
                onChange={(value) => update.mutate({ priority: value as IssuePriority })}
                options={ISSUE_PRIORITIES.map((priority) => ({
                  value: priority,
                  // Cased here, not by CSS, which would change people's names too.
                  label: priority.charAt(0) + priority.slice(1).toLowerCase(),
                }))}
              />
            </Field>

            <Field label="Assignee">
              <AssignMeKey
                canEdit={canEdit}
                assigneeId={data.assigneeId}
                onAssign={(assigneeId) => update.mutate({ assigneeId })}
              />
              <Select
                label="Assignee"
                value={data.assigneeId ?? ''}
                disabled={!canEdit}
                onChange={(value) => update.mutate({ assigneeId: value || null })}
                options={[
                  { value: '', label: 'Unassigned' },
                  // A person answers for the work; an agent is its delegate at most.
                  ...(members.data?.members ?? [])
                    .filter((member) => member.kind === 'human')
                    .map((member) => ({
                      value: member.userId,
                      label: pickerName(member, localToday()),
                    })),
                ]}
              />
            </Field>

            <Field label="Due">
              <DueAndWaiting
                workspaceId={workspaceId}
                issueId={issueId}
                dueOn={data.dueOn}
                finished={isClosed(data.status)}
                canEdit={canEdit}
                onChange={(dueOn) => update.mutateAsync({ dueOn })}
                assignee={members.data?.members.find((m) => m.userId === data.assigneeId)}
              />
            </Field>

            <Field label="Estimate">
              <EstimateField
                estimateMinutes={data.estimateMinutes}
                canEdit={canEdit}
                onChange={(estimateMinutes) => update.mutate({ estimateMinutes })}
              />
            </Field>

            <Field label="Cycle">
              <CyclePicker
                workspaceId={workspaceId}
                projectId={data.projectId}
                value={data.cycleId}
                canEdit={canEdit}
                onChange={(cycleId) => update.mutate({ cycleId })}
              />
            </Field>

            <Field label="Release">
              <ReleasePicker
                workspaceId={workspaceId}
                value={data.releaseId}
                canEdit={canEdit}
                onChange={(releaseId) => update.mutate({ releaseId })}
              />
            </Field>

            <Field label="Reminder">
              <RemindMe workspaceId={workspaceId} about="issue" id={issueId} />
            </Field>

            <Field label="Blocked by" wide>
              <BlockedBy
                workspaceId={workspaceId}
                issueId={issueId}
                canEdit={canEdit}
                dueOn={data.dueOn}
              />
            </Field>

            <Field label="Part of" wide>
              <ParentPicker
                workspaceId={workspaceId}
                projectId={data.projectId}
                issueId={issueId}
                parent={data.parent}
                subIssues={data.children}
                canEdit={canEdit}
                onChange={(parentId) => update.mutate({ parentId })}
              />
            </Field>

            {may(role, 'newIssue') ? (
              <Field label="Template">
                <SaveAsTemplate workspaceId={workspaceId} issue={data} />
              </Field>
            ) : null}

            {data.delegateId && (
              <Field label="Delegate">
                <span className="flex items-center gap-2 py-1.5 text-sm text-content">
                  {members.data?.members.find((m) => m.userId === data.delegateId)?.name ??
                    'A removed agent'}
                  <AgentBadge />
                </span>
              </Field>
            )}
          </dl>

          <div className="mt-4">
            <p className="mb-1 text-xs font-medium text-muted">Labels</p>
            <LabelPicker
              workspaceId={workspaceId}
              issueId={issueId}
              current={data.labelIds}
              canEdit={canEdit}
            />
          </div>

          {update.isError && (
            <p role="alert" className="mt-3 text-sm text-danger-soft">
              {(update.error as Error).message}
            </p>
          )}

          <Description
            value={data.description}
            canEdit={canEdit}
            onSave={(next) => update.mutate({ description: next })}
          />

          <SubIssues
            workspaceId={workspaceId}
            projectId={data.projectId}
            issueId={issueId}
            parent={data.parent}
            items={data.children}
            canEdit={may(role, 'newIssue')}
            description={data.description}
            canMakeFromList={may(role, 'newIssue')}
          />

          <AlsoAskedFor workspaceId={workspaceId} copies={data.copies} />

          <TimeSpent
            workspaceId={workspaceId}
            issueId={issueId}
            role={role}
            estimateMinutes={data.estimateMinutes}
          />

          <IssueAttachments workspaceId={workspaceId} issueId={issueId} role={role} />

          <PullRequests workspaceId={workspaceId} issueId={issueId} />

          <CommentThread
            workspaceId={workspaceId}
            issueId={issueId}
            canComment={role !== undefined}
            canPin={canEdit}
          />

          <IssueInChat workspaceId={workspaceId} issueId={issueId} issueKey={data.key} />

          <IssueHistory workspaceId={workspaceId} issueId={issueId} />
        </>
      )}
    </>
  );
}

/** The title heading's id, so a dialog showing the issue can be named by it. */
export function issueTitleId(issueId: string): string {
  return `issue-title-${issueId}`;
}

/**
 * Click-to-edit heading.
 *
 * Extracted from the page because the two states plus the permission check
 * are most of its branching, and a heading that is sometimes a button and
 * sometimes a form reads better named than inlined.
 */
function EditableTitle({
  id,
  title,
  draft,
  canEdit,
  onStart,
  onChange,
  onSave,
}: {
  id: string;
  title: string;
  /** Null when not editing; the in-progress text otherwise. */
  draft: string | null;
  canEdit: boolean;
  onStart: () => void;
  onChange: (value: string) => void;
  onSave: (value: string) => void;
}) {
  if (draft === null) {
    return (
      <h1
        id={id}
        className={[
          'mt-4 break-words text-2xl font-semibold tracking-tight text-content',
          canEdit ? 'cursor-text rounded-md px-1 -mx-1 transition-colors hover:bg-content/5' : '',
        ].join(' ')}
        onClick={() => canEdit && onStart()}
        onKeyDown={(event) => {
          if (canEdit && event.key === 'Enter') onStart();
        }}
        // Only interactive when editable, so a guest gets a plain heading.
        {...(canEdit ? { role: 'button', tabIndex: 0 } : {})}
      >
        {title}
      </h1>
    );
  }

  const save = (event: FormEvent) => {
    event.preventDefault();
    onSave(draft.trim());
  };

  return (
    <form onSubmit={save} className="mt-4">
      <input
        // biome-ignore lint/a11y/noAutofocus: this input only exists because the user just clicked the title to edit it, so focus is where they are already looking.
        autoFocus
        value={draft}
        onChange={(event) => onChange(event.target.value)}
        onBlur={save}
        aria-label="Issue title"
        className="w-full rounded-md border border-line bg-raised px-3 py-2 text-2xl font-semibold text-content outline-none transition focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60"
      />
    </form>
  );
}

/**
 * The issue description.
 *
 * Explicit Save and Cancel rather than the title's save-on-blur. A title is a
 * line you retype; a description is paragraphs, and losing them because focus
 * moved is a different class of mistake. Ctrl/Cmd+Enter saves and Escape
 * cancels, so the mouse is optional either way.
 *
 * Text is stored and rendered verbatim -- no Markdown. Claiming to render
 * Markdown and then only handling some of it is worse than plainly not doing
 * it, and the one thing people actually rely on, line breaks, is preserved.
 * Web addresses are links, found by splitting the text, never by parsing it.
 * The one exception is a checklist (`- [ ] item`), shown as boxes to tick,
 * as GitHub and Linear do, since ticking is what such a list is for.
 */
function Description({
  value,
  canEdit,
  onSave,
}: {
  value: string | null;
  canEdit: boolean;
  onSave: (value: string | null) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  // E on the issue: straight to its words, ready to change.
  useOnIssueKey('edit-description', () => {
    if (canEdit && draft === null) setDraft(value ?? '');
  });

  if (draft === null) {
    const empty = !value?.trim();

    // Nothing to show and no right to add it: render nothing rather than an
    // empty box a guest cannot act on.
    if (empty && !canEdit) return null;
    // A checklist in it: boxes to tick in place, and Edit for the words.
    if (value && checklistProgress(value)) {
      return (
        <ChecklistDescription
          value={value}
          canEdit={canEdit}
          onToggle={onSave}
          onEdit={() => setDraft(value)}
        />
      );
    }

    if (empty) {
      return (
        <section className="mt-8">
          <h2 className="mb-2 text-sm font-semibold text-content">Description</h2>
          <button
            type="button"
            onClick={() => setDraft('')}
            className="-mx-3 block w-[calc(100%+1.5rem)] cursor-text rounded-lg px-3 py-2 text-left text-sm text-faint transition-colors hover:bg-content/5"
          >
            Add a description…
          </button>
        </section>
      );
    }

    return <DescriptionText value={value ?? ''} canEdit={canEdit} onEdit={() => setDraft(value)} />;
  }

  const commit = () => {
    const trimmed = draft.trim();
    // An emptied description is null, not "", so the column holds one
    // representation of "absent" rather than two that sort differently.
    onSave(trimmed === '' ? null : trimmed);
    setDraft(null);
  };

  return (
    <DescriptionEditor
      draft={draft}
      changed={draft !== (value ?? '')}
      onChange={setDraft}
      onCommit={commit}
      onCancel={() => setDraft(null)}
    />
  );
}

/**
 * A written description, its web addresses links that open in a new tab.
 * Edit sits by the heading, as on a checklist, because a link cannot live
 * inside a button; a click on the words (not on a link) edits too.
 */
function DescriptionText({
  value,
  canEdit,
  onEdit,
}: {
  value: string;
  canEdit: boolean;
  onEdit: () => void;
}) {
  return (
    <section className="mt-8">
      <div className="mb-2 flex items-center gap-3">
        <h2 className="text-sm font-semibold text-content">Description</h2>
        {canEdit ? (
          <button
            type="button"
            onClick={onEdit}
            className="-mr-2 ml-auto rounded px-2 py-0.5 text-xs text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
          >
            Edit
          </button>
        ) : null}
      </div>
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: a mouse shortcut only; the Edit button above is the keyboard way in */}
      {/* biome-ignore lint/a11y/noStaticElementInteractions: as above, Edit is the control */}
      <div
        data-description-text=""
        onClick={canEdit ? () => editUnlessSelecting(onEdit) : undefined}
        className={`-mx-3 whitespace-pre-wrap break-words rounded-md px-3 py-2 text-sm text-muted ${
          canEdit ? 'cursor-text hover:bg-raised' : ''
        }`}
      >
        <LinkedText text={value} />
      </div>
    </section>
  );
}

/** Picking out words to copy is not a request to edit them. */
function editUnlessSelecting(onEdit: () => void) {
  if (window.getSelection()?.isCollapsed === false) return;
  onEdit();
}

function Field({
  label,
  wide = false,
  children,
}: {
  label: string;
  /** A row of its own on a phone, for a field with a box and a button. */
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className={wide ? 'col-span-2 min-w-0 sm:col-span-1' : 'min-w-0'}>
      <dt className="mb-1 text-xs font-medium text-muted">{label}</dt>
      <dd>{children}</dd>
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
  /** Its name for assistive technology: the field's own heading (C9). */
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
      className="w-full rounded-md border border-line bg-raised px-2 py-1.5 text-sm text-content outline-none transition focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-60"
    >
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}

/**
 * Opens Sapha's panel about this issue, so a question about "this" names it.
 * Shown only where Sapha can answer: with assistance off it could only say so.
 */
/**
 * How many others asked for this, by the copies triage folded into it: a
 * plain measure of demand, each copy linked to who asked and how.
 */
function AlsoAskedFor({
  workspaceId,
  copies,
}: {
  workspaceId: string;
  copies: readonly { id: string; key: string; title: string }[];
}) {
  if (copies.length === 0) return null;
  return (
    <section aria-labelledby="also-asked" className="mt-6">
      <h2 id="also-asked" className="text-xs font-medium text-muted">
        {copies.length === 1 ? 'Asked for once more' : `Asked for ${copies.length} more times`}
      </h2>
      <ul className="mt-2 space-y-1">
        {copies.map((copy) => (
          <li key={copy.id} className="flex items-baseline gap-2 text-sm">
            <Link
              href={`/workspaces/${workspaceId}/issues/${copy.id}`}
              className="shrink-0 rounded font-mono text-xs text-faint hover:text-content hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
            >
              {copy.key}
            </Link>
            <span className="min-w-0 truncate text-content">{copy.title}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * An issue still in its board's triage inbox: its words may be edited here,
 * but whether it reaches the board, and with whom, is decided in triage.
 */
function WaitingInTriage({ workspaceId, projectId }: { workspaceId: string; projectId: string }) {
  return (
    <p className="mt-3 rounded-md border border-line bg-raised px-3 py-2 text-sm text-muted">
      Waiting in triage. Its status, assignee, cycle and release are set when someone accepts it.{' '}
      <Link
        href={triageHref(workspaceId, projectId)}
        className="rounded text-content underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
      >
        Open triage
      </Link>
    </p>
  );
}

function AskSaphaAbout({ onAsk }: { onAsk: () => void }) {
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={onAsk}
      className="rounded px-2 py-1 text-xs text-muted transition-colors hover:bg-surface hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
    >
      Ask Sapha
    </button>
  );
}

/**
 * What the issue page adds to the palette: its status, copying its link,
 * and asking Sapha about it where Sapha can answer. Returns that ask, for the button too.
 */
function useIssuePageCommands(
  workspaceId: string,
  issueId: string,
  data: { key: string; status: IssueStatus } | undefined,
  setStatus: (status: IssueStatus) => void,
): (() => void) | undefined {
  const askAbout = useAskSaphaAbout(workspaceId);
  const askThis = askAbout && data ? () => askAbout(data.key) : undefined;
  const duplicate = useDuplicateIssue(workspaceId, issueId);
  useCommands(
    data
      ? issueCommands({
          issueKey: data.key,
          status: data.status,
          statusLabel: (status) => STATUS_NAMES[status],
          setStatus,
          askSapha: askThis,
          copyLink: () => void copyIssueLink(workspaceId, issueId),
          duplicate: () => duplicate.mutate(),
        })
      : [],
  );
  return askThis;
}
