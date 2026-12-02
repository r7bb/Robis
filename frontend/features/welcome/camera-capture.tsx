'use client';

import { useEffect, useRef, useState } from 'react';
import { FACE_FILTERS, type FaceFilterId } from '../../lib/face/stickers.ts';
import { useFaceFilter } from './use-face-filter.ts';

type CameraState = 'starting' | 'live' | 'denied' | 'unavailable';
type Shape = 'circle' | 'portrait' | 'landscape';

/** Width over height of each frame. */
const ASPECT: Record<Shape, number> = { circle: 1, portrait: 9 / 16, landscape: 4 / 3 };

/** The largest centred crop of a `width` by `height` frame in the shape's proportions. */
function cropOf(shape: Shape, width: number, height: number): [number, number] {
  const aspect = ASPECT[shape];
  return width / height > aspect ? [height * aspect, height] : [width, width / aspect];
}

/**
 * A live front-camera preview in the same circle the picture will sit in.
 *
 * The preview is mirrored, as every selfie camera is, and the captured frame
 * is mirrored to match: people expect to get the picture they saw. Tracks
 * are stopped the moment this unmounts, so the camera light goes off as
 * soon as you leave this option. If permission is refused or there is no
 * camera, it says so and points back to uploading instead of failing quietly.
 */
export function CameraCapture({
  onCapture,
  busy,
  shape = 'circle',
}: {
  onCapture: (frame: Blob) => void;
  busy: boolean;
  /** A circle for a picture of you; a tall frame for a story; a wide one for chat (B2). */
  shape?: 'circle' | 'portrait' | 'landscape';
}) {
  const video = useRef<HTMLVideoElement>(null);
  const overlay = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<CameraState>('starting');
  const [filter, setFilter] = useState<FaceFilterId>('none');
  const faces = useFaceFilter(video, overlay, filter, state === 'live');

  useEffect(() => {
    let stream: MediaStream | null = null;
    let cancelled = false;

    if (!navigator.mediaDevices?.getUserMedia) {
      setState('unavailable');
      return;
    }

    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 } }, audio: false })
      .then((media) => {
        if (cancelled) {
          for (const track of media.getTracks()) track.stop();
          return;
        }
        stream = media;
        if (video.current) video.current.srcObject = media;
        setState('live');
      })
      .catch((error: DOMException) => {
        if (!cancelled) setState(error.name === 'NotAllowedError' ? 'denied' : 'unavailable');
      });

    return () => {
      cancelled = true;
      for (const track of stream?.getTracks() ?? []) track.stop();
    };
  }, []);

  function capture() {
    const element = video.current;
    if (!element || element.videoWidth === 0) return;

    // A centred square for a picture of you, the shape it is cropped to
    // anyway; for a story, the tallest 9:16 the frame holds.
    const { videoWidth: width, videoHeight: height } = element;
    const [outWidth, outHeight] = cropOf(shape, width, height);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(outWidth);
    canvas.height = Math.round(outHeight);
    const context = canvas.getContext('2d');
    if (!context) return;

    context.translate(canvas.width, 0);
    context.scale(-1, 1);
    context.drawImage(
      element,
      (width - outWidth) / 2,
      (height - outHeight) / 2,
      outWidth,
      outHeight,
      0,
      0,
      canvas.width,
      canvas.height,
    );
    // The face filter, drawn over the same part of the frame, mirrored with it.
    const layer = overlay.current;
    if (filter !== 'none' && layer && layer.width === width && layer.height === height) {
      context.drawImage(
        layer,
        (width - outWidth) / 2,
        (height - outHeight) / 2,
        outWidth,
        outHeight,
        0,
        0,
        canvas.width,
        canvas.height,
      );
    }
    canvas.toBlob((blob) => blob && onCapture(blob), 'image/jpeg', 0.9);
  }

  if (state === 'denied' || state === 'unavailable') {
    return (
      <p className="rounded-lg border border-line bg-raised px-4 py-5 text-sm leading-relaxed text-muted">
        {state === 'denied'
          ? 'Camera access was turned down. You can allow it in your browser settings, or upload a photo instead.'
          : shape === 'circle'
            ? 'No camera is available here. Upload a photo or pick a pattern instead.'
            : 'No camera is available here. Choose a photo instead.'}
      </p>
    );
  }

  return (
    <div className="flex flex-col items-center gap-5">
      <div
        className={`relative overflow-hidden bg-raised ring-1 ring-line ${
          shape === 'circle'
            ? 'h-56 w-56 rounded-full'
            : 'aspect-[9/16] h-[min(52dvh,26rem)] rounded-2xl'
        }`}
      >
        <video
          ref={video}
          autoPlay
          playsInline
          muted
          aria-label="Camera preview"
          className="h-full w-full -scale-x-100 object-cover"
        />
        {/* The face filter, drawn over the video at its own size and mirrored with it. */}
        <canvas
          ref={overlay}
          aria-hidden="true"
          tabIndex={-1}
          className="pointer-events-none absolute inset-0 h-full w-full -scale-x-100 object-cover"
        />
        {state === 'starting' ? (
          <span className="absolute inset-0 grid place-items-center text-sm text-faint">
            Starting the camera…
          </span>
        ) : null}
      </div>
      {state === 'live' ? (
        <FilterChoice
          filter={filter}
          onChange={setFilter}
          state={faces.state}
          found={faces.found}
        />
      ) : null}
      <button
        type="button"
        onClick={capture}
        disabled={state !== 'live' || busy}
        className="rounded-full bg-accent px-6 py-2.5 text-sm font-semibold text-accent-contrast transition-[background-color,transform] duration-200 hover:bg-accent-hover active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50"
      >
        {busy ? 'Saving…' : 'Take the picture'}
      </button>
    </div>
  );
}

/** What a face filter is doing, for the line under the choices. */
function filterNote(state: string, found: boolean): string {
  if (state === 'loading') return 'Getting the face filters ready (about 18 MB, once)…';
  if (state === 'failed') return 'Face filters do not work in this browser. The camera still does.';
  if (state === 'on' && !found) return 'Looking for a face…';
  return 'Runs on this device; the camera’s picture is not sent anywhere.';
}

/** The face filters to choose from, and how the chosen one is getting on. */
function FilterChoice({
  filter,
  onChange,
  state,
  found,
}: {
  filter: FaceFilterId;
  onChange: (next: FaceFilterId) => void;
  state: string;
  found: boolean;
}) {
  return (
    <div className="w-full">
      <div
        role="radiogroup"
        aria-label="Face filter"
        className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {FACE_FILTERS.map((option) => (
          // biome-ignore lint/a11y/useSemanticElements: pill buttons, each a radio by role
          <button
            key={option.id}
            type="button"
            role="radio"
            aria-checked={filter === option.id}
            onClick={() => onChange(option.id)}
            className={`shrink-0 rounded-full border px-3 py-1 text-xs transition-[background-color,border-color,color,transform] duration-200 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft ${
              filter === option.id
                ? 'border-accent-soft/60 bg-accent/15 text-content'
                : 'border-line text-muted hover:text-content'
            }`}
          >
            {option.name}
          </button>
        ))}
      </div>
      {filter !== 'none' ? (
        <p aria-live="polite" className="mt-1.5 text-center text-[11px] text-faint">
          {filterNote(state, found)}
        </p>
      ) : null}
    </div>
  );
}
