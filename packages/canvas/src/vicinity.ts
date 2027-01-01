import type { FreeNote, Id } from '@ltp/engine';
import type { Drawing, Line } from './drawing.ts';
import { isCurve, partsOf } from './parts.ts';

/** What stays as it is while something is selected; everything else is faded. */
export interface Vicinity {
  /** The IDs of shapes and lines. */
  ids: ReadonlySet<string>;
  /** Of each line that leads on from the mark of a group, which of its strands; a list, because the canvas compares what it shows as JSON. */
  strands: ReadonlyMap<string, readonly number[]>;
}

/** A line, or one of its strands. */
interface Piece {
  line: Line;
  strand: number;
}

/**
 * What is selected and what is one connection away from it, or nothing if that says nothing of connections.
 * An arrow connects two boxes, whatever marks it passes, so the other members of a group are not connected to each other.
 * An entity that stands in several places is selected in all of them, because each may show other arrows.
 */
export function vicinity(drawing: Drawing, notes: readonly FreeNote[], selection: ReadonlySet<string>): Vicinity | undefined {
  const chosen = new Set(partsOf(drawing, selection).filter((part) => !isCurve(part)).map(({ id }) => id));
  if (chosen.size === 0) return undefined;
  const { shapes, lines } = drawing;
  const shown = new Map<string, Id>(shapes.map((shape) => [shape.id, 'of' in shape ? shape.of : shape.id]));
  const isChosen = (shape: string) => chosen.has(shown.get(shape)!);

  const ids = new Set([...shown.keys()].filter(isChosen));
  const strands = new Map<string, Set<number>>();
  const isPassed = new Set(lines.map(({ to }) => to));
  const isMark = new Set(shapes.filter(({ kind }) => kind === 'mark').map(({ id }) => id));
  for (const first of lines) {
    if (isMark.has(first.from) && isPassed.has(first.from)) continue;
    const pieces = upFrom(first, lines);
    const ends = [first.from, pieces.at(-1)!.line.to];
    if (!ends.some(isChosen) && !pieces.some(({ line }) => chosen.has(line.of.id))) continue;
    for (const id of ends) ids.add(id);
    for (const { line, strand } of pieces) {
      ids.add(line.id);
      strands.set(line.id, (strands.get(line.id) ?? new Set()).add(strand));
    }
  }

  for (const { id, about } of notes) {
    const isAbout = about.some((entity) => chosen.has(entity));
    if (!isAbout && !chosen.has(id)) continue;
    ids.add(`outline ${id}`);
    for (const [shape, of] of shown) if (of === id || (chosen.has(id) && about.includes(of))) ids.add(shape);
  }
  return { ids, strands: new Map([...strands].map(([id, kept]) => [id, [...kept].sort((a, b) => a - b)])) };
}

/** An arrow from where it starts up to the effect, past the marks of all groups around it. */
function upFrom(first: Line, lines: readonly Line[]): Piece[] {
  const pieces: Piece[] = [{ line: first, strand: 0 }];
  for (;;) {
    const { line, strand } = pieces.at(-1)!;
    const on = line.kind === 'member' ? lines.find(({ id }) => id === line.to) : undefined;
    if (on === undefined) return pieces;
    const { end } = line.strands?.[strand] ?? line;
    pieces.push({ line: on, strand: on.strands!.findIndex(({ start }) => start.x === end.x) });
  }
}
