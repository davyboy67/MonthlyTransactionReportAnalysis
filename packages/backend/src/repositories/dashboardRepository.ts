import { Repository, DataSource, In, LessThan } from 'typeorm';
import { ReportAnalysis as ReportAnalysisEntity } from '../entities/ReportAnalysis';
import { Transaction as TransactionEntity } from '../entities/Transaction';
import {
  IReportAnalysis,
  ICategorySummary,
  ITransaction,
  TransactionType,
  ReportNotSavedError,
  CyclePayDays,
} from '@transaction-report/shared';

export interface TransactionRow {
  id: number;
  type: string;
  report_analysis_id: number;
}

function toUtcDateString(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function toLocalDateString(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function toNullableNumber(value: number | string | null): number | null {
  return value === null ? null : Number(value);
}

function monthKey(year: number, month: number): string {
  const date = new Date(Date.UTC(year, month - 1, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-01`;
}

export interface IDashboardRepository {
  getReportForMonth(userId: number, month: number, year: number): Promise<IReportAnalysis | null>;
  getReportIdForMonth(userId: number, month: number, year: number): Promise<number | null>;
  getPreviousClosingBalance(userId: number, month: number, year: number): Promise<number | null>;
  getLastNMonthsReports(userId: number, n: number): Promise<IReportAnalysis[]>;
  getReportsBefore(
    userId: number,
    month: number,
    year: number,
    limit: number
  ): Promise<IReportAnalysis[]>;
  saveDashboardDetails(userId: number, reportAnalysis: IReportAnalysis): Promise<void>;
  updateTransactionCategories(
    userId: number,
    updates: Array<{ id: number; category: string; type?: string }>,
    reportIds?: number[]
  ): Promise<void>;
  getTransactionsByIds(userId: number, ids: number[]): Promise<TransactionRow[]>;
  resolvePayDays(userId: number, month: number, year: number): Promise<CyclePayDays | null>;
  savePayDays(
    userId: number,
    month: number,
    year: number,
    payDays: CyclePayDays
  ): Promise<void>;
}

export class DashboardRepository implements IDashboardRepository {
  private dataSource: DataSource;
  private reportAnalysisRepository: Repository<ReportAnalysisEntity>;
  private transactionRepository: Repository<TransactionEntity>;

  constructor(dataSource: DataSource) {
    this.dataSource = dataSource;
    this.reportAnalysisRepository = dataSource.getRepository(ReportAnalysisEntity);
    this.transactionRepository = dataSource.getRepository(TransactionEntity);
  }

  async resolvePayDays(
    userId: number,
    month: number,
    year: number
  ): Promise<CyclePayDays | null> {
    const rows: Array<{ previous_pay_day: number; current_pay_day: number }> =
      await this.dataSource.query(
        `SELECT previous_pay_day, current_pay_day
           FROM user_pay_day
          WHERE user_id = $1 AND pay_month = $2`,
        [userId, monthKey(year, month)]
      );

    if (!rows[0]) return null;

    return {
      previousMonth: Number(rows[0].previous_pay_day),
      targetMonth: Number(rows[0].current_pay_day),
    };
  }

  async savePayDays(
    userId: number,
    month: number,
    year: number,
    payDays: CyclePayDays
  ): Promise<void> {
    await this.dataSource.query(
      `INSERT INTO user_pay_day (user_id, pay_month, previous_pay_day, current_pay_day)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id, pay_month) DO UPDATE
         SET previous_pay_day = EXCLUDED.previous_pay_day,
             current_pay_day = EXCLUDED.current_pay_day`,
      [userId, monthKey(year, month), payDays.previousMonth, payDays.targetMonth]
    );
  }

  async getReportForMonth(
    userId: number,
    month: number,
    year: number
  ): Promise<IReportAnalysis | null> {
    const entity = await this.findReportEntityForMonth(userId, month, year);
    if (!entity) return null;
    return this.convertReport(entity);
  }

  async getReportIdForMonth(userId: number, month: number, year: number): Promise<number | null> {
    const entity = await this.findReportEntityForMonth(userId, month, year);
    return entity?.id ?? null;
  }

  async getPreviousClosingBalance(
    userId: number,
    month: number,
    year: number
  ): Promise<number | null> {
    const rows: Array<{ closing_balance: string | null }> = await this.dataSource.query(
      `SELECT r.closing_balance
         FROM reportanalysis r
         JOIN user_pay_day previous
           ON previous.user_id = r.user_id AND previous.pay_month = $2
         JOIN user_pay_day current
           ON current.user_id = r.user_id AND current.pay_month = $3
          AND current.previous_pay_day = previous.current_pay_day
        WHERE r.user_id = $1 AND r.report_date >= $2 AND r.report_date < $3`,
      [userId, monthKey(year, month - 1), monthKey(year, month)]
    );
    return rows[0] ? toNullableNumber(rows[0].closing_balance) : null;
  }

  async getLastNMonthsReports(userId: number, n: number): Promise<IReportAnalysis[]> {
    const reports = await this.reportAnalysisRepository.find({
      where: { user_id: userId },
      relations: ['transactions'],
      order: { report_date: 'DESC' },
      take: n,
    });
    return reports.reverse().map(r => this.convertReport(r));
  }

  async getReportsBefore(
    userId: number,
    month: number,
    year: number,
    limit: number
  ): Promise<IReportAnalysis[]> {
    const start = toUtcDateString(new Date(Date.UTC(year, month - 1, 1)));
    const reports = await this.reportAnalysisRepository.find({
      where: { user_id: userId, report_date: LessThan(start as unknown as Date) },
      relations: ['transactions'],
      order: { report_date: 'DESC' },
      take: limit,
    });
    return reports.reverse().map(r => this.convertReport(r));
  }

  private async findReportEntityForMonth(
    userId: number,
    month: number,
    year: number
  ): Promise<ReportAnalysisEntity | null> {
    const start = toUtcDateString(new Date(Date.UTC(year, month - 1, 1)));
    const end = toUtcDateString(new Date(Date.UTC(year, month, 0))); // last day of month

    return this.reportAnalysisRepository
      .createQueryBuilder('r')
      .leftJoinAndSelect('r.transactions', 't')
      .where('r.user_id = :userId', { userId })
      .andWhere('r.report_date >= :start', { start })
      .andWhere('r.report_date <= :end', { end })
      .getOne();
  }

  private compileCategorySummary(transactionList: ITransaction[]): ICategorySummary[] {
    const categorySummaries: ICategorySummary[] = [];
    const uniqueCategories = [...new Set(transactionList.map(t => t.Category).filter(c => c))];

    for (const category of uniqueCategories) {
      const categoryTransactions = transactionList.filter(t => t.Category === category);

      const merchants = [...new Set(categoryTransactions.map(t => t.Merchant).filter(m => m))];
      const totalAmount = categoryTransactions.reduce((sum, t) => sum + t.Amount, 0);

      categorySummaries.push({
        CategoryName: category || '',
        Merchants: merchants as string[],
        TotalAmount: totalAmount,
        Transactions: categoryTransactions,
      });
    }

    return categorySummaries;
  }

  private convertReport(report: ReportAnalysisEntity): IReportAnalysis {
    const transactionList: ITransaction[] = report.transactions.map(t => ({
      id: t.id,
      Date: t.date,
      Description: t.description,
      Amount: Number(t.amount),
      Category: t.category,
      Merchant: t.merchant,
      Type: TransactionType[t.type as keyof typeof TransactionType],
      BalanceChange: toNullableNumber(t.balance_change),
      BalanceAfter: toNullableNumber(t.balance_after),
    }));

    return {
      Date: report.report_date,
      TotalIncome: Number(report.total_income),
      TotalExpenses: Number(report.total_expenses),
      TotalSavings: Number(report.total_savings),
      OpeningBalance: toNullableNumber(report.opening_balance),
      ClosingBalance: toNullableNumber(report.closing_balance),
      CategorySummaries: this.compileCategorySummary(transactionList),
    };
  }

  async saveDashboardDetails(userId: number, reportAnalysis: IReportAnalysis): Promise<void> {
    try {
      const startTime = Date.now();

      if (reportAnalysis == null) {
        throw new ReportNotSavedError(new Date());
      }

      const transactions = reportAnalysis.CategorySummaries.flatMap(cs => cs.Transactions);

      // The report's own date says which month it covers
      const reportDate = new Date(reportAnalysis.Date);
      const month = reportDate.getUTCMonth() + 1;
      const year = reportDate.getUTCFullYear();

      const existing = await this.findReportEntityForMonth(userId, month, year);
      const reportFields = {
        report_date: toUtcDateString(reportDate) as unknown as Date,
        total_income: reportAnalysis.TotalIncome,
        total_expenses: reportAnalysis.TotalExpenses,
        total_savings: reportAnalysis.TotalSavings,
        opening_balance: reportAnalysis.OpeningBalance ?? null,
        closing_balance: reportAnalysis.ClosingBalance ?? null,
      };

      let reportId: number;
      if (existing) {
        reportId = existing.id;
        await this.transactionRepository.delete({ report_analysis_id: reportId });
        await this.reportAnalysisRepository.save({ id: reportId, ...reportFields });
        console.log(`Report updated for ${year}-${month}`);
      } else {
        const report = await this.reportAnalysisRepository.save({ user_id: userId, ...reportFields });
        reportId = report.id;
        console.log(`Report created for ${year}-${month}`);
      }

      const transactionRecords = transactions.map(transaction => {
        const transactionDate = new Date(transaction.Date);
        transactionDate.setHours(0, 0, 0, 0);
        return {
          report_analysis_id: reportId,
          user_id: userId,
          date: toLocalDateString(transactionDate) as unknown as Date,
          description: transaction.Description || '',
          amount: transaction.Amount,
          category: transaction.Category || '',
          merchant: transaction.Merchant || '',
          type: transaction.Type || '',
          balance_change: transaction.BalanceChange ?? null,
          balance_after: transaction.BalanceAfter ?? null,
        };
      });

      if (transactionRecords.length > 0) {
        await this.transactionRepository.save(transactionRecords);
        console.log(`${transactions.length} transactions saved`);
      }

      console.log(`saveDashboardDetails completed in ${Date.now() - startTime}ms`);
    } catch (error) {
      console.error('Error saving dashboard details:', error);
      throw error;
    }
  }

  async updateTransactionCategories(
    userId: number,
    updates: Array<{ id: number; category: string; type?: string }>,
    reportIds?: number[]
  ): Promise<void> {
    await Promise.all(
      updates.map(u =>
        this.transactionRepository.update(
          { id: u.id, user_id: userId },
          u.type ? { category: u.category, type: u.type } : { category: u.category }
        )
      )
    );

    // Stored totals are read by the KPI tiles, trends, PDF and email, so a type change has to reach them.
    if (reportIds && reportIds.length > 0) {
      await this.recalculateReportTotals(userId, reportIds);
    }
  }

  private async recalculateReportTotals(userId: number, reportIds: number[]): Promise<void> {
    await this.dataSource.query(
      `UPDATE reportanalysis r
          SET total_income   = t.income,
              total_expenses = t.expenses,
              total_savings  = t.savings
         FROM (
           SELECT report_analysis_id,
                  COALESCE(SUM(amount) FILTER (WHERE type = 'Income'),  0) AS income,
                  COALESCE(SUM(amount) FILTER (WHERE type = 'Expense'), 0) AS expenses,
                  COALESCE(SUM(amount) FILTER (WHERE type = 'Savings'), 0) AS savings
             FROM transaction
            WHERE report_analysis_id = ANY($2::int[])
            GROUP BY report_analysis_id
         ) t
        WHERE r.id = t.report_analysis_id AND r.user_id = $1`,
      [userId, reportIds]
    );
  }

  async getTransactionsByIds(userId: number, ids: number[]): Promise<TransactionRow[]> {
    if (ids.length === 0) {
      return [];
    }

    const rows = await this.transactionRepository.find({
      where: { user_id: userId, id: In(ids) },
      select: ['id', 'type', 'report_analysis_id'],
    });

    return rows.map(r => ({
      id: r.id,
      type: r.type,
      report_analysis_id: r.report_analysis_id,
    }));
  }
}
