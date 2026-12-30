import type { Id } from '@ltp/engine';
import { BOX_WIDTH, HEIGHT, heightOf, widthOf } from './drawing.ts';
import type { Drawing, Point, Shape } from './drawing.ts';
import type { Direction } from './keys.ts';
import type { Part } from './parts.ts';

export type Box = Extract<Shape, { kind: 'entity' | 'note' }>;
type Heights = ReadonlyMap<string, number>;

/** In a drawing that leads from right to left, an effect lies to the left, and what one effect requires stands above each other. */
const TURNED: Record<Direction, Direction> = { left: 'up', right: 'down', up: 'left', down: 'right' };

/** On which side of an entity its effects and causes lie. */
export const towards = ({ isSideways }: Drawing): { effect: Direction; cause: Direction } =>
  (isSideways ? { effect: 'left', cause: 'right' } : { effect: 'up', cause: 'down' });

/** Between an effect and a new cause, with room for the marks of a group and of another inside it. */
export const BENEATH = 160;
export const BESIDE = 60;
const BETWEEN_NOTES = 20;

export const isBox = (shape: Shape): shape is Box => shape.kind === 'entity' || shape.kind === 'note';

/** The boxes that the lines from a shape lead to, or those from which lines come to it, past any marks between them; the latter from left to right. An arrow that leads back in a loop is left out. */
export function along({ shapes, lines }: Drawing, from: string, way: 'up' | 'down'): Box[] {
  const byId = new Map(shapes.map((shape) => [shape.id, shape]));
  const next = (id: string): string[] =>
    lines
      .filter(({ kind, from, to, back }) => back === undefined && kind !== 'conflict' && kind !== 'breaks' && (way === 'up' ? from : to) === id)
      .map(({ from, to }) => (way === 'up' ? to : from));
  const reached = (id: string): Box[] =>
    next(id).flatMap((other) => {
      const shape = byId.get(other);
      return shape === undefined ? [] : isBox(shape) ? [shape] : reached(other);
    });
  return [...new Set(reached(from))];
}

function nearest(boxes: readonly Box[], to: Point, axis: 'x' | 'y' = 'x'): Box | undefined {
  return boxes.reduce<Box | undefined>((best, box) => (best === undefined || Math.abs(box[axis] - to[axis]) < Math.abs(best[axis] - to[axis]) ? box : best), undefined);
}

/** The nearest effect that an arrow leads to, or else the obstacle that overlaps the box. */
function effectOf({ shapes, lines, isSideways }: Drawing, shape: Shape): Box | undefined {
  const axis = isSideways ? 'y' : 'x';
  return nearest(along({ shapes, lines: lines.filter(({ kind }) => kind !== 'joint') }, shape.id, 'up'), shape, axis) ?? nearest(along({ shapes, lines }, shape.id, 'up'), shape, axis);
}

/** The appearance reached from a shape along the arrows: its nearest effect or cause, or the next cause of the same effect; in a cloud also the other side of a conflict. */
export function neighbor(drawing: Drawing, from: string, direction: Direction): string | undefined {
  const start = drawing.shapes.find(({ id }) => id === from);
  if (start === undefined) return undefined;
  const axis = drawing.isSideways ? 'y' : 'x';
  const way = drawing.isSideways ? TURNED[direction] : direction;
  if (way === 'up' || way === 'down') return nearest(along(drawing, from, way), start, axis)?.id;
  const step = way === 'left' ? -1 : 1;
  const effect = effectOf(drawing, start);
  const row = effect === undefined ? [] : along(drawing, effect.id, 'down').sort((a, b) => a[axis] - b[axis]);
  const beside = effect && row[row.findIndex(({ id }) => id === from) + step]?.id;
  if (beside !== undefined || !drawing.isSideways) return beside;
  const opposed = drawing.lines.filter(({ kind, from: one, to }) => kind === 'conflict' && (one === from || to === from)).map(({ from: one, to }) => (one === from ? to : one));
  return nearest(drawing.shapes.filter(isBox).filter(({ id, y }) => opposed.includes(id) && (y - start.y) * step > 0), start, axis)?.id;
}

/** Where a new entity goes that is connected to a selected part, and what it is connected to. */
export interface Connected {
  at: Point;
  /** The entity that causes the new one. */
  cause?: Id;
  /** The effect or group that the new one causes. */
  causeOf?: Id;
}

export function connected(drawing: Drawing, heights: Heights, part: Part, direction: Direction): Connected | { refused: string } {
  const shape = drawing.shapes.find(({ id }) => id === ('shape' in part ? part.shape : part.id));
  const isGroup = part.kind === 'mark' && direction === 'down';
  if (shape === undefined || !(part.kind === 'entity' || isGroup)) return { refused: 'Select an entity.' };
  const height = heightOf(shape, heights);
  const x = shape.x + (widthOf(shape) - BOX_WIDTH) / 2;
  if (drawing.isSideways) {
    const beside = (at: Point) => freePlace(drawing, heights, at, direction === 'up' ? 'up' : 'down');
    if (direction === 'left') return { at: beside({ x: shape.x - BENEATH - BOX_WIDTH, y: shape.y }), cause: part.id };
    if (direction === 'right') return { at: beside({ x: shape.x + widthOf(shape) + BENEATH, y: shape.y }), causeOf: part.id };
    const effect = effectOf(drawing, shape);
    if (effect === undefined) return { refused: 'Nothing here requires this entity, so nothing can stand beside it.' };
    return { at: beside({ x, y: direction === 'up' ? shape.y - BENEATH - HEIGHT : shape.y + height + BENEATH }), causeOf: effect.of };
  }
  const free = (at: Point) => freePlace(drawing, heights, at, direction === 'left' ? 'left' : 'right');
  switch (direction) {
    case 'up':
      return { at: free({ x, y: shape.y - BENEATH - HEIGHT }), cause: part.id };
    case 'down':
      return isGroup
        ? { at: free({ x: shape.x - BOX_WIDTH / 2, y: shape.y + BENEATH }), causeOf: part.id }
        : { at: free({ x, y: shape.y + height + BENEATH }), causeOf: part.id };
    default: {
      const effect = effectOf(drawing, shape);
      if (effect === undefined) return { refused: 'This entity has no effect that another could cause.' };
      const beside = direction === 'left' ? shape.x - BOX_WIDTH - BESIDE : shape.x + widthOf(shape) + BESIDE;
      return { at: free({ x: beside, y: shape.y }), causeOf: effect.of };
    }
  }
}

/** The first place from `at` in the given direction where a new box covers no other. */
export function freePlace({ shapes }: Drawing, heights: Heights, at: Point, direction: Direction): Point {
  const boxes = shapes.filter(isBox);
  let { x, y } = at;
  for (;;) {
    const covered = boxes.find(
      (box) => box.x < x + BOX_WIDTH && x < box.x + widthOf(box) && y < box.y + heightOf(box, heights) && box.y < y + HEIGHT,
    );
    if (covered === undefined) return { x, y };
    if (direction === 'left') x = covered.x - BOX_WIDTH - BESIDE;
    else if (direction === 'right') x = covered.x + widthOf(covered) + BESIDE;
    else if (direction === 'up') y = covered.y - HEIGHT - BESIDE;
    else y = covered.y + heightOf(covered, heights) + BESIDE;
  }
}

/** The first place from `at` downward where a new note covers no other; it may cover an entity, because it is wanted near one. */
export function clearOfNotes({ shapes }: Drawing, sizes: ReadonlyMap<string, { width?: number; height?: number }>, at: Point): Point {
  const notes = shapes
    .filter(({ kind }) => kind === 'note')
    .map(({ id, x, y }) => ({ x, y, width: sizes.get(id)?.width ?? BOX_WIDTH, height: sizes.get(id)?.height ?? HEIGHT }));
  let { y } = at;
  for (;;) {
    const covered = notes.find((note) => at.x < note.x + note.width && note.x < at.x + BOX_WIDTH && y < note.y + note.height && note.y < y + HEIGHT);
    if (covered === undefined) return { x: at.x, y };
    y = covered.y + covered.height + BETWEEN_NOTES;
  }
}
