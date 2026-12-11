import React, { useState, useMemo } from 'react';
import { Boxes, Search, ArrowRightLeft, PackagePlus } from 'lucide-react';
import { PrivateWorkspaceState } from '../../types/privateCashInventory';
import { computePrivateInventoryRows, formatInr } from '../../utils/privateCashInventory';

interface PrivateInventoryTabProps {
  state: PrivateWorkspaceState;
  onOpenMasterItems: () => void;
}

export const PrivateInventoryTab: React.FC<PrivateInventoryTabProps> = ({
  state,
  onOpenMasterItems,
}) => {
  const [search, setSearch] = useState('');
  const [movementFilter, setMovementFilter] = useState<'ALL' | 'OPENING' | 'PURCHASE' | 'SALE' | 'ADJUSTMENT'>('ALL');
  const sym = state.settings.currencySymbol || '₹';

  const rows = useMemo(() => computePrivateInventoryRows(state), [state]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.itemName.toLowerCase().includes(q) ||
        r.itemCode.toLowerCase().includes(q) ||
        r.category.toLowerCase().includes(q)
    );
  }, [rows, search]);

  const filteredMovements = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.stockMovements.filter((m) => {
      if (movementFilter !== 'ALL' && m.movementType !== movementFilter) return false;
      if (q) {
        const hay = `${m.itemCode} ${m.itemName} ${m.referenceNumber} ${m.notes}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [state.stockMovements, movementFilter, search]);

  const totalUnits = rows.reduce((s, r) => s + r.availableQty, 0);
  const totalValue = rows.reduce((s, r) => s + r.stockValue, 0);

  return (
    <div className="space-y-6">
      {/* Top KPI & Formula Banner */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Private Items Tracked
          </div>
          <div className="text-xl font-bold font-mono text-slate-900 mt-1">{rows.length}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">Independent private_inventory</div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#115e38]">
            Available Stock Units
          </div>
          <div className="text-xl font-bold font-mono text-[#115e38] mt-1">
            {totalUnits.toLocaleString('en-IN')}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Opening + Purchased - Sold</div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-blue-700">
            Total Stock Value
          </div>
          <div className="text-xl font-bold font-mono text-slate-900 mt-1">
            {formatInr(totalValue, sym)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Valued at Private Purchase Rate</div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Stock Movements Logged
          </div>
          <div className="text-xl font-bold font-mono text-slate-900 mt-1">
            {state.stockMovements.length}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Full inward/outward audit log</div>
        </div>
      </div>

      {/* PRIVATE INVENTORY LEDGER TABLE */}
      <section className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-50 border border-emerald-200 text-[#115e38] flex items-center justify-center">
              <Boxes className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">Private Stock Ledger</h2>
              <p className="text-[11px] text-slate-500">
                Formula: <span className="font-mono font-semibold text-slate-700">Available Stock = Opening Stock + Purchased Qty - Sold Qty</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search item code or name..."
                aria-label="Search private inventory"
                className="pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg w-52"
              />
            </div>
            <button
              type="button"
              onClick={onOpenMasterItems}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#115e38] text-white hover:bg-[#0d4a2c] cursor-pointer"
            >
              <PackagePlus className="w-3.5 h-3.5" /> Add Private Item
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                <th className="py-2.5 px-4">Item Code</th>
                <th className="py-2.5 px-4">Item Name</th>
                <th className="py-2.5 px-4 text-right">Opening Stock</th>
                <th className="py-2.5 px-4 text-right">Purchased Qty</th>
                <th className="py-2.5 px-4 text-right">Sold Qty</th>
                <th className="py-2.5 px-4 text-right">Available Qty</th>
                <th className="py-2.5 px-4">Unit</th>
                <th className="py-2.5 px-4 text-right">Stock Value</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredRows.length > 0 ? (
                filteredRows.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono font-semibold text-slate-800">{row.itemCode}</td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{row.itemName}</div>
                      <div className="text-[11px] text-slate-400">{row.category}</div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-slate-700">{row.openingStock}</td>
                    <td className="py-3 px-4 text-right font-mono text-orange-700 font-semibold">
                      +{row.purchasedQty}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-blue-700 font-semibold">
                      -{row.soldQty}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold">
                      <span
                        className={`px-2 py-0.5 rounded-md ${
                          row.availableQty <= 0
                            ? 'bg-rose-50 text-rose-700 border border-rose-200'
                            : 'bg-emerald-50 text-[#115e38] border border-emerald-200'
                        }`}
                      >
                        {row.availableQty}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-600">{row.unit}</td>
                    <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900">
                      {formatInr(row.stockValue, sym)}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400">
                    No private inventory items yet. Add Private Items in Masters to track stock here.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* PRIVATE STOCK MOVEMENTS AUDIT LOG */}
      <section className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ArrowRightLeft className="w-4 h-4 text-slate-500" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Private Stock Movements ({filteredMovements.length})
              </h3>
              <p className="text-[11px] text-slate-500">
                Every opening, purchase inward, sale outward, and stock adjustment recorded automatically
              </p>
            </div>
          </div>

          <select
            aria-label="Filter stock movements by type"
            value={movementFilter}
            onChange={(e) =>
              setMovementFilter(
                e.target.value as 'ALL' | 'OPENING' | 'PURCHASE' | 'SALE' | 'ADJUSTMENT'
              )
            }
            className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
          >
            <option value="ALL">All Movements</option>
            <option value="OPENING">Opening</option>
            <option value="PURCHASE">Purchase Inward</option>
            <option value="SALE">Sale Outward</option>
            <option value="ADJUSTMENT">Adjustment</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                <th className="py-2.5 px-4">Date</th>
                <th className="py-2.5 px-4">Item</th>
                <th className="py-2.5 px-4">Type</th>
                <th className="py-2.5 px-4 text-right">Qty In</th>
                <th className="py-2.5 px-4 text-right">Qty Out</th>
                <th className="py-2.5 px-4 text-right">Rate</th>
                <th className="py-2.5 px-4">Reference / Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredMovements.length > 0 ? (
                filteredMovements.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 font-mono text-slate-600">{m.movementDate}</td>
                    <td className="py-2.5 px-4">
                      <span className="font-mono font-semibold text-slate-700">{m.itemCode}</span> ·{' '}
                      <span className="font-medium text-slate-900">{m.itemName}</span>
                    </td>
                    <td className="py-2.5 px-4">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                          m.movementType === 'PURCHASE'
                            ? 'bg-orange-50 text-orange-700 border-orange-200'
                            : m.movementType === 'SALE'
                            ? 'bg-blue-50 text-blue-700 border-blue-200'
                            : 'bg-slate-100 text-slate-700 border-slate-200'
                        }`}
                      >
                        {m.movementType}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-emerald-700 font-semibold">
                      {m.quantityIn > 0 ? `+${m.quantityIn}` : '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-rose-700 font-semibold">
                      {m.quantityOut > 0 ? `-${m.quantityOut}` : '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-slate-700">
                      {formatInr(m.unitRate, sym)}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600">
                      <span className="font-mono text-[11px] font-semibold text-slate-700">
                        {m.referenceNumber}
                      </span>{' '}
                      {m.notes && <span className="text-slate-500">· {m.notes}</span>}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    No stock movements recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
