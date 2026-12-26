'use client';

import { PauseIcon, PlayIcon } from '@phosphor-icons/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BASE_URL } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { formatDuration, nextPlaybackRate, rateLabel } from './voice-note.ts';

/** Where the sound is: a stored voice note on the API, or a recording still on the device. */
export type VoiceSource = { url: string } | { blob: Blob };

/** Steps the slider moves by from the keyboard, in seconds. */
const SCRUB_STEP = 1;

/**
 * Fetched with the session cookie and played from the device, rather than
 * streamed from the API: Safari will not play sound from an address that
 * cannot send it in pieces, and a voice note is small.
 */
async function fetchSound(url: string): Promise<string> {
  const response = await fetch(`${BASE_URL}${url}`, { credentials: 'include' });
  if (!response.ok) throw new Error(String(response.status));
  return URL.createObjectURL(await response.blob());
}

/** A stored note's sound, fetched on the first press of play or the slider. */
function useSound(source: VoiceSource) {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const loading = useRef<Promise<string | null> | null>(null);
  const made = useRef<string | null>(null);
  const local = 'blob' in source ? source.blob : null;
  const url = 'url' in source ? source.url : null;

  // A recording on the device plays straight away.
  useEffect(() => {
    if (!local) return;
    const objectUrl = URL.createObjectURL(local);
    setSrc(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [local]);

  useEffect(
    () => () => {
      if (made.current) URL.revokeObjectURL(made.current);
    },
    [],
  );

  const ensure = useCallback(async (): Promise<string | null> => {
    if (src) return src;
    if (!url) return null;
    // A note that would not load is tried again on the next press.
    setFailed(false);
    loading.current ??= fetchSound(url)
      .then((objectUrl) => {
        made.current = objectUrl;
        setSrc(objectUrl);
        return objectUrl;
      })
      .catch(() => {
        loading.current = null;
        setFailed(true);
        return null;
      });
    return loading.current;
  }, [src, url]);

  return { src, failed, ensure };
}

/**
 * A voice note's player: play and pause, a slider to move through it,
 * the speed (1×, 1.5×, 2×), and the time. Every part is a button or a
 * slider, so it works from the keyboard as it does by hand.
 */
export function VoicePlayer({
  source,
  seconds,
  label,
}: {
  source: VoiceSource;
  /** Its length, when known before it loads (see `secondsFromName`). */
  seconds: number | null;
  /** What it is, for a screen reader: "Voice note", "Your recording". */
  label: string;
}) {
  const { t } = useT();
  const audio = useRef<HTMLAudioElement>(null);
  const { src, failed, ensure } = useSound(source);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [measured, setMeasured] = useState<number | null>(null);
  const [rate, setRate] = useState(1);
  // What was asked for before the sound was ready: to play, and where from.
  const wantPlay = useRef(false);
  const pendingSeek = useRef<number | null>(null);
  // A browser recording often says its length is "Infinity" until it has
  // played through; a seek far past the end makes the browser work it out.
  const measuring = useRef(false);
  const duration = measured ?? seconds ?? 0;

  // A new sound starts at normal speed; the chosen speed is put back.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `src` is the signal that the element was loaded afresh
  useEffect(() => {
    const element = audio.current;
    if (!element) return;
    element.defaultPlaybackRate = rate;
    element.playbackRate = rate;
  }, [rate, src]);

  /** The sound knows its length: go where was asked, and play if that was asked too. */
  function ready() {
    const element = audio.current;
    if (!element) return;
    if (Number.isFinite(element.duration) && element.duration > 0) setMeasured(element.duration);
    element.currentTime = pendingSeek.current ?? 0;
    setCurrent(element.currentTime);
    pendingSeek.current = null;
    if (wantPlay.current) {
      wantPlay.current = false;
      void element.play().catch(() => setPlaying(false));
    }
  }

  function onLoadedMetadata() {
    const element = audio.current;
    if (!element) return;
    if (Number.isFinite(element.duration)) {
      ready();
      return;
    }
    measuring.current = true;
    element.currentTime = Number.MAX_SAFE_INTEGER;
  }

  function onMeasured() {
    const element = audio.current;
    if (!element) return;
    if (measuring.current) {
      if (!Number.isFinite(element.duration) && element.seeking) return;
      measuring.current = false;
      ready();
      return;
    }
    if (Number.isFinite(element.duration) && element.duration > 0) setMeasured(element.duration);
  }

  async function toggle() {
    const element = audio.current;
    if (!element) return;
    if (!element.paused) {
      element.pause();
      return;
    }
    if (src && element.readyState >= HTMLMediaElement.HAVE_METADATA && !measuring.current) {
      await element.play().catch(() => setPlaying(false));
      return;
    }
    wantPlay.current = true;
    await ensure();
  }

  async function seek(to: number) {
    setCurrent(to);
    const element = audio.current;
    if (src && element && element.readyState >= HTMLMediaElement.HAVE_METADATA) {
      if (!measuring.current) element.currentTime = to;
      else pendingSeek.current = to;
      return;
    }
    pendingSeek.current = to;
    await ensure();
  }

  const time = `${formatDuration(current)} / ${formatDuration(duration)}`;

  return (
    <fieldset
      aria-label={label}
      className="m-0 flex w-full min-w-0 max-w-md items-center gap-2.5 rounded-xl border border-line bg-surface px-2.5 py-2"
    >
      {/* biome-ignore lint/a11y/useMediaCaption: the words of a voice note are shown under it */}
      <audio
        ref={audio}
        src={src ?? undefined}
        preload="metadata"
        onLoadedMetadata={onLoadedMetadata}
        onDurationChange={onMeasured}
        onSeeked={onMeasured}
        onTimeUpdate={(event) => {
          if (!measuring.current) setCurrent(event.currentTarget.currentTime);
        }}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          onMeasured();
        }}
        className="hidden"
      />
      <button
        type="button"
        onClick={() => void toggle()}
        aria-label={playing ? t('voice.pause') : t('voice.play')}
        className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-accent text-accent-contrast transition-colors hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
      >
        {playing ? (
          <PauseIcon size={14} weight="fill" aria-hidden />
        ) : (
          <PlayIcon size={14} weight="fill" aria-hidden />
        )}
      </button>
      <input
        type="range"
        min={0}
        max={Math.max(duration, 0.1)}
        step={SCRUB_STEP / 10}
        value={Math.min(current, Math.max(duration, 0.1))}
        onChange={(event) => void seek(Number(event.target.value))}
        onKeyDown={(event) => {
          // Arrow keys move a whole second, not the slider's fine step.
          if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
          event.preventDefault();
          const by = event.key === 'ArrowRight' ? SCRUB_STEP : -SCRUB_STEP;
          void seek(Math.min(Math.max(current + by, 0), duration));
        }}
        aria-label={t('voice.position')}
        aria-valuetext={t('voice.positionText', {
          at: formatDuration(current),
          of: formatDuration(duration),
        })}
        className="h-1.5 min-w-0 flex-1 cursor-pointer accent-accent"
      />
      <span className="shrink-0 text-xs tabular-nums text-muted">
        {failed ? t('voice.cannotPlay') : time}
      </span>
      <button
        type="button"
        onClick={() => setRate((now) => nextPlaybackRate(now))}
        aria-label={t('voice.speed', { rate: rateLabel(rate) })}
        className="shrink-0 rounded-md px-1.5 py-0.5 text-xs font-medium tabular-nums text-muted transition-colors hover:bg-raised hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
      >
        {rateLabel(rate)}
      </button>
    </fieldset>
  );
}
