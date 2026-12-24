export type POStatus = 
  | 'Pending Approval' 
  | 'Pending Sending Vendor' 
  | 'Pending Receiving'
  | 'Complete Receiving' 
  | 'Closed'
  | 'All Purchase Report'
  | 'Draft';

export type POFilterTab = 
  | 'Pending Approval' 
  | 'Pending Sending Vendor' 
  | 'Pending Receiving'
  | 'Complete Receiving' 
  | 'All Purchase Report';

export interface POLineItem {
  id: string;
  itemId?: string;
  itemCode: string;
  itemName: string;
  itemSize: string;
  rate: number;
  orderedRate?: number;
  gstPercent: number;
  uom: string;
  qty: number;
  orderedQty?: number;
  receivingQty?: number;
  receivingRate?: number;
  amount: number;
}

export interface PurchaseOrder {
  id: string;
  poNumber: string;
  vendorId?: string;
  vendorName: string;
  companyProfileId?: string;
  companyName?: string;
  purchaseDate: string;
  items: POLineItem[];
  subtotal: number;
  totalGst: number;
  grandTotal: number;
  status: POStatus;
  reconciledGrnNumber?: string;
  generatedBillNumber?: string;
  createdBy?: string;
  createdByRole?: string;
  updatedBy?: string;
  updatedAt?: string;
  approvedBy?: string;
  approvedAt?: string;
  createdAt: string;
  lastUpdated: string;
}

export interface POCounts {
  pendingApproval: number;
  pendingSendingVendor: number;
  pendingReceiving: number;
  completeReceiving: number;
  allReport: number;
}
