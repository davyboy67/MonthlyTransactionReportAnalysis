import { utils } from '../../utils/utils';
import { roundCents } from '../../insights/transactionAnalysis';
import {
  BankStatementParser,
  buildTransaction,
  collectTransactions,
  runningBalances,
  withBalances,
} from './bankStatementParser';

const HEADER_ROWS = 7;

export const parseFnbStatement: BankStatementParser = rows => {
  const newestFirstRows = utils.filterCsvData(rows, HEADER_ROWS);
  const transactions = collectTransactions(newestFirstRows, row =>
    buildTransaction(new Date(row[0]), row[3] ?? '', parseFloat(row[1]))
  );
  if (transactions.length === 0) {
    return { transactions, openingBalance: null };
  }

  const oldest = transactions.length - 1;
  const printedBalances = newestFirstRows.map(row => parseFloat(row[2]));
  // FNB lists purchases it has not processed yet first, and prints their balance as 0.
  const newestProcessed = printedBalances.findIndex(balance => balance !== 0);
  const openingBalance = roundCents(printedBalances[oldest] - transactions[oldest].Amount);
  const expectedBalances = runningBalances(openingBalance, [...transactions].reverse()).reverse();
  const addsUp =
    newestProcessed !== -1 &&
    printedBalances.every((balance, i) => i < newestProcessed || balance === expectedBalances[i]);

  return addsUp
    ? { transactions: withBalances(transactions, expectedBalances), openingBalance }
    : { transactions, openingBalance: null };
};
