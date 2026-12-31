'use client';

import { MEETING_MAX_MINUTES, MEETING_MIN_MINUTES } from '@robis/shared/limits';
import { Button } from '../../components/ui/primitives.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { DURATIONS, Field, INPUT } from './meeting-form-parts.tsx';
import { ShortNoticeWarning } from './short-notice.tsx';

/**
 * The fields scheduling a meeting and editing one share: its title, when
 * it starts and for how long, and its join link. Each takes its value and
 * a change handler, so the dialog around it owns the draft.
 */

/** The lengths on offer, with one already chosen elsewhere among them in order. */
export function durationsWith(chosen: number | null): number[] {
  const all = new Set<number>(DURATIONS);
  if (chosen !== null) all.add(chosen);
  return [...all]
    .filter((minutes) => minutes >= MEETING_MIN_MINUTES && minutes <= MEETING_MAX_MINUTES)
    .sort((a, b) => a - b);
}

/**
 * A room name with enough entropy that it cannot be guessed.
 *
 * The link is the only thing protecting the room, so a readable slug like
 * `robis-standup` would be a room anyone could walk into. 128 bits of
 * randomness via `crypto`; `Math.random` is not suitable for something
 * acting as a credential.
 */
function generateRoomUrl(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const slug = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');

  return `https://meet.jit.si/robis-${slug}`;
}

export function TitleField({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string;
  onChange: (title: string) => void;
}) {
  const { t } = useT();
  return (
    <Field id={id} label={t('meeting.title')}>
      <input
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        maxLength={200}
        required
        placeholder={t('meeting.titlePlaceholder')}
        className={INPUT}
      />
    </Field>
  );
}

/**
 * Start and length side by side, with the short notice warning under them.
 * `noticeStart` is the start to warn about, or empty for none (an edit
 * that leaves the start alone gives no new notice).
 */
export function WhenFields({
  id,
  startsAt,
  onStartsAt,
  minutes,
  onMinutes,
  offered,
  noticeStart,
  noticeDays,
}: {
  id: string;
  startsAt: string;
  onStartsAt: (startsAt: string) => void;
  minutes: number;
  onMinutes: (minutes: number) => void;
  /** The lengths on offer, in minutes. */
  offered: readonly number[];
  noticeStart: string;
  noticeDays: number | null;
}) {
  const { t } = useT();
  return (
    <div>
      <div className="grid grid-cols-2 gap-3">
        <Field id={`${id}-start`} label={t('meeting.starts')}>
          <input
            id={`${id}-start`}
            type="datetime-local"
            value={startsAt}
            onChange={(event) => onStartsAt(event.target.value)}
            required
            className={INPUT}
          />
        </Field>

        <Field id={`${id}-duration`} label={t('meeting.duration')}>
          <select
            id={`${id}-duration`}
            value={minutes}
            onChange={(event) => onMinutes(Number(event.target.value))}
            className={INPUT}
          >
            {/* In minutes, as the usual lengths are, so a drawn 75 sits plainly between 60 and 90. */}
            {offered.map((length) => (
              <option key={length} value={length}>
                {t('meeting.minutes', { count: length })}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {/* Under the start, as it changes: a warning only, the meeting still saves. */}
      <ShortNoticeWarning startsAt={noticeStart} noticeDays={noticeDays} />
    </div>
  );
}

/** The join link, with Generate for a random room, and a plain note of whose room that is. */
export function JoinLinkField({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string;
  onChange: (joinUrl: string) => void;
}) {
  const { t } = useT();
  return (
    <Field id={id} label={t('meeting.joinLink')} optional>
      <div className="flex gap-2">
        <input
          id={id}
          type="url"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder="https://…"
          className={INPUT}
        />

        <Button size="sm" onClick={() => onChange(generateRoomUrl())}>
          {t('meeting.generate')}
        </Button>
      </div>

      {/*
       * Said plainly, because it is the one thing on this form that
       * involves anyone outside Robis. "Generate" mints a URL for the
       * public Jitsi instance; Robis does not run it, does not book it,
       * and cannot promise it will be there.
       */}
      <p className="mt-1 text-[0.625rem] text-faint">{t('meeting.generateNote')}</p>
    </Field>
  );
}
