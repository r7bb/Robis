'use client';

import { Button } from '../../components/ui/primitives.tsx';
import { fileSize } from '../../lib/file-size.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';

/**
 * The receipts picked for a new request, before it is sent: each by name
 * and size, with Remove to take one out. Nothing shown until one is picked.
 */
export function ChosenReceipts({
  files,
  onRemove,
}: {
  files: readonly File[];
  onRemove: (index: number) => void;
}) {
  const { t } = useT();
  if (files.length === 0) return null;
  return (
    <ul aria-label={t('reimburse.form.chosen')} className="divide-y divide-line/60 text-sm">
      {files.map((file, index) => (
        <li
          key={`${file.name}-${file.size}-${file.lastModified}`}
          className="flex min-h-10 items-center gap-3 py-1.5"
        >
          <span className="min-w-0 flex-1 truncate text-content" title={file.name}>
            {file.name}
          </span>
          <span className="shrink-0 tabular-nums text-faint">{fileSize(file.size)}</span>
          <Button
            variant="ghost"
            onClick={() => onRemove(index)}
            aria-label={t('reimburse.form.removeNamed', { name: file.name })}
            className="shrink-0"
          >
            {t('reimburse.form.remove')}
          </Button>
        </li>
      ))}
    </ul>
  );
}
