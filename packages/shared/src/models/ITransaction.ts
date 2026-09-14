
export interface ITransaction {
  id?: number;
  Date: Date;
  Description: string;
  Amount: number;
  Category: string;
  Merchant?: string;
  Type: TransactionType;
}

export enum TransactionType {
  Income = "Income",
  Expense = "Expense",
  Savings = "Savings"
}