import { describe, expect, test } from 'bun:test';
import { faceFrom, MESH, onFace, type Point } from '@robis/web/lib/face/geometry.ts';

/**
 * Where a camera face filter puts its ears, nose and glasses: worked out
 * from the face tracker's points, so it follows a face that moves, tilts
 * or opens its mouth.
 */

/** A face mesh of 478 points with the ones used set, the rest in the middle. */
function mesh(points: Partial<Record<keyof typeof MESH, Point>>): Point[] {
  const all = Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.5 }));
  for (const [name, point] of Object.entries(points)) {
    all[MESH[name as keyof typeof MESH]] = point;
  }
  return all;
}

const UPRIGHT = {
  eyeLeft: { x: 0.4, y: 0.4 },
  eyeRight: { x: 0.6, y: 0.4 },
  forehead: { x: 0.5, y: 0.25 },
  chin: { x: 0.5, y: 0.75 },
  noseTip: { x: 0.5, y: 0.5 },
  lipTop: { x: 0.5, y: 0.6 },
  lipBottom: { x: 0.5, y: 0.6 },
  cheekLeft: { x: 0.4, y: 0.55 },
  cheekRight: { x: 0.6, y: 0.55 },
};

describe('a face from the tracker’s points', () => {
  test('upright: the eyes’ middle and span in pixels, no tilt, up is up', () => {
    const face = faceFrom(mesh(UPRIGHT), 1000, 1000)!;
    expect(face.eyes).toEqual({ x: 500, y: 400 });
    expect(face.eyeSpan).toBeCloseTo(200);
    expect(face.roll).toBeCloseTo(0);
    expect(face.up.x).toBeCloseTo(0);
    expect(face.up.y).toBeCloseTo(-1);
    expect(face.mouthOpen).toBe(0);
    expect(face.nose).toEqual({ x: 500, y: 500 });
  });

  test('a head tilted to one side, and a mouth opened', () => {
    const tilted = faceFrom(
      mesh({
        ...UPRIGHT,
        eyeLeft: { x: 0.4, y: 0.4 },
        eyeRight: { x: 0.6, y: 0.6 },
        lipTop: { x: 0.5, y: 0.6 },
        lipBottom: { x: 0.5, y: 0.66 },
      }),
      1000,
      1000,
    )!;
    expect(tilted.roll).toBeCloseTo(Math.PI / 4);
    // 60px of gap over an eye span of about 283px.
    expect(tilted.mouthOpen).toBeCloseTo(60 / Math.hypot(200, 200), 3);
  });

  test('not a whole mesh, or eyes in one place, is no face', () => {
    expect(faceFrom([{ x: 0.5, y: 0.5 }], 100, 100)).toBeNull();
    expect(faceFrom(mesh({ ...UPRIGHT, eyeRight: UPRIGHT.eyeLeft }), 100, 100)).toBeNull();
  });
});

describe('placing on a face', () => {
  test('up and across are measured in eye spans, and turn with the face', () => {
    const face = faceFrom(mesh(UPRIGHT), 1000, 1000)!;
    // One eye span above the forehead, half a span to its right.
    const ear = onFace(face, face.forehead, 1, 0.5);
    expect(ear.x).toBeCloseTo(600);
    expect(ear.y).toBeCloseTo(50);
    // Upside down, "up" points down the picture.
    const flipped = faceFrom(
      mesh({ ...UPRIGHT, forehead: { x: 0.5, y: 0.75 }, chin: { x: 0.5, y: 0.25 } }),
      1000,
      1000,
    )!;
    expect(onFace(flipped, flipped.forehead, 1).y).toBeCloseTo(950);
  });
});
