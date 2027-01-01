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

  chart1: string;
  chart2: string;
  chart3: string;
  chart4: string;
  chart5: string;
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

  chart1: '#1B1F27',
  chart2: '#434A58',
  chart3: '#6E7584',
  chart4: '#9DA2AD',
  chart5: '#C6C9D0',
};
