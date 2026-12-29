import { readTree } from '@ltp/engine';
import type { Others } from '@ltp/canvas';
import type { Tree } from '@ltp/engine';

/**
 * The trees in other notes, for the questions about the tree in the note at `here`.
 * That tree is passed in each time, because every edit makes a new one; a note that cannot be read as a tree is left out.
 * `pathOf` finds the note that a link in another note leads to, and `linkTo` is what a link in this one calls another.
 */
export function otherTrees(
  here: string,
  notes: readonly { path: string; text: string }[],
  pathOf: (link: string, from: string) => string | undefined,
  linkTo: (path: string) => string,
): Others {
  const byPath = new Map(notes.flatMap(({ path, text }) => {
    const read = readTree(text);
    return read.ok ? [[path, read.tree] as const] : [];
  }));
  const paths = new Map<Tree, string>([...byPath].map(([path, tree]) => [tree, path]));
  return (tree) => ({
    trees: [...byPath.values()],
    nameOf: (other) => linkTo(paths.get(other)!),
    find: (file, from) => {
      const path = pathOf(file, from === tree ? here : paths.get(from)!);
      return path === undefined ? undefined : path === here ? tree : byPath.get(path);
    },
  });
}
