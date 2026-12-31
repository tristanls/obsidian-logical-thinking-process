/*! roughjs, Copyright (c) 2019 Preet Shihn, is licensed under the MIT license. */
import rough from 'roughjs';
import type { Fill, Look, StrokeWidth, TreeKind } from '@ltp/engine';
import { drift } from './drift.ts';
import type { Point } from './drawing.ts';

const pen = rough.generator();
/** How unsteady the hand is, by the measure of Excalidraw: 0 draws exact lines, and from 1 on many outlines look as if drawn twice. */
export const ROUGHNESS = 0.75;

/**
 * The strokes with which a hand would draw an SVG path, as another SVG path; the same ones every time for the same `of`,
 * so that nothing trembles when it is drawn again. Corners and ends stay where they are.
 * A line that is `isBroken` into dashes is drawn once instead of twice, because the second stroke would fill the gaps.
 */
export function scrawl(path: string, of: string, isBroken = false): string {
  // Without a seed, or with 0, every drawing would come out differently.
  const seed = 1 + Math.floor((drift('hand', of) + 1) * 2 ** 29);
  const drawn = pen.path(path, { seed, roughness: ROUGHNESS, preserveVertices: true, disableMultiStroke: isBroken });
  return pen.toPaths(drawn).map(({ d }) => d).join(' ');
}

export const WIDTHS: Record<StrokeWidth, number> = { thin: 1, medium: 2, bold: 4 };

/** The measures of the line of a curve and of the strokes that fill it, as Excalidraw has them. */
export function strokesOf({ width, style }: Pick<Look, 'width' | 'style'>): { line: number; dashes?: string; filling: number } {
  const line = WIDTHS[width];
  const filling = line / 2;
  if (style === 'solid') return { line, filling };
  // A broken line is drawn once instead of twice, so it is made a little wider.
  return { line: line + 0.5, dashes: style === 'dashed' ? `8 ${8 + line}` : `1.5 ${6 + line}`, filling };
}

/** The strokes that fill a closed path, as Excalidraw draws them. */
export function hatch(path: string, of: string, fill: Exclude<Fill, 'solid'> = 'hachure', width: StrokeWidth = 'medium'): string {
  const seed = 1 + Math.floor((drift('hand', of) + 1) * 2 ** 29);
  const { sets } = pen.path(path, { seed, roughness: ROUGHNESS, fill: 'any', fillStyle: fill, hachureGap: WIDTHS[width] * 4 });
  return sets.filter(({ type }) => type === 'fillSketch').map((strokes) => pen.opsToPath(strokes, 1)).join(' ');
}

/** Half of the usual border, whose middle the outlines follow. */
const RIM = 1;

/** The radius of the corners of an entity's box: those of a Goal Tree and of a Prerequisite Tree are sharp. */
export function radiusOf(kind: TreeKind, usual = 8): number {
  return kind === 'goal' || kind === 'prt' ? 0 : usual;
}

/** A rectangle, whose corners are round unless the radius is 0. */
export function boxPath(width: number, height: number, radius = 8): string {
  const [right, bottom] = [width - RIM, height - RIM];
  const [left, top] = [RIM, RIM];
  // A curve without a length would be drawn as a scribble.
  if (radius === 0) return `M${left} ${top} L${right} ${top} L${right} ${bottom} L${left} ${bottom} L${left} ${top}`;
  const [x1, x2, y1, y2] = [left + radius, right - radius, top + radius, bottom - radius];
  return `M${x1} ${top} L${x2} ${top} Q${right} ${top} ${right} ${y1} L${right} ${y2} Q${right} ${bottom} ${x2} ${bottom} L${x1} ${bottom} Q${left} ${bottom} ${left} ${y2} L${left} ${y1} Q${left} ${top} ${x1} ${top}`;
}

/** A stop sign. */
export function signPath(side: number): string {
  const [near, far] = [RIM, side - RIM];
  const cut = (far - near) * (1 - Math.SQRT1_2);
  const [low, high] = [near + cut, far - cut];
  return `M${low} ${near} L${high} ${near} L${far} ${low} L${far} ${high} L${high} ${far} L${low} ${far} L${near} ${high} L${near} ${low} L${low} ${near}`;
}

export function ovalPath(width: number, height: number): string {
  const [x, y] = [width / 2, height / 2];
  const arc = `A${x - RIM} ${y - RIM} 0 0 1`;
  return `M${RIM} ${y} ${arc} ${x} ${RIM} ${arc} ${width - RIM} ${y} ${arc} ${x} ${height - RIM} ${arc} ${RIM} ${y}`;
}

/** A double line above and one below. */
export function barsPath(width: number, height: number): string {
  return [0, 4, height - 4, height].map((y) => `M0 ${y} L${width} ${y}`).join(' ');
}

/** A closed arrowhead at the end of a path that consists of lines and curves, pointing along the piece that leads there. */
export function headPath(path: string, size: number): string {
  const last = Math.max(path.lastIndexOf('L'), path.lastIndexOf('C'));
  // A curve starts where the piece before it ends.
  const places = [...pointsIn(path.slice(0, last)).slice(-1), ...pointsIn(path.slice(last))];
  const tip = places.at(-1)!;
  // The head is as long as a part of the curve, so it follows that part and not the very end.
  let from = places[0]!;
  for (let t = 0.98; t > 0; t -= 0.02) {
    const at = along(places, t);
    if (Math.hypot(at.x - tip.x, at.y - tip.y) < size) continue;
    from = at;
    break;
  }
  const angle = Math.atan2(from.y - tip.y, from.x - tip.x);
  const [one, other] = [-0.6, 0.6].map((aside) => `${tip.x + size * (Math.cos(angle) - aside * Math.sin(angle))} ${tip.y + size * (Math.sin(angle) + aside * Math.cos(angle))}`);
  return `M${one} L${tip.x} ${tip.y} L${other} Z`;
}

/** The same line or single curve, drawn from its end to its start. */
export function reversed(path: string): string {
  const [end, ...rest] = pointsIn(path).reverse().map(({ x, y }) => `${x},${y}`);
  return `M${end} ${rest.length === 1 ? 'L' : 'C'}${rest.join(' ')}`;
}

function pointsIn(path: string): Point[] {
  const numbers = (path.match(/-?\d+(?:\.\d+)?(?:e-?\d+)?/g) ?? []).map(Number);
  return numbers.flatMap((x, i) => (i % 2 === 0 ? [{ x, y: numbers[i + 1]! }] : []));
}

/** A place on a line or a Bézier curve, from 0 at its start to 1 at its end. */
function along(places: readonly Point[], t: number): Point {
  if (places.length === 1) return places[0]!;
  return along(places.slice(1).map((to, i) => ({ x: places[i]!.x + (to.x - places[i]!.x) * t, y: places[i]!.y + (to.y - places[i]!.y) * t })), t);
}
