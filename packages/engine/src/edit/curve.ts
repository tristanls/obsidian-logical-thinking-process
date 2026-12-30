import { FILLS, isColor, STROKE_STYLES, STROKE_WIDTHS, USUAL_LOOK } from '../model.ts';
import type { Area, Color, Curve, CurvePoint, Fill, Id, Look } from '../model.ts';
import { whole } from './coordinate.ts';
import { refuse } from './draft.ts';
import type { Draft } from './draft.ts';
import { oneLine } from './text.ts';

/** Draws a closed curve around a part of the canvas, in front of the other curves; the name can be empty. */
export function drawArea(draft: Draft, args: { id: Id; name: string; color: Color; fill?: Fill; nameAt?: CurvePoint; points: CurvePoint[] } & Partial<Look>): void {
  const { fill = 'hachure', nameAt } = args;
  draft.tree.curves.push({ kind: 'area', id: draft.claim(args.id), name: nameOf(args.name), color: known(args.color), fill: possible(fill), ...(nameAt !== undefined && { nameAt: placeOf(nameAt) }), ...lookOf(args), points: pointsOf('area', args.points) });
}

/** Draws an open curve, such as the border between two systems. */
export function drawBoundary(draft: Draft, args: { id: Id; points: CurvePoint[] } & Partial<Look>): void {
  draft.tree.curves.push({ kind: 'boundary', id: draft.claim(args.id), ...lookOf(args), points: pointsOf('boundary', args.points) });
}

export function setAreaName(draft: Draft, args: { area: Id; name: string }): void {
  areaOf(draft, args.area).name = nameOf(args.name);
}

/** Puts the middle of the name at a place, or lets the name find one again. */
export function placeAreaName(draft: Draft, args: { area: Id; at: CurvePoint | null }): void {
  const area = areaOf(draft, args.area);
  if (args.at === null) delete area.nameAt;
  else area.nameAt = placeOf(args.at);
}

/** Gives areas a color; those that are gone are left out. */
export function setAreaColors(draft: Draft, args: { areas: Id[]; color: Color }): void {
  for (const area of presentOf(draft, args.areas)) area.color = known(args.color);
}

/** Like `setAreaColors` for the way in which the color is spread. */
export function setAreaFills(draft: Draft, args: { areas: Id[]; fill: Fill }): void {
  for (const area of presentOf(draft, args.areas)) area.fill = possible(args.fill);
}

/** Changes how the lines of curves are drawn, in whatever is given; curves that are gone are left out. */
export function setLooks(draft: Draft, args: { curves: Id[] } & Partial<Look>): void {
  const present = args.curves.filter((curve) => draft.tree.curves.some(({ id }) => id === curve));
  if (present.length === 0) refuse('gone');
  for (const id of present) {
    const curve = draft.curve(id);
    Object.assign(curve, lookOf(args, curve));
  }
}

/** Moves, bends or extends a curve by giving it other points. */
export function setPoints(draft: Draft, args: { curve: Id; points: CurvePoint[] }): void {
  const curve = draft.curve(args.curve);
  curve.points = pointsOf(curve.kind, args.points);
}

/** Removes a curve; whatever stands in an area stays. */
export function removeCurve(draft: Draft, args: { curve: Id }): void {
  const { curves } = draft.tree;
  curves.splice(curves.indexOf(draft.curve(args.curve)), 1);
}

const placeOf = ({ x, y }: CurvePoint): CurvePoint => ({ x: whole(x), y: whole(y) });

function presentOf(draft: Draft, areas: readonly Id[]): Area[] {
  const present = areas.filter((area) => draft.tree.curves.some(({ id }) => id === area));
  return present.length === 0 ? refuse('gone') : present.map((area) => areaOf(draft, area));
}

function areaOf(draft: Draft, id: Id): Area {
  const curve = draft.curve(id);
  return curve.kind === 'area' ? curve : refuse('not allowed');
}

/** Two percent signs would end the comment in which the file hides the layout. */
function nameOf(name: string): string {
  return oneLine(name.replace(/%{2,}/g, '%'));
}

function known(color: Color): Color {
  return isColor(color) ? color : refuse('not allowed');
}

function possible(fill: Fill): Fill {
  return FILLS.includes(fill) ? fill : refuse('not allowed');
}

function lookOf({ stroke, width, style, opacity }: Partial<Look>, before: Look = USUAL_LOOK): Look {
  const look = { stroke: known(stroke ?? before.stroke), width: width ?? before.width, style: style ?? before.style, opacity: opacity ?? before.opacity };
  const isPossible = STROKE_WIDTHS.includes(look.width) && STROKE_STYLES.includes(look.style) && Number.isInteger(look.opacity) && look.opacity >= 0 && look.opacity <= 100;
  return isPossible ? look : refuse('not allowed');
}

/** The points as the file holds them, without any that lies on the one before it. */
function pointsOf(kind: Curve['kind'], points: readonly CurvePoint[]): CurvePoint[] {
  const all = points.map(placeOf);
  const isSame = (a: CurvePoint | undefined, b: CurvePoint) => a?.x === b.x && a.y === b.y;
  const apart = all.filter((point, i) => !isSame(all[i - 1], point));
  if (kind === 'area') while (apart.length > 1 && isSame(apart[0], apart.at(-1)!)) apart.pop();
  return apart.length < (kind === 'area' ? 3 : 2) ? refuse('not allowed') : apart;
}
