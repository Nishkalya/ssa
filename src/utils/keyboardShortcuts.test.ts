import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clampRowIndex,
  getModuleShortcutHint,
  getNextRowIndex,
  isActionShortcut,
  isEditableElement,
  isSearchField,
  resolveGlobalShortcut,
  shouldIgnoreKeyEvent,
} from './keyboardShortcuts.ts';

test('maps Tally-style F1-F12 navigation and config shortcuts', () => {
  assert.equal(resolveGlobalShortcut({ key: 'F1' }), 'company-detail');
  assert.equal(resolveGlobalShortcut({ key: 'F1', altKey: true }), 'open-help');
  assert.equal(resolveGlobalShortcut({ key: 'F2' }), 'focus-date');
  assert.equal(resolveGlobalShortcut({ key: 'F4' }), 'contra-payment');
  assert.equal(resolveGlobalShortcut({ key: 'F5' }), 'payment');
  assert.equal(resolveGlobalShortcut({ key: 'F6' }), 'receipt');
  assert.equal(resolveGlobalShortcut({ key: 'F7' }), 'debit-credit');
  assert.equal(resolveGlobalShortcut({ key: 'F8' }), 'sale-orders');
  assert.equal(resolveGlobalShortcut({ key: 'F9' }), 'purchase-orders');
  assert.equal(resolveGlobalShortcut({ key: 'F12' }), 'configure');
});

test('maps Ctrl/Alt action shortcuts and Ctrl+K cheat sheet', () => {
  assert.equal(resolveGlobalShortcut({ key: 'k', ctrlKey: true }), 'open-help');
  assert.equal(resolveGlobalShortcut({ key: 'K', metaKey: true }), 'open-help');
  assert.equal(resolveGlobalShortcut({ key: 's', ctrlKey: true }), 'save');
  assert.equal(resolveGlobalShortcut({ key: 's', altKey: true }), 'save');
  assert.equal(resolveGlobalShortcut({ key: 'p', ctrlKey: true }), 'punch-or-print');
  assert.equal(resolveGlobalShortcut({ key: 'p', altKey: true }), 'punch-or-print');
  assert.equal(resolveGlobalShortcut({ key: 'r', ctrlKey: true }), 'refresh-sync');
  assert.equal(resolveGlobalShortcut({ key: 'r', altKey: true }), 'refresh-sync');
  assert.equal(resolveGlobalShortcut({ key: 'Enter', ctrlKey: true }), 'ctrl-enter');
  assert.equal(resolveGlobalShortcut({ key: 'Escape' }), 'escape');
});

test('protects native typing inside inputs, textareas, and selects for plain keys', () => {
  const textInput = { tagName: 'INPUT', type: 'text' };
  const textArea = { tagName: 'TEXTAREA' };
  const select = { tagName: 'SELECT' };
  const button = { tagName: 'BUTTON' };

  assert.equal(isEditableElement(textInput), true);
  assert.equal(isEditableElement(textArea), true);
  assert.equal(isEditableElement(select), true);
  assert.equal(isEditableElement(button), false);
  assert.equal(isEditableElement({ tagName: 'INPUT', type: 'checkbox' }), false);

  assert.equal(resolveGlobalShortcut({ key: '?' }, textInput), null);
  assert.equal(resolveGlobalShortcut({ key: '?' }, textArea), null);
  assert.equal(resolveGlobalShortcut({ key: '?' }, button), 'open-help');
  assert.equal(resolveGlobalShortcut({ key: '?' }, null), 'open-help');

  // Modifier and function keys still work inside inputs
  assert.equal(resolveGlobalShortcut({ key: 's', ctrlKey: true }, textInput), 'save');
  assert.equal(resolveGlobalShortcut({ key: 'F2' }, textInput), 'focus-date');
  assert.equal(resolveGlobalShortcut({ key: 'Escape' }, textInput), 'escape');
});

test('detects search inputs accurately', () => {
  assert.equal(isSearchField({ tagName: 'INPUT', type: 'search' }), true);
  assert.equal(
    isSearchField({ tagName: 'INPUT', type: 'text', placeholder: 'Search PO number or vendor' }),
    true
  );
  assert.equal(
    isSearchField({ tagName: 'INPUT', type: 'text', getAttribute: () => 'combobox' }),
    true
  );
  assert.equal(
    isSearchField({ tagName: 'INPUT', type: 'text', placeholder: 'Enter quantity' }),
    false
  );
});

test('ignores repeated keys and IME composition events', () => {
  assert.equal(shouldIgnoreKeyEvent({ key: 'F9', repeat: true }), true);
  assert.equal(shouldIgnoreKeyEvent({ key: 's', ctrlKey: true, repeat: true }), true);
  assert.equal(shouldIgnoreKeyEvent({ key: 'F9', isComposing: true }), true);
  assert.equal(shouldIgnoreKeyEvent({ key: 'ArrowDown', repeat: true }, { allowRepeat: true }), false);
  assert.equal(resolveGlobalShortcut({ key: 'F9', isComposing: true }), null);
  assert.equal(isActionShortcut('punch-or-print'), true);
  assert.equal(isActionShortcut('escape'), false);
});

test('computes clamped arrow-key table row indices safely', () => {
  assert.equal(clampRowIndex(-5, 4), 0);
  assert.equal(clampRowIndex(10, 4), 3);
  assert.equal(clampRowIndex(1, 0), -1);

  assert.equal(getNextRowIndex(-1, 5, 'down'), 0);
  assert.equal(getNextRowIndex(-1, 5, 'up'), 4);
  assert.equal(getNextRowIndex(0, 5, 'up'), 0);
  assert.equal(getNextRowIndex(4, 5, 'down'), 4);
  assert.equal(getNextRowIndex(1, 5, 'down'), 2);
  assert.equal(getNextRowIndex(2, 5, 'up'), 1);
  assert.equal(getNextRowIndex(0, 0, 'down'), -1);
});

test('provides module shortcut hints for sidebar badges', () => {
  assert.equal(getModuleShortcutHint('company-detail'), 'F1');
  assert.equal(getModuleShortcutHint('payment'), 'F5');
  assert.equal(getModuleShortcutHint('debit-credit-notes'), 'F7');
  assert.equal(getModuleShortcutHint('sale-orders'), 'F8');
  assert.equal(getModuleShortcutHint('purchase-orders'), 'F9');
  assert.equal(getModuleShortcutHint('billing-tally'), 'F12');
  assert.equal(getModuleShortcutHint('dashboard'), null);
});
