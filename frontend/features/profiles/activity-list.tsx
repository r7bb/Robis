import { describeEvent } from '../../lib/audit-events.ts';
import { formatDateTime } from '../../lib/i18n/format.ts';
import { ago } from '../../lib/time.ts';
import type { ProfileData } from './profile-model.ts';

type Events = ProfileData['activity'];

/** Someone's events as lines, each with when: a profile's recent activity, or one day of it. */
export function ActivityList({ events }: { events: Events }) {
  return (
    <ul className="mt-3 divide-y divide-line rounded-lg border border-line bg-raised">
      {events.map((event) => (
        <li
          key={event.id}
          className="flex items-baseline justify-between gap-3 px-4 py-2.5 text-sm"
        >
          <span className="min-w-0 break-words text-muted">
            {describeEvent(event.eventType, event.payload)}
          </span>
          <time
            dateTime={event.createdAt}
            title={formatDateTime(event.createdAt)}
            className="shrink-0 text-xs text-faint"
          >
            {ago(event.createdAt)}
          </time>
        </li>
      ))}
    </ul>
  );
}
