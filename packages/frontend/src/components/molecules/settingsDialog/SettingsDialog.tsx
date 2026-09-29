import { useEffect, useState } from 'react';
import { apiClient, REPORT_SEND_PERIOD_OPTIONS } from '@transaction-report/shared';
import type { ReportConfig, ReportSendPeriod } from '@transaction-report/shared';
import { Modal } from '../../atoms/modal/Modal';
import './SettingsDialog.css';

interface SettingsDialogProps {
  returnFocusTo?: React.RefObject<HTMLElement | null>;
  payDay: number;
  canEmailReports: boolean;
  onSaved: (payDay: number) => void;
  onClose: () => void;
}

export function SettingsDialog({
  payDay,
  canEmailReports,
  onSaved,
  onClose,
  returnFocusTo,
}: SettingsDialogProps) {
  const [value, setValue] = useState(payDay);
  const [savedReportConfig, setSavedReportConfig] = useState<ReportConfig | null>(null);
  const [reportConfig, setReportConfig] = useState<ReportConfig | null>(null);
  const [loadingReportConfig, setLoadingReportConfig] = useState(canEmailReports);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!canEmailReports) return;
    let cancelled = false;
    apiClient
      .getReportConfig()
      .then(config => {
        if (cancelled) return;
        setSavedReportConfig(config);
        setReportConfig(config);
      })
      .catch(() => {
        if (!cancelled) setError('Could not load your report email settings');
      })
      .finally(() => {
        if (!cancelled) setLoadingReportConfig(false);
      });
    return () => {
      cancelled = true;
    };
  }, [canEmailReports]);

  const valid = value >= 1 && value <= 31;
  const reportConfigChanged =
    reportConfig?.autoSend !== savedReportConfig?.autoSend ||
    reportConfig?.sendPeriod !== savedReportConfig?.sendPeriod;

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      const profile = await apiClient.updateSettings(value);
      onSaved(profile.payDay);
      if (reportConfig && reportConfigChanged) {
        await apiClient.updateReportConfig(reportConfig);
      }
      onClose();
    } catch {
      setError('Could not save your settings');
      setSaving(false);
    }
  };

  return (
    <Modal title="Settings" onClose={onClose} returnFocusTo={returnFocusTo}>
      <label className="modal-field">
        <span>Pay day of the month</span>
        <input
          type="number"
          min={1}
          max={31}
          value={value}
          onChange={event => setValue(Number(event.target.value))}
        />
      </label>

      <p className="modal-note">Used as the default when a month has no pay day of its own.</p>

      {reportConfig && (
        <div className="settings-dialog__reports">
          <label className="modal-field">
            <span>Email me last month&apos;s report every month</span>
            <input
              type="checkbox"
              className="settings-dialog__checkbox"
              checked={reportConfig.autoSend}
              onChange={event => setReportConfig({ ...reportConfig, autoSend: event.target.checked })}
            />
          </label>

          <label className="modal-field">
            <span>When to send it</span>
            <select
              value={reportConfig.sendPeriod}
              disabled={!reportConfig.autoSend}
              onChange={event =>
                setReportConfig({
                  ...reportConfig,
                  sendPeriod: Number(event.target.value) as ReportSendPeriod,
                })
              }
            >
              {REPORT_SEND_PERIOD_OPTIONS.map(option => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>

          <p className="modal-note">
            Sent at 08:00 on the 1st or the last day of the month. If last month&apos;s statement
            isn&apos;t uploaded by then, that month&apos;s email is skipped.
          </p>
        </div>
      )}

      {error && (
        <div className="tab-error-text settings-dialog__error" role="alert">
          {error}
        </div>
      )}

      <div className="modal-actions">
        <button className="tab-ghost-btn" onClick={onClose} disabled={saving}>
          Cancel
        </button>
        <button
          className="tab-primary-btn"
          onClick={handleSave}
          disabled={!valid || saving || loadingReportConfig}
        >
          {saving ? 'Saving…' : 'Save'}
        </button>
      </div>
    </Modal>
  );
}
