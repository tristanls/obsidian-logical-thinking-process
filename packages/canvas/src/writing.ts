import { apply } from '@ltp/engine';
import type { Edit, Entity, Id, Role, Tree } from '@ltp/engine';
import { connected, towards } from './around.ts';
import type { Point } from './drawing.ts';
import { draw } from './drawing.ts';
import { partOfShape } from './parts.ts';
import { search } from './search.ts';

/** What a text written apart from the drawing is for. */
export type Writing =
  /** A new wording of an entity. */
  | { kind: 'text'; of: Id }
  /** A new entity, which `cause` causes or which causes the effect or group `causeOf`. */
  | { kind: 'entity'; cause?: Id; causeOf?: Id }
  /** A note on an entity, or on nothing. */
  | { kind: 'note'; on?: Id };

const IN_CLOUD: readonly (Role | undefined)[] = ['OBJECTIVE', 'REQUIREMENT', 'PREREQUISITE'];

/**
 * The role that a new entity has unless another is chosen.
 * What stands on the way to an objective is an intermediate one, if it is no obstacle, and in an Evaporating Cloud each role requires the next.
 */
export function roleOfNew({ kind, entities }: Tree, { cause, causeOf }: { cause?: Id; causeOf?: Id } = {}): Role | undefined {
  if (kind === 'prt') return 'IO';
  if (kind !== 'ec') return undefined;
  const column = IN_CLOUD.indexOf(entities.find(({ id }) => id === (cause ?? causeOf))?.role);
  return column === -1 ? undefined : IN_CLOUD[column + (cause === undefined ? 1 : -1)];
}

/** The edit that a written text comes to; nothing if the text is empty or says what is there already. */
export function editOf(tree: Tree, writing: Writing, text: string, newId: () => Id): Edit | undefined {
  if (text.trim() === '') return undefined;
  switch (writing.kind) {
    case 'text': {
      const before = tree.entities.find(({ id }) => id === writing.of);
      return before?.text === text.replace(/\s+/g, ' ').trim() ? undefined : { name: 'setText', args: { entity: writing.of, text } };
    }
    case 'entity': {
      const { cause, causeOf } = writing;
      const at = placeOf(tree, writing);
      const role = roleOfNew(tree, writing);
      return {
        name: 'createEntity',
        args: {
          id: newId(), text,
          ...(role !== undefined && { role }),
          ...(at !== undefined && { at: { id: newId(), ...at } }),
          ...(cause !== undefined && { causes: [{ id: newId(), entity: cause }] }),
          ...(causeOf !== undefined && { causeOf: { id: newId(), owner: causeOf } }),
        },
      };
    }
    case 'note':
      return writing.on === undefined
        ? { name: 'createNote', args: { id: newId(), text, about: [] } }
        : { name: 'addNote', args: { id: newId(), on: writing.on, text } };
  }
}

/** What a text can still be kept as when the edit is refused, because what it was for is gone. */
export function onItsOwn({ kind }: Writing): Writing {
  return { kind: kind === 'note' ? 'note' : 'entity' };
}

/** The entities with the written words that can take the place of the new one, each with the edit that connects it. */
export function existing(tree: Tree, writing: Writing, text: string, newId: () => Id): { entity: Entity; edit: Edit }[] {
  if (writing.kind !== 'entity') return [];
  const { cause, causeOf } = writing;
  const byId = new Map(tree.entities.map((entity) => [entity.id, entity]));
  return search(tree, text).flatMap((id) => {
    const entity = byId.get(id);
    const ends = cause !== undefined ? { owner: id, entity: cause } : causeOf !== undefined ? { owner: causeOf, entity: id } : undefined;
    if (entity === undefined || ends === undefined) return [];
    const edit: Edit = { name: 'addCause', args: { id: newId(), ...ends } };
    return apply(tree, edit).ok ? [{ entity, edit }] : [];
  });
}

/** Beside what the new entity is connected to; the heights of the boxes are not known, because nothing is drawn. */
function placeOf(tree: Tree, { cause, causeOf }: Extract<Writing, { kind: 'entity' }>): Point | undefined {
  const drawing = draw(tree, new Map());
  const shape = drawing.shapes.find((one) => ('of' in one ? one.of : one.id) === (cause ?? causeOf));
  const part = shape && partOfShape(shape);
  const place = part && connected(drawing, new Map(), part, towards(drawing)[cause !== undefined ? 'effect' : 'cause']);
  return place === undefined || 'refused' in place ? undefined : place.at;
}
