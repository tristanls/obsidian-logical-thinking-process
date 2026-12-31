/** How wide a text without line breaks is in the handwriting of the drawing, given the size of the font. */
export type Measure = (text: string, size: number) => number;

/** The text with line breaks where a line would be wider than `width`; a word that is too wide alone is broken too. */
export function wrap(text: string, width: number, size: number, measure: Measure): string {
  const fits = (line: string) => measure(line, size) <= width;
  return text.split('\n').flatMap((paragraph) => {
    const lines: string[] = [];
    let line = '';
    for (const word of paragraph.split(' ')) {
      const longer = line === '' ? word : `${line} ${word}`;
      if (fits(longer)) {
        line = longer;
        continue;
      }
      if (line !== '') lines.push(line);
      line = '';
      for (const letter of word) {
        if (line !== '' && !fits(line + letter)) {
          lines.push(line);
          line = '';
        }
        line += letter;
      }
    }
    return [...lines, line];
  }).join('\n');
}

/** Measures on a canvas with the font that its page has loaded, for which it needs every letter that will be measured. */
export async function measureOn(canvas: HTMLCanvasElement, letters: string): Promise<Measure> {
  const font = (size: number) => `${size}px Excalifont`;
  await canvas.ownerDocument.fonts.load(font(16), letters);
  const context = canvas.getContext('2d')!;
  return (text, size) => {
    context.font = font(size);
    return context.measureText(text).width;
  };
}
