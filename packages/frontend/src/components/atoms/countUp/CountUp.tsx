import { useCountUp } from '../../../hooks/useCountUp';

interface CountUpProps {
  value: number;
  format: (value: number) => string;
  /** Starts counting when true, e.g. once the figure scrolls into view. */
  active: boolean;
}

export function CountUp({ value, format, active }: CountUpProps) {
  return <>{format(useCountUp(value, active))}</>;
}
