/** A note that a link can lead to, and what a link in this tree calls it. */
export interface Linkable {
  path: string;
  link: string;
}

/** What a typed name may mean. */
export interface Suggestion {
  name: string;
  /** Empty for a note outside of any folder. */
  folder: string;
  /** As the file keeps it. */
  link: string;
  /** No note has this name. */
  isNew: boolean;
}

const MOST = 20;

/** The notes that have every word of a typed name in their path, the best match first, and last the name itself if no note has it. */
export function suggested(notes: readonly Linkable[], typed: string): Suggestion[] {
  const text = typed.replace(/^\s*\[\[/, '').replace(/\s+/g, ' ').trim();
  // A web address, or a link that is written out.
  if (text === '' || /[[\]|#^]|:\/\//.test(text)) return [];
  const asked = text.toLowerCase().replace(/\.md$/, '');
  const words = asked.split(' ');
  const ranked = notes.flatMap(({ path, link }) => {
    const [, folder = '', name = ''] = /^(?:(.*)\/)?(.*?)(?:\.md)?$/i.exec(path) ?? [];
    const [whole, last] = [`/${folder}/${name}`.toLowerCase(), name.toLowerCase()];
    const isIn = (place: string) => words.every((word) => place.includes(word));
    const rank = whole.endsWith(`/${asked}`) ? 0 : last.startsWith(asked) ? 1 : isIn(last) ? 2 : isIn(whole) ? 3 : undefined;
    return rank === undefined ? [] : [{ rank, name, folder, link: `[[${link}]]`, isNew: false }];
  });
  ranked.sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name) || a.folder.localeCompare(b.folder));
  const found = ranked.slice(0, MOST).map(({ rank: _, ...suggestion }) => suggestion);
  return ranked[0]?.rank === 0 ? found : [...found, { name: text, folder: '', link: `[[${text}]]`, isNew: true }];
}
