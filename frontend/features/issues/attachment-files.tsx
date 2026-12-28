'use client';

import { BASE_URL } from '../../lib/api.ts';
import { fileSize } from '../../lib/file-size.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';

/** A PDF or text file on an issue, stored or still on the device. */
export type FileRow = {
  id: string;
  name: string;
  bytes: number;
  /** The members-only route that downloads it; none while it waits to upload. */
  url?: string;
  /** Said beside its size instead of "Waiting to upload", for one not queued yet. */
  note?: string;
  /** Its kind in a word (PDF, TXT, CSV, MD); PDF when not said. */
  badge?: string;
  /** Shown with a Remove button when the person may delete it. */
  onRemove?: () => void;
};

const ROW =
  'group flex min-h-11 items-center gap-3 rounded-lg border border-line bg-raised/40 px-3 py-2';
const BADGE =
  'grid h-8 w-8 shrink-0 place-items-center rounded-md bg-surface text-[0.625rem] font-semibold tracking-wide text-muted ring-1 ring-line';

function Name({ row }: { row: FileRow }) {
  const { t } = useT();
  return (
    <span className="min-w-0 flex-1">
      <span className="block truncate text-sm text-content">{row.name}</span>
      <span className="block text-xs text-faint">
        {row.url
          ? fileSize(row.bytes)
          : `${fileSize(row.bytes)} · ${row.note ?? t('files.waiting')}`}
      </span>
    </span>
  );
}

/**
 * The PDFs on an issue, as rows under its images. A stored one downloads
 * under its own name when clicked; it is never opened on the API's address.
 * One still on the device shows as waiting, dimmed and dashed like a
 * waiting image.
 */
export function AttachmentFiles({ rows }: { rows: FileRow[] }) {
  const { t } = useT();
  if (rows.length === 0) return null;
  return (
    <ul className="mt-2 grid gap-2 sm:grid-cols-2">
      {rows.map((row) => (
        <li
          key={row.id}
          data-attachment={row.id}
          className={row.url || row.note ? ROW : `${ROW} border-dashed opacity-60`}
        >
          <span aria-hidden className={BADGE}>
            {row.badge ?? 'PDF'}
          </span>
          {row.url ? (
            <a
              href={`${BASE_URL}${row.url}`}
              download={row.name}
              className="flex min-w-0 flex-1 items-center rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
              aria-label={t('files.download', { name: row.name, size: fileSize(row.bytes) })}
            >
              <Name row={row} />
            </a>
          ) : (
            <Name row={row} />
          )}
          {row.onRemove ? (
            <button
              type="button"
              onClick={row.onRemove}
              aria-label={t('files.removeNamed', { name: row.name })}
              className="rounded-md px-2 py-1 text-xs text-muted transition-colors hover:text-danger-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-focus-within:opacity-100"
            >
              {t('issue.remove')}
            </button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
