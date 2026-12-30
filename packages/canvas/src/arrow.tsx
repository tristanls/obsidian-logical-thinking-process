import { Position, getBezierPath } from '@xyflow/react';
import type { Id } from '@ltp/engine';
import type { Drawing, Point } from './drawing.ts';
import { isCurve, partOfLine, partOfShape } from './parts.ts';
import type { Part } from './parts.ts';
import { scrawl } from './sketch.ts';

/** The arrow being drawn or moved; `fixed` is the end that does not follow the pointer. */
export type Held =
  | { kind: 'new'; from: Id; fixed: Point }
  | { kind: 'end'; cause: Id; end: 'cause' | 'effect'; fixed: Point };

export interface Arrow {
  held: Held;
  pointer: Point;
  /** What the arrow would be released on; nothing over empty canvas. */
  over: Part | undefined;
  /** Why it cannot be released there. */
  refused: string | undefined;
}

/**
 * What is drawn at a place on the screen; an outline does not count, because it only surrounds.
 * A curve lies behind everything else, so it counts only if it is asked for, and an arrow is not released on it.
 */
export function partUnder(container: Element, { shapes, lines }: Drawing, at: Point, isCurveMeant = false): Part | undefined {
  for (const element of container.ownerDocument.elementsFromPoint(at.x, at.y)) {
    if (!container.contains(element)) continue;
    const drawn = element.closest<HTMLElement | SVGElement>('.react-flow__node, .react-flow__edge');
    const id = drawn?.dataset['id'];
    if (id === undefined) continue;
    if (drawn!.classList.contains('react-flow__edge')) {
      const line = lines.find((one) => one.id === id);
      if (line !== undefined) return partOfLine(line);
    } else {
      const shape = shapes.find((one) => one.id === id);
      const part = shape && partOfShape(shape);
      if (part !== undefined && (isCurveMeant || !isCurve(part))) return part;
    }
  }
  return undefined;
}

/** An arrow that is not in the tree yet. */
export function Preview({ start, end, isSideways = false, isRefused = false }: { start: Point; end: Point; isSideways?: boolean | undefined; isRefused?: boolean }) {
  const [path] = getBezierPath({
    sourceX: start.x, sourceY: start.y, sourcePosition: isSideways ? Position.Left : Position.Top,
    targetX: end.x, targetY: end.y, targetPosition: isSideways ? Position.Right : Position.Bottom,
  });
  return (
    <svg className={`ltp-preview ${isRefused ? 'ltp-refused-line' : ''}`}>
      <path d={scrawl(path, 'preview', isRefused)} />
      <circle cx={end.x} cy={end.y} r={4} />
    </svg>
  );
}
