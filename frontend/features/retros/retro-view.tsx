'use client';

import { RETRO_COLUMNS, retroColumns } from '@robis/shared';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Button } from '../../components/ui/primitives.tsx';
import { ApiError } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { boardHref } from '../../lib/links.ts';
import { usePageTitle } from '../../lib/page-title.ts';
import { formatDay } from '../../lib/time.ts';
import { RetroColumnView } from './retro-column.tsx';
import { type RetroDetail, useRetro, useRetroActions } from './use-retros.ts';

const QUIET_BUTTON =
  'rounded-md border border-line bg-raised px-2.5 py-1 text-xs font-medium text-content shadow-card transition-colors hover:border-muted/50 hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

const BACK =
  'inline-flex items-center gap-1 rounded text-sm text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

/**
 * A retrospective's page: what it looks back on, its three columns of
 * cards with their +1s and what each became, and Close for whoever may.
 * Others' cards arrive as they are added (`retro.changed`), and the page
 * reads itself again when it is come back to.
 */
export function RetroView({ workspaceId, retroId }: { workspaceId: string; retroId: string }) {
  const { t } = useT();
  const detail = useRetro(workspaceId, retroId);
  const retro = detail.data?.retro;
  usePageTitle(retro ? t('retro.title', { name: retro.subjectName }) : null);
  const refused = detail.error instanceof ApiError ? detail.error.status : null;

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-10 pt-6 sm:px-6 sm:pt-8">
      {retro ? (
        <Link href={boardHref(workspaceId, retro.projectId)} className={BACK}>
          <span aria-hidden="true">←</span> {retro.projectName}
        </Link>
      ) : null}
      {refused === 404 ? (
        <p className="mt-6 text-sm text-muted">{t('retro.gone')}</p>
      ) : refused === 403 ? (
        <p className="mt-6 text-sm text-muted">{t('retro.notYours')}</p>
      ) : detail.isError ? (
        <p role="alert" className="mt-6 text-sm text-danger-soft">
          {t('retro.loadFailed')}
        </p>
      ) : !detail.data ? (
        <div aria-hidden="true">
          <div className="mt-6 h-8 w-1/2 rounded-md bg-raised" />
          <div className="mt-8 grid gap-3 md:grid-cols-3">
            {RETRO_COLUMNS.map((column) => (
              <div key={column} className="h-48 rounded-xl border border-line/50 bg-raised/40" />
            ))}
          </div>
        </div>
      ) : (
        <Loaded workspaceId={workspaceId} detail={detail.data} />
      )}
    </div>
  );
}

function Loaded({ workspaceId, detail }: { workspaceId: string; detail: RetroDetail }) {
  const { t } = useT();
  const { retro, may } = detail;
  const actions = useRetroActions(workspaceId, retro.id, retro.projectId);
  const columns = retroColumns(detail.cards);
  return (
    <article className="mt-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-balance break-words text-xl font-semibold tracking-tight text-content">
            {t('retro.title', { name: retro.subjectName })}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {retro.closedAt
              ? t('retro.closedOn', {
                  day: formatDay(retro.closedAt),
                  name: retro.closedByName ?? t('retro.someone'),
                })
              : t('retro.lead')}
          </p>
        </div>
        {may.close ? (
          <CloseRetro closing={actions.close.isPending} onClose={() => actions.close.mutate()} />
        ) : null}
      </header>
      {actions.close.isError ? (
        <p role="alert" className="mt-2 text-xs text-danger-soft">
          {(actions.close.error as Error).message}
        </p>
      ) : null}
      <div className="mt-6 grid gap-3 md:grid-cols-3">
        {RETRO_COLUMNS.map((column) => (
          <RetroColumnView
            key={column}
            workspaceId={workspaceId}
            column={column}
            cards={columns[column]}
            may={may}
            actions={actions}
          />
        ))}
      </div>
    </article>
  );
}

/** Close, asked once more in place: from then on nothing in it changes. */
function CloseRetro({ closing, onClose }: { closing: boolean; onClose: () => void }) {
  const { t } = useT();
  const [asking, setAsking] = useState(false);
  // Asked, the keyboard is on the answer; let go, it is back on Close.
  const confirm = useRef<HTMLButtonElement>(null);
  const ask = useRef<HTMLButtonElement>(null);
  const moved = useRef(false);
  useEffect(() => {
    if (!moved.current) return;
    (asking ? confirm : ask).current?.focus();
  }, [asking]);
  const choose = (next: boolean) => {
    moved.current = true;
    setAsking(next);
  };
  if (!asking) {
    return (
      <button ref={ask} type="button" onClick={() => choose(true)} className={QUIET_BUTTON}>
        {t('retro.close')}
      </button>
    );
  }
  return (
    <fieldset className="max-w-sm rounded-lg border border-line/70 bg-raised px-3 py-2">
      <legend className="sr-only">{t('retro.close')}</legend>
      <p className="text-xs text-muted">{t('retro.closeAsk')}</p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button
          ref={confirm}
          type="button"
          disabled={closing}
          onClick={onClose}
          className="rounded-md bg-accent px-2.5 py-1 text-xs font-medium text-accent-contrast shadow-card transition-[background-color,transform] hover:bg-accent-hover motion-safe:active:scale-[0.98] disabled:opacity-50"
        >
          {closing ? t('retro.closing') : t('retro.closeConfirm')}
        </button>
        <Button size="sm" variant="ghost" onClick={() => choose(false)}>
          {t('retro.keepOpen')}
        </Button>
      </div>
    </fieldset>
  );
}
