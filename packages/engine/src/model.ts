export type TreeKind = 'crt' | 'frt' | 'goal' | 'prt' | 'ec';

/** Whether an entity needs everything beneath it, rather than following from any one of its causes. */
export function isNecessity(kind: TreeKind): boolean {
  return kind === 'goal' || kind === 'prt' || kind === 'ec';
}

/**
 * Identifies anything an edit can address: an entity, cause, group, relation, assumption, note, position or curve.
 * Unique in the tree, never written to the file, and made up by whoever asks for a new part.
 */
export type Id = string;

export type Role = 'UDE' | 'DE' | 'INJECTION' | 'GOAL' | 'CSF' | 'NC' | 'OBJECTIVE' | 'IO' | 'OBSTACLE' | 'REQUIREMENT' | 'PREREQUISITE';

/** The roles that an entity can have in each kind of tree. */
export const ROLES: Record<TreeKind, readonly Role[]> = {
  crt: ['UDE', 'DE', 'INJECTION'],
  frt: ['UDE', 'DE', 'INJECTION'],
  goal: ['GOAL', 'CSF', 'NC'],
  prt: ['OBJECTIVE', 'IO', 'OBSTACLE'],
  ec: ['OBJECTIVE', 'REQUIREMENT', 'PREREQUISITE', 'INJECTION'],
};

/** Where a name of the system definition belongs, from what the owner of the system decides alone to what is only given. */
export const ZONES = ['span of control', 'sphere of influence', 'external environment'] as const;

export type Zone = (typeof ZONES)[number];

/** The names in one zone, in the order of the author, and each only once. */
export interface ZoneList {
  names: string[];
  unread: Unread[];
}

export interface Tree {
  kind: TreeKind;
  title: string;
  /** The next unused entity number; it only moves forward. */
  next: number;
  /** The next unused injection number; it only moves forward. */
  nextInjection: number;
  entities: Entity[];
  archive: Entity[];
  notes: FreeNote[];
  positions: Position[];
  /** What is drawn by hand behind the entities, the rearmost first. */
  curves: Curve[];
  /** The system that a Goal Tree is about; empty in other trees. */
  zones: Record<Zone, ZoneList>;
  unread: {
    /** Front matter lines that belong to someone else, such as tags. */
    header: string[];
    entities: Unread[];
    archive: Unread[];
    notes: Unread[];
    layout: string[];
  };
}

export interface Entity {
  id: Id;
  /** The permanent public name: `371`, or `i57` for an injection. */
  number: string;
  role?: Role;
  /** One line, without surrounding whitespace. */
  text: string;
  state?: State;
  sameAs: Relation<Elsewhere>[];
  mirrors: Relation<Elsewhere>[];
  /** The goal or conditions of a Goal Tree that a UDE shows to be unmet. */
  violates: Relation<Elsewhere>[];
  /** The goal or conditions of a Goal Tree that a DE helps to meet. */
  satisfies: Relation<Elsewhere>[];
  conflictsWith: Conflict[];
  draft: boolean;
  criticalCause: boolean;
  /** The injection of a Future Reality Tree on which the effort is concentrated; more than one is questioned, never refused. */
  schwerpunkt: boolean;
  /** The system it belongs to, if that is not the one the tree is about. */
  system?: string;
  /** It is also needed for something that the tree does not show. */
  servesMore: boolean;
  owner?: string;
  /** `YYYY-MM-DD` */
  due?: string;
  links: string[];
  reservations: string[];
  /** Questions about this entity that the author has answered for good. */
  dismissed: Dismissible[];
  /**
   * Independent causes, any one of which is enough.
   * In a Goal Tree, Prerequisite Tree or Evaporating Cloud, what the entity requires: only citations, and every one of them is needed.
   * An obstacle stands among what it blocks requires, and itself requires what overcomes it.
   */
  causes: Cause[];
  notes: Note[];
  unread: Unread[];
}

/** The questions that can be dismissed, as the file names them; what is unfinished is finished or removed instead. */
export const DISMISSIBLE = [
  'mutual causes', 'causes lost', 'no desired effect', 'mirror', 'no critical cause', 'joined ideas', 'missing solution',
  'mutual requirements', 'out of reach', 'met without', 'serves nothing', 'violation', 'violates nothing', 'satisfaction', 'satisfies nothing',
  'no obstacle', 'worded as action', 'breaks nothing',
] as const;

export type Dismissible = (typeof DISMISSIBLE)[number];

export interface State {
  /**
   * Where everything required is needed, `holds` says that a condition is met, `dropped` that it cannot be had, and only there it can be `not needed`.
   * An obstacle that `holds` is overcome, and one that is `not needed` is no longer in the way.
   */
  value: 'holds' | 'planned' | 'dropped' | 'not needed';
  /** `YYYY-MM-DD` */
  date?: string;
  /** Who said so; it cannot contain a colon. */
  by?: string;
  reason?: string;
}

/** An entity in another tree file. */
export interface Elsewhere {
  file: string;
  number: string;
}

export interface Relation<Target> {
  id: Id;
  to: Target;
  notes: Note[];
  unread: Unread[];
}

export interface Conflict extends Relation<Id> {
  /** Left out if there are none. */
  assumptions?: Assumption[];
}

/**
 * Why a requirement seems necessary or a conflict inevitable; only an Evaporating Cloud has them.
 * The conflict is dissolved by an injection that makes one of them untrue.
 */
export interface Assumption {
  id: Id;
  /** One line, without surrounding whitespace. */
  text: string;
  /** Injections of the same cloud. */
  brokenBy: Relation<Id>[];
  unread: Unread[];
}

export type Cause = Citation | Group | Unknown;

export interface Citation {
  kind: 'entity';
  id: Id;
  entity: Id;
  /** Left out if there are none. */
  assumptions?: Assumption[];
  notes: Note[];
  unread: Unread[];
}

/** `all of`: every member is required. `partly`: each member contributes some of the effect. */
export interface Group {
  kind: 'all of' | 'partly';
  id: Id;
  members: Cause[];
  notes: Note[];
  unread: Unread[];
}

/** Causes not yet considered, written `?`. */
export interface Unknown {
  kind: 'unknown';
  id: Id;
  notes: Note[];
  unread: Unread[];
}

/** A note on an entity, a cause, a group or a relation. */
export interface Note {
  id: Id;
  /** Markdown, without trailing blank lines. */
  text: string;
}

/** A note about several entities, or about none. */
export interface FreeNote {
  id: Id;
  /** `n1`, `n2`, … */
  number: string;
  /** Markdown, without trailing blank lines. */
  text: string;
  about: Id[];
}

/** One appearance of an entity or a free note on the canvas, in whole units. */
export interface Position {
  id: Id;
  of: Id;
  x: number;
  y: number;
}

/** `#` and the hex code of a color in lower case, with two digits more if it is partly transparent, or `transparent`. */
export type Color = string;

export function isColor(text: string): boolean {
  return /^(?:transparent|#[\da-f]{6}(?:[\da-f]{2})?)$/.test(text);
}

/** How the color of an area is spread over it, as the file names it: in parallel strokes, in crossed ones, evenly, or in one stroke that leads back and forth. */
export const FILLS = ['hachure', 'cross-hatch', 'solid', 'zigzag'] as const;

export type Fill = (typeof FILLS)[number];

export const STROKE_WIDTHS = ['thin', 'medium', 'bold'] as const;
export const STROKE_STYLES = ['solid', 'dashed', 'dotted'] as const;

export type StrokeWidth = (typeof STROKE_WIDTHS)[number];
export type StrokeStyle = (typeof STROKE_STYLES)[number];

/** How the line of a curve is drawn. */
export interface Look {
  /** The color of the line; an area has another one for what is inside. */
  stroke: Color;
  width: StrokeWidth;
  style: StrokeStyle;
  /** From 0 to 100, in whole numbers; the color of an area fades with its line. */
  opacity: number;
}

/** What a curve looks like unless something else is said. */
export const USUAL_LOOK: Look = { stroke: '#1e1e1e', width: 'medium', style: 'dashed', opacity: 100 };

/** A place that a curve passes through, in whole units. */
export interface CurvePoint {
  x: number;
  y: number;
}

/**
 * A closed curve around a part of the canvas; it leads from its last point back to the first.
 * What it holds is not recorded, but follows from where the entities stand.
 */
export interface Area extends Look {
  kind: 'area';
  id: Id;
  /** One line, without surrounding whitespace; empty if it has no name. */
  name: string;
  /** The middle of the name, if the author chose a place for it. */
  nameAt?: CurvePoint;
  color: Color;
  fill: Fill;
  /** At least three. */
  points: CurvePoint[];
}

/** An open curve, such as the border between two systems. */
export interface Boundary extends Look {
  kind: 'boundary';
  id: Id;
  /** At least two. */
  points: CurvePoint[];
}

export type Curve = Area | Boundary;

/** Lines of the file that carry no meaning the engine knows. */
export interface Unread {
  /** How many of the owner's own lines come before these when it is written. */
  at: number;
  /** Indented relative to the owner. */
  lines: string[];
}

/** An entity with nothing said about it beyond the given fields. */
export function entity(fields: Pick<Entity, 'id' | 'number' | 'text'> & Partial<Entity>): Entity {
  return {
    sameAs: [],
    mirrors: [],
    violates: [],
    satisfies: [],
    conflictsWith: [],
    draft: false,
    criticalCause: false,
    schwerpunkt: false,
    servesMore: false,
    links: [],
    reservations: [],
    dismissed: [],
    causes: [],
    notes: [],
    unread: [],
    ...fields,
  };
}

/** A tree with nothing in it beyond the given fields. */
export function tree(fields: Pick<Tree, 'kind' | 'title'> & Partial<Tree>): Tree {
  return {
    next: 1,
    nextInjection: 1,
    entities: [],
    archive: [],
    notes: [],
    positions: [],
    curves: [],
    zones: { 'span of control': emptyZone(), 'sphere of influence': emptyZone(), 'external environment': emptyZone() },
    unread: { header: [], entities: [], archive: [], notes: [], layout: [] },
    ...fields,
  };
}

/** What is assumed behind everything that an entity requires, and behind the conflicts that it states. */
export function assumptionsOf({ causes, conflictsWith }: Entity): Assumption[] {
  return [...causes, ...conflictsWith].flatMap((one) => ('assumptions' in one ? one.assumptions ?? [] : []));
}

function emptyZone(): ZoneList {
  return { names: [], unread: [] };
}

/** Orders `371` before `i57` before `n1`, and each sequence by value. */
export function compareNumbers(a: string, b: string): number {
  const sequence = (number: string) => ['i', 'n'].indexOf(number.charAt(0));
  const value = (number: string) => Number(number.replace(/^[in]/, ''));
  return sequence(a) - sequence(b) || value(a) - value(b);
}

/** The entities with the given number, archived ones too; there are several only if two devices made one each. */
export function numbered({ entities, archive }: Tree, number: string): Entity[] {
  return [...entities, ...archive].filter((entity) => entity.number === number);
}

/**
 * The positions as the file has them, by number.
 * The first places of parts that share a number come in the order of those parts, and any further ones last, because that is how the reader tells whose they are.
 */
export function inFileOrder({ entities, archive, notes, positions }: Tree): Position[] {
  const owners = new Map([...entities, ...archive, ...notes].map(({ id, number }, order) => [id, { number, order }]));
  const counts = new Map<Id, number>();
  return positions
    .map((position) => {
      const owner = owners.get(position.of);
      if (owner === undefined) throw new Error(`The tree cites ${position.of}, which is not in it.`);
      const earlier = counts.get(position.of) ?? 0;
      counts.set(position.of, earlier + 1);
      return { position, earlier, ...owner };
    })
    .sort((a, b) => compareNumbers(a.number, b.number) || a.earlier - b.earlier || a.order - b.order)
    .map(({ position }) => position);
}
