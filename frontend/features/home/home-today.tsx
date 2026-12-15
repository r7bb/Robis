'use client';

import { SlidersHorizontalIcon } from '@phosphor-icons/react';
import { type HomeLayout, type HomeWidget, shownWidgets } from '@robis/shared';
import { Fragment, type ReactNode, type Ref } from 'react';
import { HomeEditor } from './home-editor.tsx';
import { columnsOf } from './home-widgets.ts';
import { useSaveHomeLayout } from './use-home-layout.ts';

/** The wide-screen columns, by how many there are: the first a little wider. */
const TEMPLATES: Record<number, string> = {
  1: 'lg:grid-cols-[minmax(0,48rem)] lg:justify-center',
  2: 'lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]',
  3: 'lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1.1fr)_minmax(0,0.9fr)]',
};

/**
 * Today: the cards this person chose, in their order, down up to three
 * columns on a wide screen and one on a phone; or, while editing, the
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

  if (layout && editing) {
    return (
      <HomeEditor
        initial={layout}
        saving={save.isPending}
        error={save.isError ? 'Your home could not be saved. Try again.' : null}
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
        <p className="text-sm text-muted">Your home has no cards.</p>
        <button
          type="button"
          onClick={() => onEditingChange(true)}
          className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm text-accent-soft transition-colors hover:bg-raised hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 sm:min-h-0 sm:py-1.5"
        >
          <SlidersHorizontalIcon aria-hidden="true" className="h-4 w-4" />
          Choose some
        </button>
        {after}
      </div>
    );
  }

  return (
    <div
      className={`home-today grid items-start gap-4 ${TEMPLATES[columns.length] ?? TEMPLATES[3]}`}
    >
      {columns.map((column, index) => (
        <div key={column.join()} className="home-today-stack min-w-0 space-y-4">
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
    <div aria-hidden="true" className={`home-today grid items-start gap-4 ${TEMPLATES[3]}`}>
      {[0, 1, 2].map((n) => (
        <div key={n} className="home-today-stack min-w-0">
          <div className="glance-card h-64 rounded-xl border border-line/60 bg-raised/70 motion-safe:animate-pulse" />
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
  return (
    <button
      ref={ref}
      type="button"
      onClick={onClick}
      className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-surface/60 px-4 text-sm font-medium text-muted backdrop-blur transition-colors hover:border-accent-soft hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 sm:min-h-0 sm:py-1.5"
    >
      <SlidersHorizontalIcon aria-hidden="true" className="h-4 w-4" />
      Edit home
    </button>
  );
}
