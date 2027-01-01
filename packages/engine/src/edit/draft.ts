import { equal, loose } from '../difference.ts';
import type { Loose, Section } from '../difference.ts';
import { idsOf } from '../identity.ts';
import { linesBeneath, linesOfEntity } from '../lines.ts';
import { assumptionsOf, inFileOrder, ZONES } from '../model.ts';
import type { Assumption, Cause, Citation, Conflict, Curve, Entity, FreeNote, Id, Note, Position, Relation, Tree, Unread, Zone, ZoneList } from '../model.ts';

export type Refusal =
  /** What the edit is about is no longer in the tree. */
  | 'gone'
  /** The ID for a new part is already used, as when the same edit runs twice. */
  | 'in use'
  /** An entity would be its own direct cause. */
  | 'own cause'
  /** What the edit would reverse was changed since, or something else now relies on it. */
  | 'changed'
  /** The tree already says this. */
  | 'already there'
  /** Another entity or note has the same number, so the file could not tell which of them is meant. */
  | 'repeated number'
  /** The arguments make no sense for this kind of part. */
  | 'not allowed';

/** Thrown by an edit that cannot run; the whole edit is then skipped. */
export class Refused extends Error {
  readonly reason: Refusal;

  constructor(reason: Refusal) {
    super(reason);
    this.reason = reason;
  }
}

export function refuse(reason: Refusal): never {
  throw new Refused(reason);
}

/** A cause and where it stands. */
export interface FoundCause {
  cause: Cause;
  /** The list it is in, which belongs to `owner`. */
  siblings: Cause[];
  owner: Id;
  effect: Entity;
}

/**
 * What an edit changes.
 * The tree it was made from stays as it was, and every entity, note, position and curve not asked for is shared with it.
 */
export class Draft {
  readonly tree: Tree;
  readonly #before: Tree;
  readonly #open = new Map<Id, Entity>();
  readonly #unread = new Map<Section, Unread[]>();
  readonly #replaced = new Set<Zone>();
  #ids: Set<Id> | undefined;

  constructor(before: Tree) {
    this.#before = before;
    this.tree = {
      ...before,
      entities: [...before.entities],
      archive: [...before.archive],
      notes: [...before.notes],
      positions: [...before.positions],
      curves: [...before.curves],
      zones: { ...before.zones },
    };
  }

  /** Claims the ID of a new part. */
  claim(id: Id): Id {
    this.#ids ??= idsOf(this.#before);
    if (id === '' || this.#ids.has(id)) refuse('in use');
    this.#ids.add(id);
    return id;
  }

  /** Takes the next number for an entity, an injection (`i`) or a free note (`n`). */
  nextNumber(sequence: '' | 'i' | 'n'): string {
    const { tree } = this;
    if (sequence === '') return String(tree.next++);
    if (sequence === 'i') return `i${tree.nextInjection++}`;
    return `n${Math.max(0, ...tree.notes.map(({ number }) => Number(number.slice(1)))) + 1}`;
  }

  has(entity: Id): boolean {
    return [...this.tree.entities, ...this.tree.archive].some(({ id }) => id === entity);
  }

  /** Refuses an entity or free note that the file cannot cite. */
  citable(id: Id): Id {
    const { entities, archive, notes } = this.tree;
    const all = [...entities, ...archive, ...notes];
    const cited = all.find((part) => part.id === id) ?? refuse('gone');
    if (all.some((part) => part !== cited && part.number === cited.number)) refuse('repeated number');
    return id;
  }

  isArchived(entity: Id): boolean {
    return this.tree.archive.some(({ id }) => id === entity);
  }

  /** The entity, living or archived, free to be changed. */
  entity(id: Id): Entity {
    const already = this.#open.get(id);
    if (already !== undefined) return already;
    for (const list of [this.tree.entities, this.tree.archive]) {
      const index = list.findIndex((entity) => entity.id === id);
      if (index === -1) continue;
      const open = copy(list[index]!);
      list[index] = open;
      this.#open.set(id, open);
      return open;
    }
    return refuse('gone');
  }

  add(entity: Entity): void {
    this.tree.entities.push(entity);
    this.#open.set(entity.id, entity);
  }

  cause(id: Id): FoundCause {
    return this.findCause(id) ?? refuse('gone');
  }

  findCause(id: Id): FoundCause | undefined {
    const search = (effect: Entity, owner: Id, siblings: Cause[]): FoundCause | undefined => {
      for (const cause of siblings) {
        if (cause.id === id) return { cause, siblings, owner, effect };
        const deeper = 'members' in cause ? search(effect, cause.id, cause.members) : undefined;
        if (deeper !== undefined) return deeper;
      }
      return undefined;
    };
    for (const entity of [...this.tree.entities, ...this.tree.archive]) {
      if (search(entity, entity.id, entity.causes) === undefined) continue;
      const open = this.entity(entity.id);
      return search(open, open.id, open.causes);
    }
    return undefined;
  }

  relation(id: Id): { relation: Relation<unknown>; siblings: Relation<unknown>[] } {
    for (const entity of [...this.tree.entities, ...this.tree.archive]) {
      if (!relationsWithin(entity).flat().some((relation) => relation.id === id)) continue;
      for (const siblings of relationsWithin(this.entity(entity.id))) {
        const relation = siblings.find((candidate) => candidate.id === id);
        if (relation !== undefined) return { relation, siblings };
      }
    }
    return refuse('gone');
  }

  /** What something can be assumed behind: an entity that is required, or a conflict. */
  assumable(id: Id): Citation | Conflict {
    const cause = this.findCause(id)?.cause;
    if (cause !== undefined) return cause.kind === 'entity' ? cause : refuse('not allowed');
    for (const { id: entity, conflictsWith } of [...this.tree.entities, ...this.tree.archive]) {
      if (conflictsWith.some((conflict) => conflict.id === id)) return this.entity(entity).conflictsWith.find((conflict) => conflict.id === id)!;
    }
    this.relation(id);
    return refuse('not allowed');
  }

  hasAssumption(id: Id): boolean {
    return [...this.tree.entities, ...this.tree.archive].some((entity) => assumptionsOf(entity).some((assumption) => assumption.id === id));
  }

  /** The assumption, free to be changed, and what it stands beneath. */
  assumption(id: Id): { assumption: Assumption; on: Citation | Conflict } {
    for (const entity of [...this.tree.entities, ...this.tree.archive]) {
      if (!assumptionsOf(entity).some((assumption) => assumption.id === id)) continue;
      const open = this.entity(entity.id);
      for (const on of [...open.causes, ...open.conflictsWith]) {
        const assumption = 'assumptions' in on ? on.assumptions?.find((one) => one.id === id) : undefined;
        if (assumption !== undefined) return { assumption, on: on as Citation | Conflict };
      }
    }
    return refuse('gone');
  }

  isFreeNote(id: Id): boolean {
    return this.tree.notes.some((note) => note.id === id);
  }

  /** The note, free to be changed. */
  freeNote(id: Id): FreeNote {
    return opened(this.tree.notes, id);
  }

  /** Whatever a note can be attached to. */
  notesOn(id: Id): Note[] {
    if (this.has(id)) return this.entity(id).notes;
    return (this.findCause(id)?.cause ?? this.relation(id).relation).notes;
  }

  /** The attached note and the list it is in. */
  attachedNote(id: Id): { note: Note; siblings: Note[] } {
    for (const entity of [...this.tree.entities, ...this.tree.archive]) {
      if (!notesWithin(entity).some((notes) => notes.some((note) => note.id === id))) continue;
      for (const siblings of notesWithin(this.entity(entity.id))) {
        const note = siblings.find((candidate) => candidate.id === id);
        if (note !== undefined) return { note, siblings };
      }
    }
    return refuse('gone');
  }

  /** The position, free to be changed. */
  position(id: Id): Position {
    return opened(this.tree.positions, id);
  }

  /** The area or boundary, free to be changed. */
  curve(id: Id): Curve {
    return opened(this.tree.curves, id);
  }

  /** The names in a zone, free to be changed. */
  zone(zone: Zone): ZoneList {
    const { zones } = this.tree;
    if (zones[zone] === this.#before.zones[zone]) zones[zone] = copy(zones[zone]);
    return zones[zone];
  }

  /** Gives a zone new names, together with the places of its unread lines among them. */
  replaceZone(zone: Zone, list: ZoneList): void {
    this.tree.zones[zone] = list;
    this.#replaced.add(zone);
  }

  /** Moves the unread lines of a section, if they and the parts they are to follow are still there. */
  moveUnread(section: Section, from: Loose[], to: Loose[]): void {
    if (!equal(loose(this.#before, section), from)) return;
    const ids = this.tree[section].map(({ id }) => id);
    if (!to.every(({ after }) => after === null || ids.includes(after))) return;
    this.#unread.set(section, to.map(({ after, lines }) => ({ at: after === null ? 0 : ids.indexOf(after) + 1, lines })));
  }

  /** The changed tree, with each unread line still after the line it followed. */
  finish(): Tree {
    const before = this.#before;
    const { tree } = this;
    for (const entity of [...before.entities, ...before.archive]) {
      const open = this.#open.get(entity.id);
      if (open !== undefined) follow(entity, open);
    }
    for (const zone of ZONES) {
      const [earlier, now] = [before.zones[zone], tree.zones[zone]];
      if (now === earlier || this.#replaced.has(zone)) continue;
      now.unread = reanchor(now.unread, earlier.names, now.names, true);
    }
    const names = (parts: { id: Id }[]) => parts.map(({ id }) => id);
    const section = (part: Section) =>
      this.#unread.get(part) ?? reanchor(tree.unread[part], names(before[part]), names(tree[part]), true);
    return {
      ...tree,
      positions: inFileOrder(tree),
      unread: {
        ...tree.unread,
        entities: section('entities'),
        archive: section('archive'),
        notes: section('notes'),
      },
    };
  }
}

/** Puts a copy of a part in its place and returns it. */
function opened<Part extends { id: Id }>(list: Part[], id: Id): Part {
  const index = list.findIndex((part) => part.id === id);
  return index === -1 ? refuse('gone') : (list[index] = copy(list[index]!));
}

function copy<Value>(value: Value): Value {
  if (Array.isArray(value)) return value.map(copy) as Value;
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, copy(inner)])) as Value;
}

/** Every list of relations that an entity or an assumption beneath it has. */
function relationsWithin(entity: Entity): Relation<unknown>[][] {
  const { sameAs, mirrors, violates, satisfies, conflictsWith } = entity;
  return [sameAs, mirrors, violates, satisfies, conflictsWith, ...assumptionsOf(entity).map(({ brokenBy }) => brokenBy)];
}

function ownersWithin(entity: Entity): (Cause | Relation<unknown> | Assumption)[] {
  const causes = (all: Cause[]): Cause[] =>
    all.flatMap((cause) => ('members' in cause ? [cause, ...causes(cause.members)] : [cause]));
  return [...relationsWithin(entity).flat(), ...causes(entity.causes), ...assumptionsOf(entity)];
}

function notesWithin(entity: Entity): Note[][] {
  return [entity.notes, ...ownersWithin(entity).flatMap((owner) => ('notes' in owner ? [owner.notes] : []))];
}

function follow(before: Entity, after: Entity): void {
  after.unread = reanchor(after.unread, linesOfEntity(before), linesOfEntity(after), false);
  const earlier = new Map(ownersWithin(before).map((owner) => [owner.id, owner]));
  for (const owner of ownersWithin(after)) {
    const same = earlier.get(owner.id);
    const lines = linesBeneath(owner);
    owner.unread = reanchor(owner.unread, same === undefined ? lines : linesBeneath(same), lines, false);
  }
}

/**
 * Moves unread lines to stand after the same line as before, or after the nearest one above it that is left.
 * Lines that come to stand together become one piece, as they would when read from the file.
 */
export function reanchor(unread: Unread[], before: string[], after: string[], atMargin: boolean): Unread[] {
  const pieces = new Map<number, string[]>();
  for (const { at, lines } of unread) {
    let anchor = Math.min(at, before.length) - 1;
    while (anchor >= 0 && !after.includes(before[anchor]!)) anchor--;
    const place = anchor < 0 ? 0 : after.indexOf(before[anchor]!) + 1;
    const piece = pieces.get(place);
    if (piece === undefined) pieces.set(place, [...lines]);
    else piece.push(...(atMargin || !/^\s*-( |$)/.test(lines[0] ?? '') ? [''] : []), ...lines);
  }
  return [...pieces].map(([at, lines]) => ({ at, lines })).sort((a, b) => a.at - b.at);
}
