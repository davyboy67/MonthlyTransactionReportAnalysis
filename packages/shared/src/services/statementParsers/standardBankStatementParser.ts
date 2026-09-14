import { BankStatementParser, buildTransaction, collectTransactions } from './bankStatementParser';

const TRANSACTION_RECORD = 'HIST';

const COMPACT_DATE = /^\d{8}$/;

function parseCompactDate(value: string): Date {
  if (!COMPACT_DATE.test(value)) {
    return new Date(NaN);
  }

  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(4, 6));
  const day = Number(value.slice(6));
  const date = new Date(year, month - 1, day);

  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return new Date(NaN);
  }

  return date;
}

export const parseStandardBankStatement: BankStatementParser = rows =>
  collectTransactions(
    rows.filter(row => row[0] === TRANSACTION_RECORD),
    row =>
      buildTransaction(
        parseCompactDate(row[1] ?? ''),
        [row[4], row[5]].filter(Boolean).join(' '),
        parseFloat(row[3])
      )
  );
