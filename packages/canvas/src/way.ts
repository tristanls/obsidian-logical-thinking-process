import { rounded } from './detour.ts';
import type { Line, Point, Side } from './drawing.ts';
import { headPath, reversed } from './sketch.ts';

const OUTWARDS: Record<Side, Point> = { top: { x: 0, y: -1 }, right: { x: 1, y: 0 }, bottom: { x: 0, y: 1 }, left: { x: -1, y: 0 } };

/** The two points towards which a curve leaves one side of a shape and reaches that of another, as React Flow chooses them. */
export function controlsOf(start: Point, end: Point, from: Side, to: Side): [Point, Point] {
  const onward = (at: Point, other: Point, side: Side): Point => {
    const { x, y } = OUTWARDS[side];
    const ahead = (other.x - at.x) * x + (other.y - at.y) * y;
    const far = ahead >= 0 ? ahead / 2 : 6.25 * Math.sqrt(-ahead);
    return { x: at.x + x * far, y: at.y + y * far };
  };
  return [onward(start, end, from), onward(end, start, to)];
}

const say = ({ x, y }: Point) => `${x},${y}`;

/** The curve of one of the arrows that pass the mark of a group. */
export function pathUp({ start, end }: { start: Point; end: Point }): string {
  return `M${say(start)} C${[...controlsOf(start, end, 'top', 'bottom'), end].map(say).join(' ')}`;
}

/** The path of a line before it is drawn by hand, and the place in its middle where its notes and assumptions stand. */
export function wayOf({ kind, start, end, turn = { from: start.y, to: end.y }, sides, back }: Line): { path: string; middle: Point } {
  const [lower, upper] = [{ x: start.x, y: turn.from }, { x: end.x, y: turn.to }];
  const { start: from, end: to }: { start: Side; end: Side } = sides ?? (kind !== 'conflict' ? { start: 'top', end: 'bottom' } : start.x < end.x ? { start: 'right', end: 'left' } : { start: 'left', end: 'right' });
  const [first, second] = controlsOf(lower, upper, from, to);
  const half = (axis: 'x' | 'y') => lower[axis] * 0.125 + first[axis] * 0.375 + second[axis] * 0.375 + upper[axis] * 0.125;
  const middle = { x: half('x'), y: half('y') };
  if (back !== undefined) return { path: rounded(back.points), middle };
  if (kind === 'breaks') return { path: `M${say(start)} L${say(end)}`, middle };
  // An arrowhead takes its direction from the last piece of the path, which must therefore have a length.
  const before = turn.from === start.y ? '' : `${say(start)} L`;
  const after = turn.to === end.y ? '' : ` L${say(end)}`;
  return { path: `M${before}${say(lower)} C${[first, second, upper].map(say).join(' ')}${after}`, middle };
}

export const sizeOfHead = (isBack: boolean) => (isBack ? 13 : 9);

/** The arrowheads of a line; one that only leads to the mark of a group has none, and a conflict has two. */
export function headsOf({ kind, back }: Pick<Line, 'kind' | 'back'>, path: string): string {
  if (kind === 'member') return '';
  const size = sizeOfHead(back !== undefined);
  return [headPath(path, size), ...(kind === 'conflict' ? [headPath(reversed(path), size)] : [])].join(' ');
}
