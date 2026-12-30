import type { Point } from './drawing.ts';
import type { Obstacle } from './route.ts';

/** Where a way back may start or end, and the direction that leads away from there. */
export interface End {
  at: Point;
  out: Point;
}

/** A part of another line. */
export interface Piece {
  from: Point;
  to: Point;
  /** It belongs to a loop, which looks like one only if its arrows do not cross. */
  inLoop?: boolean;
}

/** From a box to a way that passes it, at least; two boxes beside each other leave room for one. */
const NEAR = 28;
/** The same where there is room for more, beside a box and above or beneath it. */
const WIDE = { x: 80, y: 44 };
/** How many times its length a piece of a way costs behind a box, and closer to one than `NEAR`. */
const COSTS = { behind: 60, near: 6 };
/** What it costs to turn, and to cross another line, as lengths. */
const TURN = 60;
const CROSSING = 200;
const CROSSING_LOOP = 1500;
/** How far a round corner reaches at most, and what is left straight for the head of an arrow. */
const ROUND = 80;
const STRAIGHT = 14;
/** How much of the way to the corner the curve still leads straight on, for something close to a quarter of a circle. */
const BOW = 0.55;

/** A way from one of the starts to one of the ends that leads only sideways, up and down, around what is in between; there always is one. */
export function detour(starts: readonly End[], ends: readonly End[], obstacles: readonly Obstacle[], crossed: readonly Piece[]): Point[] {
  return withRoom(cheapest(starts, ends, obstacles, crossed), obstacles);
}

/** The cheapest way along lanes that pass the obstacles closely (the A* algorithm). */
function cheapest(starts: readonly End[], ends: readonly End[], obstacles: readonly Obstacle[], crossed: readonly Piece[]): Point[] {
  const before = ({ at, out }: End): Point => ({ x: at.x + out.x * NEAR, y: at.y + out.y * NEAR });
  const [first, last] = [starts.map(before), ends.map(before)];
  const lanes = (own: 'x' | 'y', size: 'width' | 'height') =>
    [...new Set([...first, ...last].map((point) => point[own]).concat(obstacles.flatMap((one) => [one[own] - NEAR, one[own] + one[size] + NEAR])))].sort((a, b) => a - b);
  const [xs, ys] = [lanes('x', 'width'), lanes('y', 'height')];
  const [columns, rows] = [xs.length, ys.length];
  const { sideways, upright } = pricesOf(xs, ys, obstacles, crossed);

  // A place is where two lanes cross, reached sideways or not: its number is that of the crossing, twice, and one more if sideways.
  const costs = new Float64Array(2 * columns * rows).fill(Infinity);
  const cameFrom = new Int32Array(costs.length).fill(-1);
  const pointOf = (place: number): Point => ({ x: xs[Math.floor(place / 2 / rows)]!, y: ys[Math.floor(place / 2) % rows]! });
  const placeOf = ({ x, y }: Point, { out }: End) => 2 * (xs.indexOf(x) * rows + ys.indexOf(y)) + Number(out.x !== 0);
  const goals = last.map((point, i) => placeOf(point, ends[i]!));
  const atLeast = (place: number) => {
    const { x, y } = pointOf(place);
    return costs[place]! + Math.min(...last.map((end) => Math.abs(end.x - x) + Math.abs(end.y - y)));
  };
  const open = new Heap();
  const reach = (place: number, cost: number, from: number) => {
    if (cost >= costs[place]!) return;
    costs[place] = cost;
    cameFrom[place] = from;
    open.add(place, atLeast(place));
  };
  const from = first.map((point, i) => placeOf(point, starts[i]!));
  for (const place of from) reach(place, 0, -1);
  for (;;) {
    const place = open.take()!;
    if (goals.includes(place)) {
      const way = [ends[goals.indexOf(place)]!.at];
      let at = place;
      for (; cameFrom[at] !== -1; at = cameFrom[at]!) way.unshift(pointOf(at));
      return withoutStraight([starts[from.indexOf(at)]!.at, pointOf(at), ...way]);
    }
    const cost = costs[place]!;
    const crossing = Math.floor(place / 2);
    reach(2 * crossing + (place % 2 === 0 ? 1 : 0), cost + TURN, place);
    if (place % 2 === 1) {
      if (crossing >= rows) reach(place - 2 * rows, cost + sideways[crossing - rows]!, place);
      if (crossing + rows < columns * rows) reach(place + 2 * rows, cost + sideways[crossing]!, place);
    } else {
      if (crossing % rows > 0) reach(place - 2, cost + upright[crossing - 1]!, place);
      if (crossing % rows < rows - 1) reach(place + 2, cost + upright[crossing]!, place);
    }
  }
}

/** What each piece costs that leads from a crossing of lanes to the next one to the right, and to the next one beneath. */
function pricesOf(xs: readonly number[], ys: readonly number[], obstacles: readonly Obstacle[], crossed: readonly Piece[]): { sideways: Float64Array; upright: Float64Array } {
  const [columns, rows] = [xs.length, ys.length];
  const [sideways, upright] = [new Float64Array(columns * rows).fill(1), new Float64Array(columns * rows).fill(1)];
  for (const { x, y, width, height } of obstacles) {
    for (const [apart, times] of [[NEAR, COSTS.near], [0, COSTS.behind]] as const) {
      const [left, right, top, bottom] = [x - apart, x + width + apart, y - apart, y + height + apart];
      for (let i = Math.max(0, firstAbove(xs, left) - 1); i < columns && xs[i]! < right; i++) {
        for (let j = Math.max(0, firstAbove(ys, top) - 1); j < rows && ys[j]! < bottom; j++) {
          const at = i * rows + j;
          if (ys[j]! > top) sideways[at] = Math.max(sideways[at]!, times);
          if (xs[i]! > left) upright[at] = Math.max(upright[at]!, times);
        }
      }
    }
  }
  for (let i = 0; i < columns; i++) {
    for (let j = 0; j < rows; j++) {
      sideways[i * rows + j]! *= (xs[i + 1] ?? Infinity) - xs[i]!;
      upright[i * rows + j]! *= (ys[j + 1] ?? Infinity) - ys[j]!;
    }
  }
  for (const { from, to, inLoop } of crossed) {
    const cost = inLoop ? CROSSING_LOOP : CROSSING;
    for (const [lanes, others, own, other] of [[xs, ys, 'x', 'y'], [ys, xs, 'y', 'x']] as const) {
      const [low, high] = from[own] < to[own] ? [from, to] : [to, from];
      for (let i = firstAbove(lanes, low[own]); i < lanes.length && lanes[i]! <= high[own]; i++) {
        const j = firstAbove(others, low[other] + ((high[other] - low[other]) * (lanes[i]! - low[own])) / (high[own] - low[own])) - 1;
        if (j < 0) continue;
        if (own === 'x') upright[i * rows + j]! += cost;
        else sideways[j * rows + i]! += cost;
      }
    }
  }
  return { sideways, upright };
}

/** The place of the first number above a value, or how many there are. */
function firstAbove(sorted: readonly number[], value: number): number {
  let [low, high] = [0, sorted.length];
  while (low < high) {
    const middle = (low + high) >> 1;
    if (sorted[middle]! > value) high = middle;
    else low = middle + 1;
  }
  return low;
}

/** Moves each piece between two corners away from what it passes, as far as there is room, or into the middle. */
function withRoom(points: Point[], obstacles: readonly Obstacle[]): Point[] {
  const way = points.map((point) => ({ ...point }));
  for (let i = 1; i < way.length - 2; i++) {
    const [before, from, to, after] = [way[i - 1]!, way[i]!, way[i + 1]!, way[i + 2]!];
    const [own, along, size, length] = from.x === to.x ? (['x', 'y', 'width', 'height'] as const) : (['y', 'x', 'height', 'width'] as const);
    const [low, high] = [Math.min(from[along], to[along]) - NEAR, Math.max(from[along], to[along]) + NEAR];
    let [least, most] = [-Infinity, Infinity];
    for (const one of obstacles) {
      if (one[along] >= high || one[along] + one[length] <= low) continue;
      if (one[own] + one[size] <= from[own]) least = Math.max(least, one[own] + one[size]);
      else if (one[own] >= from[own]) most = Math.min(most, one[own]);
    }
    const wide = WIDE[own];
    const at = most - least < 2 * wide ? (least + most) / 2 : Math.min(most - wide, Math.max(least + wide, from[own]));
    // A piece must not pass the corners around it, or the way would lead back over itself.
    const isInOrder = [before, after].every((corner) => Math.sign(at - corner[own]) === Math.sign(from[own] - corner[own]) && Math.abs(at - corner[own]) >= Math.min(NEAR, Math.abs(from[own] - corner[own])));
    if (isInOrder) from[own] = to[own] = at;
  }
  return way;
}

/** The corners of a way alone, with its two ends. */
function withoutStraight(points: readonly Point[]): Point[] {
  const all = points.filter(({ x, y }, i) => i === 0 || points[i - 1]!.x !== x || points[i - 1]!.y !== y);
  return all.filter(({ x, y }, i) => {
    const [before, after] = [all[i - 1], all[i + 1]];
    return before === undefined || after === undefined || !((before.x === x && x === after.x) || (before.y === y && y === after.y));
  });
}

/** A round corner: where the curve begins and ends, and the points towards which it leads there. */
type Corner = [from: Point, first: Point, second: Point, to: Point];

function cornersOf(points: readonly Point[]): Corner[] {
  const between = (from: Point, to: Point, by: number): Point => {
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    return length === 0 ? from : { x: from.x + ((to.x - from.x) * by) / length, y: from.y + ((to.y - from.y) * by) / length };
  };
  /** How far the corner at one end of a piece reaches into it. */
  const reach = (i: number) => {
    const length = Math.hypot(points[i + 1]!.x - points[i]!.x, points[i + 1]!.y - points[i]!.y);
    const isOuter = i === 0 || i === points.length - 2;
    return Math.max(0, Math.min(ROUND, isOuter ? length - STRAIGHT : length / 2));
  };
  return points.slice(1, -1).map((corner, i): Corner => {
    const [from, to] = [between(corner, points[i]!, reach(i)), between(corner, points[i + 2]!, reach(i + 1))];
    const towards = (one: Point) => between(one, corner, BOW * Math.hypot(corner.x - one.x, corner.y - one.y));
    return [from, towards(from), towards(to), to];
  });
}

/** The path of a way, with round corners and a straight end. */
export function rounded(points: readonly Point[]): string {
  const round = (value: number) => Math.round(value * 10) / 10;
  const say = ({ x, y }: Point) => `${round(x)},${round(y)}`;
  return [`M${say(points[0]!)}`, ...cornersOf(points).map(([from, ...rest]) => `L${say(from)} C${rest.map(say).join(' ')}`), `L${say(points.at(-1)!)}`].join(' ');
}

/** Points along the path of a way, close enough to each other to stand for it. */
export function pointsAround(points: readonly Point[]): Point[] {
  const curves = cornersOf(points).flatMap(([a, b, c, d]) => Array.from({ length: 9 }, (_, i): Point => {
    const [t, u] = [i / 8, 1 - i / 8];
    const [p, q, r, s] = [u ** 3, 3 * u * u * t, 3 * u * t * t, t ** 3];
    return { x: p * a.x + q * b.x + r * c.x + s * d.x, y: p * a.y + q * b.y + r * c.y + s * d.y };
  }));
  return [points[0]!, ...curves, points.at(-1)!];
}

/** The middle of something with the given size on a way: where it covers least, and of such places the one closest to the middle of the way. */
export function roomiest(points: readonly Point[], { width, height }: { width: number; height: number }, obstacles: readonly Obstacle[]): Point {
  const lengths = points.slice(1).map((to, i) => Math.hypot(to.x - points[i]!.x, to.y - points[i]!.y));
  const whole = lengths.reduce((sum, length) => sum + length, 0);
  const at = (part: number): Point => {
    let rest = part * whole;
    const i = Math.max(0, lengths.findIndex((length) => rest <= length || (rest -= length) < 0));
    const [from, to, by] = [points[i]!, points[i + 1]!, lengths[i] === 0 ? 0 : rest / lengths[i]!];
    return { x: from.x + (to.x - from.x) * by, y: from.y + (to.y - from.y) * by };
  };
  const covered = ({ x, y }: Point) => obstacles.reduce((sum, one) => {
    const across = Math.min(x + width / 2, one.x + one.width) - Math.max(x - width / 2, one.x);
    const down = Math.min(y + height / 2, one.y + one.height) - Math.max(y - height / 2, one.y);
    return across > 0 && down > 0 ? sum + across * down : sum;
  }, 0);
  let best = { at: at(0.5), covered: covered(at(0.5)) };
  for (let off = 0.05; off <= 0.4 && best.covered > 0; off += 0.05) {
    for (const part of [0.5 - off, 0.5 + off]) {
      const next = { at: at(part), covered: covered(at(part)) };
      if (next.covered < best.covered) best = next;
    }
  }
  return best.at;
}

/** Gives back the number with the least value of those that were added. */
class Heap {
  readonly #items: { item: number; value: number }[] = [];

  add(item: number, value: number): void {
    const items = this.#items;
    const added = { item, value };
    let at = items.push(added) - 1;
    for (let above = (at - 1) >> 1; at > 0 && value < items[above]!.value; at = above, above = (at - 1) >> 1) items[at] = items[above]!;
    items[at] = added;
  }

  take(): number | undefined {
    const items = this.#items;
    const least = items[0]?.item;
    const last = items.pop();
    if (last === undefined || items.length === 0) return least;
    let at = 0;
    for (;;) {
      let next = 2 * at + 1;
      if (next + 1 < items.length && items[next + 1]!.value < items[next]!.value) next++;
      if (next >= items.length || items[next]!.value >= last.value) break;
      items[at] = items[next]!;
      at = next;
    }
    items[at] = last;
    return least;
  }
}
