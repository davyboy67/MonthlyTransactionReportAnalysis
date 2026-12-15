import {
  chargesByPayee,
  getDrawdown,
  getIncomeSources,
  getTopCategories,
  payeeKey,
} from "../src/insights/transactionAnalysis";
import { ICategorySummary, ITransaction, TransactionType } from "../src";

const makeTransaction = (overrides: Partial<ITransaction> = {}): ITransaction => ({
  Date: new Date(2026, 6, 1),
  Description: "Test transaction",
  Amount: 100,
  Category: "",
  Merchant: "",
  Type: TransactionType.Income,
  ...overrides,
});

const makeSummary = (
  categoryName: string,
  totalAmount: number,
  transactions: ITransaction[],
): ICategorySummary => ({
  CategoryName: categoryName,
  TotalAmount: totalAmount,
  Transactions: transactions,
});

describe("getIncomeSources", () => {
  it("returns an empty array when there is no Income category", () => {
    const summaries = [makeSummary("Groceries", 50, [makeTransaction({ Amount: -50 })])];

    expect(getIncomeSources(summaries)).toEqual([]);
  });

  it("groups income transactions by merchant", () => {
    const summaries = [
      makeSummary("Income", 1500, [
        makeTransaction({ Merchant: "Employer", Amount: 1000 }),
        makeTransaction({ Merchant: "Employer", Amount: 500 }),
      ]),
    ];

    const sources = getIncomeSources(summaries);

    expect(sources).toHaveLength(1);
    expect(sources[0].name).toBe("Employer");
    expect(sources[0].totalAmount).toBe(1500);
    expect(sources[0].transactionCount).toBe(2);
  });

  it("falls back to the description when no merchant was resolved", () => {
    const summaries = [
      makeSummary("Income", 200, [
        makeTransaction({ Merchant: undefined, Description: "INTEREST PAYMENT", Amount: 200 }),
      ]),
    ];

    const sources = getIncomeSources(summaries);

    expect(sources[0].name).toBe("INTEREST PAYMENT");
  });

  it("computes percentOfIncome relative to the total across all sources", () => {
    const summaries = [
      makeSummary("Income", 1000, [
        makeTransaction({ Merchant: "Employer", Amount: 750 }),
        makeTransaction({ Merchant: "Freelance", Amount: 250 }),
      ]),
    ];

    const sources = getIncomeSources(summaries);
    const employer = sources.find(s => s.name === "Employer");
    const freelance = sources.find(s => s.name === "Freelance");

    expect(employer?.percentOfIncome).toBe(75);
    expect(freelance?.percentOfIncome).toBe(25);
  });

  it("returns 0 percent instead of dividing by zero when total income is zero", () => {
    const summaries = [makeSummary("Income", 0, [makeTransaction({ Amount: 0 })])];

    const sources = getIncomeSources(summaries);

    expect(sources[0].percentOfIncome).toBe(0);
  });

  it("sorts sources by totalAmount descending", () => {
    const summaries = [
      makeSummary("Income", 1300, [
        makeTransaction({ Merchant: "Small", Amount: 300 }),
        makeTransaction({ Merchant: "Big", Amount: 1000 }),
      ]),
    ];

    const sources = getIncomeSources(summaries);

    expect(sources.map(s => s.name)).toEqual(["Big", "Small"]);
  });

  it("caps topTransactions at 5 but keeps the full list in allTransactions", () => {
    const transactions = Array.from({ length: 7 }, (_, i) =>
      makeTransaction({ Merchant: "Employer", Amount: i + 1, Description: `payment-${i}` }),
    );
    const summaries = [makeSummary("Income", 28, transactions)];

    const sources = getIncomeSources(summaries);

    expect(sources[0].topTransactions).toHaveLength(5);
    expect(sources[0].allTransactions).toHaveLength(7);
    // both lists are sorted by amount descending
    expect(sources[0].topTransactions[0].amount).toBe(7);
    expect(sources[0].allTransactions[6].amount).toBe(1);
  });
});

describe("getDrawdown", () => {
  const PREVIOUS_PAY_DATE = new Date(2026, 0, 26);
  const NEXT_PAY_DATE = new Date(2026, 1, 25);
  const salary = makeTransaction({ Date: new Date(2026, 0, 26), Amount: 1000 });
  const expense = (day: Date, amount: number) =>
    makeTransaction({ Date: day, Amount: amount, Type: TransactionType.Expense });

  const AFTER_CYCLE = new Date(2026, 2, 1);
  const MID_CYCLE = new Date(2026, 1, 3);

  const drawdown = (
    transactions: ITransaction[],
    totalIncome = 1000,
    today = AFTER_CYCLE,
    openingBalance: number | null = null,
  ) =>
    getDrawdown(
      {
        Date: new Date(Date.UTC(2026, 1, 28)),
        TotalIncome: totalIncome,
        TotalExpenses: 0,
        TotalSavings: 0,
        OpeningBalance: openingBalance,
        CategorySummaries: [makeSummary("All", 0, transactions)],
      },
      PREVIOUS_PAY_DATE,
      NEXT_PAY_DATE,
      today,
    );

  const pointOn = (points: ReturnType<typeof drawdown>, day: Date) =>
    points.find(p => p.date.getTime() === day.getTime());

  describe("with the statement's balances", () => {
    const fromBalance = (transactions: ITransaction[], openingBalance: number, today?: Date) =>
      drawdown(transactions, 1000, today, openingBalance);
    const paid = { ...salary, BalanceChange: 1000 };
    const spent = (day: Date, amount: number) => ({ ...expense(day, amount), BalanceChange: -amount });

    it("starts from the opening balance rather than zero", () => {
      const points = fromBalance([paid, spent(new Date(2026, 0, 28), 300)], 500);

      expect(points[0].remaining).toBe(1500);
      expect(points[1].remaining).toBe(1500);
      expect(points[2].remaining).toBe(1200);
    });

    it("ends on the last transaction even after the cycle is over", () => {
      const points = fromBalance([paid, spent(new Date(2026, 0, 28), 300)], 500);

      expect(points).toHaveLength(30);
      expect(points[2].remaining).toBe(1200);
      expect(points[3].remaining).toBeNull();
    });

    it("places a stored date on its own calendar day", () => {
      const stored = { ...paid, Date: "2026-01-26" as unknown as Date };

      expect(fromBalance([stored], 500)[0].remaining).toBe(1500);
    });

    it("does not bring income forward to the first day", () => {
      const points = fromBalance([
        spent(new Date(2026, 0, 26), 200),
        { ...paid, Date: new Date(2026, 0, 27) },
      ], 50);

      expect(points[0].remaining).toBe(-150);
      expect(points[1].remaining).toBe(850);
    });

    it("keeps a refund as money in after it is moved to a spending category", () => {
      const refund = { ...expense(new Date(2026, 0, 28), 349), BalanceChange: 349 };

      const points = fromBalance([paid, refund], 0);

      expect(points[2].remaining).toBe(1349);
    });

    it("treats a zero opening balance as known", () => {
      const points = fromBalance([
        spent(new Date(2026, 0, 26), 200),
        { ...paid, Date: new Date(2026, 0, 27) },
      ], 0);

      expect(points[0].remaining).toBe(-200);
    });

    it("stops the line at the last transaction while the cycle is running", () => {
      const points = fromBalance([paid], 500, MID_CYCLE);

      expect(points[0].remaining).toBe(1500);
      expect(points[1].remaining).toBeNull();
    });
  });

  it("has one point per day from the previous pay date to the day before the next", () => {
    const points = drawdown([salary]);

    expect(points).toHaveLength(30);
    expect(points[0].date).toEqual(new Date(2026, 0, 26));
    expect(points[29].date).toEqual(new Date(2026, 1, 24));
  });

  it("counts expenses and savings as spending, but not income", () => {
    const points = drawdown([
      salary,
      expense(new Date(2026, 0, 27), 100),
      makeTransaction({ Date: new Date(2026, 0, 28), Amount: 50, Type: TransactionType.Savings }),
      makeTransaction({ Date: new Date(2026, 0, 28), Amount: 500, Type: TransactionType.Income }),
    ], 1500);

    expect(pointOn(points, new Date(2026, 0, 26))?.spent).toBe(0);
    expect(pointOn(points, new Date(2026, 0, 27))?.spent).toBe(100);
    expect(pointOn(points, new Date(2026, 0, 28))?.spent).toBe(150);
    expect(pointOn(points, new Date(2026, 0, 28))?.remaining).toBe(1350);
  });

  it("ignores transactions without a known type", () => {
    const untyped = makeTransaction({
      Date: new Date(2026, 0, 27),
      Amount: 50,
      Type: undefined as unknown as TransactionType,
    });

    const points = drawdown([salary, untyped]);

    expect(pointOn(points, new Date(2026, 0, 27))?.spent).toBe(0);
    expect(pointOn(points, new Date(2026, 0, 27))?.remaining).toBe(1000);
  });

  it("counts the first income from the start of the cycle when spending comes before it", () => {
    const points = drawdown([
      expense(new Date(2026, 0, 26), 200),
      makeTransaction({ Date: new Date(2026, 0, 27), Amount: 1000, Type: TransactionType.Income }),
    ]);

    expect(pointOn(points, new Date(2026, 0, 26))?.remaining).toBe(800);
    expect(pointOn(points, new Date(2026, 0, 27))?.remaining).toBe(800);
    expect(pointOn(points, new Date(2026, 0, 27))?.milestones).toEqual([
      { kind: "income", amount: 1000 },
    ]);
  });

  it("keeps both milestones when income and a spending threshold fall on the same day", () => {
    const points = drawdown([
      salary,
      makeTransaction({ Date: new Date(2026, 0, 26), Amount: 300, Type: TransactionType.Savings }),
    ]);

    expect(points[0].milestones).toEqual([
      { kind: "income", amount: 1000 },
      { kind: "spent", percentOfIncome: 25 },
    ]);
  });

  it("adds a small credit such as a refund to the line without marking it", () => {
    const refund = makeTransaction({
      Date: new Date(2026, 0, 30),
      Amount: 12.5,
      Type: TransactionType.Income,
    });

    const points = drawdown([salary, refund], 1012.5);

    expect(pointOn(points, new Date(2026, 0, 30))?.remaining).toBe(1012.5);
    expect(pointOn(points, new Date(2026, 0, 30))?.milestones).toEqual([]);
  });

  it("adds income to what is left on the day it lands, marking each payment", () => {
    const points = drawdown([
      salary,
      expense(new Date(2026, 0, 27), 300),
      makeTransaction({ Date: new Date(2026, 1, 5), Amount: 500, Type: TransactionType.Income }),
    ], 1500);

    expect(pointOn(points, new Date(2026, 0, 26))?.milestones).toEqual([
      { kind: "income", amount: 1000 },
    ]);
    expect(pointOn(points, new Date(2026, 0, 27))?.remaining).toBe(700);
    expect(pointOn(points, new Date(2026, 1, 4))?.remaining).toBe(700);
    expect(pointOn(points, new Date(2026, 1, 5))?.remaining).toBe(1200);
    expect(pointOn(points, new Date(2026, 1, 5))?.milestones).toEqual([
      { kind: "income", amount: 500 },
    ]);
  });

  it("combines income received on the same day into one milestone", () => {
    const points = drawdown([
      salary,
      makeTransaction({ Date: new Date(2026, 1, 5), Amount: 200, Type: TransactionType.Income }),
      makeTransaction({ Date: new Date(2026, 1, 5), Amount: 300, Type: TransactionType.Income }),
    ], 1500);

    expect(pointOn(points, new Date(2026, 1, 5))?.milestones).toEqual([
      { kind: "income", amount: 500 },
    ]);
  });

  it("measures spending milestones against the whole cycle's income, not what has arrived", () => {
    const points = drawdown([
      salary,
      expense(new Date(2026, 0, 27), 400),
      makeTransaction({ Date: new Date(2026, 1, 5), Amount: 600, Type: TransactionType.Income }),
    ], 1600);

    expect(pointOn(points, new Date(2026, 0, 27))?.milestones).toEqual([
      { kind: "spent", percentOfIncome: 25 },
    ]);
  });

  it("marks each spending milestone on the first day it is reached", () => {
    const points = drawdown([
      salary,
      expense(new Date(2026, 0, 27), 200),
      expense(new Date(2026, 0, 28), 100),
      expense(new Date(2026, 0, 30), 400),
    ]);

    expect(pointOn(points, new Date(2026, 0, 27))?.milestones).toEqual([]);
    expect(pointOn(points, new Date(2026, 0, 28))?.milestones).toEqual([
      { kind: "spent", percentOfIncome: 25 },
    ]);
    expect(pointOn(points, new Date(2026, 0, 30))?.milestones).toEqual([
      { kind: "spent", percentOfIncome: 50 },
    ]);
  });

  it("leaves out milestones that are never reached", () => {
    const points = drawdown([salary, expense(new Date(2026, 1, 20), 600)]);

    const percents = points
      .flatMap(p => p.milestones)
      .flatMap(m => (m.kind === "spent" ? [m.percentOfIncome] : []));
    expect(percents).toEqual([25, 50]);
  });

  it("marks the halfway day with the share of income used by then", () => {
    const points = drawdown([
      salary,
      expense(new Date(2026, 0, 27), 100),
      expense(new Date(2026, 1, 20), 100),
    ]);

    expect(pointOn(points, new Date(2026, 1, 10))?.milestones).toEqual([
      { kind: "halfway", percentOfIncome: 10 },
    ]);
  });

  it("stops the line after the last transaction while the cycle is still running", () => {
    const points = drawdown([salary, expense(new Date(2026, 1, 1), 100)], 1000, MID_CYCLE);

    expect(points).toHaveLength(30);
    expect(pointOn(points, new Date(2026, 1, 1))?.spent).toBe(100);
    expect(pointOn(points, new Date(2026, 1, 2))?.spent).toBeNull();
    expect(pointOn(points, new Date(2026, 1, 2))?.remaining).toBeNull();
    expect(points.flatMap(p => p.milestones).some(m => m.kind === "halfway")).toBe(false);
  });

  it("draws a finished cycle to its end, carrying the total over days with no spending", () => {
    const points = drawdown([salary, expense(new Date(2026, 1, 1), 100)]);

    expect(points[29].spent).toBe(100);
    expect(points[29].remaining).toBe(900);
    expect(pointOn(points, new Date(2026, 1, 10))?.milestones).toEqual([
      { kind: "halfway", percentOfIncome: 10 },
    ]);
  });

  it("has no milestones when there is no income", () => {
    const points = drawdown([expense(new Date(2026, 1, 20), 100)], 0);

    expect(points.flatMap(p => p.milestones)).toEqual([]);
  });
});

describe("getTopCategories", () => {
  it("excludes the Income and Savings categories", () => {
    const summaries = [
      makeSummary("Income", 5000, [makeTransaction({ Amount: 5000 })]),
      makeSummary("Savings", 1000, [makeTransaction({ Amount: -1000 })]),
      makeSummary("Groceries", 200, [makeTransaction({ Amount: -200 })]),
    ];

    const categories = getTopCategories(summaries);

    expect(categories.map(c => c.categoryName)).toEqual(["Groceries"]);
  });

  it("sorts by TotalAmount descending and respects the limit", () => {
    const summaries = [
      makeSummary("Small", 50, [makeTransaction({ Amount: -50 })]),
      makeSummary("Big", 500, [makeTransaction({ Amount: -500 })]),
      makeSummary("Medium", 200, [makeTransaction({ Amount: -200 })]),
    ];

    const categories = getTopCategories(summaries, 2);

    expect(categories.map(c => c.categoryName)).toEqual(["Big", "Medium"]);
  });

  it("computes percentOfTotal relative to total spending across all categories", () => {
    const summaries = [
      makeSummary("Big", 750, [makeTransaction({ Amount: -750 })]),
      makeSummary("Small", 250, [makeTransaction({ Amount: -250 })]),
    ];

    const categories = getTopCategories(summaries);

    expect(categories.find(c => c.categoryName === "Big")?.percentOfTotal).toBe(75);
    expect(categories.find(c => c.categoryName === "Small")?.percentOfTotal).toBe(25);
  });

  it("caps topTransactions at 5 and sorts transactions by amount descending", () => {
    const transactions = Array.from({ length: 7 }, (_, i) =>
      makeTransaction({ Amount: -(i + 1), Description: `expense-${i}` }),
    );
    const summaries = [makeSummary("Groceries", -28, transactions)];

    const categories = getTopCategories(summaries);

    expect(categories[0].topTransactions).toHaveLength(5);
    expect(categories[0].allTransactions).toHaveLength(7);
    expect(categories[0].topTransactions[0].amount).toBe(-1);
    expect(categories[0].allTransactions[6].amount).toBe(-7);
  });
});

describe("payeeKey", () => {
  const keyOf = (Description: string, Merchant = "") =>
    payeeKey(makeTransaction({ Description, Merchant }));

  it("uses the merchant when there is one, ignoring case", () => {
    expect(keyOf("POS PURCHASE NETFLIX.COM", "Netflix")).toBe("netflix");
  });

  it("matches descriptions that differ only by a reference number", () => {
    expect(keyOf("DEBIT ORDER OLD MUTUAL LIFE 88412307")).toBe(
      keyOf("DEBIT ORDER OLD MUTUAL LIFE 88412399")
    );
  });

  it("drops masked card numbers and dates", () => {
    expect(keyOf("CHECKERSHYPER SANDTON       400738******0000")).toBe("checkershyper sandton");
    expect(keyOf("PAYMENT TO GYM 03/09")).toBe("payment to gym");
    expect(keyOf("PAYMENT TO GYM 2026-09-03")).toBe("payment to gym");
  });

  it("keeps short numbers that are part of the name", () => {
    expect(keyOf("7-ELEVEN STORE 12")).toBe("7-eleven store 12");
  });

  it("falls back to the whole description when nothing is left", () => {
    expect(keyOf("12345678")).toBe("12345678");
  });
});

describe("chargesByPayee", () => {
  it("adds up and counts each payee's charges, keeping the first name seen", () => {
    const charges = chargesByPayee([
      makeTransaction({ Description: "DEBIT ORDER INSURER 1111", Amount: 300 }),
      makeTransaction({ Description: "DEBIT ORDER INSURER 2222", Amount: 200 }),
      makeTransaction({ Description: "Groceries", Merchant: "Checkers", Amount: 50 }),
    ]);

    expect(charges.get("debit order insurer")).toEqual({
      name: "DEBIT ORDER INSURER 1111",
      amount: 500,
      count: 2,
    });
    expect(charges.get("checkers")).toEqual({ name: "Checkers", amount: 50, count: 1 });
  });
});
