import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Archive,
  CheckCircle2,
  ClipboardList,
  Hash,
  Lock,
  Mail,
  PlugZap,
  RefreshCw,
  Save,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import { ERPUser } from '../types/erp';
import {
  AdminConfigStateResponse,
  AdminSystemSettings,
  OrderNumberingMode,
  TallyTestConnectionResult,
} from '../types/adminAndSalesSync';
import {
  addAdminManagedUser,
  fetchAdminConfigState,
  normalizeAdminConfigState,
  retryAdminQueuedEmails,
  saveAdminConfigSettings,
  sendAdminTestEmail,
  testAdminTallyConnection,
  triggerAdminSyncNow,
  updateAdminManagedUser,
} from '../utils/adminAndSalesSyncClient';
import { canAccessDeveloperConfig } from '../utils/userManagement';
import { formatOrderNumber } from '../utils/salesOrderSyncEngine';

interface AdminConfigurationViewProps {
  currentUser: ERPUser | null;
  onShowToast?: (message: string, type?: 'success' | 'error' | 'info') => void;
}

type AdminSectionKey =
  | 'tally'
  | 'sync'
  | 'numbering'
  | 'history-risk'
  | 'email'
  | 'users'
  | 'audit'
  | 'health';

function formatDateTime(iso: string | null): string {
  if (!iso) return 'Never';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

interface AdminTabErrorBoundaryProps {
  tabLabel: string;
  children: React.ReactNode;
}

interface AdminTabErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

class AdminTabErrorBoundary extends React.Component<
  AdminTabErrorBoundaryProps,
  AdminTabErrorBoundaryState
> {
  constructor(props: AdminTabErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): AdminTabErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected error while rendering this tab.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="rounded-lg border border-rose-200 bg-rose-50 p-5 text-sm text-rose-900 space-y-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <h3 className="font-bold">Could not display {this.props.tabLabel}</h3>
              <p className="text-xs text-rose-800 mt-1">{this.state.errorMessage}</p>
              <p className="text-xs text-rose-700 mt-1">
                Other Admin Configuration tabs remain available.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false, errorMessage: '' })}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md border border-rose-300 bg-white text-rose-800 hover:bg-rose-100"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Retry Tab
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export const AdminConfigurationView: React.FC<AdminConfigurationViewProps> = ({
  currentUser,
  onShowToast,
}) => {
  const hasUserDetails = Boolean(currentUser && (currentUser.id || currentUser.userId));
  const isAdmin = hasUserDetails && canAccessDeveloperConfig(currentUser);

  const [section, setSection] = useState<AdminSectionKey>('tally');
  const [state, setState] = useState<AdminConfigStateResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testingConn, setTestingConn] = useState(false);
  const [syncingNow, setSyncingNow] = useState(false);
  const [sendingTestEmail, setSendingTestEmail] = useState(false);
  const [retryingEmails, setRetryingEmails] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [testConnResult, setTestConnResult] = useState<TallyTestConnectionResult | null>(null);

  // Editable drafts for settings sections A-F
  const [draft, setDraft] = useState<AdminSystemSettings | null>(null);
  const [smtpPasswordInput, setSmtpPasswordInput] = useState('');
  const [recipientsText, setRecipientsText] = useState('');
  const [testEmailTarget, setTestEmailTarget] = useState('');

  // Numbering mode confirmation modal
  const [pendingModeConfirm, setPendingModeConfirm] = useState<OrderNumberingMode | null>(null);

  // Users & Roles form (G)
  const [newUserName, setNewUserName] = useState('');
  const [newUserId, setNewUserId] = useState('');
  const [newUserRole, setNewUserRole] = useState<'Admin' | 'Operator' | 'Viewer'>('Operator');
  const [addingUser, setAddingUser] = useState(false);

  // Audit Log search (H)
  const [auditSearch, setAuditSearch] = useState('');

  const hydrateDraft = useCallback((nextState: AdminConfigStateResponse) => {
    const normalized = normalizeAdminConfigState(nextState);
    setState(normalized);
    setDraft(normalized.settings);
    setRecipientsText((normalized.settings?.email?.recipients ?? []).join(', '));
    setSmtpPasswordInput('');
  }, []);

  const loadState = useCallback(async () => {
    if (!hasUserDetails) {
      setLoading(false);
      setErrorBanner('Could not load user details. Please sign in again.');
      return;
    }
    if (!isAdmin) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setErrorBanner(null);
    try {
      const data = await fetchAdminConfigState(currentUser);
      hydrateDraft(data);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to load Admin Configuration.');
    } finally {
      setLoading(false);
    }
  }, [currentUser, hasUserDetails, hydrateDraft, isAdmin]);

  useEffect(() => {
    void loadState();
  }, [loadState]);

  const notify = (msg: string, type: 'success' | 'error' | 'info' = 'success') => {
    if (onShowToast) onShowToast(msg, type);
  };

  const filteredAuditLogs = useMemo(() => {
    const logs = Array.isArray(state?.auditLogs) ? state.auditLogs : [];
    const q = auditSearch.trim().toLowerCase();
    if (!q) return logs;
    return logs.filter((row) =>
      `${row.actor} ${row.action} ${row.entity} ${row.oldValue || ''} ${row.newValue || ''}`
        .toLowerCase()
        .includes(q)
    );
  }, [state, auditSearch]);

  if (!hasUserDetails) {
    return (
      <div className="bg-white border border-amber-200 rounded-xl p-8 max-w-xl mx-auto mt-6 shadow-sm">
        <div className="flex items-start gap-4">
          <div className="w-11 h-11 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5 text-amber-600" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900">Sign In Required</h2>
            <p className="text-sm text-slate-600 mt-1">
              Could not load user details. Please sign in again.
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="bg-white border border-rose-200 rounded-xl p-8 max-w-xl mx-auto mt-6 shadow-sm">
        <div className="flex items-start gap-4">
          <div className="w-11 h-11 rounded-lg bg-rose-50 border border-rose-200 flex items-center justify-center shrink-0">
            <Lock className="w-5 h-5 text-rose-600" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900">Admin Access Required</h2>
            <p className="text-sm text-slate-600 mt-1">
              The Admin Configuration module is strictly restricted to users with the{' '}
              <span className="font-semibold text-slate-900">Admin</span> role. Operator and Viewer
              accounts cannot access or modify system settings.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const handleSaveTally = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    setSaving(true);
    setErrorBanner(null);
    try {
      const updated = await saveAdminConfigSettings({ tally: draft.tally }, currentUser);
      hydrateDraft(updated);
      notify('Tally connection settings saved and applied.', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save Tally settings.';
      setErrorBanner(msg);
      notify(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleTestConnection = async () => {
    setTestingConn(true);
    setErrorBanner(null);
    try {
      // Save current draft first so test uses the displayed host/port/company
      if (draft) {
        await saveAdminConfigSettings({ tally: draft.tally }, currentUser);
      }
      const res = await testAdminTallyConnection(currentUser);
      setTestConnResult(res.testResult);
      hydrateDraft(res.state);
      notify(res.testResult.message, res.testResult.online ? 'success' : 'error');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Tally connection test failed.';
      setErrorBanner(msg);
      notify(msg, 'error');
    } finally {
      setTestingConn(false);
    }
  };

  const handleSaveSync = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    setSaving(true);
    setErrorBanner(null);
    try {
      const updated = await saveAdminConfigSettings({ sync: draft.sync }, currentUser);
      hydrateDraft(updated);
      notify('Sync settings saved. Polling schedule updated.', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save Sync settings.';
      setErrorBanner(msg);
      notify(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSyncNow = async () => {
    setSyncingNow(true);
    setErrorBanner(null);
    try {
      const res = await triggerAdminSyncNow(currentUser);
      hydrateDraft(res.state);
      notify(res.historyMessage, res.ok ? 'success' : 'info');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Manual sync failed.';
      setErrorBanner(msg);
      notify(msg, 'error');
    } finally {
      setSyncingNow(false);
    }
  };

  const handleSaveNumbering = async (confirmModeChange = false, explicitMode?: OrderNumberingMode) => {
    if (!draft || !state) return;
    const targetMode = explicitMode ?? draft.numbering.mode;
    const modeIsChanging = targetMode !== state.settings.numbering.mode;
    if (modeIsChanging && !confirmModeChange) {
      setPendingModeConfirm(targetMode);
      return;
    }
    setSaving(true);
    setErrorBanner(null);
    try {
      const updated = await saveAdminConfigSettings(
        {
          numbering: {
            ...draft.numbering,
            mode: targetMode,
            confirmModeChange: modeIsChanging ? true : undefined,
          },
        },
        currentUser
      );
      hydrateDraft(updated);
      setPendingModeConfirm(null);
      notify(
        modeIsChanging
          ? `Order numbering mode switched to ${targetMode} and recorded in Audit Log.`
          : 'Order numbering settings saved.',
        'success'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save order numbering settings.';
      setErrorBanner(msg);
      notify(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveHistoryAndRisk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    setSaving(true);
    setErrorBanner(null);
    try {
      const updated = await saveAdminConfigSettings(
        {
          history: {
            retentionYears: draft.history.retentionYears,
            captureEditLogEnabled: draft.history.captureEditLogEnabled,
          },
          highRisk: draft.highRisk,
        },
        currentUser
      );
      hydrateDraft(updated);
      notify('History retention and high-risk rules saved.', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save history/risk rules.';
      setErrorBanner(msg);
      notify(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    setSaving(true);
    setErrorBanner(null);
    try {
      const recipients = recipientsText
        .split(/[\n,;]+/)
        .map((r) => r.trim())
        .filter(Boolean);
      const emailDraft = draft?.email;
      const smtpDraft = emailDraft?.smtp;
      const updated = await saveAdminConfigSettings(
        {
          email: {
            enabled: emailDraft?.enabled ?? false,
            mode: emailDraft?.mode === 'digest-15m' ? 'digest-15m' : 'per-change',
            maxRetries: emailDraft?.maxRetries ?? 5,
            recipients,
            erpBaseUrl: emailDraft?.erpBaseUrl ?? '',
            smtp: {
              host: smtpDraft?.host ?? '',
              port: smtpDraft?.port ?? 587,
              username: smtpDraft?.username ?? '',
              senderName: smtpDraft?.senderName ?? '',
              senderAddress: smtpDraft?.senderAddress ?? '',
              tls: smtpDraft?.tls !== false,
              ...(smtpPasswordInput ? { password: smtpPasswordInput } : {}),
            },
          },
        },
        currentUser
      );
      hydrateDraft(updated);
      notify('Email & SMTP settings saved (password encrypted at rest).', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save email settings.';
      setErrorBanner(msg);
      notify(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSendTestEmail = async () => {
    setSendingTestEmail(true);
    setErrorBanner(null);
    try {
      const res = await sendAdminTestEmail(testEmailTarget.trim() || undefined, currentUser);
      hydrateDraft(res.state);
      notify(res.message, res.ok ? 'success' : 'error');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Test email failed.';
      setErrorBanner(msg);
      notify(msg, 'error');
    } finally {
      setSendingTestEmail(false);
    }
  };

  const handleRetryEmails = async () => {
    setRetryingEmails(true);
    try {
      const res = await retryAdminQueuedEmails(currentUser);
      hydrateDraft(res.state);
      notify(`Retried ${res.retried} queued email(s): ${res.sent} sent, ${res.remaining} pending.`, 'info');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Retry failed.', 'error');
    } finally {
      setRetryingEmails(false);
    }
  };

  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUserName.trim() || !newUserId.trim()) return;
    setAddingUser(true);
    setErrorBanner(null);
    try {
      const updated = await addAdminManagedUser(
        { name: newUserName.trim(), userId: newUserId.trim(), role: newUserRole },
        currentUser
      );
      hydrateDraft(updated);
      setNewUserName('');
      setNewUserId('');
      setNewUserRole('Operator');
      notify('User added and recorded in Audit Log.', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to add user.';
      setErrorBanner(msg);
      notify(msg, 'error');
    } finally {
      setAddingUser(false);
    }
  };

  const handleUpdateUser = async (
    id: string,
    patch: { role?: 'Admin' | 'Operator' | 'Viewer'; status?: 'Active' | 'Disabled' }
  ) => {
    setErrorBanner(null);
    try {
      const updated = await updateAdminManagedUser(id, patch, currentUser);
      hydrateDraft(updated);
      notify('User permissions updated and logged in Audit Log.', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to update user.';
      setErrorBanner(msg);
      notify(msg, 'error');
    }
  };

  const navItems: Array<{ key: AdminSectionKey; label: string; group: string; icon: React.ReactNode }> = [
    { key: 'tally', label: 'Tally Connection', group: 'A', icon: <PlugZap className="w-4 h-4" /> },
    { key: 'sync', label: 'Sync Schedule', group: 'B', icon: <RefreshCw className="w-4 h-4" /> },
    { key: 'numbering', label: 'Order Numbering', group: 'C', icon: <Hash className="w-4 h-4" /> },
    { key: 'history-risk', label: 'History & High-Risk', group: 'D–E', icon: <ShieldAlert className="w-4 h-4" /> },
    { key: 'email', label: 'Email (SMTP)', group: 'F', icon: <Mail className="w-4 h-4" /> },
    { key: 'users', label: 'Users & Roles', group: 'G', icon: <Users className="w-4 h-4" /> },
    { key: 'audit', label: 'Audit Log', group: 'H', icon: <ClipboardList className="w-4 h-4" /> },
    { key: 'health', label: 'System Health', group: 'I', icon: <Activity className="w-4 h-4" /> },
  ];

  return (
    <div className="space-y-5 max-w-6xl mx-auto">
      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-emerald-700" />
            <h1 className="text-lg sm:text-xl font-bold text-slate-900">Admin Configuration</h1>
            <span className="text-xs font-semibold px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200">
              Admin Only
            </span>
          </div>
          <p className="text-sm text-slate-600 mt-1">
            Central runtime settings for Tally connection, sync schedulers, order numbering, email
            alerts, roles, audit trail, and system health.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadState()}
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 px-3.5 py-2 text-sm font-semibold rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 min-h-[40px]"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {errorBanner && (
        <div className="bg-rose-50 border border-rose-200 rounded-lg px-4 py-3 text-sm text-rose-800 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{errorBanner}</span>
        </div>
      )}

      {/* Section Navigation */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
        {navItems.map((item) => {
          const active = section === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setSection(item.key)}
              className={`flex flex-col items-start gap-1 px-3 py-2.5 rounded-lg border text-left transition-colors min-h-[58px] ${
                active
                  ? 'bg-emerald-800 text-white border-emerald-800 shadow-sm'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center justify-between w-full">
                {item.icon}
                <span
                  className={`text-[10px] font-bold uppercase ${
                    active ? 'text-emerald-200' : 'text-slate-400'
                  }`}
                >
                  {item.group}
                </span>
              </div>
              <span className="text-xs font-semibold leading-tight">{item.label}</span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
          <RefreshCw className="w-4 h-4 animate-spin text-slate-400" />
          Loading Admin Configuration…
        </div>
      ) : !draft || !state ? (
        <div className="bg-white border border-rose-200 rounded-xl p-8 text-center space-y-4">
          <div className="inline-flex items-center justify-center w-11 h-11 rounded-full bg-rose-50 border border-rose-200 mx-auto">
            <AlertTriangle className="w-5 h-5 text-rose-600" />
          </div>
          <div className="space-y-1 max-w-lg mx-auto">
            <h2 className="text-base font-bold text-slate-900">
              Could not load Admin Configuration
            </h2>
            <p className="text-sm text-slate-600">
              {errorBanner || 'Could not load Admin Configuration. Please try again.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadState()}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg bg-emerald-700 text-white hover:bg-emerald-800 min-h-[40px]"
          >
            <RefreshCw className="w-4 h-4" />
            Retry
          </button>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 shadow-sm">
          <AdminTabErrorBoundary
            key={section}
            tabLabel={navItems.find((item) => item.key === section)?.label || 'this tab'}
          >
          {/* A) TALLY CONNECTION */}
          {section === 'tally' && (
            <form onSubmit={handleSaveTally} className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <h2 className="text-base font-bold text-slate-900">A) Tally Connection</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Configure the TallyPrime XML server host, port (default 9000), company name, and
                    retry policy used by all sync services.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleTestConnection()}
                  disabled={testingConn}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-60 min-h-[40px]"
                >
                  <PlugZap className={`w-4 h-4 ${testingConn ? 'animate-pulse' : ''}`} />
                  {testingConn ? 'Testing…' : 'Test Connection'}
                </button>
              </div>

              {testConnResult && (
                <div
                  className={`rounded-lg border px-4 py-3 text-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 ${
                    testConnResult.online
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-amber-50 border-amber-200 text-amber-900'
                  }`}
                >
                  <div className="flex items-center gap-2 font-semibold">
                    {testConnResult.online ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                    ) : (
                      <XCircle className="w-4 h-4 text-amber-700" />
                    )}
                    <span>
                      Status: {testConnResult.statusLabel}
                      {testConnResult.openCompanyName
                        ? ` · Open Company: ${testConnResult.openCompanyName}`
                        : ''}
                    </span>
                  </div>
                  <span className="text-xs">{testConnResult.message}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tally Host / IP
                  </label>
                  <input
                    type="text"
                    value={draft.tally.host}
                    onChange={(e) =>
                      setDraft({ ...draft, tally: { ...draft.tally, host: e.target.value } })
                    }
                    placeholder="103.49.124.156"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Port (default 9000)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={65535}
                    value={draft.tally.port}
                    onChange={(e) =>
                      setDraft({ ...draft, tally: { ...draft.tally, port: Number(e.target.value) } })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Company Name
                  </label>
                  <input
                    type="text"
                    value={draft.tally.companyName}
                    onChange={(e) =>
                      setDraft({ ...draft, tally: { ...draft.tally, companyName: e.target.value } })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Connection Timeout (ms)
                  </label>
                  <input
                    type="number"
                    min={1000}
                    max={60000}
                    step={500}
                    value={draft.tally.timeoutMs}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        tally: { ...draft.tally, timeoutMs: Number(e.target.value) },
                      })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Retry Count (0–10)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    value={draft.tally.retryCount}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        tally: { ...draft.tally, retryCount: Number(e.target.value) },
                      })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Retry Delay (ms)
                  </label>
                  <input
                    type="number"
                    min={200}
                    max={30000}
                    step={100}
                    value={draft.tally.retryDelayMs}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        tally: { ...draft.tally, retryDelayMs: Number(e.target.value) },
                      })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-emerald-700 text-white hover:bg-emerald-800 disabled:opacity-60 min-h-[42px]"
                >
                  <Save className="w-4 h-4" />
                  {saving ? 'Saving…' : 'Save Connection Settings'}
                </button>
              </div>
            </form>
          )}

          {/* B) SYNC */}
          {section === 'sync' && (
            <form onSubmit={handleSaveSync} className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <h2 className="text-base font-bold text-slate-900">B) Sync Settings</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Control polling frequency (2–5 minutes) and toggle masters, vouchers, sales
                    orders, and hourly deletion reconciliation.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleSyncNow()}
                  disabled={syncingNow}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg bg-emerald-700 text-white hover:bg-emerald-800 disabled:opacity-60 min-h-[40px]"
                >
                  <RefreshCw className={`w-4 h-4 ${syncingNow ? 'animate-spin' : ''}`} />
                  {syncingNow ? 'Syncing…' : 'Sync Now'}
                </button>
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div>
                  <span className="font-semibold text-slate-800">Last Run:</span>{' '}
                  <span className="text-slate-700">
                    {formatDateTime(state.lastSyncRunSummary.lastRunAt)}
                  </span>{' '}
                  <span className="text-xs uppercase font-bold px-2 py-0.5 rounded bg-slate-200 text-slate-800 ml-1">
                    {state.lastSyncRunSummary.status}
                  </span>
                </div>
                <span className="text-xs text-slate-600">{state.lastSyncRunSummary.message}</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Sync Interval (minutes, 2–5)
                  </label>
                  <input
                    type="number"
                    min={2}
                    max={5}
                    value={draft.sync.intervalMinutes}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        sync: { ...draft.sync, intervalMinutes: Number(e.target.value) },
                      })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[
                  {
                    key: 'mastersSyncEnabled' as const,
                    label: 'Masters Sync (Party Ledgers & Stock Items)',
                    desc: 'Poll Tally Alter IDs for ledger and stock item changes.',
                  },
                  {
                    key: 'vouchersSyncEnabled' as const,
                    label: 'Vouchers Sync (Sales, Purchase, Notes, Journals)',
                    desc: 'Poll Tally Alter IDs for voucher creations and edits.',
                  },
                  {
                    key: 'salesOrderSyncEnabled' as const,
                    label: 'Two-Way Sales Order Sync',
                    desc: 'Automatically poll Tally Sales Orders into ERP on each cycle.',
                  },
                  {
                    key: 'hourlyDeletionReconcileEnabled' as const,
                    label: 'Hourly Deletion Reconciliation',
                    desc: 'Compare Tally GUID list against ERP hourly to detect deleted records.',
                  },
                ].map((toggle) => (
                  <label
                    key={toggle.key}
                    className="flex items-start gap-3 p-3.5 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={draft.sync[toggle.key]}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          sync: { ...draft.sync, [toggle.key]: e.target.checked },
                        })
                      }
                      className="mt-1 w-4 h-4 accent-emerald-700"
                    />
                    <div>
                      <div className="text-sm font-semibold text-slate-900">{toggle.label}</div>
                      <div className="text-xs text-slate-500 mt-0.5">{toggle.desc}</div>
                    </div>
                  </label>
                ))}
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-emerald-700 text-white hover:bg-emerald-800 disabled:opacity-60 min-h-[42px]"
                >
                  <Save className="w-4 h-4" />
                  {saving ? 'Saving…' : 'Save Sync Settings'}
                </button>
              </div>
            </form>
          )}

          {/* C) ORDER NUMBERING */}
          {section === 'numbering' && (
            <div className="space-y-5">
              <div className="border-b border-slate-100 pb-4">
                <h2 className="text-base font-bold text-slate-900">C) Order Numbering</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  One shared Sales Order number is used across ERP and Tally. Changing between
                  MANUAL and AUTO requires confirmation and writes an Audit Log entry.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {(['MANUAL', 'AUTO'] as OrderNumberingMode[]).map((modeOption) => {
                  const selected = draft.numbering.mode === modeOption;
                  return (
                    <button
                      key={modeOption}
                      type="button"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          numbering: { ...draft.numbering, mode: modeOption },
                        })
                      }
                      className={`p-4 rounded-lg border text-left transition-colors ${
                        selected
                          ? 'border-emerald-700 bg-emerald-50/60 ring-1 ring-emerald-700'
                          : 'border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-bold text-slate-900">
                          {modeOption} Mode {modeOption === 'MANUAL' ? '(Default)' : ''}
                        </span>
                        {selected && (
                          <span className="text-xs font-semibold text-emerald-800">Selected</span>
                        )}
                      </div>
                      <p className="text-xs text-slate-600 mt-1.5">
                        {modeOption === 'MANUAL'
                          ? 'Tally Sales Order voucher numbering is set to Manual. ERP generates the next order number and sends it directly to Tally.'
                          : 'Tally uses automatic numbering. ERP still allocates a single-source sequence and rejects any duplicate Tally order numbers as conflicts.'}
                      </p>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Order Prefix
                  </label>
                  <input
                    type="text"
                    value={draft.numbering.prefix}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        numbering: { ...draft.numbering, prefix: e.target.value },
                      })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Next Sequence Number
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={draft.numbering.nextNumber}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        numbering: { ...draft.numbering, nextNumber: Number(e.target.value) },
                      })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Next ERP Order Preview
                  </label>
                  <div className="px-3 py-2 text-sm font-mono font-bold bg-slate-100 border border-slate-200 rounded-lg text-slate-900">
                    {formatOrderNumber(
                      draft.numbering.prefix,
                      draft.numbering.nextNumber,
                      draft.numbering.padLength
                    )}
                  </div>
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveNumbering(false)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-emerald-700 text-white hover:bg-emerald-800 disabled:opacity-60 min-h-[42px]"
                >
                  <Save className="w-4 h-4" />
                  {saving ? 'Saving…' : 'Save Order Numbering'}
                </button>
              </div>
            </div>
          )}

          {/* D) HISTORY & ARCHIVE + E) HIGH-RISK RULES */}
          {section === 'history-risk' && (
            <form onSubmit={handleSaveHistoryAndRisk} className="space-y-6">
              <div className="border-b border-slate-100 pb-4">
                <h2 className="text-base font-bold text-slate-900">
                  D) History & Archive · E) High-Risk Rules
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Configure retention before moving rows to <code>voucher_history_archive</code>,
                  Tally Edit Log capture, and high-risk alert thresholds.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Retention Period (Years, default 2)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={15}
                    value={draft.history.retentionYears}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        history: { ...draft.history, retentionYears: Number(e.target.value) },
                      })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Snapshot Storage Mode
                  </label>
                  <div className="px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-700 flex items-center gap-2">
                    <Archive className="w-4 h-4 text-slate-500" />
                    Changed records only
                  </div>
                </div>
                <label className="flex items-start gap-3 p-3 rounded-lg border border-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.history.captureEditLogEnabled}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        history: { ...draft.history, captureEditLogEnabled: e.target.checked },
                      })
                    }
                    className="mt-1 w-4 h-4 accent-emerald-700"
                  />
                  <div>
                    <div className="text-xs font-bold text-slate-900">
                      Capture Changed-by (Tally Edit Log)
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      When off, shows &ldquo;Not available (Edit Log off)&rdquo;.
                    </div>
                  </div>
                </label>
              </div>

              <div className="border-t border-slate-100 pt-5">
                <h3 className="text-sm font-bold text-slate-900 mb-3">E) High-Risk Detection Rules</h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Amount Threshold (₹, default 1,00,000)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={5000}
                      value={draft.highRisk.amountThreshold}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          highRisk: { ...draft.highRisk, amountThreshold: Number(e.target.value) },
                        })
                      }
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Edit Age Threshold (Days, default 30)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={3650}
                      value={draft.highRisk.editAgeThresholdDays}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          highRisk: {
                            ...draft.highRisk,
                            editAgeThresholdDays: Number(e.target.value),
                          },
                        })
                      }
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <label className="flex items-start gap-3 p-3 rounded-lg border border-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.highRisk.alwaysFlagDeletions}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          highRisk: { ...draft.highRisk, alwaysFlagDeletions: e.target.checked },
                        })
                      }
                      className="mt-1 w-4 h-4 accent-emerald-700"
                    />
                    <div>
                      <div className="text-xs font-bold text-slate-900">Always Flag Deletions</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Automatically mark every DELETE event as High-Risk.
                      </div>
                    </div>
                  </label>
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-emerald-700 text-white hover:bg-emerald-800 disabled:opacity-60 min-h-[42px]"
                >
                  <Save className="w-4 h-4" />
                  {saving ? 'Saving…' : 'Save History & High-Risk Rules'}
                </button>
              </div>
            </form>
          )}

          {/* F) EMAIL (SMTP) */}
          {section === 'email' && (
            <form onSubmit={handleSaveEmail} className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <h2 className="text-base font-bold text-slate-900">F) Email Alerts & SMTP</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    SMTP password is encrypted with AES-256-GCM at rest and never shown after save.
                    Failed emails queue automatically and retry up to max retries.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleRetryEmails()}
                    disabled={retryingEmails}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${retryingEmails ? 'animate-spin' : ''}`} />
                    Retry Queue ({state.health.pendingEmailQueueCount})
                  </button>
                </div>
              </div>

              <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-900">
                <strong>Gmail App Password Note:</strong> If using Gmail (<code>smtp.gmail.com</code>
                , Port <code>587</code>, TLS On), enable 2-Step Verification on your Google account
                and generate a 16-character <strong>App Password</strong> instead of your regular
                Gmail password.
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <label className="flex items-center gap-2.5 p-3 rounded-lg border border-slate-200">
                  <input
                    type="checkbox"
                    checked={draft?.email?.enabled ?? false}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        email: {
                          ...draft?.email,
                          enabled: e.target.checked,
                        },
                      })
                    }
                    className="w-4 h-4 accent-emerald-700"
                  />
                  <span className="text-sm font-semibold text-slate-900">Enable Email Alerts</span>
                </label>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Alert Delivery Mode
                  </label>
                  <select
                    value={draft?.email?.mode ?? 'per-change'}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        email: {
                          ...draft?.email,
                          mode: e.target.value === 'digest-15m' ? 'digest-15m' : 'per-change',
                        },
                      })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="per-change">Per change (Immediate, Default)</option>
                    <option value="digest-15m">Digest every 15 minutes</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Max Email Retries (default 5)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={draft?.email?.maxRetries ?? 5}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        email: { ...draft?.email, maxRetries: Number(e.target.value) },
                      })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    SMTP Host
                  </label>
                  <input
                    type="text"
                    value={draft?.email?.smtp?.host ?? ''}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        email: {
                          ...draft?.email,
                          smtp: { ...draft?.email?.smtp, host: e.target.value },
                        },
                      })
                    }
                    placeholder="smtp.gmail.com"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    SMTP Port
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={65535}
                    value={draft?.email?.smtp?.port ?? 587}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        email: {
                          ...draft?.email,
                          smtp: { ...draft?.email?.smtp, port: Number(e.target.value) },
                        },
                      })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    SMTP Username
                  </label>
                  <input
                    type="text"
                    value={draft?.email?.smtp?.username ?? ''}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        email: {
                          ...draft?.email,
                          smtp: { ...draft?.email?.smtp, username: e.target.value },
                        },
                      })
                    }
                    placeholder="alerts@shobhitsales.in"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    SMTP Password{' '}
                    {draft?.email?.smtp?.hasPassword && (
                      <span className="text-emerald-700 font-semibold">(Saved & Encrypted)</span>
                    )}
                  </label>
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={smtpPasswordInput}
                    onChange={(e) => setSmtpPasswordInput(e.target.value)}
                    placeholder={
                      draft?.email?.smtp?.hasPassword
                        ? '•••••••••••• (leave blank to keep)'
                        : 'Enter SMTP / App Password'
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Sender Name
                  </label>
                  <input
                    type="text"
                    value={draft?.email?.smtp?.senderName ?? ''}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        email: {
                          ...draft?.email,
                          smtp: { ...draft?.email?.smtp, senderName: e.target.value },
                        },
                      })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Sender Address
                  </label>
                  <input
                    type="email"
                    value={draft?.email?.smtp?.senderAddress ?? ''}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        email: {
                          ...draft?.email,
                          smtp: { ...draft?.email?.smtp, senderAddress: e.target.value },
                        },
                      })
                    }
                    placeholder="erp-alerts@shobhitsales.in"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Alert Recipients (comma or newline separated)
                  </label>
                  <textarea
                    rows={2}
                    value={recipientsText}
                    onChange={(e) => setRecipientsText(e.target.value)}
                    placeholder="owner@shobhitsales.in, accounts@shobhitsales.in"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="space-y-3">
                  <label className="flex items-center gap-2.5">
                    <input
                      type="checkbox"
                      checked={draft?.email?.smtp?.tls !== false}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          email: {
                            ...draft?.email,
                            smtp: { ...draft?.email?.smtp, tls: e.target.checked },
                          },
                        })
                      }
                      className="w-4 h-4 accent-emerald-700"
                    />
                    <span className="text-sm font-semibold text-slate-800">Use TLS / STARTTLS</span>
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="email"
                      value={testEmailTarget}
                      onChange={(e) => setTestEmailTarget(e.target.value)}
                      placeholder="Optional test recipient email"
                      className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                    <button
                      type="button"
                      onClick={() => void handleSendTestEmail()}
                      disabled={sendingTestEmail}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-60 min-h-[40px]"
                    >
                      <Send className="w-4 h-4" />
                      {sendingTestEmail ? 'Sending…' : 'Send Test Email'}
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-emerald-700 text-white hover:bg-emerald-800 disabled:opacity-60 min-h-[42px]"
                >
                  <Save className="w-4 h-4" />
                  {saving ? 'Saving…' : 'Save Email Settings'}
                </button>
              </div>
            </form>
          )}

          {/* G) USERS AND ROLES */}
          {section === 'users' && (
            <div className="space-y-5">
              <div className="border-b border-slate-100 pb-4">
                <h2 className="text-base font-bold text-slate-900">G) Users & Roles</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Admin can change settings. Operator can use ERP screens. Viewer is read-only.
                  Every addition, role change, or disable action is logged in the Audit Log.
                </p>
              </div>

              <form
                onSubmit={handleAddUser}
                className="grid grid-cols-1 sm:grid-cols-4 gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3.5"
              >
                <input
                  type="text"
                  value={newUserName}
                  onChange={(e) => setNewUserName(e.target.value)}
                  placeholder="Full Name"
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  required
                />
                <input
                  type="text"
                  value={newUserId}
                  onChange={(e) => setNewUserId(e.target.value)}
                  placeholder="User ID (e.g. anil.ops)"
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  required
                />
                <select
                  value={newUserRole}
                  onChange={(e) =>
                    setNewUserRole(e.target.value as 'Admin' | 'Operator' | 'Viewer')
                  }
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="Operator">Operator</option>
                  <option value="Viewer">Viewer</option>
                  <option value="Admin">Admin</option>
                </select>
                <button
                  type="submit"
                  disabled={addingUser}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg bg-emerald-700 text-white hover:bg-emerald-800 min-h-[40px]"
                >
                  <UserPlus className="w-4 h-4" />
                  {addingUser ? 'Adding…' : 'Add User'}
                </button>
              </form>

              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Name</th>
                      <th className="px-4 py-3 font-semibold">User ID</th>
                      <th className="px-4 py-3 font-semibold">Role</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                      <th className="px-4 py-3 font-semibold text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {state.users.map((u) => (
                      <tr key={u.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-semibold text-slate-900">{u.name}</td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-600">{u.userId}</td>
                        <td className="px-4 py-3">
                          <select
                            aria-label={`Role for ${u.name}`}
                            value={u.role}
                            onChange={(e) =>
                              void handleUpdateUser(u.id, {
                                role: e.target.value as 'Admin' | 'Operator' | 'Viewer',
                              })
                            }
                            className="px-2.5 py-1.5 text-xs font-semibold border border-slate-300 rounded-md bg-white"
                          >
                            <option value="Admin">Admin</option>
                            <option value="Operator">Operator</option>
                            <option value="Viewer">Viewer</option>
                          </select>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex px-2 py-0.5 text-xs font-semibold rounded ${
                              u.status === 'Active'
                                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                : 'bg-slate-100 text-slate-600 border border-slate-200'
                            }`}
                          >
                            {u.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              void handleUpdateUser(u.id, {
                                status: u.status === 'Active' ? 'Disabled' : 'Active',
                              })
                            }
                            className="px-3 py-1.5 text-xs font-semibold rounded-md border border-slate-300 hover:bg-slate-100 text-slate-700"
                          >
                            {u.status === 'Active' ? 'Disable' : 'Enable'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* H) AUDIT LOG */}
          {section === 'audit' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <h2 className="text-base font-bold text-slate-900">H) Audit Log</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Immutable trail of settings changes, logins, sync runs, role changes, and emails
                    sent.
                  </p>
                </div>
                <div className="relative w-full sm:w-64">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={auditSearch}
                    onChange={(e) => setAuditSearch(e.target.value)}
                    placeholder="Filter actor, action, entity…"
                    className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 uppercase text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-3 py-2.5 font-semibold">Time</th>
                      <th className="px-3 py-2.5 font-semibold">Actor</th>
                      <th className="px-3 py-2.5 font-semibold">Action</th>
                      <th className="px-3 py-2.5 font-semibold">Entity</th>
                      <th className="px-3 py-2.5 font-semibold">Old Value</th>
                      <th className="px-3 py-2.5 font-semibold">New Value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredAuditLogs.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                          No audit entries match your search.
                        </td>
                      </tr>
                    ) : (
                      filteredAuditLogs.map((row) => (
                        <tr key={row.id} className="hover:bg-slate-50/70">
                          <td className="px-3 py-2.5 whitespace-nowrap text-slate-500">
                            {formatDateTime(row.createdAt)}
                          </td>
                          <td className="px-3 py-2.5 font-semibold text-slate-900">{row.actor}</td>
                          <td className="px-3 py-2.5 font-mono text-emerald-800">{row.action}</td>
                          <td className="px-3 py-2.5 text-slate-700">{row.entity}</td>
                          <td className="px-3 py-2.5 text-slate-500">{row.oldValue || '—'}</td>
                          <td className="px-3 py-2.5 text-slate-800">{row.newValue || '—'}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* I) SYSTEM HEALTH */}
          {section === 'health' && (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <h2 className="text-base font-bold text-slate-900">I) System Health</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Live connectivity and operational queue health across Tally, email delivery, and
                    Supabase persistence.
                  </p>
                </div>
                <span className="text-xs text-slate-500">
                  Checked: {formatDateTime(state.health.checkedAt)}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/60">
                  <div className="text-xs font-semibold uppercase text-slate-500">Tally Status</div>
                  <div className="mt-1.5 flex items-center gap-2">
                    <span
                      className={`w-2.5 h-2.5 rounded-full ${
                        state.health.tallyOnline ? 'bg-emerald-600' : 'bg-amber-500'
                      }`}
                    />
                    <span className="text-lg font-bold text-slate-900">
                      {state.health.tallyStatusLabel}
                    </span>
                  </div>
                  <div className="text-xs text-slate-600 mt-1">
                    Company: {state?.health?.openCompanyName || state?.settings?.tally?.companyName || '—'}
                  </div>
                </div>

                <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/60">
                  <div className="text-xs font-semibold uppercase text-slate-500">Last Sync Time</div>
                  <div className="mt-1.5 text-base font-bold text-slate-900">
                    {formatDateTime(state?.health?.lastSyncAt ?? null)}
                  </div>
                  <div className="text-xs text-slate-600 mt-1">
                    Sales Orders Sync: {formatDateTime(state?.health?.lastSalesOrderSyncAt ?? null)}
                  </div>
                </div>

                <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/60">
                  <div className="text-xs font-semibold uppercase text-slate-500">
                    Pending Email Queue
                  </div>
                  <div className="mt-1.5 text-lg font-bold text-slate-900">
                    {state?.health?.pendingEmailQueueCount ?? 0}
                  </div>
                  <div className="text-xs text-slate-600 mt-1">
                    Max retries configured: {state?.settings?.email?.maxRetries ?? 5}
                  </div>
                </div>

                <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/60">
                  <div className="text-xs font-semibold uppercase text-slate-500">
                    Failed Sync Count
                  </div>
                  <div className="mt-1.5 text-lg font-bold text-slate-900">
                    {state.health.failedSyncCount}
                  </div>
                  <div className="text-xs text-slate-600 mt-1">
                    Includes offline polls, failed pushes & unresolved conflicts
                  </div>
                </div>

                <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 sm:col-span-2">
                  <div className="text-xs font-semibold uppercase text-slate-500">
                    Supabase Database Connection
                  </div>
                  <div className="mt-1.5 flex items-center gap-2">
                    <span
                      className={`w-2.5 h-2.5 rounded-full ${
                        state.health.supabaseStatus === 'Connected'
                          ? 'bg-emerald-600'
                          : 'bg-slate-400'
                      }`}
                    />
                    <span className="text-base font-bold text-slate-900">
                      {state.health.supabaseStatus}
                    </span>
                  </div>
                  <div className="text-xs text-slate-600 mt-1">
                    8-table schema ready (<code>sales_orders</code>, <code>sales_order_items</code>,{' '}
                    <code>sync_log</code>, <code>voucher_history</code>,{' '}
                    <code>voucher_history_archive</code>, <code>settings</code>,{' '}
                    <code>audit_log</code>, <code>email_queue</code>).
                  </div>
                </div>
              </div>
            </div>
          )}
          </AdminTabErrorBoundary>
        </div>
      )}

      {/* Confirmation Modal for Changing Order Numbering Mode (MANUAL <-> AUTO) */}
      {pendingModeConfirm && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-numbering-title"
        >
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 text-amber-700" />
              </div>
              <div>
                <h3 id="confirm-numbering-title" className="text-base font-bold text-slate-900">
                  Confirm Numbering Mode Change
                </h3>
                <p className="text-sm text-slate-600 mt-1">
                  You are changing Tally Sales Order numbering mode from{' '}
                  <strong>{state?.settings?.numbering?.mode ?? 'MANUAL'}</strong> to{' '}
                  <strong>{pendingModeConfirm}</strong>. This affects how ERP and Tally share order
                  numbers and will be recorded in the Audit Log.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  if (draft && state?.settings?.numbering?.mode) {
                    setDraft({
                      ...draft,
                      numbering: { ...draft.numbering, mode: state.settings.numbering.mode },
                    });
                  }
                  setPendingModeConfirm(null);
                }}
                className="px-4 py-2 text-sm font-semibold rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveNumbering(true, pendingModeConfirm)}
                className="px-4 py-2 text-sm font-semibold rounded-lg bg-amber-600 text-white hover:bg-amber-700"
              >
                {saving ? 'Applying…' : `Confirm Switch to ${pendingModeConfirm}`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
