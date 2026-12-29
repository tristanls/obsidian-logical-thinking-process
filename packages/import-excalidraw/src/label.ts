import type { Role } from '@ltp/engine';

/** An entity on the other board that a box names beneath its text. */
export interface Citation {
  role: 'UDE' | 'DE';
  number: string;
}

/** What the text of a box says. */
export interface Label {
  /** `371`, or `i57` for an injection; `undefined` if the author has not numbered it yet. */
  number: string | undefined;
  role: Extract<Role, 'UDE' | 'DE' | 'INJECTION' | 'GOAL' | 'CSF'> | undefined;
  /** One line, without number, role and citations. */
  text: string;
  cites: Citation[];
  /** The box only holds the place of causes that are not worked out yet. */
  isPlaceholder: boolean;
}

const ROLES: Record<string, Label['role']> = {
  'UNDESIRABLE EFFECT': 'UDE',
  'DESIRED EFFECT': 'DE',
  Goal: 'GOAL',
  CSF: 'CSF',
};
const ENDING = /\s*\((?:(UNDESIRABLE EFFECT|DESIRED EFFECT|Goal|CSF)|(UDE|DE) ((?:\d+|\?+|X+)(?:, *(?:\d+|\?+|X+))*))\)\s*$/;
const NUMBER = '([1-9]\\d{0,8}|\\?+|X{2,})(?=\\s|$)';
const INJECTION = new RegExp(`^\\s*Injection #?${NUMBER}`);
const NUMBERED = new RegExp(`^\\s*${NUMBER}(?=\\s+\\S)`);
const PLACEHOLDER = /^(?:\?+|TBD|(?:other|additional) causes)\.?$/i;

export function readLabel(label: string): Label {
  let rest = label;
  let role: Label['role'];
  let cites: Citation[] = [];
  for (let end = ENDING.exec(rest); end !== null; end = ENDING.exec(rest)) {
    const [, named, citedRole, numbers = ''] = end;
    if (named !== undefined) role = ROLES[named];
    const known = numbers.split(/, */).filter((number) => /^\d+$/.test(number));
    cites = [...known.map((number) => ({ role: citedRole as Citation['role'], number })), ...cites];
    rest = rest.slice(0, end.index);
  }

  const injection = INJECTION.exec(rest);
  const [start = '', written = ''] = injection ?? NUMBERED.exec(rest) ?? [];
  if (injection !== null) role = 'INJECTION';
  const number = /^\d/.test(written) ? `${injection === null ? '' : 'i'}${written}` : undefined;
  const text = rest.slice(start.length).replace(/\s+/g, ' ').trim();
  return { number, role, text, cites, isPlaceholder: start === '' && PLACEHOLDER.test(text) };
}
