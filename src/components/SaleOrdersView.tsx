import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Plus,
  Search,
  X,
  Trash2,
  Check,
  Calendar,
  ChevronsUpDown,
  ArrowDownToLine,
  Eye,
  Pencil,
  Warehouse,
  Truck,
  Link2,
  MapPin,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Package,
  Download,
  Printer,
} from 'lucide-react';
import {
  SaleOrder,
  SaleOrderLineItem,
  SaleOrderFilterTab,
  SaleOrderStatus,
  WarehouseStockMap,
} from '../types/saleOrders';
import {
  calculateSOLineAmount,
  calculateSOTotals,
  calculateSOCounts,
  filterSaleOrders,
  generateNextSONumber,
  getAvailableStockForSku,
  CreateDirectSOInput,
} from '../utils/saleOrders';
import { formatINR } from '../utils/purchaseOrders';
import { ItemRecord } from '../types/itemManagement';
import { PartyRecord } from '../types/partyManagement';
import { downloadSaleOrderPdf } from '../utils/erpPdfGenerator';
import { formatAttributionTimestamp } from '../utils/auditTrail';
import { CompanyDetailProfile } from '../types/companyDetails';
import { ERP_SHORTCUT_EVENT, ErpShortcutEventDetail } from '../utils/keyboardShortcuts';
import { ERPUser } from '../types/erp';
import { hasPermission } from '../utils/permissions';
import { canAccessModule } from '../utils/userManagement';

interface SaleOrdersViewProps {
  orders: SaleOrder[];
  itemsList: ItemRecord[];
  partyList: PartyRecord[];
  activeCompany?: CompanyDetailProfile;
  warehouseStock: WarehouseStockMap;
  currentUser?: ERPUser;
  canDeleteSO?: boolean;
  onNavigateToReceiving?: () => void;
  onCreateDirectSO: (input: CreateDirectSOInput) => void;
  onUpdateSO: (
    orderId: string,
    updates: Partial<
      Pick<
        SaleOrder,
        | 'soNumber'
        | 'orderDate'
        | 'customerId'
        | 'customerName'
        | 'deliveryAddress'
        | 'status'
        | 'items'
        | 'remarks'
      >
    >
  ) => void;
  onDeleteSO: (orderId: string) => void;
}

const UOM_OPTIONS = ['ROLL', 'SHEET', 'PIECE', 'KG', 'BOX', 'MTR'];
const GST_OPTIONS = [0, 5, 12, 18, 28];

function getTodayFormatted(): string {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yyyy = now.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

export const SaleOrdersView: React.FC<SaleOrdersViewProps> = ({
  orders,
  itemsList,
  partyList,
  activeCompany,
  warehouseStock,
  currentUser,
  canDeleteSO = false,
  onNavigateToReceiving,
  onCreateDirectSO,
  onUpdateSO,
  onDeleteSO,
}) => {
  const canAddSo = currentUser ? hasPermission(currentUser, 'sale_orders.orders.add') : true;
  const canEditSo = currentUser ? hasPermission(currentUser, 'sale_orders.orders.edit') : true;
  const canDeleteSoEffective = currentUser
    ? hasPermission(currentUser, 'sale_orders.orders.delete')
    : Boolean(canDeleteSO);
  const canDownloadSo = currentUser
    ? hasPermission(currentUser, 'sale_orders.orders.download')
    : true;
  const canPrintSo = currentUser ? hasPermission(currentUser, 'sale_orders.orders.print') : true;
  const canViewReceiving = currentUser
    ? canAccessModule(currentUser, 'purchase-receiving')
    : true;

  const [viewMode, setViewMode] = useState<'directory' | 'form'>('directory');
  const [activeTab, setActiveTab] = useState<SaleOrderFilterTab>('All Sale Orders');
  const [directorySearch, setDirectorySearch] = useState('');

  // Modal states
  const [viewingSo, setViewingSo] = useState<SaleOrder | null>(null);
  const [deletingSo, setDeletingSo] = useState<SaleOrder | null>(null);

  // Create / Edit Form states
  const [editingSo, setEditingSo] = useState<SaleOrder | null>(null);
  const [soNumber, setSoNumber] = useState('SO-102');
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [selectedCustomerName, setSelectedCustomerName] = useState('');
  const [orderDate, setOrderDate] = useState(getTodayFormatted());
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [orderStatus, setOrderStatus] = useState<SaleOrderStatus>('Pending Dispatch');
  const [remarks, setRemarks] = useState('');
  const [lineItems, setLineItems] = useState<SaleOrderLineItem[]>([]);
  const [formError, setFormError] = useState<string | null>(null);

  // SKU search state in Form
  const [itemSearchQuery, setItemSearchQuery] = useState('');
  const [showItemSuggestions, setShowItemSuggestions] = useState(false);
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);
  const formRef = useRef<HTMLFormElement | null>(null);
  const orderDateInputRef = useRef<HTMLInputElement | null>(null);

  const counts = useMemo(() => calculateSOCounts(orders), [orders]);

  const filteredOrders = useMemo(
    () => filterSaleOrders(orders, activeTab, directorySearch),
    [orders, activeTab, directorySearch]
  );

  const formTotals = useMemo(() => calculateSOTotals(lineItems), [lineItems]);

  // Sort parties so Customer / Both appear first
  const sortedParties = useMemo(() => {
    return [...partyList].sort((a, b) => {
      const aScore = a.partyType === 'Customer' ? 0 : a.partyType === 'Both' ? 1 : 2;
      const bScore = b.partyType === 'Customer' ? 0 : b.partyType === 'Both' ? 1 : 2;
      if (aScore !== bScore) return aScore - bScore;
      return a.name.localeCompare(b.name);
    });
  }, [partyList]);

  const filteredItemCatalog = useMemo(() => {
    const q = itemSearchQuery.trim().toLowerCase();
    const activeItems = itemsList.filter((i) => i.status === 'Active');
    if (!q) return activeItems.slice(0, 10);
    return activeItems.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.code.toLowerCase().includes(q) ||
        item.size.toLowerCase().includes(q) ||
        item.uom.toLowerCase().includes(q)
    );
  }, [itemsList, itemSearchQuery]);

  // Effective available stock for a SKU while editing (adds back previously reserved qty for this Direct SO)
  const getEffectiveAvailableStock = (itemCode: string): number => {
    const base = getAvailableStockForSku(warehouseStock, itemCode);
    if (!editingSo || !editingSo.affectsWarehouseStock) return base;
    const prevReserved = editingSo.items
      .filter((i) => i.itemCode === itemCode)
      .reduce((sum, i) => sum + i.qty, 0);
    return Number((base + prevReserved).toFixed(2));
  };

  const handleOpenCreateForm = () => {
    setEditingSo(null);
    setSoNumber(generateNextSONumber(orders));
    setSelectedCustomerId('');
    setSelectedCustomerName('');
    setOrderDate(getTodayFormatted());
    setDeliveryAddress('');
    setOrderStatus('Pending Dispatch');
    setRemarks('');
    setLineItems([]);
    setItemSearchQuery('');
    setShowItemSuggestions(false);
    setFormError(null);
    setViewMode('form');
  };

  const handleOpenEditForm = (so: SaleOrder) => {
    setEditingSo(so);
    setSoNumber(so.soNumber);
    const matchedParty = partyList.find(
      (p) => p.id === so.customerId || p.name === so.customerName
    );
    setSelectedCustomerId(matchedParty?.id || so.customerId || '');
    setSelectedCustomerName(so.customerName);
    setOrderDate(so.orderDate);
    setDeliveryAddress(so.deliveryAddress || '');
    setOrderStatus(so.status);
    setRemarks(so.remarks || '');
    setLineItems(so.items.map((item) => ({ ...item })));
    setItemSearchQuery('');
    setShowItemSuggestions(false);
    setFormError(null);
    setViewingSo(null);
    setViewMode('form');
  };

  const handleCustomerChange = (customerName: string) => {
    setSelectedCustomerName(customerName);
    const party = partyList.find((p) => p.name === customerName);
    if (party) {
      setSelectedCustomerId(party.id);
      if (party.address && party.address.trim()) {
        setDeliveryAddress(party.address.trim());
      }
    } else {
      setSelectedCustomerId('');
    }
    if (formError) setFormError(null);
  };

  const handleAddItemFromCatalog = (catalogItem: ItemRecord) => {
    const safeUom =
      catalogItem.uom && catalogItem.uom !== '—' && UOM_OPTIONS.includes(catalogItem.uom)
        ? catalogItem.uom
        : catalogItem.uom && catalogItem.uom !== '—'
        ? catalogItem.uom
        : 'ROLL';
    const defaultRate = 25;
    const defaultGst = 18;
    const newItem: SaleOrderLineItem = {
      id: `so-item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      itemId: catalogItem.id,
      itemCode: catalogItem.code,
      itemName: catalogItem.name,
      itemSize: catalogItem.size && catalogItem.size !== '—' ? catalogItem.size : 'Standard',
      uom: safeUom,
      qty: 1,
      rate: defaultRate,
      gstPercent: defaultGst,
      amount: calculateSOLineAmount(defaultRate, 1, defaultGst),
    };
    setLineItems((prev) => [...prev, newItem]);
    setItemSearchQuery('');
    setShowItemSuggestions(false);
    if (formError) setFormError(null);
  };

  const handleUpdateLineItem = (
    id: string,
    patch: Partial<Pick<SaleOrderLineItem, 'uom' | 'qty' | 'rate' | 'gstPercent'>>
  ) => {
    setLineItems((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const nextQty =
          patch.qty !== undefined
            ? Math.max(1, Number.isFinite(patch.qty) ? patch.qty : 1)
            : item.qty;
        const nextRate =
          patch.rate !== undefined
            ? Math.max(0, Number.isFinite(patch.rate) ? patch.rate : 0)
            : item.rate;
        const nextGst =
          patch.gstPercent !== undefined
            ? Math.max(0, Number.isFinite(patch.gstPercent) ? patch.gstPercent : 0)
            : item.gstPercent;
        const nextUom = patch.uom !== undefined ? patch.uom : item.uom;
        return {
          ...item,
          uom: nextUom,
          qty: nextQty,
          rate: nextRate,
          gstPercent: nextGst,
          amount: calculateSOLineAmount(nextRate, nextQty, nextGst),
        };
      })
    );
  };

  const handleRemoveLineItem = (id: string) => {
    setLineItems((prev) => prev.filter((item) => item.id !== id));
  };

  const isDirectForm = !editingSo || editingSo.orderType === 'Direct';

  const stockWarnings = useMemo(() => {
    if (!isDirectForm) return new Map<string, { requested: number; available: number }>();
    const requestedByCode = new Map<string, number>();
    for (const item of lineItems) {
      requestedByCode.set(item.itemCode, (requestedByCode.get(item.itemCode) || 0) + item.qty);
    }
    const warnings = new Map<string, { requested: number; available: number }>();
    requestedByCode.forEach((requested, code) => {
      const available = getEffectiveAvailableStock(code);
      if (requested > available) {
        warnings.set(code, { requested, available });
      }
    });
    return warnings;
  }, [isDirectForm, lineItems, warehouseStock, editingSo]);

  const handleSubmitForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomerName.trim()) {
      setFormError('Please select a Customer / Party from Master Creation before saving.');
      return;
    }
    if (!deliveryAddress.trim()) {
      setFormError('Please enter a Delivery Address for this Sale Order.');
      return;
    }
    if (lineItems.length === 0) {
      setFormError('Please add at least one product / SKU line item to the Sale Order.');
      return;
    }

    if (editingSo) {
      onUpdateSO(editingSo.id, {
        soNumber: soNumber.trim() || editingSo.soNumber,
        orderDate: orderDate.trim() || editingSo.orderDate,
        customerId: selectedCustomerId || editingSo.customerId,
        customerName: selectedCustomerName.trim(),
        deliveryAddress: deliveryAddress.trim(),
        status: orderStatus,
        items: lineItems,
        remarks: remarks.trim(),
      });
    } else {
      onCreateDirectSO({
        soNumber: soNumber.trim() || generateNextSONumber(orders),
        orderDate: orderDate.trim() || getTodayFormatted(),
        customerId: selectedCustomerId || undefined,
        customerName: selectedCustomerName.trim(),
        deliveryAddress: deliveryAddress.trim(),
        items: lineItems,
        status: orderStatus,
        remarks: remarks.trim(),
      });
    }

    setEditingSo(null);
    setFormError(null);
    setViewMode('directory');
  };

  const handleToggleOrderStatus = (so: SaleOrder) => {
    const nextStatus: SaleOrderStatus =
      so.status === 'Completed' ? 'Pending Dispatch' : 'Completed';
    onUpdateSO(so.id, { status: nextStatus });
    if (viewingSo && viewingSo.id === so.id) {
      setViewingSo({ ...so, status: nextStatus, lastUpdated: 'Today' });
    }
  };

  const handleConfirmDelete = () => {
    if (!deletingSo) return;
    const idToDelete = deletingSo.id;
    onDeleteSO(idToDelete);
    setDeletingSo(null);
    if (viewingSo && viewingSo.id === idToDelete) {
      setViewingSo(null);
    }
  };

  const tabs: Array<{ id: SaleOrderFilterTab; label: string; count: number }> = [
    { id: 'All Sale Orders', label: 'All Sale Orders', count: counts.allOrders },
    { id: 'Direct Orders', label: 'Direct Orders', count: counts.directOrders },
    {
      id: 'Party-to-Party Linked',
      label: 'Party-to-Party Linked',
      count: counts.partyToPartyLinked,
    },
    { id: 'Pending Dispatch', label: 'Pending Dispatch', count: counts.pendingDispatch },
    { id: 'Completed', label: 'Completed', count: counts.completed },
  ];

  const isSoFormDirty =
    viewMode === 'form' &&
    (lineItems.length > 0 || Boolean(selectedCustomerName) || Boolean(remarks.trim()));

  const requestExitSoForm = () => {
    if (isSoFormDirty) {
      setShowDiscardConfirm(true);
      return;
    }
    setShowDiscardConfirm(false);
    setViewMode('directory');
    setEditingSo(null);
    setFormError(null);
  };

  useEffect(() => {
    const onShortcut = (evt: Event) => {
      const custom = evt as CustomEvent<ErpShortcutEventDetail>;
      const action = custom.detail?.action;
      if (!action) return;

      switch (action) {
        case 'sale-orders':
          if (canAddSo && viewMode === 'directory' && !viewingSo && !deletingSo) {
            custom.preventDefault();
            handleOpenCreateForm();
          }
          break;
        case 'focus-date':
          if (viewMode === 'form' && orderDateInputRef.current) {
            custom.preventDefault();
            orderDateInputRef.current.focus();
            orderDateInputRef.current.select?.();
          }
          break;
        case 'save':
        case 'ctrl-enter':
          if (viewMode === 'form' && !showDiscardConfirm && formRef.current) {
            custom.preventDefault();
            formRef.current.requestSubmit();
          }
          break;
        case 'escape':
          if (showDiscardConfirm) {
            custom.preventDefault();
            setShowDiscardConfirm(false);
          } else if (deletingSo) {
            custom.preventDefault();
            setDeletingSo(null);
          } else if (viewingSo) {
            custom.preventDefault();
            setViewingSo(null);
          } else if (showItemSuggestions) {
            custom.preventDefault();
            setShowItemSuggestions(false);
          } else if (viewMode === 'form') {
            custom.preventDefault();
            requestExitSoForm();
          }
          break;
        default:
          break;
      }
    };

    window.addEventListener(ERP_SHORTCUT_EVENT, onShortcut);
    return () => window.removeEventListener(ERP_SHORTCUT_EVENT, onShortcut);
  });

  // SCREEN 2: CREATE / EDIT SALE ORDER FORM
  if (viewMode === 'form') {
    return (
      <form
        ref={formRef}
        data-kb-form="true"
        onSubmit={handleSubmitForm}
        className="space-y-5 pb-8"
        noValidate
      >
        {/* Breadcrumb Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-slate-500 text-sm">
            <button
              type="button"
              onClick={requestExitSoForm}
              className="inline-flex items-center gap-1.5 text-slate-600 hover:text-slate-900 font-medium cursor-pointer transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Sale Orders</span>
            </button>
            <span className="text-slate-300">/</span>
            <h1 className="text-2xl sm:text-[28px] font-bold text-slate-900 tracking-tight leading-tight">
              {editingSo ? `Edit Sale Order (${editingSo.soNumber})` : 'Create Direct Sale Order'}
            </h1>
          </div>

          {/* Workflow Type Indicator */}
          {isDirectForm ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold bg-emerald-50 text-[#115e38] border border-emerald-200">
              <Warehouse className="w-3.5 h-3.5" />
              <span>Direct Sale Order · Tracks Warehouse Stock</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200">
              <Truck className="w-3.5 h-3.5" />
              <span>
                Direct Shipment / Auto-Linked
                {editingSo?.linkedGrnNumber ? ` · ${editingSo.linkedGrnNumber}` : ''}
              </span>
            </span>
          )}
        </div>

        <hr className="border-[#e2e8f0]" />

        {/* Validation Error Alert */}
        {formError && (
          <div
            role="alert"
            className="flex items-center gap-2.5 px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium"
          >
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{formError}</span>
          </div>
        )}

        {/* 1. Order Details Card */}
        <div className="bg-white border border-[#e2e8f0] rounded-2xl p-6 shadow-xs space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {/* SO Number */}
            <div>
              <label
                htmlFor="so-number-input"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                SO Number
              </label>
              <input
                id="so-number-input"
                type="text"
                value={soNumber}
                onChange={(e) => setSoNumber(e.target.value)}
                className="w-full px-3.5 py-2.5 text-xs bg-white border border-[#e2e8f0] rounded-xl font-mono font-semibold text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#115e38]"
              />
            </div>

            {/* Customer / Party */}
            <div>
              <label
                htmlFor="so-customer-select"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Customer / Party <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <select
                  id="so-customer-select"
                  value={selectedCustomerName}
                  onChange={(e) => handleCustomerChange(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-xs bg-white border border-[#e2e8f0] rounded-xl text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#115e38] appearance-none pr-9 cursor-pointer"
                >
                  <option value="">Select customer / party...</option>
                  {sortedParties.map((p) => (
                    <option key={p.id} value={p.name}>
                      {p.name} ({p.code} · {p.partyType})
                    </option>
                  ))}
                  {selectedCustomerName &&
                    !sortedParties.some((p) => p.name === selectedCustomerName) && (
                      <option value={selectedCustomerName}>{selectedCustomerName}</option>
                    )}
                </select>
                <ChevronsUpDown className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>

            {/* Order Date */}
            <div>
              <label
                htmlFor="so-order-date-input"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Order Date
              </label>
              <div className="relative">
                <input
                  ref={orderDateInputRef}
                  id="so-order-date-input"
                  type="text"
                  data-kb-date="true"
                  title="Order Date (F2)"
                  value={orderDate}
                  onChange={(e) => setOrderDate(e.target.value)}
                  placeholder="DD/MM/YYYY"
                  className="w-full pl-3.5 pr-10 py-2.5 text-xs bg-white border border-[#e2e8f0] rounded-xl text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#115e38]"
                />
                <Calendar className="w-4 h-4 text-slate-500 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {/* Delivery Address */}
            <div className="md:col-span-2">
              <label
                htmlFor="so-delivery-address-input"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Delivery Address <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <MapPin className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="so-delivery-address-input"
                  type="text"
                  value={deliveryAddress}
                  onChange={(e) => {
                    setDeliveryAddress(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  placeholder="Auto-filled from Master Party or enter delivery address..."
                  className="w-full pl-10 pr-3.5 py-2.5 text-xs bg-white border border-[#e2e8f0] rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[#115e38]"
                />
              </div>
            </div>

            {/* Dispatch Status */}
            <div>
              <label
                htmlFor="so-status-select"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Order Status
              </label>
              <div className="relative">
                <select
                  id="so-status-select"
                  value={orderStatus}
                  onChange={(e) => setOrderStatus(e.target.value as SaleOrderStatus)}
                  className="w-full px-3.5 py-2.5 text-xs bg-white border border-[#e2e8f0] rounded-xl text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#115e38] appearance-none pr-9 cursor-pointer"
                >
                  <option value="Pending Dispatch">Pending Dispatch</option>
                  <option value="Completed">Completed</option>
                </select>
                <ChevronsUpDown className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>
          </div>

          {/* Remarks */}
          <div>
            <label
              htmlFor="so-remarks-input"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Remarks / Dispatch Notes (Optional)
            </label>
            <input
              id="so-remarks-input"
              type="text"
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="e.g. Dispatch via tempo before 5 PM"
              className="w-full px-3.5 py-2.5 text-xs bg-white border border-[#e2e8f0] rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[#115e38]"
            />
          </div>
        </div>

        {/* 2. Product / SKU Search Input */}
        <div className="relative">
          <div className="relative bg-white border border-[#e2e8f0] rounded-xl shadow-2xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              aria-label="Search product or SKU to add"
              value={itemSearchQuery}
              onFocus={() => setShowItemSuggestions(true)}
              onChange={(e) => {
                setItemSearchQuery(e.target.value);
                setShowItemSuggestions(true);
              }}
              placeholder="Search product / SKU by name, code, or size to add line item..."
              className="w-full pl-10 pr-9 py-2.5 text-xs bg-transparent text-slate-900 placeholder:text-slate-400 focus:outline-none"
            />
            {itemSearchQuery && (
              <button
                type="button"
                aria-label="Clear SKU search"
                onClick={() => {
                  setItemSearchQuery('');
                  setShowItemSuggestions(false);
                }}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {showItemSuggestions && (
            <>
              <div
                className="fixed inset-0 z-10"
                onClick={() => setShowItemSuggestions(false)}
              />
              <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-xl shadow-lg z-20 max-h-64 overflow-y-auto divide-y divide-slate-100">
                {filteredItemCatalog.length > 0 ? (
                  filteredItemCatalog.map((item) => {
                    const avail = getEffectiveAvailableStock(item.code);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleAddItemFromCatalog(item)}
                        className="w-full text-left p-3 hover:bg-emerald-50/50 cursor-pointer flex items-center justify-between gap-3 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900 truncate">
                            {item.name}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                            {item.code} · {item.size} · UoM: {item.uom}
                          </div>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          {isDirectForm && (
                            <span
                              className={`text-[11px] font-mono font-semibold px-2 py-0.5 rounded border ${
                                avail > 10
                                  ? 'bg-emerald-50 text-[#115e38] border-emerald-200'
                                  : avail > 0
                                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                                  : 'bg-rose-50 text-rose-700 border-rose-200'
                              }`}
                            >
                              Stock: {avail}
                            </span>
                          )}
                          <span className="text-xs text-[#115e38] font-semibold inline-flex items-center gap-1">
                            <Plus className="w-3.5 h-3.5" /> Add
                          </span>
                        </div>
                      </button>
                    );
                  })
                ) : (
                  <div className="py-6 text-center text-xs text-slate-400">
                    No matching products found in Master Items.
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Warehouse stock warning banner if any Direct line exceeds stock */}
        {isDirectForm && stockWarnings.size > 0 && (
          <div className="flex items-start gap-2.5 px-4 py-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold">Low Warehouse Stock Notice: </span>
              {Array.from(stockWarnings.entries())
                .map(
                  ([code, info]) =>
                    `${code} requested ${info.requested} (available ${info.available})`
                )
                .join(' · ')}
              . Warehouse stock will be tracked down to 0 upon confirmation.
            </div>
          </div>
        )}

        {/* 3. Line Items Table */}
        <div className="bg-white border border-[#e2e8f0] rounded-xl shadow-xs overflow-hidden">
          <div className="overflow-x-auto w-full">
            <table className="w-full min-w-[760px] text-xs text-left">
              <thead>
                <tr className="border-b border-[#e2e8f0] bg-slate-50/70 text-slate-500 font-semibold text-[11px]">
                  <th className="py-2.5 px-4 sm:px-5 whitespace-nowrap">Product / SKU</th>
                  <th className="py-2.5 px-4 w-28 whitespace-nowrap">Unit</th>
                  <th className="py-2.5 px-4 w-28 text-center whitespace-nowrap">Quantity</th>
                  <th className="py-2.5 px-4 w-32 whitespace-nowrap">Rate (₹)</th>
                  <th className="py-2.5 px-4 w-24 whitespace-nowrap">GST %</th>
                  <th className="py-2.5 px-4 sm:px-5 w-32 text-right whitespace-nowrap">Amount</th>
                  <th className="py-2.5 px-4 w-16 text-center whitespace-nowrap">Remove</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {lineItems.map((item) => {
                  const availStock = getEffectiveAvailableStock(item.itemCode);
                  const isOverStock = isDirectForm && item.qty > availStock;
                  return (
                    <tr key={item.id} className="hover:bg-slate-50/50 transition-colors">
                      {/* Product / SKU */}
                      <td className="py-3 px-5">
                        <div className="font-bold text-slate-900">{item.itemName}</div>
                        <div className="flex flex-wrap items-center gap-2 mt-0.5">
                          <span className="text-[11px] text-slate-400 font-mono">
                            {item.itemCode} · {item.itemSize}
                          </span>
                          {isDirectForm && (
                            <span
                              className={`text-[10px] font-mono font-semibold px-1.5 py-0.2 rounded border ${
                                isOverStock
                                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                                  : 'bg-emerald-50 text-[#115e38] border-emerald-200'
                              }`}
                            >
                              Available: {availStock} {item.uom}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Unit */}
                      <td className="py-3 px-4 whitespace-nowrap">
                        <select
                          aria-label={`Unit for ${item.itemName}`}
                          value={item.uom}
                          onChange={(e) => handleUpdateLineItem(item.id, { uom: e.target.value })}
                          className="px-2.5 py-1 bg-white border border-[#e2e8f0] rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-[#115e38] cursor-pointer"
                        >
                          {UOM_OPTIONS.map((uom) => (
                            <option key={uom} value={uom}>
                              {uom}
                            </option>
                          ))}
                          {!UOM_OPTIONS.includes(item.uom) && (
                            <option value={item.uom}>{item.uom}</option>
                          )}
                        </select>
                      </td>

                      {/* Quantity */}
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        <div
                          className={`inline-flex items-center justify-center rounded-lg px-2 py-1 bg-white border ${
                            isOverStock
                              ? 'border-amber-500 ring-1 ring-amber-300'
                              : 'border-[#115e38] ring-1 ring-[#115e38]/25'
                          }`}
                        >
                          <input
                            type="number"
                            min={1}
                            aria-label={`Quantity for ${item.itemName}`}
                            value={item.qty}
                            onChange={(e) =>
                              handleUpdateLineItem(item.id, { qty: parseInt(e.target.value, 10) })
                            }
                            className="w-12 text-center text-xs font-bold text-slate-900 focus:outline-none"
                          />
                          <div className="flex flex-col ml-1">
                            <button
                              type="button"
                              aria-label={`Increase quantity for ${item.itemName}`}
                              onClick={() => handleUpdateLineItem(item.id, { qty: item.qty + 1 })}
                              className="text-[9px] text-slate-500 hover:text-slate-800 leading-none cursor-pointer"
                            >
                              ▲
                            </button>
                            <button
                              type="button"
                              aria-label={`Decrease quantity for ${item.itemName}`}
                              onClick={() =>
                                handleUpdateLineItem(item.id, { qty: Math.max(1, item.qty - 1) })
                              }
                              className="text-[9px] text-slate-500 hover:text-slate-800 leading-none cursor-pointer"
                            >
                              ▼
                            </button>
                          </div>
                        </div>
                      </td>

                      {/* Rate */}
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="inline-flex items-center border border-[#e2e8f0] rounded-lg px-2.5 py-1 bg-white focus-within:ring-1 focus-within:ring-[#115e38] focus-within:border-[#115e38]">
                          <span className="text-slate-500 text-xs mr-1">₹</span>
                          <input
                            type="number"
                            step="0.01"
                            min={0}
                            aria-label={`Rate for ${item.itemName}`}
                            value={item.rate}
                            onChange={(e) =>
                              handleUpdateLineItem(item.id, { rate: parseFloat(e.target.value) })
                            }
                            className="w-16 text-xs font-mono text-slate-800 focus:outline-none"
                          />
                        </div>
                      </td>

                      {/* GST % */}
                      <td className="py-3 px-4 whitespace-nowrap">
                        <select
                          aria-label={`GST percent for ${item.itemName}`}
                          value={item.gstPercent}
                          onChange={(e) =>
                            handleUpdateLineItem(item.id, {
                              gstPercent: parseInt(e.target.value, 10),
                            })
                          }
                          className="px-2.5 py-1 bg-white border border-[#e2e8f0] rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-[#115e38] cursor-pointer"
                        >
                          {GST_OPTIONS.map((g) => (
                            <option key={g} value={g}>
                              {g}%
                            </option>
                          ))}
                        </select>
                      </td>

                      {/* Amount */}
                      <td className="py-3 px-5 text-right whitespace-nowrap font-mono font-bold text-slate-900">
                        {formatINR(item.amount)}
                      </td>

                      {/* Remove */}
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleRemoveLineItem(item.id)}
                          aria-label={`Remove ${item.itemName}`}
                          className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {lineItems.length === 0 && (
            <div className="py-10 px-6 text-center text-xs text-slate-400">
              <Package className="w-6 h-6 mx-auto mb-2 text-slate-300" />
              No line items added yet. Use the Product / SKU search bar above to add items.
            </div>
          )}
        </div>

        {/* 4. Subtotal, Tax & Grand Total Summary Card */}
        <div className="flex justify-end">
          <div className="bg-white border border-[#e2e8f0] rounded-xl p-4 shadow-xs w-full sm:w-80 space-y-2.5">
            <div className="flex items-center justify-between text-xs text-slate-600">
              <span>Subtotal</span>
              <span className="font-mono font-semibold text-slate-900">
                {formatINR(formTotals.subtotal)}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs text-slate-600">
              <span>Total GST / Tax</span>
              <span className="font-mono font-semibold text-slate-900">
                {formatINR(formTotals.totalGst)}
              </span>
            </div>
            <div className="flex items-center justify-between p-2.5 bg-[#ecfdf5] border border-emerald-200/80 rounded-lg text-xs font-bold text-slate-900">
              <span>Grand Total</span>
              <span className="font-mono text-[#115e38]">
                {formatINR(formTotals.grandTotal)}
              </span>
            </div>
          </div>
        </div>

        {/* 5. Bottom Form Action Buttons */}
        <div className="flex flex-wrap items-center justify-end gap-2.5 sm:gap-3 pt-1">
          <button
            type="button"
            onClick={requestExitSoForm}
            className="inline-flex items-center gap-1.5 px-4 sm:px-5 py-2 border border-slate-300 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer shadow-2xs"
          >
            <span>Cancel</span>
            <kbd className="erp-kbd hidden sm:inline-flex">Esc</kbd>
          </button>
          <button
            type="submit"
            data-kb-final="true"
            title="Save Sale Order (Ctrl+S)"
            className="px-4 sm:px-5 py-2 bg-[#115e38] hover:bg-[#0d4a2c] text-white rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
          >
            <Check className="w-4 h-4" />
            <span>{editingSo ? 'Save Changes' : 'Create Sale Order'}</span>
            <kbd className="erp-kbd erp-kbd-dark hidden sm:inline-flex">Ctrl+S</kbd>
          </button>
        </div>

        {/* Non-blocking Dirty SO Discard Confirm Modal */}
        {showDiscardConfirm && (
          <div
            className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            data-testid="so-discard-confirm-modal"
          >
            <div className="bg-white border border-slate-200 rounded-2xl shadow-xl w-full max-w-sm p-5 space-y-4">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-700 shrink-0">
                  <AlertTriangle className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Discard unsaved Sale Order?</h3>
                  <p className="text-xs text-slate-500 mt-1">
                    You have unsaved customer or line-item entries. Leave without saving?
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowDiscardConfirm(false)}
                  className="px-3.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Keep Editing
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowDiscardConfirm(false);
                    setViewMode('directory');
                    setEditingSo(null);
                    setFormError(null);
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
                >
                  Discard Changes
                </button>
              </div>
            </div>
          </div>
        )}
      </form>
    );
  }

  // SCREEN 1: SALE ORDERS DIRECTORY
  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <h1 className="text-2xl sm:text-[28px] font-bold text-slate-900 tracking-tight leading-tight">
          Sale Orders (SO)
        </h1>

        <div className="flex flex-wrap items-center gap-2.5">
          {onNavigateToReceiving && canViewReceiving && (
            <button
              type="button"
              onClick={onNavigateToReceiving}
              className="inline-flex items-center gap-1.5 bg-white border border-slate-300 text-slate-800 hover:bg-slate-50 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all shadow-2xs shrink-0 cursor-pointer"
            >
              <ArrowDownToLine className="w-4 h-4 text-slate-600" />
              <span>View Purchase Receiving</span>
            </button>
          )}

          {canAddSo && (
            <button
              type="button"
              onClick={handleOpenCreateForm}
              title="Create Sale Order (F8)"
              className="inline-flex items-center gap-1.5 bg-[#115e38] hover:bg-[#0d4a2c] text-white px-4 py-2 rounded-lg text-xs font-semibold transition-all shadow-xs shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Create Sale Order</span>
              <kbd className="erp-kbd erp-kbd-dark hidden sm:inline-flex">F8</kbd>
            </button>
          )}
        </div>
      </div>

      <hr className="border-[#e2e8f0]" />

      {/* Single-Line Horizontal Scrollable Card-Tab Bar + Search Input */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 sm:gap-4">
        <div
          role="tablist"
          aria-label="Sale Orders filter tabs"
          className="flex items-center gap-2 flex-nowrap overflow-x-auto scroll-smooth pb-1 lg:pb-0 min-w-0"
        >
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs transition-all cursor-pointer shrink-0 whitespace-nowrap ${
                  isActive
                    ? 'bg-[#115e38] text-white border border-[#115e38] font-semibold shadow-xs'
                    : 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-50 font-medium shadow-2xs'
                }`}
              >
                {tab.label} ({tab.count})
              </button>
            );
          })}
        </div>

        {/* Inline Search Input */}
        <div className="relative w-full lg:w-80 shrink-0">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            aria-label="Search sale orders"
            value={directorySearch}
            onChange={(e) => setDirectorySearch(e.target.value)}
            placeholder="Search by SO no, customer, GRN/PO ref, or item..."
            className="w-full pl-9 pr-8 py-1.5 text-xs bg-white border border-[#e2e8f0] rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[#115e38] focus:border-[#115e38] transition-all"
          />
          {directorySearch && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => setDirectorySearch('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Sale Orders Table */}
      <section className="bg-white border border-[#e2e8f0] rounded-xl shadow-xs overflow-hidden">
        {filteredOrders.length > 0 ? (
          <div className="overflow-x-auto w-full">
            <table className="w-full min-w-[860px] text-xs text-left">
              <thead>
                <tr className="border-b border-[#e2e8f0] bg-slate-50/70 text-slate-500 font-semibold text-[11px]">
                  <th className="py-2.5 px-4 sm:px-5 w-28 whitespace-nowrap">SO Number</th>
                  <th className="py-2.5 px-4 w-28 whitespace-nowrap">Date</th>
                  <th className="py-2.5 px-4 sm:px-5 whitespace-nowrap">Customer / Party</th>
                  <th className="py-2.5 px-4 w-60 whitespace-nowrap">Order Type</th>
                  <th className="py-2.5 px-4 w-32 text-right whitespace-nowrap">Total Amount</th>
                  <th className="py-2.5 px-4 w-36 whitespace-nowrap">Status</th>
                  <th className="py-2.5 px-4 sm:px-5 w-48 text-center whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredOrders.map((so) => {
                  const isPartyToParty = so.orderType === 'Party-to-Party';
                  const isCompleted = so.status === 'Completed';
                  return (
                    <tr key={so.id} className="hover:bg-slate-50/70 transition-colors">
                      {/* SO Number */}
                      <td className="py-3 px-5 whitespace-nowrap">
                        <div className="font-mono font-bold text-slate-900">{so.soNumber}</div>
                        <div className="text-[10px] text-slate-400">
                          By {so.createdBy || 'System'}
                        </div>
                      </td>

                      {/* Date */}
                      <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                        <div>{so.orderDate}</div>
                        {so.createdAt && (
                          <div className="text-[10px] text-slate-400 font-mono">
                            {formatAttributionTimestamp(so.createdAt)}
                          </div>
                        )}
                      </td>

                      {/* Customer / Party */}
                      <td className="py-3 px-5">
                        <div className="font-semibold text-slate-900">{so.customerName}</div>
                        {so.deliveryAddress && (
                          <div className="text-[11px] text-slate-400 truncate max-w-xs mt-0.5">
                            {so.deliveryAddress}
                          </div>
                        )}
                      </td>

                      {/* Order Type */}
                      <td className="py-3 px-4">
                        {isPartyToParty ? (
                          <div className="space-y-1">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-200 whitespace-nowrap">
                              <Truck className="w-3 h-3 shrink-0" />
                              <span>Direct Shipment / Auto-Linked</span>
                            </span>
                            {(so.linkedGrnNumber ||
                              (so.linkedPoNumbers && so.linkedPoNumbers.length > 0)) && (
                              <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono text-slate-500">
                                <Link2 className="w-3 h-3 text-blue-500 shrink-0" />
                                {so.linkedGrnNumber && (
                                  <span className="bg-slate-100 border border-slate-200 px-1.5 py-0.2 rounded text-slate-700">
                                    GRN: {so.linkedGrnNumber}
                                  </span>
                                )}
                                {so.linkedPoNumbers &&
                                  so.linkedPoNumbers.length > 0 && (
                                    <span className="bg-slate-100 border border-slate-200 px-1.5 py-0.2 rounded text-slate-700">
                                      PO: {so.linkedPoNumbers.join(', ')}
                                    </span>
                                  )}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-50 text-[#115e38] border border-emerald-200 whitespace-nowrap">
                            <Warehouse className="w-3 h-3 shrink-0" />
                            <span>Direct · Warehouse Stock</span>
                          </span>
                        )}
                      </td>

                      {/* Total Amount */}
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="font-mono font-bold text-slate-900">
                          {formatINR(so.grandTotal)}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {so.items.length} {so.items.length === 1 ? 'item' : 'items'}
                        </div>
                      </td>

                      {/* Status */}
                      <td className="py-3 px-4 whitespace-nowrap">
                        {canEditSo ? (
                          <button
                            type="button"
                            onClick={() => handleToggleOrderStatus(so)}
                            title="Click to toggle status between Pending Dispatch and Completed"
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border cursor-pointer transition-colors ${
                              isCompleted
                                ? 'bg-emerald-50 text-[#115e38] border-emerald-200 hover:bg-emerald-100/70'
                                : 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100/70'
                            }`}
                          >
                            {isCompleted ? (
                              <CheckCircle2 className="w-3 h-3" />
                            ) : (
                              <Clock className="w-3 h-3" />
                            )}
                            <span>{so.status}</span>
                          </button>
                        ) : (
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                              isCompleted
                                ? 'bg-emerald-50 text-[#115e38] border-emerald-200'
                                : 'bg-amber-50 text-amber-800 border-amber-200'
                            }`}
                          >
                            {isCompleted ? (
                              <CheckCircle2 className="w-3 h-3" />
                            ) : (
                              <Clock className="w-3 h-3" />
                            )}
                            <span>{so.status}</span>
                          </span>
                        )}
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-5 text-center whitespace-nowrap">
                        <div className="inline-flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setViewingSo(so)}
                            aria-label={`View ${so.soNumber}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-[#115e38] text-[#115e38] hover:bg-emerald-50/70 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer shadow-2xs"
                          >
                            <Eye className="w-3 h-3" />
                            <span>View</span>
                          </button>

                          {canDownloadSo && (
                            <button
                              type="button"
                              onClick={() =>
                                downloadSaleOrderPdf(so, currentUser?.name || 'Admin', activeCompany)
                              }
                              aria-label={`Download ${so.soNumber} PDF`}
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer shadow-2xs"
                            >
                              <Download className="w-3 h-3" />
                              <span>PDF</span>
                            </button>
                          )}

                          {canEditSo && (
                            <button
                              type="button"
                              onClick={() => handleOpenEditForm(so)}
                              aria-label={`Edit ${so.soNumber}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer shadow-2xs"
                            >
                              <Pencil className="w-3 h-3" />
                              <span>Edit</span>
                            </button>
                          )}

                          {canDeleteSoEffective && (
                            <button
                              type="button"
                              onClick={() => setDeletingSo(so)}
                              aria-label={`Delete ${so.soNumber}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-rose-50/70 border border-rose-200 hover:bg-rose-100 text-rose-700 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer shadow-2xs"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Delete</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="py-16 px-6 text-center text-xs text-slate-500">
            No sale orders found for this view.
            {activeTab === 'Party-to-Party Linked' && (
              <div className="text-[11px] text-slate-400 mt-1">
                Create a Purchase Receiving (GRN) in &ldquo;Direct Shipment (Party-to-Party)&rdquo; mode to auto-generate linked sale orders here.
              </div>
            )}
          </div>
        )}

        {/* Table Footer */}
        <div className="px-5 py-3 border-t border-[#e2e8f0] bg-white flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <div>
            Showing <span className="font-semibold text-slate-800">{filteredOrders.length}</span> of{' '}
            <span className="font-semibold text-slate-800">{orders.length}</span> sale orders
          </div>
          <div className="font-mono text-slate-500">
            <span className="text-[#115e38] font-semibold">{counts.directOrders} direct</span> ·{' '}
            <span className="text-blue-700 font-semibold">
              {counts.partyToPartyLinked} party-to-party
            </span>{' '}
            · <span>{counts.pendingDispatch} pending dispatch</span>
          </div>
        </div>
      </section>

      {/* READ-ONLY VIEW SALE ORDER MODAL */}
      {viewingSo && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/55 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="view-so-modal-title"
        >
          <div className="bg-white border border-slate-200 rounded-2xl shadow-xl max-w-3xl w-full max-h-[88vh] flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 bg-white shrink-0">
              <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                <h2
                  id="view-so-modal-title"
                  className="text-base font-bold text-slate-900 font-mono"
                >
                  {viewingSo.soNumber}
                </h2>
                {viewingSo.orderType === 'Party-to-Party' ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                    <Truck className="w-3 h-3" />
                    Direct Shipment / Auto-Linked
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-50 text-[#115e38] border border-emerald-200">
                    <Warehouse className="w-3 h-3" />
                    Direct · Warehouse Stock
                  </span>
                )}
                <span
                  className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                    viewingSo.status === 'Completed'
                      ? 'bg-emerald-50 text-[#115e38] border-emerald-200'
                      : 'bg-amber-50 text-amber-800 border-amber-200'
                  }`}
                >
                  {viewingSo.status}
                </span>
              </div>

              <button
                type="button"
                onClick={() => setViewingSo(null)}
                aria-label="Close sale order view modal"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              {/* Linked GRN / PO Reference Banner for Party-to-Party Orders */}
              {viewingSo.orderType === 'Party-to-Party' && (
                <div className="p-3.5 rounded-xl bg-blue-50/70 border border-blue-200 text-xs text-blue-950 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-semibold">
                    <Link2 className="w-4 h-4 text-blue-600 shrink-0" />
                    <span>
                      Auto-linked from Purchase Receiving (Direct Shipment Party-to-Party) · Warehouse Stock Unchanged
                    </span>
                  </div>
                  <div className="flex items-center gap-2 font-mono text-[11px]">
                    {viewingSo.linkedGrnNumber && (
                      <span className="bg-white border border-blue-200 px-2 py-0.5 rounded font-semibold text-blue-800">
                        GRN: {viewingSo.linkedGrnNumber}
                      </span>
                    )}
                    {viewingSo.linkedPoNumbers && viewingSo.linkedPoNumbers.length > 0 && (
                      <span className="bg-white border border-blue-200 px-2 py-0.5 rounded font-semibold text-blue-800">
                        PO: {viewingSo.linkedPoNumbers.join(', ')}
                      </span>
                    )}
                  </div>
                </div>
              )}

              {/* Metadata Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 bg-[#f8fafc] border border-slate-200 rounded-xl p-4 text-xs">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                    Customer / Party
                  </div>
                  <div className="font-bold text-slate-900 mt-1">{viewingSo.customerName}</div>
                </div>
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                    Order Date
                  </div>
                  <div className="font-semibold text-slate-800 mt-1">{viewingSo.orderDate}</div>
                </div>
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                    Warehouse Stock Impact
                  </div>
                  <div className="font-semibold text-slate-800 mt-1">
                    {viewingSo.affectsWarehouseStock
                      ? 'Deducted from Warehouse Stock'
                      : 'No Warehouse Stock Change'}
                  </div>
                </div>
                <div className="sm:col-span-3 pt-2 border-t border-slate-200/70">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                    Delivery Address
                  </div>
                  <div className="text-slate-700 mt-1">
                    {viewingSo.deliveryAddress || '—'}
                  </div>
                </div>
                {viewingSo.remarks && (
                  <div className="sm:col-span-3 pt-2 border-t border-slate-200/70">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      Remarks
                    </div>
                    <div className="text-slate-700 mt-1">{viewingSo.remarks}</div>
                  </div>
                )}
              </div>

              {/* Line Items Table */}
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[560px] text-xs text-left">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold text-[11px]">
                        <th className="py-2.5 px-4">Product / SKU</th>
                        <th className="py-2.5 px-3 text-center">Unit</th>
                        <th className="py-2.5 px-3 text-right">Qty</th>
                        <th className="py-2.5 px-3 text-right">Rate</th>
                        <th className="py-2.5 px-3 text-right">GST %</th>
                        <th className="py-2.5 px-4 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {viewingSo.items.map((item) => (
                        <tr key={item.id}>
                          <td className="py-2.5 px-4">
                            <div className="font-semibold text-slate-900">{item.itemName}</div>
                            <div className="text-[11px] text-slate-400 font-mono">
                              {item.itemCode} · {item.itemSize}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-center text-slate-600">{item.uom}</td>
                          <td className="py-2.5 px-3 text-right font-mono font-semibold text-slate-800">
                            {item.qty}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-slate-700">
                            {formatINR(item.rate)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-slate-600">
                            {item.gstPercent}%
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono font-bold text-slate-900">
                            {formatINR(item.amount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Totals Summary & Attribution Footer */}
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pt-2 border-t border-slate-200">
                <div className="text-[11px] text-slate-600">
                  <div>
                    Created by:{' '}
                    <strong className="text-slate-900">
                      {viewingSo.createdBy || currentUser?.name || 'Admin'}
                    </strong>
                  </div>
                  {viewingSo.createdAt && (
                    <div className="text-[10px] text-slate-400 font-mono">
                      {formatAttributionTimestamp(viewingSo.createdAt)}
                    </div>
                  )}
                </div>
                <div className="w-full sm:w-72 bg-[#f8fafc] border border-slate-200 rounded-xl p-4 space-y-2 text-xs">
                  <div className="flex justify-between text-slate-600">
                    <span>Subtotal</span>
                    <span className="font-mono tabular-nums font-semibold text-slate-900">
                      {formatINR(viewingSo.subtotal)}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Total GST</span>
                    <span className="font-mono tabular-nums font-semibold text-slate-900">
                      {formatINR(viewingSo.totalGst)}
                    </span>
                  </div>
                  <div className="flex justify-between pt-2 border-t border-slate-200 font-bold text-slate-900">
                    <span>Grand Total</span>
                    <span className="font-mono tabular-nums text-[#115e38]">
                      {formatINR(viewingSo.grandTotal)}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-3.5 border-t border-slate-200 bg-[#f8fafc] flex flex-wrap items-center justify-between gap-3 shrink-0 print:hidden">
              {canEditSo ? (
                <button
                  type="button"
                  onClick={() => handleToggleOrderStatus(viewingSo)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#115e38] hover:bg-[#0d4a2c] text-white cursor-pointer shadow-xs"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>
                    {viewingSo.status === 'Completed'
                      ? 'Mark as Pending Dispatch'
                      : 'Mark as Completed'}
                  </span>
                </button>
              ) : (
                <div />
              )}

              <div className="flex items-center gap-2 flex-wrap">
                {canDownloadSo && (
                  <button
                    type="button"
                    onClick={() =>
                      downloadSaleOrderPdf(viewingSo, currentUser?.name || 'Admin', activeCompany)
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>PDF</span>
                  </button>
                )}
                {canPrintSo && (
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Print</span>
                  </button>
                )}
                {canEditSo && (
                  <button
                    type="button"
                    onClick={() => handleOpenEditForm(viewingSo)}
                    className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    Edit Order
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setViewingSo(null)}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* DELETE CONFIRMATION MODAL */}
      {deletingSo && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/55 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-so-modal-title"
        >
          <div className="bg-white border border-slate-200 rounded-2xl shadow-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600 shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h2
                  id="delete-so-modal-title"
                  className="text-base font-bold text-slate-900"
                >
                  Delete Sale Order {deletingSo.soNumber}?
                </h2>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Are you sure you want to delete Sale Order{' '}
                  <span className="font-mono font-semibold text-slate-900">
                    {deletingSo.soNumber}
                  </span>{' '}
                  for <span className="font-semibold text-slate-900">{deletingSo.customerName}</span>?
                  {deletingSo.affectsWarehouseStock
                    ? ' Reserved quantities will be restored to Warehouse Stock.'
                    : ' This Party-to-Party order does not affect Warehouse Stock.'}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setDeletingSo(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg cursor-pointer shadow-xs"
              >
                Delete Sale Order
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
