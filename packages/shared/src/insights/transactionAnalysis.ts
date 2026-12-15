import { TransactionType } from '../models/ITransaction';
import type { ITransaction } from '../models/ITransaction';
import type { ICategorySummary, IReportAnalysis } from '../models/IReportAnalysis';

export interface TopTransaction {
  date: Date;
  description: string;
  amount: number;
  merchant?: string;
}

export interface TopCategory {
  categoryName: string;
  totalAmount: number;
  percentOfTotal: number;
  transactionCount: number;
  topTransactions: TopTransaction[];
  allTransactions: TopTransaction[];
}

export interface IncomeSource {
  name: string;
  totalAmount: number;
  percentOfIncome: number;
  transactionCount: number;
  topTransactions: TopTransaction[];
  allTransactions: TopTransaction[];
}

export type DrawdownMilestone =
  | { kind: 'spent' | 'halfway'; percentOfIncome: number }
  | { kind: 'income'; amount: number };

export interface DrawdownPoint {
  date: Date;
  spent: number | null;
  remaining: number | null;
  milestones: DrawdownMilestone[];
}

const SPENT_MILESTONE_PERCENTS = [25, 50, 75];
const MIN_INCOME_MILESTONE_SHARE = 0.05;

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

function startOfDay(value: Date | string): Date {
  // A bare date parses as UTC midnight, which is the previous day anywhere west of UTC.
  const isDateOnly = typeof value === 'string' && DATE_ONLY.test(value);
  const date = new Date(isDateOnly ? `${value}T00:00:00` : value);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

function dayKey(date: Date): string {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

export function roundCents(value: number): number {
  return Math.round(value * 100) / 100;
}

export function payeeName(t: ITransaction): string {
  return t.Merchant || t.Description;
}

const MASKED_CARD_NUMBER = /\d*\*+\d*/g;
const DATE_IN_TEXT = /\b\d{1,4}[/.-]\d{1,2}(?:[/.-]\d{1,4})?\b/g;
const REFERENCE_NUMBER = /\d{4,}/g;

export function payeeKey(t: ITransaction): string {
  if (t.Merchant) return t.Merchant.toLowerCase().trim();
  const cleaned = t.Description.replace(MASKED_CARD_NUMBER, ' ')
    .replace(DATE_IN_TEXT, ' ')
    .replace(REFERENCE_NUMBER, ' ')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || t.Description.toLowerCase().trim();
}

export interface PayeeCharges {
  name: string;
  amount: number;
  count: number;
}

export function chargesByPayee(transactions: ITransaction[]): Map<string, PayeeCharges> {
  const charges = new Map<string, PayeeCharges>();
  for (const t of transactions) {
    const key = payeeKey(t);
    const previous = charges.get(key);
    charges.set(key, {
      name: previous?.name ?? payeeName(t),
      amount: roundCents((previous?.amount ?? 0) + t.Amount),
      count: (previous?.count ?? 0) + 1,
    });
  }
  return charges;
}

export function isIncomeCategory(name: string): boolean {
  return name.toLowerCase().trim() === 'income';
}

export function isSpendingCategory(name: string): boolean {
  return !isIncomeCategory(name) && name.toLowerCase().trim() !== 'savings';
}

const BALANCE_TEXT = {
  title: 'Account balance',
  description: 'Money in the account at the end of each day between pay days',
  remaining: 'Balance',
  aboveZero: 'in the account on',
  belowZero: 'overdrawn on',
};

const ESTIMATE_TEXT = {
  title: 'Income drawdown (estimate)',
  description: 'Income left as money comes in and spending and savings go out between pay days',
  remaining: 'Income left',
  aboveZero: 'of income left on',
  belowZero: 'overspent by',
};

export function drawdownText(openingBalance: number | null): typeof BALANCE_TEXT {
  return openingBalance === null ? ESTIMATE_TEXT : BALANCE_TEXT;
}

function addToDay(byDay: Map<string, number>, key: string, amount: number): void {
  byDay.set(key, (byDay.get(key) ?? 0) + amount);
}

export function getDrawdown(
  report: IReportAnalysis,
  previousPayDate: Date,
  nextPayDate: Date,
  today: Date = new Date()
): DrawdownPoint[] {
  const totalIncome = report.TotalIncome;
  const transactions = (report.CategorySummaries ?? []).flatMap(s => s.Transactions || []);
  if (transactions.length === 0) return [];

  const outflowByDay = new Map<string, number>();
  const incomeByDay = new Map<string, number>();
  const balanceChangeByDay = new Map<string, number>();
  let firstIncomeDay: Date | null = null;
  for (const t of transactions) {
    const day = startOfDay(t.Date);
    const key = dayKey(day);
    addToDay(balanceChangeByDay, key, t.BalanceChange ?? 0);
    let byDay: Map<string, number>;
    if (t.Type === TransactionType.Income) {
      byDay = incomeByDay;
      if (!firstIncomeDay || day < firstIncomeDay) firstIncomeDay = day;
    } else if (t.Type === TransactionType.Expense || t.Type === TransactionType.Savings) {
      byDay = outflowByDay;
    } else {
      continue;
    }
    addToDay(byDay, key, t.Amount);
  }
  const firstIncomeKey = firstIncomeDay ? dayKey(firstIncomeDay) : null;

  const payDate = startOfDay(previousPayDate);
  const closingPayDate = startOfDay(nextPayDate);
  const cycleDays = Math.round((closingPayDate.getTime() - payDate.getTime()) / 86_400_000);
  const halfwayKey = dayKey(addDays(payDate, Math.floor(cycleDays / 2)));

  const end = addDays(closingPayDate, -1);
  let balance = report.OpeningBalance ?? null;
  const cycleIsOver = end < startOfDay(today);
  // A real balance is only known up to the last transaction: the file may stop before the cycle does.
  const lastPlottedDay =
    cycleIsOver && balance === null
      ? end
      : new Date(Math.max(...transactions.map(t => startOfDay(t.Date).getTime())));
  const pendingPercents = totalIncome > 0 ? [...SPENT_MILESTONE_PERCENTS] : [];

  const points: DrawdownPoint[] = [];
  let spent = 0;
  // Spending dated before the salary posts still draws on it, so the cycle's first income
  // counts from the first day rather than leaving the line below zero until it lands.
  let received = firstIncomeKey ? roundCents(incomeByDay.get(firstIncomeKey) ?? 0) : 0;
  for (let day = payDate; day <= end; day = addDays(day, 1)) {
    if (day > lastPlottedDay) {
      points.push({ date: day, spent: null, remaining: null, milestones: [] });
      continue;
    }

    const key = dayKey(day);
    const incomeToday = incomeByDay.get(key) ?? 0;
    if (key !== firstIncomeKey) received = roundCents(received + incomeToday);
    spent = roundCents(spent + (outflowByDay.get(key) ?? 0));
    const milestones: DrawdownMilestone[] = [];

    if (incomeToday > 0 && incomeToday >= MIN_INCOME_MILESTONE_SHARE * totalIncome) {
      milestones.push({ kind: 'income', amount: roundCents(incomeToday) });
    }
    while (pendingPercents.length > 0 && spent >= (pendingPercents[0] / 100) * totalIncome) {
      milestones.push({ kind: 'spent', percentOfIncome: pendingPercents.shift()! });
    }
    if (totalIncome > 0 && key === halfwayKey) {
      milestones.push({ kind: 'halfway', percentOfIncome: (spent / totalIncome) * 100 });
    }

    if (balance !== null) balance = roundCents(balance + (balanceChangeByDay.get(key) ?? 0));
    points.push({
      date: day,
      spent,
      remaining: balance ?? roundCents(received - spent),
      milestones,
    });
  }

  return points;
}

function toSortedTopTransactions(transactions: ITransaction[]): TopTransaction[] {
  return transactions
    .slice()
    .sort((a, b) => b.Amount - a.Amount)
    .map(t => ({
      date: new Date(t.Date),
      description: t.Description,
      amount: t.Amount,
      merchant: t.Merchant,
    }));
}

function buildIncomeSource(
  name: string,
  transactions: ITransaction[],
  totalIncome: number
): IncomeSource {
  const sortedTransactions = toSortedTopTransactions(transactions);
  const totalAmount = transactions.reduce((sum, t) => sum + t.Amount, 0);

  return {
    name,
    totalAmount,
    percentOfIncome: totalIncome > 0 ? (totalAmount / totalIncome) * 100 : 0,
    transactionCount: sortedTransactions.length,
    topTransactions: sortedTransactions.slice(0, 5),
    allTransactions: sortedTransactions,
  };
}

export function getIncomeSources(categorySummaries: ICategorySummary[]): IncomeSource[] {
  const incomeTransactions = categorySummaries
    .filter(s => isIncomeCategory(s.CategoryName))
    .flatMap(s => s.Transactions || []);

  const totalIncome = incomeTransactions.reduce((sum, t) => sum + t.Amount, 0);

  const grouped = new Map<string, ITransaction[]>();
  for (const t of incomeTransactions) {
    const name = payeeName(t);
    const entry = grouped.get(name) ?? [];
    entry.push(t);
    grouped.set(name, entry);
  }

  return [...grouped.entries()]
    .map(([name, transactions]) => buildIncomeSource(name, transactions, totalIncome))
    .sort((a, b) => b.totalAmount - a.totalAmount);
}

export function getTopCategories(
  categorySummaries: ICategorySummary[],
  limit: number = 5
): TopCategory[] {
  const expenseCategories = categorySummaries.filter(s => isSpendingCategory(s.CategoryName));

  const totalSpending = expenseCategories.reduce((sum, s) => sum + s.TotalAmount, 0);

  const sorted = [...expenseCategories].sort((a, b) => b.TotalAmount - a.TotalAmount);

  return sorted.slice(0, limit).map(summary => {
    const sortedTransactions = (summary.Transactions || [])
      .slice()
      .sort((a, b) => b.Amount - a.Amount)
      .map(t => ({
        date: new Date(t.Date),
        description: t.Description,
        amount: t.Amount,
        merchant: t.Merchant,
      }));

    return {
      categoryName: summary.CategoryName,
      totalAmount: summary.TotalAmount,
      percentOfTotal: totalSpending > 0 ? (summary.TotalAmount / totalSpending) * 100 : 0,
      transactionCount: summary.Transactions?.length || 0,
      topTransactions: sortedTransactions.slice(0, 5),
      allTransactions: sortedTransactions,
    };
  });
}
