import type { ReactNode } from 'react';
import { Surface } from '../../atoms/surface/Surface';
import { ChartFooter, type ChartFooterProps } from '../chartFooter/ChartFooter';
import './ChartCard.css';

interface ChartCardProps {
  title: string;
  description: string;
  /** The one-line conclusion under the chart. */
  takeaway?: ChartFooterProps;
  /** Spans both columns of a ChartGrid. */
  wide?: boolean;
  /** Position in its row; later cards reveal a step after earlier ones. */
  revealIndex?: number;
  children: ReactNode;
}

export function ChartCard({ title, description, takeaway, wide, revealIndex, children }: ChartCardProps) {
  return (
    <Surface className={`chart-card${wide ? ' chart-card--wide' : ''}`} reveal revealIndex={revealIndex}>
      <h2 className="chart-card__title">{title}</h2>
      <p className="chart-card__desc">{description}</p>
      {children}
      {takeaway && <ChartFooter {...takeaway} />}
    </Surface>
  );
}

export function ChartGrid({ children }: { children: ReactNode }) {
  return <div className="chart-grid">{children}</div>;
}
