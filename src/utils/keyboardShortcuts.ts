export type ErpShortcutAction =
  | 'company-detail'
  | 'open-help'
  | 'focus-date'
  | 'contra-payment'
  | 'payment'
  | 'receipt'
  | 'debit-credit'
  | 'sale-orders'
  | 'purchase-orders'
  | 'configure'
  | 'save'
  | 'punch-or-print'
  | 'refresh-sync'
  | 'escape'
  | 'ctrl-enter';

export interface ShortcutDefinition {
  id: string;
  keys: string;
  label: string;
  description: string;
  category: 'Navigation (F1–F12)' | 'Voucher & Sync Actions' | 'Forms & Tables';
}

export const ERP_SHORTCUT_EVENT = 'erp:shortcut';

export interface ErpShortcutEventDetail {
  action: ErpShortcutAction;
  originalEvent: KeyboardEvent;
}

export const SHORTCUT_DEFINITIONS: ShortcutDefinition[] = [
  {
    id: 'help',
    keys: '? / Ctrl+K / Alt+F1',
    label: 'Shortcut Cheat Sheet',
    description: 'Open or close this keyboard shortcut reference anywhere in the ERP.',
    category: 'Navigation (F1–F12)',
  },
  {
    id: 'f1',
    keys: 'F1',
    label: 'Company Detail',
    description: 'Open Company Detail to view or switch billing company information.',
    category: 'Navigation (F1–F12)',
  },
  {
    id: 'f2',
    keys: 'F2',
    label: 'Voucher / Filter Date',
    description: 'Jump directly to the date input on the current screen or voucher form.',
    category: 'Navigation (F1–F12)',
  },
  {
    id: 'f4',
    keys: 'F4',
    label: 'Contra / Vendor Payment',
    description: 'Quick-open vendor payment entry or switch to the Payment module.',
    category: 'Navigation (F1–F12)',
  },
  {
    id: 'f5',
    keys: 'F5',
    label: 'Payment Screen',
    description: 'Open Payment & Reconciliation without reloading the browser.',
    category: 'Navigation (F1–F12)',
  },
  {
    id: 'f6',
    keys: 'F6',
    label: 'Receipt / Settlement',
    description: 'Quick-open sales receipt entry or switch to the Receipt tab.',
    category: 'Navigation (F1–F12)',
  },
  {
    id: 'f7',
    keys: 'F7',
    label: 'Journal / Debit-Credit',
    description: 'Open Debit & Credit Notes (Journal adjustments).',
    category: 'Navigation (F1–F12)',
  },
  {
    id: 'f8',
    keys: 'F8',
    label: 'Sale Orders',
    description: 'Open Sale Orders (SO) / Sales Invoice workflow.',
    category: 'Navigation (F1–F12)',
  },
  {
    id: 'f9',
    keys: 'F9',
    label: 'Purchase Orders',
    description: 'Open Purchase Orders (PO) / Purchase Bill workflow.',
    category: 'Navigation (F1–F12)',
  },
  {
    id: 'f12',
    keys: 'F12',
    label: 'Configure / Connector',
    description: 'Open Configure Connector on Billing & Punch to Tally, or Company settings elsewhere.',
    category: 'Navigation (F1–F12)',
  },
  {
    id: 'save',
    keys: 'Ctrl+S / Alt+S',
    label: 'Save / Finalize',
    description: 'Save the active Purchase Order, Sale Order, Payment, or Company form.',
    category: 'Voucher & Sync Actions',
  },
  {
    id: 'punch-print',
    keys: 'Ctrl+P / Alt+P',
    label: 'Punch to Tally / Print',
    description: 'Punch verified vouchers on Billing & Punch to Tally, or print/export preview.',
    category: 'Voucher & Sync Actions',
  },
  {
    id: 'refresh-sync',
    keys: 'Ctrl+R / Alt+R',
    label: 'Refresh Sync',
    description: 'Reload latest ERP records or sync cached vouchers without browser reload.',
    category: 'Voucher & Sync Actions',
  },
  {
    id: 'ctrl-enter',
    keys: 'Ctrl+Enter',
    label: 'Quick Submit',
    description: 'Submit the active voucher or modal form immediately.',
    category: 'Voucher & Sync Actions',
  },
  {
    id: 'enter',
    keys: 'Enter',
    label: 'Next Field / Open Row',
    description: 'Move to the next input inside forms, or open the highlighted table row.',
    category: 'Forms & Tables',
  },
  {
    id: 'arrows',
    keys: '↑ / ↓ Arrows',
    label: 'Navigate Rows / Items',
    description: 'Move selection across voucher table rows and search suggestion dropdowns.',
    category: 'Forms & Tables',
  },
  {
    id: 'esc',
    keys: 'Esc',
    label: 'Close / Cancel',
    description: 'Close open modals, drawers, and dropdowns. Confirms before discarding unsaved forms.',
    category: 'Forms & Tables',
  },
];

const MODULE_SHORTCUT_HINTS: Record<string, string> = {
  'company-detail': 'F1',
  payment: 'F5',
  'debit-credit-notes': 'F7',
  'sale-orders': 'F8',
  'purchase-orders': 'F9',
  'billing-tally': 'F12',
};

export function getModuleShortcutHint(moduleId: string): string | null {
  return MODULE_SHORTCUT_HINTS[moduleId] ?? null;
}

export interface KeyEventLike {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  repeat?: boolean;
  isComposing?: boolean;
}

export interface ElementLike {
  tagName?: string;
  isContentEditable?: boolean;
  getAttribute?: (name: string) => string | null;
  type?: string;
  placeholder?: string;
}

export function isEditableElement(el: ElementLike | null | undefined): boolean {
  if (!el) return false;
  const tag = (el.tagName || '').toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
    const inputType = (el.type || el.getAttribute?.('type') || '').toLowerCase();
    if (
      tag === 'INPUT' &&
      (inputType === 'button' ||
        inputType === 'submit' ||
        inputType === 'reset' ||
        inputType === 'checkbox' ||
        inputType === 'radio')
    ) {
      return false;
    }
    return true;
  }
  if (el.isContentEditable) return true;
  const contentEditableAttr = el.getAttribute?.('contenteditable');
  return contentEditableAttr === '' || contentEditableAttr === 'true';
}

export function isSearchField(el: ElementLike | null | undefined): boolean {
  if (!el) return false;
  const tag = (el.tagName || '').toUpperCase();
  if (tag !== 'INPUT') return false;
  const type = (el.type || el.getAttribute?.('type') || '').toLowerCase();
  if (type === 'search') return true;
  const ariaLabel = (el.getAttribute?.('aria-label') || '').toLowerCase();
  const placeholder = (el.placeholder || el.getAttribute?.('placeholder') || '').toLowerCase();
  const role = (el.getAttribute?.('role') || '').toLowerCase();
  if (role === 'combobox' || role === 'searchbox') return true;
  return ariaLabel.includes('search') || placeholder.includes('search');
}

export function shouldIgnoreKeyEvent(
  event: KeyEventLike,
  options?: { allowRepeat?: boolean }
): boolean {
  if (event.isComposing) return true;
  if (!options?.allowRepeat && event.repeat) return true;
  return false;
}

export function resolveGlobalShortcut(
  event: KeyEventLike,
  activeElement?: ElementLike | null
): ErpShortcutAction | null {
  if (event.isComposing) return null;

  const key = event.key || '';
  const lower = key.toLowerCase();
  const hasPrimaryMod = Boolean(event.ctrlKey || event.metaKey);
  const hasAlt = Boolean(event.altKey);
  const hasShift = Boolean(event.shiftKey);
  const editing = isEditableElement(activeElement);

  if (key === 'Escape') {
    return 'escape';
  }

  // Help / Shortcut Cheat Sheet: Ctrl+K, Alt+F1, or plain '?' outside editable inputs
  if ((hasPrimaryMod && !hasAlt && lower === 'k') || (hasAlt && key === 'F1')) {
    return 'open-help';
  }
  if (!hasPrimaryMod && !hasAlt && key === '?' && !editing) {
    return 'open-help';
  }

  // Function keys F1-F12 (never break typing; safe even inside inputs)
  if (!hasPrimaryMod && !hasAlt && !hasShift) {
    switch (key) {
      case 'F1':
        return 'company-detail';
      case 'F2':
        return 'focus-date';
      case 'F4':
        return 'contra-payment';
      case 'F5':
        return 'payment';
      case 'F6':
        return 'receipt';
      case 'F7':
        return 'debit-credit';
      case 'F8':
        return 'sale-orders';
      case 'F9':
        return 'purchase-orders';
      case 'F12':
        return 'configure';
      default:
        break;
    }
  }

  // Action modifier shortcuts
  if ((hasPrimaryMod && !hasAlt && !hasShift) || (hasAlt && !hasPrimaryMod && !hasShift)) {
    if (lower === 's') return 'save';
    if (lower === 'p') return 'punch-or-print';
    if (lower === 'r') return 'refresh-sync';
  }

  // Quick submit inside forms/modals
  if (hasPrimaryMod && !hasAlt && key === 'Enter') {
    return 'ctrl-enter';
  }

  return null;
}

export function clampRowIndex(index: number, length: number): number {
  if (length <= 0) return -1;
  if (index < 0) return 0;
  if (index >= length) return length - 1;
  return index;
}

export function getNextRowIndex(
  currentIndex: number,
  length: number,
  direction: 'up' | 'down'
): number {
  if (length <= 0) return -1;
  if (currentIndex < 0) {
    return direction === 'down' ? 0 : length - 1;
  }
  return clampRowIndex(direction === 'down' ? currentIndex + 1 : currentIndex - 1, length);
}

export function isActionShortcut(action: ErpShortcutAction): boolean {
  return (
    action === 'save' ||
    action === 'punch-or-print' ||
    action === 'refresh-sync' ||
    action === 'ctrl-enter' ||
    action === 'company-detail' ||
    action === 'contra-payment' ||
    action === 'payment' ||
    action === 'receipt' ||
    action === 'debit-credit' ||
    action === 'sale-orders' ||
    action === 'purchase-orders' ||
    action === 'configure'
  );
}

export function dispatchErpShortcut(
  action: ErpShortcutAction,
  originalEvent: KeyboardEvent
): boolean {
  if (typeof window === 'undefined') return false;
  const customEvent = new CustomEvent<ErpShortcutEventDetail>(ERP_SHORTCUT_EVENT, {
    cancelable: true,
    detail: { action, originalEvent },
  });
  // Returns true if a view called event.preventDefault() to consume the shortcut
  return !window.dispatchEvent(customEvent);
}

export function focusFirstDateInput(root: HTMLElement | null): boolean {
  if (!root) return false;
  const candidates = Array.from(
    root.querySelectorAll<HTMLInputElement>('input[type="date"], input[data-kb-date="true"]')
  ).filter((el) => !el.disabled && !el.readOnly && el.offsetParent !== null);
  const target = candidates[0];
  if (!target) return false;
  target.focus();
  target.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  try {
    target.showPicker?.();
  } catch {
    // showPicker may be blocked when not allowed; focus alone is sufficient
  }
  return true;
}

export function getFormFocusableControls(container: HTMLElement): HTMLElement[] {
  const selector = [
    'input:not([type="hidden"]):not([type="file"]):not([disabled])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    'button[data-kb-final="true"]:not([disabled])',
  ].join(', ');

  return Array.from(container.querySelectorAll<HTMLElement>(selector)).filter((el) => {
    if (el.getAttribute('data-kb-skip') === 'true') return false;
    if (el.getAttribute('tabindex') === '-1') return false;
    if (el.offsetParent === null) return false;
    return true;
  });
}

export function moveFocusToNextFormControl(current: HTMLElement): boolean {
  const container =
    current.closest<HTMLElement>('[data-kb-form="true"], form') ||
    current.closest<HTMLElement>('main');
  if (!container) return false;

  const controls = getFormFocusableControls(container);
  const idx = controls.indexOf(current);
  if (idx === -1) return false;

  const next = controls[idx + 1];
  if (!next) return false;
  next.focus();
  if (next instanceof HTMLInputElement && next.type !== 'date' && next.type !== 'checkbox') {
    next.select?.();
  }
  next.scrollIntoView({ block: 'nearest' });
  return true;
}
