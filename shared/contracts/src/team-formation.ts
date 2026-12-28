import { HOURS_IN_WEEK } from './roster.ts';

/**
 * Forming course teams from a roster: pure and deterministic, the same
 * people and sizes always giving the same teams. It reads three things of
 * each person and nothing else, ever: an id, their skills and their free
 * hours. Never a name, an address, or anything that could stand for
 * gender, race or any other trait.
 *
 * What it aims for, in this order:
 * 1. Every team within the sizes asked for, and as even as can be.
 * 2. Nobody left in a team where they share no free hour with anyone, when
 *    that can be avoided.
 * 3. Skills spread out, so each team covers as many listed skills as it can.
 * 4. As many hours as possible when the whole team is free, then as many
 *    hours as possible free in pairs.
 *
 * A greedy first pass (people with the rarest skills placed first), then
 * swaps between teams while any swap makes the whole better. No React and
 * no database here.
 */

/** The only things read of a person. */
export type Candidate = {
  readonly id: string;
  readonly skills: readonly string[];
  readonly free: readonly number[];
};

export const TEAM_SIZE_MIN = 2;
export const TEAM_SIZE_MAX = 12;

export type Formation = { ok: true; teams: string[][] } | { ok: false; reason: 'empty' | 'sizes' };

/** Rounds of swapping at most; each is a full pass over every pair. */
const SWAP_PASSES = 8;
/**
 * Weights that keep the aims in order: each step outweighs everything below
 * it within a team of up to TEAM_SIZE_MAX (pairs at most 168 x 66 hours,
 * the whole team's hours at most 168, skills at most 12 x 12).
 */
const ALONE_WEIGHT = 2 ** 33;
const SKILL_WEIGHT = 2 ** 22;
const COMMON_WEIGHT = 2 ** 14;
const WORDS = Math.ceil(HOURS_IN_WEEK / 32);

/** How many teams, or null when no count keeps every team within the sizes. */
export function teamCount(people: number, min: number, max: number): number | null {
  if (people <= 0 || min > max) return null;
  for (let teams = Math.ceil(people / max); teams <= Math.floor(people / min); teams++) {
    if (Math.ceil(people / teams) <= max && Math.floor(people / teams) >= min) return teams;
  }
  return null;
}

/**
 * Everyone as the forming reads them, by place in the list: their skills
 * as numbers, their free hours as bits, and how many free hours each pair
 * shares, worked out once.
 */
type Pool = {
  size: number;
  skills: number[][];
  bits: Uint32Array[];
  timed: boolean[];
  pairs: Int32Array;
};

function bitsOf(hours: readonly number[]): Uint32Array {
  const bits = new Uint32Array(WORDS);
  for (const hour of hours) {
    if (Number.isInteger(hour) && hour >= 0 && hour < HOURS_IN_WEEK) {
      bits[hour >>> 5]! |= 1 << (hour & 31);
    }
  }
  return bits;
}

function popcount(word: number): number {
  let n = word - ((word >>> 1) & 0x55555555);
  n = (n & 0x33333333) + ((n >>> 2) & 0x33333333);
  return Math.imul((n + (n >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24;
}

function overlap(a: Uint32Array, b: Uint32Array): number {
  let total = 0;
  for (let word = 0; word < WORDS; word++) total += popcount(a[word]! & b[word]!);
  return total;
}

function poolOf(candidates: readonly Candidate[]): Pool {
  const skillIds = new Map<string, number>();
  const skills = candidates.map((candidate) =>
    candidate.skills.map((skill) => {
      if (!skillIds.has(skill)) skillIds.set(skill, skillIds.size);
      return skillIds.get(skill)!;
    }),
  );
  const bits = candidates.map((candidate) => bitsOf(candidate.free));
  const timed = candidates.map((candidate) => candidate.free.length > 0);
  const size = candidates.length;
  const pairs = new Int32Array(size * size);
  for (let a = 0; a < size; a++) {
    for (let b = a + 1; b < size; b++) {
      const both = overlap(bits[a]!, bits[b]!);
      pairs[a * size + b] = both;
      pairs[b * size + a] = both;
    }
  }
  return { size, skills, bits, timed, pairs };
}

/** The free hours of a team's people who gave any: pairs, the whole team, and who shares none. */
function timeOf(pool: Pool, timed: readonly number[]) {
  let pairs = 0;
  let alone = 0;
  const all = new Uint32Array(WORDS).fill(0xffffffff);
  for (const person of timed) {
    let shares = false;
    for (const mate of timed) {
      if (mate === person) continue;
      const both = pool.pairs[person * pool.size + mate]!;
      shares ||= both > 0;
      if (mate > person) pairs += both;
    }
    if (!shares) alone++;
    const bits = pool.bits[person]!;
    for (let word = 0; word < WORDS; word++) all[word]! &= bits[word]!;
  }
  return { pairs, alone, common: overlap(all, all) };
}

/** What a team is worth, by the aims above. */
function scoreOf(pool: Pool, team: readonly number[]): number {
  const skills = new Set<number>();
  for (const person of team) for (const skill of pool.skills[person]!) skills.add(skill);
  const timed = team.filter((person) => pool.timed[person]);
  const time = timed.length > 1 ? timeOf(pool, timed) : { pairs: 0, alone: 0, common: 0 };
  return (
    -ALONE_WEIGHT * time.alone +
    SKILL_WEIGHT * skills.size +
    COMMON_WEIGHT * time.common +
    time.pairs
  );
}

/** People with the rarest skills first, so they spread before the common ones fill teams. */
function seedOrder(pool: Pool): number[] {
  const often = new Map<number, number>();
  for (const skills of pool.skills) {
    for (const skill of skills) often.set(skill, (often.get(skill) ?? 0) + 1);
  }
  const rarity = pool.skills.map((skills) =>
    skills.reduce((sum, skill) => sum + 1 / (often.get(skill) ?? 1), 0),
  );
  return rarity.map((_, at) => at).sort((a, b) => rarity[b]! - rarity[a]! || a - b);
}

/** Each person to the team with room that gains most from them; ties to the first. */
function greedy(pool: Pool, sizes: readonly number[]): number[][] {
  const teams: number[][] = sizes.map(() => []);
  for (const at of seedOrder(pool)) {
    let best = -1;
    let bestGain = Number.NEGATIVE_INFINITY;
    for (const [index, team] of teams.entries()) {
      if (team.length >= sizes[index]!) continue;
      const gain = scoreOf(pool, [...team, at]) - scoreOf(pool, team);
      if (gain > bestGain) {
        bestGain = gain;
        best = index;
      }
    }
    teams[best]!.push(at);
  }
  return teams;
}

/** Teams as they stand while swapping, each with its score and where everyone is. */
type Standing = { teams: number[][]; scores: number[]; teamOf: number[] };

/** Swap two people if that makes their two teams better together; whether it did. */
function trySwap(pool: Pool, standing: Standing, a: number, b: number): boolean {
  const { teams, scores, teamOf } = standing;
  const ta = teamOf[a]!;
  const tb = teamOf[b]!;
  if (ta === tb) return false;
  const nextA = teams[ta]!.map((at) => (at === a ? b : at));
  const nextB = teams[tb]!.map((at) => (at === b ? a : at));
  const scoreA = scoreOf(pool, nextA);
  const scoreB = scoreOf(pool, nextB);
  if (scoreA + scoreB <= scores[ta]! + scores[tb]!) return false;
  teams[ta] = nextA;
  teams[tb] = nextB;
  scores[ta] = scoreA;
  scores[tb] = scoreB;
  teamOf[a] = tb;
  teamOf[b] = ta;
  return true;
}

/** Swap pairs across teams while any swap makes the whole better. */
function improve(pool: Pool, start: readonly number[][]): number[][] {
  const teams = start.map((team) => [...team]);
  const teamOf = new Array<number>(pool.size).fill(0);
  for (const [index, team] of teams.entries()) for (const at of team) teamOf[at] = index;
  const standing: Standing = { teams, scores: teams.map((team) => scoreOf(pool, team)), teamOf };
  for (let pass = 0; pass < SWAP_PASSES; pass++) {
    let better = false;
    for (let a = 0; a < pool.size; a++) {
      for (let b = a + 1; b < pool.size; b++) {
        if (trySwap(pool, standing, a, b)) better = true;
      }
    }
    if (!better) break;
  }
  return standing.teams;
}

/**
 * Propose teams of `min` to `max` people. Reads only `id`, `skills` and
 * `free` of each candidate. Each team lists its people in the order given.
 */
export function formTeams(
  candidates: readonly Candidate[],
  sizes: { min: number; max: number },
): Formation {
  if (candidates.length === 0) return { ok: false, reason: 'empty' };
  const count = teamCount(candidates.length, sizes.min, sizes.max);
  if (count === null) return { ok: false, reason: 'sizes' };
  const ids = candidates.map((candidate) => candidate.id);
  const pool = poolOf(candidates);
  const base = Math.floor(pool.size / count);
  const larger = pool.size % count;
  const shape = Array.from({ length: count }, (_, index) => base + (index < larger ? 1 : 0));
  const teams = improve(pool, greedy(pool, shape));
  return {
    ok: true,
    teams: teams.map((team) => [...team].sort((a, b) => a - b).map((at) => ids[at]!)),
  };
}

/** A team as the proposal shows it: skills covered, hours all share, and who shares none. */
export function teamSummary(members: readonly Candidate[]) {
  const skills = [...new Set(members.flatMap((member) => member.skills))].sort();
  const timed = members.filter((member) => member.free.length > 0);
  const shared =
    timed.length > 1
      ? timed[0]!.free.filter((hour) => timed.every((member) => member.free.includes(hour)))
      : [];
  const alone = timed.filter(
    (member) =>
      timed.length > 1 &&
      !timed.some(
        (mate) => mate.id !== member.id && mate.free.some((hour) => member.free.includes(hour)),
      ),
  ).length;
  return { skills, shared, alone };
}

/** Hours of the week as runs within a day, for showing: Monday 9 to 12 is `{ day: 0, from: 9, to: 12 }`. */
export function hourRuns(hours: readonly number[]): { day: number; from: number; to: number }[] {
  const runs: { day: number; from: number; to: number }[] = [];
  for (const hour of [...hours].sort((a, b) => a - b)) {
    const day = Math.floor(hour / 24);
    const at = hour % 24;
    const last = runs.at(-1);
    if (last && last.day === day && last.to === at) last.to = at + 1;
    else runs.push({ day, from: at, to: at + 1 });
  }
  return runs;
}
