import { IconTrendingDown, IconTrendingUp } from '@tabler/icons-react';
import { Icon } from '../../atoms/icon/Icon';
import './ChartFooter.css';

export interface ChartFooterProps {
  headline: string;
  note: string;
  trend?: 'up' | 'down';
}

export function ChartFooter({ headline, note, trend }: ChartFooterProps) {
  return (
    <footer className="chart-footer">
      <p className="chart-footer__headline">
        {headline}
        {trend && <Icon icon={trend === 'up' ? IconTrendingUp : IconTrendingDown} size={16} />}
      </p>
      <p className="chart-footer__note">{note}</p>
    </footer>
  );
}
