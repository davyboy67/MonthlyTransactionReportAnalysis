import type { CategoryBreakdownItem } from "../../types";
import { Bar, BarChart, LabelList, XAxis, YAxis } from "recharts";
import { formatPercent, formatZar } from "@transaction-report/shared";
import { ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { ChartCard } from "../molecules/chartCard/ChartCard";
import { ChartFrame } from "../molecules/chartFrame/ChartFrame";
import { AXIS_PROPS, seriesAnimation } from "../molecules/chartFrame/chartDefaults";
import "./categorySummary.css";

const chartConfig = {
  expenditure: { label: "Spent", color: "var(--chart-2)" },
} satisfies ChartConfig;

const ROW_HEIGHT = 36;
const MIN_CHART_HEIGHT = 280;

interface CategorySummaryProps {
  summaries: CategoryBreakdownItem[];
  /** The report's month, e.g. "October 2026". */
  month: string;
  revealIndex?: number;
}

const fmt = (n: number) => formatZar(n, 0);

export function CategorySummary({ summaries, month, revealIndex }: CategorySummaryProps) {
  const data = summaries
    .filter(s => s.expenditure > 0)
    .sort((a, b) => b.expenditure - a.expenditure);

  const chartHeight = Math.max(data.length * ROW_HEIGHT + 24, MIN_CHART_HEIGHT);
  const totalSpent = data.reduce((sum, d) => sum + d.expenditure, 0);
  const biggest = data[0];

  const summaryText = `Bar chart of spending by category. ${data
    .slice(0, 5)
    .map(d => `${d.name} ${fmt(d.expenditure)}`)
    .join(", ")}${data.length > 5 ? `, and ${data.length - 5} more` : ""}.`;

  return (
    <ChartCard
      title="Category Breakdown"
      description="Spending by category this month"
      revealIndex={revealIndex}
      takeaway={
        biggest && {
          headline: `${biggest.name} took ${formatPercent((biggest.expenditure / totalSpent) * 100, 0)} of spending`,
          note: `${data.length} ${data.length === 1 ? "category" : "categories"} in ${month}`,
        }
      }
    >
      <div className="category-summary" role="region" aria-label="Spending by category" tabIndex={0}>
        <ChartFrame label={summaryText} height={chartHeight} config={chartConfig}>
          <BarChart
            layout="vertical"
            data={data}
            margin={{ top: 4, right: 80, left: 0, bottom: 4 }}
            barCategoryGap={8}
          >
            <XAxis type="number" hide domain={[0, "dataMax"]} />
            <YAxis type="category" dataKey="name" width={120} interval={0} {...AXIS_PROPS} />
            <ChartTooltip content={<ChartTooltipContent valueFormatter={fmt} />} />
            <Bar
              dataKey="expenditure"
              fill="var(--color-expenditure)"
              radius={6}
              maxBarSize={20}
              {...seriesAnimation()}
            >
              <LabelList
                dataKey="expenditure"
                position="right"
                offset={8}
                fill="var(--text-secondary)"
                fontSize={12}
                formatter={(v: unknown) => (typeof v === "number" ? fmt(v) : "")}
              />
            </Bar>
          </BarChart>
        </ChartFrame>
      </div>
    </ChartCard>
  );
}
