'use client';

import { contracts } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { ON_TINT_FAINT } from '../../lib/selection-ink.ts';
import { formatDay, formatTime } from '../../lib/time.ts';
import { WorkspaceMarkdown } from './workspace-markdown.tsx';

/**
 * History: how the document read at moments while it changed, newest first.
 * Choosing one shows it whole; Put this back keeps the text there now as a
 * version, then writes the chosen one into the document as one edit, which
 * everyone editing sees and which can be undone the same way.
 */
export function DocumentHistory({
  workspaceId,
  documentId,
  current,
  canRestore,
  onRestore,
}: {
  workspaceId: string;
  documentId: string;
  /** The text as it stands, so a version that reads the same says so. */
  current: string;
  canRestore: boolean;
  onRestore: (text: string) => void;
}) {
  const { t } = useT();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<string | null>(null);
  // What is there now is kept first, so putting a version back can be undone.
  const restore = useMutation({
    mutationFn: async (text: string) => {
      await call(contracts['documents.keepVersion'], { params: { workspaceId, documentId } });
      onRestore(text);
    },
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ['document-versions', workspaceId, documentId] }),
  });
  const versions = useQuery({
    queryKey: ['document-versions', workspaceId, documentId],
    queryFn: () => call(contracts['documents.versions'], { params: { workspaceId, documentId } }),
    enabled: open,
  });
  const version = useQuery({
    queryKey: ['document-version', workspaceId, documentId, chosen],
    queryFn: () =>
      call(contracts['documents.version'], {
        params: { workspaceId, documentId, versionId: chosen! },
      }),
    enabled: chosen !== null,
  });

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="-ml-2 rounded-md px-2 py-1 text-xs text-muted transition-colors hover:bg-raised hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
      >
        {t('doc.history')}
      </button>
    );
  }

  const list = versions.data?.versions ?? [];
  const text = version.data?.version.text;
  return (
    <section
      aria-label={t('doc.history')}
      className="mt-4 grid gap-4 rounded-xl border border-line/70 bg-raised p-4 shadow-card sm:grid-cols-[14rem_1fr]"
    >
      <div className="min-w-0">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-content">{t('doc.history')}</h2>
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              setChosen(null);
            }}
            className="rounded text-xs text-faint transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
          >
            {t('doc.historyClose')}
          </button>
        </div>
        {versions.isPending ? <p className="mt-2 text-xs text-faint">{t('doc.loading')}</p> : null}
        {!versions.isPending && list.length === 0 ? (
          <p className="mt-2 text-xs text-faint">{t('doc.historyNone')}</p>
        ) : null}
        <ul className="mt-2 max-h-72 space-y-0.5 overflow-y-auto">
          {list.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                aria-pressed={chosen === item.id}
                onClick={() => setChosen(item.id)}
                className={`group w-full rounded-md px-2 py-1.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft ${
                  chosen === item.id ? 'bg-accent/15' : 'hover:bg-content/5'
                }`}
              >
                <span className="block text-xs tabular-nums text-content">
                  {formatDay(item.createdAt)}, {formatTime(item.createdAt)}
                </span>
                <span className={`block truncate text-[0.6875rem] ${ON_TINT_FAINT}`}>
                  {item.preview || t('doc.historyEmpty')}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      <VersionView
        workspaceId={workspaceId}
        chosen={chosen !== null}
        text={text}
        current={current}
        canRestore={canRestore && !restore.isPending}
        onRestore={(text) => restore.mutate(text)}
      />
    </section>
  );
}

/** One version, whole, with Put this back when it differs from the document. */
function VersionView({
  workspaceId,
  chosen,
  text,
  current,
  canRestore,
  onRestore,
}: {
  workspaceId: string;
  chosen: boolean;
  text: string | undefined;
  current: string;
  canRestore: boolean;
  onRestore: (text: string) => void;
}) {
  const { t } = useT();
  if (!chosen) return <p className="text-xs text-faint">{t('doc.historyChoose')}</p>;
  if (text === undefined) return <p className="text-xs text-faint">{t('doc.loading')}</p>;
  return (
    <div className="min-w-0">
      <div className="max-h-72 overflow-auto rounded-lg border border-line/70 bg-surface p-3">
        {text ? (
          <WorkspaceMarkdown workspaceId={workspaceId} text={text} headingStart={3} compact />
        ) : (
          <p className="text-sm text-muted">{t('doc.historyEmpty')}</p>
        )}
      </div>
      <div className="mt-2 flex items-center gap-2">
        {text === current ? (
          <span className="text-xs text-faint">{t('doc.historySame')}</span>
        ) : canRestore ? (
          <button
            type="button"
            onClick={() => onRestore(text)}
            className="rounded-md bg-accent px-2.5 py-1 text-xs font-medium text-accent-contrast shadow-card transition-[background-color,transform] hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft motion-safe:active:scale-[0.98]"
          >
            {t('doc.historyRestore')}
          </button>
        ) : (
          <span className="text-xs text-faint">{t('doc.historyReconnecting')}</span>
        )}
      </div>
    </div>
  );
}
