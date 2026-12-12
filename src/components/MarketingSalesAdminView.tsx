import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Boxes,
  CheckCircle2,
  Eye,
  Plus,
  Receipt,
  RotateCcw,
  Search,
  Wallet,
  X,
} from 'lucide-react';
import { ERPUser } from '../types/erp';
import { ItemRecord } from '../types/itemManagement';
import { WarehouseStockMap } from '../types/saleOrders';
import {
  EmployeeMarketingMetrics,
  EnrichedMarketingInvoice,
  IssueStockInput,
  MarketingInvoice,
  MarketingPaymentMode,
  MarketingPaymentRecord,
  MarketingStockIssue,
  RecordMarketingPaymentInput,
} from '../types/marketingSales';
import {
  computeAdminMarketingMetrics,
  filterEmployeePerformanceRows,
  formatMarketingINR,
  getTodayIsoDate,
  validateMarketingPayment,
  validateStockIssue,
} from '../utils/marketingSales';

interface MarketingSalesAdminViewProps {
  currentUser: ERPUser;
  users: ERPUser[];
  itemsList: ItemRecord[];
  warehouseStock: WarehouseStockMap;
  stockIssues: MarketingStockIssue[];
  invoices: MarketingInvoice[];
  payments: MarketingPaymentRecord[];
  onIssueStock: (input: IssueStockInput) => { ok: boolean; error?: string };
  onReturnStock: (params: {
    employeeId: string;
    itemCode: string;
    itemName: string;
    itemSize: string;
    uom: string;
    quantity: number;
  }) => { ok: boolean; error?: string };
  onRecordPayment: (input: RecordMarketingPaymentInput) => { ok: boolean; error?: string };
  onEraseAllData: (restoreRemainingToWarehouse: boolean) => void;
}

const PAYMENT_MODES: MarketingPaymentMode[] = ['Cash', 'UPI', 'Bank Transfer', 'Cheque'];

export const MarketingSalesAdminView: React.FC<MarketingSalesAdminViewProps> = ({
  users,
  itemsList,
  warehouseStock,
  stockIssues,
  invoices,
  payments,
  onIssueStock,
  onReturnStock,
  onRecordPayment,
  onEraseAllData,
}) => {
  const [searchQuery, setSearchQuery] = useState('');

  // Stock Issue modal state
  const [isIssueModalOpen, setIsIssueModalOpen] = useState(false);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState('');
  const [itemEntryMode, setItemEntryMode] = useState<'master' | 'manual'>('master');
  const [selectedItemId, setSelectedItemId] = useState('');
  const [manualCode, setManualCode] = useState('');
  const [manualName, setManualName] = useState('');
  const [manualSize, setManualSize] = useState('');
  const [manualUom, setManualUom] = useState('PCS');
  const [issueQty, setIssueQty] = useState('');
  const [issueDate, setIssueDate] = useState(getTodayIsoDate());
  const [issueNotes, setIssueNotes] = useState('');
  const [allowOverride, setAllowOverride] = useState(false);
  const [issueFormError, setIssueFormError] = useState<string | null>(null);

  // Employee Details modal state
  const [inspectEmployeeId, setInspectEmployeeId] = useState<string | null>(null);
  const [inspectTab, setInspectTab] = useState<'stock' | 'history' | 'invoices'>('stock');

  // Admin quick Record Payment modal (from inside Employee Details)
  const [paymentTargetInvoice, setPaymentTargetInvoice] =
    useState<EnrichedMarketingInvoice | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(getTodayIsoDate());
  const [payMode, setPayMode] = useState<MarketingPaymentMode>('Cash');
  const [payRef, setPayRef] = useState('');
  const [paymentError, setPaymentError] = useState<string | null>(null);

  // Erase All Data (Factorize) modal state
  const [isEraseModalOpen, setIsEraseModalOpen] = useState(false);
  const [restoreStockOnErase, setRestoreStockOnErase] = useState(true);

  const activeItems = useMemo(
    () => itemsList.filter((i) => i.status !== 'Inactive'),
    [itemsList]
  );

  const metrics = useMemo(
    () => computeAdminMarketingMetrics(users, stockIssues, invoices, payments),
    [users, stockIssues, invoices, payments]
  );

  const filteredEmployees = useMemo(
    () => filterEmployeePerformanceRows(metrics.employeeRows, searchQuery),
    [metrics.employeeRows, searchQuery]
  );

  const inspectedEmployee: EmployeeMarketingMetrics | null = useMemo(
    () => metrics.employeeRows.find((r) => r.employeeId === inspectEmployeeId) || null,
    [metrics.employeeRows, inspectEmployeeId]
  );

  const inspectedEmployeeHistory = useMemo(() => {
    if (!inspectEmployeeId) return [];
    return stockIssues
      .filter((s) => s.employeeId === inspectEmployeeId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [inspectEmployeeId, stockIssues]);

  const openIssueModal = (prefillEmployeeId?: string) => {
    const defaultEmp = prefillEmployeeId || users[0]?.id || '';
    setSelectedEmployeeId(defaultEmp);
    if (activeItems.length > 0) {
      setItemEntryMode('master');
      setSelectedItemId(activeItems[0].id);
    } else {
      setItemEntryMode('manual');
      setSelectedItemId('');
    }
    setManualCode('');
    setManualName('');
    setManualSize('');
    setManualUom('PCS');
    setIssueQty('');
    setIssueDate(getTodayIsoDate());
    setIssueNotes('');
    setAllowOverride(false);
    setIssueFormError(null);
    setIsIssueModalOpen(true);
  };

  const selectedMasterItem = useMemo(
    () => activeItems.find((i) => i.id === selectedItemId) || null,
    [activeItems, selectedItemId]
  );

  const activeItemCode =
    itemEntryMode === 'master'
      ? (selectedMasterItem?.code || '').trim().toUpperCase()
      : manualCode.trim().toUpperCase();

  const currentMainStock = activeItemCode
    ? Math.max(0, Number(warehouseStock[activeItemCode] ?? 0))
    : 0;

  const handleSubmitIssue = (e: React.FormEvent) => {
    e.preventDefault();
    setIssueFormError(null);

    const isMaster = itemEntryMode === 'master' && selectedMasterItem;
    const payload: IssueStockInput = {
      employeeId: selectedEmployeeId,
      itemId: isMaster ? selectedMasterItem.id : undefined,
      itemCode: isMaster ? selectedMasterItem.code : manualCode.trim().toUpperCase(),
      itemName: isMaster ? selectedMasterItem.name : manualName.trim(),
      itemSize: isMaster ? selectedMasterItem.size : manualSize.trim(),
      uom: isMaster ? selectedMasterItem.uom : manualUom.trim() || 'PCS',
      quantity: Number(issueQty),
      issueDate,
      notes: issueNotes.trim() || undefined,
      allowMainStockOverride: allowOverride,
    };

    const validation = validateStockIssue(payload, warehouseStock);
    if (!validation.valid) {
      setIssueFormError(validation.error || 'Unable to issue stock.');
      return;
    }

    const res = onIssueStock(payload);
    if (!res.ok) {
      setIssueFormError(res.error || 'Failed to issue stock.');
      return;
    }

    setIsIssueModalOpen(false);
  };

  const openPaymentModal = (inv: EnrichedMarketingInvoice) => {
    setPaymentTargetInvoice(inv);
    setPayAmount(String(inv.pendingDue));
    setPayDate(getTodayIsoDate());
    setPayMode('Cash');
    setPayRef('');
    setPaymentError(null);
  };

  const handleSubmitAdminPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentTargetInvoice) return;
    setPaymentError(null);

    const payload: RecordMarketingPaymentInput = {
      invoiceId: paymentTargetInvoice.id,
      amount: Number(payAmount),
      paymentDate: payDate,
      paymentMode: payMode,
      referenceNo: payRef.trim() || undefined,
    };

    const check = validateMarketingPayment(payload, paymentTargetInvoice);
    if (!check.valid) {
      setPaymentError(check.error || 'Invalid payment amount.');
      return;
    }

    const res = onRecordPayment(payload);
    if (!res.ok) {
      setPaymentError(res.error || 'Could not record payment.');
      return;
    }

    setPaymentTargetInvoice(null);
  };

  const handleConfirmErase = () => {
    onEraseAllData(restoreStockOnErase);
    setIsEraseModalOpen(false);
    setInspectEmployeeId(null);
  };

  return (
    <div className="space-y-5 max-w-full">
      {/* Top Header Card */}
      <section className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="min-w-0">
          <div className="mb-2">
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200">
              Admin Workspace
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            Marketing Sales Admin Dashboard
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1 max-w-2xl">
            Centralized real-time oversight of all field sales employees, main inventory stock
            validation, and collection performance.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              setRestoreStockOnErase(true);
              setIsEraseModalOpen(true);
            }}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold shadow-sm transition-colors cursor-pointer flex-1 sm:flex-none"
          >
            <span>Erase All Data (Factorize)</span>
          </button>
          <button
            type="button"
            onClick={() => openIssueModal()}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold shadow-sm transition-colors cursor-pointer flex-1 sm:flex-none"
          >
            <Plus className="w-4 h-4" />
            <span>Stock Issue to Employee</span>
          </button>
        </div>
      </section>

      {/* 5 Tinted-Border KPI Cards (2 + 2 + 1 layout) */}
      <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* 1. Total Issued */}
        <div className="bg-white rounded-2xl border border-indigo-200/90 p-5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold tracking-wider uppercase text-indigo-800">
              TOTAL ISSUED
            </span>
            <Boxes className="w-4 h-4 text-indigo-600 shrink-0" />
          </div>
          <div className="text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums mt-2">
            {metrics.totalIssued}
          </div>
          <p className="text-xs text-slate-500 mt-1.5">Units assigned across team</p>
        </div>

        {/* 2. Remaining Stock */}
        <div className="bg-amber-50/20 rounded-2xl border border-amber-300/80 p-5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold tracking-wider uppercase text-amber-800">
              REMAINING STOCK
            </span>
            <Boxes className="w-4 h-4 text-amber-700 shrink-0" />
          </div>
          <div className="text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums mt-2">
            {metrics.remainingStock}
          </div>
          <p className="text-xs text-slate-500 mt-1.5">In field hands</p>
        </div>

        {/* 3. Total Sales */}
        <div className="bg-white rounded-2xl border border-sky-200/90 p-5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold tracking-wider uppercase text-blue-800">
              TOTAL SALES
            </span>
            <Receipt className="w-4 h-4 text-blue-600 shrink-0" />
          </div>
          <div className="text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums mt-2">
            {formatMarketingINR(metrics.totalSales)}
          </div>
          <p className="text-xs text-slate-500 mt-1.5">All salesperson invoices</p>
        </div>

        {/* 4. Total Collected */}
        <div className="bg-emerald-50/20 rounded-2xl border border-emerald-300/80 p-5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold tracking-wider uppercase text-emerald-800">
              TOTAL COLLECTED
            </span>
            <Wallet className="w-4 h-4 text-emerald-700 shrink-0" />
          </div>
          <div className="text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums mt-2">
            {formatMarketingINR(metrics.totalCollected)}
          </div>
          <p className="text-xs text-slate-500 mt-1.5">Realized payments</p>
        </div>

        {/* 5. Total Pending Dues (Full-width row) */}
        <div className="bg-rose-50/20 rounded-2xl border border-rose-200/90 p-5 shadow-xs sm:col-span-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold tracking-wider uppercase text-rose-800">
              TOTAL PENDING DUES
            </span>
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          </div>
          <div className="text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums mt-2">
            {formatMarketingINR(metrics.totalPendingDues)}
          </div>
          <p className="text-xs text-slate-500 mt-1.5">Outstanding balances</p>
        </div>
      </section>

      {/* Team Performance Section Card */}
      <section className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 sm:p-6">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 mb-5">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900">
              Marketing Sales Team Performance
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              Click any employee row to inspect their detailed workflow, issued stock, and invoice
              history.
            </p>
          </div>
          <div className="relative w-full md:w-80 shrink-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search employee by name or user ID..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
            />
          </div>
        </div>

        <div className="overflow-x-auto w-full rounded-xl border border-slate-200">
          <table className="min-w-[740px] w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50/90 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3.5 px-4">Employee Name &amp; User ID</th>
                <th className="py-3.5 px-3 text-center">Stock Issued</th>
                <th className="py-3.5 px-3 text-center">Remaining Stock</th>
                <th className="py-3.5 px-3 text-right">Total Sales</th>
                <th className="py-3.5 px-3 text-right">Collected</th>
                <th className="py-3.5 px-3 text-right">Pending Dues</th>
                <th className="py-3.5 px-4 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredEmployees.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-sm text-slate-500">
                    No matching employees found.
                  </td>
                </tr>
              ) : (
                filteredEmployees.map((row) => (
                  <tr
                    key={row.employeeId}
                    onClick={() => {
                      setInspectEmployeeId(row.employeeId);
                      setInspectTab('stock');
                    }}
                    className="hover:bg-slate-50/80 transition-colors cursor-pointer"
                  >
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-slate-900">{row.employeeName}</div>
                      <div className="text-xs font-mono text-slate-500 mt-0.5">
                        ID: {row.employeeUserId}
                      </div>
                    </td>
                    <td className="py-3.5 px-3 text-center font-medium text-slate-800 tabular-nums">
                      {row.stockIssued}
                    </td>
                    <td className="py-3.5 px-3 text-center font-bold text-emerald-700 tabular-nums">
                      {row.availableStock}
                    </td>
                    <td className="py-3.5 px-3 text-right font-medium text-slate-800 tabular-nums">
                      {formatMarketingINR(row.totalSales)}
                    </td>
                    <td className="py-3.5 px-3 text-right font-semibold text-emerald-600 tabular-nums">
                      {formatMarketingINR(row.collected)}
                    </td>
                    <td className="py-3.5 px-3 text-right font-semibold text-rose-600 tabular-nums">
                      {formatMarketingINR(row.pendingDues)}
                    </td>
                    <td
                      className="py-3.5 px-4 text-center"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setInspectEmployeeId(row.employeeId);
                          setInspectTab('stock');
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-emerald-700 hover:bg-emerald-50 cursor-pointer transition-colors"
                      >
                        <Eye className="w-4 h-4" />
                        <span>Details</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Stock Issue to Employee Modal */}
      {isIssueModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="stock-issue-modal-title"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
              <div>
                <h3
                  id="stock-issue-modal-title"
                  className="text-base sm:text-lg font-bold text-slate-900"
                >
                  Stock Issue to Employee
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Allocate inventory to field sales staff with Main Inventory validation.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsIssueModalOpen(false)}
                aria-label="Close stock issue modal"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitIssue} className="overflow-y-auto p-5 space-y-4">
              {issueFormError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{issueFormError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Select Field Employee *
                </label>
                <select
                  required
                  value={selectedEmployeeId}
                  onChange={(e) => {
                    setSelectedEmployeeId(e.target.value);
                    setIssueFormError(null);
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white text-slate-800"
                >
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} (ID: {u.userId}) — {u.role}
                    </option>
                  ))}
                </select>
              </div>

              {/* Item Source Switcher */}
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700">Item Selection *</span>
                {activeItems.length > 0 && (
                  <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setItemEntryMode('master');
                        setIssueFormError(null);
                      }}
                      className={`px-2.5 py-1 rounded-md font-medium cursor-pointer ${
                        itemEntryMode === 'master'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-500'
                      }`}
                    >
                      Master Item
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setItemEntryMode('manual');
                        setIssueFormError(null);
                      }}
                      className={`px-2.5 py-1 rounded-md font-medium cursor-pointer ${
                        itemEntryMode === 'manual'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-500'
                      }`}
                    >
                      Custom SKU
                    </button>
                  </div>
                )}
              </div>

              {itemEntryMode === 'master' && activeItems.length > 0 ? (
                <div>
                  <select
                    required
                    value={selectedItemId}
                    onChange={(e) => {
                      setSelectedItemId(e.target.value);
                      setIssueFormError(null);
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white text-slate-800"
                  >
                    {activeItems.map((it) => {
                      const mainAvail = Math.max(
                        0,
                        Number(warehouseStock[it.code.trim().toUpperCase()] ?? 0)
                      );
                      return (
                        <option key={it.id} value={it.id}>
                          {it.name} ({it.code}) — Main Stock: {mainAvail} {it.uom}
                        </option>
                      );
                    })}
                  </select>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Item Code / SKU *
                    </label>
                    <input
                      type="text"
                      required
                      value={manualCode}
                      onChange={(e) => {
                        setManualCode(e.target.value);
                        setIssueFormError(null);
                      }}
                      placeholder="e.g. SKU-101"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm uppercase font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Item Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={manualName}
                      onChange={(e) => {
                        setManualName(e.target.value);
                        setIssueFormError(null);
                      }}
                      placeholder="e.g. Heavy Duty Valve"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Size / Spec
                    </label>
                    <input
                      type="text"
                      value={manualSize}
                      onChange={(e) => setManualSize(e.target.value)}
                      placeholder="e.g. 2 inch"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Unit (UoM)
                    </label>
                    <input
                      type="text"
                      value={manualUom}
                      onChange={(e) => setManualUom(e.target.value)}
                      placeholder="PCS"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                    />
                  </div>
                </div>
              )}

              {/* Live Main Inventory Validation Banner */}
              {activeItemCode && (
                <div
                  className={`rounded-xl border px-3.5 py-2.5 text-xs flex items-center justify-between gap-2 ${
                    currentMainStock > 0
                      ? 'border-emerald-200 bg-emerald-50/50 text-emerald-800'
                      : 'border-amber-200 bg-amber-50/60 text-amber-900'
                  }`}
                >
                  <span>
                    Main Warehouse Stock for{' '}
                    <span className="font-mono font-bold">{activeItemCode}</span>
                  </span>
                  <span className="font-bold tabular-nums">{currentMainStock} units</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Issue Quantity *
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0.01"
                    required
                    value={issueQty}
                    onChange={(e) => {
                      setIssueQty(e.target.value);
                      setIssueFormError(null);
                    }}
                    placeholder="Enter units"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Issue Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={issueDate}
                    onChange={(e) => setIssueDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Remarks / Challan Note
                </label>
                <input
                  type="text"
                  value={issueNotes}
                  onChange={(e) => setIssueNotes(e.target.value)}
                  placeholder="Optional dispatch notes"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>

              {/* Admin override toggle for opening/sample stock */}
              <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowOverride}
                  onChange={(e) => {
                    setAllowOverride(e.target.checked);
                    setIssueFormError(null);
                  }}
                  className="mt-0.5 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
                />
                <span className="text-xs text-slate-600 leading-relaxed">
                  <span className="font-semibold text-slate-800">
                    Direct Opening Allocation (Admin Override)
                  </span>{' '}
                  — Issue stock directly without requiring Main Warehouse GRN balance.
                </span>
              </label>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsIssueModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Confirm Stock Issue</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Employee Details Inspection Modal */}
      {inspectedEmployee && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="inspect-employee-title"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h3
                    id="inspect-employee-title"
                    className="text-base sm:text-lg font-bold text-slate-900"
                  >
                    {inspectedEmployee.employeeName}
                  </h3>
                  <span className="px-2 py-0.5 rounded-md text-[11px] font-mono bg-slate-100 text-slate-600 border border-slate-200">
                    ID: {inspectedEmployee.employeeUserId}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Detailed workflow, assigned stock balance, and invoice collection history
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => openIssueModal(inspectedEmployee.employeeId)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Issue Stock</span>
                </button>
                <button
                  type="button"
                  onClick={() => setInspectEmployeeId(null)}
                  aria-label="Close employee details"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Summary KPI Strip */}
            <div className="px-5 py-3.5 bg-slate-50/70 border-b border-slate-200 grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              <div className="rounded-xl bg-white border border-slate-200 p-2.5">
                <div className="text-[10px] font-bold uppercase text-indigo-700">Issued</div>
                <div className="text-base font-bold text-slate-900 tabular-nums">
                  {inspectedEmployee.stockIssued}
                </div>
              </div>
              <div className="rounded-xl bg-white border border-slate-200 p-2.5">
                <div className="text-[10px] font-bold uppercase text-amber-700">Remaining</div>
                <div className="text-base font-bold text-emerald-700 tabular-nums">
                  {inspectedEmployee.availableStock}
                </div>
              </div>
              <div className="rounded-xl bg-white border border-slate-200 p-2.5">
                <div className="text-[10px] font-bold uppercase text-blue-700">Sales</div>
                <div className="text-base font-bold text-slate-900 tabular-nums">
                  {formatMarketingINR(inspectedEmployee.totalSales)}
                </div>
              </div>
              <div className="rounded-xl bg-white border border-slate-200 p-2.5">
                <div className="text-[10px] font-bold uppercase text-emerald-700">Collected</div>
                <div className="text-base font-bold text-emerald-600 tabular-nums">
                  {formatMarketingINR(inspectedEmployee.collected)}
                </div>
              </div>
              <div className="rounded-xl bg-white border border-slate-200 p-2.5 col-span-2 sm:col-span-1">
                <div className="text-[10px] font-bold uppercase text-rose-700">Pending Dues</div>
                <div className="text-base font-bold text-rose-600 tabular-nums">
                  {formatMarketingINR(inspectedEmployee.pendingDues)}
                </div>
              </div>
            </div>

            {/* Tabs */}
            <div className="px-5 pt-3 border-b border-slate-200 flex items-center gap-1 overflow-x-auto">
              {[
                {
                  id: 'stock' as const,
                  label: `Assigned Stock (${inspectedEmployee.stockBalances.length})`,
                },
                {
                  id: 'history' as const,
                  label: `Stock Issue Log (${inspectedEmployeeHistory.length})`,
                },
                {
                  id: 'invoices' as const,
                  label: `Invoices & Collections (${inspectedEmployee.invoices.length})`,
                },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setInspectTab(t.id)}
                  className={`px-3.5 py-2 text-xs sm:text-sm font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                    inspectTab === t.id
                      ? 'border-slate-900 text-slate-900'
                      : 'border-transparent text-slate-500 hover:text-slate-700'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {/* Tab Content */}
            <div className="overflow-y-auto p-5 flex-1">
              {inspectTab === 'stock' &&
                (inspectedEmployee.stockBalances.length === 0 ? (
                  <div className="py-10 text-center text-sm text-slate-500">
                    No stock assigned to {inspectedEmployee.employeeName} yet.
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-slate-200">
                    <table className="min-w-[600px] w-full text-left border-collapse text-xs sm:text-sm">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                          <th className="py-2.5 px-3">Item</th>
                          <th className="py-2.5 px-3 text-center">Issued</th>
                          <th className="py-2.5 px-3 text-center">Sold</th>
                          <th className="py-2.5 px-3 text-center">Available</th>
                          <th className="py-2.5 px-3 text-right">Return to Main Stock</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {inspectedEmployee.stockBalances.map((item) => (
                          <tr key={item.itemCode}>
                            <td className="py-2.5 px-3">
                              <div className="font-semibold text-slate-900">{item.itemName}</div>
                              <div className="text-xs font-mono text-slate-500">
                                {item.itemCode} · {item.uom}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-center tabular-nums">
                              {Math.max(0, item.issuedQty - item.returnedQty)}
                            </td>
                            <td className="py-2.5 px-3 text-center tabular-nums">{item.soldQty}</td>
                            <td className="py-2.5 px-3 text-center font-bold text-emerald-700 tabular-nums">
                              {item.availableQty}
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              <button
                                type="button"
                                disabled={item.availableQty <= 0}
                                onClick={() =>
                                  onReturnStock({
                                    employeeId: inspectedEmployee.employeeId,
                                    itemCode: item.itemCode,
                                    itemName: item.itemName,
                                    itemSize: item.itemSize,
                                    uom: item.uom,
                                    quantity: item.availableQty,
                                  })
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                <span>Return {item.availableQty}</span>
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ))}

              {inspectTab === 'history' &&
                (inspectedEmployeeHistory.length === 0 ? (
                  <div className="py-10 text-center text-sm text-slate-500">
                    No stock issue transactions recorded yet.
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-slate-200">
                    <table className="min-w-[580px] w-full text-left border-collapse text-xs sm:text-sm">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                          <th className="py-2.5 px-3">Ref # &amp; Date</th>
                          <th className="py-2.5 px-3">Item</th>
                          <th className="py-2.5 px-3 text-center">Qty Change</th>
                          <th className="py-2.5 px-3">Source</th>
                          <th className="py-2.5 px-3">Notes</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {inspectedEmployeeHistory.map((h) => (
                          <tr key={h.id}>
                            <td className="py-2.5 px-3">
                              <div className="font-mono font-semibold text-slate-800">
                                {h.issueNumber}
                              </div>
                              <div className="text-[11px] text-slate-500">{h.issueDate}</div>
                            </td>
                            <td className="py-2.5 px-3">
                              <div className="font-medium text-slate-900">{h.itemName}</div>
                              <div className="text-[11px] font-mono text-slate-500">
                                {h.itemCode}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-center font-bold tabular-nums">
                              <span
                                className={
                                  h.quantity >= 0 ? 'text-indigo-700' : 'text-amber-700'
                                }
                              >
                                {h.quantity >= 0 ? `+${h.quantity}` : h.quantity} {h.uom}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-xs text-slate-600">
                              {h.quantity < 0
                                ? 'Returned to Warehouse'
                                : h.deductedFromMainInventory
                                  ? 'Main Inventory'
                                  : 'Direct Allocation'}
                            </td>
                            <td className="py-2.5 px-3 text-xs text-slate-500">
                              {h.notes || '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ))}

              {inspectTab === 'invoices' &&
                (inspectedEmployee.invoices.length === 0 ? (
                  <div className="py-10 text-center text-sm text-slate-500">
                    No customer invoices created by {inspectedEmployee.employeeName} yet.
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-slate-200">
                    <table className="min-w-[660px] w-full text-left border-collapse text-xs sm:text-sm">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                          <th className="py-2.5 px-3">Invoice # &amp; Date</th>
                          <th className="py-2.5 px-3">Customer</th>
                          <th className="py-2.5 px-3 text-right">Total</th>
                          <th className="py-2.5 px-3 text-right">Collected</th>
                          <th className="py-2.5 px-3 text-right">Pending</th>
                          <th className="py-2.5 px-3 text-center">Status</th>
                          <th className="py-2.5 px-3 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {inspectedEmployee.invoices.map((inv) => (
                          <tr key={inv.id}>
                            <td className="py-2.5 px-3">
                              <div className="font-mono font-semibold text-slate-900">
                                {inv.invoiceNumber}
                              </div>
                              <div className="text-[11px] text-slate-500">{inv.invoiceDate}</div>
                            </td>
                            <td className="py-2.5 px-3 font-medium text-slate-900">
                              {inv.customerName}
                            </td>
                            <td className="py-2.5 px-3 text-right font-semibold tabular-nums">
                              {formatMarketingINR(inv.grandTotal)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-semibold text-emerald-600 tabular-nums">
                              {formatMarketingINR(inv.collectedAmount)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-semibold text-rose-600 tabular-nums">
                              {formatMarketingINR(inv.pendingDue)}
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              <span
                                className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                                  inv.paymentStatus === 'Paid'
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : inv.paymentStatus === 'Partial'
                                      ? 'bg-amber-50 text-amber-700'
                                      : 'bg-rose-50 text-rose-700'
                                }`}
                              >
                                {inv.paymentStatus}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              {inv.pendingDue > 0 ? (
                                <button
                                  type="button"
                                  onClick={() => openPaymentModal(inv)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                                >
                                  <Wallet className="w-3 h-3" />
                                  <span>Collect</span>
                                </button>
                              ) : (
                                <span className="text-xs text-emerald-700 font-medium">Settled</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* Admin Payment Recording Modal */}
      {paymentTargetInvoice && (
        <div
          className="fixed inset-0 z-[60] bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900">Record Payment Collection</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {paymentTargetInvoice.invoiceNumber} · {paymentTargetInvoice.customerName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPaymentTargetInvoice(null)}
                aria-label="Close admin payment modal"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmitAdminPayment} className="p-5 space-y-4">
              {paymentError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                  {paymentError}
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Amount (Pending: {formatMarketingINR(paymentTargetInvoice.pendingDue)}) *
                </label>
                <input
                  type="number"
                  step="any"
                  min="0.01"
                  required
                  value={payAmount}
                  onChange={(e) => {
                    setPayAmount(e.target.value);
                    setPaymentError(null);
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm tabular-nums"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Date</label>
                  <input
                    type="date"
                    required
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Mode</label>
                  <select
                    value={payMode}
                    onChange={(e) => setPayMode(e.target.value as MarketingPaymentMode)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
                  >
                    {PAYMENT_MODES.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Reference #
                </label>
                <input
                  type="text"
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                  placeholder="Optional UTR / receipt"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setPaymentTargetInvoice(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer"
                >
                  Save Payment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Erase All Data (Factorize) Confirmation Modal */}
      {isEraseModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="erase-marketing-data-title"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-red-50 border border-red-200 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 text-red-600" />
              </div>
              <div>
                <h3
                  id="erase-marketing-data-title"
                  className="text-base font-bold text-slate-900"
                >
                  Erase All Marketing Sales Data?
                </h3>
                <p className="text-xs text-slate-500">
                  Factorize resets only the Marketing Sales module.
                </p>
              </div>
            </div>

            <div className="p-5 space-y-4">
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                This will permanently clear all{' '}
                <span className="font-semibold text-slate-900">
                  {stockIssues.length} stock issues
                </span>
                ,{' '}
                <span className="font-semibold text-slate-900">
                  {invoices.length} customer invoices
                </span>
                , and{' '}
                <span className="font-semibold text-slate-900">
                  {payments.length} payment collections
                </span>
                . Other ERP modules and users remain untouched.
              </p>

              <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={restoreStockOnErase}
                  onChange={(e) => setRestoreStockOnErase(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-red-600 focus:ring-red-600"
                />
                <span className="text-xs text-slate-700 leading-relaxed">
                  Restore remaining field stock ({metrics.remainingStock} units) back to Main
                  Inventory before erasing.
                </span>
              </label>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsEraseModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmErase}
                  className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold cursor-pointer"
                >
                  Confirm Erase All
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
