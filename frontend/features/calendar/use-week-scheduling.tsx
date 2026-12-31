'use client';

import type { Role } from '@robis/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useMyId, usePeople } from '../../lib/use-people.ts';
import { ScheduleDialog } from '../meetings/schedule-dialog.tsx';
import { useCommitteeChoices } from '../meetings/use-committee-choices.ts';
import { useScheduleMeeting } from '../meetings/use-meetings.ts';
import { useMeetingNoticeDays } from '../organization/use-organization.ts';
import type { Span } from './use-create-drag.ts';

/**
 * Making a meeting from the week: one drawn on a day's empty time, or from
 * the New meeting button, named in the usual dialog. The drawn block stays
 * in view until the dialog closes, and the week reloads once it is made.
 */
export function useWeekScheduling(workspaceId: string, role: Role | undefined) {
  const queryClient = useQueryClient();
  const committees = useCommitteeChoices(workspaceId, role);
  const schedule = useScheduleMeeting(workspaceId);
  const { list: members } = usePeople(workspaceId);
  const me = useMyId();
  const noticeDays = useMeetingNoticeDays(workspaceId);
  // The span drawn (null start for the button: the dialog picks the next slot).
  // Kept after closing, so the dialog's lengths do not change while it leaves.
  const [drafting, setDrafting] = useState<{ span: Span | null; open: boolean } | null>(null);
  const close = () => {
    setDrafting((now) => (now ? { ...now, open: false } : null));
    schedule.reset();
  };
  const dialog = (
    <ScheduleDialog
      open={drafting?.open === true}
      initialStart={drafting?.span?.start ?? null}
      initialMinutes={drafting?.span?.minutes ?? null}
      members={members}
      committees={committees}
      noticeDays={noticeDays}
      currentUserId={me}
      saving={schedule.isPending}
      error={schedule.error ? (schedule.error as Error).message : null}
      onCancel={close}
      onSubmit={(meeting) =>
        schedule.mutate(meeting, {
          onSuccess: () => {
            close();
            void queryClient.invalidateQueries({ queryKey: ['calendar-week', workspaceId] });
          },
        })
      }
    />
  );
  return {
    dialog,
    /** The drawn span waiting to be named, to keep on its day meanwhile. */
    pending: drafting?.open ? drafting.span : null,
    draw: (span: Span) => setDrafting({ span, open: true }),
    fresh: () => setDrafting({ span: null, open: true }),
  };
}
