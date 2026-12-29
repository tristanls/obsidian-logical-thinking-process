import { refuse } from './draft.ts';

/** Text that fits on one line of the file. */
export function oneLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/** One line that says something. */
export function words(text: string): string {
  return oneLine(text) || refuse('not allowed');
}

/** A note as it reads back from the file. */
export function markdown(text: string): string {
  return text
    .split(/\r\n|\r|\n/)
    .map((line) => (line.trim() === '' ? '' : line))
    .join('\n')
    .replace(/\n+$/, '');
}

export function day(date: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : refuse('not allowed');
}
