import { Bank } from '../../models/Bank';
import { BankStatementParser } from './bankStatementParser';
import { parseFnbStatement } from './fnbStatementParser';
import { parseStandardBankStatement } from './standardBankStatementParser';

const parsers: Record<Bank, BankStatementParser> = {
  [Bank.FNB]: parseFnbStatement,
  [Bank.StandardBank]: parseStandardBankStatement,
};

export function getBankStatementParser(bank: Bank): BankStatementParser {
  return parsers[bank];
}
