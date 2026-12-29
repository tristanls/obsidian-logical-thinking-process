import type { Id, Tree } from '@ltp/engine';

/** The entities and free notes on the canvas that have every word of the query in their number or text; an exact number comes first. */
export function search({ entities, notes }: Tree, query: string): Id[] {
  const words = query.toLowerCase().split(/\s+/).filter((word) => word !== '');
  if (words.length === 0) return [];
  const found = [...entities, ...notes].filter(({ number, text }) => {
    const all = `${number} ${text}`.toLowerCase();
    return words.every((word) => all.includes(word));
  });
  const isNumber = ({ number }: { number: string }) => number === words.join(' ');
  return [...found.filter(isNumber), ...found.filter((one) => !isNumber(one))].map(({ id }) => id);
}

/** What a link to a number leads to: an entity or free note on the canvas, or else the reason why there is none. */
export function linked({ entities, notes, archive }: Tree, number: string): { id: Id } | { refused: string } {
  const isIt = (one: { number: string }) => one.number === number;
  const found = [...entities, ...notes].find(isIt);
  if (found !== undefined) return { id: found.id };
  return { refused: archive.some(isIt) ? `${number} is in the archive.` : `There is no ${number} in this tree.` };
}
