import { assumptionsOf, DISMISSIBLE, entity as newEntity, isNecessity, numbered, ROLES } from '../model.ts';
import type { Dismissible, Elsewhere, Entity, Id, Relation, Role, State } from '../model.ts';
import { breakAssumption } from './assumption.ts';
import { addCause, removeCitations } from './cause.ts';
import { refuse } from './draft.ts';
import type { Draft } from './draft.ts';
import { place } from './position.ts';
import { day, oneLine, words } from './text.ts';

/** A position to be given to a new or restored part. */
export interface At {
  id: Id;
  x: number;
  y: number;
}

/**
 * Creates an entity, already placed and connected if asked for.
 * It takes the next number; a connection whose other end is gone is left out.
 */
export function createEntity(
  draft: Draft,
  args: {
    id: Id;
    text: string;
    role?: Role;
    at?: At;
    /** Entities that cause the new one, each with the ID of the new cause. */
    causes?: { id: Id; entity: Id }[];
    /** The effect or group that the new entity causes, with the ID of the new cause. */
    causeOf?: { id: Id; owner: Id };
    /** The assumption that the new injection breaks, with the ID of that relation. */
    breaks?: { id: Id; assumption: Id };
  },
): void {
  if (args.role !== undefined && !ROLES[draft.tree.kind].includes(args.role)) refuse('not allowed');
  const number = draft.nextNumber(args.role === 'INJECTION' ? 'i' : '');
  const created = newEntity({ id: draft.claim(args.id), number, text: oneLine(args.text) });
  if (args.role !== undefined) created.role = args.role;
  draft.add(created);
  if (args.at !== undefined) place(draft, { ...args.at, of: args.id });
  for (const { id, entity } of args.causes ?? []) {
    if (draft.has(entity)) addCause(draft, { id, owner: args.id, entity });
  }
  if (args.causeOf !== undefined && (draft.has(args.causeOf.owner) || draft.findCause(args.causeOf.owner))) {
    addCause(draft, { ...args.causeOf, entity: args.id });
  }
  if (args.breaks !== undefined && draft.hasAssumption(args.breaks.assumption)) breakAssumption(draft, { ...args.breaks, injection: args.id });
}

const ABOUT_WORDING: readonly Dismissible[] = ['joined ideas', 'missing solution', 'worded as action'];

/** A new wording is questioned afresh. */
export function setText(draft: Draft, args: { entity: Id; text: string }): void {
  const entity = draft.entity(args.entity);
  const text = oneLine(args.text);
  if (text === entity.text) return;
  entity.text = text;
  entity.dismissed = entity.dismissed.filter((question) => !ABOUT_WORDING.includes(question));
}

/** Injections are numbered apart and a number is permanent, so no role leads into or out of `INJECTION`. */
export function setRole(draft: Draft, args: { entity: Id; role: Role | null }): void {
  const entity = draft.entity(args.entity);
  if (args.role !== null && !ROLES[draft.tree.kind].includes(args.role)) refuse('not allowed');
  if ((entity.role === 'INJECTION') !== (args.role === 'INJECTION')) refuse('not allowed');
  set(entity, 'role', args.role);
}

/** Like `setRole` for several entities; those that are gone are left out. */
export function setRoles(draft: Draft, args: { entities: Id[]; role: Role | null }): void {
  for (const entity of present(draft, args.entities)) setRole(draft, { entity, role: args.role });
}

/** `null` returns the entity to its default state. */
export function setState(draft: Draft, args: { entity: Id; state: State | null }): void {
  set(draft.entity(args.entity), 'state', args.state === null ? null : checked(draft, args.state));
}

/** Like `setState` for several entities, as when a preview of an impact is accepted; those that are gone are left out. */
export function setStates(draft: Draft, args: { entities: Id[]; state: State | null }): void {
  for (const entity of present(draft, args.entities)) setState(draft, { entity, state: args.state });
}

export function setDraft(draft: Draft, args: { entity: Id; draft: boolean }): void {
  draft.entity(args.entity).draft = args.draft;
}

/** Like `setDraft` for several entities; those that are gone are left out. */
export function setDrafts(draft: Draft, args: { entities: Id[]; draft: boolean }): void {
  for (const entity of present(draft, args.entities)) setDraft(draft, { entity, draft: args.draft });
}

export function setCriticalCause(draft: Draft, args: { entity: Id; criticalCause: boolean }): void {
  draft.entity(args.entity).criticalCause = args.criticalCause;
}

/** Like `setCriticalCause` for several entities; those that are gone are left out. */
export function setCriticalCauses(draft: Draft, args: { entities: Id[]; criticalCause: boolean }): void {
  for (const entity of present(draft, args.entities)) setCriticalCause(draft, { entity, criticalCause: args.criticalCause });
}

/** Says whether the effort is concentrated on the entities; those that are gone are left out. Another Schwerpunkt stays one, because the author is asked which it is. */
export function setSchwerpunkt(draft: Draft, args: { entities: Id[]; schwerpunkt: boolean }): void {
  for (const entity of present(draft, args.entities)) draft.entity(entity).schwerpunkt = args.schwerpunkt;
}

/** Says which system the entities belong to, or that it is the one the tree is about; those that are gone are left out. */
export function setSystems(draft: Draft, args: { entities: Id[]; system: string | null }): void {
  const system = args.system === null ? null : words(args.system);
  for (const entity of present(draft, args.entities)) set(draft.entity(entity), 'system', system);
}

/** Says whether the entities are also needed for something that the tree does not show; those that are gone are left out. */
export function setServesMore(draft: Draft, args: { entities: Id[]; servesMore: boolean }): void {
  for (const entity of present(draft, args.entities)) draft.entity(entity).servesMore = args.servesMore;
}

export function setOwner(draft: Draft, args: { entity: Id; owner: string | null }): void {
  set(draft.entity(args.entity), 'owner', args.owner === null ? null : words(args.owner));
}

export function setDue(draft: Draft, args: { entity: Id; due: string | null }): void {
  set(draft.entity(args.entity), 'due', args.due === null ? null : day(args.due));
}

export function addLink(draft: Draft, args: { entity: Id; link: string }): void {
  include(draft.entity(args.entity).links, words(args.link));
}

export function removeLink(draft: Draft, args: { entity: Id; link: string }): void {
  exclude(draft.entity(args.entity).links, words(args.link));
}

export function addReservation(draft: Draft, args: { entity: Id; reservation: string }): void {
  include(draft.entity(args.entity).reservations, words(args.reservation));
}

export function removeReservation(draft: Draft, args: { entity: Id; reservation: string }): void {
  exclude(draft.entity(args.entity).reservations, words(args.reservation));
}

/** Keeps a question about an entity from being asked; one about mutual causes can be dismissed on either of the two. */
export function dismissQuestion(draft: Draft, args: { entity: Id; question: Dismissible }): void {
  if (!DISMISSIBLE.includes(args.question)) refuse('not allowed');
  include(draft.entity(args.entity).dismissed, args.question);
}

export function reopenQuestion(draft: Draft, args: { entity: Id; question: Dismissible }): void {
  exclude(draft.entity(args.entity).dismissed, args.question);
}

/** Relates an entity to one in another tree. */
export function addRelation(
  draft: Draft,
  args: { id: Id; entity: Id; kind: 'same as' | 'mirrors' | 'violates' | 'satisfies'; to: Elsewhere },
): void {
  const entity = draft.entity(args.entity);
  const relations = args.kind === 'same as' ? entity.sameAs : entity[args.kind];
  const { file, number } = args.to;
  if (!/^[^\]|#\n]+$/.test(file) || !/^i?[1-9]\d{0,8}$/.test(number)) refuse('not allowed');
  if (relations.some(({ to }) => to.file === file && to.number === number)) refuse('already there');
  relations.push(relation(draft.claim(args.id), { file, number }));
}

/** Records a conflict between two entities, on the first of them. */
export function addConflict(draft: Draft, args: { id: Id; entity: Id; with: Id }): void {
  draft.citable(args.with);
  const entity = draft.entity(args.entity);
  if (args.entity === args.with) refuse('not allowed');
  const recorded = (from: Entity, to: Id) => from.conflictsWith.some((conflict) => conflict.to === to);
  if (recorded(entity, args.with) || recorded(draft.entity(args.with), args.entity)) refuse('already there');
  entity.conflictsWith.push(relation(draft.claim(args.id), args.with));
}

/** Removes a conflict or a relation to another tree. */
export function removeRelation(draft: Draft, args: { relation: Id }): void {
  const { relation: found, siblings } = draft.relation(args.relation);
  siblings.splice(siblings.indexOf(found), 1);
}

/** Gives the next number to an entity that shares its own with another, as after two devices made one each. */
export function renumber(draft: Draft, args: { entity: Id }): void {
  const entity = draft.entity(args.entity);
  if (numbered(draft.tree, entity.number).length < 2) refuse('not allowed');
  entity.number = draft.nextNumber(entity.number.startsWith('i') ? 'i' : '');
}

/** Takes an entity off the canvas; everything it says and everything that cites it stays. */
export function archiveEntity(draft: Draft, args: { entity: Id; state?: State }): void {
  if (draft.isArchived(args.entity)) refuse('already there');
  const entity = draft.entity(draft.citable(args.entity));
  if (args.state !== undefined) entity.state = checked(draft, args.state);
  const { tree } = draft;
  tree.entities.splice(tree.entities.indexOf(entity), 1);
  tree.archive.push(entity);
  tree.positions = tree.positions.filter(({ of }) => of !== args.entity);
}

export function restoreEntity(draft: Draft, args: { entity: Id; at?: At }): void {
  const entity = draft.entity(draft.citable(args.entity));
  if (!draft.isArchived(args.entity)) refuse('already there');
  const { tree } = draft;
  tree.archive.splice(tree.archive.indexOf(entity), 1);
  tree.entities.push(entity);
  if (args.at !== undefined) place(draft, { ...args.at, of: args.entity });
}

/** Removes an entity that never said anything, with every citation of it; its number is not used again. */
export function discardEntity(draft: Draft, args: { entity: Id }): void {
  if (draft.entity(args.entity).text !== '') refuse('not allowed');
  erase(draft, args.entity);
}

/** Removes entities whatever they say, living or archived, with every citation of them, as if they had never been there; those that are gone are left out. */
export function deleteEntities(draft: Draft, args: { entities: Id[] }): void {
  for (const entity of present(draft, args.entities)) erase(draft, entity);
}

function erase(draft: Draft, erased: Id): void {
  const { tree } = draft;
  removeCitations(draft, erased);
  for (const { id, conflictsWith } of [...tree.entities, ...tree.archive]) {
    if (!conflictsWith.some(({ to }) => to === erased)) continue;
    const citing = draft.entity(id);
    citing.conflictsWith = citing.conflictsWith.filter(({ to }) => to !== erased);
  }
  for (const entity of [...tree.entities, ...tree.archive]) {
    const isBroken = assumptionsOf(entity).some(({ brokenBy }) => brokenBy.some(({ to }) => to === erased));
    if (!isBroken) continue;
    for (const assumption of assumptionsOf(draft.entity(entity.id))) assumption.brokenBy = assumption.brokenBy.filter(({ to }) => to !== erased);
  }
  for (const { id, about } of tree.notes) {
    if (about.includes(erased)) draft.freeNote(id).about = about.filter((entityId) => entityId !== erased);
  }
  tree.positions = tree.positions.filter(({ of }) => of !== erased);
  tree.entities = tree.entities.filter(({ id }) => id !== erased);
  tree.archive = tree.archive.filter(({ id }) => id !== erased);
}

/** Those of the entities that are still there; an edit on none is refused. */
function present(draft: Draft, entities: Id[]): Id[] {
  const found = entities.filter((id) => draft.has(id));
  return found.length === 0 ? refuse('gone') : found;
}

function relation<Target>(id: Id, to: Target): Relation<Target> {
  return { id, to, notes: [], unread: [] };
}

function checked({ tree }: Draft, { value, date, by, reason }: State): State {
  if (value === 'not needed' && !isNecessity(tree.kind)) refuse('not allowed');
  const state: State = { value };
  if (date !== undefined) state.date = day(date);
  if (by !== undefined) state.by = by.includes(':') ? refuse('not allowed') : words(by);
  if (reason !== undefined) state.reason = words(reason);
  return state;
}

function set<Key extends 'role' | 'state' | 'system' | 'owner' | 'due'>(
  entity: Entity,
  key: Key,
  value: NonNullable<Entity[Key]> | null,
): void {
  if (value === null) delete entity[key];
  else entity[key] = value;
}

function include<Text extends string>(list: Text[], text: Text): void {
  if (list.includes(text)) refuse('already there');
  list.push(text);
}

function exclude<Text extends string>(list: Text[], text: Text): void {
  const index = list.indexOf(text);
  if (index === -1) refuse('gone');
  list.splice(index, 1);
}
