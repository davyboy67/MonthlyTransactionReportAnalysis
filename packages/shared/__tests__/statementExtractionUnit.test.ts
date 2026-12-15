import { Bank } from "../src/models/Bank";
import { StatementDataObject, StatementExtractionService } from "../src/services/statementExtractionService";

describe("StatementExtractionService (unit)", () => {
  let service: StatementExtractionService;

  beforeEach(() => {
    service = new StatementExtractionService();
  });

  describe("extractCsvContents", () => {
    it("should parse a CSV buffer into a trimmed 2D array", async () => {
      const csv = "a, b ,c\n d ,e,f";
      const result = await service.extractCsvContents("", Buffer.from(csv));

      expect(result).toEqual([
        ["a", "b", "c"],
        ["d", "e", "f"],
      ]);
    });

    it("should trim surrounding whitespace/newlines before splitting", async () => {
      const csv = "\n\nx,y\n\n";
      const result = await service.extractCsvContents("", Buffer.from(csv));

      // leading/trailing blank lines are trimmed; an interior blank line would remain
      expect(result[0]).toEqual(["x", "y"]);
    });
  });

  describe("getStatementData", () => {
    it("should return every row, leaving header handling to the bank parser", async () => {
      const lines = [
        "meta1", "meta2",
        "2026-02-10,-50,ref,Groceries",
      ].join("\n");

      const result = await service.getStatementData({
        fileBuffer: Buffer.from(lines),
      } as StatementDataObject);

      expect(result).toHaveLength(3);
      expect(result[0][0]).toBe("meta1");
    });

    it("should return an empty list when given neither a path nor a buffer", async () => {
      const result = await service.getStatementData({} as StatementDataObject);

      expect(result).toEqual([]);
    });
  });

  describe("parseStatement", () => {
    const fnbRows = (...rows: string[][]): string[][] => [
      ["meta1"], ["meta2"], ["meta3"], ["meta4"], ["meta5"], ["meta6"],
      ["Date", "Amount", "Balance", "Description"],
      ...rows,
    ];

    it("should parse FNB rows when FNB is selected", async () => {
      const { transactions: result } = await service.parseStatement(
        fnbRows(["2026/02/10", "-50.75", "1000", "Groceries"]),
        Bank.FNB
      );

      expect(result).toHaveLength(1);
      expect(result[0].Description).toBe("Groceries");
      expect(result[0].Amount).toBe(-50.75);
    });

    it("should parse Standard Bank rows when Standard Bank is selected", async () => {
      const { transactions: result } = await service.parseStatement(
        [
          ["", "0", "OPEN", "475.15", "OPEN BALANCE", "", "0", "0"],
          ["HIST", "20260210", "", "-50.75", "PURCHASE", "Groceries", "1581", "0"],
        ],
        Bank.StandardBank
      );

      expect(result).toHaveLength(1);
      expect(result[0].Description).toBe("PURCHASE Groceries");
      expect(result[0].Amount).toBe(-50.75);
    });

    it("should read nothing from a file that does not match the selected bank", async () => {
      const { transactions: result } = await service.parseStatement(
        fnbRows(["2026/02/10", "-50.75", "1000", "Groceries"]),
        Bank.StandardBank
      );

      expect(result).toEqual([]);
    });

    it("should return an empty list for an empty array", async () => {
      const { transactions: result } = await service.parseStatement([], Bank.FNB);

      expect(result).toEqual([]);
    });
  });
});
