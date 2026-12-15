import { Bank } from "../models/Bank";
import { StatementDataObject } from "./statementExtractionService";
import { ParsedStatement } from "./statementParsers/bankStatementParser";

export interface IStatementExtractionService {
  extractCsvContents(filePath: string, fileBuffer?: Buffer): Promise<string[][]>;
  parseStatement(data: string[][], bank: Bank): Promise<ParsedStatement>;
  getStatementData(object: StatementDataObject): Promise<string[][]>;
}
