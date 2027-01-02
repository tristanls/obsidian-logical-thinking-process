import type { Assumption, Cause, Entity, Id, Relation } from './model.ts';

/** What can be said beneath an entity, in the order it is written. */
export const ORDER = [
  'state', 'same as', 'mirrors', 'violates', 'satisfies', 'conflicts with', 'draft', 'critical cause', 'schwerpunkt', 'system', 'serves more',
  'owner', 'due', 'link', 'reservation', 'dismissed', 'cause', 'note',
] as const;

export type Place = (typeof ORDER)[number];

/** Names each line written directly beneath an entity, in that order. */
export function linesOfEntity(entity: Entity): string[] {
  const ids = (parts: { id: Id }[]) => parts.map(({ id }) => id);
  const lines: Record<Place, string[]> = {
    state: entity.state === undefined ? [] : ['state'],
    'same as': ids(entity.sameAs),
    mirrors: ids(entity.mirrors),
    violates: ids(entity.violates),
    satisfies: ids(entity.satisfies),
    'conflicts with': ids(entity.conflictsWith),
    draft: entity.draft ? ['draft'] : [],
    'critical cause': entity.criticalCause ? ['critical cause'] : [],
    schwerpunkt: entity.schwerpunkt ? ['schwerpunkt'] : [],
    system: entity.system === undefined ? [] : ['system'],
    'serves more': entity.servesMore ? ['serves more'] : [],
    owner: entity.owner === undefined ? [] : ['owner'],
    due: entity.due === undefined ? [] : ['due'],
    link: entity.links.map((link) => `link ${link}`),
    reservation: entity.reservations.map((reservation) => `reservation ${reservation}`),
    dismissed: entity.dismissed.map((question) => `dismissed ${question}`),
    cause: ids(entity.causes),
    note: ids(entity.notes),
  };
  return ORDER.flatMap((place) => lines[place]);
}

/** Names each line written directly beneath a cause, a relation or an assumption, in the order it is written. */
export function linesBeneath(owner: Cause | Relation<unknown> | Assumption): string[] {
  if ('brokenBy' in owner) return owner.brokenBy.map(({ id }) => id);
  const members = 'members' in owner ? owner.members : [];
  const assumptions = 'assumptions' in owner ? owner.assumptions ?? [] : [];
  return [...members, ...assumptions, ...owner.notes].map(({ id }) => id);
}
