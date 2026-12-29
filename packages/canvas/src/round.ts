import type { Cause, Entity, Id, Note, Tree } from '@ltp/engine';
import { findCause, listsOf } from './parts.ts';
import type { List } from './parts.ts';

/** A loop as it is read aloud, one "if … then …" after another. */
export interface Round {
  /** What is needed together stands in one step, with the entity of the loop first. */
  steps: { causes: Entity[]; effect: Entity }[];
  /** What the author says instead of the last step: the first note on the arrow that closes the loop. */
  wording?: Note;
}

/** The shortest way round that ends with the given cause, or nothing if its arrow closes no loop. */
export function roundOf(tree: Tree, closing: Id): Round | undefined {
  const last = findCause(tree, closing);
  if (last?.cause.kind !== 'entity') return undefined;
  const byId = new Map(tree.entities.map((entity) => [entity.id, entity]));
  const lists = listsOf(tree);
  const steps = lists.flatMap((list) => list.causes.flatMap((cause) => (cause.kind === 'entity' && byId.has(cause.entity) ? [{ from: cause.entity, cause, list }] : [])));
  /** The step by which each entity is first reached. */
  const reached = new Map<Id, (typeof steps)[number] | undefined>([[last.list.effect.id, undefined]]);
  for (const id of reached.keys()) for (const step of steps) if (step.from === id && !reached.has(step.list.effect.id)) reached.set(step.list.effect.id, step);
  if (!reached.has(last.cause.entity)) return undefined;

  const read = (from: Id, cause: Cause, list: List) => ({
    causes: [from, ...together(lists, cause, list)].flatMap((id) => byId.get(id) ?? []),
    effect: list.effect,
  });
  const round = [read(last.cause.entity, last.cause, last.list)];
  for (let step = reached.get(last.cause.entity); step !== undefined; step = reached.get(step.from)) round.unshift(read(step.from, step.cause, step.list));
  const [wording] = last.cause.notes;
  return { steps: round, ...(wording && { wording }) };
}

/** The other entities without which a cause is not enough; of alternatives and of what only contributes there are none. */
function together(lists: readonly List[], cause: Cause, { kind, owner, causes }: List): Id[] {
  if (kind === 'independent') return [];
  const above = lists.find((list) => list.causes.some(({ id }) => id === owner))!;
  const group = above.causes.find(({ id }) => id === owner)!;
  const others = kind === 'all of' ? causes.filter((other) => other !== cause).flatMap((other) => (other.kind === 'entity' ? [other.entity] : [])) : [];
  return [...others, ...together(lists, group, above)];
}
