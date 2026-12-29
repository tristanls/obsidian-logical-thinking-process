import { isNecessity } from './model.ts';
import type { Cause, Id, Tree } from './model.ts';

/** Entities that cause each other, directly or through others, and so keep each other going. */
export interface Loop {
  /** In the order of the tree. */
  entities: Id[];
  /** Whether it feeds what is wanted or what is not. */
  kind: 'positive' | 'negative';
}

/**
 * Every reinforcing loop of a tree; loops that share an entity are one.
 * A UDE makes a loop negative and a DE positive; one with neither or both is what is expected in its kind of tree.
 * What entities require of each other is not a loop, because it says nothing about one bringing about the other.
 */
export function loops(tree: Tree): Loop[] {
  if (isNecessity(tree.kind)) return [];
  const causes = new Map(tree.entities.map(({ id, causes }) => [id, causes.flatMap(cited)]));
  /** When each entity was reached, and the earliest one that it leads back to. */
  const reached = new Map<Id, number>();
  const earliest = new Map<Id, number>();
  // Those reached whose loop is not complete yet (Tarjan's algorithm).
  const open: Id[] = [];
  const found: Set<Id>[] = [];
  const visit = (id: Id): void => {
    reached.set(id, reached.size);
    earliest.set(id, reached.get(id)!);
    open.push(id);
    for (const cause of causes.get(id)!) {
      if (!causes.has(cause)) continue;
      if (!reached.has(cause)) visit(cause);
      if (open.includes(cause)) earliest.set(id, Math.min(earliest.get(id)!, earliest.get(cause)!));
    }
    if (earliest.get(id) === reached.get(id)) found.push(new Set(open.splice(open.indexOf(id))));
  };
  for (const { id } of tree.entities) if (!reached.has(id)) visit(id);

  return found.filter(({ size }) => size > 1).map((ids) => {
    const entities = tree.entities.filter(({ id }) => ids.has(id));
    const [isBad, isGood] = (['UDE', 'DE'] as const).map((role) => entities.some((entity) => entity.role === role));
    const isPositive = isBad === isGood ? tree.kind === 'frt' : isGood;
    return { entities: entities.map(({ id }) => id), kind: isPositive ? 'positive' : 'negative' };
  });
}

function cited(cause: Cause): Id[] {
  return 'members' in cause ? cause.members.flatMap(cited) : cause.kind === 'entity' ? [cause.entity] : [];
}
