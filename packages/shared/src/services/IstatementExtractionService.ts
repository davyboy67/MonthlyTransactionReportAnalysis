import { Bank } from "../models/Bank";
import { ITransaction } from "../models/ITransaction";
import { StatementDataObject } from "./statementExtractionService";

export interface IStatementExtractionService {
  extractCsvContents(filePath: string, fileBuffer?: Buffer): Promise<string[][]>;
  getStatementData(object: StatementDataObject): Promise<string[][]>;
  compileTransactionList(data: string[][], bank: Bank): Promise<ITransaction[]>;
}
