import { Bank } from "../src/models/Bank";
import { MalformedStatementError } from "../src/requestResponseModels/errorModels";
import { getBankStatementParser } from "../src/services/statementParsers/bankParserRegistry";
import { parseFnbStatement } from "../src/services/statementParsers/fnbStatementParser";
import { parseStandardBankStatement } from "../src/services/statementParsers/standardBankStatementParser";

describe("parseFnbStatement", () => {
  const withHeader = (...rows: string[][]): string[][] => [
    ["ACCOUNT TRANSACTION HISTORY"],
    [""],
    ["Name:", "John", "Doe"],
    ["Account:", "12345678901", "[Easy Account]"],
    ["Balance:", "15000.50", "12500.75"],
    [""],
    ["Date", "Amount", "Balance", "Description"],
    ...rows,
  ];

  it("should skip the account metadata and column header rows", () => {
    const { transactions: result } = parseFnbStatement(withHeader(["2026/02/10", "-50.75", "1000", "Groceries"]));

    expect(result).toHaveLength(1);
    expect(result[0].Description).toBe("Groceries");
  });

  it("should read date, amount and description from the FNB columns", () => {
    const { transactions: result } = parseFnbStatement(withHeader(["2026/02/10", "-50.75", "1000", "Groceries"]));

    expect(result[0].Date).toEqual(new Date(2026, 1, 10));
    expect(result[0].Amount).toBe(-50.75);
  });

  it("should keep credits positive", () => {
    const { transactions: result } = parseFnbStatement(withHeader(["2026/02/11", "2500", "3500", "Salary"]));

    expect(result[0].Amount).toBe(2500);
  });

  it("should drop rows without a usable amount", () => {
    const { transactions: result } = parseFnbStatement(withHeader(["2026/02/10", "not-a-number", "0", "x"]));

    expect(result).toEqual([]);
  });

  it("should drop rows without a usable date", () => {
    const { transactions: result } = parseFnbStatement(withHeader(["not-a-date", "-50", "0", "x"]));

    expect(result).toEqual([]);
  });

  it("should return an empty list for a file with no transaction rows", () => {
    expect(parseFnbStatement(withHeader()).transactions).toEqual([]);
    expect(parseFnbStatement([]).transactions).toEqual([]);
  });
});

describe("parseStandardBankStatement", () => {
  const BRANCH = ["0", "8105", "BRANCH", "0", "", "EXAMPLE BRANCH", "0", "0"];
  const ACCOUNT = ["", "99999999999", "ACC-NO", "0", "", "", "0", "0"];
  const OPENING = ["", "0", "OPEN", "475.15", "OPEN BALANCE", "", "0", "0"];
  const CLOSING = ["", "0", "CLOSE", "709.0", "CLOSE BALANCE", "", "0", "0"];

  const withMeta = (...rows: string[][]): string[][] => [
    BRANCH,
    ACCOUNT,
    OPENING,
    ...rows,
    CLOSING,
  ];

  it("should keep only HIST rows, so balance rows are not read as transactions", () => {
    const { transactions: result } = parseStandardBankStatement(
      withMeta(["HIST", "20260724", "", "29377.22", "REAL TIME TRANSFER FROM", "Employer", "1581", "0"])
    );

    expect(result).toHaveLength(1);
    expect(result.map(t => t.Amount)).not.toContain(475.15);
  });

  it("should read the compact YYYYMMDD date as a local date at midnight", () => {
    const { transactions: result } = parseStandardBankStatement(
      withMeta(["HIST", "20260724", "", "-2", "FEE-ELECTRONIC ACCOUNT PAYMENT", "", "01422", "0"])
    );

    expect(result[0].Date).toEqual(new Date(2026, 6, 24));
  });

  it("should join both description columns", () => {
    const { transactions: result } = parseStandardBankStatement(
      withMeta(["HIST", "20260825", "", "29377.23", "CREDIT TRANSFER", "EXAMPLE BANK Employer", "6088", "0"])
    );

    expect(result[0].Description).toBe("CREDIT TRANSFER EXAMPLE BANK Employer");
  });

  it("should not leave a trailing separator when the second description column is blank", () => {
    const { transactions: result } = parseStandardBankStatement(
      withMeta(["HIST", "20260731", "##", "-7.5", "MONTHLY MANAGEMENT FEE", "", "01621", "0"])
    );

    expect(result[0].Description).toBe("MONTHLY MANAGEMENT FEE");
  });

  it("should keep debits negative and credits positive", () => {
    const { transactions: result } = parseStandardBankStatement(
      withMeta(
        ["HIST", "20260724", "", "29377.22", "REAL TIME TRANSFER FROM", "Employer", "1581", "0"],
        ["HIST", "20260724", "", "-29500", "IB PAYMENT TO", "EXAMPLE SAVINGS", "00377", "0"]
      )
    );

    expect(result.map(t => t.Amount)).toEqual([29377.22, -29500]);
  });

  it("should drop rows whose date is not eight digits", () => {
    const { transactions: result } = parseStandardBankStatement(
      withMeta(["HIST", "2026-07-24", "", "-2", "Something", "", "01422", "0"])
    );

    expect(result).toEqual([]);
  });

  it("should reject eight-digit dates whose components are out of range", () => {
    expect(
      parseStandardBankStatement(
        withMeta(["HIST", "20261332", "", "-2", "Month 13, day 32", "", "01422", "0"])
      ).transactions
    ).toEqual([]);

    expect(
      parseStandardBankStatement(
        withMeta(["HIST", "00261224", "", "-2", "Two-digit year", "", "01422", "0"])
      ).transactions
    ).toEqual([]);
  });

  it("should return an empty list when the file has no HIST rows", () => {
    expect(parseStandardBankStatement(withMeta()).transactions).toEqual([]);
    expect(parseStandardBankStatement([]).transactions).toEqual([]);
  });
});

describe("statement balances", () => {
  const FNB_PREAMBLE = Array.from({ length: 7 }, () => ["preamble"]);
  const fnb = (...rows: string[][]) => parseFnbStatement([...FNB_PREAMBLE, ...rows]);

  const OPEN = ["", "0", "OPEN", "475.15", "OPEN BALANCE", "", "0", "0"];
  const close = (balance: string) => ["", "0", "CLOSE", balance, "CLOSE BALANCE", "", "0", "0"];
  const SALARY = ["HIST", "20260724", "", "29377.22", "CREDIT TRANSFER", "Employer", "6088", "0"];
  const PAYMENT = ["HIST", "20260724", "", "-29500", "IB PAYMENT TO", "Someone", "00377", "0"];
  const FEE = ["HIST", "20260724", "##", "-0.8", "FEE", "", "01401", "0"];

  it("should read FNB balances and work out the opening balance from the oldest row", () => {
    const { transactions, openingBalance } = fnb(
      ["2026/02/11", "2500", "3449.25", "Salary"],
      ["2026/02/10", "-50.75", "949.25", "Groceries"]
    );

    expect(openingBalance).toBe(1000);
    expect(transactions.map(t => t.BalanceAfter)).toEqual([3449.25, 949.25]);
  });

  it("should keep FNB rows newest first, the order the Transactions tab shows", () => {
    const { transactions } = fnb(
      ["2026/02/11", "2500", "3449.25", "Salary"],
      ["2026/02/10", "-50.75", "949.25", "Groceries"]
    );

    expect(transactions.map(t => t.Description)).toEqual(["Salary", "Groceries"]);
  });

  it("should accept an FNB row posted after a later-dated one", () => {
    const { openingBalance } = fnb(
      ["2026/02/09", "-100", "700", "Weekend purchase posted late"],
      ["2026/02/10", "-200", "800", "Groceries"]
    );

    expect(openingBalance).toBe(1000);
  });

  it("should leave out every FNB balance when a row is missing", () => {
    const { transactions, openingBalance } = fnb(
      ["2026/02/12", "-10", "3339.25", "Coffee"],
      ["2026/02/10", "-50.75", "949.25", "Groceries"]
    );

    expect(openingBalance).toBeNull();
    expect(transactions).toHaveLength(2);
    expect(transactions.map(t => t.BalanceAfter)).toEqual([undefined, undefined]);
  });

  it("should keep FNB balances when the newest purchases are still unprocessed and printed as 0", () => {
    const { transactions, openingBalance } = fnb(
      ["2026/12/15", "-40", "0.00", "Unprocessed"],
      ["2026/12/15", "-115", "0.00", "Unprocessed"],
      ["2026/12/11", "-1210", "2422.95", "Rent"],
      ["2026/12/12", "-200", "3632.95", "Electricity"]
    );

    expect(openingBalance).toBe(3832.95);
    expect(transactions.map(t => t.BalanceAfter)).toEqual([2267.95, 2307.95, 2422.95, 3632.95]);
  });

  it("should still leave out FNB balances when a row is missing below an unprocessed purchase", () => {
    const { transactions, openingBalance } = fnb(
      ["2026/12/15", "-115", "0.00", "Unprocessed"],
      ["2026/12/11", "-1210", "2422.95", "Rent"],
      ["2026/12/10", "-200", "4000", "Electricity"]
    );

    expect(openingBalance).toBeNull();
    expect(transactions.every(t => t.BalanceAfter === undefined)).toBe(true);
  });

  it("should leave out FNB balances when every row is still unprocessed", () => {
    expect(fnb(["2026/12/15", "-115", "0.00", "Unprocessed"]).openingBalance).toBeNull();
  });

  it("should leave out FNB balances when the balance column is unreadable", () => {
    expect(fnb(["2026/02/10", "-50.75", "", "Groceries"]).openingBalance).toBeNull();
  });

  it("should add up Standard Bank balances from the opening record", () => {
    const { transactions, openingBalance } = parseStandardBankStatement([
      OPEN, SALARY, PAYMENT, FEE, close("351.57"),
    ]);

    expect(openingBalance).toBe(475.15);
    expect(transactions.map(t => t.BalanceAfter)).toEqual([29852.37, 352.37, 351.57]);
  });

  it("should leave out Standard Bank balances that do not end on the closing record", () => {
    const { transactions, openingBalance } = parseStandardBankStatement([
      OPEN, SALARY, FEE, close("351.57"),
    ]);

    expect(openingBalance).toBeNull();
    expect(transactions.map(t => t.BalanceAfter)).toEqual([undefined, undefined]);
  });

  it("should leave out Standard Bank balances when either balance record is missing", () => {
    expect(parseStandardBankStatement([OPEN, SALARY]).openingBalance).toBeNull();
    expect(parseStandardBankStatement([SALARY, close("29377.22")]).openingBalance).toBeNull();
  });
});

describe("partially unreadable files", () => {
  const withHeader = (...rows: string[][]): string[][] => [
    ["ACCOUNT TRANSACTION HISTORY"],
    [""],
    ["Name:", "John", "Doe"],
    ["Account:", "12345678901", "[Easy Account]"],
    ["Balance:", "15000.50", "12500.75"],
    [""],
    ["Date", "Amount", "Balance", "Description"],
    ...rows,
  ];

  it("should reject an FNB file where only some rows read, rather than under-reporting", () => {
    expect(() =>
      parseFnbStatement(
        withHeader(
          ["2026/02/10", "-50.75", "1000", "Groceries"],
          ["2026/02/11", "not-a-number", "0", "Corrupt"]
        )
      )
    ).toThrow(MalformedStatementError);
  });

  it("should reject a Standard Bank file where only some rows read", () => {
    expect(() =>
      parseStandardBankStatement([
        ["HIST", "20260724", "", "29377.22", "REAL TIME TRANSFER FROM", "Employer", "1581", "0"],
        ["HIST", "20261332", "", "-2", "Corrupt date", "", "01422", "0"],
      ])
    ).toThrow(MalformedStatementError);
  });

  it("should name how many rows failed out of how many were tried", () => {
    expect(() =>
      parseStandardBankStatement([
        ["HIST", "20260724", "", "29377.22", "REAL TIME TRANSFER FROM", "Employer", "1581", "0"],
        ["HIST", "20260725", "", "-100", "IB PAYMENT TO", "Someone", "00377", "0"],
        ["HIST", "20261332", "", "-2", "Corrupt date", "", "01422", "0"],
      ])
    ).toThrow("1 of 3");
  });

  it("should stay an empty result when no row reads, so the wrong-bank message still wins", () => {
    expect(() => parseFnbStatement(withHeader(["not-a-date", "-50", "0", "x"]))).not.toThrow();
    expect(parseFnbStatement(withHeader(["not-a-date", "-50", "0", "x"])).transactions).toEqual([]);
  });
});

describe("getBankStatementParser", () => {
  it("should return the parser matching the selected bank", () => {
    expect(getBankStatementParser(Bank.FNB)).toBe(parseFnbStatement);
    expect(getBankStatementParser(Bank.StandardBank)).toBe(parseStandardBankStatement);
  });

  it("should have a parser registered for every supported bank", () => {
    for (const bank of Object.values(Bank)) {
      expect(typeof getBankStatementParser(bank)).toBe("function");
    }
  });
});
