import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { ERPUser } from '../types/erp';
import { SearchablePicker } from './SearchablePicker';
import {
  DryRunPreviewResult,
  SalesOrderOrigin,
  SalesOrderSyncStateResponse,
  SalesOrderSyncStatus,
} from '../types/adminAndSalesSync';
import {
  createSyncedSalesOrder,
  fetchSalesOrderSyncState,
  pushSyncedSalesOrderToTally,
  runSalesOrderTallySync,
} from '../utils/adminAndSalesSyncClient';
import { hasPermission } from '../utils/permissions';

interface SalesOrderSyncViewProps {
  currentUser: ERPUser | null;
  onShowToast?: (message: string, type?: 'success' | 'error' | 'info') => void;
}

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

function formatINR(value: number): string {
  return `₹${Number(value || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

interface DraftLine {
  key: string;
  stockItemId: string;
  quantity: string;
  rate: string;
}

export const SalesOrderSyncView: React.FC<SalesOrderSyncViewProps> = ({
  currentUser,
  onShowToast,
}) => {
  const canAddSyncedOrder = hasPermission(currentUser, 'sales_order_sync.orders.add');
  const canRunLiveSync = hasPermission(currentUser, 'sales_order_sync.orders.import');
  const canPushSyncedOrder = hasPermission(currentUser, 'sales_order_sync.orders.punch');
  const isReadOnly = !canAddSyncedOrder && !canRunLiveSync && !canPushSyncedOrder;

  const [state, setState] = useState<SalesOrderSyncStateResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [dryRunning, setDryRunning] = useState(false);
  const [pushingOrderId, setPushingOrderId] = useState<string | null>(null);
  const [dryRunResult, setDryRunResult] = useState<DryRunPreviewResult | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  // Filters
  const [statusFilter, setStatusFilter] = useState<'all' | SalesOrderSyncStatus>('all');
  const [originFilter, setOriginFilter] = useState<'all' | SalesOrderOrigin>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);

  // Create Sales Order modal state
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [partyId, setPartyId] = useState('');
  const [orderDate, setOrderDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [narration, setNarration] = useState('');
  const [lines, setLines] = useState<DraftLine[]>([
    { key: 'line-1', stockItemId: '', quantity: '1', rate: '' },
  ]);
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const notify = (msg: string, type: 'success' | 'error' | 'info' = 'success') => {
    if (onShowToast) onShowToast(msg, type);
  };

  const loadState = useCallback(async () => {
    setLoading(true);
    setErrorBanner(null);
    try {
      const data = await fetchSalesOrderSyncState(currentUser);
      setState(data);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to load Sales Order Sync state.');
    } finally {
      setLoading(false);
    }
  }, [currentUser]);

  useEffect(() => {
    void loadState();
  }, [loadState]);

  const filteredOrders = useMemo(() => {
    if (!state) return [];
    const q = searchQuery.trim().toLowerCase();
    return state.orders.filter((o) => {
      if (statusFilter !== 'all' && o.status !== statusFilter) return false;
      if (originFilter !== 'all' && o.origin !== originFilter) return false;
      if (q) {
        const hay = `${o.orderNumber} ${o.partyName} ${o.tallyGuid || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [state, statusFilter, originFilter, searchQuery]);

  const handleSync = async (dryRun: boolean) => {
    if (dryRun) setDryRunning(true);
    else setSyncing(true);
    setErrorBanner(null);
    try {
      const res = await runSalesOrderTallySync(dryRun, currentUser);
      setState(res.state);
      if (dryRun) {
        setDryRunResult(res.dryRunPreview);
      }
      notify(res.message, res.ok ? 'success' : 'info');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sales Order sync failed.';
      setErrorBanner(msg);
      notify(msg, 'error');
    } finally {
      if (dryRun) setDryRunning(false);
      else setSyncing(false);
    }
  };

  const handlePushOrRetry = async (orderId: string, isRetry: boolean) => {
    setPushingOrderId(orderId);
    setErrorBanner(null);
    try {
      const res = await pushSyncedSalesOrderToTally(orderId, currentUser, isRetry);
      setState(res.state);
      notify(res.message, res.ok ? 'success' : 'error');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to push Sales Order.';
      setErrorBanner(msg);
      notify(msg, 'error');
    } finally {
      setPushingOrderId(null);
    }
  };

  const openCreateModal = () => {
    if (!state) return;
    setPartyId(state.parties[0]?.id || '');
    const firstItem = state.stockItems[0];
    setOrderDate(new Date().toISOString().slice(0, 10));
    setNarration('');
    setLines([
      {
        key: `line-${Date.now()}`,
        stockItemId: firstItem?.id || '',
        quantity: '1',
        rate: firstItem?.defaultRate ? String(firstItem.defaultRate) : '',
      },
    ]);
    setFormError(null);
    setShowCreateModal(true);
  };

  const handleItemChange = (lineKey: string, nextItemId: string) => {
    const matched = state?.stockItems.find((s) => s.id === nextItemId);
    setLines((prev) =>
      prev.map((ln) =>
        ln.key === lineKey
          ? {
              ...ln,
              stockItemId: nextItemId,
              rate: matched?.defaultRate ? String(matched.defaultRate) : ln.rate,
            }
          : ln
      )
    );
  };

  const handleCreateOrder = async (pushImmediately: boolean) => {
    setCreating(true);
    setFormError(null);
    try {
      const res = await createSyncedSalesOrder(
        {
          partyId,
          orderDate,
          narration,
          pushImmediately,
          items: lines.map((ln) => ({
            stockItemId: ln.stockItemId,
            quantity: Number(ln.quantity),
            rate: Number(ln.rate),
          })),
        },
        currentUser
      );
      setState(res.state);
      setShowCreateModal(false);
      notify(
        res.pushMessage || `Sales Order ${res.order?.orderNumber || ''} created.`,
        res.order?.status === 'failed' ? 'info' : 'success'
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save Sales Order.');
    } finally {
      setCreating(false);
    }
  };

  const draftTotal = useMemo(() => {
    return lines.reduce((sum, ln) => {
      const q = Number(ln.quantity) || 0;
      const r = Number(ln.rate) || 0;
      return sum + Math.max(0, q) * Math.max(0, r);
    }, 0);
  }, [lines]);

  const statusBadgeClass = (status: SalesOrderSyncStatus): string => {
    switch (status) {
      case 'synced':
        return 'bg-emerald-50 text-emerald-800 border-emerald-200';
      case 'failed':
        return 'bg-rose-50 text-rose-800 border-rose-200';
      case 'pushed':
        return 'bg-blue-50 text-blue-800 border-blue-200';
      default:
        return 'bg-slate-100 text-slate-700 border-slate-200';
    }
  };

  return (
    <div className="space-y-5 max-w-6xl mx-auto">
      {/* Header & Connection Status Banner */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <ArrowLeftRight className="w-5 h-5 text-emerald-700" />
              <h1 className="text-lg sm:text-xl font-bold text-slate-900">
                Two-Way Sales Order Sync
              </h1>
              {state && (
                <span className="text-xs font-mono font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                  Mode: {state.numberingMode} · Next: {state.nextOrderNumberPreview}
                </span>
              )}
            </div>
            <p className="text-xs sm:text-sm text-slate-600 mt-1">
              One order number shared across ERP and Tally. Joins strictly by Tally GUID. Never
              edits or deletes existing Tally vouchers.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {canAddSyncedOrder && (
              <button
                type="button"
                onClick={openCreateModal}
                disabled={loading || !state}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-lg bg-emerald-700 text-white hover:bg-emerald-800 min-h-[40px]"
              >
                <Plus className="w-4 h-4" />
                New Sales Order
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleSync(true)}
              disabled={dryRunning || loading}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold rounded-lg border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 min-h-[40px]"
            >
              <Eye className="w-4 h-4" />
              {dryRunning ? 'Running Dry Run…' : 'Dry Run (Tally → ERP)'}
            </button>
            {canRunLiveSync && (
              <button
                type="button"
                onClick={() => void handleSync(false)}
                disabled={syncing || loading}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 min-h-[40px]"
              >
                <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
                {syncing ? 'Syncing…' : 'Sync Now'}
              </button>
            )}
          </div>
        </div>

        {/* Tally Connection Status Line */}
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs sm:text-sm">
          <div className="flex items-center gap-2 font-semibold text-slate-800">
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                state?.connection.online ? 'bg-emerald-600' : 'bg-amber-500'
              }`}
            />
            <span>
              Tally connection: {state?.connection.statusLabel || 'Offline'} · Last sync:{' '}
              {formatDateTime(state?.connection.lastSyncAt || null)}
            </span>
          </div>
          {isReadOnly && (
            <span className="text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded">
              Viewer Mode (Read-Only)
            </span>
          )}
        </div>
      </div>

      {errorBanner && (
        <div className="bg-rose-50 border border-rose-200 rounded-lg px-4 py-3 text-sm text-rose-800 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{errorBanner}</span>
        </div>
      )}

      {/* Dry Run Preview Panel */}
      {dryRunResult && (
        <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-blue-950">
                Dry Run Preview (Tally → ERP · Nothing Saved)
              </h2>
              <p className="text-xs text-blue-800 mt-0.5">{dryRunResult.message}</p>
            </div>
            <button
              type="button"
              onClick={() => setDryRunResult(null)}
              className="p-1.5 rounded-lg text-blue-700 hover:bg-blue-100"
              aria-label="Close Dry Run preview"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          {dryRunResult.items.length > 0 && (
            <div className="overflow-x-auto bg-white rounded-lg border border-blue-200">
              <table className="w-full text-xs text-left">
                <thead className="bg-blue-50 text-blue-900 border-b border-blue-200">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Action</th>
                    <th className="px-3 py-2 font-semibold">Order No.</th>
                    <th className="px-3 py-2 font-semibold">Party</th>
                    <th className="px-3 py-2 font-semibold">Amount</th>
                    <th className="px-3 py-2 font-semibold">Reason</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {dryRunResult.items.map((item, idx) => (
                    <tr key={`${item.tallyGuid}-${idx}`}>
                      <td className="px-3 py-2 font-mono font-semibold">{item.action}</td>
                      <td className="px-3 py-2 font-mono">{item.orderNumber}</td>
                      <td className="px-3 py-2">{item.partyName}</td>
                      <td className="px-3 py-2">{formatINR(item.totalAmount)}</td>
                      <td className="px-3 py-2 text-slate-600">{item.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Filters & Sales Orders List */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-base font-bold text-slate-900">
            Sales Orders ({filteredOrders.length})
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-2.5 top-2.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search order # or party…"
                className="pl-8 pr-3 py-1.5 text-sm border border-slate-300 rounded-lg w-48"
              />
            </div>
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | SalesOrderSyncStatus)}
              className="px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="all">All Statuses</option>
              <option value="draft">Draft</option>
              <option value="pushed">Pushed</option>
              <option value="synced">Synced</option>
              <option value="failed">Failed</option>
            </select>
            <select
              aria-label="Filter by origin"
              value={originFilter}
              onChange={(e) => setOriginFilter(e.target.value as 'all' | SalesOrderOrigin)}
              className="px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="all">All Origins</option>
              <option value="erp">ERP</option>
              <option value="tally">Tally</option>
            </select>
          </div>
        </div>

        {loading ? (
          <div className="py-8 text-center text-sm text-slate-500">Loading Sales Orders…</div>
        ) : filteredOrders.length === 0 ? (
          <div className="py-10 text-center border border-dashed border-slate-200 rounded-lg bg-slate-50/50 px-4">
            <p className="text-sm font-semibold text-slate-700">No Sales Orders yet</p>
            <p className="text-xs text-slate-500 mt-1">
              Your ERP starts empty. Click <strong>New Sales Order</strong> to punch an ERP order or{' '}
              <strong>Sync Now</strong> to pull orders created in Tally.
            </p>
          </div>
        ) : (
          <>
            {/* Mobile Card Layout */}
            <div className="md:hidden space-y-3">
              {filteredOrders.map((order) => {
                const isExpanded = expandedOrderId === order.id;
                const isBusy = pushingOrderId === order.id;
                return (
                  <div
                    key={order.id}
                    className="border border-slate-200 rounded-lg p-3.5 space-y-2.5 bg-white"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <button
                          type="button"
                          onClick={() => setExpandedOrderId(isExpanded ? null : order.id)}
                          className="inline-flex items-center gap-1 font-mono font-bold text-slate-900 text-sm"
                        >
                          {isExpanded ? (
                            <ChevronUp className="w-4 h-4" />
                          ) : (
                            <ChevronDown className="w-4 h-4" />
                          )}
                          {order.orderNumber}
                        </button>
                        <div className="text-xs font-medium text-slate-800 mt-0.5">
                          {order.partyName}
                        </div>
                        <div className="text-[11px] text-slate-500">{order.orderDate}</div>
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        <span
                          className={`inline-flex px-2 py-0.5 text-[11px] font-semibold uppercase rounded border ${statusBadgeClass(
                            order.status
                          )}`}
                        >
                          {order.status}
                        </span>
                        <span
                          className={`text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded border ${
                            order.origin === 'erp'
                              ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                              : 'bg-teal-50 text-teal-800 border-teal-200'
                          }`}
                        >
                          {order.origin}
                        </span>
                      </div>
                    </div>

                    {order.lastError && (
                      <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded px-2.5 py-1.5">
                        {order.lastError}
                      </div>
                    )}

                    <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                      <span className="text-sm font-bold text-slate-900">
                        {formatINR(order.totalAmount)}
                      </span>
                      <div>
                        {canPushSyncedOrder && order.origin === 'erp' && order.status === 'draft' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handlePushOrRetry(order.id, false)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-md bg-emerald-700 text-white hover:bg-emerald-800 disabled:opacity-60"
                          >
                            <Send className="w-3.5 h-3.5" />
                            {isBusy ? 'Pushing…' : 'Push to Tally'}
                          </button>
                        )}
                        {canPushSyncedOrder && order.origin === 'erp' && order.status === 'failed' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handlePushOrRetry(order.id, true)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-md bg-amber-600 text-white hover:bg-amber-700 disabled:opacity-60"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            {isBusy ? 'Retrying…' : 'Retry'}
                          </button>
                        )}
                        {order.status === 'synced' && (
                          <span className="inline-flex items-center gap-1 text-xs text-emerald-700 font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Tally Synced
                          </span>
                        )}
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="pt-2 border-t border-slate-100 space-y-1.5 text-xs">
                        {order.items.map((it) => (
                          <div key={it.id} className="flex justify-between text-slate-700">
                            <span className="truncate pr-2">
                              {it.stockItemName} ({it.quantity} {it.unit})
                            </span>
                            <span className="font-semibold shrink-0">{formatINR(it.amount)}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Desktop Table Layout */}
            <div className="hidden md:block overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs uppercase text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-3 py-3 font-semibold">Order No.</th>
                  <th className="px-3 py-3 font-semibold">Origin</th>
                  <th className="px-3 py-3 font-semibold">Party</th>
                  <th className="px-3 py-3 font-semibold">Date</th>
                  <th className="px-3 py-3 font-semibold text-right">Amount</th>
                  <th className="px-3 py-3 font-semibold">Status</th>
                  <th className="px-3 py-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredOrders.map((order) => {
                  const isExpanded = expandedOrderId === order.id;
                  const isBusy = pushingOrderId === order.id;
                  return (
                    <React.Fragment key={order.id}>
                      <tr className="hover:bg-slate-50/70">
                        <td className="px-3 py-3 font-mono font-bold text-slate-900">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedOrderId(isExpanded ? null : order.id)
                            }
                            className="inline-flex items-center gap-1 hover:text-emerald-700"
                          >
                            {isExpanded ? (
                              <ChevronUp className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" />
                            )}
                            {order.orderNumber}
                          </button>
                        </td>
                        <td className="px-3 py-3">
                          <span
                            className={`text-xs font-semibold uppercase px-2 py-0.5 rounded border ${
                              order.origin === 'erp'
                                ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                                : 'bg-teal-50 text-teal-800 border-teal-200'
                            }`}
                          >
                            {order.origin}
                          </span>
                        </td>
                        <td className="px-3 py-3">
                          <div className="font-medium text-slate-900">{order.partyName}</div>
                          <div className="text-[11px] font-mono text-slate-400">
                            GUID: {order.partyTallyGuid}
                          </div>
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap text-slate-600">
                          {order.orderDate}
                        </td>
                        <td className="px-3 py-3 text-right font-semibold text-slate-900 whitespace-nowrap">
                          {formatINR(order.totalAmount)}
                        </td>
                        <td className="px-3 py-3">
                          <span
                            className={`inline-flex px-2 py-0.5 text-xs font-semibold uppercase rounded border ${statusBadgeClass(
                              order.status
                            )}`}
                          >
                            {order.status}
                          </span>
                          {order.lastError && (
                            <div className="text-[11px] text-rose-700 mt-1 max-w-xs">
                              {order.lastError}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-3 text-right whitespace-nowrap">
                          {canPushSyncedOrder && order.origin === 'erp' && order.status === 'draft' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handlePushOrRetry(order.id, false)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-md bg-emerald-700 text-white hover:bg-emerald-800 disabled:opacity-60"
                            >
                              <Send className="w-3.5 h-3.5" />
                              {isBusy ? 'Pushing…' : 'Push to Tally'}
                            </button>
                          )}
                          {canPushSyncedOrder && order.origin === 'erp' && order.status === 'failed' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handlePushOrRetry(order.id, true)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-md bg-amber-600 text-white hover:bg-amber-700 disabled:opacity-60"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              {isBusy ? 'Retrying…' : 'Retry'}
                            </button>
                          )}
                          {order.status === 'synced' && (
                            <span className="inline-flex items-center gap-1 text-xs text-emerald-700 font-medium">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Tally Synced
                            </span>
                          )}
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr className="bg-slate-50/70">
                          <td colSpan={7} className="px-4 py-3">
                            <div className="text-xs space-y-2">
                              <div className="flex flex-wrap gap-4 text-slate-600">
                                <span>
                                  <strong>Tally Voucher GUID:</strong>{' '}
                                  <span className="font-mono">{order.tallyGuid || 'Not yet synced'}</span>
                                </span>
                                {order.narration && (
                                  <span>
                                    <strong>Narration:</strong> {order.narration}
                                  </span>
                                )}
                              </div>
                              <table className="w-full bg-white border border-slate-200 rounded text-xs">
                                <thead className="bg-slate-100 text-slate-600">
                                  <tr>
                                    <th className="px-3 py-1.5 text-left">Stock Item</th>
                                    <th className="px-3 py-1.5 text-left">Item Tally GUID</th>
                                    <th className="px-3 py-1.5 text-right">Qty</th>
                                    <th className="px-3 py-1.5 text-right">Rate</th>
                                    <th className="px-3 py-1.5 text-right">Amount</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                  {order.items.map((it) => (
                                    <tr key={it.id}>
                                      <td className="px-3 py-1.5 font-medium text-slate-900">
                                        {it.stockItemName}
                                      </td>
                                      <td className="px-3 py-1.5 font-mono text-slate-500">
                                        {it.stockItemTallyGuid}
                                      </td>
                                      <td className="px-3 py-1.5 text-right">
                                        {it.quantity} {it.unit}
                                      </td>
                                      <td className="px-3 py-1.5 text-right">{formatINR(it.rate)}</td>
                                      <td className="px-3 py-1.5 text-right font-semibold">
                                        {formatINR(it.amount)}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
          </>
        )}
      </div>

      {/* Conflicts & Sync Log Side-by-Side */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Conflicts Section */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              Conflicts ({state?.conflicts.length || 0})
            </h2>
            <span className="text-[11px] text-slate-500">Numbering & Missing Master GUIDs</span>
          </div>
          {!state || state.conflicts.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center border border-dashed border-slate-200 rounded-lg">
              No numbering or missing master data conflicts detected.
            </p>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {state.conflicts.map((c) => (
                <div
                  key={c.id}
                  className="p-3 rounded-lg border border-amber-200 bg-amber-50/60 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between font-semibold text-amber-950">
                    <span>
                      {c.orderNumber} · {c.type.replace(/_/g, ' ')}
                    </span>
                    <span className="text-[11px] font-normal text-amber-700">
                      {formatDateTime(c.createdAt)}
                    </span>
                  </div>
                  {c.missingName && (
                    <div className="font-semibold text-rose-800">
                      Missing Master: {c.missingName}
                    </div>
                  )}
                  <p className="text-amber-900">{c.details}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Sync Log Section */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">
              Sync Log ({state?.syncLogs.length || 0})
            </h2>
            <span className="text-[11px] text-slate-500">ERP → Tally & Tally → ERP</span>
          </div>
          {!state || state.syncLogs.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center border border-dashed border-slate-200 rounded-lg">
              No sync activity logged yet.
            </p>
          ) : (
            <div className="overflow-x-auto max-h-64 overflow-y-auto border border-slate-200 rounded-lg">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="px-2.5 py-2">Direction</th>
                    <th className="px-2.5 py-2">Order</th>
                    <th className="px-2.5 py-2">Status</th>
                    <th className="px-2.5 py-2">Message</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {state.syncLogs.slice(0, 25).map((log) => (
                    <tr key={log.id}>
                      <td className="px-2.5 py-2 font-mono whitespace-nowrap">{log.direction}</td>
                      <td className="px-2.5 py-2 font-mono font-semibold">{log.orderNumber}</td>
                      <td className="px-2.5 py-2 uppercase font-semibold">{log.status}</td>
                      <td className="px-2.5 py-2 text-slate-600">
                        {log.errorMessage || (log.tallyGuid ? `GUID ${log.tallyGuid}` : 'OK')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Create Sales Order Modal */}
      {showCreateModal && state && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-so-modal-title"
        >
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl max-w-2xl w-full p-5 space-y-4 my-8">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 id="new-so-modal-title" className="text-base font-bold text-slate-900">
                  New Sales Order (ERP → Tally)
                </h3>
                <p className="text-xs text-slate-500">
                  Next ERP Order Number:{' '}
                  <strong className="font-mono text-slate-800">
                    {state.nextOrderNumberPreview}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                {formError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Party (Tally Imported)
                </label>
                <SearchablePicker
                  value={partyId}
                  onChange={(val) => setPartyId(val)}
                  options={state.parties.map((p) => ({
                    value: p.id,
                    label: p.name,
                    code: p.tallyGuid || undefined,
                    group: 'Tally Party',
                    searchText: `${p.name} ${p.tallyGuid || ''}`,
                  }))}
                  ariaLabel="Party (Tally Imported)"
                  placeholder="Select party..."
                  searchPlaceholder="Search party by name or Tally GUID..."
                  headerLabel="Select Tally Party"
                  size="sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Order Date
                </label>
                <input
                  type="date"
                  value={orderDate}
                  onChange={(e) => setOrderDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-slate-700">
                  Stock Items (Tally GUID Verified)
                </label>
                <button
                  type="button"
                  onClick={() => {
                    const first = state.stockItems[0];
                    setLines((prev) => [
                      ...prev,
                      {
                        key: `line-${Date.now()}-${prev.length}`,
                        stockItemId: first?.id || '',
                        quantity: '1',
                        rate: first?.defaultRate ? String(first.defaultRate) : '',
                      },
                    ]);
                  }}
                  className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 inline-flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Line
                </button>
              </div>

              <div className="space-y-2">
                {lines.map((ln) => (
                  <div
                    key={ln.key}
                    className="grid grid-cols-12 gap-2 items-center bg-slate-50 p-2 rounded-lg border border-slate-200"
                  >
                    <SearchablePicker
                      ariaLabel="Stock item"
                      value={ln.stockItemId}
                      onChange={(val) => handleItemChange(ln.key, val)}
                      options={state.stockItems.map((it) => ({
                        value: it.id,
                        label: it.name,
                        meta: it.unit,
                        searchText: `${it.name} ${it.unit} ${it.tallyGuid || ''}`,
                      }))}
                      placeholder="Select stock item..."
                      searchPlaceholder="Search stock item by name or unit..."
                      headerLabel="Select Stock Item"
                      size="sm"
                      className="col-span-12 sm:col-span-6"
                    />
                    <input
                      type="number"
                      min={0.01}
                      step="any"
                      placeholder="Qty"
                      value={ln.quantity}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((x) => (x.key === ln.key ? { ...x, quantity: e.target.value } : x))
                        )
                      }
                      className="col-span-5 sm:col-span-2 px-2 py-1.5 text-xs border border-slate-300 rounded bg-white"
                    />
                    <input
                      type="number"
                      min={0.01}
                      step="any"
                      placeholder="Rate"
                      value={ln.rate}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((x) => (x.key === ln.key ? { ...x, rate: e.target.value } : x))
                        )
                      }
                      className="col-span-5 sm:col-span-3 px-2 py-1.5 text-xs border border-slate-300 rounded bg-white"
                    />
                    <button
                      type="button"
                      disabled={lines.length <= 1}
                      onClick={() => setLines((prev) => prev.filter((x) => x.key !== ln.key))}
                      className="col-span-2 sm:col-span-1 p-1.5 text-rose-600 hover:bg-rose-50 rounded disabled:opacity-30 flex justify-center"
                      aria-label="Remove line"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Narration (Optional)
              </label>
              <input
                type="text"
                value={narration}
                onChange={(e) => setNarration(e.target.value)}
                placeholder="Delivery note or reference…"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-t border-slate-100 pt-3">
              <div className="text-sm font-bold text-slate-900">
                Total: {formatINR(draftTotal)}
              </div>
              <div className="flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  disabled={creating}
                  onClick={() => void handleCreateOrder(false)}
                  className="px-4 py-2 text-sm font-semibold rounded-lg border border-slate-300 bg-white text-slate-800 hover:bg-slate-50"
                >
                  Save Draft
                </button>
                {canPushSyncedOrder && (
                  <button
                    type="button"
                    disabled={creating}
                    onClick={() => void handleCreateOrder(true)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-lg bg-emerald-700 text-white hover:bg-emerald-800"
                  >
                    <Send className="w-4 h-4" />
                    {creating ? 'Saving…' : 'Save & Push to Tally'}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
