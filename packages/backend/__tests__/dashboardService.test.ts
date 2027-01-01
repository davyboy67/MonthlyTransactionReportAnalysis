import { DashboardService } from '../src/services/DashboardService';
import { IDashboardRepository } from '../src/repositories/dashboardRepository';
import {
  IReportAnalysis,
  Bank,
  IStatementExtractionService,
  IDataAnalysisService,
  TransactionType,
  EmptyStatementError,
} from '@transaction-report/shared';
import { IReferenceDataRepository } from '../src/repositories/referenceDataRepository';

describe('DashboardService', () => {
  let service: DashboardService;
  let mockRepository: jest.Mocked<IDashboardRepository>;
  let mockStatementExtractionService: jest.Mocked<IStatementExtractionService>;
  let mockDataAnalysisService: jest.Mocked<IDataAnalysisService>;
  let mockReferenceDataRepository: jest.Mocked<IReferenceDataRepository>;

  const USER_ID = 42;
  const PAY_DAYS = { previousMonth: 26, targetMonth: 26 };
  const EMPTY_STATEMENT = { transactions: [], openingBalance: null };

  beforeEach(() => {
    mockRepository = {
      getReportForMonth: jest.fn(),
      getReportIdForMonth: jest.fn(),
      getPreviousClosingBalance: jest.fn().mockResolvedValue(null),
      getLastNMonthsReports: jest.fn(),
      getReportsBefore: jest.fn(),
      saveDashboardDetails: jest.fn(),
      updateTransactionCategories: jest.fn(),
      getTransactionsByIds: jest.fn().mockResolvedValue([]),
      resolvePayDays: jest.fn(),
      savePayDays: jest.fn(),
    };

    mockStatementExtractionService = {
      parseStatement: jest.fn(),
      getStatementData: jest.fn(),
      extractCsvContents: jest.fn(),
    };

    mockDataAnalysisService = {
      analyseTransactions: jest.fn(),
    };

    mockReferenceDataRepository = {
      getCategories: jest.fn().mockResolvedValue([]),
      getMerchantRules: jest.fn(),
    };

    service = new DashboardService(
      mockRepository,
      mockStatementExtractionService,
      mockDataAnalysisService,
      mockReferenceDataRepository
    );
  });

  describe('getReportForMonth', () => {
    it('should delegate to the repository and wrap the result', async () => {
      const mockReport: IReportAnalysis = {
        Date: new Date('2024-03-31'),
        TotalIncome: 1,
        TotalExpenses: 2,
        TotalSavings: 3,
        CategorySummaries: [],
      };
      mockRepository.getReportForMonth.mockResolvedValue(mockReport);

      const result = await service.getReportForMonth(USER_ID, 3, 2024);

      expect(result.ReportAnalysis).toEqual(mockReport);
      expect(mockRepository.getReportForMonth).toHaveBeenCalledWith(USER_ID, 3, 2024);
    });

    it('should return the balance the previous month closed on', async () => {
      mockRepository.getPreviousClosingBalance.mockResolvedValue(311.78);

      const result = await service.getReportForMonth(USER_ID, 3, 2024);

      expect(result.PreviousClosingBalance).toBe(311.78);
      expect(mockRepository.getPreviousClosingBalance).toHaveBeenCalledWith(USER_ID, 3, 2024);
    });
  });

  describe('getTrendAnalysis', () => {
    it('should return the last N months of reports', async () => {
      const reports: IReportAnalysis[] = [
        { Date: new Date('2024-01-31'), TotalIncome: 1, TotalExpenses: 0, TotalSavings: 0, CategorySummaries: [] },
        { Date: new Date('2024-02-29'), TotalIncome: 2, TotalExpenses: 0, TotalSavings: 0, CategorySummaries: [] },
      ];
      mockRepository.getLastNMonthsReports.mockResolvedValue(reports);

      const result = await service.getTrendAnalysis(USER_ID, 2);

      expect(result.reports).toEqual(reports);
      expect(mockRepository.getLastNMonthsReports).toHaveBeenCalledWith(USER_ID, 2);
    });
  });

  describe('saveDashboardDetails', () => {
    it('should pass the userId and report through to the repository', async () => {
      const mockReport: IReportAnalysis = {
        Date: new Date('2024-01-01'),
        TotalIncome: 5000,
        TotalExpenses: 3000,
        TotalSavings: 2000,
        CategorySummaries: [],
      };
      mockRepository.saveDashboardDetails.mockResolvedValue();

      await service.saveDashboardDetails(USER_ID, mockReport);

      expect(mockRepository.saveDashboardDetails).toHaveBeenCalledWith(USER_ID, mockReport);
    });
  });

  describe('updateTransactionCategories', () => {
    const row = (type: string) => ({ id: 1, type, report_analysis_id: 7 });

    it('should ignore ids that do not belong to the user', async () => {
      mockRepository.getTransactionsByIds.mockResolvedValue([]);

      const updated = await service.updateTransactionCategories(USER_ID, [
        { id: 99, category: 'Groceries' },
      ]);

      expect(updated).toBe(0);
      expect(mockRepository.updateTransactionCategories).not.toHaveBeenCalled();
    });

    it('should count only the updates it applied', async () => {
      mockRepository.getTransactionsByIds.mockResolvedValue([row(TransactionType.Expense)]);

      const updated = await service.updateTransactionCategories(USER_ID, [
        { id: 1, category: 'Groceries' },
        { id: 99, category: 'Groceries' },
      ]);

      expect(updated).toBe(1);
    });

    // The tiles sum by type while the breakdown groups by category, so both have to move.
    it('should move the type into Savings and pass the affected report for recompute', async () => {
      mockRepository.getTransactionsByIds.mockResolvedValue([row(TransactionType.Expense)]);

      await service.updateTransactionCategories(USER_ID, [{ id: 1, category: 'Savings' }]);

      expect(mockRepository.updateTransactionCategories).toHaveBeenCalledWith(
        USER_ID,
        [{ id: 1, category: 'Savings', type: TransactionType.Savings }],
        [7]
      );
    });

    it('should move the type back out of Savings', async () => {
      mockRepository.getTransactionsByIds.mockResolvedValue([row(TransactionType.Savings)]);

      await service.updateTransactionCategories(USER_ID, [{ id: 1, category: 'Groceries' }]);

      expect(mockRepository.updateTransactionCategories).toHaveBeenCalledWith(
        USER_ID,
        [{ id: 1, category: 'Groceries', type: TransactionType.Expense }],
        [7]
      );
    });

    it('should move a transaction corrected to Income out of the expense total', async () => {
      mockRepository.getTransactionsByIds.mockResolvedValue([row(TransactionType.Expense)]);

      await service.updateTransactionCategories(USER_ID, [{ id: 1, category: 'Income' }]);

      expect(mockRepository.updateTransactionCategories).toHaveBeenCalledWith(
        USER_ID,
        [{ id: 1, category: 'Income', type: TransactionType.Income }],
        [7]
      );
    });

    it('should move a misclassified income transaction into Expense', async () => {
      mockRepository.getTransactionsByIds.mockResolvedValue([row(TransactionType.Income)]);

      await service.updateTransactionCategories(USER_ID, [{ id: 1, category: 'Groceries' }]);

      expect(mockRepository.updateTransactionCategories).toHaveBeenCalledWith(
        USER_ID,
        [{ id: 1, category: 'Groceries', type: TransactionType.Expense }],
        [7]
      );
    });
  });

  describe('processStatementFile', () => {
    it('should run the extract -> compile -> analyse -> save pipeline and return the report', async () => {
      const csvData = [
        ['Date', 'Description', 'Amount'],
        ['2024-01-15', 'Groceries', '50'],
      ];
      const mockTransactions = [
        {
          Date: new Date('2024-01-15'),
          Description: 'Groceries',
          Amount: 50,
          Category: 'Food',
          Merchant: 'Supermarket',
          Type: TransactionType.Expense,
        },
      ];
      const mockAnalysed: IReportAnalysis = {
        Date: new Date('2024-01-01'),
        TotalIncome: 0,
        TotalExpenses: 50,
        TotalSavings: 0,
        CategorySummaries: [
          {
            CategoryName: 'Food',
            Merchants: ['Supermarket'],
            TotalAmount: 50,
            Transactions: mockTransactions,
          },
        ],
      };

      mockStatementExtractionService.getStatementData.mockResolvedValue(csvData);
      mockStatementExtractionService.parseStatement.mockResolvedValue({
        transactions: mockTransactions,
        openingBalance: 100,
      });
      mockDataAnalysisService.analyseTransactions.mockResolvedValue(mockAnalysed);
      mockRepository.saveDashboardDetails.mockResolvedValue();

      const result = await service.processStatementFile(USER_ID, 1, 2024, Buffer.from('csv content'), PAY_DAYS, Bank.FNB);

      expect(result.TotalExpenses).toBe(50);
      expect(result.CategorySummaries[0].Transactions[0].Merchant).toBe('Supermarket');
      expect(mockStatementExtractionService.getStatementData).toHaveBeenCalledWith(
        expect.objectContaining({ fileBuffer: expect.any(Buffer) })
      );
      expect(mockStatementExtractionService.parseStatement).toHaveBeenCalledWith(
        csvData,
        Bank.FNB
      );
      expect(mockDataAnalysisService.analyseTransactions).toHaveBeenCalledWith(
        1,
        2024,
        mockTransactions,
        PAY_DAYS,
        100
      );
      expect(mockRepository.savePayDays).toHaveBeenCalledWith(USER_ID, 1, 2024, PAY_DAYS);
      // the processed report is persisted, scoped to the user
      expect(mockRepository.saveDashboardDetails).toHaveBeenCalledWith(
        USER_ID,
        expect.objectContaining({ TotalExpenses: 50 })
      );
    });

    it('should save and return the balances the analysis worked out', async () => {
      const transaction = {
        Date: new Date('2024-01-15'),
        Description: 'Groceries',
        Amount: 50,
        Category: 'Groceries',
        Type: TransactionType.Expense,
        BalanceChange: -50,
        BalanceAfter: 950,
      };
      const analysed: IReportAnalysis = {
        Date: new Date('2024-01-31'),
        TotalIncome: 0,
        TotalExpenses: 50,
        TotalSavings: 0,
        OpeningBalance: 1000,
        ClosingBalance: 950,
        CategorySummaries: [
          { CategoryName: 'Groceries', TotalAmount: 50, Transactions: [transaction] },
        ],
      };
      mockStatementExtractionService.getStatementData.mockResolvedValue([]);
      mockStatementExtractionService.parseStatement.mockResolvedValue({
        transactions: [transaction],
        openingBalance: 1000,
      });
      mockDataAnalysisService.analyseTransactions.mockResolvedValue(analysed);

      const result = await service.processStatementFile(USER_ID, 1, 2024, Buffer.from('x'), PAY_DAYS, Bank.FNB);

      expect(result).toMatchObject({ OpeningBalance: 1000, ClosingBalance: 950 });
      expect(result.CategorySummaries[0].Transactions[0]).toMatchObject({
        BalanceChange: -50,
        BalanceAfter: 950,
      });
      expect(mockRepository.saveDashboardDetails).toHaveBeenCalledWith(USER_ID, result);
    });

    it('should default a missing merchant to an empty string when mapping transactions', async () => {
      const csvData = [['Date', 'Description', 'Amount']];
      const mockTransactions = [
        {
          Date: new Date('2024-01-15'),
          Description: 'Mystery',
          Amount: 20,
          Category: 'Misc',
          Merchant: undefined,
          Type: TransactionType.Expense,
        },
      ];
      const mockAnalysed: IReportAnalysis = {
        Date: new Date('2024-01-01'),
        TotalIncome: 0,
        TotalExpenses: 20,
        TotalSavings: 0,
        CategorySummaries: [
          { CategoryName: 'Misc', TotalAmount: 20, Transactions: mockTransactions },
        ],
      };

      mockStatementExtractionService.getStatementData.mockResolvedValue(csvData);
      mockStatementExtractionService.parseStatement.mockResolvedValue({
        transactions: mockTransactions,
        openingBalance: 100,
      });
      mockDataAnalysisService.analyseTransactions.mockResolvedValue(mockAnalysed);
      mockRepository.saveDashboardDetails.mockResolvedValue();

      const result = await service.processStatementFile(USER_ID, 1, 2024, Buffer.from('x'), PAY_DAYS, Bank.FNB);

      expect(result.CategorySummaries[0].Transactions[0].Merchant).toBe('');
    });

    it('should compile the transaction list with the bank the upload named', async () => {
      mockStatementExtractionService.getStatementData.mockResolvedValue([['HIST', '20240115']]);
      mockStatementExtractionService.parseStatement.mockResolvedValue(EMPTY_STATEMENT);

      await expect(
        service.processStatementFile(
          USER_ID,
          1,
          2024,
          Buffer.from('x'),
          PAY_DAYS,
          Bank.StandardBank
        )
      ).rejects.toThrow(EmptyStatementError);

      expect(mockStatementExtractionService.parseStatement).toHaveBeenCalledWith(
        [['HIST', '20240115']],
        Bank.StandardBank
      );
    });

    it('should propagate errors from the extraction service', async () => {
      mockStatementExtractionService.getStatementData.mockRejectedValue(new Error('Parse failed'));

      await expect(
        service.processStatementFile(USER_ID, 1, 2024, Buffer.from('bad'), PAY_DAYS, Bank.FNB)
      ).rejects.toThrow('Parse failed');
    });

    it('should reject a file that yields no transactions instead of overwriting the month', async () => {
      mockStatementExtractionService.getStatementData.mockResolvedValue([['Date', 'Amount']]);
      mockStatementExtractionService.parseStatement.mockResolvedValue(EMPTY_STATEMENT);

      await expect(
        service.processStatementFile(USER_ID, 1, 2024, Buffer.from('headers only'), PAY_DAYS, Bank.FNB)
      ).rejects.toThrow(EmptyStatementError);

      expect(mockDataAnalysisService.analyseTransactions).not.toHaveBeenCalled();
      expect(mockRepository.saveDashboardDetails).not.toHaveBeenCalled();
    });

    it('should name the selected bank when a file yields no transactions', async () => {
      mockStatementExtractionService.getStatementData.mockResolvedValue([['Date', 'Amount']]);
      mockStatementExtractionService.parseStatement.mockResolvedValue(EMPTY_STATEMENT);

      await expect(
        service.processStatementFile(USER_ID, 1, 2024, Buffer.from('x'), PAY_DAYS, Bank.StandardBank)
      ).rejects.toThrow('using the Standard Bank format');
    });

    it('should not remember pay days when the upload is rejected', async () => {
      mockStatementExtractionService.getStatementData.mockResolvedValue([['Date', 'Amount']]);
      mockStatementExtractionService.parseStatement.mockResolvedValue(EMPTY_STATEMENT);

      await expect(
        service.processStatementFile(USER_ID, 1, 2024, Buffer.from('x'), PAY_DAYS, Bank.FNB)
      ).rejects.toThrow();

      expect(mockRepository.savePayDays).not.toHaveBeenCalled();
    });
  });

});
