import { Handle, Position } from '@xyflow/react';
import type { Node, NodeProps } from '@xyflow/react';
import { useMemo } from 'react';
import type { CSSProperties } from 'react';
import type { Elsewhere, Entity, Fill, FreeNote, Look, Loop, State, TreeKind } from '@ltp/engine';
import type { Actions } from './actions.ts';
import { HEIGHT, RETURN, widthOf } from './drawing.ts';
import type { Shape } from './drawing.ts';
import { Editor } from './editor.tsx';
import { classesOf, NumberOf, radiusOf, Said } from './entity.tsx';
import { Frame } from './frame.tsx';
import { Backs, From } from './loop.tsx';
import type { Back } from './loop.tsx';
import { Notes, notesOf } from './notes.tsx';
import { curvePath } from './curve.ts';
import { colorStyle } from './picker.tsx';
import { barsPath, boxPath, hatch, ovalPath, scrawl, signPath, strokesOf } from './sketch.ts';

export type ShapeNode = Node<
  {
    shape: Shape;
    /** The kind of the tree. */
    kind: TreeKind;
    /** The UDEs in other trees that violate the entity. */
    violatedBy: readonly Elsewhere[] | undefined;
    /** The entity or free note of which the shape is an appearance. */
    entity: Entity | undefined;
    note: FreeNote | undefined;
    state: State['value'] | undefined;
    /** Its number may still change, because the file does not have it yet. */
    isProvisional: boolean;
    /** The text to start from, if a text box is open in this shape. */
    typing: string | undefined;
    /** An arrow would be released on it. */
    isTarget: boolean;
    /** The kind of loop that the entity is a part of, and the arrows that lead back down from it. */
    loop: Loop['kind'] | undefined;
    backs: readonly Back[];
    /** The number of the entity from which the sign of a loop leads. */
    from: string | undefined;
    /** At which of its edges an obstacle lies in front of it. */
    covered: string;
    /** Arrows can be drawn from its edge. */
    isSource: boolean;
    actions: Actions;
  },
  Shape['kind']
>;
type Props = NodeProps<ShapeNode>;

/** React Flow draws a line only between handles, although the lines here have ends of their own. */
function Ends() {
  return (
    <>
      <Handle type="source" position={Position.Top} isConnectable={false} />
      <Handle type="target" position={Position.Bottom} isConnectable={false} />
    </>
  );
}

/** Leads up from a box to effects that are not shown. */
const MORE = scrawl('M6 34 L6 3 M1.5 9 L6 2 L10.5 9', 'more', true);

const SIDES = ['top', 'right', 'bottom', 'left'];

export function EntityView({ selected, height = HEIGHT, data: { shape, kind, entity, violatedBy, state: value, isProvisional, typing, isTarget, loop, backs, covered, isSource, actions } }: Props) {
  if (entity === undefined) return null;
  const { id, number, text } = entity;
  const marks = `${selected ? 'ltp-selected' : ''} ${isTarget ? 'ltp-target' : ''} ${covered} ${loop === undefined ? '' : `ltp-in-loop ltp-${loop}`}`;
  const fixed = kind === 'ec' ? { x: shape.x, y: shape.y + height / 2 } : { x: shape.x + widthOf(shape) / 2, y: shape.y };
  return (
    <div className={`${classesOf(kind, entity, value)} ${marks}`}>
      <Frame path={'side' in shape && shape.side !== undefined ? signPath(shape.side) : boxPath(widthOf(shape), height, radiusOf(kind))} of={shape.id} isBroken={entity.draft || entity.system !== undefined} />
      <NumberOf entity={entity} isProvisional={isProvisional} />
      {typing === undefined ? <div className="ltp-text">{text}</div> : <Editor text={typing} label={`Text of ${number}`} actions={actions} />}
      <Said kind={kind} entity={entity} violatedBy={violatedBy} onFollow={actions.follow} />
      {isSource && SIDES.map((side) => (
        <div key={side} className={`ltp-edge ltp-edge-${side} nodrag nopan`} onPointerDown={(event) => actions.hold(event, { kind: 'new', from: id, fixed })} />
      ))}
      <Backs backs={backs} actions={actions} />
      <Notes notes={notesOf(entity)} actions={actions} />
      {entity.servesMore && (
        <svg className="ltp-more" viewBox="0 0 12 34" role="img" aria-label="Also serves something not shown"><path d={MORE} /></svg>
      )}
      <Ends />
    </div>
  );
}

export function NoteView({ selected, data: { note, typing, actions } }: Props) {
  return (
    <div className={`ltp-note ${selected ? 'ltp-selected' : ''}`}>
      {typing === undefined ? note?.text : <Editor text={typing} label="Note" actions={actions} />}
    </div>
  );
}

export function MarkView({ selected, data: { shape, isTarget, actions } }: Props) {
  if (shape.kind !== 'mark') return null;
  const isAll = shape.group.kind === 'all of';
  return (
    <div role="group" aria-label={isAll ? 'AND' : 'MAG'} className={`ltp-mark ${isAll ? 'ltp-all' : 'ltp-partly'} ${selected ? 'ltp-selected' : ''} ${isTarget ? 'ltp-target' : ''}`}>
      <Frame path={(isAll ? ovalPath : barsPath)(shape.width, shape.height)} of={shape.id} />
      {!isAll && 'MAG'}
      <Notes notes={notesOf(shape.group)} actions={actions} />
      <Ends />
    </div>
  );
}

export function StubView({ selected, data: { shape, kind, isTarget, actions } }: Props) {
  if (shape.kind !== 'stub') return null;
  return (
    <div
      className={`ltp-mark ltp-stub ${selected ? 'ltp-selected' : ''} ${isTarget ? 'ltp-target' : ''}`}
      title={shape.number === undefined ? 'Causes not yet considered' : 'An archived entity'}
    >
      <Frame path={boxPath(shape.width, shape.height, radiusOf(kind, 6))} of={shape.id} isBroken />
      {shape.number ?? '?'}
      <Notes notes={notesOf(shape.cause)} actions={actions} />
      <Ends />
    </div>
  );
}

/** A cause that stands above its effect, because a loop leads back from it. */
export function ReturnView({ selected, data: { shape, from, isTarget, actions } }: Props) {
  if (shape.kind !== 'return') return null;
  const { cause, loop, says } = shape;
  const [wording, ...notes] = notesOf(cause);
  const id = wording?.id;
  const isWorded = cause.notes.length > 0;
  return (
    <div className={`ltp-return ltp-${loop} ${selected ? 'ltp-selected' : ''} ${isTarget ? 'ltp-target' : ''}`}>
      <Frame path={boxPath(shape.width, shape.height, 14)} of={shape.id} />
      <From cause={cause.id} loop={loop} from={shape.from} number={from ?? ''} actions={actions} />
      <div
        className={`ltp-says ${isWorded ? 'ltp-worded' : ''}`}
        style={{ WebkitLineClamp: RETURN.lines, lineHeight: `${RETURN.line}px` }}
        title={says}
        onDoubleClick={({ currentTarget }) => isWorded && id !== undefined && actions.editNote(id, says, currentTarget)}
      >
        {says}
      </div>
      <Notes notes={isWorded ? notes : notesOf(cause)} actions={actions} />
      <Ends />
    </div>
  );
}

/** Only the line and the name of a curve respond to the pointer, so that the canvas inside an area stays the canvas. */
export function CurveView({ selected, data: { shape, typing, actions } }: Props) {
  if (shape.kind !== 'area' && shape.kind !== 'boundary') return null;
  const { id, curve: { points, stroke, width, style, opacity }, kind, x, y } = shape;
  const path = curvePath(points, kind === 'area', { x, y });
  const area = shape.kind === 'area' ? shape : undefined;
  return (
    <div className={`ltp-curve ltp-${kind} ${selected ? 'ltp-selected' : ''}`} style={colorStyle(area?.curve.color ?? 'transparent', stroke)}>
      <Strokes path={path} of={id} fill={area === undefined || area.curve.color === 'transparent' ? undefined : area.curve.fill} width={width} style={style} opacity={opacity} />
      {area !== undefined && (area.curve.name !== '' || typing !== undefined) && (
        <div className="ltp-area-name nodrag nopan" onPointerDown={(event) => typing === undefined && actions.holdName(event, id)} style={{ left: area.name.x + area.name.width / 2 - x, top: area.name.y - y, minWidth: area.name.width }}>
          {typing === undefined ? area.curve.name : <Editor text={typing} label="Name of the area" actions={actions} />}
        </div>
      )}
      <Ends />
    </div>
  );
}

/** The path and the ID stay the same while a curve is moved, and the strokes with them. */
function Strokes({ path, of, fill, width, style, opacity }: { path: string; of: string; fill: Fill | undefined } & Omit<Look, 'stroke'>) {
  const { line: thickness, dashes, filling: weight } = strokesOf({ width, style });
  const line = useMemo(() => scrawl(path, of, style !== 'solid'), [path, of, style]);
  const filling = useMemo(() => (fill === undefined || fill === 'solid' ? path : hatch(path, of, fill, width)), [path, of, fill, width]);
  return (
    <svg className="ltp-frame" aria-hidden="true" style={{ '--ltp-ink-width': `${thickness}px` } as CSSProperties}>
      <path className="ltp-halo" d={line} />
      <g opacity={opacity / 100}>
        {fill !== undefined && <path className={fill === 'solid' ? 'ltp-solid' : 'ltp-hatching'} d={filling} strokeWidth={weight} />}
        <path className="ltp-ink" d={line} strokeDasharray={dashes} />
      </g>
      <path className="ltp-reach" d={path} />
    </svg>
  );
}

export function OutlineView({ data: { shape } }: Props) {
  if (shape.kind !== 'outline') return null;
  return <div className="ltp-outline"><Frame path={boxPath(shape.width, shape.height, 16)} of={shape.id} isBroken /></div>;
}
