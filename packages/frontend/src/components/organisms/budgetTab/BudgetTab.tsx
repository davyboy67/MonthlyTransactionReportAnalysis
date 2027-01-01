import { useEffect, useMemo, useRef, useState } from 'react';
import {
  apiClient,
  buildDefaultBudgetCategories,
  formatMonthLabel,
  formatZar,
} from '@transaction-report/shared';
import type { CategoryDefinition } from '@transaction-report/shared';
import type { IBudget, IBudgetCategory, IReportAnalysis } from '@transaction-report/shared';
import { BudgetTable } from '../budgetTable/BudgetTable';
import { Surface } from '../../atoms/surface/Surface';
import { TableSkeleton } from '../../atoms/skeleton/Skeleton';
import { MonthNav } from '../../molecules/monthNav/MonthNav';
import { StatPill } from '../../molecules/statPill/StatPill';
import { Badge } from '../../atoms/badge/Badge';
import { toMonthYear } from '../../../hooks/useMonthSelection';
import type { MonthSelection } from '../../../hooks/useMonthSelection';
import { Button } from '../../atoms/button/Button';
import { showToast } from '../../atoms/toast/toastStore';
import type { EditState } from '../../../types';
import './BudgetTab.css';

interface BudgetTabProps {
  selection: MonthSelection;
  reportAnalysis?: IReportAnalysis;
  reportFailed: boolean;
  onRetryReport: () => void;
  onEditStateChange: (state: EditState) => void;
}

const fmt = (n: number) => formatZar(n);

export function BudgetTab({
  selection,
  reportAnalysis,
  reportFailed,
  onRetryReport,
  onEditStateChange,
}: BudgetTabProps) {
  const { month: selectedMonth, year: selectedYear, isPastMonth: readOnly } = selection;
  const currentMonth = toMonthYear(new Date());
  const [savedCategories, setCategories] = useState<IBudgetCategory[]>([]);
  const [loadedCategories, setLoadedCategories] = useState<IBudgetCategory[]>([]);
  const [categoryDefinitions, setCategoryDefinitions] = useState<CategoryDefinition[]>([]);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    apiClient
      .getCategories()
      .then(setCategoryDefinitions)
      .catch(() => setSaveError('Failed to load categories'));
  }, [reload]);

  // Derived, not stored: falling back to defaults before the category list loads would be empty.
  const categories =
    savedCategories.length > 0 ? savedCategories : buildDefaultBudgetCategories(categoryDefinitions);
  const [budgetId, setBudgetId] = useState(0);
  const [usePreviousBudget, setUsePreviousBudget] = useState(false);
  const previousBudgetRequest = useRef(0);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  const incomeCategory = categories.find(c => c.category_name === 'Income');
  const expenseCategories = categories.filter(c => c.category_name !== 'Income');
  const anticipatedIncome = incomeCategory?.amount ?? 0;

  const loadedAmounts = new Map(loadedCategories.map(c => [c.category_id, c.amount]));
  const hasUnsavedChanges =
    !isLoading &&
    !loadFailed &&
    categories.some(c => c.amount !== (loadedAmounts.get(c.category_id) ?? 0));

  const editState = isSaving ? 'saving' : hasUnsavedChanges ? 'unsaved' : 'clean';

  useEffect(() => {
    onEditStateChange(editState);
    return () => onEditStateChange('clean');
  }, [editState, onEditStateChange]);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    setLoadFailed(false);
    setSaveError(null);
    setUsePreviousBudget(false);
    previousBudgetRequest.current++;

    apiClient
      .getBudgetForMonth(selectedMonth, selectedYear)
      .then(response => {
        if (cancelled) return;
        setCategories(response.budget.categories);
        setLoadedCategories(response.budget.categories);
        setBudgetId(response.budget.budget_id);
      })
      .catch(() => {
        if (cancelled) return;
        setLoadFailed(true);
        setCategories([]);
        setBudgetId(0);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedMonth, selectedYear, reload]);

  const actuals = useMemo<Record<string, number> | undefined>(() => {
    if (!reportAnalysis?.CategorySummaries) return undefined;
    const reportDate = new Date(reportAnalysis.Date);
    if (reportDate.getMonth() + 1 !== selectedMonth || reportDate.getFullYear() !== selectedYear)
      return undefined;
    return Object.fromEntries(
      reportAnalysis.CategorySummaries.map(s => [s.CategoryName, s.TotalAmount])
    );
  }, [reportAnalysis, selectedMonth, selectedYear]);

  const actualIncome = actuals ? (reportAnalysis!.TotalIncome ?? 0) : undefined;

  // Use actual income when report is loaded; otherwise fall back to anticipated for immediate feedback
  const effectiveIncome = actualIncome ?? (anticipatedIncome > 0 ? anticipatedIncome : undefined);

  const totalBudgeted = expenseCategories.reduce((sum, c) => sum + c.amount, 0);
  const vsIncomePercent =
    effectiveIncome && effectiveIncome > 0
      ? Math.round((totalBudgeted / effectiveIncome) * 100)
      : undefined;
  const unallocated = effectiveIncome !== undefined ? effectiveIncome - totalBudgeted : undefined;

  // Edits go through the derived list: `savedCategories` is empty until a budget loads, and
  // mapping over an empty array would drop the edit.
  const handleAmountChange = (categoryId: number, amount: number) => {
    setCategories(categories.map(c => (c.category_id === categoryId ? { ...c, amount } : c)));
  };

  const handleAnticipatedIncomeChange = (value: number) => {
    if (!incomeCategory) return;
    handleAmountChange(incomeCategory.category_id, value);
  };

  const handleUsePreviousBudget = async (checked: boolean) => {
    const request = ++previousBudgetRequest.current;
    setUsePreviousBudget(checked);
    if (!checked) {
      setCategories(loadedCategories);
      return;
    }
    setSaveError(null);
    try {
      const response = await apiClient.getLatestBudget();
      if (request !== previousBudgetRequest.current) return;
      if (response.budget?.categories) {
        setCategories(
          categories.map(cat => {
            const prev_cat = response.budget!.categories.find(
              p => p.category_name === cat.category_name
            );
            return prev_cat ? { ...cat, amount: prev_cat.amount } : cat;
          })
        );
      }
    } catch {
      if (request !== previousBudgetRequest.current) return;
      setUsePreviousBudget(false);
      setSaveError('Could not load the previous budget. Try again.');
    }
  };

  const handleSave = async () => {
    setIsSaving(true);
    setSaveError(null);
    try {
      const budget: IBudget = {
        budget_id: budgetId,
        // Placeholder only — the server overwrites this with the authenticated
        // user's id from the JWT. The client value is never trusted.
        user_id: 0,
        budget_month: new Date(Date.UTC(selectedYear, selectedMonth - 1, 1)),
        notes: null,
        created_at: new Date(),
        updated_at: null,
        categories,
      };
      await apiClient.saveOrUpdateBudget(budget);
      showToast('success', `${formatMonthLabel(selectedMonth, selectedYear)} budget saved`);
      setLoadedCategories(categories);
      setReload(n => n + 1);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Failed to save budget');
    } finally {
      setIsSaving(false);
    }
  };

  const handleRetry = () => {
    setReload(n => n + 1);
    if (reportFailed) onRetryReport();
  };

  if (loadFailed) {
    return (
      <div className="budget-tab">
        <Surface className="tab-header">
          <MonthNav month={selectedMonth} year={selectedYear} onNavigate={selection.navigate} />
        </Surface>
        <Surface>
          <div className="tab-state-block">
            <p className="tab-error-text" role="alert">
              Could not load this month's budget. Check your connection and try again.
            </p>
            <Button onClick={handleRetry}>Try again</Button>
          </div>
        </Surface>
      </div>
    );
  }

  return (
    <div className="budget-tab">
      <Surface className="tab-header">
        {/* No forward clamp — budgets can be planned for future months. */}
        <MonthNav month={selectedMonth} year={selectedYear} onNavigate={selection.navigate} />

        <div className="budget-tab__income-field">
          <label className="budget-tab__income-label" htmlFor="anticipated-income">
            Anticipated Income
          </label>
          {readOnly ? (
            <span className="budget-tab__income-static">{fmt(anticipatedIncome)}</span>
          ) : (
            <div className="budget-tab__income-input-wrap">
              <span className="budget-tab__income-prefix">R</span>
              <input
                className="budget-tab__income-input"
                type="number"
                id="anticipated-income"
                inputMode="decimal"
                autoComplete="off"
                min={0}
                step={100}
                value={anticipatedIncome || ''}
                placeholder="0.00"
                disabled={isLoading}
                onChange={e => handleAnticipatedIncomeChange(parseFloat(e.target.value) || 0)}
              />
            </div>
          )}
          {actualIncome !== undefined && (
            <Badge tone="income">Actual: {fmt(actualIncome)}</Badge>
          )}
        </div>

        {!readOnly && (
          <label className="budget-tab__prev-label">
            <input
              type="checkbox"
              checked={usePreviousBudget}
              disabled={isLoading}
              onChange={e => handleUsePreviousBudget(e.target.checked)}
            />
            Use previous budget
          </label>
        )}

        <div className="tab-actions">
          {hasUnsavedChanges && <Badge tone="warning">Unsaved changes</Badge>}
          {saveError && (
            <span className="tab-error-text" role="alert">
              {saveError}
            </span>
          )}
          {readOnly ? (
            <>
              <Badge tone="warning">Read only, month has ended</Badge>
              <Button
                variant="ghost"
                onClick={() => selection.setMonthYear(currentMonth.month, currentMonth.year)}
              >
                Go to {formatMonthLabel(currentMonth.month, currentMonth.year)}
              </Button>
            </>
          ) : (
            <Button
              onClick={handleSave}
              disabled={isSaving || isLoading}
            >
              {isSaving ? 'Saving…' : budgetId > 0 ? 'Update Budget' : 'Save Budget'}
            </Button>
          )}
        </div>
      </Surface>

      <dl className="budget-tab__summary">
        <StatPill
          label="Total Budgeted"
          value={fmt(totalBudgeted)}
          tone="savings"
          hint="The budgets for every spending category, added together."
        />
        <StatPill
          label={`vs ${actualIncome !== undefined ? 'Actual' : 'Anticipated'} Income`}
          value={vsIncomePercent !== undefined ? `${vsIncomePercent}%` : '—'}
          subtitle={vsIncomePercent === undefined ? 'Set anticipated income above' : undefined}
          tone={vsIncomePercent !== undefined ? 'income' : undefined}
          hint="Your total budget as a share of income: actual income once the statement is uploaded, otherwise your anticipated income. Above 100% means you have budgeted more than you earn."
        />
        <StatPill
          label="Unallocated"
          value={unallocated !== undefined ? fmt(Math.abs(unallocated)) : '—'}
          subtitle={
            unallocated === undefined
              ? 'Set anticipated income above'
              : unallocated < 0
                ? 'Over-budgeted'
                : undefined
          }
          tone={unallocated === undefined ? undefined : unallocated < 0 ? 'expenses' : 'income'}
          hint="Income not yet given to a budget category. If your budgets add up to more than your income, this shows how far over you are."
        />
      </dl>

      {reportFailed && (
        <p className="tab-error-text" role="alert">
          Actual spending could not be loaded.
        </p>
      )}

      {isLoading ? (
        <Surface>
          <TableSkeleton rows={8} />
        </Surface>
      ) : (
        <BudgetTable
          categories={expenseCategories}
          categoryDefinitions={categoryDefinitions}
          actuals={actuals}
          readOnly={readOnly}
          onChange={handleAmountChange}
        />
      )}
    </div>
  );
}
