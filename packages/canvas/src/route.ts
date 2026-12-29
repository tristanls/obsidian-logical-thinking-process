import type { Point } from './drawing.ts';

/** The heights between which a line moves sideways; below and above them it is straight. */
export interface Turn {
  from: number;
  to: number;
}

export interface Obstacle extends Point {
  width: number;
  height: number;
}

/** The height that a line needs to turn sideways just beneath its effect. */
export const TURN = 100;
/** Between a line and what it avoids. */
const CLEAR = 10;
/** What it costs a line to pass close by something, and to run behind it. */
const CLOSE = 2;
const BEHIND = 15;
/** What it costs a line to be straight for a part of its height, although it is clear. */
const BENT = 5;
/** Between the points of a line that are looked at. */
const STEP = 12;

/** Points along the part of a line that turns, from the straight part above its cause to the one beneath its effect. */
function turning(start: Point, end: Point, { from, to }: Turn): Point[] {
  const height = from - to;
  // As React Flow bends a line, also one that leads down.
  const bend = height >= 0 ? height / 2 : 6.25 * Math.sqrt(-height);
  const count = Math.min(100, Math.max(20, Math.ceil(Math.hypot(end.x - start.x, height) / STEP)));
  return Array.from({ length: count + 1 }, (_, i) => {
    const t = i / count;
    const u = 1 - t;
    const before = u * u * (u + 3 * t);
    return { x: before * start.x + (1 - before) * end.x, y: u ** 3 * from + 3 * u * u * t * (from - bend) + 3 * u * t * t * (to + bend) + t ** 3 * to };
  });
}

/** Points along a line from a cause up to its effect, as the canvas draws it. */
export function pointsAlong(start: Point, end: Point, turn: Turn): Point[] {
  const straight = (x: number, below: number, above: number) =>
    Array.from({ length: Math.max(0, Math.ceil((below - above) / STEP)) }, (_, i) => ({ x, y: below - i * STEP }));
  return [...straight(start.x, start.y, turn.from), ...turning(start, end, turn), ...straight(end.x, turn.to, end.y)];
}

export interface Route {
  turn: Turn;
  /** Nothing if the line curves over its whole height, clear of everything. */
  cost: number;
}

/** Behind how many things a line runs, at least nearly: passing close by many of them counts as one more. */
export function runsBehind({ cost }: Route): number {
  return Math.floor(cost / BEHIND);
}

/** Where a line turns, see `routeOf`. */
export function turnOf(start: Point, end: Point, obstacles: readonly Obstacle[]): Turn {
  return routeOf(start, end, obstacles).turn;
}

/** A line turns over its whole height if nothing is in the way, and otherwise over as much of it as leaves the line clear. */
export function routeOf(start: Point, end: Point, obstacles: readonly Obstacle[]): Route {
  const natural = { from: start.y, to: end.y };
  const height = start.y - end.y;
  const left = Math.min(start.x, end.x) - CLEAR;
  const right = Math.max(start.x, end.x) + CLEAR;
  const near = obstacles.filter(({ x, y, width, height }) => x < right && x + width > left && y < start.y && y + height > end.y);
  if (near.length === 0) return { turn: natural, cost: 0 };

  const costOf = (turn: Turn) => {
    const points = turning(start, end, turn);
    let sum = 0;
    for (const { x, y, width, height } of near) {
      // Negative between the sides of the obstacle.
      let off = Infinity;
      if (y < start.y && y + height > turn.from) off = Math.max(x - start.x, start.x - x - width);
      if (y < turn.to && y + height > end.y) off = Math.min(off, Math.max(x - end.x, end.x - x - width));
      for (const at of points) if (at.y > y && at.y < y + height) off = Math.min(off, Math.max(x - at.x, at.x - x - width));
      if (off < CLEAR) sum += off < 0 ? BEHIND : CLOSE;
    }
    return sum;
  };
  let best = { turn: natural, cost: costOf(natural) };
  if (height <= TURN) return best;
  for (const part of [0.75, 0.5, 0.35, 0.2, 0]) {
    const over = Math.max(TURN, part * height);
    // Just beneath the effect first, where the lines of its other causes turn too.
    for (const above of [0, 0.5, 1]) {
      if (best.cost <= BENT) return best;
      const to = end.y + above * (height - over);
      const cost = BENT + costOf({ from: to + over, to });
      if (cost < best.cost) best = { turn: { from: to + over, to }, cost };
    }
  }
  return best;
}
