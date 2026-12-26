'use client';

import { contracts } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { Switch } from '../../components/ui/switch.tsx';
import { ApiError, call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';

/** How long Copied shows before Copy comes back. */
const COPIED_MS = 2000;

const linkKey = (workspaceId: string, documentId: string) => [
  'document',
  workspaceId,
  documentId,
  'link',
];

/**
 * Share by link, for those who may edit the document: one switch lets
 * anyone with the address read it, read only, without an account. On, it
 * shows the address to copy, whether the page names the workspace, and a
 * way to make a new link so the old one stops working. Off ends the
 * address at once.
 */
export function ShareLink({
  allowed,
  workspaceId,
  documentId,
}: {
  /** A published text document, and one who may edit it: nothing otherwise. */
  allowed: boolean;
  workspaceId: string;
  documentId: string;
}) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const wrapper = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);

  // Escape or a press outside closes it, and focus goes back to the button.
  useEffect(() => {
    if (!open) return;
    const close = () => {
      setOpen(false);
      toggle.current?.focus();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    const onPointer = (event: PointerEvent) => {
      if (!wrapper.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [open]);

  if (!allowed) return null;
  return (
    <div ref={wrapper} data-print-hide="" className="relative">
      <button
        ref={toggle}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((was) => !was)}
        className="rounded px-2 py-1 text-xs text-muted transition-colors hover:bg-surface hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
      >
        {t('docLink.open')}
      </button>
      {open ? (
        <div
          id={panelId}
          className="absolute left-0 top-full z-30 sm:left-auto sm:right-0 mt-2 w-[min(23rem,calc(100vw-2rem))] rounded-xl border border-line bg-raised p-4 text-left shadow-card"
        >
          <SharePanel workspaceId={workspaceId} documentId={documentId} />
        </div>
      ) : null}
    </div>
  );
}

function SharePanel({ workspaceId, documentId }: { workspaceId: string; documentId: string }) {
  const { t } = useT();
  const queryClient = useQueryClient();
  const key = linkKey(workspaceId, documentId);
  const heading = useId();
  const nameLabel = useId();
  const state = useQuery({
    queryKey: key,
    queryFn: () => call(contracts['documents.link'], { params: { workspaceId, documentId } }),
  });
  const settled = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: key }),
      // The page's "Shared by link" mark.
      queryClient.invalidateQueries({
        queryKey: ['document', workspaceId, documentId],
        exact: true,
      }),
    ]);
  };
  const share = useMutation({
    mutationFn: (showWorkspace?: boolean) =>
      call(contracts['documents.share'], {
        params: { workspaceId, documentId },
        body: showWorkspace === undefined ? {} : { showWorkspace },
      }),
    onSettled: settled,
  });
  const unshare = useMutation({
    mutationFn: () => call(contracts['documents.unshare'], { params: { workspaceId, documentId } }),
    onSettled: settled,
  });
  const renew = useMutation({
    mutationFn: () =>
      call(contracts['documents.renewLink'], { params: { workspaceId, documentId }, body: {} }),
    onSettled: settled,
  });

  const link = state.data?.link ?? null;
  const busy = share.isPending || unshare.isPending || renew.isPending;
  const failed = share.error ?? unshare.error ?? renew.error ?? state.error;

  return (
    <section aria-labelledby={heading} className="space-y-3">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 id={heading} className="text-sm font-medium text-content">
            {t('docLink.anyone')}
          </h2>
          <p className="mt-1 text-xs text-muted">
            {link ? t('docLink.onNote') : t('docLink.offNote')}
          </p>
        </div>
        <Switch
          checked={Boolean(link)}
          onChange={(on) => (on ? share.mutate(undefined) : unshare.mutate())}
          disabled={!state.isSuccess || busy}
          labelledBy={heading}
        />
      </div>

      {link ? (
        <>
          <Address path={link.path} />
          <div className="flex items-start justify-between gap-4">
            <p id={nameLabel} className="text-xs text-muted">
              {t('docLink.showWorkspace')}
            </p>
            <Switch
              checked={link.showWorkspace}
              onChange={(next) => share.mutate(next)}
              disabled={busy}
              labelledBy={nameLabel}
            />
          </div>
          <Renew busy={busy} onRenew={() => renew.mutate()} />
        </>
      ) : null}

      {failed ? (
        <InlineError>
          {failed instanceof ApiError ? failed.message : t('docLink.failed')}
        </InlineError>
      ) : null}
    </section>
  );
}

/** The address to copy or open, on this site's own origin. */
function Address({ path }: { path: string }) {
  const { t } = useT();
  const id = useId();
  const [copy, setCopy] = useState<'idle' | 'copied' | 'failed'>('idle');
  useEffect(() => {
    if (copy !== 'copied') return;
    const reset = setTimeout(() => setCopy('idle'), COPIED_MS);
    return () => clearTimeout(reset);
  }, [copy]);
  const address = typeof window === 'undefined' ? path : `${window.location.origin}${path}`;

  return (
    <div className="space-y-1">
      <label htmlFor={id} className="sr-only">
        {t('docLink.address')}
      </label>
      <div className="flex items-center gap-2">
        <input
          id={id}
          readOnly
          value={address}
          spellCheck={false}
          onFocus={(event) => event.currentTarget.select()}
          className="min-w-0 flex-1 rounded-md border border-line bg-surface px-2 py-1.5 font-mono text-xs text-content outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60"
        />
        <Button
          size="sm"
          onClick={() =>
            navigator.clipboard.writeText(address).then(
              () => setCopy('copied'),
              () => setCopy('failed'),
            )
          }
        >
          {copy === 'copied' ? t('copy.copied') : t('docLink.copy')}
        </Button>
        <a
          href={path}
          target="_blank"
          rel="noreferrer"
          className="rounded px-1.5 py-1 text-xs text-muted hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
        >
          {t('docLink.view')}
        </a>
      </div>
      <p role="status" className="min-h-4 text-xs text-muted">
        {copy === 'failed' ? t('docLink.copyFailed') : ''}
      </p>
    </div>
  );
}

/** Make a new link, asked twice: the old address stops working at once. */
function Renew({ busy, onRenew }: { busy: boolean; onRenew: () => void }) {
  const { t } = useT();
  const [asking, setAsking] = useState(false);
  const keep = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (asking) keep.current?.focus();
  }, [asking]);

  if (!asking) {
    return (
      <div className="flex justify-end">
        <Button size="sm" variant="ghost" onClick={() => setAsking(true)}>
          {t('docLink.renew')}
        </Button>
      </div>
    );
  }
  return (
    <fieldset className="flex flex-wrap items-center justify-end gap-2">
      <legend className="sr-only">{t('docLink.renew')}</legend>
      <span className="text-xs text-muted">{t('docLink.renewQuestion')}</span>
      <button
        ref={keep}
        type="button"
        onClick={() => setAsking(false)}
        className="rounded-md px-2.5 py-1 text-xs font-medium text-muted hover:bg-surface hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
      >
        {t('docLink.keepLink')}
      </button>
      <Button
        size="sm"
        variant="primary"
        disabled={busy}
        onClick={() => {
          setAsking(false);
          onRenew();
        }}
      >
        {t('docLink.renewNow')}
      </Button>
    </fieldset>
  );
}
