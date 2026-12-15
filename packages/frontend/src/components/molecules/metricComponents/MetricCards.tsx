import { formatRand } from '@transaction-report/shared';
import { StatPill } from '../statPill/StatPill';
import { CountUp } from '../../atoms/countUp/CountUp';
import { useReveal } from '../../../hooks/useReveal';
import './MetricCards.css';

interface MetricCardsProps {
  totalIncome: number;
  totalExpenses: number;
  totalSavings: number;
  closingBalance: number | null;
}

export function MetricCards({
  totalIncome,
  totalExpenses,
  totalSavings,
  closingBalance,
}: MetricCardsProps) {
  const { ref, revealed } = useReveal<HTMLDListElement>();

  const savingsPercent = totalIncome > 0 ? Math.round((totalSavings / totalIncome) * 100) : 0;

  const money = (n: number) => (
    <CountUp value={n} format={value => formatRand(value, 2)} active={revealed} />
  );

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
      {closingBalance !== null && (
        <StatPill
          label="Closing Balance"
          value={money(closingBalance)}
          tone={closingBalance >= 0 ? 'income' : 'expenses'}
        />
      )}
    </dl>
  );
}
