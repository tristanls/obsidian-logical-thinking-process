import { apply } from '@ltp/engine';
import type { Entity, Id, Tree } from '@ltp/engine';
import type { Box, Shape } from './board.ts';
import type { Entered } from './entities.ts';
import { readLabel } from './label.ts';
import type { Citation } from './label.ts';

/** A tree with the board that it was read from. */
export interface Side {
  tree: Tree;
  entityOf: Entered['entityOf'];
  shapes: readonly Shape[];
}

/** A citation that names no entity with the cited role, or joins two entities that have no relation to each other. */
export interface Unmatched {
  board: 'crt' | 'frt';
  box: Box['id'];
  cites: Citation;
}

export interface Mirrored {
  /** The FRT; it alone records how the two trees are related. */
  tree: Tree;
  /** The UDEs in the FRT that cite a UDE, taken for the same one; the author should confirm it. */
  restated: Id[];
  unmatched: Unmatched[];
}

/**
 * Relates the entities of an FRT to those of a CRT, which will be in `file`.
 * It is enough that one of the two boards cites the other.
 */
export function addMirrors(frt: Side, crt: Side, file: string): Mirrored {
  let { tree } = frt;
  const restated: Id[] = [];
  const unmatched: Unmatched[] = [];
  const related = new Set<Id>();

  const relate = (one: Entity, ude: Entity): boolean => {
    if (ude.role !== 'UDE' || (one.role !== 'DE' && one.role !== 'UDE')) return false;
    const id = `related ${one.number} ${ude.number}`;
    // Most pairs are cited on both boards.
    if (related.has(id)) return true;
    const kind = one.role === 'DE' ? 'mirrors' : 'same as';
    const applied = apply(tree, { name: 'addRelation', args: { id, entity: one.id, kind, to: { file, number: ude.number } } });
    if (!applied.ok) throw new Error(`The FRT cannot refer to the file "${file}": ${applied.refused}.`);
    tree = applied.tree;
    related.add(id);
    if (kind === 'same as') restated.push(one.id);
    return true;
  };

  for (const [from, to] of [[frt, crt], [crt, frt]] as const) {
    for (const box of from.shapes) {
      if (box.kind !== 'box') continue;
      const citing = from.tree.entities.find(({ id }) => id === from.entityOf.get(box.id));
      for (const cites of readLabel(box.text).cites) {
        // The number may have gone to an unrelated entity since it was cited.
        const cited = to.tree.entities.find(({ number, role }) => number === cites.number && role === cites.role);
        const isRelated = citing && cited && (from === frt ? relate(citing, cited) : relate(cited, citing));
        if (!isRelated) unmatched.push({ board: from === frt ? 'frt' : 'crt', box: box.id, cites });
      }
    }
  }
  return { tree, restated, unmatched };
}
