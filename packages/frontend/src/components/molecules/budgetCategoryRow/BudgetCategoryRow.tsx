import { formatZar } from "@transaction-report/shared";
import { IconAlertTriangleFilled } from "@tabler/icons-react";
import { Icon } from "../../atoms/icon/Icon";
import { Badge } from "../../atoms/badge/Badge";
import { ProgressBar } from "../../atoms/progressBar/ProgressBar";
import "./BudgetCategoryRow.css";

interface BudgetCategoryRowProps {
  displayName: string;
  amount: number;
  actual?: number;
  readOnly?: boolean;
  onChange: (amount: number) => void;
}

export function BudgetCategoryRow({
  displayName,
  amount,
  actual,
  readOnly,
  onChange,
}: BudgetCategoryRowProps) {
  const hasActual = actual !== undefined;
  const noBudgetSet = amount === 0;
  const diff = hasActual && !noBudgetSet ? amount - actual : undefined;
  const progress = hasActual && amount > 0 ? actual / amount : 0;
  const isOver = diff !== undefined && diff < 0;

  return (
    <tr className="budget-row">
      <th scope="row" className="budget-row__name">
        {displayName}
      </th>

      <td className="budget-row__budget">
        {readOnly ? (
          <span className="budget-row__amount">{formatZar(amount)}</span>
        ) : (
          <input
            className="budget-row__input"
            type="number"
            inputMode="decimal"
            autoComplete="off"
            min={0}
            step={1}
            value={amount}
            aria-label={`Budget for ${displayName}`}
            onChange={(e) => onChange(Math.max(0, Number(e.target.value)))}
          />
        )}
      </td>

      <td className="budget-row__actual" data-tone={isOver ? "expenses" : undefined}>
        {isOver && (
          <span className="budget-row__actual-flag">
            <Icon icon={IconAlertTriangleFilled} size={13} />
            <span className="visually-hidden">Over budget:</span>
          </span>
        )}
        {hasActual ? formatZar(actual!) : <span className="budget-row__no-data">No data</span>}
      </td>

      <td
        className="budget-row__diff"
        data-tone={isOver ? "expenses" : diff !== undefined ? "income" : undefined}
      >
        {diff !== undefined
          ? `${diff >= 0 ? "+" : "-"}${formatZar(Math.abs(diff))}`
          : <span className="budget-row__no-data">{noBudgetSet ? "No budget set" : "No data"}</span>}
      </td>

      <td className="budget-row__bar">
        {hasActual && !noBudgetSet ? (
          <div className="budget-row__bar-wrap">
            <ProgressBar value={progress} label={`${displayName} budget usage`} />
            {/* Over-budget was previously signalled by the bar turning red and
                nothing else. Green and red at these luminances converge under
                deuteranopia, so the state needs a non-colour channel too. */}
            {isOver && (
              <Badge tone="expenses" className="budget-row__over-pill">
                <Icon icon={IconAlertTriangleFilled} size={13} />
                Over
              </Badge>
            )}
          </div>
        ) : (
          <span className="budget-row__no-data">—</span>
        )}
      </td>
    </tr>
  );
}
