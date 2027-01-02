import type { Entity, FreeNote, Id, Question, Tree } from '@ltp/engine';

/** The order in which the kinds are listed: first what keeps edits from an entity, then what the author left open, then what the logic lacks, then wording. */
const KINDS = Object.keys({
  'repeated number': 0, 'repeated note number': 0,
  'no conflict': 0, 'no assumption': 0, 'unbroken conflict': 0, 'breaks nothing': 0,
  'open obstacle': 0, 'unknown cause': 0, draft: 0, reservation: 0, 'mutual causes': 0, 'mutual requirements': 0,
  'many goals': 0, 'many success factors': 0, 'many objectives': 0, 'many schwerpunkte': 0, 'out of reach': 0, 'met without': 0, 'serves nothing': 0, 'no obstacle': 0,
  'causes lost': 0, 'no critical cause': 0, 'many critical causes': 0, 'no desired effect': 0, mirror: 0,
  'violates nothing': 0, violation: 0, 'satisfies nothing': 0, satisfaction: 0,
  'joined ideas': 0, 'missing solution': 0, 'worded as action': 0,
} satisfies Record<Question['kind'], 0>) as Question['kind'][];

/** The kinds that are about a number of entities, and not about how they relate. */
const LISTED: readonly Question['kind'][] = ['many critical causes', 'many goals', 'many success factors', 'many objectives', 'many schwerpunkte'];

/** A place in the tree where something is unfinished. */
export interface Item {
  /** More than one only if the question is about how they relate; an archived one is left out. */
  entities: Entity[];
  /** The free notes that the question is about, in place of entities. */
  notes?: FreeNote[];
  /** The reservations about the entity. */
  reservations: string[];
}

export interface Section {
  kind: Question['kind'];
  items: Item[];
}

/** The questions by their kind, each entity once in every kind; a kind without questions is left out. */
export function sectionsOf({ entities, notes }: Tree, questions: readonly Question[]): Section[] {
  const byId = new Map(entities.map((entity) => [entity.id, entity]));
  return KINDS.flatMap((kind) => {
    const items = new Map<Id, Item>();
    const itemOf = (ids: readonly Id[]): Item => {
      const key = ids.join(' ');
      const item = items.get(key) ?? { entities: ids.flatMap((id) => byId.get(id) ?? []), reservations: [] };
      items.set(key, item);
      return item;
    };
    for (const question of questions) {
      if (question.kind !== kind) continue;
      if (question.kind === 'repeated note number') itemOf(question.notes).notes = notes.filter(({ id }) => question.notes.includes(id));
      else if (question.kind === 'reservation') itemOf([question.entity]).reservations.push(question.reservation);
      // The one that is met comes first, because the question can be dismissed there.
      else if (question.kind === 'met without') itemOf([question.entity, ...question.without]);
      else if (LISTED.includes(question.kind) && 'entities' in question) question.entities.forEach((id) => itemOf([id]));
      else itemOf('entities' in question ? question.entities : [question.entity]);
    }
    return items.size === 0 ? [] : [{ kind, items: [...items.values()] }];
  });
}
