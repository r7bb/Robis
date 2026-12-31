import { can, type Role } from '@robis/shared';
import { toLocalInputValue } from '../../lib/time.ts';
import type { Meeting } from './types.ts';

/**
 * Editing a meeting from its card: who may, what the form starts from,
 * and what a save sends. Pure, so each rule is tested on its own.
 */

const MINUTE_MS = 60_000;

/**
 * The API's rule (`canManageMeeting` in the meetings route), word for word:
 * the organiser manages their own with `meeting:manage_own`; anyone else
 * needs `meeting:manage_any`. A meeting whose organiser has gone is an
 * owner's or admin's alone.
 */
export function mayManageMeeting(
  meeting: Pick<Meeting, 'organizerId'>,
  userId: string | null,
  role: Role,
): boolean {
  const isOrganiser = meeting.organizerId !== null && meeting.organizerId === userId;
  return isOrganiser ? can(role, 'meeting:manage_own') : can(role, 'meeting:manage_any');
}

/**
 * Edit is offered to whoever may manage the meeting, while it is neither
 * called off nor over (its last occurrence ended). One under way may still
 * be put right.
 */
export function mayEditMeeting(
  meeting: Pick<Meeting, 'organizerId' | 'canceledAt' | 'nextStartsAt' | 'durationMinutes'>,
  userId: string | null,
  role: Role,
  now: Date,
): boolean {
  if (meeting.canceledAt) return false;
  const ends = new Date(meeting.nextStartsAt).getTime() + meeting.durationMinutes * MINUTE_MS;
  if (ends <= now.getTime()) return false;
  return mayManageMeeting(meeting, userId, role);
}

/** A stored start as a `datetime-local` value on the editor's own clock. */
export function toMeetingInput(iso: string): string {
  return toLocalInputValue(new Date(iso));
}

/**
 * A `datetime-local` value back to the instant it names. It has no zone,
 * so it is read on the editor's own clock, as it was shown.
 */
export function fromMeetingInput(value: string): string {
  return new Date(value).toISOString();
}

/** The fields the edit form holds, as typed. */
export type MeetingDraft = {
  title: string;
  startsAt: string;
  durationMinutes: number;
  joinUrl: string;
};

type Editable = Pick<Meeting, 'title' | 'startsAt' | 'durationMinutes' | 'joinUrl'>;

/** What the form starts from: the meeting as stored, its start on the editor's clock. */
export function draftOf(meeting: Editable): MeetingDraft {
  return {
    title: meeting.title,
    startsAt: toMeetingInput(meeting.startsAt),
    durationMinutes: meeting.durationMinutes,
    joinUrl: meeting.joinUrl ?? '',
  };
}

/** Whether the start in the form differs from the one stored, as the form shows it. */
export function startMoved(meeting: Pick<Meeting, 'startsAt'>, draft: MeetingDraft): boolean {
  return draft.startsAt !== toMeetingInput(meeting.startsAt);
}

export type MeetingChanges = {
  title?: string;
  startsAt?: string;
  durationMinutes?: number;
  joinUrl?: string | null;
};

/**
 * Only what changed, so a save that moves nothing tells nobody it moved,
 * and a title edit never resets anyone's answer. Empty when nothing did.
 */
export function changesFrom(meeting: Editable, draft: MeetingDraft): MeetingChanges {
  const title = draft.title.trim();
  const joinUrl = draft.joinUrl.trim() || null;
  return {
    ...(title !== meeting.title ? { title } : {}),
    ...(startMoved(meeting, draft) ? { startsAt: fromMeetingInput(draft.startsAt) } : {}),
    ...(draft.durationMinutes !== meeting.durationMinutes
      ? { durationMinutes: draft.durationMinutes }
      : {}),
    ...(joinUrl !== (meeting.joinUrl ?? null) ? { joinUrl } : {}),
  };
}
