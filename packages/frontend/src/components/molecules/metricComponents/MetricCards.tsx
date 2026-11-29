import { formatZar } from '@transaction-report/shared';
import { StatPill } from '../statPill/StatPill';
import { CountUp } from '../../atoms/countUp/CountUp';
import { useReveal } from '../../../hooks/useReveal';
import './MetricCards.css';

interface MetricCardsProps {
  totalIncome: number;
  totalExpenses: number;
  totalSavings: number;
}

export function MetricCards({ totalIncome, totalExpenses, totalSavings }: MetricCardsProps) {
  const { ref, revealed } = useReveal<HTMLDListElement>();

  // Savings is excluded on purpose: money set aside is not a shortfall.
  const netPosition = totalIncome - totalExpenses;
  const savingsPercent = totalIncome > 0 ? Math.round((totalSavings / totalIncome) * 100) : 0;
  const netPercent = totalIncome > 0 ? Math.round((Math.abs(netPosition) / totalIncome) * 100) : 0;

  const money = (n: number) => <CountUp value={n} format={formatZar} active={revealed} />;

  const netPositive = netPosition >= 0;

  return (
    <dl className="metric-cards" ref={ref} data-reveal>
      <StatPill label="Total Income" value={money(totalIncome)} tone="income" />
      <StatPill
        label="Total Expenses"
        value={money(totalExpenses)}
        tone="expenses"
        hint="What you spent this month. Money moved to savings is not an expense, so it is left out."
      />
      <StatPill
        label="Actual Savings"
        value={money(totalSavings)}
        subtitle={`${savingsPercent}% of income saved`}
        tone="savings"
        hint="Money you moved into savings or investments this month."
      />
      <StatPill
        label="Net Position"
        value={money(Math.abs(netPosition))}
        subtitle={`${netPositive ? '+' : '-'}${netPercent}% of income`}
        tone={netPositive ? 'income' : 'expenses'}
        hint="Income minus expenses. Savings are not subtracted, because that money is still yours."
      />
    </dl>
  );
}
