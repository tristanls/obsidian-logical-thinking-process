import { isNecessity } from '@ltp/engine';
import type { Applied, EditName, Entity, Impact, Loop, Question, State, TreeKind, Zone } from '@ltp/engine';

type Reason = Extract<Applied, { ok: false }>['refused'];

/** Why an edit was refused, in words for the author. */
export const REASONS: Record<Reason, string> = {
  gone: 'It is no longer in the tree.',
  'in use': 'This was done already.',
  'own cause': 'An entity cannot be its own direct cause.',
  changed: 'It was changed since, or something else relies on it now.',
  'already there': 'The tree says this already.',
  'repeated number': 'Another entity or note has the same number. Give one of the two a new number first.',
  'not allowed': 'The rules of the tree do not allow this.',
  'unknown edit': 'This version of the plugin does not know this change.',
};

/** What happens to the effects of what is dropped, as headings above them. */
export const RESULTS: Record<Impact['result'], string> = {
  lost: 'These lose their support. Drop them too?',
  undetermined: 'These may lose their support, because a ? or a draft remains. Drop them too?',
  'sustained only by itself': 'These are left with only each other as support. Drop them too?',
  weakened: 'These have less support, but still hold.',
};

/** The same where everything that is dropped was required; nothing there is weakened or left to a `?`. */
const RESULTS_OF_NEED: Record<Impact['result'], string> = {
  ...RESULTS,
  lost: 'These require it, so they are out of reach. Drop them too?',
};

export function resultsIn(kind: TreeKind): Record<Impact['result'], string> {
  return isNecessity(kind) ? RESULTS_OF_NEED : RESULTS;
}

/** How a state is called; a condition is met and an obstacle overcome, while a cause holds. */
export function nameOfState(kind: TreeKind, role: Entity['role'], value: State['value']): string {
  if (!isNecessity(kind)) return value;
  if (role === 'INJECTION') return { holds: 'carried out', planned: 'planned', dropped: 'cannot be had', 'not needed': 'not needed' }[value];
  if (role === 'OBSTACLE') return { holds: 'overcome', planned: 'in the way', dropped: 'cannot be overcome', 'not needed': 'no longer in the way' }[value];
  return { holds: 'met', planned: 'not met', dropped: 'cannot be had', 'not needed': 'not needed' }[value];
}

/** What stands on the arrow that closes a loop. */
export const LOOP_SIGNS: Record<Loop['kind'], string> = { positive: '↻ +', negative: '↻ −' };

export const LOOP_NAMES: Record<Loop['kind'], string> = { positive: 'Positive loop', negative: 'Negative loop' };

/** What an entity says, or its number as long as it says nothing. */
export const saying = ({ number, text }: Pick<Entity, 'number' | 'text'>) => (text === '' ? number : text.replace(/[.\s]+$/, ''));

/** What stands above and beneath an entity. */
export interface Terms {
  above: string;
  noneAbove: string;
  addAbove: string;
  newAbove: string;
  beneath: string;
  oneBeneath: string;
  noneBeneath: string;
  addFirst: string;
  addBeneath: string;
  newBeneath: string;
  arrow: string;
  /** Before the entities that cite an archived one. */
  still: string;
}

const OF_CAUSE: Terms = {
  above: 'Effects', noneAbove: 'No effects', addAbove: 'Add an effect', newAbove: 'New effect of',
  beneath: 'Causes, each enough by itself', oneBeneath: 'Causes', noneBeneath: 'No causes',
  addFirst: 'Add a cause', addBeneath: 'Add an independent cause', newBeneath: 'New cause of',
  arrow: 'Arrow from cause to effect (A)', still: 'Still a cause of',
};
const OF_NEED: Terms = {
  above: 'Needed for', noneAbove: 'Needed for nothing here', addAbove: 'Add what needs it', newAbove: 'New condition that needs',
  beneath: 'Requires all of these', oneBeneath: 'Requires', noneBeneath: 'Requires nothing',
  addFirst: 'Add what it requires', addBeneath: 'Add what it also requires', newBeneath: 'New condition required for',
  arrow: 'Arrow from what is required to what requires it (A)', still: 'Still required by',
};

const OF_WAY: Terms = {
  ...OF_NEED,
  beneath: 'Obstacles to overcome and what is required', oneBeneath: 'Obstacle or requirement', noneBeneath: 'No obstacles and no requirements',
  addFirst: 'Add an obstacle or requirement', addBeneath: 'Add another obstacle or requirement',
};
const OF_OBSTACLE: Terms = {
  above: 'Blocks', noneAbove: 'Blocks nothing here', addAbove: 'Add what it blocks', newAbove: 'New condition blocked by',
  beneath: 'Overcome by all of these together', oneBeneath: 'Overcome by', noneBeneath: 'Overcome by nothing yet',
  addFirst: 'Add what overcomes it', addBeneath: 'Add what it also takes to overcome it', newBeneath: 'New condition that overcomes',
  arrow: OF_NEED.arrow, still: 'Still blocks',
};

/** The words for an entity with the given role, or for the tree in general. */
export function termsOf(kind: TreeKind, role?: Entity['role']): Terms {
  if (role === 'OBSTACLE') return OF_OBSTACLE;
  if (kind === 'prt') return OF_WAY;
  return isNecessity(kind) ? OF_NEED : OF_CAUSE;
}

export const ZONE_NAMES: Record<Zone, string> = {
  'span of control': 'Span of control',
  'sphere of influence': 'Sphere of influence',
  'external environment': 'External environment',
};

/** What is asked or unfinished, as headings above the entities that it is about. */
export const QUESTIONS: Record<Question['kind'], string> = {
  'repeated number': 'The same number as another entity',
  'repeated note number': 'Notes with the same number',
  'unknown cause': 'Causes not yet considered (?)',
  draft: 'Drafts',
  reservation: 'Open reservations',
  'mutual causes': 'Two that cause each other',
  'causes lost': 'Still stands, although its causes were dropped',
  'no critical cause': 'UDE without a critical cause beneath it',
  'many critical causes': 'More than five critical causes',
  'many schwerpunkte': 'More than one Schwerpunkt',
  'no desired effect': 'UDE that no DE mirrors',
  mirror: 'Mirror that does not join a DE to a UDE',
  'joined ideas': 'Wording that may join two ideas',
  'missing solution': 'UDE that may be worded as a missing solution',
  'mutual requirements': 'Two that require each other',
  'out of reach': 'Requires something that cannot be had',
  'met without': 'Met, although something it requires is not',
  'serves nothing': 'Serves nothing that the tree shows',
  'many goals': 'More than one goal',
  'many success factors': 'More than five critical success factors',
  'open obstacle': 'Obstacle that nothing overcomes',
  'no obstacle': 'Intermediate objective that overcomes no obstacle',
  'worded as action': 'Intermediate objective that may be worded as an action',
  'many objectives': 'More than one objective',
  'no conflict': 'Prerequisites that do not conflict',
  'no assumption': 'Requirement or conflict without an assumption',
  'unbroken conflict': 'Conflict that no injection breaks yet',
  'breaks nothing': 'Injection that breaks no assumption',
  violation: 'Violation that does not join a UDE to a Goal Tree',
  'violates nothing': 'UDE that violates nothing in a Goal Tree',
  satisfaction: '“Satisfies” that does not join a DE to a Goal Tree',
  'satisfies nothing': 'DE that satisfies nothing in a Goal Tree',
};

/** What the button "Delete for good" does. */
export const FOR_GOOD = 'For a mistake: nothing of it is kept, and its notes and arrows go too';

/** What each edit does, in words that follow "Could not undo" or "Lost". */
export const EDITS: Record<EditName, string> = {
  createEntity: 'a new entity',
  setText: 'a change of wording',
  setRole: 'a change of role',
  setRoles: 'a change of role',
  setState: 'a change of state',
  setStates: 'a change of state',
  setDraft: 'a change of a draft mark',
  setDrafts: 'a change of a draft mark',
  setCriticalCause: 'a change of a critical cause mark',
  setCriticalCauses: 'a change of a critical cause mark',
  setSchwerpunkt: 'a change of the Schwerpunkt',
  setSystems: 'a change of system',
  setServesMore: 'a change of what else an entity serves',
  setOwner: 'a change of owner',
  setDue: 'a change of due date',
  addLink: 'a new link',
  removeLink: 'the removal of a link',
  addReservation: 'a new reservation',
  removeReservation: 'the removal of a reservation',
  dismissQuestion: 'the dismissal of a question',
  reopenQuestion: 'the return of a question',
  addRelation: 'a new link to another tree',
  addConflict: 'a new conflict',
  removeRelation: 'the removal of a conflict, a link to another tree or what breaks an assumption',
  addAssumption: 'a new assumption',
  setAssumptionText: 'a change of an assumption',
  removeAssumption: 'the removal of an assumption',
  breakAssumption: 'an injection that breaks an assumption',
  renumber: 'a new number',
  archiveEntity: 'the archiving of an entity',
  restoreEntity: 'the return of an entity from the archive',
  discardEntity: 'the removal of an empty entity',
  deleteEntities: 'a deletion for good',
  addCause: 'a new cause',
  addUnknown: 'a new ?',
  addJointCause: 'a cause joined with AND',
  groupCauses: 'a new group',
  separateCauses: 'the separation of a group',
  moveCause: 'the move of an arrow',
  replaceCause: 'the move of an arrow',
  removeCause: 'the removal of a cause',
  addNote: 'a new note',
  createNote: 'a new note',
  setNoteText: 'a change of a note',
  renumberNote: 'a new number for a note',
  removeNote: 'the removal of a note',
  addAbout: 'an entity added to a note',
  removeAbout: 'an entity taken from a note',
  addAbouts: 'entities added to a note',
  removeAbouts: 'entities taken from a note',
  pasteEntities: 'a paste',
  place: 'a second appearance',
  moveTo: 'a move',
  rewire: 'the move of an obstacle',
  removePlace: 'the removal of an appearance',
  drawArea: 'a new area',
  drawBoundary: 'a new line',
  setAreaName: 'a change of the name of an area',
  placeAreaName: 'the move of the name of an area',
  setAreaColors: 'a change of color',
  setAreaFills: 'a change of fill',
  setLooks: 'a change of the look of a line or area',
  setPoints: 'a change of a line or area',
  removeCurve: 'the removal of a line or area',
  addToZone: 'a new name in the system definition',
  removeFromZone: 'the removal of a name from the system definition',
  moveToZone: 'the move of a name in the system definition',
  renameInZone: 'a change of a name in the system definition',
  revert: 'an undo or redo',
};
