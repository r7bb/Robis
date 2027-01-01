import { can, occurrences, type Role, SURVEY_TITLE_MAX } from '@robis/shared';
import type { Member } from '../../lib/api.ts';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import type { Vars } from '../../lib/i18n/translate.ts';
import {
  aWeekOn,
  blankValues,
  MEETING_REVIEW,
  type SurveyValues,
  templateValues,
} from '../surveys/survey-model.ts';
import type { Meeting } from './types.ts';

/**
 * Ask how it went: a meeting review survey started from a meeting's card,
 * without React. Who is offered it, and what the survey form starts from.
 */

type Say = (key: MessageKey, vars?: Vars) => string;

const ELLIPSIS = '…';

/** The roles a survey may ask: never a guest. */
const ASKED_ROLES: ReadonlySet<Role> = new Set<Role>(['OWNER', 'ADMIN', 'MEMBER']);

/**
 * The start of the meeting to ask about: offered to owners and admins
 * (who open surveys) on a meeting that was not called off, once it has
 * started. For a weekly meeting it is the latest week that has started,
 * though the card already shows the next one. Null where not offered.
 */
export function howItWentStart(
  meeting: Pick<
    Meeting,
    'canceledAt' | 'startsAt' | 'durationMinutes' | 'timeZone' | 'repeatCount'
  >,
  role: Role,
  now: Date,
): string | null {
  if (meeting.canceledAt) return null;
  if (!can(role, 'survey:manage')) return null;
  const started = occurrences({ ...meeting, startsAt: new Date(meeting.startsAt) }).filter(
    (start) => start.getTime() <= now.getTime(),
  );
  return started.at(-1)?.toISOString() ?? null;
}

/**
 * "How did <title> go?", in the reader's words, within the survey title's
 * limit: a long meeting title is cut short with an ellipsis.
 */
export function reviewTitle(meetingTitle: string, say: Say): string {
  const whole = say('surveys.review.titleFor', { title: meetingTitle });
  if (whole.length <= SURVEY_TITLE_MAX) return whole;
  const frame = say('surveys.review.titleFor', { title: '' }).length;
  const room = SURVEY_TITLE_MAX - frame - ELLIPSIS.length;
  // Never leave half of a character made of two code units.
  const cut = meetingTitle
    .slice(0, room)
    .replace(/[\uD800-\uDBFF]$/, '')
    .trimEnd();
  return say('surveys.review.titleFor', { title: `${cut}${ELLIPSIS}` });
}

/**
 * Of a meeting's attendees, those to ask: owners, admins and members of
 * the workspace now. Never a guest or an agent, nor anyone who has left.
 */
export function reviewPeople(
  attendees: readonly Pick<Meeting['attendees'][number], 'userId'>[],
  members: readonly Pick<Member, 'userId' | 'role' | 'kind'>[],
): string[] {
  const askable = new Set(
    members
      .filter((member) => member.kind !== 'agent' && ASKED_ROLES.has(member.role))
      .map((member) => member.userId),
  );
  return [...new Set(attendees.map((attendee) => attendee.userId))].filter((id) => askable.has(id));
}

/**
 * The new survey form for a meeting: the meeting review, titled for it,
 * introduced with the day it was held (`day`, already in the reader's
 * words), asking its attendees (every member when none can be asked),
 * closing a week from `now`.
 */
export function meetingReviewValues(
  input: {
    meeting: { title: string; attendees: readonly Pick<Meeting['attendees'][number], 'userId'>[] };
    members: readonly Pick<Member, 'userId' | 'role' | 'kind'>[];
    day: string;
    now: Date;
  },
  say: Say,
): SurveyValues {
  const people = reviewPeople(input.meeting.attendees, input.members);
  const filled = templateValues(blankValues(aWeekOn(input.now)), say, MEETING_REVIEW);
  return {
    ...filled,
    title: reviewTitle(input.meeting.title, say),
    intro: say('surveys.review.introFor', { day: input.day }),
    audience: people.length > 0 ? 'chosen' : 'everyone',
    chosen: new Set(people),
  };
}
