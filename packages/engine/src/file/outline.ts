/** A list item together with everything indented beneath it, as the lines `start` up to `end`. */
export interface Item {
  kind: 'item';
  start: number;
  end: number;
  indent: number;
  content: string;
  children: Element[];
}

/** One line that is not a list item. */
export interface Text {
  kind: 'text';
  start: number;
  end: number;
}

export type Element = Item | Text;

const TAB = 4;

function leading(line: string): string {
  return /^[ \t]*/.exec(line)![0];
}

function width(whitespace: string): number {
  let columns = 0;
  for (const character of whitespace) columns += character === '\t' ? TAB : 1;
  return columns;
}

export function isBlank(line: string): boolean {
  return line.trim() === '';
}

/** The line moved left by a number of columns; a blank line becomes empty. */
export function dedent(line: string, columns: number): string {
  if (isBlank(line)) return '';
  const whitespace = leading(line);
  let taken = 0;
  let rest = 0;
  while (rest < whitespace.length && taken < columns) taken += whitespace[rest++] === '\t' ? TAB : 1;
  return ' '.repeat(Math.max(0, taken - columns)) + line.slice(rest);
}

/** Nests the lines `from` up to `to` by indentation, in tabs or spaces; blank lines are skipped. */
export function outline(lines: readonly string[], from = 0, to = lines.length): Element[] {
  const roots: Element[] = [];
  const open: Item[] = [];
  for (let i = from; i < to; i++) {
    const line = lines[i]!;
    if (isBlank(line)) continue;
    const indent = width(leading(line));
    while (open.length > 0 && open.at(-1)!.indent >= indent) open.pop();
    const siblings = open.at(-1)?.children ?? roots;
    for (const ancestor of open) ancestor.end = i + 1;
    const item = /^[ \t]*-(?: (.*))?$/s.exec(line);
    if (item === null) {
      siblings.push({ kind: 'text', start: i, end: i + 1 });
    } else {
      const element: Item = { kind: 'item', start: i, end: i + 1, indent, content: (item[1] ?? ''), children: [] };
      siblings.push(element);
      open.push(element);
    }
  }
  return roots;
}
