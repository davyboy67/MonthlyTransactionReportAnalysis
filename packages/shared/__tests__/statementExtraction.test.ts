import { Bank } from "../src/models/Bank";
import { TransactionType } from "../src/models/ITransaction";
import { DataAnalysisService } from "../src/services/dataAnalysisService";
import { IStatementExtractionService } from "../src/services/IstatementExtractionService";
import { StatementDataObject, StatementExtractionService } from "../src/services/statementExtractionService";
import { TransactionInfoHandler } from "../src/utils/TransactionInfoHandler";
import fs from "fs";

const FNB_FILE = "./inputs/DummyTestStatement.csv";
const STANDARD_BANK_FILE = "./inputs/DummyStandardBankStatement.csv";
const DAILY_STANDARD_BANK_FILE = "./inputs/DummyStandardBankDailyStatement.csv";

describe("StatementExtractionService", () => {
    let service: IStatementExtractionService;


    beforeEach(() => {
        service = new StatementExtractionService();
    });

    describe("CanExtractDataFromCSV", () => {
        it("should extract correct data from CSV file using file path", async () => {
            const statementDataObject = {} as StatementDataObject;
            statementDataObject.filePath = FNB_FILE;
            const result = await service.getStatementData(statementDataObject);
            expect(result).toBeDefined();
            expect(result.length).toBe(50);

            //compile a list of transactions
            const { transactions } = await service.parseStatement(result, Bank.FNB);
            expect(transactions).toBeDefined();
            expect(transactions.length).toBe(43); //Minus header row
        });

        it("should extract correct data from CSV file using file buffer", async () => {
            const fileBuffer = fs.readFileSync(FNB_FILE);
            const statementDataObject = {} as StatementDataObject;
            statementDataObject.fileBuffer = fileBuffer;
            
            const result = await service.getStatementData(statementDataObject);
            expect(result).toBeDefined();
            expect(result.length).toBe(50);

            //compile a list of transactions
            const { transactions } = await service.parseStatement(result, Bank.FNB);
            expect(transactions).toBeDefined();
            expect(transactions.length).toBe(43); //Minus header row
        });
    });

    describe("CanExtractDataFromStandardBankCSV", () => {
        it("should read only the movement rows from a Standard Bank export", async () => {
            const statementDataObject = {} as StatementDataObject;
            statementDataObject.filePath = STANDARD_BANK_FILE;
            const result = await service.getStatementData(statementDataObject);
            expect(result.length).toBe(14);

            const { transactions } = await service.parseStatement(result, Bank.StandardBank);
            expect(transactions.length).toBe(10);
            expect(transactions.map(t => t.Amount)).not.toContain(475.15);
            expect(transactions.map(t => t.Amount)).not.toContain(709);
        });

        it("should span the dates the file covers", async () => {
            const { transactions } = await service.parseStatement(
                await service.getStatementData({ filePath: STANDARD_BANK_FILE } as StatementDataObject),
                Bank.StandardBank
            );

            expect(transactions[0].Date).toEqual(new Date(2026, 6, 24));
            expect(transactions[transactions.length - 1].Date).toEqual(new Date(2026, 7, 31));
        });
    });
});

describe("bank statements through the analysis pipeline", () => {
    const service = new StatementExtractionService();
    const handler = new TransactionInfoHandler({
        patterns: [{ pattern: "monthly management fee", merchantName: "Bank Fees" }],
        defaultCategories: new Map([["Bank Fees", "Fees"]]),
    });
    const analysis = new DataAnalysisService(handler, false);

    const statementFrom = async (filePath: string, bank: Bank) =>
        service.parseStatement(
            await service.getStatementData({ filePath } as StatementDataObject),
            bank
        );

    it("should total a Standard Bank cycle without counting the opening balance as income", async () => {
        const { transactions } = await statementFrom(STANDARD_BANK_FILE, Bank.StandardBank);

        const report = await analysis.analyseTransactions(8, 2026, transactions, {
            previousMonth: 24,
            targetMonth: 25,
        });

        expect(report.TotalIncome).toBe(29377.22);
        expect(report.TotalExpenses).toBe(29510.3);
    });

    it("should classify a Standard Bank management fee as a Fees expense", async () => {
        const { transactions } = await statementFrom(STANDARD_BANK_FILE, Bank.StandardBank);

        const report = await analysis.analyseTransactions(8, 2026, transactions, {
            previousMonth: 26,
            targetMonth: 26,
        });

        const fees = report.CategorySummaries.find(s => s.CategoryName === "Fees");
        expect(fees?.TotalAmount).toBe(7.5);
        expect(fees?.Transactions[0].Type).toBe(TransactionType.Expense);
    });

    describe("a 90-day statement cut down to one pay cycle", () => {
        const NOVEMBER = { previousMonth: 23, targetMonth: 25 };
        const DECEMBER = { previousMonth: 25, targetMonth: 25 };

        const dailyReport = async (month: number, payDays: typeof NOVEMBER) => {
            const { transactions, openingBalance } = await statementFrom(
                DAILY_STANDARD_BANK_FILE,
                Bank.StandardBank
            );
            return analysis.analyseTransactions(month, 2026, transactions, payDays, openingBalance);
        };

        it("should work out the cycle's own opening and closing balances", async () => {
            const report = await dailyReport(11, NOVEMBER);

            expect(report.OpeningBalance).toBe(5317.7);
            expect(report.ClosingBalance).toBe(311.78);
        });

        it("should close one cycle on the balance the next one opens with", async () => {
            const november = await dailyReport(11, NOVEMBER);
            const december = await dailyReport(12, DECEMBER);

            expect(december.OpeningBalance).toBe(november.ClosingBalance);
        });

        it("should explain the change in balance with income, expenses and savings", async () => {
            const report = await dailyReport(11, NOVEMBER);

            expect(report.TotalIncome - report.TotalExpenses - report.TotalSavings).toBeCloseTo(
                report.ClosingBalance! - report.OpeningBalance!,
                2
            );
        });
    });

    it("should produce finite totals for an FNB statement", async () => {
        const { transactions } = await statementFrom(FNB_FILE, Bank.FNB);

        const report = await analysis.analyseTransactions(12, 2025, transactions, {
            previousMonth: 26,
            targetMonth: 26,
        });

        expect(Number.isFinite(report.TotalIncome)).toBe(true);
        expect(Number.isFinite(report.TotalExpenses)).toBe(true);
        expect(report.TotalIncome).toBeGreaterThan(0);
    });
});
