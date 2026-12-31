import { TallyDayBookVoucherItem } from '../types/tallyDataView';
import {
  addDaysToIsoDate,
  getKolkataDateOnly,
  isPaymentVoucherType,
  isPurchaseVoucherType,
  isReceiptVoucherType,
  isSalesVoucherType,
  normalizeTallyDateToIso,
} from './tallyDashboard';

export type AajKaHisabDay = 'today' | 'yesterday';

export type AajKaHisabCategory = 'sales' | 'purchase' | 'moneyIn' | 'moneyOut';

export const MISSING_CREATOR_TEXT = 'टैली से नाम उपलब्ध नहीं';
export const OFFLINE_BANNER_TEXT = 'टैली से जुड़ नहीं पा रहे, पुराना डेटा दिख रहा है';

export interface AajKaHisabEntry {
  id: string;
  category: AajKaHisabCategory;
  voucherNumber: string;
  partyName: string;
  amount: number;
  date: string; // YYYY-MM-DD
  timeLabel: string; // formatted time if Tally provided it, otherwise ''
  enteredBy: string; // trimmed creator name or ''
}

export interface AajKaHisabCardSummary {
  id: AajKaHisabCategory;
  label: string;
  count: number;
  totalAmount: number;
  entries: AajKaHisabEntry[];
}

export interface AajKaHisabSummary {
  day: AajKaHisabDay;
  dayLabel: 'आज' | 'कल';
  targetDate: string; // YYYY-MM-DD in Asia/Kolkata
  totalCount: number;
  headlineText: string;
  emptyText: string;
  cards: Record<AajKaHisabCategory, AajKaHisabCardSummary>;
}

function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function normalizeKey(str?: string | null): string {
  return String(str || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function formatAajKaHisabHeadline(day: AajKaHisabDay, count: number): string {
  const safeCount = Math.max(0, Math.floor(Number(count) || 0));
  if (safeCount === 0) {
    return day === 'today' ? 'आज अभी कुछ नहीं बना' : 'कल कुछ नहीं बना';
  }
  const dayWord = day === 'today' ? 'आज' : 'कल';
  if (safeCount === 1) {
    return `${dayWord} Tally में 1 चीज़ बनी`;
  }
  return `${dayWord} Tally में ${safeCount.toLocaleString('en-IN')} चीज़ें बनीं`;
}

export function formatCreatorLabel(enteredBy?: string | null): string {
  const clean = String(enteredBy || '').trim();
  if (!clean) return MISSING_CREATOR_TEXT;
  return `किसने बनाया: ${clean}`;
}

export function formatSimpleInr(amount: number): string {
  const safe = Math.abs(Number(amount) || 0);
  const hasPaise = Math.abs(safe - Math.round(safe)) >= 0.01;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: hasPaise ? 2 : 0,
    maximumFractionDigits: hasPaise ? 2 : 0,
  }).format(safe);
}

export function formatDayShortLabel(isoDate: string): string {
  const norm = normalizeTallyDateToIso(isoDate);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(norm)) return isoDate;
  const [y, m, d] = norm.split('-').map((n) => parseInt(n, 10));
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
}

export function formatOfflineTimestamp(iso?: string | null): string {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  try {
    return dt.toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
  } catch {
    return dt.toLocaleString('en-IN');
  }
}

export function formatVoucherTimeLabel(rawTime?: string | null): string {
  const trimmed = String(rawTime || '').trim();
  if (!trimmed) return '';
  // Match HH:mm or HH:mm:ss (24h)
  const hhmm = trimmed.match(/^(\d{1,2}):(\d{2})(?::\d{2})?(?:\s*([AaPp][Mm]))?$/);
  if (hhmm) {
    let hour = parseInt(hhmm[1], 10);
    const min = hhmm[2];
    const meridiem = hhmm[3]?.toUpperCase();
    if (meridiem === 'PM' && hour < 12) hour += 12;
    if (meridiem === 'AM' && hour === 12) hour = 0;
    if (hour >= 0 && hour <= 23) {
      const displayHour = hour % 12 === 0 ? 12 : hour % 12;
      const suffix = hour >= 12 ? 'PM' : 'AM';
      return `${displayHour}:${min} ${suffix}`;
    }
  }
  return trimmed;
}

export function classifyVoucherForAajKaHisab(
  voucherType?: string
): AajKaHisabCategory | null {
  if (isSalesVoucherType(voucherType)) return 'sales';
  if (isPurchaseVoucherType(voucherType)) return 'purchase';
  if (isReceiptVoucherType(voucherType)) return 'moneyIn';
  if (isPaymentVoucherType(voucherType)) return 'moneyOut';
  return null;
}

/**
 * Computes the 4-card "Aaj Ka Hisab" (Today at a Glance) summary strictly from
 * the Day Book voucher list already loaded by Tally Data View.
 */
export function computeAajKaHisabSummary(params: {
  vouchers: TallyDayBookVoucherItem[];
  day: AajKaHisabDay;
  now?: Date;
}): AajKaHisabSummary {
  const { vouchers = [], day, now = new Date() } = params;
  const todayIso = getKolkataDateOnly(now);
  const targetDate = day === 'today' ? todayIso : addDaysToIsoDate(todayIso, -1);
  const dayLabel: 'आज' | 'कल' = day === 'today' ? 'आज' : 'कल';

  const cards: Record<AajKaHisabCategory, AajKaHisabCardSummary> = {
    sales: {
      id: 'sales',
      label: 'बिक्री का बिल',
      count: 0,
      totalAmount: 0,
      entries: [],
    },
    purchase: {
      id: 'purchase',
      label: 'खरीद का बिल',
      count: 0,
      totalAmount: 0,
      entries: [],
    },
    moneyIn: {
      id: 'moneyIn',
      label: 'पैसा आया',
      count: 0,
      totalAmount: 0,
      entries: [],
    },
    moneyOut: {
      id: 'moneyOut',
      label: 'पैसा गया',
      count: 0,
      totalAmount: 0,
      entries: [],
    },
  };

  const seenKeys = new Set<string>();

  for (const v of vouchers) {
    if (!v || v.isCancelled) continue;
    const normDate = normalizeTallyDateToIso(v.date);
    if (!normDate || normDate !== targetDate) continue;

    const category = classifyVoucherForAajKaHisab(v.voucherType);
    if (!category) continue;

    const amount = Math.abs(Number(v.amount) || 0);
    const dedupeKey = [
      normDate,
      category,
      normalizeKey(v.voucherNumber || v.reference || ''),
      normalizeKey(v.partyName || ''),
      amount.toFixed(2),
      v.id || '',
    ].join('|');

    if (seenKeys.has(dedupeKey)) continue;
    seenKeys.add(dedupeKey);

    const entry: AajKaHisabEntry = {
      id: v.id || `${category}-${normDate}-${cards[category].entries.length + 1}`,
      category,
      voucherNumber: String(v.voucherNumber || v.reference || '').trim(),
      partyName: String(v.partyName || 'नाम नहीं मिला').trim() || 'नाम नहीं मिला',
      amount: round2(amount),
      date: normDate,
      timeLabel: formatVoucherTimeLabel(v.voucherTime),
      enteredBy: String(v.enteredBy || '').trim(),
    };

    const card = cards[category];
    card.entries.push(entry);
    card.count += 1;
    card.totalAmount = round2(card.totalAmount + entry.amount);
  }

  const totalCount =
    cards.sales.count +
    cards.purchase.count +
    cards.moneyIn.count +
    cards.moneyOut.count;

  return {
    day,
    dayLabel,
    targetDate,
    totalCount,
    headlineText: formatAajKaHisabHeadline(day, totalCount),
    emptyText: day === 'today' ? 'आज अभी कुछ नहीं बना' : 'कल कुछ नहीं बना',
    cards,
  };
}
