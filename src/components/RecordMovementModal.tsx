import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, ArrowDownLeft, ArrowUpRight, CheckCircle2, Plus, X } from 'lucide-react';
import { ItemRecord } from '../types/itemManagement';
import { PartyRecord } from '../types/partyManagement';
import {
  CreateManualMovementInput,
  ManualMovementType,
  ManualStockMovement,
  StockDirection,
} from '../types/inventory';
import {
  COMMON_INVENTORY_STORES,
  DEFAULT_INVENTORY_STORE,
  generateNextMovementDocNumber,
  normalizeInventorySku,
  validateManualMovementInput,
} from '../utils/inventoryLedger';
import { SearchablePicker } from './SearchablePicker';

interface RecordMovementModalProps {
  isOpen: boolean;
  itemsList: ItemRecord[];
  partyList: PartyRecord[];
  warehouseStock: Record<string, number>;
  rateByCode: Record<string, number>;
  existingMovements: ManualStockMovement[];
  currentUserName: string;
  defaultItemCode?: string;
  onClose: () => void;
  onSubmit: (input: CreateManualMovementInput) => { ok: boolean; error?: string };
}

const MOVEMENT_TYPES: Array<{
  type: ManualMovementType;
  label: string;
  defaultDirection: StockDirection;
  allowDirectionToggle: boolean;
}> = [
  { type: 'Stock IN', label: 'Stock IN', defaultDirection: 'IN', allowDirectionToggle: false },
  { type: 'Stock OUT', label: 'Stock OUT', defaultDirection: 'OUT', allowDirectionToggle: false },
  {
    type: 'Indent Clearance',
    label: 'Indent Clearance',
    defaultDirection: 'OUT',
    allowDirectionToggle: true,
  },
  {
    type: 'Stock Adjustment',
    label: 'Stock Adjustment',
    defaultDirection: 'IN',
    allowDirectionToggle: true,
  },
];

export const RecordMovementModal: React.FC<RecordMovementModalProps> = ({
  isOpen,
  itemsList,
  partyList,
  warehouseStock,
  rateByCode,
  existingMovements,
  currentUserName,
  defaultItemCode,
  onClose,
  onSubmit,
}) => {
  const sortedItems = useMemo(
    () =>
      [...itemsList].sort((a, b) =>
        a.code.localeCompare(b.code, undefined, { numeric: true, sensitivity: 'base' })
      ),
    [itemsList]
  );

  const [movementType, setMovementType] = useState<ManualMovementType>('Stock IN');
  const [direction, setDirection] = useState<StockDirection>('IN');
  const [itemCode, setItemCode] = useState('');
  const [quantity, setQuantity] = useState('');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [store, setStore] = useState(DEFAULT_INVENTORY_STORE);
  const [rate, setRate] = useState('');
  const [docNumber, setDocNumber] = useState('');
  const [orderNo, setOrderNo] = useState('');
  const [partyOrUser, setPartyOrUser] = useState(currentUserName);
  const [remarks, setRemarks] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const initialCode = defaultItemCode || sortedItems[0]?.code || '';
    const sku = normalizeInventorySku(initialCode);
    setMovementType('Stock IN');
    setDirection('IN');
    setItemCode(initialCode);
    setQuantity('');
    setDate(new Date().toISOString().slice(0, 10));
    setStore(DEFAULT_INVENTORY_STORE);
    setRate(rateByCode[sku] ? String(rateByCode[sku]) : '0');
    setDocNumber(generateNextMovementDocNumber(existingMovements, 'Stock IN'));
    setOrderNo('');
    setPartyOrUser(currentUserName || 'Admin');
    setRemarks('');
    setError(null);
  }, [isOpen, defaultItemCode, sortedItems, rateByCode, existingMovements, currentUserName]);

  if (!isOpen) return null;

  const selectedItem = sortedItems.find(
    (i) => normalizeInventorySku(i.code) === normalizeInventorySku(itemCode)
  );
  const availableStock = selectedItem
    ? Number(
        warehouseStock[normalizeInventorySku(selectedItem.code)] ??
          warehouseStock[selectedItem.code] ??
          0
      )
    : 0;

  const currentTypeConfig =
    MOVEMENT_TYPES.find((m) => m.type === movementType) || MOVEMENT_TYPES[0];

  const handleTypeSelect = (nextType: ManualMovementType) => {
    const cfg = MOVEMENT_TYPES.find((m) => m.type === nextType) || MOVEMENT_TYPES[0];
    setMovementType(nextType);
    setDirection(cfg.defaultDirection);
    setDocNumber(generateNextMovementDocNumber(existingMovements, nextType));
    setError(null);
  };

  const handleItemChange = (nextCode: string) => {
    setItemCode(nextCode);
    const sku = normalizeInventorySku(nextCode);
    setRate(rateByCode[sku] ? String(rateByCode[sku]) : '0');
    setError(null);
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const parsedQty = Number(quantity);
    const parsedRate = Number(rate || 0);

    const payload: CreateManualMovementInput = {
      itemCode,
      movementType,
      direction,
      quantity: parsedQty,
      date,
      store,
      rate: Number.isFinite(parsedRate) ? parsedRate : 0,
      docNumber,
      orderNo,
      partyOrUser,
      remarks,
    };

    const validation = validateManualMovementInput(payload, itemsList, availableStock);
    if (!validation.valid) {
      setError(validation.error || 'Please check movement details.');
      return;
    }

    const res = onSubmit(payload);
    if (!res.ok) {
      setError(res.error || 'Unable to record movement.');
      return;
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="record-movement-title"
    >
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-xl overflow-hidden shadow-xl my-auto">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <h2 id="record-movement-title" className="text-base font-bold text-slate-900">
              Record Stock Movement
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Post manual IN, OUT, Indent Clearance, or stock adjustment directly to Inventory Ledger
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleFormSubmit} className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
          {error && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
              <span>{error}</span>
            </div>
          )}

          {/* Movement Type Segmented Buttons */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Movement Type *
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {MOVEMENT_TYPES.map((opt) => {
                const active = movementType === opt.type;
                return (
                  <button
                    key={opt.type}
                    type="button"
                    onClick={() => handleTypeSelect(opt.type)}
                    className={`px-3 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-[#084c35] text-white border-[#084c35]'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {currentTypeConfig.allowDirectionToggle && (
            <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
              <span className="text-xs font-semibold text-slate-700">Stock Direction</span>
              <div className="inline-flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-lg">
                <button
                  type="button"
                  onClick={() => setDirection('IN')}
                  className={`inline-flex items-center gap-1 px-3 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                    direction === 'IN'
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <ArrowDownLeft className="w-3.5 h-3.5" />
                  <span>IN (+)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDirection('OUT')}
                  className={`inline-flex items-center gap-1 px-3 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                    direction === 'OUT'
                      ? 'bg-rose-600 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <ArrowUpRight className="w-3.5 h-3.5" />
                  <span>OUT (-)</span>
                </button>
              </div>
            </div>
          )}

          {/* Item Selector */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label htmlFor="mov-item-select" className="text-xs font-semibold text-slate-700">
                Item *
              </label>
              {selectedItem && (
                <span className="text-xs font-mono tabular-nums text-slate-600">
                  Available:{' '}
                  <strong
                    className={
                      availableStock > 0 ? 'text-emerald-700' : 'text-amber-700'
                    }
                  >
                    {availableStock} {selectedItem.uom}
                  </strong>
                </span>
              )}
            </div>
            <SearchablePicker
              id="mov-item-select"
              value={itemCode}
              onChange={(val) => handleItemChange(val)}
              options={sortedItems.map((it) => ({
                value: it.code,
                label: it.name,
                code: it.code,
                group: it.size || undefined,
                meta: it.uom,
                searchText: `${it.code} ${it.name} ${it.size || ''} ${it.uom}`,
              }))}
              placeholder={sortedItems.length === 0 ? 'No items available in Item Master' : 'Select item...'}
              searchPlaceholder="Search item by name, SKU code, or size..."
              headerLabel="Select Item"
              disabled={sortedItems.length === 0}
              required
              buttonClassName="w-full min-h-[44px] sm:min-h-[42px] px-3 py-2 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 text-left flex items-center justify-between gap-2 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-[#084c35] cursor-pointer"
            />
          </div>

          {/* Quantity, Rate, Date */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="mov-qty" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Quantity {selectedItem ? `(${selectedItem.uom})` : ''} *
              </label>
              <input
                id="mov-qty"
                type="number"
                min="0.01"
                step="any"
                value={quantity}
                onChange={(e) => {
                  setQuantity(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="0"
                className="w-full min-h-[42px] px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-[#084c35]"
                required
              />
            </div>

            <div>
              <label htmlFor="mov-rate" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Unit Rate (₹)
              </label>
              <input
                id="mov-rate"
                type="number"
                min="0"
                step="any"
                value={rate}
                onChange={(e) => setRate(e.target.value)}
                placeholder="0.00"
                className="w-full min-h-[42px] px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-[#084c35]"
              />
            </div>

            <div>
              <label htmlFor="mov-date" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Date *
              </label>
              <input
                id="mov-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 text-sm font-mono bg-white border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-[#084c35]"
                required
              />
            </div>
          </div>

          {/* Store & Doc Ref */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="mov-store" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Store / Godown *
              </label>
              <input
                id="mov-store"
                list="inventory-stores-datalist"
                type="text"
                value={store}
                onChange={(e) => setStore(e.target.value)}
                placeholder="Godown A"
                className="w-full min-h-[42px] px-3 py-2 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-[#084c35]"
                required
              />
              <datalist id="inventory-stores-datalist">
                {COMMON_INVENTORY_STORES.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </div>

            <div>
              <label htmlFor="mov-doc-ref" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Doc / Reference No.
              </label>
              <input
                id="mov-doc-ref"
                type="text"
                value={docNumber}
                onChange={(e) => setDocNumber(e.target.value)}
                placeholder="MOV-001"
                className="w-full min-h-[42px] px-3 py-2 text-sm font-mono bg-white border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-[#084c35]"
              />
            </div>
          </div>

          {/* Order No & Party / User */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="mov-order-no" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Order / Indent No. (Optional)
              </label>
              <input
                id="mov-order-no"
                type="text"
                value={orderNo}
                onChange={(e) => setOrderNo(e.target.value)}
                placeholder="e.g. IND-102 or PO-004"
                className="w-full min-h-[42px] px-3 py-2 text-sm font-mono bg-white border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-[#084c35]"
              />
            </div>

            <div>
              <label htmlFor="mov-party" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Party / User
              </label>
              <input
                id="mov-party"
                list="inventory-parties-datalist"
                type="text"
                value={partyOrUser}
                onChange={(e) => setPartyOrUser(e.target.value)}
                placeholder="Party or Staff Name"
                className="w-full min-h-[42px] px-3 py-2 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-[#084c35]"
              />
              <datalist id="inventory-parties-datalist">
                {partyList.map((p) => (
                  <option key={p.id} value={p.name} />
                ))}
              </datalist>
            </div>
          </div>

          {/* Remarks */}
          <div>
            <label htmlFor="mov-remarks" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Remarks / Notes
            </label>
            <input
              id="mov-remarks"
              type="text"
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="Optional reason, batch, or verification note"
              className="w-full min-h-[42px] px-3 py-2 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-[#084c35]"
            />
          </div>

          {movementType === 'Indent Clearance' && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" />
              <span>
                Indent Clearance entries are cross-verified and highlighted in green inside the Item Ledger.
              </span>
            </div>
          )}

          <div className="pt-2 border-t border-slate-100 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={sortedItems.length === 0}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#084c35] hover:bg-[#063f2b] disabled:opacity-50 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Post Movement</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
