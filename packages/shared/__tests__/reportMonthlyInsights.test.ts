import {
  buildHeadlines,
  buildMonthlyInsights,
  describeBaseline,
  RecurringStatus,
} from '../src/insights/reportMonthlyInsights';
import type { MonthlyInsightsInput } from '../src/insights/reportMonthlyInsights';
import type { DrawdownPoint } from '../src/insights/transactionAnalysis';
import { TransactionType } from '../src/models/ITransaction';
import type { ITransaction } from '../src/models/ITransaction';
import type { IReportAnalysis } from '../src/models/IReportAnalysis';
import type { IBudget } from '../src/models/IBudget';

interface TxSpec {
  category: string;
  amount: number;
  merchant?: string;
  description?: string;
  day?: number;
}

function makeBudget(amounts: Record<string, number>): IBudget {
  return {
    budget_id: 1,
    user_id: 1,
    budget_month: new Date(2026, 6, 1),
    notes: null,
    created_at: new Date(),
    updated_at: null,
    categories: Object.entries(amounts).map(([category_name, amount], i) => ({
      category_id: i + 1,
      budget_id: 1,
      category_name,
      amount,
    })),
  };
}

function typeFor(category: string): TransactionType {
  if (category === 'Income') return TransactionType.Income;
  if (category === 'Savings') return TransactionType.Savings;
  return TransactionType.Expense;
}

function makeReport(monthIndex: number, specs: TxSpec[]): IReportAnalysis {
  const transactions: ITransaction[] = specs.map(s => ({
    Date: new Date(2026, monthIndex, s.day ?? 10),
    Description: s.description ?? s.merchant ?? `${s.category} purchase`,
    Amount: s.amount,
    Category: s.category,
    Merchant: s.merchant ?? '',
    Type: typeFor(s.category),
  }));
  const sum = (type: TransactionType) =>
    transactions.filter(t => t.Type === type).reduce((total, t) => total + t.Amount, 0);
  const categories = [...new Set(transactions.map(t => t.Category))];
  return {
    Date: new Date(Date.UTC(2026, monthIndex + 1, 0)),
    TotalIncome: sum(TransactionType.Income),
    TotalExpenses: sum(TransactionType.Expense),
    TotalSavings: sum(TransactionType.Savings),
    CategorySummaries: categories.map(name => {
      const own = transactions.filter(t => t.Category === name);
      return {
        CategoryName: name,
        TotalAmount: own.reduce((total, t) => total + t.Amount, 0),
        Transactions: own,
      };
    }),
  };
}

function typicalMonth(monthIndex: number, groceries = 3000): IReportAnalysis {
  return makeReport(monthIndex, [
    { category: 'Income', amount: 20000, merchant: 'Employer' },
    { category: 'Groceries', amount: groceries, merchant: 'Woolworths' },
    { category: 'Entertainment', amount: 200, merchant: 'Netflix' },
    { category: 'Savings', amount: 4000 },
  ]);
}

function input(overrides: Partial<MonthlyInsightsInput>): MonthlyInsightsInput {
  return {
    current: typicalMonth(6),
    history: [],
    budget: null,
    currentDrawdown: [],
    historyDrawdowns: [],
    ...overrides,
  };
}

function halfwayPoint(percentOfIncome: number): DrawdownPoint {
  return {
    date: new Date(2026, 6, 15),
    spent: 0,
    remaining: 1000,
    milestones: [{ kind: 'halfway', percentOfIncome }],
  };
}

describe('buildMonthlyInsights — baseline', () => {
  it('has no comparisons when there is no earlier report', () => {
    const insights = buildMonthlyInsights(input({}));

    expect(insights.baselineMonths).toBe(0);
    expect(insights.expenses.comparison).toBeNull();
    expect(insights.categoryIncreases).toEqual([]);
    expect(insights.recurringPayments).toEqual([]);
  });

  it('averages over however many earlier reports exist', () => {
    const insights = buildMonthlyInsights(
      input({ history: [typicalMonth(4, 2000), typicalMonth(5, 4000)] })
    );

    expect(insights.baselineMonths).toBe(2);
    expect(insights.expenses.comparison).toEqual({
      average: 3200,
      change: 0,
      percentChange: 0,
    });
  });

  it('uses at most the 6 most recent earlier reports', () => {
    const oldest = typicalMonth(-1, 100000);
    const recent = [0, 1, 2, 3, 4, 5].map(m => typicalMonth(m));

    const insights = buildMonthlyInsights(input({ history: [oldest, ...recent] }));

    expect(insights.baselineMonths).toBe(6);
    expect(insights.expenses.comparison?.average).toBe(3200);
    expect(insights.monthTotals).toHaveLength(7);
    expect(insights.monthTotals[6].isCurrent).toBe(true);
  });

  it('works out savings rate and unallocated income', () => {
    const insights = buildMonthlyInsights(input({}));

    expect(insights.savingsRate.value).toBe(20);
    expect(insights.unallocated.value).toBe(20000 - 3200 - 4000);
  });
});

describe('buildMonthlyInsights — categories', () => {
  it('leaves income and savings out of the top spending categories', () => {
    const insights = buildMonthlyInsights(input({}));

    expect(insights.topCategories.map(c => c.name)).toEqual(['Groceries', 'Entertainment']);
    expect(insights.topCategories[0].shareOfSpending).toBeCloseTo(93.75);
  });

  it('reports a change only when it passes both the rand and percent thresholds', () => {
    const current = makeReport(6, [
      { category: 'Groceries', amount: 4000 },
      { category: 'Transport', amount: 10400 },
      { category: 'Entertainment', amount: 600 },
    ]);
    const history = [
      makeReport(5, [
        { category: 'Groceries', amount: 3000 },
        { category: 'Transport', amount: 10000 },
        { category: 'Entertainment', amount: 300 },
        { category: 'Clothing', amount: 2000 },
      ]),
    ];

    const insights = buildMonthlyInsights(input({ current, history }));

    expect(insights.categoryIncreases.map(c => c.name)).toEqual(['Groceries']);
    expect(insights.categoryDecreases).toEqual([
      { name: 'Clothing', amount: 0, average: 2000, change: -2000, percentChange: -100, drivers: [] },
    ]);
  });
});

describe('buildMonthlyInsights — budget', () => {
  const budget: IBudget = {
    budget_id: 1,
    user_id: 1,
    budget_month: new Date(2026, 6, 1),
    notes: null,
    created_at: new Date(),
    updated_at: null,
    categories: [
      { category_id: 1, budget_id: 1, category_name: 'groceries ', amount: 2500 },
      { category_id: 2, budget_id: 1, category_name: 'Entertainment', amount: 500 },
      { category_id: 3, budget_id: 1, category_name: 'Clothing', amount: 0 },
    ],
  };

  it('compares each budgeted category with what was spent', () => {
    const insights = buildMonthlyInsights(input({ budget }));

    expect(insights.budget).toEqual({
      lines: [
        { name: 'groceries ', budget: 2500, actual: 3000, overBy: 500 },
        { name: 'Entertainment', budget: 500, actual: 200, overBy: -300 },
      ],
      totalBudget: 3000,
      totalActual: 3200,
      totalOverBy: 200,
    });
  });

  it('is null without a budget', () => {
    expect(buildMonthlyInsights(input({})).budget).toBeNull();
  });
});

describe('buildMonthlyInsights — what drove each increase', () => {
  const history = [
    makeReport(5, [
      { category: 'Shopping', amount: 400, merchant: 'Takealot' },
      { category: 'Groceries', amount: 3000, merchant: 'Checkers' },
    ]),
  ];

  it("lists an increased category's largest payments this month, biggest first", () => {
    const current = makeReport(6, [
      { category: 'Shopping', amount: 300, merchant: 'Mr Price', day: 2 },
      { category: 'Shopping', amount: 7500, merchant: 'Takealot', day: 6 },
      { category: 'Shopping', amount: 150, merchant: 'Clicks', day: 9 },
      { category: 'Shopping', amount: 2000, merchant: 'Hirsch', day: 12 },
      { category: 'Groceries', amount: 3000, merchant: 'Checkers' },
    ]);

    const [shopping] = buildMonthlyInsights(input({ current, history })).categoryIncreases;

    expect(shopping.name).toBe('Shopping');
    expect(shopping.drivers).toEqual([
      { date: new Date(2026, 6, 6), description: 'Takealot', amount: 7500, isNewPayee: false },
      { date: new Date(2026, 6, 12), description: 'Hirsch', amount: 2000, isNewPayee: true },
      { date: new Date(2026, 6, 2), description: 'Mr Price', amount: 300, isNewPayee: true },
    ]);
  });

  it('shows the bank description even when the transaction has a merchant', () => {
    const current = makeReport(6, [{ category: 'Shopping', amount: 7500, merchant: 'Takealot' }]);
    current.CategorySummaries[0].Transactions[0].Description = 'POS PURCHASE TAKEALOT.COM';

    const [shopping] = buildMonthlyInsights(input({ current, history })).categoryIncreases;

    expect(shopping.drivers[0].description).toBe('POS PURCHASE TAKEALOT.COM');
  });

  it('does not call a payee new when only the reference number changed', () => {
    const transfer = (monthIndex: number, amount: number, reference: string) =>
      makeReport(monthIndex, [
        { category: 'Transport', amount, description: `IB PAYMENT TO CAR LOAN ${reference}` },
      ]);

    const [transport] = buildMonthlyInsights(
      input({ current: transfer(6, 4000, '55501234'), history: [transfer(5, 2000, '55509876')] })
    ).categoryIncreases;

    expect(transport.drivers[0].isNewPayee).toBe(false);
  });

  it('lists no payments for categories that went down', () => {
    const current = makeReport(6, [{ category: 'Groceries', amount: 1000, merchant: 'Checkers' }]);

    const insights = buildMonthlyInsights(input({ current, history }));

    expect(insights.categoryDecreases.map(c => c.name)).toEqual(['Groceries']);
    expect(insights.categoryDecreases[0].drivers).toEqual([]);
  });
});

describe('buildMonthlyInsights — recurring payments', () => {
  const month = (monthIndex: number, payees: Record<string, number>) =>
    makeReport(
      monthIndex,
      Object.entries(payees).map(([merchant, amount]) => ({
        category: 'Subscriptions',
        amount,
        merchant,
      }))
    );

  it('labels steady, changed, new and stopped payments', () => {
    const history = [
      month(2, { Gym: 500, Netflix: 200, Spotify: 60 }),
      month(3, { Gym: 500, Netflix: 200, Spotify: 60 }),
      month(4, { Gym: 500, Netflix: 200, Spotify: 60 }),
      month(5, { Gym: 500, Netflix: 200, Spotify: 60, Showmax: 100 }),
    ];
    const current = month(6, { Gym: 500, Netflix: 230, Showmax: 100 });

    const insights = buildMonthlyInsights(input({ current, history }));
    const statusOf = (name: string) =>
      insights.recurringPayments.find(p => p.name === name)?.status;

    expect(statusOf('Gym')).toBe(RecurringStatus.Steady);
    expect(statusOf('Netflix')).toBe(RecurringStatus.AmountChanged);
    expect(statusOf('Showmax')).toBe(RecurringStatus.New);
    expect(statusOf('Spotify')).toBe(RecurringStatus.Stopped);
  });

  it('skips labels that need more history than exists', () => {
    const history = [month(5, { Gym: 500 })];
    const current = month(6, { Gym: 500 });

    expect(buildMonthlyInsights(input({ current, history })).recurringPayments).toEqual([]);
  });

  it('leaves out payees charged more than once a month, such as shops', () => {
    const shopping = (monthIndex: number) =>
      makeReport(monthIndex, [
        { category: 'Groceries', amount: 400, merchant: 'Checkers', day: 3 },
        { category: 'Groceries', amount: 650, merchant: 'Checkers', day: 17 },
        { category: 'Subscriptions', amount: 200, merchant: 'Netflix', day: 5 },
      ]);

    const insights = buildMonthlyInsights(
      input({ current: shopping(6), history: [shopping(3), shopping(4), shopping(5)] })
    );

    expect(insights.recurringPayments.map(p => p.name)).toEqual(['Netflix']);
  });

  it('keeps new, changed and stopped payments ahead of steady ones when the list is cut', () => {
    const steady = Object.fromEntries(
      Array.from({ length: 15 }, (_, i) => [`Steady ${i}`, 1000 + i])
    );
    const history = [
      month(2, { ...steady, Old: 50 }),
      month(3, { ...steady, Old: 50 }),
      month(4, { ...steady, Old: 50 }),
      month(5, { ...steady, Old: 50, Fresh: 30 }),
    ];
    const current = month(6, { ...steady, Fresh: 30 });

    const payments = buildMonthlyInsights(input({ current, history })).recurringPayments;

    expect(payments).toHaveLength(12);
    expect(payments.slice(0, 2).map(p => p.name)).toEqual(['Old', 'Fresh']);
  });

  it('records how much a changed payment moved', () => {
    const history = [2, 3, 4, 5].map(m => month(m, { Netflix: 200 }));
    const current = month(6, { Netflix: 230 });

    const [netflix] = buildMonthlyInsights(input({ current, history })).recurringPayments;

    expect(netflix.status).toBe(RecurringStatus.AmountChanged);
    expect(netflix.percentChange).toBeCloseTo(15);
  });

  it('recognises a debit order with no merchant whose reference changes every month', () => {
    const debitOrder = (monthIndex: number, reference: string) =>
      makeReport(monthIndex, [
        { category: 'Insurance', amount: 385, description: `DEBIT ORDER OLD MUTUAL LIFE ${reference}` },
      ]);

    const payments = buildMonthlyInsights(
      input({
        current: debitOrder(6, '88412399'),
        history: [debitOrder(4, '88412301'), debitOrder(5, '88412350')],
      })
    ).recurringPayments;

    expect(payments).toEqual([
      expect.objectContaining({
        name: 'DEBIT ORDER OLD MUTUAL LIFE 88412399',
        status: RecurringStatus.Steady,
      }),
    ]);
  });
});

describe('buildMonthlyInsights — drawdown', () => {
  it('compares the halfway point with earlier months', () => {
    const insights = buildMonthlyInsights(
      input({
        currentDrawdown: [halfwayPoint(60)],
        historyDrawdowns: [[halfwayPoint(40)], [halfwayPoint(50)], []],
      })
    );

    expect(insights.drawdown?.halfway?.percentOfIncome).toBe(60);
    expect(insights.drawdown?.usualHalfwayPercent).toBe(45);
    expect(insights.drawdown?.remainingAtEnd).toBe(1000);
  });

  it('is null when there are no drawdown points', () => {
    expect(buildMonthlyInsights(input({})).drawdown).toBeNull();
  });
});

describe('describeBaseline', () => {
  const totalsOf = (history: IReportAnalysis[]) =>
    buildMonthlyInsights(input({ history })).monthTotals;

  it('says last month or the last N months when the reports run back without a gap', () => {
    expect(describeBaseline(totalsOf([typicalMonth(5)]))).toBe('last month');
    expect(describeBaseline(totalsOf([typicalMonth(4), typicalMonth(5)]))).toBe(
      'your average of the last 2 months'
    );
  });

  it('talks about reports, not months, when there is a gap', () => {
    expect(describeBaseline(totalsOf([typicalMonth(3)]))).toBe('your April 2026 report');
    expect(describeBaseline(totalsOf([typicalMonth(2), typicalMonth(4)]))).toBe(
      'your average of your last 2 reports'
    );
  });
});

describe('buildHeadlines', () => {
  it('explains a first report has nothing to compare with', () => {
    const headlines = buildHeadlines(buildMonthlyInsights(input({})));

    expect(headlines[0]).toMatch(/first report/);
  });

  it('names the change in spending and the category behind it', () => {
    const insights = buildMonthlyInsights(
      input({ current: typicalMonth(6, 5000), history: [typicalMonth(5, 3000)] })
    );

    const [spending, driver] = buildHeadlines(insights);

    expect(spending).toContain('more than last month');
    expect(driver).toContain('Groceries, up');
  });

  it('gives the same overall budget total as the budget section', () => {
    const insights = buildMonthlyInsights(
      input({ budget: makeBudget({ Groceries: 2500, Entertainment: 1000 }) })
    );

    const budgetHeadline = buildHeadlines(insights).find(h => h.includes('budget'));

    expect(insights.budget?.totalOverBy).toBe(-300);
    expect(budgetHeadline).toMatch(/over budget in 1 category and were R\s?300 under budget overall/);
  });

  it('says exactly on budget rather than R 0 under', () => {
    const insights = buildMonthlyInsights(
      input({ budget: makeBudget({ Groceries: 3000, Entertainment: 200 }) })
    );

    expect(buildHeadlines(insights)).toContain(
      'You stayed within budget in every category, exactly on budget overall.'
    );
  });

  it('says when spending and savings came to more than income', () => {
    const current = makeReport(6, [
      { category: 'Income', amount: 10000 },
      { category: 'Groceries', amount: 9000 },
      { category: 'Savings', amount: 2000 },
    ]);

    expect(buildHeadlines(buildMonthlyInsights(input({ current })))).toContainEqual(
      expect.stringMatching(/but spending and savings came to R\s?1\s?000 more than your income/)
    );
  });

  it('keeps the budget headline when spending is up and came to more than income', () => {
    const insights = buildMonthlyInsights(
      input({
        current: typicalMonth(6, 30000),
        history: [typicalMonth(5)],
        budget: makeBudget({ Groceries: 5000 }),
      })
    );

    const headlines = buildHeadlines(insights);

    expect(insights.unallocated.value).toBeLessThan(0);
    expect(headlines).toHaveLength(4);
    expect(headlines[3]).toMatch(/over budget in 1 category/);
  });

  it('compares the savings rate with last month, not an average, when there is one month', () => {
    const insights = buildMonthlyInsights(input({ history: [typicalMonth(5)] }));

    expect(buildHeadlines(insights)).toContainEqual(
      expect.stringContaining('20% of your income, against 20% for last month')
    );
  });

  it('compares the halfway point with the usual one', () => {
    const insights = buildMonthlyInsights(
      input({ currentDrawdown: [halfwayPoint(60)], historyDrawdowns: [[halfwayPoint(40)]] })
    );

    expect(buildHeadlines(insights)).toContain(
      'Halfway through your pay cycle you had used 60% of your income (usually 40%).'
    );
  });

  it('returns at most four headlines', () => {
    const insights = buildMonthlyInsights(
      input({
        current: typicalMonth(6, 30000),
        history: [typicalMonth(5)],
        currentDrawdown: [halfwayPoint(60)],
      })
    );

    expect(buildHeadlines(insights).length).toBeLessThanOrEqual(4);
  });
});
