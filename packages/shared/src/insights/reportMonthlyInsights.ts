import type { IReportAnalysis, ICategorySummary } from '../models/IReportAnalysis';
import type { IBudget } from '../models/IBudget';
import { TransactionType } from '../models/ITransaction';
import type { ITransaction } from '../models/ITransaction';
import { formatMonthLabel, formatPercent, formatPercentInBrackets, formatRand } from '../utils/format';
import {
  chargesByPayee,
  getIncomeSources,
  getTopCategories,
  isSpendingCategory,
  payeeKey,
  roundCents,
} from './transactionAnalysis';
import type { DrawdownPoint, IncomeSource } from './transactionAnalysis';

export const MAX_HISTORY_MONTHS = 6;
export const TOP_CATEGORY_COUNT = 5;
export const MIN_CATEGORY_CHANGE_RAND = 500;
export const MIN_CATEGORY_CHANGE_PERCENT = 15;
export const MAX_CATEGORY_CHANGES_EACH_WAY = 3;
export const MAX_CHANGE_DRIVERS = 3;
export const RECURRING_AMOUNT_CHANGE_PERCENT = 5;
export const MAX_RECURRING_PAYMENTS = 12;
export const MAX_INCOME_SOURCES = 5;
export const MAX_HEADLINES = 4;

export interface Comparison {
  average: number;
  change: number;
  percentChange: number | null;
}

export interface MetricInsight {
  value: number;
  comparison: Comparison | null;
}

export interface MonthTotals {
  date: Date;
  income: number;
  expenses: number;
  savings: number;
  isCurrent: boolean;
}

export interface CategoryInsight {
  name: string;
  amount: number;
  shareOfSpending: number;
  comparison: Comparison | null;
}

export interface ChangeDriver {
  date: Date;
  description: string;
  amount: number;
  isNewPayee: boolean;
}

export interface CategoryChange {
  name: string;
  amount: number;
  average: number;
  change: number;
  percentChange: number | null;
  drivers: ChangeDriver[];
}

export interface BudgetLine {
  name: string;
  budget: number;
  actual: number;
  overBy: number;
}

export interface BudgetInsight {
  lines: BudgetLine[];
  totalBudget: number;
  totalActual: number;
  totalOverBy: number;
}

export enum RecurringStatus {
  Steady = 1,
  AmountChanged = 2,
  New = 3,
  Stopped = 4,
}

export interface RecurringPayment {
  name: string;
  amount: number;
  previousAmount: number;
  percentChange: number | null;
  status: RecurringStatus;
}

export interface DrawdownInsight {
  points: DrawdownPoint[];
  openingBalance: number | null;
  halfway: { date: Date; percentOfIncome: number } | null;
  usualHalfwayPercent: number | null;
  remainingAtEnd: number | null;
}

export interface MonthlyInsights {
  baselineMonths: number;
  income: MetricInsight;
  expenses: MetricInsight;
  savings: MetricInsight;
  savingsRate: MetricInsight;
  unallocated: MetricInsight;
  monthTotals: MonthTotals[];
  topCategories: CategoryInsight[];
  categoryIncreases: CategoryChange[];
  categoryDecreases: CategoryChange[];
  budget: BudgetInsight | null;
  recurringPayments: RecurringPayment[];
  drawdown: DrawdownInsight | null;
  incomeSources: IncomeSource[];
}

export interface MonthlyInsightsInput {
  current: IReportAnalysis;
  history: IReportAnalysis[];
  budget: IBudget | null;
  currentDrawdown: DrawdownPoint[];
  historyDrawdowns: DrawdownPoint[][];
}

function mean(values: number[]): number {
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

function compare(value: number, pastValues: number[]): Comparison | null {
  if (pastValues.length === 0) return null;
  const average = roundCents(mean(pastValues));
  const change = roundCents(value - average);
  return { average, change, percentChange: average > 0 ? (change / average) * 100 : null };
}

function metric(value: number, pastValues: number[]): MetricInsight {
  return { value, comparison: compare(value, pastValues) };
}

function savingsRate(report: IReportAnalysis): number {
  return report.TotalIncome > 0 ? (report.TotalSavings / report.TotalIncome) * 100 : 0;
}

function unallocated(report: IReportAnalysis): number {
  return roundCents(report.TotalIncome - report.TotalExpenses - report.TotalSavings);
}

function spendingByCategory(report: IReportAnalysis): Map<string, number> {
  const totals = new Map<string, number>();
  for (const summary of report.CategorySummaries) {
    if (isSpendingCategory(summary.CategoryName)) {
      totals.set(summary.CategoryName, summary.TotalAmount);
    }
  }
  return totals;
}

function expenseTransactions(summaries: ICategorySummary[]): ITransaction[] {
  return summaries
    .flatMap(s => s.Transactions ?? [])
    .filter(t => t.Type === TransactionType.Expense);
}

function getTopSpendingCategories(
  current: IReportAnalysis,
  history: IReportAnalysis[]
): CategoryInsight[] {
  const historyTotals = history.map(spendingByCategory);

  return getTopCategories(current.CategorySummaries, TOP_CATEGORY_COUNT).map(c => ({
    name: c.categoryName,
    amount: c.totalAmount,
    shareOfSpending: c.percentOfTotal,
    comparison: compare(
      c.totalAmount,
      historyTotals.map(t => t.get(c.categoryName) ?? 0)
    ),
  }));
}

function getChangeDrivers(
  current: IReportAnalysis,
  category: string,
  pastPayees: Set<string>
): ChangeDriver[] {
  return expenseTransactions(current.CategorySummaries.filter(s => s.CategoryName === category))
    .sort((a, b) => b.Amount - a.Amount)
    .slice(0, MAX_CHANGE_DRIVERS)
    .map(t => ({
      date: new Date(t.Date),
      description: t.Description,
      amount: t.Amount,
      isNewPayee: !pastPayees.has(payeeKey(t)),
    }));
}

function getCategoryChanges(
  current: IReportAnalysis,
  history: IReportAnalysis[]
): { increases: CategoryChange[]; decreases: CategoryChange[] } {
  if (history.length === 0) return { increases: [], decreases: [] };

  const currentTotals = spendingByCategory(current);
  const historyTotals = history.map(spendingByCategory);
  const names = new Set([...currentTotals.keys(), ...historyTotals.flatMap(t => [...t.keys()])]);

  const changes: CategoryChange[] = [];
  for (const name of names) {
    const amount = currentTotals.get(name) ?? 0;
    const comparison = compare(amount, historyTotals.map(t => t.get(name) ?? 0))!;
    const bigEnoughInRand = Math.abs(comparison.change) >= MIN_CATEGORY_CHANGE_RAND;
    const bigEnoughInPercent =
      comparison.percentChange === null ||
      Math.abs(comparison.percentChange) >= MIN_CATEGORY_CHANGE_PERCENT;
    if (bigEnoughInRand && bigEnoughInPercent) {
      changes.push({ name, amount, ...comparison, drivers: [] });
    }
  }

  const pastPayees = new Set(
    history.flatMap(r => expenseTransactions(r.CategorySummaries)).map(payeeKey)
  );
  const byLargestChange = (a: CategoryChange, b: CategoryChange) =>
    Math.abs(b.change) - Math.abs(a.change);
  return {
    increases: changes
      .filter(c => c.change > 0)
      .sort(byLargestChange)
      .slice(0, MAX_CATEGORY_CHANGES_EACH_WAY)
      .map(c => ({ ...c, drivers: getChangeDrivers(current, c.name, pastPayees) })),
    decreases: changes
      .filter(c => c.change < 0)
      .sort(byLargestChange)
      .slice(0, MAX_CATEGORY_CHANGES_EACH_WAY),
  };
}

function getBudgetInsight(current: IReportAnalysis, budget: IBudget | null): BudgetInsight | null {
  if (!budget) return null;
  const lines = budget.categories
    .filter(c => c.amount > 0)
    .map(c => {
      const actual =
        current.CategorySummaries.find(
          s => s.CategoryName.toLowerCase().trim() === c.category_name.toLowerCase().trim()
        )?.TotalAmount ?? 0;
      return {
        name: c.category_name,
        budget: c.amount,
        actual,
        overBy: roundCents(actual - c.amount),
      };
    });
  if (lines.length === 0) return null;

  const totalBudget = roundCents(lines.reduce((sum, l) => sum + l.budget, 0));
  const totalActual = roundCents(lines.reduce((sum, l) => sum + l.actual, 0));
  return { lines, totalBudget, totalActual, totalOverBy: roundCents(totalActual - totalBudget) };
}

function getRecurringPayments(
  current: IReportAnalysis,
  history: IReportAnalysis[]
): RecurringPayment[] {
  const months = [...history, current].map(r => chargesByPayee(expenseTransactions(r.CategorySummaries)));
  const last = months.length - 1;
  if (last < 1) return [];

  const chargesIn = (monthIndex: number, name: string) =>
    monthIndex >= 0 ? months[monthIndex].get(name) : undefined;
  const amountIn = (monthIndex: number, name: string) => chargesIn(monthIndex, name)?.amount ?? 0;
  const presentIn = (monthIndex: number, name: string) => chargesIn(monthIndex, name) !== undefined;
  const chargedOnceIn = (monthIndex: number, name: string) =>
    chargesIn(monthIndex, name)?.count === 1;

  const latestName = (name: string) =>
    [...months].reverse().find(m => m.has(name))!.get(name)!.name;

  const names = new Set(months.flatMap(m => [...m.keys()]));
  const payments: RecurringPayment[] = [];
  for (const name of names) {
    const amount = amountIn(last, name);
    const previousAmount = amountIn(last - 1, name);
    const percentChange =
      previousAmount > 0 ? ((amount - previousAmount) / previousAmount) * 100 : null;
    const monthlyInLastTwo = chargedOnceIn(last, name) && chargedOnceIn(last - 1, name);

    let status: RecurringStatus | null = null;
    if (monthlyInLastTwo && chargedOnceIn(last - 2, name)) {
      status =
        Math.abs(percentChange ?? 0) >= RECURRING_AMOUNT_CHANGE_PERCENT
          ? RecurringStatus.AmountChanged
          : RecurringStatus.Steady;
    } else if (
      last >= 2 &&
      monthlyInLastTwo &&
      months.slice(0, last - 1).every((_, i) => !presentIn(i, name))
    ) {
      status = RecurringStatus.New;
    } else if (
      last >= 3 &&
      !presentIn(last, name) &&
      chargedOnceIn(last - 1, name) &&
      chargedOnceIn(last - 2, name) &&
      chargedOnceIn(last - 3, name)
    ) {
      status = RecurringStatus.Stopped;
    }

    if (status !== null) {
      payments.push({ name: latestName(name), amount, previousAmount, percentChange, status });
    }
  }

  const isSteady = (p: RecurringPayment) => (p.status === RecurringStatus.Steady ? 1 : 0);
  return payments
    .sort(
      (a, b) =>
        isSteady(a) - isSteady(b) ||
        Math.max(b.amount, b.previousAmount) - Math.max(a.amount, a.previousAmount)
    )
    .slice(0, MAX_RECURRING_PAYMENTS);
}

function halfwayOf(points: DrawdownPoint[]): { date: Date; percentOfIncome: number } | null {
  for (const point of points) {
    const milestone = point.milestones.find(m => m.kind === 'halfway');
    if (milestone && milestone.kind === 'halfway') {
      return { date: point.date, percentOfIncome: milestone.percentOfIncome };
    }
  }
  return null;
}

function getDrawdownInsight(
  openingBalance: number | null,
  currentDrawdown: DrawdownPoint[],
  historyDrawdowns: DrawdownPoint[][]
): DrawdownInsight | null {
  if (currentDrawdown.length === 0) return null;

  const pastHalfways = historyDrawdowns
    .map(halfwayOf)
    .filter((h): h is NonNullable<typeof h> => h !== null)
    .map(h => h.percentOfIncome);
  const plotted = currentDrawdown.filter(p => p.remaining !== null);

  return {
    points: currentDrawdown,
    openingBalance,
    halfway: halfwayOf(currentDrawdown),
    usualHalfwayPercent: pastHalfways.length > 0 ? mean(pastHalfways) : null,
    remainingAtEnd: plotted.length > 0 ? plotted[plotted.length - 1].remaining : null,
  };
}

export function buildMonthlyInsights(input: MonthlyInsightsInput): MonthlyInsights {
  const { current, budget, currentDrawdown } = input;
  const history = input.history.slice(-MAX_HISTORY_MONTHS);
  const historyDrawdowns = input.historyDrawdowns.slice(-MAX_HISTORY_MONTHS);
  const { increases, decreases } = getCategoryChanges(current, history);

  return {
    baselineMonths: history.length,
    income: metric(current.TotalIncome, history.map(r => r.TotalIncome)),
    expenses: metric(current.TotalExpenses, history.map(r => r.TotalExpenses)),
    savings: metric(current.TotalSavings, history.map(r => r.TotalSavings)),
    savingsRate: metric(savingsRate(current), history.map(savingsRate)),
    unallocated: metric(unallocated(current), history.map(unallocated)),
    monthTotals: [...history, current].map(r => ({
      date: new Date(r.Date),
      income: r.TotalIncome,
      expenses: r.TotalExpenses,
      savings: r.TotalSavings,
      isCurrent: r === current,
    })),
    topCategories: getTopSpendingCategories(current, history),
    categoryIncreases: increases,
    categoryDecreases: decreases,
    budget: getBudgetInsight(current, budget),
    recurringPayments: getRecurringPayments(current, history),
    drawdown: getDrawdownInsight(current.OpeningBalance ?? null, currentDrawdown, historyDrawdowns),
    incomeSources: getIncomeSources(current.CategorySummaries).slice(0, MAX_INCOME_SOURCES),
  };
}

function monthNumber(date: Date): number {
  return date.getUTCFullYear() * 12 + date.getUTCMonth();
}

export function baselineIsConsecutive(monthTotals: MonthTotals[]): boolean {
  return monthTotals.every(
    (m, i) => i === 0 || monthNumber(m.date) - monthNumber(monthTotals[i - 1].date) === 1
  );
}

export function describeBaseline(monthTotals: MonthTotals[]): string {
  const history = monthTotals.slice(0, -1);
  const consecutive = baselineIsConsecutive(monthTotals);
  if (history.length === 1) {
    const date = history[0].date;
    return consecutive
      ? 'last month'
      : `your ${formatMonthLabel(date.getUTCMonth() + 1, date.getUTCFullYear())} report`;
  }
  return consecutive
    ? `your average of the last ${history.length} months`
    : `your average of your last ${history.length} reports`;
}

export function describeBudgetBalance(totalOverBy: number): string {
  if (Math.round(totalOverBy) === 0) return 'exactly on budget';
  return `${formatRand(Math.abs(totalOverBy))} ${totalOverBy > 0 ? 'over' : 'under'} budget`;
}

export function formatUsualPercent(percent: number | null): string {
  return percent === null ? '' : ` (usually ${formatPercent(percent, 0)})`;
}

function amount(value: number): string {
  return formatRand(Math.abs(value));
}

function moreOrLess(change: number): string {
  return change >= 0 ? 'more' : 'less';
}

export function buildHeadlines(insights: MonthlyInsights): string[] {
  const headlines: string[] = [];
  const baseline = describeBaseline(insights.monthTotals);
  const expenses = insights.expenses;

  if (expenses.comparison) {
    const { change, percentChange } = expenses.comparison;
    headlines.push(
      `You spent ${amount(expenses.value)}, ${amount(change)}${formatPercentInBrackets(percentChange)} ${moreOrLess(change)} than ${baseline}.`
    );
    const driver = change >= 0 ? insights.categoryIncreases[0] : insights.categoryDecreases[0];
    if (driver) {
      headlines.push(
        `The biggest change was ${driver.name}, ${driver.change >= 0 ? 'up' : 'down'} ${amount(driver.change)}${formatPercentInBrackets(driver.percentChange)}.`
      );
    }
  } else {
    headlines.push(
      `You spent ${amount(expenses.value)}. This is your first report, so there is nothing to compare it with yet.`
    );
  }

  const rate = insights.savingsRate;
  const usualRate = rate.comparison
    ? `, against ${formatPercent(rate.comparison.average, 0)} ${insights.baselineMonths === 1 ? `for ${baseline}` : 'on average'}`
    : '';
  const overspend =
    insights.unallocated.value < 0
      ? `, but spending and savings came to ${amount(insights.unallocated.value)} more than your income`
      : '';
  headlines.push(
    `You saved ${amount(insights.savings.value)}, ${formatPercent(rate.value, 0)} of your income${usualRate}${overspend}.`
  );

  const budget = insights.budget;
  if (budget) {
    const over = budget.lines.filter(l => l.overBy > 0).length;
    const overall = `${describeBudgetBalance(budget.totalOverBy)} overall`;
    headlines.push(
      over === 0
        ? `You stayed within budget in every category, ${overall}.`
        : `You went over budget in ${over} ${over === 1 ? 'category' : 'categories'} and were ${overall}.`
    );
  }

  const drawdown = insights.drawdown;
  if (drawdown?.halfway) {
    headlines.push(
      `Halfway through your pay cycle you had used ${formatPercent(drawdown.halfway.percentOfIncome, 0)} of your income${formatUsualPercent(drawdown.usualHalfwayPercent)}.`
    );
  }

  return headlines.slice(0, MAX_HEADLINES);
}
