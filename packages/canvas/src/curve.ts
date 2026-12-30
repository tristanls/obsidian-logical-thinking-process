import type { Point } from './drawing.ts';

/** Straight pieces that stand for the curve between two of its points. */
const PIECES = 8;

export interface Rectangle extends Point {
  width: number;
  height: number;
}

/** How far a curve may lead on in the direction that it has at a point, as a part of the way to the next; more would tie a loop where points are close together. */
const ONWARD = 0.45;

/** The two control points of each piece of a smooth curve through the points, much as Excalidraw draws it; a closed one is smooth at its first point too. */
function pieces(points: readonly Point[], isClosed: boolean): { from: Point; first: Point; second: Point; to: Point }[] {
  const count = points.length;
  const at = (i: number) => (isClosed ? points[(i + count) % count]! : points[Math.max(0, Math.min(count - 1, i))]!);
  return Array.from({ length: isClosed ? count : count - 1 }, (_, i) => {
    const [before, from, to, after] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const most = ONWARD * Math.hypot(to.x - from.x, to.y - from.y);
    const onward = (start: Point, a: Point, b: Point): Point => {
      const [x, y] = [(b.x - a.x) / 6, (b.y - a.y) / 6];
      const part = Math.min(1, most / (Math.hypot(x, y) || 1));
      return { x: start.x + x * part, y: start.y + y * part };
    };
    return { from, to, first: onward(from, before, to), second: onward(to, after, from) };
  });
}

/** The curve as an SVG path, seen from `origin`. */
export function curvePath(points: readonly Point[], isClosed: boolean, origin: Point = { x: 0, y: 0 }): string {
  const say = ({ x, y }: Point) => `${round(x - origin.x)} ${round(y - origin.y)}`;
  const [start] = points;
  if (start === undefined) return '';
  return `M${say(start)}${pieces(points, isClosed).map(({ first, second, to }) => ` C${say(first)} ${say(second)} ${say(to)}`).join('')}`;
}

/** Places along the curve, close enough to each other to stand for it; those of a closed one end where they start. */
export function trace(points: readonly Point[], isClosed: boolean): Point[] {
  const traced = pieces(points, isClosed).flatMap(({ from, first, second, to }) => Array.from({ length: PIECES }, (_, piece) => {
    const t = piece / PIECES;
    const on = (axis: 'x' | 'y') => (1 - t) ** 3 * from[axis] + 3 * (1 - t) ** 2 * t * first[axis] + 3 * (1 - t) * t ** 2 * second[axis] + t ** 3 * to[axis];
    return { x: on('x'), y: on('y') };
  }));
  const last = isClosed ? points[0] : points.at(-1);
  return last === undefined ? [] : [...traced, last];
}

/** The place on the curve halfway between each point and the next, where another point can be added. */
export function halfway(points: readonly Point[], isClosed: boolean): Point[] {
  const traced = trace(points, isClosed);
  return Array.from({ length: isClosed ? points.length : points.length - 1 }, (_, i) => traced[i * PIECES + PIECES / 2]!);
}

export function boundsOf(places: readonly Point[]): Rectangle {
  const [across, down] = [places.map(({ x }) => x), places.map(({ y }) => y)];
  const [x, y] = [Math.min(...across), Math.min(...down)];
  return { x, y, width: Math.max(...across) - x, height: Math.max(...down) - y };
}

/** Whether a line from the place to the right leaves the outline more often than it enters it. */
export function isInside({ x, y }: Point, outline: readonly Point[]): boolean {
  let is = false;
  for (let i = 1; i < outline.length; i++) {
    const [a, b] = [outline[i - 1]!, outline[i]!];
    if (a.y > y !== b.y > y && x < a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y)) is = !is;
  }
  return is;
}

export const middleOf = ({ x, y, width, height }: Rectangle): Point => ({ x: x + width / 2, y: y + height / 2 });
export const cornersOf = ({ x, y, width, height }: Rectangle): Point[] =>
  [{ x, y }, { x: x + width, y }, { x: x + width, y: y + height }, { x, y: y + height }];

/** Whether the outline passes through the rectangle or lies within it. */
export function touches(outline: readonly Point[], { x, y, width, height }: Rectangle): boolean {
  return outline.some((b, i) => {
    const a = outline[i - 1] ?? b;
    // Cuts the piece at each side of the rectangle; what is left lies in it.
    let [from, to] = [0, 1];
    for (const [start, by, low, high] of [[a.x, b.x - a.x, x, x + width], [a.y, b.y - a.y, y, y + height]] as const) {
      if (by === 0) {
        if (start <= low || start >= high) return false;
        continue;
      }
      const [one, other] = [(low - start) / by, (high - start) / by];
      [from, to] = [Math.max(from, Math.min(one, other)), Math.min(to, Math.max(one, other))];
    }
    return from < to;
  });
}

export const overlap = (a: Rectangle, b: Rectangle, apart = 0): boolean =>
  a.x < b.x + b.width + apart && b.x < a.x + a.width + apart && a.y < b.y + b.height + apart && b.y < a.y + a.height + apart;

/** Of a letter of a name, on average, and of its line. */
const LETTER = 10;
export const NAME_HEIGHT = 28;
const LEAST = 60;
const PADDING = 12;
/** Between the places that are tried for a name, of which there are at most so many beside each other, and from a name to what is around it. */
const STEP = 8;
const MOST = 60;
const CLEAR = 6;

/** Whether the middle of a name can be at a place: in the area, and where no box covers it. */
export function canHoldName(at: Point, outline: readonly Point[], boxes: readonly Rectangle[]): boolean {
  return isInside(at, outline) && !boxes.some((box) => overlap(box, { ...at, width: 0, height: 0 }));
}

/**
 * Where the name of an area stands: with its middle at the place that was chosen, if it can, or else near the upper edge of the area, clear of the boxes and, if it can be, of the other areas.
 * Without room inside it stands above the area.
 */
export function placeOfName(name: string, outline: readonly Point[], boxes: readonly Rectangle[], others: readonly (readonly Point[])[], chosen?: Point): Rectangle {
  const bounds = boundsOf(outline);
  const size = { width: Math.max(LEAST, name.length * LETTER + PADDING), height: NAME_HEIGHT };
  if (chosen !== undefined && canHoldName(chosen, outline, boxes)) return { x: chosen.x - size.width / 2, y: chosen.y - size.height / 2, ...size };
  const center = bounds.x + (bounds.width - size.width) / 2;
  const [across, down] = [Math.max(STEP, bounds.width / MOST), Math.max(STEP, bounds.height / MOST)];
  const near = boxes.filter((box) => overlap(box, bounds));
  const rooms: { room: Rectangle; cost: number }[] = [];
  for (let y = bounds.y + CLEAR; y + size.height <= bounds.y + bounds.height; y += down) {
    for (let aside = (center - bounds.x) % across; aside <= bounds.width - size.width; aside += across) {
      const x = bounds.x + aside;
      rooms.push({ room: { x, y, ...size }, cost: y - bounds.y + Math.abs(x - center) / 6 });
    }
  }
  rooms.sort((a, b) => a.cost - b.cost);
  const isFree = ({ room }: { room: Rectangle }) => {
    if (near.some((box) => overlap(room, box, CLEAR))) return false;
    const wide = { x: room.x - CLEAR, y: room.y - CLEAR, width: room.width + 2 * CLEAR, height: room.height + 2 * CLEAR };
    return isInside(middleOf(room), outline) && !touches(outline, wide);
  };
  const isOwn = ({ room }: { room: Rectangle }) => !others.some((other) => isInside(middleOf(room), other) || touches(other, room));
  const found = rooms.find((one) => isOwn(one) && isFree(one)) ?? rooms.find(isFree);
  return found?.room ?? { x: center, y: bounds.y - size.height - CLEAR, ...size };
}

const round = (value: number) => Math.round(value * 100) / 100;
