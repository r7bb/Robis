'use client';

import { contracts, STORY_TEXT_MAX_LENGTH, STORY_TONES } from '@robis/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { ApiError, call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { segmentedStyle } from '../../lib/segmented.ts';
import { getSyncEngine } from '../../lib/sync.ts';
import { useCoarsePointer } from '../../lib/use-coarse-pointer.ts';
import { useModalDialog } from '../../lib/use-modal-dialog.ts';
import { uploadable } from '../issues/attachments.tsx';
import { type EditorState, PhotoEditor } from '../photo-editor/photo-editor.tsx';
import { CameraCapture } from '../welcome/camera-capture.tsx';
import { type StoryTone, storiesKey, TONE_BACKGROUNDS, toneName } from './story-model.ts';

/**
 * Post a story (B2): a photo (chosen, taken with the camera, or pasted) or
 * a few words on a colour. A photo goes through the device's sync queue, so
 * one taken with no signal posts itself, once, when the network is back.
 */

type Mode = 'photo' | 'text';
type Status = { kind: 'error' | 'note'; text: string } | null;

export function StoryComposer({
  workspaceId,
  onClose,
}: {
  workspaceId: string;
  onClose: () => void;
}) {
  const { leave, dialogProps } = useModalDialog(onClose);
  const titleId = useId();
  const queryClient = useQueryClient();
  const { t } = useT();
  const [mode, setMode] = useState<Mode>('photo');
  const [status, setStatus] = useState<Status>(null);
  const [busy, setBusy] = useState(false);

  async function postPhoto(image: Blob) {
    setBusy(true);
    setStatus(null);
    const engine = getSyncEngine();
    let id: string;
    try {
      const ready = await uploadable(image);
      id = await engine.queueStory(workspaceId, ready, ready.type);
    } catch (cause) {
      setStatus({ kind: 'error', text: (cause as Error).message });
      setBusy(false);
      return;
    }
    // Saved on the device now, whatever happens next. A drain already
    // running may have started before it was queued, so ask until this
    // one has gone, or is plainly waiting for the network.
    const waiting = async () => (await engine.pendingStories(workspaceId)).some((p) => p.id === id);
    let refused: string | undefined;
    for (let attempt = 0; attempt < 2 && (await waiting()); attempt++) {
      const result = await engine.flush().catch(() => null);
      refused ??= result?.refused.find((item) => item.kind === 'story.upload')?.message;
    }
    await queryClient.invalidateQueries({ queryKey: storiesKey(workspaceId) });
    setBusy(false);
    if (refused) setStatus({ kind: 'error', text: refused });
    else if (await waiting()) {
      setStatus({
        kind: 'note',
        text: t('story.savedOffline'),
      });
    } else onClose();
  }

  async function postText(body: string, tone: StoryTone) {
    setBusy(true);
    setStatus(null);
    try {
      await call(contracts['stories.createText'], {
        params: { workspaceId },
        body: { body, tone },
      });
      await queryClient.invalidateQueries({ queryKey: storiesKey(workspaceId) });
      onClose();
    } catch (cause) {
      setStatus({
        kind: 'error',
        text: cause instanceof ApiError ? cause.message : t('story.postFailed'),
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog
      {...dialogProps}
      aria-labelledby={titleId}
      className="palette m-0 mx-auto mt-[4vh] max-h-[92dvh] overscroll-contain w-[min(26rem,calc(100%-2rem))] overflow-y-auto rounded-2xl border border-line bg-raised p-0 text-content shadow-2xl backdrop:bg-black/60 backdrop:backdrop-blur-[2px]"
    >
      <div className="flex items-center justify-between border-b border-line px-5 py-3">
        <h2 id={titleId} className="text-sm font-semibold">
          {t('story.new')}
        </h2>
        <button
          type="button"
          onClick={leave}
          className="rounded px-1.5 py-0.5 text-xs text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
        >
          {t('story.closeButton')}
        </button>
      </div>

      <div className="px-5 pt-4">
        <div
          className="segmented grid grid-cols-2 gap-1 rounded-lg bg-surface p-1"
          style={segmentedStyle(2, mode === 'photo' ? 0 : 1)}
        >
          {(['photo', 'text'] as const).map((kind) => (
            <button
              key={kind}
              type="button"
              aria-pressed={mode === kind}
              onClick={() => {
                setMode(kind);
                setStatus(null);
              }}
              className={`rounded-md py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft ${
                mode === kind ? 'text-content' : 'text-muted hover:text-content'
              }`}
            >
              {t(kind === 'photo' ? 'story.photo' : 'story.words')}
            </button>
          ))}
        </div>
      </div>

      <div className="px-5 pb-5 pt-4">
        {mode === 'photo' ? (
          <PhotoStep busy={busy} onPost={postPhoto} />
        ) : (
          <TextStep busy={busy} onPost={postText} />
        )}
        <div aria-live="polite">
          {status ? (
            <p
              className={`mt-3 text-sm ${status.kind === 'error' ? 'text-danger-soft' : 'text-muted'}`}
            >
              {status.text}
            </p>
          ) : null}
        </div>
        <p className="mt-4 text-xs text-faint">{t('story.seenFor')}</p>
      </div>
    </dialog>
  );
}

/** Choose, take or paste a photo; see it as it will show; post it. */
function PhotoStep({ busy, onPost }: { busy: boolean; onPost: (image: Blob) => void }) {
  const coarse = useCoarsePointer();
  const { t } = useT();
  const fileInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  // The photo as chosen, kept so editing again starts from it, and as edited.
  const [original, setOriginal] = useState<Blob | null>(null);
  const [image, setImage] = useState<Blob | null>(null);
  const [editing, setEditing] = useState(false);
  // Where the last edit of this photo left off, so Edit carries on from it.
  const [editState, setEditState] = useState<EditorState | null>(null);
  const editingNow = useRef(false);
  editingNow.current = editing;
  const [preview, setPreview] = useState<string | null>(null);
  const [camera, setCamera] = useState(false);

  /** A photo chosen, taken or pasted: straight into the editor. */
  const chosen = useCallback((photo: Blob) => {
    setCamera(false);
    setOriginal(photo);
    setImage(photo);
    setEditState(null);
    setEditing(true);
  }, []);

  useEffect(() => {
    if (!image) return setPreview(null);
    const url = URL.createObjectURL(image);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [image]);

  // A screenshot pasted while the composer is open becomes the photo.
  useEffect(() => {
    function onPaste(event: ClipboardEvent) {
      const file = [...(event.clipboardData?.items ?? [])]
        .find((item) => item.type.startsWith('image/'))
        ?.getAsFile();
      // Not while a photo is being edited: the paste would throw that edit away.
      if (!file || editingNow.current) return;
      event.preventDefault();
      chosen(file);
    }
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [chosen]);

  function picked(files: FileList | null) {
    const file = files?.[0];
    if (file) chosen(file);
  }

  const quiet =
    'rounded-lg border border-line px-3 py-2 text-sm text-content transition-colors hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50';

  if (editing && original) {
    return (
      <PhotoEditor
        source={original}
        initial={editState ?? undefined}
        aspect={9 / 16}
        output={{ width: 1080, height: 1920 }}
        withText
        doneLabel={t('story.useThis')}
        onDone={(edited, state) => {
          setImage(edited);
          setEditing(false);
          setEditState(state);
        }}
        // Cancelled, the photo stays as it last was: as chosen, or as last edited.
        onCancel={() => setEditing(false)}
      />
    );
  }

  return (
    <div>
      {camera ? (
        <CameraCapture shape="portrait" busy={busy} onCapture={chosen} />
      ) : preview ? (
        // biome-ignore lint/performance/noImgElement: a local object URL, never fetched
        <img
          src={preview}
          alt={t('story.preview')}
          width={270}
          height={480}
          className="mx-auto aspect-[9/16] h-[min(52dvh,26rem)] rounded-2xl bg-black object-contain"
        />
      ) : (
        <div className="grid aspect-[9/16] h-[min(40dvh,20rem)] mx-auto place-items-center rounded-2xl border border-dashed border-line px-6 text-center text-sm text-muted">
          {t('story.photoEmpty')}
        </div>
      )}

      <input
        ref={fileInput}
        type="file"
        aria-label={t('story.choosePictures')}
        accept="image/*"
        className="sr-only"
        tabIndex={-1}
        onChange={(event) => picked(event.target.files)}
      />
      <input
        ref={cameraInput}
        type="file"
        aria-label={t('story.takePhoto')}
        accept="image/*"
        capture="environment"
        className="sr-only"
        tabIndex={-1}
        onChange={(event) => picked(event.target.files)}
      />

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          className={quiet}
          disabled={busy}
          onClick={() => fileInput.current?.click()}
        >
          {t('story.choosePhoto')}
        </button>
        <button
          type="button"
          className={quiet}
          disabled={busy}
          onClick={() => (coarse ? cameraInput.current?.click() : setCamera((on) => !on))}
        >
          {t(camera ? 'story.cameraAway' : 'story.takeOne')}
        </button>
        {original && !camera ? (
          <button type="button" className={quiet} disabled={busy} onClick={() => setEditing(true)}>
            {t('story.edit')}
          </button>
        ) : null}
        <span className="flex-1" />
        <button
          type="button"
          disabled={!image || busy}
          onClick={() => image && onPost(image)}
          className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-contrast transition-[background-color,transform] hover:bg-accent-hover active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-50"
        >
          {t(busy ? 'story.posting' : 'story.post')}
        </button>
      </div>
    </div>
  );
}

/** A few words on a colour, seen as they will show while you write them. */
function TextStep({
  busy,
  onPost,
}: {
  busy: boolean;
  onPost: (body: string, tone: StoryTone) => void;
}) {
  const { t, locale } = useT();
  const [body, setBody] = useState('');
  const [tone, setTone] = useState<StoryTone>('dusk');
  const fieldId = useId();
  const words = body.trim();

  return (
    <div>
      <label htmlFor={fieldId} className="sr-only">
        {t('story.happening')}
      </label>
      <div
        className="grid aspect-[9/16] h-[min(40dvh,20rem)] mx-auto place-items-center rounded-2xl px-5"
        style={{ backgroundImage: TONE_BACKGROUNDS[tone] }}
      >
        <textarea
          id={fieldId}
          value={body}
          onChange={(event) => setBody(event.target.value)}
          maxLength={STORY_TEXT_MAX_LENGTH}
          rows={5}
          name="story"
          autoComplete="off"
          placeholder={t('story.happeningPlaceholder')}
          className="w-full resize-none bg-transparent text-center text-xl font-semibold leading-snug text-white placeholder:text-white/60 focus:outline-none"
        />
      </div>
      <div className="mt-3 flex items-center justify-between gap-3">
        <fieldset className="flex gap-2">
          <legend className="sr-only">{t('story.colour')}</legend>
          {STORY_TONES.map((name) => (
            <label key={name} className="relative cursor-pointer">
              <input
                type="radio"
                name="story-tone"
                value={name}
                checked={tone === name}
                onChange={() => setTone(name)}
                className="peer sr-only"
              />
              <span className="sr-only">{toneName(name, locale)}</span>
              <span
                aria-hidden="true"
                style={{ backgroundImage: TONE_BACKGROUNDS[name] }}
                className={`block h-7 w-7 rounded-full ring-offset-2 ring-offset-raised transition-transform peer-focus-visible:ring-2 peer-focus-visible:ring-accent-soft ${
                  tone === name ? 'scale-110 ring-2 ring-content' : 'hover:scale-105'
                }`}
              />
            </label>
          ))}
        </fieldset>
        <span className="text-xs tabular-nums text-faint">
          {body.length}/{STORY_TEXT_MAX_LENGTH}
        </span>
      </div>
      <div className="mt-4 flex justify-end">
        <button
          type="button"
          disabled={!words || busy}
          onClick={() => onPost(words, tone)}
          className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-contrast transition-[background-color,transform] hover:bg-accent-hover active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-50"
        >
          {t(busy ? 'story.posting' : 'story.post')}
        </button>
      </div>
    </div>
  );
}
