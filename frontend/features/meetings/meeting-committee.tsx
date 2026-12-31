'use client';

import { useId, useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { Meeting } from './types.ts';
import type { CommitteeChoice } from './use-committee-choices.ts';
import { useSetMeetingCommittee } from './use-meetings.ts';

const SELECT =
  'min-w-0 max-w-full truncate rounded-md border border-line bg-surface px-2 py-1 text-xs text-content outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60';

/**
 * The committee a meeting belongs to (organization mode). Everyone who
 * reads the meeting sees it as a quiet line; whoever may manage the
 * meeting, while it is not called off and there are committees to choose
 * from, changes it here, or takes it out of any. A choice waits for Save,
 * so a flick through the list on a phone changes nothing by itself.
 */
export function MeetingCommittee({
  workspaceId,
  meeting,
  mayChange,
  choices,
}: {
  /** Absent where the card stands outside a workspace page: then it only reads. */
  workspaceId: string | undefined;
  meeting: Pick<Meeting, 'id' | 'committeeId' | 'committeeName' | 'canceledAt'>;
  mayChange: boolean;
  choices: readonly CommitteeChoice[];
}) {
  const { t } = useT();
  const fieldId = useId();
  const change = useSetMeetingCommittee(workspaceId ?? '');
  const [draft, setDraft] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  if (!workspaceId || !mayChange || meeting.canceledAt || choices.length === 0) {
    return meeting.committeeName ? (
      <p className="mt-0.5 break-words text-xs text-muted">
        {t('meeting.committee', { name: meeting.committeeName })}
      </p>
    ) : null;
  }

  const current = meeting.committeeId ?? '';
  const chosen = draft ?? current;
  const save = () =>
    change.mutate(
      { meetingId: meeting.id, committeeId: chosen || null },
      {
        onSuccess: () => {
          setDraft(null);
          setSaved(true);
        },
      },
    );

  return (
    <div className="mt-1.5">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <label htmlFor={fieldId} className="shrink-0 text-xs text-muted">
          {t('meeting.committeeField')}
        </label>
        <select
          id={fieldId}
          value={chosen}
          disabled={change.isPending}
          onChange={(event) => {
            setDraft(event.target.value);
            setSaved(false);
          }}
          className={SELECT}
        >
          <option value="">{t('meeting.committeeNone')}</option>
          {choices.map((one) => (
            <option key={one.id} value={one.id}>
              {one.name}
            </option>
          ))}
        </select>
        {chosen !== current ? (
          <Button size="sm" onClick={save} disabled={change.isPending}>
            {t('meeting.committeeSave')}
          </Button>
        ) : null}
      </div>
      <p role="status" className="sr-only">
        {saved ? t('meeting.committeeSaved') : ''}
      </p>
      {change.isError ? (
        <div className="mt-1">
          <InlineError>{t('meeting.committeeSaveFailed')}</InlineError>
        </div>
      ) : null}
    </div>
  );
}
