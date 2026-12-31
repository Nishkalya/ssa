import React, { useState, useEffect } from 'react';
import { X, Printer, Download, FileText, ReceiptText } from 'lucide-react';
import { PrivateInvoice, PrivateSettings } from '../../types/privateCashInventory';
import { formatInr } from '../../utils/privateCashInventory';

interface PrivateInvoiceModalProps {
  invoice: PrivateInvoice;
  settings: PrivateSettings;
  initialMode: 'INVOICE' | 'CHALLAN';
  canDownload?: boolean;
  canPrint?: boolean;
  onClose: () => void;
  onDownloadPdf: (invoice: PrivateInvoice, mode: 'INVOICE' | 'CHALLAN') => void;
}

export const PrivateInvoiceModal: React.FC<PrivateInvoiceModalProps> = ({
  invoice,
  settings,
  initialMode,
  canDownload = true,
  canPrint = true,
  onClose,
  onDownloadPdf,
}) => {
  const [mode, setMode] = useState<'INVOICE' | 'CHALLAN'>(initialMode);
  useEffect(() => {
    setMode(initialMode);
  }, [initialMode, invoice.id]);

  const sym = settings.currencySymbol || '₹';
  const heading =
    mode === 'CHALLAN' ? 'PRIVATE SALE CHALLAN (KACCHA CHALLAN)' : 'PRIVATE NON-GST INVOICE';
  const primaryNumber = mode === 'CHALLAN' ? invoice.challanNumber : invoice.invoiceNumber;
  const secondaryLabel = mode === 'CHALLAN' ? 'Linked Invoice' : 'Linked Challan';
  const secondaryNumber = mode === 'CHALLAN' ? invoice.invoiceNumber : invoice.challanNumber;

  const handlePrint = () => {
    window.print();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[1px] flex items-center justify-center p-4 overflow-y-auto print:static print:bg-white print:p-0"
      role="dialog"
      aria-modal="true"
      aria-label="Private Invoice and Challan Preview"
    >
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-3xl overflow-hidden my-auto print:shadow-none print:border-0 print:max-w-none">
        {/* Modal Top Toolbar (Hidden when printing) */}
        <div className="px-5 py-3 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3 print:hidden">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMode('INVOICE')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                mode === 'INVOICE'
                  ? 'bg-[#115e38] text-white'
                  : 'bg-white/10 text-slate-200 hover:bg-white/20'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Non-GST Invoice</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('CHALLAN')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                mode === 'CHALLAN'
                  ? 'bg-blue-600 text-white'
                  : 'bg-white/10 text-slate-200 hover:bg-white/20'
              }`}
            >
              <ReceiptText className="w-3.5 h-3.5" />
              <span>Kaccha Challan</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            {canPrint && (
              <button
                type="button"
                onClick={handlePrint}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white text-slate-900 hover:bg-slate-100 text-xs font-bold cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print</span>
              </button>
            )}
            {canDownload && (
              <button
                type="button"
                onClick={() => onDownloadPdf(invoice, mode)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-bold cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download PDF</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close invoice preview"
              className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable Document Sheet */}
        <div className="p-6 sm:p-8 space-y-6 bg-white text-slate-900">
          {/* Document Header */}
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b-2 border-slate-900 pb-4">
            <div>
              <div className="text-lg font-extrabold tracking-tight text-slate-900 uppercase">
                {settings.businessTitle || 'Private Cash & Inventory'}
              </div>
              <div className="inline-block mt-1 px-2.5 py-0.5 rounded bg-slate-900 text-white text-[11px] font-bold tracking-wider">
                {heading}
              </div>
            </div>

            <div className="sm:text-right text-xs space-y-1">
              <div>
                <span className="text-slate-500 font-medium">Doc No: </span>
                <span className="font-mono font-bold text-slate-900 text-sm">{primaryNumber}</span>
              </div>
              <div>
                <span className="text-slate-500 font-medium">{secondaryLabel}: </span>
                <span className="font-mono font-semibold text-slate-700">{secondaryNumber}</span>
              </div>
              <div>
                <span className="text-slate-500 font-medium">Date: </span>
                <span className="font-mono font-semibold text-slate-800">{invoice.invoiceDate}</span>
              </div>
            </div>
          </div>

          {/* Party & Payment Info */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 rounded-lg border border-slate-200 p-4 text-xs">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                Bill / Deliver To
              </div>
              <div className="text-sm font-bold text-slate-900">{invoice.customerName}</div>
              {invoice.customerMobile && (
                <div className="text-slate-600 mt-0.5">Mobile: {invoice.customerMobile}</div>
              )}
              {invoice.customerAddress && (
                <div className="text-slate-600 mt-0.5">{invoice.customerAddress}</div>
              )}
            </div>

            <div className="sm:text-right space-y-1">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                Settlement Details
              </div>
              <div>
                <span className="text-slate-500">Payment Mode: </span>
                <span className="font-semibold text-slate-900">{invoice.paymentMode}</span>
              </div>
              <div>
                <span className="text-slate-500">Status: </span>
                <span
                  className={`font-bold ${
                    invoice.status === 'Paid'
                      ? 'text-emerald-700'
                      : invoice.status === 'Partial'
                      ? 'text-amber-700'
                      : 'text-rose-700'
                  }`}
                >
                  {invoice.status}
                </span>
              </div>
              <div className="text-[11px] text-slate-500">Non-GST Private Estimate / Record</div>
            </div>
          </div>

          {/* Line Items Table */}
          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full min-w-[540px] text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-700">
                  <th className="py-2.5 px-3 w-10">#</th>
                  <th className="py-2.5 px-3">Item Description</th>
                  <th className="py-2.5 px-3 text-right">Qty</th>
                  <th className="py-2.5 px-3">Unit</th>
                  <th className="py-2.5 px-3 text-right">Rate</th>
                  <th className="py-2.5 px-3 text-right">Discount</th>
                  <th className="py-2.5 px-3 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {invoice.items.map((line, index) => (
                  <tr key={line.id}>
                    <td className="py-2.5 px-3 font-mono text-slate-500">{index + 1}</td>
                    <td className="py-2.5 px-3">
                      <div className="font-semibold text-slate-900">{line.itemName}</div>
                      <div className="text-[10px] font-mono text-slate-500">{line.itemCode}</div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono">{line.quantity}</td>
                    <td className="py-2.5 px-3 text-slate-600">{line.unit}</td>
                    <td className="py-2.5 px-3 text-right font-mono">{formatInr(line.rate, sym)}</td>
                    <td className="py-2.5 px-3 text-right font-mono text-slate-600">
                      {formatInr(line.discount, sym)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900">
                      {formatInr(line.lineTotal, sym)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Totals & Signatory Footer */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 items-end pt-2">
            <div className="text-xs text-slate-600 space-y-2">
              {invoice.notes && (
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="text-[10px] font-bold uppercase text-slate-500 mb-0.5">Notes</div>
                  <div>{invoice.notes}</div>
                </div>
              )}
              <div className="pt-4 space-y-1 text-[11px] text-slate-600">
                <div>
                  Created by:{' '}
                  <strong className="text-slate-900">
                    {(invoice as { createdBy?: string }).createdBy || 'Admin'}
                  </strong>
                </div>
                <div className="text-slate-400">
                  Non-GST Private Record · Independent Private Cash &amp; Inventory Module
                </div>
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-600">Subtotal</span>
                <span className="font-mono font-semibold">{formatInr(invoice.subtotal, sym)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Discount</span>
                <span className="font-mono font-semibold">-{formatInr(invoice.discount, sym)}</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-300 text-sm font-bold text-slate-900">
                <span>Grand Total</span>
                <span className="font-mono">{formatInr(invoice.totalAmount, sym)}</span>
              </div>
              <div className="flex justify-between text-emerald-700 font-semibold">
                <span>Received / Paid</span>
                <span className="font-mono">{formatInr(invoice.paidAmount, sym)}</span>
              </div>
              <div className="flex justify-between text-rose-700 font-bold">
                <span>Pending Balance</span>
                <span className="font-mono">{formatInr(invoice.pendingAmount, sym)}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
