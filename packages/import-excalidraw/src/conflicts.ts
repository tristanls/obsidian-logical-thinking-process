import { apply } from '@ltp/engine';
import type { Tree } from '@ltp/engine';
import type { Conflict } from './arrows.ts';
import type { Caused, Misfit } from './causes.ts';
import type { Entered } from './entities.ts';

/** Records the conflicts that the two-headed arrows on a board show; one with a placeholder is a misfit. */
export function addConflicts(before: Tree, entityOf: Entered['entityOf'], conflicts: readonly Conflict[]): Caused {
  let tree = before;
  const misfits: Misfit[] = [];
  for (const { arrow, between } of conflicts) {
    // No entity has an empty ID, so the edit refuses a placeholder as gone.
    const [entity, other] = between.map((box) => entityOf.get(box) ?? '') as [string, string];
    const applied = apply(tree, { name: 'addConflict', args: { id: `arrow ${arrow}`, entity, with: other } });
    if (applied.ok) tree = applied.tree;
    else misfits.push({ shape: arrow, why: applied.refused });
  }
  return { tree, misfits };
}
