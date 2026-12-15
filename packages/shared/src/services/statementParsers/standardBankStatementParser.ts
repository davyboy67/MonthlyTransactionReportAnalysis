import {
  BankStatementParser,
  buildTransaction,
  collectTransactions,
  runningBalances,
  withBalances,
} from './bankStatementParser';

const TRANSACTION_RECORD = 'HIST';
const OPENING_RECORD = 'OPEN';
const CLOSING_RECORD = 'CLOSE';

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

function parseBalanceRecord(rows: string[][], record: string): number {
  return parseFloat(rows.find(row => row[2] === record)?.[3] ?? '');
}

export const parseStandardBankStatement: BankStatementParser = rows => {
  const transactions = collectTransactions(
    rows.filter(row => row[0] === TRANSACTION_RECORD),
    row =>
      buildTransaction(
        parseCompactDate(row[1] ?? ''),
        [row[4], row[5]].filter(Boolean).join(' '),
        parseFloat(row[3])
      )
  );
  const openingBalance = parseBalanceRecord(rows, OPENING_RECORD);
  const balances = runningBalances(openingBalance, transactions);
  const addsUp = balances[balances.length - 1] === parseBalanceRecord(rows, CLOSING_RECORD);

  return addsUp
    ? { transactions: withBalances(transactions, balances), openingBalance }
    : { transactions, openingBalance: null };
};
