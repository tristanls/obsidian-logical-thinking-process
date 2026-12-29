import { assumptionsOf, isNecessity } from './model.ts';
import type { Assumption, Cause, Entity, Id, State, Tree, TreeKind } from './model.ts';

/** What the author says of an entity, or its default if nothing is said; a draft has no default. */
export function stateOf(tree: Tree, entity: Entity): State['value'] | undefined {
  if (entity.state !== undefined) return entity.state.value;
  if (entity.draft) return undefined;
  if (entity.role === 'OBSTACLE') return isOvercome(tree, entity) ? 'holds' : 'planned';
  const planned = isNecessity(tree.kind) || (tree.kind === 'frt' && (entity.role === 'INJECTION' || entity.causes.length > 0));
  return planned ? 'planned' : 'holds';
}

/** Whether everything that overcomes an obstacle is said to be met; what is no longer needed for that does not count. */
function isOvercome({ entities, archive }: Tree, { causes }: Entity): boolean {
  const said = citedBy(causes).map((id) => [...entities, ...archive].find((entity) => entity.id === id)!.state?.value);
  return said.includes('holds') && said.every((value) => value === 'holds' || value === 'not needed');
}

/** How far something can be relied on, ordered so that the lesser of two is the smaller number. */
export type Support = typeof LOST | typeof OPEN | typeof STANDS;
export const LOST = 0;
/** It may stand or not, because of a `?` or a draft. */
export const OPEN = 1;
/** It holds or is planned to, or nothing needs it. */
export const STANDS = 2;

/** The support that each entity has by its own state, whatever its causes. */
export function supportByState(tree: Tree): Map<Id, Support> {
  return new Map(
    [...tree.entities, ...tree.archive].map((entity) => {
      const state = stateOf(tree, entity);
      return [entity.id, state === undefined ? OPEN : state === 'dropped' ? LOST : STANDS];
    }),
  );
}

/** The support that independent causes give their effect, or that what an entity requires leaves it. */
export function supportFrom(kind: TreeKind, causes: Cause[], of: ReadonlyMap<Id, Support>): Support {
  const support = causes.map((cause) => supportOf(cause, of));
  return isNecessity(kind) ? least(support) : most(support);
}

export function supportOf(cause: Cause, of: ReadonlyMap<Id, Support>): Support {
  if (cause.kind === 'unknown') return OPEN;
  if (cause.kind === 'entity') return of.get(cause.entity)!;
  const members = cause.members.map((member) => supportOf(member, of));
  return cause.kind === 'all of' ? least(members) : most(members);
}

/** Every entity cited by the causes, at any depth of grouping. */
export function citedBy(causes: Cause[]): Id[] {
  return causes.flatMap((cause) =>
    'members' in cause ? citedBy(cause.members) : cause.kind === 'entity' ? [cause.entity] : [],
  );
}

/** Whether an injection makes an assumption untrue; one that is dropped or not needed does not, but one in the archive may have been carried out. */
export function isBroken(tree: Tree, { brokenBy }: Assumption): boolean {
  return [...tree.entities, ...tree.archive].some((entity) => (
    entity.role === 'INJECTION' && !['dropped', 'not needed'].includes(stateOf(tree, entity) ?? '') && brokenBy.some(({ to }) => to === entity.id)
  ));
}

/** Every entity of the same tree that an entity names in any way. */
export function namedBy(entity: Entity): Id[] {
  return [
    ...citedBy(entity.causes), ...entity.conflictsWith.map(({ to }) => to),
    ...assumptionsOf(entity).flatMap(({ brokenBy }) => brokenBy.map(({ to }) => to)),
  ];
}

function least(all: Support[]): Support {
  return all.reduce((a, b) => (a < b ? a : b), STANDS);
}

function most(all: Support[]): Support {
  return all.reduce((a, b) => (a > b ? a : b), LOST);
}
