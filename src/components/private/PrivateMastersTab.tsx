import React, { useState } from 'react';
import {
  Package,
  Users,
  Truck,
  Plus,
  Pencil,
  Trash2,
  Search,
  Settings,
  AlertCircle,
  Check,
  X,
} from 'lucide-react';
import {
  PrivateCustomer,
  PrivateItem,
  PrivateSettings,
  PrivateSupplier,
  PrivateWorkspaceState,
} from '../../types/privateCashInventory';
import {
  PRIVATE_ITEM_CATEGORIES,
  PRIVATE_ITEM_UNITS,
  PrivateItemInput,
  PrivatePartyInput,
  formatInr,
} from '../../utils/privateCashInventory';

interface PrivateMastersTabProps {
  state: PrivateWorkspaceState;
  initialSubTab: 'items' | 'customers' | 'suppliers';
  canMutate: boolean;
  canDelete: boolean;
  onSaveItem: (input: PrivateItemInput, editingId?: string) => { ok: boolean; error?: string };
  onDeleteItem: (itemId: string) => void;
  onSaveCustomer: (input: PrivatePartyInput, editingId?: string) => { ok: boolean; error?: string };
  onDeleteCustomer: (customerId: string) => void;
  onSaveSupplier: (input: PrivatePartyInput, editingId?: string) => { ok: boolean; error?: string };
  onDeleteSupplier: (supplierId: string) => void;
  onUpdateSettings: (updates: Partial<PrivateSettings>) => void;
}

export const PrivateMastersTab: React.FC<PrivateMastersTabProps> = ({
  state,
  initialSubTab,
  canMutate,
  canDelete,
  onSaveItem,
  onDeleteItem,
  onSaveCustomer,
  onDeleteCustomer,
  onSaveSupplier,
  onDeleteSupplier,
  onUpdateSettings,
}) => {
  const [subTab, setSubTab] = useState<'items' | 'customers' | 'suppliers' | 'settings'>(initialSubTab);
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<{
    kind: 'item' | 'customer' | 'supplier';
    id: string;
    label: string;
  } | null>(null);
  const sym = state.settings.currencySymbol || '₹';

  // Item form state
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [itemForm, setItemForm] = useState<PrivateItemInput>({
    itemName: '',
    itemCode: '',
    category: 'General',
    unit: 'PCS',
    purchaseRate: 0,
    saleRate: 0,
    openingStock: 0,
    description: '',
  });

  // Customer form state
  const [editingCustomerId, setEditingCustomerId] = useState<string | null>(null);
  const [customerForm, setCustomerForm] = useState<PrivatePartyInput>({
    name: '',
    mobileNumber: '',
    address: '',
    openingBalance: 0,
  });

  // Supplier form state
  const [editingSupplierId, setEditingSupplierId] = useState<string | null>(null);
  const [supplierForm, setSupplierForm] = useState<PrivatePartyInput>({
    name: '',
    mobileNumber: '',
    address: '',
    openingBalance: 0,
  });

  // Settings form state
  const [settingsForm, setSettingsForm] = useState({
    businessTitle: state.settings.businessTitle,
    openingCashBalance: String(state.settings.openingCashBalance),
    challanPrefix: state.settings.challanPrefix,
    invoicePrefix: state.settings.invoicePrefix,
    purchasePrefix: state.settings.purchasePrefix,
  });

  const resetItemForm = () => {
    setEditingItemId(null);
    setItemForm({
      itemName: '',
      itemCode: '',
      category: 'General',
      unit: 'PCS',
      purchaseRate: 0,
      saleRate: 0,
      openingStock: 0,
      description: '',
    });
    setError(null);
  };

  const resetCustomerForm = () => {
    setEditingCustomerId(null);
    setCustomerForm({ name: '', mobileNumber: '', address: '', openingBalance: 0 });
    setError(null);
  };

  const resetSupplierForm = () => {
    setEditingSupplierId(null);
    setSupplierForm({ name: '', mobileNumber: '', address: '', openingBalance: 0 });
    setError(null);
  };

  const handleItemSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = onSaveItem(itemForm, editingItemId || undefined);
    if (!res.ok) {
      setError(res.error || 'Could not save Private Item.');
      return;
    }
    resetItemForm();
  };

  const handleCustomerSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = onSaveCustomer(customerForm, editingCustomerId || undefined);
    if (!res.ok) {
      setError(res.error || 'Could not save Private Customer.');
      return;
    }
    resetCustomerForm();
  };

  const handleSupplierSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = onSaveSupplier(supplierForm, editingSupplierId || undefined);
    if (!res.ok) {
      setError(res.error || 'Could not save Private Supplier.');
      return;
    }
    resetSupplierForm();
  };

  const handleSettingsSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateSettings({
      businessTitle: settingsForm.businessTitle.trim() || 'Private Cash & Inventory',
      openingCashBalance: Number(settingsForm.openingCashBalance) || 0,
      challanPrefix: settingsForm.challanPrefix.trim().toUpperCase() || 'CH',
      invoicePrefix: settingsForm.invoicePrefix.trim().toUpperCase() || 'PINV',
      purchasePrefix: settingsForm.purchasePrefix.trim().toUpperCase() || 'PPUR',
    });
  };

  const startEditItem = (item: PrivateItem) => {
    setEditingItemId(item.id);
    setItemForm({
      itemName: item.itemName,
      itemCode: item.itemCode,
      category: item.category,
      unit: item.unit,
      purchaseRate: item.purchaseRate,
      saleRate: item.saleRate,
      openingStock: item.openingStock,
      description: item.description,
    });
    setError(null);
  };

  const startEditCustomer = (c: PrivateCustomer) => {
    setEditingCustomerId(c.id);
    setCustomerForm({
      name: c.customerName,
      mobileNumber: c.mobileNumber,
      address: c.address,
      openingBalance: c.openingBalance,
    });
    setError(null);
  };

  const startEditSupplier = (s: PrivateSupplier) => {
    setEditingSupplierId(s.id);
    setSupplierForm({
      name: s.supplierName,
      mobileNumber: s.mobileNumber,
      address: s.address,
      openingBalance: s.openingBalance,
    });
    setError(null);
  };

  const q = search.trim().toLowerCase();
  const filteredItems = state.items.filter(
    (i) =>
      !q ||
      i.itemName.toLowerCase().includes(q) ||
      i.itemCode.toLowerCase().includes(q) ||
      i.category.toLowerCase().includes(q)
  );
  const filteredCustomers = state.customers.filter(
    (c) =>
      !q ||
      c.customerName.toLowerCase().includes(q) ||
      c.mobileNumber.toLowerCase().includes(q) ||
      c.address.toLowerCase().includes(q)
  );
  const filteredSuppliers = state.suppliers.filter(
    (s) =>
      !q ||
      s.supplierName.toLowerCase().includes(q) ||
      s.mobileNumber.toLowerCase().includes(q) ||
      s.address.toLowerCase().includes(q)
  );

  return (
    <div className="space-y-5">
      {/* Sub-navigation bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="Private Masters Sections" className="flex flex-wrap gap-2">
          {[
            { id: 'items' as const, label: 'Private Item Master', count: state.items.length, icon: Package },
            { id: 'customers' as const, label: 'Private Customer Master', count: state.customers.length, icon: Users },
            { id: 'suppliers' as const, label: 'Private Supplier Master', count: state.suppliers.length, icon: Truck },
            { id: 'settings' as const, label: 'Opening Balance & Numbering', count: null, icon: Settings },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setSubTab(tab.id);
                  setError(null);
                }}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                  active
                    ? 'bg-[#115e38] text-white border-[#115e38] shadow-xs'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
                {tab.count !== null && (
                  <span
                    className={`px-1.5 py-0.2 rounded font-mono text-[10px] ${
                      active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {subTab !== 'settings' && (
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Search ${subTab}...`}
              aria-label={`Search private ${subTab}`}
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#115e38]"
            />
          </div>
        )}
      </div>

      {error && (
        <div className="flex items-center gap-2 p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* A. PRIVATE ITEM MASTER */}
      {subTab === 'items' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          {canMutate && (
            <form
              onSubmit={handleItemSubmit}
              className="xl:col-span-4 bg-white rounded-xl border border-slate-200 p-5 shadow-2xs space-y-3.5 h-fit"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                <h3 className="text-sm font-bold text-slate-900">
                  {editingItemId ? 'Edit Private Item' : 'Add Private Item'}
                </h3>
                {editingItemId && (
                  <button
                    type="button"
                    onClick={resetItemForm}
                    className="text-xs text-slate-500 hover:text-slate-800 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" /> Cancel
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2">
                  <label htmlFor="p-item-name" className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Item Name <span className="text-rose-600">*</span>
                  </label>
                  <input
                    id="p-item-name"
                    type="text"
                    required
                    value={itemForm.itemName}
                    onChange={(e) => setItemForm({ ...itemForm, itemName: e.target.value })}
                    placeholder="e.g., Brown Packaging Roll"
                    className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-[#115e38]"
                  />
                </div>

                <div>
                  <label htmlFor="p-item-code" className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Item Code <span className="text-rose-600">*</span>
                  </label>
                  <input
                    id="p-item-code"
                    type="text"
                    required
                    value={itemForm.itemCode}
                    onChange={(e) => setItemForm({ ...itemForm, itemCode: e.target.value })}
                    placeholder="e.g., PVT-001"
                    className="w-full px-3 py-1.5 text-xs font-mono uppercase bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-[#115e38]"
                  />
                </div>

                <div>
                  <label htmlFor="p-item-unit" className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Unit <span className="text-rose-600">*</span>
                  </label>
                  <select
                    id="p-item-unit"
                    value={itemForm.unit}
                    onChange={(e) => setItemForm({ ...itemForm, unit: e.target.value })}
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-[#115e38]"
                  >
                    {PRIVATE_ITEM_UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="col-span-2">
                  <label htmlFor="p-item-category" className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Category
                  </label>
                  <select
                    id="p-item-category"
                    value={itemForm.category}
                    onChange={(e) => setItemForm({ ...itemForm, category: e.target.value })}
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-[#115e38]"
                  >
                    {PRIVATE_ITEM_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="p-item-prate" className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Purchase Rate ({sym})
                  </label>
                  <input
                    id="p-item-prate"
                    type="number"
                    min="0"
                    step="0.01"
                    value={itemForm.purchaseRate}
                    onChange={(e) =>
                      setItemForm({ ...itemForm, purchaseRate: Number(e.target.value) || 0 })
                    }
                    className="w-full px-3 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-[#115e38]"
                  />
                </div>

                <div>
                  <label htmlFor="p-item-srate" className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Sale Rate ({sym})
                  </label>
                  <input
                    id="p-item-srate"
                    type="number"
                    min="0"
                    step="0.01"
                    value={itemForm.saleRate}
                    onChange={(e) =>
                      setItemForm({ ...itemForm, saleRate: Number(e.target.value) || 0 })
                    }
                    className="w-full px-3 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-[#115e38]"
                  />
                </div>

                <div className="col-span-2">
                  <label htmlFor="p-item-opening" className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Opening Stock
                  </label>
                  <input
                    id="p-item-opening"
                    type="number"
                    min="0"
                    step="0.01"
                    value={itemForm.openingStock}
                    onChange={(e) =>
                      setItemForm({ ...itemForm, openingStock: Number(e.target.value) || 0 })
                    }
                    className="w-full px-3 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-[#115e38]"
                  />
                </div>

                <div className="col-span-2">
                  <label htmlFor="p-item-desc" className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Description
                  </label>
                  <textarea
                    id="p-item-desc"
                    rows={2}
                    value={itemForm.description}
                    onChange={(e) => setItemForm({ ...itemForm, description: e.target.value })}
                    placeholder="Optional notes, pack size, or specifications..."
                    className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-[#115e38]"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-white bg-[#115e38] hover:bg-[#0d4a2c] shadow-xs cursor-pointer"
              >
                {editingItemId ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                <span>{editingItemId ? 'Update Private Item' : 'Save Private Item'}</span>
              </button>
            </form>
          )}

          <div
            className={`${
              canMutate ? 'xl:col-span-8' : 'xl:col-span-12'
            } bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden`}
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Private Items ({filteredItems.length})</h3>
                <p className="text-[11px] text-slate-500">Stored exclusively in private_items</p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                    <th className="py-2.5 px-4">Code</th>
                    <th className="py-2.5 px-4">Item Name</th>
                    <th className="py-2.5 px-4">Category / Unit</th>
                    <th className="py-2.5 px-4 text-right">Purchase Rate</th>
                    <th className="py-2.5 px-4 text-right">Sale Rate</th>
                    <th className="py-2.5 px-4 text-right">Opening</th>
                    <th className="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredItems.length > 0 ? (
                    filteredItems.map((item) => (
                      <tr key={item.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-mono font-semibold text-slate-800">{item.itemCode}</td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">{item.itemName}</div>
                          {item.description && (
                            <div className="text-[11px] text-slate-500 truncate max-w-[220px]">
                              {item.description}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-slate-600">
                          {item.category} · <span className="font-mono font-semibold">{item.unit}</span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-slate-700">
                          {formatInr(item.purchaseRate, sym)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900">
                          {formatInr(item.saleRate, sym)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-slate-700">
                          {item.openingStock}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {canMutate && (
                              <button
                                type="button"
                                onClick={() => startEditItem(item)}
                                aria-label={`Edit private item ${item.itemCode}`}
                                className="p-1.5 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() =>
                                  setPendingDelete({
                                    kind: 'item',
                                    id: item.id,
                                    label: `${item.itemCode} (${item.itemName})`,
                                  })
                                }
                                aria-label={`Delete private item ${item.itemCode}`}
                                className="p-1.5 rounded-md border border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-slate-400">
                        No private items created yet. Add your first Private Item on the left.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* B. PRIVATE CUSTOMER MASTER */}
      {subTab === 'customers' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          {canMutate && (
            <form
              onSubmit={handleCustomerSubmit}
              className="xl:col-span-4 bg-white rounded-xl border border-slate-200 p-5 shadow-2xs space-y-3.5 h-fit"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                <h3 className="text-sm font-bold text-slate-900">
                  {editingCustomerId ? 'Edit Private Customer' : 'Add Private Customer'}
                </h3>
                {editingCustomerId && (
                  <button
                    type="button"
                    onClick={resetCustomerForm}
                    className="text-xs text-slate-500 hover:text-slate-800 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" /> Cancel
                  </button>
                )}
              </div>

              <div>
                <label htmlFor="p-cust-name" className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Customer Name <span className="text-rose-600">*</span>
                </label>
                <input
                  id="p-cust-name"
                  type="text"
                  required
                  value={customerForm.name}
                  onChange={(e) => setCustomerForm({ ...customerForm, name: e.target.value })}
                  placeholder="e.g., Sharma Packaging Mart"
                  className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-[#115e38]"
                />
              </div>

              <div>
                <label htmlFor="p-cust-mobile" className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Mobile Number
                </label>
                <input
                  id="p-cust-mobile"
                  type="text"
                  value={customerForm.mobileNumber}
                  onChange={(e) => setCustomerForm({ ...customerForm, mobileNumber: e.target.value })}
                  placeholder="e.g., 9876543210"
                  className="w-full px-3 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-[#115e38]"
                />
              </div>

              <div>
                <label htmlFor="p-cust-address" className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Address
                </label>
                <textarea
                  id="p-cust-address"
                  rows={2}
                  value={customerForm.address}
                  onChange={(e) => setCustomerForm({ ...customerForm, address: e.target.value })}
                  placeholder="Street, area, city..."
                  className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-[#115e38]"
                />
              </div>

              <div>
                <label htmlFor="p-cust-bal" className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Opening Balance ({sym})
                </label>
                <input
                  id="p-cust-bal"
                  type="number"
                  step="0.01"
                  value={customerForm.openingBalance}
                  onChange={(e) =>
                    setCustomerForm({ ...customerForm, openingBalance: Number(e.target.value) || 0 })
                  }
                  className="w-full px-3 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-[#115e38]"
                />
              </div>

              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-white bg-[#115e38] hover:bg-[#0d4a2c] shadow-xs cursor-pointer"
              >
                {editingCustomerId ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                <span>{editingCustomerId ? 'Update Private Customer' : 'Save Private Customer'}</span>
              </button>
            </form>
          )}

          <div
            className={`${
              canMutate ? 'xl:col-span-8' : 'xl:col-span-12'
            } bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden`}
          >
            <div className="px-5 py-3.5 border-b border-slate-200">
              <h3 className="text-sm font-bold text-slate-900">
                Private Customers ({filteredCustomers.length})
              </h3>
              <p className="text-[11px] text-slate-500">Stored exclusively in private_customers</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                    <th className="py-2.5 px-4">Customer Name</th>
                    <th className="py-2.5 px-4">Mobile</th>
                    <th className="py-2.5 px-4">Address</th>
                    <th className="py-2.5 px-4 text-right">Opening Balance</th>
                    <th className="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredCustomers.length > 0 ? (
                    filteredCustomers.map((c) => (
                      <tr key={c.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-semibold text-slate-900">{c.customerName}</td>
                        <td className="py-3 px-4 font-mono text-slate-600">{c.mobileNumber || '—'}</td>
                        <td className="py-3 px-4 text-slate-600 max-w-[240px] truncate">
                          {c.address || '—'}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-semibold text-slate-800">
                          {formatInr(c.openingBalance, sym)}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {canMutate && (
                              <button
                                type="button"
                                onClick={() => startEditCustomer(c)}
                                aria-label={`Edit private customer ${c.customerName}`}
                                className="p-1.5 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() =>
                                  setPendingDelete({
                                    kind: 'customer',
                                    id: c.id,
                                    label: c.customerName,
                                  })
                                }
                                aria-label={`Delete private customer ${c.customerName}`}
                                className="p-1.5 rounded-md border border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-slate-400">
                        No private customers yet. Create one manually on the left.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* C. PRIVATE SUPPLIER MASTER */}
      {subTab === 'suppliers' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          {canMutate && (
            <form
              onSubmit={handleSupplierSubmit}
              className="xl:col-span-4 bg-white rounded-xl border border-slate-200 p-5 shadow-2xs space-y-3.5 h-fit"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                <h3 className="text-sm font-bold text-slate-900">
                  {editingSupplierId ? 'Edit Private Supplier' : 'Add Private Supplier'}
                </h3>
                {editingSupplierId && (
                  <button
                    type="button"
                    onClick={resetSupplierForm}
                    className="text-xs text-slate-500 hover:text-slate-800 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" /> Cancel
                  </button>
                )}
              </div>

              <div>
                <label htmlFor="p-sup-name" className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Supplier Name <span className="text-rose-600">*</span>
                </label>
                <input
                  id="p-sup-name"
                  type="text"
                  required
                  value={supplierForm.name}
                  onChange={(e) => setSupplierForm({ ...supplierForm, name: e.target.value })}
                  placeholder="e.g., Delhi Kraft Wholesalers"
                  className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-[#115e38]"
                />
              </div>

              <div>
                <label htmlFor="p-sup-mobile" className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Mobile Number
                </label>
                <input
                  id="p-sup-mobile"
                  type="text"
                  value={supplierForm.mobileNumber}
                  onChange={(e) => setSupplierForm({ ...supplierForm, mobileNumber: e.target.value })}
                  placeholder="e.g., 9811223344"
                  className="w-full px-3 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-[#115e38]"
                />
              </div>

              <div>
                <label htmlFor="p-sup-address" className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Address
                </label>
                <textarea
                  id="p-sup-address"
                  rows={2}
                  value={supplierForm.address}
                  onChange={(e) => setSupplierForm({ ...supplierForm, address: e.target.value })}
                  placeholder="Godown / market address..."
                  className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-[#115e38]"
                />
              </div>

              <div>
                <label htmlFor="p-sup-bal" className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Opening Balance ({sym})
                </label>
                <input
                  id="p-sup-bal"
                  type="number"
                  step="0.01"
                  value={supplierForm.openingBalance}
                  onChange={(e) =>
                    setSupplierForm({ ...supplierForm, openingBalance: Number(e.target.value) || 0 })
                  }
                  className="w-full px-3 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-[#115e38]"
                />
              </div>

              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-white bg-[#115e38] hover:bg-[#0d4a2c] shadow-xs cursor-pointer"
              >
                {editingSupplierId ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                <span>{editingSupplierId ? 'Update Private Supplier' : 'Save Private Supplier'}</span>
              </button>
            </form>
          )}

          <div
            className={`${
              canMutate ? 'xl:col-span-8' : 'xl:col-span-12'
            } bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden`}
          >
            <div className="px-5 py-3.5 border-b border-slate-200">
              <h3 className="text-sm font-bold text-slate-900">
                Private Suppliers ({filteredSuppliers.length})
              </h3>
              <p className="text-[11px] text-slate-500">Stored exclusively in private_suppliers</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                    <th className="py-2.5 px-4">Supplier Name</th>
                    <th className="py-2.5 px-4">Mobile</th>
                    <th className="py-2.5 px-4">Address</th>
                    <th className="py-2.5 px-4 text-right">Opening Balance</th>
                    <th className="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredSuppliers.length > 0 ? (
                    filteredSuppliers.map((s) => (
                      <tr key={s.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-semibold text-slate-900">{s.supplierName}</td>
                        <td className="py-3 px-4 font-mono text-slate-600">{s.mobileNumber || '—'}</td>
                        <td className="py-3 px-4 text-slate-600 max-w-[240px] truncate">
                          {s.address || '—'}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-semibold text-slate-800">
                          {formatInr(s.openingBalance, sym)}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {canMutate && (
                              <button
                                type="button"
                                onClick={() => startEditSupplier(s)}
                                aria-label={`Edit private supplier ${s.supplierName}`}
                                className="p-1.5 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() =>
                                  setPendingDelete({
                                    kind: 'supplier',
                                    id: s.id,
                                    label: s.supplierName,
                                  })
                                }
                                aria-label={`Delete private supplier ${s.supplierName}`}
                                className="p-1.5 rounded-md border border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-slate-400">
                        No private suppliers yet. Create one manually on the left.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* D. PRIVATE SETTINGS (OPENING BALANCE & INDEPENDENT NUMBERING) */}
      {subTab === 'settings' && (
        <form
          onSubmit={handleSettingsSubmit}
          className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs max-w-2xl space-y-4"
        >
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Private Opening Cash Balance &amp; Independent Numbering
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Configure your independent challan/invoice numbering prefixes and opening cash drawer balance.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label htmlFor="p-set-title" className="block text-[11px] font-semibold text-slate-700 mb-1">
                Private Ledger / Challan Header Title
              </label>
              <input
                id="p-set-title"
                type="text"
                value={settingsForm.businessTitle}
                onChange={(e) => setSettingsForm({ ...settingsForm, businessTitle: e.target.value })}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-[#115e38]"
              />
            </div>

            <div>
              <label htmlFor="p-set-opening-cash" className="block text-[11px] font-semibold text-slate-700 mb-1">
                Opening Cash Balance ({sym})
              </label>
              <input
                id="p-set-opening-cash"
                type="number"
                step="0.01"
                value={settingsForm.openingCashBalance}
                onChange={(e) =>
                  setSettingsForm({ ...settingsForm, openingCashBalance: e.target.value })
                }
                className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-[#115e38]"
              />
            </div>

            <div>
              <label htmlFor="p-set-challan-pre" className="block text-[11px] font-semibold text-slate-700 mb-1">
                Challan Prefix (Next: #{state.settings.nextChallanSeq})
              </label>
              <input
                id="p-set-challan-pre"
                type="text"
                value={settingsForm.challanPrefix}
                onChange={(e) => setSettingsForm({ ...settingsForm, challanPrefix: e.target.value })}
                className="w-full px-3 py-2 text-xs font-mono uppercase bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-[#115e38]"
              />
            </div>

            <div>
              <label htmlFor="p-set-inv-pre" className="block text-[11px] font-semibold text-slate-700 mb-1">
                Non-GST Invoice Prefix (Next: #{state.settings.nextInvoiceSeq})
              </label>
              <input
                id="p-set-inv-pre"
                type="text"
                value={settingsForm.invoicePrefix}
                onChange={(e) => setSettingsForm({ ...settingsForm, invoicePrefix: e.target.value })}
                className="w-full px-3 py-2 text-xs font-mono uppercase bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-[#115e38]"
              />
            </div>

            <div>
              <label htmlFor="p-set-pur-pre" className="block text-[11px] font-semibold text-slate-700 mb-1">
                Purchase Prefix (Next: #{state.settings.nextPurchaseSeq})
              </label>
              <input
                id="p-set-pur-pre"
                type="text"
                value={settingsForm.purchasePrefix}
                onChange={(e) => setSettingsForm({ ...settingsForm, purchasePrefix: e.target.value })}
                className="w-full px-3 py-2 text-xs font-mono uppercase bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-[#115e38]"
              />
            </div>
          </div>

          {canMutate && (
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-white bg-[#115e38] hover:bg-[#0d4a2c] shadow-xs cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>Save Private Settings</span>
            </button>
          )}
        </form>
      )}

      {/* Explicit Confirmation Modal before deleting any Private Master record */}
      {pendingDelete && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-sm p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                <AlertCircle className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-slate-900">Confirm Delete</h4>
                <p className="text-xs text-slate-600 mt-1">
                  Are you sure you want to permanently delete{' '}
                  <span className="font-semibold text-slate-900">{pendingDelete.label}</span>? This
                  action cannot be undone.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setPendingDelete(null)}
                className="px-3.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = pendingDelete;
                  setPendingDelete(null);
                  if (target.kind === 'item') onDeleteItem(target.id);
                  else if (target.kind === 'customer') onDeleteCustomer(target.id);
                  else onDeleteSupplier(target.id);
                }}
                className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
              >
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
