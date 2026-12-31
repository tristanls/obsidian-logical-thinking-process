import type { Cause, Citation, Group, Id, Unknown } from './model.ts';

/** What became of an arrow or of the mark of a group between two trees; one that stayed has none. */
export type Fate = 'new' | 'gone' | 'changed';

/** The causes of one effect in two trees, as one list. */
export interface Merged {
  /** Those of the later tree, and among them what is gone, each in the group in which it stood if that is still there. */
  causes: Cause[];
  /** By the ID of the cause or group; a cause is changed if its arrow stayed, but is grouped in another way now. */
  fates: ReadonlyMap<Id, Fate>;
  /** The groups that fell apart, each with those of its causes that stand by themselves now, or are gone. */
  parted: { group: Group; causes: Id[] }[];
  /** Causes that were there before are grouped in another way now. */
  isRegrouped: boolean;
}

export type Leaf = Citation | Unknown;
interface Place {
  leaf: Leaf;
  /** The innermost group around it. */
  within: Group | undefined;
}

/** The entities and `?` that causes consist of, at any depth of grouping. */
export function leavesOf(causes: readonly Cause[]): Leaf[] {
  return placesOf(causes).map(({ leaf }) => leaf);
}

/**
 * Lays the causes of an effect in an earlier tree over those in a later one.
 * An arrow stays if it leads from the same entity, however it is grouped, and a group stays if it shares a cause with one there was.
 */
export function mergeCauses(before: readonly Cause[], after: readonly Cause[]): Merged {
  const fates = new Map<Id, Fate>();
  const earlierGroup = pairGroups(groupsOf(before), groupsOf(after));
  const laterGroup = new Map([...earlierGroup].map(([later, earlier]) => [earlier, later]));

  const left = new Set(placesOf(before));
  const places = placesOf(after);
  const later = new Map<Leaf, Place>();
  for (const isSamePlace of [true, false]) {
    for (const place of places) {
      if ([...later.values()].includes(place)) continue;
      const same = [...left].find(({ leaf, within }) => keyOf(leaf) === keyOf(place.leaf) && (!isSamePlace || within === (place.within && earlierGroup.get(place.within)) && (within === undefined) === (place.within === undefined)));
      if (same === undefined) continue;
      left.delete(same);
      later.set(same.leaf, place);
      if (!isSamePlace || place.within?.kind !== same.within?.kind) fates.set(place.leaf.id, 'changed');
    }
  }
  const isRegrouped = fates.size > 0;
  const stayed = new Set([...later.values()].map(({ leaf }) => leaf));
  for (const { leaf } of places) if (!stayed.has(leaf)) fates.set(leaf.id, 'new');
  for (const { leaf } of left) fates.set(leaf.id, 'gone');
  for (const group of groupsOf(after)) {
    const earlier = earlierGroup.get(group);
    if (earlier === undefined) fates.set(group.id, 'new');
    else if (earlier.kind !== group.kind) fates.set(group.id, 'changed');
  }

  const gone = new Set<Cause>([...left].map(({ leaf }) => leaf));
  /** What is gone from a group that is still there. */
  const lost = new Map<Group, Cause[]>();
  const parted: Merged['parted'] = [];
  const remainsOf = (cause: Cause): Cause[] => {
    if (!('members' in cause)) return gone.has(cause) ? [cause] : [];
    const members = cause.members.flatMap(remainsOf);
    const same = laterGroup.get(cause);
    if (same !== undefined) {
      lost.set(same, [...(lost.get(same) ?? []), ...members]);
      return [];
    }
    const alone = cause.members.flatMap((member) => {
      const place = 'members' in member ? undefined : later.get(member);
      return place === undefined || place.within !== undefined ? [] : [place.leaf.id];
    });
    if (alone.length > 0) {
      const causes = [...alone, ...leavesOf(members).map(({ id }) => id)];
      // One cause that is left of several does not show that there was a group.
      if (causes.length > 1) parted.push({ group: cause, causes });
      return members;
    }
    if (members.length < Math.min(2, cause.members.length)) return members;
    fates.set(cause.id, 'gone');
    return [{ ...cause, members }];
  };
  const apart = before.flatMap(remainsOf);
  const whole = (cause: Cause): Cause => ('members' in cause ? { ...cause, members: [...cause.members.map(whole), ...(lost.get(cause) ?? [])] } : cause);
  return { causes: [...after.map(whole), ...apart], fates, parted, isRegrouped };
}

const keyOf = (leaf: Leaf): string => (leaf.kind === 'entity' ? `entity ${leaf.entity}` : '?');

function placesOf(causes: readonly Cause[], within?: Group): Place[] {
  return causes.flatMap((cause) => ('members' in cause ? placesOf(cause.members, cause) : [{ leaf: cause, within }]));
}

/** The groups among causes, at any depth. */
export function groupsOf(causes: readonly Cause[]): Group[] {
  return causes.flatMap((cause) => ('members' in cause ? [cause, ...groupsOf(cause.members)] : []));
}

/** For each later group the earlier one that has most in common with it, if any has. */
function pairGroups(before: readonly Group[], after: readonly Group[]): Map<Group, Group> {
  const pairs = after.flatMap((later) => before.map((earlier) => {
    const keys = leavesOf([earlier]).map(keyOf);
    const shared = leavesOf([later]).filter((leaf) => {
      const at = keys.indexOf(keyOf(leaf));
      if (at !== -1) keys.splice(at, 1);
      return at !== -1 && leaf.kind === 'entity';
    }).length;
    return { later, earlier, shared, isSame: earlier.id === later.id, isSameKind: earlier.kind === later.kind };
  })).filter(({ shared, isSame }) => shared > 0 || isSame);
  pairs.sort((a, b) => Number(b.isSame) - Number(a.isSame) || b.shared - a.shared || Number(b.isSameKind) - Number(a.isSameKind));
  const paired = new Map<Group, Group>();
  const taken = new Set<Group>();
  for (const { later, earlier } of pairs) {
    if (paired.has(later) || taken.has(earlier)) continue;
    paired.set(later, earlier);
    taken.add(earlier);
  }
  return paired;
}
