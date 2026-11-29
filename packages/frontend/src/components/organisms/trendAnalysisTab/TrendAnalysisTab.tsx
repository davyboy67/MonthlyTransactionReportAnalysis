import { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  LineChart,
  Line,
  BarChart,
  Bar,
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
  chargesByPayee,
  isIncomeCategory,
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

const savingsRateConfig = {
  rate: { label: 'Savings rate', color: 'var(--chart-1)' },
} satisfies ChartConfig;

const netPositionConfig = {
  income: { label: 'Income', color: 'var(--chart-income)' },
  expenses: { label: 'Expenses', color: 'var(--chart-expenses)' },
  savings: { label: 'Savings', color: 'var(--chart-savings)' },
} satisfies ChartConfig;

// Category and merchant names can hold spaces and "&", which are not valid in
// the CSS variables ChartContainer generates, so series get positional keys.
const seriesKey = (i: number) => `s${i}`;

/** Only the ends of a stack are rounded, so the segments read as one bar. */
function stackRadius(index: number, count: number): [number, number, number, number] {
  const top = index === count - 1 ? 4 : 0;
  const bottom = index === 0 ? 4 : 0;
  return [top, top, bottom, bottom];
}

function trendBetween(previous: number | undefined, latest: number): 'up' | 'down' | undefined {
  if (previous === undefined || previous === latest) return undefined;
  return latest > previous ? 'up' : 'down';
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

export function TrendAnalysisTab() {
  const [reports, setReports] = useState<IReportAnalysis[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const rateFillId = useSvgId('rate-fill');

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

  const savingsRateData = useMemo(
    () =>
      reports.map((r, i) => ({
        month: monthLabels[i],
        rate: r.TotalIncome > 0 ? Math.round((r.TotalSavings / r.TotalIncome) * 100) : 0,
      })),
    [reports, monthLabels]
  );

  // Chart 2 — Net position grouped bar
  const netPositionData = useMemo(
    () =>
      reports.map((r, i) => ({
        month: monthLabels[i],
        income: r.TotalIncome,
        expenses: r.TotalExpenses,
        savings: r.TotalSavings,
      })),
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

  // Chart 4 — Recurring transactions (charged once a month, in 2+ months)
  const { recurringMerchants, recurringData } = useMemo(() => {
    const months = reports.map(r =>
      chargesByPayee(
        r.CategorySummaries.filter(cs => !isIncomeCategory(cs.CategoryName)).flatMap(
          cs => cs.Transactions
        )
      )
    );
    const keys = new Set(months.flatMap(m => [...m.keys()]));

    const recurring = [...keys]
      .map(key => months.map(m => m.get(key)))
      .filter(charges => {
        const charged = charges.filter(c => c !== undefined);
        return charged.length >= 2 && charged.every(c => c.count === 1);
      })
      .map(charges => {
        const amounts = charges.map(c => c?.amount ?? 0);
        const latestName = charges.filter(c => c !== undefined).at(-1)!.name;
        return [latestName, amounts] as const;
      })
      .sort((a, b) => b[1].reduce((s, v) => s + v, 0) - a[1].reduce((s, v) => s + v, 0))
      .slice(0, 5);

    const data = monthLabels.map((month, i) => {
      const row: Record<string, number | string> = { month };
      recurring.forEach(([, amounts], m) => {
        row[seriesKey(m)] = amounts[i];
      });
      return row;
    });

    return { recurringMerchants: recurring, recurringData: data };
  }, [reports, monthLabels]);

  const recurringConfig = useMemo<ChartConfig>(
    () =>
      Object.fromEntries(
        recurringMerchants.map(([merchant], i) => [
          seriesKey(i),
          { label: merchant, color: seriesColor(i) },
        ])
      ),
    [recurringMerchants]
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

  const latestRate = savingsRateData[savingsRateData.length - 1].rate;
  const previousRate = savingsRateData.at(-2)?.rate;
  const rateHeadline =
    latestRate >= SAVINGS_TARGET
      ? `Saved ${latestRate}% of income in ${latestMonthName}, on target`
      : `Saved ${latestRate}% of income in ${latestMonthName}, ${
          SAVINGS_TARGET - latestRate
        } points under target`;

  const coveredMonths = netPositionData.filter(d => d.income >= d.expenses).length;

  const recurringTotal = (row: Record<string, number | string> | undefined) =>
    row === undefined
      ? undefined
      : recurringMerchants.reduce((sum, _, i) => sum + Number(row[seriesKey(i)] ?? 0), 0);
  const latestRecurring = recurringTotal(recurringData.at(-1)) ?? 0;

  return (
    <div className="trend-tab">
      <ChartGrid>
        <ChartCard
          title="Savings Rate"
          description="Percentage of income saved each month"
          takeaway={{ headline: rateHeadline, trend: trendBetween(previousRate, latestRate), note: period }}
        >
          <ChartFrame
            height={240}
            config={savingsRateConfig}
            label={`Area chart of monthly savings rate. ${savingsRateData
              .map(d => `${d.month} ${d.rate}%`)
              .join(', ')}.`}
          >
            <AreaChart data={savingsRateData} margin={CHART_MARGIN}>
              <AreaGradient id={rateFillId} color="var(--color-rate)" />
              <CartesianGrid vertical={false} />
              <XAxis dataKey="month" tickFormatter={shortMonth} {...AXIS_PROPS} />
              <YAxis hide domain={[0, 'auto']} />
              <ChartTooltip
                cursor={false}
                content={<ChartTooltipContent indicator="line" valueFormatter={fmtPercent} />}
              />
              <ReferenceLine
                y={SAVINGS_TARGET}
                ifOverflow="extendDomain"
                {...REFERENCE_LINE_PROPS}
                label={{
                  value: `${SAVINGS_TARGET}% target`,
                  position: 'insideTopRight',
                  ...REFERENCE_LABEL_STYLE,
                }}
              />
              <Area
                type="monotone"
                dataKey="rate"
                stroke="var(--color-rate)"
                strokeWidth={2}
                fill={`url(#${rateFillId})`}
                activeDot={{ r: 4 }}
                {...seriesAnimation()}
              />
            </AreaChart>
          </ChartFrame>
        </ChartCard>

        <ChartCard
          title="Net Position"
          description="Income, expenses and savings per month"
          revealIndex={1}
          takeaway={{
            headline: `Income covered expenses in ${coveredMonths} of ${plural(netPositionData.length, 'month')}`,
            note: period,
          }}
        >
          <ChartFrame
            height={240}
            config={netPositionConfig}
            label={`Grouped bar chart of income, expenses and savings across ${netPositionData.length} months.`}
          >
            <BarChart data={netPositionData} margin={CHART_MARGIN} barGap={2}>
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

        {recurringMerchants.length > 0 && (
          <ChartCard
            title="Recurring Transactions"
            description="Payments charged once a month, in 2 or more months, and how their cost changes"
            wide
            takeaway={{
              headline: `${plural(recurringMerchants.length, 'recurring payment')} came to ${fmtCurrency(
                latestRecurring
              )} in ${latestMonthName}`,
              trend: trendBetween(recurringTotal(recurringData.at(-2)), latestRecurring),
              note: period,
            }}
          >
            <ChartFrame
              height={280}
              config={recurringConfig}
              label={`Line chart of recurring merchant costs over time: ${recurringMerchants
                .map(([merchant]) => merchant)
                .join(', ')}.`}
            >
              <LineChart data={recurringData} margin={CHART_MARGIN}>
                <CartesianGrid vertical={false} />
                <XAxis dataKey="month" tickFormatter={shortMonth} {...AXIS_PROPS} />
                <ChartTooltip
                  cursor={false}
                  content={<ChartTooltipContent indicator="line" valueFormatter={fmtCurrency} />}
                />
                <ChartLegend itemSorter={null} content={<ChartLegendContent />} />
                {recurringMerchants.map(([merchant], i) => (
                  <Line
                    key={merchant}
                    type="monotone"
                    dataKey={seriesKey(i)}
                    stroke={`var(--color-${seriesKey(i)})`}
                    strokeWidth={2}
                    dot={false}
                    activeDot={{ r: 4 }}
                    connectNulls
                    {...seriesAnimation()}
                  />
                ))}
              </LineChart>
            </ChartFrame>
          </ChartCard>
        )}
      </ChartGrid>
    </div>
  );
}
