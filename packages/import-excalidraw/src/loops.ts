import { apply, questions } from '@ltp/engine';
import type { Id, Tree } from '@ltp/engine';

export interface Looped {
  tree: Tree;
  /** The pairs of entities that cause each other directly; the note is on the second of each. */
  loops: [Id, Id][];
}

/** Notes on entities that cause each other directly that this is a loop still to be worked out, and no mistake of the importer. */
export function noteLoops(before: Tree): Looped {
  const loops = questions(before).flatMap((question) => (question.kind === 'mutual causes' ? [question.entities] : []));
  let tree = before;
  for (const [first, second] of loops) {
    const { number } = before.entities.find(({ id }) => id === first)!;
    const text = `This and ${number} cause each other, as the start of a loop that is not worked out yet.`;
    const applied = apply(tree, { name: 'addNote', args: { id: `loop ${first} ${second}`, on: second, text } });
    if (!applied.ok) throw new Error(`The loop of ${first} and ${second} cannot be noted: ${applied.refused}.`);
    tree = applied.tree;
  }
  return { tree, loops };
}
