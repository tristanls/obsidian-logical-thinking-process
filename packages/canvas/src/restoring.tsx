import { useRef, useState } from 'react';
import { stateOf } from '@ltp/engine';
import type { Entity } from '@ltp/engine';
import { classesOf, NumberOf, Said } from './entity.tsx';
import { List, useShown } from './lists.tsx';
import { archived, effectsOf } from './restore.ts';
import type { TreeProps } from './tree-canvas.tsx';
import { FOR_GOOD, termsOf } from './words.ts';

/** The archived entities with what became of them, and for each the way back and the way out. */
export function Archive({ onRestore, onDelete, onFollow }: {
  /** Without these two, the archive can only be read. */
  onRestore?: ((entity: Entity) => void) | undefined;
  onDelete?: ((entity: Entity) => void) | undefined;
  onFollow: TreeProps['onFollow'];
}) {
  const { tree, onVisit } = useShown();
  const place = useRef(0);
  const [query, setQuery] = useState('');
  if (tree.archive.length === 0) return <div className="ltp-page"><p className="ltp-none">Nothing is in the archive.</p></div>;
  const found = archived(tree, query);
  return (
    <>
      <input type="search" aria-label="Search the archive" placeholder="Text or number" value={query} onChange={({ target }) => setQuery(target.value)} />
      <List place={place}>
        {found.length === 0 && <p className="ltp-none">Nothing found</p>}
        {found.map((entity) => {
          const effects = effectsOf(tree, entity.id);
          return (
            <div key={entity.id} className="ltp-archived">
              <div className={classesOf(tree.kind, entity, stateOf(tree, entity))}>
                <NumberOf entity={entity} isProvisional={false} />
                <div className="ltp-text">{entity.text}</div>
                <Said kind={tree.kind} entity={entity} onFollow={onFollow} />
              </div>
              {entity.state?.reason !== undefined && <div>Reason: {entity.state.reason}</div>}
              <div className="ltp-row">
                <span>
                  {effects.length > 0 && `${termsOf(tree.kind, entity.role).still} `}
                  {effects.map(({ id, number, text }, i) => (
                    <span key={id}>{i > 0 && ', '}<button type="button" className="ltp-link" title={text} onClick={() => onVisit(id)}>{number}</button></span>
                  ))}
                </span>
                {onDelete && <button type="button" aria-label={`Delete ${entity.number} for good`} title={FOR_GOOD} onClick={() => onDelete(entity)}>Delete for good</button>}
                {onRestore && <button type="button" aria-label={`Restore ${entity.number}`} onClick={() => onRestore(entity)}>Restore</button>}
              </div>
            </div>
          );
        })}
      </List>
    </>
  );
}
