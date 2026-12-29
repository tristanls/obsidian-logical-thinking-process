import { gap } from './board.ts';
import type { Arrow, Box, Point, Shape } from './board.ts';
import { readMarks } from './marks.ts';

/** An arrow from a cause to its effect. */
export interface Link {
  arrow: Arrow['id'];
  cause: Box['id'];
  effect: Box['id'];
}

/** A two-headed arrow. */
export interface Conflict {
  arrow: Arrow['id'];
  between: [Box['id'], Box['id']];
}

/** An end that is attached to no box, for which one was found; the author should confirm it. */
export interface InferredEnd {
  arrow: Arrow['id'];
  end: 'tail' | 'tip';
}

export interface Connected {
  links: Link[];
  conflicts: Conflict[];
  inferred: InferredEnd[];
  /** The arrows for which two boxes could not be told. */
  unresolved: Arrow['id'][];
}

/**
 * An unattached end belongs to the only box within this distance.
 * On the first boards the right box is at most 32 away, and the next one at least 52.
 */
const REACH = 40;

/** Finds the two boxes that each arrow joins. */
export function connect(shapes: readonly Shape[]): Connected {
  const boxes = shapes.filter((shape) => shape.kind === 'box');
  const arrows = shapes.filter((shape) => shape.kind === 'arrow');
  const marks = readMarks(shapes);
  const links: Link[] = [];
  const conflicts: Conflict[] = [];
  const inferred: InferredEnd[] = [];
  const unresolved: Arrow['id'][] = [];

  /** The one effect that the attached arrows under the same marks lead to. */
  const sharedEffect = ({ id, isTwoHeaded }: Arrow) => {
    if (isTwoHeaded) return undefined;
    const beside = new Set(marks.filter((mark) => mark.arrows.has(id)).flatMap((mark) => [...mark.arrows]));
    return only(arrows.filter((arrow) => beside.has(arrow.id) && !arrow.isTwoHeaded).flatMap(({ to }) => to ?? []));
  };
  const near = (point: Point | undefined) => {
    if (point === undefined) return undefined;
    return only(boxes.filter((box) => gap({ ...point, width: 0, height: 0 }, box) <= REACH).map(({ id }) => id));
  };

  for (const arrow of arrows) {
    const { id, path, from, to, isTwoHeaded } = arrow;
    const tail = from ?? near(path[0]);
    const tip = to ?? sharedEffect(arrow) ?? near(path.at(-1));
    // An attached box is missing if it was set aside.
    const isFound = (end: Box['id'] | undefined): end is Box['id'] => boxes.some((box) => box.id === end);
    if (!isFound(tail) || !isFound(tip) || tail === tip) {
      unresolved.push(id);
      continue;
    }
    if (isTwoHeaded) conflicts.push({ arrow: id, between: [tail, tip] });
    else links.push({ arrow: id, cause: tail, effect: tip });
    if (from === undefined) inferred.push({ arrow: id, end: 'tail' });
    if (to === undefined) inferred.push({ arrow: id, end: 'tip' });
  }
  return { links, conflicts, inferred, unresolved };
}

/** The value, if all are the same. */
function only<T>(values: readonly T[]): T | undefined {
  return new Set(values).size === 1 ? values[0] : undefined;
}
