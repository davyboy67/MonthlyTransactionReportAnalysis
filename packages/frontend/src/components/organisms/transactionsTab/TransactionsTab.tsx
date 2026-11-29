import { useEffect, useState, useCallback } from 'react';
import type { CSSProperties } from 'react';
import {
  apiClient,
  formatZar,
  formatMonthLabel,
  formatShortDate,
} from '@transaction-report/shared';
import type {
  CategoryDefinition,
  IReportAnalysis,
  ITransaction,
} from '@transaction-report/shared';
import { Surface } from '../../atoms/surface/Surface';
import { Select } from '../../atoms/select/Select';
import { Tooltip } from '../../atoms/tooltip/Tooltip';
import { Badge } from '../../atoms/badge/Badge';
import { TableSkeleton } from '../../atoms/skeleton/Skeleton';
import { MonthNav } from '../../molecules/monthNav/MonthNav';
import type { MonthSelection } from '../../../hooks/useMonthSelection';
import { Button } from '../../atoms/button/Button';
import './TransactionsTab.css';

interface TransactionsTabProps {
  selection: MonthSelection;
  onCategoriesSaved?: () => void;
}

export function TransactionsTab({ selection, onCategoriesSaved }: TransactionsTabProps) {
  const { month, year, isCurrentMonth } = selection;
  const [report, setReport] = useState<IReportAnalysis | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingChanges, setPendingChanges] = useState<Map<number, string>>(new Map());
  const [categories, setCategories] = useState<CategoryDefinition[]>([]);

  const fetchReport = useCallback(async (m: number, y: number) => {
    setLoading(true);
    setError(null);
    setPendingChanges(new Map());
    try {
      const res = await apiClient.getReportForMonth(m, y);
      setReport(res.ReportAnalysis);
    } catch {
      setError('Failed to load transactions');
      setReport(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchReport(month, year);
  }, [month, year, fetchReport]);

  useEffect(() => {
    apiClient
      .getCategories()
      .then(setCategories)
      .catch(() => setError('Failed to load categories'));
  }, []);

  const handleCategoryChange = (transaction: ITransaction, newCategory: string) => {
    if (transaction.id == null) return;
    const id = transaction.id;
    setPendingChanges(prev => {
      const next = new Map(prev);
      if (newCategory === transaction.Category) {
        next.delete(id);
      } else {
        next.set(id, newCategory);
      }
      return next;
    });
  };

  const handleSave = async () => {
    if (pendingChanges.size === 0) return;
    setSaving(true);
    setError(null);
    try {
      const updates = [...pendingChanges.entries()].map(([id, category]) => ({ id, category }));
      await apiClient.updateTransactionCategories(updates);
      await fetchReport(month, year);
      onCategoriesSaved?.();
    } catch {
      setError('Failed to save changes');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = () => {
    setPendingChanges(new Map());
  };

  const hasPendingChanges = pendingChanges.size > 0;

  const allTransactions: ITransaction[] = report?.CategorySummaries.flatMap(cs => cs.Transactions) ?? [];
  const longestCategoryName = Math.max(0, ...categories.map(cat => cat.displayName.length));

  return (
    <div
      className="transactions-tab"
      style={{ '--category-chars': longestCategoryName } as CSSProperties}
    >
      <Surface className="tab-header">
        <MonthNav
          month={month}
          year={year}
          onNavigate={selection.navigate}
          disableNext={isCurrentMonth}
        />

        <div className="tab-actions">
          {hasPendingChanges && (
            <Badge tone="warning">
              {pendingChanges.size} unsaved change{pendingChanges.size !== 1 ? 's' : ''}
            </Badge>
          )}
          <Button
            variant="ghost"
            onClick={handleReset}
            disabled={!hasPendingChanges || saving}
          >
            Reset
          </Button>
          <Button
            onClick={handleSave}
            disabled={!hasPendingChanges || saving}
          >
            {saving ? 'Saving…' : 'Save Changes'}
          </Button>
        </div>
      </Surface>

      {error && (
        <div className="transactions-tab__error" role="alert">
          {error}
        </div>
      )}

      {loading ? (
        <Surface>
          <TableSkeleton rows={8} />
        </Surface>
      ) : !report || allTransactions.length === 0 ? (
        <Surface><div className="tab-state-block">
          No transactions found for {formatMonthLabel(month, year)}.
        </div></Surface>
      ) : (
        report.CategorySummaries
          .filter(cs => cs.Transactions.length > 0)
          .map(cs => (
            <Surface key={cs.CategoryName} className="transactions-tab__group" reveal>
              <div className="transactions-tab__group-header">
                <span className="transactions-tab__group-name">{cs.CategoryName}</span>
                <span className="transactions-tab__group-total">{formatZar(cs.TotalAmount)}</span>
              </div>
              <table className="transactions-tab__table">
                {/* One table per category, so each needs its own accessible
                    name. Without this a screen reader announces several
                    identical "Date Description Amount Category" tables. */}
                <caption className="visually-hidden">
                  {cs.CategoryName} transactions, {formatZar(cs.TotalAmount)} total
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Date</th>
                    <th scope="col">Description</th>
                    <th scope="col" className="transactions-tab__cell--amount">Amount</th>
                    <th scope="col">Category</th>
                  </tr>
                </thead>
                <tbody>
                  {cs.Transactions.map((t, idx) => {
                    const transactionId = t.id;
                    const isPending = transactionId != null && pendingChanges.has(transactionId);
                    const currentCategory = (transactionId != null ? pendingChanges.get(transactionId) : undefined) ?? t.Category;
                    return (
                      <tr key={transactionId ?? idx} className={isPending ? 'transactions-tab__row--changed' : ''}>
                        <td className="transactions-tab__cell--date">{formatShortDate(t.Date)}</td>
                        <Tooltip content={t.Description} onlyWhenTruncated>
                          <td className="transactions-tab__cell--desc">{t.Description}</td>
                        </Tooltip>
                        <td className="transactions-tab__cell--amount">{formatZar(t.Amount)}</td>
                        <td className="transactions-tab__cell--category">
                          <Select
                            className={`transactions-tab__select${isPending ? ' transactions-tab__select--changed' : ''}`}
                            value={currentCategory}
                            aria-label={`Category for ${t.Description}`}
                            onChange={e => handleCategoryChange(t, e.target.value)}
                          >
                            {categories.map(cat => (
                              <option key={cat.name} value={cat.name}>{cat.displayName}</option>
                            ))}
                          </Select>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </Surface>
          ))
      )}
    </div>
  );
}
