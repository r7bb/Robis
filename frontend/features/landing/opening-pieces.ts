/**
 * Where the four tiles of the mark wait before the scroll gathers them
 * (`opening.tsx`, `hero.css`).
 *
 * Each tile is drawn across the whole mark's box, so moving it means moving
 * its own centre: `centre` is that point on the mark's 32-unit grid. `at`
 * is where on the screen it waits, in percent of the viewport, kept to the
 * corners so the name in the middle stays clear. Written as CSS lengths
 * from the name's own size (`em`) and the viewport's, so the scatter is
 * right before any script has run and the tiles never jump on load.
 */

type Piece = {
  /** The tile's centre on the mark's 32-unit grid. */
  centre: readonly [number, number];
  /** Where it waits, in percent of the viewport's width and height. */
  at: readonly [number, number];
  /** Its tilt there, in degrees, and how much bigger it is. */
  turn: number;
  grow: number;
  /** Its own slow drift: a direction, a turn and a period in seconds. */
  wander: readonly [number, number, number, number];
  /** How far it leans from the pointer: nearer tiles lean more. */
  depth: number;
};

/** In the order of `MARK_TILES`: stem top, bowl, stem foot, leg. */
const LAYOUT: readonly Piece[] = [
  { centre: [8, 8], at: [14, 22], turn: -14, grow: 2.4, wander: [1, -0.6, 6, 9], depth: 0.5 },
  { centre: [23, 8], at: [84, 24], turn: 16, grow: 2.8, wander: [-0.7, 0.8, -8, 11], depth: 0.8 },
  { centre: [8, 23], at: [20, 80], turn: 10, grow: 2.2, wander: [0.8, 0.7, 5, 10], depth: 0.6 },
  { centre: [23, 22], at: [80, 78], turn: -12, grow: 2.6, wander: [-0.9, -0.5, -7, 8], depth: 0.9 },
];

/** How wide the whole name is, in `em`, and how tall its mark: to find the mark's corner. */
const HALF_NAME_EM = 2.62;
const HALF_MARK_EM = 0.75;
/** The mark is 1.5em across its 32 units. */
const EM_PER_UNIT = 1.5 / 32;

const round = (value: number) => Math.round(value * 1000) / 1000;

/** The CSS custom properties one tile reads, from its layout. */
function pieceStyle(piece: Piece): Record<string, string> {
  const [cx, cy] = piece.centre;
  const [x, y] = piece.at;
  const [wx, wy, wr, period] = piece.wander;
  return {
    '--sx': `calc(${x - 50}vw + ${round(HALF_NAME_EM - cx * EM_PER_UNIT)}em)`,
    '--sy': `calc(${y - 50}svh + ${round(HALF_MARK_EM - cy * EM_PER_UNIT)}em)`,
    '--sr': `${piece.turn}deg`,
    '--ss': String(piece.grow),
    '--ox': `${round((cx / 32) * 100)}%`,
    '--oy': `${round((cy / 32) * 100)}%`,
    '--wx': String(wx),
    '--wy': String(wy),
    '--wr': String(wr),
    '--wt': `${period}s`,
    '--depth': String(piece.depth),
  };
}

export const PIECES = LAYOUT.map((piece) => ({ ...piece, style: pieceStyle(piece) }));

/**
 * The smaller tiles that float with the four: the same shapes and colours,
 * cut smaller, scattered round the edges of the night screen. When the
 * scroll gathers the four into the mark, these fly out past the edges, each
 * straight away from the middle, so only the mark is left.
 */
type Spark = {
  /** Where it floats, in percent of the screen's width and height. */
  at: readonly [number, number];
  /** Which of the mark's tiles it is cut from, by index into `MARK_TILES`. */
  tile: number;
  /** Its size in rem, its tilt in degrees and its drift's period in seconds. */
  size: number;
  turn: number;
  period: number;
};

const SPARK_LAYOUT: readonly Spark[] = [
  { at: [6, 48], tile: 1, size: 3.6, turn: 18, period: 10 },
  { at: [33, 12], tile: 3, size: 2.6, turn: -24, period: 8 },
  { at: [47, 86], tile: 0, size: 3.0, turn: 12, period: 11 },
  { at: [64, 9], tile: 2, size: 2.2, turn: 30, period: 9 },
  { at: [94, 52], tile: 3, size: 4.4, turn: -8, period: 12 },
  { at: [70, 90], tile: 1, size: 2.6, turn: -30, period: 8 },
  { at: [3, 90], tile: 0, size: 2.0, turn: 40, period: 10 },
  { at: [96, 12], tile: 2, size: 3.2, turn: -16, period: 9 },
  { at: [38, 64], tile: 2, size: 1.8, turn: 22, period: 7 },
  { at: [58, 30], tile: 0, size: 2.2, turn: -36, period: 9 },
];

/** How far a spark flies on its way out, in screen widths and heights. */
const SPARK_FLIGHT = 0.9;
/** How far a spark wanders while it waits, against its own size. */
const SPARK_WANDER = 0.55;
/** A spark changes shape a little faster than it wanders. */
const SPARK_MORPH = 0.6;

/** The CSS custom properties one spark reads. */
function sparkStyle(spark: Spark): Record<string, string> {
  const [x, y] = spark.at;
  const dx = x - 50;
  const dy = y - 50;
  const length = Math.hypot(dx, dy) || 1;
  return {
    left: `${x}%`,
    top: `${y}%`,
    '--size': `${spark.size}rem`,
    '--turn': `${spark.turn}deg`,
    '--wt': `${spark.period}s`,
    '--ex': `${round((dx / length) * SPARK_FLIGHT * 100)}vw`,
    '--ey': `${round((dy / length) * SPARK_FLIGHT * 100)}svh`,
    // Wanders on a loop as wide as it is big, leaning the way it is turned.
    '--wx': `${round(Math.sign(spark.turn) * (1 + spark.size * SPARK_WANDER))}rem`,
    '--wy': `${round(1 + spark.size * SPARK_WANDER * 0.7)}rem`,
    '--mt': `${round(spark.period * SPARK_MORPH)}s`,
  };
}

export const SPARKS = SPARK_LAYOUT.map((spark) => ({
  ...spark,
  style: sparkStyle(spark),
  /** The four shapes it turns into, its own first. */
  shapes: [0, 1, 2, 3].map((step) => (spark.tile + step) % 4),
}));
