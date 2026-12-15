import { DashboardRepository } from '../src/repositories/dashboardRepository';
import { ReportAnalysis as ReportAnalysisEntity } from '../src/entities/ReportAnalysis';
import { Transaction as TransactionEntity } from '../src/entities/Transaction';
import { LessThan } from 'typeorm';
import {
  IReportAnalysis,
  TransactionType,
} from '@transaction-report/shared';

describe('DashboardRepository', () => {
  let repository: DashboardRepository;
  let mockDataSource: any;
  let mockReportAnalysisRepo: any;
  let mockTransactionRepo: any;
  let mockQueryBuilder: any;

  const USER_ID = 42;

  beforeEach(() => {
    mockQueryBuilder = {
      leftJoinAndSelect: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getOne: jest.fn(),
    };

    mockReportAnalysisRepo = {
      findOne: jest.fn(),
      find: jest.fn(),
      save: jest.fn(),
      createQueryBuilder: jest.fn(() => mockQueryBuilder),
    };

    mockTransactionRepo = {
      save: jest.fn(),
      delete: jest.fn(),
      update: jest.fn(),
      find: jest.fn().mockResolvedValue([]),
    };

    mockDataSource = {
      getRepository: jest.fn(entity => {
        if (entity === ReportAnalysisEntity) return mockReportAnalysisRepo;
        if (entity === TransactionEntity) return mockTransactionRepo;
      }),
      query: jest.fn().mockResolvedValue([]),
    };

    repository = new DashboardRepository(mockDataSource);
  });

  describe('getReportForMonth / getReportIdForMonth', () => {
    it('should query by month boundaries scoped to the user and convert the result', async () => {
      mockQueryBuilder.getOne.mockResolvedValue({
        id: 7,
        report_date: new Date('2024-03-31'),
        total_income: 100,
        total_expenses: 50,
        total_savings: 50,
        transactions: [],
      });

      const result = await repository.getReportForMonth(USER_ID, 3, 2024);

      expect(result?.TotalIncome).toBe(100);
      expect(mockQueryBuilder.where).toHaveBeenCalledWith('r.user_id = :userId', {
        userId: USER_ID,
      });
    });

    it('should read balances as numbers and keep missing ones null', async () => {
      const transaction = { id: 1, date: '2024-03-01', amount: '50.00', category: 'Groceries', type: 'Expense' };
      mockQueryBuilder.getOne.mockResolvedValue({
        id: 1,
        report_date: new Date('2024-03-31'),
        opening_balance: '0.00',
        closing_balance: null,
        transactions: [
          { ...transaction, balance_change: '-50.00', balance_after: '-50.00' },
          { ...transaction, id: 2, balance_change: null, balance_after: null },
        ],
      });

      const result = await repository.getReportForMonth(USER_ID, 3, 2024);

      expect(result).toMatchObject({ OpeningBalance: 0, ClosingBalance: null });
      expect(result?.CategorySummaries[0].Transactions).toMatchObject([
        { BalanceChange: -50, BalanceAfter: -50 },
        { BalanceChange: null, BalanceAfter: null },
      ]);
    });

    it('should return null from getReportForMonth when nothing matches', async () => {
      mockQueryBuilder.getOne.mockResolvedValue(null);

      const result = await repository.getReportForMonth(USER_ID, 3, 2024);

      expect(result).toBeNull();
    });

    it('should return the report id from getReportIdForMonth', async () => {
      mockQueryBuilder.getOne.mockResolvedValue({
        id: 7,
        report_date: new Date('2024-03-31'),
        total_income: 0,
        total_expenses: 0,
        total_savings: 0,
        transactions: [],
      });

      const id = await repository.getReportIdForMonth(USER_ID, 3, 2024);

      expect(id).toBe(7);
    });

    it('should return null id when no report exists for the month', async () => {
      mockQueryBuilder.getOne.mockResolvedValue(null);

      const id = await repository.getReportIdForMonth(USER_ID, 3, 2024);

      expect(id).toBeNull();
    });
  });

  describe('getPreviousClosingBalance', () => {
    it('should look up the month before, across the year end', async () => {
      mockDataSource.query.mockResolvedValue([{ closing_balance: '311.78' }]);

      const balance = await repository.getPreviousClosingBalance(USER_ID, 1, 2026);

      expect(balance).toBe(311.78);
      expect(mockDataSource.query.mock.calls[0][1]).toEqual([USER_ID, '2025-12-01', '2026-01-01']);
    });

    it('should be null when that month has no report or no balance', async () => {
      mockDataSource.query.mockResolvedValueOnce([]);
      mockDataSource.query.mockResolvedValueOnce([{ closing_balance: null }]);

      expect(await repository.getPreviousClosingBalance(USER_ID, 3, 2026)).toBeNull();
      expect(await repository.getPreviousClosingBalance(USER_ID, 3, 2026)).toBeNull();
    });
  });

  describe('getLastNMonthsReports', () => {
    it('should return reports in chronological (ascending) order', async () => {
      // repository fetches DESC then reverses to ascending
      mockReportAnalysisRepo.find.mockResolvedValue([
        { id: 3, report_date: new Date('2024-03-31'), total_income: 3, total_expenses: 0, total_savings: 0, transactions: [] },
        { id: 2, report_date: new Date('2024-02-29'), total_income: 2, total_expenses: 0, total_savings: 0, transactions: [] },
        { id: 1, report_date: new Date('2024-01-31'), total_income: 1, total_expenses: 0, total_savings: 0, transactions: [] },
      ]);

      const result = await repository.getLastNMonthsReports(USER_ID, 3);

      expect(result.map(r => r.TotalIncome)).toEqual([1, 2, 3]);
      expect(mockReportAnalysisRepo.find).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { user_id: USER_ID },
          order: { report_date: 'DESC' },
          take: 3,
        })
      );
    });
  });

  describe('getReportsBefore', () => {
    it('should fetch up to the limit of reports dated before the month, oldest first', async () => {
      mockReportAnalysisRepo.find.mockResolvedValue([
        { id: 2, report_date: new Date('2024-02-29'), total_income: 2, total_expenses: 0, total_savings: 0, transactions: [] },
        { id: 1, report_date: new Date('2024-01-31'), total_income: 1, total_expenses: 0, total_savings: 0, transactions: [] },
      ]);

      const result = await repository.getReportsBefore(USER_ID, 3, 2024, 6);

      expect(result.map(r => r.TotalIncome)).toEqual([1, 2]);
      expect(mockReportAnalysisRepo.find).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { user_id: USER_ID, report_date: LessThan('2024-03-01') },
          order: { report_date: 'DESC' },
          take: 6,
        })
      );
    });
  });

  describe('saveDashboardDetails', () => {
    const reportAnalysis: IReportAnalysis = {
      Date: new Date('2024-01-15'),
      TotalIncome: 5000,
      TotalExpenses: 3000,
      TotalSavings: 2000,
      CategorySummaries: [
        {
          CategoryName: 'Food',
          TotalAmount: 100,
          Transactions: [
            {
              Date: new Date('2024-01-15'),
              Description: 'Test',
              Amount: 100,
              Category: 'Food',
              Merchant: 'Test Merchant',
              Type: TransactionType.Expense,
            },
          ],
        },
      ],
    };

    it('should create a new report and persist transactions scoped to the user', async () => {
      mockQueryBuilder.getOne.mockResolvedValue(null); // no existing report for the month
      mockReportAnalysisRepo.save.mockResolvedValue({ id: 1 });
      mockTransactionRepo.save.mockResolvedValue({});

      await repository.saveDashboardDetails(USER_ID, reportAnalysis);

      expect(mockReportAnalysisRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          user_id: USER_ID,
          total_income: 5000,
          total_expenses: 3000,
          total_savings: 2000,
        })
      );
      const savedTx = mockTransactionRepo.save.mock.calls[0][0];
      expect(savedTx).toHaveLength(1);
      expect(savedTx[0]).toEqual(
        expect.objectContaining({
          report_analysis_id: 1,
          user_id: USER_ID,
          amount: 100,
          category: 'Food',
        })
      );
    });

    it('should overwrite transactions when a report already exists for the month', async () => {
      mockQueryBuilder.getOne.mockResolvedValue({ id: 55 }); // existing report
      mockReportAnalysisRepo.save.mockResolvedValue({ id: 55 });
      mockTransactionRepo.delete.mockResolvedValue({});
      mockTransactionRepo.save.mockResolvedValue({});

      await repository.saveDashboardDetails(USER_ID, reportAnalysis);

      expect(mockTransactionRepo.delete).toHaveBeenCalledWith({ report_analysis_id: 55 });
      expect(mockReportAnalysisRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ id: 55 })
      );
    });

    it('should persist the balances of the report and its transactions', async () => {
      mockQueryBuilder.getOne.mockResolvedValue(null);
      mockReportAnalysisRepo.save.mockResolvedValue({ id: 1 });
      mockTransactionRepo.save.mockResolvedValue({});
      const [food] = reportAnalysis.CategorySummaries;

      await repository.saveDashboardDetails(USER_ID, {
        ...reportAnalysis,
        OpeningBalance: 0,
        ClosingBalance: -100,
        CategorySummaries: [
          {
            ...food,
            Transactions: [{ ...food.Transactions[0], BalanceChange: -100, BalanceAfter: -100 }],
          },
        ],
      });

      expect(mockReportAnalysisRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ opening_balance: 0, closing_balance: -100 })
      );
      expect(mockTransactionRepo.save.mock.calls[0][0][0]).toEqual(
        expect.objectContaining({ balance_change: -100, balance_after: -100 })
      );
    });

    it('should clear the old balances when the new statement has none', async () => {
      mockQueryBuilder.getOne.mockResolvedValue({ id: 55 });
      mockTransactionRepo.save.mockResolvedValue({});

      await repository.saveDashboardDetails(USER_ID, reportAnalysis);

      expect(mockReportAnalysisRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ id: 55, opening_balance: null, closing_balance: null })
      );
    });
  });

  describe('updateTransactionCategories', () => {
    it('should update each transaction scoped to the user', async () => {
      mockTransactionRepo.update.mockResolvedValue({});

      await repository.updateTransactionCategories(USER_ID, [
        { id: 1, category: 'Groceries' },
        { id: 2, category: 'Transport' },
      ]);

      expect(mockTransactionRepo.update).toHaveBeenCalledTimes(2);
      expect(mockTransactionRepo.update).toHaveBeenCalledWith(
        { id: 1, user_id: USER_ID },
        { category: 'Groceries' }
      );
      expect(mockTransactionRepo.update).toHaveBeenCalledWith(
        { id: 2, user_id: USER_ID },
        { category: 'Transport' }
      );
    });

    it('should also write the type when the caller supplies one', async () => {
      mockTransactionRepo.update.mockResolvedValue({});

      await repository.updateTransactionCategories(USER_ID, [
        { id: 1, category: 'Savings', type: 'Savings' },
      ]);

      expect(mockTransactionRepo.update).toHaveBeenCalledWith(
        { id: 1, user_id: USER_ID },
        { category: 'Savings', type: 'Savings' }
      );
    });

    it('should recompute the stored report totals for the affected reports', async () => {
      mockTransactionRepo.update.mockResolvedValue({});

      await repository.updateTransactionCategories(
        USER_ID,
        [{ id: 1, category: 'Savings', type: 'Savings' }],
        [7]
      );

      const [sql, params] = mockDataSource.query.mock.calls[0];
      expect(sql).toContain('UPDATE reportanalysis');
      expect(params).toEqual([USER_ID, [7]]);
    });

    it('should not touch report totals when no report ids are given', async () => {
      mockTransactionRepo.update.mockResolvedValue({});

      await repository.updateTransactionCategories(USER_ID, [{ id: 1, category: 'Groceries' }]);

      expect(mockDataSource.query).not.toHaveBeenCalled();
    });
  });

  describe('resolvePayDays', () => {
    it("should return the month's saved previous and current pay days", async () => {
      mockDataSource.query.mockResolvedValue([{ previous_pay_day: 24, current_pay_day: 26 }]);

      const payDays = await repository.resolvePayDays(USER_ID, 5, 2026);

      expect(payDays).toEqual({ previousMonth: 24, targetMonth: 26 });
      expect(mockDataSource.query.mock.calls[0][1]).toEqual([USER_ID, '2026-05-01']);
    });

    it('should return null when no pay days were saved for the month', async () => {
      mockDataSource.query.mockResolvedValue([]);

      expect(await repository.resolvePayDays(USER_ID, 5, 2026)).toBeNull();
    });
  });

  describe('savePayDays', () => {
    it("should upsert one row for the report month with both of the cycle's pay days", async () => {
      await repository.savePayDays(USER_ID, 5, 2026, { previousMonth: 24, targetMonth: 26 });

      const [sql, params] = mockDataSource.query.mock.calls[0];
      expect(sql).toContain('previous_pay_day, current_pay_day');
      expect(params).toEqual([USER_ID, '2026-05-01', 24, 26]);
    });
  });

  describe('getTransactionsByIds', () => {
    it('should scope the lookup to the user', async () => {
      mockTransactionRepo.find.mockResolvedValue([
        { id: 1, type: 'Expense', report_analysis_id: 7 },
      ]);

      const rows = await repository.getTransactionsByIds(USER_ID, [1]);

      expect(mockTransactionRepo.find).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ user_id: USER_ID }) })
      );
      expect(rows).toEqual([{ id: 1, type: 'Expense', report_analysis_id: 7 }]);
    });

    it('should not query at all for an empty id list', async () => {
      expect(await repository.getTransactionsByIds(USER_ID, [])).toEqual([]);
      expect(mockTransactionRepo.find).not.toHaveBeenCalled();
    });
  });

});
