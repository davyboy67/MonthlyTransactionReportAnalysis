import PDFDocument from 'pdfkit';
import { buildReportPdf, drawTable } from '../src/services/PdfReportBuilder';
import {
  buildMonthlyInsights,
  getDrawdown,
  IBudget,
  IReportAnalysis,
  ITransaction,
  TransactionType,
} from '@transaction-report/shared';

function typeFor(category: string): TransactionType {
  if (category === 'Income') return TransactionType.Income;
  if (category === 'Savings') return TransactionType.Savings;
  return TransactionType.Expense;
}

function makeReport(monthIndex: number, groceries: number, extraPayees = 0): IReportAnalysis {
  const specs = [
    { category: 'Income', amount: 25000, merchant: 'Employer', day: 25 },
    { category: 'Groceries', amount: groceries, merchant: 'Woolworths', day: 2 },
    { category: 'Entertainment', amount: 199, merchant: 'Netflix', day: 5 },
    { category: 'Transport', amount: 1800, merchant: 'Shell', day: 12 },
    { category: 'Savings', amount: 5000, merchant: 'Savings pocket', day: 26 },
    ...Array.from({ length: extraPayees }, (_, i) => ({
      category: 'Shopping',
      amount: 1500 + i,
      merchant: `Shop ${i}`,
      day: 15,
    })),
  ];
  const transactions: ITransaction[] = specs.map(s => ({
    Date: new Date(2026, s.category === 'Income' || s.category === 'Savings' ? monthIndex - 1 : monthIndex, s.day),
    Description: s.merchant,
    Amount: s.amount,
    Category: s.category,
    Merchant: s.merchant,
    Type: typeFor(s.category),
  }));
  const sum = (type: TransactionType) =>
    transactions.filter(t => t.Type === type).reduce((total, t) => total + t.Amount, 0);
  return {
    Date: new Date(Date.UTC(2026, monthIndex + 1, 0)),
    TotalIncome: sum(TransactionType.Income),
    TotalExpenses: sum(TransactionType.Expense),
    TotalSavings: sum(TransactionType.Savings),
    CategorySummaries: [...new Set(transactions.map(t => t.Category))].map(name => {
      const own = transactions.filter(t => t.Category === name);
      return {
        CategoryName: name,
        TotalAmount: own.reduce((total, t) => total + t.Amount, 0),
        Transactions: own,
      };
    }),
  };
}

function drawdownOf(report: IReportAnalysis, monthIndex: number) {
  return getDrawdown(
    report,
    new Date(2026, monthIndex - 1, 25),
    new Date(2026, monthIndex, 25),
    new Date(2027, 0, 1)
  );
}

const budget: IBudget = {
  budget_id: 1,
  user_id: 1,
  budget_month: new Date(2026, 6, 1),
  notes: null,
  created_at: new Date(),
  updated_at: null,
  categories: [
    { category_id: 1, budget_id: 1, category_name: 'Groceries', amount: 4000 },
    { category_id: 2, budget_id: 1, category_name: 'Transport', amount: 2000 },
  ],
};

function pageCount(pdf: Buffer): number {
  return (pdf.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length;
}

describe('buildReportPdf', () => {
  it('renders a full report with six months of history, a budget and a drawdown', async () => {
    const history = [0, 1, 2, 3, 4, 5].map(m => makeReport(m, 3000));
    const current = makeReport(6, 6000, 2);
    const insights = buildMonthlyInsights({
      current,
      history,
      budget,
      currentDrawdown: drawdownOf(current, 6),
      historyDrawdowns: history.map((r, m) => drawdownOf(r, m)),
    });

    const pdf = await buildReportPdf(insights, 'Sam', 7, 2026);

    expect(pdf.subarray(0, 4).toString()).toBe('%PDF');
    expect(pageCount(pdf)).toBeGreaterThanOrEqual(2);
  });

  it('draws the account balance when it is known, and labels the drawdown an estimate when not', async () => {
    const current = makeReport(6, 3000);
    const textOf = async (report: IReportAnalysis) => {
      const text = jest.spyOn(PDFDocument.prototype, 'text');
      const insights = buildMonthlyInsights({
        current: report,
        history: [],
        budget: null,
        currentDrawdown: drawdownOf(report, 6),
        historyDrawdowns: [],
      });
      await buildReportPdf(insights, 'Sam', 7, 2026);
      const drawn = text.mock.calls.map(([value]) => String(value));
      text.mockRestore();
      return drawn;
    };

    const known = await textOf({ ...current, OpeningBalance: 750 });
    const unknown = await textOf(current);

    expect(known).toContain('Account balance');
    expect(known.some(t => t.startsWith('Balance: '))).toBe(true);
    expect(unknown).toContain('Income drawdown (estimate)');
    expect(unknown.some(t => t.startsWith('Income left: '))).toBe(true);
  });

  it('renders a first report with nothing to compare against', async () => {
    const current = makeReport(6, 3000);
    const insights = buildMonthlyInsights({
      current,
      history: [],
      budget: null,
      currentDrawdown: [],
      historyDrawdowns: [],
    });

    const pdf = await buildReportPdf(insights, 'Sam', 7, 2026);

    expect(pdf.subarray(0, 4).toString()).toBe('%PDF');
  });

  it('renders a report whose tables are full', async () => {
    const insights = buildMonthlyInsights({
      current: makeReport(6, 3000, 40),
      history: [3, 4, 5].map(m => makeReport(m, 3000, 40)),
      budget: null,
      currentDrawdown: [],
      historyDrawdowns: [],
    });

    const pdf = await buildReportPdf(insights, 'Sam', 7, 2026);

    expect(insights.recurringPayments).toHaveLength(12);
    expect(pdf.subarray(0, 4).toString()).toBe('%PDF');
  });

  it('splits a budget with more categories than fit on a page', async () => {
    const current = makeReport(6, 3000);
    const manyCategories: IBudget = {
      ...budget,
      categories: Array.from({ length: 40 }, (_, i) => ({
        category_id: i,
        budget_id: 1,
        category_name: `Category ${i}`,
        amount: 100 + i,
      })),
    };
    const insightsWith = (b: IBudget) =>
      buildMonthlyInsights({ current, history: [], budget: b, currentDrawdown: [], historyDrawdowns: [] });

    const fewPages = pageCount(await buildReportPdf(insightsWith(budget), 'Sam', 7, 2026));
    const manyPages = pageCount(await buildReportPdf(insightsWith(manyCategories), 'Sam', 7, 2026));

    expect(manyPages).toBeGreaterThanOrEqual(fewPages + 2);
  });
});

describe('drawTable', () => {
  it('carries rows onto new pages and repeats the header on each one', () => {
    const doc = new PDFDocument({ size: 'A4', margin: 50, bufferPages: true });
    const text = jest.spyOn(doc, 'text');
    const rows = Array.from({ length: 100 }, (_, i) => `Row ${i}`);

    drawTable(doc, [{ header: 'Name', width: 495, value: (r: string) => r }], rows);

    const pages = doc.bufferedPageRange().count;
    const headers = text.mock.calls.filter(([value]) => value === 'NAME').length;
    const drawnRows = text.mock.calls.filter(([value]) => String(value).startsWith('Row ')).length;
    expect(pages).toBeGreaterThanOrEqual(3);
    expect(headers).toBe(pages);
    expect(drawnRows).toBe(100);
    doc.end();
  });
});
