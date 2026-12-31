import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronsUpDown, Search, X } from 'lucide-react';
import {
  DEFAULT_PICKER_RENDER_LIMIT,
  PICKER_RENDER_STEP,
  filterPickerOptions,
  getNextActiveIndex,
  getVisibleOptionSlice,
  type SearchablePickerOption,
} from '../utils/searchablePicker';

export type { SearchablePickerOption } from '../utils/searchablePicker';

export interface SearchablePickerProps {
  value: string;
  onChange: (value: string) => void;
  options: SearchablePickerOption[];
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  emptyOptionLabel?: string;
  allowClear?: boolean;
  id?: string;
  ariaLabel?: string;
  dataTestId?: string;
  disabled?: boolean;
  required?: boolean;
  className?: string;
  buttonClassName?: string;
  size?: 'sm' | 'md';
  title?: string;
  headerLabel?: string;
  /** Optional custom trigger label renderer */
  renderValue?: (selected: SearchablePickerOption | undefined) => React.ReactNode;
  /** Keeps dropdown open after selection (useful for rapid multi-add item pickers). */
  closeOnSelect?: boolean;
  /** Keeps search query empty in trigger (useful for "Search to add item" pickers). */
  showValueAsPlaceholder?: boolean;
  /** Increment to programmatically open and focus the picker search input. */
  openSignal?: number;
}

interface PopoverCoords {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
  openUp: boolean;
}

export const SearchablePicker: React.FC<SearchablePickerProps> = ({
  value,
  onChange,
  options,
  placeholder = 'Select...',
  searchPlaceholder = 'Search by name, code, or group...',
  emptyText = 'No matches found',
  emptyOptionLabel,
  allowClear = false,
  id,
  ariaLabel,
  dataTestId,
  disabled = false,
  required = false,
  className = '',
  buttonClassName,
  size = 'md',
  title,
  headerLabel,
  renderValue,
  closeOnSelect = true,
  showValueAsPlaceholder = false,
  openSignal,
}) => {
  const autoId = useId();
  const listboxId = `${autoId}-listbox`;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const listContainerRef = useRef<HTMLDivElement>(null);

  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [renderLimit, setRenderLimit] = useState(DEFAULT_PICKER_RENDER_LIMIT);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isMobile, setIsMobile] = useState(false);
  const [coords, setCoords] = useState<PopoverCoords | null>(null);

  const combinedOptions = useMemo<SearchablePickerOption[]>(() => {
    if (!emptyOptionLabel) return options;
    const hasEmpty = options.some((opt) => opt.value === '');
    if (hasEmpty) return options;
    return [
      {
        value: '',
        label: emptyOptionLabel,
      },
      ...options,
    ];
  }, [options, emptyOptionLabel]);

  const selectedOption = useMemo(() => {
    if (showValueAsPlaceholder) return undefined;
    const found = options.find((opt) => opt.value === value);
    if (found) return found;
    if (value && value !== '') {
      return { value, label: value };
    }
    return undefined;
  }, [options, value, showValueAsPlaceholder]);

  const filteredOptions = useMemo(() => {
    const base = query.trim() ? filterPickerOptions(options, query) : combinedOptions;
    return base;
  }, [options, combinedOptions, query]);

  const { visible: visibleOptions, hasMore, remaining } = useMemo(
    () => getVisibleOptionSlice(filteredOptions, renderLimit),
    [filteredOptions, renderLimit]
  );

  // Measure desktop popover placement or mobile full-width mode
  const updatePosition = () => {
    if (typeof window === 'undefined') return;
    const mobile = window.innerWidth < 640;
    setIsMobile(mobile);
    if (mobile || !triggerRef.current) {
      setCoords(null);
      return;
    }

    const rect = triggerRef.current.getBoundingClientRect();
    const margin = 12;
    const desiredMinWidth = Math.max(rect.width, 320);
    const maxViewportWidth = window.innerWidth - margin * 2;
    const width = Math.min(desiredMinWidth, Math.min(680, maxViewportWidth));

    let left = rect.left;
    if (left + width > window.innerWidth - margin) {
      left = Math.max(margin, window.innerWidth - margin - width);
    }
    if (left < margin) left = margin;

    const spaceBelow = window.innerHeight - rect.bottom - margin;
    const spaceAbove = rect.top - margin;
    // Search header (~54px) + 9-10 rows (~46px each) = ~500px ideal height so >=8 rows are visible
    const idealPanelHeight = 520;
    const openUp = spaceBelow < 360 && spaceAbove > spaceBelow;
    const availableHeight = Math.max(240, Math.min(idealPanelHeight, openUp ? spaceAbove - 6 : spaceBelow - 6));

    setCoords({
      top: openUp ? Math.max(margin, rect.top - 6 - availableHeight) : rect.bottom + 6,
      left,
      width,
      maxHeight: availableHeight,
      openUp,
    });
  };

  const combinedOptionsRef = useRef(combinedOptions);
  combinedOptionsRef.current = combinedOptions;
  const valueRef = useRef(value);
  valueRef.current = value;

  // Allow external Search buttons to programmatically open and focus the picker
  const prevOpenSignalRef = useRef(openSignal ?? 0);
  useEffect(() => {
    const nextSignal = openSignal ?? 0;
    if (nextSignal > prevOpenSignalRef.current && !disabled) {
      setIsOpen(true);
    }
    prevOpenSignalRef.current = nextSignal;
  }, [openSignal, disabled]);

  // Focus search box when opened, reset query & slice ONLY on open transition
  useEffect(() => {
    if (!isOpen) return;

    setQuery('');
    setRenderLimit(DEFAULT_PICKER_RENDER_LIMIT);
    updatePosition();

    const opts = combinedOptionsRef.current;
    const currentVal = valueRef.current;
    const selectedIdx = opts.findIndex((o) => o.value === currentVal && !o.disabled);
    setActiveIndex(selectedIdx >= 0 && selectedIdx < DEFAULT_PICKER_RENDER_LIMIT ? selectedIdx : 0);

    const raf = window.requestAnimationFrame(() => {
      searchInputRef.current?.focus();
    });

    const handleResizeOrScroll = (e: Event) => {
      if (panelRef.current && e.target instanceof Node && panelRef.current.contains(e.target)) {
        return;
      }
      updatePosition();
    };

    const handleOutsideClick = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target)) return;
      if (panelRef.current?.contains(target)) return;
      setIsOpen(false);
    };

    const handleWindowKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        setIsOpen(false);
        window.requestAnimationFrame(() => triggerRef.current?.focus());
      }
    };

    window.addEventListener('resize', handleResizeOrScroll);
    window.addEventListener('scroll', handleResizeOrScroll, true);
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('touchstart', handleOutsideClick, { passive: true });
    window.addEventListener('keydown', handleWindowKeyDown, true);

    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', handleResizeOrScroll);
      window.removeEventListener('scroll', handleResizeOrScroll, true);
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('touchstart', handleOutsideClick);
      window.removeEventListener('keydown', handleWindowKeyDown, true);
    };
  }, [isOpen]);

  // Reset active highlight when query changes
  useEffect(() => {
    if (!isOpen) return;
    setRenderLimit(DEFAULT_PICKER_RENDER_LIMIT);
    const firstEnabled = filteredOptions.findIndex((o) => !o.disabled);
    setActiveIndex(firstEnabled >= 0 ? firstEnabled : 0);
    if (listContainerRef.current) {
      listContainerRef.current.scrollTop = 0;
    }
  }, [query, isOpen]);

  // Keep highlighted option scrolled into view
  useEffect(() => {
    if (!isOpen || activeIndex < 0 || !listContainerRef.current) return;
    const el = listContainerRef.current.querySelector<HTMLElement>(
      `[data-picker-index="${activeIndex}"]`
    );
    if (el) {
      el.scrollIntoView({ block: 'nearest' });
    }
  }, [activeIndex, isOpen]);

  const handleSelect = (option: SearchablePickerOption) => {
    if (option.disabled) return;
    onChange(option.value);
    if (closeOnSelect) {
      setIsOpen(false);
      window.requestAnimationFrame(() => triggerRef.current?.focus());
    } else {
      setQuery('');
      window.requestAnimationFrame(() => searchInputRef.current?.focus());
    }
  };

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    onChange('');
    triggerRef.current?.focus();
  };

  const handleTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setIsOpen(true);
    }
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (filteredOptions.length === 0) return;
      if (activeIndex >= visibleOptions.length - 1 && hasMore) {
        setRenderLimit((prev) => prev + PICKER_RENDER_STEP);
        setActiveIndex((prev) => Math.min(filteredOptions.length - 1, prev + 1));
        return;
      }
      let next = getNextActiveIndex(activeIndex, 1, visibleOptions.length);
      let guard = 0;
      while (visibleOptions[next]?.disabled && guard < visibleOptions.length) {
        next = getNextActiveIndex(next, 1, visibleOptions.length);
        guard += 1;
      }
      setActiveIndex(next);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (filteredOptions.length === 0) return;
      let next = getNextActiveIndex(activeIndex, -1, visibleOptions.length);
      let guard = 0;
      while (visibleOptions[next]?.disabled && guard < visibleOptions.length) {
        next = getNextActiveIndex(next, -1, visibleOptions.length);
        guard += 1;
      }
      setActiveIndex(next);
    } else if (e.key === 'Home') {
      e.preventDefault();
      const first = visibleOptions.findIndex((o) => !o.disabled);
      if (first >= 0) setActiveIndex(first);
    } else if (e.key === 'End') {
      e.preventDefault();
      for (let i = visibleOptions.length - 1; i >= 0; i -= 1) {
        if (!visibleOptions[i].disabled) {
          setActiveIndex(i);
          break;
        }
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const candidate = visibleOptions[activeIndex];
      if (candidate && !candidate.disabled) {
        handleSelect(candidate);
      } else {
        const firstValid = visibleOptions.find((o) => !o.disabled);
        if (firstValid) handleSelect(firstValid);
      }
    } else if (e.key === 'Tab') {
      setIsOpen(false);
    }
  };

  const handleListScroll = (e: React.UIEvent<HTMLDivElement>) => {
    if (!hasMore) return;
    const el = e.currentTarget;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 120) {
      setRenderLimit((prev) => prev + PICKER_RENDER_STEP);
    }
  };

  const defaultButtonPadding =
    size === 'sm' ? 'min-h-[38px] sm:min-h-[34px] px-2.5 py-1.5 text-xs rounded-lg' : 'min-h-[44px] sm:min-h-[40px] px-3.5 py-2 text-xs sm:text-sm rounded-xl';

  const triggerClasses =
    buttonClassName ??
    `w-full ${defaultButtonPadding} bg-white border border-slate-200 text-left flex items-center justify-between gap-2 transition-colors ${
      disabled
        ? 'bg-slate-50 text-slate-500 cursor-not-allowed opacity-80'
        : 'text-slate-900 hover:border-slate-300 cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#115e38]/20 focus:border-[#115e38]'
    }`;

  const showClearBtn = allowClear && !disabled && Boolean(value) && !showValueAsPlaceholder;
  const resolvedHeader = headerLabel || ariaLabel || placeholder || 'Select option';

  const panelContent = (
    <div
      ref={panelRef}
      role="dialog"
      aria-label={resolvedHeader}
      style={
        isMobile
          ? undefined
          : {
              position: 'fixed',
              top: coords?.top ?? 0,
              left: coords?.left ?? 0,
              width: coords?.width ?? 320,
              maxHeight: coords?.maxHeight ?? 430,
              zIndex: 10000,
            }
      }
      className={
        isMobile
          ? 'fixed inset-x-0 top-0 z-[10000] w-full bg-white shadow-2xl border-b border-slate-200 rounded-b-2xl flex flex-col max-h-[85dvh] pt-[env(safe-area-inset-top,0px)]'
          : 'bg-white border border-slate-200 rounded-xl shadow-2xl flex flex-col overflow-hidden'
      }
    >
      {/* Mobile Header */}
      {isMobile && (
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 shrink-0">
          <span className="text-sm font-bold text-slate-900 truncate pr-2">{resolvedHeader}</span>
          <button
            type="button"
            onClick={() => {
              setIsOpen(false);
              window.requestAnimationFrame(() => triggerRef.current?.focus());
            }}
            aria-label="Close picker"
            className="min-w-[44px] min-h-[44px] -mr-2 inline-flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-800 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      )}

      {/* Search Box at Top */}
      <div className="p-2.5 border-b border-slate-100 bg-slate-50/70 shrink-0">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            ref={searchInputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleSearchKeyDown}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            aria-controls={listboxId}
            aria-activedescendant={
              visibleOptions[activeIndex] ? `${listboxId}-opt-${activeIndex}` : undefined
            }
            autoComplete="off"
            spellCheck={false}
            className="w-full min-h-[42px] sm:min-h-[36px] pl-9 pr-8 py-1.5 text-sm sm:text-xs bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#115e38]/20 focus:border-[#115e38]"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                searchInputRef.current?.focus();
              }}
              aria-label="Clear search"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Results List (at least 8 visible rows) */}
      <div
        ref={listContainerRef}
        id={listboxId}
        role="listbox"
        aria-label={resolvedHeader}
        onScroll={handleListScroll}
        className={`overflow-y-auto divide-y divide-slate-100 flex-1 ${
          isMobile ? 'max-h-[70dvh]' : 'max-h-[456px] min-h-[120px]'
        }`}
      >
        {visibleOptions.length === 0 ? (
          <div className="px-4 py-10 text-center text-xs font-medium text-slate-500">
            {emptyText}
          </div>
        ) : (
          visibleOptions.map((option, idx) => {
            const isSelected = !showValueAsPlaceholder && option.value === value;
            const isActive = idx === activeIndex;
            const isBlankOption = option.value === '' && option.label === emptyOptionLabel;

            return (
              <button
                key={`${option.value}::${idx}`}
                id={`${listboxId}-opt-${idx}`}
                data-picker-index={idx}
                type="button"
                role="option"
                aria-selected={isSelected}
                disabled={option.disabled}
                onMouseEnter={() => {
                  if (!option.disabled) setActiveIndex(idx);
                }}
                onClick={() => handleSelect(option)}
                className={`w-full text-left px-3.5 py-2 sm:py-1.5 min-h-[46px] sm:min-h-[44px] flex items-center justify-between gap-2.5 transition-colors cursor-pointer ${
                  option.disabled
                    ? 'opacity-50 cursor-not-allowed bg-slate-50'
                    : isActive
                    ? 'bg-emerald-50 text-[#0b4628]'
                    : isSelected
                    ? 'bg-emerald-50/60 text-[#115e38]'
                    : 'bg-white text-slate-800 hover:bg-slate-50'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className={`text-xs sm:text-[13px] truncate ${
                        isBlankOption
                          ? 'italic text-slate-500 font-normal'
                          : isSelected || isActive
                          ? 'font-semibold text-[#0b4628]'
                          : 'font-medium text-slate-900'
                      }`}
                    >
                      {option.label}
                    </span>
                    {option.code && (
                      <span className="shrink-0 font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">
                        {option.code}
                      </span>
                    )}
                  </div>
                  {(option.group || option.subtitle) && (
                    <div className="text-[11px] text-slate-500 truncate mt-0.5">
                      {[option.group, option.subtitle].filter(Boolean).join(' · ')}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {option.meta && (
                    <span className="text-[11px] font-mono font-semibold text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200 whitespace-nowrap">
                      {option.meta}
                    </span>
                  )}
                  {isSelected && <Check className="w-4 h-4 text-[#115e38] shrink-0" />}
                </div>
              </button>
            );
          })
        )}

        {hasMore && (
          <div className="px-3.5 py-2.5 bg-slate-50/90 flex items-center justify-between gap-2 text-[11px] text-slate-500">
            <span>
              Showing {visibleOptions.length} of {filteredOptions.length}
            </span>
            <button
              type="button"
              onClick={() => setRenderLimit((prev) => prev + PICKER_RENDER_STEP)}
              className="font-semibold text-[#115e38] hover:underline cursor-pointer px-2 py-1"
            >
              Load {Math.min(PICKER_RENDER_STEP, remaining)} more
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className={`relative ${className}`}>
      {/* Hidden input keeps native HTML required validation happy when forms check it */}
      {required && (
        <input
          tabIndex={-1}
          aria-hidden="true"
          className="sr-only pointer-events-none"
          value={value}
          onChange={() => {}}
          required
        />
      )}

      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        aria-controls={listboxId}
        aria-label={ariaLabel}
        data-testid={dataTestId}
        disabled={disabled}
        title={title}
        onClick={() => {
          if (disabled) return;
          setIsOpen((prev) => !prev);
        }}
        onKeyDown={handleTriggerKeyDown}
        className={`${triggerClasses} ${showClearBtn ? 'pr-14' : ''}`}
      >
        <span className="min-w-0 flex-1 flex items-center gap-1.5 truncate">
          {renderValue ? (
            renderValue(selectedOption)
          ) : selectedOption ? (
            <>
              <span className="truncate font-medium text-inherit">{selectedOption.label}</span>
              {selectedOption.code && (
                <span className="shrink-0 font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200 hidden sm:inline">
                  {selectedOption.code}
                </span>
              )}
            </>
          ) : (
            <span className="truncate text-slate-400 font-normal">
              {emptyOptionLabel && value === '' ? emptyOptionLabel : placeholder}
            </span>
          )}
        </span>

        {!showClearBtn && <ChevronsUpDown className="w-4 h-4 text-slate-400 shrink-0" />}
      </button>

      {showClearBtn && (
        <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
          <button
            type="button"
            aria-label="Clear selection"
            onClick={handleClear}
            className="p-0.5 rounded hover:bg-slate-200/70 text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
          <ChevronsUpDown className="w-4 h-4 text-slate-400 shrink-0 pointer-events-none" />
        </div>
      )}

      {isOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <>
            {isMobile && (
              <div
                className="fixed inset-0 z-[9999] bg-slate-900/40 backdrop-blur-[1px]"
                onClick={() => {
                  setIsOpen(false);
                  window.requestAnimationFrame(() => triggerRef.current?.focus());
                }}
              />
            )}
            {panelContent}
          </>,
          document.body
        )}
    </div>
  );
};
