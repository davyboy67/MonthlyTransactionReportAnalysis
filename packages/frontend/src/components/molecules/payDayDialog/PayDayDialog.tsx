import { useCallback, useState } from 'react';
import {
  BANK_OPTIONS,
  Bank,
  formatMonthLabel,
  formatLongDate,
  formatMonthName,
  payDateInMonth,
} from '@transaction-report/shared';
import type { CyclePayDays } from '@transaction-report/shared';
import { Modal } from '../../atoms/modal/Modal';
import { Select } from '../../atoms/select/Select';
import { Button } from '../../atoms/button/Button';

interface PayDayDialogProps {
  month: number;
  year: number;
  fileName: string;
  initial: CyclePayDays | null;
  replacesReport: boolean;
  onConfirm: (payDays: CyclePayDays, bank: Bank) => void;
  onCancel: () => void;
}

function formatDay(date: Date): string {
  return formatLongDate(date);
}

export function PayDayDialog({
  month,
  year,
  fileName,
  initial,
  replacesReport,
  onConfirm,
  onCancel,
}: PayDayDialogProps) {
  const [previousInput, setPreviousInput] = useState(String(initial?.previousMonth ?? ''));
  const [targetInput, setTargetInput] = useState(String(initial?.targetMonth ?? ''));
  const [bank, setBank] = useState<Bank>(Bank.FNB);
  const [confirmingReplace, setConfirmingReplace] = useState(false);
  const backToForm = useCallback(() => setConfirmingReplace(false), []);

  const previousMonth = Number(previousInput);
  const targetMonth = Number(targetInput);
  const previousDate = new Date(year, month - 2, 1);
  const start = payDateInMonth(year, month - 2, previousMonth);
  const nextPay = payDateInMonth(year, month - 1, targetMonth);
  const end = new Date(nextPay.getFullYear(), nextPay.getMonth(), nextPay.getDate() - 1);

  const valid = (day: number) => Number.isInteger(day) && day >= 1 && day <= 31;
  const canConfirm = valid(previousMonth) && valid(targetMonth);

  const monthLabel = formatMonthLabel(month, year);
  const upload = () => onConfirm({ previousMonth, targetMonth }, bank);

  return (
    <Modal
      title={confirmingReplace ? `Replace the ${monthLabel} report?` : `Report for ${monthLabel}`}
      onClose={confirmingReplace ? backToForm : onCancel}
    >
      {confirmingReplace ? (
        <>
          <p className="modal-note">
            {monthLabel} already has a report. Uploading {fileName} deletes its transactions and
            replaces them with the ones in this file. Any category changes you made for that month
            will be lost. This cannot be undone.
          </p>
          <div className="modal-actions">
            <Button variant="ghost" onClick={backToForm}>
              Go back
            </Button>
            <Button onClick={upload}>Replace report</Button>
          </div>
        </>
      ) : (
        <>
          <label className="modal-field">
            <span>Bank</span>
            <Select value={bank} onChange={event => setBank(event.target.value as Bank)}>
              {BANK_OPTIONS.map(option => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </Select>
          </label>
          <label className="modal-field">
            <span>Pay day in {formatMonthName(previousDate.getMonth() + 1)}</span>
            <input
              type="number"
              min={1}
              max={31}
              value={previousInput}
              onChange={event => setPreviousInput(event.target.value)}
            />
          </label>
          <label className="modal-field">
            <span>Pay day in {formatMonthName(month)}</span>
            <input
              type="number"
              min={1}
              max={31}
              value={targetInput}
              onChange={event => setTargetInput(event.target.value)}
            />
          </label>

          <p className="modal-note">
            {canConfirm ? (
              <>
                Covering {formatDay(start)} → {formatDay(end)} from {fileName}
              </>
            ) : (
              'Enter both pay days (1–31).'
            )}
          </p>

          <div className="modal-actions">
            <Button variant="ghost" onClick={onCancel}>
              Cancel
            </Button>
            <Button
              disabled={!canConfirm}
              onClick={() => (replacesReport ? setConfirmingReplace(true) : upload())}
            >
              Upload
            </Button>
          </div>
        </>
      )}
    </Modal>
  );
}
