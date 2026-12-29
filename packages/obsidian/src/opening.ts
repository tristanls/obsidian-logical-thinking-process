import type { ViewState } from 'obsidian';

/** Added to the state of a view, it asks for the text of a tree instead of the drawing. */
export const AS_TEXT = { ltp: 'text' };

/** Whether a tab that is asked for the text of a note is to show the drawing of its tree instead. */
export function opensAsTree({ type, state = {} }: ViewState, shown: ViewState, isTree: (path: string) => boolean): boolean {
  const { file } = state;
  if (type !== 'markdown' || typeof file !== 'string' || !isTree(file)) return false;
  // Obsidian gives `source` only for a note that was shown as text before: on the way back to it, in a restored tab and in a copy of one.
  if ('source' in state || 'ltp' in state) return false;
  // A link within the text stays in the text.
  return shown.type !== 'markdown' || shown.state?.['file'] !== file;
}

/** The number of the entity or note that a link or a search result leads to, from what Obsidian tells a view about it. */
export function numberAt(state: unknown): string | undefined {
  const { subpath, match } = (state ?? {}) as { subpath?: string; match?: { content: string; matches: [number, number][] } };
  if (subpath !== undefined) return /^#\^([\w-]+)$/.exec(subpath)?.[1];
  const [first] = match?.matches ?? [];
  if (match === undefined || first === undefined) return undefined;
  const end = match.content.indexOf('\n', first[0]);
  // What stands beneath an entity belongs to it, and only the line of the entity ends in its number.
  return [...match.content.slice(0, end === -1 ? undefined : end).matchAll(/ \^([\w-]+)$/gm)].at(-1)?.[1];
}
