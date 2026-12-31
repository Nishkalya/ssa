import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Boxes,
  CheckCircle2,
  Eye,
  Plus,
  Receipt,
  RotateCcw,
  Search,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { ERPUser } from '../types/erp';
import { PartyRecord } from '../types/partyManagement';
import { ItemRecord } from '../types/itemManagement';
import { WarehouseStockMap } from '../types/saleOrders';
import { SearchablePicker } from './SearchablePicker';
import {
  CreateMarketingInvoiceInput,
  EnrichedMarketingInvoice,
  IssueStockInput,
  MarketingInvoice,
  MarketingPaymentMode,
  MarketingPaymentRecord,
  MarketingStockIssue,
  RecordMarketingPaymentInput,
} from '../types/marketingSales';
import {
  MARKETING_GST_OPTIONS,
  calculateMarketingInvoiceTotals,
  calculateMarketingLineItem,
  computeEmployeeMarketingMetrics,
  filterMarketingInvoices,
  formatMarketingINR,
  getTodayIsoDate,
  validateMarketingInvoiceInput,
  validateMarketingPayment,
  validateStockIssueBatch,
} from '../utils/marketingSales';
import { hasPermission } from '../utils/permissions';

interface MarketingSalesViewProps {
  currentUser: ERPUser;
  partyList: PartyRecord[];
  itemsList: ItemRecord[];
  warehouseStock: WarehouseStockMap;
  stockIssues: MarketingStockIssue[];
  invoices: MarketingInvoice[];
  payments: MarketingPaymentRecord[];
  onCreateInvoice: (input: CreateMarketingInvoiceInput) => { ok: boolean; error?: string };
  onRecordPayment: (input: RecordMarketingPaymentInput) => { ok: boolean; error?: string };
  onIssueStock: (input: IssueStockInput) => { ok: boolean; error?: string };
  onIssueStockBatch?: (inputs: IssueStockInput[]) => { ok: boolean; error?: string; count?: number };
  onReturnStock: (params: {
    employeeId: string;
    itemCode: string;
    itemName: string;
    itemSize: string;
    uom: string;
    quantity: number;
  }) => { ok: boolean; error?: string };
}

interface DraftAllocItem {
  itemId: string;
  itemCode: string;
  qty: string;
}

interface DraftLine {
  id: string;
  itemCode: string;
  qty: string;
  rate: string;
  gstPercent: number;
}

const PAYMENT_MODES: MarketingPaymentMode[] = ['Cash', 'UPI', 'Bank Transfer', 'Cheque'];

export const MarketingSalesView: React.FC<MarketingSalesViewProps> = ({
  currentUser,
  partyList,
  itemsList,
  warehouseStock,
  stockIssues,
  invoices,
  payments,
  onCreateInvoice,
  onRecordPayment,
  onIssueStock,
  onIssueStockBatch,
  onReturnStock,
}) => {
  const canAddMarketing = hasPermission(currentUser, 'marketing_sales.workspace.add');
  const canEditMarketing = hasPermission(currentUser, 'marketing_sales.workspace.edit');

  const [searchQuery, setSearchQuery] = useState('');

  // Self-Allocate modal state (supports multiple items + quick search trigger)
  const [isSelfAllocateOpen, setIsSelfAllocateOpen] = useState(false);
  const [allocItems, setAllocItems] = useState<DraftAllocItem[]>([]);
  const [allocPickerOpenSignal, setAllocPickerOpenSignal] = useState(0);
  const [allocDate, setAllocDate] = useState(getTodayIsoDate());
  const [allocNotes, setAllocNotes] = useState('');
  const [allocError, setAllocError] = useState<string | null>(null);

  // Create Invoice modal state
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [selectedPartyId, setSelectedPartyId] = useState<string>('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(getTodayIsoDate());
  const [draftLines, setDraftLines] = useState<DraftLine[]>([]);
  const [initialPaymentAmount, setInitialPaymentAmount] = useState('');
  const [initialPaymentMode, setInitialPaymentMode] = useState<MarketingPaymentMode>('Cash');
  const [initialPaymentRef, setInitialPaymentRef] = useState('');
  const [remarks, setRemarks] = useState('');
  const [invoiceFormError, setInvoiceFormError] = useState<string | null>(null);

  // Record Payment modal state
  const [paymentTargetInvoiceId, setPaymentTargetInvoiceId] = useState<string | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(getTodayIsoDate());
  const [payMode, setPayMode] = useState<MarketingPaymentMode>('Cash');
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [paymentFormError, setPaymentFormError] = useState<string | null>(null);

  // View Invoice modal state
  const [viewInvoiceId, setViewInvoiceId] = useState<string | null>(null);

  const metrics = useMemo(
    () => computeEmployeeMarketingMetrics(currentUser, stockIssues, invoices, payments),
    [currentUser, stockIssues, invoices, payments]
  );

  const availableBalances = useMemo(
    () => metrics.stockBalances.filter((b) => b.availableQty > 0),
    [metrics.stockBalances]
  );

  const filteredInvoices = useMemo(
    () => filterMarketingInvoices(metrics.invoices, searchQuery),
    [metrics.invoices, searchQuery]
  );

  const customerParties = useMemo(
    () =>
      partyList.filter(
        (p) => p.status !== 'Inactive' && (p.partyType === 'Customer' || p.partyType === 'Both')
      ),
    [partyList]
  );

  const paymentTargetInvoice: EnrichedMarketingInvoice | null = useMemo(
    () => metrics.invoices.find((i) => i.id === paymentTargetInvoiceId) || null,
    [metrics.invoices, paymentTargetInvoiceId]
  );

  const viewInvoice: EnrichedMarketingInvoice | null = useMemo(
    () => metrics.invoices.find((i) => i.id === viewInvoiceId) || null,
    [metrics.invoices, viewInvoiceId]
  );

  const openCreateInvoiceModal = (prefillItemCode?: string) => {
    setSelectedPartyId('');
    setCustomerName('');
    setCustomerPhone('');
    setInvoiceDate(getTodayIsoDate());
    setInitialPaymentAmount('');
    setInitialPaymentMode('Cash');
    setInitialPaymentRef('');
    setRemarks('');
    setInvoiceFormError(null);

    const defaultCode =
      prefillItemCode && availableBalances.some((b) => b.itemCode === prefillItemCode)
        ? prefillItemCode
        : availableBalances[0]?.itemCode || '';

    setDraftLines(
      defaultCode
        ? [
            {
              id: `dl-${Date.now()}`,
              itemCode: defaultCode,
              qty: '1',
              rate: '',
              gstPercent: 18,
            },
          ]
        : []
    );
    setIsCreateOpen(true);
  };

  const handleSelectParty = (partyId: string) => {
    setSelectedPartyId(partyId);
    if (!partyId) return;
    const found = customerParties.find((p) => p.id === partyId);
    if (found) {
      setCustomerName(found.name);
      setCustomerPhone(found.phoneNumber || '');
    }
  };

  const handleAddLine = () => {
    const usedCodes = new Set(draftLines.map((d) => d.itemCode));
    const nextItem =
      availableBalances.find((b) => !usedCodes.has(b.itemCode)) || availableBalances[0];
    if (!nextItem) return;
    setDraftLines((prev) => [
      ...prev,
      {
        id: `dl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        itemCode: nextItem.itemCode,
        qty: '1',
        rate: '',
        gstPercent: 18,
      },
    ]);
  };

  const handleUpdateLine = (id: string, patch: Partial<DraftLine>) => {
    setDraftLines((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)));
    setInvoiceFormError(null);
  };

  const handleRemoveLine = (id: string) => {
    setDraftLines((prev) => prev.filter((l) => l.id !== id));
    setInvoiceFormError(null);
  };

  const computedPreview = useMemo(() => {
    const balanceMap = new Map(metrics.stockBalances.map((b) => [b.itemCode, b]));
    const items = draftLines
      .map((line) => {
        const bal = balanceMap.get(line.itemCode);
        if (!bal) return null;
        return calculateMarketingLineItem({
          id: line.id,
          itemId: bal.itemId,
          itemCode: bal.itemCode,
          itemName: bal.itemName,
          itemSize: bal.itemSize,
          uom: bal.uom,
          qty: Number(line.qty) || 0,
          rate: Number(line.rate) || 0,
          gstPercent: line.gstPercent,
        });
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    return {
      items,
      totals: calculateMarketingInvoiceTotals(items),
    };
  }, [draftLines, metrics.stockBalances]);

  const handleSubmitInvoice = (e: React.FormEvent) => {
    e.preventDefault();
    setInvoiceFormError(null);

    const balanceMap = new Map(metrics.stockBalances.map((b) => [b.itemCode, b]));
    const mappedItems = draftLines
      .map((line) => {
        const bal = balanceMap.get(line.itemCode);
        if (!bal) return null;
        return {
          itemId: bal.itemId,
          itemCode: bal.itemCode,
          itemName: bal.itemName,
          itemSize: bal.itemSize,
          uom: bal.uom,
          qty: Number(line.qty),
          rate: Number(line.rate),
          gstPercent: line.gstPercent,
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    const payload: CreateMarketingInvoiceInput = {
      employeeId: currentUser.id,
      customerId: selectedPartyId || undefined,
      customerName: customerName.trim(),
      customerPhone: customerPhone.trim() || undefined,
      invoiceDate,
      items: mappedItems,
      initialPaymentAmount: initialPaymentAmount.trim() ? Number(initialPaymentAmount) : 0,
      initialPaymentMode,
      initialPaymentRef: initialPaymentRef.trim() || undefined,
      remarks: remarks.trim() || undefined,
    };

    const check = validateMarketingInvoiceInput(payload, metrics.stockBalances);
    if (!check.valid) {
      setInvoiceFormError(check.error || 'Please check invoice details.');
      return;
    }

    const res = onCreateInvoice(payload);
    if (!res.ok) {
      setInvoiceFormError(res.error || 'Could not create invoice.');
      return;
    }

    setIsCreateOpen(false);
  };

  const openPaymentModal = (inv: EnrichedMarketingInvoice) => {
    setPaymentTargetInvoiceId(inv.id);
    setPayAmount(String(inv.pendingDue));
    setPayDate(getTodayIsoDate());
    setPayMode('Cash');
    setPayRef('');
    setPayNotes('');
    setPaymentFormError(null);
  };

  const handleSubmitPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentTargetInvoice) return;
    setPaymentFormError(null);

    const payload: RecordMarketingPaymentInput = {
      invoiceId: paymentTargetInvoice.id,
      amount: Number(payAmount),
      paymentDate: payDate,
      paymentMode: payMode,
      referenceNo: payRef.trim() || undefined,
      notes: payNotes.trim() || undefined,
    };

    const check = validateMarketingPayment(payload, paymentTargetInvoice);
    if (!check.valid) {
      setPaymentFormError(check.error || 'Invalid payment amount.');
      return;
    }

    const res = onRecordPayment(payload);
    if (!res.ok) {
      setPaymentFormError(res.error || 'Failed to record payment.');
      return;
    }

    setPaymentTargetInvoiceId(null);
  };

  const activeMasterItems = useMemo(
    () => (itemsList || []).filter((i) => i.status !== 'Inactive'),
    [itemsList]
  );

  const allocItemMap = useMemo(() => {
    const map = new Map<string, ItemRecord>();
    for (const item of activeMasterItems) {
      map.set(item.id, item);
    }
    return map;
  }, [activeMasterItems]);

  const allocItemIdsSet = useMemo(
    () => new Set(allocItems.map((entry) => entry.itemId)),
    [allocItems]
  );

  const totalAllocUnits = useMemo(
    () =>
      Number(
        allocItems
          .reduce((sum, entry) => {
            const q = Number(entry.qty);
            return sum + (Number.isFinite(q) && q > 0 ? q : 0);
          }, 0)
          .toFixed(2)
      ),
    [allocItems]
  );

  const handleOpenSelfAllocate = () => {
    const preferred =
      activeMasterItems.find((it) => Number(warehouseStock[it.code.trim().toUpperCase()] ?? 0) > 0) ||
      activeMasterItems[0];
    setAllocItems(
      preferred
        ? [{ itemId: preferred.id, itemCode: preferred.code.trim().toUpperCase(), qty: '1' }]
        : []
    );
    setAllocDate(getTodayIsoDate());
    setAllocNotes('');
    setAllocError(null);
    setIsSelfAllocateOpen(true);
  };

  const handleAddAllocItem = (itemId: string) => {
    if (!itemId) return;
    const found = allocItemMap.get(itemId);
    if (!found) return;
    setAllocError(null);
    setAllocItems((prev) => {
      if (prev.some((entry) => entry.itemId === itemId)) {
        return prev;
      }
      return [
        ...prev,
        {
          itemId: found.id,
          itemCode: found.code.trim().toUpperCase(),
          qty: '1',
        },
      ];
    });
  };

  const handleUpdateAllocItemQty = (itemId: string, qty: string) => {
    setAllocError(null);
    setAllocItems((prev) =>
      prev.map((entry) => (entry.itemId === itemId ? { ...entry, qty } : entry))
    );
  };

  const handleRemoveAllocItem = (itemId: string) => {
    setAllocError(null);
    setAllocItems((prev) => prev.filter((entry) => entry.itemId !== itemId));
  };

  const handleConfirmSelfAllocate = (e: React.FormEvent) => {
    e.preventDefault();
    setAllocError(null);

    if (allocItems.length === 0) {
      setAllocError('Search and select at least one master item to allocate.');
      return;
    }

    const payloads: IssueStockInput[] = [];
    for (const entry of allocItems) {
      const item = allocItemMap.get(entry.itemId);
      if (!item) {
        setAllocError('One of the selected items is no longer available.');
        return;
      }
      const qtyNum = Number(entry.qty);
      payloads.push({
        employeeId: currentUser.id,
        itemId: item.id,
        itemCode: item.code,
        itemName: item.name,
        itemSize: item.size,
        uom: item.uom,
        quantity: qtyNum,
        issueDate: allocDate,
        notes: allocNotes.trim() || 'Self-allocated by employee',
        allowMainStockOverride: false,
      });
    }

    const validation = validateStockIssueBatch(payloads, warehouseStock);
    if (!validation.valid) {
      setAllocError(validation.error || 'Invalid stock allocation.');
      return;
    }

    if (onIssueStockBatch) {
      const res = onIssueStockBatch(payloads);
      if (!res.ok) {
        setAllocError(res.error || 'Failed to allocate stock.');
        return;
      }
    } else {
      for (const payload of payloads) {
        const res = onIssueStock(payload);
        if (!res.ok) {
          setAllocError(res.error || 'Failed to allocate stock.');
          return;
        }
      }
    }

    setIsSelfAllocateOpen(false);
  };

  const handleReturnItem = (item: {
    itemCode: string;
    itemName: string;
    itemSize: string;
    uom: string;
    availableQty: number;
  }) => {
    if (item.availableQty <= 0) return;
    const res = onReturnStock({
      employeeId: currentUser.id,
      itemCode: item.itemCode,
      itemName: item.itemName,
      itemSize: item.itemSize,
      uom: item.uom,
      quantity: item.availableQty,
    });
    if (!res.ok) {
      alert(res.error || 'Could not return stock.');
    }
  };

  return (
    <div className="space-y-5 max-w-full">
      {/* Top Header Card */}
      <section className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5 mb-2">
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/80">
              Employee Workspace
            </span>
            <span className="text-xs sm:text-sm text-slate-500">
              Logged in as <span className="font-medium text-slate-700">{currentUser.name}</span>
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            Marketing Sales
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Manage your assigned stock, create customer invoices, and record payment collections.
          </p>
        </div>
        {canAddMarketing && (
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleOpenSelfAllocate}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold shadow-sm transition-colors cursor-pointer"
            >
              <Boxes className="w-4 h-4" />
              <span>Self-Allocate Stock</span>
            </button>
            <button
              type="button"
              onClick={() => openCreateInvoiceModal()}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold shadow-sm transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Create Invoice</span>
            </button>
          </div>
        )}
      </section>

      {/* 5 Tinted-Border KPI Cards (2 + 2 + 1 layout) */}
      <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* 1. Stock Issued */}
        <div className="bg-white rounded-2xl border border-indigo-200/90 p-5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold tracking-wider uppercase text-indigo-800">
              STOCK ISSUED
            </span>
            <Boxes className="w-4 h-4 text-indigo-600 shrink-0" />
          </div>
          <div className="text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums mt-2">
            {metrics.stockIssued}
          </div>
          <p className="text-xs text-slate-500 mt-1.5">Total units assigned by admin</p>
        </div>

        {/* 2. Available Stock */}
        <div className="bg-amber-50/20 rounded-2xl border border-amber-300/80 p-5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold tracking-wider uppercase text-amber-800">
              AVAILABLE STOCK
            </span>
            <Boxes className="w-4 h-4 text-amber-700 shrink-0" />
          </div>
          <div className="text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums mt-2">
            {metrics.availableStock}
          </div>
          <p className="text-xs text-slate-500 mt-1.5">Ready for customer sales</p>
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
          <p className="text-xs text-slate-500 mt-1.5">
            {metrics.invoiceCount} {metrics.invoiceCount === 1 ? 'invoice' : 'invoices'} generated
          </p>
        </div>

        {/* 4. Collected */}
        <div className="bg-emerald-50/20 rounded-2xl border border-emerald-300/80 p-5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold tracking-wider uppercase text-emerald-800">
              COLLECTED
            </span>
            <Wallet className="w-4 h-4 text-emerald-700 shrink-0" />
          </div>
          <div className="text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums mt-2">
            {formatMarketingINR(metrics.collected)}
          </div>
          <p className="text-xs text-slate-500 mt-1.5">Payments received</p>
        </div>

        {/* 5. Pending Dues (Full-width row) */}
        <div className="bg-rose-50/20 rounded-2xl border border-rose-200/90 p-5 shadow-xs sm:col-span-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold tracking-wider uppercase text-rose-800">
              PENDING DUES
            </span>
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          </div>
          <div className="text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums mt-2">
            {formatMarketingINR(metrics.pendingDues)}
          </div>
          <p className="text-xs text-slate-500 mt-1.5">Outstanding collection</p>
        </div>
      </section>

      {/* Card 1: My Assigned Stock Balance */}
      <section className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base sm:text-lg font-bold text-slate-900">
            My Assigned Stock Balance
          </h2>
          {metrics.stockBalances.length > 0 && (
            <span className="text-xs font-medium text-slate-500">
              {metrics.stockBalances.length} {metrics.stockBalances.length === 1 ? 'item' : 'items'} assigned
            </span>
          )}
        </div>

        {metrics.stockBalances.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500">
            No stock has been issued to you by Admin yet.
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto w-full rounded-xl border border-slate-200">
            <table className="min-w-[640px] w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/90 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Item &amp; Code</th>
                  <th className="py-3 px-3">Size / UoM</th>
                  <th className="py-3 px-3 text-center">Issued</th>
                  <th className="py-3 px-3 text-center">Sold</th>
                  <th className="py-3 px-3 text-center">Available</th>
                  <th className="py-3 px-3">Last Issued</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {metrics.stockBalances.map((item) => (
                  <tr key={item.itemCode} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{item.itemName}</div>
                      <div className="text-xs font-mono text-slate-500">{item.itemCode}</div>
                    </td>
                    <td className="py-3 px-3 text-slate-600 text-xs">
                      {item.itemSize ? `${item.itemSize} · ` : ''}
                      {item.uom}
                    </td>
                    <td className="py-3 px-3 text-center tabular-nums font-medium text-slate-700">
                      {Math.max(0, item.issuedQty - item.returnedQty)}
                    </td>
                    <td className="py-3 px-3 text-center tabular-nums text-slate-600">
                      {item.soldQty}
                    </td>
                    <td className="py-3 px-3 text-center">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold tabular-nums ${
                          item.availableQty > 0
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-slate-100 text-slate-500 border border-slate-200'
                        }`}
                      >
                        {item.availableQty} {item.uom}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-500 tabular-nums">
                      {item.lastIssueDate || '—'}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {canEditMarketing && (
                          <button
                            type="button"
                            disabled={item.availableQty <= 0}
                            onClick={() => handleReturnItem(item)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Return</span>
                          </button>
                        )}
                        {canAddMarketing && (
                          <button
                            type="button"
                            disabled={item.availableQty <= 0}
                            onClick={() => openCreateInvoiceModal(item.itemCode)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-emerald-50 text-emerald-700 hover:bg-emerald-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Invoice</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Card 2: My Invoices & Payment Status */}
      <section className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
          <h2 className="text-base sm:text-lg font-bold text-slate-900">
            My Invoices &amp; Payment Status
          </h2>
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search invoices or party..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
            />
          </div>
        </div>

        {metrics.invoices.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 py-12 px-4 text-center text-sm text-slate-500">
            No invoices created yet. Click &quot;Create Invoice&quot; to start.
          </div>
        ) : filteredInvoices.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 py-10 px-4 text-center text-sm text-slate-500">
            No invoices match &quot;{searchQuery}&quot;.
          </div>
        ) : (
          <div className="overflow-x-auto w-full rounded-xl border border-slate-200">
            <table className="min-w-[780px] w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/90 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Invoice # &amp; Date</th>
                  <th className="py-3 px-3">Customer / Party</th>
                  <th className="py-3 px-3 text-center">Items</th>
                  <th className="py-3 px-3 text-right">Total</th>
                  <th className="py-3 px-3 text-right">Collected</th>
                  <th className="py-3 px-3 text-right">Pending Due</th>
                  <th className="py-3 px-3 text-center">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredInvoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900 font-mono text-xs sm:text-sm">
                        {inv.invoiceNumber}
                      </div>
                      <div className="text-xs text-slate-500 tabular-nums">{inv.invoiceDate}</div>
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-medium text-slate-900">{inv.customerName}</div>
                      {inv.customerPhone && (
                        <div className="text-xs text-slate-500">{inv.customerPhone}</div>
                      )}
                    </td>
                    <td className="py-3 px-3 text-center text-xs text-slate-600">
                      {inv.items.length} {inv.items.length === 1 ? 'line' : 'lines'} (
                      {inv.items.reduce((s, li) => s + li.qty, 0)} qty)
                    </td>
                    <td className="py-3 px-3 text-right font-semibold text-slate-900 tabular-nums">
                      {formatMarketingINR(inv.grandTotal)}
                    </td>
                    <td className="py-3 px-3 text-right font-semibold text-emerald-600 tabular-nums">
                      {formatMarketingINR(inv.collectedAmount)}
                    </td>
                    <td className="py-3 px-3 text-right font-semibold text-rose-600 tabular-nums">
                      {formatMarketingINR(inv.pendingDue)}
                    </td>
                    <td className="py-3 px-3 text-center">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                          inv.paymentStatus === 'Paid'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : inv.paymentStatus === 'Partial'
                              ? 'bg-amber-50 text-amber-700 border border-amber-200'
                              : 'bg-rose-50 text-rose-700 border border-rose-200'
                        }`}
                      >
                        {inv.paymentStatus}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {canAddMarketing && inv.pendingDue > 0 && (
                          <button
                            type="button"
                            onClick={() => openPaymentModal(inv)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer transition-colors"
                          >
                            <Wallet className="w-3.5 h-3.5" />
                            <span>Record Payment</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setViewInvoiceId(inv.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer transition-colors"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>View</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Create Invoice Modal */}
      {isCreateOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-marketing-invoice-title"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h3
                  id="create-marketing-invoice-title"
                  className="text-base sm:text-lg font-bold text-slate-900"
                >
                  Create Customer Invoice
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Bill directly from your assigned stock balance ({currentUser.name})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsCreateOpen(false)}
                aria-label="Close create invoice modal"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitInvoice} className="overflow-y-auto p-5 space-y-5">
              {availableBalances.length === 0 ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 flex items-start gap-2.5">
                  <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold">No Available Assigned Stock</div>
                    <p className="text-xs text-amber-800 mt-1">
                      You currently have 0 units available to invoice. Ask Admin to issue stock to
                      your account from the Marketing Sales Admin Dashboard first.
                    </p>
                  </div>
                </div>
              ) : (
                <>
                  {invoiceFormError && (
                    <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs sm:text-sm text-rose-800 flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                      <span>{invoiceFormError}</span>
                    </div>
                  )}

                  {/* Customer & Date */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                    {customerParties.length > 0 && (
                      <div className="sm:col-span-3">
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Select Existing Party (Optional)
                        </label>
                        <SearchablePicker
                          value={selectedPartyId}
                          onChange={(val) => handleSelectParty(val)}
                          options={customerParties.map((p) => ({
                            value: p.id,
                            label: p.name,
                            code: p.code || undefined,
                            group: p.partyType || undefined,
                            subtitle: p.phoneNumber || undefined,
                            searchText: `${p.name} ${p.code || ''} ${p.phoneNumber || ''} ${p.partyType || ''}`,
                          }))}
                          emptyOptionLabel="-- Enter walk-in / custom party below --"
                          placeholder="-- Enter walk-in / custom party below --"
                          searchPlaceholder="Search party by name, code, or phone..."
                          headerLabel="Select Party"
                          allowClear
                        />
                      </div>
                    )}

                    <div className="sm:col-span-1">
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Customer / Party Name *
                      </label>
                      <input
                        type="text"
                        required
                        value={customerName}
                        onChange={(e) => {
                          setCustomerName(e.target.value);
                          setInvoiceFormError(null);
                        }}
                        placeholder="e.g. Sharma Hardware Store"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Phone Number
                      </label>
                      <input
                        type="text"
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(e.target.value)}
                        placeholder="Optional mobile"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Invoice Date *
                      </label>
                      <input
                        type="date"
                        required
                        value={invoiceDate}
                        onChange={(e) => setInvoiceDate(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                      />
                    </div>
                  </div>

                  {/* Line Items */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-bold uppercase tracking-wider text-slate-600">
                        Invoice Items (Assigned Stock Only)
                      </label>
                      <button
                        type="button"
                        onClick={handleAddLine}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Line</span>
                      </button>
                    </div>

                    <div className="space-y-2.5">
                      {draftLines.map((line) => {
                        const bal = availableBalances.find((b) => b.itemCode === line.itemCode);
                        const qtyNum = Number(line.qty) || 0;
                        const rateNum = Number(line.rate) || 0;
                        const linePreview = bal
                          ? calculateMarketingLineItem({
                              itemCode: bal.itemCode,
                              itemName: bal.itemName,
                              itemSize: bal.itemSize,
                              uom: bal.uom,
                              qty: qtyNum,
                              rate: rateNum,
                              gstPercent: line.gstPercent,
                            })
                          : null;

                        return (
                          <div
                            key={line.id}
                            className="p-3 rounded-xl border border-slate-200 bg-slate-50/50 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end"
                          >
                            <div className="sm:col-span-4">
                              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                Assigned Item
                              </label>
                              <SearchablePicker
                                value={line.itemCode}
                                onChange={(val) =>
                                  handleUpdateLine(line.id, { itemCode: val })
                                }
                                options={availableBalances.map((b) => ({
                                  value: b.itemCode,
                                  label: b.itemName,
                                  code: b.itemCode,
                                  group: b.itemSize || undefined,
                                  meta: `Avail: ${b.availableQty} ${b.uom}`,
                                  searchText: `${b.itemName} ${b.itemCode} ${b.itemSize || ''} ${b.uom}`,
                                }))}
                                ariaLabel="Assigned Item"
                                placeholder="Select assigned item..."
                                searchPlaceholder="Search item by name, SKU code, or size..."
                                headerLabel="Select Assigned Item"
                                size="sm"
                              />
                            </div>

                            <div className="sm:col-span-2">
                              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                Qty {bal ? `(Max ${bal.availableQty})` : ''}
                              </label>
                              <input
                                type="number"
                                step="any"
                                min="0.01"
                                required
                                value={line.qty}
                                onChange={(e) => handleUpdateLine(line.id, { qty: e.target.value })}
                                className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-sm bg-white tabular-nums"
                              />
                            </div>

                            <div className="sm:col-span-2">
                              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                Rate (₹)
                              </label>
                              <input
                                type="number"
                                step="any"
                                min="0.01"
                                required
                                value={line.rate}
                                onChange={(e) =>
                                  handleUpdateLine(line.id, { rate: e.target.value })
                                }
                                placeholder="0.00"
                                className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-sm bg-white tabular-nums"
                              />
                            </div>

                            <div className="sm:col-span-2">
                              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                GST %
                              </label>
                              <select
                                value={line.gstPercent}
                                onChange={(e) =>
                                  handleUpdateLine(line.id, { gstPercent: Number(e.target.value) })
                                }
                                className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-sm bg-white"
                              >
                                {MARKETING_GST_OPTIONS.map((g) => (
                                  <option key={g} value={g}>
                                    {g}%
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div className="sm:col-span-2 flex items-center justify-between sm:justify-end gap-2 pb-1">
                              <div className="text-right">
                                <div className="text-[10px] text-slate-500">Line Total</div>
                                <div className="text-xs font-bold text-slate-900 tabular-nums">
                                  {formatMarketingINR(linePreview?.amount || 0)}
                                </div>
                              </div>
                              {draftLines.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => handleRemoveLine(line.id)}
                                  aria-label="Remove invoice line"
                                  className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Optional Initial Payment */}
                  <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-3">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-600">
                      Initial Payment Received (Optional)
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Amount Collected Now (₹)
                        </label>
                        <input
                          type="number"
                          step="any"
                          min="0"
                          value={initialPaymentAmount}
                          onChange={(e) => {
                            setInitialPaymentAmount(e.target.value);
                            setInvoiceFormError(null);
                          }}
                          placeholder="0.00 (leave blank for credit)"
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Payment Mode
                        </label>
                        <select
                          value={initialPaymentMode}
                          onChange={(e) =>
                            setInitialPaymentMode(e.target.value as MarketingPaymentMode)
                          }
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                        >
                          {PAYMENT_MODES.map((m) => (
                            <option key={m} value={m}>
                              {m}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Reference / UTR #
                        </label>
                        <input
                          type="text"
                          value={initialPaymentRef}
                          onChange={(e) => setInitialPaymentRef(e.target.value)}
                          placeholder="Optional ref"
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Summary bar */}
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div className="text-xs text-slate-600 space-y-0.5">
                      <div>
                        Taxable Subtotal:{' '}
                        <span className="font-semibold text-slate-900 tabular-nums">
                          {formatMarketingINR(computedPreview.totals.subtotal)}
                        </span>
                      </div>
                      <div>
                        Total GST:{' '}
                        <span className="font-semibold text-slate-900 tabular-nums">
                          {formatMarketingINR(computedPreview.totals.totalGst)}
                        </span>
                      </div>
                    </div>
                    <div className="text-left sm:text-right">
                      <div className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
                        Grand Total
                      </div>
                      <div className="text-2xl font-bold text-slate-900 tabular-nums">
                        {formatMarketingINR(computedPreview.totals.grandTotal)}
                      </div>
                    </div>
                  </div>
                </>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                {availableBalances.length > 0 && (
                  <button
                    type="submit"
                    className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold shadow-sm cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Generate Invoice</span>
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Record Payment Modal */}
      {paymentTargetInvoice && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="record-marketing-payment-title"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
              <div>
                <h3
                  id="record-marketing-payment-title"
                  className="text-base font-bold text-slate-900"
                >
                  Record Payment Collection
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {paymentTargetInvoice.invoiceNumber} · {paymentTargetInvoice.customerName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPaymentTargetInvoiceId(null)}
                aria-label="Close payment modal"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitPayment} className="p-5 space-y-4">
              <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 border border-slate-200 p-3 text-center">
                <div>
                  <div className="text-[10px] font-semibold uppercase text-slate-500">Total</div>
                  <div className="text-xs font-bold text-slate-900 tabular-nums mt-0.5">
                    {formatMarketingINR(paymentTargetInvoice.grandTotal)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-semibold uppercase text-slate-500">Collected</div>
                  <div className="text-xs font-bold text-emerald-700 tabular-nums mt-0.5">
                    {formatMarketingINR(paymentTargetInvoice.collectedAmount)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-semibold uppercase text-slate-500">Pending</div>
                  <div className="text-xs font-bold text-rose-600 tabular-nums mt-0.5">
                    {formatMarketingINR(paymentTargetInvoice.pendingDue)}
                  </div>
                </div>
              </div>

              {paymentFormError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{paymentFormError}</span>
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-slate-700">
                    Collection Amount (₹) *
                  </label>
                  <button
                    type="button"
                    onClick={() => setPayAmount(String(paymentTargetInvoice.pendingDue))}
                    className="text-[11px] font-semibold text-emerald-700 hover:underline cursor-pointer"
                  >
                    Pay Full Balance
                  </button>
                </div>
                <input
                  type="number"
                  step="any"
                  min="0.01"
                  required
                  value={payAmount}
                  onChange={(e) => {
                    setPayAmount(e.target.value);
                    setPaymentFormError(null);
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Payment Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Payment Mode
                  </label>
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
                  Reference / UTR / Receipt #
                </label>
                <input
                  type="text"
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                  placeholder="Optional reference number"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Notes</label>
                <input
                  type="text"
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  placeholder="Optional notes"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setPaymentTargetInvoiceId(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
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

      {/* View Invoice Details Modal */}
      {viewInvoice && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Invoice {viewInvoice.invoiceNumber}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {viewInvoice.customerName} · {viewInvoice.invoiceDate}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewInvoiceId(null)}
                aria-label="Close invoice preview"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="overflow-y-auto p-5 space-y-4">
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="min-w-[500px] w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                      <th className="py-2.5 px-3">Item</th>
                      <th className="py-2.5 px-3 text-center">Qty</th>
                      <th className="py-2.5 px-3 text-right">Rate</th>
                      <th className="py-2.5 px-3 text-center">GST</th>
                      <th className="py-2.5 px-3 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {viewInvoice.items.map((li) => (
                      <tr key={li.id}>
                        <td className="py-2.5 px-3">
                          <div className="font-medium text-slate-900">{li.itemName}</div>
                          <div className="text-[11px] font-mono text-slate-500">{li.itemCode}</div>
                        </td>
                        <td className="py-2.5 px-3 text-center tabular-nums">
                          {li.qty} {li.uom}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums">
                          {formatMarketingINR(li.rate)}
                        </td>
                        <td className="py-2.5 px-3 text-center tabular-nums">{li.gstPercent}%</td>
                        <td className="py-2.5 px-3 text-right font-semibold tabular-nums">
                          {formatMarketingINR(li.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="rounded-xl border border-slate-200 p-3">
                  <div className="text-xs text-slate-500">Grand Total</div>
                  <div className="text-base font-bold text-slate-900 tabular-nums mt-0.5">
                    {formatMarketingINR(viewInvoice.grandTotal)}
                  </div>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3">
                  <div className="text-xs text-emerald-700">Collected</div>
                  <div className="text-base font-bold text-emerald-700 tabular-nums mt-0.5">
                    {formatMarketingINR(viewInvoice.collectedAmount)}
                  </div>
                </div>
                <div className="rounded-xl border border-rose-200 bg-rose-50/40 p-3">
                  <div className="text-xs text-rose-700">Pending Due</div>
                  <div className="text-base font-bold text-rose-700 tabular-nums mt-0.5">
                    {formatMarketingINR(viewInvoice.pendingDue)}
                  </div>
                </div>
              </div>

              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                  Payment Collection History
                </h4>
                {viewInvoice.payments.length === 0 ? (
                  <p className="text-xs text-slate-500 py-3 px-3 rounded-xl border border-dashed border-slate-200">
                    No payments recorded against this invoice yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {viewInvoice.payments.map((p) => (
                      <div
                        key={p.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs"
                      >
                        <div>
                          <span className="font-bold text-emerald-700 tabular-nums">
                            {formatMarketingINR(p.amount)}
                          </span>{' '}
                          <span className="text-slate-500">via {p.paymentMode}</span>
                          {p.referenceNo && (
                            <span className="text-slate-500 font-mono ml-1.5">
                              ({p.referenceNo})
                            </span>
                          )}
                        </div>
                        <div className="text-slate-500 tabular-nums">
                          {p.paymentDate} · by {p.recordedByName}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 flex items-center justify-end gap-2">
              {canAddMarketing && viewInvoice.pendingDue > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const target = viewInvoice;
                    setViewInvoiceId(null);
                    openPaymentModal(target);
                  }}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold cursor-pointer"
                >
                  Record Payment
                </button>
              )}
              <button
                type="button"
                onClick={() => setViewInvoiceId(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Self-Allocate Stock Modal */}
      {isSelfAllocateOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="self-allocate-modal-title"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
              <div>
                <h3
                  id="self-allocate-modal-title"
                  className="text-base sm:text-lg font-bold text-slate-900"
                >
                  Self-Allocate Stock
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Search and pick one or more items to allocate from main warehouse inventory.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsSelfAllocateOpen(false)}
                aria-label="Close self-allocate modal"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmSelfAllocate} className="overflow-y-auto p-5 space-y-4">
              {allocError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{allocError}</span>
                </div>
              )}

              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-slate-700">
                    Select Master Items *
                  </label>
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-semibold text-emerald-700 tabular-nums">
                      {allocItems.length} item{allocItems.length === 1 ? '' : 's'} selected
                    </span>
                    {allocItems.length > 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          setAllocItems([]);
                          setAllocError(null);
                        }}
                        className="text-[11px] font-semibold text-rose-600 hover:underline cursor-pointer"
                      >
                        Clear all
                      </button>
                    )}
                  </div>
                </div>
                {activeMasterItems.length === 0 ? (
                  <div className="text-xs text-rose-600">No active items found in master catalog.</div>
                ) : (
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    <SearchablePicker
                      className="flex-1 min-w-0"
                      value=""
                      onChange={handleAddAllocItem}
                      closeOnSelect={false}
                      showValueAsPlaceholder
                      openSignal={allocPickerOpenSignal}
                      options={activeMasterItems.map((it) => {
                        const code = it.code.trim().toUpperCase();
                        const avail = Math.max(0, Number(warehouseStock[code] ?? 0));
                        const added = allocItemIdsSet.has(it.id);
                        return {
                          value: it.id,
                          label: it.name,
                          code: it.code,
                          group: it.category || it.size || undefined,
                          meta: added ? `Added · Avail: ${avail} ${it.uom}` : `Avail: ${avail} ${it.uom}`,
                          searchText: `${it.name} ${it.code} ${it.category || ''} ${it.size || ''} ${it.uom}`,
                        };
                      })}
                      ariaLabel="Select Master Items"
                      placeholder="Select master item to add..."
                      searchPlaceholder="Search item by name, SKU code, or group..."
                      headerLabel="Search & Add Master Items"
                    />
                    <button
                      type="button"
                      onClick={() => setAllocPickerOpenSignal((n) => n + 1)}
                      data-testid="self-allocate-search-btn"
                      className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-xl bg-[#115e38] hover:bg-[#0d4a2c] text-white text-xs sm:text-sm font-semibold shrink-0 transition-colors cursor-pointer"
                    >
                      <Search className="w-4 h-4 shrink-0" />
                      <span>Search Items</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Multiple Items Flex Cards */}
              <div className="space-y-2">
                {allocItems.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-4 py-6 text-center text-xs text-slate-500">
                    No items selected yet. Click <span className="font-semibold text-slate-700">Search Items</span> above to pick multiple items.
                  </div>
                ) : (
                  <div
                    className="flex flex-wrap gap-2.5"
                    data-testid="self-allocate-items-flex"
                  >
                    {allocItems.map((entry) => {
                      const item = allocItemMap.get(entry.itemId);
                      if (!item) return null;
                      const code = item.code.trim().toUpperCase();
                      const avail = Math.max(0, Number(warehouseStock[code] ?? 0));
                      const qtyNum = Number(entry.qty);
                      const overStock = Number.isFinite(qtyNum) && qtyNum > avail;

                      return (
                        <div
                          key={entry.itemId}
                          className={`basis-full sm:basis-[calc(50%-0.3125rem)] sm:grow-0 shrink-0 max-w-full rounded-xl border p-3 flex flex-col justify-between gap-2.5 transition-colors ${
                            overStock || avail === 0
                              ? 'border-rose-200 bg-rose-50/40'
                              : 'border-emerald-200/80 bg-emerald-50/30'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-slate-900 truncate">
                                {item.name}
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                <span className="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-600">
                                  {item.code}
                                </span>
                                {item.size && (
                                  <span className="text-[10px] text-slate-500 truncate">
                                    {item.size}
                                  </span>
                                )}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleRemoveAllocItem(entry.itemId)}
                              aria-label={`Remove ${item.name}`}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 shrink-0 cursor-pointer transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <div className="flex items-end justify-between gap-2.5">
                            <div className="flex-1 min-w-0">
                              <label
                                htmlFor={`alloc-qty-${entry.itemId}`}
                                className="block text-[10px] font-semibold uppercase tracking-wide text-slate-600 mb-1"
                              >
                                Qty ({item.uom}) *
                              </label>
                              <input
                                id={`alloc-qty-${entry.itemId}`}
                                type="number"
                                step="any"
                                min="0.01"
                                required
                                value={entry.qty}
                                onChange={(e) =>
                                  handleUpdateAllocItemQty(entry.itemId, e.target.value)
                                }
                                placeholder="Enter qty"
                                className={`w-full px-2.5 py-1.5 rounded-lg border bg-white text-xs sm:text-sm font-semibold tabular-nums focus:outline-none focus:ring-2 ${
                                  overStock
                                    ? 'border-rose-300 text-rose-700 focus:ring-rose-500/20 focus:border-rose-500'
                                    : 'border-slate-200 text-slate-900 focus:ring-emerald-500/20 focus:border-emerald-600'
                                }`}
                              />
                            </div>
                            <div className="text-right shrink-0 pb-1">
                              <div className="text-[10px] text-slate-500">Available</div>
                              <div
                                className={`text-xs font-bold tabular-nums ${
                                  avail === 0 || overStock ? 'text-rose-600' : 'text-emerald-700'
                                }`}
                              >
                                {avail} {item.uom}
                              </div>
                            </div>
                          </div>

                          {overStock && (
                            <p className="text-[11px] font-medium text-rose-600">
                              Exceeds main warehouse stock ({avail} {item.uom})
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Allocation Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={allocDate}
                    onChange={(e) => setAllocDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Remarks / Notes
                  </label>
                  <input
                    type="text"
                    value={allocNotes}
                    onChange={(e) => setAllocNotes(e.target.value)}
                    placeholder="Optional notes"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
              </div>

              <div className="sticky -bottom-5 -mx-5 px-5 py-3 bg-white/95 backdrop-blur-xs flex flex-wrap items-center justify-between gap-2 border-t border-slate-100">
                <div className="text-xs text-slate-500 tabular-nums">
                  {allocItems.length > 0
                    ? `${allocItems.length} item${allocItems.length === 1 ? '' : 's'} · ${totalAllocUnits} total units`
                    : 'Pick at least one item to allocate'}
                </div>
                <div className="flex items-center gap-2 ml-auto">
                  <button
                    type="button"
                    onClick={() => setIsSelfAllocateOpen(false)}
                    className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={allocItems.length === 0}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>
                      {allocItems.length > 1
                        ? `Allocate ${allocItems.length} Items`
                        : 'Take Stock / Allocate'}
                    </span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
