import { carryIds } from './identity.ts';
import { mergeCauses, leavesOf } from './merge.ts';
import type { Fate, Merged } from './merge.ts';
import type { Assumption, Cause, Conflict, Entity, Id, State, Tree } from './model.ts';
import { isBroken, stateOf } from './support.ts';

/** What can be said of an entity in the later of two trees. */
export type What =
  | 'new'
  /** It is in neither list of the later tree. */
  | 'removed'
  | 'archived'
  | 'restored'
  | 'state'
  | 'reworded'
  | 'role'
  | 'draft'
  | 'finished'
  | 'critical cause'
  | 'not critical'
  | 'schwerpunkt'
  | 'not schwerpunkt';

/** What became of an entity, which is on the canvas of one of the trees at least. */
export interface EntityChange {
  /** As it was, unless it is new. */
  before: Entity | undefined;
  /** As it is, unless it is removed. */
  after: Entity | undefined;
  /** At least one. */
  what: What[];
  /** What the author says of it now, or the default for that; nothing for a draft and for one that is removed. */
  state: State['value'] | undefined;
}

/** What became of an assumption behind what `of` requires or conflicts with. */
export interface AssumptionChange {
  what: 'new' | 'gone' | 'broken' | 'unbroken';
  of: Id;
  to: Id;
  assumption: Assumption;
}

/** What tells a later tree from an earlier one in what they say; places, notes and what is drawn by hand are left out. */
export interface Comparison {
  before: Tree;
  /** With the IDs that the same parts have in the tree before it. */
  after: Tree;
  /** Those of which something is to be said, as they stand in the later tree, and then what is no longer in it. */
  entities: ReadonlyMap<Id, EntityChange>;
  /** For every entity on the canvas of one of the trees, the arrows between those that are; an arrow is gone with either of its ends. */
  causes: ReadonlyMap<Id, Merged>;
  conflicts: ReadonlyMap<Id, { conflicts: Conflict[]; fates: ReadonlyMap<Id, Fate> }>;
  assumptions: AssumptionChange[];
}

export function compare(before: Tree, later: Tree): Comparison {
  const after = carryIds(before, later);
  const [was, is] = [standing(before), standing(after)];
  const [knew, knows] = [byId([...before.entities, ...before.archive]), byId([...after.entities, ...after.archive])];
  const ids = new Set([...is.keys(), ...was.keys()]);

  const entities = new Map<Id, EntityChange>();
  for (const id of ids) {
    const [earlier, now] = [knew.get(id), knows.get(id)];
    const state = now && stateOf(after, now);
    const what = whatBecame({ tree: before, entity: earlier, stands: was.has(id) }, { tree: after, entity: now, stands: is.has(id) });
    if (what.length > 0) entities.set(id, { before: earlier, after: now, what, state });
  }

  const causesIn = (all: ReadonlyMap<Id, Entity>, id: Id) => among(all.get(id)?.causes ?? [], all);
  const causes = new Map([...ids].map((id) => [id, mergeCauses(causesIn(was, id), causesIn(is, id))]));
  const conflictsIn = (all: ReadonlyMap<Id, Entity>, id: Id) => (all.get(id)?.conflictsWith ?? []).filter(({ to }) => all.has(to));
  const conflicts = new Map([...ids].map((id) => {
    const [earlier, now] = [conflictsIn(was, id), conflictsIn(is, id)];
    const gone = earlier.filter(({ to }) => !now.some((one) => one.to === to));
    const added = now.filter(({ to }) => !earlier.some((one) => one.to === to));
    return [id, { conflicts: [...now, ...gone], fates: new Map<Id, Fate>([...added.map((one) => [one.id, 'new'] as const), ...gone.map((one) => [one.id, 'gone'] as const)]) }];
  }));
  return { before, after, entities, causes, conflicts, assumptions: compareAssumptions(before, after) };
}

/**
 * The changes that belong together, because arrows lead from one to the next, each as the entities that they concern.
 * An arrow that came or went concerns the entities at both of its ends, and the changes in a cloud are always one.
 */
export function updatesIn({ after, entities, causes, conflicts, assumptions }: Comparison): Set<Id>[] {
  const touched = new Set(entities.keys());
  const links: [Id, Id][] = [];
  const touch = (one: Id, other: Id) => {
    touched.add(one).add(other);
    links.push([one, other]);
  };
  for (const [effect, merged] of causes) {
    const leaves = leavesOf(merged.causes);
    for (const leaf of leaves) {
      if (merged.fates.has(leaf.id)) touch(effect, leaf.kind === 'entity' ? leaf.entity : effect);
      else if (merged.isRegrouped && leaf.kind === 'entity') touch(effect, leaf.entity);
    }
  }
  for (const [one, merged] of conflicts) for (const { id, to } of merged.conflicts) if (merged.fates.has(id)) touch(one, to);
  for (const { of, to } of assumptions) touch(of, to);
  // An arrow that stayed joins the changes at its two ends.
  for (const [effect, merged] of causes) {
    for (const leaf of leavesOf(merged.causes)) if (leaf.kind === 'entity' && touched.has(effect) && touched.has(leaf.entity)) links.push([effect, leaf.entity]);
  }

  const groups = new Map([...touched].map((id) => [id, new Set([id])]));
  for (const [one, other] of links) {
    const [into, from] = [groups.get(one)!, groups.get(other)!];
    if (into === from) continue;
    for (const id of from) {
      into.add(id);
      groups.set(id, into);
    }
  }
  if (after.kind === 'ec') return touched.size === 0 ? [] : [touched];
  // In the order of the tree.
  return [...new Set([...causes.keys()].flatMap((id) => groups.get(id) ?? []))];
}

interface Seen { tree: Tree; entity: Entity | undefined; stands: boolean }

function whatBecame(before: Seen, after: Seen): What[] {
  const [was, is] = [before.entity, after.entity];
  if (is === undefined) return ['removed'];
  const state = stateOf(after.tree, is);
  if (was === undefined) return ['new', ...(is.state !== undefined && state !== stateOf(after.tree, withoutState(is)) ? ['state' as const] : [])];
  // A default follows from the entities around it, and only an obstacle is overcome in that way.
  const isStated = is.state?.value !== was.state?.value || is.role === 'OBSTACLE';
  return [
    ...(before.stands === after.stands ? [] : [after.stands ? 'restored' as const : 'archived' as const]),
    ...(isStated && state !== undefined && state !== stateOf(before.tree, was) ? ['state' as const] : []),
    ...(is.text === was.text ? [] : ['reworded' as const]),
    ...(is.role === was.role ? [] : ['role' as const]),
    ...(is.draft === was.draft ? [] : [is.draft ? 'draft' as const : 'finished' as const]),
    ...(is.criticalCause === was.criticalCause ? [] : [is.criticalCause ? 'critical cause' as const : 'not critical' as const]),
    ...(is.schwerpunkt === was.schwerpunkt ? [] : [is.schwerpunkt ? 'schwerpunkt' as const : 'not schwerpunkt' as const]),
  ];
}

function withoutState({ state: _, ...entity }: Entity): Entity {
  return entity;
}

/** The causes as far as they consist of the given entities. */
function among(causes: readonly Cause[], entities: ReadonlyMap<Id, Entity>): Cause[] {
  return causes.flatMap((cause): Cause[] => {
    if (cause.kind === 'unknown') return [cause];
    if (cause.kind === 'entity') return entities.has(cause.entity) ? [cause] : [];
    const members = among(cause.members, entities);
    return members.length === 0 ? [] : [{ ...cause, members }];
  });
}

function compareAssumptions(before: Tree, after: Tree): AssumptionChange[] {
  const all = (tree: Tree) => new Map(tree.entities.flatMap(({ id, causes, conflictsWith }) => {
    const on = [...causes.flatMap((cause) => (cause.kind === 'entity' ? [{ ...cause, to: cause.entity }] : [])), ...conflictsWith];
    // Behind what leads to the archive, nothing is shown.
    return on.filter(({ to }) => tree.entities.some((one) => one.id === to)).flatMap(({ to, assumptions = [] }) => assumptions.map((assumption) => [`${id} ${to} ${assumption.text}`, { of: id, to, assumption, isBroken: isBroken(tree, assumption) }] as const));
  }));
  const [was, is] = [all(before), all(after)];
  const stands = standing(after);
  return [
    ...[...is].flatMap(([key, { isBroken, ...rest }]): AssumptionChange[] => {
      const earlier = was.get(key);
      if (earlier === undefined) return [{ what: 'new', ...rest }, ...(isBroken ? [{ what: 'broken' as const, ...rest }] : [])];
      return earlier.isBroken === isBroken ? [] : [{ what: isBroken ? 'broken' : 'unbroken', ...rest }];
    }),
    ...[...was].flatMap(([key, { isBroken: _, ...rest }]): AssumptionChange[] => (is.has(key) || !stands.has(rest.of) || !stands.has(rest.to) ? [] : [{ what: 'gone', ...rest }])),
  ];
}

const byId = (entities: readonly Entity[]) => new Map(entities.map((entity) => [entity.id, entity]));
const standing = ({ entities }: Tree) => byId(entities);
