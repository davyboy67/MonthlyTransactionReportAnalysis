import { IDashboardRepository } from '../repositories/dashboardRepository';
import { IReferenceDataRepository } from '../repositories/referenceDataRepository';
import { DashboardDetailsResponse } from '../models/types';
import { IReportAnalysis } from '@transaction-report/shared';
import {
  StatementDataObject,
  IStatementExtractionService,
  IDataAnalysisService,
  CyclePayDays,
  EmptyStatementError,
  TransactionType,
  CategoryDefinition,
  Bank,
} from '@transaction-report/shared';

// Type is derived from category, never carried over: the KPI tiles sum by type while the
// breakdown groups by category, so leaving the old type behind makes the two disagree.
function resolveTypeForCategory(newCategory: string): string {
  if (newCategory === 'Income') {
    return TransactionType.Income;
  }
  if (newCategory === 'Savings') {
    return TransactionType.Savings;
  }
  return TransactionType.Expense;
}

export interface IDashboardService {
  getReportForMonth(userId: number, month: number, year: number): Promise<DashboardDetailsResponse>;
  getTrendAnalysis(userId: number, months: number): Promise<{ reports: IReportAnalysis[] }>;
  saveDashboardDetails(userId: number, reportAnalysis: IReportAnalysis): Promise<void>;
  processStatementFile(
    userId: number,
    month: number,
    year: number,
    fileBuffer: Buffer,
    payDays: CyclePayDays,
    bank: Bank
  ): Promise<IReportAnalysis>;
  updateTransactionCategories(
    userId: number,
    updates: Array<{ id: number; category: string }>
  ): Promise<number>;
  getPayDays(userId: number, month: number, year: number): Promise<CyclePayDays | null>;
  getCategories(): Promise<CategoryDefinition[]>;
}

export class DashboardService implements IDashboardService {
  private dashboardRepository: IDashboardRepository;
  private statementExtractionService: IStatementExtractionService;
  private dataAnalysisService: IDataAnalysisService;
  private referenceDataRepository: IReferenceDataRepository;

  constructor(
    dashboardRepository: IDashboardRepository,
    statementExtractionService: IStatementExtractionService,
    dataAnalysisService: IDataAnalysisService,
    referenceDataRepository: IReferenceDataRepository
  ) {
    this.dashboardRepository = dashboardRepository;
    this.statementExtractionService = statementExtractionService;
    this.dataAnalysisService = dataAnalysisService;
    this.referenceDataRepository = referenceDataRepository;
  }

  async getCategories(): Promise<CategoryDefinition[]> {
    return this.referenceDataRepository.getCategories();
  }

  async getReportForMonth(
    userId: number,
    month: number,
    year: number
  ): Promise<DashboardDetailsResponse> {
    const [reportAnalysis, previousClosingBalance] = await Promise.all([
      this.dashboardRepository.getReportForMonth(userId, month, year),
      this.dashboardRepository.getPreviousClosingBalance(userId, month, year),
    ]);
    return { ReportAnalysis: reportAnalysis, PreviousClosingBalance: previousClosingBalance };
  }

  async getTrendAnalysis(userId: number, months: number): Promise<{ reports: IReportAnalysis[] }> {
    const reports = await this.dashboardRepository.getLastNMonthsReports(userId, months);
    return { reports };
  }

  async saveDashboardDetails(userId: number, reportAnalysis: IReportAnalysis): Promise<void> {
    await this.dashboardRepository.saveDashboardDetails(userId, reportAnalysis);
  }

  async updateTransactionCategories(
    userId: number,
    updates: Array<{ id: number; category: string }>
  ): Promise<number> {
    const rows = await this.dashboardRepository.getTransactionsByIds(
      userId,
      updates.map(u => u.id)
    );
    const rowsById = new Map(rows.map(r => [r.id, r]));

    const applied: Array<{ id: number; category: string; type?: string }> = [];
    const reportIds = new Set<number>();

    for (const update of updates) {
      const row = rowsById.get(update.id);
      if (!row) {
        continue;
      }

      applied.push({
        id: update.id,
        category: update.category,
        type: resolveTypeForCategory(update.category),
      });
      reportIds.add(row.report_analysis_id);
    }

    if (applied.length === 0) {
      return 0;
    }

    await this.dashboardRepository.updateTransactionCategories(userId, applied, [...reportIds]);
    return applied.length;
  }

  async getPayDays(userId: number, month: number, year: number): Promise<CyclePayDays | null> {
    return this.dashboardRepository.resolvePayDays(userId, month, year);
  }

  async processStatementFile(
    userId: number,
    month: number,
    year: number,
    fileBuffer: Buffer,
    payDays: CyclePayDays,
    bank: Bank
  ): Promise<IReportAnalysis> {
    const statementObject: StatementDataObject = {
      filePath: '',
      fileBuffer: fileBuffer,
    };
    const csvData = await this.statementExtractionService.getStatementData(statementObject);
    console.log('csv content extracted');

    const { transactions, openingBalance } =
      await this.statementExtractionService.parseStatement(csvData, bank);
    console.log('transactions compiled');

    if (transactions.length === 0) {
      throw new EmptyStatementError(bank);
    }

    const analysedReportAnalysis = await this.dataAnalysisService.analyseTransactions(
      month,
      year,
      transactions,
      payDays,
      openingBalance
    );
    console.log(`report analysis object compiled for ${year}-${month}`);

    await this.dashboardRepository.savePayDays(userId, month, year, payDays);

    const reportAnalysis: IReportAnalysis = {
      Date: analysedReportAnalysis.Date,
      TotalIncome: analysedReportAnalysis.TotalIncome,
      TotalExpenses: analysedReportAnalysis.TotalExpenses,
      TotalSavings: analysedReportAnalysis.TotalSavings,
      OpeningBalance: analysedReportAnalysis.OpeningBalance,
      ClosingBalance: analysedReportAnalysis.ClosingBalance,
      CategorySummaries: analysedReportAnalysis.CategorySummaries.map(summary => ({
        CategoryName: summary.CategoryName,
        Merchants: summary.Merchants,
        TotalAmount: summary.TotalAmount,
        Transactions: summary.Transactions.map(t => ({
          Date: t.Date,
          Description: t.Description,
          Amount: t.Amount,
          Category: t.Category,
          Merchant: t.Merchant || '',
          Type: t.Type,
          BalanceChange: t.BalanceChange,
          BalanceAfter: t.BalanceAfter,
        })),
      })),
    };

    await this.dashboardRepository.saveDashboardDetails(userId, reportAnalysis);
    console.log('report analysis persisted to db');

    return reportAnalysis;
  }
}
