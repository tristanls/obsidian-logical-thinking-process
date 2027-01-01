import { isNecessity } from '../model.ts';
import type { Cause, Entity, Group, Id, Note, Unread } from '../model.ts';
import { linesBeneath, linesOfEntity } from '../lines.ts';
import { refuse } from './draft.ts';
import type { Draft } from './draft.ts';
import { markdown } from './text.ts';

/** Adds an entity as a cause of an effect, or as a member of a group. */
export function addCause(draft: Draft, args: { id: Id; owner: Id; entity: Id }): void {
  const entity = draft.citable(args.entity);
  insert(draft, args.owner, { kind: 'entity', id: draft.claim(args.id), entity, notes: [], unread: [] });
}

/** Adds a `?` beside the causes of an effect, or as a member of a `partly`. */
export function addUnknown(draft: Draft, args: { id: Id; owner: Id }): void {
  sufficiencyOnly(draft);
  insert(draft, args.owner, { kind: 'unknown', id: draft.claim(args.id), notes: [], unread: [] });
}

/** Adds an entity as a cause that is required together with an existing one. */
export function addJointCause(draft: Draft, args: { id: Id; entity: Id; with: Id; group: Id }): void {
  sufficiencyOnly(draft);
  const entity = draft.citable(args.entity);
  const { cause, siblings, effect } = draft.cause(args.with);
  if (entity === effect.id) refuse('own cause');
  if (cause.kind === 'unknown') refuse('not allowed');
  if (cause.kind === 'entity' && cause.entity === entity) refuse('already there');
  siblings[siblings.indexOf(cause)] = {
    kind: 'all of',
    id: draft.claim(args.group),
    members: [cause, { kind: 'entity', id: draft.claim(args.id), entity, notes: [], unread: [] }],
    notes: [],
    unread: [],
  };
}

/** Causes that still stand side by side become one group, where the first of them stood. */
export type GroupCauses =
  | { kind: 'all of'; group: Id; causes: Id[] }
  /** `unknown` is the ID of the `?` that joins a cause which would be alone in the group. */
  | { kind: 'partly'; group: Id; causes: Id[]; unknown: Id };

export function groupCauses(draft: Draft, args: GroupCauses): void {
  sufficiencyOnly(draft);
  const first = args.causes.map((id) => draft.findCause(id)).find((found) => found !== undefined) ?? refuse('gone');
  const { siblings, owner } = first;
  const members = siblings.filter(({ id }) => args.causes.includes(id));
  if (args.kind === 'all of') {
    if (members.length < 2) refuse('gone');
    if (members.some(({ kind }) => kind === 'unknown')) refuse('not allowed');
  }
  const group: Group = { kind: args.kind, id: draft.claim(args.group), members, notes: [], unread: [] };
  siblings.splice(siblings.indexOf(members[0]!), 1, group);
  remove(siblings, (cause) => members.includes(cause));
  if (args.kind === 'partly' && members.length === 1 && members[0]!.kind !== 'unknown') {
    members.push({ kind: 'unknown', id: draft.claim(args.unknown), notes: [], unread: [] });
  }
  settle(draft, owner);
}

/** Dissolves a group: its members, notes and unread lines pass to its owner. */
export function separateCauses(draft: Draft, args: { group: Id }): void {
  const { cause: group, siblings, owner, effect } = draft.cause(args.group);
  if (!('members' in group)) return refuse('not allowed');
  const above = owner === effect.id ? effect : draft.cause(owner).cause;
  if ('kind' in above && above.kind === 'all of' && group.members.some(({ kind }) => kind === 'unknown')) {
    refuse('not allowed');
  }
  const index = siblings.indexOf(group);
  siblings.splice(index, 1);
  spread(siblings, index, group.members);
  pass(group, above);
  settle(draft, owner);
}

/** Moves a cause to another effect or group. */
export function moveCause(draft: Draft, args: { cause: Id; to: Id }): void {
  const { cause, siblings, owner } = draft.cause(args.cause);
  if (owner === args.to) refuse('already there');
  if (contains(cause, args.to)) refuse('not allowed');
  siblings.splice(siblings.indexOf(cause), 1);
  insert(draft, args.to, cause);
  settle(draft, owner);
}

/** Cites another entity in place of the present one. */
export function replaceCause(draft: Draft, args: { cause: Id; entity: Id }): void {
  const entity = draft.citable(args.entity);
  const { cause, siblings, effect } = draft.cause(args.cause);
  if (cause.kind !== 'entity') return refuse('not allowed');
  check(siblings, { ...cause, entity }, effect);
  cause.entity = entity;
}

/** Removes a cause, or a group with everything in it. */
export function removeCause(draft: Draft, args: { cause: Id }): void {
  const { cause, siblings, owner } = draft.cause(args.cause);
  siblings.splice(siblings.indexOf(cause), 1);
  settle(draft, owner);
}

/** Removes every citation of an entity as a cause. */
export function removeCitations(draft: Draft, entity: Id): void {
  const citing = (causes: Cause[]): Id[] =>
    causes.flatMap((cause) =>
      'members' in cause ? citing(cause.members) : cause.kind === 'entity' && cause.entity === entity ? [cause.id] : [],
    );
  for (const id of [...draft.tree.entities, ...draft.tree.archive].flatMap(({ causes }) => citing(causes))) {
    // Removing one citation can merge another away.
    if (draft.findCause(id) !== undefined) removeCause(draft, { cause: id });
  }
}

/** A cause with everything in it that is yet to be added. */
export type NewCause = { id: Id; notes?: Note[] } & (
  | { kind: 'entity'; entity: Id }
  | { kind: 'unknown' }
  | { kind: 'all of' | 'partly'; members: NewCause[] }
);

/**
 * Adds a cause with everything in it to an effect or group, and takes causes that stood beside it into it, with what is said about them.
 * What cites an entity that is gone is left out, and so is what stands there already.
 */
export function addWhole(draft: Draft, owner: Id, added: NewCause, joins: readonly Id[] = []): void {
  const cause = built(draft, added);
  if (cause === undefined) return;
  const siblings = draft.has(owner) ? draft.entity(owner).causes : membersOf(draft, owner);
  if (siblings.some((sibling) => sameCause(sibling, cause))) return;
  insert(draft, owner, cause);
  for (const joined of siblings.filter((sibling) => sibling !== cause && joins.includes(sibling.id))) {
    siblings.splice(siblings.indexOf(joined), 1);
    pass(joined, cause);
  }
}

/** The cause without what cites an entity that is gone; a group is complete before it is added, because one that is being filled could be settled away. */
function built(draft: Draft, added: NewCause): Cause | undefined {
  if (added.kind === 'entity' && !draft.has(added.entity)) return undefined;
  const said = { notes: (added.notes ?? []).map(({ id, text }) => ({ id: draft.claim(id), text: markdown(text) })), unread: [] };
  const id = draft.claim(added.id);
  if (added.kind === 'entity') return { kind: added.kind, id, entity: draft.citable(added.entity), ...said };
  sufficiencyOnly(draft);
  if (added.kind === 'unknown') return { kind: added.kind, id, ...said };
  const group: Group = { kind: added.kind, id, members: [], ...said };
  for (const member of added.members) {
    const cause = built(draft, member);
    if (cause === undefined) continue;
    if (group.kind === 'all of' && cause.kind === 'unknown') refuse('not allowed');
    spread(group.members, group.members.length, [cause]);
  }
  const [only, ...others] = group.members;
  if (only === undefined || group.kind === 'partly' || others.length > 0) return only && group;
  pass(group, only);
  return only;
}

function membersOf(draft: Draft, group: Id): Cause[] {
  const { cause } = draft.cause(group);
  return 'members' in cause ? cause.members : refuse('not allowed');
}

/** Everything that an entity in a tree of necessity requires is needed, so there is nothing to group and no `?` to stand for an alternative. */
function sufficiencyOnly({ tree }: Draft): void {
  if (isNecessity(tree.kind)) refuse('not allowed');
}

function insert(draft: Draft, owner: Id, cause: Cause): void {
  if (draft.has(owner)) {
    const effect = draft.entity(owner);
    check(effect.causes, cause, effect);
    effect.causes.push(cause);
    return;
  }
  const { cause: group, effect } = draft.cause(owner);
  if (!('members' in group)) return refuse('not allowed');
  if (group.kind === 'all of' && cause.kind === 'unknown') refuse('not allowed');
  check(group.members, cause, effect);
  group.members.push(cause);
}

function check(siblings: Cause[], cause: Cause, effect: Entity): void {
  if (cites(cause, effect.id)) refuse('own cause');
  if (siblings.some((sibling) => sameCause(sibling, cause))) refuse('already there');
}

function cites(cause: Cause, entity: Id): boolean {
  if ('members' in cause) return cause.members.some((member) => cites(member, entity));
  return cause.kind === 'entity' && cause.entity === entity;
}

function contains(cause: Cause, id: Id): boolean {
  return cause.id === id || ('members' in cause && cause.members.some((member) => contains(member, id)));
}

function sameCause(a: Cause, b: Cause): boolean {
  if (a.kind === 'entity' && b.kind === 'entity') return a.entity === b.entity;
  return a.kind === 'unknown' && b.kind === 'unknown';
}

/** Removes a group that has become empty, and dissolves an `all of` that has one member left. */
function settle(draft: Draft, owner: Id): void {
  const found = draft.findCause(owner);
  if (found === undefined || !('members' in found.cause)) return;
  const { cause: group, siblings } = found;
  const index = siblings.indexOf(group);
  const only = group.members[0];
  if (only === undefined) {
    siblings.splice(index, 1);
  } else if (group.kind === 'all of' && group.members.length === 1) {
    pass(group, only);
    siblings.splice(index, 1);
    spread(siblings, index, [only]);
  } else {
    return;
  }
  settle(draft, found.owner);
}

/** Inserts causes at an index; one that is there already only passes on what is said about it. */
function spread(siblings: Cause[], index: number, causes: Cause[]): void {
  for (const cause of causes) {
    const same = siblings.find((sibling) => sameCause(sibling, cause));
    if (same === undefined) siblings.splice(index++, 0, cause);
    else pass(cause, same);
  }
}

/** Hands the notes and unread lines of a cause that goes away to what takes its place. */
function pass(from: { notes: Note[]; unread: Unread[] }, to: Entity | Cause): void {
  to.notes.push(...from.notes);
  const end = 'number' in to ? linesOfEntity(to).length : linesBeneath(to).length;
  to.unread.push(...from.unread.map(({ lines }) => ({ at: end, lines })));
}

function remove<Value>(list: Value[], unwanted: (value: Value) => boolean): void {
  for (let i = list.length - 1; i >= 0; i--) if (unwanted(list[i]!)) list.splice(i, 1);
}
