import type { Face, Point } from './geometry.ts';

/**
 * The camera's face filters, drawn with canvas paths of our own (no images
 * to fetch), each placed on the face from `geometry.ts` and turned with the
 * head. Drawn in units of a hundredth of the eyes' span, so they scale with
 * the face: x along the eyes, y down the face.
 */

export const FACE_FILTERS = [
  { id: 'none', name: 'None' },
  { id: 'puppy', name: 'Puppy' },
  { id: 'kitten', name: 'Kitten' },
  { id: 'bunny', name: 'Bunny' },
  { id: 'shades', name: 'Shades' },
  { id: 'blush', name: 'Blush' },
  { id: 'crown', name: 'Crown' },
] as const;

export type FaceFilterId = (typeof FACE_FILTERS)[number]['id'];

/** A mouth this open (its gap over the eyes' span) shows a tongue or teeth. */
const OPEN_MOUTH = 0.12;

type Draw = (c: CanvasRenderingContext2D) => void;

/** Draws at `point` on the face, turned with the head and scaled to it. */
function on(c: CanvasRenderingContext2D, face: Face, point: Point, draw: Draw) {
  c.save();
  c.translate(point.x, point.y);
  c.rotate(face.roll);
  const scale = face.eyeSpan / 100;
  c.scale(scale, scale);
  draw(c);
  c.restore();
}

function ellipse(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  turn = 0,
) {
  c.beginPath();
  c.ellipse(x, y, rx, ry, turn, 0, Math.PI * 2);
}

function fill(c: CanvasRenderingContext2D, colour: string) {
  c.fillStyle = colour;
  c.fill();
}

/** A soft round nose with a shine, in `colour`. */
function nose(c: CanvasRenderingContext2D, colour: string, width: number) {
  ellipse(c, 0, 0, width, width * 0.7);
  fill(c, colour);
  ellipse(c, -width * 0.35, -width * 0.3, width * 0.25, width * 0.16, -0.4);
  fill(c, 'rgba(255,255,255,0.55)');
}

function puppy(c: CanvasRenderingContext2D, face: Face) {
  // Floppy ears hanging either side of the forehead.
  on(c, face, face.forehead, (g) => {
    for (const side of [-1, 1]) {
      ellipse(g, side * 104, -6, 38, 84, side * -0.42);
      fill(g, '#7a4a2a');
      ellipse(g, side * 101, 4, 22, 60, side * -0.42);
      fill(g, '#a8693f');
    }
  });
  on(c, face, face.nose, (g) => nose(g, '#2a1d1a', 27));
  if (face.mouthOpen > OPEN_MOUTH) {
    const length = Math.min(70, 30 + face.mouthOpen * 120);
    on(c, face, face.mouth, (g) => {
      g.beginPath();
      g.moveTo(-17, 0);
      g.lineTo(17, 0);
      g.quadraticCurveTo(20, length, 0, length + 6);
      g.quadraticCurveTo(-20, length, -17, 0);
      fill(g, '#ef6f88');
      g.beginPath();
      g.moveTo(0, 6);
      g.lineTo(0, length - 6);
      g.strokeStyle = 'rgba(160,40,70,0.6)';
      g.lineWidth = 2.5;
      g.stroke();
    });
  }
}

function pointedEar(g: CanvasRenderingContext2D, side: number, outer: string, inner: string) {
  g.beginPath();
  g.moveTo(side * 34, -6);
  g.lineTo(side * 78, -112);
  g.lineTo(side * 116, -2);
  g.closePath();
  fill(g, outer);
  g.beginPath();
  g.moveTo(side * 50, -12);
  g.lineTo(side * 78, -84);
  g.lineTo(side * 102, -8);
  g.closePath();
  fill(g, inner);
}

function kitten(c: CanvasRenderingContext2D, face: Face) {
  on(c, face, face.forehead, (g) => {
    for (const side of [-1, 1]) pointedEar(g, side, '#3b3b44', '#f2a7b8');
  });
  on(c, face, face.nose, (g) => {
    g.beginPath();
    g.moveTo(-11, -6);
    g.lineTo(11, -6);
    g.lineTo(0, 7);
    g.closePath();
    fill(g, '#f08aa4');
  });
  // Whiskers from each cheek, fanned out.
  for (const [index, cheek] of face.cheeks.entries()) {
    const side = index === 0 ? -1 : 1;
    on(c, face, cheek, (g) => {
      g.strokeStyle = 'rgba(30,30,35,0.85)';
      g.lineWidth = 2.2;
      g.lineCap = 'round';
      for (const lift of [-10, 0, 10]) {
        g.beginPath();
        g.moveTo(side * 6, lift * 0.4);
        g.lineTo(side * 58, lift * 1.6);
        g.stroke();
      }
    });
  }
}

function bunny(c: CanvasRenderingContext2D, face: Face) {
  on(c, face, face.forehead, (g) => {
    for (const side of [-1, 1]) {
      ellipse(g, side * 34, -88, 20, 70, side * 0.12);
      fill(g, '#f4f1ee');
      ellipse(g, side * 34, -84, 10, 54, side * 0.12);
      fill(g, '#f4b6c6');
    }
  });
  on(c, face, face.nose, (g) => nose(g, '#f08aa4', 11));
  on(c, face, face.mouth, (g) => {
    // Two front teeth under the top lip.
    for (const side of [-1, 1]) {
      g.beginPath();
      g.roundRect(side === -1 ? -11 : 1, -4, 10, face.mouthOpen > OPEN_MOUTH ? 16 : 12, 2);
      fill(g, '#fbfaf7');
      g.strokeStyle = 'rgba(0,0,0,0.25)';
      g.lineWidth = 1;
      g.stroke();
    }
  });
}

function shades(c: CanvasRenderingContext2D, face: Face) {
  on(c, face, face.eyes, (g) => {
    for (const side of [-1, 1]) {
      g.beginPath();
      g.roundRect(side === -1 ? -66 : 6, -20, 60, 40, 16);
      fill(g, 'rgba(12,12,16,0.92)');
      g.beginPath();
      g.moveTo(side === -1 ? -56 : 16, -10);
      g.lineTo(side === -1 ? -38 : 34, -10);
      g.strokeStyle = 'rgba(255,255,255,0.35)';
      g.lineWidth = 3;
      g.lineCap = 'round';
      g.stroke();
    }
    g.beginPath();
    g.moveTo(-6, -8);
    g.quadraticCurveTo(0, -14, 6, -8);
    g.strokeStyle = 'rgba(12,12,16,0.92)';
    g.lineWidth = 5;
    g.stroke();
  });
}

function blush(c: CanvasRenderingContext2D, face: Face) {
  for (const cheek of face.cheeks) {
    on(c, face, cheek, (g) => {
      const glow = g.createRadialGradient(0, 0, 2, 0, 0, 30);
      glow.addColorStop(0, 'rgba(255,120,150,0.55)');
      glow.addColorStop(1, 'rgba(255,120,150,0)');
      g.fillStyle = glow;
      g.fillRect(-32, -32, 64, 64);
    });
  }
  // A few sparkles by the temples.
  on(c, face, face.eyes, (g) => {
    g.fillStyle = 'rgba(255,255,255,0.9)';
    for (const [x, y, size] of [
      [-92, -30, 7],
      [96, -40, 9],
      [84, -6, 5],
    ] as const) {
      g.beginPath();
      g.moveTo(x, y - size);
      g.quadraticCurveTo(x, y, x + size, y);
      g.quadraticCurveTo(x, y, x, y + size);
      g.quadraticCurveTo(x, y, x - size, y);
      g.quadraticCurveTo(x, y, x, y - size);
      g.fill();
    }
  });
}

function crown(c: CanvasRenderingContext2D, face: Face) {
  on(c, face, face.forehead, (g) => {
    g.beginPath();
    g.moveTo(-58, -14);
    g.lineTo(-62, -70);
    g.lineTo(-30, -40);
    g.lineTo(0, -84);
    g.lineTo(30, -40);
    g.lineTo(62, -70);
    g.lineTo(58, -14);
    g.closePath();
    const gold = g.createLinearGradient(0, -84, 0, -14);
    gold.addColorStop(0, '#ffe58a');
    gold.addColorStop(1, '#d9a326');
    g.fillStyle = gold;
    g.fill();
    for (const [x, y, colour] of [
      [0, -34, '#e2456a'],
      [-36, -28, '#3fa7e0'],
      [36, -28, '#3fa7e0'],
    ] as const) {
      ellipse(g, x, y, 7, 7);
      fill(g, colour);
    }
  });
}

const DRAWINGS: Record<
  Exclude<FaceFilterId, 'none'>,
  (c: CanvasRenderingContext2D, face: Face) => void
> = { puppy, kitten, bunny, shades, blush, crown };

/** Draws the filter on each face found; nothing for none. */
export function drawFaceFilter(
  c: CanvasRenderingContext2D,
  faces: readonly Face[],
  filter: FaceFilterId,
): void {
  if (filter === 'none') return;
  for (const face of faces) DRAWINGS[filter](c, face);
}
