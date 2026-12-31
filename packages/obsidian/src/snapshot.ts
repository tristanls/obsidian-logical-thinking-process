import { readTree, writeTree } from '@ltp/engine';

/** The properties of a note that make it a snapshot: the link to its tree, and when it was taken. */
export const OF = 'ltp-snapshot-of';
export const AT = 'ltp-snapshot-at';

/** The text of a snapshot, with a tree and nothing else that its note says of itself, or why there is none. */
export function snapshotText(text: string, link: string, at: Date): { ok: true; text: string } | { ok: false; reason: string } {
  const read = readTree(text);
  if (!read.ok) return read;
  const { tree } = read;
  return { ok: true, text: writeTree({ ...tree, unread: { ...tree.unread, header: [`${OF}: "[[${link}]]"`, `${AT}: ${timeOf(at)}`] } }) };
}

/** Whether two snapshots have the same tree in them, whenever they were taken. */
export function saysTheSame(one: string, other: string): boolean {
  const without = (text: string) => text.split('\n').filter((line) => !line.startsWith(`${OF}:`) && !line.startsWith(`${AT}:`)).join('\n');
  return without(one) === without(other);
}

/** What the link in a property calls its note; Obsidian changes it when that note is renamed. */
export function linkedIn(property: unknown): string | undefined {
  return typeof property === 'string' ? /^\[\[([^\]|#]+)/.exec(property)?.[1] : undefined;
}

/** A snapshot is named after its tree and the day, and from the second one of a day on numbered. */
export function snapshotName(tree: string, at: Date, isTaken: (name: string) => boolean): string {
  const plain = `${tree} ${timeOf(at).slice(0, 10)}`;
  let name = plain;
  for (let count = 2; isTaken(name); count++) name = `${plain} ${count}`;
  return name;
}

/** The time here, as Obsidian writes it in a property. */
function timeOf(at: Date): string {
  const two = (part: number) => String(part).padStart(2, '0');
  return `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}T${two(at.getHours())}:${two(at.getMinutes())}:${two(at.getSeconds())}`;
}
