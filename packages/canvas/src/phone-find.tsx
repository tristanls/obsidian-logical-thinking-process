import { useLayoutEffect, useMemo, useRef } from 'react';
import type { RefObject } from 'react';
import { List, Neighbor, Remark, useShown } from './lists.tsx';
import { Section } from './phone-parts.tsx';
import { search } from './search.ts';

export function Find({ query, place, onQuery }: { query: string; place: RefObject<number>; onQuery: (query: string) => void }) {
  const { tree } = useShown();
  const field = useRef<HTMLInputElement>(null);
  // Within the tap that opened the page, or a phone would not bring up its keyboard.
  useLayoutEffect(() => {
    field.current!.focus();
    field.current!.select();
  }, []);
  const found = useMemo(() => search(tree, query), [tree, query]);
  const entities = new Map(tree.entities.map((entity) => [entity.id, entity]));
  const notes = new Map(tree.notes.map((note) => [note.id, note]));
  return (
    <>
      <div className="ltp-find">
        <input ref={field} type="search" aria-label="Search text and numbers" placeholder="Text or number" value={query} onChange={({ target }) => onQuery(target.value)} />
      </div>
      <List key={query} place={place}>
        <Section title={query.trim() === '' ? '' : found.length === 0 ? 'Nothing found' : `${found.length} found`}>
          {found.map((id) => {
            const entity = entities.get(id);
            if (entity !== undefined) return <Neighbor key={id} entity={entity} />;
            return <div key={id} className="ltp-group"><Remark note={notes.get(id)!} /></div>;
          })}
        </Section>
      </List>
    </>
  );
}
