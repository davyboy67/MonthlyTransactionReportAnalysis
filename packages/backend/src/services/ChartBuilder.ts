import { formatZar, formatZarCompact, THEME } from '@transaction-report/shared';
import { escapeHtml } from './escapeHtml';

const W = 495;
const LINE_CHART_HEIGHT = 180;
const VERTICAL_BAR_CHART_HEIGHT = 150;
const X_LABEL_COUNT = 6;
const MAX_VERTICAL_BAR_WIDTH = 56;

// A PDF page is white, so the light theme is correct here regardless of which
// theme the user has selected in the app.
const T = THEME.light;
const PALETTE = T.palette;
const GREEN = T.income;
const RED = T.expenses;
const GREY = T.borderStrong;
const TEXT = T.textPrimary;
const MUTED = T.textSecondary;

export interface VerticalBarItem {
  label: string;
  value: number;
  color: string;
}

export interface HorizontalBarItem {
  label: string;
  value: number;
  color?: string;
}

export interface ComparisonBarItem {
  label: string;
  actual: number;
  budget: number;
}

export interface LinePoint {
  label: string;
  value: number | null;
  markers: Array<'income' | 'spent' | 'halfway'>;
}

export type ChartConfig =
  | { type: 'vertical-bar'; items: VerticalBarItem[] }
  | { type: 'horizontal-bar'; items: HorizontalBarItem[] }
  | { type: 'horizontal-comparison'; items: ComparisonBarItem[] }
  | { type: 'line'; points: LinePoint[] };

export function buildChartSvg(config: ChartConfig): string {
  switch (config.type) {
    case 'vertical-bar':
      return renderVerticalBar(config.items);
    case 'horizontal-bar':
      return renderHorizontalBar(config.items);
    case 'horizontal-comparison':
      return renderHorizontalComparison(config.items);
    case 'line':
      return renderLine(config.points);
  }
}

export function chartHeight(config: ChartConfig): number {
  switch (config.type) {
    case 'vertical-bar':
      return VERTICAL_BAR_CHART_HEIGHT;
    case 'horizontal-bar':
      return config.items.length * 32 + 10;
    case 'horizontal-comparison':
      return config.items.length * 36 + 32;
    case 'line':
      return LINE_CHART_HEIGHT;
  }
}

function fmt(v: number): string {
  return formatZar(v, 0);
}

function clip(s: string, max: number): string {
  return s.length > max ? s.slice(0, max - 1) + '…' : s;
}

function renderVerticalBar(items: VerticalBarItem[]): string {
  const H = VERTICAL_BAR_CHART_HEIGHT;
  const maxBarH = H - 60;
  const maxVal = Math.max(...items.map(i => i.value), 1);
  const barW = Math.min(Math.floor((W - 40) / items.length - 20), MAX_VERTICAL_BAR_WIDTH);
  const totalBarsW = items.length * barW;
  const gap = (W - totalBarsW) / (items.length + 1);
  const baseline = H - 36;

  const rects = items
    .map((item, i) => {
      const bH = Math.max(Math.round((item.value / maxVal) * maxBarH), 2);
      const x = gap + i * (barW + gap);
      const y = baseline - bH;
      return `
    <rect x="${x}" y="${y}" width="${barW}" height="${bH}" rx="4" fill="${item.color}" opacity="0.9"/>
    <text x="${x + barW / 2}" y="${baseline + 14}" text-anchor="middle" font-family="Helvetica" font-size="9" fill="${MUTED}">${escapeHtml(item.label)}</text>
    <text x="${x + barW / 2}" y="${baseline + 26}" text-anchor="middle" font-family="Helvetica-Bold" font-size="8" fill="${TEXT}">${escapeHtml(fmt(item.value))}</text>`;
    })
    .join('');

  return `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
  <line x1="0" y1="${baseline}" x2="${W}" y2="${baseline}" stroke="${GREY}" stroke-width="1"/>
  ${rects}
</svg>`;
}

function renderHorizontalBar(items: HorizontalBarItem[]): string {
  const labelW = 120;
  const amountW = 70;
  const barAreaW = W - labelW - amountW - 12;
  const rowH = 32;
  const barH = 14;
  const H = items.length * rowH + 10;
  const maxVal = Math.max(...items.map(i => i.value), 1);

  const rows = items
    .map((item, i) => {
      const bW = Math.max(Math.round((item.value / maxVal) * barAreaW), 2);
      const barY = i * rowH + (rowH - barH) / 2;
      // Positional fallback, because this renderer also draws income sources,
      // whose labels are merchant names rather than categories. Callers that do
      // pass categories supply a stable colour via `item.color`.
      const color = item.color ?? PALETTE[i % PALETTE.length];
      return `
    <text x="0" y="${barY + 11}" font-family="Helvetica" font-size="10" fill="${TEXT}">${escapeHtml(clip(item.label, 18))}</text>
    <rect x="${labelW}" y="${barY}" width="${barAreaW}" height="${barH}" rx="3" fill="${GREY}" opacity="0.5"/>
    <rect x="${labelW}" y="${barY}" width="${bW}" height="${barH}" rx="3" fill="${color}" opacity="0.9"/>
    <text x="${labelW + barAreaW + 6}" y="${barY + 11}" font-family="Helvetica" font-size="9" fill="${MUTED}">${escapeHtml(fmt(item.value))}</text>`;
    })
    .join('');

  return `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
  ${rows}
</svg>`;
}

function renderHorizontalComparison(items: ComparisonBarItem[]): string {
  const labelW = 120;
  const overW = 36;
  const barAreaW = W - labelW - overW - 8;
  const rowH = 36;
  const trackH = 10;
  const H = items.length * rowH + 32;
  const maxVal = Math.max(...items.map(i => Math.max(i.budget, i.actual)), 1);

  const legend = `
  <rect x="0" y="0" width="12" height="10" rx="2" fill="${GREY}"/>
  <text x="16" y="9" font-family="Helvetica" font-size="9" fill="${MUTED}">Budget</text>
  <rect x="62" y="0" width="12" height="10" rx="2" fill="${GREEN}"/>
  <text x="78" y="9" font-family="Helvetica" font-size="9" fill="${MUTED}">Actual</text>`;

  const rows = items
    .map((item, i) => {
      const y = i * rowH + 26;
      const barY = y + (rowH - trackH) / 2 - 8;
      const budgetW = Math.max(Math.round((item.budget / maxVal) * barAreaW), 2);
      const rawActualW = Math.round((item.actual / maxVal) * barAreaW);
      const actualW = Math.max(Math.min(rawActualW, barAreaW), 2);
      const over = item.actual > item.budget;
      const fillColor = over ? RED : GREEN;

      const overLabel = over
        ? `<text x="${labelW + barAreaW + 4}" y="${barY + 9}" font-family="Helvetica-Bold" font-size="7" fill="${RED}">OVER</text>`
        : '';

      return `
    <text x="0" y="${barY + 9}" font-family="Helvetica" font-size="10" fill="${TEXT}">${escapeHtml(clip(item.label, 18))}</text>
    <rect x="${labelW}" y="${barY}" width="${budgetW}" height="${trackH}" rx="3" fill="${GREY}" opacity="0.6"/>
    <rect x="${labelW}" y="${barY}" width="${actualW}" height="${trackH}" rx="3" fill="${fillColor}" opacity="0.85"/>
    ${overLabel}
    <text x="${labelW}" y="${barY + trackH + 10}" font-family="Helvetica" font-size="8" fill="${MUTED}">${escapeHtml(fmt(item.actual))} / ${escapeHtml(fmt(item.budget))}</text>`;
    })
    .join('');

  return `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
  ${legend}
  ${rows}
</svg>`;
}

function renderLine(points: LinePoint[]): string {
  const H = LINE_CHART_HEIGHT;
  const axisW = 52;
  const top = 14;
  const bottom = H - 22;
  const plotW = W - axisW - 8;
  const plotH = bottom - top;
  const values = points.flatMap(p => (p.value === null ? [] : [p.value]));
  const minV = Math.min(0, ...values);
  const maxV = Math.max(1, ...values);
  const x = (i: number) =>
    axisW + (points.length <= 1 ? plotW / 2 : (i / (points.length - 1)) * plotW);
  const y = (v: number) => top + ((maxV - v) / (maxV - minV)) * plotH;

  const ticks = [maxV, (maxV + minV) / 2, minV];
  if (minV < 0) ticks.push(0);
  const grid = ticks
    .map(
      v => `
    <line x1="${axisW}" y1="${y(v)}" x2="${W - 8}" y2="${y(v)}" stroke="${GREY}" stroke-width="${v === 0 ? 1 : 0.5}"/>
    <text x="${axisW - 6}" y="${y(v) + 3}" text-anchor="end" font-family="Helvetica" font-size="8" fill="${MUTED}">${escapeHtml(formatZarCompact(v))}</text>`
    )
    .join('');

  let path = '';
  let penDown = false;
  points.forEach((p, i) => {
    if (p.value === null) {
      penDown = false;
      return;
    }
    path += `${penDown ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.value).toFixed(1)} `;
    penDown = true;
  });

  const labelEvery = Math.max(1, Math.ceil(points.length / X_LABEL_COUNT));
  const xLabels = points
    .map((p, i) =>
      i % labelEvery === 0
        ? `<text x="${x(i)}" y="${H - 6}" text-anchor="${x(i) > W - 30 ? 'end' : 'middle'}" font-family="Helvetica" font-size="8" fill="${MUTED}">${escapeHtml(p.label)}</text>`
        : ''
    )
    .join('');

  const markers = points
    .map((p, i) =>
      p.markers
        .map(marker => {
          if (marker === 'halfway') {
            return `
    <line x1="${x(i)}" y1="${top}" x2="${x(i)}" y2="${bottom}" stroke="${MUTED}" stroke-width="0.75" stroke-dasharray="3 3"/>
    <text x="${x(i)}" y="${top - 4}" text-anchor="middle" font-family="Helvetica" font-size="8" fill="${MUTED}">Halfway</text>`;
          }
          if (p.value === null) return '';
          return marker === 'income'
            ? `<circle cx="${x(i)}" cy="${y(p.value)}" r="4.5" fill="none" stroke="${GREEN}" stroke-width="1.5"/>`
            : `<circle cx="${x(i)}" cy="${y(p.value)}" r="3" fill="${RED}"/>`;
        })
        .join('')
    )
    .join('');

  return `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
  ${grid}
  <path d="${path.trim()}" fill="none" stroke="${GREEN}" stroke-width="1.75"/>
  ${markers}
  ${xLabels}
</svg>`;
}
