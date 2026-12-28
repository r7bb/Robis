'use client';

import {
  ArrowCounterClockwiseIcon,
  CaretDownIcon,
  CaretUpIcon,
  DotsSixVerticalIcon,
} from '@phosphor-icons/react';
import {
  defaultHomeLayout,
  type HomeLayout,
  type HomeLayoutEntry,
  type HomeWidget,
  isDefaultHomeLayout,
  moveWidget,
  moveWidgetTo,
  shownWidgets,
  showWidget,
} from '@robis/shared';
import { type DragEvent, type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { Button } from '../../components/ui/primitives.tsx';
import { Switch } from '../../components/ui/switch.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { TINT_CLASSES } from '../../lib/tints.ts';
import { columnsOf, WIDGET_NAMES, WIDGET_TINTS } from './home-widgets.ts';

type Step = -1 | 1;

/**
 * Edit home: each card in order, shown or hidden with a switch, moved with
 * the arrows beside it (by keyboard and by finger too) or dragged by its
 * handle on a laptop. Done saves it to your account; Cancel or Escape
 * leaves the home as it was.
 */
export function HomeEditor({
  initial,
  saving,
  error,
  onDone,
  onCancel,
}: {
  initial: HomeLayout;
  saving: boolean;
  error: string | null;
  onDone: (layout: HomeLayout) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState<HomeLayout>(initial);
  const [dragging, setDragging] = useState<HomeWidget | null>(null);
  const { t } = useT();
  const [said, setSaid] = useState('');
  const [refocus, setRefocus] = useState<{ id: HomeWidget; step: Step } | null>(null);
  const arrows = useRef(new Map<string, HTMLButtonElement | null>());
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => heading.current?.focus(), []);

  // A moved card's arrow keeps the focus; at an end, the other arrow takes it.
  useEffect(() => {
    if (!refocus) return;
    const at = draft.findIndex((entry) => entry.id === refocus.id);
    const blocked = refocus.step === -1 ? at === 0 : at === draft.length - 1;
    const step = blocked ? -refocus.step : refocus.step;
    arrows.current.get(`${refocus.id}:${step}`)?.focus();
    setRefocus(null);
  }, [refocus, draft]);

  const place = (layout: HomeLayout, id: HomeWidget) =>
    t('editor.place', {
      name: t(WIDGET_NAMES[id].name),
      at: layout.findIndex((entry) => entry.id === id) + 1,
      of: layout.length,
    });

  function move(id: HomeWidget, step: Step) {
    const next = moveWidget(draft, id, step);
    setDraft(next);
    setSaid(t(step === -1 ? 'editor.movedUp' : 'editor.movedDown', { place: place(next, id) }));
    setRefocus({ id, step });
  }

  function show(id: HomeWidget, shown: boolean) {
    setDraft(showWidget(draft, id, shown));
    setSaid(t(shown ? 'editor.shown' : 'editor.hiddenSaid', { name: t(WIDGET_NAMES[id].name) }));
  }

  function dragOver(event: DragEvent, over: HomeWidget) {
    if (!dragging) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    if (dragging === over) return;
    setDraft((was) =>
      moveWidgetTo(
        was,
        dragging,
        was.findIndex((entry) => entry.id === over),
      ),
    );
  }

  function dragEnd() {
    if (dragging) setSaid(t('editor.moved', { place: place(draft, dragging) }));
    setDragging(null);
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== 'Escape' || saving) return;
    event.preventDefault();
    onCancel();
  }

  return (
    <section
      aria-labelledby="home-editor-heading"
      onKeyDown={onKeyDown}
      className="home-feed-item grid w-full max-w-5xl items-start gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]"
    >
      <div className="min-w-0 rounded-xl border border-line/70 bg-raised p-4">
        <h2
          id="home-editor-heading"
          ref={heading}
          tabIndex={-1}
          className="text-sm font-medium text-content focus:outline-none"
        >
          {t('editor.title')}
        </h2>
        <p className="mt-1 text-sm text-muted">{t('editor.intro')}</p>

        <ol className="-mx-2 mt-4 space-y-1">
          {draft.map((entry, index) => (
            <EditorRow
              key={entry.id}
              entry={entry}
              first={index === 0}
              last={index === draft.length - 1}
              dragging={dragging === entry.id}
              arrows={arrows.current}
              onMove={move}
              onShow={show}
              onDragStart={() => setDragging(entry.id)}
              onDragOver={dragOver}
              onDragEnd={dragEnd}
            />
          ))}
        </ol>

        <p aria-live="polite" className="sr-only">
          {said}
        </p>
        {error ? (
          <p role="alert" className="mt-3 text-sm text-danger-soft">
            {error}
          </p>
        ) : null}

        <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-line pt-4">
          <Button
            variant="ghost"
            // Its words on the card's edge, like the list above it.
            className="-ml-3 min-h-11 sm:min-h-0"
            disabled={saving || isDefaultHomeLayout(draft)}
            onClick={() => {
              setDraft(defaultHomeLayout());
              setSaid(t('editor.resetSaid'));
            }}
          >
            <ArrowCounterClockwiseIcon aria-hidden="true" className="h-4 w-4" />
            {t('editor.reset')}
          </Button>
          <span className="ml-auto flex gap-2">
            <Button className="min-h-11 sm:min-h-0" disabled={saving} onClick={onCancel}>
              {t('editor.cancel')}
            </Button>
            <Button
              variant="primary"
              className="min-h-11 min-w-20 sm:min-h-0"
              disabled={saving}
              onClick={() => onDone(draft)}
            >
              {t(saving ? 'editor.saving' : 'editor.done')}
            </Button>
          </span>
        </div>
      </div>

      <Preview layout={draft} />
    </section>
  );
}

function EditorRow({
  entry,
  first,
  last,
  dragging,
  arrows,
  onMove,
  onShow,
  onDragStart,
  onDragOver,
  onDragEnd,
}: {
  entry: HomeLayoutEntry;
  first: boolean;
  last: boolean;
  dragging: boolean;
  arrows: Map<string, HTMLButtonElement | null>;
  onMove: (id: HomeWidget, step: Step) => void;
  onShow: (id: HomeWidget, shown: boolean) => void;
  onDragStart: () => void;
  onDragOver: (event: DragEvent, over: HomeWidget) => void;
  onDragEnd: () => void;
}) {
  const { id, shown } = entry;
  const { t } = useT();
  const name = t(WIDGET_NAMES[id].name);
  const about = t(WIDGET_NAMES[id].about);
  const nameId = `home-editor-${id}`;
  return (
    <li
      draggable
      onDragStart={(event) => {
        event.dataTransfer.effectAllowed = 'move';
        // Firefox starts a drag only with something to carry.
        event.dataTransfer.setData('text/plain', name);
        onDragStart();
      }}
      onDragOver={(event) => onDragOver(event, id)}
      onDrop={(event) => event.preventDefault()}
      onDragEnd={onDragEnd}
      className={`flex items-center gap-2 rounded-lg px-2 py-2 transition-[background-color,box-shadow,opacity] duration-200 sm:gap-3 ${
        dragging ? 'bg-content/5 opacity-70 ring-1 ring-accent/50' : 'hover:bg-content/5'
      }`}
    >
      <DotsSixVerticalIcon
        aria-hidden="true"
        className="hidden h-5 w-5 shrink-0 cursor-grab text-faint active:cursor-grabbing md:block"
      />
      <span className="min-w-0 flex-1">
        <span
          id={nameId}
          className={`block truncate text-sm font-medium ${shown ? 'text-content' : 'text-muted'}`}
        >
          {name}
        </span>
        <span className="line-clamp-2 block text-xs text-faint sm:truncate">
          {shown ? about : t('editor.hidden')}
        </span>
      </span>
      <Switch checked={shown} onChange={(next) => onShow(id, next)} labelledBy={nameId} />
      <span className="flex shrink-0">
        {([-1, 1] as const).map((step) => {
          const Icon = step === -1 ? CaretUpIcon : CaretDownIcon;
          return (
            <button
              key={step}
              ref={(element) => {
                arrows.set(`${id}:${step}`, element);
              }}
              type="button"
              aria-label={t(step === -1 ? 'editor.moveUp' : 'editor.moveDown', { name })}
              disabled={step === -1 ? first : last}
              onClick={() => onMove(id, step)}
              className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-muted transition-colors hover:bg-raised hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-30 disabled:hover:bg-transparent sm:h-8 sm:w-8"
            >
              <Icon aria-hidden="true" className="h-4 w-4" />
            </button>
          );
        })}
      </span>
    </li>
  );
}

/** A small picture of the home as arranged: the columns a wide screen shows. */
function Preview({ layout }: { layout: HomeLayout }) {
  const { t } = useT();
  const columns = columnsOf(shownWidgets(layout));
  return (
    <aside
      aria-label={t('editor.preview')}
      className="hidden rounded-xl border border-line/60 bg-raised/60 p-4 lg:block"
    >
      <p className="text-xs font-medium text-muted">{t('editor.wide')}</p>
      {columns.length === 0 ? (
        <p className="mt-3 text-sm text-faint">{t('editor.empty')}</p>
      ) : (
        <div className="mt-3 flex gap-2">
          {columns.map((column) => (
            <div key={column.join()} className="flex min-w-0 flex-1 flex-col gap-2">
              {column.map((id) => (
                <span
                  key={id}
                  // In the card's own tint, as its title band is on the home.
                  className={`home-expand flex min-h-14 flex-1 items-start rounded-lg p-2 text-[0.6875rem] font-medium leading-tight ${TINT_CLASSES[WIDGET_TINTS[id]].block} ${TINT_CLASSES[WIDGET_TINTS[id]].ink}`}
                >
                  {t(WIDGET_NAMES[id].name)}
                </span>
              ))}
            </div>
          ))}
        </div>
      )}
    </aside>
  );
}
