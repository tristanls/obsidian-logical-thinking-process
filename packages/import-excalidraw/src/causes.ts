import { apply } from '@ltp/engine';
import type { Applied, Edit, Id, Tree } from '@ltp/engine';
import type { Link } from './arrows.ts';
import type { Arrow } from './board.ts';
import type { Entered } from './entities.ts';
import type { GroupMark } from './marks.ts';

/** An arrow or a mark that is left out of the causes, for the author to settle. */
export interface Misfit {
  /** The ID of the arrow or mark. */
  shape: string;
  why: Extract<Applied, { ok: false }>['refused'] | 'too few causes' | 'several effects' | 'overlap';
}

export interface Caused {
  tree: Tree;
  misfits: Misfit[];
}

/** The ID of the unknown cause that a MAG mark gains if it is over a single cause. */
export function unknownUnder({ id }: GroupMark): Id {
  return `mark ${id} ?`;
}

/**
 * Gives the entities of a tree the causes that the arrows on its board show, grouped by the marks.
 * The arrows under a mark that is a misfit are causes as if it were not there.
 */
export function addCauses(
  before: Tree,
  { entityOf, unknowns }: Pick<Entered, 'entityOf' | 'unknowns'>,
  links: readonly Link[],
  marks: readonly GroupMark[],
): Caused {
  let tree = before;
  const misfits: Misfit[] = [];
  const run = (shape: Misfit['shape'], edit: Edit) => {
    const applied = apply(tree, edit);
    if (applied.ok) tree = applied.tree;
    else misfits.push({ shape, why: applied.refused });
    return applied.ok;
  };

  /** For each arrow the independent cause that it is, or is part of, so far. */
  const standing = new Map<Arrow['id'], Id>();
  const waiting = new Set(links);
  const add = (link: Link) => {
    if (!waiting.delete(link)) return;
    const id = `arrow ${link.arrow}`;
    const owner = entityOf.get(link.effect)!;
    const isAdded = unknowns.has(link.cause)
      ? run(link.arrow, { name: 'addUnknown', args: { id, owner } })
      : run(link.arrow, { name: 'addCause', args: { id, owner, entity: entityOf.get(link.cause)! } });
    if (isAdded) standing.set(link.arrow, id);
  };

  const joined = marks
    .map((mark) => ({ mark, inside: links.filter(({ arrow }) => mark.arrows.has(arrow)) }))
    // Of two marks over the same arrows, the AND oval is the inner one.
    .sort((one, other) => one.inside.length - other.inside.length || one.mark.kind.localeCompare(other.mark.kind));
  for (const { mark, inside } of joined) {
    const parts = () => new Set(inside.flatMap(({ arrow }) => standing.get(arrow) ?? []));
    const already = parts();
    if (new Set(inside.map(({ effect }) => entityOf.get(effect))).size > 1) {
      misfits.push({ shape: mark.id, why: 'several effects' });
    } else if (links.some((link) => !inside.includes(link) && already.has(standing.get(link.arrow) ?? ''))) {
      misfits.push({ shape: mark.id, why: 'overlap' });
    } else {
      // An arrow is added only with its group, because an entity may be cited again outside of it.
      inside.forEach(add);
      const causes = [...parts()];
      const group = `mark ${mark.id}`;
      if (causes.length < (mark.kind === 'all of' ? 2 : 1)) {
        misfits.push({ shape: mark.id, why: 'too few causes' });
      } else if (
        run(mark.id, {
          name: 'groupCauses',
          args: mark.kind === 'all of' ? { kind: 'all of', group, causes } : { kind: 'partly', group, causes, unknown: unknownUnder(mark) },
        })
      ) {
        for (const { arrow } of inside) if (standing.has(arrow)) standing.set(arrow, group);
      }
    }
  }
  links.forEach(add);
  return { tree, misfits };
}
