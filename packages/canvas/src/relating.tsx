import { useEffect, useMemo, useRef, useState } from 'react';
import type { Elsewhere, Entity, Tree } from '@ltp/engine';
import { Neighbor, ShownContext } from './lists.tsx';
import type { Others } from './lists.tsx';
import { candidates } from './relate.ts';
import type { Kinship } from './relate.ts';

const EMPTY: Record<Kinship, string> = {
  mirrors: 'Every UDE is mirrored already. Search to find one anyway.',
  'same as': 'No other tree has an entity with this text. Search to find one.',
  violates: 'There is no Goal Tree with anything else to violate.',
  satisfies: 'There is no Goal Tree with anything else to satisfy.',
};
const SUGGESTED: Record<Kinship, string> = {
  mirrors: 'UDEs that no DE mirrors yet', 'same as': 'With the same text', violates: 'What the system needs', satisfies: 'What the system needs',
};
const TITLES: Record<Kinship, string> = { mirrors: 'Mirrors', 'same as': 'Is the same as', violates: 'Violates', satisfies: 'Satisfies' };

/** Asks for the entity in another tree that this one mirrors, violates, satisfies or is the same as. */
export function Relating({ tree, others, entity, kinship, onRelate, onClose }: {
  tree: Tree;
  others: ReturnType<Others>;
  entity: Entity;
  kinship: Kinship;
  onRelate: (to: Elsewhere) => void;
  onClose: () => void;
}) {
  const field = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  useEffect(() => field.current?.focus(), []);
  const found = useMemo(() => candidates(tree, others, entity.id, kinship, query), [tree, others, entity.id, kinship, query]);
  const isAsked = query.trim() !== '';
  const relate = (other: Tree, { number }: Entity) => onRelate({ file: others.nameOf(other), number });
  return (
    <form
      className="ltp-panel ltp-outcome ltp-relating"
      onSubmit={(event) => {
        event.preventDefault();
        const [first] = found;
        if (isAsked && found.length === 1 && first!.entities.length === 1) relate(first!.tree, first!.entities[0]!);
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        onClose();
      }}
    >
      {/* The panel may cover the entity in the drawing. */}
      <div><b>{entity.number}</b> {entity.text}</div>
      <strong>{TITLES[kinship]}</strong>
      <input ref={field} type="search" aria-label="Search the other trees" placeholder="Text or number" value={query} onChange={({ target }) => setQuery(target.value)} />
      <div className="ltp-page">
        {found.length === 0 && <p className="ltp-none">{isAsked ? 'Nothing found' : EMPTY[kinship]}</p>}
        {found.map(({ tree: other, entities }) => (
          <section key={others.nameOf(other)}>
            <h2>{others.nameOf(other)}{!isAsked && `: ${SUGGESTED[kinship]}`}</h2>
            <ShownContext value={{ tree: other, known: new Set(other.entities.map(({ id }) => id)), onVisit: () => {} }}>
              {entities.map((one) => <Neighbor key={one.id} entity={one} onTap={() => relate(other, one)} />)}
            </ShownContext>
          </section>
        ))}
      </div>
      <span className="ltp-buttons"><button type="button" onClick={onClose}>Cancel</button></span>
    </form>
  );
}
