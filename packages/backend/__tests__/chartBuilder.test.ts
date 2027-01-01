import { THEME } from '@transaction-report/shared';
import { buildChartSvg } from '../src/services/ChartBuilder';
import type { LinePoint } from '../src/services/ChartBuilder';

function point(label: string, value: number | null, markers: LinePoint['markers'] = []): LinePoint {
  return { label, value, markers };
}

describe('buildChartSvg — line', () => {
  it('draws the line only through days that have a value', () => {
    const svg = buildChartSvg({
      type: 'line',
      points: [point('1 Aug', 5000), point('2 Aug', 3000), point('3 Aug', null), point('4 Aug', null)],
    });

    const path = svg.match(/<path d="([^"]*)"/)![1];
    expect(path.match(/[ML]/g)).toEqual(['M', 'L']);
  });

  it('marks income, spending milestones and the halfway day', () => {
    const svg = buildChartSvg({
      type: 'line',
      points: [point('1 Aug', 5000, ['income']), point('2 Aug', 2500, ['spent', 'halfway']), point('3 Aug', 1000)],
    });

    expect(svg.match(/<circle/g)).toHaveLength(2);
    expect(svg).toContain('stroke-dasharray');
    expect(svg).toContain('>Halfway<');
  });

  it('draws the line and its markers in the ink the web chart uses', () => {
    const svg = buildChartSvg({
      type: 'line',
      points: [point('1 Aug', 5000, ['income']), point('2 Aug', 2500, ['spent'])],
    });

    expect(svg).toMatch(new RegExp(`<path [^>]*stroke="${THEME.chart1}"`));
    expect(svg).toMatch(new RegExp(`<circle [^>]*stroke="${THEME.chart1}"`));
    expect(svg).toMatch(new RegExp(`<circle [^>]*fill="${THEME.chart1}"`));
  });

  it('adds a zero line when the balance goes negative', () => {
    const positive = buildChartSvg({ type: 'line', points: [point('1 Aug', 100), point('2 Aug', 50)] });
    const negative = buildChartSvg({ type: 'line', points: [point('1 Aug', 100), point('2 Aug', -50)] });

    expect(negative.match(/<line /g)!.length).toBe(positive.match(/<line /g)!.length + 1);
  });

  it('tops the axis at a single zero when the balance never gets above it', () => {
    const svg = buildChartSvg({ type: 'line', points: [point('1 Aug', -100), point('2 Aug', -50)] });

    const axisLabels = [...svg.matchAll(/>(-?R [^<]*)</g)].map(m => m[1]);
    expect(axisLabels).toEqual(['R 0', '-R 50', '-R 100']);
  });
});
