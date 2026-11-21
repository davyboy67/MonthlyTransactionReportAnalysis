import SVGtoPDF from 'svg-to-pdfkit';
import PDFDocument from 'pdfkit';
import type {
  CategoryChange,
  ChangeDriver,
  Comparison,
  DrawdownMilestone,
  MetricInsight,
  MonthlyInsights,
} from '@transaction-report/shared';
import {
  baselineIsConsecutive,
  buildHeadlines,
  categoryColor,
  describeBaseline,
  describeBudgetBalance,
  formatDayMonth,
  formatLongDate,
  formatMonthLabel,
  formatMonthShort,
  formatPercent,
  formatPercentInBrackets,
  formatRand,
  formatRandChange,
  formatUsualPercent,
  RecurringStatus,
  THEME,
} from '@transaction-report/shared';
import { buildChartSvg, chartHeight } from './ChartBuilder';
import type { ChartConfig, LinePoint } from './ChartBuilder';

const MARGIN = 50;
const PAGE_WIDTH = 595;
const PAGE_HEIGHT = 842;
const USABLE_WIDTH = PAGE_WIDTH - MARGIN * 2;
const FOOTER_Y = PAGE_HEIGHT - MARGIN - 12;
const CONTENT_BOTTOM = FOOTER_Y - 16;
const TABLE_ROW_HEIGHT = 18;
const CELL_PADDING = 4;
const BUDGET_CHART_ROWS_PER_PAGE = 15;
const DRIVER_INDENT = 12;

// A PDF page is white, so the light theme is the correct one here whatever the
// user has selected in the app.
const T = THEME.light;
const COLOR = {
  dark: T.textPrimary,
  muted: T.textSecondary,
  rule: T.borderStrong,
  hairline: T.borderHairline,
  good: T.income,
  bad: T.expenses,
};

type Doc = PDFKit.PDFDocument;

function isNoChange(comparison: Comparison): boolean {
  return Math.round(comparison.change) === 0;
}

function describeChange(comparison: Comparison): string {
  if (isNoChange(comparison)) return 'No change';
  return `${formatRandChange(comparison.change)}${formatPercentInBrackets(comparison.percentChange)}`;
}

function changeColor(change: number, higherIsBetter: boolean): string {
  if (Math.round(change) === 0) return COLOR.muted;
  return change > 0 === higherIsBetter ? COLOR.good : COLOR.bad;
}

function ensureSpace(doc: Doc, height: number): void {
  if (doc.y + height > CONTENT_BOTTOM) {
    doc.addPage();
    doc.y = MARGIN;
  }
}

function rule(doc: Doc, y: number, color = COLOR.rule): void {
  doc.moveTo(MARGIN, y).lineTo(PAGE_WIDTH - MARGIN, y).strokeColor(color).lineWidth(0.5).stroke();
}

function sectionHeading(doc: Doc, title: string, description: string, bodyHeight: number): void {
  ensureSpace(doc, 44 + bodyHeight);
  doc.font('Helvetica-Bold').fontSize(13).fillColor(COLOR.dark).text(title, MARGIN, doc.y);
  doc.font('Helvetica').fontSize(9).fillColor(COLOR.muted).text(description, MARGIN, doc.y + 2);
  rule(doc, doc.y + 6);
  doc.y += 14;
}

function note(doc: Doc, text: string): void {
  doc.font('Helvetica').fontSize(10).fillColor(COLOR.muted).text(text, MARGIN, doc.y, {
    width: USABLE_WIDTH,
  });
  doc.y += 18;
}

function embedChart(doc: Doc, config: ChartConfig, gap = 16): void {
  const height = chartHeight(config);
  ensureSpace(doc, height);
  SVGtoPDF(doc, buildChartSvg(config), MARGIN, doc.y, { width: USABLE_WIDTH, assumePt: true });
  doc.y += height + gap;
}

function fitText(doc: Doc, text: string, width: number): string {
  if (doc.widthOfString(text) <= width) return text;
  let fitted = text;
  while (fitted.length > 1 && doc.widthOfString(`${fitted}…`) > width) {
    fitted = fitted.slice(0, -1);
  }
  return `${fitted.trimEnd()}…`;
}

export interface TableColumn<Row> {
  header: string;
  width: number;
  align?: 'left' | 'right';
  value: (row: Row) => string;
  color?: (row: Row) => string;
  indent?: (row: Row) => number;
}

interface TableCell {
  text: string;
  color: string;
  bold: boolean;
  indent: number;
}

export function drawTable<Row>(doc: Doc, columns: TableColumn<Row>[], rows: Row[]): void {
  const drawRow = (cells: TableCell[]) => {
    const top = doc.y;
    let x = MARGIN;
    cells.forEach((cell, i) => {
      const column = columns[i];
      const innerWidth = column.width - CELL_PADDING * 2 - cell.indent;
      doc.font(cell.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(cell.bold ? 8 : 9);
      doc.fillColor(cell.color).text(fitText(doc, cell.text, innerWidth), x + CELL_PADDING + cell.indent, top + 5, {
        width: innerWidth,
        align: column.align ?? 'left',
        lineBreak: false,
      });
      x += column.width;
    });
    rule(doc, top + TABLE_ROW_HEIGHT, COLOR.hairline);
    doc.y = top + TABLE_ROW_HEIGHT;
  };
  const drawHeader = () =>
    drawRow(
      columns.map(c => ({ text: c.header.toUpperCase(), color: COLOR.muted, bold: true, indent: 0 }))
    );

  ensureSpace(doc, TABLE_ROW_HEIGHT * 2);
  drawHeader();
  for (const row of rows) {
    if (doc.y + TABLE_ROW_HEIGHT > CONTENT_BOTTOM) {
      doc.addPage();
      doc.y = MARGIN;
      drawHeader();
    }
    drawRow(
      columns.map(c => ({
        text: c.value(row),
        color: c.color?.(row) ?? COLOR.dark,
        bold: false,
        indent: c.indent?.(row) ?? 0,
      }))
    );
  }
  doc.y += 16;
}

export async function buildReportPdf(
  insights: MonthlyInsights,
  firstName: string,
  month: number,
  year: number
): Promise<Buffer> {
  const doc = new PDFDocument({ autoFirstPage: true, size: 'A4', margin: MARGIN, bufferPages: true });

  return new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    doc.on('data', c => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    drawHeader(doc, firstName, month, year, insights);
    drawHeadlines(doc, buildHeadlines(insights));
    drawKpiTiles(doc, insights);
    drawMonthlyTrend(doc, insights);
    drawDrawdown(doc, insights);
    drawSpendingCategories(doc, insights);
    drawCategoryChanges(doc, insights);
    drawBudget(doc, insights);
    drawRecurringPayments(doc, insights);
    drawIncomeSources(doc, insights);

    drawFooters(doc);
    doc.end();
  });
}

function drawHeader(doc: Doc, firstName: string, month: number, year: number, insights: MonthlyInsights): void {
  doc.font('Helvetica').fontSize(9).fillColor(COLOR.muted)
    .text('MONTHLY FINANCIAL REPORT', MARGIN, MARGIN, { characterSpacing: 1.5 });
  doc.font('Helvetica-Bold').fontSize(24).fillColor(COLOR.dark)
    .text(formatMonthLabel(month, year), MARGIN, MARGIN + 18);
  const comparedWith =
    insights.baselineMonths === 0
      ? 'Your first report, so there is nothing to compare with yet'
      : `Compared with ${describeBaseline(insights.monthTotals)}`;
  doc.font('Helvetica').fontSize(11).fillColor(COLOR.muted)
    .text(`Prepared for ${firstName}  ·  ${comparedWith}`, MARGIN, doc.y + 4);
  rule(doc, doc.y + 10);
  doc.y += 24;
}

function drawHeadlines(doc: Doc, headlines: string[]): void {
  const padding = 12;
  const bulletIndent = 12;
  const textWidth = USABLE_WIDTH - padding * 2 - bulletIndent;
  doc.font('Helvetica').fontSize(10);
  const lineGap = 5;
  const heights = headlines.map(h => doc.heightOfString(h, { width: textWidth }));
  const boxHeight = heights.reduce((sum, h) => sum + h + lineGap, 0) - lineGap + padding * 2;

  const top = doc.y;
  doc.roundedRect(MARGIN, top, USABLE_WIDTH, boxHeight, 6).fill(T.surfaceSunken);
  let y = top + padding;
  headlines.forEach((headline, i) => {
    doc.fillColor(COLOR.dark).text('•', MARGIN + padding, y);
    doc.text(headline, MARGIN + padding + bulletIndent, y, { width: textWidth });
    y += heights[i] + lineGap;
  });
  doc.y = top + boxHeight + 18;
}

function drawKpiTiles(doc: Doc, insights: MonthlyInsights): void {
  const tiles: Array<{
    label: string;
    metric: MetricInsight;
    color: string;
    higherIsBetter: boolean;
    show: (v: number) => string;
    showChange: (c: Comparison) => string;
  }> = [
    { label: 'Income', metric: insights.income, color: T.income, higherIsBetter: true, show: formatRand, showChange: describeChange },
    { label: 'Spending', metric: insights.expenses, color: T.expenses, higherIsBetter: false, show: formatRand, showChange: describeChange },
    { label: 'Savings', metric: insights.savings, color: T.savings, higherIsBetter: true, show: formatRand, showChange: describeChange },
    {
      label: 'Savings rate',
      metric: insights.savingsRate,
      color: T.savings,
      higherIsBetter: true,
      show: v => formatPercent(v, 0),
      showChange: c =>
        isNoChange(c) ? 'No change' : `${c.change >= 0 ? '+' : '-'}${Math.round(Math.abs(c.change))} pts`,
    },
    { label: 'Left over', metric: insights.unallocated, color: COLOR.dark, higherIsBetter: true, show: formatRand, showChange: c => (isNoChange(c) ? 'No change' : formatRandChange(c.change)) },
  ];

  const gap = 6;
  const boxW = (USABLE_WIDTH - gap * (tiles.length - 1)) / tiles.length;
  const boxH = 74;
  const top = doc.y;
  let comparedWith = 'vs average';
  if (insights.baselineMonths === 1) {
    comparedWith = baselineIsConsecutive(insights.monthTotals) ? 'vs last month' : 'vs previous report';
  }

  tiles.forEach((tile, i) => {
    const x = MARGIN + i * (boxW + gap);
    const inner = { width: boxW - 12, align: 'center' as const };
    doc.roundedRect(x, top, boxW, boxH, 6).fill(T.surfaceSunken);
    doc.font('Helvetica-Bold').fontSize(13).fillColor(tile.color)
      .text(tile.show(tile.metric.value), x + 6, top + 12, inner);
    doc.font('Helvetica').fontSize(9).fillColor(COLOR.muted).text(tile.label, x + 6, top + 32, inner);
    const comparison = tile.metric.comparison;
    if (comparison) {
      doc.font('Helvetica-Bold').fontSize(7.5)
        .fillColor(changeColor(comparison.change, tile.higherIsBetter))
        .text(tile.showChange(comparison), x + 6, top + 48, inner);
      doc.font('Helvetica').fontSize(7).fillColor(COLOR.muted).text(comparedWith, x + 6, top + 58, inner);
    }
  });

  doc.y = top + boxH + 22;
}

function drawMonthlyTrend(doc: Doc, insights: MonthlyInsights): void {
  if (insights.baselineMonths === 0) return;

  const config: ChartConfig = {
    type: 'vertical-bar',
    items: insights.monthTotals.map(m => ({
      label: formatMonthShort(m.date),
      value: m.expenses,
      color: m.isCurrent ? T.expenses : T.borderStrong,
    })),
  };
  sectionHeading(
    doc,
    'Spending by month',
    `This month against the ${insights.baselineMonths} ${insights.baselineMonths === 1 ? 'report' : 'reports'} before it`,
    chartHeight(config)
  );
  embedChart(doc, config, 8);
}

function drawDrawdown(doc: Doc, insights: MonthlyInsights): void {
  const drawdown = insights.drawdown;
  if (!drawdown) return;

  const points: LinePoint[] = drawdown.points.map(p => ({
    label: formatDayMonth(p.date),
    value: p.remaining,
    markers: p.milestones.map(m => m.kind),
  }));
  const config: ChartConfig = { type: 'line', points };
  sectionHeading(
    doc,
    'Salary drawdown',
    'Income left between pay days as spending and savings go out',
    chartHeight(config)
  );
  embedChart(doc, config, 10);

  const usualHalfway = formatUsualPercent(drawdown.usualHalfwayPercent);
  const describeMilestone = (m: DrawdownMilestone): string => {
    switch (m.kind) {
      case 'income':
        return `Income received: ${formatRand(m.amount)}`;
      case 'spent':
        return `${m.percentOfIncome}% of income used`;
      case 'halfway':
        return `Halfway through the pay cycle: ${formatPercent(m.percentOfIncome, 0)} of income used${usualHalfway}`;
    }
  };
  const rows = drawdown.points.flatMap(p =>
    p.milestones.map(m => ({ date: formatDayMonth(p.date), text: describeMilestone(m) }))
  );

  if (drawdown.remainingAtEnd !== null) {
    const cycleOver = drawdown.points[drawdown.points.length - 1].remaining !== null;
    rows.push({
      date: cycleOver ? 'End' : 'So far',
      text: `Income left: ${formatRand(drawdown.remainingAtEnd)}`,
    });
  }

  drawTable(
    doc,
    [
      { header: 'Date', width: 70, value: r => r.date, color: () => COLOR.muted },
      { header: 'What happened', width: USABLE_WIDTH - 70, value: r => r.text },
    ],
    rows
  );
}

function drawSpendingCategories(doc: Doc, insights: MonthlyInsights): void {
  const categories = insights.topCategories;
  if (categories.length === 0) return;

  const config: ChartConfig = {
    type: 'horizontal-bar',
    items: categories.map(c => ({
      label: c.name,
      value: c.amount,
      color: categoryColor(c.name, 'light'),
    })),
  };
  sectionHeading(doc, 'Where your money went', 'Your biggest spending categories this month', chartHeight(config));
  embedChart(doc, config, 4);

  const hasBaseline = insights.baselineMonths > 0;
  const columns: TableColumn<(typeof categories)[number]>[] = [
    { header: 'Category', width: hasBaseline ? 155 : USABLE_WIDTH - 150, value: c => c.name },
    { header: 'This month', width: 90, align: 'right', value: c => formatRand(c.amount) },
    { header: 'Share', width: 60, align: 'right', value: c => formatPercent(c.shareOfSpending, 0) },
  ];
  if (hasBaseline) {
    columns.push(
      { header: 'Average', width: 90, align: 'right', value: c => (c.comparison ? formatRand(c.comparison.average) : '') },
      {
        header: 'Change',
        width: 100,
        align: 'right',
        value: c => (c.comparison ? describeChange(c.comparison) : ''),
        color: c => (c.comparison ? changeColor(c.comparison.change, false) : COLOR.muted),
      }
    );
  }
  drawTable(doc, columns, categories);
}

function drawCategoryChanges(doc: Doc, insights: MonthlyInsights): void {
  if (insights.baselineMonths === 0) return;

  const changes = [...insights.categoryIncreases, ...insights.categoryDecreases];
  sectionHeading(
    doc,
    'Biggest changes',
    `Categories that moved most compared with ${describeBaseline(insights.monthTotals)}, and the largest payments behind each increase`,
    TABLE_ROW_HEIGHT * 3
  );
  if (changes.length === 0) {
    note(doc, 'No category changed by much this month.');
    return;
  }

  type Row = { change: CategoryChange; driver?: ChangeDriver };
  const rows: Row[] = changes.flatMap(change => [
    { change },
    ...change.drivers.map(driver => ({ change, driver })),
  ]);
  const rowColor = (r: Row) => (r.driver ? COLOR.muted : COLOR.dark);
  const describeDriver = (d: ChangeDriver) =>
    `${d.isNewPayee ? 'New payee · ' : ''}${formatDayMonth(d.date)} · ${d.description}`;
  drawTable<Row>(
    doc,
    [
      {
        header: 'Category / payment',
        width: 245,
        value: r => (r.driver ? describeDriver(r.driver) : r.change.name),
        color: rowColor,
        indent: r => (r.driver ? DRIVER_INDENT : 0),
      },
      {
        header: 'This month',
        width: 80,
        align: 'right',
        value: r => formatRand(r.driver ? r.driver.amount : r.change.amount),
        color: rowColor,
      },
      {
        header: 'Average',
        width: 80,
        align: 'right',
        value: r => (r.driver ? '' : formatRand(r.change.average)),
        color: rowColor,
      },
      {
        header: 'Change',
        width: 90,
        align: 'right',
        value: r => (r.driver ? '' : describeChange(r.change)),
        color: r => changeColor(r.change.change, false),
      },
    ],
    rows
  );
}

function drawBudget(doc: Doc, insights: MonthlyInsights): void {
  const budget = insights.budget;
  if (!budget) {
    sectionHeading(doc, 'Budget', 'How your spending compared with your budget', 20);
    note(doc, 'No budget set for this month.');
    return;
  }

  const charts: ChartConfig[] = [];
  for (let i = 0; i < budget.lines.length; i += BUDGET_CHART_ROWS_PER_PAGE) {
    charts.push({
      type: 'horizontal-comparison',
      items: budget.lines
        .slice(i, i + BUDGET_CHART_ROWS_PER_PAGE)
        .map(l => ({ label: l.name, budget: l.budget, actual: l.actual })),
    });
  }
  sectionHeading(doc, 'Budget', 'How your spending compared with your budget', chartHeight(charts[0]) + 20);
  charts.forEach(config => embedChart(doc, config, 4));

  doc.font('Helvetica-Bold').fontSize(10)
    .fillColor(Math.round(budget.totalOverBy) > 0 ? COLOR.bad : COLOR.good)
    .text(
      `You spent ${formatRand(budget.totalActual)} of the ${formatRand(budget.totalBudget)} you budgeted: ${describeBudgetBalance(budget.totalOverBy)}.`,
      MARGIN,
      doc.y,
      { width: USABLE_WIDTH }
    );
  doc.y += 22;
}

function describeRecurringStatus(p: MonthlyInsights['recurringPayments'][number]): string {
  switch (p.status) {
    case RecurringStatus.Steady:
      return 'Same as before';
    case RecurringStatus.AmountChanged: {
      const percentChange = p.percentChange ?? 0;
      return `${percentChange > 0 ? 'Up' : 'Down'} ${formatPercent(Math.abs(percentChange), 0)}`;
    }
    case RecurringStatus.New:
      return 'New';
    case RecurringStatus.Stopped:
      return 'Not charged this month';
  }
}

function recurringStatusColor(p: MonthlyInsights['recurringPayments'][number]): string {
  if (p.status === RecurringStatus.AmountChanged) {
    return p.amount > p.previousAmount ? COLOR.bad : COLOR.good;
  }
  return p.status === RecurringStatus.Steady ? COLOR.muted : COLOR.dark;
}

function drawRecurringPayments(doc: Doc, insights: MonthlyInsights): void {
  if (insights.recurringPayments.length === 0) return;

  sectionHeading(
    doc,
    'Recurring payments',
    'Payments that come up every month, and any that are new, changed or stopped',
    TABLE_ROW_HEIGHT * 3
  );
  drawTable(
    doc,
    [
      { header: 'Payment', width: 185, value: p => p.name },
      { header: 'This month', width: 95, align: 'right', value: p => (p.amount > 0 ? formatRand(p.amount) : '-') },
      { header: 'Previous', width: 95, align: 'right', value: p => formatRand(p.previousAmount) },
      { header: 'Status', width: 120, align: 'right', value: describeRecurringStatus, color: recurringStatusColor },
    ],
    insights.recurringPayments
  );
}

function drawIncomeSources(doc: Doc, insights: MonthlyInsights): void {
  if (insights.incomeSources.length === 0) return;

  // Income sources are merchants, not categories, so they keep the positional colour.
  const config: ChartConfig = {
    type: 'horizontal-bar',
    items: insights.incomeSources.map(s => ({ label: s.name, value: s.totalAmount })),
  };
  sectionHeading(doc, 'Income sources', 'Where your income came from this month', chartHeight(config));
  embedChart(doc, config);
}

function drawFooters(doc: Doc): void {
  const generated = formatLongDate(new Date());
  const { start, count } = doc.bufferedPageRange();
  for (let i = start; i < start + count; i++) {
    doc.switchToPage(i);
    doc.page.margins.bottom = 0;
    rule(doc, FOOTER_Y - 6);
    doc.font('Helvetica').fontSize(8).fillColor(COLOR.muted).text(
      `Generated on ${generated}  ·  Transaction Report  ·  Page ${i - start + 1} of ${count}`,
      MARGIN,
      FOOTER_Y,
      { width: USABLE_WIDTH, align: 'center', lineBreak: false }
    );
  }
}
