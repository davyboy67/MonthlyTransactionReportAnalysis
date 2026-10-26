import { TransactionType } from '@transaction-report/shared';
import type { ICategorySummary, ITransaction } from '@transaction-report/shared';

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

export interface DrawdownMilestone {
  kind: 'spent' | 'halfway';
  percentOfIncome: number;
}

export interface DrawdownPoint {
  date: Date;
  spent: number | null;
  remaining: number | null;
  milestones: DrawdownMilestone[];
}

const SPENT_MILESTONE_PERCENTS = [25, 50, 75];

function startOfDay(value: Date | string): Date {
  const date = new Date(value);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

function dayKey(date: Date): string {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

function roundCents(value: number): number {
  return Math.round(value * 100) / 100;
}

export function getDrawdown(
  categorySummaries: ICategorySummary[],
  totalIncome: number,
  previousPayDate: Date,
  nextPayDate: Date,
  today: Date = new Date()
): DrawdownPoint[] {
  const transactions = categorySummaries.flatMap(s => s.Transactions || []);
  if (transactions.length === 0) return [];

  const outflowByDay = new Map<string, number>();
  for (const t of transactions) {
    if (t.Type !== TransactionType.Expense && t.Type !== TransactionType.Savings) continue;
    const key = dayKey(startOfDay(t.Date));
    outflowByDay.set(key, (outflowByDay.get(key) ?? 0) + t.Amount);
  }

  const payDate = startOfDay(previousPayDate);
  const closingPayDate = startOfDay(nextPayDate);
  const cycleDays = Math.round((closingPayDate.getTime() - payDate.getTime()) / 86_400_000);
  const halfwayKey = dayKey(addDays(payDate, Math.floor(cycleDays / 2)));

  const end = addDays(closingPayDate, -1);
  const cycleIsOver = end < startOfDay(today);
  const lastPlottedDay = cycleIsOver
    ? end
    : new Date(Math.max(...transactions.map(t => startOfDay(t.Date).getTime())));
  const pendingPercents = totalIncome > 0 ? [...SPENT_MILESTONE_PERCENTS] : [];

  const points: DrawdownPoint[] = [];
  let spent = 0;
  for (let day = payDate; day <= end; day = addDays(day, 1)) {
    if (day > lastPlottedDay) {
      points.push({ date: day, spent: null, remaining: null, milestones: [] });
      continue;
    }

    spent = roundCents(spent + (outflowByDay.get(dayKey(day)) ?? 0));
    const milestones: DrawdownMilestone[] = [];

    while (pendingPercents.length > 0 && spent >= (pendingPercents[0] / 100) * totalIncome) {
      milestones.push({ kind: 'spent', percentOfIncome: pendingPercents.shift()! });
    }
    if (totalIncome > 0 && dayKey(day) === halfwayKey) {
      milestones.push({ kind: 'halfway', percentOfIncome: (spent / totalIncome) * 100 });
    }

    points.push({ date: day, spent, remaining: roundCents(totalIncome - spent), milestones });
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
    .filter(s => s.CategoryName === 'Income')
    .flatMap(s => s.Transactions || []);

  const totalIncome = incomeTransactions.reduce((sum, t) => sum + t.Amount, 0);

  const grouped = new Map<string, ITransaction[]>();
  for (const t of incomeTransactions) {
    const name = t.Merchant || t.Description;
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
  const expenseCategories = categorySummaries.filter(s => s.CategoryName !== 'Income');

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
