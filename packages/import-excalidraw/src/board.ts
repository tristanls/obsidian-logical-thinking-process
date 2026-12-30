import { FILLS, isColor, STROKE_STYLES, USUAL_LOOK } from '@ltp/engine';
import type { Color, Fill, Look } from '@ltp/engine';

export interface Point {
  x: number;
  y: number;
}

export interface Area {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A rectangle with the text bound to it, which is empty if there is none. */
export interface Box extends Area {
  kind: 'box';
  id: string;
  text: string;
  link?: string;
  /** Its edge is a dashed line. */
  isDashed?: true;
}

/** Text that is bound to no box. */
export interface Text extends Area {
  kind: 'text';
  id: string;
  text: string;
}

export interface Arrow extends Area {
  kind: 'arrow';
  id: string;
  /** From its tail to its tip, as it is drawn. */
  path: Point[];
  /** The box that its tail is attached to, unless it is attached to none. */
  from?: Box['id'];
  /** The box that its tip is attached to, unless it is attached to none. */
  to?: Box['id'];
  isTwoHeaded: boolean;
}

export interface Mark extends Area {
  kind: 'line' | 'ellipse';
  id: string;
  /** Its outline, as it is drawn. */
  path: Point[];
  /** The places that a line was drawn through, if it is a curve and `path` therefore has more. */
  points?: Point[];
  /** What it is filled with, unless that is nothing or white; only a line has it. */
  fill?: Color;
  /** How that is spread; left out together with it. */
  fillStyle?: Fill;
  /** Only a line has it. */
  look?: Look;
}

export type Shape = Box | Text | Arrow | Mark;

/** What the importer uses of an element in an Excalidraw file. */
interface Element extends Area {
  type: string;
  id: string;
  isDeleted?: boolean;
  text?: string;
  /** The text as it was typed; `text` also has the line breaks that fit it into its box. */
  originalText?: string;
  containerId?: string | null;
  link?: string | null;
  /** In radians, around the middle of the element. */
  angle?: number;
  strokeStyle?: string;
  strokeWidth?: number;
  opacity?: number;
  strokeColor?: string;
  backgroundColor?: string;
  fillStyle?: string;
  /** Set if the element is drawn as a curve through its points. */
  roundness?: object | null;
  startArrowhead?: string | null;
  startBinding?: { elementId: string } | null;
  endBinding?: { elementId: string } | null;
  /** Relative to the element's own place, which is where its first point is. */
  points?: [number, number][];
}

/** The shapes on a board, in the order in which it draws them. */
export function readBoard(json: string): Shape[] {
  const { elements } = JSON.parse(json) as { elements?: Element[] };
  if (!Array.isArray(elements)) throw new Error('The file is not an Excalidraw board.');
  // A click with the pen leaves a dot that cannot be seen.
  const isDot = ({ type, width, height }: Element) => type === 'freedraw' && width < 1 && height < 1;
  const shown = elements.filter((element) => element.isDeleted !== true && !isDot(element));
  const boxes = new Set(shown.filter(({ type }) => type === 'rectangle').map(({ id }) => id));
  const isBound = ({ type, containerId }: Element) => type === 'text' && boxes.has(containerId ?? '');
  const bound = new Map(shown.filter(isBound).map((text) => [text.containerId, textOf(text)]));

  return shown
    .filter((element) => !isBound(element))
    .map((element): Shape => {
      const { type, id, x, y, width, height, link, strokeStyle, startBinding, endBinding } = element;
      const area = { x, y, width, height };
      const path = pathOf(element);
      const from = startBinding?.elementId ?? '';
      const to = endBinding?.elementId ?? '';
      switch (type) {
        case 'rectangle':
          return { kind: 'box', id, ...area, text: bound.get(id) ?? '', ...(link ? { link } : {}), ...(strokeStyle === 'dashed' ? { isDashed: true } : {}) };
        case 'text':
          return { kind: 'text', id, ...area, text: textOf(element) };
        case 'arrow':
          return {
            kind: 'arrow',
            id,
            ...boundsOf(path),
            path,
            ...(boxes.has(from) ? { from } : {}),
            ...(boxes.has(to) ? { to } : {}),
            isTwoHeaded: (element.startArrowhead ?? null) !== null,
          };
        case 'line': {
          const fill = colorOf(element.backgroundColor);
          return { kind: type, id, ...boundsOf(path), path, ...(element.roundness && { points: pathOf({ ...element, roundness: null }, path) }), ...(fill && { fill, fillStyle: FILLS.find((one) => one === element.fillStyle) ?? 'hachure' }), look: lookOf(element) };
        }
        case 'ellipse':
          return { kind: type, id, ...boundsOf(path), path };
        default:
          throw new Error(`The board has an element of type "${type}", which the importer does not know.`);
      }
    });
}

function textOf({ text = '', originalText = text }: Element): string {
  return originalText;
}

/** A line without a style of its own is solid on a board. */
function lookOf({ strokeColor = '', strokeWidth = 2, strokeStyle, opacity = 100 }: Element): Look {
  const stroke = strokeColor.toLowerCase();
  return {
    stroke: isColor(stroke) ? stroke : USUAL_LOOK.stroke,
    width: strokeWidth < 2 ? 'thin' : strokeWidth < 4 ? 'medium' : 'bold',
    style: STROKE_STYLES.find((style) => style === strokeStyle) ?? 'solid',
    opacity: Math.round(Math.max(0, Math.min(100, opacity))),
  };
}

/** The color that an area on a board has; nothing for no color and for white, with which a line hides what is behind it. */
function colorOf(fill = 'transparent'): Color | undefined {
  const color = fill.toLowerCase();
  return isColor(color) && color !== 'transparent' && !color.startsWith('#ffffff') ? color : undefined;
}

/** The smallest area that holds all the points. */
export function boundsOf(points: readonly Point[]): Area {
  const across = points.map(({ x }) => x);
  const down = points.map(({ y }) => y);
  const x = Math.min(...across);
  const y = Math.min(...down);
  return { x, y, width: Math.max(...across) - x, height: Math.max(...down) - y };
}

/** The distance between the nearest edges of two areas, zero if they overlap. */
export function gap(a: Area, b: Area): number {
  return Math.hypot(
    Math.max(0, a.x - (b.x + b.width), b.x - (a.x + a.width)),
    Math.max(0, a.y - (b.y + b.height), b.y - (a.y + a.height)),
  );
}

export function middleOf({ x, y, width, height }: Area): Point {
  return { x: x + width / 2, y: y + height / 2 };
}

/** Whether the outline ends where it starts. */
export function isClosed({ path }: Mark): boolean {
  const [first, last] = [path[0], path.at(-1)];
  return path.length > 2 && first?.x === last?.x && first?.y === last?.y;
}

/** Whether a line from the point to the right leaves the outline more often than it enters it. */
export function isInside({ x, y }: Point, outline: readonly Point[]): boolean {
  const crossings = outline.filter((a, i) => {
    const b = outline[i + 1];
    return b !== undefined && a.y > y !== b.y > y && x < a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y);
  });
  return crossings.length % 2 === 1;
}

/** How many straight pieces stand for the curve between two points, and for a quarter of an ellipse. */
const PIECES = 8;

/** The places on an element, which is turned around the middle of `whole` if that is not the middle of them. */
function pathOf({ type, x, y, width, height, angle = 0, roundness, points = [] }: Element, whole?: readonly Point[]): Point[] {
  const drawn = type === 'ellipse' ? ellipse({ x, y, width, height }) : points.map(([dx, dy]) => ({ x: x + dx, y: y + dy }));
  const path = roundness ? curve(drawn) : drawn;
  if (angle === 0) return path;
  const area = boundsOf(whole ?? path);
  const middle = { x: area.x + area.width / 2, y: area.y + area.height / 2 };
  return path.map((point) => {
    const dx = point.x - middle.x;
    const dy = point.y - middle.y;
    return {
      x: middle.x + dx * Math.cos(angle) - dy * Math.sin(angle),
      y: middle.y + dx * Math.sin(angle) + dy * Math.cos(angle),
    };
  });
}

function ellipse({ x, y, width, height }: Area): Point[] {
  return Array.from({ length: 4 * PIECES + 1 }, (_, i) => {
    const turn = (i * Math.PI) / (2 * PIECES);
    return { x: x + (width / 2) * (1 + Math.cos(turn)), y: y + (height / 2) * (1 + Math.sin(turn)) };
  });
}

/** The curve that Excalidraw draws through the points, a Catmull-Rom spline. */
function curve(points: readonly Point[]): Point[] {
  return points.flatMap((point, i) => {
    const next = points[i + 1];
    if (next === undefined) return [point];
    const before = points[i - 1] ?? point;
    const after = points[i + 2] ?? next;
    return Array.from({ length: PIECES }, (_, piece) => {
      const t = piece / PIECES;
      const at = (axis: 'x' | 'y') =>
        (1 - t) ** 3 * point[axis] +
        3 * (1 - t) ** 2 * t * (point[axis] + (next[axis] - before[axis]) / 6) +
        3 * (1 - t) * t ** 2 * (next[axis] - (after[axis] - point[axis]) / 6) +
        t ** 3 * next[axis];
      return { x: at('x'), y: at('y') };
    });
  });
}
