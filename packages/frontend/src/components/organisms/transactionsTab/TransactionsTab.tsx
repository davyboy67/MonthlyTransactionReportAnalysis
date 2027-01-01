import { useEffect, useState, useCallback } from 'react';
import type { CSSProperties } from 'react';
import {
  apiClient,
  categoryDisplayName,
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
import { showToast } from '../../atoms/toast/toastStore';
import { MonthNav } from '../../molecules/monthNav/MonthNav';
import type { MonthSelection } from '../../../hooks/useMonthSelection';
import { Button } from '../../atoms/button/Button';
import type { EditState } from '../../../types';
import './TransactionsTab.css';

interface TransactionsTabProps {
  selection: MonthSelection;
  onCategoriesSaved?: () => void;
  onEditStateChange: (state: EditState) => void;
}

export function TransactionsTab({
  selection,
  onCategoriesSaved,
  onEditStateChange,
}: TransactionsTabProps) {
  const { month, year, isCurrentMonth } = selection;
  const [report, setReport] = useState<IReportAnalysis | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [pendingChanges, setPendingChanges] = useState<Map<number, string>>(new Map());
  const [categories, setCategories] = useState<CategoryDefinition[]>([]);
  const [reload, setReload] = useState(0);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');

  useEffect(() => {
    setReport(null);
  }, [month, year]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setLoadFailed(false);
    setPendingChanges(new Map());

    apiClient
      .getReportForMonth(month, year)
      .then(res => {
        if (!cancelled) setReport(res.ReportAnalysis);
      })
      .catch(() => {
        if (cancelled) return;
        setLoadFailed(true);
        setReport(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [month, year, reload]);

  const loadCategories = useCallback(() => {
    apiClient
      .getCategories()
      .then(setCategories)
      .catch(() => setError('Failed to load categories'));
  }, []);

  useEffect(() => {
    loadCategories();
  }, [loadCategories]);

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
      const saved = await apiClient.updateTransactionCategories(updates);
      if (saved === updates.length) {
        showToast('success', `${saved} change${saved !== 1 ? 's' : ''} saved`);
      } else {
        showToast(
          'error',
          `${saved} of ${updates.length} changes saved. This month's transactions were replaced after you opened them, so make the other changes again.`
        );
      }
      setReport(
        current =>
          current && {
            ...current,
            CategorySummaries: current.CategorySummaries.map(cs => ({
              ...cs,
              Transactions: cs.Transactions.map(t => ({
                ...t,
                Category: pendingChanges.get(t.id!) ?? t.Category,
              })),
            })),
          }
      );
      setPendingChanges(new Map());
      setReload(n => n + 1);
      onCategoriesSaved?.();
    } catch {
      setError('Failed to save changes');
    } finally {
      setSaving(false);
    }
  };

  const handleRetry = () => {
    setReload(n => n + 1);
    loadCategories();
  };

  const handleReset = () => {
    setPendingChanges(new Map());
    setError(null);
  };

  const hasPendingChanges = pendingChanges.size > 0;

  const editState = saving ? 'saving' : hasPendingChanges ? 'unsaved' : 'clean';

  useEffect(() => {
    onEditStateChange(editState);
    return () => onEditStateChange('clean');
  }, [editState, onEditStateChange]);

  const clearFilters = () => {
    setSearch('');
    setCategoryFilter('');
  };

  const groups = (report?.CategorySummaries ?? []).filter(cs => cs.Transactions.length > 0);
  const searchText = search.trim().toLowerCase();
  const visibleGroups = groups
    .filter(cs => !categoryFilter || cs.CategoryName === categoryFilter)
    .map(cs => {
      const transactions = cs.Transactions.filter(t =>
        `${t.Description} ${t.Merchant ?? ''}`.toLowerCase().includes(searchText)
      );
      return {
        category: cs.CategoryName,
        name: categoryDisplayName(categories, cs.CategoryName),
        transactions,
        total: transactions.reduce((sum, t) => sum + t.Amount, 0),
      };
    })
    .filter(group => group.transactions.length > 0);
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

        <div className="transactions-tab__filters">
          <Select
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={e => setCategoryFilter(e.target.value)}
          >
            <option value="">All categories</option>
            {categories.map(cat => (
              <option key={cat.name} value={cat.name}>
                {cat.displayName}
              </option>
            ))}
          </Select>
          <input
            type="search"
            className="transactions-tab__search"
            placeholder="Search descriptions"
            aria-label="Search transactions by description"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
      </Surface>

      {error && !hasPendingChanges && (
        <div className="transactions-tab__error" role="alert">
          {error}
        </div>
      )}

      {loading && !report ? (
        <Surface>
          <TableSkeleton rows={8} />
        </Surface>
      ) : loadFailed ? (
        <Surface>
          <div className="tab-state-block">
            <p className="tab-error-text" role="alert">
              Could not load this month's transactions. Check your connection and try again.
            </p>
            <Button onClick={handleRetry}>Try again</Button>
          </div>
        </Surface>
      ) : groups.length === 0 ? (
        <Surface><div className="tab-state-block">
          No transactions found for {formatMonthLabel(month, year)}.
        </div></Surface>
      ) : visibleGroups.length === 0 ? (
        <Surface>
          <div className="tab-state-block">
            <p>No transactions match your search in {formatMonthLabel(month, year)}.</p>
            <Button variant="ghost" onClick={clearFilters}>
              Clear search and filter
            </Button>
          </div>
        </Surface>
      ) : (
        visibleGroups.map(group => (
            <Surface key={group.category} className="transactions-tab__group" reveal>
              <div className="transactions-tab__group-header">
                <span className="transactions-tab__group-name">{group.name}</span>
                <span className="transactions-tab__group-total">{formatZar(group.total)}</span>
              </div>
              <table className="transactions-tab__table">
                {/* One table per category, so each needs its own accessible
                    name. Without this a screen reader announces several
                    identical "Date Description Amount Category" tables. */}
                <caption className="visually-hidden">
                  {group.name} transactions, {formatZar(group.total)} total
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
                  {group.transactions.map((t, idx) => {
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

      {hasPendingChanges && (
        <Surface className="transactions-tab__save-bar">
          <Badge tone="warning">
            {pendingChanges.size} unsaved change{pendingChanges.size !== 1 ? 's' : ''}
          </Badge>
          {error && (
            <span className="tab-error-text" role="alert">
              {error}
            </span>
          )}
          <div className="tab-actions">
            <Button variant="ghost" onClick={handleReset} disabled={saving}>
              Reset
            </Button>
            <Button onClick={handleSave} disabled={saving}>
              {saving ? 'Saving…' : 'Save Changes'}
            </Button>
          </div>
        </Surface>
      )}
    </div>
  );
}
