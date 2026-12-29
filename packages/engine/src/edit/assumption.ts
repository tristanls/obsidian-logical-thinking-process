import type { Assumption, Id } from '../model.ts';
import { refuse } from './draft.ts';
import type { Draft } from './draft.ts';
import { words } from './text.ts';

/** Writes down what is assumed behind a requirement or a conflict of an Evaporating Cloud. */
export function addAssumption(draft: Draft, args: { id: Id; on: Id; text: string }): void {
  if (draft.tree.kind !== 'ec') refuse('not allowed');
  const on = draft.assumable(args.on);
  const text = words(args.text);
  check(on.assumptions, text);
  (on.assumptions ??= []).push({ id: draft.claim(args.id), text, brokenBy: [], unread: [] });
}

export function setAssumptionText(draft: Draft, args: { assumption: Id; text: string }): void {
  const { assumption, on } = draft.assumption(args.assumption);
  const text = words(args.text);
  if (text === assumption.text) return;
  check(on.assumptions, text);
  assumption.text = text;
}

/** Removes an assumption; the injections that break it stay. */
export function removeAssumption(draft: Draft, args: { assumption: Id }): void {
  const { assumption, on } = draft.assumption(args.assumption);
  const left = on.assumptions!.filter((one) => one !== assumption);
  if (left.length > 0) on.assumptions = left;
  else delete on.assumptions;
}

/** Says that an injection makes an assumption untrue; `removeRelation` takes that back. */
export function breakAssumption(draft: Draft, args: { id: Id; assumption: Id; injection: Id }): void {
  const { brokenBy } = draft.assumption(args.assumption).assumption;
  const to = draft.citable(args.injection);
  if (draft.entity(to).role !== 'INJECTION') refuse('not allowed');
  if (brokenBy.some((relation) => relation.to === to)) refuse('already there');
  brokenBy.push({ id: draft.claim(args.id), to, notes: [], unread: [] });
}

function check(assumptions: readonly Assumption[] | undefined, text: string): void {
  if (assumptions?.some((one) => one.text === text)) refuse('already there');
}
