'use client';

import { contracts } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { InlineError } from '../../components/ui/primitives.tsx';
import { ApiError, call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { parseRewindAt, REWIND_PARAM, withRewindAt } from '../rewind/rewind-model.ts';
import { focusWhenShown, RewindTimeline, timelineControl } from '../rewind/rewind-timeline.tsx';
import { momentLine } from '../rewind/rewind-words.ts';
import { versionAt, versionDays, versionSpan, versionStops } from './document-rewind.ts';
import { WorkspaceMarkdown } from './workspace-markdown.tsx';

/** Set by the History button, so the timeline takes focus as it opens (not on a pasted link). */
let openedFromButton = false;

/** The History button, found again for Back to now. */
const historyButton = () => document.querySelector<HTMLElement>('[data-document-history-open]');

const BACK =
  'inline-flex min-h-11 items-center rounded-full bg-accent px-3 text-sm font-medium text-accent-contrast transition-colors hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft focus-visible:ring-offset-2 focus-visible:ring-offset-surface sm:min-h-8 sm:text-xs';
const RESTORE =
  'inline-flex min-h-11 items-center rounded-full border border-line bg-surface px-3 text-sm font-medium text-content shadow-card transition-colors hover:border-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:cursor-not-allowed disabled:opacity-60 sm:min-h-8 sm:text-xs';

/**
 * The moment a document is rewound to, from the address (`?at=`), and a way
 * to move it, to the millisecond, as versions can be a moment apart; null
 * takes it out, for Back to now. The rest of the address is kept.
 */
export function useDocumentRewind() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const at = parseRewindAt(params.get(REWIND_PARAM));
  const go = useCallback(
    (next: Date | null) => {
      const query = withRewindAt(params.toString(), next, true);
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [params, pathname, router],
  );
  return { at, go };
}

/**
 * History, as Rewind (R6): closed, a History button; open, the board's
 * timeline over the versions kept as the document changed, the document
 * read only as it was at the moment chosen, and Restore this version for
 * whoever may edit it. The moment lives in the address, so a document as
 * it was is a link.
 */
export function DocumentHistory({
  workspaceId,
  documentId,
  current,
  canRestore,
  at,
  onGo,
}: {
  workspaceId: string;
  documentId: string;
  /** The text as it stands, so a version that reads the same says so. */
  current: string;
  /** Whoever may edit the document may restore a version of it. */
  canRestore: boolean;
  at: Date | null;
  onGo: (at: Date | null) => void;
}) {
  const { t } = useT();
  if (!at) {
    return (
      <button
        type="button"
        data-document-history-open=""
        onClick={() => {
          openedFromButton = true;
          onGo(new Date());
        }}
        className="-ml-2 rounded-md px-2 py-1 text-xs text-muted transition-colors hover:bg-raised hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
      >
        {t('doc.history')}
      </button>
    );
  }
  return (
    <DocumentRewind
      workspaceId={workspaceId}
      documentId={documentId}
      current={current}
      canRestore={canRestore}
      at={at}
      onGo={onGo}
    />
  );
}

function DocumentRewind({
  workspaceId,
  documentId,
  current,
  canRestore,
  at,
  onGo,
}: {
  workspaceId: string;
  documentId: string;
  current: string;
  canRestore: boolean;
  at: Date;
  onGo: (at: Date | null) => void;
}) {
  const { t } = useT();
  const [opened] = useState(() => Date.now());
  const versions = useQuery({
    queryKey: ['document-versions', workspaceId, documentId],
    queryFn: () => call(contracts['documents.versions'], { params: { workspaceId, documentId } }),
  });
  const list = useMemo(() => versions.data?.versions ?? [], [versions.data]);
  const moment = at.getTime();
  const span = useMemo(
    () => versionSpan(list, Math.max(opened, moment, ...versionStops(list))),
    [list, opened, moment],
  );
  const days = useMemo(() => versionDays(list), [list]);
  const stops = useMemo(() => versionStops(list), [list]);
  const shown = versionAt(list, moment);
  const onMove = useCallback((next: number) => onGo(new Date(next)), [onGo]);

  useEffect(() => {
    if (!openedFromButton) return;
    openedFromButton = false;
    focusWhenShown(timelineControl);
  }, []);

  const back = () => {
    onGo(null);
    focusWhenShown(historyButton);
  };

  return (
    <section
      aria-label={t('doc.history')}
      data-document-rewind=""
      className="mt-4 rounded-xl border border-line/70 bg-content/[0.035] p-3 shadow-card sm:p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1 basis-60">
          <h2 aria-live="polite" className="text-sm font-medium text-content">
            {shown
              ? t('doc.asOf', { when: momentLine(shown.createdAt) })
              : versions.isPending
                ? t('doc.loading')
                : t('doc.history')}
          </h2>
          <p className="mt-0.5 text-xs text-muted">{t('doc.rewindReadOnly')}</p>
        </div>
        <button type="button" data-rewind-back="" onClick={back} className={BACK}>
          {t('rewind.backToNow')}
        </button>
      </div>
      {versions.isError ? (
        <p role="alert" className="mt-3 text-xs text-muted">
          {t('doc.historyFailed')}
        </p>
      ) : null}
      {versions.isSuccess && list.length === 0 ? (
        <p className="mt-3 text-xs text-faint">{t('doc.historyNone')}</p>
      ) : null}
      {list.length > 0 ? (
        <>
          <RewindTimeline at={moment} span={span} days={days} stops={stops} onMove={onMove} />
          {shown ? (
            <VersionView
              workspaceId={workspaceId}
              documentId={documentId}
              versionId={shown.id}
              current={current}
              canRestore={canRestore}
              onRestored={(next) => onGo(next)}
            />
          ) : (
            <p className="mt-3 text-sm text-muted">{t('doc.beforeFirst')}</p>
          )}
        </>
      ) : null}
    </section>
  );
}

/**
 * One version, whole and read only, with Restore this version when it
 * differs from the document: a new version with its words, which moves the
 * timeline there; every version before it stays.
 */
function VersionView({
  workspaceId,
  documentId,
  versionId,
  current,
  canRestore,
  onRestored,
}: {
  workspaceId: string;
  documentId: string;
  versionId: string;
  current: string;
  canRestore: boolean;
  onRestored: (at: Date) => void;
}) {
  const { t } = useT();
  const queryClient = useQueryClient();
  const [said, setSaid] = useState('');
  const version = useQuery({
    queryKey: ['document-version', workspaceId, documentId, versionId],
    queryFn: () =>
      call(contracts['documents.version'], { params: { workspaceId, documentId, versionId } }),
    // A version never changes once kept.
    staleTime: Number.POSITIVE_INFINITY,
  });
  const restore = useMutation({
    mutationFn: (id: string) =>
      call(contracts['documents.restoreVersion'], {
        params: { workspaceId, documentId, versionId: id },
      }),
    onSuccess: async ({ version: made }) => {
      setSaid(t('doc.restored'));
      await queryClient.invalidateQueries({
        queryKey: ['document-versions', workspaceId, documentId],
      });
      onRestored(new Date(made.createdAt));
    },
  });
  const text = version.data?.version.text;
  // A failure is told beside the version it was for, not the next one chosen.
  const error = restore.variables === versionId ? restore.error : null;

  return (
    <div className="mt-3">
      <div
        data-document-version=""
        aria-busy={version.isPending}
        className="rounded-lg border border-line/70 bg-surface p-3 sm:p-4"
      >
        <VersionText workspaceId={workspaceId} text={text} failed={version.isError} />
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
        {text === undefined ? null : text === current ? (
          <span className="text-xs text-faint">{t('doc.historySame')}</span>
        ) : canRestore ? (
          <button
            type="button"
            data-document-restore=""
            disabled={restore.isPending}
            onClick={() => {
              setSaid('');
              restore.mutate(versionId);
            }}
            className={RESTORE}
          >
            {t('doc.historyRestore')}
          </button>
        ) : null}
        <p aria-live="polite" className="text-xs text-muted">
          {said}
        </p>
      </div>
      {error ? (
        <div className="mt-1">
          <InlineError>
            {error instanceof ApiError && error.status === 409
              ? t('doc.historySame')
              : t('doc.restoreFailed')}
          </InlineError>
        </div>
      ) : null}
    </div>
  );
}

/** A version's words, read only, or why they are not shown yet. */
function VersionText({
  workspaceId,
  text,
  failed,
}: {
  workspaceId: string;
  text: string | undefined;
  failed: boolean;
}) {
  const { t } = useT();
  if (failed) {
    return (
      <p role="alert" className="text-sm text-muted">
        {t('doc.versionFailed')}
      </p>
    );
  }
  if (text === undefined) return <p className="text-sm text-faint">{t('doc.loading')}</p>;
  if (!text) return <p className="text-sm text-muted">{t('doc.historyEmpty')}</p>;
  return <WorkspaceMarkdown workspaceId={workspaceId} text={text} headingStart={3} compact />;
}
