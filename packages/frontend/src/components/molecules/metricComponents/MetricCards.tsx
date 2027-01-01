import { formatRand, roundCents } from '@transaction-report/shared';
import { StatPill } from '../statPill/StatPill';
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
  const { ref } = useReveal<HTMLDListElement>();

  const savingsPercent = totalIncome > 0 ? Math.round((totalSavings / totalIncome) * 100) : 0;
  const left = roundCents(totalIncome - totalExpenses - totalSavings);

  return (
    <dl className="metric-cards" ref={ref} data-reveal>
      <StatPill
        label="Left after spending and savings"
        value={formatRand(left, 2)}
        tone={left >= 0 ? 'income' : 'expenses'}
      />
      <StatPill label="Total Income" value={formatRand(totalIncome, 2)} tone="income" />
      <StatPill
        label="Total Expenses"
        value={formatRand(totalExpenses, 2)}
        tone="expenses"
        hint="What you spent this month. Money moved to savings is not an expense, so it is left out."
      />
      <StatPill
        label="Actual Savings"
        value={formatRand(totalSavings, 2)}
        subtitle={`${savingsPercent}% of income saved`}
        tone="savings"
        hint="Money you moved into savings or investments this month."
      />
      {closingBalance !== null && (
        <StatPill
          label="Closing Balance"
          value={formatRand(closingBalance, 2)}
          tone={closingBalance >= 0 ? 'income' : 'expenses'}
        />
      )}
    </dl>
  );
}
