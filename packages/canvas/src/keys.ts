export type Direction = 'up' | 'down' | 'left' | 'right';

export type Tool = 'select' | 'pan' | 'arrow' | 'line';

export type Command =
  | { kind: 'edit text' | 'cancel' | 'delete' | 'note' | 'undo' | 'redo' | 'search' | 'questions' | 'details' | 'archive' | 'system' | 'appear again' | 'copy' | 'paste' }
  | { kind: 'join with AND' | 'join with MAG' | 'separate' | 'show tree' | 'show selection' }
  | { kind: 'connected' | 'follow'; direction: Direction }
  | { kind: 'tool'; tool: Tool };

type Pressed = Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey'>;

const DIRECTIONS: Record<string, Direction> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };

const PLAIN: Record<string, Command> = {
  enter: { kind: 'edit text' },
  escape: { kind: 'cancel' },
  delete: { kind: 'delete' },
  backspace: { kind: 'delete' },
  n: { kind: 'note' },
  m: { kind: 'join with MAG' },
  q: { kind: 'questions' },
  i: { kind: 'details' },
  e: { kind: 'archive' },
  s: { kind: 'system' },
  v: { kind: 'tool', tool: 'select' },
  h: { kind: 'tool', tool: 'pan' },
  a: { kind: 'tool', tool: 'arrow' },
  l: { kind: 'tool', tool: 'line' },
};
const WITH_MOD: Record<string, Command> = {
  z: { kind: 'undo' },
  f: { kind: 'search' },
  d: { kind: 'appear again' },
  c: { kind: 'copy' },
  v: { kind: 'paste' },
  g: { kind: 'join with AND' },
};
const WITH_MOD_AND_SHIFT: Record<string, Command> = { z: { kind: 'redo' }, g: { kind: 'separate' } };
/** By the place of the key, because the character that Shift makes of a digit depends on the layout. */
const WITH_SHIFT: Record<string, Command> = { Digit1: { kind: 'show tree' }, Digit2: { kind: 'show selection' } };

/** What a key pressed in an open text box asks for; every other key belongs to the text. */
export function askedWhileTyping(pressed: Pressed, isMac: boolean): 'finish' | 'search' | undefined {
  const { key, ctrlKey, metaKey } = pressed;
  if (key === 'Escape' || (key === 'Enter' && (ctrlKey || metaKey))) return 'finish';
  return commandOf(pressed, isMac)?.kind === 'search' ? 'search' : undefined;
}

/** What a key pressed on the canvas asks for, apart from typing. */
export function commandOf({ key, code, ctrlKey, metaKey, shiftKey, altKey }: Pressed, isMac: boolean): Command | undefined {
  const isMod = isMac ? metaKey : ctrlKey;
  if (isMac ? ctrlKey : metaKey) return undefined;
  const direction = DIRECTIONS[key];
  if (direction !== undefined) {
    if (shiftKey || isMod === altKey) return undefined;
    return { kind: isMod ? 'connected' : 'follow', direction };
  }
  if (altKey) return undefined;
  const name = key.toLowerCase();
  if (isMod) return (shiftKey ? WITH_MOD_AND_SHIFT : WITH_MOD)[name];
  return shiftKey ? WITH_SHIFT[code] : PLAIN[name];
}
