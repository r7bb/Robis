'use client';

import { type RefObject, useEffect, useState } from 'react';
import { drawFaceFilter, type FaceFilterId } from '../../lib/face/stickers.ts';
import { type FaceTracker, loadFaceTracker } from '../../lib/face/tracker.ts';
import { frameDue } from '../../lib/frame-budget.ts';

export type FilterState = 'off' | 'loading' | 'on' | 'failed';

/** Never drawn under a moving pointer: the camera's own pace is plenty. */
const NO_POINTER = Number.NEGATIVE_INFINITY;

/**
 * Follows the faces in the camera's video and draws `filter` on them, on
 * `overlay`, at most 30 times a second (frame-budget.ts), and not at all
 * with no filter, before the camera is live, or while the tab is hidden.
 * The tracker loads the first time a filter is chosen.
 */
export function useFaceFilter(
  video: RefObject<HTMLVideoElement | null>,
  overlay: RefObject<HTMLCanvasElement | null>,
  filter: FaceFilterId,
  live: boolean,
): { state: FilterState; found: boolean } {
  const [state, setState] = useState<FilterState>('off');
  const [found, setFound] = useState(false);

  useEffect(() => {
    const canvas = overlay.current;
    if (filter === 'none' || !live || !canvas) {
      setState('off');
      canvas?.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }
    let gone = false;
    let frame = 0;
    let drawnAt = Number.NEGATIVE_INFINITY;
    let lastFound = false;
    setState('loading');

    loadFaceTracker()
      .then((tracker) => {
        if (gone) return;
        setState('on');
        const step = (now: number) => {
          frame = requestAnimationFrame(step);
          const element = video.current;
          if (!element || element.readyState < 2 || !frameDue(now, drawnAt, NO_POINTER)) return;
          drawnAt = now;
          const count = drawFaces(canvas, element, tracker, now, filter);
          // Said only when it changes, not set on every frame.
          if (count !== null && count > 0 !== lastFound) {
            lastFound = count > 0;
            setFound(lastFound);
          }
        };
        frame = requestAnimationFrame(step);
      })
      .catch(() => {
        if (!gone) setState('failed');
      });

    return () => {
      gone = true;
      cancelAnimationFrame(frame);
      canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
    };
  }, [filter, live, video, overlay]);

  return { state, found };
}

/**
 * Finds the faces in the video's frame and draws the filter on them, the
 * overlay sized to the video. How many faces, or null when the tracker
 * could not read this frame.
 */
function drawFaces(
  canvas: HTMLCanvasElement,
  element: HTMLVideoElement,
  tracker: FaceTracker,
  now: number,
  filter: FaceFilterId,
): number | null {
  let faces: ReturnType<FaceTracker['facesIn']>;
  try {
    faces = tracker.facesIn(element, now);
  } catch {
    return null;
  }
  if (canvas.width !== element.videoWidth || canvas.height !== element.videoHeight) {
    canvas.width = element.videoWidth;
    canvas.height = element.videoHeight;
  }
  const context = canvas.getContext('2d');
  if (!context) return faces.length;
  context.clearRect(0, 0, canvas.width, canvas.height);
  drawFaceFilter(context, faces, filter);
  return faces.length;
}
