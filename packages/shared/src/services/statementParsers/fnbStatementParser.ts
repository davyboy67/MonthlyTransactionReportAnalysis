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
  const openingBalance = roundCents(printedBalances[oldest] - transactions[oldest].Amount);
  const expectedBalances = runningBalances(openingBalance, [...transactions].reverse()).reverse();
  const addsUp = printedBalances.every((balance, i) => balance === expectedBalances[i]);

  return addsUp
    ? { transactions: withBalances(transactions, printedBalances), openingBalance }
    : { transactions, openingBalance: null };
};
