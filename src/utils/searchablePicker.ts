export interface SearchablePickerOption {
  value: string;
  label: string;
  code?: string;
  group?: string;
  subtitle?: string;
  meta?: string;
  searchText?: string;
  disabled?: boolean;
}

export const DEFAULT_PICKER_RENDER_LIMIT = 40;
export const PICKER_RENDER_STEP = 40;

/**
 * Lowercases text, trims ends, and collapses internal whitespace runs to a single space.
 */
export function normalizePickerText(raw: string): string {
  return String(raw ?? '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Builds a punctuation-relaxed version for matching codes like "SKU 0001" against "SKU-0001".
 */
function normalizeRelaxed(raw: string): string {
  return normalizePickerText(raw)
    .replace(/[-_/.·,:;()[\]]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildHaystack(option: SearchablePickerOption): {
  exact: string;
  relaxed: string;
  compact: string;
  codeNorm: string;
  labelNorm: string;
} {
  const parts = [
    option.label,
    option.code ?? '',
    option.group ?? '',
    option.subtitle ?? '',
    option.meta ?? '',
    option.searchText ?? '',
    option.value,
  ].join(' ');
  const exact = normalizePickerText(parts);
  const relaxed = normalizeRelaxed(parts);
  return {
    exact,
    relaxed,
    compact: relaxed.replace(/\s+/g, ''),
    codeNorm: normalizePickerText(option.code ?? ''),
    labelNorm: normalizePickerText(option.label),
  };
}

/**
 * Filters and ranks options by name (label), code, and group (plus subtitle/meta/searchText).
 * Case-insensitive and ignores extra spaces. Supports multi-word queries and relaxed code separators.
 */
export function filterPickerOptions(
  options: SearchablePickerOption[],
  query: string
): SearchablePickerOption[] {
  const normalizedQuery = normalizePickerText(query);
  if (!normalizedQuery) return options;

  const queryTokens = normalizedQuery.split(' ').filter(Boolean);
  const relaxedTokens = normalizeRelaxed(query).split(' ').filter(Boolean);
  const compactQuery = normalizeRelaxed(query).replace(/\s+/g, '');

  const scored: Array<{ option: SearchablePickerOption; score: number; index: number }> = [];

  for (let i = 0; i < options.length; i += 1) {
    const option = options[i];
    const h = buildHaystack(option);

    const matchesExactTokens = queryTokens.every((tok) => h.exact.includes(tok));
    const matchesRelaxedTokens =
      !matchesExactTokens && relaxedTokens.every((tok) => h.relaxed.includes(tok));
    const matchesCompact =
      !matchesExactTokens &&
      !matchesRelaxedTokens &&
      compactQuery.length >= 2 &&
      h.compact.includes(compactQuery);

    if (!matchesExactTokens && !matchesRelaxedTokens && !matchesCompact) continue;

    let score = 0;
    if (h.codeNorm && h.codeNorm === normalizedQuery) score += 100;
    else if (h.codeNorm && h.codeNorm.startsWith(normalizedQuery)) score += 60;
    else if (h.codeNorm && compactQuery && h.codeNorm.replace(/[^a-z0-9]/g, '') === compactQuery) score += 90;

    if (h.labelNorm === normalizedQuery) score += 95;
    else if (h.labelNorm.startsWith(normalizedQuery)) score += 50;
    else if (h.labelNorm.includes(normalizedQuery)) score += 25;

    if (matchesExactTokens) score += 10;
    else if (matchesRelaxedTokens) score += 5;

    scored.push({ option, score, index: i });
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.index - b.index;
  });

  return scored.map((entry) => entry.option);
}

/**
 * Slices a filtered option list so large master lists (e.g. 441 items) are never rendered all at once.
 */
export function getVisibleOptionSlice<T>(
  items: T[],
  limit: number
): { visible: T[]; hasMore: boolean; remaining: number } {
  const safeLimit = Math.max(8, limit);
  const visible = items.slice(0, safeLimit);
  const remaining = Math.max(0, items.length - visible.length);
  return {
    visible,
    hasMore: remaining > 0,
    remaining,
  };
}

/**
 * Computes the next highlighted index for ArrowDown / ArrowUp navigation.
 */
export function getNextActiveIndex(
  currentIndex: number,
  delta: number,
  total: number
): number {
  if (total <= 0) return -1;
  if (currentIndex < 0) return delta > 0 ? 0 : total - 1;
  const next = currentIndex + delta;
  if (next < 0) return total - 1;
  if (next >= total) return 0;
  return next;
}
