import { ItemRecord } from '../types/itemManagement';
import { PartyRecord } from '../types/partyManagement';
import { ERPUser } from '../types/erp';
import { syncErpStoreToSupabase } from '../lib/supabase';
import {
  TALLY_OFFLINE_MESSAGE,
  TallyMasterScanListSummary,
  TallyMasterScanResponse,
  mergeTallyPartiesByGuid,
  mergeTallyStockItemsByGuid,
} from './tallyMasterScanEngine';

export interface TallyMasterScanExecutionResult {
  ok: boolean;
  offline: boolean;
  error?: string;
  companyName?: string;
  updatedItems: ItemRecord[];
  updatedParties: PartyRecord[];
  itemsSaved: boolean;
  partiesSaved: boolean;
  itemsSummary: TallyMasterScanListSummary;
  partiesSummary: TallyMasterScanListSummary;
  combinedSummary: TallyMasterScanListSummary;
}

const EMPTY_SUMMARY: TallyMasterScanListSummary = {
  found: 0,
  created: 0,
  updated: 0,
  errors: 0,
  errorDetails: [],
};

/**
 * Executes a strictly read-only Tally master scan via `/api/tally/scan-masters`,
 * matches incoming records by Tally GUID (zero duplicates, zero deletes),
 * and persists each list atomically to the unified live ERP keys
 * (`ssa_items` + `ssa_erp_store['ssa_items_list']` and
 *  `ssa_parties` + `ssa_erp_store['ssa_parties_list']`).
 *
 * When Tally is unreachable/offline, nothing is written to Supabase or localStorage.
 */
export async function scanAndImportTallyMasters(params: {
  scope: 'both' | 'items' | 'parties';
  currentItems: ItemRecord[];
  currentParties: PartyRecord[];
  actor?: string;
  user?: Pick<ERPUser, 'id' | 'role'> | null;
  onProgress?: (progress: number, statusText: string) => void;
}): Promise<TallyMasterScanExecutionResult> {
  const { scope, currentItems, currentParties, actor, user, onProgress } = params;

  onProgress?.(12, 'Checking TallyPrime connection (read-only)...');

  let scanData: TallyMasterScanResponse | null = null;
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (user?.role) headers['X-ERP-User-Role'] = user.role;
    if (user?.id) headers['X-ERP-User-Id'] = user.id;

    const response = await fetch('/api/tally/scan-masters', {
      method: 'POST',
      headers,
      body: JSON.stringify({ scope, actor: actor || 'Admin' }),
    });
    if (!response.ok) {
      let errMsg = TALLY_OFFLINE_MESSAGE;
      if (response.status === 403) {
        try {
          const errJson = (await response.json()) as { error?: string };
          errMsg = errJson?.error || 'Permission denied: you do not have permission to import Tally masters.';
        } catch {
          errMsg = 'Permission denied: you do not have permission to import Tally masters.';
        }
      }
      return {
        ok: false,
        offline: response.status !== 403,
        error: errMsg,
        updatedItems: currentItems,
        updatedParties: currentParties,
        itemsSaved: false,
        partiesSaved: false,
        itemsSummary: { ...EMPTY_SUMMARY },
        partiesSummary: { ...EMPTY_SUMMARY },
        combinedSummary: { ...EMPTY_SUMMARY },
      };
    }
    scanData = (await response.json()) as TallyMasterScanResponse;
  } catch {
    return {
      ok: false,
      offline: true,
      error: TALLY_OFFLINE_MESSAGE,
      updatedItems: currentItems,
      updatedParties: currentParties,
      itemsSaved: false,
      partiesSaved: false,
      itemsSummary: { ...EMPTY_SUMMARY },
      partiesSummary: { ...EMPTY_SUMMARY },
      combinedSummary: { ...EMPTY_SUMMARY },
    };
  }

  if (!scanData || !scanData.ok || scanData.offline) {
    return {
      ok: false,
      offline: true,
      error: scanData?.error || TALLY_OFFLINE_MESSAGE,
      companyName: scanData?.companyName,
      updatedItems: currentItems,
      updatedParties: currentParties,
      itemsSaved: false,
      partiesSaved: false,
      itemsSummary: { ...EMPTY_SUMMARY },
      partiesSummary: { ...EMPTY_SUMMARY },
      combinedSummary: { ...EMPTY_SUMMARY },
    };
  }

  let nextItems = currentItems;
  let nextParties = currentParties;
  let itemsSaved = false;
  let partiesSaved = false;
  let itemsSummary: TallyMasterScanListSummary = { ...EMPTY_SUMMARY };
  let partiesSummary: TallyMasterScanListSummary = { ...EMPTY_SUMMARY };

  // 1. Atomic transaction for Stock Items list
  if (scope === 'both' || scope === 'items') {
    onProgress?.(45, `Matching ${scanData.stockItems.length} Tally stock item(s) by GUID...`);
    const itemMerge = mergeTallyStockItemsByGuid(currentItems, scanData.stockItems || []);
    itemsSummary = {
      ...itemMerge.summary,
      errorDetails: [...itemMerge.summary.errorDetails],
    };

    if (itemMerge.changedRecords.length > 0) {
      onProgress?.(62, `Saving ${itemMerge.changedRecords.length} stock item(s) to ERP database...`);
      const saveRes = await syncErpStoreToSupabase('ssa_items_list', itemMerge.nextItems, {
        changedRecords: itemMerge.changedRecords,
      });
      if (!saveRes.ok) {
        itemsSummary.errors += 1;
        itemsSummary.errorDetails.push(
          `Stock items save failed: ${saveRes.error || 'Database error'}`
        );
      } else {
        nextItems = itemMerge.nextItems;
        itemsSaved = true;
      }
    } else {
      nextItems = itemMerge.nextItems;
      itemsSaved = true;
    }
  }

  // 2. Atomic transaction for Parties list (Sundry Debtors & Sundry Creditors)
  if (scope === 'both' || scope === 'parties') {
    onProgress?.(78, `Matching ${scanData.parties.length} Tally party ledger(s) by GUID...`);
    const partyMerge = mergeTallyPartiesByGuid(currentParties, scanData.parties || []);
    partiesSummary = {
      ...partyMerge.summary,
      errorDetails: [...partyMerge.summary.errorDetails],
    };

    if (partyMerge.changedRecords.length > 0) {
      onProgress?.(90, `Saving ${partyMerge.changedRecords.length} party record(s) to ERP database...`);
      const saveRes = await syncErpStoreToSupabase('ssa_parties_list', partyMerge.nextParties, {
        changedRecords: partyMerge.changedRecords,
      });
      if (!saveRes.ok) {
        partiesSummary.errors += 1;
        partiesSummary.errorDetails.push(
          `Parties save failed: ${saveRes.error || 'Database error'}`
        );
      } else {
        nextParties = partyMerge.nextParties;
        partiesSaved = true;
      }
    } else {
      nextParties = partyMerge.nextParties;
      partiesSaved = true;
    }
  }

  onProgress?.(100, 'Tally master scan completed.');

  const combinedSummary: TallyMasterScanListSummary = {
    found: itemsSummary.found + partiesSummary.found,
    created: itemsSummary.created + partiesSummary.created,
    updated: itemsSummary.updated + partiesSummary.updated,
    errors: itemsSummary.errors + partiesSummary.errors,
    errorDetails: [...itemsSummary.errorDetails, ...partiesSummary.errorDetails],
  };

  return {
    ok: true,
    offline: false,
    companyName: scanData.companyName,
    updatedItems: nextItems,
    updatedParties: nextParties,
    itemsSaved,
    partiesSaved,
    itemsSummary,
    partiesSummary,
    combinedSummary,
  };
}
