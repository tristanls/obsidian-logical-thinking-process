import { useMemo } from 'react';
import { scrawl } from './sketch.ts';

/** Fills its parent with a shape and draws its outline by hand; the colors and widths come from the styles. */
export function Frame({ path, of, isBroken = false }: { path: string; of: string; isBroken?: boolean }) {
  const drawn = useMemo(() => scrawl(path, of, isBroken), [path, of, isBroken]);
  return (
    <svg className="ltp-frame" aria-hidden="true">
      <path className="ltp-halo" d={drawn} />
      <path className="ltp-filling" d={path} />
      <path className="ltp-ink" d={drawn} />
    </svg>
  );
}
