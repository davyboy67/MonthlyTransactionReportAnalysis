import type { ReactNode } from 'react';
import { Surface } from '../../atoms/surface/Surface';
import './ChartCard.css';

interface ChartCardProps {
  title: string;
  description: string;
  /** The dates the chart covers, shown under it. */
  period?: string;
  /** Spans both columns of a ChartGrid. */
  wide?: boolean;
  /** Position in its row; later cards reveal a step after earlier ones. */
  revealIndex?: number;
  children: ReactNode;
}

export function ChartCard({ title, description, period, wide, revealIndex, children }: ChartCardProps) {
  return (
    <Surface className={`chart-card${wide ? ' chart-card--wide' : ''}`} reveal revealIndex={revealIndex}>
      <h2 className="chart-card__title">{title}</h2>
      <p className="chart-card__desc">{description}</p>
      {children}
      {period && <p className="chart-card__period">{period}</p>}
    </Surface>
  );
}

export function ChartGrid({ children }: { children: ReactNode }) {
  return <div className="chart-grid">{children}</div>;
}
