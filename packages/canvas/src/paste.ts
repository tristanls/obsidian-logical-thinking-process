import { compareNumbers, isNecessity, numbered } from '@ltp/engine';
import type { Cause, Edit, Entity, Id, NewCause, Note, Tree } from '@ltp/engine';
import { BESIDE, isBox } from './around.ts';
import type { Box } from './around.ts';
import { heightOf, widthOf } from './drawing.ts';
import type { Drawing, Point } from './drawing.ts';
import type { Rectangle } from './curve.ts';
import type { Part } from './parts.ts';

/** What the line that names the original adds to the height of a box, and a little room beneath it. */
const NAMED = 30;

/** The note that a tree is in, among the other notes. */
export interface Home {
  path: string;
  /** What a link in this note calls another. */
  linkTo: (path: string) => string;
  /** The note that a link in this one leads to. */
  pathOf: (link: string) => string | undefined;
}

/** A part of a tree that was copied, with the tree as it was then. */
export interface Clip {
  tree: Tree;
  /** The note that the tree is in. */
  path: string;
  entities: ReadonlySet<Id>;
  notes: ReadonlySet<Id>;
  places: (Rectangle & { of: Id })[];
}

/** Whether parts of the tree can be copied, and parts of others pasted into it: where any one cause is enough. */
export const canPaste = ({ kind }: Tree): boolean => !isNecessity(kind);

/** Copies the selected entities and notes, or the entities with everything that leads to them. */
export function copy(tree: Tree, drawing: Drawing, heights: ReadonlyMap<string, number>, parts: readonly Part[], path: string, isWhole = false): Clip | { refused: string } {
  if (!canPaste(tree)) return { refused: 'Only parts of a CRT or an FRT can be copied.' };
  const shapes = new Set(parts.flatMap((part) => ('shape' in part ? [part.shape] : [])));
  const selected = drawing.shapes.filter(isBox).filter(({ id }) => shapes.has(id));
  if (selected.length === 0) return { refused: 'Select the entities to copy.' };
  const of = (kind: Box['kind']) => new Set(selected.filter((box) => box.kind === kind).map((box) => box.of));
  const chosen = of('entity');
  const entities = isWhole ? beneath(tree, chosen) : chosen;
  // What is only led to has no appearance of its own among the selected ones.
  const boxes = drawing.shapes.filter(isBox).filter((box) => shapes.has(box.id) || (box.kind === 'entity' && entities.has(box.of) && !chosen.has(box.of)));
  return {
    tree, path, entities, notes: of('note'),
    places: boxes.map((box) => ({ of: box.of, x: box.x, y: box.y, width: widthOf(box), height: heightOf(box, heights) })),
  };
}

/** What a paste comes to. */
export interface Pasted {
  edit: Edit;
  /** The new appearances. */
  places: Id[];
  /** What they cover together. */
  around: Rectangle;
  /** What the author may not expect. */
  told?: string;
}

/**
 * Adds what was copied around the given place, or around what is there of it already, and beside everything else.
 * An entity whose original is in the tree already is not added again; the new ones are connected to it as their originals are.
 */
export function paste(tree: Tree, drawing: Drawing, heights: ReadonlyMap<string, number>, clip: Clip, home: Home, middle: Point, newId: () => Id): Pasted | { refused: string; present?: Id[] } {
  if (!canPaste(tree)) return { refused: 'Only a CRT or an FRT can take what was copied.' };
  if (clip.path === home.path) return { refused: 'This was copied from the same tree. Ctrl/Cmd+D shows an entity in a second place.' };
  const counterparts = new Map<Id, Id>();
  for (const { id, number } of clip.tree.entities) {
    const there = tree.entities.find(({ sameAs }) => sameAs.some(({ to }) => to.number === number && home.pathOf(to.file) === clip.path));
    if (there !== undefined && numbered(clip.tree, number).length === 1 && numbered(tree, there.number).length === 1) counterparts.set(id, there.id);
  }
  const copied = clip.tree.entities.filter(({ id }) => clip.entities.has(id));
  const added = copied.filter(({ id }) => !counterparts.has(id)).sort((a, b) => compareNumbers(a.number, b.number));
  const notes = clip.tree.notes.filter(({ id, text }) => clip.notes.has(id) && !tree.notes.some((note) => note.text === text));
  if (added.length + notes.length === 0) return { refused: 'All of this is in the tree already.', present: copied.map(({ id }) => counterparts.get(id)!) };
  for (const { id } of added) counterparts.set(id, newId());
  const isNew = new Set(added.map(({ id }) => counterparts.get(id)!));

  const again = (said: readonly Note[]) => said.map(({ text }) => ({ id: newId(), text }));
  const file = home.linkTo(clip.path);
  const boxes = clip.places.filter(({ of }) => notes.some(({ id }) => id === of) || isNew.has(counterparts.get(of) ?? ''));
  const { x, y, right, bottom } = spanOf(boxes);
  const [known] = clip.places.flatMap((place) => {
    const box = isNew.has(counterparts.get(place.of) ?? '') ? undefined : drawing.shapes.filter(isBox).find(({ of }) => of === counterparts.get(place.of));
    return box === undefined ? [] : [{ x: box.x - place.x, y: box.y - place.y }];
  });
  const by = clear(drawing, heights, boxes, known ?? { x: middle.x - (x + right) / 2, y: middle.y - (y + bottom) / 2 });
  const places = new Map<Id, { id: Id; x: number; y: number }[]>();
  for (const box of boxes) places.set(box.of, [...(places.get(box.of) ?? []), { id: newId(), x: box.x + by.x, y: box.y + by.y }]);

  const followed = clip.tree.entities.flatMap((effect) => causesOf(tree, effect, counterparts, isNew, newId));
  const conflicts = clip.tree.entities.flatMap(({ id, conflictsWith }) => conflictsWith.flatMap((conflict) => {
    const [one, other] = [counterparts.get(id), counterparts.get(conflict.to)];
    return one !== undefined && other !== undefined && one !== other && (isNew.has(one) || isNew.has(other)) ? [{ id: newId(), entity: one, with: other, notes: again(conflict.notes) }] : [];
  }));
  const shortened = followed.reduce((sum, { shortened }) => sum + shortened, 0);
  const present = copied.length - added.length;
  const told = [
    ...(present > 0 ? [`${present} of the entities ${present === 1 ? 'was' : 'were'} here already and ${present === 1 ? 'is' : 'are'} not added again.`] : []),
    ...(shortened > 0 ? [`${shortened === 1 ? 'One AND has' : `${shortened} ANDs have`} fewer causes here than in the original, because not all of them were copied.`] : []),
  ].join(' ');
  return {
    edit: {
      name: 'pasteEntities',
      args: {
        entities: added.map(({ id, number, text, role, state, draft, notes: said }) => ({
          id: counterparts.get(id)!, text, draft, notes: again(said), sameAs: { id: newId(), to: { file, number } }, places: places.get(id) ?? [],
          ...(role !== undefined && { role }), ...(state !== undefined && { state }),
        })),
        causes: followed.map(({ owner, cause, joins }) => ({ owner, cause, joins })),
        conflicts,
        notes: notes.map(({ id, text, about }) => ({ id: newId(), text, about: about.flatMap((one) => counterparts.get(one) ?? []), places: places.get(id) ?? [] })),
      },
    },
    places: [...places.values()].flat().map(({ id }) => id),
    around: { x: x + by.x, y: y + by.y, width: right - x, height: bottom - y },
    ...(told !== '' && { told }),
  };
}

/** The entities and everything that leads to them. */
function beneath({ entities }: Tree, from: ReadonlySet<Id>): Set<Id> {
  const causes = new Map(entities.map((entity) => [entity.id, entity.causes]));
  const found = new Set(from);
  // A set also passes on what is added to it on the way.
  for (const id of found) for (const cause of causes.get(id) ?? []) for (const cited of citedIn(cause)) if (causes.has(cited)) found.add(cited);
  return found;
}

/** The causes that an effect gets from its original: all if it is new, and otherwise those with something new in them. */
function causesOf(tree: Tree, original: Entity, counterparts: ReadonlyMap<Id, Id>, isNew: ReadonlySet<Id>, newId: () => Id) {
  const owner = counterparts.get(original.id);
  if (owner === undefined) return [];
  const here = tree.entities.find(({ id }) => id === owner)?.causes ?? [];
  const all = original.causes.flatMap((cause) => transfer(cause, owner, counterparts, newId) ?? []);
  return all.filter(({ cause }) => isNew.has(owner) || citedIn(cause).some((id) => isNew.has(id))).map(({ cause, shortened }) => {
    const cited = citedIn(cause);
    // A group that was copied without the new entity is now complete, unless the original has the same beside it.
    const joined = here.filter((one) => {
      const before = citedIn(one);
      return before.length > 0 && before.every((id) => cited.includes(id)) && !all.some((other) => other.cause !== cause && shapeOf(other.cause) === shapeOf(one));
    });
    const said = new Set(joined.flatMap(notesIn));
    return { owner, cause: said.size === 0 ? cause : without(cause, said), joins: joined.map(({ id }) => id), shortened };
  });
}

/** A cause as it stands beneath the counterpart of its effect, without what has no counterpart, and how many ANDs in it lost something. */
function transfer(cause: Cause, effect: Id, counterparts: ReadonlyMap<Id, Id>, newId: () => Id): { cause: NewCause; shortened: number } | undefined {
  const notes = cause.notes.map(({ text }) => ({ id: newId(), text }));
  if (cause.kind === 'unknown') return { cause: { kind: 'unknown', id: newId(), notes }, shortened: 0 };
  if (cause.kind === 'entity') {
    const entity = counterparts.get(cause.entity);
    return entity === undefined || entity === effect ? undefined : { cause: { kind: 'entity', id: newId(), entity, notes }, shortened: 0 };
  }
  const found = cause.members.flatMap((member) => transfer(member, effect, counterparts, newId) ?? []);
  const members = found.map((member) => member.cause);
  const isShorter = members.length < cause.members.length;
  if (isShorter && members.every((member) => citedIn(member).length === 0)) return undefined;
  // What is missing in a MAG is a cause that the tree does not name.
  if (isShorter && cause.kind === 'partly' && !members.some(({ kind }) => kind === 'unknown')) members.push({ kind: 'unknown', id: newId() });
  return {
    cause: { kind: cause.kind, id: newId(), members, notes },
    shortened: found.reduce((sum, { shortened }) => sum + shortened, Number(isShorter && cause.kind === 'all of')),
  };
}

function citedIn(cause: Cause | NewCause): Id[] {
  return 'members' in cause ? cause.members.flatMap(citedIn) : cause.kind === 'entity' ? [cause.entity] : [];
}

/** The same for causes that say the same; a group of one is that one. */
function shapeOf(cause: Cause | NewCause): string {
  if (!('members' in cause)) return cause.kind === 'entity' ? cause.entity : '?';
  const members = cause.members.map(shapeOf).sort();
  return cause.kind === 'all of' && members.length === 1 ? members[0]! : `${cause.kind}(${members.join()})`;
}

function notesIn(cause: Cause): string[] {
  return [...cause.notes.map(({ text }) => text), ...('members' in cause ? cause.members.flatMap(notesIn) : [])];
}

function without(cause: NewCause, said: ReadonlySet<string>): NewCause {
  const notes = (cause.notes ?? []).filter(({ text }) => !said.has(text));
  return 'members' in cause ? { ...cause, notes, members: cause.members.map((member) => without(member, said)) } : { ...cause, notes };
}

function spanOf(boxes: readonly Rectangle[]) {
  return {
    x: Math.min(...boxes.map(({ x }) => x)), right: Math.max(...boxes.map(({ x, width }) => x + width)),
    y: Math.min(...boxes.map(({ y }) => y)), bottom: Math.max(...boxes.map(({ y, height }) => y + height)),
  };
}

/** How far the boxes are moved at least, and further to the right until they cover none that is there. */
function clear({ shapes }: Drawing, heights: ReadonlyMap<string, number>, boxes: readonly Rectangle[], by: Point): Point {
  const present = shapes.filter(isBox).map((box) => ({ x: box.x, y: box.y, width: widthOf(box), height: heightOf(box, heights) }));
  let { x } = by;
  for (;;) {
    const steps = boxes.flatMap((box) => present
      .filter((one) => one.x < box.x + x + box.width && box.x + x < one.x + one.width && one.y < box.y + by.y + box.height + NAMED && box.y + by.y < one.y + one.height)
      .map((one) => one.x + one.width + BESIDE - box.x - x));
    if (steps.length === 0) return { x, y: by.y };
    x += Math.max(...steps);
  }
}
