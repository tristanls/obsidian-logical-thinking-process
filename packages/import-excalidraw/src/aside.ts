import { gap } from './board.ts';
import type { Shape } from './board.ts';
import { readLabel } from './label.ts';

/** A board with the parts told apart that are not cause and effect. */
export interface Divided {
  /** Examples of the notation, and the scale of qualifying words. */
  legend: Shape[];
  /** The boxes of the Goal Tree, which uses necessity logic, and the arrows between them. */
  goalTree: Shape[];
  rest: Shape[];
}

const LEGEND = 'Qualifying Words';

/** Within the legends of the first boards the widest gap is 134, and from there to anything else at least 504. */
const NEAR = 250;

/** The legend is whatever lies near its heading, or near something that does. */
export function setAside(shapes: readonly Shape[]): Divided {
  const legend = new Set(shapes.filter((shape) => shape.kind === 'text' && shape.text.trim() === LEGEND));
  // A set also visits what is added to it on the way.
  for (const part of legend) for (const shape of shapes) if (gap(part, shape) <= NEAR) legend.add(shape);

  const goals = new Set<string>();
  for (const shape of shapes) {
    const role = shape.kind === 'box' && !legend.has(shape) ? readLabel(shape.text).role : undefined;
    if (role === 'GOAL' || role === 'CSF') goals.add(shape.id);
  }
  const isGoalTree = (shape: Shape) =>
    goals.has(shape.id) ||
    (shape.kind === 'arrow' && !legend.has(shape) && goals.has(shape.from ?? '') && goals.has(shape.to ?? ''));
  return {
    legend: [...legend],
    goalTree: shapes.filter(isGoalTree),
    rest: shapes.filter((shape) => !legend.has(shape) && !isGoalTree(shape)),
  };
}
