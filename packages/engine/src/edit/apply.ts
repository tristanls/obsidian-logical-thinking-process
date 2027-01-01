import type { Tree } from '../model.ts';
import * as assumption from './assumption.ts';
import * as cause from './cause.ts';
import * as curve from './curve.ts';
import { Draft, Refused } from './draft.ts';
import type { Refusal } from './draft.ts';
import * as entity from './entity.ts';
import * as note from './note.ts';
import * as paste from './paste.ts';
import * as position from './position.ts';
import * as reversal from './revert.ts';
import * as zone from './zone.ts';

const { removeCitations: _, addWhole: __, ...causeEdits } = cause;

/** Every change a tree can undergo; a name is never removed or given another meaning. */
const edits = { ...entity, ...causeEdits, ...assumption, ...note, ...paste, ...position, ...curve, ...reversal, ...zone };

type Edits = typeof edits;

export type EditName = keyof Edits;

/** A change to a tree as plain JSON, saying what is meant rather than what results. */
export type Edit = { [Name in EditName]: { name: Name; args: Parameters<Edits[Name]>[1] } }[EditName];

export type Applied = { ok: true; tree: Tree } | { ok: false; refused: Refusal | 'unknown edit' };

/** Runs an edit whole or not at all; the given tree is never changed. */
export function apply(tree: Tree, edit: Edit): Applied {
  if (!Object.hasOwn(edits, edit.name)) return { ok: false, refused: 'unknown edit' };
  const run = edits[edit.name] as (draft: Draft, args: Edit['args']) => void;
  const draft = new Draft(tree);
  try {
    run(draft, edit.args);
  } catch (error) {
    if (error instanceof Refused) return { ok: false, refused: error.reason };
    throw error;
  }
  return { ok: true, tree: draft.finish() };
}
