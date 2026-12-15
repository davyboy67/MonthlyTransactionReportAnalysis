import { IReportAnalysis, ICategorySummary } from '../models/IReportAnalysis';
import { ITransaction, TransactionType } from '../models/ITransaction';
import { ITransactionInfoHandler } from '../utils/ITransactionInfoHandler';
import { CyclePayDays, IDataAnalysisService } from './IDataAnalysisService';
import { NoTransactionsInPeriodError } from '../requestResponseModels/errorModels';
import { apiClient } from './apiClient';
import { payDateInMonth } from '../utils/dateUtils';
import { roundCents } from '../insights/transactionAnalysis';

function sumAmounts(transactions: ITransaction[]): number {
  return roundCents(transactions.reduce((sum, t) => sum + t.Amount, 0));
}

export class DataAnalysisService implements IDataAnalysisService {
  private readonly _transactionInfoHandler: ITransactionInfoHandler;
  private readonly _autoSave: boolean;

  constructor(transactionInfoHandler: ITransactionInfoHandler, autoSave: boolean = true) {
    this._transactionInfoHandler = transactionInfoHandler;
    this._autoSave = autoSave;
  }

  private enhanceTransactionInfo(transactions: ITransaction[]): ITransaction[] {
    transactions.forEach(transaction => {
      const merchant = this._transactionInfoHandler.resolveMerchant(transaction.Description);
      if (merchant) {
        transaction.Merchant = merchant;
      }

      transaction.Type = transaction.Amount >= 0 ? TransactionType.Income : TransactionType.Expense;
      const category = this._transactionInfoHandler.resolveCategory(transaction);
      if (!category) {
        throw new Error(`Could not resolve category for transaction: ${transaction.Description}`);
      }
      transaction.Category = category;
      if (category === 'Savings') {
        transaction.Type = TransactionType.Savings;
      }

      transaction.BalanceChange = transaction.Amount;
      transaction.Amount = Math.abs(transaction.Amount);
    });

    return transactions;
  }

  private createReportAnalysis(
    transactions: ITransaction[],
    targetMonth: number,
    targetYear: number
  ): IReportAnalysis {
    const reportAnalysis = {} as IReportAnalysis;
    reportAnalysis.CategorySummaries = [] as ICategorySummary[];

    reportAnalysis.Date = new Date(Date.UTC(targetYear, targetMonth, 0));

    const totalOf = (type: TransactionType) => sumAmounts(transactions.filter(t => t.Type === type));

    reportAnalysis.TotalExpenses = totalOf(TransactionType.Expense);
    reportAnalysis.TotalIncome = totalOf(TransactionType.Income);
    reportAnalysis.TotalSavings = totalOf(TransactionType.Savings);

    const ReportCategoryList = [...new Set(transactions.map(t => t.Category))];

    // Income is summarised alongside the spending categories so its transactions are
    // persisted and can be broken down in the report. Consumers that only care about
    // spending filter it out by name.
    for (const category of ReportCategoryList) {
      const categoryTransactions = transactions.filter(t => t.Category === category);
      const categoryMerchants = categoryTransactions
        .map(t => t.Merchant)
        .filter(m => m !== undefined && m !== '') as string[];
      const summaryItem = {} as ICategorySummary;

      summaryItem.CategoryName = category;
      if (categoryMerchants.length > 0) {
        summaryItem.Merchants = categoryMerchants;
      }
      summaryItem.TotalAmount = sumAmounts(categoryTransactions);
      summaryItem.Transactions = categoryTransactions;
      reportAnalysis.CategorySummaries.push(summaryItem);
    }

    return reportAnalysis;
  }

  private cycleBalances(
    statementOpeningBalance: number | null,
    statementTransactions: ITransaction[],
    cycleTransactions: ITransaction[],
    cycleStart: Date
  ): Pick<IReportAnalysis, 'OpeningBalance' | 'ClosingBalance'> {
    const statementCoversCycleStart = statementTransactions.some(
      t => new Date(t.Date) <= cycleStart
    );
    if (statementOpeningBalance === null || !statementCoversCycleStart) {
      return { OpeningBalance: null, ClosingBalance: null };
    }

    const beforeCycle = statementTransactions.filter(t => new Date(t.Date) < cycleStart);
    const openingBalance = roundCents(statementOpeningBalance + sumAmounts(beforeCycle));
    return {
      OpeningBalance: openingBalance,
      ClosingBalance: roundCents(openingBalance + sumAmounts(cycleTransactions)),
    };
  }

  async analyseTransactions(
    targetMonth: number,
    targetYear: number,
    transactions: ITransaction[],
    payDays: CyclePayDays,
    statementOpeningBalance: number | null = null
  ): Promise<IReportAnalysis> {
    if (transactions.length === 0) {
      return this.createReportAnalysis([], targetMonth, targetYear);
    }

    const startDate = payDateInMonth(targetYear, targetMonth - 2, payDays.previousMonth);
    const nextPayDate = payDateInMonth(targetYear, targetMonth - 1, payDays.targetMonth);
    const endDate = new Date(nextPayDate.getTime() - 1);

    const transactionsInRange = transactions.filter(t => {
      const d = new Date(t.Date);
      return d >= startDate && d <= endDate;
    });

    if (transactionsInRange.length === 0) {
      const dates = transactions
        .map(t => new Date(t.Date))
        .sort((a, b) => a.getTime() - b.getTime());
      throw new NoTransactionsInPeriodError(startDate, endDate, dates[0], dates[dates.length - 1]);
    }

    const balances = this.cycleBalances(
      statementOpeningBalance,
      transactions,
      transactionsInRange,
      startDate
    );
    const enhancedTransactions = this.enhanceTransactionInfo(transactionsInRange);
    const reportAnalysis = {
      ...this.createReportAnalysis(enhancedTransactions, targetMonth, targetYear),
      ...balances,
    };

    if (this._autoSave) {
      await apiClient.saveReportAnalysis(reportAnalysis);
    }

    return reportAnalysis;
  }
}
