import { useCallback, useEffect, useRef, useState } from 'react';
import {
  apiClient,
  formatMonthLabel,
  getIncomeSources,
  getTopCategories,
  isSpendingCategory,
  toApiError,
} from '@transaction-report/shared';
import type { Bank, CyclePayDays, IReportAnalysis, UserProfile } from '@transaction-report/shared';
import type { CategoryBreakdownItem, EditState, IMonthlySummary } from '../../../types';
import { CategorySummary } from '../../organisms/categorySummary';
import { MonthlyOverview } from '../../organisms/monthlyOverview';
import { TopCategories } from '../../organisms/topCategories/TopCategories';
import { IncomeBreakdown } from '../../organisms/incomeBreakdown/IncomeBreakdown';
import { DrawdownChart } from '../../organisms/drawdownChart/DrawdownChart';
import { FileUpload } from '../../molecules/fileUpload/fileUpload';
import { MetricCards } from '../../molecules/metricComponents/MetricCards';
import { ChartGrid } from '../../molecules/chartCard/ChartCard';
import { Tabs } from '../../atoms/tabs/Tabs';
import { Surface } from '../../atoms/surface/Surface';
import { AuthShell } from '../../molecules/authShell/AuthShell';
import { MonthNav } from '../../molecules/monthNav/MonthNav';
import { PayDayDialog } from '../../molecules/payDayDialog/PayDayDialog';
import { SettingsDialog } from '../../molecules/settingsDialog/SettingsDialog';
import { DeleteAccountDialog } from '../../molecules/deleteAccountDialog/DeleteAccountDialog';
import { FeedbackDialog } from '../../molecules/feedbackDialog/FeedbackDialog';
import { Toaster } from '../../atoms/toast/Toaster';
import { useCategoryName } from '../../../hooks/useCategoryName';
import { useInitialMonth } from '../../../hooks/useInitialMonth';
import { useMonthSelection } from '../../../hooks/useMonthSelection';
import type { MonthYear } from '../../../hooks/useMonthSelection';
import { BudgetTab } from '../../organisms/budgetTab/BudgetTab';
import { TrendAnalysisTab } from '../../organisms/trendAnalysisTab/TrendAnalysisTab';
import { TransactionsTab } from '../../organisms/transactionsTab/TransactionsTab';
import {
  IconChevronDown,
  IconLayoutDashboard,
  IconListDetails,
  IconLogout,
  IconMail,
  IconMessageCircle,
  IconSettings,
  IconTrash,
  IconTrendingUp,
  IconWallet,
} from '@tabler/icons-react';
import type { TablerIcon } from '@tabler/icons-react';
import { Icon } from '../../atoms/icon/Icon';
import { MetricRowSkeleton, ChartSkeleton } from '../../atoms/skeleton/Skeleton';
import { Button } from '../../atoms/button/Button';
import { Modal } from '../../atoms/modal/Modal';
import './dashboard.css';

type ActiveTab = 'overview' | 'budgets' | 'trends' | 'transactions';

const DASHBOARD_TABS: Array<{
  id: ActiveTab;
  label: string;
  shortLabel: string;
  icon: TablerIcon;
}> = [
  { id: 'overview', label: 'Report Overview', shortLabel: 'Overview', icon: IconLayoutDashboard },
  { id: 'budgets', label: 'Budgets', shortLabel: 'Budgets', icon: IconWallet },
  { id: 'trends', label: 'Trend Analysis', shortLabel: 'Trends', icon: IconTrendingUp },
  {
    id: 'transactions',
    label: 'Transactions',
    shortLabel: 'Transactions',
    icon: IconListDetails,
  },
];

interface DashboardProps {
  profile: UserProfile | null;
  onProfileChanged: () => void;
}

export function Dashboard(props: DashboardProps) {
  const initialMonth = useInitialMonth();

  if (!initialMonth) {
    return (
      <AuthShell>
        <p className="auth-card__subtitle">Loading your report…</p>
      </AuthShell>
    );
  }

  return <DashboardContent {...props} initialMonth={initialMonth} />;
}

function DashboardContent({
  profile,
  onProfileChanged,
  initialMonth,
}: DashboardProps & { initialMonth: MonthYear }) {
  const selection = useMonthSelection(initialMonth);
  const categoryName = useCategoryName();
  const { month: selectedMonth, year: selectedYear, isCurrentMonth: isOnCurrentMonth } = selection;

  const [reportAnalysis, setReportAnalysis] = useState<IReportAnalysis | null>(null);
  const [previousClosingBalance, setPreviousClosingBalance] = useState<number | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [menuOpen, setMenuOpen] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showDeleteAccount, setShowDeleteAccount] = useState(false);
  const [showFeedback, setShowFeedback] = useState(false);
  const [emailingReport, setEmailingReport] = useState(false);
  const [emailResult, setEmailResult] = useState<{
    month: number;
    year: number;
    error: string | null;
  } | null>(null);
  const [pending, setPending] = useState<{ file: File; payDays: CyclePayDays | null } | null>(
    null
  );
  const uploadRequest = useRef(0);
  const [uploadError, setUploadError] = useState<string | null>(null);
  // Bumped when a tab mutates the month's transactions, so the report below refetches.
  const [reportRefresh, setReportRefresh] = useState(0);
  const [editState, setEditState] = useState<EditState>('clean');
  const [pendingLeave, setPendingLeave] = useState<(() => void) | null>(null);
  const closeLeaveDialog = useCallback(() => setPendingLeave(null), []);
  const accountRef = useRef<HTMLDivElement>(null);
  // Outlives the menu items, so it is where focus returns when a dialog closes.
  const accountButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onMouseDown = (event: globalThis.MouseEvent) => {
      if (!accountRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  useEffect(() => {
    if (editState === 'clean') return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [editState]);

  useEffect(() => {
    if (!pendingLeave || editState !== 'clean') return;
    setPendingLeave(null);
    pendingLeave();
  }, [pendingLeave, editState]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setUploadError(null);
    uploadRequest.current++;

    apiClient
      .getReportForMonth(selectedMonth, selectedYear)
      .then(response => {
        if (!cancelled) {
          setReportAnalysis(response.ReportAnalysis);
          setPreviousClosingBalance(response.PreviousClosingBalance ?? null);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setReportAnalysis(null);
          setError("Could not load this month's report. Check your connection and try again.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedMonth, selectedYear, reportRefresh]);

  const handleFileSelected = async (file: File) => {
    const request = ++uploadRequest.current;
    setUploadError(null);
    try {
      const payDays = await apiClient.getPayDays(selectedMonth, selectedYear);
      if (request === uploadRequest.current) setPending({ file, payDays });
    } catch {
      if (request !== uploadRequest.current) return;
      setUploadError("Could not load this month's pay dates. Refresh the page and try again.");
    }
  };

  const handleConfirmUpload = async (payDays: CyclePayDays, bank: Bank) => {
    const file = pending?.file;
    setPending(null);
    if (!file) return;

    try {
      setLoading(true);
      setUploadError(null);

      const response = await apiClient.processStatementFile(
        file,
        selectedMonth,
        selectedYear,
        payDays,
        bank
      );

      if (!response?.ReportAnalysis) {
        throw new Error('Failed to process file');
      }

      setReportRefresh(n => n + 1);
    } catch (err) {
      setLoading(false);
      console.error('Error processing file:', err);
      const message = toApiError(err).error;
      setUploadError(
        message ??
          'We could not read that file. Check it is a CSV exported from your bank, then try again.'
      );
    }
  };

  const handleEmailReport = async () => {
    const month = selectedMonth;
    const year = selectedYear;
    setEmailingReport(true);
    setEmailResult(null);
    try {
      await apiClient.emailReport(month, year);
      setEmailResult({ month, year, error: null });
    } catch (err) {
      const message = toApiError(err).error;
      setEmailResult({
        month,
        year,
        error: message ?? 'Could not email the report. Try again later.',
      });
    } finally {
      setEmailingReport(false);
    }
  };

  const emailResultForMonth =
    emailResult?.month === selectedMonth && emailResult.year === selectedYear ? emailResult : null;

  const guardLeave = (action: () => void) => {
    if (editState === 'clean') action();
    else setPendingLeave(() => action);
  };

  const handleTabChange = (tab: ActiveTab) => {
    if (tab === activeTab) return;
    guardLeave(() => {
      uploadRequest.current++;
      setActiveTab(tab);
    });
  };

  const guardedSelection = {
    ...selection,
    navigate: (delta: number) => guardLeave(() => selection.navigate(delta)),
  };

  const renderMonthNav = () => (
    <Surface className="dashboard__month-nav">
      <MonthNav
        month={selectedMonth}
        year={selectedYear}
        onNavigate={selection.navigate}
        disableNext={isOnCurrentMonth}
      />
      {profile?.canEmailReports && reportAnalysis && (
        <>
          <Button variant="ghost" onClick={handleEmailReport} disabled={emailingReport}>
            <Icon icon={IconMail} />
            {emailingReport ? 'Sending…' : 'Email this report'}
          </Button>
          {emailResultForMonth &&
            (emailResultForMonth.error ? (
              <span className="tab-error-text" role="alert">
                {emailResultForMonth.error}
              </span>
            ) : (
              <span className="dashboard__email-status" role="status">
                Sent to your email address
              </span>
            ))}
        </>
      )}
    </Surface>
  );

  const renderOverviewTab = () => {
    if (loading) {
      return (
        <>
          <MetricRowSkeleton />
          <ChartGrid>
            <ChartSkeleton />
            <ChartSkeleton />
          </ChartGrid>
          <ChartSkeleton />
        </>
      );
    }

    if (error) {
      return (
        <>
          {renderMonthNav()}
          <Surface>
            <div className="tab-state-block">
              <p className="tab-error-text" role="alert">
                {error}
              </p>
              <Button onClick={() => setReportRefresh(n => n + 1)}>Try again</Button>
            </div>
          </Surface>
        </>
      );
    }

    if (!reportAnalysis) {
      return (
        <>
          {renderMonthNav()}
          <Surface className="dashboard__upload">
            <p className="dashboard__upload-title">
              {isOnCurrentMonth
                ? 'Upload your transaction history file to get started'
                : `No report for ${formatMonthLabel(selectedMonth, selectedYear)}`}
            </p>
            <FileUpload onFileUploaded={handleFileSelected} acceptedFileTypes=".csv" />
            {uploadError && (
              <p className="tab-error-text" role="alert">
                {uploadError}
              </p>
            )}
          </Surface>
        </>
      );
    }

    const reportDate = new Date(reportAnalysis.Date);
    const monthlySummary: IMonthlySummary = {
      month: formatMonthLabel(reportDate.getMonth() + 1, reportDate.getFullYear()),
      totalIncome: reportAnalysis.TotalIncome,
      totalExpenses: reportAnalysis.TotalExpenses,
      totalSavings: reportAnalysis.TotalSavings,
    };

    const categorySummaries: CategoryBreakdownItem[] =
      reportAnalysis.CategorySummaries?.filter(
        summary => isSpendingCategory(summary.CategoryName)
      ).map(summary => ({
        name: categoryName(summary.CategoryName),
        expenditure: summary.TotalAmount,
      })) || [];

    const topCategories = getTopCategories(reportAnalysis.CategorySummaries ?? []).map(
      category => ({ ...category, categoryName: categoryName(category.categoryName) })
    );
    const incomeSources = getIncomeSources(reportAnalysis.CategorySummaries ?? []);

    return (
      <>
        {renderMonthNav()}

        <MetricCards
          totalIncome={reportAnalysis.TotalIncome}
          totalExpenses={reportAnalysis.TotalExpenses}
          totalSavings={reportAnalysis.TotalSavings}
          closingBalance={reportAnalysis.ClosingBalance ?? null}
        />

        <Surface className="dashboard__upload">
          <p className="dashboard__upload-title">
            Overwrite this month&apos;s report with another transaction history file
          </p>
          <FileUpload onFileUploaded={handleFileSelected} acceptedFileTypes=".csv" />
          {uploadError && (
              <p className="tab-error-text" role="alert">
                {uploadError}
              </p>
            )}
        </Surface>

        <ChartGrid>
          <MonthlyOverview summary={monthlySummary} />
          <CategorySummary summaries={categorySummaries} revealIndex={1} />
        </ChartGrid>

        <DrawdownChart
          report={reportAnalysis}
          previousClosingBalance={previousClosingBalance}
          month={selectedMonth}
          year={selectedYear}
        />

        <IncomeBreakdown sources={incomeSources} />

        <TopCategories categories={topCategories} />
      </>
    );
  };

  const renderBudgetsTab = () => (
    <BudgetTab
      selection={guardedSelection}
      reportAnalysis={reportAnalysis ?? undefined}
      reportFailed={error !== null}
      onRetryReport={() => setReportRefresh(n => n + 1)}
      onEditStateChange={setEditState}
    />
  );

  const renderTrendsTab = () => <TrendAnalysisTab />;

  const renderTransactionsTab = () => (
    <TransactionsTab
      selection={guardedSelection}
      onCategoriesSaved={() => setReportRefresh(n => n + 1)}
      onEditStateChange={setEditState}
    />
  );

  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <main className="dashboard" id="main">
        <div className="dashboard__topbar">
          <span className="dashboard__wordmark">BudgetWise</span>
          <Tabs tabs={DASHBOARD_TABS} activeTab={activeTab} onTabChange={handleTabChange} />
          <div className="dashboard__account" ref={accountRef}>
            {profile && (
              <button
                ref={accountButtonRef}
                className="dashboard__user"
                onClick={() => setMenuOpen(open => !open)}
                aria-expanded={menuOpen}
                aria-controls="account-menu"
                aria-label={`Account menu for ${profile.firstName} ${profile.lastName}`}
              >
                <span className="dashboard__user-avatar" aria-hidden="true">
                  {profile.firstName.charAt(0)}
                </span>
                <span className="dashboard__user-name">
                  {profile.firstName} {profile.lastName}
                </span>
                <Icon icon={IconChevronDown} className="dashboard__user-caret" size={14} />
              </button>
            )}
            {menuOpen && (
              <div className="dashboard__menu" id="account-menu">
                {profile?.canEmailReports && (
                  <button
                    onClick={() => {
                      setMenuOpen(false);
                      setShowSettings(true);
                    }}
                  >
                    <Icon icon={IconSettings} />
                    Settings
                  </button>
                )}
                {profile?.canSendFeedback && (
                  <button
                    onClick={() => {
                      setMenuOpen(false);
                      setShowFeedback(true);
                    }}
                  >
                    <Icon icon={IconMessageCircle} />
                    Send feedback
                  </button>
                )}
                <button
                  onClick={() => {
                    setMenuOpen(false);
                    accountButtonRef.current?.focus();
                    guardLeave(() => apiClient.logout());
                  }}
                >
                  <Icon icon={IconLogout} />
                  Log out
                </button>
                {profile?.canDeleteAccount && (
                  <button
                    onClick={() => {
                      setMenuOpen(false);
                      setShowDeleteAccount(true);
                    }}
                  >
                    <Icon icon={IconTrash} />
                    Delete account
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {DASHBOARD_TABS.map(tab =>
          activeTab === tab.id ? (
            <div
              key={tab.id}
              id={`tabpanel-${tab.id}`}
              role="tabpanel"
              aria-labelledby={`tab-${tab.id}`}
              tabIndex={0}
              className="dashboard__panel"
            >
              {tab.id === 'overview' && renderOverviewTab()}
              {tab.id === 'budgets' && renderBudgetsTab()}
              {tab.id === 'trends' && renderTrendsTab()}
              {tab.id === 'transactions' && renderTransactionsTab()}
            </div>
          ) : null
        )}

        {pending && (
          <PayDayDialog
            month={selectedMonth}
            year={selectedYear}
            fileName={pending.file.name}
            initial={pending.payDays}
            replacesReport={reportAnalysis !== null}
            onConfirm={handleConfirmUpload}
            onCancel={() => setPending(null)}
          />
        )}

        {pendingLeave && editState !== 'clean' && (
          <Modal
            title={editState === 'saving' ? 'Saving your changes' : 'Leave without saving?'}
            onClose={closeLeaveDialog}
          >
            <p className="modal-note">
              {editState === 'saving'
                ? 'You will move on as soon as they are saved.'
                : 'Your unsaved changes will be lost.'}
            </p>
            <div className="modal-actions">
              <Button variant="ghost" onClick={closeLeaveDialog}>
                Keep editing
              </Button>
              {editState === 'unsaved' && (
                <Button onClick={() => setEditState('clean')}>Leave without saving</Button>
              )}
            </div>
          </Modal>
        )}

        {showDeleteAccount && (
          <DeleteAccountDialog
            returnFocusTo={accountButtonRef}
            onClose={() => setShowDeleteAccount(false)}
          />
        )}

        {showSettings && profile && (
          <SettingsDialog
            canEmailReports={profile.canEmailReports}
            email={profile.email}
            pendingEmail={profile.pendingEmail}
            onEmailChangeRequested={onProfileChanged}
            returnFocusTo={accountButtonRef}
            onClose={() => setShowSettings(false)}
          />
        )}

        {showFeedback && (
          <FeedbackDialog onClose={() => setShowFeedback(false)} returnFocusTo={accountButtonRef} />
        )}
      </main>
      <Toaster />
    </>
  );
}
