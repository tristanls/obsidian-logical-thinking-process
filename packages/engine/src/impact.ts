import { isNecessity } from './model.ts';
import type { Cause, Entity, Id, Tree, TreeKind } from './model.ts';
import { citedBy, LOST, OPEN, STANDS, supportByState, supportFrom, supportOf } from './support.ts';
import type { Support } from './support.ts';

export interface Impact {
  entity: Id;
  result:
    /** What is left of its causes does not support it, or something it requires cannot be had. */
    | 'lost'
    /** What is left of its causes may not be enough, because of a `?` or a draft. */
    | 'undetermined'
    /** It still stands, but by fewer contributions than before. */
    | 'weakened'
    /** It is part of a loop that nothing outside supports any longer. */
    | 'sustained only by itself';
}

/**
 * What would follow if the given entities, which still stand in the tree, were no longer true.
 * Only what changes is listed, in the order of the tree with the archive last; drafts are left out, but losses pass through them.
 * What the author keeps is listed by what is left of its causes, but goes on supporting its own effects.
 */
export function impact(tree: Tree, noLongerTrue: readonly Id[], kept: readonly Id[] = []): Impact[] {
  const all = [...tree.entities, ...tree.archive];
  const before = supportByState(tree);
  const after = new Map(before);
  for (const id of noLongerTrue) if (after.has(id)) after.set(id, LOST);

  /** What an entity comes to by its causes alone. */
  const left = (entity: Entity): Support => {
    const { id, causes } = entity;
    // Whatever becomes of what it requires, nothing depends on it.
    if (entity.state?.value === 'not needed') return after.get(id)!;
    const support = supportFrom(tree.kind, causes, after);
    // An entity that stood although its causes did not is the author's word against them.
    return support >= after.get(id)! || support >= supportFrom(tree.kind, causes, before) ? after.get(id)! : support;
  };
  // Support only ever falls, so this ends, and a loop falls only if something outside it brings it down.
  let changed = true;
  while (changed) {
    changed = false;
    for (const entity of all) {
      const support = left(entity);
      if (support === after.get(entity.id) || kept.includes(entity.id)) continue;
      after.set(entity.id, support);
      changed = true;
    }
  }

  const alone = selfSustained(tree, after);
  for (const id of selfSustained(tree, before)) alone.delete(id);

  return all.flatMap((entity): Impact[] => {
    const { id, causes, draft } = entity;
    if (draft || noLongerTrue.includes(id) || before.get(id) === LOST) return [];
    if (left(entity) === LOST) return [{ entity: id, result: 'lost' }];
    if (left(entity) < before.get(id)!) return [{ entity: id, result: 'undetermined' }];
    if (alone.has(id)) return [{ entity: id, result: 'sustained only by itself' }];
    return !isNecessity(tree.kind) && isWeakened(tree.kind, causes, before, after) ? [{ entity: id, result: 'weakened' }] : [];
  });
}

/** Whether every cause that still supports the effect does so by less than before. */
function isWeakened(kind: TreeKind, causes: Cause[], before: Map<Id, Support>, after: Map<Id, Support>): boolean {
  const isReduced = (cause: Cause): boolean =>
    supportOf(cause, after) < supportOf(cause, before) || ('members' in cause && cause.members.some(isReduced));
  const support = supportFrom(kind, causes, after);
  return support !== LOST && causes.filter((cause) => supportOf(cause, after) === support).every(isReduced);
}

/** The entities in loops that stand although no cause outside the loop supports them. */
function selfSustained(tree: Tree, support: Map<Id, Support>): Set<Id> {
  if (isNecessity(tree.kind)) return new Set();
  const standing = [...tree.entities, ...tree.archive].filter(({ id }) => support.get(id) !== LOST);
  const founded = new Map<Id, Support>([...support.keys()].map((id) => [id, LOST]));
  // An entity whose causes are all lost, or that has none, stands by the author's word.
  for (const { id, causes } of standing) if (supportFrom(tree.kind, causes, support) === LOST) founded.set(id, STANDS);
  let changed = true;
  while (changed) {
    changed = false;
    for (const { id, causes } of standing) {
      if (founded.get(id) !== LOST || supportFrom(tree.kind, causes, founded) < OPEN) continue;
      founded.set(id, STANDS);
      changed = true;
    }
  }

  const unfounded = new Map(
    standing.filter(({ id }) => founded.get(id) === LOST).map(({ id, causes }) => [id, citedBy(causes)]),
  );
  const isInLoop = (id: Id): boolean => {
    const beneath = new Set<Id>();
    const open = [id];
    while (open.length > 0) {
      for (const cause of unfounded.get(open.pop()!) ?? []) {
        if (beneath.has(cause)) continue;
        beneath.add(cause);
        open.push(cause);
      }
    }
    return beneath.has(id);
  };
  return new Set([...unfounded.keys()].filter(isInLoop));
}
