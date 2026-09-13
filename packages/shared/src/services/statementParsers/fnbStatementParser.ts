import { utils } from '../../utils/utils';
import { BankStatementParser, buildTransaction, collectTransactions } from './bankStatementParser';

const HEADER_ROWS = 7;

export const parseFnbStatement: BankStatementParser = rows =>
  collectTransactions(utils.filterCsvData(rows, HEADER_ROWS), row =>
    buildTransaction(new Date(row[0]), row[3] ?? '', parseFloat(row[1]))
  );
