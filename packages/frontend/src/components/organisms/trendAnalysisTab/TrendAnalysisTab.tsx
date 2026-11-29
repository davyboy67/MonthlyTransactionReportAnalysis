import { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  BarChart,
  Bar,
  Rectangle,
  XAxis,
  YAxis,
  CartesianGrid,
  ReferenceLine,
} from 'recharts';
import {
  apiClient,
  formatZar,
  formatPercent,
  formatMonthLabel,
  formatMonthName,
  formatMonthShort,
  isSpendingCategory,
} from '@transaction-report/shared';
import type { IReportAnalysis } from '@transaction-report/shared';
import {
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/components/ui/chart';
import { Surface } from '../../atoms/surface/Surface';
import { ChartSkeleton } from '../../atoms/skeleton/Skeleton';
import { ChartCard, ChartGrid } from '../../molecules/chartCard/ChartCard';
import { ChartFrame } from '../../molecules/chartFrame/ChartFrame';
import { AreaGradient } from '../../molecules/chartFrame/AreaGradient';
import {
  AXIS_PROPS,
  CHART_MARGIN,
  REFERENCE_LABEL_STYLE,
  REFERENCE_LINE_PROPS,
  seriesAnimation,
  seriesColor,
} from '../../molecules/chartFrame/chartDefaults';
import { useSvgId } from '../../../hooks/useSvgId';
import './TrendAnalysisTab.css';

const fmtCurrency = (v: number) => formatZar(v, 0);
const fmtPercent = (v: number) => formatPercent(v, 0);
const shortMonth = (label: string) => label.slice(0, 3);

const SAVINGS_TARGET = 20;
const ALL_OF_INCOME = 100;

const ratePercent = (part: number, income: number) => Math.round((part / income) * 100);

const cashFlowConfig = {
  surplus: { label: 'Surplus', color: 'var(--chart-1)' },
  deficit: { label: 'Deficit', color: 'var(--chart-4)' },
} satisfies ChartConfig;

const netPositionConfig = {
  income: { label: 'Income', color: 'var(--chart-income)' },
  expenses: { label: 'Expenses', color: 'var(--chart-expenses)' },
  savings: { label: 'Savings', color: 'var(--chart-savings)' },
} satisfies ChartConfig;

// Category names can hold spaces and "&", which are not valid in
// the CSS variables ChartContainer generates, so series get positional keys.
const seriesKey = (i: number) => `s${i}`;

/** Only the ends of a stack are rounded, so the segments read as one bar. */
function stackRadius(index: number, count: number): [number, number, number, number] {
  const top = index === count - 1 ? 4 : 0;
  const bottom = index === 0 ? 4 : 0;
  return [top, top, bottom, bottom];
}

function trendBetween(
  previous: number | null | undefined,
  latest: number | null
): 'up' | 'down' | undefined {
  if (previous == null || latest === null || previous === latest) return undefined;
  return latest > previous ? 'up' : 'down';
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

interface MonthTotals {
  month: string;
  income: number;
  expenses: number;
  savings: number;
  net: number;
  savingsRate: number | null;
  expenseRate: number | null;
}

interface RateChartProps {
  data: MonthTotals[];
  dataKey: 'savingsRate' | 'expenseRate';
  name: string;
  color: string;
  reference: { value: number; label: string };
}

function RateChart({ data, dataKey, name, color, reference }: RateChartProps) {
  const fillId = useSvgId(`${dataKey}-fill`);
  const seriesVar = `var(--color-${dataKey})`;
  return (
    <ChartFrame
      height={240}
      config={{ [dataKey]: { label: name, color } }}
      label={`Area chart of monthly ${name.toLowerCase()}. ${data
        .map(d => `${d.month} ${d[dataKey] === null ? 'no income' : `${d[dataKey]}%`}`)
        .join(', ')}.`}
    >
      <AreaChart data={data} margin={CHART_MARGIN}>
        <AreaGradient id={fillId} color={seriesVar} />
        <CartesianGrid vertical={false} />
        <XAxis dataKey="month" tickFormatter={shortMonth} {...AXIS_PROPS} />
        <YAxis hide domain={[0, 'auto']} />
        <ChartTooltip
          cursor={false}
          content={<ChartTooltipContent indicator="line" valueFormatter={fmtPercent} />}
        />
        <ReferenceLine
          y={reference.value}
          ifOverflow="extendDomain"
          {...REFERENCE_LINE_PROPS}
          label={{ value: reference.label, position: 'insideTopRight', ...REFERENCE_LABEL_STYLE }}
        />
        <Area
          type="monotone"
          dataKey={dataKey}
          stroke={seriesVar}
          strokeWidth={2}
          fill={`url(#${fillId})`}
          activeDot={{ r: 4 }}
          {...seriesAnimation()}
        />
      </AreaChart>
    </ChartFrame>
  );
}

export function TrendAnalysisTab() {
  const [reports, setReports] = useState<IReportAnalysis[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setIsLoading(true);
    apiClient
      .getTrendAnalysis(12)
      .then(res => setReports(res.reports))
      .catch(() => setError('Failed to load trend data'))
      .finally(() => setIsLoading(false));
  }, []);

  const monthLabels = useMemo(
    () =>
      reports.map(r =>
        formatMonthShort(r.Date)
      ),
    [reports]
  );

  const months = useMemo<MonthTotals[]>(
    () =>
      reports.map((r, i) => {
        const hasIncome = r.TotalIncome > 0;
        return {
          month: monthLabels[i],
          income: r.TotalIncome,
          expenses: r.TotalExpenses,
          savings: r.TotalSavings,
          net: r.TotalIncome - r.TotalExpenses,
          savingsRate: hasIncome ? ratePercent(r.TotalSavings, r.TotalIncome) : null,
          expenseRate: hasIncome ? ratePercent(r.TotalExpenses, r.TotalIncome) : null,
        };
      }),
    [reports, monthLabels]
  );

  // Chart 3 — Top 5 expense categories stacked bar
  const { top5Categories, top5Totals, categorySpendData } = useMemo(() => {
    const totals = new Map<string, number>();
    reports.forEach(r =>
      r.CategorySummaries.filter(cs => isSpendingCategory(cs.CategoryName)).forEach(cs =>
        totals.set(cs.CategoryName, (totals.get(cs.CategoryName) ?? 0) + cs.TotalAmount)
      )
    );
    const top5 = [...totals.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
    const top5Names = top5.map(([name]) => name);

    const data = reports.map((r, i) => {
      const row: Record<string, number | string> = { month: monthLabels[i] };
      top5Names.forEach((cat, c) => {
        row[seriesKey(c)] = r.CategorySummaries.find(cs => cs.CategoryName === cat)?.TotalAmount ?? 0;
      });
      return row;
    });

    return {
      top5Categories: top5Names,
      top5Totals: top5.map(([, total]) => total),
      categorySpendData: data,
    };
  }, [reports, monthLabels]);

  const categoryConfig = useMemo<ChartConfig>(
    () =>
      Object.fromEntries(
        top5Categories.map((cat, i) => [seriesKey(i), { label: cat, color: seriesColor(i) }])
      ),
    [top5Categories]
  );

  if (isLoading) {
    return (
      <div className="trend-tab">
        <ChartGrid>
          <ChartSkeleton height="260px" />
          <ChartSkeleton height="260px" />
        </ChartGrid>
      </div>
    );
  }

  if (error) {
    return <Surface className="trend-tab__error">{error}</Surface>;
  }

  if (reports.length === 0) {
    return (
      <Surface className="trend-tab__empty">
        <p>No reports yet. Upload a transaction history file to get started.</p>
      </Surface>
    );
  }

  const monthYear = (date: Date) => {
    const d = new Date(date);
    return formatMonthLabel(d.getMonth() + 1, d.getFullYear());
  };
  const firstReport = reports[0];
  const lastReport = reports[reports.length - 1];
  const period =
    reports.length === 1
      ? monthYear(lastReport.Date)
      : `${monthYear(firstReport.Date)} – ${monthYear(lastReport.Date)}`;
  const latestMonthName = formatMonthName(new Date(lastReport.Date).getMonth() + 1);

  const latest = months[months.length - 1];
  const previous = months.at(-2);
  const noIncomeHeadline = `No income recorded in ${latestMonthName}`;

  const rateHeadline =
    latest.savingsRate === null
      ? noIncomeHeadline
      : latest.savingsRate >= SAVINGS_TARGET
        ? `Saved ${latest.savingsRate}% of income in ${latestMonthName}, on target`
        : `Saved ${latest.savingsRate}% of income in ${latestMonthName}, ${plural(
            SAVINGS_TARGET - latest.savingsRate,
            'point'
          )} under target`;

  const expenseRateHeadline =
    latest.expenseRate === null
      ? noIncomeHeadline
      : latest.expenses > latest.income
        ? `Spent ${latest.expenseRate}% of income in ${latestMonthName}, more than came in`
        : `Spent ${latest.expenseRate}% of income in ${latestMonthName}`;

  const coveredMonths = months.filter(m => m.net >= 0).length;
  const coveredOfTotal = `${coveredMonths} of ${plural(months.length, 'month')}`;

  const latestCashFlow =
    latest.net === 0
      ? `Broke even in ${latestMonthName}`
      : `${fmtCurrency(Math.abs(latest.net))} ${latest.net > 0 ? 'surplus' : 'deficit'} in ${latestMonthName}`;

  const cashFlowData = months.map(({ month, net }) => {
    const kind = net < 0 ? 'deficit' : 'surplus';
    return { month, net, kind, fill: `var(--color-${kind})` };
  });

  return (
    <div className="trend-tab">
      <ChartGrid>
        <ChartCard
          title="Savings Rate"
          description="Percentage of income saved each month"
          takeaway={{
            headline: rateHeadline,
            trend: trendBetween(previous?.savingsRate, latest.savingsRate),
            note: period,
          }}
        >
          <RateChart
            data={months}
            dataKey="savingsRate"
            name="Savings rate"
            color="var(--chart-1)"
            reference={{ value: SAVINGS_TARGET, label: `${SAVINGS_TARGET}% target` }}
          />
        </ChartCard>

        <ChartCard
          title="Expense Rate"
          description="Percentage of income spent each month"
          revealIndex={1}
          takeaway={{
            headline: expenseRateHeadline,
            trend: trendBetween(previous?.expenseRate, latest.expenseRate),
            note: period,
          }}
        >
          <RateChart
            data={months}
            dataKey="expenseRate"
            name="Expense rate"
            color="var(--chart-expenses)"
            reference={{ value: ALL_OF_INCOME, label: 'All of income' }}
          />
        </ChartCard>

        <ChartCard
          title="Net Position"
          description="Income, expenses and savings per month"
          wide
          takeaway={{
            headline: `Income covered expenses in ${coveredOfTotal}`,
            note: period,
          }}
        >
          <ChartFrame
            height={240}
            config={netPositionConfig}
            label={`Grouped bar chart of income, expenses and savings across ${months.length} months.`}
          >
            <BarChart data={months} margin={CHART_MARGIN} barGap={2}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="month" tickFormatter={shortMonth} {...AXIS_PROPS} />
              <ChartTooltip content={<ChartTooltipContent valueFormatter={fmtCurrency} />} />
              <ChartLegend itemSorter={null} content={<ChartLegendContent />} />
              <Bar dataKey="income" fill="var(--color-income)" radius={4} {...seriesAnimation()} />
              <Bar dataKey="expenses" fill="var(--color-expenses)" radius={4} {...seriesAnimation()} />
              <Bar dataKey="savings" fill="var(--color-savings)" radius={4} {...seriesAnimation()} />
            </BarChart>
          </ChartFrame>
        </ChartCard>

        <ChartCard
          title="Top 5 Spending Categories"
          description="Monthly breakdown of your biggest expense areas"
          wide
          takeaway={
            top5Categories.length > 0
              ? {
                  headline: `${top5Categories[0]} is your biggest expense, about ${fmtCurrency(
                    top5Totals[0] / reports.length
                  )} a month`,
                  note: period,
                }
              : undefined
          }
        >
          <ChartFrame
            height={280}
            config={categoryConfig}
            label={`Stacked bar chart of the top five spending categories per month: ${top5Categories.join(
              ', '
            )}.`}
          >
            <BarChart data={categorySpendData} margin={CHART_MARGIN}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="month" tickFormatter={shortMonth} {...AXIS_PROPS} />
              <ChartTooltip content={<ChartTooltipContent valueFormatter={fmtCurrency} />} />
              <ChartLegend itemSorter={null} content={<ChartLegendContent />} />
              {top5Categories.map((cat, i) => (
                <Bar
                  key={cat}
                  dataKey={seriesKey(i)}
                  stackId="a"
                  fill={`var(--color-${seriesKey(i)})`}
                  radius={stackRadius(i, top5Categories.length)}
                  {...seriesAnimation()}
                />
              ))}
            </BarChart>
          </ChartFrame>
        </ChartCard>

        <ChartCard
          title="Monthly Cash Flow"
          description="Income minus expenses each month; bars below the line are deficits"
          wide
          takeaway={{
            headline: `${latestCashFlow}; ${coveredOfTotal} without a deficit`,
            trend: trendBetween(previous?.net, latest.net),
            note: period,
          }}
        >
          <ChartFrame
            height={280}
            config={cashFlowConfig}
            label={`Bar chart of monthly net cash flow. ${cashFlowData
              .map(d => `${d.month} ${fmtCurrency(d.net)}`)
              .join(', ')}.`}
          >
            <BarChart data={cashFlowData} margin={CHART_MARGIN}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="month" tickFormatter={shortMonth} {...AXIS_PROPS} />
              <ChartTooltip
                content={
                  <ChartTooltipContent
                    nameKey="kind"
                    valueFormatter={v => fmtCurrency(Math.abs(v))}
                  />
                }
              />
              <ReferenceLine y={0} stroke={REFERENCE_LINE_PROPS.stroke} />
              <Bar
                dataKey="net"
                radius={4}
                shape={props => <Rectangle {...props} fill={props.payload.fill} />}
                {...seriesAnimation()}
              />
            </BarChart>
          </ChartFrame>
        </ChartCard>
      </ChartGrid>
    </div>
  );
}
