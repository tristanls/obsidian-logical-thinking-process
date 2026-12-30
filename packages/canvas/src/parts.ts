import type { Cause, Entity, Id, Tree } from '@ltp/engine';
import type { Drawing, Line, Shape } from './drawing.ts';

/** What something drawn stands for in the tree. */
export type Part =
  /** `shape` is the appearance in question. */
  | { kind: 'entity' | 'note'; id: Id; shape: string }
  /** The AND oval or MAG mark of a group. */
  | { kind: 'mark'; id: Id }
  /** A cause by its line, or by its `?`, its number or the sign of a loop where it has no line to a box. */
  | { kind: 'cause'; id: Id }
  | { kind: 'conflict'; id: Id }
  /** That an injection breaks an assumption. */
  | { kind: 'breaks'; id: Id }
  /** Something that the author drew behind the entities. */
  | { kind: 'area' | 'boundary'; id: Id; shape: string };

export function partOfShape(shape: Shape): Part | undefined {
  switch (shape.kind) {
    case 'entity':
    case 'note':
      return { kind: shape.kind, id: shape.of, shape: shape.id };
    case 'mark':
      return { kind: 'mark', id: shape.id };
    case 'stub':
    case 'return':
      return { kind: 'cause', id: shape.id };
    case 'area':
    case 'boundary':
      return { kind: shape.kind, id: shape.id, shape: shape.id };
    case 'outline':
      return undefined;
  }
}

export function partOfLine({ kind, of }: Line): Part {
  return { kind: kind === 'conflict' || kind === 'breaks' ? kind : 'cause', id: of.id };
}

export const isCurve = ({ kind }: Part): boolean => kind === 'area' || kind === 'boundary';

/** The parts with the given IDs in the drawing; a group is found by its mark, although its line has the same ID. */
export function partsOf({ shapes, lines }: Drawing, ids: ReadonlySet<string>): Part[] {
  const found = shapes.filter(({ id }) => ids.has(id));
  const isShape = new Set(found.map(({ id }) => id));
  const drawn = lines.filter(({ id }) => ids.has(id) && !isShape.has(id)).map(partOfLine);
  return [
    ...found.flatMap((shape) => partOfShape(shape) ?? []),
    // One cause can have several lines.
    ...drawn.filter(({ id }, i) => drawn.findIndex((other) => other.id === id) === i),
  ];
}

/** Causes that stand side by side, and the effect or group that they belong to. */
export interface List {
  owner: Id;
  kind: 'independent' | 'all of' | 'partly';
  effect: Entity;
  causes: Cause[];
}

/** Every list of causes on the canvas. */
export function listsOf(tree: Tree): List[] {
  const within = (effect: Entity, causes: Cause[]): List[] =>
    causes.flatMap((cause) =>
      'members' in cause ? [{ owner: cause.id, kind: cause.kind, effect, causes: cause.members }, ...within(effect, cause.members)] : [],
    );
  return tree.entities.flatMap((effect): List[] => [
    { owner: effect.id, kind: 'independent', effect, causes: effect.causes },
    ...within(effect, effect.causes),
  ]);
}

/** A cause and the list that it stands in. */
export function findCause(tree: Tree, id: Id): { cause: Cause; list: List } | undefined {
  for (const list of listsOf(tree)) {
    const cause = list.causes.find((one) => one.id === id);
    if (cause !== undefined) return { cause, list };
  }
  return undefined;
}
