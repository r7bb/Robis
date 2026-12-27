'use client';

import {
  type BodyOf,
  boardColumns,
  checklistProgress,
  columnKeyOf,
  contracts,
  type IssueStatus,
  isAwaitingApproval,
} from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { type FormEvent, type ReactNode, useState } from 'react';
import { CommentThread } from '../../components/comment-thread.tsx';
import { DeleteButton } from '../../components/delete-button.tsx';
import { LinkedText } from '../../components/linked-text.tsx';
import { OverflowBar } from '../../components/overflow-bar.tsx';
import { ErrorState } from '../../components/ui/primitives.tsx';
import { call } from '../../lib/api.ts';
import { useShownMinutes } from '../../lib/estimate-scale.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { triageHref } from '../../lib/links.ts';
import { issueCommands } from '../../lib/page-commands.ts';
import { may } from '../../lib/permissions.ts';
import { forgetVisit } from '../../lib/recent-issues.ts';
import { remembered } from '../../lib/remembered.ts';
import { statusLabel } from '../../lib/status-names.ts';
import { useBoxSize } from '../../lib/use-box-size.ts';
import { workspaceQuery } from '../../lib/workspace-query.ts';
import { useBoardStates } from '../board/use-board-states.ts';
import { useCommands } from '../command/command-provider.tsx';
import { LinkedDecisions } from '../decisions/decision-parts.tsx';
import { HandToAgent } from '../handoffs/hand-to-agent.tsx';
import { HandoffStrip } from '../handoffs/handoff-strip.tsx';
import { useAskSaphaAbout } from '../sapha/panel/sapha-panel-provider.tsx';
import { noteTrashed } from '../trash/trashed-store.ts';
import { IssueProposals } from '../workflows/issue-proposals.tsx';
import { IssueAttachments } from './attachments.tsx';
import { AwaitingApproval } from './awaiting-approval.tsx';
import { BlockedBy } from './blocked-by.tsx';
import { CopyBranch } from './copy-branch.tsx';
import { CopyKey } from './copy-key.tsx';
import { CopyMarkdown } from './copy-markdown.tsx';
import { CustomerRequests } from './customer-requests.tsx';
import { ChecklistDescription } from './description-checklist.tsx';
import { DescriptionEditor } from './description-editor.tsx';
import { DuplicateIssue, useDuplicateIssue } from './duplicate-issue.tsx';
import { IssueFields } from './issue-fields.tsx';
import { IssueHistory } from './issue-history.tsx';
import { IssueInChat } from './issue-in-chat.tsx';
import { IssueProperties } from './issue-properties.tsx';
import { SubIssues } from './issue-tree.tsx';
import { DuplicateNotes, MarkDuplicateAction, useMarkDuplicate } from './mark-duplicate.tsx';
import { PropertiesFold } from './properties-fold.tsx';
import { FOLD_PROPERTIES_BELOW } from './properties-summary.ts';
import { PullRequests } from './pull-requests.tsx';
import { RelatedIssues } from './related-issues.tsx';
import { copyIssueLink, ShareIssue } from './share-issue.tsx';
import { StarIssue } from './star-issue.tsx';
import { TimeSpent } from './time-spent.tsx';
import { useOnIssueKey } from './use-issue-keys.ts';
import { useIssueLabelCommands } from './use-label-commands.ts';
import { useNoteVisit } from './use-note-visit.ts';
import { WatchIssue } from './watch-issue.tsx';

/**
 * The issue's two columns once it has the room: the title, its words and
 * the conversation on the left, its properties in a rail on the right that
 * stays in view while the left scrolls. Measured by the room the issue has,
 * not the window, so beside an open chat, and in the peek, it is one column
 * with the properties above the description, two to a line where they fit.
 */
const WIDE_FROM = 768;
const TWO_UP_FROM = FOLD_PROPERTIES_BELOW;

const WIDE = {
  layout: 'mt-3 grid grid-cols-[minmax(0,1fr)_18rem] grid-rows-[auto_1fr] gap-x-10',
  title: 'min-w-0 col-start-1 row-start-1',
  // Above the words beside it, so a menu opened in the rail (a reminder) is not drawn under them.
  rail: 'sticky top-6 z-10 col-start-2 row-span-2 row-start-1 self-start border-l border-line/60 pl-5',
  body: 'min-w-0 col-start-1 row-start-2',
};
const STACKED = {
  layout: 'mt-3',
  title: 'min-w-0',
  rail: 'mt-4 border-y border-line/60 py-2',
  body: 'min-w-0',
};

/**
 * Everything about one issue: its title, properties, labels, description,
 * sub-issues, images and comments. Shown as its own page and in the peek
 * over a board, which differ only in what is around it: `toolbar` is what
 * goes beside the actions, and `onDeleted` where to go once it is gone.
 * Neither listens for live changes itself; whoever shows it does.
 */
export function IssueDetail({
  workspaceId,
  issueId,
  lead,
  toolbar,
  actions,
  closer,
  showKey = false,
  onDeleted,
}: {
  workspaceId: string;
  issueId: string;
  /** At the start of the toolbar row (the page's way back to its board). */
  lead?: ReactNode;
  /** Beside the actions, never folded into More (who else is here). */
  toolbar?: ReactNode;
  /** Actions of the place it is shown in, first in the row and the last to fold into More. */
  actions?: ReactNode;
  /** At the very end, after the actions (the peek's close). */
  closer?: ReactNode;
  /** The key at the head of the toolbar, where nothing else shows it (the peek). */
  showKey?: boolean;
  /** The issue was deleted from here; its project, if known. */
  onDeleted: (projectId: string | null) => void;
}) {
  const queryClient = useQueryClient();
  const { t, locale } = useT();
  const [title, setTitle] = useState<string | null>(null);
  const [room, size] = useBoxSize<HTMLDivElement>();
  const marking = useMarkDuplicate(issueId);
  const width = size?.width ?? 0;
  const look = width >= WIDE_FROM ? WIDE : STACKED;

  const issueKey = ['issue', workspaceId, issueId] as const;

  const workspace = useQuery({
    ...workspaceQuery(workspaceId),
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
      // Said at the foot of whatever page comes next, with a way back.
      const key = issue.data?.issue.key;
      if (key) noteTrashed(workspaceId, [{ id: issueId, key }]);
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
  const askThis = useIssuePageCommands(workspaceId, issueId, data, (place) => update.mutate(place));
  useIssueLabelCommands(workspaceId, issueId, data);
  // A board estimating in points keeps any minutes out of sight, here too.
  const shownMinutes = useShownMinutes(workspaceId, data);

  if (issue.isError) return <ErrorState message={(issue.error as Error).message} locale={locale} />;

  return (
    // The room the issue has decides its columns (see WIDE_FROM).
    <div ref={room}>
      <div className="flex min-w-0 items-center gap-2">
        {lead ? <div className="min-w-0 shrink">{lead}</div> : null}
        {showKey && data ? <CopyKey issueKey={data.key} /> : null}
        {toolbar}
        <OverflowBar label={t('issue.actions')} moreLabel={t('issue.moreActions')}>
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
              <MarkDuplicateAction marking={marking} issue={data} canEdit={canEdit} />
              <HandToAgent
                workspaceId={workspaceId}
                issueId={issueId}
                canEdit={canEdit}
                canManageAgents={may(role, 'manageAgents')}
              />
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
          {/* Last, so it is the first to fold into More when room is short. */}
          {data ? (
            <DeleteButton
              allowed={canDelete}
              kind="issue"
              name={`${data.key} · ${data.title}`}
              outcome={t('issue.deleteOutcome')}
              cascade={t('issue.deleteCascade')}
              menuLabel={t('issue.delete')}
              onConfirm={() => remove.mutateAsync()}
            />
          ) : null}
        </OverflowBar>
        {closer}
      </div>

      {data ? (
        <DuplicateNotes
          workspaceId={workspaceId}
          issueId={issueId}
          issue={data}
          canEdit={canEdit}
          marking={marking}
        />
      ) : null}

      {data?.triageEnteredAt ? (
        <WaitingInTriage workspaceId={workspaceId} projectId={data.projectId} />
      ) : null}

      <IssueProposals workspaceId={workspaceId} issueId={issueId} />

      <HandoffStrip workspaceId={workspaceId} issueId={issueId} canEdit={canEdit} />

      {data && isAwaitingApproval(data) ? (
        <AwaitingApproval
          workspaceId={workspaceId}
          issueId={issueId}
          askedAt={String(data.approvalAskedAt)}
        />
      ) : null}

      {data && (
        <div className={look.layout}>
          <div className={look.title}>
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
          </div>

          <section aria-label={t('issue.properties')} className={look.rail}>
            <PropertiesFold
              folded={look === STACKED && width < FOLD_PROPERTIES_BELOW}
              issue={data}
              members={members.data?.members}
            >
              <IssueProperties
                workspaceId={workspaceId}
                issueId={issueId}
                issue={data}
                role={role}
                members={members.data?.members}
                twoUp={look === STACKED && width >= TWO_UP_FROM}
                onPatch={(patch) => update.mutate(patch)}
                onDue={(dueOn) => update.mutateAsync({ dueOn })}
              />
            </PropertiesFold>
            <IssueFields
              workspaceId={workspaceId}
              projectId={data.projectId}
              typeId={data.typeId}
              values={data.fields}
              role={role}
              members={members.data?.members}
              onChange={(fieldId, value) => update.mutate({ fields: { [fieldId]: value } })}
            />
            {update.isError && (
              <p role="alert" className="mt-2 px-2 text-sm text-danger-soft">
                {(update.error as Error).message}
              </p>
            )}
          </section>

          <div className={look.body}>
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

            <section aria-labelledby={blockedById(issueId)} className="mt-6">
              <h2 id={blockedById(issueId)} className="mb-2 text-sm font-semibold text-content">
                {t('issue.blockedBy')}
              </h2>
              <BlockedBy
                workspaceId={workspaceId}
                issueId={issueId}
                projectId={data.projectId}
                canEdit={canEdit}
                dueOn={data.dueOn}
                ownKey={data.key}
              />
            </section>

            <section aria-labelledby={`issue-related-${issueId}`} className="mt-6">
              <h2
                id={`issue-related-${issueId}`}
                className="mb-2 text-sm font-semibold text-content"
              >
                {t('issue.relatedTo')}
              </h2>
              <RelatedIssues
                workspaceId={workspaceId}
                issueId={issueId}
                canEdit={canEdit}
                ownKey={data.key}
              />
            </section>

            <section aria-labelledby={`issue-customers-${issueId}`} className="mt-6">
              <h2
                id={`issue-customers-${issueId}`}
                className="mb-2 text-sm font-semibold text-content"
              >
                {t('issue.requestedBy')}
              </h2>
              <CustomerRequests workspaceId={workspaceId} issueId={issueId} canEdit={canEdit} />
            </section>

            <AlsoAskedFor workspaceId={workspaceId} copies={data.copies} />

            <TimeSpent
              workspaceId={workspaceId}
              issueId={issueId}
              role={role}
              estimateMinutes={shownMinutes}
            />

            <IssueAttachments workspaceId={workspaceId} issueId={issueId} role={role} />

            <PullRequests workspaceId={workspaceId} issueId={issueId} />

            <LinkedDecisions
              workspaceId={workspaceId}
              kind="issue"
              refId={issueId}
              mayRecord={may(role, 'recordDecision')}
            />

            <CommentThread
              workspaceId={workspaceId}
              issueId={issueId}
              canComment={role !== undefined}
              canPin={canEdit}
            />

            <IssueInChat workspaceId={workspaceId} issueId={issueId} issueKey={data.key} />

            <IssueHistory workspaceId={workspaceId} issueId={issueId} />
          </div>
        </div>
      )}
    </div>
  );
}

/** The Blocked by heading's id: the peek and the page may both hold one. */
function blockedById(issueId: string): string {
  return `issue-blocked-by-${issueId}`;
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
 * sometimes a form reads better named than inlined. When it can be edited,
 * the heading holds a button rather than becoming one: a heading given a
 * button's role stops being a heading to a screen reader.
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
  const { t } = useT();
  if (draft === null) {
    return (
      <h1
        id={id}
        // Where a card's title flies to as it opens (issue-morph.ts).
        data-morph-title
        className="break-words text-xl font-medium tracking-tight text-content"
      >
        {canEdit ? (
          // A button inside the heading, never a heading turned into a
          // button, so it is still the page's heading to a screen reader.
          // A guest gets the plain heading.
          <button
            type="button"
            onClick={onStart}
            title={t('issue.editTitle')}
            className="-mx-1 w-[calc(100%+0.5rem)] cursor-text break-words rounded-md px-1 text-left transition-colors hover:bg-content/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
          >
            {title}
          </button>
        ) : (
          title
        )}
      </h1>
    );
  }

  const save = (event: FormEvent) => {
    event.preventDefault();
    onSave(draft.trim());
  };

  return (
    <form onSubmit={save}>
      <input
        // biome-ignore lint/a11y/noAutofocus: this input only exists because the user just clicked the title to edit it, so focus is where they are already looking.
        autoFocus
        value={draft}
        onChange={(event) => onChange(event.target.value)}
        onBlur={save}
        aria-label={t('issue.titleLabel')}
        className="-mx-1 w-[calc(100%+0.5rem)] rounded-md border border-line bg-raised px-1 text-xl font-medium tracking-tight text-content outline-none transition focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60"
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
  const { t } = useT();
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
        <section className="mt-6">
          <h2 className="mb-2 text-sm font-semibold text-content">{t('issue.description')}</h2>
          <button
            type="button"
            onClick={() => setDraft('')}
            className="-mx-3 block w-[calc(100%+1.5rem)] cursor-text rounded-lg px-3 py-2 text-left text-sm text-faint transition-colors hover:bg-content/5"
          >
            {t('issue.addDescription')}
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
  const { t } = useT();
  return (
    <section className="mt-6">
      <div className="mb-2 flex items-center gap-3">
        <h2 className="text-sm font-semibold text-content">{t('issue.description')}</h2>
        {canEdit ? (
          <button
            type="button"
            onClick={onEdit}
            className="-mr-2 ml-auto rounded px-2 py-0.5 text-xs text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
          >
            {t('issue.edit')}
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

/**
 * How many others asked for this, by the copies marked as its duplicates,
 * in triage or from their own page: a plain measure of demand, each copy
 * linked to who asked and how.
 */
function AlsoAskedFor({
  workspaceId,
  copies,
}: {
  workspaceId: string;
  copies: readonly { id: string; key: string; title: string }[];
}) {
  const { plural } = useT();
  if (copies.length === 0) return null;
  return (
    <section aria-labelledby="also-asked" className="mt-6">
      <h2 id="also-asked" className="text-xs font-medium text-muted">
        {plural('issue.askedFor', copies.length)}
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
  const { t } = useT();
  return (
    <p className="mt-3 rounded-md border border-line bg-raised px-3 py-2 text-sm text-muted">
      {t('issue.inTriage')}{' '}
      <Link
        href={triageHref(workspaceId, projectId)}
        className="rounded text-content underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
      >
        {t('issue.openTriage')}
      </Link>
    </p>
  );
}

/**
 * Opens Sapha's panel about this issue, so a question about "this" names it.
 * Shown only where Sapha can answer: with assistance off it could only say so.
 */
function AskSaphaAbout({ onAsk }: { onAsk: () => void }) {
  const { t } = useT();
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={onAsk}
      className="rounded px-2 py-1 text-xs text-muted transition-colors hover:bg-surface hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
    >
      {t('issue.askSapha')}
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
  data: { key: string; status: IssueStatus; stateId: string | null; projectId: string } | undefined,
  move: (place: { status: IssueStatus; stateId?: string | null }) => void,
): (() => void) | undefined {
  const askAbout = useAskSaphaAbout(workspaceId);
  // Its board's columns, its own statuses among them, to move it to by name.
  const columns = boardColumns(useBoardStates(workspaceId, data?.projectId).states);
  const askThis = askAbout && data ? () => askAbout(data.key) : undefined;
  const duplicate = useDuplicateIssue(workspaceId, issueId);
  const { locale } = useT();
  useCommands(
    data
      ? issueCommands({
          issueKey: data.key,
          status: data.status,
          statusLabel: (status) => statusLabel(status, locale),
          locale,
          setStatus: (status) => move({ status }),
          columns,
          current: columnKeyOf(data, columns),
          setColumn: (column) => move({ status: column.status, stateId: column.stateId }),
          askSapha: askThis,
          copyLink: () => void copyIssueLink(workspaceId, issueId),
          duplicate: () => duplicate.mutate(),
        })
      : [],
  );
  return askThis;
}
