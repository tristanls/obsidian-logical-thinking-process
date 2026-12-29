import { arrange } from './arrange.ts';
import type { Sizes } from './arrange.ts';
import { isBox } from './around.ts';
import type { Reaching } from './arrange.ts';
import type { Drift } from './drift.ts';
import { BOX_WIDTH, HEIGHT } from './drawing.ts';
import type { Drawing, Placed, Point } from './drawing.ts';
import { nudge } from './nudge.ts';

export interface Tidied {
  /** Where the boxes go that change their place. */
  places: Map<string, Point>;
  /** How many boxes of the branch stay because they also support something outside it. */
  stayed: number;
}

/**
 * Arranges what stands beneath a box, and then moves single boxes slightly for the lines; `drawn` is the tree with boxes at other places.
 * Moving causes can change the order of the marks above them, and with it where their lines lead, on which the arrangement depends.
 * So it is repeated until an arrangement returns, and tidying again moves nothing.
 * An obstacle at a box in the branch takes no part, because it is drawn at the box that it overlaps; it only needs room, and comes to the left corner of that box.
 * Arrows start beside it, so it does so in every round.
 */
export function tidy(drawAt: (places: ReadonlyMap<string, Point>) => Drawing, sizes: Sizes, root: string, drift: Drift): Tidied | { refused: string } {
  const all = drawAt(new Map());
  const sign = all.shapes.filter(isBox).find(({ id }) => id === root);
  if (sign?.seat?.plane === 'front') return { refused: 'There is nothing beneath this entity.' };
  if (sign?.seat !== undefined) {
    // How many of them one appearance overlaps can change by tidying.
    const [host, ...others] = new Set(all.shapes.filter(isBox).flatMap(({ of, seat }) => (of === sign.of && seat ? seat.on : [])));
    return others.length === 0 ? tidy(drawAt, sizes, host!, drift) : { refused: 'Select one of the entities that overcome this obstacle.' };
  }
  /** What can move, and the root. */
  const branch = new Set<string>([root]);
  const reduced = (at: ReadonlyMap<string, Point>) => withoutObstacles(drawAt(at), root, branch);
  const drawn = (at: ReadonlyMap<string, Point>) => reduced(at).drawing;
  const arranged = (at: ReadonlyMap<string, Point>) => {
    const { drawing, reaching } = reduced(at);
    return arrange(drawing, sizes, root, drift, reaching);
  };
  const first = arranged(new Map());
  if ('refused' in first) return first;
  // Which boxes these are follows from the arrows alone.
  for (const id of first.places.keys()) branch.add(id);
  const { signs } = reduced(new Map());
  /** Adds the place of each obstacle, near the left corner of the first box in the branch that it belongs to. */
  const withSigns = (at: ReadonlyMap<string, Point>) => new Map([...at, ...signs.flatMap(({ sign, hosts }): [string, Point][] => {
    const host = hosts.find(({ id }) => at.has(id));
    if (host === undefined || sign.seat!.isCopy) return [];
    const { x, y } = at.get(host.id)!;
    return [[sign.id, { x: x - BOX_WIDTH / 2, y: sign.seat!.plane === 'back' ? y - sign.seat!.reach : y + (sizes.get(host.id)?.height ?? HEIGHT) }]];
  })]);
  const before = drawn(new Map());
  const boxes = before.shapes.filter(isBox);

  /** The places that followed from each arrangement. */
  const seen = new Map<string, Map<string, Point>>();
  const start = withSigns(new Map(boxes.filter(({ id }) => first.places.has(id)).map(({ id, x, y }) => [id, { x, y }])));
  let places = new Map<string, Point>();
  for (let next = signs.length === 0 ? first : arranged(start); !('refused' in next); next = arranged(places)) {
    const now = withSigns(new Map([...places, ...next.places]));
    // The order in which boxes are nudged matters too.
    const key = JSON.stringify([boxes.map(({ id, x, y }) => now.get(id) ?? { x, y }), [...next.places.keys()]]);
    if (seen.has(key)) {
      // Some arrangements lead to each other in a circle; the choice among them must not depend on which came first.
      const circle = [...seen.keys()].slice([...seen.keys()].indexOf(key));
      places = seen.get(circle.sort()[0]!)!;
      break;
    }
    places = withSigns(new Map([...now, ...nudge(drawn(now), sizes, new Set(next.places.keys()))]));
    seen.set(key, places);
  }
  for (const { id, x, y } of boxes) if (places.get(id)?.x === x && places.get(id)?.y === y) places.delete(id);
  // An obstacle keeps its place in the file if its box stands still and the drawing is the same without the new one.
  const isSign = new Set(signs.map(({ sign }) => sign.id));
  const placeIn = ({ shapes }: Drawing) => new Map(shapes.map(({ id, x, y }) => [id, `${x} ${y}`]));
  const [now, without] = [placeIn(drawAt(places)), placeIn(drawAt(new Map([...places].filter(([id]) => !isSign.has(id)))))];
  for (const { sign, hosts } of signs) if (!hosts.some(({ id }) => places.has(id)) && now.get(sign.id) === without.get(sign.id)) places.delete(sign.id);
  return { places, stayed: first.stayed };
}

/** The drawing without the obstacles that overlap a box of the branch, those obstacles with all their boxes, and the room that they need there. */
function withoutObstacles({ shapes, lines }: Drawing, root: string, branch: ReadonlySet<string>): { drawing: Drawing; signs: { sign: Placed; hosts: Placed[] }[]; reaching: Reaching } {
  const boxes = new Map(shapes.filter(isBox).map((box) => [box.id, box]));
  const lying = [...boxes.values()].filter(({ seat }) => seat !== undefined);
  // Which of them one appearance overlaps can change by tidying, so each has all of them, in the order of the drawing.
  const signs = lying.map((sign) => {
    const on = new Set(lying.flatMap(({ of, seat }) => (of === sign.of ? seat!.on : [])));
    return { sign, hosts: [...boxes.values()].filter(({ id }) => on.has(id)) };
  }).filter(({ hosts }) => hosts.some(({ id }) => branch.has(id)));
  const isSign = new Set(signs.map(({ sign }) => sign.id));
  const kept = lines.filter(({ kind, from, to }) => kind !== 'joint' && !isSign.has(from) && !isSign.has(to));
  const reaching = new Map<string, { above: number; beneath: number }>();
  for (const { sign, hosts } of signs) {
    for (const { id } of hosts) {
      const { above, beneath } = reaching.get(id) ?? { above: 0, beneath: 0 };
      const { plane, reach: by } = sign.seat!;
      // At all others than the root, what is overcome comes to the upper corner.
      const isAbove = plane === 'back' && (id !== root || sign.y < boxes.get(id)!.y);
      reaching.set(id, isAbove ? { above: Math.max(above, by), beneath } : { above, beneath: Math.max(beneath, by) });
    }
  }
  // The number of an archived entity goes with the obstacle that it stands beneath.
  const isLeft = new Set(lines.filter(({ to }) => isSign.has(to)).map(({ from }) => from).filter((id) => !boxes.has(id)));
  return { drawing: { shapes: shapes.filter(({ id }) => !isSign.has(id) && !isLeft.has(id)), lines: kept }, signs, reaching };
}
