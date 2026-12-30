import { boundsOf, cornersOf, isInside, middleOf, trace } from './curve.ts';
import type { Rectangle } from './curve.ts';
import type { Point } from './drawing.ts';

/** From a box to the outline that is drawn anew around it, so that the name of the area fits between them. */
const ROOM = 48;
/** How far its corners are rounded. */
const ROUND = 50;
/** By how much an outline may be widened before a new one is drawn. */
const WIDER = [0, 8, 16, 32, 64];
/** The side of the squares of which an outline is put together where nothing simpler fits, and from a box to it. */
const CELL = 15;

/** Boxes nearer to a point than this carry it along about equally, and an area without any is moved by as much at a time. */
const STRIDE = 30;

export interface Stretched {
  points: Point[];
  /** Where the chosen place of the name has gone along to. */
  nameAt?: Point;
  /** Whether the area holds the same boxes as before. */
  isKept: boolean;
}

/**
 * The points of an area after boxes were moved, so that it holds the same ones as before: those whose middle lies in it.
 * They go along with the boxes, and only where that is not enough is the outline drawn anew around them.
 */
export function stretch(points: readonly Point[], before: ReadonlyMap<string, Rectangle>, after: ReadonlyMap<string, Rectangle>, nameAt?: Point): Stretched {
  const moved = [...after].filter(([id, { x, y }]) => before.get(id)?.x !== x || before.get(id)?.y !== y);
  if (moved.length === 0) return { points: [...points], ...(nameAt && { nameAt }), isKept: true };
  const outline = trace(points, true);
  const [held, left]: [string[], string[]] = [[], []];
  for (const id of after.keys()) (before.has(id) && isInside(middleOf(before.get(id)!), outline) ? held : left).push(id);
  const whole = held.filter((id) => holds(outline, before.get(id)!));
  const apart = left.filter((id) => !before.has(id) || cornersOf(before.get(id)!).every((corner) => !isInside(corner, outline)));
  const at = (ids: readonly string[]) => ids.map((id) => after.get(id)!);

  const isKept = (made: readonly Point[]) => {
    const drawn = trace(made, true);
    return at(held).every((box) => isInside(middleOf(box), drawn)) && at(left).every((box) => !isInside(middleOf(box), drawn));
  };
  /** Also takes in no box partly that was taken in wholly or not at all. */
  const isClean = (made: readonly Point[]) => {
    const drawn = trace(made, true);
    return at(whole).every((box) => holds(drawn, box)) && at(apart).every((box) => cornersOf(box).every((corner) => !isInside(corner, drawn)));
  };
  const isTangled = crossesItself(outline);

  const moves = held.map((id) => ({ from: before.get(id)!, to: after.get(id)! }));
  const along = carried(points, moves);
  const ways = [
    ...(isTangled || !crossesItself(trace(along, true)) ? WIDER.map((by) => () => widened(along, by)) : []),
    ...(held.length === 0 ? [() => aside(points, at(left))] : [() => around(at(held)), () => between(at(held), at(left), 1), () => between(at(held), at(left), 0), () => between(at(held), at(left).map(core), 0)]),
  ].map((way) => {
    let made: Point[] | undefined;
    return () => (made ??= way().map(({ x, y }) => ({ x: Math.round(x), y: Math.round(y) })));
  });
  const found = ways.find((way) => isKept(way()) && isClean(way())) ?? ways.find((way) => isKept(way()));
  return { points: found?.() ?? along, ...(nameAt && { nameAt: carried([nameAt], moves)[0]! }), isKept: found !== undefined };
}

const holds = (outline: readonly Point[], box: Rectangle) => cornersOf(box).every((corner) => isInside(corner, outline));

/** Moves each point as the boxes near it have moved, the nearest most of all. */
function carried(points: readonly Point[], moves: readonly { from: Rectangle; to: Rectangle }[]): Point[] {
  if (moves.length === 0) return [...points];
  return points.map((point) => {
    let [sum, x, y] = [0, 0, 0];
    for (const { from, to } of moves) {
      const [dx, dy] = [Math.max(from.x - point.x, 0, point.x - from.x - from.width), Math.max(from.y - point.y, 0, point.y - from.y - from.height)];
      const weight = 1 / (dx * dx + dy * dy + STRIDE * STRIDE);
      sum += weight;
      x += weight * (to.x - from.x);
      y += weight * (to.y - from.y);
    }
    return { x: point.x + x / sum, y: point.y + y / sum };
  });
}

function widened(points: readonly Point[], by: number): Point[] {
  const { x, y, width, height } = boundsOf(points);
  const middle = middleOf({ x, y, width, height });
  const [across, down] = [1 + (2 * by) / Math.max(1, width), 1 + (2 * by) / Math.max(1, height)];
  return points.map((point) => ({ x: middle.x + (point.x - middle.x) * across, y: middle.y + (point.y - middle.y) * down }));
}

/** The nearest place without a box for an area that holds none. */
function aside(points: readonly Point[], boxes: readonly Rectangle[]): Point[] {
  const outline = trace(points, true);
  const { width, height } = boundsOf(outline);
  for (let far = STRIDE; far < 20 * (width + height + 1000); far += STRIDE) {
    for (const [x, y] of [[0, -far], [far, 0], [0, far], [-far, 0]] as const) {
      const by = ({ x: across, y: down }: Point) => ({ x: across + x, y: down + y });
      const drawn = outline.map(by);
      if (boxes.every((box) => !isInside(middleOf(box), drawn))) return points.map(by);
    }
  }
  return [...points];
}

/** A round outline, tight around all of the boxes. */
function around(boxes: readonly Rectangle[]): Point[] {
  const corners = boxes.flatMap(({ x, y, width, height }) => cornersOf({ x: x - ROOM, y: y - ROOM, width: width + 2 * ROOM, height: height + 2 * ROOM }))
    .sort((a, b) => a.x - b.x || a.y - b.y);
  const half = (places: readonly Point[]) => {
    const kept: Point[] = [];
    for (const place of places) {
      while (kept.length > 1 && turn(kept.at(-2)!, kept.at(-1)!, place) <= 0) kept.pop();
      kept.push(place);
    }
    return kept.slice(0, -1);
  };
  return rounded([...half(corners), ...half([...corners].reverse())]);
}

const turn = (a: Point, b: Point, c: Point) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);

/** Puts a place on either side of each corner instead of the corner itself. */
function rounded(corners: readonly Point[]): Point[] {
  return corners.flatMap((corner, i) => [corners.at(i - 1)!, corners[(i + 1) % corners.length]!].map((other) => {
    const length = Math.hypot(other.x - corner.x, other.y - corner.y);
    const part = Math.min(ROUND, length / 3) / length;
    return { x: corner.x + (other.x - corner.x) * part, y: corner.y + (other.y - corner.y) * part };
  }));
}

/** What of a box must stay outside where there is no way past the whole of it. */
function core(box: Rectangle): Rectangle {
  const { x, y } = middleOf(box);
  return { x: x - 2 * CELL, y: y - CELL, width: 4 * CELL, height: 2 * CELL };
}

/** An outline around the boxes that leads in narrow ways past those that it must not hold, and stays so many cells away from them. */
function between(boxes: readonly Rectangle[], others: readonly Rectangle[], apart: number): Point[] {
  const bounds = boundsOf([...boxes, ...others].flatMap(cornersOf));
  const [left, top] = [bounds.x - 6 * CELL, bounds.y - 6 * CELL];
  const [columns, rows] = [Math.ceil(bounds.width / CELL) + 12, Math.ceil(bounds.height / CELL) + 12];
  const cell = (i: number): Rectangle => ({ x: left + (i % columns) * CELL, y: top + Math.floor(i / columns) * CELL, width: CELL, height: CELL });
  /** The cells that a box covers, and those that are at most so many cells away. */
  const cover = ({ x, y, width, height }: Rectangle, more: number): number[] => {
    const span = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
    const across = span(Math.floor((x - left) / CELL) - more, Math.ceil((x + width - left) / CELL) - 1 + more);
    return span(Math.floor((y - top) / CELL) - more, Math.ceil((y + height - top) / CELL) - 1 + more).flatMap((row) => across.map((column) => row * columns + column));
  };
  const beside = (i: number) => [i - 1, i + 1, i - columns, i + columns];
  const isEdge = (i: number) => i % columns === 0 || i % columns === columns - 1 || i < columns || i >= columns * (rows - 1);

  const isOther = new Set(others.flatMap((box) => cover(box, apart)));
  const cells = new Set(boxes.flatMap((box) => [...cover(box, 0), ...cover(box, 1).filter((i) => !isOther.has(i))]));
  /** All that can be reached from the first box without leaving the outline. */
  const reached = () => {
    const seen = new Set([cover(boxes[0]!, 0)[0]!]);
    for (const i of seen) for (const next of beside(i)) if (cells.has(next)) seen.add(next);
    return seen;
  };
  for (let part = reached(); part.size < cells.size; part = reached()) {
    // The shortest way to any other part, breadth first.
    const from = new Map<number, number>([...part].map((i) => [i, -1]));
    let end: number | undefined;
    for (const i of from.keys()) {
      if (cells.has(i) && !part.has(i)) {
        end = i;
        break;
      }
      if (isEdge(i)) continue;
      for (const next of beside(i)) if (!from.has(next) && (!isOther.has(next) || cells.has(next))) from.set(next, i);
    }
    if (end === undefined) break;
    for (let i = from.get(end)!; i !== -1 && !part.has(i); i = from.get(i)!) {
      cells.add(i);
      // Wide enough to be seen as a part of the area.
      for (const next of [i + 1, i + columns, i + columns + 1]) if (!isOther.has(next) && !isEdge(next)) cells.add(next);
    }
  }
  return rounded(rim(cells, columns).map((i) => {
    const { x, y } = cell(i);
    return { x, y };
  }));
}

/** The corners of the longest way around the cells, each as the cell whose upper left corner it is. */
function rim(cells: ReadonlySet<number>, columns: number): number[] {
  /** The sides that lie at the rim, with the cells on their right. */
  const sides = new Map<number, number[]>();
  const add = (from: number, to: number) => sides.set(from, [...(sides.get(from) ?? []), to]);
  for (const i of cells) {
    if (!cells.has(i - columns)) add(i, i + 1);
    if (!cells.has(i + 1)) add(i + 1, i + 1 + columns);
    if (!cells.has(i + columns)) add(i + 1 + columns, i + columns);
    if (!cells.has(i - 1)) add(i + columns, i);
  }
  let longest: number[] = [];
  for (const start of sides.keys()) {
    const way: number[] = [];
    let step = 0;
    for (let at = start, next = sides.get(at)?.shift(); next !== undefined;) {
      if (next - at !== step) way.push(at);
      step = next - at;
      at = next;
      const onward = sides.get(at) ?? [];
      // Where two cells touch at a corner, the way stays with its own.
      const right = step === 1 ? columns : step === columns ? -1 : step === -1 ? -columns : 1;
      const turned = onward.indexOf(at + right);
      next = onward.splice(turned === -1 ? 0 : turned, 1)[0];
    }
    if (way.length > longest.length) longest = way;
  }
  return longest;
}

function crossesItself(outline: readonly Point[]): boolean {
  return outline.some((a, i) => {
    const b = outline[i + 1];
    if (b === undefined) return false;
    return outline.some((c, j) => {
      const d = outline[j + 1];
      // Pieces beside each other share a place.
      if (d === undefined || j < i + 2 || (i === 0 && j === outline.length - 2)) return false;
      return turn(a, b, c) * turn(a, b, d) < 0 && turn(c, d, a) * turn(c, d, b) < 0;
    });
  });
}
