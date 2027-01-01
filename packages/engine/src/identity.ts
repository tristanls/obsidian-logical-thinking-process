import type { Assumption, Cause, Entity, Id, Note, Relation, Tree } from './model.ts';

/** The tree with every ID derived from content alone, so that everyone who reads a file gets the same IDs. */
export function nameByContent(tree: Tree): Tree {
  return relabel(tree, (_, content) => content);
}

/**
 * The tree `to` with the IDs that the same parts have in `from`.
 * Entities and free notes are matched by number, groups by their members, areas by name, and other parts by what they say.
 */
export function carryIds(from: Tree, to: Tree): Tree {
  const known = new Map<string, Id>();
  relabel(from, (id, content) => {
    known.set(content, id);
    return id;
  });
  const taken = new Set(known.values());
  return relabel(to, (_, content) => {
    const same = known.get(content);
    if (same !== undefined) return same;
    let id = content;
    while (taken.has(id)) id += '~';
    taken.add(id);
    return id;
  });
}

/** Every ID in the tree. */
export function idsOf(tree: Tree): Set<Id> {
  const ids = new Set<Id>();
  relabel(tree, (id) => {
    ids.add(id);
    return id;
  });
  return ids;
}

/** Whether two parts of the tree have the same ID. */
export function repeatsId(tree: Tree): boolean {
  let count = 0;
  const ids = new Set<Id>();
  relabel(tree, (id) => {
    count++;
    ids.add(id);
    return id;
  });
  return ids.size < count;
}

/**
 * Rebuilds the tree with the IDs that `choose` returns.
 * It is given the present ID and a name made from the part's content and place, unique in the tree.
 */
function relabel(tree: Tree, choose: (id: Id, content: string) => Id): Tree {
  const seen = new Map<string, number>();
  const unique = (name: string): string => {
    const count = (seen.get(name) ?? 0) + 1;
    seen.set(name, count);
    return count === 1 ? name : `${name}~${count}`;
  };

  const targets = new Map<Id, { id: Id; content: string }>();
  for (const { id, number } of [...tree.entities, ...tree.archive, ...tree.notes]) {
    const content = unique(number);
    targets.set(id, { id: choose(id, content), content });
  }
  const target = (id: Id) => {
    const found = targets.get(id);
    if (found === undefined) throw new Error(`The tree cites ${id}, which is not in it.`);
    return found;
  };

  const describe = (cause: Cause): string => {
    if (cause.kind === 'unknown') return '?';
    if (cause.kind === 'entity') return target(cause.entity).content;
    return `${cause.kind}(${cause.members.map(describe).sort().join(',')})`;
  };
  const notes = (owner: string, all: Note[]): Note[] =>
    all.map((note) => ({ ...note, id: choose(note.id, unique(`${owner}/note ${note.text}`)) }));
  const causes = (owner: string, all: Cause[]): Cause[] =>
    all.map((cause) => {
      const content = unique(`${owner}/${describe(cause)}`);
      const id = choose(cause.id, content);
      const own = { id, notes: notes(content, cause.notes) };
      if (cause.kind === 'unknown') return { ...cause, ...own };
      if (cause.kind === 'entity') return { ...cause, ...own, entity: target(cause.entity).id, ...assumptions(content, cause.assumptions) };
      return { ...cause, ...own, members: causes(content, cause.members) };
    });
  const relations = <Target>(
    owner: string,
    kind: string,
    all: Relation<Target>[],
    describeTarget: (to: Target) => string,
  ): Relation<Target>[] =>
    all.map((relation) => {
      const content = unique(`${owner}/${kind} ${describeTarget(relation.to)}`);
      return { ...relation, id: choose(relation.id, content), notes: notes(content, relation.notes) };
    });
  const within = <One extends Relation<Id>>(owner: string, kind: string, all: One[]): One[] =>
    relations(owner, kind, all, (to) => target(to).content).map((relation, i) => ({ ...all[i]!, ...relation, to: target(relation.to).id }));
  const assumptions = (owner: string, all: Assumption[] | undefined): { assumptions?: Assumption[] } =>
    all === undefined ? {} : {
      assumptions: all.map((assumption) => {
        const content = unique(`${owner}/assuming ${assumption.text}`);
        return { ...assumption, id: choose(assumption.id, content), brokenBy: within(content, 'broken by', assumption.brokenBy) };
      }),
    };
  const entities = (all: Entity[]): Entity[] =>
    all.map((entity) => {
      const { id, content } = target(entity.id);
      return {
        ...entity,
        id,
        sameAs: relations(content, 'same as', entity.sameAs, (to) => `${to.file}#${to.number}`),
        mirrors: relations(content, 'mirrors', entity.mirrors, (to) => `${to.file}#${to.number}`),
        violates: relations(content, 'violates', entity.violates, (to) => `${to.file}#${to.number}`),
        satisfies: relations(content, 'satisfies', entity.satisfies, (to) => `${to.file}#${to.number}`),
        conflictsWith: within(content, 'conflicts with', entity.conflictsWith).map((conflict, i) => ({
          // The conflict has its new ID already, by which nothing can be found here.
          ...conflict, ...assumptions(`${content}/conflicts with ${target(entity.conflictsWith[i]!.to).content}`, conflict.assumptions),
        })),
        causes: causes(content, entity.causes),
        notes: notes(content, entity.notes),
      };
    });

  return {
    ...tree,
    entities: entities(tree.entities),
    archive: entities(tree.archive),
    notes: tree.notes.map((note) => ({
      ...note,
      id: target(note.id).id,
      about: note.about.map((id) => target(id).id),
    })),
    positions: tree.positions.map((position) => ({
      ...position,
      id: choose(position.id, unique(`${target(position.of).content}@`)),
      of: target(position.of).id,
    })),
    curves: tree.curves.map((curve) => ({
      ...curve,
      // An area keeps its ID when another device draws it anew.
      id: choose(curve.id, unique(curve.kind === 'area' ? `area ${curve.name}` : `boundary ${curve.points.map(({ x, y }) => `${x},${y}`).join(' ')}`)),
    })),
  };
}
