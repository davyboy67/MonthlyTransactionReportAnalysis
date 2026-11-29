import { useState } from 'react';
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
  onConfirm,
  onCancel,
}: PayDayDialogProps) {
  const [previousInput, setPreviousInput] = useState(String(initial?.previousMonth ?? ''));
  const [targetInput, setTargetInput] = useState(String(initial?.targetMonth ?? ''));
  const [bank, setBank] = useState<Bank>(Bank.FNB);

  const previousMonth = Number(previousInput);
  const targetMonth = Number(targetInput);
  const previousDate = new Date(year, month - 2, 1);
  const start = payDateInMonth(year, month - 2, previousMonth);
  const nextPay = payDateInMonth(year, month - 1, targetMonth);
  const end = new Date(nextPay.getFullYear(), nextPay.getMonth(), nextPay.getDate() - 1);

  const valid = (day: number) => Number.isInteger(day) && day >= 1 && day <= 31;
  const canConfirm = valid(previousMonth) && valid(targetMonth);

  return (
    <Modal title={`Report for ${formatMonthLabel(month, year)}`} onClose={onCancel}>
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
          onClick={() => onConfirm({ previousMonth, targetMonth }, bank)}
        >
          Upload
        </Button>
      </div>
    </Modal>
  );
}
