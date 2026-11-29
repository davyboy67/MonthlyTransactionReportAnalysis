import { formatMonthLabel } from '@transaction-report/shared';
import { IconChevronLeft, IconChevronRight } from '@tabler/icons-react';
import { Icon } from '../../atoms/icon/Icon';
import { Tooltip } from '../../atoms/tooltip/Tooltip';

interface MonthNavProps {
  month: number;
  year: number;
  onNavigate: (delta: number) => void;
  disableNext?: boolean;
}

export function MonthNav({ month, year, onNavigate, disableNext }: MonthNavProps) {
  return (
    <div className="tab-month-nav">
      <Tooltip content="Previous month">
        <button className="tab-nav-btn" onClick={() => onNavigate(-1)} aria-label="Previous month">
          <Icon icon={IconChevronLeft} />
        </button>
      </Tooltip>
      <span className="tab-month-label">{formatMonthLabel(month, year)}</span>
      <Tooltip content="Next month">
        <button
          className="tab-nav-btn"
          onClick={() => onNavigate(1)}
          disabled={disableNext}
          aria-label="Next month"
        >
          <Icon icon={IconChevronRight} />
        </button>
      </Tooltip>
    </div>
  );
}
