export enum ReportSendPeriod {
  StartOfMonth = 1,
  EndOfMonth = 2,
}

export const REPORT_SEND_PERIOD_OPTIONS = [
  { id: ReportSendPeriod.StartOfMonth, label: 'Beginning of the month' },
  { id: ReportSendPeriod.EndOfMonth, label: 'End of the month' },
];

export function isReportSendPeriod(value: unknown): value is ReportSendPeriod {
  return REPORT_SEND_PERIOD_OPTIONS.some(option => option.id === value);
}
