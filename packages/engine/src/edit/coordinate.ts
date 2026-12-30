import { refuse } from './draft.ts';

const FARTHEST = 999_999_999;

/** A coordinate as the file can hold it. */
export function whole(coordinate: number): number {
  const rounded = Math.round(coordinate) || 0;
  return Math.abs(rounded) <= FARTHEST && !Number.isNaN(coordinate) ? rounded : refuse('not allowed');
}
