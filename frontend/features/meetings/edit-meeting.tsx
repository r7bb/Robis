'use client';

import { PencilSimpleIcon } from '@phosphor-icons/react';
import { type FormEvent, useId, useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { isRefusal } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { useModalDialog } from '../../lib/use-modal-dialog.ts';
import { changesFrom, draftOf, type MeetingChanges, startMoved } from './edit-meeting-model.ts';
import { durationsWith, JoinLinkField, TitleField, WhenFields } from './meeting-fields.tsx';
import type { Meeting } from './types.ts';
import { useUpdateMeeting } from './use-meetings.ts';

type EditableMeeting = Pick<
  Meeting,
  'id' | 'title' | 'startsAt' | 'durationMinutes' | 'joinUrl' | 'repeatCount'
>;

/**
 * Edit on a meeting's card, for whoever may change it (the card decides):
 * its title, start, length and join link, in a dialog that starts from the
 * meeting as stored. Only what changed is sent; nothing changed sends
 * nothing. Once saved it closes and says so to a screen reader.
 */
export function EditMeeting({
  workspaceId,
  meeting,
  noticeDays,
}: {
  workspaceId: string;
  meeting: EditableMeeting;
  noticeDays: number | null;
}) {
  const { t } = useT();
  const update = useUpdateMeeting(workspaceId);
  const [editing, setEditing] = useState(false);
  const [updated, setUpdated] = useState(false);

  const open = () => {
    update.reset();
    setUpdated(false);
    setEditing(true);
  };
  const save = (changes: MeetingChanges) => {
    if (Object.keys(changes).length === 0) {
      setEditing(false);
      return;
    }
    update.mutate(
      { meetingId: meeting.id, changes },
      {
        onSuccess: () => {
          setEditing(false);
          setUpdated(true);
        },
      },
    );
  };

  return (
    <>
      <Button
        size="sm"
        variant="ghost"
        className="min-h-6"
        aria-label={t('meeting.editFor', { title: meeting.title })}
        onClick={open}
      >
        <PencilSimpleIcon aria-hidden="true" className="h-4 w-4" />
        {t('meeting.edit')}
      </Button>
      <p role="status" className="sr-only">
        {updated ? t('meeting.updated') : ''}
      </p>
      {editing ? (
        <EditMeetingDialog
          meeting={meeting}
          noticeDays={noticeDays}
          saving={update.isPending}
          error={failure(update.error, t('meeting.editFailed'))}
          onCancel={() => setEditing(false)}
          onSave={save}
        />
      ) : null}
    </>
  );
}

/** The server's own words for a refusal (a cancelled meeting, a bad link), else the fallback. */
function failure(error: Error | null, fallback: string): string | null {
  if (!error) return null;
  return isRefusal(error) ? error.message : fallback;
}

/** The dialog itself: mounted while editing, so each opening starts from the meeting. */
function EditMeetingDialog({
  meeting,
  noticeDays,
  saving,
  error,
  onCancel,
  onSave,
}: {
  meeting: EditableMeeting;
  noticeDays: number | null;
  saving: boolean;
  error: string | null;
  onCancel: () => void;
  onSave: (changes: MeetingChanges) => void;
}) {
  const { t } = useT();
  const id = useId();
  const { leave, dialogProps } = useModalDialog(onCancel);
  // The meeting as it was when the dialog opened: changes are read against
  // this, so an edit someone else saves meanwhile is never sent back over.
  const [base] = useState(meeting);
  const [draft, setDraft] = useState(() => draftOf(base));
  const change = (part: Partial<typeof draft>) => setDraft((current) => ({ ...current, ...part }));
  const ready = draft.title.trim() !== '' && draft.startsAt !== '';

  function submit(event: FormEvent) {
    event.preventDefault();
    if (saving || !ready) return;
    onSave(changesFrom(base, draft));
  }

  return (
    <dialog
      {...dialogProps}
      aria-labelledby={`${id}-heading`}
      aria-describedby={`${id}-which ${id}-lead`}
      className="w-[min(32rem,calc(100vw-2rem))] rounded-2xl border border-line bg-raised p-0 text-content shadow-dialog backdrop:bg-black/60"
    >
      <form onSubmit={submit} className="space-y-4 p-5 sm:p-6">
        <header>
          <h2 id={`${id}-heading`} className="text-base font-semibold text-content">
            {t('meeting.editHeading')}
          </h2>
          <p id={`${id}-which`} className="mt-0.5 truncate text-sm text-muted">
            {base.title}
          </p>
          <p id={`${id}-lead`} className="mt-0.5 text-xs text-faint">
            {t('meeting.editLead')}
          </p>
        </header>

        <TitleField
          id={`${id}-title`}
          value={draft.title}
          onChange={(title) => change({ title })}
        />
        <WhenFields
          id={id}
          startsAt={draft.startsAt}
          onStartsAt={(startsAt) => change({ startsAt })}
          minutes={draft.durationMinutes}
          onMinutes={(durationMinutes) => change({ durationMinutes })}
          offered={durationsWith(base.durationMinutes)}
          // Only a new start gives new notice, so only a new start is warned about.
          noticeStart={startMoved(base, draft) ? draft.startsAt : ''}
          noticeDays={noticeDays}
        />
        {base.repeatCount ? (
          <p className="-mt-2 text-xs text-muted">{t('meeting.editRepeats')}</p>
        ) : null}
        <JoinLinkField
          id={`${id}-link`}
          value={draft.joinUrl}
          onChange={(joinUrl) => change({ joinUrl })}
        />

        {error ? <InlineError>{error}</InlineError> : null}

        <footer className="flex justify-end gap-2 border-t border-line/60 pt-4">
          <Button variant="ghost" onClick={leave} disabled={saving}>
            {t('meeting.cancel')}
          </Button>
          <Button type="submit" variant="primary" disabled={saving || !ready}>
            {saving ? t('meeting.editSaving') : t('meeting.editSave')}
          </Button>
        </footer>
      </form>
    </dialog>
  );
}
