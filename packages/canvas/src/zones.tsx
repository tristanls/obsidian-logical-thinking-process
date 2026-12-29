import { ZONES } from '@ltp/engine';
import type { Edit, Zone } from '@ltp/engine';
import { Field, Part } from './details.tsx';
import type { Unkept } from './details.tsx';
import { useShown } from './lists.tsx';
import { ZONE_NAMES } from './words.ts';

/** The system that a Goal Tree is about, as three lists of names; each change is an edit of its own. */
export function Zones({ unkept, onRun }: {
  unkept: Unkept;
  /** Returns whether the edit was accepted; without it, the names can only be read. */
  onRun?: ((edit: Edit) => boolean) | undefined;
}) {
  const { tree } = useShown();
  return ZONES.map((zone) => (
    <Part key={zone} title={ZONE_NAMES[zone]}>
      {tree.zones[zone].names.map((name) => (onRun === undefined ? <div key={name}>{name}</div> : (
        <div key={name} className="ltp-row ltp-named">
          <Field
            unkept={unkept}
            label={`Name in ${zone}`}
            value={name}
            onKeep={(to) => onRun(to === '' ? { name: 'removeFromZone', args: { zone, name } } : { name: 'renameInZone', args: { zone, name, to } })}
          />
          <select aria-label={`Zone of ${name}`} value={zone} onChange={({ target }) => onRun({ name: 'moveToZone', args: { name, from: zone, to: target.value as Zone } })}>
            {ZONES.map((one) => <option key={one} value={one}>{ZONE_NAMES[one]}</option>)}
          </select>
          <button type="button" aria-label={`Remove ${name}`} onClick={() => onRun({ name: 'removeFromZone', args: { zone, name } })}>✕</button>
        </div>
      )))}
      {onRun !== undefined && <Field unkept={unkept} label={`New name in ${zone}`} placeholder="Add a name" onKeep={(name) => onRun({ name: 'addToZone', args: { zone, name } })} />}
    </Part>
  ));
}
