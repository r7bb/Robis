'use client';

import { SlidersHorizontalIcon } from '@phosphor-icons/react';
import { type HomeLayout, type HomeWidget, shownWidgets } from '@robis/shared';
import { type CSSProperties, Fragment, type ReactNode, type Ref } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { HomeEditor } from './home-editor.tsx';
import { columnsOf, columnWidths } from './home-widgets.ts';
import { useSaveHomeLayout } from './use-home-layout.ts';

/**
 * The wide-screen columns: one card alone is held to a readable width;
 * more share the row, the column holding Needs you a little wider
 * (`columnWidths`), set through `--home-columns`.
 */
const TEMPLATES = {
  one: 'lg:grid-cols-[minmax(0,48rem)] lg:justify-center',
  many: 'lg:grid-cols-[var(--home-columns)]',
} as const;
/** The server's shapes: three columns, the first (Needs you, by default) wider. */
const SHAPE_COLUMNS = 'minmax(0,1.4fr) minmax(0,1fr) minmax(0,1fr)';

/**
 * Today: the cards this person chose, in their order, down up to three
 * columns on a wide screen and one on a phone, each card as tall as what
 * it holds; or, while editing, the
 * editor. Until the arrangement is read, plain card shapes hold the room,
 * as they do on the server, so nothing jumps.
 */
export function HomeToday({
  layout,
  cards,
  after,
  editing,
  onEditingChange,
}: {
  /** Null until it has been read. */
  layout: HomeLayout | null;
  cards: Record<HomeWidget, ReactNode>;
  /** Under the first column's cards: the invitations waiting, if any. */
  after: ReactNode;
  editing: boolean;
  onEditingChange: (editing: boolean) => void;
}) {
  const save = useSaveHomeLayout();
  const { t } = useT();

  if (layout && editing) {
    return (
      <HomeEditor
        initial={layout}
        saving={save.isPending}
        error={save.isError ? t('home.saveFailed') : null}
        onCancel={() => {
          save.reset();
          onEditingChange(false);
        }}
        onDone={(next) =>
          save.mutate(next, {
            onSuccess: () => onEditingChange(false),
          })
        }
      />
    );
  }

  if (!layout) return <Shapes />;

  const columns = columnsOf(shownWidgets(layout));
  if (columns.length === 0) {
    return (
      <div className="mx-auto max-w-md py-10 text-center">
        <p className="text-sm text-muted">{t('home.noCards')}</p>
        <button
          type="button"
          onClick={() => onEditingChange(true)}
          className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm text-accent-soft transition-colors hover:bg-raised hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 sm:min-h-0 sm:py-1.5"
        >
          <SlidersHorizontalIcon aria-hidden="true" className="h-4 w-4" />
          {t('home.chooseSome')}
        </button>
        {after}
      </div>
    );
  }

  return (
    <div
      className={`grid items-start gap-4 ${columns.length === 1 ? TEMPLATES.one : TEMPLATES.many}`}
      style={{ '--home-columns': columnWidths(columns) } as CSSProperties}
    >
      {columns.map((column, index) => (
        <div key={column.join()} className="min-w-0 space-y-4">
          {column.map((id) => (
            <Fragment key={id}>{cards[id]}</Fragment>
          ))}
          {index === 0 ? after : null}
        </div>
      ))}
    </div>
  );
}

/** Three card shapes, as the server draws them, until the arrangement is known. */
function Shapes() {
  return (
    <div
      aria-hidden="true"
      className={`grid items-start gap-4 ${TEMPLATES.many}`}
      style={{ '--home-columns': SHAPE_COLUMNS } as CSSProperties}
    >
      {[0, 1, 2].map((n) => (
        <div key={n} className="min-w-0">
          <div className="h-64 rounded-xl border border-line/60 bg-raised/70 motion-safe:animate-pulse" />
        </div>
      ))}
    </div>
  );
}

/** The switch into Edit home, beside the home's sections. */
export function EditHomeButton({
  onClick,
  ref,
}: {
  onClick: () => void;
  ref?: Ref<HTMLButtonElement>;
}) {
  const { t } = useT();
  return (
    <button
      ref={ref}
      type="button"
      onClick={onClick}
      className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-surface/60 px-4 text-sm font-medium text-muted transition-colors hover:border-accent-soft hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 sm:min-h-0 sm:py-1.5"
    >
      <SlidersHorizontalIcon aria-hidden="true" className="h-4 w-4" />
      {t('editor.title')}
    </button>
  );
}
