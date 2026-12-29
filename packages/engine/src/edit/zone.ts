import type { Zone, ZoneList } from '../model.ts';
import { refuse } from './draft.ts';
import type { Draft } from './draft.ts';
import { words } from './text.ts';

/** Adds a name to the system definition of a Goal Tree. */
export function addToZone(draft: Draft, args: { zone: Zone; name: string }): void {
  const { names } = zoneOf(draft, args.zone);
  const name = words(args.name);
  if (names.includes(name)) refuse('already there');
  names.push(name);
}

export function removeFromZone(draft: Draft, args: { zone: Zone; name: string }): void {
  const { names } = zoneOf(draft, args.zone);
  names.splice(placeOf(names, args.name), 1);
}

export function moveToZone(draft: Draft, args: { name: string; from: Zone; to: Zone }): void {
  if (args.from === args.to) refuse('already there');
  removeFromZone(draft, { zone: args.from, name: args.name });
  addToZone(draft, { zone: args.to, name: args.name });
}

export function renameInZone(draft: Draft, args: { zone: Zone; name: string; to: string }): void {
  const { names } = zoneOf(draft, args.zone);
  const place = placeOf(names, args.name);
  const to = words(args.to);
  if (names.includes(to)) refuse('already there');
  names[place] = to;
}

function zoneOf(draft: Draft, zone: Zone): ZoneList {
  if (draft.tree.kind !== 'goal') refuse('not allowed');
  return draft.zone(zone);
}

function placeOf(names: string[], name: string): number {
  const place = names.indexOf(words(name));
  return place === -1 ? refuse('gone') : place;
}
