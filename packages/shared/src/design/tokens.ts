/**
 * Cross-package colour tokens.
 *
 * Must stay plain data with no DOM dependency: Lambda (pdfkit, ChartBuilder)
 * and the email HTML both import it, and email clients cannot read CSS
 * variables at all.
 *
 * Mirrored in packages/frontend/src/styles/tokens.css. Change a value in one
 * and __tests__/design-tokens.test.ts fails until you change the other.
 */

export interface ThemeColors {
  surfacePage: string;
  surfaceSunken: string;
  surfaceCard: string;
  /** Must sit above surfaceCard: menus, popovers, tooltips. */
  surfaceRaised: string;
  surfaceHover: string;
  surfaceActive: string;

  borderHairline: string;
  borderStrong: string;

  textPrimary: string;
  textSecondary: string;
  textTertiary: string;

  /** Exactly one accent exists; every CTA uses it. */
  accent: string;
  textOnAccent: string;
  focusRing: string;

  /** Semantic data colours. Each clears 4.5:1 on `surfaceCard`. */
  income: string;
  expenses: string;
  savings: string;
  warning: string;

  incomeSoft: string;
  expensesSoft: string;
  savingsSoft: string;
  warningSoft: string;

  /** Categorical series colours. Index order is stable; see categoryColors.ts. */
  palette: readonly string[];
}

export const THEME: ThemeColors = {
  surfacePage: '#F4F4F2',
  surfaceSunken: '#EFEFEC',
  surfaceCard: '#FFFFFF',
  surfaceRaised: '#FAFAF8',
  surfaceHover: '#EEEEEA',
  surfaceActive: '#E6E6E1',

  borderHairline: '#E2E2DD',
  borderStrong: '#CDCDC7',

  textPrimary: '#1B1F27',
  textSecondary: '#4A505C',
  textTertiary: '#626772',

  accent: '#1B1F27',
  textOnAccent: '#FFFFFF',
  focusRing: '#2B4FA8',

  income: '#1F6F43',
  expenses: '#A32B2B',
  savings: '#2B4FA8',
  warning: '#8A5A00',

  incomeSoft: '#EDF5F0',
  expensesSoft: '#FBEFEF',
  savingsSoft: '#EDF1FA',
  warningSoft: '#FAF3E6',

  palette: [
    '#2F6E4F', // 0 green
    '#2B4FA8', // 1 blue
    '#8A5A00', // 2 amber
    '#A32B2B', // 3 red
    '#5B3E9E', // 4 violet
    '#1F6F7A', // 5 teal
    '#A34F1E', // 6 orange
    '#8E2E5C', // 7 pink
  ],
};
