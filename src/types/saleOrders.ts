export type SaleOrderType = 'Direct' | 'Party-to-Party';

export type SaleOrderStatus = 'Pending Dispatch' | 'Completed';

export type SaleOrderFilterTab =
  | 'All Sale Orders'
  | 'Direct Orders'
  | 'Party-to-Party Linked'
  | 'Pending Dispatch'
  | 'Completed';

export interface SaleOrderLineItem {
  id: string;
  saleOrderId?: string;
  itemId?: string;
  itemCode: string;
  itemName: string;
  itemSize: string;
  uom: string;
  qty: number;
  rate: number;
  gstPercent: number;
  amount: number;
}

export interface SaleOrder {
  id: string;
  soNumber: string;
  orderDate: string;
  customerId?: string;
  customerName: string;
  deliveryAddress: string;
  orderType: SaleOrderType;
  status: SaleOrderStatus;
  items: SaleOrderLineItem[];
  subtotal: number;
  totalGst: number;
  grandTotal: number;
  /** True for Direct Sale Orders (tracks/deducts Warehouse Stock); false for Party-to-Party Direct Shipments. */
  affectsWarehouseStock: boolean;
  linkedGrnId?: string;
  linkedGrnNumber?: string;
  linkedPoNumbers?: string[];
  remarks?: string;
  createdBy?: string;
  createdByRole?: string;
  updatedBy?: string;
  updatedAt?: string;
  createdAt: string;
  lastUpdated: string;
}

export interface SaleOrderCounts {
  allOrders: number;
  directOrders: number;
  partyToPartyLinked: number;
  pendingDispatch: number;
  completed: number;
}

export type WarehouseStockMap = Record<string, number>;
