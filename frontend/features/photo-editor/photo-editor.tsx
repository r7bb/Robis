'use client';

import { useId, useState } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { NEUTRAL } from '../../lib/photo-edit/color.ts';
import { zoomTo } from '../../lib/photo-edit/crop.ts';
import { changed, type Overlay } from '../../lib/photo-edit/overlays.ts';
import { EDIT_START, type Edit, exportEdit } from '../../lib/photo-edit/render.ts';
import { segmentedStyle } from '../../lib/segmented.ts';
import { AdjustSliders } from './adjust-sliders.tsx';
import { LookStrip } from './look-strip.tsx';
import { Preview } from './preview.tsx';
import { TextPanel } from './text-panel.tsx';
import { usePhoto } from './use-photo.ts';

type Tab = 'looks' | 'adjust' | 'text';

const TAB_NAMES: Record<Tab, MessageKey> = {
  looks: 'photo.tab.looks',
  adjust: 'photo.tab.adjust',
  text: 'photo.tab.text',
};

/**
 * Edit a photo before it is used: move and zoom it in its frame, turn it,
 * give it a look (one of them a cartoon), and adjust it. All on the device;
 * the photo leaves only as the finished picture. Used for a picture of you
 * (a circle), a post (4:5) and a story (a tall frame), where words and
 * stickers can go on it too.
 */
type EditorProps = {
  source: Blob;
  /** The frame's width over its height. */
  aspect: number;
  /** Shown as a circle, as a picture of you is. */
  round?: boolean;
  output: { width: number; height: number };
  doneLabel: string;
  busy?: boolean;
  /** Offer words and stickers on the photo, as a story does. */
  withText?: boolean;
  /** Where a previous edit of the same photo left off, to carry on from it. */
  initial?: EditorState;
  /** The finished picture, and the settings that made it, for editing again. */
  onDone: (edited: Blob, state: EditorState) => void;
  onCancel: () => void;
};

/** An edit in progress: the crop, look and sliders, and the words and stickers. */
export type EditorState = { edit: Edit; overlays: Overlay[] };

export function PhotoEditor(props: EditorProps) {
  const decoded = usePhoto(props.source);
  const { t } = useT();
  if (decoded.state === 'failed') {
    return (
      <div className="space-y-3 text-center">
        <p role="alert" className="text-sm text-danger-soft">
          {t('photo.openFailed')}
        </p>
        <button
          type="button"
          onClick={props.onCancel}
          className="text-sm text-muted hover:text-content"
        >
          {t('photo.chooseAnother')}
        </button>
      </div>
    );
  }
  if (decoded.state === 'loading') {
    return (
      <div
        aria-busy="true"
        style={
          props.round
            ? undefined
            : { height: 'min(46dvh, 24rem)', aspectRatio: String(props.aspect) }
        }
        className={`mx-auto animate-pulse bg-surface motion-reduce:animate-none ${props.round ? 'h-64 w-64 rounded-full' : 'rounded-2xl'}`}
      />
    );
  }
  return <EditorBody {...props} photo={decoded.photo} />;
}

/** The editor itself, once the photo is ready. */
function EditorBody({
  photo,
  aspect,
  round = false,
  output,
  doneLabel,
  busy = false,
  withText = false,
  initial,
  onDone,
  onCancel,
}: EditorProps & { photo: ImageBitmap }) {
  const [edit, setEdit] = useState<Edit>(initial?.edit ?? EDIT_START);
  const [tab, setTab] = useState<Tab>('looks');
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const [overlays, setOverlays] = useState<Overlay[]>(initial?.overlays ?? []);
  const [picked, setPicked] = useState<string | null>(null);
  const tabsId = useId();
  const { t } = useT();
  const tabs: Tab[] = withText ? ['looks', 'adjust', 'text'] : ['looks', 'adjust'];

  async function finish() {
    setSaving(true);
    setFailed(false);
    try {
      // One frame first, so "Saving…" shows before the drawing takes the thread.
      await new Promise((resolve) => setTimeout(resolve, 0));
      onDone(await exportEdit(photo, edit, aspect, output, overlays), { edit, overlays });
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }

  const edited =
    edit.lookId !== 'original' ||
    edit.framing !== EDIT_START.framing ||
    edit.sliders !== NEUTRAL ||
    overlays.length > 0;
  const quiet =
    'rounded-lg px-3 py-2 text-sm text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-40';

  return (
    <div className="photo-editor space-y-4">
      <Preview
        photo={photo}
        edit={edit}
        aspect={aspect}
        round={round}
        overlays={overlays}
        picked={tab === 'text' ? picked : null}
        onEdit={setEdit}
        onPick={(id) => {
          setPicked(id);
          if (id) setTab('text');
        }}
        onMoveOverlay={(id, dx, dy) =>
          setOverlays((all) => {
            const overlay = all.find((o) => o.id === id);
            return overlay ? changed(all, id, { x: overlay.x + dx, y: overlay.y + dy }) : all;
          })
        }
      />

      <div className="flex items-center gap-3">
        <label className="flex flex-1 items-center gap-3 text-xs text-muted">
          <span>{t('photo.zoom')}</span>
          <input
            type="range"
            min={1}
            max={4}
            step={0.01}
            value={edit.framing.zoom}
            onChange={(event) =>
              setEdit((e) => ({ ...e, framing: zoomTo(e.framing, Number(event.target.value)) }))
            }
            className="photo-slider w-full"
          />
        </label>
        <button
          type="button"
          onClick={() =>
            setEdit((e) => ({
              ...e,
              // Turned, the old position means nothing; it starts centred.
              framing: { ...e.framing, x: 0, y: 0, turns: (e.framing.turns + 1) % 4 },
            }))
          }
          className="rounded-lg border border-line px-3 py-1.5 text-xs text-content transition-[background-color,transform] hover:bg-surface active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
        >
          {t('photo.turn')}
        </button>
      </div>

      <EditTabs tabs={tabs} tab={tab} baseId={tabsId} onChange={setTab} />

      <div
        role="tabpanel"
        id={`${tabsId}-panel`}
        aria-labelledby={`${tabsId}-${tab}`}
        className="min-h-[6.5rem]"
      >
        {tab === 'looks' ? (
          <LookStrip
            photo={photo}
            edit={edit}
            aspect={aspect}
            onChoose={(lookId) => setEdit((e) => ({ ...e, lookId }))}
          />
        ) : null}
        {tab === 'adjust' ? (
          <AdjustSliders
            value={edit.sliders}
            onChange={(sliders) => setEdit((e) => ({ ...e, sliders }))}
          />
        ) : null}
        {tab === 'text' ? (
          <TextPanel
            overlays={overlays}
            picked={picked}
            onChange={setOverlays}
            onPick={setPicked}
          />
        ) : null}
      </div>

      {failed ? (
        <p role="alert" className="text-sm text-danger-soft">
          {t('photo.saveFailed')}
        </p>
      ) : null}

      <div className="flex items-center gap-2">
        <button type="button" onClick={onCancel} className={quiet}>
          {t('photo.cancel')}
        </button>
        <button
          type="button"
          disabled={!edited}
          onClick={() => {
            setEdit(EDIT_START);
            setOverlays([]);
            setPicked(null);
          }}
          className={quiet}
        >
          {t('photo.startAgain')}
        </button>
        <span className="flex-1" />
        <button
          type="button"
          onClick={() => void finish()}
          disabled={saving || busy}
          className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-contrast transition-[background-color,transform] hover:bg-accent-hover active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50"
        >
          {saving || busy ? t('photo.saving') : doneLabel}
        </button>
      </div>
    </div>
  );
}

/** The editor's tabs, as a segmented choice whose pill slides; the arrow keys move along them. */
function EditTabs({
  tabs,
  tab,
  baseId,
  onChange,
}: {
  tabs: readonly Tab[];
  tab: Tab;
  baseId: string;
  onChange: (next: Tab) => void;
}) {
  const { t } = useT();
  return (
    <div
      role="tablist"
      aria-label={t('photo.tabs')}
      className={`segmented grid gap-1 rounded-lg bg-surface p-1 ${tabs.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}
      style={segmentedStyle(tabs.length, tabs.indexOf(tab))}
    >
      {tabs.map((name) => (
        <button
          key={name}
          type="button"
          role="tab"
          id={`${baseId}-${name}`}
          aria-selected={tab === name}
          aria-controls={`${baseId}-panel`}
          tabIndex={tab === name ? 0 : -1}
          onClick={() => onChange(name)}
          onKeyDown={(event) => {
            if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
            event.preventDefault();
            const step = event.key === 'ArrowLeft' ? -1 : 1;
            const other = tabs[(tabs.indexOf(name) + step + tabs.length) % tabs.length]!;
            onChange(other);
            document.getElementById(`${baseId}-${other}`)?.focus();
          }}
          className={`rounded-md py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft ${
            tab === name ? 'text-content' : 'text-muted hover:text-content'
          }`}
        >
          {t(TAB_NAMES[name])}
        </button>
      ))}
    </div>
  );
}
