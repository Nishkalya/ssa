import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Boxes,
  Check,
  ClipboardList,
  Plus,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { ItemRecord } from '../types/itemManagement';
import { PartyRecord } from '../types/partyManagement';
import {
  CreateManualMovementInput,
  InventoryLedgerEntry,
  InventoryLedgerSnapshot,
  ManualStockMovement,
} from '../types/inventory';
import type { GRNRecord } from './PurchaseReceivingView';
import {
  buildItemLedgerReport,
  getDefaultItemLedgerDateRange,
  normalizeInventoryIsoDate,
  normalizeInventorySku,
} from '../utils/inventoryLedger';
import { SearchablePicker } from './SearchablePicker';
import { formatIndianINR, formatIndianNumber } from '../utils/reports';
import { RecordMovementModal } from './RecordMovementModal';
import { InventoryEntryDetailModal } from './InventoryEntryDetailModal';
import { scanAndImportTallyMasters } from '../utils/tallyMasterScanClient';
import { TallyMasterScanListSummary } from '../utils/tallyMasterScanEngine';

import { ERPUser } from '../types/erp';
import { hasPermission } from '../utils/permissions';

type InventorySubView = 'summary' | 'stock-ledger' | 'item-ledger';

interface InventoryViewProps {
  currentUser?: ERPUser | null;
  snapshot: InventoryLedgerSnapshot;
  itemsList: ItemRecord[];
  partyList: PartyRecord[];
  grnRecords: GRNRecord[];
  manualMovements: ManualStockMovement[];
  currentUserName: string;
  onRecordMovement: (input: CreateManualMovementInput) => { ok: boolean; error?: string };
  onDeleteManualMovement: (movementId: string) => void;
  onUpdateItems: (newItems: ItemRecord[]) => void;
  onCommitScannedItems?: (newItems: ItemRecord[]) => void;
  onNotify?: (message: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
}

function formatQty(value: number): string {
  const n = Number(value || 0);
  if (!Number.isFinite(n)) return '0';
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

function roundCurrency(value: number): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

export const InventoryView: React.FC<InventoryViewProps> = ({
  currentUser,
  snapshot,
  itemsList,
  partyList,
  grnRecords,
  manualMovements,
  currentUserName,
  onRecordMovement,
  onDeleteManualMovement,
  onUpdateItems,
  onCommitScannedItems,
  onNotify,
}) => {
  const canImportStock = !currentUser || hasPermission(currentUser, 'inventory.stock_ledger.import');
  const canAddSummaryMovement = !currentUser || hasPermission(currentUser, 'inventory.summary.add');
  const canAddStockMovement = !currentUser || hasPermission(currentUser, 'inventory.stock_ledger.add');
  const canAddItemLedgerMovement = !currentUser || hasPermission(currentUser, 'inventory.item_ledger.add');
  const canDeleteMovement = !currentUser || hasPermission(currentUser, 'inventory.stock_ledger.delete');
  const [subView, setSubView] = useState<InventorySubView>('summary');
  const [isRecordModalOpen, setIsRecordModalOpen] = useState(false);
  const [selectedEntry, setSelectedEntry] = useState<InventoryLedgerEntry | null>(null);

  // Stock Ledger search filter
  const [stockSearch, setStockSearch] = useState('');
  const [stockStatusFilter, setStockStatusFilter] = useState<'ALL' | 'LOW' | 'HEALTHY'>('ALL');

  // Item Ledger filter state
  const defaultRange = useMemo(() => getDefaultItemLedgerDateRange(), []);
  const [selectedItemCode, setSelectedItemCode] = useState<string>(
    () => snapshot.stockLedgerRows[0]?.code || ''
  );
  const [draftFromDate, setDraftFromDate] = useState(defaultRange.fromDate);
  const [draftToDate, setDraftToDate] = useState(defaultRange.toDate);
  const [appliedFromDate, setAppliedFromDate] = useState(defaultRange.fromDate);
  const [appliedToDate, setAppliedToDate] = useState(defaultRange.toDate);

  // Keep selected item valid when catalog changes
  const effectiveItemCode = useMemo(() => {
    if (
      selectedItemCode &&
      snapshot.stockLedgerRows.some(
        (r) => normalizeInventorySku(r.code) === normalizeInventorySku(selectedItemCode)
      )
    ) {
      return selectedItemCode;
    }
    return snapshot.stockLedgerRows[0]?.code || '';
  }, [selectedItemCode, snapshot.stockLedgerRows]);

  // Automatic Tally Item Ledger loading states
  const [tallyItemLedgerEntries, setTallyItemLedgerEntries] = useState<InventoryLedgerEntry[]>([]);
  const [isItemLedgerLoading, setIsItemLedgerLoading] = useState(false);
  const [itemLedgerTallyMessage, setItemLedgerTallyMessage] = useState<string | null>(null);

  const [tallyItemInfoMap, setTallyItemInfoMap] = useState<Record<string, { openingQty?: number; closingQty?: number; closingValue?: number; rate?: number }>>({});

  const effectiveSnapshot = useMemo(() => {
    if (tallyItemLedgerEntries.length === 0) return { ...snapshot, tallyItemInfoMap };
    const otherEntries = snapshot.entries.filter(
      (e) =>
        !(
          normalizeInventorySku(e.itemCode) === normalizeInventorySku(effectiveItemCode) &&
          (e.source === 'tally_import' || e.sourceRecordId?.startsWith('tally-'))
        )
    );
    return {
      ...snapshot,
      entries: [...otherEntries, ...tallyItemLedgerEntries],
      tallyItemInfoMap,
    };
  }, [snapshot, tallyItemLedgerEntries, effectiveItemCode, tallyItemInfoMap]);

  const itemLedgerReport = useMemo(() => {
    if (!effectiveItemCode) return null;
    return buildItemLedgerReport(
      effectiveSnapshot,
      effectiveItemCode,
      appliedFromDate,
      appliedToDate,
      grnRecords
    );
  }, [effectiveSnapshot, effectiveItemCode, appliedFromDate, appliedToDate, grnRecords]);

  useEffect(() => {
    if (subView !== 'item-ledger' || !effectiveItemCode) {
      return;
    }
    let isCancelled = false;

    const loadTallyItemLedger = async () => {
      setIsItemLedgerLoading(true);
      setItemLedgerTallyMessage(null);

      try {
        const resp = await fetch('/api/tally/scan-masters', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ scope: 'items', actor: currentUserName || 'Admin' }),
        });
        if (!resp.ok) {
          if (!isCancelled) {
            setIsItemLedgerLoading(false);
            setItemLedgerTallyMessage('Tally server unreachable. Showing local data.');
          }
          return;
        }
        const data = await resp.json();
        if (!data || !data.ok || data.offline || !Array.isArray(data.stockItems)) {
          if (!isCancelled) {
            setIsItemLedgerLoading(false);
            setItemLedgerTallyMessage(data?.error || 'Tally not reachable. Showing local data.');
          }
          return;
        }

        const currentItem = itemsList.find(
          (i) => normalizeInventorySku(i.code) === normalizeInventorySku(effectiveItemCode)
        );
        if (!currentItem) {
          if (!isCancelled) setIsItemLedgerLoading(false);
          return;
        }

        const normName = (s: string) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
        const targetNameNorm = normName(currentItem.name);

        const matchedTallyItem = data.stockItems.find(
          (t: any) => normName(t.name) === targetNameNorm
        );

        if (!matchedTallyItem) {
          if (!isCancelled) {
            setIsItemLedgerLoading(false);
            setItemLedgerTallyMessage(
              `Item "${currentItem.name}" not found in Tally stock items. Change nothing.`
            );
            setTallyItemLedgerEntries([]);
          }
          return;
        }

        setTallyItemInfoMap((prev) => ({
          ...prev,
          [currentItem.code]: {
            openingQty: Number(matchedTallyItem.openingQty ?? 0),
            closingQty: Number(matchedTallyItem.closingQty ?? 0),
            closingValue: Number(matchedTallyItem.closingValue ?? 0),
            rate: Number(matchedTallyItem.rate ?? 0),
          },
        }));

        let tallyVouchers: any[] = [];
        try {
          const vResp = await fetch('/api/tallyProxy', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'sync', companyName: data.companyName }),
          });
          if (vResp.ok) {
            const vData = await vResp.json();
            if (vData && Array.isArray(vData.vouchers)) {
              tallyVouchers = vData.vouchers;
            }
          }
        } catch {
          // ignore
        }

        const newTallyEntries: InventoryLedgerEntry[] = [];
        for (const v of tallyVouchers) {
          const vDate = normalizeInventoryIsoDate(v.date || new Date().toISOString().slice(0, 10));
          if (vDate < appliedFromDate || vDate > appliedToDate) continue;

          const matchesItem = (v.items || []).some(
            (vi: any) =>
              normName(vi.itemName || vi.itemCode) === targetNameNorm ||
              normalizeInventorySku(vi.itemCode) === normalizeInventorySku(currentItem.code)
          );

          if (matchesItem || v.partyName) {
            const matchedLine = (v.items || []).find(
              (vi: any) =>
                normName(vi.itemName || vi.itemCode) === targetNameNorm ||
                normalizeInventorySku(vi.itemCode) === normalizeInventorySku(currentItem.code)
            ) || { quantity: v.totalAmount > 0 ? 1 : 0, rate: v.totalAmount || 0, type: 'IN' };

            const qty = Number(matchedLine.quantity || 1);
            const rate = Number(matchedLine.rate || v.totalAmount || 0);
            const isIn = matchedLine.type === 'IN' || v.category === 'Purchase Bill' || v.voucherType?.includes('Receipt');

            const rawVtype = String(v.voucherType || v.category || '').trim();
            let transactionLabel = rawVtype;
            if (!transactionLabel || transactionLabel.toLowerCase() === 'stock adjustment' || transactionLabel.toLowerCase() === 'tally voucher') {
              transactionLabel = 'Tally Import';
            }

            const vKey = String(v.voucherNo || v.id || 'v');

            newTallyEntries.push({
              id: `tally-${vKey}-${currentItem.code}`,
              source: 'tally_import',
              sourceRecordId: vKey,
              date: vDate,
              createdAt: `${vDate}T10:00:00.000Z`,
              itemCode: currentItem.code,
              itemName: currentItem.name,
              itemSize: currentItem.size || '',
              uom: currentItem.uom || 'PCS',
              transactionLabel,
              docRef: v.sourceRef || v.reference || v.voucherNo || '—',
              orderNo: v.voucherNo || '—',
              partyOrUser: v.partyName || 'Tally Ledger',
              store: matchedLine.godown || matchedTallyItem.stockGroup || 'Godown A',
              direction: isIn ? 'IN' : 'OUT',
              inQty: isIn ? qty : 0,
              outQty: isIn ? 0 : qty,
              rate,
              value: roundCurrency(qty * rate),
              isIndentClearance: false,
              status: 'Tally Synced',
              remarks: v.narration || `Tally voucher ${vKey}`,
              canDelete: false,
            });
          }
        }

        if (!isCancelled) {
          setTallyItemLedgerEntries(newTallyEntries);
          setIsItemLedgerLoading(false);
          setItemLedgerTallyMessage(null);
        }
      } catch (err) {
        if (!isCancelled) {
          setIsItemLedgerLoading(false);
          setItemLedgerTallyMessage(
            `Tally connection error: ${err instanceof Error ? err.message : 'Unknown error'}. Showing local data.`
          );
        }
      }
    };

    void loadTallyItemLedger();

    return () => {
      isCancelled = true;
    };
  }, [subView, effectiveItemCode, appliedFromDate, appliedToDate, currentUserName, itemsList, snapshot]);

  const filteredStockRows = useMemo(() => {
    const q = stockSearch.trim().toLowerCase();
    return snapshot.stockLedgerRows.filter((row) => {
      if (stockStatusFilter === 'LOW' && row.ledgerStatus !== 'Low stock') return false;
      if (stockStatusFilter === 'HEALTHY' && row.ledgerStatus !== 'In stock') return false;
      if (!q) return true;
      return (
        row.code.toLowerCase().includes(q) ||
        row.itemName.toLowerCase().includes(q) ||
        row.location.toLowerCase().includes(q) ||
        row.uom.toLowerCase().includes(q)
      );
    });
  }, [snapshot.stockLedgerRows, stockSearch, stockStatusFilter]);

  const openItemLedgerForCode = (code?: string) => {
    if (code) {
      setSelectedItemCode(code);
    } else if (!effectiveItemCode && snapshot.stockLedgerRows[0]) {
      setSelectedItemCode(snapshot.stockLedgerRows[0].code);
    }
    setSubView('item-ledger');
  };

  const handleApplyItemLedgerFilters = (e: React.FormEvent) => {
    e.preventDefault();
    setAppliedFromDate(draftFromDate);
    setAppliedToDate(draftToDate);
  };

  const handleOpenEntryById = (entryId: string) => {
    const matched = snapshot.entries.find((e) => e.id === entryId);
    if (matched) {
      setSelectedEntry(matched);
    }
  };

  // Tally Import states
  const [isImporting, setIsImporting] = useState(false);
  const [importProgress, setImportProgress] = useState(0);
  const [importStatusText, setImportStatusText] = useState('');
  const [importSummary, setImportSummary] = useState<TallyMasterScanListSummary | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  interface TallyImportReportState {
    companyName?: string;
    updatedCount: number;
    updatedItems: Array<{ name: string; code: string; tallyQty: number; store: string }>;
    unmatchedItems: Array<{ name: string; closingQty: number; unit: string; stockGroup?: string }>;
    errors: string[];
  }
  const [tallyImportReport, setTallyImportReport] = useState<TallyImportReportState | null>(null);

  const handleImportFromTally = async () => {
    setIsImporting(true);
    setImportProgress(20);
    setImportStatusText('Connecting to Tally & fetching stock summary...');
    setImportError(null);
    setImportSummary(null);
    setTallyImportReport(null);

    let scanResponse: any = null;
    try {
      const scanHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
      if (currentUser?.role) scanHeaders['X-ERP-User-Role'] = currentUser.role;
      if (currentUser?.id) scanHeaders['X-ERP-User-Id'] = currentUser.id;
      const resp = await fetch('/api/tally/scan-masters', {
        method: 'POST',
        headers: scanHeaders,
        body: JSON.stringify({ scope: 'items', actor: currentUserName || currentUser?.name || 'Admin' }),
      });
      if (!resp.ok) {
        setIsImporting(false);
        let errMsg = 'Tally not reachable. Open the company in Tally and try again.';
        if (resp.status === 403) {
          try {
            const errJson = (await resp.json()) as { error?: string };
            errMsg = errJson?.error || 'Permission denied: you do not have permission to import Tally stock.';
          } catch {
            errMsg = 'Permission denied: you do not have permission to import Tally stock.';
          }
        }
        setImportError(errMsg);
        onNotify?.(errMsg, 'error');
        return;
      }
      scanResponse = await resp.json();
    } catch {
      setIsImporting(false);
      const errMsg = 'Tally not reachable. Open the company in Tally and try again.';
      setImportError(errMsg);
      onNotify?.(errMsg, 'error');
      return;
    }

    if (!scanResponse || !scanResponse.ok || scanResponse.offline) {
      setIsImporting(false);
      const errMsg = scanResponse?.error || 'Tally not reachable. Open the company in Tally and try again.';
      setImportError(errMsg);
      onNotify?.(errMsg, 'error');
      return;
    }

    setImportProgress(70);
    setImportStatusText('Matching items by name and updating stock ledger balances...');

    const tallyStockItems = scanResponse.stockItems || [];
    const norm = (s: string) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');

    const updatedItemsList: Array<{ name: string; code: string; tallyQty: number; store: string }> = [];
    const unmatchedItemsList: Array<{ name: string; closingQty: number; unit: string; stockGroup?: string }> = [];
    const errorsList: string[] = [];

    for (const tItem of tallyStockItems) {
      const tNameNorm = norm(tItem.name);
      const matchedAppItem = itemsList.find(appItem => norm(appItem.name) === tNameNorm);

      if (matchedAppItem) {
        const tallyQty = Number(tItem.closingQty ?? 0);
        const store = (tItem.stockGroup && tItem.stockGroup.trim() && tItem.stockGroup.trim() !== 'Primary')
          ? tItem.stockGroup.trim()
          : 'Godown A';

        const currentBalance = Number(snapshot.warehouseStock[matchedAppItem.code] ?? 0);
        const diff = tallyQty - currentBalance;

        if (diff !== 0) {
          const movementRes = onRecordMovement({
            date: new Date().toISOString().slice(0, 10),
            itemCode: matchedAppItem.code,
            movementType: 'Stock Adjustment',
            direction: diff > 0 ? 'IN' : 'OUT',
            quantity: Math.abs(diff),
            rate: snapshot.rateByCode[matchedAppItem.code] || 0,
            store,
            partyOrUser: currentUserName || 'Admin',
            remarks: 'Tally closing stock import adjustment',
          });
          if (!movementRes.ok) {
            errorsList.push(`Failed to update ${matchedAppItem.code}: ${movementRes.error}`);
          }
        }

        updatedItemsList.push({
          name: matchedAppItem.name,
          code: matchedAppItem.code,
          tallyQty,
          store,
        });
      } else {
        unmatchedItemsList.push({
          name: tItem.name,
          closingQty: Number(tItem.closingQty ?? 0),
          unit: tItem.unit || 'PCS',
          stockGroup: tItem.stockGroup,
        });
      }
    }

    // Reuse existing Items Management import function
    try {
      await scanAndImportTallyMasters({
        scope: 'items',
        currentItems: itemsList,
        currentParties: [],
        actor: currentUserName || currentUser?.name || 'Admin',
        user: currentUser,
      });
    } catch {
      // ignore
    }

    setIsImporting(false);
    setImportProgress(100);

    const report: TallyImportReportState = {
      companyName: scanResponse.companyName,
      updatedCount: updatedItemsList.length,
      updatedItems: updatedItemsList,
      unmatchedItems: unmatchedItemsList,
      errors: errorsList,
    };
    setTallyImportReport(report);
    onNotify?.(
      `Tally stock import completed: ${updatedItemsList.length} item(s) updated, ${unmatchedItemsList.length} unmatched Tally item(s).`,
      'success'
    );
  };

  // =========================================================================
  // VIEW 2: STOCK LEDGER (MASTER REGISTER)
  // =========================================================================
  if (subView === 'stock-ledger') {
    return (
      <div className="space-y-5">
        {/* Top Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSubView('summary')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Inventory Summary</span>
            </button>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight truncate">
              Stock Ledger (Master Register)
            </h1>
          </div>
          <div className="flex items-center gap-2">
            {canImportStock && (
              <button
                type="button"
                onClick={handleImportFromTally}
                disabled={isImporting}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isImporting ? 'animate-spin' : ''}`} />
                <span>{isImporting ? 'Importing...' : 'Tally Import'}</span>
              </button>
            )}
            {canAddStockMovement && (
              <button
                type="button"
                onClick={() => setIsRecordModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#084c35] hover:bg-[#063f2b] text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Record movement</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setSubView('summary')}
              className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors cursor-pointer whitespace-nowrap"
            >
              Close Stock Ledger
            </button>
          </div>
        </div>

        {/* Tally Import Progress / Summary / Error Banners */}
        {isImporting && (
          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
            <div className="flex items-center justify-between text-xs font-medium text-slate-600">
              <span>{importStatusText}</span>
              <span>{importProgress}%</span>
            </div>
            <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
              <div
                className="bg-emerald-700 h-full transition-all duration-300"
                style={{ width: `${importProgress}%` }}
              />
            </div>
          </div>
        )}

        {importError && (
          <div className="px-4 py-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-center justify-between">
            <span>{importError}</span>
            <button onClick={() => setImportError(null)} className="text-rose-600 font-bold ml-2">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {importSummary && (
          <div className="px-4 py-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-900 flex items-center justify-between">
            <div>
              <strong>Tally Stock Import Summary:</strong> Found {importSummary.found} · Created {importSummary.created} · Updated {importSummary.updated} · Errors {importSummary.errors}
            </div>
            <button onClick={() => setImportSummary(null)} className="text-emerald-700 font-bold ml-2">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {tallyImportReport && (
          <div className="bg-white border border-emerald-200 rounded-2xl p-5 space-y-4 shadow-sm">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Tally Stock Import Report {tallyImportReport.companyName ? `(${tallyImportReport.companyName})` : ''}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Successfully updated {tallyImportReport.updatedCount} matched item(s) with opening/adjustment movements.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTallyImportReport(null)}
                className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Dismiss Report
              </button>
            </div>

            {tallyImportReport.updatedItems.length > 0 && (
              <div className="space-y-2">
                <h4 className="text-xs font-bold text-emerald-800 uppercase tracking-wide">
                  Updated Items ({tallyImportReport.updatedItems.length})
                </h4>
                <div className="max-h-48 overflow-y-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                        <th className="py-2 px-3">Code</th>
                        <th className="py-2 px-3">Item Name</th>
                        <th className="py-2 px-3">Location / Godown</th>
                        <th className="py-2 px-3 text-right">Tally Closing Qty</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono">
                      {tallyImportReport.updatedItems.map((u, i) => (
                        <tr key={i} className="hover:bg-slate-50">
                          <td className="py-2 px-3 text-slate-600">{u.code}</td>
                          <td className="py-2 px-3 font-sans text-slate-900 font-medium">{u.name}</td>
                          <td className="py-2 px-3 font-sans text-slate-600">{u.store}</td>
                          <td className="py-2 px-3 text-right font-bold text-emerald-700">{formatQty(u.tallyQty)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {tallyImportReport.unmatchedItems.length > 0 && (
              <div className="space-y-2">
                <h4 className="text-xs font-bold text-amber-800 uppercase tracking-wide">
                  Unmatched Tally Items (Not in App — Not Auto-Created) ({tallyImportReport.unmatchedItems.length})
                </h4>
                <div className="max-h-48 overflow-y-auto border border-amber-200 rounded-xl bg-amber-50/50">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-amber-100/60 border-b border-amber-200 text-amber-900 font-semibold">
                        <th className="py-2 px-3">Tally Stock Item Name</th>
                        <th className="py-2 px-3">Stock Group</th>
                        <th className="py-2 px-3 text-right">Closing Qty</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-amber-200/50 font-mono">
                      {tallyImportReport.unmatchedItems.map((um, i) => (
                        <tr key={i} className="hover:bg-amber-100/30">
                          <td className="py-2 px-3 font-sans text-slate-900 font-medium">{um.name}</td>
                          <td className="py-2 px-3 font-sans text-slate-600">{um.stockGroup || 'Primary'}</td>
                          <td className="py-2 px-3 text-right font-bold text-amber-900">{formatQty(um.closingQty)} {um.unit}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {tallyImportReport.errors.length > 0 && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 space-y-1">
                <strong className="block font-bold">Errors encountered during import:</strong>
                <ul className="list-disc pl-4 space-y-0.5">
                  {tallyImportReport.errors.map((err, idx) => (
                    <li key={idx}>{err}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {/* All Stock Ledger Accounts Card */}
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <h2 className="text-base font-bold text-slate-900">All Stock Ledger Accounts</h2>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={stockSearch}
                  onChange={(e) => setStockSearch(e.target.value)}
                  placeholder="Search SKU, item, godown..."
                  className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-[#084c35] w-48 sm:w-56"
                />
              </div>
              <div className="inline-flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg">
                {(
                  [
                    { id: 'ALL', label: 'All' },
                    { id: 'LOW', label: 'Low Stock' },
                    { id: 'HEALTHY', label: 'In Stock' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStockStatusFilter(tab.id)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer whitespace-nowrap transition-colors ${
                      stockStatusFilter === tab.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <span className="text-xs font-medium text-slate-500 tabular-nums whitespace-nowrap">
                {filteredStockRows.length} accounts
              </span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[680px]">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-200 text-xs font-semibold text-slate-500">
                  <th className="py-3 px-4">Code</th>
                  <th className="py-3 px-4">Item Name</th>
                  <th className="py-3 px-4">Location</th>
                  <th className="py-3 px-4 text-right">Reorder Level</th>
                  <th className="py-3 px-4 text-right">Current Balance</th>
                  <th className="py-3 px-4 text-right">Ledger Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredStockRows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 px-4 text-center text-xs text-slate-500">
                      No stock ledger accounts match your filter.
                    </td>
                  </tr>
                ) : (
                  filteredStockRows.map((row) => {
                    const isLow = row.ledgerStatus === 'Low stock';
                    return (
                      <tr
                        key={row.itemId}
                        onClick={() => openItemLedgerForCode(row.code)}
                        className="hover:bg-slate-50/90 transition-colors cursor-pointer"
                      >
                        <td className="py-3 px-4 font-mono text-xs font-medium text-slate-600 whitespace-nowrap">
                          {row.code}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900 text-xs sm:text-sm">
                            {row.itemName}
                          </div>
                          {row.size && (
                            <div className="text-[11px] text-slate-400 mt-0.5">{row.size}</div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                          {row.location}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                          {formatQty(row.reorderLevel)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-xs sm:text-sm font-bold text-[#084c35] whitespace-nowrap">
                          {formatQty(row.currentBalance)} {row.uom.toLowerCase() === 'pcs' ? 'units' : row.uom}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          {isLow ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-50 text-amber-800 text-xs font-medium">
                              <AlertCircle className="w-3.5 h-3.5 text-amber-600" />
                              <span>Low stock</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-800 text-xs font-medium">
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                              <span>In stock</span>
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        <RecordMovementModal
          isOpen={isRecordModalOpen}
          itemsList={itemsList}
          partyList={partyList}
          warehouseStock={snapshot.warehouseStock}
          rateByCode={snapshot.rateByCode}
          existingMovements={manualMovements}
          currentUserName={currentUserName}
          onClose={() => setIsRecordModalOpen(false)}
          onSubmit={onRecordMovement}
        />
      </div>
    );
  }

  // =========================================================================
  // VIEW 3: ITEM LEDGER (FULL-SCREEN RECONCILIATION VIEW)
  // =========================================================================
  if (subView === 'item-ledger') {
    return (
      <div className="space-y-5">
        {/* Top Navigation Row */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setSubView('summary')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors cursor-pointer whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Inventory Summary</span>
          </button>

          <div className="flex items-center gap-2">
            {canAddItemLedgerMovement && (
              <button
                type="button"
                onClick={() => setIsRecordModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#084c35] hover:bg-[#063f2b] text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Record movement</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setSubView('summary')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors cursor-pointer whitespace-nowrap"
            >
              <X className="w-3.5 h-3.5" />
              <span>Close Full-Screen View</span>
            </button>
          </div>
        </div>

        <div className="border-b border-slate-200 pb-3 flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Item Ledger</h1>
          <div className="flex items-center gap-2">
            {isItemLedgerLoading && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-emerald-800 text-xs font-semibold animate-pulse">
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                <span>Loading Tally data...</span>
              </span>
            )}
            {itemLedgerTallyMessage && (
              <span className="px-3 py-1 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 font-medium">
                {itemLedgerTallyMessage}
              </span>
            )}
          </div>
        </div>

        {/* Item & Date Filter Card */}
        <form
          onSubmit={handleApplyItemLedgerFilters}
          className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-wrap items-end gap-3"
        >
          <div className="flex-1 min-w-[230px]">
            <label
              htmlFor="item-ledger-select"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Item <span className="text-rose-600">*</span>
            </label>
            <div className="flex items-center gap-1.5">
              <SearchablePicker
                id="item-ledger-select"
                value={effectiveItemCode}
                onChange={(val) => setSelectedItemCode(val)}
                options={snapshot.stockLedgerRows.map((row) => ({
                  value: row.code,
                  label: row.itemName,
                  code: row.code,
                  group: row.category || undefined,
                  meta: `Bal: ${row.currentBalance} ${row.uom}`,
                  searchText: `${row.code} ${row.itemName} ${row.category || ''} ${row.uom}`,
                }))}
                placeholder={snapshot.stockLedgerRows.length === 0 ? 'No items in catalog' : 'Select item...'}
                searchPlaceholder="Search item by name, SKU code, or group..."
                headerLabel="Select Item"
                disabled={snapshot.stockLedgerRows.length === 0}
                className="flex-1 min-w-0"
                buttonClassName="w-full min-h-[44px] sm:min-h-[42px] px-3 py-2 text-xs sm:text-sm bg-white border border-slate-200 rounded-xl text-slate-900 text-left flex items-center justify-between gap-2 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-[#084c35] cursor-pointer"
              />
              {snapshot.stockLedgerRows.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedItemCode(snapshot.stockLedgerRows[0].code)}
                  title="Reset to first item"
                  className="min-h-[42px] px-3 rounded-xl border border-slate-200 text-slate-500 hover:text-slate-800 hover:bg-slate-50 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          <div className="w-full sm:w-40">
            <label
              htmlFor="item-ledger-from"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              From Date
            </label>
            <input
              id="item-ledger-from"
              type="date"
              value={draftFromDate}
              onChange={(e) => {
                setDraftFromDate(e.target.value);
                setAppliedFromDate(e.target.value);
              }}
              className="w-full min-h-[42px] px-3 py-2 text-xs sm:text-sm font-mono bg-white border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-[#084c35]"
            />
          </div>

          <div className="w-full sm:w-40">
            <label
              htmlFor="item-ledger-to"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              To Date
            </label>
            <input
              id="item-ledger-to"
              type="date"
              value={draftToDate}
              onChange={(e) => {
                setDraftToDate(e.target.value);
                setAppliedToDate(e.target.value);
              }}
              className="w-full min-h-[42px] px-3 py-2 text-xs sm:text-sm font-mono bg-white border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-[#084c35]"
            />
          </div>

          <button
            type="submit"
            className="min-h-[42px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#ea580c] hover:bg-[#c2410c] text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ml-auto sm:ml-0"
          >
            <ClipboardList className="w-4 h-4" />
            <span>View Ledger</span>
          </button>
        </form>

        {!itemLedgerReport ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
            Add an item in Master Creation to inspect its Item Ledger and stock movements.
          </div>
        ) : (
          <>
            {/* Item Summary & 4 Balance KPIs Card */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h2 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
                      {itemLedgerReport.item.itemName}
                    </h2>
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 font-mono text-xs font-semibold text-slate-700">
                      {itemLedgerReport.item.code}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1.5">
                    Specs:{' '}
                    <strong className="text-slate-800">
                      {itemLedgerReport.item.size || 'Standard'}
                    </strong>{' '}
                    · UOM:{' '}
                    <strong className="text-slate-800">{itemLedgerReport.item.uom}</strong> ·
                    Location:{' '}
                    <strong className="text-slate-800">{itemLedgerReport.item.location}</strong> ·
                    Reorder threshold:{' '}
                    <strong className="text-slate-800 font-mono">
                      {formatQty(itemLedgerReport.item.reorderLevel)}
                    </strong>
                  </p>
                </div>

                <div className="px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-right shrink-0">
                  <div className="text-[11px] font-medium text-slate-500">
                    Current On-Hand Stock
                  </div>
                  <div className="text-lg font-bold font-mono tabular-nums text-[#084c35] mt-0.5">
                    {formatQty(itemLedgerReport.item.currentBalance)}{' '}
                    <span className="text-xs font-semibold text-slate-500">
                      {itemLedgerReport.item.uom}
                    </span>
                  </div>
                </div>
              </div>

              {/* 4 Balance Metric Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="p-4 rounded-xl border border-slate-200 bg-white">
                  <div className="text-xs text-slate-500 font-medium">Opening Balance</div>
                  <div className="mt-1.5 text-xl font-bold font-mono tabular-nums text-slate-900">
                    {formatQty(itemLedgerReport.openingQty)}{' '}
                    <span className="text-xs font-semibold text-slate-500">
                      {itemLedgerReport.item.uom}
                    </span>
                  </div>
                  <div className="mt-1 text-xs font-mono tabular-nums text-slate-500">
                    {formatIndianINR(itemLedgerReport.openingValue)}
                  </div>
                </div>

                <div className="p-4 rounded-xl border border-slate-200 bg-white">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-slate-500 font-medium">Total IN</span>
                    <span className="text-xs text-slate-500 tabular-nums">
                      {itemLedgerReport.receiptCount}{' '}
                      {itemLedgerReport.receiptCount === 1 ? 'receipt' : 'receipts'}
                    </span>
                  </div>
                  <div className="mt-1.5 text-xl font-bold font-mono tabular-nums text-[#084c35]">
                    +{formatQty(itemLedgerReport.totalInQty)}{' '}
                    <span className="text-xs font-semibold text-slate-500">
                      {itemLedgerReport.item.uom}
                    </span>
                  </div>
                  <div className="mt-1 text-xs font-mono tabular-nums text-slate-500">
                    {formatIndianINR(itemLedgerReport.totalInValue)}
                  </div>
                </div>

                <div className="p-4 rounded-xl border border-slate-200 bg-white">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-slate-500 font-medium">Total OUT</span>
                    <span className="text-xs text-slate-500 tabular-nums">
                      {itemLedgerReport.issueCount}{' '}
                      {itemLedgerReport.issueCount === 1 ? 'issue' : 'issues'}
                    </span>
                  </div>
                  <div className="mt-1.5 text-xl font-bold font-mono tabular-nums text-rose-700">
                    -{formatQty(itemLedgerReport.totalOutQty)}{' '}
                    <span className="text-xs font-semibold text-slate-500">
                      {itemLedgerReport.item.uom}
                    </span>
                  </div>
                  <div className="mt-1 text-xs font-mono tabular-nums text-slate-500">
                    {formatIndianINR(itemLedgerReport.totalOutValue)}
                  </div>
                </div>

                <div className="p-4 rounded-xl border border-slate-200 bg-white">
                  <div className="text-xs text-slate-500 font-medium">Closing Balance</div>
                  <div className="mt-1.5 text-xl font-bold font-mono tabular-nums text-blue-700">
                    {formatQty(itemLedgerReport.closingQty)}{' '}
                    <span className="text-xs font-semibold text-slate-500">
                      {itemLedgerReport.item.uom}
                    </span>
                  </div>
                  <div className="mt-1 text-xs font-mono tabular-nums text-slate-500">
                    {formatIndianINR(itemLedgerReport.closingValue)}
                  </div>
                </div>
              </div>
            </div>

            {/* TALLY Verification Banner + Store Reconciliation Table */}
            <div className="space-y-3">
              <div
                className={`px-4 py-3 rounded-xl border flex flex-wrap items-center justify-between gap-2 text-xs ${
                  itemLedgerReport.isTallied
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-amber-50 border-amber-200 text-amber-800'
                }`}
              >
                <div className="flex items-center gap-2 font-semibold">
                  <Check className="w-4 h-4 shrink-0" />
                  <span>
                    {itemLedgerReport.isTallied
                      ? 'TALLY: Item Ledger closing = Stock Ledger balance'
                      : `VARIANCE DETECTED: Diff ${formatQty(itemLedgerReport.tallyDiff)}`}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-4 font-mono tabular-nums text-[11px]">
                  <span>
                    Item Ledger (as of {itemLedgerReport.toDate}):{' '}
                    <strong>{formatQty(itemLedgerReport.closingQty)}</strong>
                  </span>
                  <span>
                    Stock Ledger (as of {itemLedgerReport.toDate}):{' '}
                    <strong>{formatQty(itemLedgerReport.stockLedgerAsOfQty)}</strong>
                  </span>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[520px] text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                        <th className="py-2.5 px-4">Store</th>
                        <th className="py-2.5 px-4">UOM</th>
                        <th className="py-2.5 px-4 text-right">Item Ledger</th>
                        <th className="py-2.5 px-4 text-right">Stock Ledger</th>
                        <th className="py-2.5 px-4 text-right">Diff</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {itemLedgerReport.storeTallyRows.map((row) => (
                        <tr key={row.store}>
                          <td className="py-2.5 px-4 font-medium text-slate-800">{row.store}</td>
                          <td className="py-2.5 px-4 font-mono text-slate-600">{row.uom}</td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                            {formatQty(row.itemLedgerQty)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                            {formatQty(row.stockLedgerQty)}
                          </td>
                          <td
                            className={`py-2.5 px-4 text-right font-mono tabular-nums font-bold ${
                              row.diff === 0 ? 'text-emerald-700' : 'text-rose-700'
                            }`}
                          >
                            {formatQty(row.diff)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            {/* Info Banner + Main Item Ledger Transactions Table */}
            <div className="space-y-2.5">
              <div className="px-4 py-3 rounded-xl bg-amber-50/80 border border-amber-200/80 text-xs text-amber-900">
                <div className="font-semibold">
                  {itemLedgerReport.item.code} · {itemLedgerReport.item.itemName} · Date Range:{' '}
                  <span className="font-mono">
                    {itemLedgerReport.fromDate} to {itemLedgerReport.toDate}
                  </span>
                </div>
                <div className="text-[11px] text-amber-800 mt-0.5">
                  Click any row to see full details. Green rows are Indent Clearance (cross-verified).
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[920px] text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                        <th className="py-3 px-3.5">Date</th>
                        <th className="py-3 px-3.5">Transaction</th>
                        <th className="py-3 px-3.5">Doc / Reference</th>
                        <th className="py-3 px-3.5">Order No</th>
                        <th className="py-3 px-3.5">Party / User</th>
                        <th className="py-3 px-3.5">Store</th>
                        <th className="py-3 px-3.5 text-right">IN Qty</th>
                        <th className="py-3 px-3.5 text-right">OUT Qty</th>
                        <th className="py-3 px-3.5 text-right">Rate</th>
                        <th className="py-3 px-3.5 text-right">Value</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {/* Opening Balance Row */}
                      <tr className="bg-slate-50/50">
                        <td className="py-3 px-3.5 font-mono text-slate-600 whitespace-nowrap">
                          {itemLedgerReport.fromDate}
                        </td>
                        <td colSpan={5} className="py-3 px-3.5 font-semibold text-slate-800">
                          Opening Balance (before {itemLedgerReport.fromDate})
                        </td>
                        <td className="py-3 px-3.5 text-right font-mono tabular-nums text-slate-500">
                          {itemLedgerReport.openingQty > 0
                            ? formatQty(itemLedgerReport.openingQty)
                            : '–'}
                        </td>
                        <td className="py-3 px-3.5 text-right font-mono tabular-nums text-slate-500">
                          –
                        </td>
                        <td className="py-3 px-3.5 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {formatIndianINR(itemLedgerReport.item.unitRate)}
                        </td>
                        <td className="py-3 px-3.5 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                          {formatIndianINR(itemLedgerReport.openingValue)}
                        </td>
                      </tr>

                      {/* Movement Rows */}
                      {itemLedgerReport.transactions.length === 0 ? (
                        <tr>
                          <td
                            colSpan={10}
                            className="py-8 px-4 text-center text-xs text-slate-500"
                          >
                            No Tally vouchers in this period.
                          </td>
                        </tr>
                      ) : (
                        itemLedgerReport.transactions.map((tx) => (
                          <tr
                            key={tx.id}
                            onClick={() => setSelectedEntry(tx)}
                            className={`cursor-pointer transition-colors ${
                              tx.isIndentClearance
                                ? 'bg-emerald-50/75 hover:bg-emerald-100/70'
                                : 'hover:bg-slate-50'
                            }`}
                          >
                            <td className="py-3 px-3.5 font-mono text-slate-600 whitespace-nowrap">
                              {tx.date}
                            </td>
                            <td className="py-3 px-3.5 font-semibold text-slate-900 whitespace-nowrap flex items-center gap-1.5">
                              {(tx.source === 'tally_import' || tx.id?.startsWith('tally-')) && (
                                <span className="px-1.5 py-0.5 rounded text-[10px] bg-blue-50 text-blue-700 border border-blue-200 font-semibold shrink-0">Tally</span>
                              )}
                              <span>{tx.transactionLabel}</span>
                            </td>
                            <td className="py-3 px-3.5 font-mono text-slate-700 whitespace-nowrap">
                              {tx.docRef}
                            </td>
                            <td className="py-3 px-3.5 font-mono text-slate-600 whitespace-nowrap">
                              {tx.orderNo || '—'}
                            </td>
                            <td className="py-3 px-3.5 text-slate-700 max-w-[180px] truncate">
                              {tx.partyOrUser}
                            </td>
                            <td className="py-3 px-3.5 text-slate-600 whitespace-nowrap">
                              {tx.store}
                            </td>
                            <td className="py-3 px-3.5 text-right font-mono tabular-nums font-semibold text-emerald-700 whitespace-nowrap">
                              {tx.inQty > 0 ? `+${formatQty(tx.inQty)}` : '–'}
                            </td>
                            <td className="py-3 px-3.5 text-right font-mono tabular-nums font-semibold text-rose-700 whitespace-nowrap">
                              {tx.outQty > 0 ? `-${formatQty(tx.outQty)}` : '–'}
                            </td>
                            <td className="py-3 px-3.5 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                              {formatIndianINR(tx.rate)}
                            </td>
                            <td className="py-3 px-3.5 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                              {formatIndianINR(tx.value)}
                            </td>
                          </tr>
                        ))
                      )}

                      {/* Closing Balance Row */}
                      <tr className="bg-slate-50/90 border-t-2 border-slate-200 font-semibold">
                        <td className="py-3 px-3.5 font-mono text-slate-700 whitespace-nowrap">
                          {itemLedgerReport.toDate}
                        </td>
                        <td colSpan={5} className="py-3 px-3.5 text-slate-900">
                          Closing Balance (as of {itemLedgerReport.toDate})
                        </td>
                        <td className="py-3 px-3.5 text-right font-mono tabular-nums text-emerald-700 whitespace-nowrap">
                          +{formatQty(itemLedgerReport.totalInQty)}
                        </td>
                        <td className="py-3 px-3.5 text-right font-mono tabular-nums text-rose-700 whitespace-nowrap">
                          -{formatQty(itemLedgerReport.totalOutQty)}
                        </td>
                        <td className="py-3 px-3.5 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {formatIndianINR(itemLedgerReport.item.unitRate)}
                        </td>
                        <td className="py-3 px-3.5 text-right font-mono tabular-nums font-bold text-slate-900 whitespace-nowrap">
                          {formatIndianINR(itemLedgerReport.closingValue)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            {/* Incoming Vendor Receipts & Purchase History */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <ArrowDown className="w-4 h-4 text-[#084c35]" />
                <span>Incoming Vendor Receipts &amp; Purchase History</span>
              </div>
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[640px] text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                        <th className="py-2.5 px-4">Date</th>
                        <th className="py-2.5 px-4">GRN Ref</th>
                        <th className="py-2.5 px-4">Supplier Name</th>
                        <th className="py-2.5 px-4">PO Ref</th>
                        <th className="py-2.5 px-4 text-right">Received Qty</th>
                        <th className="py-2.5 px-4 text-right">Rate</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {itemLedgerReport.incomingReceipts.length === 0 ? (
                        <tr>
                          <td
                            colSpan={6}
                            className="py-8 px-4 text-center text-xs text-slate-500"
                          >
                            No incoming vendor receipts recorded for this item in range.
                          </td>
                        </tr>
                      ) : (
                        itemLedgerReport.incomingReceipts.map((rec) => (
                          <tr
                            key={rec.id}
                            onClick={() => handleOpenEntryById(rec.entryId)}
                            className="hover:bg-slate-50 cursor-pointer"
                          >
                            <td className="py-2.5 px-4 font-mono text-slate-600 whitespace-nowrap">
                              {rec.date}
                            </td>
                            <td className="py-2.5 px-4 font-mono font-semibold text-slate-900 whitespace-nowrap">
                              {rec.grnRef}
                              {rec.mode === 'Direct Shipment' && (
                                <span className="ml-1.5 text-[10px] font-sans text-slate-500">
                                  (Direct Ship)
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-4 text-slate-800">{rec.supplierName}</td>
                            <td className="py-2.5 px-4 font-mono text-slate-600 whitespace-nowrap">
                              {rec.poRef}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-emerald-700 whitespace-nowrap">
                              +{formatQty(rec.receivedQty)} {rec.uom}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                              {formatIndianINR(rec.rate)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            {/* Outgoing Movements & Sale Orders */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <ArrowUp className="w-4 h-4 text-rose-600" />
                <span>Outgoing Movements &amp; Sale Orders</span>
              </div>
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[600px] text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                        <th className="py-2.5 px-4">Date</th>
                        <th className="py-2.5 px-4">Reference / SO</th>
                        <th className="py-2.5 px-4">Party / Destination</th>
                        <th className="py-2.5 px-4">Direction</th>
                        <th className="py-2.5 px-4 text-right">Quantity</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {itemLedgerReport.outgoingMovements.length === 0 ? (
                        <tr>
                          <td
                            colSpan={5}
                            className="py-8 px-4 text-center text-xs text-slate-500"
                          >
                            No outgoing movements or sale orders recorded for this item in range.
                          </td>
                        </tr>
                      ) : (
                        itemLedgerReport.outgoingMovements.map((out) => (
                          <tr
                            key={out.id}
                            onClick={() => handleOpenEntryById(out.entryId)}
                            className="hover:bg-slate-50 cursor-pointer"
                          >
                            <td className="py-2.5 px-4 font-mono text-slate-600 whitespace-nowrap">
                              {out.date}
                            </td>
                            <td className="py-2.5 px-4 font-mono font-semibold text-slate-900 whitespace-nowrap">
                              {out.reference}
                            </td>
                            <td className="py-2.5 px-4 text-slate-800">
                              {out.partyOrDestination}
                            </td>
                            <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">
                              {out.directionLabel}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-rose-700 whitespace-nowrap">
                              -{formatQty(out.quantity)} {out.uom}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </>
        )}

        <RecordMovementModal
          isOpen={isRecordModalOpen}
          itemsList={itemsList}
          partyList={partyList}
          warehouseStock={snapshot.warehouseStock}
          rateByCode={snapshot.rateByCode}
          existingMovements={manualMovements}
          currentUserName={currentUserName}
          defaultItemCode={effectiveItemCode}
          onClose={() => setIsRecordModalOpen(false)}
          onSubmit={onRecordMovement}
        />

        <InventoryEntryDetailModal
          entry={selectedEntry}
          onClose={() => setSelectedEntry(null)}
          onDeleteManualMovement={canDeleteMovement ? onDeleteManualMovement : undefined}
        />
      </div>
    );
  }

  // =========================================================================
  // VIEW 1: INVENTORY SUMMARY (LANDING SCREEN)
  // =========================================================================
  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200">
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
          Inventory
        </h1>
        {canAddSummaryMovement && (
          <button
            type="button"
            onClick={() => setIsRecordModalOpen(true)}
            className="min-h-[42px] inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#084c35] hover:bg-[#063f2b] text-white text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Record movement</span>
          </button>
        )}
      </div>

      {/* 2 Summary Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* STOCK LEDGER Card */}
        <div
          onClick={() => setSubView('stock-ledger')}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setSubView('stock-ledger');
            }
          }}
          className="bg-white border border-slate-200 hover:border-emerald-300 rounded-2xl p-5 sm:p-6 flex flex-col justify-between min-h-[150px] transition-colors cursor-pointer group"
        >
          <div className="flex items-start justify-between gap-3">
            <span className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
              STOCK LEDGER
            </span>
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-[#084c35] flex items-center justify-center shrink-0">
              <Boxes className="w-4 h-4" />
            </div>
          </div>

          <div className="mt-6 flex items-end justify-between gap-3">
            <div>
              <div className="text-3xl font-bold font-mono tabular-nums text-slate-900 leading-none">
                {formatIndianNumber(snapshot.totalStockUnits, Number.isInteger(snapshot.totalStockUnits) ? 0 : 2)}
              </div>
              <div className="text-xs text-slate-500 mt-1.5">
                {snapshot.trackedItemsCount}{' '}
                {snapshot.trackedItemsCount === 1 ? 'item' : 'items'} tracked
              </div>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#084c35] group-hover:translate-x-0.5 transition-transform whitespace-nowrap">
              <span>View ledger</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </span>
          </div>
        </div>

        {/* ITEM LEDGER Card */}
        <div
          onClick={() => openItemLedgerForCode()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              openItemLedgerForCode();
            }
          }}
          className="bg-white border border-slate-200 hover:border-emerald-300 rounded-2xl p-5 sm:p-6 flex flex-col justify-between min-h-[150px] transition-colors cursor-pointer group"
        >
          <div className="flex items-start justify-between gap-3">
            <span className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
              ITEM LEDGER
            </span>
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-[#084c35] flex items-center justify-center shrink-0">
              <ClipboardList className="w-4 h-4" />
            </div>
          </div>

          <div className="mt-6 flex items-end justify-between gap-3">
            <div>
              <div className="text-3xl font-bold font-mono tabular-nums text-slate-900 leading-none">
                {snapshot.trackedItemsCount}
              </div>
              <div className="text-xs text-slate-500 mt-1.5">
                {snapshot.totalInventoryValue > 0
                  ? `Stock value ${formatIndianINR(snapshot.totalInventoryValue)}`
                  : 'Item-wise TALLY ledger'}
              </div>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#084c35] group-hover:translate-x-0.5 transition-transform whitespace-nowrap">
              <span>Open Ledger</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </span>
          </div>
        </div>
      </div>

      {/* Recent movements Section */}
      <div className="pt-2 border-t border-slate-200 space-y-4">
        <div className="flex items-center justify-between gap-3 pt-2">
          <h2 className="text-lg font-bold text-slate-900 tracking-tight">Recent movements</h2>
          <span className="text-xs font-medium text-slate-500 tabular-nums">
            {snapshot.totalMovementsCount} total
          </span>
        </div>

        {snapshot.recentMovements.length === 0 ? (
          <div className="py-6 text-sm text-slate-500 border-t border-slate-100">
            No stock movements yet.
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[760px] text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Item</th>
                    <th className="py-3 px-4">Transaction</th>
                    <th className="py-3 px-4">Doc / Ref</th>
                    <th className="py-3 px-4">Party / User</th>
                    <th className="py-3 px-4">Store</th>
                    <th className="py-3 px-4 text-right">Qty Impact</th>
                    <th className="py-3 px-4 text-right">Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {snapshot.recentMovements.slice(0, 30).map((mov) => {
                    const isIn = mov.direction === 'IN';
                    return (
                      <tr
                        key={mov.id}
                        onClick={() => setSelectedEntry(mov)}
                        className={`cursor-pointer transition-colors ${
                          mov.isIndentClearance
                            ? 'bg-emerald-50/70 hover:bg-emerald-100/70'
                            : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="py-3 px-4 font-mono text-slate-600 whitespace-nowrap">
                          {mov.date}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">{mov.itemName}</div>
                          <div className="font-mono text-[11px] text-slate-400">
                            {mov.itemCode}
                          </div>
                        </td>
                        <td className="py-3 px-4 font-medium text-slate-800 whitespace-nowrap">
                          {mov.transactionLabel}
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-700 whitespace-nowrap">
                          {mov.docRef}
                        </td>
                        <td className="py-3 px-4 text-slate-700 max-w-[160px] truncate">
                          {mov.partyOrUser}
                        </td>
                        <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                          {mov.store}
                        </td>
                        <td
                          className={`py-3 px-4 text-right font-mono tabular-nums font-bold whitespace-nowrap ${
                            isIn ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {isIn ? `+${formatQty(mov.inQty)}` : `-${formatQty(mov.outQty)}`}{' '}
                          {mov.uom}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                          {formatIndianINR(mov.value)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      <RecordMovementModal
        isOpen={isRecordModalOpen}
        itemsList={itemsList}
        partyList={partyList}
        warehouseStock={snapshot.warehouseStock}
        rateByCode={snapshot.rateByCode}
        existingMovements={manualMovements}
        currentUserName={currentUserName}
        onClose={() => setIsRecordModalOpen(false)}
        onSubmit={onRecordMovement}
      />

      <InventoryEntryDetailModal
        entry={selectedEntry}
        onClose={() => setSelectedEntry(null)}
        onOpenItemLedger={(code) => openItemLedgerForCode(code)}
        onDeleteManualMovement={canDeleteMovement ? onDeleteManualMovement : undefined}
      />
    </div>
  );
};
