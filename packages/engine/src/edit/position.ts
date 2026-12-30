import type { CurvePoint, Id } from '../model.ts';
import { whole } from './coordinate.ts';
import { placeAreaName, setPoints } from './curve.ts';
import { refuse } from './draft.ts';
import { addCause, removeCause } from './cause.ts';
import type { Draft } from './draft.ts';
import type { At } from './entity.ts';

/** Shows an entity or a free note on the canvas; a second place is a second appearance of the same one. */
export function place(draft: Draft, args: { id: Id; of: Id; x: number; y: number }): void {
  if (draft.isArchived(args.of)) refuse('not allowed');
  draft.tree.positions.push({ id: draft.claim(args.id), of: draft.citable(args.of), x: whole(args.x), y: whole(args.y) });
}

/**
 * Moves any number of appearances at once, and gives a place to what is shown without one.
 * Curves are given new points along with them, as when tidying keeps the same entities in an area.
 * Those that are gone are left out.
 */
export function moveTo(
  draft: Draft,
  args: { moves: { position: Id; x: number; y: number }[]; places?: (At & { of: Id })[]; curves?: { curve: Id; points: CurvePoint[]; nameAt?: CurvePoint }[] },
): void {
  const { positions, entities, notes } = draft.tree;
  const present = args.moves.filter((move) => positions.some(({ id }) => id === move.position));
  const places = (args.places ?? []).filter(({ of }) => [...entities, ...notes].some(({ id }) => id === of));
  const curves = (args.curves ?? []).filter(({ curve }) => draft.tree.curves.some(({ id }) => id === curve));
  if (present.length + places.length + curves.length === 0) refuse('gone');
  for (const move of present) {
    const position = draft.position(move.position);
    position.x = whole(move.x);
    position.y = whole(move.y);
  }
  for (const at of places) place(draft, at);
  for (const { curve, points, nameAt } of curves) {
    setPoints(draft, { curve, points });
    if (nameAt !== undefined) placeAreaName(draft, { area: curve, at: nameAt });
  }
}

/**
 * Removes and adds causes and moves appearances at once, as when an obstacle is taken from what it blocks to what overcomes it.
 * Causes that are gone already are left out.
 */
export function rewire(
  draft: Draft,
  args: { removes: Id[]; adds: { id: Id; owner: Id; entity: Id }[]; moves: { position: Id; x: number; y: number }[]; places?: (At & { of: Id })[] },
): void {
  const removed = args.removes.filter((cause) => {
    // Removing one cause can take another along.
    if (draft.findCause(cause) === undefined) return false;
    removeCause(draft, { cause });
    return true;
  });
  for (const add of args.adds) addCause(draft, add);
  if (args.moves.length + (args.places ?? []).length > 0) moveTo(draft, args);
  else if (removed.length + args.adds.length === 0) refuse('gone');
}

/** Removes one appearance; the entity or note itself stays. */
export function removePlace(draft: Draft, args: { position: Id }): void {
  const { positions } = draft.tree;
  const position = draft.position(args.position);
  // In the file, the place of another with the same number could then be taken for its own.
  draft.citable(position.of);
  positions.splice(positions.indexOf(position), 1);
}
