import type { ComponentProps } from 'react';
import { ChartContainer, type ChartConfig } from '@/components/ui/chart';
import { useReveal } from '../../../hooks/useReveal';
import './ChartFrame.css';

interface ChartFrameProps {
  /** Text alternative for the whole chart. */
  label: string;
  height: number;
  config: ChartConfig;
  children: ComponentProps<typeof ChartContainer>['children'];
}

/**
 * Holds the chart's space and mounts it only once it scrolls into view, so its
 * entry animation plays where the reader can see it.
 */
export function ChartFrame({ label, height, config, children }: ChartFrameProps) {
  const { ref, revealed } = useReveal<HTMLDivElement>();

  return (
    <div ref={ref} role="img" aria-label={label} style={{ height }}>
      {revealed && (
        <ChartContainer config={config} className="chart-frame__canvas">
          {children}
        </ChartContainer>
      )}
    </div>
  );
}
