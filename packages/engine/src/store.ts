import { apply } from './edit/apply.ts';
import type { Applied, Edit } from './edit/apply.ts';
import { difference } from './difference.ts';
import { carryIds } from './identity.ts';
import type { Tree } from './model.ts';

type Refused = Extract<Applied, { ok: false }>['refused'];

/** An edit that ran once and could not run again on a changed tree. */
export interface Lost {
  edit: Edit;
  refused: Refused;
}

/** Runs edits in order; one that is refused is skipped and the others still run. */
export function replay(tree: Tree, edits: readonly Edit[]): { tree: Tree; kept: Edit[]; lost: Lost[] } {
  const kept: Edit[] = [];
  const lost: Lost[] = [];
  for (const edit of edits) {
    const applied = apply(tree, edit);
    if (applied.ok) {
      tree = applied.tree;
      kept.push(edit);
    } else {
      lost.push({ edit, refused: applied.refused });
    }
  }
  return { tree, kept, lost };
}

/** What became of undoing `edit`; if it was refused, the edit stays and can no longer be undone. */
export type Undone = Applied & { edit: Edit };

/** What became of redoing `edit`; if it was refused, the edit stays undone and can no longer be redone. */
export type Redone = Applied & { edit: Edit };

/** Where the editor keeps a tree; nothing else changes it. */
export interface Store {
  /** The tree with every edit applied. */
  readonly tree: Tree;
  /** The tree without the unconfirmed edits; the number of an entity missing from it may still change. */
  readonly confirmed: Tree;
  readonly unconfirmed: readonly Edit[];
  run(edit: Edit): Applied;
  /**
   * Runs a new edit that reverses the last one run here that is not undone yet, saved or not.
   * Returns nothing if there is none; edits that changed nothing are passed over.
   */
  undo(): Undone | undefined;
  /**
   * Runs a new edit that reverses the last undo, saved or not.
   * Returns nothing if there is none, or if an edit has changed something since.
   */
  redo(): Redone | undefined;
  /** Calls back after every change, with the edits that it lost; the result ends the subscription. */
  subscribe(listener: (lost: readonly Lost[]) => void): () => void;
}

/** An edit that can be undone or redone. */
interface Step {
  /** The edit as it was first run. */
  edit: Edit;
  /** What ran last for it: the edit itself, or the reversal that undid or redid it. */
  ran: Edit;
  /** The edit that reverses `ran`. */
  reversal: Edit;
}

/** A store whose server is a file on this device. */
export class FileStore implements Store {
  #confirmed: Tree;
  #tree: Tree;
  #unconfirmed: readonly Edit[] = [];
  #done: Step[] = [];
  #undone: Step[] = [];
  /** The edit that each reversal reversed, which may be a reversal too. */
  readonly #reversed = new WeakMap<Edit, Edit>();
  readonly #listeners = new Set<(lost: readonly Lost[]) => void>();

  constructor(tree: Tree) {
    this.#confirmed = tree;
    this.#tree = tree;
  }

  get tree(): Tree {
    return this.#tree;
  }

  get confirmed(): Tree {
    return this.#confirmed;
  }

  get unconfirmed(): readonly Edit[] {
    return this.#unconfirmed;
  }

  run(edit: Edit): Applied {
    const before = this.#tree;
    const applied = apply(before, edit);
    if (applied.ok) {
      const reversal = reverse(before, applied.tree);
      if (reversal !== undefined) {
        this.#done.push({ edit, ran: edit, reversal });
        this.#undone = [];
      }
      this.#accept(edit, applied.tree);
    }
    return applied;
  }

  undo(): Undone | undefined {
    return this.#reverseLast(this.#done, this.#undone);
  }

  redo(): Redone | undefined {
    return this.#reverseLast(this.#undone, this.#done);
  }

  /**
   * Confirms the edits that were unconfirmed when `tree` was taken for writing, once the file is written.
   * Edits made in the meantime stay unconfirmed.
   */
  saved(written: readonly Edit[]): void {
    this.#confirmed = replay(this.#confirmed, this.#unconfirmed.filter((edit) => written.includes(edit))).tree;
    this.#unconfirmed = this.#unconfirmed.filter((edit) => !written.includes(edit));
    this.#notify([]);
  }

  /** Takes over a file that changed on its own, and runs the unconfirmed edits again on it. */
  reload(file: Tree): void {
    this.#confirmed = carryIds(this.#confirmed, file);
    const before = this.#unconfirmed;
    const kept: Edit[] = [];
    const lost: Lost[] = [];
    // An edit may change something else in the new tree than it did before, and then so must its reversal.
    const again = new Map<Edit, { ran: Edit; reversal: Edit | undefined }>();
    this.#tree = this.#confirmed;
    for (const earlier of before) {
      const reversed = this.#reversed.get(earlier);
      const isReplayed = reversed !== undefined && before.includes(reversed);
      const edit = isReplayed ? again.get(reversed)?.reversal : earlier;
      if (edit === undefined) continue;
      const applied = apply(this.#tree, edit);
      if (!applied.ok) {
        lost.push({ edit, refused: applied.refused });
        continue;
      }
      if (reversed !== undefined) this.#reversed.set(edit, again.get(reversed)?.ran ?? reversed);
      again.set(earlier, { ran: edit, reversal: reverse(this.#tree, applied.tree) });
      kept.push(edit);
      this.#tree = applied.tree;
    }
    this.#unconfirmed = kept;
    const renew = (steps: Step[]): Step[] =>
      steps.flatMap((step) => {
        if (!before.includes(step.ran)) return [step];
        const { ran, reversal } = again.get(step.ran) ?? {};
        return ran === undefined || reversal === undefined ? [] : [{ edit: step.edit, ran, reversal }];
      });
    this.#done = renew(this.#done);
    this.#undone = renew(this.#undone);
    this.#notify(lost);
  }

  subscribe(listener: (lost: readonly Lost[]) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  /** Reverses the last of the steps in `from`, which can then be reversed again from `to`. */
  #reverseLast(from: Step[], to: Step[]): (Applied & { edit: Edit }) | undefined {
    const last = from.pop();
    if (last === undefined) return undefined;
    const { edit, ran, reversal } = last;
    const before = this.#tree;
    const applied = apply(before, reversal);
    if (applied.ok) {
      const back = reverse(before, applied.tree);
      if (back !== undefined) to.push({ edit, ran: reversal, reversal: back });
      this.#reversed.set(reversal, ran);
      this.#accept(reversal, applied.tree);
    }
    return { ...applied, edit };
  }

  #accept(edit: Edit, tree: Tree): void {
    this.#tree = tree;
    this.#unconfirmed = [...this.#unconfirmed, edit];
    this.#notify([]);
  }

  #notify(lost: readonly Lost[]): void {
    for (const listener of [...this.#listeners]) listener(lost);
  }
}

/** The edit that leads from the tree after an edit to the one before it, or nothing if they say the same. */
function reverse(before: Tree, after: Tree): Edit | undefined {
  const args = difference(after, before);
  return args === undefined ? undefined : { name: 'revert', args };
}
