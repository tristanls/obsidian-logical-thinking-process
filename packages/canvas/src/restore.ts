import type { Cause, Edit, Entity, Id, Tree } from '@ltp/engine';
import { connected, freePlace, towards } from './around.ts';
import { brokenBy, placeOfInjection } from './cloud.ts';
import type { Direction } from './keys.ts';
import { BOX_WIDTH, HEIGHT } from './drawing.ts';
import type { Drawing, Point } from './drawing.ts';
import { listsOf, partOfShape } from './parts.ts';
import { search } from './search.ts';

/** The archived entities that have every word of the query, or all of them without one; the one archived last comes first. */
export function archived(tree: Tree, query: string): Entity[] {
  const entities = [...tree.archive].reverse();
  if (query.trim() === '') return entities;
  const byId = new Map(entities.map((entity) => [entity.id, entity]));
  return search({ ...tree, entities, notes: [] }, query).map((id) => byId.get(id)!);
}

const listsWith = (tree: Tree, cause: Id) => listsOf(tree).filter(({ causes }) => causes.some((one) => one.kind === 'entity' && one.entity === cause));

/** The effects on the canvas that an archived entity still supports. */
export function effectsOf(tree: Tree, cause: Id): Entity[] {
  return [...new Set(listsWith(tree, cause).map(({ effect }) => effect))];
}

/** Brings an entity back beside an effect that cites it, else beside one of its causes or, as an injection, beside what it breaks, else around `middle`. */
export function restore(tree: Tree, drawing: Drawing, heights: ReadonlyMap<string, number>, entity: Id, middle: Point, newId: () => Id): Edit {
  const beside = (of: Id, direction: Direction): Point[] => {
    const shape = drawing.shapes.find((one) => ('of' in one ? one.of : one.id) === of);
    const part = shape && partOfShape(shape);
    const place = part && connected(drawing, heights, part, direction);
    return place === undefined || 'refused' in place ? [] : [place.at];
  };
  const cited = (causes: readonly Cause[]): Id[] =>
    causes.flatMap((cause) => ('members' in cause ? cited(cause.members) : cause.kind === 'entity' ? [cause.entity] : []));
  const [at] = [
    ...listsWith(tree, entity).flatMap(({ owner }) => beside(owner, towards(drawing).cause)),
    ...cited(tree.archive.find(({ id }) => id === entity)?.causes ?? []).flatMap((cause) => beside(cause, towards(drawing).effect)),
    ...brokenBy(tree, entity).flatMap(({ link }) => placeOfInjection(drawing, heights, link.on.id) ?? []),
    freePlace(drawing, heights, { x: middle.x - BOX_WIDTH / 2, y: middle.y - HEIGHT / 2 }, 'right'),
  ];
  return { name: 'restoreEntity', args: { entity, at: { id: newId(), ...at! } } };
}
