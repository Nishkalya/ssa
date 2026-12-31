import {
  BillingVoucherLineItem,
  CloudErpConnectionConfig,
  CloudErpVoucherRecord,
  CloudSyncRoutingMode,
  SyncDiagnosticCode,
  TallyConnectionDiagnostic,
  TallyVoucherCategory,
} from '../types/billingTally';
import { normalizeIsoDate } from './paymentLedger';
import { parseTallyPositiveNumber } from './voucherMatching';

export const SHOBHIT_ENTERPRISES_TALLY_PROFILE: CloudErpConnectionConfig = {
  connected: false,
  providerName: 'Shobhit TallyCloud',
  endpointUrl: 'https://shobhit.tallycloud.in',
  tallyCompanyName: 'Shobhit Enterprises',
  tallyEndpointUrl: 'http://103.49.124.156:9472',
  serverName: 'WIN-1RM12NA6Q6E',
  serverIp: '103.49.124.156',
  odbcPort: 9472,
  gatewayAddress: '103.49.124.155:20210',
  dataPath: 'D:\\clients\\ShobhitEnterprises\\FileManager\\Data',
  routingMode: 'server-proxy',
  syncSource: 'tally-xml-9000',
  lastError: null,
  lastDiagnosticCode: null,
};

export function isLegacyShobhitEndpoint(rawUrl?: string | null): boolean {
  const normalized = String(rawUrl || '')
    .trim()
    .toLowerCase()
    .replace(/\/+$/, '');
  return (
    normalized === 'http://103.49.124.155:9000' ||
    normalized === 'https://103.49.124.155:9000' ||
    normalized === '103.49.124.155:9000' ||
    normalized === 'http://103.49.124.155:9472' ||
    normalized === 'https://103.49.124.155:9472' ||
    normalized === '103.49.124.155:9472' ||
    normalized === 'http://103.49.124.155' ||
    normalized === 'https://103.49.124.155' ||
    normalized === '103.49.124.155' ||
    normalized === 'http://103.49.124.156:9000' ||
    normalized === 'https://103.49.124.156:9000' ||
    normalized === '103.49.124.156:9000' ||
    normalized === 'http://103.49.124.156' ||
    normalized === 'https://103.49.124.156' ||
    normalized === '103.49.124.156'
  );
}

/**
 * Normalizes user-typed host/URL inputs (e.g. "103.49.124.156:9472" or "shobhit.tallycloud.in")
 * by prepending the expected http:// or https:// scheme when omitted.
 */
export function normalizeConnectorUrlInput(
  rawUrl: string | null | undefined,
  defaultProtocol: 'http:' | 'https:' = 'http:'
): string {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed.replace(/\/+$/, '');
  }
  return `${defaultProtocol}//${trimmed.replace(/^\/+/, '').replace(/\/+$/, '')}`;
}

/**
 * Detects whether a URL points to a TallyCloud TSPlus/HTML5 remote desktop portal
 * (which serves a browser login page rather than a JSON voucher REST API).
 */
export function isTallyCloudWebPortalUrl(rawUrl?: string | null): boolean {
  const normalized = normalizeConnectorUrlInput(rawUrl, 'https:');
  if (!normalized) return false;
  try {
    const parsed = new URL(normalized);
    const host = parsed.hostname.toLowerCase();
    const path = parsed.pathname.toLowerCase().replace(/\/+$/, '');
    const isTallyCloudHost = host === 'tallycloud.in' || host.endsWith('.tallycloud.in');
    if (!isTallyCloudHost) return false;
    return path === '' || path.endsWith('.html') || path.startsWith('/software');
  } catch {
    return false;
  }
}

export function migrateLegacyShobhitConfig(
  raw: Partial<CloudErpConnectionConfig> | null | undefined
): { config: CloudErpConnectionConfig; migrated: boolean } {
  const merged: CloudErpConnectionConfig = {
    ...SHOBHIT_ENTERPRISES_TALLY_PROFILE,
    ...(raw || {}),
  };
  let migrated = false;

  if (!merged.tallyEndpointUrl?.trim() || isLegacyShobhitEndpoint(merged.tallyEndpointUrl)) {
    if (merged.tallyEndpointUrl !== SHOBHIT_ENTERPRISES_TALLY_PROFILE.tallyEndpointUrl) {
      migrated = true;
    }
    merged.tallyEndpointUrl = SHOBHIT_ENTERPRISES_TALLY_PROFILE.tallyEndpointUrl;
    merged.serverIp = SHOBHIT_ENTERPRISES_TALLY_PROFILE.serverIp;
    merged.odbcPort = SHOBHIT_ENTERPRISES_TALLY_PROFILE.odbcPort;
  }

  if (merged.serverIp?.trim() === '103.49.124.155') {
    merged.serverIp = SHOBHIT_ENTERPRISES_TALLY_PROFILE.serverIp;
    migrated = true;
  }

  if (merged.odbcPort === 9000) {
    merged.odbcPort = SHOBHIT_ENTERPRISES_TALLY_PROFILE.odbcPort;
    migrated = true;
  }

  if (!merged.gatewayAddress?.trim() || merged.gatewayAddress.trim() === '103.49.124.156:20210') {
    if (merged.gatewayAddress !== SHOBHIT_ENTERPRISES_TALLY_PROFILE.gatewayAddress) {
      migrated = true;
    }
    merged.gatewayAddress = SHOBHIT_ENTERPRISES_TALLY_PROFILE.gatewayAddress;
  }

  if (
    merged.syncSource === 'cloud-json-api' &&
    isTallyCloudWebPortalUrl(merged.endpointUrl) &&
    Boolean(merged.tallyEndpointUrl?.trim())
  ) {
    merged.syncSource = 'tally-xml-9000';
    migrated = true;
  }

  return { config: merged, migrated };
}

function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function escapeXml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function decodeXmlEntities(raw: string): string {
  return String(raw || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)));
}

/**
 * Builds a TallyPrime XML Export request to fetch Purchase, Sales, and Debit Note vouchers
 * directly from TallyPrime Client/Server & ODBC port 9472.
 */
export function buildTallyVoucherExportRequestXml(companyName: string): string {
  const safeCompany = escapeXml(companyName.trim() || 'Shobhit Enterprises');
  return `<?xml version="1.0" encoding="UTF-8"?>
<ENVELOPE>
  <HEADER>
    <VERSION>1</VERSION>
    <TALLYREQUEST>Export</TALLYREQUEST>
    <TYPE>Collection</TYPE>
    <ID>ERPReconciliationVouchers</ID>
  </HEADER>
  <BODY>
    <DESC>
      <STATICVARIABLES>
        <SVCURRENTCOMPANY>${safeCompany}</SVCURRENTCOMPANY>
        <SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>
      </STATICVARIABLES>
      <TDL>
        <TDLMESSAGE>
          <COLLECTION NAME="ERPReconciliationVouchers" ISMODIFY="No">
            <TYPE>Voucher</TYPE>
            <FETCH>DATE, VOUCHERTYPENAME, VOUCHERNUMBER, REFERENCE, PARTYLEDGERNAME, PARTYGSTIN, AMOUNT, ALLLEDGERENTRIES.LEDGERNAME, ALLLEDGERENTRIES.AMOUNT</FETCH>
          </COLLECTION>
        </TDLMESSAGE>
      </TDL>
    </DESC>
  </BODY>
</ENVELOPE>`;
}

/**
 * Builds a lightweight TallyPrime XML ping request (List of Companies) to verify port 9472 health.
 */
export function buildTallyPingRequestXml(): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<ENVELOPE>
  <HEADER>
    <VERSION>1</VERSION>
    <TALLYREQUEST>Export</TALLYREQUEST>
    <TYPE>Collection</TYPE>
    <ID>List of Companies</ID>
  </HEADER>
  <BODY>
    <DESC>
      <STATICVARIABLES>
        <SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>
      </STATICVARIABLES>
    </DESC>
  </BODY>
</ENVELOPE>`;
}

/**
 * Recognizes TallyPrime's native HTTP GET / liveness banner:
 * `<RESPONSE>TallyPrime Server is Running</RESPONSE>`.
 */
export function isTallyRunningBanner(bodyText: string): boolean {
  return /<RESPONSE>\s*Tally(?:Prime)?\s+Server\s+is\s+Running\s*<\/RESPONSE>/i.test(
    String(bodyText || '')
  );
}

/**
 * Extracts loaded company names from TallyPrime's `List of Companies` XML response.
 */
export function parseTallyCompanyListXml(xmlText: string): string[] {
  if (!xmlText || typeof xmlText !== 'string') return [];
  const companies: string[] = [];
  const seen = new Set<string>();

  const addCompany = (raw: string) => {
    const cleaned = decodeXmlEntities(String(raw || '').trim());
    if (!cleaned) return;
    const key = cleaned.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      companies.push(cleaned);
    }
  };

  // Match <COMPANY NAME="...">...</COMPANY> blocks
  const companyBlockRegex = /<COMPANY\b([^>]*)>([\s\S]*?)<\/COMPANY>/gi;
  let match: RegExpExecArray | null;
  while ((match = companyBlockRegex.exec(xmlText)) !== null) {
    const attrs = match[1] || '';
    const inner = match[2] || '';
    const attrNameMatch = attrs.match(/\bNAME="([^"]+)"/i);
    const innerName = extractXmlTag(inner, 'NAME');
    if (attrNameMatch?.[1]) addCompany(attrNameMatch[1]);
    else if (innerName) addCompany(innerName);
  }

  // Fallback for <COMPANYNAME>...</COMPANYNAME> or <SVCURRENTCOMPANY>
  if (companies.length === 0) {
    const companyNameRegex = /<COMPANYNAME\b[^>]*>([\s\S]*?)<\/COMPANYNAME>/gi;
    while ((match = companyNameRegex.exec(xmlText)) !== null) {
      addCompany(match[1]);
    }
  }

  return companies;
}

function extractXmlTag(block: string, tagName: string): string {
  const re = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const m = block.match(re);
  return m ? decodeXmlEntities(m[1].trim()) : '';
}

function parseTallyCompactDate(raw: string): string {
  const trimmed = raw.trim();
  if (/^\d{8}$/.test(trimmed)) {
    return `${trimmed.slice(0, 4)}-${trimmed.slice(4, 6)}-${trimmed.slice(6, 8)}`;
  }
  return normalizeIsoDate(trimmed);
}

/**
 * Parses TallyPrime XML Export responses (<VOUCHER> blocks) into normalized CloudErpVoucherRecord[].
 */
export function parseTallyXmlVouchers(xmlText: string): CloudErpVoucherRecord[] {
  if (!xmlText || typeof xmlText !== 'string') return [];
  const voucherRegex = /<VOUCHER\b[^>]*>([\s\S]*?)<\/VOUCHER>/gi;
  const nowIso = new Date().toISOString();
  const records: CloudErpVoucherRecord[] = [];
  let match: RegExpExecArray | null;
  let index = 0;

  while ((match = voucherRegex.exec(xmlText)) !== null) {
    index += 1;
    const block = match[1];
    const rawType = extractXmlTag(block, 'VOUCHERTYPENAME').toLowerCase();
    let category: TallyVoucherCategory | null = null;
    if (rawType.includes('purchase')) category = 'Purchase Bill';
    else if (rawType.includes('sale')) category = 'Sales Invoice';
    else if (rawType.includes('debit')) category = 'Debit Note';
    if (!category) continue;

    const voucherNo =
      extractXmlTag(block, 'VOUCHERNUMBER') || extractXmlTag(block, 'REFERENCE');
    if (!voucherNo) continue;

    const partyName = extractXmlTag(block, 'PARTYLEDGERNAME') || 'Unknown Party';
    const partyGstin = extractXmlTag(block, 'PARTYGSTIN') || undefined;
    const sourceRef = extractXmlTag(block, 'REFERENCE') || voucherNo;
    const rawDate = extractXmlTag(block, 'DATE');
    const date = rawDate ? parseTallyCompactDate(rawDate) : nowIso.slice(0, 10);

    // Inspect ledger entries to extract Party total & GST components accurately
    const ledgerEntryRegex = /<ALLLEDGERENTRIES\.LIST\b[^>]*>([\s\S]*?)<\/ALLLEDGERENTRIES\.LIST>/gi;
    let entryMatch: RegExpExecArray | null;
    let partyTotal = 0;
    let gstAmount = 0;
    let baseSubtotal = 0;

    while ((entryMatch = ledgerEntryRegex.exec(block)) !== null) {
      const entry = entryMatch[1];
      const ledgerName = extractXmlTag(entry, 'LEDGERNAME');
      const amt = parseTallyPositiveNumber(extractXmlTag(entry, 'AMOUNT'));
      const lowerLedger = ledgerName.toLowerCase();

      if (lowerLedger === partyName.toLowerCase()) {
        partyTotal = Math.max(partyTotal, amt);
      } else if (
        lowerLedger.includes('cgst') ||
        lowerLedger.includes('sgst') ||
        lowerLedger.includes('igst') ||
        lowerLedger.includes('gst')
      ) {
        gstAmount += amt;
      } else if (amt > 0) {
        baseSubtotal += amt;
      }
    }

    const fallbackAmount = parseTallyPositiveNumber(extractXmlTag(block, 'AMOUNT'));
    const totalAmount = round2(partyTotal || fallbackAmount || baseSubtotal + gstAmount);
    const roundedGst = round2(gstAmount);
    const subtotal = round2(baseSubtotal || Math.max(0, totalAmount - roundedGst));

    // Extract optional inventory line items when returned by Tally XML for item/qty/rate checks
    const invRegex =
      /<(?:ALLINVENTORYENTRIES|INVENTORYENTRIES)\.LIST\b[^>]*>([\s\S]*?)<\/(?:ALLINVENTORYENTRIES|INVENTORYENTRIES)\.LIST>/gi;
    const lineItems: BillingVoucherLineItem[] = [];
    let invMatch: RegExpExecArray | null;
    let invIdx = 0;
    while ((invMatch = invRegex.exec(block)) !== null) {
      const invBlock = invMatch[1];
      const itemName = extractXmlTag(invBlock, 'STOCKITEMNAME');
      if (!itemName) continue;
      invIdx += 1;
      const qtyRaw =
        extractXmlTag(invBlock, 'BILLEDQTY') || extractXmlTag(invBlock, 'ACTUALQTY');
      const uomMatch = qtyRaw.match(/[A-Za-z]+$/);
      const quantity = parseTallyPositiveNumber(qtyRaw);
      const rate = parseTallyPositiveNumber(extractXmlTag(invBlock, 'RATE'));
      const amount = round2(
        parseTallyPositiveNumber(extractXmlTag(invBlock, 'AMOUNT')) || quantity * rate
      );
      lineItems.push({
        id: `tally-xml-${index}-${voucherNo}-line-${invIdx}`,
        itemName,
        uom: uomMatch ? uomMatch[0].toUpperCase() : 'PCS',
        quantity,
        rate,
        taxableAmount: amount,
        gstPercent: 0,
        gstAmount: 0,
        lineTotal: amount,
      });
    }

    records.push({
      id: `tally-xml-${index}-${voucherNo}`,
      voucherNo,
      category,
      date,
      partyName,
      partyGstin,
      sourceRef,
      subtotal,
      gstAmount: roundedGst,
      totalAmount,
      syncedAt: nowIso,
      ...(lineItems.length > 0 ? { lineItems } : {}),
    });
  }

  return records;
}

/**
 * Parses TallyPrime XML import response (<RESPONSE> / <CREATED> / <ALTERED> / <LINEERROR>).
 */
export function parseTallyImportResponse(xmlText: string): {
  ok: boolean;
  created: number;
  altered: number;
  errors: number;
  lineError?: string;
} {
  const created = parseInt(extractXmlTag(xmlText, 'CREATED') || '0', 10) || 0;
  const altered = parseInt(extractXmlTag(xmlText, 'ALTERED') || '0', 10) || 0;
  const errors = parseInt(extractXmlTag(xmlText, 'ERRORS') || '0', 10) || 0;
  const lineError = extractXmlTag(xmlText, 'LINEERROR') || undefined;
  const ok = !lineError && errors === 0 && (created > 0 || altered > 0 || /<RESPONSE>/i.test(xmlText));
  return { ok, created, altered, errors, lineError };
}

/**
 * Detects if a response body is an HTML web portal page (e.g., TallyCloud RDP/web login screen)
 * rather than a JSON or Tally XML API payload.
 */
export function isHtmlPortalResponse(bodyText: string, contentType = ''): boolean {
  const ct = contentType.toLowerCase();
  if (ct.includes('text/html') || ct.includes('application/xhtml')) return true;
  const sample = String(bodyText || '').trim().slice(0, 200).toLowerCase();
  return sample.startsWith('<!doctype html') || sample.startsWith('<html') || sample.includes('<head>');
}

/**
 * Crisp validator for TallyPrime XML responses (port 9472).
 * Rejects empty bodies, HTML portal pages, non-XML text, and surfaces <LINEERROR>.
 */
export function validateTallyXmlResponse(
  bodyText: string,
  contentType = ''
): {
  valid: boolean;
  code?: SyncDiagnosticCode;
  reason?: string;
  lineError?: string;
} {
  const trimmed = String(bodyText || '').trim();
  if (!trimmed) {
    return {
      valid: false,
      code: 'INVALID_XML',
      reason: 'TallyPrime XML server returned an empty response body.',
    };
  }
  if (isHtmlPortalResponse(trimmed, contentType)) {
    return {
      valid: false,
      code: 'HTML_PORTAL_RESPONSE',
      reason: 'Endpoint returned an HTML web portal page instead of TallyPrime XML.',
    };
  }
  const hasRootTag = /<(?:ENVELOPE|RESPONSE|COMPANY|COLLECTION|VOUCHER|DATA)\b/i.test(trimmed);
  if (!hasRootTag) {
    return {
      valid: false,
      code: 'INVALID_XML',
      reason: 'Response did not contain valid TallyPrime XML (<ENVELOPE> / <RESPONSE> / <COLLECTION>).',
    };
  }
  const lineError = extractXmlTag(trimmed, 'LINEERROR') || undefined;
  if (lineError) {
    return {
      valid: false,
      code: 'HTTP_ERROR',
      reason: `TallyPrime reported: ${lineError}`,
      lineError,
    };
  }
  return { valid: true };
}

/**
 * Crisp validator for Cloud ERP JSON responses.
 */
export function validateCloudJsonResponse(
  bodyText: string,
  contentType = ''
): {
  valid: boolean;
  code?: SyncDiagnosticCode;
  reason?: string;
  parsed?: unknown;
} {
  const trimmed = String(bodyText || '').trim();
  if (!trimmed) {
    return {
      valid: false,
      code: 'INVALID_JSON',
      reason: 'Cloud ERP endpoint returned an empty response body.',
    };
  }
  if (isHtmlPortalResponse(trimmed, contentType)) {
    return {
      valid: false,
      code: 'HTML_PORTAL_RESPONSE',
      reason: 'Endpoint returned an HTML web portal page instead of a JSON voucher feed.',
    };
  }
  try {
    const parsed: unknown = JSON.parse(trimmed);
    const isValidContainer =
      Array.isArray(parsed) ||
      (typeof parsed === 'object' &&
        parsed !== null &&
        ('vouchers' in parsed ||
          'data' in parsed ||
          'records' in parsed ||
          'items' in parsed ||
          'bills' in parsed));
    if (!isValidContainer) {
      return {
        valid: false,
        code: 'INVALID_JSON',
        reason:
          'JSON response did not contain a voucher array or recognized envelope (vouchers/data/records/items).',
      };
    }
    return { valid: true, parsed };
  } catch {
    return {
      valid: false,
      code: 'INVALID_JSON',
      reason: 'Response body is not valid JSON.',
    };
  }
}

function extractNetworkErrorCode(error: unknown): string {
  if (!error || typeof error !== 'object') return '';
  const e = error as { code?: unknown; cause?: { code?: unknown; message?: unknown } };
  if (typeof e.cause?.code === 'string' && e.cause.code) return e.cause.code.toUpperCase();
  if (typeof e.code === 'string' && e.code) return e.code.toUpperCase();
  return '';
}

/**
 * Produces clear, actionable diagnostics instead of generic "Failed to fetch" messages.
 */
export function diagnoseBrowserSyncFailure(params: {
  targetUrl: string;
  pageProtocol?: string;
  via: CloudSyncRoutingMode;
  error?: unknown;
  httpStatus?: number;
  contentType?: string;
  responsePreview?: string;
  timeoutMs?: number;
}): TallyConnectionDiagnostic {
  const {
    targetUrl,
    pageProtocol = 'https:',
    via,
    error,
    httpStatus,
    contentType,
    responsePreview,
    timeoutMs = 8000,
  } = params;
  const trimmedUrl = String(targetUrl || '').trim();
  const isHttpTarget = trimmedUrl.toLowerCase().startsWith('http://');
  const isHttpsPage = pageProtocol.toLowerCase() === 'https:';
  const errName = error instanceof Error ? error.name : '';
  const errMsg = error instanceof Error ? error.message : String(error || '');
  const netCode = extractNetworkErrorCode(error);
  const timeoutSec = Math.max(1, Math.round(timeoutMs / 1000));

  // 1. Exact Tally Network, Empty-Reply, & Timeout Error Codes
  if (
    netCode === 'TALLY_TIMEOUT' ||
    errName === 'AbortError' ||
    netCode === 'ETIMEDOUT' ||
    /timeout|timed out|aborted/i.test(errMsg)
  ) {
    return {
      ok: false,
      code: 'TALLY_TIMEOUT',
      via,
      targetUrl: trimmedUrl,
      summary: `TallyPrime server connection timed out after ${timeoutSec}s (${netCode || 'port 9472 did not return XML'}).`,
      actionHint:
        'Confirm TallyPrime on WIN-1RM12NA6Q6E (103.49.124.156:9472) is on the Gateway of Tally with Shobhit Enterprises open (exit any About/modal popup), Client/Server acts as Both + Enable ODBC: Yes on Port 9472, and inbound TCP 9472 is open. Cached vouchers & Export JSON / TallyPrime XML remain fully available.',
    };
  }

  if (
    netCode === 'TALLY_EMPTY_RESPONSE' ||
    netCode === 'ECONNRESET' ||
    netCode === 'UND_ERR_SOCKET' ||
    /ECONNRESET|socket hang up|other side closed|empty response|0 bytes/i.test(errMsg)
  ) {
    return {
      ok: false,
      code: 'TALLY_EMPTY_RESPONSE',
      via,
      targetUrl: trimmedUrl,
      httpStatus,
      summary: `TCP connected to ${trimmedUrl}, but TallyPrime returned an empty (0-byte) or closed HTTP/XML response.`,
      actionHint:
        'On WIN-1RM12NA6Q6E, exit any modal popup/About screen in TallyPrime Silver so it sits on Gateway of Tally with "Shobhit Enterprises" loaded, confirm Client/Server acts as Both + Enable ODBC: Yes (Port 9472), and restart TallyPrime if stuck. Cached vouchers & Export JSON / TallyPrime XML remain ready.',
    };
  }

  if (
    netCode === 'TALLY_CONN_REFUSED' ||
    netCode === 'ECONNREFUSED' ||
    /ECONNREFUSED/i.test(errMsg)
  ) {
    return {
      ok: false,
      code: 'TALLY_CONN_REFUSED',
      via,
      targetUrl: trimmedUrl,
      summary: `Connection refused by ${trimmedUrl} (TallyPrime ODBC/XML port 9472 is not listening or rejected the socket).`,
      actionHint:
        'Open TallyPrime on WIN-1RM12NA6Q6E (F1 -> Settings -> Connectivity -> Client/Server -> Port 9472) and verify firewall/port-forwarding allows inbound TCP 9472. Cached vouchers & Export JSON / TallyPrime XML remain available.',
    };
  }

  if (
    netCode === 'TALLY_UNREACHABLE' ||
    netCode === 'ENOTFOUND' ||
    netCode === 'EHOSTUNREACH' ||
    netCode === 'ENETUNREACH' ||
    /EHOSTUNREACH|ENETUNREACH|ENOTFOUND/i.test(errMsg)
  ) {
    return {
      ok: false,
      code: 'TALLY_UNREACHABLE',
      via,
      targetUrl: trimmedUrl,
      summary: `Host or network route unreachable for ${trimmedUrl} (${netCode || errMsg}).`,
      actionHint:
        'Verify TallyPrime server IP/hostname (103.49.124.156:9472) and network routing. Cached vouchers & Export JSON / TallyPrime XML remain available.',
    };
  }

  if (
    netCode === 'TALLY_HTTP_ERROR' ||
    (typeof httpStatus === 'number' && httpStatus >= 400)
  ) {
    const hasNumericStatus = typeof httpStatus === 'number' && httpStatus > 0;
    const statusLabel = hasNumericStatus ? `HTTP ${httpStatus}` : 'a non-standard HTTP error';
    const hint =
      httpStatus === 401 || httpStatus === 403
        ? 'The endpoint requires authentication. Configure TALLY_API_TOKEN on the server or switch Sync Source to TallyPrime XML Server (Port 9472). Cached vouchers & Export JSON / TallyPrime XML remain available.'
        : 'Verify the endpoint URL is http://103.49.124.156:9472 (TallyPrime XML/ODBC) or check server authentication token. Cached vouchers & Export JSON / TallyPrime XML remain available.';
    return {
      ok: false,
      code: 'TALLY_HTTP_ERROR',
      via,
      targetUrl: trimmedUrl,
      httpStatus: hasNumericStatus ? httpStatus : undefined,
      summary: `Endpoint ${trimmedUrl} responded with ${statusLabel}${errMsg && !hasNumericStatus ? ` (${errMsg})` : ''}.`,
      actionHint: hint,
    };
  }

  // 3. DNS lookup failure
  if (netCode === 'ENOTFOUND' || /ENOTFOUND|EAI_AGAIN/i.test(errMsg)) {
    return {
      ok: false,
      code: 'DNS_ERROR',
      via,
      targetUrl: trimmedUrl,
      summary: `Could not resolve hostname for ${trimmedUrl} (DNS lookup failed).`,
      actionHint:
        'Verify the TallyCloud domain or server IP in environment variables / Connector settings.',
    };
  }

  // 4. HTML portal response (common when fetching https://shobhit.tallycloud.in root URL)
  if (responsePreview !== undefined && isHtmlPortalResponse(responsePreview, contentType)) {
    return {
      ok: false,
      code: 'HTML_PORTAL_RESPONSE',
      via,
      targetUrl: trimmedUrl,
      httpStatus,
      contentType,
      summary: `${trimmedUrl} returned a TallyCloud web portal page (HTML) instead of a JSON/XML voucher feed.`,
      actionHint:
        'Use Sync Source "TallyPrime XML Server (Port 9472)" via /api/tallyProxy (http://103.49.124.156:9472), or paste a JSON snapshot / use Export JSON & TallyPrime XML.',
    };
  }

  // 5. HTTP error status
  if (typeof httpStatus === 'number' && httpStatus >= 400) {
    return {
      ok: false,
      code: 'HTTP_ERROR',
      via,
      targetUrl: trimmedUrl,
      httpStatus,
      contentType,
      summary: `Endpoint ${trimmedUrl} responded with HTTP ${httpStatus}.`,
      actionHint:
        httpStatus === 401 || httpStatus === 403
          ? 'The Cloud ERP endpoint requires portal authentication. Configure TALLY_API_TOKEN on the server or switch to TallyPrime XML Server (Port 9472).'
          : 'Check the endpoint path or switch to TallyPrime XML Server (Port 9472) / TallyPrime XML export.',
    };
  }

  // 6. Browser HTTPS -> HTTP mixed-content block (defensive fallback)
  if (via === 'direct-browser' && isHttpsPage && isHttpTarget) {
    return {
      ok: false,
      code: 'MIXED_CONTENT',
      via,
      targetUrl: trimmedUrl,
      summary: `Blocked by browser Mixed-Content security: an HTTPS app cannot directly call HTTP endpoint ${trimmedUrl}.`,
      actionHint:
        'All requests are routed through the secure backend proxy (/api/tallyProxy) to bridge HTTPS to http://103.49.124.156:9472.',
    };
  }

  // 7. Invalid JSON parse failure
  if (error instanceof SyntaxError || /json|unexpected token/i.test(errMsg)) {
    return {
      ok: false,
      code: 'INVALID_JSON',
      via,
      targetUrl: trimmedUrl,
      httpStatus,
      contentType,
      summary: `${trimmedUrl} returned a non-JSON response that could not be parsed.`,
      actionHint:
        'Use TallyPrime XML Server (Port 9472) via /api/tallyProxy for XML vouchers, or import a valid JSON feed in Configure Connector.',
    };
  }

  // 8. Browser CORS / unreachable network error
  if (via === 'direct-browser') {
    return {
      ok: false,
      code: 'CORS_OR_NETWORK',
      via,
      targetUrl: trimmedUrl,
      summary: `Direct browser fetch to ${trimmedUrl} was blocked by CORS policy or network firewall.`,
      actionHint:
        'Route requests through /api/tallyProxy to bypass browser CORS restrictions, or use Export TallyPrime XML/JSON.',
    };
  }

  return {
    ok: false,
    code: 'UNREACHABLE_TALLY_SERVER',
    via,
    targetUrl: trimmedUrl,
    summary: `Proxy could not reach ${trimmedUrl} (${netCode || errMsg || 'connection failed or blocked by firewall'}).`,
    actionHint:
      'Confirm TallyPrime is running on WIN-1RM12NA6Q6E (103.49.124.156:9472) and port 9472 is open to external connections. Cached cloud snapshot and instant TallyPrime XML / JSON export remain available.',
  };
}

/**
 * Helper to fetch with an AbortController timeout so requests never hang indefinitely.
 */
export async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 8000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}
