export type MarketingPaymentMode = 'Cash' | 'UPI' | 'Bank Transfer' | 'Cheque';

export type MarketingInvoiceStatus = 'Paid' | 'Partial' | 'Unpaid';

export interface MarketingStockIssue {
  id: string;
  issueNumber: string;
  employeeId: string;
  employeeName: string;
  employeeUserId: string;
  itemId?: string;
  itemCode: string;
  itemName: string;
  itemSize: string;
  uom: string;
  /** Positive for stock issued to employee; negative for stock returned to main warehouse */
  quantity: number;
  issueDate: string;
  issuedByName: string;
  notes?: string;
  deductedFromMainInventory: boolean;
  createdAt: string;
}

export interface MarketingInvoiceLineItem {
  id: string;
  itemId?: string;
  itemCode: string;
  itemName: string;
  itemSize: string;
  uom: string;
  qty: number;
  rate: number;
  gstPercent: number;
  taxableAmount: number;
  gstAmount: number;
  amount: number;
}

export interface MarketingInvoice {
  id: string;
  invoiceNumber: string;
  employeeId: string;
  employeeName: string;
  employeeUserId: string;
  customerId?: string;
  customerName: string;
  customerPhone?: string;
  invoiceDate: string;
  items: MarketingInvoiceLineItem[];
  subtotal: number;
  totalGst: number;
  grandTotal: number;
  remarks?: string;
  createdAt: string;
}

export interface MarketingPaymentRecord {
  id: string;
  invoiceId: string;
  invoiceNumber: string;
  employeeId: string;
  employeeName: string;
  customerName: string;
  amount: number;
  paymentDate: string;
  paymentMode: MarketingPaymentMode;
  referenceNo?: string;
  notes?: string;
  recordedByName: string;
  createdAt: string;
}

export interface EmployeeStockBalanceItem {
  itemCode: string;
  itemId?: string;
  itemName: string;
  itemSize: string;
  uom: string;
  issuedQty: number;
  returnedQty: number;
  soldQty: number;
  availableQty: number;
  lastIssueDate: string;
}

export interface EnrichedMarketingInvoice extends MarketingInvoice {
  collectedAmount: number;
  pendingDue: number;
  paymentStatus: MarketingInvoiceStatus;
  payments: MarketingPaymentRecord[];
}

export interface EmployeeMarketingMetrics {
  employeeId: string;
  employeeName: string;
  employeeUserId: string;
  role: string;
  stockIssued: number;
  stockReturned: number;
  stockSold: number;
  availableStock: number;
  invoiceCount: number;
  totalSales: number;
  collected: number;
  pendingDues: number;
  stockBalances: EmployeeStockBalanceItem[];
  invoices: EnrichedMarketingInvoice[];
}

export interface AdminMarketingMetrics {
  totalIssued: number;
  remainingStock: number;
  totalSold: number;
  totalSales: number;
  totalCollected: number;
  totalPendingDues: number;
  invoiceCount: number;
  employeeRows: EmployeeMarketingMetrics[];
}

export interface IssueStockInput {
  employeeId: string;
  itemId?: string;
  itemCode: string;
  itemName: string;
  itemSize: string;
  uom: string;
  quantity: number;
  issueDate: string;
  notes?: string;
  allowMainStockOverride?: boolean;
}

export interface CreateMarketingInvoiceInput {
  employeeId: string;
  customerId?: string;
  customerName: string;
  customerPhone?: string;
  invoiceDate: string;
  items: Array<{
    itemId?: string;
    itemCode: string;
    itemName: string;
    itemSize: string;
    uom: string;
    qty: number;
    rate: number;
    gstPercent: number;
  }>;
  initialPaymentAmount?: number;
  initialPaymentMode?: MarketingPaymentMode;
  initialPaymentRef?: string;
  remarks?: string;
}

export interface RecordMarketingPaymentInput {
  invoiceId: string;
  amount: number;
  paymentDate: string;
  paymentMode: MarketingPaymentMode;
  referenceNo?: string;
  notes?: string;
}
