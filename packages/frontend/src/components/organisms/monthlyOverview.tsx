import { useLayoutEffect, useRef, useState } from "react";
import type { IMonthlySummary } from "../../types";
import { formatPercent, formatZar, roundCents } from "@transaction-report/shared";
import { Label, Pie, PieChart } from "recharts";
import { ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { ChartCard } from "../molecules/chartCard/ChartCard";
import { ChartFrame } from "../molecules/chartFrame/ChartFrame";
import { seriesAnimation } from "../molecules/chartFrame/chartDefaults";
import "./monthlyOverview.css";

const chartConfig = {
  expenses: { label: "Expenses", color: "var(--chart-expenses)" },
  savings: { label: "Savings", color: "var(--chart-savings)" },
  left: { label: "Left over", color: "var(--chart-1)" },
} satisfies ChartConfig;

type Slice = keyof typeof chartConfig;

const SLICES = Object.keys(chartConfig) as Slice[];

/** How wide the income figure may be, in inner radii, before it shrinks to fit the hole. */
const INCOME_MAX_WIDTH_IN_RADII = 1.6;

function IncomeLabel({ cx, cy, innerRadius, income }: { cx: number; cy: number; innerRadius: number; income: number }) {
  const valueRef = useRef<SVGTSpanElement>(null);
  const [scale, setScale] = useState(1);
  const text = formatZar(income);

  useLayoutEffect(() => {
    const value = valueRef.current;
    if (!value) return;
    const naturalWidth = value.getComputedTextLength() / scale;
    setScale(Math.min(1, (innerRadius * INCOME_MAX_WIDTH_IN_RADII) / naturalWidth));
    // Re-measure only when the figure or the hole changes, not after our own resize.
  }, [text, innerRadius]);

  return (
    <text x={cx} y={cy} textAnchor="middle" dominantBaseline="middle">
      <tspan x={cx} y={cy - 14} className="monthly-overview__income-label">
        Income
      </tspan>
      <tspan
        ref={valueRef}
        x={cx}
        y={cy + 12}
        className="monthly-overview__income-value"
        data-tone="income"
        style={scale < 1 ? { fontSize: `calc(var(--text-lg) * ${scale})` } : undefined}
      >
        {text}
      </tspan>
    </text>
  );
}

type Props = {
  summary: IMonthlySummary;
};

export function MonthlyOverview({ summary }: Props) {
  const { totalIncome: income, totalExpenses: expenses, totalSavings: savings } = summary;
  const left = roundCents(income - expenses - savings);

  const totals: Record<Slice, number> = { expenses, savings, left: Math.max(left, 0) };
  const slices = SLICES.filter(key => totals[key] > 0);
  const data = slices.map(key => ({ key, value: totals[key], fill: `var(--color-${key})` }));
  const shareOfIncome = (amount: number) => formatPercent((amount / income) * 100, 0);

  const summaryText = `Donut chart. Income ${formatZar(income)}. ${slices
    .map(key => `${chartConfig[key].label} ${formatZar(totals[key])}`)
    .join(", ")}.`;

  return (
    <ChartCard
      title={`${summary.month} Overview`}
      description="Where your income went"
    >
      <div className="monthly-overview">
        <div className="monthly-overview__chart">
          <ChartFrame label={summaryText} height={280} config={chartConfig}>
            <PieChart>
              <ChartTooltip
                cursor={false}
                content={<ChartTooltipContent hideLabel nameKey="key" valueFormatter={formatZar} />}
              />
              <Pie
                data={data}
                dataKey="value"
                nameKey="key"
                innerRadius="64%"
                outerRadius="90%"
                paddingAngle={2}
                cornerRadius={6}
                stroke="var(--surface-card)"
                strokeWidth={3}
                startAngle={90}
                endAngle={-270}
                {...seriesAnimation()}
              >
                <Label
                  content={({ viewBox }) =>
                    viewBox && "cx" in viewBox && viewBox.cx !== undefined && viewBox.cy !== undefined ? (
                      <IncomeLabel cx={viewBox.cx} cy={viewBox.cy} innerRadius={viewBox.innerRadius ?? 0} income={income} />
                    ) : null
                  }
                />
              </Pie>
            </PieChart>
          </ChartFrame>
        </div>

        <ul className="monthly-overview__legend">
          {slices.map(key => (
            <li key={key} className="monthly-overview__legend-row">
              <span className="monthly-overview__swatch" style={{ backgroundColor: chartConfig[key].color }} />
              <span className="monthly-overview__legend-label">{chartConfig[key].label}</span>
              <span className="monthly-overview__legend-value">{formatZar(totals[key])}</span>
              {income > 0 && <span className="monthly-overview__legend-share">{shareOfIncome(totals[key])}</span>}
            </li>
          ))}
        </ul>
      </div>
    </ChartCard>
  );
}
