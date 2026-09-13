export enum Bank {
  FNB = 'FNB',
  StandardBank = 'StandardBank',
}

export const BANK_LABELS: Record<Bank, string> = {
  [Bank.FNB]: 'FNB',
  [Bank.StandardBank]: 'Standard Bank',
};

export const BANK_OPTIONS = Object.values(Bank).map(id => ({ id, label: BANK_LABELS[id] }));

export function isBank(value: unknown): value is Bank {
  return typeof value === 'string' && (Object.values(Bank) as string[]).includes(value);
}
