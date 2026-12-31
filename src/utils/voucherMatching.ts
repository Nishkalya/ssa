import { normalizeTallyDateToIso } from './tallyDataView';

export const DUPLICATE_TALLY_VOUCHER_MESSAGE = 'This invoice already exists in Tally';

const KNOWN_VOUCHER_PREFIX_REGEX = /^(?:inv|so|sj|po|grn)(?:[-/\s]+)/i;

/**
 * Strips leading ERP voucher prefixes (INV-, SO-, SJ-, PO-, GRN-, case-insensitive),
 * trims/collapses spaces, and removes leading zeros when the remaining value is purely numeric.
 */
export function normalizeVoucherNo(value?: string | null): string {
  let clean = String(value ?? '')
    .trim()
    .replace(/\s+/g, ' ');

  if (!clean) return '';

  // Repeatedly strip known leading prefixes (handles stacked forms like "INV-SO-201" -> "201")
  let previous = '';
  while (clean !== previous) {
    previous = clean;
    clean = clean.replace(KNOWN_VOUCHER_PREFIX_REGEX, '').trim();
  }

  // Remove leading zeros when the remaining voucher number is purely numeric
  if (/^\d+$/.test(clean)) {
    clean = clean.replace(/^0+(?=\d)/, '');
  }

  return clean.toLowerCase();
}

/**
 * Compares two voucher/invoice numbers after prefix stripping and trimming.
 * Strips leading zeros when both sides are numeric.
 */
export function voucherNumbersMatch(a?: string | null, b?: string | null): boolean {
  const normA = normalizeVoucherNo(a);
  const normB = normalizeVoucherNo(b);
  if (!normA || !normB) return false;
  return normA === normB;
}

/**
 * Normalizes a party / customer / vendor name for case- and whitespace-insensitive comparison.
 */
export function normalizePartyName(value?: string | null): string {
  return String(value ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

/**
 * Parses Tally amounts and quantities as positive numbers.
 * - Unsigned values are treated as positive.
 * - Signed Tally XML values (e.g. "-1250.50" or "-10 PCS") are normalized to positive magnitudes.
 * - Removes currency symbols, commas, and trailing units.
 */
export function parseTallyPositiveNumber(
  raw: string | number | null | undefined
): number {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? Math.abs(raw) : 0;
  }
  const text = String(raw ?? '').trim();
  if (!text) return 0;
  const cleaned = text.replace(/[,₹\s]/g, '').replace(/^(?:rs\.?|inr)/i, '');
  const match = cleaned.match(/[-+]?\d+(?:\.\d+)?/);
  if (!match) return 0;
  const parsed = Number(match[0]);
  return Number.isFinite(parsed) ? Math.abs(parsed) : 0;
}

/**
 * Parses a Tally debit/credit amount keeping a minus sign ONLY when Tally itself
 * explicitly provides one in a debit/credit field (or "Dr" suffix).
 */
export function parseTallySignedDebitCreditAmount(
  raw: string | number | null | undefined
): number {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : 0;
  }
  const text = String(raw ?? '').trim();
  if (!text) return 0;
  const cleaned = text.replace(/[,₹\s]/g, '').replace(/^(?:rs\.?|inr)/i, '');
  const match = cleaned.match(/([-+]?)\d+(?:\.\d+)?/);
  if (!match) return 0;
  const magnitude = parseTallyPositiveNumber(match[0]);
  if (match[1] === '-') return -magnitude;
  return magnitude;
}

export interface VoucherRefCandidate {
  voucherNo: string;
  date: string;
  partyName?: string;
  referenceTags?: Array<{ label: string; value: string }>;
}

/**
 * Finds an existing Tally/cloud voucher matching by normalized voucher number AND ISO date.
 * Used to detect duplicates before punching to Tally.
 */
export function findExistingTallyVoucher<T extends { voucherNo: string; date: string }>(
  local: VoucherRefCandidate,
  tallyVouchers: readonly T[]
): T | null {
  const localDate = normalizeTallyDateToIso(local.date);
  if (!localDate || tallyVouchers.length === 0) return null;

  const localNumbers = [
    local.voucherNo,
    ...(local.referenceTags || [])
      .filter((t) => t.label === 'SO' || t.label === 'INV' || t.label === 'DN')
      .map((t) => t.value),
  ];

  for (const tv of tallyVouchers) {
    if (normalizeTallyDateToIso(tv.date) !== localDate) continue;
    if (localNumbers.some((candidate) => voucherNumbersMatch(candidate, tv.voucherNo))) {
      return tv;
    }
  }

  return null;
}

/**
 * Matches a Tally/cloud voucher strictly by:
 * 1. Normalized voucher number (prefix & leading zeros stripped when numeric)
 * 2. Normalized party name (case- and extra-space-insensitive)
 * 3. Normalized ISO date (YYYY-MM-DD)
 * Never matches by voucher number alone.
 */
export function findMatchedTallyVoucher<
  T extends { voucherNo: string; partyName: string; date: string }
>(local: VoucherRefCandidate & { partyName: string }, tallyVouchers: readonly T[]): T | null {
  const localDate = normalizeTallyDateToIso(local.date);
  const localParty = normalizePartyName(local.partyName);
  if (!localDate || !localParty || tallyVouchers.length === 0) return null;

  const localNumbers = [
    local.voucherNo,
    ...(local.referenceTags || [])
      .filter((t) => t.label === 'SO' || t.label === 'INV' || t.label === 'DN')
      .map((t) => t.value),
  ];

  for (const tv of tallyVouchers) {
    if (normalizeTallyDateToIso(tv.date) !== localDate) continue;
    if (normalizePartyName(tv.partyName) !== localParty) continue;
    if (localNumbers.some((candidate) => voucherNumbersMatch(candidate, tv.voucherNo))) {
      return tv;
    }
  }

  return null;
}
