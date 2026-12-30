import type { PointerEvent } from 'react';
import type { Curve } from '@ltp/engine';
import { curvePath, halfway } from './curve.ts';
import type { Point } from './drawing.ts';
import { scrawl } from './sketch.ts';

/** A line that is being drawn; it follows the pointer until it is finished. */
export interface Stroke {
  points: Point[];
  pointer: Point | undefined;
  /** A click would close it. */
  isClosing: boolean;
}

export function Drawn({ stroke: { points, pointer, isClosing } }: { stroke: Stroke }) {
  const [first] = points;
  if (first === undefined) return null;
  const path = isClosing || pointer === undefined ? curvePath(points, isClosing) : curvePath([...points, pointer], false);
  return (
    <svg className={`ltp-preview ltp-drawn ${isClosing ? 'ltp-closing' : ''}`}>
      <path d={scrawl(path, 'drawn', true)} />
      {points.map(({ x, y }, i) => <circle key={i} cx={x} cy={y} r={i === 0 ? 7 : 4} />)}
    </svg>
  );
}

/** The points of a selected curve, and between them the places where another can be pulled out of it. */
export function Bends({ curve: { kind, points }, onHold, onRemove }: {
  curve: Curve;
  /** `isNew` says that the point is not in the curve yet, and would come before the one at `index`. */
  onHold: (event: PointerEvent, index: number, isNew: boolean) => void;
  onRemove: (index: number) => void;
}) {
  return (
    <svg className="ltp-preview ltp-bends">
      {halfway(points, kind === 'area').map(({ x, y }, i) => (
        <circle key={`new ${i}`} className="ltp-grip ltp-between nopan" cx={x} cy={y} r={5} onPointerDown={(event) => onHold(event, i + 1, true)}><title>Drag to add a point</title></circle>
      ))}
      {points.map(({ x, y }, i) => (
        <circle key={i} className="ltp-grip nopan" cx={x} cy={y} r={7} onPointerDown={(event) => onHold(event, i, false)} onDoubleClick={() => onRemove(i)}><title>Drag to move, double-click to remove</title></circle>
      ))}
    </svg>
  );
}
