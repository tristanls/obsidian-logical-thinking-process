import type { Point } from './drawing.ts';

/** How far from the middle of its box an arrow starts at most, as a part of the width of the box. */
const LEAN = 0.25;

/** How far from the middle of its box an arrow to `end` starts, if it is the only one: the more it leads sideways, the farther. */
export function leaning(middle: Point, end: Point, width: number): number {
  const length = Math.hypot(end.x - middle.x, end.y - middle.y);
  return length === 0 ? 0 : LEAN * width * ((end.x - middle.x) / length);
}

/** Places in the same order between two bounds, each as close as possible to where it is wanted, and `gap` apart, or less if there is no room for that. */
export function spread(wanted: readonly number[], gap: number, from: number, to: number): number[] {
  const apart = Math.min(gap, (to - from) / Math.max(1, wanted.length - 1));
  // Without the gaps, places that are too close would have to change their order, so they share their mean.
  const shared: { sum: number; count: number }[] = [];
  const order = wanted.map((_, i) => i).sort((a, b) => wanted[a]! - wanted[b]! || a - b);
  order.forEach((index, i) => {
    let last = { sum: wanted[index]! - i * apart, count: 1 };
    for (let before = shared.at(-1); before !== undefined && before.sum / before.count > last.sum / last.count; before = shared.at(-1)) {
      last = { sum: before.sum + last.sum, count: before.count + last.count };
      shared.pop();
    }
    shared.push(last);
  });
  const highest = Math.max(from, to - (wanted.length - 1) * apart);
  const means = shared.flatMap(({ sum, count }) => Array.from({ length: count }, () => Math.min(highest, Math.max(from, sum / count))));
  const places = new Array<number>(wanted.length);
  order.forEach((index, i) => (places[index] = means[i]! + i * apart));
  return places;
}

/** Places around a middle, all equally far apart. */
export function around(middle: number, count: number, apart: number): number[] {
  return Array.from({ length: count }, (_, i) => middle + (i - (count - 1) / 2) * apart);
}
