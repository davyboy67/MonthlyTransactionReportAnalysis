import { TransactionInfoHandler } from "../src/utils/TransactionInfoHandler";
import type { MerchantRules } from "../src/utils/ITransactionInfoHandler";
import { ITransaction, TransactionType } from "../src/models/ITransaction";

describe("TransactionInfoHandler", () => {
  let handler: TransactionInfoHandler;

  // Deliberately shortest-first: longest-first precedence is the handler's job, not the caller's.
  const rules: MerchantRules = {
    patterns: [
      { pattern: "fnb", merchantName: "FNB" },
      { pattern: "uber", merchantName: "Uber" },
      { pattern: "checkers", merchantName: "Checkers" },
      { pattern: "uber eats", merchantName: "Uber Eats" },
      { pattern: "woolworths", merchantName: "Woolworths" },
      { pattern: "allan gray", merchantName: "Allan Gray" },
      { pattern: "checkershyper", merchantName: "Checkers" },
      { pattern: "new uber eats", merchantName: "Uber Eats" },
      { pattern: "credit", merchantName: "Credit Payments" },
      { pattern: "parkin", merchantName: "Parking" },
    ],
    defaultCategories: new Map([
      ["Checkers", "Groceries"],
      ["Woolworths", "Groceries"],
      ["Allan Gray", "Savings"],
      ["Uber Eats", "Dining Out"],
      ["Uber", "Transport"],
      ["Credit Payments", "Credit Payments"],
      ["Parking", "Parking"],
      // FNB deliberately absent: a bank does not determine the category.
    ]),
  };

  const makeTx = (overrides: Partial<ITransaction> = {}): ITransaction => ({
    Date: new Date(2026, 1, 10),
    Description: "",
    Amount: -100,
    Category: "",
    Merchant: "",
    Type: TransactionType.Expense,
    ...overrides,
  });

  beforeEach(() => {
    handler = new TransactionInfoHandler(rules);
  });

  describe("resolveMerchant", () => {
    it("should match a merchant pattern within a longer description", () => {
      expect(handler.resolveMerchant("WOOLWORTHS FOOD SANDTON")).toBe("Woolworths");
    });

    it("should match case-insensitively", () => {
      expect(handler.resolveMerchant("checkers hyper randburg")).toBe("Checkers");
      expect(handler.resolveMerchant("CHECKERS HYPER RANDBURG")).toBe("Checkers");
    });

    it("should return undefined when nothing matches", () => {
      expect(handler.resolveMerchant("some unknown corner shop")).toBeUndefined();
    });

    it("should resolve a merchant with a multi-word pattern", () => {
      expect(handler.resolveMerchant("payment to allan gray pty")).toBe("Allan Gray");
    });

    // Precedence used to come from JSON array order; the handler's length sort replaces it.
    it("should prefer the longest matching pattern", () => {
      expect(handler.resolveMerchant("NEW UBER EATS SANDTON")).toBe("Uber Eats");
      expect(handler.resolveMerchant("UBER EATS SANDTON")).toBe("Uber Eats");
      expect(handler.resolveMerchant("UBER TRIP SANDTON")).toBe("Uber");
    });

    it("should resolve a credit payment ahead of the shorter bank pattern", () => {
      expect(handler.resolveMerchant("FNB CREDIT CARD PAYMENT")).toBe("Credit Payments");
    });
  });

  describe("resolveCategory", () => {
    it("should short-circuit to Income when the transaction is already typed as Income", () => {
      const tx = makeTx({ Type: TransactionType.Income, Amount: 5000, Merchant: "Checkers" });

      expect(handler.resolveCategory(tx)).toBe("Income");
    });

    it("should resolve the category from the merchant defaults", () => {
      const tx = makeTx({ Merchant: "Checkers", Description: "card purchase" });

      expect(handler.resolveCategory(tx)).toBe("Groceries");
    });

    it("should set the transaction type to Savings when the merchant maps to Savings", () => {
      const tx = makeTx({ Merchant: "Allan Gray", Description: "debit order" });

      const category = handler.resolveCategory(tx);

      expect(category).toBe("Savings");
      expect(tx.Type).toBe(TransactionType.Savings);
    });

    it("should fall through for a merchant that has no default category", () => {
      const tx = makeTx({ Merchant: "FNB", Description: "zzz unknown payee qqq" });

      expect(handler.resolveCategory(tx)).toBe("Miscellaneous");
    });

    it("should fall back to matching a category name inside the description", () => {
      const tx = makeTx({ Merchant: "", Description: "monthly savings transfer" });

      const category = handler.resolveCategory(tx);

      expect(category).toBe("Savings");
      expect(tx.Type).toBe(TransactionType.Savings);
    });

    it.each(["rent", "RENTAL", "rental deposit May 2026"])(
      "should map '%s' to Utilities via the rent fallback",
      description => {
        const tx = makeTx({ Merchant: "", Description: description });

        expect(handler.resolveCategory(tx)).toBe("Utilities");
      },
    );

    it("should not treat 'rent' inside another word as rent", () => {
      const tx = makeTx({ Merchant: "", Description: "current account transfer" });

      expect(handler.resolveCategory(tx)).toBe("Miscellaneous");
    });

    it("should keep incoming rental income as Income", () => {
      const tx = makeTx({ Type: TransactionType.Income, Amount: 8000, Description: "rental income May 2026" });

      expect(handler.resolveCategory(tx)).toBe("Income");
    });

    it("should default to Miscellaneous when nothing else resolves", () => {
      const tx = makeTx({ Merchant: "", Description: "zzz totally unknown payee qqq" });

      expect(handler.resolveCategory(tx)).toBe("Miscellaneous");
    });

    it("should prefer the merchant defaults over the description fallback", () => {
      // description mentions "transport" but the merchant maps to Groceries
      const tx = makeTx({ Merchant: "Checkers", Description: "transport reimbursement" });

      expect(handler.resolveCategory(tx)).toBe("Groceries");
    });

    // Scan vocabulary is the merchant defaults, foreign-keyed to the category table.
    it("should only ever scan for categories that exist", () => {
      const tx = makeTx({ Merchant: "", Description: "gardening service sandton city" });

      expect(handler.resolveCategory(tx)).toBe("Miscellaneous");
    });

    it.each(["SANDTON CITY PARKIN", "Parking Fee 412752*0000 17 DEC", "PARKING ROSEBANK MALL"])(
      "should categorise '%s' as Parking",
      description => {
        const tx = makeTx({ Description: description, Merchant: handler.resolveMerchant(description) });

        expect(handler.resolveCategory(tx)).toBe("Parking");
      },
    );

    it.each(["SPAR PARKHURST", "HYDE PARK CORNER CAFE"])(
      "should not categorise the place name in '%s' as Parking",
      description => {
        const tx = makeTx({ Description: description, Merchant: handler.resolveMerchant(description) });

        expect(handler.resolveCategory(tx)).not.toBe("Parking");
      },
    );
  });
});
