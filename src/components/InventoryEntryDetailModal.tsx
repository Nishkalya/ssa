import React from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  Trash2,
  X,
} from 'lucide-react';
import { InventoryLedgerEntry } from '../types/inventory';
import { formatIndianINR } from '../utils/reports';

interface InventoryEntryDetailModalProps {
  entry: InventoryLedgerEntry | null;
  onClose: () => void;
  onOpenItemLedger?: (itemCode: string) => void;
  onDeleteManualMovement?: (movementId: string) => void;
}

const SOURCE_LABELS: Record<InventoryLedgerEntry['source'], string> = {
  grn: 'Purchase Receiving (GRN)',
  'sale-order': 'Sale Orders (Direct Dispatch)',
  'marketing-issue': 'Marketing Sales (Field Issue)',
  'marketing-return': 'Marketing Sales (Field Return)',
  manual: 'Manual Inventory Movement',
  tally_import: 'Tally Imported Stock Voucher',
};

export const InventoryEntryDetailModal: React.FC<InventoryEntryDetailModalProps> = ({
  entry,
  onClose,
  onOpenItemLedger,
  onDeleteManualMovement,
}) => {
  if (!entry) return null;

  const isIn = entry.direction === 'IN';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="inventory-entry-detail-title"
    >
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-lg overflow-hidden shadow-xl my-auto">
        <div
          className={`px-5 py-4 border-b flex items-center justify-between gap-3 ${
            entry.isIndentClearance
              ? 'bg-emerald-50 border-emerald-200'
              : 'bg-slate-50 border-slate-200'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                isIn
                  ? 'bg-emerald-100 text-emerald-700'
                  : 'bg-rose-100 text-rose-700'
              }`}
            >
              {isIn ? (
                <ArrowDownLeft className="w-4 h-4" />
              ) : (
                <ArrowUpRight className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0">
              <h2
                id="inventory-entry-detail-title"
                className="text-sm font-bold text-slate-900 truncate"
              >
                {entry.transactionLabel} · {entry.docRef}
              </h2>
              <p className="text-xs text-slate-500 truncate">
                {SOURCE_LABELS[entry.source]}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close detail modal"
            className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Primary Qty & Value Strip */}
          <div className="grid grid-cols-3 gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
            <div>
              <div className="text-[11px] font-medium text-slate-500">Quantity Impact</div>
              <div
                className={`text-base font-bold font-mono tabular-nums mt-0.5 ${
                  isIn ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {isIn ? `+${entry.inQty}` : `-${entry.outQty}`} {entry.uom}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-medium text-slate-500">Unit Rate</div>
              <div className="text-base font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                {formatIndianINR(entry.rate)}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-medium text-slate-500">Total Value</div>
              <div className="text-base font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                {formatIndianINR(entry.value)}
              </div>
            </div>
          </div>

          {entry.isIndentClearance && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" />
              <span>Indent Clearance — Cross-verified stock ledger entry.</span>
            </div>
          )}

          {/* Metadata Table */}
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-xs">
            <div>
              <dt className="text-slate-500">Item</dt>
              <dd className="font-semibold text-slate-900 mt-0.5">
                {entry.itemName}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Item Code</dt>
              <dd className="font-mono font-semibold text-slate-900 mt-0.5">
                {entry.itemCode}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Date</dt>
              <dd className="font-mono text-slate-800 mt-0.5">{entry.date}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Store / Godown</dt>
              <dd className="font-medium text-slate-800 mt-0.5">{entry.store}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Doc / Reference</dt>
              <dd className="font-mono text-slate-800 mt-0.5">{entry.docRef}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Order No</dt>
              <dd className="font-mono text-slate-800 mt-0.5">{entry.orderNo || '—'}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Party / User</dt>
              <dd className="font-medium text-slate-800 mt-0.5">{entry.partyOrUser}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Status</dt>
              <dd className="font-medium text-slate-800 mt-0.5">{entry.status || 'Posted'}</dd>
            </div>
            {entry.itemSize && (
              <div className="col-span-2">
                <dt className="text-slate-500">Specs / Size</dt>
                <dd className="text-slate-800 mt-0.5">{entry.itemSize}</dd>
              </div>
            )}
            {entry.remarks && (
              <div className="col-span-2">
                <dt className="text-slate-500">Remarks</dt>
                <dd className="text-slate-700 mt-0.5">{entry.remarks}</dd>
              </div>
            )}
          </dl>
        </div>

        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            {entry.canDelete && onDeleteManualMovement && (
              <button
                type="button"
                onClick={() => {
                  onDeleteManualMovement(entry.sourceRecordId);
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Entry</span>
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            {onOpenItemLedger && (
              <button
                type="button"
                onClick={() => {
                  onOpenItemLedger(entry.itemCode);
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                <BookOpen className="w-3.5 h-3.5 text-[#084c35]" />
                <span>Open Item Ledger</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
