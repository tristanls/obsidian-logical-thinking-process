import { placeInCloud } from '@ltp/canvas/cloud';
import { entity, tree, writeTree } from '@ltp/engine';
import type { Tree, TreeKind } from '@ltp/engine';

export const KINDS: { kind: TreeKind; name: string }[] = [
  { kind: 'goal', name: 'Goal Tree' },
  { kind: 'crt', name: 'Current Reality Tree' },
  { kind: 'frt', name: 'Future Reality Tree' },
  { kind: 'ec', name: 'Evaporating Cloud' },
  { kind: 'prt', name: 'Prerequisite Tree' },
];

const citing = { notes: [], unread: [] };
const requires = (id: string) => ({ kind: 'entity' as const, id: `requires ${id}`, entity: id, ...citing });
const at = (id: string, role: Parameters<typeof placeInCloud>[0], index: number) => ({ id: `at ${id}`, of: id, ...placeInCloud(role, index) });

/** A cloud always has the same five entities, so a new one has them already, without a text. */
const CLOUD: Partial<Tree> = {
  next: 6,
  entities: [
    entity({ id: '1', number: '1', role: 'OBJECTIVE', text: '', causes: [requires('2'), requires('3')] }),
    entity({ id: '2', number: '2', role: 'REQUIREMENT', text: '', causes: [requires('4')] }),
    entity({ id: '3', number: '3', role: 'REQUIREMENT', text: '', causes: [requires('5')] }),
    entity({ id: '4', number: '4', role: 'PREREQUISITE', text: '', conflictsWith: [{ id: 'conflict', to: '5', ...citing }] }),
    entity({ id: '5', number: '5', role: 'PREREQUISITE', text: '' }),
  ],
  positions: [at('1', 'OBJECTIVE', 0), at('2', 'REQUIREMENT', 0), at('3', 'REQUIREMENT', 1), at('4', 'PREREQUISITE', 0), at('5', 'PREREQUISITE', 1)],
};

/** A note with a new tree, named after its kind and, if that is taken, numbered from 2. */
export function newTree(kind: TreeKind, isTaken: (name: string) => boolean): { name: string; text: string } {
  const plain = KINDS.find((one) => one.kind === kind)!.name;
  const name = freeName(plain, isTaken);
  return { name, text: writeTree(tree({ kind, title: name, ...(kind === 'ec' && CLOUD) })) };
}

/** The name itself or, if that is taken, the first free one numbered from 2. */
export function freeName(plain: string, isTaken: (name: string) => boolean): string {
  let name = plain;
  for (let count = 2; isTaken(name); count++) name = `${plain} ${count}`;
  return name;
}
