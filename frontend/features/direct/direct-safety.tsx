'use client';

import { DIRECT_REPORT_CONTEXT_MAX } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { Button } from '../../components/ui/primitives.tsx';
import { ApiError } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { formatExact } from '../../lib/time.ts';
import { workspaceQuery } from '../../lib/workspace-query.ts';
import { DirectDialog } from './direct-dialog.tsx';
import type { DirectMessage } from './direct-model.ts';
import {
  useBlock,
  useBlocks,
  useDirectReports,
  useReportDirect,
  useResolveReport,
} from './use-direct.ts';

/** The longest note a reporter may add, as the API takes it. */
const NOTE_MAX = 1000;

/**
 * Reporting a message: what goes to the admins is said before it goes,
 * and the reporter picks which of the messages just before it go along.
 */
export function ReportDialog({
  workspaceId,
  message,
  before,
  onClose,
}: {
  workspaceId: string;
  message: DirectMessage;
  /** The messages just before it, oldest first, that may go along. */
  before: readonly DirectMessage[];
  onClose: () => void;
}) {
  const { t } = useT();
  const report = useReportDirect(workspaceId);
  const [ticked, setTicked] = useState<readonly string[]>([]);
  const [note, setNote] = useState('');
  const noteId = useId();
  const choices = before.slice(-DIRECT_REPORT_CONTEXT_MAX);
  const toggle = (id: string) =>
    setTicked((now) => (now.includes(id) ? now.filter((x) => x !== id) : [...now, id]));

  return (
    <DirectDialog
      title={t('directSafety.reportTitle', { name: message.authorName })}
      onClose={onClose}
    >
      {(leave) =>
        report.isSuccess ? (
          <>
            <p role="status" className="text-sm text-muted">
              {t('directSafety.sent')}
            </p>
            <div className="mt-4 flex justify-end">
              <Button size="sm" onClick={leave}>
                {t('directSafety.done')}
              </Button>
            </div>
          </>
        ) : (
          <>
            <p className="text-sm leading-relaxed text-muted">{t('directSafety.explain')}</p>
            <blockquote className="mt-3 rounded-md border-l-2 border-danger/60 bg-surface px-3 py-2 text-sm text-content">
              {message.body || t('directSafety.picture')}
            </blockquote>
            {choices.length > 0 ? (
              <fieldset className="mt-3">
                <legend className="text-xs text-faint">{t('directSafety.alsoSend')}</legend>
                <ul className="mt-1 space-y-1">
                  {choices.map((m) => (
                    <li key={m.id}>
                      <label className="flex items-start gap-2 text-sm text-muted">
                        <input
                          type="checkbox"
                          checked={ticked.includes(m.id)}
                          onChange={() => toggle(m.id)}
                          className="mt-1 accent-accent"
                        />
                        <span className="min-w-0">
                          <span className="font-medium text-content">{m.authorName}</span>{' '}
                          <span className="line-clamp-2 break-words">
                            {m.body || t('directSafety.picture')}
                          </span>
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              </fieldset>
            ) : null}
            <label htmlFor={noteId} className="mt-3 block text-xs text-faint">
              {t('directSafety.note')}
            </label>
            <textarea
              id={noteId}
              value={note}
              maxLength={NOTE_MAX}
              onChange={(event) => setNote(event.target.value)}
              rows={3}
              name="report-note"
              className="mt-1 w-full resize-y rounded-md border border-line bg-surface px-3 py-2 text-sm text-content focus:border-accent-soft focus:outline-none"
            />
            {report.error ? (
              <p role="alert" className="mt-2 text-sm text-danger-soft">
                {report.error instanceof ApiError
                  ? report.error.message
                  : t('directSafety.notSent')}
              </p>
            ) : null}
            <div className="mt-4 flex justify-end gap-2">
              <Button size="sm" variant="ghost" onClick={leave}>
                {t('directSafety.cancel')}
              </Button>
              <Button
                size="sm"
                variant="danger"
                disabled={report.isPending}
                onClick={() =>
                  report.mutate({ messageId: message.id, includeIds: [...ticked], note })
                }
              >
                {t('directSafety.send')}
              </Button>
            </div>
          </>
        )
      }
    </DirectDialog>
  );
}

/** At the foot of the list: who you blocked, each a press from unblocked. Nothing when nobody. */
export function BlockedList({ workspaceId }: { workspaceId: string }) {
  const { t } = useT();
  const blocks = useBlocks(workspaceId);
  const unblock = useBlock(workspaceId);
  const list = blocks.data?.blocks ?? [];
  if (list.length === 0) return null;
  return (
    <details className="border-t border-line px-4 py-2 text-xs text-faint">
      <summary className="cursor-pointer rounded py-1 hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft">
        {t('directSafety.blocked', { count: list.length })}
      </summary>
      <ul className="mt-1 space-y-1">
        {list.map((person) => (
          <li key={person.userId} className="flex items-center justify-between gap-2">
            <span className="truncate text-muted">{person.name}</span>
            <button
              type="button"
              disabled={unblock.isPending}
              onClick={() => unblock.mutate({ userId: person.userId, blocked: false })}
              className="rounded px-1.5 py-0.5 text-faint hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50"
            >
              {t('directSafety.unblock')}
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}

/**
 * The admins' queue: reports of direct messages, open ones first. What a
 * participant chose to show is all there is to read here.
 */
export function DirectReports({ workspaceId }: { workspaceId: string }) {
  const { t, plural } = useT();
  const workspace = useQuery({
    ...workspaceQuery(workspaceId),
  });
  const reports = useDirectReports(workspaceId);
  const resolve = useResolveReport(workspaceId);
  const list = reports.data?.reports ?? [];
  const open = list.filter((report) => report.resolvedAt === null).length;
  // Nothing to say in a workspace that never had direct messages.
  if (!workspace.data?.workspace.directMessagesEnabled && list.length === 0) return null;
  return (
    <section
      aria-labelledby="direct-reports"
      className="rounded-xl border border-line/70 bg-raised p-4 shadow-card"
    >
      <h2 id="direct-reports" className="text-sm font-medium text-content">
        {open > 0 ? plural('directSafety.reportsOpen', open) : t('directSafety.reports')}
      </h2>
      <p className="mt-1 max-w-[60ch] text-sm text-muted">{t('directSafety.reportsLead')}</p>
      {reports.isSuccess && list.length === 0 ? (
        <p className="mt-3 text-sm text-faint">{t('directSafety.none')}</p>
      ) : null}
      <ul className="mt-3 space-y-3">
        {list.map((report) => (
          <li key={report.id} className="rounded-lg border border-line/60 bg-surface p-3">
            <p className="text-xs text-faint">
              <span className="font-medium text-content">
                {report.reporterName ?? t('directSafety.deletedAccount')}
              </span>{' '}
              {t('directSafety.reportedWord')}{' '}
              <span className="font-medium text-content">{report.reportedName}</span>
              <span aria-hidden="true"> · </span>
              <time dateTime={report.createdAt}>{formatExact(report.createdAt)}</time>
            </p>
            <ol className="mt-2 space-y-1">
              {report.messages.map((m) => (
                <li
                  key={`${m.createdAt}-${m.authorName}`}
                  className={`rounded px-2 py-1 text-sm ${m.reported ? 'border-l-2 border-danger/60 bg-raised text-content' : 'text-muted'}`}
                >
                  <span className="font-medium">{m.authorName}</span>{' '}
                  <span className="whitespace-pre-wrap break-words">
                    {m.body || (m.picture ? t('directSafety.pictureNotCopied') : '')}
                  </span>
                </li>
              ))}
            </ol>
            {report.note ? (
              <p className="mt-2 text-sm text-muted">
                <span className="text-faint">{t('directSafety.theirNote')} </span>
                {report.note}
              </p>
            ) : null}
            <div className="mt-2 flex items-center justify-end gap-2 text-xs text-faint">
              {report.resolvedAt ? (
                <span>
                  {report.resolvedByName
                    ? t('directSafety.resolvedBy', { name: report.resolvedByName })
                    : t('directSafety.resolved')}
                </span>
              ) : (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={resolve.isPending}
                  onClick={() => resolve.mutate(report.id)}
                >
                  {t('directSafety.markResolved')}
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
