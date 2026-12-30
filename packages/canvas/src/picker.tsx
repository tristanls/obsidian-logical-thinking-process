/*! The picker is laid out like that of Excalidraw, Copyright (c) 2020 Excalidraw, licensed under the MIT license. */
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent } from 'react';
import type { Color } from '@ltp/engine';
import { customIn, inDarkTheme, inShade, isDark, KEYS, named, OFFERED, PALETTE, pressedInPicker, readHex, sectionOf } from './colors.ts';
import type { Purpose, Section } from './colors.ts';

type Dropper = new () => { open: () => Promise<{ sRGBHex: string }> };

/** The color for the light and for the dark theme, and that of a line around it if there is one; the styles choose between them. */
export function colorStyle(color: Color, stroke?: Color): CSSProperties {
  return {
    '--ltp-light': color, '--ltp-dark': inDarkTheme(color),
    ...(stroke !== undefined && { '--ltp-stroke-light': stroke, '--ltp-stroke-dark': inDarkTheme(stroke) }),
  } as CSSProperties;
}

export interface Choosing {
  purpose: Purpose;
  /** Nothing if what is selected has different ones. */
  color: Color | undefined;
  /** The colors that the tree has for this purpose and that are not in the palette. */
  custom: ReturnType<typeof customIn>;
  onChoose: (color: Color) => void;
}

/** The colors that are at hand, and the present one, which opens the picker. */
export function Colors({ purpose, isOpen, onOpen, color, onChoose }: Choosing & { isOpen: boolean; onOpen: (isOpen: boolean) => void }) {
  const name = `Show ${purpose} color picker`;
  return (
    <>
      <span className="ltp-heading">{purpose === 'stroke' ? 'Stroke' : 'Background'}</span>
      <div className="ltp-top-picks" data-purpose={purpose}>
        {OFFERED[purpose].topPicks.map((one) => <Swatch key={one} color={one} title={one} isChosen={one === color} onChoose={onChoose} />)}
        <span className="ltp-divider" />
        <button
          type="button"
          className={classOf(color)}
          style={color === undefined ? undefined : colorStyle(color)}
          title={name}
          aria-label={name}
          aria-expanded={isOpen}
          onClick={() => onOpen(!isOpen)}
        >
          {color === undefined && '⁄'}
        </button>
      </div>
    </>
  );
}

export function Picker({ purpose, color, custom: present, onChoose, onClose }: Choosing & { onClose: () => void }) {
  // The list stays as it was when the picker opened, so that nothing moves under the pointer.
  const [custom] = useState(present);
  const [section, setSection] = useState<Section>(() => sectionOf(color, custom));
  const known = named(color);
  const [lastShade, setLastShade] = useState(OFFERED[purpose].shade);
  const shade = known?.shade ?? lastShade;
  useEffect(() => setLastShade(shade), [shade]);

  const element = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const { current } = element;
    (current!.querySelector<HTMLElement>(section === 'hex' ? 'input' : `[data-section="${section}"] .ltp-chosen-color`) ?? current!).focus({ preventScroll: true });
  }, [section, color]);

  const choose = (chosenIn: Section) => (next: Color) => {
    setSection(chosenIn);
    onChoose(next);
  };
  // Only browsers built on Chromium have one, and Obsidian on an iPhone or iPad is none.
  const { EyeDropper } = window as { EyeDropper?: Dropper };
  const pickFromScreen = EyeDropper && (() => {
    void new EyeDropper().open().then(({ sRGBHex }) => {
      const picked = readHex(sRGBHex);
      if (picked !== undefined) onChoose(picked);
    }, () => {
      // Escape there means that no color is wanted.
    });
  });
  const press = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const isTyping = (event.target as Element).matches('input');
    if (event.key === 'Escape') onClose();
    else if (isTyping && event.key !== 'Tab') return event.stopPropagation();
    else if (event.key.toLowerCase() === 'i' && pickFromScreen) pickFromScreen();
    else {
      const meant = pressedInPicker(event, { color, shade, section, custom });
      if (meant === undefined) return;
      if (meant.section !== undefined) setSection(meant.section);
      if (meant.color !== undefined) onChoose(meant.color);
    }
    event.preventDefault();
    event.stopPropagation();
  };
  const shades = known?.shade === undefined ? [] : [0, 1, 2, 3, 4].map((one) => inShade(known.name, one));
  return (
    <div ref={element} className="ltp-picker" role="dialog" aria-label={purpose === 'stroke' ? 'Stroke color picker' : 'Background color picker'} tabIndex={-1} onKeyDown={press}>
      {custom.length > 0 && (
        <>
          <span className="ltp-heading">Most used custom colors</span>
          <div className="ltp-swatches" data-section="custom">
            {custom.map((one, i) => <Swatch key={one} color={one} title={one} shortcut={`${i + 1}`} isChosen={one === color} onChoose={choose('custom')} />)}
          </div>
        </>
      )}
      <span className="ltp-heading">Colors</span>
      <div className="ltp-swatches" data-section="colors">
        {Object.keys(PALETTE).map((name, i) => {
          const one = inShade(name, shade);
          return <Swatch key={name} color={one} title={`${name}${one.startsWith('#') ? ` ${one}` : ''} — ${KEYS[i]}`} shortcut={KEYS[i]!} isChosen={known?.name === name} onChoose={choose('colors')} />;
        })}
      </div>
      <span className="ltp-heading">Shades</span>
      {shades.length === 0 ? <div className="ltp-no-shades">No shades available for this color</div> : (
        <div className="ltp-swatches" data-section="shades">
          {shades.map((one, i) => <Swatch key={one} color={one} title={`${known!.name} - ${i + 1}`} shortcut={`⇧${i + 1}`} isChosen={one === color} onChoose={choose('shades')} />)}
        </div>
      )}
      <span className="ltp-heading">Hex code</span>
      <Hex color={color} onChoose={onChoose} onFocus={() => setSection('hex')} onDrop={pickFromScreen} />
    </div>
  );
}

const classOf = (color: Color | undefined, isChosen = false) =>
  `ltp-swatch ${color === 'transparent' ? 'ltp-transparent' : ''} ${color === undefined || !isDark(color, 240) ? 'ltp-pale' : ''} ${isChosen ? 'ltp-chosen-color' : ''}`;

function Swatch({ color, title, shortcut, isChosen, onChoose }: { color: Color; title: string; shortcut?: string; isChosen: boolean; onChoose: (color: Color) => void }) {
  return (
    <button type="button" className={`${classOf(color, isChosen)} ${isDark(color) ? 'ltp-dark-color' : ''}`} style={colorStyle(color)} title={title} aria-label={title} aria-pressed={isChosen} onClick={() => onChoose(color)}>
      {shortcut !== undefined && <span aria-hidden="true">{shortcut}</span>}
    </button>
  );
}

function Hex({ color, onChoose, onFocus, onDrop }: { color: Color | undefined; onChoose: (color: Color) => void; onFocus: () => void; onDrop: (() => void) | undefined }) {
  const [typed, setTyped] = useState<string>();
  const isWrong = typed !== undefined && typed.trim() !== '' && readHex(typed) === undefined;
  return (
    <>
      <div className={`ltp-hex ${isWrong ? 'ltp-wrong' : ''}`}>
        <span aria-hidden="true">#</span>
        <input
          type="text"
          spellCheck={false}
          aria-label="Hex code"
          aria-invalid={isWrong}
          placeholder="Color"
          value={(typed ?? color ?? '').replace(/^#/, '')}
          onChange={({ target }) => {
            setTyped(target.value);
            const read = readHex(target.value);
            if (read !== undefined) onChoose(read);
          }}
          onFocus={onFocus}
          onBlur={() => setTyped(undefined)}
        />
        {onDrop && <button type="button" title="Pick a color from the screen — I" aria-label="Pick a color from the screen" onClick={onDrop}><Pipette /></button>}
      </div>
      {isWrong && <div className="ltp-wrong-hex" role="alert">{/^#?[\da-f]+$/i.test(typed) ? 'Hex code must be 3, 4, 6, or 8 characters' : 'Not a valid color'}</div>}
    </>
  );
}

function Pipette() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M11 7l6 6M4 16L15.7 4.3a1 1 0 0 1 1.4 0l2.6 2.6a1 1 0 0 1 0 1.4L8 20H4v-4z" />
    </svg>
  );
}
