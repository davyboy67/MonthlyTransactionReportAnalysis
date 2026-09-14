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
    const result = parseFnbStatement(withHeader(["2026/02/10", "-50.75", "1000", "Groceries"]));

    expect(result).toHaveLength(1);
    expect(result[0].Description).toBe("Groceries");
  });

  it("should read date, amount and description from the FNB columns", () => {
    const result = parseFnbStatement(withHeader(["2026/02/10", "-50.75", "1000", "Groceries"]));

    expect(result[0].Date).toEqual(new Date(2026, 1, 10));
    expect(result[0].Amount).toBe(-50.75);
  });

  it("should keep credits positive", () => {
    const result = parseFnbStatement(withHeader(["2026/02/11", "2500", "3500", "Salary"]));

    expect(result[0].Amount).toBe(2500);
  });

  it("should drop rows without a usable amount", () => {
    const result = parseFnbStatement(withHeader(["2026/02/10", "not-a-number", "0", "x"]));

    expect(result).toEqual([]);
  });

  it("should drop rows without a usable date", () => {
    const result = parseFnbStatement(withHeader(["not-a-date", "-50", "0", "x"]));

    expect(result).toEqual([]);
  });

  it("should return an empty list for a file with no transaction rows", () => {
    expect(parseFnbStatement(withHeader())).toEqual([]);
    expect(parseFnbStatement([])).toEqual([]);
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
    const result = parseStandardBankStatement(
      withMeta(["HIST", "20260724", "", "29377.22", "REAL TIME TRANSFER FROM", "Employer", "1581", "0"])
    );

    expect(result).toHaveLength(1);
    expect(result.map(t => t.Amount)).not.toContain(475.15);
  });

  it("should read the compact YYYYMMDD date as a local date at midnight", () => {
    const result = parseStandardBankStatement(
      withMeta(["HIST", "20260724", "", "-2", "FEE-ELECTRONIC ACCOUNT PAYMENT", "", "01422", "0"])
    );

    expect(result[0].Date).toEqual(new Date(2026, 6, 24));
  });

  it("should join both description columns", () => {
    const result = parseStandardBankStatement(
      withMeta(["HIST", "20260825", "", "29377.23", "CREDIT TRANSFER", "EXAMPLE BANK Employer", "6088", "0"])
    );

    expect(result[0].Description).toBe("CREDIT TRANSFER EXAMPLE BANK Employer");
  });

  it("should not leave a trailing separator when the second description column is blank", () => {
    const result = parseStandardBankStatement(
      withMeta(["HIST", "20260731", "##", "-7.5", "MONTHLY MANAGEMENT FEE", "", "01621", "0"])
    );

    expect(result[0].Description).toBe("MONTHLY MANAGEMENT FEE");
  });

  it("should keep debits negative and credits positive", () => {
    const result = parseStandardBankStatement(
      withMeta(
        ["HIST", "20260724", "", "29377.22", "REAL TIME TRANSFER FROM", "Employer", "1581", "0"],
        ["HIST", "20260724", "", "-29500", "IB PAYMENT TO", "EXAMPLE SAVINGS", "00377", "0"]
      )
    );

    expect(result.map(t => t.Amount)).toEqual([29377.22, -29500]);
  });

  it("should drop rows whose date is not eight digits", () => {
    const result = parseStandardBankStatement(
      withMeta(["HIST", "2026-07-24", "", "-2", "Something", "", "01422", "0"])
    );

    expect(result).toEqual([]);
  });

  it("should reject eight-digit dates whose components are out of range", () => {
    expect(
      parseStandardBankStatement(
        withMeta(["HIST", "20261332", "", "-2", "Month 13, day 32", "", "01422", "0"])
      )
    ).toEqual([]);

    expect(
      parseStandardBankStatement(
        withMeta(["HIST", "00261224", "", "-2", "Two-digit year", "", "01422", "0"])
      )
    ).toEqual([]);
  });

  it("should return an empty list when the file has no HIST rows", () => {
    expect(parseStandardBankStatement(withMeta())).toEqual([]);
    expect(parseStandardBankStatement([])).toEqual([]);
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
    expect(parseFnbStatement(withHeader(["not-a-date", "-50", "0", "x"]))).toEqual([]);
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
