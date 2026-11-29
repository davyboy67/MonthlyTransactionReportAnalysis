import { readFileSync } from 'fs';
import { join } from 'path';
import { THEME, type ThemeColors } from '../packages/shared/src/design/tokens';

/**
 * The design system has two physical sources: `tokens.css` for the cascade and
 * `tokens.ts` for the things that cannot read CSS variables (recharts props,
 * pdfkit, the email HTML string). Neither can be generated from the other
 * without a codegen step that would have to run before Vite, which is a worse
 * failure mode than a test.
 *
 * This guard makes drift a red build rather than a colour that is subtly wrong
 * in the PDF but right on screen.
 */

const cssPath = join(__dirname, '..', 'packages', 'frontend', 'src', 'styles', 'tokens.css');
const css = readFileSync(cssPath, 'utf8');

/** Everything between `:root {` and its closing brace. */
function block(selector: string): string {
  const start = css.indexOf(selector);
  if (start === -1) throw new Error(`tokens.css has no ${selector} block`);
  const open = css.indexOf('{', start);
  const close = css.indexOf('\n}', open);
  return css.slice(open, close);
}

const rootBlock = block(':root {');

/** A token's value, following `var(--other)` references to the colour they name. */
function readVar(name: string): string | undefined {
  const match = new RegExp(`${name}\\s*:\\s*([^;]+);`).exec(rootBlock);
  const value = match?.[1].trim().toLowerCase();
  const reference = value && /^var\((--[\w-]+)\)$/.exec(value);
  return reference ? readVar(reference[1]) : value;
}

/** Maps a ThemeColors key to its CSS custom property name. */
const VAR_NAMES: Partial<Record<keyof ThemeColors, string>> = {
  surfacePage: '--surface-page',
  surfaceSunken: '--surface-sunken',
  surfaceCard: '--surface-card',
  surfaceRaised: '--surface-raised',
  surfaceHover: '--surface-hover',
  surfaceActive: '--surface-active',
  borderHairline: '--border-hairline',
  borderStrong: '--border-strong',
  textPrimary: '--text-primary',
  textSecondary: '--text-secondary',
  textTertiary: '--text-tertiary',
  accent: '--accent',
  textOnAccent: '--text-on-accent',
  focusRing: '--focus-ring',
  income: '--data-income',
  expenses: '--data-expenses',
  savings: '--data-savings',
  warning: '--data-warning',
  incomeSoft: '--data-income-soft',
  expensesSoft: '--data-expenses-soft',
  savingsSoft: '--data-savings-soft',
  warningSoft: '--data-warning-soft',
};

describe('theme parity', () => {
  const entries = Object.entries(VAR_NAMES) as [keyof ThemeColors, string][];

  it.each(entries)('%s matches %s in tokens.css', (key, varName) => {
    const cssValue = readVar(varName);
    expect(cssValue).toBeDefined();
    expect(cssValue).toBe((THEME[key] as string).toLowerCase());
  });

  it('has a palette of the expected length', () => {
    expect(THEME.palette).toHaveLength(8);
    expect(new Set(THEME.palette).size).toBe(8);
  });

  it('declares every palette entry as a valid hex', () => {
    THEME.palette.forEach(hex => expect(hex).toMatch(/^#[0-9A-Fa-f]{6}$/));
  });
});

describe('token hygiene', () => {
  it('carries no glassmorphism declarations', () => {
    expect(css).not.toMatch(/backdrop-filter/);
  });
});
