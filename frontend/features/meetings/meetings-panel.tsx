'use client';

import { can, type Role } from '@robis/shared';
import { useId, useState } from 'react';
import { EmptyView } from '../../components/empty-view.tsx';
import { Button, InlineError, Pill } from '../../components/ui/primitives.tsx';
import { ApiError, type Member } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { formatDay, formatExact, formatTime } from '../../lib/time.ts';
import { useScrollToHash } from '../../lib/use-scroll-to-hash.ts';
import { DraftAgenda } from '../assist/draft-agenda.tsx';
import { LinkedDecisions } from '../decisions/decision-parts.tsx';
import { useMeetingNoticeDays, useSeatsOffered } from '../organization/use-organization.ts';
import { useSeats } from '../seats/use-seats.ts';
import { MeetingAgenda } from './agenda/agenda-section.tsx';
import { AskHowItWent, type HowItWent } from './ask-how-it-went.tsx';
import { EditMeeting } from './edit-meeting.tsx';
import { mayEditMeeting, mayManageMeeting } from './edit-meeting-model.ts';
import { ImportCalendar } from './import-calendar.tsx';
import { meetingBadge } from './meeting-badge.ts';
import { MeetingCommittee } from './meeting-committee.tsx';
import { MeetingNotes } from './meeting-notes.tsx';
import { MeetingNotice } from './meeting-notice.tsx';
import { howItWentStart } from './meeting-review-model.ts';
import { MeetingMinutes } from './minutes/minutes-section.tsx';
import { MeetingMotions } from './motions/motions-section.tsx';
import { MeetingPapers } from './papers/papers-section.tsx';
import { QuorumRiskLine } from './quorum-risk.tsx';
import { SaveMeeting } from './save-meeting.tsx';
import { ScheduleDialog } from './schedule-dialog.tsx';
import { ShortNoticeMark } from './short-notice.tsx';
import { TimePollDialog } from './time-polls/time-poll-dialog.tsx';
import { TimePollsSection } from './time-polls/time-polls-section.tsx';
import { useCreateTimePoll } from './time-polls/use-time-polls.ts';
import type { Meeting, MeetingAnswer } from './types.ts';
import { type CommitteeChoice, useCommitteeChoices } from './use-committee-choices.ts';
import {
  countAccepted,
  type MeetingScope,
  responseOf,
  useCancelMeeting,
  useMeetings,
  useRespondToMeeting,
  useScheduleMeeting,
} from './use-meetings.ts';

/** How long until it starts, now while it runs, then how long ago it was held. */
function MeetingPill({ startsAt, minutes }: { startsAt: string; minutes: number }) {
  const badge = meetingBadge(startsAt, minutes);
  if (!badge.ended) return <Pill tone="accent">{badge.text}</Pill>;
  return (
    <span title={formatExact(startsAt)}>
      <Pill>{badge.text}</Pill>
    </span>
  );
}

/** Upcoming or Recent, as two tabs over the list. */
function ScopeTabs({
  scope,
  onChange,
}: {
  scope: MeetingScope;
  onChange: (scope: MeetingScope) => void;
}) {
  const { t } = useT();
  return (
    <div className="flex gap-1 border-b border-line/70">
      {(
        [
          ['upcoming', 'meeting.upcoming'],
          ['past', 'meeting.recent'],
        ] as const
      ).map(([value, label]) => (
        <button
          key={value}
          type="button"
          aria-pressed={scope === value}
          onClick={() => onChange(value)}
          className={`-mb-px border-b-2 px-2.5 py-2 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft ${
            scope === value
              ? 'border-accent font-medium text-content'
              : 'border-transparent text-muted hover:text-content'
          }`}
        >
          {t(label)}
        </button>
      ))}
    </div>
  );
}

/** An empty list: no meetings at all, or none of the committee chosen. */
function NoMeetings({ workspaceId, filtered }: { workspaceId: string; filtered: boolean }) {
  const { t } = useT();
  if (!filtered) return <EmptyView view="meetings" workspaceId={workspaceId} />;
  return <p className="text-sm text-muted">{t('meeting.committeeEmpty')}</p>;
}

/** Only one committee's meetings, or all of them: shown only where there are committees. */
function CommitteeFilter({
  choices,
  value,
  onChange,
}: {
  choices: readonly CommitteeChoice[];
  value: string | null;
  onChange: (committeeId: string | null) => void;
}) {
  const { t } = useT();
  const id = useId();
  if (choices.length === 0) return null;
  return (
    <div className="flex min-w-0 items-center gap-2">
      <label htmlFor={id} className="shrink-0 text-xs text-muted">
        {t('meeting.committeeFilter')}
      </label>
      <select
        id={id}
        value={value ?? ''}
        onChange={(event) => onChange(event.target.value || null)}
        className="min-w-0 max-w-full truncate rounded-md border border-line bg-surface px-2 py-1 text-xs text-content outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60"
      >
        <option value="">{t('meeting.committeeAll')}</option>
        {choices.map((one) => (
          <option key={one.id} value={one.id}>
            {one.name}
          </option>
        ))}
      </select>
    </div>
  );
}

const RESPONSES: { value: MeetingAnswer; label: MessageKey }[] = [
  { value: 'yes', label: 'calendar.peekYes' },
  { value: 'maybe', label: 'calendar.peekMaybe' },
  { value: 'no', label: 'calendar.peekNo' },
];

/** Edit and Cancel at the end of a card's actions, for whoever may use them. */
function ManageActions({
  workspaceId,
  meeting,
  canEdit,
  canCancel,
  noticeDays,
  onCancel,
}: {
  workspaceId?: string;
  meeting: Meeting;
  canEdit: boolean;
  canCancel: boolean;
  noticeDays: number | null;
  onCancel: () => void;
}) {
  const { t } = useT();
  const editable = canEdit && workspaceId !== undefined;
  if (!editable && !canCancel) return null;
  return (
    <div className="-mr-1.5 ml-auto flex items-center gap-1">
      {editable ? (
        <EditMeeting workspaceId={workspaceId} meeting={meeting} noticeDays={noticeDays} />
      ) : null}
      {canCancel ? (
        <button
          type="button"
          onClick={onCancel}
          className="min-h-6 rounded px-1.5 py-0.5 text-[0.6875rem] text-faint transition-colors hover:text-danger-soft"
        >
          {t('meeting.cancel')}
        </button>
      ) : null}
    </div>
  );
}

function MeetingCard({
  workspaceId,
  meeting,
  currentUserId,
  canCancel,
  canEdit,
  noticeDays,
  canRecordDecision,
  motions,
  publicRecordOn,
  committees,
  review,
  onRespond,
  onCancel,
}: {
  workspaceId?: string;
  meeting: Meeting;
  /** Where to ask how it went, and who, for whoever may open a survey once it started; else null. */
  review: HowItWent | null;
  /** Whether you may change its title, time, length and link: managed, not called off, not over. */
  canEdit: boolean;
  /** The days of notice the workspace's rules ask for (organization mode); null for none. */
  noticeDays: number | null;
  /** The committees it may be put in, for whoever may manage it (organization mode). */
  committees: readonly CommitteeChoice[];
  currentUserId: string | null;
  canCancel: boolean;
  /** Whether the public record is on, so its notice may be published there. */
  publicRecordOn: boolean;
  /** Whether you can record a decision taken in this meeting. */
  canRecordDecision: boolean;
  /** Where the workspace has voting seats: who may be marked present, and whether you set quorum. */
  motions: { members: Member[]; mayManageQuorum: boolean } | null;
  onRespond: (response: MeetingAnswer) => void;
  onCancel: () => void;
}) {
  const { t, plural } = useT();
  const mine = responseOf(meeting, currentUserId);
  const accepted = countAccepted(meeting);
  const [motionsOpen, setMotionsOpen] = useState(false);

  return (
    <article className="rounded-lg border border-line/70 bg-raised p-4 shadow-card">
      <div className="flex items-start justify-between gap-2">
        {/* Under the page's h1; its parts (Decided here, Follow-ups) are h3. */}
        <h2 className="min-w-0 flex-1 truncate text-sm font-semibold text-content">
          {meeting.title}
        </h2>
        <MeetingPill startsAt={meeting.nextStartsAt} minutes={meeting.durationMinutes} />
      </div>

      <p className="mt-0.5 text-xs tabular-nums text-muted">
        {t('meeting.when', {
          day: formatDay(meeting.nextStartsAt),
          time: formatTime(meeting.nextStartsAt),
          minutes: meeting.durationMinutes,
        })}
        {meeting.repeatCount ? t('meeting.weekly', { count: meeting.repeatCount }) : ''}
      </p>
      <ShortNoticeMark notice={meeting.shortNotice} />
      <QuorumRiskLine outlook={meeting.quorumOutlook} startsAt={meeting.nextStartsAt} />
      <MeetingCommittee
        workspaceId={workspaceId}
        meeting={meeting}
        mayChange={canCancel}
        choices={committees}
      />

      {meeting.agenda ? (
        // Clamped rather than truncated to one line: an agenda is usually a
        // sentence or two, and the panel is narrow.
        <p className="mt-2 line-clamp-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-muted">
          {meeting.agenda}
        </p>
      ) : null}

      <p className="mt-2 text-[0.6875rem] tabular-nums text-faint">
        {meeting.organizerName ? `${meeting.organizerName} · ` : ''}
        {plural('meeting.going', accepted, { total: meeting.attendees.length })}
      </p>
      {canCancel && workspaceId ? (
        <DraftAgenda workspaceId={workspaceId} meetingId={meeting.id} />
      ) : null}
      {canCancel && workspaceId ? (
        <MeetingNotice
          workspaceId={workspaceId}
          meeting={meeting}
          publicRecordOn={publicRecordOn}
        />
      ) : null}

      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        {meeting.joinUrl ? (
          <a
            href={meeting.joinUrl}
            target="_blank"
            /*
             * `noopener` is the one that matters: without it the opened page
             * gets a handle on this one through `window.opener` and can
             * navigate it somewhere else. `noreferrer` keeps the workspace
             * URL -- which contains a workspace id -- out of the third party's
             * referer logs.
             */
            rel="noopener noreferrer"
            className="rounded-md bg-accent px-2.5 py-1 text-xs font-medium text-accent-contrast shadow-card transition-[background-color,transform] hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft motion-safe:active:scale-[0.98]"
          >
            {t('calendar.peekJoin')}
          </a>
        ) : null}

        {/* A real fieldset rather than a div with role="group": the native
            element carries the grouping semantics without an ARIA attribute
            that has to be kept correct by hand. */}
        <fieldset className="flex gap-px rounded-md border border-line/70 bg-surface p-0.5">
          <legend className="sr-only">{t('meeting.yourResponse')}</legend>

          {RESPONSES.map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => onRespond(option.value)}
              aria-pressed={mine === option.value}
              className={`inline-flex min-h-6 items-center rounded px-2 py-0.5 text-[0.6875rem] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft ${
                mine === option.value
                  ? 'bg-accent/20 font-medium text-accent-soft'
                  : 'text-faint hover:text-content'
              }`}
            >
              {t(option.label)}
            </button>
          ))}
        </fieldset>

        <SaveMeeting workspaceId={workspaceId} meeting={meeting} />
        <AskHowItWent meeting={meeting} review={review} />

        <ManageActions
          workspaceId={workspaceId}
          meeting={meeting}
          canEdit={canEdit}
          canCancel={canCancel}
          noticeDays={noticeDays}
          onCancel={onCancel}
        />
      </div>
      {workspaceId ? (
        <>
          <MeetingNotes
            workspaceId={workspaceId}
            meetingId={meeting.id}
            mayRecordDecision={canRecordDecision}
          />
          {/* Its items in order, and the documents to read before it, for every meeting. */}
          <MeetingAgenda
            workspaceId={workspaceId}
            meetingId={meeting.id}
            onShowMotions={() => setMotionsOpen(true)}
          />
          <MeetingPapers workspaceId={workspaceId} meetingId={meeting.id} />
        </>
      ) : null}
      {workspaceId && motions ? (
        <MeetingMotions
          workspaceId={workspaceId}
          meetingId={meeting.id}
          meetingStartsAt={meeting.startsAt}
          members={motions.members}
          mayManageQuorum={motions.mayManageQuorum}
          checkInOpen={meeting.checkInOpen}
          open={motionsOpen}
          onOpenChange={setMotionsOpen}
        />
      ) : null}
      {/* Minutes go where motions do: a later meeting approves them by motion (O5). */}
      {workspaceId && motions ? (
        <MeetingMinutes workspaceId={workspaceId} meetingId={meeting.id} />
      ) : null}
      {workspaceId ? (
        <LinkedDecisions
          workspaceId={workspaceId}
          kind="meeting"
          refId={meeting.id}
          mayRecord={canRecordDecision}
          heading={t('meeting.decidedHere')}
          compact
        />
      ) : null}
    </article>
  );
}

/** What a failed save says: the server's own words where it gave them, else the fallback. */
function failure(error: Error | null, fallback: string): string | null {
  if (error instanceof ApiError) return error.message;
  return error ? fallback : null;
}

/** What is coming up, and the button that adds to it. */
export function MeetingsPanel({
  workspaceId,
  role,
  members,
  currentUserId,
}: {
  workspaceId: string;
  role: Role;
  members: Member[];
  currentUserId: string | null;
}) {
  const { t } = useT();
  const [scheduling, setScheduling] = useState(false);
  const [polling, setPolling] = useState(false);
  // Upcoming, or what has been: where the notes of a meeting just held are.
  const [scope, setScope] = useState<MeetingScope>('upcoming');
  // The committees a meeting may belong to (organization mode), and the one shown.
  const committees = useCommitteeChoices(workspaceId, role);
  const [chosen, setChosen] = useState<string | null>(null);
  const committeeId = committees.some((one) => one.id === chosen) ? chosen : null;

  const upcoming = useMeetings(workspaceId, scope, committeeId);
  const schedule = useScheduleMeeting(workspaceId);
  const findTime = useCreateTimePoll(workspaceId);
  const respond = useRespondToMeeting(workspaceId);
  const cancel = useCancelMeeting(workspaceId);
  // Motions are offered in organization mode (O8), where the workspace has
  // a voting seat in use (O4).
  const offered = useSeatsOffered(workspaceId);
  const seats = useSeats(workspaceId, offered);
  const voting =
    offered && (seats.data?.seats ?? []).some((seat) => seat.voting && !seat.archivedAt);
  const motions = voting ? { members, mayManageQuorum: can(role, 'seat:manage') } : null;
  /** Ask how it went, on a meeting with a week already begun: null elsewhere. */
  const reviewOf = (meeting: Meeting): HowItWent | null => {
    const heldAt = howItWentStart(meeting, role, new Date());
    return heldAt ? { workspaceId, members, heldAt } : null;
  };
  const noticeDays = useMeetingNoticeDays(workspaceId);

  const meetings = upcoming.data?.meetings ?? [];
  // A link to one meeting (from search) opens at it.
  useScrollToHash(meetings.length > 0);

  return (
    <div className="space-y-3">
      {can(role, 'meeting:create') ? (
        // Side by side at their own width on a wide screen; full width on a phone.
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
          <Button
            variant="primary"
            className="w-full sm:w-auto"
            onClick={() => setScheduling(true)}
          >
            {t('meeting.schedule')}
          </Button>
          {/* Offer a few times first, when nobody knows yet which suits everyone. */}
          <Button className="w-full sm:w-auto" onClick={() => setPolling(true)}>
            {t('timePoll.find')}
          </Button>
          <ImportCalendar workspaceId={workspaceId} />
        </div>
      ) : null}

      <TimePollsSection workspaceId={workspaceId} />

      <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-2">
        <ScopeTabs scope={scope} onChange={setScope} />
        <CommitteeFilter choices={committees} value={committeeId} onChange={setChosen} />
      </div>

      {upcoming.isError ? (
        <InlineError>{t('meeting.loadFailed')}</InlineError>
      ) : upcoming.isPending ? (
        <p className="text-xs text-faint">{t('meeting.loading')}</p>
      ) : meetings.length === 0 ? (
        <NoMeetings workspaceId={workspaceId} filtered={committeeId !== null} />
      ) : (
        <ul className="space-y-3">
          {meetings.map((meeting) => (
            <li key={meeting.id} id={`meeting-${meeting.id}`} className="scroll-mt-24">
              <MeetingCard
                workspaceId={workspaceId}
                meeting={meeting}
                currentUserId={currentUserId}
                canCancel={mayManageMeeting(meeting, currentUserId, role)}
                canEdit={mayEditMeeting(meeting, currentUserId, role, new Date())}
                noticeDays={noticeDays}
                canRecordDecision={can(role, 'decision:propose')}
                motions={motions}
                publicRecordOn={upcoming.data?.publicRecordOn ?? false}
                committees={committees}
                review={reviewOf(meeting)}
                onRespond={(response) => respond.mutate({ meetingId: meeting.id, response })}
                onCancel={() => cancel.mutate(meeting.id)}
              />
            </li>
          ))}
        </ul>
      )}

      <ScheduleDialog
        open={scheduling}
        members={members}
        committees={committees}
        noticeDays={noticeDays}
        currentUserId={currentUserId}
        saving={schedule.isPending}
        error={failure(schedule.error, t('meeting.scheduleFailed'))}
        onCancel={() => setScheduling(false)}
        onSubmit={(meeting) => schedule.mutate(meeting, { onSuccess: () => setScheduling(false) })}
      />
      <TimePollDialog
        open={polling}
        members={members}
        currentUserId={currentUserId}
        saving={findTime.isPending}
        error={failure(findTime.error, t('timePoll.createFailed'))}
        onCancel={() => setPolling(false)}
        onSubmit={(poll) => findTime.mutate(poll, { onSuccess: () => setPolling(false) })}
      />
    </div>
  );
}
