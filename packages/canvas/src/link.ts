/** Where a link leads; Obsidian finds a note by its name. */
export type Target = { note: string } | { url: string };

const ADDRESS = /^(?:https?|obsidian):\/\/\S+$/i;

/** A link as the file keeps it: a bare name is taken for that of a note, so that Obsidian follows it from the text too. */
export function linkOf(typed: string): string {
  const text = typed.replace(/\s+/g, ' ').trim();
  return text === '' || targetOf(text) !== undefined || /[[\]|#^]|:\/\//.test(text) ? text : `[[${text}]]`;
}

/** Where a link leads, or nothing if it is only words. */
export function targetOf(link: string): Target | undefined {
  const note = /^\[\[([^[\]|]+)(?:\|[^[\]]*)?\]\]$/.exec(link)?.[1]?.trim();
  if (note) return { note };
  const url = /^\[[^\]]*\]\((\S+)\)$/.exec(link)?.[1] ?? link;
  return ADDRESS.test(url) ? { url } : undefined;
}

/** What a link is called on the screen. */
export function nameOf(link: string): string {
  const [, note, alias] = /^\[\[([^[\]|]+)(?:\|([^[\]]*))?\]\]$/.exec(link) ?? [];
  return alias || note || /^\[([^\]]+)\]\(\S+\)$/.exec(link)?.[1] || link;
}
