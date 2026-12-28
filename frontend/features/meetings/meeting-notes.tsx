'use client';

import {
  contracts,
  type DecisionLine,
  decisionLineAt,
  type FollowUp,
  followUpsIn,
  MEETING_NOTES_MAX_LENGTH,
  markDecisionLine,
  markFollowUp,
} from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';
import { ApiError, call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { issueHref } from '../../lib/links.ts';
import { RecordDecisionForm } from './record-decision.tsx';

/**
 * A meeting's notes, opened from its card: read by anyone who may see the
 * meeting, written by whoever is in it. Checklist, TODO and Action lines are
 * follow-ups; Make an issue files one and ticks its line with the key, so
 * it is done once. Record decision proposes a decision from the caret's
 * line (or the words selected), with the meeting as its source, and ends
 * that line with the decision's key. A save over someone else's since is
 * refused, with what was written kept on screen to copy.
 */
export function MeetingNotes({
  workspaceId,
  meetingId,
  mayRecordDecision = false,
}: {
  workspaceId: string;
  meetingId: string;
  /** Whether the reader may propose decisions here, as on the decision pages. */
  mayRecordDecision?: boolean;
}) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const fieldId = useId();
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="-ml-2 mt-1 rounded-md px-2 py-1 text-xs text-muted transition-colors hover:bg-content/5 hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
      >
        {t('meeting.notes')}
      </button>
    );
  }
  return (
    <NotesEditor
      workspaceId={workspaceId}
      meetingId={meetingId}
      fieldId={fieldId}
      mayRecordDecision={mayRecordDecision}
      onClose={() => setOpen(false)}
    />
  );
}

function useNotes(workspaceId: string, meetingId: string) {
  const queryClient = useQueryClient();
  const key = ['meeting-notes', workspaceId, meetingId];
  const notes = useQuery({
    queryKey: key,
    queryFn: () => call(contracts['meetings.notes'], { params: { workspaceId, meetingId } }),
  });
  const save = useMutation({
    mutationFn: (text: string) =>
      call(contracts['meetings.saveNotes'], {
        params: { workspaceId, meetingId },
        body: { notes: text, basedOn: notes.data?.updatedAt ?? null },
      }),
    onSuccess: (saved) => queryClient.setQueryData(key, saved),
  });
  return { notes, save, reload: () => queryClient.invalidateQueries({ queryKey: key }) };
}

function NotesEditor({
  workspaceId,
  meetingId,
  fieldId,
  mayRecordDecision,
  onClose,
}: {
  workspaceId: string;
  meetingId: string;
  fieldId: string;
  mayRecordDecision: boolean;
  onClose: () => void;
}) {
  const { t } = useT();
  const { notes, save, reload } = useNotes(workspaceId, meetingId);
  const [draft, setDraft] = useState<string | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  // The line a decision is being recorded from; 'none' when the caret was on a blank line.
  const [recording, setRecording] = useState<DecisionLine | 'none' | null>(null);
  const stored = notes.data?.notes ?? '';
  const text = draft ?? stored;
  const changed = draft !== null && draft !== stored;

  // Saved: the draft is the notes now.
  useEffect(() => {
    if (save.isSuccess) setDraft(null);
  }, [save.isSuccess]);

  if (notes.isPending)
    return <p className="mt-2 text-xs text-faint">{t('meeting.notesLoading')}</p>;
  if (notes.isError)
    return <p className="mt-2 text-xs text-danger-soft">{t('meeting.notesFailed')}</p>;
  const canEdit = notes.data.canEdit;

  function startRecording() {
    const box = field.current;
    const at = box ? [box.selectionStart, box.selectionEnd] : [text.length, text.length];
    setRecording(decisionLineAt(text, at[0]!, at[1]!) ?? 'none');
  }

  // Made: its line carries the key, saved with the notes as they are now.
  // Read from the field, not this render: words typed while the decision
  // was being made are kept.
  function recorded(from: DecisionLine, key: string) {
    setRecording(null);
    if (!canEdit) return;
    const now = field.current?.value ?? text;
    const marked = markDecisionLine(now, from, key);
    if (marked === now) return;
    setDraft(marked);
    save.mutate(marked);
  }

  return (
    <div className="mt-3 basis-full space-y-2 rounded-lg border border-line/70 bg-surface p-3">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={fieldId} className="text-xs font-medium text-muted">
          {t('meeting.notes')}
        </label>
        <button type="button" onClick={onClose} className="text-xs text-faint hover:text-content">
          {t('meeting.close')}
        </button>
      </div>
      <textarea
        ref={field}
        id={fieldId}
        value={text}
        readOnly={!canEdit}
        onChange={(event) => setDraft(event.target.value)}
        maxLength={MEETING_NOTES_MAX_LENGTH}
        placeholder={canEdit ? t('meeting.notesPlaceholder') : ''}
        className="min-h-28 w-full resize-y rounded-md border border-line bg-raised px-2.5 py-2 text-sm text-content outline-none placeholder:text-faint focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60"
      />
      <SaveBar
        canEdit={canEdit}
        changed={changed}
        saving={save.isPending}
        savedBy={notes.data.updatedAt ? (notes.data.updatedByName ?? t('meeting.someone')) : null}
        error={save.error as Error | null}
        onSave={() => save.mutate(text)}
        onReload={() => void reload()}
      />
      {mayRecordDecision ? (
        <DecisionFromLine
          workspaceId={workspaceId}
          meetingId={meetingId}
          recording={recording}
          onStart={startRecording}
          onRecorded={recorded}
          onCancel={() => setRecording(null)}
        />
      ) : null}
      <FollowUps
        workspaceId={workspaceId}
        notes={stored}
        items={followUpsIn(stored)}
        canFile={canEdit && !changed}
        onFiled={(marked) => save.mutate(marked)}
      />
    </div>
  );
}

/**
 * Record decision under the notes, and once pressed the short form for
 * the caret's line, or a word on what to do when that line is blank.
 */
function DecisionFromLine({
  workspaceId,
  meetingId,
  recording,
  onStart,
  onRecorded,
  onCancel,
}: {
  workspaceId: string;
  meetingId: string;
  recording: DecisionLine | 'none' | null;
  onStart: () => void;
  onRecorded: (from: DecisionLine, key: string) => void;
  onCancel: () => void;
}) {
  const { t } = useT();
  if (recording && recording !== 'none') {
    return (
      <RecordDecisionForm
        // A new line starts a new form.
        key={`${recording.line}:${recording.raw}`}
        workspaceId={workspaceId}
        meetingId={meetingId}
        from={recording}
        onRecorded={(key) => onRecorded(recording, key)}
        onCancel={onCancel}
      />
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        // Pressed with the mouse, the notes keep their caret and selection.
        onMouseDown={(event) => event.preventDefault()}
        onClick={onStart}
        className="-ml-1.5 rounded-md px-1.5 py-1 text-xs text-muted transition-colors hover:bg-content/5 hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
      >
        {t('meeting.recordDecision')}
      </button>
      <span role="status" className="text-[0.6875rem] text-faint">
        {recording === 'none' ? t('meeting.recordDecisionBlank') : ''}
      </span>
    </div>
  );
}

/** Save, who saved last, and why a save was refused. */
function SaveBar({
  canEdit,
  changed,
  saving,
  savedBy,
  error,
  onSave,
  onReload,
}: {
  canEdit: boolean;
  changed: boolean;
  saving: boolean;
  savedBy: string | null;
  error: Error | null;
  onSave: () => void;
  onReload: () => void;
}) {
  const { t } = useT();
  const conflict = error instanceof ApiError && error.code === 'notes_changed';
  return (
    <>
      <div className="flex flex-wrap items-center gap-2 text-[0.6875rem] text-faint">
        {canEdit ? (
          <button
            type="button"
            disabled={!changed || saving}
            onClick={onSave}
            className="rounded-md bg-accent px-2.5 py-1 text-xs font-medium text-accent-contrast shadow-card transition-[background-color,transform] hover:bg-accent-hover motion-safe:active:scale-[0.98] disabled:opacity-50 disabled:active:scale-100"
          >
            {saving ? t('meeting.saving') : t('meeting.save')}
          </button>
        ) : (
          <span>{t('meeting.onlyAttendees')}</span>
        )}
        {savedBy ? <span>{t('meeting.lastSaved', { name: savedBy })}</span> : null}
      </div>
      {error ? (
        <p role="alert" className="text-xs text-danger-soft">
          {error.message}{' '}
          {conflict ? (
            <button type="button" onClick={onReload} className="underline">
              {t('meeting.loadNewer')}
            </button>
          ) : null}
        </p>
      ) : null}
    </>
  );
}

/** The follow-ups in the saved notes: each done one shows its issue, each open one can become one. */
function FollowUps({
  workspaceId,
  notes,
  items,
  canFile,
  onFiled,
}: {
  workspaceId: string;
  notes: string;
  items: FollowUp[];
  canFile: boolean;
  onFiled: (marked: string) => void;
}) {
  const { t } = useT();
  const projects = useQuery({
    queryKey: ['projects', workspaceId],
    queryFn: () => call(contracts['projects.list'], { params: { workspaceId } }),
    enabled: items.length > 0,
  });
  const boards = (projects.data?.projects ?? []).filter((project) => !project.archived);
  const [boardId, setBoardId] = useState('');
  const file = useMutation({
    mutationFn: async (item: FollowUp) => {
      const { issue } = await call(contracts['issues.create'], {
        params: { workspaceId, projectId: boardId || boards[0]!.id },
        body: { title: item.text },
      });
      return { issue, item };
    },
    onSuccess: ({ issue, item }) => onFiled(markFollowUp(notes, item.line, issue.key)),
  });
  if (items.length === 0) return null;

  return (
    <section className="border-t border-line/60 pt-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-medium text-muted">{t('meeting.followUps')}</h3>
        {canFile && boards.length > 1 ? (
          <select
            aria-label={t('meeting.boardForIssues')}
            value={boardId || boards[0]!.id}
            onChange={(event) => setBoardId(event.target.value)}
            className="rounded-md border border-line bg-raised px-1.5 py-0.5 text-xs text-content"
          >
            {boards.map((board) => (
              <option key={board.id} value={board.id}>
                {board.name}
              </option>
            ))}
          </select>
        ) : null}
      </div>
      <ul className="mt-1 space-y-1">
        {items.map((item) => (
          <li key={item.line} className="flex items-baseline gap-2 text-sm">
            <span aria-hidden="true" className={item.done ? 'text-accent-soft' : 'text-faint'}>
              {item.done ? '✓' : '○'}
            </span>
            <span
              className={`min-w-0 flex-1 ${item.done ? 'text-faint line-through' : 'text-content'}`}
            >
              {item.text}
            </span>
            {item.key ? (
              <IssueKeyLink workspaceId={workspaceId} issueKey={item.key} />
            ) : !item.done && canFile && boards.length > 0 ? (
              <button
                type="button"
                disabled={file.isPending}
                onClick={() => file.mutate(item)}
                className="shrink-0 rounded px-1.5 py-0.5 text-[0.6875rem] text-muted transition-colors hover:bg-content/5 hover:text-content disabled:opacity-50"
              >
                {t('meeting.makeIssue')}
              </button>
            ) : null}
          </li>
        ))}
      </ul>
      {file.isError ? (
        <p role="alert" className="mt-1 text-xs text-danger-soft">
          {(file.error as Error).message}
        </p>
      ) : null}
    </section>
  );
}

/** A follow-up's issue, by key, opening it. */
function IssueKeyLink({ workspaceId, issueKey }: { workspaceId: string; issueKey: string }) {
  const issue = useQuery({
    queryKey: ['issue-key', workspaceId, issueKey],
    queryFn: () => call(contracts['issues.byKey'], { params: { workspaceId, key: issueKey } }),
    retry: false,
  });
  if (!issue.data)
    return <span className="shrink-0 font-mono text-[0.6875rem] text-faint">{issueKey}</span>;
  return (
    <Link
      href={issueHref(workspaceId, issue.data.issue.id)}
      className="shrink-0 font-mono text-[0.6875rem] text-accent-soft hover:underline"
    >
      {issueKey}
    </Link>
  );
}
