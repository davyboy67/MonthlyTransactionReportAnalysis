import { useEffect, useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from 'recharts';
import {
  apiClient,
  formatDayMonth,
  formatPercent,
  formatZar,
  formatZarCompact,
  payDateInMonth,
} from '@transaction-report/shared';
import type { CyclePayDays, IReportAnalysis } from '@transaction-report/shared';
import { Surface } from '../../atoms/surface/Surface';
import { useChartTheme } from '../../../theme/useTheme';
import { getDrawdown } from '../../../utils/transactionAnalysis';
import type { DrawdownMilestone, DrawdownPoint } from '../../../utils/transactionAnalysis';
import './DrawdownChart.css';

interface DrawdownChartProps {
  report: IReportAnalysis;
  month: number;
  year: number;
}

interface ChartPoint extends DrawdownPoint {
  label: string;
}

function describeMilestone(milestone: DrawdownMilestone): string {
  switch (milestone.kind) {
    case 'income':
      return `Income received: ${formatZar(milestone.amount)}`;
    case 'halfway':
      return `Halfway through pay cycle: ${formatPercent(milestone.percentOfIncome, 0)} of income used`;
    case 'spent':
      return `${milestone.percentOfIncome}% of income used`;
  }
}

export function DrawdownChart({ report, month, year }: DrawdownChartProps) {
  const chart = useChartTheme();
  const [payDays, setPayDays] = useState<CyclePayDays | null>(null);

  useEffect(() => {
    let cancelled = false;
    apiClient
      .getPayDays(month, year)
      .then(days => {
        if (!cancelled) setPayDays(days);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [report, month, year]);

  const points = useMemo<ChartPoint[]>(() => {
    if (!payDays) return [];
    const previousPayDate = payDateInMonth(year, month - 2, payDays.previousMonth);
    const nextPayDate = payDateInMonth(year, month - 1, payDays.targetMonth);
    return getDrawdown(report.CategorySummaries ?? [], report.TotalIncome, previousPayDate, nextPayDate).map(
      point => ({ ...point, label: formatDayMonth(point.date) })
    );
  }, [payDays, report, month, year]);

  if (points.length === 0) return null;

  const halfway = points.find(p => p.milestones.some(m => m.kind === 'halfway'));
  const chartSummary = [
    `Line chart of income left from ${points[0].label} to ${points[points.length - 1].label}`,
    ...points.flatMap(p => p.milestones.map(m => `${describeMilestone(m)} on ${p.label}`)),
  ].join('. ');

  const renderDot = ({ cx, cy, index }: { cx?: number; cy?: number; index?: number }) => {
    const point = index === undefined ? undefined : points[index];
    if (!point || point.milestones.length === 0 || cx === undefined || cy === undefined) {
      return <g key={`dot-${index}`} />;
    }
    const kinds = new Set(point.milestones.map(m => m.kind));
    const dotFill = kinds.has('spent')
      ? chart.series.expenses
      : kinds.has('halfway')
        ? chart.axis
        : null;
    return (
      <g key={`dot-${index}`}>
        {dotFill && <circle cx={cx} cy={cy} r={5} fill={dotFill} />}
        {kinds.has('income') && (
          <circle
            cx={cx}
            cy={cy}
            r={dotFill ? 9 : 5}
            fill="none"
            stroke={chart.series.income}
            strokeWidth={2}
          />
        )}
      </g>
    );
  };

  return (
    <Surface className="chart-card">
      <h2 className="chart-card__title">Income drawdown</h2>
      <p className="chart-card__desc">
        Income left as money comes in and spending and savings go out between pay days
      </p>
      <div role="img" aria-label={`${chartSummary}.`}>
        <ResponsiveContainer width="100%" height={280}>
          <LineChart data={points} margin={{ top: 20, right: 16, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={chart.grid} />
            <XAxis dataKey="label" tick={chart.axisTick} stroke={chart.axis} minTickGap={16} />
            <YAxis
              tickFormatter={formatZarCompact}
              tick={chart.axisTick}
              stroke={chart.axis}
              domain={[
                (dataMin: number) => Math.min(0, dataMin),
                (dataMax: number) => Math.max(dataMax, report.TotalIncome),
              ]}
            />
            <Tooltip
              cursor={{ stroke: chart.cursorLine, strokeWidth: 1 }}
              content={({ active, payload }) => {
                const point = payload?.[0]?.payload as ChartPoint | undefined;
                if (!active || !point || point.spent === null || point.remaining === null) {
                  return null;
                }
                return (
                  <div className="drawdown-tooltip" style={chart.tooltipStyle}>
                    <p className="drawdown-tooltip__date" style={chart.tooltipLabelStyle}>
                      {point.label}
                    </p>
                    <p>Spent so far: {formatZar(point.spent)}</p>
                    <p>Income left: {formatZar(point.remaining)}</p>
                    {point.milestones.map((m, i) => (
                      <p key={`${m.kind}-${i}`} className="drawdown-tooltip__milestone">
                        {describeMilestone(m)}
                      </p>
                    ))}
                  </div>
                );
              }}
            />
            <ReferenceLine y={0} stroke={chart.axis} />
            {halfway && (
              <ReferenceLine
                x={halfway.label}
                stroke={chart.axis}
                strokeDasharray="4 4"
                label={{ value: 'Halfway', fontSize: 10, fill: chart.axis, position: 'top' }}
              />
            )}
            <Line
              type="monotone"
              dataKey="remaining"
              stroke={chart.series.income}
              strokeWidth={2}
              dot={renderDot}
              activeDot={{ r: 4 }}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </Surface>
  );
}
