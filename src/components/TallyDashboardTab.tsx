import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  ReceiptText,
  RefreshCw,
  ShoppingBag,
  User,
  X,
} from 'lucide-react';
import {
  TallyConnectivityState,
  TallyDataSnapshot,
  TallyDayBookVoucherItem,
} from '../types/tallyDataView';
import {
  AajKaHisabCardSummary,
  AajKaHisabCategory,
  AajKaHisabDay,
  computeAajKaHisabSummary,
  formatCreatorLabel,
  formatDayShortLabel,
  formatOfflineTimestamp,
  formatSimpleInr,
  OFFLINE_BANNER_TEXT,
} from '../utils/aajKaHisab';
import { addDaysToIsoDate, getKolkataDateOnly } from '../utils/tallyDashboard';

interface TallyDashboardTabProps {
  snapshot: TallyDataSnapshot;
  /** Exact same Day Book voucher list used by the Vouchers / Day Book tab */
  vouchers?: TallyDayBookVoucherItem[];
  connectivityState?: TallyConnectivityState | 'checking' | 'standby';
  isSyncing?: boolean;
  saleOrders?: any[];
  vendorBills?: any[];
  purchaseOrders?: any[];
  paymentTransactions?: any[];
  partyList?: any[];
  itemsList?: any[];
  formatSyncTime: (iso: string) => string;
  onSyncNow?: () => void;
  onNotify?: (type: 'success' | 'warning' | 'info', message: string) => void;
}

/** Custom crisp SVG: Rupee banknote with bold green downward/inward arrow (Money In / पैसा आया) */
const RupeeMoneyInIcon: React.FC<{ className?: string }> = ({ className = 'w-11 h-11' }) => (
  <svg
    viewBox="0 0 64 64"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    {/* Banknote body */}
    <rect
      x="6"
      y="26"
      width="52"
      height="30"
      rx="6"
      fill="#ffffff"
      fillOpacity="0.95"
      stroke="currentColor"
      strokeWidth="2.5"
    />
    <rect
      x="11"
      y="31"
      width="42"
      height="20"
      rx="3"
      stroke="#16a34a"
      strokeOpacity="0.35"
      strokeWidth="1.5"
      strokeDasharray="3 2"
    />
    {/* Rupee symbol */}
    <text
      x="32"
      y="47"
      textAnchor="middle"
      fill="#15803d"
      fontSize="18"
      fontWeight="800"
      fontFamily="sans-serif"
    >
      ₹
    </text>
    {/* Bold green inward arrow pointing down into the note */}
    <circle cx="32" cy="14" r="11" fill="#16a34a" stroke="#ffffff" strokeWidth="2.5" />
    <path
      d="M32 8.5V19.5M32 19.5L26.8 14.3M32 19.5L37.2 14.3"
      stroke="#ffffff"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

/** Custom crisp SVG: Rupee banknote with bold red upward/outward arrow (Money Out / पैसा गया) */
const RupeeMoneyOutIcon: React.FC<{ className?: string }> = ({ className = 'w-11 h-11' }) => (
  <svg
    viewBox="0 0 64 64"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    {/* Banknote body */}
    <rect
      x="6"
      y="26"
      width="52"
      height="30"
      rx="6"
      fill="#ffffff"
      fillOpacity="0.95"
      stroke="currentColor"
      strokeWidth="2.5"
    />
    <rect
      x="11"
      y="31"
      width="42"
      height="20"
      rx="3"
      stroke="#dc2626"
      strokeOpacity="0.35"
      strokeWidth="1.5"
      strokeDasharray="3 2"
    />
    {/* Rupee symbol */}
    <text
      x="32"
      y="47"
      textAnchor="middle"
      fill="#b91c1c"
      fontSize="18"
      fontWeight="800"
      fontFamily="sans-serif"
    >
      ₹
    </text>
    {/* Bold red outward arrow pointing up away from the note */}
    <circle cx="32" cy="14" r="11" fill="#dc2626" stroke="#ffffff" strokeWidth="2.5" />
    <path
      d="M32 19.5V8.5M32 8.5L26.8 13.7M32 8.5L37.2 13.7"
      stroke="#ffffff"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

/** Friendly large illustration for empty state ("आज अभी कुछ नहीं बना") */
const EmptyHisabIllustration: React.FC<{ className?: string }> = ({ className = 'w-36 h-36' }) => (
  <svg
    viewBox="0 0 160 160"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <circle cx="80" cy="82" r="64" fill="#f1f5f9" />
    {/* Open blank register / notebook */}
    <rect
      x="34"
      y="38"
      width="92"
      height="86"
      rx="12"
      fill="#ffffff"
      stroke="#cbd5e1"
      strokeWidth="3.5"
    />
    <rect x="48" y="58" width="64" height="8" rx="4" fill="#e2e8f0" />
    <rect x="48" y="76" width="46" height="8" rx="4" fill="#e2e8f0" />
    <rect x="48" y="94" width="56" height="8" rx="4" fill="#f1f5f9" />
    {/* Soft circular sun/clock badge */}
    <circle cx="116" cy="44" r="18" fill="#fef3c7" stroke="#fbbf24" strokeWidth="3" />
    <path
      d="M116 35V44L122 48"
      stroke="#b45309"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

interface CardVisualTheme {
  surface: string;
  hoverSurface: string;
  border: string;
  iconBg: string;
  countBg: string;
  amountColor: string;
  titleColor: string;
  chevronColor: string;
  headerBg: string;
  headerText: string;
  rowAmountColor: string;
  renderIcon: (size?: 'card' | 'dialog') => React.ReactNode;
}

const CARD_THEMES: Record<AajKaHisabCategory, CardVisualTheme> = {
  sales: {
    surface: 'bg-blue-50/75',
    hoverSurface: 'hover:bg-blue-50',
    border: 'border-blue-200 hover:border-blue-400',
    iconBg: 'bg-blue-600 text-white',
    countBg: 'bg-blue-600 text-white',
    amountColor: 'text-blue-900',
    titleColor: 'text-blue-950',
    chevronColor: 'text-blue-700',
    headerBg: 'bg-blue-600',
    headerText: 'text-white',
    rowAmountColor: 'text-blue-800',
    renderIcon: (size = 'card') => (
      <ReceiptText className={size === 'card' ? 'w-11 h-11' : 'w-8 h-8'} strokeWidth={2.2} />
    ),
  },
  purchase: {
    surface: 'bg-blue-50/75',
    hoverSurface: 'hover:bg-blue-50',
    border: 'border-blue-200 hover:border-blue-400',
    iconBg: 'bg-blue-700 text-white',
    countBg: 'bg-blue-700 text-white',
    amountColor: 'text-blue-900',
    titleColor: 'text-blue-950',
    chevronColor: 'text-blue-800',
    headerBg: 'bg-blue-700',
    headerText: 'text-white',
    rowAmountColor: 'text-blue-800',
    renderIcon: (size = 'card') => (
      <ShoppingBag className={size === 'card' ? 'w-11 h-11' : 'w-8 h-8'} strokeWidth={2.2} />
    ),
  },
  moneyIn: {
    surface: 'bg-emerald-50/80',
    hoverSurface: 'hover:bg-emerald-50',
    border: 'border-emerald-200 hover:border-emerald-400',
    iconBg: 'bg-white border-2 border-emerald-300 text-emerald-700',
    countBg: 'bg-emerald-600 text-white',
    amountColor: 'text-emerald-900',
    titleColor: 'text-emerald-950',
    chevronColor: 'text-emerald-700',
    headerBg: 'bg-emerald-600',
    headerText: 'text-white',
    rowAmountColor: 'text-emerald-700',
    renderIcon: (size = 'card') => (
      <RupeeMoneyInIcon className={size === 'card' ? 'w-13 h-13' : 'w-10 h-10'} />
    ),
  },
  moneyOut: {
    surface: 'bg-rose-50/80',
    hoverSurface: 'hover:bg-rose-50',
    border: 'border-rose-200 hover:border-rose-400',
    iconBg: 'bg-white border-2 border-rose-300 text-rose-700',
    countBg: 'bg-rose-600 text-white',
    amountColor: 'text-rose-900',
    titleColor: 'text-rose-950',
    chevronColor: 'text-rose-700',
    headerBg: 'bg-rose-600',
    headerText: 'text-white',
    rowAmountColor: 'text-rose-700',
    renderIcon: (size = 'card') => (
      <RupeeMoneyOutIcon className={size === 'card' ? 'w-13 h-13' : 'w-10 h-10'} />
    ),
  },
};

const CARD_ORDER: AajKaHisabCategory[] = ['sales', 'purchase', 'moneyIn', 'moneyOut'];

export const TallyDashboardTab: React.FC<TallyDashboardTabProps> = ({
  snapshot,
  vouchers,
  connectivityState,
  isSyncing = false,
  onSyncNow,
}) => {
  const [selectedDay, setSelectedDay] = useState<AajKaHisabDay>('today');
  const [openCategory, setOpenCategory] = useState<AajKaHisabCategory | null>(null);

  // Default to Today (Asia/Kolkata) on mount
  useEffect(() => {
    setSelectedDay('today');
    setOpenCategory(null);
  }, []);

  // Close dialog on Escape key
  useEffect(() => {
    if (!openCategory) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenCategory(null);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [openCategory]);

  // Use the exact same Day Book voucher list already loaded by Tally Data View
  const sourceVouchers = useMemo(
    () => (Array.isArray(vouchers) ? vouchers : snapshot.vouchers || []),
    [vouchers, snapshot.vouchers]
  );

  const summary = useMemo(
    () =>
      computeAajKaHisabSummary({
        vouchers: sourceVouchers,
        day: selectedDay,
      }),
    [sourceVouchers, selectedDay]
  );

  const todayShort = useMemo(() => formatDayShortLabel(getKolkataDateOnly()), []);
  const yesterdayShort = useMemo(
    () => formatDayShortLabel(addDaysToIsoDate(getKolkataDateOnly(), -1)),
    []
  );

  const isOffline =
    connectivityState === 'offline' ||
    snapshot.connectivity === 'offline' ||
    (Boolean(snapshot.partialWarnings?.length) && sourceVouchers.length === 0);

  const lastUpdateIst = useMemo(
    () => formatOfflineTimestamp(snapshot.fetchedAt),
    [snapshot.fetchedAt]
  );

  const openCard: AajKaHisabCardSummary | null = openCategory
    ? summary.cards[openCategory]
    : null;
  const openTheme: CardVisualTheme | null = openCategory ? CARD_THEMES[openCategory] : null;

  return (
    <div
      className="p-4 sm:p-5 lg:p-6 space-y-4 sm:space-y-5 bg-slate-50/40"
      data-testid="tally-dashboard-tab"
    >
      {/* Offline Warning Banner */}
      {isOffline && (
        <div
          role="alert"
          data-testid="aaj-ka-hisab-offline-banner"
          className="rounded-2xl border-2 border-amber-400 bg-amber-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start sm:items-center gap-3.5">
            <div className="w-13 h-13 rounded-2xl bg-amber-500 text-white flex items-center justify-center shrink-0">
              <AlertTriangle className="w-8 h-8" strokeWidth={2.4} />
            </div>
            <div className="space-y-1">
              <p className="text-lg sm:text-2xl font-bold text-amber-950 leading-snug">
                {OFFLINE_BANNER_TEXT}
              </p>
              <p className="text-sm sm:text-base font-medium text-amber-900 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                <Clock className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
                {lastUpdateIst ? (
                  <>
                    <span>आख़िरी अपडेट:</span>
                    <span className="whitespace-nowrap font-semibold tabular-nums">
                      {lastUpdateIst}
                    </span>
                  </>
                ) : (
                  <span>अभी तक कोई अपडेट समय नहीं</span>
                )}
              </p>
            </div>
          </div>
          {onSyncNow && (
            <button
              type="button"
              data-testid="aaj-ka-hisab-retry-btn"
              onClick={onSyncNow}
              disabled={isSyncing}
              className="min-h-13 px-6 py-3 rounded-xl bg-amber-600 hover:bg-amber-700 active:scale-[0.98] disabled:opacity-60 text-white text-lg font-bold inline-flex items-center justify-center gap-2.5 cursor-pointer transition-transform duration-150 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-6 h-6 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>{isSyncing ? 'जुड़ रहे हैं...' : 'फिर कोशिश करें'}</span>
            </button>
          )}
        </div>
      )}

      {/* Top Row: ONLY "आज" and "कल" Big Date Buttons (+ optional refresh button if permitted) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div
          className="grid grid-cols-2 gap-3 w-full sm:w-auto sm:inline-flex"
          role="group"
          aria-label="तारीख चुनें"
        >
          <button
            type="button"
            data-testid="aaj-btn-today"
            aria-pressed={selectedDay === 'today'}
            onClick={() => {
              setSelectedDay('today');
              setOpenCategory(null);
            }}
            className={`min-h-15 sm:min-w-40 px-6 py-3 rounded-2xl border-2 text-xl font-bold flex flex-col items-center justify-center leading-tight cursor-pointer transition-transform duration-150 active:scale-[0.98] whitespace-nowrap ${
              selectedDay === 'today'
                ? 'bg-[#115e38] border-[#115e38] text-white'
                : 'bg-white border-slate-300 text-slate-800 hover:border-slate-400 hover:bg-slate-50'
            }`}
          >
            <span>आज</span>
            <span
              className={`text-sm font-medium mt-0.5 tabular-nums ${
                selectedDay === 'today' ? 'text-emerald-100' : 'text-slate-500'
              }`}
            >
              {todayShort}
            </span>
          </button>

          <button
            type="button"
            data-testid="aaj-btn-yesterday"
            aria-pressed={selectedDay === 'yesterday'}
            onClick={() => {
              setSelectedDay('yesterday');
              setOpenCategory(null);
            }}
            className={`min-h-15 sm:min-w-40 px-6 py-3 rounded-2xl border-2 text-xl font-bold flex flex-col items-center justify-center leading-tight cursor-pointer transition-transform duration-150 active:scale-[0.98] whitespace-nowrap ${
              selectedDay === 'yesterday'
                ? 'bg-[#115e38] border-[#115e38] text-white'
                : 'bg-white border-slate-300 text-slate-800 hover:border-slate-400 hover:bg-slate-50'
            }`}
          >
            <span>कल</span>
            <span
              className={`text-sm font-medium mt-0.5 tabular-nums ${
                selectedDay === 'yesterday' ? 'text-emerald-100' : 'text-slate-500'
              }`}
            >
              {yesterdayShort}
            </span>
          </button>
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-3">
          {lastUpdateIst && !isOffline && (
            <span className="text-sm font-medium text-slate-600 inline-flex items-center gap-1.5 tabular-nums">
              <Clock className="w-4 h-4 text-slate-400 shrink-0" />
              <span>{lastUpdateIst}</span>
            </span>
          )}
          {onSyncNow && !isOffline && (
            <button
              type="button"
              data-testid="dashboard-refresh-btn"
              onClick={onSyncNow}
              disabled={isSyncing}
              className="min-h-12 px-5 py-2.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 active:scale-[0.98] disabled:opacity-60 text-slate-800 text-base font-bold inline-flex items-center gap-2 cursor-pointer transition-transform duration-150 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-5 h-5 text-[#115e38] ${isSyncing ? 'animate-spin' : ''}`} />
              <span>{isSyncing ? 'अपडेट...' : 'ताज़ा करें'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Content: Either Big Hindi Headline + 4 Picture Cards, OR Big Empty State Picture */}
      {summary.totalCount === 0 ? (
        <div
          data-testid="aaj-ka-hisab-empty"
          className="rounded-3xl border border-slate-200 bg-white px-6 py-12 sm:py-16 flex flex-col items-center justify-center text-center space-y-5"
        >
          <EmptyHisabIllustration className="w-40 h-40 sm:w-44 sm:h-44" />
          <h2 className="text-3xl sm:text-4xl font-bold text-slate-900 tracking-tight">
            {summary.emptyText}
          </h2>
          <p className="text-lg text-slate-500 tabular-nums">
            {formatDayShortLabel(summary.targetDate)}
          </p>
        </div>
      ) : (
        <>
          {/* One Big Hindi Headline With Large Number */}
          <div
            data-testid="aaj-ka-hisab-headline"
            className="rounded-2xl border border-slate-200 bg-white px-5 py-4 sm:py-5 text-center"
          >
            <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 leading-snug tracking-tight flex flex-wrap items-center justify-center gap-x-3 gap-y-2">
              <span>{summary.dayLabel} Tally में</span>
              <span className="inline-flex items-center justify-center min-w-14 px-4 py-1 rounded-2xl bg-[#115e38] text-white text-3xl sm:text-4xl font-bold tabular-nums leading-none">
                {summary.totalCount.toLocaleString('en-IN')}
              </span>
              <span>{summary.totalCount === 1 ? 'चीज़ बनी' : 'चीज़ें बनीं'}</span>
            </h2>
          </div>

          {/* 4 Big Picture Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {CARD_ORDER.map((categoryId) => {
              const card = summary.cards[categoryId];
              const theme = CARD_THEMES[categoryId];
              return (
                <button
                  key={categoryId}
                  type="button"
                  data-testid={`aaj-card-${categoryId}`}
                  onClick={() => setOpenCategory(categoryId)}
                  className={`group w-full text-left rounded-3xl border-2 p-5 sm:p-6 flex flex-col justify-between gap-4 cursor-pointer transition-all duration-150 active:scale-[0.985] ${theme.surface} ${theme.hoverSurface} ${theme.border}`}
                >
                  <div className="flex items-start justify-between gap-4">
                    <div
                      className={`w-18 h-18 rounded-2xl flex items-center justify-center shrink-0 ${theme.iconBg}`}
                    >
                      {theme.renderIcon('card')}
                    </div>

                    <div
                      data-testid={`aaj-card-count-${categoryId}`}
                      className={`min-w-13 h-13 px-3.5 rounded-2xl flex items-center justify-center text-2xl sm:text-3xl font-bold tabular-nums shrink-0 ${theme.countBg}`}
                    >
                      {card.count.toLocaleString('en-IN')}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className={`text-2xl font-bold ${theme.titleColor}`}>
                      {card.label}
                    </div>
                    <div className="flex items-end justify-between gap-3">
                      <div
                        data-testid={`aaj-card-amount-${categoryId}`}
                        className={`text-3xl font-bold font-mono tabular-nums tracking-tight ${theme.amountColor}`}
                      >
                        {formatSimpleInr(card.totalAmount)}
                      </div>
                      <span
                        className={`inline-flex items-center justify-center w-10 h-10 rounded-full bg-white/95 ${theme.chevronColor} shrink-0 transition-transform duration-150 group-hover:translate-x-1`}
                        aria-hidden="true"
                      >
                        <ArrowRight className="w-5 h-5" strokeWidth={2.5} />
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </>
      )}

      {/* Large Entry List Dialog When Any Card Is Tapped */}
      {openCard && openTheme && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="aaj-dialog-title"
          data-testid={`aaj-dialog-${openCard.id}`}
          onClick={(e) => {
            if (e.target === e.currentTarget) setOpenCategory(null);
          }}
        >
          <div className="w-full sm:max-w-2xl max-h-[90vh] bg-white rounded-t-3xl sm:rounded-3xl overflow-hidden flex flex-col shadow-2xl">
            {/* Dialog Colored Header */}
            <div
              className={`px-5 sm:px-7 py-5 flex items-center justify-between gap-4 ${openTheme.headerBg} ${openTheme.headerText}`}
            >
              <div className="flex items-center gap-4 min-w-0">
                <div className="w-14 h-14 rounded-2xl bg-white/20 flex items-center justify-center shrink-0">
                  {openTheme.renderIcon('dialog')}
                </div>
                <div className="min-w-0">
                  <h3 id="aaj-dialog-title" className="text-2xl sm:text-3xl font-bold truncate">
                    {openCard.label}
                  </h3>
                  <p className="text-base sm:text-lg font-medium text-white/90 tabular-nums mt-0.5">
                    {summary.dayLabel} · {openCard.count.toLocaleString('en-IN')} ·{' '}
                    {formatSimpleInr(openCard.totalAmount)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                data-testid="aaj-dialog-close-btn"
                onClick={() => setOpenCategory(null)}
                aria-label="बंद करें"
                className="min-h-13 min-w-13 px-4 rounded-2xl bg-white text-slate-900 hover:bg-slate-100 active:scale-[0.97] text-base font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-transform duration-150 shrink-0"
              >
                <X className="w-6 h-6" strokeWidth={2.5} />
                <span className="hidden sm:inline">बंद करें</span>
              </button>
            </div>

            {/* Dialog Body: Simple Entry List */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-3 bg-slate-50">
              {openCard.entries.length === 0 ? (
                <div className="py-12 flex flex-col items-center text-center space-y-4">
                  <EmptyHisabIllustration className="w-32 h-32" />
                  <p className="text-2xl font-bold text-slate-800">{summary.emptyText}</p>
                </div>
              ) : (
                openCard.entries.map((entry) => (
                  <div
                    key={entry.id}
                    data-testid="aaj-entry-row"
                    className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0 space-y-1">
                        <div className="text-xl sm:text-2xl font-bold text-slate-950 leading-snug break-words">
                          {entry.partyName}
                        </div>
                        <div className="inline-flex items-center gap-1.5 text-base font-medium text-slate-500 tabular-nums">
                          <Clock className="w-4 h-4 shrink-0" />
                          <span>
                            {entry.timeLabel
                              ? entry.timeLabel
                              : formatDayShortLabel(entry.date)}
                          </span>
                        </div>
                      </div>
                      <div
                        className={`text-2xl sm:text-3xl font-bold font-mono tabular-nums shrink-0 ${openTheme.rowAmountColor}`}
                      >
                        {formatSimpleInr(entry.amount)}
                      </div>
                    </div>

                    <div className="pt-2.5 border-t border-slate-100 flex items-center gap-2 text-base font-medium text-slate-700">
                      <User className="w-5 h-5 text-slate-400 shrink-0" />
                      <span data-testid="aaj-entry-creator">
                        {formatCreatorLabel(entry.enteredBy)}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Big Bottom Close Button (especially easy on mobile) */}
            <div className="p-4 bg-white border-t border-slate-200">
              <button
                type="button"
                onClick={() => setOpenCategory(null)}
                className="w-full min-h-14 rounded-2xl bg-slate-900 hover:bg-slate-800 active:scale-[0.985] text-white text-xl font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-transform duration-150"
              >
                <X className="w-6 h-6" strokeWidth={2.5} />
                <span>बंद करें</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
