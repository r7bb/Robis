'use client';

import { NotePencilIcon } from '@phosphor-icons/react';
import { PAPER_NOTE_MAX } from '@robis/shared';
import { useEffect, useId, useState } from 'react';
import { useT } from '../../../lib/i18n/locale-context.tsx';
import { noteCharsLeft } from './papers-model.ts';
import { type MeetingPaper, useSavePaperNote } from './use-papers.ts';

const SMALL_BUTTON =
  'inline-flex min-h-6 shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50';

/**
 * My notes on a paper's row: opens your own notes under it, with a small
 * mark (and words for a screen reader) when you have written some.
 */
export function PaperNoteToggle({
  hasNote,
  open,
  controls,
  onToggle,
}: {
  hasNote: boolean;
  open: boolean;
  controls: string;
  onToggle: () => void;
}) {
  const { t } = useT();
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-controls={open ? controls : undefined}
      onClick={onToggle}
      className={`${SMALL_BUTTON} ${
        open ? 'bg-content/5 text-content' : 'text-muted hover:bg-content/5 hover:text-content'
      }`}
    >
      <NotePencilIcon
        aria-hidden="true"
        weight={hasNote ? 'fill' : 'regular'}
        className={`size-4 ${hasNote ? 'text-accent-soft' : ''}`}
      />
      {t('paperNotes.toggle')}
      {hasNote ? <span className="sr-only">{t('paperNotes.written')}</span> : null}
    </button>
  );
}

/**
 * Your own notes on one paper: plain words, saved with Save, read by
 * nobody else. Blank and saved clears them. What is typed and not yet
 * saved stays on screen if a save fails.
 */
export function PaperNoteEditor({
  id,
  workspaceId,
  meetingId,
  paper,
}: {
  id?: string;
  workspaceId: string;
  meetingId: string;
  paper: MeetingPaper;
}) {
  const { t, plural } = useT();
  const fieldId = useId();
  const hintId = useId();
  const save = useSavePaperNote(workspaceId, meetingId);
  const [draft, setDraft] = useState<string | null>(null);
  const stored = paper.myNote ?? '';
  const text = draft ?? stored;
  const changed = draft !== null && draft.trim() !== stored;
  const left = noteCharsLeft(text.length, PAPER_NOTE_MAX);

  // Saved: the draft is the note now.
  useEffect(() => {
    if (save.isSuccess) setDraft(null);
  }, [save.isSuccess]);

  return (
    <div id={id} className="basis-full space-y-1.5 pt-1">
      <label htmlFor={fieldId} className="sr-only">
        {t('paperNotes.fieldLabel', { title: paper.title })}
      </label>
      <p id={hintId} className="text-[0.6875rem] text-faint">
        {t('paperNotes.onlyYou')}
      </p>
      <textarea
        id={fieldId}
        value={text}
        aria-describedby={hintId}
        maxLength={PAPER_NOTE_MAX}
        placeholder={t('paperNotes.placeholder')}
        onChange={(event) => {
          save.reset();
          setDraft(event.target.value);
        }}
        className="min-h-20 w-full resize-y rounded-md border border-line bg-raised px-2.5 py-2 text-sm text-content outline-none placeholder:text-faint focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60"
      />
      <div className="flex flex-wrap items-center gap-2 text-[0.6875rem] text-faint">
        <button
          type="button"
          disabled={!changed || save.isPending}
          onClick={() => save.mutate({ documentId: paper.documentId, text })}
          className="rounded-md bg-accent px-2.5 py-1 text-xs font-medium text-accent-contrast shadow-card transition-[background-color,transform] hover:bg-accent-hover motion-safe:active:scale-[0.98] disabled:opacity-50 disabled:active:scale-100"
        >
          {save.isPending ? t('meeting.saving') : t('meeting.save')}
        </button>
        <span role="status" className="tabular-nums">
          {save.isSuccess && draft === null ? t('paperNotes.saved') : ''}
        </span>
        {left !== null ? (
          <span className="tabular-nums">{plural('paperNotes.left', left)}</span>
        ) : null}
      </div>
      {save.isError ? (
        <p role="alert" className="text-xs text-danger-soft">
          {t('paperNotes.saveFailed')}
        </p>
      ) : null}
    </div>
  );
}
