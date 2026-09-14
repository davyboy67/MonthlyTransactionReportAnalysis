import fs from "fs";
import path from "path";
import { Bank } from "../models/Bank";
import { IStatementExtractionService } from "./IstatementExtractionService";
import { ITransaction } from "../models/ITransaction";
import { getBankStatementParser } from "./statementParsers/bankParserRegistry";


export type StatementDataObject = {
  filePath: string;
  fileBuffer: Buffer;
};

export class StatementExtractionService implements IStatementExtractionService {

  statementObject?: StatementDataObject;

  private async getCsvFile(): Promise<string> {
    const inputsDir =  path.join(__dirname, "../inputs");
    const files = await fs.readdirSync(inputsDir);
    const csvFile = files.find((file) => file.endsWith(".csv"));

    if (!csvFile) {
      throw new Error("No CSV file found in inputs folder");
    }

    return path.join(inputsDir, csvFile);
  }

  async extractCsvContents(filePath: string, fileBuffer?: Buffer): Promise<string[][]> {
    let fileContent = "";

    if (fileBuffer) {
      fileContent = fileBuffer.toString("utf-8");
    }
    else {
        fileContent = await fs.readFileSync(filePath, "utf-8");
    }
    
    const lines = fileContent.trim().split("\n");
    const data = lines.map((line) =>
      line.split(",").map((cell) => cell.trim())
    );

    return data;
  }

  async getStatementData(object: StatementDataObject): Promise<string[][]> {
    if (object?.filePath) {
      return this.extractCsvContents(object.filePath);
    }
    if (object?.fileBuffer) {
      return this.extractCsvContents("", object.fileBuffer);
    }
    return [];
  }

  async compileTransactionList(data: string[][], bank: Bank): Promise<ITransaction[]> {
    return getBankStatementParser(bank)(data);
  }
}
