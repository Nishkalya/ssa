import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, Search, X } from 'lucide-react';
import { SHORTCUT_DEFINITIONS, ShortcutDefinition } from '../utils/keyboardShortcuts';

interface KeyboardShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeScreenName?: string;
}

const CATEGORIES: ShortcutDefinition['category'][] = [
  'Navigation (F1–F12)',
  'Voucher & Sync Actions',
  'Forms & Tables',
];

export const KeyboardShortcutsModal: React.FC<KeyboardShortcutsModalProps> = ({
  isOpen,
  onClose,
  activeScreenName,
}) => {
  const [query, setQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    setQuery('');
    const timer = window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 20);
    return () => {
      window.clearTimeout(timer);
      previousFocusRef.current?.focus?.();
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [isOpen, onClose]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return SHORTCUT_DEFINITIONS;
    return SHORTCUT_DEFINITIONS.filter(
      (item) =>
        item.keys.toLowerCase().includes(q) ||
        item.label.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
    );
  }, [query]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="keyboard-shortcuts-title"
      data-testid="keyboard-shortcuts-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-3xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[88vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 bg-gradient-to-r from-[#0f4c2f] to-[#166534] text-white">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center">
              <Keyboard className="w-5 h-5" />
            </div>
            <div>
              <h2 id="keyboard-shortcuts-title" className="text-base font-bold leading-tight">
                Keyboard Shortcuts (TallyPrime Style)
              </h2>
              <p className="text-xs text-emerald-100/90">
                {activeScreenName
                  ? `Active screen: ${activeScreenName} · Press Esc to close`
                  : 'Navigate vouchers, forms, and Tally sync without the mouse'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-semibold transition-colors"
            aria-label="Close keyboard shortcuts"
          >
            <kbd className="px-1.5 py-0.5 rounded bg-white/20 text-[10px] font-mono">Esc</kbd>
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search */}
        <div className="px-5 py-3 border-b border-slate-200 bg-slate-50">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              ref={searchInputRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search shortcuts (e.g. F9, Tally, Save, Date, Receipt)..."
              aria-label="Search keyboard shortcuts"
              className="w-full pl-9 pr-4 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-800 placeholder:text-slate-400"
            />
          </div>
        </div>

        {/* Body */}
        <div className="overflow-y-auto px-5 py-4 space-y-5 flex-1">
          {filtered.length === 0 ? (
            <div className="text-center py-10 text-sm text-slate-500">
              No shortcuts match <span className="font-semibold text-slate-700">&ldquo;{query}&rdquo;</span>.
            </div>
          ) : (
            CATEGORIES.map((category) => {
              const items = filtered.filter((s) => s.category === category);
              if (items.length === 0) return null;
              return (
                <section key={category}>
                  <h3 className="text-[11px] font-bold uppercase tracking-wider text-emerald-800 mb-2.5 flex items-center gap-2">
                    <span>{category}</span>
                    <span className="h-px bg-emerald-100 flex-1" />
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {items.map((shortcut) => (
                      <div
                        key={shortcut.id}
                        className="flex items-start justify-between gap-3 p-3 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-emerald-50/40 hover:border-emerald-200 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-800">{shortcut.label}</div>
                          <p className="text-[11px] text-slate-500 leading-relaxed mt-0.5">
                            {shortcut.description}
                          </p>
                        </div>
                        <kbd className="shrink-0 erp-kbd erp-kbd-lg">{shortcut.keys}</kbd>
                      </div>
                    ))}
                  </div>
                </section>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
          <span>
            Tip: Typing inside text boxes works normally. Function keys and <kbd className="erp-kbd">Ctrl+S</kbd> /{' '}
            <kbd className="erp-kbd">Ctrl+K</kbd> stay active everywhere.
          </span>
          <span className="font-medium text-slate-600">
            Toggle anytime: <kbd className="erp-kbd">?</kbd> or <kbd className="erp-kbd">Ctrl+K</kbd>
          </span>
        </div>
      </div>
    </div>
  );
};
