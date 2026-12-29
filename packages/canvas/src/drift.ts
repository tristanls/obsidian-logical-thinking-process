/** How far something strays from its exact place, from -1 to 1, in one of the ways in which it can; the same answer every time. */
export type Drift = (way: string, of: string) => number;

/**
 * Looks accidental, as if placed by hand, but follows from what is placed,
 * so that nothing moves when the same thing is arranged again.
 */
export const drift: Drift = (way, of) => {
  // FNV-1a, with a last mixing, because numbers that differ only at the end would otherwise come out alike.
  let hash = 0x811c9dc5;
  for (const letter of `${way}\n${of}`) hash = Math.imul(hash ^ letter.codePointAt(0)!, 0x01000193);
  hash = Math.imul(hash ^ (hash >>> 15), 0x2c1b3c6d);
  hash = Math.imul(hash ^ (hash >>> 12), 0x297a2d39);
  return ((hash ^ (hash >>> 15)) >>> 0) / 0x7fffffff - 1;
};
