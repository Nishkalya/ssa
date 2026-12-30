import React, { useEffect, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Info,
  Lock,
  Mail,
  Plus,
  RefreshCw,
  Save,
  Send,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import {
  EmailAlertMode,
  TallyHistorySettings,
  TallyHistoryStateResponse,
} from '../types/tallyHistory';
import {
  flushTallyHistoryDigest,
  retryTallyHistoryFailedEmails,
  saveTallyHistorySettings,
  sendTallyHistoryTestEmail,
  triggerTallyHistoryArchive,
} from '../utils/tallyHistoryClient';
import { ERPUser } from '../types/erp';

interface TallyHistorySettingsPanelProps {
  settings: TallyHistorySettings;
  archivedCount: number;
  queuedEmailCount: number;
  pendingDigestCount: number;
  isAdmin: boolean;
  currentUser?: ERPUser | null;
  onStateUpdated: (next: TallyHistoryStateResponse) => void;
  onNotify?: (type: 'success' | 'warning' | 'info', message: string) => void;
}

export const TallyHistorySettingsPanel: React.FC<TallyHistorySettingsPanelProps> = ({
  settings,
  archivedCount,
  queuedEmailCount,
  pendingDigestCount,
  isAdmin,
  currentUser,
  onStateUpdated,
  onNotify,
}) => {
  const [syncIntervalMinutes, setSyncIntervalMinutes] = useState(settings.syncIntervalMinutes);
  const [highRiskAmountThreshold, setHighRiskAmountThreshold] = useState(
    String(settings.highRiskAmountThreshold)
  );
  const [highRiskOlderThanDays, setHighRiskOlderThanDays] = useState(
    String(settings.highRiskOlderThanDays)
  );
  const [emailEnabled, setEmailEnabled] = useState(settings.emailEnabled);
  const [emailMode, setEmailMode] = useState<EmailAlertMode>(settings.emailMode);
  const [recipients, setRecipients] = useState<string[]>(settings.recipients);
  const [newRecipient, setNewRecipient] = useState('');
  const [erpBaseUrl, setErpBaseUrl] = useState(
    settings.erpBaseUrl || (typeof window !== 'undefined' ? window.location.origin : '')
  );

  // SMTP fields (password is never pre-populated from server)
  const [smtpHost, setSmtpHost] = useState(settings.smtp.host);
  const [smtpPort, setSmtpPort] = useState(String(settings.smtp.port || 587));
  const [smtpUsername, setSmtpUsername] = useState(settings.smtp.username);
  const [smtpPassword, setSmtpPassword] = useState('');
  const [smtpSenderName, setSmtpSenderName] = useState(settings.smtp.senderName);
  const [smtpSenderAddress, setSmtpSenderAddress] = useState(settings.smtp.senderAddress);
  const [smtpTls, setSmtpTls] = useState(settings.smtp.tls);

  const [testRecipient, setTestRecipient] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isSendingTest, setIsSendingTest] = useState(false);
  const [isQueueBusy, setIsQueueBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  useEffect(() => {
    setSyncIntervalMinutes(settings.syncIntervalMinutes);
    setHighRiskAmountThreshold(String(settings.highRiskAmountThreshold));
    setHighRiskOlderThanDays(String(settings.highRiskOlderThanDays));
    setEmailEnabled(settings.emailEnabled);
    setEmailMode(settings.emailMode);
    setRecipients(settings.recipients);
    setErpBaseUrl(
      settings.erpBaseUrl || (typeof window !== 'undefined' ? window.location.origin : '')
    );
    setSmtpHost(settings.smtp.host);
    setSmtpPort(String(settings.smtp.port || 587));
    setSmtpUsername(settings.smtp.username);
    setSmtpSenderName(settings.smtp.senderName);
    setSmtpSenderAddress(settings.smtp.senderAddress);
    setSmtpTls(settings.smtp.tls);
  }, [settings]);

  if (!isAdmin) {
    return (
      <div
        className="p-6 text-center max-w-md mx-auto"
        data-testid="history-settings-admin-locked"
      >
        <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto mb-3">
          <Lock className="w-5 h-5" />
        </div>
        <h3 className="text-sm font-bold text-slate-900">Admin Access Required</h3>
        <p className="mt-1 text-xs text-slate-500">
          Sync interval, high-risk thresholds, email recipients, and SMTP credentials can only be
          managed by users with the Admin role.
        </p>
      </div>
    );
  }

  const handleAddRecipient = () => {
    const entries = newRecipient
      .split(/[,;\s]+/)
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (entries.length === 0) return;
    const valid = entries.filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e));
    if (valid.length === 0) {
      setFeedback({ type: 'error', text: 'Please enter a valid email address.' });
      return;
    }
    const merged = Array.from(new Set([...recipients, ...valid]));
    setRecipients(merged);
    setNewRecipient('');
    setFeedback(null);
  };

  const handleRemoveRecipient = (email: string) => {
    setRecipients((prev) => prev.filter((r) => r !== email));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setFeedback(null);
    try {
      const res = await saveTallyHistorySettings(
        {
          syncIntervalMinutes,
          highRiskAmountThreshold: Number(highRiskAmountThreshold) || 100000,
          highRiskOlderThanDays: Number(highRiskOlderThanDays) || 30,
          emailEnabled,
          emailMode,
          recipients,
          erpBaseUrl: erpBaseUrl.trim(),
          smtp: {
            host: smtpHost.trim(),
            port: Number(smtpPort) || 587,
            username: smtpUsername.trim(),
            password: smtpPassword.trim() ? smtpPassword : undefined,
            senderName: smtpSenderName.trim(),
            senderAddress: smtpSenderAddress.trim(),
            tls: smtpTls,
          },
        },
        currentUser
      );

      if (!res.ok) {
        const msg = res.error || 'Failed to save settings.';
        setFeedback({ type: 'error', text: msg });
        onNotify?.('warning', msg);
        return;
      }

      if (res.state) onStateUpdated(res.state);
      setSmtpPassword('');
      setFeedback({ type: 'success', text: 'Sync, alert, and SMTP settings saved securely.' });
      onNotify?.('success', 'Tally History & SMTP settings saved.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to save settings.';
      setFeedback({ type: 'error', text: msg });
      onNotify?.('warning', msg);
    } finally {
      setIsSaving(false);
    }
  };

  const handleSendTestEmail = async () => {
    setIsSendingTest(true);
    setFeedback(null);
    try {
      const res = await sendTallyHistoryTestEmail(testRecipient.trim() || undefined, currentUser);
      if (res.state) onStateUpdated(res.state);
      const msg = res.message || res.error || (res.ok ? 'Test email sent.' : 'Test email failed.');
      setFeedback({ type: res.ok ? 'success' : 'error', text: msg });
      onNotify?.(res.ok ? 'success' : 'warning', msg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to send test email.';
      setFeedback({ type: 'error', text: msg });
    } finally {
      setIsSendingTest(false);
    }
  };

  const handleRetryQueued = async () => {
    setIsQueueBusy(true);
    try {
      const res = await retryTallyHistoryFailedEmails(currentUser);
      if (res.state) onStateUpdated(res.state);
      onNotify?.(
        res.ok ? 'info' : 'warning',
        `Retried ${res.retried || 0} queued email(s): ${res.sent || 0} sent, ${res.remaining || 0} remaining.`
      );
    } finally {
      setIsQueueBusy(false);
    }
  };

  const handleFlushDigest = async () => {
    setIsQueueBusy(true);
    try {
      const res = await flushTallyHistoryDigest(currentUser);
      if (res.state) onStateUpdated(res.state);
      onNotify?.(res.ok ? 'success' : 'warning', res.message || 'Digest processed.');
    } finally {
      setIsQueueBusy(false);
    }
  };

  const handleRunArchive = async () => {
    setIsQueueBusy(true);
    try {
      const res = await triggerTallyHistoryArchive(currentUser);
      if (res.state) onStateUpdated(res.state);
      onNotify?.(
        'info',
        res.archivedMoved
          ? `Archived ${res.archivedMoved} record(s) older than 2 years.`
          : 'No history records older than 2 years to archive.'
      );
    } finally {
      setIsQueueBusy(false);
    }
  };

  return (
    <form
      onSubmit={handleSave}
      className="p-4 sm:p-5 space-y-6"
      data-testid="history-settings-panel"
    >
      {feedback && (
        <div
          role="status"
          data-testid="history-settings-feedback"
          className={`rounded-xl border px-3.5 py-2.5 text-xs flex items-center gap-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Section 1: Sync Schedule, Risk Rules & 2-Year Archival */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-xl border border-slate-200 p-4 space-y-3.5">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Sync &amp; High-Risk Rules</h3>
            <p className="text-[11px] text-slate-500">
              Incremental Alter ID polling every 2–5 min; GUID deletion reconciliation runs hourly.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="block">
              <span className="text-[11px] font-semibold text-slate-700">Poll Interval</span>
              <select
                data-testid="setting-sync-interval"
                value={syncIntervalMinutes}
                onChange={(e) => setSyncIntervalMinutes(Number(e.target.value))}
                className="mt-1 w-full h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800"
              >
                <option value={2}>Every 2 minutes</option>
                <option value={3}>Every 3 minutes</option>
                <option value={4}>Every 4 minutes</option>
                <option value={5}>Every 5 minutes</option>
              </select>
            </label>

            <label className="block">
              <span className="text-[11px] font-semibold text-slate-700">
                High-Risk Amount (₹)
              </span>
              <input
                type="number"
                min={0}
                step={1000}
                data-testid="setting-high-risk-amount"
                value={highRiskAmountThreshold}
                onChange={(e) => setHighRiskAmountThreshold(e.target.value)}
                className="mt-1 w-full h-9 px-2.5 text-xs font-mono bg-white border border-slate-200 rounded-lg text-slate-800"
              />
            </label>

            <label className="block">
              <span className="text-[11px] font-semibold text-slate-700">
                Old Voucher Edit (Days)
              </span>
              <input
                type="number"
                min={1}
                max={365}
                value={highRiskOlderThanDays}
                onChange={(e) => setHighRiskOlderThanDays(e.target.value)}
                className="mt-1 w-full h-9 px-2.5 text-xs font-mono bg-white border border-slate-200 rounded-lg text-slate-800"
              />
            </label>
          </div>

          <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="text-slate-600">
              Archive table (&gt; 2 years):{' '}
              <strong className="font-mono text-slate-900">{archivedCount}</strong> record(s)
            </div>
            <button
              type="button"
              disabled={isQueueBusy}
              onClick={() => void handleRunArchive()}
              className="h-8 inline-flex items-center gap-1.5 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              <Archive className="w-3.5 h-3.5" />
              <span>Archive &gt; 2 Years Now</span>
            </button>
          </div>
        </div>

        {/* Section 2: Email Alert Delivery & Recipients */}
        <div className="rounded-xl border border-slate-200 p-4 space-y-3.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Email Alert Delivery</h3>
              <p className="text-[11px] text-slate-500">
                Alerts never block Tally sync; failed emails are automatically queued and retried.
              </p>
            </div>
            <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={emailEnabled}
                onChange={(e) => setEmailEnabled(e.target.checked)}
                className="rounded border-slate-300 text-[#115e38] focus:ring-[#115e38]"
              />
              <span>Enabled</span>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              data-testid="email-mode-per-change"
              onClick={() => setEmailMode('per-change')}
              className={`text-left rounded-lg border px-3 py-2 text-xs transition-colors cursor-pointer ${
                emailMode === 'per-change'
                  ? 'border-[#115e38] bg-emerald-50/70 text-[#115e38]'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <div className="font-bold">Immediate (Per Change)</div>
              <div className="text-[10px] opacity-80">Send right away on every detected change</div>
            </button>

            <button
              type="button"
              data-testid="email-mode-digest"
              onClick={() => setEmailMode('digest-15m')}
              className={`text-left rounded-lg border px-3 py-2 text-xs transition-colors cursor-pointer ${
                emailMode === 'digest-15m'
                  ? 'border-[#115e38] bg-emerald-50/70 text-[#115e38]'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <div className="font-bold">15-Minute Digest</div>
              <div className="text-[10px] opacity-80">Batch changes into a single summary email</div>
            </button>
          </div>

          <div>
            <span className="text-[11px] font-semibold text-slate-700">Alert Recipients</span>
            <div className="mt-1 flex gap-2">
              <input
                type="email"
                data-testid="setting-recipient-input"
                value={newRecipient}
                onChange={(e) => setNewRecipient(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddRecipient();
                  }
                }}
                placeholder="owner@shobhitsales.in"
                className="flex-1 h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800"
              />
              <button
                type="button"
                data-testid="setting-add-recipient-btn"
                onClick={handleAddRecipient}
                className="h-9 inline-flex items-center gap-1 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add</span>
              </button>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {recipients.length === 0 ? (
                <span className="text-[11px] text-slate-400">No recipients added yet.</span>
              ) : (
                recipients.map((email) => (
                  <span
                    key={email}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-100 border border-slate-200 text-xs text-slate-800"
                  >
                    <Mail className="w-3 h-3 text-slate-500" />
                    <span>{email}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveRecipient(email)}
                      aria-label={`Remove ${email}`}
                      className="text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </span>
                ))
              )}
            </div>
          </div>

          <label className="block">
            <span className="text-[11px] font-semibold text-slate-700">
              ERP Link Base URL (for &ldquo;Open in ERP&rdquo; email button)
            </span>
            <input
              type="url"
              value={erpBaseUrl}
              onChange={(e) => setErpBaseUrl(e.target.value)}
              placeholder="https://erp.shobhitsales.in"
              className="mt-1 w-full h-9 px-2.5 text-xs font-mono bg-white border border-slate-200 rounded-lg text-slate-800"
            />
          </label>
        </div>
      </div>

      {/* Section 3: SMTP Server Settings */}
      <div className="rounded-xl border border-slate-200 p-4 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900">SMTP Mail Server Configuration</h3>
            <p className="text-[11px] text-slate-500">
              Password is encrypted at rest on the server and never sent back to the browser.
            </p>
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              data-testid="smtp-tls-toggle"
              checked={smtpTls}
              onChange={(e) => setSmtpTls(e.target.checked)}
              className="rounded border-slate-300 text-[#115e38] focus:ring-[#115e38]"
            />
            <span>TLS / STARTTLS Enabled</span>
          </label>
        </div>

        {/* Gmail App Password Helper Note */}
        <div className="rounded-lg border border-sky-200 bg-sky-50/80 px-3.5 py-2.5 text-xs text-sky-950 flex items-start gap-2">
          <Info className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
          <div>
            <strong>Using Gmail?</strong> Set Host to <code className="font-mono">smtp.gmail.com</code>,
            Port to <code className="font-mono">587</code> (TLS on), Username to your Gmail address,
            and create a 16-character <strong>App Password</strong> in Google Account → Security →
            2-Step Verification → App passwords. Do not use your normal Gmail login password.
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <label className="block">
            <span className="text-[11px] font-semibold text-slate-700">SMTP Host</span>
            <input
              type="text"
              data-testid="smtp-host-input"
              value={smtpHost}
              onChange={(e) => setSmtpHost(e.target.value)}
              placeholder="smtp.gmail.com"
              className="mt-1 w-full h-9 px-2.5 text-xs font-mono bg-white border border-slate-200 rounded-lg text-slate-800"
            />
          </label>

          <label className="block">
            <span className="text-[11px] font-semibold text-slate-700">SMTP Port</span>
            <input
              type="number"
              data-testid="smtp-port-input"
              value={smtpPort}
              onChange={(e) => setSmtpPort(e.target.value)}
              placeholder="587"
              className="mt-1 w-full h-9 px-2.5 text-xs font-mono bg-white border border-slate-200 rounded-lg text-slate-800"
            />
          </label>

          <label className="block">
            <span className="text-[11px] font-semibold text-slate-700">Username</span>
            <input
              type="text"
              data-testid="smtp-username-input"
              value={smtpUsername}
              onChange={(e) => setSmtpUsername(e.target.value)}
              placeholder="alerts@shobhitsales.in"
              className="mt-1 w-full h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800"
            />
          </label>

          <label className="block">
            <span className="text-[11px] font-semibold text-slate-700">
              Password / App Password{' '}
              {settings.smtp.hasPassword && (
                <span className="text-[#115e38] font-normal">(Saved encrypted)</span>
              )}
            </span>
            <input
              type="password"
              data-testid="smtp-password-input"
              value={smtpPassword}
              onChange={(e) => setSmtpPassword(e.target.value)}
              placeholder={
                settings.smtp.hasPassword
                  ? 'Leave blank to keep saved password'
                  : 'Enter SMTP password or App Password'
              }
              autoComplete="new-password"
              className="mt-1 w-full h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800"
            />
          </label>

          <label className="block">
            <span className="text-[11px] font-semibold text-slate-700">Sender Name</span>
            <input
              type="text"
              data-testid="smtp-sender-name-input"
              value={smtpSenderName}
              onChange={(e) => setSmtpSenderName(e.target.value)}
              placeholder="Shobhit Sales Agencies ERP"
              className="mt-1 w-full h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800"
            />
          </label>

          <label className="block">
            <span className="text-[11px] font-semibold text-slate-700">Sender Address</span>
            <input
              type="email"
              data-testid="smtp-sender-address-input"
              value={smtpSenderAddress}
              onChange={(e) => setSmtpSenderAddress(e.target.value)}
              placeholder="alerts@shobhitsales.in"
              className="mt-1 w-full h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800"
            />
          </label>
        </div>

        {/* Save & Test Email Bar */}
        <div className="pt-3 border-t border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="email"
              value={testRecipient}
              onChange={(e) => setTestRecipient(e.target.value)}
              placeholder="Optional test email recipient"
              className="h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 w-56"
            />
            <button
              type="button"
              data-testid="send-test-email-btn"
              disabled={isSendingTest}
              onClick={() => void handleSendTestEmail()}
              className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-50 text-xs font-semibold text-slate-800 cursor-pointer"
            >
              <Send className={`w-3.5 h-3.5 text-[#115e38] ${isSendingTest ? 'animate-pulse' : ''}`} />
              <span>{isSendingTest ? 'Sending...' : 'Send test email'}</span>
            </button>

            {queuedEmailCount > 0 && (
              <button
                type="button"
                disabled={isQueueBusy}
                onClick={() => void handleRetryQueued()}
                className="h-9 inline-flex items-center gap-1.5 px-3 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-xs font-semibold text-amber-900 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retry Queued ({queuedEmailCount})</span>
              </button>
            )}

            {pendingDigestCount > 0 && (
              <button
                type="button"
                disabled={isQueueBusy}
                onClick={() => void handleFlushDigest()}
                className="h-9 inline-flex items-center gap-1.5 px-3 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-xs font-semibold text-emerald-900 cursor-pointer"
              >
                <Mail className="w-3.5 h-3.5" />
                <span>Send Digest Now ({pendingDigestCount})</span>
              </button>
            )}
          </div>

          <button
            type="submit"
            data-testid="save-history-settings-btn"
            disabled={isSaving}
            className="h-9 inline-flex items-center justify-center gap-1.5 px-4 rounded-lg bg-[#115e38] hover:bg-[#0d4d2e] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{isSaving ? 'Saving...' : 'Save Settings'}</span>
          </button>
        </div>
      </div>
    </form>
  );
};
