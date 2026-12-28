'use client';

import { contracts, durationText, type ProofCategory, proofCategoriesOf } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '../../components/ui/primitives.tsx';
import { ApiError, call } from '../../lib/api.ts';
import { dateFormat } from '../../lib/i18n/format.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { meQuery } from '../../lib/me-query.ts';
import { useLeaving } from '../../lib/use-leaving.ts';
import { useOverlay } from '../../lib/use-overlay.ts';
import { workspaceQuery } from '../../lib/workspace-query.ts';
import { CATEGORY_TITLE, type RecordCategory } from '../contribution/contribution-model.ts';

type Period = { from: string; to: string; timeZone: string };

/** A calendar day in the reader's language, with the year: a CV is read years later. */
function dayWords(day: string): string {
  return dateFormat({ day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${day}T00:00:00Z`),
  );
}

/**
 * Your own proof of work page for this workspace: off until you publish
 * it, from a preview that says plainly what becomes public; once up, its
 * link and a way to take it down.
 */
export function PublishProof({
  workspaceId,
  period,
  categories,
}: {
  workspaceId: string;
  period: Period;
  categories: readonly RecordCategory[];
}) {
  const { t } = useT();
  const queryClient = useQueryClient();
  const key = ['proof', workspaceId] as const;
  const mine = useQuery({
    queryKey: key,
    queryFn: () => call(contracts['proofs.mine'], { params: { workspaceId } }),
  });
  const [open, setOpen] = useState(false);
  const takeDown = useMutation({
    mutationFn: () => call(contracts['proofs.unpublish'], { params: { workspaceId } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: key }),
  });
  if (!mine.data) return null;
  const { page, signing, allowed } = mine.data;
  return (
    <section aria-labelledby="proof-heading" className="mt-10 border-t border-line/60 pt-5">
      <h2 id="proof-heading" className="text-sm font-semibold text-content">
        {t('proof.heading')}
      </h2>
      <p className="mt-1 max-w-[65ch] text-pretty text-xs leading-relaxed text-muted">
        {t('proof.lead')}
      </p>
      {page ? (
        <LivePage
          page={page}
          busy={takeDown.isPending}
          failed={takeDown.isError}
          onTakeDown={() => takeDown.mutate()}
        />
      ) : !allowed ? (
        <p className="mt-3 text-xs text-faint">{t('proof.notHere')}</p>
      ) : signing ? (
        <Button size="sm" className="mt-3" onClick={() => setOpen(true)}>
          {t('proof.publish')}
        </Button>
      ) : (
        <p className="mt-3 text-xs text-faint">{t('proof.off')}</p>
      )}
      {open ? (
        <PublishDialog
          workspaceId={workspaceId}
          period={period}
          categories={proofCategoriesOf(categories)}
          onClose={() => setOpen(false)}
          onPublished={() => {
            setOpen(false);
            void queryClient.invalidateQueries({ queryKey: key });
          }}
        />
      ) : null}
    </section>
  );
}

type Live = { path: string; from: string; to: string; listed: boolean };

function LivePage({
  page,
  busy,
  failed,
  onTakeDown,
}: {
  page: Live;
  busy: boolean;
  failed: boolean;
  onTakeDown: () => void;
}) {
  const { t } = useT();
  const [copied, setCopied] = useState(false);
  const copy = () => {
    void navigator.clipboard.writeText(`${window.location.origin}${page.path}`).then(
      () => setCopied(true),
      () => setCopied(false),
    );
  };
  return (
    <div className="mt-3 space-y-2">
      <p className="text-sm text-content">
        {t('proof.live', { from: dayWords(page.from), to: dayWords(page.to) })}{' '}
        <span className="text-muted">{t(page.listed ? 'proof.listed' : 'proof.unlisted')}</span>
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <a
          href={page.path}
          target="_blank"
          rel="noopener"
          className="inline-flex min-h-8 items-center rounded-md border border-line bg-raised px-2.5 text-xs font-medium text-content shadow-card transition-colors hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
        >
          {t('proof.open')}
        </a>
        <Button size="sm" onClick={copy}>
          {t(copied ? 'proof.copied' : 'proof.copy')}
        </Button>
        <Button size="sm" variant="ghost" onClick={onTakeDown} disabled={busy}>
          {t(busy ? 'proof.takingDown' : 'proof.takeDown')}
        </Button>
      </div>
      <p role="status" aria-live="polite" className="sr-only">
        {copied ? t('proof.copied') : ''}
      </p>
      {failed ? (
        <p role="alert" className="text-xs text-danger-soft">
          {t('proof.takeDownFailed')}
        </p>
      ) : null}
    </div>
  );
}

/**
 * The preview and the question: what the page will show, what becomes
 * public, and whether search engines may list it (off unless ticked).
 */
function PublishDialog({
  workspaceId,
  period,
  categories,
  onClose,
  onPublished,
}: {
  workspaceId: string;
  period: Period;
  categories: readonly ProofCategory[];
  onClose: () => void;
  onPublished: () => void;
}) {
  const { t } = useT();
  const me = useQuery(meQuery());
  const workspace = useQuery(workspaceQuery(workspaceId));
  const [listed, setListed] = useState(false);
  const titleId = useId();
  const listedId = useId();
  const layerRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const publish = useMutation({
    mutationFn: () =>
      call(contracts['proofs.publish'], { params: { workspaceId }, body: { ...period, listed } }),
    onSuccess: onPublished,
  });
  const dismiss = useLeaving(layerRef, onClose);
  useEffect(() => {
    opener.current = document.activeElement as HTMLElement | null;
    cancelRef.current?.focus();
  }, []);
  useOverlay({
    active: true,
    onClose: dismiss,
    panel: panelRef,
    returnFocus: () => opener.current,
  });

  return createPortal(
    <div
      ref={layerRef}
      className="modal-layer fixed inset-0 z-50 flex items-center justify-center p-4"
      role="presentation"
    >
      <button
        type="button"
        aria-label={t('proof.dialog.close')}
        tabIndex={-1}
        onClick={dismiss}
        className="absolute inset-0 h-full w-full cursor-default bg-black/60"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="modal-panel relative max-h-[calc(100dvh-2rem)] w-full max-w-lg overflow-y-auto rounded-2xl border border-line bg-raised p-5 shadow-dialog sm:p-6"
      >
        <h2 id={titleId} className="text-base font-semibold text-content">
          {t('proof.dialog.title')}
        </h2>
        <p className="mt-2 rounded-md border border-line bg-surface px-3 py-2 text-pretty text-xs leading-relaxed text-content">
          {t('proof.dialog.public')}
        </p>

        <h3 className="mt-4 text-xs font-medium text-muted">{t('proof.dialog.preview')}</h3>
        <div className="mt-2 rounded-xl border border-line/70 bg-surface p-4">
          <p className="text-sm font-semibold text-content">
            {me.data?.user.name}{' '}
            {me.data ? (
              <span className="font-normal text-muted">@{me.data.user.username}</span>
            ) : null}
          </p>
          <p className="text-xs text-muted">
            {workspace.data?.workspace.name} ·{' '}
            {t('proof.dialog.period', { from: dayWords(period.from), to: dayWords(period.to) })}
          </p>
          <ul className="mt-3 divide-y divide-line/50">
            {categories.map((entry) => (
              <PreviewLine key={entry.category} entry={entry} />
            ))}
          </ul>
        </div>

        <p className="mt-3 text-pretty text-xs leading-relaxed text-muted">
          {t('proof.dialog.stays')}
        </p>
        <p className="mt-2 text-pretty text-xs leading-relaxed text-muted">
          {t('proof.dialog.signed')}
        </p>

        <div className="mt-4 flex min-h-10 items-center gap-2">
          <input
            id={listedId}
            type="checkbox"
            checked={listed}
            onChange={(event) => setListed(event.target.checked)}
            className="size-4 accent-accent"
          />
          <label htmlFor={listedId} className="text-sm text-content">
            {t('proof.dialog.listed')}
          </label>
        </div>

        {publish.isError ? (
          <p role="alert" className="mt-3 text-sm text-danger-soft">
            {/* A refusal says why (a sandbox, an address to confirm, pages off, a name too long); anything else, try again. */}
            {publish.error instanceof ApiError &&
            (publish.error.status === 403 || publish.error.status === 422)
              ? publish.error.message
              : t('proof.dialog.failed')}
          </p>
        ) : null}

        <div className="mt-5 flex justify-end gap-2">
          <button
            ref={cancelRef}
            type="button"
            onClick={dismiss}
            disabled={publish.isPending}
            className="rounded-md border border-line bg-raised px-3 py-1.5 text-sm text-content shadow-card transition-colors hover:border-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50"
          >
            {t('proof.dialog.cancel')}
          </button>
          <Button
            variant="primary"
            size="md"
            onClick={() => publish.mutate()}
            disabled={publish.isPending}
          >
            {t(publish.isPending ? 'proof.dialog.publishing' : 'proof.dialog.confirm')}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function PreviewLine({ entry }: { entry: ProofCategory }) {
  const { t } = useT();
  const verifiable = entry.source === 'audit_trail';
  return (
    <li className="flex min-h-9 items-center justify-between gap-3 text-sm">
      <span className="flex min-w-0 items-center gap-2">
        <span className="truncate text-muted">{t(CATEGORY_TITLE[entry.category])}</span>
        <span
          className={`shrink-0 rounded-full border px-1.5 py-px text-[0.6875rem] font-medium leading-4 ${
            verifiable ? 'border-accent/40 text-accent-soft' : 'border-line text-muted'
          }`}
        >
          {t(verifiable ? 'contribution.badge.trail' : 'contribution.badge.tables')}
        </span>
      </span>
      <span className="shrink-0 font-semibold tabular-nums text-content">
        {entry.minutes !== null
          ? t('proof.logged', { time: durationText(entry.minutes) })
          : entry.count}
      </span>
    </li>
  );
}
