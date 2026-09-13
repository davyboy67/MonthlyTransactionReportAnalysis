import { Bank, BANK_LABELS } from "../models/Bank";

export class ReportNotFoundError extends Error {
  constructor(date: Date) {
    super(`Report not found for date: ${date.toISOString()}`);
    this.name = "ReportNotFoundError";
  }
}

export class ReportNotSavedError extends Error {
  constructor(date: Date) {
    super(`Failed to save report for date: ${date.toISOString()}`);
    this.name = "ReportNotSavedError";
  }
}

const asDay = (date: Date): string =>
  date.toLocaleDateString("en-ZA", { day: "2-digit", month: "short", year: "numeric" });

export class EmptyStatementError extends Error {
  constructor(bank: Bank) {
    super(
      `No transactions could be read from this file using the ${BANK_LABELS[bank]} format. ` +
        "Check that you selected the bank the file was exported from, and that the file has not been edited."
    );
    this.name = "EmptyStatementError";
  }
}

export class MalformedStatementError extends Error {
  constructor(unreadable: number, total: number) {
    super(
      `${unreadable} of ${total} transaction rows in this file could not be read, so the report ` +
        "would be incomplete. Re-download the transaction history and upload it unmodified."
    );
    this.name = "MalformedStatementError";
  }
}

export class NoTransactionsInPeriodError extends Error {
  constructor(windowStart: Date, windowEnd: Date, fileStart: Date, fileEnd: Date) {
    super(
      `No transactions between ${asDay(windowStart)} and ${asDay(windowEnd)}. ` +
        `This file covers ${asDay(fileStart)} - ${asDay(fileEnd)}.`
    );
    this.name = "NoTransactionsInPeriodError";
  }
}
