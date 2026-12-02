import { type Face, faceFrom } from './geometry.ts';

/**
 * The camera's face tracker: MediaPipe's Face Landmarker (Apache-2.0),
 * served from this site (public/vendor/mediapipe), loaded the first time a
 * face filter is chosen and kept for the rest of the visit. It runs on the
 * device: the camera's frames never leave it, and the page's security
 * policy lets it reach nothing but this site.
 */

const WASM_BASE = '/vendor/mediapipe/wasm';
const MODEL = '/vendor/mediapipe/face_landmarker.task';
/** Two faces at most: a selfie with a friend, not a crowd. */
const MAX_FACES = 2;

export type FaceTracker = {
  /** The faces in the video's current frame, in the video's own pixels. */
  facesIn(video: HTMLVideoElement, now: number): Face[];
};

let loading: Promise<FaceTracker> | null = null;

async function create(): Promise<FaceTracker> {
  const { FaceLandmarker, FilesetResolver } = await import('@mediapipe/tasks-vision');
  const files = await FilesetResolver.forVisionTasks(WASM_BASE);
  const options = (delegate: 'GPU' | 'CPU') => ({
    baseOptions: { modelAssetPath: MODEL, delegate },
    runningMode: 'VIDEO' as const,
    numFaces: MAX_FACES,
  });
  // The graphics card where the browser offers it, the processor where not.
  const landmarker = await FaceLandmarker.createFromOptions(files, options('GPU')).catch(() =>
    FaceLandmarker.createFromOptions(files, options('CPU')),
  );
  return {
    facesIn(video, now) {
      const found = landmarker.detectForVideo(video, now);
      return found.faceLandmarks.flatMap((points) => {
        const face = faceFrom(points, video.videoWidth, video.videoHeight);
        return face ? [face] : [];
      });
    },
  };
}

/** The tracker, loading it on first use; a failed load can be tried again. */
export function loadFaceTracker(): Promise<FaceTracker> {
  loading ??= create().catch((cause: unknown) => {
    loading = null;
    throw cause;
  });
  return loading;
}
