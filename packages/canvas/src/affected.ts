import { impact } from '@ltp/engine';
import type { Entity, Id, Impact, Tree } from '@ltp/engine';

/** An effect of what is about to be dropped. */
export interface Affected {
  entity: Entity;
  result: Impact['result'];
  /** Whether it is to be dropped too; nothing if that is not asked, because it still holds. */
  isChecked?: boolean;
}

/** What the author decided against or beyond the suggestion: `true` drops an effect, `false` keeps it. */
export type Decisions = ReadonlyMap<Id, boolean>;

/** The effects of dropping entities; a decision that is no longer asked for has no influence. */
export function affectedBy(tree: Tree, dropped: readonly Id[], decisions: Decisions): Affected[] {
  const kept = [...decisions].filter(([, isDropped]) => !isDropped).map(([id]) => id);
  const accepted = new Set<Id>();
  let found = impact(tree, dropped, kept);
  // An effect dropped by decision may affect others, on which there may be decisions too.
  for (;;) {
    const more = found.filter(({ entity, result }) => result !== 'weakened' && decisions.get(entity) === true);
    if (more.length === 0) break;
    for (const { entity } of more) accepted.add(entity);
    found = impact(tree, [...dropped, ...accepted], kept);
  }

  const results = new Map(found.map(({ entity, result }) => [entity, result]));
  for (const id of accepted) {
    const others = [...accepted].filter((other) => other !== id);
    const own = impact(tree, [...dropped, ...others], kept).find(({ entity }) => entity === id);
    if (own !== undefined) results.set(id, own.result);
  }
  return [...tree.entities, ...tree.archive].flatMap((entity): Affected[] => {
    const result = results.get(entity.id);
    if (result === undefined) return [];
    if (result === 'weakened') return [{ entity, result }];
    return [{ entity, result, isChecked: decisions.get(entity.id) ?? result === 'lost' }];
  });
}

/** Checks or unchecks an effect; to uncheck one that is not lost only takes back that it was checked. */
export function decide(decisions: Decisions, { entity, result }: Affected, isChecked: boolean): Decisions {
  const after = new Map(decisions);
  if (isChecked || result === 'lost') after.set(entity.id, isChecked);
  else after.delete(entity.id);
  return after;
}
