import type { Entity, Id, Tree } from '@ltp/engine';
import { heightOf, widthOf } from './drawing.ts';
import type { Heights, Placed, Point, Shape, Side } from './drawing.ts';

/**
 * The boxes that an obstacle overlaps, by their IDs; it has no arrows, because this says what it belongs to.
 * There are three planes: what is overcome lies behind what overcomes it, and what still blocks lies in front of what it blocks.
 */
export interface Seat {
  plane: 'back' | 'front';
  on: string[];
  /** How far it reaches away from the upper or lower edge of a box, as long as it does not grow to reach two. */
  reach: number;
  /** It is drawn once more than the tree says, because what it belongs to lies apart. */
  isCopy?: true;
}

/** How far an obstacle reaches beyond the side of a box, so that arrows still find room at the rest of the edge. */
const BEYOND = 70;
/** What an arrow needs of an edge. */
const FREE = 100;
/** How deep the overlap is; the text of an obstacle leaves the one free, and the padding of a blocked box the other. */
const DEEP = { back: 46, front: 30 };
const SHALLOW = 12;
/** How much an obstacle may grow to reach two boxes. */
const GROWTH = 80;
/** Between obstacles that lie on top of each other. */
const SHIFT = 28;
/** From the middle of an octagon to its slanted sides, sideways and up together, as a part of its width. */
const SLANT = Math.SQRT1_2;

const TEXT = { line: 17.5, letter: 8.3 };
const SMALLEST = 200;

export const isObstacle = (tree: Tree, entity: Entity | undefined) => tree.kind === 'prt' && entity?.role === 'OBSTACLE';

/** The width and height of a stop sign that has room for what an obstacle says, clear of the corners that another box covers. */
export function sideOf({ text, state, draft, owner, due, reservations, sameAs, mirrors }: Entity): number {
  const small = Number(state !== undefined) + Number(draft) + Number(owner !== undefined) + Number(due !== undefined) + sameAs.length + mirrors.length;
  for (let side = SMALLEST; ; side += 20) {
    const letters = Math.floor((0.8 * side) / TEXT.letter);
    const lines = [text, ...reservations.map((one) => `reservation: ${one}`)].reduce((sum, one) => sum + linesOf(one, letters), 1 + small);
    if (lines * TEXT.line <= Math.min(side - 2 * DEEP.back - 8, 0.614 * side)) return side;
  }
}

/** Over how many lines a text goes, given how many letters fit on one. */
export function linesOf(text: string, letters: number): number {
  let [lines, used] = [1, 0];
  for (const { length } of text.split(/\s+/)) {
    if (used > 0 && used + 1 + length > letters) [lines, used] = [lines + 1, 0];
    // A word that is longer than a line is broken.
    lines += Math.ceil(length / letters) - (length > 0 ? 1 : 0);
    used += Math.min(length, letters) + (used > 0 ? 1 : 0);
  }
  return lines;
}

type Box = Point & { width: number; height: number };

/** Whether a stop sign and a box overlap, given that its corners are cut off. */
export function overlaps(sign: Point & { side: number }, box: Box): boolean {
  const off = (middle: number, from: number, length: number) => Math.max(0, from - middle, middle - from - length);
  const across = off(sign.x + sign.side / 2, box.x, box.width);
  const along = off(sign.y + sign.side / 2, box.y, box.height);
  return across < sign.side / 2 && along < sign.side / 2 && across + along < SLANT * sign.side;
}

/** Where an obstacle can lie at one box: at its corners, and in front of it also at its sides. */
function around({ x, y, width, height }: Box, side: number, plane: Seat['plane']): Point[] {
  const beyond = Math.max(BEYOND, side - width + FREE);
  const [left, right] = [x - beyond, x + width + beyond - side];
  const [above, beneath] = [y - side + DEEP[plane], y + height - DEEP[plane]];
  const middle = y + (height - side) / 2;
  return [
    { x: left, y: above }, { x: right, y: above }, { x: left, y: beneath }, { x: right, y: beneath },
    // From behind a side, its text would be covered.
    ...(plane === 'back' ? [] : [{ x: x - side + DEEP.front, y: middle }, { x: x + width - DEEP.front, y: middle }]),
  ];
}

/** Where an obstacle can lie behind two boxes at once: above them if they stand side by side, for which it may grow, or between one and another beneath it. */
function between(one: Box, other: Box, side: number): (Point & { side?: number })[] {
  const space = other.x - one.x - one.width;
  // Its slanted sides must reach far enough behind both boxes to be seen there.
  const wide = Math.max(side, Math.ceil((space - 2 * DEEP.back + 20) / (2 * SLANT - 1)));
  const sideways = space >= 0 && wide <= side + GROWTH ? [{ x: (one.x + one.width + other.x - wide) / 2, y: Math.min(one.y, other.y) - wide + DEEP.back, side: wide }] : [];
  const apart = other.y - one.y - one.height;
  const deep = (side - apart) / 2;
  if (deep < SHALLOW || deep > DEEP.back) return sideways;
  const y = one.y + one.height - deep;
  const mean = (one.x + other.x + (one.width + other.width) / 2 - side) / 2;
  // Straight between them, it would lie on the arrow from one to the other.
  const isInLine = Math.abs(one.x - other.x) < FREE;
  return [...sideways, ...(isInLine ? [Math.max(one.x, other.x) - BEYOND, Math.min(one.x + one.width, other.x + other.width) + BEYOND - side] : [mean]).map((x) => ({ x, y }))];
}

/**
 * Puts each obstacle at what overcomes it or, as long as nothing does, at what it blocks: at the free corner nearest to its own place.
 * What stands together is overlapped at once, and for what lies apart, the obstacle is drawn again.
 */
export function seated(tree: Tree, boxes: readonly Placed[], heights: Heights): Placed[] {
  if (tree.kind !== 'prt') return [...boxes];
  const entities = new Map(tree.entities.map((entity) => [entity.id, entity]));
  const isSign = ({ of }: Placed) => isObstacle(tree, entities.get(of));
  const others = boxes.filter((box) => box.kind === 'entity' && !isSign(box)).map((box) => ({ ...box, width: widthOf(box), height: heightOf(box, heights) }));
  const blocked = new Map<Id, Id[]>();
  for (const { id, causes } of tree.entities) {
    for (const cause of causes) if (cause.kind === 'entity') blocked.set(cause.entity, [...(blocked.get(cause.entity) ?? []), id]);
  }
  const taken: Box[] = [];

  const seat = (sign: Placed, plane: Seat['plane'], hosts: typeof others): Placed => {
    const own = widthOf(sign);
    const places: (Point & { side?: number })[] = [
      ...hosts.flatMap((host) => around(host, own, plane)),
      ...(plane === 'back' ? hosts.flatMap((one) => hosts.flatMap((other) => (one === other ? [] : between(one, other, own)))) : []),
    ];
    let best: { at: Placed; value: number[] } | undefined;
    // Where all corners are taken, obstacles lie on top of each other, but none of them quite.
    for (let shift = 0; best === undefined; shift += SHIFT) {
      for (const { x: left, y, side = own } of places) {
        const x = left + shift;
        const area = { x, y, side, width: side, height: side };
        if (taken.some((other) => (shift === 0 ? overlaps(area, other) : Math.hypot(other.x - x, other.y - y) < SHIFT))) continue;
        const under = others.filter((other) => overlaps(area, other));
        const on = under.filter((other) => hosts.includes(other)).map(({ id }) => id);
        if (on.length === 0 && shift < BEYOND) continue;
        // Overlapping anything else would say something that is not so.
        const value = [-on.length, under.length - on.length, Math.hypot(x - sign.x, y - sign.y)];
        if (best === undefined || isLess(value, best.value)) best = { at: { ...sign, side, x, y, seat: { plane, on: on.length > 0 ? on : [hosts[0]!.id], reach: own - DEEP[plane] } }, value };
      }
    }
    taken.push({ ...best.at, width: widthOf(best.at), height: widthOf(best.at) });
    return best.at;
  };

  const done = new Map<Id, Placed[]>();
  return boxes.flatMap((box): Placed[] => {
    if (!isSign(box)) return [box];
    const before = done.get(box.of);
    if (before !== undefined) return before.splice(0);
    const boxesOf = (ids: readonly Id[]) => ids.flatMap((id) => {
      const all = others.filter(({ of }) => of === id);
      return all.length === 0 ? [] : [all.reduce((near, one) => (Math.hypot(one.x - box.x, one.y - box.y) < Math.hypot(near.x - box.x, near.y - box.y) ? one : near))];
    });
    const overcoming = boxesOf([...new Set(entities.get(box.of)!.causes.flatMap((cause) => (cause.kind === 'entity' ? [cause.entity] : [])))]);
    const plane = overcoming.length > 0 ? 'back' : 'front';
    const hosts = plane === 'back' ? overcoming : boxesOf(blocked.get(box.of) ?? []);
    if (hosts.length === 0) return [box];
    let left = hosts;
    const signs = boxes.filter(({ of }) => of === box.of).map((sign) => {
      const at = seat(sign, plane, left.length > 0 ? left : hosts);
      left = left.filter(({ id }) => !at.seat!.on.includes(id));
      return at;
    });
    while (left.length > 0) {
      const at = seat(box, plane, left);
      left = left.filter(({ id }) => !at.seat!.on.includes(id));
      signs.push({ ...at, id: `${box.id} at ${at.seat!.on[0]!}`, seat: { ...at.seat!, isCopy: true } });
    }
    done.set(box.of, []);
    return signs;
  });
}

function isLess(a: readonly number[], b: readonly number[]): boolean {
  const i = a.findIndex((value, at) => value !== b[at]);
  return i !== -1 && a[i]! < b[i]!;
}

/** Which edge of a box an obstacle that overlaps it covers a part of. */
export function edgeOf(sign: Placed, box: Placed, heights: Heights): 'top' | 'bottom' | 'left' | 'right' {
  if (sign.y + widthOf(sign) <= box.y + DEEP.back + 1) return 'top';
  if (sign.y >= box.y + heightOf(box, heights) - DEEP.back - 1) return 'bottom';
  return sign.x < box.x ? 'left' : 'right';
}

/** The edges of a box in front of which an obstacle lies, where its text needs more room. */
export function coveredEdges(shapes: readonly Shape[], box: Placed, heights: Heights): Set<Side> {
  return new Set(shapes.flatMap((sign) => ('seat' in sign && sign.seat?.plane === 'front' && sign.seat.on.includes(box.id) ? [edgeOf(sign, box, heights)] : [])));
}

/** Where an obstacle and a box that it overlaps are held together: at the edge that lies in front. */
export function jointOf(sign: Placed, box: Placed, heights: Heights): Point {
  const side = widthOf(sign);
  const isFront = sign.seat!.plane === 'front';
  const edge = edgeOf(sign, box, heights);
  if (edge === 'left' || edge === 'right') return { x: edge === 'left' ? sign.x + side : sign.x, y: sign.y + side / 2 };
  const x = (Math.max(sign.x, box.x) + Math.min(sign.x + side, box.x + widthOf(box))) / 2;
  if (edge === 'top') return { x, y: isFront ? sign.y + side : box.y };
  return { x, y: isFront ? sign.y : box.y + heightOf(box, heights) };
}
