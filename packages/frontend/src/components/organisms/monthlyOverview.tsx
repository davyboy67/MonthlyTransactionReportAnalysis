import { useLayoutEffect, useRef, useState } from "react";
import type { IMonthlySummary } from "../../types";
import { formatPercent, formatZar } from "@transaction-report/shared";
import { Label, Pie, PieChart } from "recharts";
import { ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { ChartCard } from "../molecules/chartCard/ChartCard";
import { ChartFrame } from "../molecules/chartFrame/ChartFrame";
import { seriesAnimation } from "../molecules/chartFrame/chartDefaults";
import "./monthlyOverview.css";

const chartConfig = {
  income: { label: "Income", color: "var(--chart-income)" },
  expenses: { label: "Expenses", color: "var(--chart-expenses)" },
  savings: { label: "Savings", color: "var(--chart-savings)" },
} satisfies ChartConfig;

type Series = keyof typeof chartConfig;

const SERIES = Object.keys(chartConfig) as Series[];

/** How wide the Net figure may be, in inner radii, before it shrinks to fit the hole. */
const NET_MAX_WIDTH_IN_RADII = 1.6;

function NetLabel({ cx, cy, innerRadius, net }: { cx: number; cy: number; innerRadius: number; net: number }) {
  const valueRef = useRef<SVGTSpanElement>(null);
  const [scale, setScale] = useState(1);
  const positive = net >= 0;
  // U+2212 minus sign, not a hyphen: aligns with the digit grid.
  const text = `${positive ? "+" : "−"} ${formatZar(Math.abs(net))}`;

  useLayoutEffect(() => {
    const value = valueRef.current;
    if (!value) return;
    const naturalWidth = value.getComputedTextLength() / scale;
    setScale(Math.min(1, (innerRadius * NET_MAX_WIDTH_IN_RADII) / naturalWidth));
    // Re-measure only when the figure or the hole changes, not after our own resize.
  }, [text, innerRadius]);

  return (
    <text x={cx} y={cy} textAnchor="middle" dominantBaseline="middle">
      <tspan x={cx} y={cy - 14} className="monthly-overview__net-label">
        Net
      </tspan>
      <tspan
        ref={valueRef}
        x={cx}
        y={cy + 12}
        className="monthly-overview__net-value"
        data-tone={positive ? "income" : "expenses"}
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
  const totals: Record<Series, number> = {
    income: summary.totalIncome,
    expenses: summary.totalExpenses,
    savings: summary.totalSavings,
  };
  const data = SERIES.map(key => ({ key, value: totals[key], fill: `var(--color-${key})` }));

  // Savings is excluded on purpose: money set aside is not a shortfall.
  const net = summary.totalIncome - summary.totalExpenses;

  const summaryText = `Donut chart. Income ${formatZar(summary.totalIncome)}, expenses ${formatZar(
    summary.totalExpenses,
  )}, savings ${formatZar(summary.totalSavings)}. Net position ${
    net >= 0 ? "positive" : "negative"
  } ${formatZar(Math.abs(net))}.`;

  return (
    <ChartCard
      title={`${summary.month} Overview`}
      description="Income vs expenses vs savings breakdown"
      takeaway={{
        headline:
          summary.totalIncome > 0
            ? `Expenses took ${formatPercent((summary.totalExpenses / summary.totalIncome) * 100, 0)} of income`
            : "No income recorded this month",
        note: "Net leaves out money moved to savings",
      }}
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
                      <NetLabel cx={viewBox.cx} cy={viewBox.cy} innerRadius={viewBox.innerRadius ?? 0} net={net} />
                    ) : null
                  }
                />
              </Pie>
            </PieChart>
          </ChartFrame>
        </div>

        <ul className="monthly-overview__legend">
          {SERIES.map(key => (
            <li key={key} className="monthly-overview__legend-row">
              <span className="monthly-overview__swatch" style={{ backgroundColor: chartConfig[key].color }} />
              <span className="monthly-overview__legend-label">{chartConfig[key].label}</span>
              <span className="monthly-overview__legend-value">{formatZar(totals[key])}</span>
            </li>
          ))}
        </ul>
      </div>
    </ChartCard>
  );
}
