import { formatRand } from '@transaction-report/shared';
import { animationsEnabled, CHART_ANIMATION_MS } from '../../../hooks/motion';

export const CHART_MARGIN = { top: 16, right: 12, left: 0, bottom: 0 };

export const AXIS_PROPS = { tickLine: false, axisLine: false, tickMargin: 8 } as const;

export const VALUE_AXIS_PROPS = { ...AXIS_PROPS, width: 'auto', tickCount: 4, niceTicks: 'snap125' } as const;

/** Short enough for a phone-width axis: R 500, R 12,5k, -R 10k. */
export function formatRandTick(value: number): string {
  if (Math.abs(value) < 1000) return formatRand(value);
  return `${formatRand(value / 1000, value % 1000 === 0 ? 0 : 1)}k`;
}

export const REFERENCE_LINE_PROPS = { stroke: 'var(--chart-reference)', strokeDasharray: '4 4' } as const;

export const REFERENCE_LABEL_STYLE = { fontSize: 11, fill: 'var(--text-tertiary)' } as const;

const CHART_SHADES = 5;

export const seriesColor = (index: number) => `var(--chart-${(index % CHART_SHADES) + 1})`;

export function seriesAnimation() {
  return {
    isAnimationActive: animationsEnabled(),
    animationDuration: CHART_ANIMATION_MS,
    animationEasing: 'ease-out',
  } as const;
}
