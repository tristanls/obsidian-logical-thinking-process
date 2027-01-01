import { mirroredNumbers, satisfactions, stateOf, violations } from '@ltp/engine';
import type { Elsewhere, Entity, Id, OtherTrees, Relation, Tree } from '@ltp/engine';
import { search } from './search.ts';

/** How an entity is related to one in another tree. */
export type Kinship = 'mirrors' | 'same as' | 'violates' | 'satisfies';

/** What an entity says of those in other trees, in the order in which it is shown. */
export function relationsOf({ mirrors, violates, satisfies, sameAs }: Entity): (Relation<Elsewhere> & { word: Kinship })[] {
  const all: [Kinship, Relation<Elsewhere>[]][] = [['mirrors', mirrors], ['violates', violates], ['satisfies', satisfies], ['same as', sameAs]];
  return all.flatMap(([word, relations]) => relations.map((relation) => ({ ...relation, word })));
}

/** Whether a mirror can be written at an entity: at a DE in an FRT only. */
export function canMirror({ kind }: Tree, { role }: Entity): boolean {
  return kind === 'frt' && role === 'DE';
}

/** Whether a violation can be written at an entity: at a UDE in a CRT only. */
export function canViolate({ kind }: Tree, { role }: Entity): boolean {
  return kind === 'crt' && role === 'UDE';
}

/** Whether it can be written at an entity what it satisfies: at a DE in an FRT only. */
export function canSatisfy({ kind }: Tree, { role }: Entity): boolean {
  return kind === 'frt' && role === 'DE';
}

/** Whether an entity can be said to belong to another system: what a Goal Tree requires, and a change that is up to others. */
export function canBeOfOthers({ kind }: Tree, { role }: Entity): boolean {
  return kind === 'goal' || role === 'INJECTION';
}

/** The other trees with entities that the given one can be related to; those trees without any are left out. */
export interface Candidates {
  tree: Tree;
  entities: Entity[];
}

/**
 * The entities in other trees that have every word of the query and that the entity can be related to, but is not yet.
 * Without a query, those that suggest themselves: UDEs that no DE mirrors, entities with the same text, what the system itself needs, or for an injection of a cloud those of the FRTs.
 */
export function candidates(tree: Tree, others: OtherTrees, of: Id, kinship: Kinship, query: string): Candidates[] {
  const entity = tree.entities.find(({ id }) => id === of);
  if (entity === undefined) return [];
  const relations = kinship === 'same as' ? entity.sameAs : entity[kinship];
  return others.trees.flatMap((other) => {
    if ((kinship === 'mirrors' && other.kind !== 'crt') || ((kinship === 'violates' || kinship === 'satisfies') && other.kind !== 'goal')) return [];
    const related = relations.filter(({ to }) => others.find(to.file, tree) === other).map(({ to }) => to.number);
    const possible = other.entities.filter(({ role, number }) => (kinship !== 'mirrors' || role === 'UDE') && !related.includes(number));
    const entities = query.trim() === '' ? possible.filter(suggests(tree, others, entity, kinship, other)) : inOrder(possible, search(other, query));
    return entities.length === 0 ? [] : [{ tree: other, entities }];
  });
}

/** What is written in another tree about an entity in this one. */
export interface Named {
  word: 'violated by' | 'satisfied by';
  to: Elsewhere;
}

/** For each number in this tree, the UDEs in other trees that violate it and then the DEs that satisfy it, by what a link in this one calls their files. */
export function namedElsewhere(tree: Tree, others: OtherTrees & { nameOf(other: Tree): string }): Map<string, Named[]> {
  const found = new Map<string, Named[]>();
  const add = (word: Named['word'], all: ReturnType<typeof violations>) => {
    for (const { number, by, in: other } of all) {
      found.set(number, [...(found.get(number) ?? []), { word, to: { file: others.nameOf(other), number: by.number } }]);
    }
  };
  add('violated by', violations(tree, others));
  add('satisfied by', satisfactions(tree, others));
  return found;
}

/** The FRTs in which a DE may mirror a UDE of this CRT: those that mirror it already, or else all. */
export function frtsFor(tree: Tree, others: OtherTrees): Tree[] {
  const frts = others.trees.filter(({ kind }) => kind === 'frt');
  const mirroring = frts.filter((frt) => mirroredNumbers(tree, { ...others, trees: [frt] }).size > 0);
  return mirroring.length > 0 ? mirroring : frts;
}

function suggests(tree: Tree, others: OtherTrees, entity: Entity, kinship: Kinship, other: Tree): (candidate: Entity) => boolean {
  if (kinship === 'same as') {
    const isCarriedOver = tree.kind === 'ec' && entity.role === 'INJECTION' && other.kind === 'frt';
    return ({ text, role }) => (text !== '' && text === entity.text) || (isCarriedOver && role === 'INJECTION');
  }
  if (kinship === 'violates' || kinship === 'satisfies') {
    return (candidate) => candidate.system === undefined && !candidate.draft && ['holds', 'planned'].includes(stateOf(other, candidate) ?? '');
  }
  const mirrored = mirroredNumbers(other, { ...others, trees: [tree, ...others.trees] });
  // The same that the CRT lists as a question.
  return (candidate) => {
    const { number, draft, dismissed } = candidate;
    return !mirrored.has(number) && !draft && !dismissed.includes('no desired effect') && stateOf(other, candidate) !== 'dropped';
  };
}

function inOrder(entities: readonly Entity[], ids: readonly Id[]): Entity[] {
  const byId = new Map(entities.map((entity) => [entity.id, entity]));
  return ids.flatMap((id) => byId.get(id) ?? []);
}
