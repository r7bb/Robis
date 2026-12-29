import type { PublicRecord } from '../../lib/server-api.ts';
import { isoOf, noticeLength, noticeWhen } from './record-words.ts';

/**
 * An upcoming meeting's notice on the public record: when, where in the
 * only sense the page may say (online, never the link) and the agenda as
 * its organiser wrote it. The agenda is text, never markup: React escapes
 * it and its line breaks are kept by `white-space: pre-wrap`.
 */

type Notice = PublicRecord['notices'][number];

export function NoticeItem({ notice }: { notice: Notice }) {
  const how = [notice.online ? 'Online' : null, noticeLength(notice.durationMinutes)]
    .filter(Boolean)
    .join(' · ');
  return (
    <li className="border-t border-line pt-6">
      {notice.canceled ? (
        <p className="text-xs font-medium text-danger-soft">
          Cancelled: this meeting will not take place.
        </p>
      ) : null}
      <h3
        className={`text-balance text-lg font-semibold tracking-tight text-content ${
          notice.canceled ? 'mt-1 line-through decoration-1' : ''
        }`}
      >
        {notice.title}
      </h3>
      <p className="mt-1 text-sm text-content">
        <time dateTime={isoOf(notice.startsAt)}>
          {noticeWhen(notice.startsAt, notice.timeZone)}
        </time>
      </p>
      <p className="mt-0.5 text-xs text-muted">{how}</p>
      {notice.agenda ? (
        <div className="mt-4">
          <p className="text-xs font-medium text-muted">Agenda</p>
          <p className="mt-1 max-w-[70ch] whitespace-pre-wrap break-words text-sm leading-relaxed text-content">
            {notice.agenda}
          </p>
        </div>
      ) : null}
    </li>
  );
}
