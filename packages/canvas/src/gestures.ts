import { apply, equal, isNecessity } from '@ltp/engine';
import type { Cause, CurvePoint, Edit, Entity, Id, Tree } from '@ltp/engine';
import { isWayOut, linkWith } from './cloud.ts';
import { heightOf, widthOf } from './drawing.ts';
import type { Drawing, Heights, Placed } from './drawing.ts';
import { findCause, isCurve, listsOf } from './parts.ts';
import type { List, Part } from './parts.ts';
import { isObstacle, overlaps } from './seat.ts';
import { REASONS } from './words.ts';

/** What a gesture comes to: an edit that will run, or why there is none. */
export type Planned = { edit: Edit } | { refused: string };

type NewId = () => Id;

/** Tries an edit out, so that the reason against it can be shown before the gesture ends. */
function plan(tree: Tree, edit: Edit): Planned {
  const applied = apply(tree, edit);
  return applied.ok ? { edit } : { refused: REASONS[applied.refused] };
}

/** The group that an arrow released on this part leads into, if it is one of causes needed together or the mark itself. */
function groupAt(tree: Tree, part: Part): Id | undefined {
  if (part.kind === 'mark') return part.id;
  const found = part.kind === 'cause' ? findCause(tree, part.id) : undefined;
  if (found?.cause.kind === 'all of') return part.id;
  return found?.list.kind === 'all of' ? found.list.owner : undefined;
}

const ALL_NEEDED = 'Everything that is required in this kind of tree is needed, so there is nothing to join.';

const WAY_OUT = 'An injection breaks an assumption, so its arrow ends at another arrow or at a conflict.';

/** Why nothing new can be connected to an entity, if that is so. */
export function refusesNew(tree: Tree, entity: Id | undefined): { refused: string } | undefined {
  return isWayOut(tree, entity) ? { refused: WAY_OUT } : undefined;
}

/** Releases an arrow from an injection on what it is to break; with several assumptions there, the author has to say which. */
function breakAt(tree: Tree, injection: Id, to: Part, newId: NewId): Planned {
  const link = to.kind === 'cause' || to.kind === 'conflict' ? linkWith(tree, to.id) : undefined;
  if (link === undefined) return { refused: WAY_OUT };
  const { assumptions = [] } = link.on;
  if (assumptions.length === 0) return { refused: 'Nothing is assumed here yet. Click the number on the line to write an assumption down.' };
  const left = assumptions.filter(({ brokenBy }) => !brokenBy.some((relation) => relation.to === injection));
  if (left.length > 1) return { refused: 'Several things are assumed here. Click the number on the line to choose which of them this breaks.' };
  return plan(tree, { name: 'breakAssumption', args: { id: newId(), assumption: (left[0] ?? assumptions[0]!).id, injection } });
}

/** Releases a new arrow from an entity on something drawn. */
export function connect(tree: Tree, from: Id, to: Part, newId: NewId): Planned {
  if (isWayOut(tree, from)) return breakAt(tree, from, to, newId);
  if (to.kind === 'entity' && isWayOut(tree, to.id)) return { refused: WAY_OUT };
  if (isCurve(to) || to.kind === 'note' || to.kind === 'conflict' || to.kind === 'breaks') return { refused: 'An arrow leads to an entity, a group or another arrow.' };
  const owner = to.kind === 'entity' ? to.id : groupAt(tree, to);
  if (owner !== undefined && tree.kind === 'prt') {
    const [cause, effect] = [from, owner].map((id) => tree.entities.find((entity) => entity.id === id));
    if (isObstacle(tree, effect) && isObstacle(tree, cause)) return { refused: 'An obstacle blocks an objective or an intermediate objective, not another obstacle.' };
    if (isObstacle(tree, effect)) {
      return plan(tree, { name: 'rewire', args: { removes: pastWhich(tree, owner, from), adds: [{ id: newId(), owner, entity: from }], moves: [] } });
    }
    const past = tree.entities.find((entity) => isObstacle(tree, entity) && cites(effect, entity.id) && cites(entity, from));
    if (past !== undefined) return { refused: `This leads there already, because it overcomes obstacle ${past.number}.` };
  }
  if (owner !== undefined) return plan(tree, { name: 'addCause', args: { id: newId(), owner, entity: from } });
  if (isNecessity(tree.kind)) return { refused: ALL_NEEDED };
  if (findCause(tree, to.id)?.cause.kind === 'unknown') return { refused: 'A ? cannot be needed together with a known cause.' };
  return plan(tree, { name: 'addJointCause', args: { id: newId(), entity: from, with: to.id, group: newId() } });
}

const cites = (entity: Entity | undefined, id: Id) => entity?.causes.some((cause) => cause.kind === 'entity' && cause.entity === id) === true;
const blockedBy = (tree: Tree, obstacle: Id) => tree.entities.filter((entity) => cites(entity, obstacle));

/** The direct requirements that go without saying once an entity overcomes the obstacle on the way; those with notes stay. */
function pastWhich(tree: Tree, obstacle: Id, by: Id): Id[] {
  return blockedBy(tree, obstacle).flatMap(({ causes }) => causes)
    .filter((cause) => cause.kind === 'entity' && cause.entity === by && cause.notes.length + cause.unread.length === 0).map(({ id }) => id);
}

/** The box on which an obstacle would be released: of all that it overlaps, the one that it overlaps most. */
export function landing({ shapes }: Drawing, sign: Placed, heights: Heights): Placed | undefined {
  const side = widthOf(sign);
  const shared = (box: Placed) => {
    const length = (a: number, long: number, b: number, other: number) => Math.min(a + long, b + other) - Math.max(a, b);
    return length(sign.x, side, box.x, widthOf(box)) * length(sign.y, side, box.y, heightOf(box, heights));
  };
  return shapes
    .filter((box) => box.kind === 'entity' && box.side === undefined && overlaps({ ...sign, side }, { ...box, width: widthOf(box), height: heightOf(box, heights) }))
    .map((box) => box as Placed)
    .sort((a, b) => shared(b) - shared(a))[0];
}

/**
 * Releases an obstacle at a place, perhaps on a box; `sign` still has the boxes from which it was picked up.
 * One that blocks nothing yet blocks what it is put on. Otherwise it is overcome by that, unless that is what it blocks.
 * The arrows stay as they are, so what it is taken from remains a requirement. Without a plan, it only moves.
 */
export function putObstacle(tree: Tree, sign: Placed, on: Placed | undefined, at: { x: number; y: number }, newId: NewId): Planned | undefined {
  const obstacle = tree.entities.find(({ id }) => id === sign.of);
  if (obstacle === undefined || on === undefined || sign.seat?.on.includes(on.id)) return undefined;
  const blocked = blockedBy(tree, obstacle.id);
  const isBack = blocked.some(({ id }) => id === on.of);
  const isOvercome = obstacle.causes.length > 0;
  if ((isBack && !isOvercome) || (!isBack && cites(obstacle, on.of))) return undefined;

  const removes: Id[] = [];
  const adds: { id: Id; owner: Id; entity: Id }[] = [];
  const leave = (causes: readonly Cause[]) => {
    for (const cause of causes) {
      removes.push(cause.id);
      if (cause.kind !== 'entity') continue;
      const { entity } = cause;
      for (const effect of blocked) if (effect.id !== entity && !cites(effect, entity)) adds.push({ id: newId(), owner: effect.id, entity });
    }
  };
  if (isBack) leave(obstacle.causes);
  else if (blocked.length === 0 && !isOvercome) adds.push({ id: newId(), owner: on.of, entity: obstacle.id });
  else {
    const left = tree.positions.filter(({ id }) => sign.seat?.plane === 'back' && sign.seat.on.includes(id)).map(({ of }) => of);
    leave(obstacle.causes.filter((cause) => cause.kind === 'entity' && left.includes(cause.entity)));
    removes.push(...pastWhich(tree, obstacle.id, on.of));
    adds.push({ id: newId(), owner: obstacle.id, entity: on.of });
  }
  const places = tree.positions.filter(({ of }) => of === obstacle.id);
  return plan(tree, { name: 'rewire', args: {
    removes, adds,
    moves: places.some(({ id }) => id === sign.id) ? [{ position: sign.id, x: at.x, y: at.y }] : [],
    ...(places.length === 0 && { places: [{ id: newId(), of: obstacle.id, x: at.x, y: at.y }] }),
  } });
}

/** Releases one end of an existing arrow on something drawn; nothing comes of it where the end was already. */
export function reconnect(tree: Tree, cause: Id, end: 'cause' | 'effect', to: Part): Planned | undefined {
  const found = findCause(tree, cause);
  if (found === undefined) return { refused: REASONS.gone };
  if (end === 'cause') {
    if (to.kind !== 'entity') return { refused: 'An arrow starts at an entity.' };
    if (found.cause.kind === 'entity' && found.cause.entity === to.id) return undefined;
    if (isWayOut(tree, to.id)) return { refused: WAY_OUT };
    return plan(tree, { name: 'replaceCause', args: { cause, entity: to.id } });
  }
  if (to.id === cause) return undefined;
  if (isWayOut(tree, to.id)) return { refused: WAY_OUT };
  const owner = to.kind === 'entity' ? to.id : groupAt(tree, to);
  if (owner === undefined) return { refused: 'An arrow ends at an entity or a group.' };
  return owner === found.list.owner ? undefined : plan(tree, { name: 'moveCause', args: { cause, to: owner } });
}

/** The selected causes, if they stand side by side; an entity counts as the cause that cites it. */
function sideBySide(tree: Tree, parts: readonly Part[], atLeast: number): { list: List; causes: Id[] } | { refused: string } {
  const causes = parts.filter(({ kind }) => kind === 'cause' || kind === 'mark').map(({ id }) => id);
  const entities = parts.filter(({ kind }) => kind === 'entity').map(({ id }) => id);
  const fitting = listsOf(tree).flatMap((list) => {
    const chosen = list.causes.filter((cause) => causes.includes(cause.id) || (cause.kind === 'entity' && entities.includes(cause.entity)));
    const isWhole =
      causes.every((id) => chosen.some((cause) => cause.id === id)) &&
      // A box drawn around causes may well take in their effect.
      entities.every((id) => id === list.effect.id || chosen.some((cause) => cause.kind === 'entity' && cause.entity === id));
    return isWhole && chosen.length >= atLeast ? [{ list, causes: chosen.map(({ id }) => id) }] : [];
  });
  if (fitting.length > 1) return { refused: 'These are causes of several effects. Select the arrows instead.' };
  return fitting[0] ?? { refused: `Select ${atLeast > 1 ? 'several causes' : 'one or more causes'} of one effect.` };
}

export function joinWithAnd(tree: Tree, parts: readonly Part[], newId: NewId): Planned {
  if (isNecessity(tree.kind)) return { refused: ALL_NEEDED };
  const found = sideBySide(tree, parts, 2);
  if ('refused' in found) return found;
  const { list, causes } = found;
  if (list.kind === 'all of') return { refused: 'These causes are joined with AND already.' };
  if (list.causes.some(({ id, kind }) => kind === 'unknown' && causes.includes(id))) {
    return { refused: 'A ? cannot be needed together with a known cause.' };
  }
  return plan(tree, { name: 'groupCauses', args: { kind: 'all of', group: newId(), causes } });
}

export function joinWithMag(tree: Tree, parts: readonly Part[], newId: NewId): Planned {
  if (isNecessity(tree.kind)) return { refused: ALL_NEEDED };
  const found = sideBySide(tree, parts, 1);
  if ('refused' in found) return found;
  const { list, causes } = found;
  const isPartly = causes.length === 1 && list.causes.some(({ id, kind }) => id === causes[0] && kind === 'partly');
  if (list.kind === 'partly' || isPartly) return { refused: 'These causes are joined with MAG already.' };
  return plan(tree, { name: 'groupCauses', args: { kind: 'partly', group: newId(), causes, unknown: newId() } });
}

/** Dissolves the selected group, or the one that the selected causes are in. */
export function separate(tree: Tree, parts: readonly Part[]): Planned {
  if (isNecessity(tree.kind)) return { refused: ALL_NEEDED };
  const groups = parts.filter(({ kind, id }) => kind === 'mark' || (kind === 'cause' && 'members' in (findCause(tree, id)?.cause ?? {})));
  if (groups.length > 1) return { refused: 'Select one group.' };
  if (groups[0] !== undefined) return plan(tree, { name: 'separateCauses', args: { group: groups[0].id } });
  const found = sideBySide(tree, parts, 1);
  if ('refused' in found) return found;
  if (found.list.kind === 'independent') return { refused: 'These causes are not joined.' };
  return plan(tree, { name: 'separateCauses', args: { group: found.list.owner } });
}

/** What a new note is about: one part, several entities, or nothing. */
export function noteOn(parts: readonly Part[]): { on?: Id; about: Id[] } | { refused: string } {
  const others = parts.filter((part) => part.kind !== 'note' && !isCurve(part));
  const ids = [...new Set(others.map(({ id }) => id))];
  if (ids.length === 0) return { about: [] };
  if (ids.length === 1) return { on: ids[0]!, about: [] };
  const isAboutEntities = others.every(({ kind }) => kind === 'entity');
  return isAboutEntities ? { about: ids } : { refused: 'A note about several things can only be about entities.' };
}

/**
 * Moves boxes to new places. One that is shown without a place of its own is given one, and thereby another ID,
 * which `renamed` holds. Curves change their points along with them. Without an edit, everything stands there already.
 */
export function move(tree: Tree, boxes: readonly { id: string; of: Id; x: number; y: number }[], newId: () => Id, curves: readonly { curve: Id; points: CurvePoint[]; nameAt?: CurvePoint }[] = []): { edit?: Edit; renamed: Map<string, Id> } {
  const places: { id: Id; of: Id; x: number; y: number }[] = [];
  const moves: { position: Id; x: number; y: number }[] = [];
  const renamed = new Map<string, Id>();
  for (const { id, of, x, y } of boxes) {
    const known = tree.positions.find((position) => position.id === id);
    if (known === undefined) {
      const place = newId();
      renamed.set(id, place);
      places.push({ id: place, of, x, y });
    } else if (known.x !== Math.round(x) || known.y !== Math.round(y)) moves.push({ position: id, x, y });
  }
  const bent = curves.filter(({ curve, points }) => {
    const known = tree.curves.find(({ id }) => id === curve);
    return known !== undefined && !equal(known.points, points);
  });
  if (moves.length + places.length + bent.length === 0) return { renamed };
  return { edit: { name: 'moveTo', args: { moves, ...(places.length > 0 && { places }), ...(bent.length > 0 && { curves: bent }) } }, renamed };
}

/** What deleting comes to: edits to run at once, and entities to archive once their outcome is known. */
export function removal(tree: Tree, parts: readonly Part[]): { edits: Edit[]; archive: Entity[] } {
  const edits: Edit[] = [];
  const archive = new Set<Entity>();
  const chosen = new Set(parts.map((part) => ('shape' in part ? part.shape : part.id)));
  for (const part of parts) {
    if (isCurve(part)) edits.push({ name: 'removeCurve', args: { curve: part.id } });
    else if (part.kind === 'note') edits.push({ name: 'removeNote', args: { note: part.id } });
    else if (part.kind === 'conflict' || part.kind === 'breaks') edits.push({ name: 'removeRelation', args: { relation: part.id } });
    else if (part.kind !== 'entity') edits.push({ name: 'removeCause', args: { cause: part.id } });
    else {
      const entity = tree.entities.find(({ id }) => id === part.id);
      if (entity === undefined || archive.has(entity)) continue;
      const isShownElsewhere = tree.positions.some(({ id }) => id === part.shape) && tree.positions.some(({ id, of }) => of === part.id && !chosen.has(id));
      if (isShownElsewhere) edits.push({ name: 'removePlace', args: { position: part.shape } });
      else if (entity.text !== '') archive.add(entity);
      else edits.push({ name: 'discardEntity', args: { entity: part.id } });
    }
  }
  return { edits, archive: [...archive] };
}
