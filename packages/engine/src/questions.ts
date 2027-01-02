import { assumptionsOf, isNecessity, numbered } from './model.ts';
import type { Cause, Elsewhere, Entity, Id, Relation, Tree } from './model.ts';
import { citedBy, isBroken, LOST, stateOf, supportByState, supportFrom } from './support.ts';

/** Something for the author to finish or to think about; none of it keeps the tree from being used. */
export type Question =
  /** Several entities have one number, which keeps some edits from them; an archived one is not named. */
  | { kind: 'repeated number'; entities: Id[] }
  /** Several free notes have one number, which keeps them from being shown in a second place. */
  | { kind: 'repeated note number'; notes: Id[] }
  | { kind: 'unknown cause'; entity: Id; cause: Id }
  | { kind: 'draft'; entity: Id }
  | { kind: 'reservation'; entity: Id; reservation: string }
  /** The two cause each other directly, as in a loop that is not worked out yet. */
  | { kind: 'mutual causes'; entities: [Id, Id] }
  /** The entity still stands, but too many of its causes are dropped to support it. */
  | { kind: 'causes lost'; entity: Id }
  /** A UDE that no DE mirrors. */
  | { kind: 'no desired effect'; entity: Id }
  /** The mirror does not join a DE in an FRT to a UDE in a CRT. */
  | { kind: 'mirror'; entity: Id; relation: Id }
  /** A UDE with no critical cause beneath it, once the tree has any. */
  | { kind: 'no critical cause'; entity: Id }
  | { kind: 'many critical causes'; entities: Id[] }
  /** The effort is to be concentrated on several injections, and thus on none. */
  | { kind: 'many schwerpunkte'; entities: Id[] }
  /** The wording may join two ideas, or a cause and its effect. */
  | { kind: 'joined ideas'; entity: Id }
  /** The wording may state a UDE as the absence of a solution. */
  | { kind: 'missing solution'; entity: Id }
  /** The relation does not join a UDE in a CRT to an entity in a Goal Tree. */
  | { kind: 'violation'; entity: Id; relation: Id }
  /** A UDE that violates nothing in a Goal Tree, once another in the tree does. */
  | { kind: 'violates nothing'; entity: Id }
  /** The relation does not join a DE in an FRT to an entity in a Goal Tree. */
  | { kind: 'satisfaction'; entity: Id; relation: Id }
  /** A DE that satisfies nothing in a Goal Tree, once another in the tree does. */
  | { kind: 'satisfies nothing'; entity: Id }
  /** Each of the two requires the other, so neither can be met first. */
  | { kind: 'mutual requirements'; entities: [Id, Id] }
  /** The entity requires something that cannot be had. */
  | { kind: 'out of reach'; entity: Id }
  /** The entity is met although something it requires is not, which may therefore not be necessary. */
  | { kind: 'met without'; entity: Id; without: Id[] }
  /** Nothing requires the condition, once the tree has a goal. */
  | { kind: 'serves nothing'; entity: Id }
  | { kind: 'many goals'; entities: Id[] }
  | { kind: 'many success factors'; entities: Id[] }
  /** Nothing overcomes the obstacle, which leaves a gap in the way to the objective. */
  | { kind: 'open obstacle'; entity: Id }
  /** An intermediate objective that overcomes no obstacle, and may therefore not be necessary. */
  | { kind: 'no obstacle'; entity: Id }
  /** The wording of an intermediate objective may say what to do instead of what is then true. */
  | { kind: 'worded as action'; entity: Id }
  | { kind: 'many objectives'; entities: Id[] }
  /** Nothing is written down yet of what is assumed behind the requirement or conflict between the two. */
  | { kind: 'no assumption'; entities: [Id, Id] }
  /** The prerequisites of an Evaporating Cloud, none of which is said to conflict with another. */
  | { kind: 'no conflict'; entities: Id[] }
  /** No assumption in the cloud is broken yet, so the conflict stands. */
  | { kind: 'unbroken conflict'; entities: [Id, Id] }
  /** An injection that breaks no assumption, and is therefore no way out of the conflict. */
  | { kind: 'breaks nothing'; entity: Id };

/** The other trees that this one may be related to. */
export interface OtherTrees {
  trees: readonly Tree[];
  /**
   * The tree in the file that a relation in `from` names, or `undefined` if that is not known.
   * For the file of the tree in question it returns that same object.
   */
  find: (file: string, from: Tree) => Tree | undefined;
}

const MANY_CRITICAL_CAUSES = 5;
const MANY_SUCCESS_FACTORS = 5;

// "And" is no sign of two ideas: on the first boards it nearly always joined two nouns.
const JOINED =
  /;|(?<!\b(?:e\.g|i\.e|etc|vs|cf))[.!?]\s+\p{Lu}|\b(?:because|due to|therefore|as a result|resulting in|leads? to)\b|\b[Ii]f\b.*\bthen\b/u;
const MISSING =
  /\b(?:lack(?:s|ing)?|missing|absence of|absent|not enough|insufficient|there (?:is|are) no|(?:has|have) no|(?:do|does) not have|(?:do|does)n['’]t have)\b/i;
const ACTION =
  /^(?:accomplish|achieve|acquire|adapt|add|adopt|agree|allow|analy[sz]e|apply|appoint|arrange|ask|assess|assign|avoid|become|begin|bring|calculate|choose|clarify|collect|communicate|complete|configure|connect|consider|convert|convince|coordinate|create|decide|define|deliver|demonstrate|deploy|describe|determine|develop|discuss|eliminate|enable|encourage|ensure|establish|evaluate|expand|explain|explore|extend|find|fix|gather|generate|get|give|identify|implement|improve|increase|inform|install|integrate|introduce|investigate|involve|keep|learn|maintain|make|migrate|negotiate|obtain|organi[sz]e|perform|persuade|prepare|prevent|prove|provide|publish|purchase|reduce|refactor|register|reify|remove|replace|resolve|secure|select|send|simplify|solve|specify|standardi[sz]e|teach|tell|train|validate|verify|write)\s/i;
/** These also begin statements, which then have a verb of their own. */
const ACTION_OR_THING =
  /^(?:address|budget|build|change|check|contact|design|document|estimate|fund|hire|launch|lead|limit|measure|merge|move|order|plan|process|recruit|release|report|request|research|review|run|schedule|set|share|start|stop|study|support|survey|test|update|use)\s(?!.*\b(?:is|are|was|were|has|have|can|will|exists?|works?)\b)/i;

/**
 * The questions that a tree raises, in the order of its entities.
 * A repeated number is listed whatever became of its entities, because the file cites them by it.
 * Otherwise the archive and dropped entities raise none, a draft only those about what is unfinished, and none is raised that the author dismissed.
 * Without the other trees, nothing is asked that depends on them.
 */
export function questions(tree: Tree, others: OtherTrees = { trees: [], find: () => undefined }): Question[] {
  const current = tree.entities.filter((entity) => isCurrent(tree, entity));
  const critical = new Set(current.filter(({ criticalCause }) => criticalCause).map(({ id }) => id));
  const byId = new Map([...tree.entities, ...tree.archive].map((entity) => [entity.id, entity]));
  const place = new Map(current.map(({ id }, index) => [id, index]));
  const support = supportByState(tree);
  const mirrored = mirroredNumbers(tree, others);
  const violates = current.some(({ violates }) => violates.length > 0);
  const satisfies = current.some(({ satisfies }) => satisfies.length > 0);
  const goals = current.filter(({ role, system, draft }) => (role === 'GOAL' || role === 'OBJECTIVE') && system === undefined && !draft);
  const required = new Set(current.flatMap(({ causes }) => citedBy(causes)));
  // An obstacle in the archive was overcome, unless it says that it never had to be.
  const overcoming = new Set([...current, ...tree.archive.filter((entity) => isCurrent(tree, entity))]
    .flatMap(({ role, causes }) => (role === 'OBSTACLE' ? citedBy(causes) : [])));

  const assumptions = current.flatMap(assumptionsOf);
  const breaking = new Set(assumptions.flatMap(({ brokenBy }) => brokenBy.map(({ to }) => to)));
  const isDissolved = assumptions.some((assumption) => isBroken(tree, assumption));

  const isDismissed = (question: Question): boolean => {
    if ('notes' in question) return false;
    const about = 'entities' in question ? question.entities : [question.entity];
    return about.some((id) => {
      const dismissed: readonly Question['kind'][] = byId.get(id)!.dismissed;
      return dismissed.includes(question.kind);
    });
  };

  const raised = current.flatMap((entity): Question[] => {
    const { id, causes, text } = entity;
    const found: Question[] = [
      ...unknowns(causes).map((cause) => ({ kind: 'unknown cause' as const, entity: id, cause })),
      ...entity.reservations.map((reservation) => ({ kind: 'reservation' as const, entity: id, reservation })),
      ...[...new Set(citedBy(causes))]
        .filter((other) => place.get(other)! > place.get(id)! && citedBy(byId.get(other)!.causes).includes(id))
        .map((other) => ({
          kind: isNecessity(tree.kind) ? 'mutual requirements' as const : 'mutual causes' as const,
          entities: [id, other] as [Id, Id],
        })),
    ];
    if (tree.kind === 'ec') {
      const conflicts = entity.conflictsWith.filter(({ to }) => place.has(to));
      const links = [...causes.flatMap((cause) => (cause.kind === 'entity' && place.has(cause.entity) ? [{ to: cause.entity, assumptions: cause.assumptions }] : [])), ...conflicts];
      for (const { to, assumptions } of links) if ((assumptions ?? []).length === 0) found.push({ kind: 'no assumption', entities: [id, to] });
      if (!isDissolved) found.push(...conflicts.map(({ to }) => ({ kind: 'unbroken conflict' as const, entities: [id, to] as [Id, Id] })));
    }
    if (entity.role === 'OBSTACLE' && stateOf(tree, entity) !== 'holds' && citedBy(causes).every((other) => byId.get(other)!.state?.value === 'not needed')) {
      found.push({ kind: 'open obstacle', entity: id });
    }
    if (entity.draft) return [{ kind: 'draft', entity: id }, ...found];

    if (isNecessity(tree.kind)) {
      const without = [...new Set(citedBy(causes))].filter((other) => ['planned', 'dropped'].includes(stateOf(tree, byId.get(other)!)!));
      if (stateOf(tree, entity) === 'holds') {
        if (without.length > 0) found.push({ kind: 'met without', entity: id, without });
      } else if (supportFrom(tree.kind, causes, support) === LOST) {
        found.push({ kind: 'out of reach', entity: id });
      }
      if (goals.length > 0 && !['GOAL', 'OBJECTIVE', 'INJECTION'].includes(entity.role ?? '') && !entity.servesMore && !required.has(id)) found.push({ kind: 'serves nothing', entity: id });
    } else if (causes.length > 0 && supportFrom(tree.kind, causes, support) === LOST) {
      found.push({ kind: 'causes lost', entity: id });
    }
    for (const { id: relation, to } of entity.mirrors) {
      const target = others.find(to.file, tree);
      const joins =
        tree.kind === 'frt' && entity.role === 'DE' && (target === undefined || hasUde(target, to.number));
      if (!joins) found.push({ kind: 'mirror', entity: id, relation });
    }
    for (const { id: relation, to } of entity.violates) {
      const target = others.find(to.file, tree);
      const joins =
        tree.kind === 'crt' && entity.role === 'UDE' && (target === undefined || isNeeded(target, to.number));
      if (!joins) found.push({ kind: 'violation', entity: id, relation });
    }
    for (const { id: relation, to } of entity.satisfies) {
      const target = others.find(to.file, tree);
      const joins =
        tree.kind === 'frt' && entity.role === 'DE' && (target === undefined || isNeeded(target, to.number));
      if (!joins) found.push({ kind: 'satisfaction', entity: id, relation });
    }
    if (tree.kind === 'frt' && entity.role === 'DE' && satisfies && entity.satisfies.length === 0) found.push({ kind: 'satisfies nothing', entity: id });
    if (tree.kind === 'crt' && entity.role === 'UDE') {
      if (violates && entity.violates.length === 0) found.push({ kind: 'violates nothing', entity: id });
      // Before any DE mirrors this tree, its FRT has not been started.
      if (mirrored.size > 0 && !mirrored.has(entity.number)) found.push({ kind: 'no desired effect', entity: id });
      if (critical.size > 0 && !beneath(entity, byId).some((cause) => critical.has(cause))) {
        found.push({ kind: 'no critical cause', entity: id });
      }
    }
    if (JOINED.test(text)) found.push({ kind: 'joined ideas', entity: id });
    if (entity.role === 'UDE' && MISSING.test(text)) found.push({ kind: 'missing solution', entity: id });
    if (tree.kind === 'ec' && entity.role === 'INJECTION' && !breaking.has(id)) found.push({ kind: 'breaks nothing', entity: id });
    if (entity.role === 'IO') {
      if (!overcoming.has(id)) found.push({ kind: 'no obstacle', entity: id });
      if (ACTION.test(text) || ACTION_OR_THING.test(text)) found.push({ kind: 'worded as action', entity: id });
    }
    return found;
  });
  const asked = [...repeatedNumbers(tree), ...repeatedNoteNumbers(tree), ...raised.filter((question) => !isDismissed(question))];
  if (tree.kind === 'crt' && critical.size > MANY_CRITICAL_CAUSES) {
    asked.push({ kind: 'many critical causes', entities: [...critical] });
  }
  const concentrated = schwerpunkte(tree);
  if (concentrated.length > 1) asked.push({ kind: 'many schwerpunkte', entities: concentrated });
  if (goals.length > 1) asked.push({ kind: tree.kind === 'goal' ? 'many goals' : 'many objectives', entities: goals.map(({ id }) => id) });
  const wants = current.filter(({ role }) => role === 'PREREQUISITE').map(({ id }) => id);
  if (wants.length > 1 && !current.some(({ conflictsWith }) => conflictsWith.some(({ to }) => place.has(to)))) asked.push({ kind: 'no conflict', entities: wants });
  const factors = current.filter(({ role, system, draft }) => role === 'CSF' && system === undefined && !draft);
  if (factors.length > MANY_SUCCESS_FACTORS) asked.push({ kind: 'many success factors', entities: factors.map(({ id }) => id) });
  return asked;
}

/** What a Future Reality Tree names as its Schwerpunkt, without what is dropped; there should be one at most. */
export function schwerpunkte(tree: Tree): Id[] {
  return tree.kind === 'frt' ? tree.entities.filter((entity) => entity.schwerpunkt && isCurrent(tree, entity)).map(({ id }) => id) : [];
}

/** Whether anything about the entity still matters. */
function isCurrent(tree: Tree, entity: Entity): boolean {
  const state = stateOf(tree, entity);
  return state !== 'dropped' && state !== 'not needed';
}

function repeatedNumbers(tree: Tree): Question[] {
  return [...new Set(tree.entities.map(({ number }) => number))]
    .filter((number) => numbered(tree, number).length > 1)
    .map((number) => ({
      kind: 'repeated number',
      entities: tree.entities.filter((entity) => entity.number === number).map(({ id }) => id),
    }));
}

function repeatedNoteNumbers(tree: Tree): Question[] {
  return [...new Set(tree.notes.map(({ number }) => number))]
    .map((shared) => tree.notes.filter(({ number }) => number === shared).map(({ id }) => id))
    .filter((notes) => notes.length > 1)
    .map((notes) => ({ kind: 'repeated note number', notes }));
}

function unknowns(causes: Cause[]): Id[] {
  return causes.flatMap((cause) =>
    'members' in cause ? unknowns(cause.members) : cause.kind === 'unknown' ? [cause.id] : [],
  );
}

/** Every entity that causes the effect, directly or through others. */
function beneath(effect: Entity, byId: Map<Id, Entity>): Id[] {
  const found = new Set(citedBy(effect.causes));
  // A set also visits what is added to it on the way.
  for (const id of found) for (const cause of citedBy(byId.get(id)!.causes)) found.add(cause);
  return [...found];
}

/** The numbers in this tree that a DE in another tree mirrors; an archived DE still counts, a dropped one does not. */
export function mirroredNumbers(tree: Tree, others: OtherTrees): Set<string> {
  return new Set(naming(tree, others, 'frt', 'DE', ({ mirrors }) => mirrors).map(({ number }) => number));
}

/** The UDEs in CRTs that violate something in this tree, and its number; an archived UDE still counts, a dropped one does not. */
export function violations(tree: Tree, others: OtherTrees): { number: string; by: Entity; in: Tree }[] {
  return naming(tree, others, 'crt', 'UDE', ({ violates }) => violates);
}

/** The DEs in FRTs that satisfy something in this tree, and its number; an archived DE still counts, a dropped one does not. */
export function satisfactions(tree: Tree, others: OtherTrees): { number: string; by: Entity; in: Tree }[] {
  return naming(tree, others, 'frt', 'DE', ({ satisfies }) => satisfies);
}

/** The entities of one role in the other trees of one kind that name an entity in this tree. */
function naming(
  tree: Tree, { trees, find }: OtherTrees, kind: Tree['kind'], role: Entity['role'], relations: (entity: Entity) => Relation<Elsewhere>[],
): { number: string; by: Entity; in: Tree }[] {
  return trees
    .filter((other) => other.kind === kind)
    .flatMap((other) =>
      [...other.entities, ...other.archive]
        .filter((entity) => entity.role === role && stateOf(other, entity) !== 'dropped')
        .flatMap((by) => relations(by).filter(({ to }) => find(to.file, other) === tree).map(({ to }) => ({ number: to.number, by, in: other }))),
    );
}

function hasUde(tree: Tree, number: string): boolean {
  return (
    tree.kind === 'crt' &&
    [...tree.entities, ...tree.archive].some((entity) => entity.number === number && entity.role === 'UDE')
  );
}

/** Whether the number names something in a Goal Tree. */
function isNeeded(tree: Tree, number: string): boolean {
  return tree.kind === 'goal' && numbered(tree, number).length > 0;
}
