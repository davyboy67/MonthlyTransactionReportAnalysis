import { useEffect, useMemo, useState } from 'react';
import { Area, AreaChart, CartesianGrid, ReferenceLine, XAxis, YAxis } from 'recharts';
import {
  apiClient,
  drawdownText,
  formatDayMonth,
  formatMonthName,
  formatPercent,
  formatRand,
  formatZar,
  getDrawdown,
  payDateInMonth,
} from '@transaction-report/shared';
import type {
  CyclePayDays,
  DrawdownMilestone,
  DrawdownPoint,
  IReportAnalysis,
} from '@transaction-report/shared';
import { ChartTooltip, type ChartConfig } from '@/components/ui/chart';
import { ChartCard } from '../../molecules/chartCard/ChartCard';
import { ChartFrame } from '../../molecules/chartFrame/ChartFrame';
import { AreaGradient } from '../../molecules/chartFrame/AreaGradient';
import {
  AXIS_PROPS,
  CHART_MARGIN,
  REFERENCE_LABEL_STYLE,
  REFERENCE_LINE_PROPS,
  seriesAnimation,
} from '../../molecules/chartFrame/chartDefaults';
import { useSvgId } from '../../../hooks/useSvgId';
import './DrawdownChart.css';

const chartConfig = {
  remaining: { color: 'var(--chart-1)' },
} satisfies ChartConfig;

interface DrawdownChartProps {
  report: IReportAnalysis;
  previousClosingBalance: number | null;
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

function balanceNotice(
  openingBalance: number | null,
  previousClosingBalance: number | null,
  month: number
): string | null {
  if (openingBalance === null) {
    return "This is an estimate because the opening balance is not known. To see your real balance, upload a file that starts a few days before pay day. Uploading again resets this month's category changes.";
  }
  if (previousClosingBalance !== null && previousClosingBalance !== openingBalance) {
    const previousMonth = formatMonthName(month - 1);
    return `${previousMonth} closed on ${formatRand(previousClosingBalance, 2)}, but this month opens on ${formatRand(openingBalance, 2)}. Some transactions may have posted after you uploaded ${previousMonth}. Uploading it again adds them, but resets its category changes.`;
  }
  return null;
}

export function DrawdownChart({
  report,
  previousClosingBalance,
  month,
  year,
}: DrawdownChartProps) {
  const [payDays, setPayDays] = useState<CyclePayDays | null>(null);
  const fillId = useSvgId('drawdown-fill');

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
    return getDrawdown(report, previousPayDate, nextPayDate).map(point => ({
      ...point,
      label: formatDayMonth(point.date),
    }));
  }, [payDays, report, month, year]);

  if (points.length === 0) return null;

  const halfway = points.find(p => p.milestones.some(m => m.kind === 'halfway'));
  const lastKnown = points.filter(p => p.remaining !== null).at(-1);
  const left = lastKnown?.remaining ?? 0;
  const openingBalance = report.OpeningBalance ?? null;
  const text = drawdownText(openingBalance);
  const notice = balanceNotice(openingBalance, previousClosingBalance, month);
  const payCycle = `Pay cycle ${points[0].label} – ${points[points.length - 1].label}`;
  const chartSummary = [
    `Area chart of ${text.title.toLowerCase()} from ${points[0].label} to ${points[points.length - 1].label}`,
    ...points.flatMap(p => p.milestones.map(m => `${describeMilestone(m)} on ${p.label}`)),
  ].join('. ');

  const renderDot = ({ cx, cy, index }: { cx?: number; cy?: number; index?: number }) => {
    const point = index === undefined ? undefined : points[index];
    if (!point || point.milestones.length === 0 || cx === undefined || cy === undefined) {
      return <g key={`dot-${index}`} />;
    }
    const kinds = new Set(point.milestones.map(m => m.kind));
    const dotFill = kinds.has('spent')
      ? 'var(--color-remaining)'
      : kinds.has('halfway')
        ? REFERENCE_LINE_PROPS.stroke
        : null;
    return (
      <g key={`dot-${index}`}>
        {dotFill && <circle cx={cx} cy={cy} r={5} fill={dotFill} />}
        {kinds.has('income') && (
          <circle
            cx={cx}
            cy={cy}
            r={dotFill ? 9 : 5}
            fill="var(--surface-card)"
            fillOpacity={dotFill ? 0 : 1}
            stroke="var(--color-remaining)"
            strokeWidth={2}
          />
        )}
      </g>
    );
  };

  return (
    <ChartCard
      title={text.title}
      description={text.description}
      takeaway={
        lastKnown && {
          headline: `${formatZar(Math.abs(left), 0)} ${left >= 0 ? text.aboveZero : text.belowZero} ${lastKnown.label}`,
          note:
            openingBalance === null
              ? payCycle
              : `Started at ${formatRand(openingBalance)}. ${payCycle}`,
        }
      }
    >
      <ChartFrame label={`${chartSummary}.`} height={280} config={chartConfig}>
        <AreaChart data={points} margin={{ ...CHART_MARGIN, top: 24 }}>
          <AreaGradient id={fillId} color="var(--color-remaining)" />
          <CartesianGrid vertical={false} />
          <XAxis dataKey="label" minTickGap={24} {...AXIS_PROPS} />
          <YAxis
            hide
            domain={[
              (dataMin: number) => Math.min(0, dataMin, openingBalance ?? 0),
              (dataMax: number) => Math.max(0, dataMax, openingBalance ?? report.TotalIncome),
            ]}
          />
          <ChartTooltip
            content={({ active, payload }) => {
              const point = payload?.[0]?.payload as ChartPoint | undefined;
              if (!active || !point || point.spent === null || point.remaining === null) {
                return null;
              }
              return (
                <div className="drawdown-tooltip">
                  <p className="drawdown-tooltip__date">{point.label}</p>
                  <p className="drawdown-tooltip__row">
                    <span>Spent so far</span>
                    <span>{formatZar(point.spent)}</span>
                  </p>
                  <p className="drawdown-tooltip__row">
                    <span>{text.remaining}</span>
                    <span>{formatRand(point.remaining, 2)}</span>
                  </p>
                  {point.milestones.map((m, i) => (
                    <p key={`${m.kind}-${i}`} className="drawdown-tooltip__milestone">
                      {describeMilestone(m)}
                    </p>
                  ))}
                </div>
              );
            }}
          />
          <ReferenceLine y={0} stroke={REFERENCE_LINE_PROPS.stroke} />
          {openingBalance !== null && (
            <ReferenceLine
              y={openingBalance}
              {...REFERENCE_LINE_PROPS}
              label={{ value: 'Opening', position: 'insideBottomRight', ...REFERENCE_LABEL_STYLE }}
            />
          )}
          {halfway && (
            <ReferenceLine
              x={halfway.label}
              {...REFERENCE_LINE_PROPS}
              label={{ value: 'Halfway', position: 'top', ...REFERENCE_LABEL_STYLE }}
            />
          )}
          <Area
            type="monotone"
            dataKey="remaining"
            stroke="var(--color-remaining)"
            strokeWidth={2}
            fill={`url(#${fillId})`}
            dot={renderDot}
            activeDot={{ r: 4 }}
            {...seriesAnimation()}
          />
        </AreaChart>
      </ChartFrame>
      {notice && <p className="drawdown-notice">{notice}</p>}
    </ChartCard>
  );
}
