/** The style rules of a page as text; a style sheet from elsewhere does not show them. */
export function rulesIn(page: Document): string[] {
  return [...page.styleSheets].flatMap((sheet) => {
    try {
      return [...sheet.cssRules].map(({ cssText }) => cssText);
    } catch {
      return [];
    }
  });
}

/** The rules that bring the handwriting of the drawing with them, which the styles of the canvas hold as a whole. */
export const fontOn = (page: Document): string => rulesIn(page).filter((rule) => rule.startsWith('@font-face') && rule.includes('Excalifont')).join('\n');
