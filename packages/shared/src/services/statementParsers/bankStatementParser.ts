import { ITransaction, TransactionType } from '../../models/ITransaction';
import { MalformedStatementError } from '../../requestResponseModels/errorModels';
import { roundCents } from '../../insights/transactionAnalysis';

export interface ParsedStatement {
  transactions: ITransaction[];
  openingBalance: number | null;
}

export type BankStatementParser = (rows: string[][]) => ParsedStatement;

export function buildTransaction(
  date: Date,
  description: string,
  amount: number
): ITransaction | undefined {
  if (Number.isNaN(date.getTime()) || Number.isNaN(amount)) {
    return undefined;
  }

  date.setHours(0, 0, 0, 0);

  return {
    Date: date,
    Description: description,
    Amount: amount,
    Category: '',
    Merchant: '',
    Type: TransactionType.Expense,
  };
}

export function collectTransactions(
  rows: string[][],
  toTransaction: (row: string[]) => ITransaction | undefined
): ITransaction[] {
  const transactions: ITransaction[] = [];
  let unreadable = 0;

  for (const row of rows) {
    const transaction = toTransaction(row);
    if (transaction) {
      transactions.push(transaction);
    } else {
      unreadable++;
    }
  }

  if (unreadable > 0 && transactions.length > 0) {
    throw new MalformedStatementError(unreadable, rows.length);
  }

  return transactions;
}

export function runningBalances(openingBalance: number, oldestFirst: ITransaction[]): number[] {
  let balance = openingBalance;
  return oldestFirst.map(t => {
    balance = roundCents(balance + t.Amount);
    return balance;
  });
}

export function withBalances(transactions: ITransaction[], balances: number[]): ITransaction[] {
  return transactions.map((t, i) => ({ ...t, BalanceAfter: balances[i] }));
}
