import type { Cause, Entity, Id, Relation, Tree } from '@ltp/engine';
import { listsOf } from './parts.ts';

/** An effect of an entity, and how the entity contributes to it. */
export interface Effect {
  entity: Entity;
  /** One for each group in which the entity is a cause of it, such as `AND with 5, ?`; none for an independent cause. */
  joined: string[];
}

export interface Conflict {
  entity: Entity;
  relation: Relation<Id>;
}

const SIGNS = { 'all of': 'AND', partly: 'MAG' };

/** The entities on the canvas that an entity causes, each of them once. */
export function effectsOf(tree: Tree, of: Id): Effect[] {
  const numbers = new Map([...tree.entities, ...tree.archive].map(({ id, number }) => [id, number]));
  const nameOf = (cause: Cause): string => {
    if (cause.kind === 'unknown') return '?';
    if (cause.kind === 'entity') return numbers.get(cause.entity)!;
    return `(${cause.members.map(nameOf).join(` ${SIGNS[cause.kind]} `)})`;
  };
  const effects = new Map<Id, Effect>();
  for (const { kind, effect, causes } of listsOf(tree)) {
    const isIt = (cause: Cause) => cause.kind === 'entity' && cause.entity === of;
    if (!causes.some(isIt)) continue;
    const found = effects.get(effect.id) ?? { entity: effect, joined: [] };
    effects.set(effect.id, found);
    if (kind === 'independent') continue;
    const others = causes.filter((cause) => !isIt(cause)).map(nameOf);
    found.joined.push(others.length === 0 ? SIGNS[kind] : `${SIGNS[kind]} with ${others.join(', ')}`);
  }
  return [...effects.values()];
}

/** The conflicts of an entity on the canvas, whichever of the two states them. */
export function conflictsOf({ entities }: Tree, of: Id): Conflict[] {
  return entities.flatMap((entity) =>
    entity.id === of
      ? entity.conflictsWith.flatMap((relation) => entities.filter(({ id }) => id === relation.to).map((other) => ({ entity: other, relation })))
      : entity.conflictsWith.filter(({ to }) => to === of).map((relation) => ({ entity, relation })),
  );
}

/**
 * The entities on the way to the one in focus, which is the last; those no longer on the canvas are left out.
 * Before any visit it is the goal or objective, and without one the entity with the most beneath it, among those that have no effect.
 */
export function path(tree: Tree, visited: readonly Id[]): Entity[] {
  const byId = new Map(tree.entities.map((entity) => [entity.id, entity]));
  // With one between them gone, two visits to the same entity are one.
  const left = visited.flatMap((id) => byId.get(id) ?? []).filter((entity, i, all) => entity !== all[i - 1]);
  if (left.length > 0) return left;
  const first = opening(tree);
  return first === undefined ? [] : [first];
}

function opening(tree: Tree): Entity | undefined {
  // What stands above the goal belongs to other systems.
  const goal = tree.entities.find(({ role, system }) => (role === 'GOAL' || role === 'OBJECTIVE') && system === undefined);
  if (goal !== undefined) return goal;
  const causes = new Map<Id, Id[]>(tree.entities.map(({ id }) => [id, []]));
  for (const list of listsOf(tree)) {
    causes.get(list.effect.id)!.push(...list.causes.flatMap((cause) => (cause.kind === 'entity' ? [cause.entity] : [])));
  }
  const isCause = new Set([...causes.values()].flat());
  const beneath = ({ id }: Entity): number => {
    const reached = new Set([id]);
    // A set also visits what is added to it on the way.
    for (const one of reached) for (const cause of causes.get(one) ?? []) reached.add(cause);
    return reached.size;
  };
  const counted = tree.entities.filter(({ id }) => !isCause.has(id)).map((entity) => ({ entity, count: beneath(entity) }));
  const most = Math.max(...counted.map(({ count }) => count));
  return (counted.find(({ count }) => count === most) ?? { entity: tree.entities[0] }).entity;
}
