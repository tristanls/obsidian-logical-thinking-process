import type { Id } from '../model.ts';
import { refuse } from './draft.ts';
import type { Draft } from './draft.ts';
import type { At } from './entity.ts';
import { place } from './position.ts';
import { markdown } from './text.ts';

/** Attaches a note to an entity, a cause, a group or a relation. */
export function addNote(draft: Draft, args: { id: Id; on: Id; text: string }): void {
  draft.notesOn(args.on).push({ id: draft.claim(args.id), text: markdown(args.text) });
}

/** Creates a note about several entities, or about none; entities that are gone are left out. */
export function createNote(draft: Draft, args: { id: Id; text: string; about: Id[]; at?: At }): void {
  draft.tree.notes.push({
    id: draft.claim(args.id),
    number: draft.nextNumber('n'),
    text: markdown(args.text),
    about: [...new Set(args.about)].filter((id) => draft.has(id)).map((id) => draft.citable(id)),
  });
  if (args.at !== undefined) place(draft, { ...args.at, of: args.id });
}

export function setNoteText(draft: Draft, args: { note: Id; text: string }): void {
  const note = draft.isFreeNote(args.note) ? draft.freeNote(args.note) : draft.attachedNote(args.note).note;
  note.text = markdown(args.text);
}

/** Gives the next number to a free note that shares its own with another, as after two devices made one each. */
export function renumberNote(draft: Draft, args: { note: Id }): void {
  const note = draft.freeNote(args.note);
  if (draft.tree.notes.filter(({ number }) => number === note.number).length < 2) refuse('not allowed');
  note.number = draft.nextNumber('n');
}

export function removeNote(draft: Draft, args: { note: Id }): void {
  const { tree } = draft;
  if (draft.isFreeNote(args.note)) {
    tree.notes = tree.notes.filter(({ id }) => id !== args.note);
    tree.positions = tree.positions.filter(({ of }) => of !== args.note);
  } else {
    const { note, siblings } = draft.attachedNote(args.note);
    siblings.splice(siblings.indexOf(note), 1);
  }
}

export function addAbout(draft: Draft, args: { note: Id; entity: Id }): void {
  const { about } = draft.freeNote(args.note);
  draft.citable(args.entity);
  if (about.includes(args.entity)) refuse('already there');
  about.push(args.entity);
}

export function removeAbout(draft: Draft, args: { note: Id; entity: Id }): void {
  const note = draft.freeNote(args.note);
  if (!note.about.includes(args.entity)) refuse('gone');
  note.about = note.about.filter((id) => id !== args.entity);
}

/** Like `addAbout` for several entities; those that are gone or there already are left out. */
export function addAbouts(draft: Draft, args: { note: Id; entities: Id[] }): void {
  const { about } = draft.freeNote(args.note);
  const present = args.entities.filter((id) => draft.has(id));
  if (present.length === 0) refuse('gone');
  const missing = new Set(present.filter((id) => !about.includes(id)));
  if (missing.size === 0) refuse('already there');
  about.push(...[...missing].map((id) => draft.citable(id)));
}

/** Like `removeAbout` for several entities; those that the note is not about are left out. */
export function removeAbouts(draft: Draft, args: { note: Id; entities: Id[] }): void {
  const note = draft.freeNote(args.note);
  const kept = note.about.filter((id) => !args.entities.includes(id));
  if (kept.length === note.about.length) refuse('gone');
  note.about = kept;
}
