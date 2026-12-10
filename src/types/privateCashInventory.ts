export type PrivateModuleTab =
  | 'dashboard'
  | 'purchase'
  | 'sale'
  | 'cash-book'
  | 'inventory'
  | 'masters'
  | 'invoices'
  | 'reports';

export type PrivatePaymentMode = 'Cash' | 'UPI' | 'Bank';

export type PrivateCashEntryType = 'CASH_IN' | 'CASH_OUT';

export type PrivateCashSourceType = 'MANUAL' | 'PURCHASE' | 'SALE' | 'SETTLEMENT' | 'EXPENSE';

export type PrivateStockMovementType = 'OPENING' | 'PURCHASE' | 'SALE' | 'ADJUSTMENT';

export type PrivateInvoiceStatus = 'Paid' | 'Partial' | 'Pending';

export type PrivateReportKey =
  | 'cash-in'
  | 'cash-out'
  | 'purchase'
  | 'sales'
  | 'inventory'
  | 'customer-outstanding'
  | 'supplier-outstanding'
  | 'pending-payment'
  | 'expense'
  | 'profit-summary';

export interface PrivateSettings {
  id: string;
  businessTitle: string;
  openingCashBalance: number;
  challanPrefix: string;
  invoicePrefix: string;
  purchasePrefix: string;
  nextChallanSeq: number;
  nextInvoiceSeq: number;
  nextPurchaseSeq: number;
  currencySymbol: string;
  createdAt: string;
  updatedAt: string;
}

export interface PrivateItem {
  id: string;
  itemName: string;
  itemCode: string;
  category: string;
  unit: string;
  purchaseRate: number;
  saleRate: number;
  openingStock: number;
  description: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PrivateCustomer {
  id: string;
  customerName: string;
  mobileNumber: string;
  address: string;
  openingBalance: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PrivateSupplier {
  id: string;
  supplierName: string;
  mobileNumber: string;
  address: string;
  openingBalance: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PrivateLineItem {
  id: string;
  itemId: string;
  itemCode: string;
  itemName: string;
  unit: string;
  quantity: number;
  rate: number;
  discount: number;
  lineTotal: number;
}

export interface PrivatePurchase {
  id: string;
  purchaseNumber: string;
  supplierId: string;
  supplierName: string;
  purchaseDate: string;
  invoiceNumber: string;
  items: PrivateLineItem[];
  subtotal: number;
  discount: number;
  totalAmount: number;
  paidAmount: number;
  pendingAmount: number;
  paymentMode: PrivatePaymentMode;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface PrivateSale {
  id: string;
  challanNumber: string;
  invoiceNumber: string;
  customerId: string;
  customerName: string;
  customerMobile: string;
  customerAddress: string;
  saleDate: string;
  items: PrivateLineItem[];
  subtotal: number;
  discount: number;
  totalAmount: number;
  receivedAmount: number;
  pendingAmount: number;
  paymentMode: PrivatePaymentMode;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface PrivateInvoice {
  id: string;
  saleId: string;
  invoiceNumber: string;
  challanNumber: string;
  documentType: 'Non-GST Invoice' | 'Kaccha Challan';
  customerId: string;
  customerName: string;
  customerMobile: string;
  customerAddress: string;
  invoiceDate: string;
  items: PrivateLineItem[];
  subtotal: number;
  discount: number;
  totalAmount: number;
  paidAmount: number;
  pendingAmount: number;
  status: PrivateInvoiceStatus;
  paymentMode: PrivatePaymentMode;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface PrivateCashBookEntry {
  id: string;
  entryDate: string;
  entryType: PrivateCashEntryType;
  partyName: string;
  amount: number;
  paymentMode: PrivatePaymentMode;
  category: string;
  referenceNumber: string;
  description: string;
  sourceType: PrivateCashSourceType;
  sourceId?: string;
  createdAt: string;
}

export interface PrivatePayment {
  id: string;
  paymentDate: string;
  partyType: 'CUSTOMER' | 'SUPPLIER';
  partyId: string;
  partyName: string;
  linkedDocType: 'INVOICE' | 'PURCHASE';
  linkedDocId: string;
  linkedDocNumber: string;
  amount: number;
  paymentMode: PrivatePaymentMode;
  referenceNumber: string;
  description: string;
  createdAt: string;
}

export interface PrivateInventoryRow {
  id: string;
  itemId: string;
  itemCode: string;
  itemName: string;
  category: string;
  unit: string;
  purchaseRate: number;
  saleRate: number;
  openingStock: number;
  purchasedQty: number;
  soldQty: number;
  availableQty: number;
  stockValue: number;
  updatedAt: string;
}

export interface PrivateStockMovement {
  id: string;
  itemId: string;
  itemCode: string;
  itemName: string;
  movementDate: string;
  movementType: PrivateStockMovementType;
  quantityIn: number;
  quantityOut: number;
  unitRate: number;
  referenceNumber: string;
  sourceId?: string;
  notes: string;
  createdAt: string;
}

export interface PrivateExpense {
  id: string;
  expenseDate: string;
  paidTo: string;
  category: string;
  amount: number;
  paymentMode: PrivatePaymentMode;
  referenceNumber: string;
  description: string;
  cashBookEntryId?: string;
  createdAt: string;
}

export interface PrivateWorkspaceState {
  settings: PrivateSettings;
  items: PrivateItem[];
  customers: PrivateCustomer[];
  suppliers: PrivateSupplier[];
  purchases: PrivatePurchase[];
  sales: PrivateSale[];
  invoices: PrivateInvoice[];
  cashBook: PrivateCashBookEntry[];
  payments: PrivatePayment[];
  stockMovements: PrivateStockMovement[];
  expenses: PrivateExpense[];
}

export interface PrivateDashboardMetrics {
  openingCashBalance: number;
  totalCashIn: number;
  totalCashOut: number;
  currentCashBalance: number;
  totalPurchase: number;
  totalSale: number;
  availableStockUnits: number;
  availableStockValue: number;
  customerOutstandingTotal: number;
  supplierOutstandingTotal: number;
  totalExpenses: number;
}
