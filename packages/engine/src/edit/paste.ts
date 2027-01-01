import type { Elsewhere, Id, Note, Role, State } from '../model.ts';
import { addWhole } from './cause.ts';
import type { NewCause } from './cause.ts';
import { refuse } from './draft.ts';
import type { Draft } from './draft.ts';
import { addConflict, addRelation, createEntity, setDraft, setState } from './entity.ts';
import type { At } from './entity.ts';
import { addNote, createNote } from './note.ts';
import { place } from './position.ts';

/** An entity as it is taken from another tree; its number is given here. */
export interface PastedEntity {
  id: Id;
  text: string;
  role?: Role;
  state?: State;
  draft?: boolean;
  notes?: Note[];
  /** The original, with the ID of the relation to it. */
  sameAs?: { id: Id; to: Elsewhere };
  places?: At[];
}

/**
 * Adds a part of another tree at once: entities, the causes among them and of what is here already, and free notes.
 * Causes, conflicts and notes lose what is gone by now, and nothing is said twice.
 */
export function pasteEntities(
  draft: Draft,
  args: {
    entities: PastedEntity[];
    /** `joins` names causes of the same owner that become a part of the new one. */
    causes: { owner: Id; cause: NewCause; joins?: Id[] }[];
    conflicts?: { id: Id; entity: Id; with: Id; notes?: Note[] }[];
    notes?: { id: Id; text: string; about: Id[]; places?: At[] }[];
  },
): void {
  const { entities, causes, conflicts = [], notes = [] } = args;
  if (entities.length + notes.length === 0) refuse('not allowed');
  for (const { id, text, role, state, draft: isDraft, notes: said = [], sameAs, places = [] } of entities) {
    createEntity(draft, { id, text, ...(role !== undefined && { role }) });
    if (state !== undefined) setState(draft, { entity: id, state });
    if (isDraft) setDraft(draft, { entity: id, draft: true });
    if (sameAs !== undefined) addRelation(draft, { id: sameAs.id, entity: id, kind: 'same as', to: sameAs.to });
    for (const note of said) addNote(draft, { ...note, on: id });
    for (const at of places) place(draft, { ...at, of: id });
  }
  for (const { owner, cause, joins } of causes) {
    if (draft.has(owner) || draft.findCause(owner) !== undefined) addWhole(draft, owner, cause, joins);
  }
  for (const { notes: said = [], ...conflict } of conflicts) {
    if (!draft.has(conflict.entity) || !draft.has(conflict.with)) continue;
    // Each of the two may say it in the original.
    const isSaid = (by: Id, of: Id) => draft.entity(by).conflictsWith.some(({ to }) => to === of);
    if (isSaid(conflict.entity, conflict.with) || isSaid(conflict.with, conflict.entity)) continue;
    addConflict(draft, conflict);
    for (const note of said) addNote(draft, { ...note, on: conflict.id });
  }
  for (const { id, text, about, places = [] } of notes) {
    createNote(draft, { id, text, about });
    for (const at of places) place(draft, { ...at, of: id });
  }
}
