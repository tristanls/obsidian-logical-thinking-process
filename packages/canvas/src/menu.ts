import { isNecessity, numbered, stateOf } from '@ltp/engine';
import type { Cause, Curve, Edit, Entity, FreeNote, Id, Role, State, Tree, TreeKind } from '@ltp/engine';
import type { Purpose } from './colors.ts';
import { findCause } from './parts.ts';
import { canPaste } from './paste.ts';
import { canBeOfOthers, canMirror, canSatisfy, canViolate, relationsOf } from './relate.ts';
import type { Kinship } from './relate.ts';
import { QUESTIONS } from './words.ts';

export interface Choice {
  title: string;
  section: 'note' | 'number' | 'role' | 'system' | 'state' | 'mark' | 'cause' | 'reservation' | 'relation' | 'conflict' | 'question' | 'branch' | 'copy' | 'details' | 'curve' | 'new';
  /** It holds already, for every entity that the menu is about. */
  isChecked: boolean;
  /** What comes of it; nothing if that would change nothing. */
  does?: { edit: Edit } | { drop: Entity[] } | { create: Role | undefined } | { tidy: true }
    /** Copies what is selected, or the entities with everything that leads to them. */
    | { copy: 'selected' | 'whole' } | { paste: true }
    /** Asks for the name of the system that the entities belong to. */
    | { system: Entity[] }
    | { reserve: Entity } | { relate: Entity; as: Kinship } | { open: 'frt' } | { conflict: [Entity, Entity] } | { details: true }
    /** Opens a text box for a new note on these parts, or on the empty canvas if there are none. */
    | { note: Id[] }
    /** Opens a text box for the name of an area. */
    | { name: Id }
    /** Opens the color picker for the selected areas and boundaries. */
    | { color: Purpose }
    /** A `?` among the causes of an effect or in a MAG, by the ID of either. */
    | { unknown: Id };
}

const OF_EFFECTS = [{ role: null, title: 'No role' }, { role: 'UDE', title: 'UDE' }, { role: 'DE', title: 'DE' }] as const;
const ROLES: Record<TreeKind, readonly { role: Role | null; title: string }[]> = {
  crt: OF_EFFECTS,
  frt: OF_EFFECTS,
  goal: [{ role: null, title: 'No role' }, { role: 'GOAL', title: 'Goal' }, { role: 'CSF', title: 'Critical success factor' }, { role: 'NC', title: 'Necessary condition' }],
  prt: [{ role: null, title: 'No role' }, { role: 'OBJECTIVE', title: 'Objective' }, { role: 'IO', title: 'Intermediate objective' }, { role: 'OBSTACLE', title: 'Obstacle' }],
  ec: [{ role: null, title: 'No role' }, { role: 'OBJECTIVE', title: 'Objective' }, { role: 'REQUIREMENT', title: 'Requirement' }, { role: 'PREREQUISITE', title: 'Prerequisite' }],
};
const STATES = [{ value: 'holds', title: 'Holds' }, { value: 'planned', title: 'Planned' }, { value: 'dropped', title: 'Dropped…' }] as const;

/** What can be said of the given entities; each choice is at most one edit, so that it is one undo step. */
export function forEntities(tree: Tree, entities: readonly Entity[], today: string): Choice[] {
  /** Entities of which it is true already are left out, so that the date and reason of their state stay. */
  const choice = (
    section: Choice['section'], title: string, isTrue: (entity: Entity) => boolean, does: (others: Entity[]) => NonNullable<Choice['does']>,
  ): Choice => {
    const others = entities.filter((entity) => !isTrue(entity));
    return others.length === 0 ? { section, title, isChecked: true } : { section, title, isChecked: false, does: does(others) };
  };
  const mark = (title: string, isTrue: (entity: Entity) => boolean, edit: (entities: Entity[], value: boolean) => Edit): Choice => {
    const set = choice('mark', title, isTrue, (others) => ({ edit: edit(others, true) }));
    return set.isChecked ? { ...set, does: { edit: edit([...entities], false) } } : set;
  };

  const roles = entities.some(({ role }) => role === 'INJECTION') ? [] : ROLES[tree.kind].map(({ role, title }) =>
    choice('role', title, (entity) => (entity.role ?? null) === role, (others) => ({ edit: { name: 'setRoles', args: { entities: idsOf(others), role } } })),
  );
  const drop = (others: Entity[]): NonNullable<Choice['does']> => ({ drop: others });
  const hold = (value: State['value']) => (others: Entity[]): NonNullable<Choice['does']> => ({
    edit: { name: 'setStates', args: { entities: idsOf(others), state: { value, date: today } } },
  });
  const unstate = (others: Entity[]): NonNullable<Choice['does']> => ({ edit: { name: 'setStates', args: { entities: idsOf(others), state: null } } });
  const isDropped = ({ state }: Entity) => state?.value === 'dropped' || state?.value === 'not needed';
  const defaults = new Set(entities.map(({ state: _, ...unstated }) => stateOf(tree, unstated)));
  const [unstated] = defaults.size === 1 ? defaults : [];
  const isObstacle = entities.every(({ role }) => role === 'OBSTACLE');
  const conditions = (): Choice[] => [
    ...(isObstacle
      ? [
        choice('state', 'Follows what overcomes it', ({ state }) => state === undefined, unstate),
        choice('state', 'Overcome', ({ state }) => state?.value === 'holds', hold('holds')),
      ]
      : [
        choice('state', 'Not met', ({ state }) => state === undefined || state.value === 'planned', unstate),
        choice('state', 'Met', ({ state }) => state?.value === 'holds', hold('holds')),
      ]),
    // Which of the two ways of being dropped is meant is asked for, and can be changed by dropping again.
    { section: 'state', title: 'Dropped…', isChecked: entities.every(isDropped), does: drop([...entities]) },
  ];
  return [
    noteOn(idsOf(entities)),
    ...(entities.length === 1 && numbered(tree, entities[0]!.number).length > 1
      ? [{ section: 'number', title: 'Give a new number', isChecked: false, does: { edit: { name: 'renumber', args: { entity: entities[0]!.id } } } } as const]
      : []),
    ...roles,
    ...(entities.every((entity) => canBeOfOthers(tree, entity)) ? systems(tree, entities) : []),
    ...(isNecessity(tree.kind) ? conditions() : [
      choice('state', unstated === undefined ? 'Not stated' : `Not stated (${unstated})`, ({ state }) => state === undefined, unstate),
      ...STATES.map(({ value, title }) => choice('state', title, ({ state }) => state?.value === value, value === 'dropped' ? drop : hold(value))),
    ]),
    mark('Draft', ({ draft }) => draft, (of, draft) => ({ name: 'setDrafts', args: { entities: idsOf(of), draft } })),
    ...(tree.kind === 'crt'
      ? [mark('Critical cause', ({ criticalCause }) => criticalCause, (of, criticalCause) => ({ name: 'setCriticalCauses', args: { entities: idsOf(of), criticalCause } }))]
      : []),
    ...(tree.kind === 'frt' && entities.every(({ role }) => role === 'INJECTION')
      ? [mark('Schwerpunkt', ({ schwerpunkt }) => schwerpunkt, (of, schwerpunkt) => ({ name: 'setSchwerpunkt', args: { entities: idsOf(of), schwerpunkt } }))]
      : []),
    ...(tree.kind === 'goal'
      ? [mark('Also serves something not shown', ({ servesMore }) => servesMore, (of, servesMore) => ({ name: 'setServesMore', args: { entities: idsOf(of), servesMore } }))]
      : []),
    ...(entities.length === 1 && !isNecessity(tree.kind) ? [unknownIn(entities[0]!.id, entities[0]!.causes)] : []),
    ...(entities.length === 1 ? ofOne(tree, entities[0]!) : []),
    ...(entities.length === 2 ? [conflictOf(entities[0]!, entities[1]!)] : []),
    ...(entities.length === 1
      ? entities[0]!.dismissed.map((question): Choice => ({
        section: 'question', title: `Ask again: ${QUESTIONS[question]}`, isChecked: false,
        does: { edit: { name: 'reopenQuestion', args: { entity: entities[0]!.id, question } } },
      }))
      : []),
    // Tidying arranges what stands beneath an entity, and in a cloud nothing does.
    ...(entities.length === 1 && entities[0]!.causes.length > 0 && tree.kind !== 'ec'
      ? [{ section: 'branch', title: 'Tidy this branch', isChecked: false, does: { tidy: true } } as const]
      : []),
    ...(canPaste(tree) ? copies(entities) : []),
    ...(entities.length === 1 ? [{ section: 'details', title: 'Details…', isChecked: false, does: { details: true } } as const] : []),
  ];
}

/** What can be taken to another tree; where nothing leads to the entities, both would be the same. */
function copies(entities: readonly Entity[]): Choice[] {
  const choice = (title: string, copy: 'selected' | 'whole'): Choice => ({ section: 'copy', title, isChecked: false, does: { copy } });
  return [choice('Copy', 'selected'), ...(entities.some(({ causes }) => causes.length > 0) ? [choice('Copy with everything beneath', 'whole')] : [])];
}

/** The systems that the tree names already, and a way to name another. */
function systems(tree: Tree, entities: readonly Entity[]): Choice[] {
  const named = [...new Set(tree.entities.flatMap(({ system }) => system ?? []))].sort();
  const set = (title: string, system: string | null): Choice => {
    const others = entities.filter((entity) => (entity.system ?? null) !== system);
    return {
      section: 'system', title, isChecked: others.length === 0,
      ...(others.length > 0 && { does: { edit: { name: 'setSystems', args: { entities: idsOf(others), system } } } }),
    };
  };
  return [
    ...(named.length > 0 ? [set('Of this system', null)] : []),
    ...named.map((system) => set(`Of ${system}`, system)),
    { section: 'system', title: 'Of another system…', isChecked: false, does: { system: [...entities] } },
  ];
}

/** What can be changed about the entities of a note that is selected together with some; with several notes, it would not be clear which is meant. */
export function forNotes(notes: readonly FreeNote[], entities: readonly Entity[]): Choice[] {
  const [note] = notes;
  if (note === undefined || notes.length > 1) return [];
  const choice = (title: string, name: 'addAbouts' | 'removeAbouts', of: Entity[]): Choice[] =>
    of.length === 0 ? [] : [{ section: 'note', title, isChecked: false, does: { edit: { name, args: { note: note.id, entities: idsOf(of) } } } }];
  return [
    ...choice('Add to this note', 'addAbouts', entities.filter(({ id }) => !note.about.includes(id))),
    ...choice('Take out of this note', 'removeAbouts', entities.filter(({ id }) => note.about.includes(id))),
  ];
}

/** What can be said of a group by its mark. */
export function forGroup(tree: Tree, group: Id): Choice[] {
  const cause = findCause(tree, group)?.cause;
  return [noteOn([group]), ...(cause !== undefined && 'members' in cause ? [unknownIn(group, cause.members)] : [])];
}

/** What can be done with areas and boundaries; what stands in them stays as it is. */
export function forCurves(curves: readonly Curve[]): Choice[] {
  const [only] = curves;
  const isOne = curves.length === 1 && only !== undefined;
  const choice = (title: string, does: NonNullable<Choice['does']>): Choice => ({ section: 'curve', title, isChecked: false, does });
  return [
    ...(isOne && only.kind === 'area' ? [choice(only.name === '' ? 'Name…' : 'Rename…', { name: only.id })] : []),
    ...(isOne && only.kind === 'area' && only.nameAt !== undefined ? [choice('Let the name find its place', { edit: { name: 'placeAreaName', args: { area: only.id, at: null } } })] : []),
    ...(curves.length > 0 ? [choice('Stroke color…', { color: 'stroke' })] : []),
    ...(curves.some(({ kind }) => kind === 'area') ? [choice('Background color…', { color: 'background' })] : []),
    ...(isOne ? [choice(only.kind === 'area' ? 'Remove this area' : 'Remove this line', { edit: { name: 'removeCurve', args: { curve: only.id } } })] : []),
  ];
}

function noteOn(parts: Id[]): Choice {
  return { section: 'note', title: 'Add a note…', isChecked: false, does: { note: parts } };
}

/** Whether a `?` stands directly among the causes; one inside a group says nothing about the causes beside it. */
function unknownIn(owner: Id, causes: readonly Cause[]): Choice {
  const unknown = causes.find(({ kind }) => kind === 'unknown');
  return {
    section: 'cause', title: QUESTIONS['unknown cause'], isChecked: unknown !== undefined,
    does: unknown === undefined ? { unknown: owner } : { edit: { name: 'removeCause', args: { cause: unknown.id } } },
  };
}

/** What an entity is related to, and the doubts about it; a mirror is written only in the FRT, so a CRT leads there. */
function ofOne(tree: Tree, entity: Entity): Choice[] {
  const choice = (section: Choice['section'], title: string, does: NonNullable<Choice['does']>): Choice => ({ section, title, isChecked: false, does });
  const { role, reservations } = entity;
  return [
    choice('reservation', 'Add a reservation…', { reserve: entity }),
    ...reservations.map((reservation) =>
      choice('reservation', `Remove the reservation: ${short(reservation)}`, { edit: { name: 'removeReservation', args: { entity: entity.id, reservation } } })),
    ...(canMirror(tree, entity) ? [choice('relation', 'Mirrors…', { relate: entity, as: 'mirrors' })] : []),
    ...(canViolate(tree, entity) ? [choice('relation', 'Violates…', { relate: entity, as: 'violates' })] : []),
    ...(canSatisfy(tree, entity) ? [choice('relation', 'Satisfies…', { relate: entity, as: 'satisfies' })] : []),
    ...(tree.kind === 'crt' && role === 'UDE' ? [choice('relation', 'Go to the FRT…', { open: 'frt' })] : []),
    choice('relation', 'Same as…', { relate: entity, as: 'same as' }),
    ...relationsOf(entity).map(({ id, word, to }) => choice('relation', `Remove: ${word} ${to.file} ${to.number}`, { edit: { name: 'removeRelation', args: { relation: id } } })),
  ];
}

/** Whether two entities conflict, whichever of them states it. */
function conflictOf(one: Entity, other: Entity): Choice {
  const stated = one.conflictsWith.find(({ to }) => to === other.id) ?? other.conflictsWith.find(({ to }) => to === one.id);
  return {
    section: 'conflict', title: 'In conflict', isChecked: stated !== undefined,
    does: stated === undefined ? { conflict: [one, other] } : { edit: { name: 'removeRelation', args: { relation: stated.id } } },
  };
}

/** A text cut to what a menu has room for. */
function short(text: string): string {
  return text.length <= 40 ? text : `${text.slice(0, 39).trimEnd()}…`;
}

/** What can be made on the empty canvas; an injection only here, because no other entity can become one. What was copied in another tree comes first. */
export function forCanvas(tree: Tree, hasCopied = false): Choice[] {
  const { kind } = tree;
  const make = (title: string, role?: Role): Choice => ({ section: 'new', title, isChecked: false, does: { create: role } });
  const note: Choice = { section: 'new', title: 'New note', isChecked: false, does: { note: [] } };
  if (kind === 'goal') return [make('New goal', 'GOAL'), make('New critical success factor', 'CSF'), make('New necessary condition', 'NC'), make('New entity'), note];
  if (kind === 'prt') return [make('New intermediate objective', 'IO'), make('New obstacle', 'OBSTACLE'), make('New objective', 'OBJECTIVE'), note];
  if (kind === 'ec') return [make('New injection', 'INJECTION'), make('New prerequisite', 'PREREQUISITE'), make('New requirement', 'REQUIREMENT'), make('New objective', 'OBJECTIVE'), note];
  const pasting: Choice = { section: 'copy', title: 'Paste', isChecked: false, does: { paste: true } };
  return [...(hasCopied ? [pasting] : []), make('New entity'), make('New UDE', 'UDE'), make('New DE', 'DE'), ...(kind === 'frt' ? [make('New injection', 'INJECTION')] : []), note];
}

/** Drops entities, once the author was asked for the reason. */
export function dropWith(entities: readonly Entity[], reason: string, today: string, value: 'dropped' | 'not needed' = 'dropped'): Edit {
  const state: State = { value, date: today, ...(reason.trim() !== '' && { reason }) };
  return { name: 'setStates', args: { entities: idsOf(entities), state } };
}

function idsOf(entities: readonly Entity[]): string[] {
  return entities.map(({ id }) => id);
}
