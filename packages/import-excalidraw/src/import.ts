import { tree as newTree } from '@ltp/engine';
import type { Tree, TreeKind } from '@ltp/engine';
import { connect } from './arrows.ts';
import type { Connected } from './arrows.ts';
import { setAside } from './aside.ts';
import type { Divided } from './aside.ts';
import type { Shape } from './board.ts';
import { addCauses } from './causes.ts';
import type { Misfit } from './causes.ts';
import { addConflicts } from './conflicts.ts';
import { citationsOf, enter } from './entities.ts';
import type { Entered } from './entities.ts';
import type { Citation } from './label.ts';
import { noteLoops } from './loops.ts';
import type { Looped } from './loops.ts';
import { addLoose } from './loose.ts';
import { readMarks } from './marks.ts';
import type { GroupMark } from './marks.ts';
import { addMirrors } from './mirrors.ts';
import type { Mirrored } from './mirrors.ts';

export interface Board {
  /** The title of its tree, and the name of the tree's file without its extension. */
  name: string;
  shapes: readonly Shape[];
}

/** The tree of a board, and what the author should know about how it came to be. */
export interface ImportedBoard
  extends Divided, Pick<Connected, 'links' | 'conflicts' | 'unresolved'>, Pick<Entered, 'entityOf' | 'unknowns' | 'inferred'> {
  tree: Tree;
  marks: GroupMark[];
  inferredEnds: Connected['inferred'];
  misfits: Misfit[];
  loops: Looped['loops'];
  /** The texts and lines that say nothing about any entity, and the placeholders that are the cause of none. */
  left: Shape['id'][];
}

export interface Imported extends Pick<Mirrored, 'restated' | 'unmatched'> {
  crt: ImportedBoard;
  frt: ImportedBoard;
}

const NONE: Board = { name: '', shapes: [] };

/** Turns one or both boards into trees; the tree of a board that is not given is empty. */
export function importBoards({ crt = NONE, frt = NONE }: Partial<Record<'crt' | 'frt', Board>>): Imported {
  const [onCrt, onFrt] = [setAside(crt.shapes), setAside(frt.shapes)];
  const from = importBoard('crt', crt.name, onCrt, citationsOf(onFrt.rest));
  const to = importBoard('frt', frt.name, onFrt, citationsOf(onCrt.rest));
  const { tree, restated, unmatched } = addMirrors({ ...to, shapes: onFrt.rest }, { ...from, shapes: onCrt.rest }, crt.name);
  return { crt: from, frt: { ...to, tree }, restated, unmatched };
}

function importBoard(kind: TreeKind, title: string, { legend, goalTree, rest }: Divided, cited: readonly Citation[]): ImportedBoard {
  const marks = readMarks(rest);
  const { links, conflicts, inferred: inferredEnds, unresolved } = connect(rest);
  const entered = enter(rest, new Set(links.map(({ effect }) => effect)), cited);
  const { entities, positions, next, nextInjection, entityOf, unknowns, inferred } = entered;

  const caused = addCauses(newTree({ kind, title, entities, positions, next, nextInjection }), entered, links, marks);
  const conflicting = addConflicts(caused.tree, entityOf, conflicts);
  const { tree: looped, loops } = noteLoops(conflicting.tree);
  const { tree, left } = addLoose(looped, entityOf, rest, marks);

  const causes = new Set(links.map(({ cause }) => cause));
  return {
    tree,
    legend,
    goalTree,
    rest,
    marks,
    links,
    conflicts,
    entityOf,
    unknowns,
    inferred,
    inferredEnds,
    unresolved,
    misfits: [...caused.misfits, ...conflicting.misfits],
    loops,
    left: [...left, ...[...unknowns].filter((box) => !causes.has(box))],
  };
}
