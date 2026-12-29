import type { Shape } from './board.ts';
import { readLabel } from './label.ts';

/** Writes the boxes and arrows of Goal Trees as text, with new numbers, because the boxes have none; it is empty if there are no boxes. */
export function writeGoalTree(shapes: readonly Shape[]): string {
  const boxes = shapes
    .filter((shape) => shape.kind === 'box')
    .map(({ id, text }) => ({ id, label: readLabel(text) }))
    .sort((one, other) => Number(other.label.role === 'GOAL') - Number(one.label.role === 'GOAL'));
  const numberOf = new Map(boxes.map(({ id }, index) => [id, index + 1]));
  return boxes
    .flatMap(({ id, label }) => {
      const required = shapes.flatMap((shape) => (shape.kind === 'arrow' && shape.to === id ? (numberOf.get(shape.from ?? '') ?? []) : []));
      const number = numberOf.get(id);
      return [
        `- ${label.role} ${number} ${label.text} ^${number}`,
        ...[...new Set(required)].sort((one, other) => one - other).map((one) => `\t- requires ${one}`),
      ];
    })
    .join('\n');
}
