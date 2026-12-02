/**
 * Where a face is, worked out from the points a face tracker finds on it
 * (MediaPipe's face mesh numbering), in the picture's own pixels: the eyes'
 * middle and span, how far the head is tilted, the forehead, nose, mouth and
 * cheeks, and how open the mouth is. A sticker is placed from these alone,
 * so it follows the face as it moves and turns.
 */

export type Point = { x: number; y: number };

/** The face mesh's numbers for the points used here. */
export const MESH = {
  forehead: 10,
  chin: 152,
  /** The outer corners of the eyes, on the picture's left and right. */
  eyeLeft: 33,
  eyeRight: 263,
  noseTip: 1,
  lipTop: 13,
  lipBottom: 14,
  cheekLeft: 205,
  cheekRight: 425,
} as const;

export type Face = {
  /** Between the eyes. */
  eyes: Point;
  /** From one eye's outer corner to the other's: the face's scale. */
  eyeSpan: number;
  /** The head's tilt, in radians; 0 is upright. */
  roll: number;
  forehead: Point;
  nose: Point;
  mouth: Point;
  /** The lips' gap over the eyes' span: 0 closed, about 0.3 wide open. */
  mouthOpen: number;
  cheeks: readonly [Point, Point];
  /** One step "up" the face, from the chin towards the forehead, a unit long. */
  up: Point;
};

const middle = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * The face from a tracker's points (each 0 to 1 across and down the
 * picture), in a picture `width` by `height`. Null when the points are not
 * a whole face mesh.
 */
export function faceFrom(points: readonly Point[], width: number, height: number): Face | null {
  const at = (index: number): Point | null => {
    const point = points[index];
    return point ? { x: point.x * width, y: point.y * height } : null;
  };
  const [eyeLeft, eyeRight, forehead, chin, nose, lipTop, lipBottom, cheekLeft, cheekRight] = [
    MESH.eyeLeft,
    MESH.eyeRight,
    MESH.forehead,
    MESH.chin,
    MESH.noseTip,
    MESH.lipTop,
    MESH.lipBottom,
    MESH.cheekLeft,
    MESH.cheekRight,
  ].map(at);
  if (
    !eyeLeft ||
    !eyeRight ||
    !forehead ||
    !chin ||
    !nose ||
    !lipTop ||
    !lipBottom ||
    !cheekLeft ||
    !cheekRight
  ) {
    return null;
  }
  const eyeSpan = distance(eyeLeft, eyeRight);
  if (eyeSpan === 0) return null;
  const length = distance(chin, forehead) || 1;
  return {
    eyes: middle(eyeLeft, eyeRight),
    eyeSpan,
    roll: Math.atan2(eyeRight.y - eyeLeft.y, eyeRight.x - eyeLeft.x),
    forehead,
    nose,
    mouth: middle(lipTop, lipBottom),
    mouthOpen: distance(lipTop, lipBottom) / eyeSpan,
    cheeks: [cheekLeft, cheekRight],
    up: { x: (forehead.x - chin.x) / length, y: (forehead.y - chin.y) / length },
  };
}

/** A point `along` eye-spans up the face from `from`, and `across` to the right of it. */
export function onFace(face: Face, from: Point, along: number, across = 0): Point {
  const right = { x: -face.up.y, y: face.up.x };
  return {
    x: from.x + (face.up.x * along + right.x * across) * face.eyeSpan,
    y: from.y + (face.up.y * along + right.y * across) * face.eyeSpan,
  };
}
