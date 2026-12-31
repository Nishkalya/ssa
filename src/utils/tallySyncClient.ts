import {
  CloudErpConnectionConfig,
  CloudErpVoucherRecord,
  CloudSyncSourceMode,
  TallyConnectionDiagnostic,
} from '../types/billingTally';
import {
  fetchWithTimeout,
  isHtmlPortalResponse,
  isLegacyShobhitEndpoint,
  SHOBHIT_ENTERPRISES_TALLY_PROFILE,
} from './tallyConnector';

export const TALLY_PROXY_ENDPOINT = '/api/tallyProxy';

export interface ServerProxyInfo {
  ok: boolean;
  proxy: string;
  route: string;
  transport?: 'cloudflare-sockets' | 'fetch';
  timeoutMs: number;
  allowedHosts: string[];
  profile: {
    providerName: string;
    endpointUrl: string;
    tallyEndpointUrl: string;
    tallyCompanyName: string;
    serverName: string;
    gatewayAddress: string;
    dataPath: string;
    hasApiToken: boolean;
  };
}

export function resolveActiveSyncTarget(config: CloudErpConnectionConfig): {
  targetUrl: string;
  mode: CloudSyncSourceMode;
  routing: 'server-proxy';
  companyName: string;
} {
  const mode: CloudSyncSourceMode = config.syncSource || 'tally-xml-9000';
  const companyName =
    (config.tallyCompanyName || SHOBHIT_ENTERPRISES_TALLY_PROFILE.tallyCompanyName).trim();

  const rawTargetUrl =
    mode === 'tally-xml-9000'
      ? (config.tallyEndpointUrl || SHOBHIT_ENTERPRISES_TALLY_PROFILE.tallyEndpointUrl || '').trim()
      : (config.endpointUrl || SHOBHIT_ENTERPRISES_TALLY_PROFILE.endpointUrl || '').trim();

  const targetUrl =
    mode === 'tally-xml-9000' && isLegacyShobhitEndpoint(rawTargetUrl)
      ? SHOBHIT_ENTERPRISES_TALLY_PROFILE.tallyEndpointUrl || 'http://103.49.124.156:9472'
      : rawTargetUrl;

  return { targetUrl, mode, routing: 'server-proxy', companyName };
}

function buildProxyUnavailableDiagnostic(
  targetUrl: string,
  errorOrDetail?: unknown
): TallyConnectionDiagnostic {
  const isAbort =
    errorOrDetail instanceof Error &&
    (errorOrDetail.name === 'AbortError' || /timeout|aborted/i.test(errorOrDetail.message));

  if (isAbort) {
    return {
      ok: false,
      code: 'TIMEOUT',
      via: 'server-proxy',
      targetUrl,
      summary: `Request to ${TALLY_PROXY_ENDPOINT} timed out waiting for ${targetUrl || 'TallyPrime'}.`,
      actionHint:
        'Check that TallyPrime is running on port 9472 and not blocked by firewall. Cached cloud records and Export JSON / TallyPrime XML remain available.',
    };
  }

  const detail =
    errorOrDetail instanceof Error
      ? errorOrDetail.message
      : typeof errorOrDetail === 'string'
      ? errorOrDetail
      : '';

  return {
    ok: false,
    code: 'PROXY_UNAVAILABLE',
    via: 'server-proxy',
    targetUrl,
    summary: `Backend proxy (${TALLY_PROXY_ENDPOINT}) could not be reached${detail ? ` (${detail})` : ''}.`,
    actionHint:
      'Cached cloud records remain intact. Verify the ERP backend server is running, or use Export JSON / TallyPrime XML.',
  };
}

async function parseProxyJsonResponse<T extends TallyConnectionDiagnostic>(
  resp: Response
): Promise<T | null> {
  const ct = resp.headers.get('content-type') || '';
  const text = await resp.text();
  if (!text || isHtmlPortalResponse(text, ct)) {
    return null;
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

/**
 * Loads non-secret server-configured TallyPrime / TallyCloud proxy defaults & allowed hosts
 * from GET /api/tallyProxy.
 */
export async function fetchServerProxyInfo(): Promise<ServerProxyInfo | null> {
  try {
    const resp = await fetchWithTimeout(
      TALLY_PROXY_ENDPOINT,
      {
        method: 'GET',
        headers: { Accept: 'application/json' },
      },
      5000
    );
    if (!resp.ok) return null;
    const ct = resp.headers.get('content-type') || '';
    const text = await resp.text();
    if (!text || isHtmlPortalResponse(text, ct)) return null;
    const parsed = JSON.parse(text) as ServerProxyInfo;
    return parsed && parsed.ok ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Tests connectivity to TallyPrime XML (port 9472) or Cloud ERP strictly through /api/tallyProxy.
 * Never makes direct browser HTTP fetch calls (eliminates HTTPS Mixed Content & CORS errors).
 */
export async function testTallyConnection(
  config: CloudErpConnectionConfig
): Promise<TallyConnectionDiagnostic> {
  const { targetUrl, mode, companyName } = resolveActiveSyncTarget(config);

  try {
    const resp = await fetchWithTimeout(
      TALLY_PROXY_ENDPOINT,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          action: 'test',
          targetUrl: targetUrl || undefined,
          companyName: companyName || undefined,
          mode,
        }),
      },
      12000
    );

    const parsed = await parseProxyJsonResponse<TallyConnectionDiagnostic>(resp);
    if (!parsed) {
      return buildProxyUnavailableDiagnostic(targetUrl, `HTTP ${resp.status}`);
    }
    return parsed;
  } catch (err) {
    return buildProxyUnavailableDiagnostic(targetUrl, err);
  }
}

/**
 * Pulls vouchers from TallyPrime XML Server (port 9472) or Cloud ERP strictly through /api/tallyProxy.
 * Preserves existing cached snapshot whenever an error occurs.
 */
export async function syncCloudOrTallyVouchers(
  config: CloudErpConnectionConfig
): Promise<{
  diagnostic: TallyConnectionDiagnostic;
  vouchers?: CloudErpVoucherRecord[];
}> {
  const { targetUrl, mode, companyName } = resolveActiveSyncTarget(config);

  try {
    const resp = await fetchWithTimeout(
      TALLY_PROXY_ENDPOINT,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          action: 'sync',
          targetUrl: targetUrl || undefined,
          companyName,
          mode,
        }),
      },
      12000
    );

    const parsed = await parseProxyJsonResponse<
      TallyConnectionDiagnostic & { vouchers?: CloudErpVoucherRecord[] }
    >(resp);

    if (!parsed) {
      return {
        diagnostic: buildProxyUnavailableDiagnostic(targetUrl, `HTTP ${resp.status}`),
      };
    }

    if (!parsed.ok) {
      return { diagnostic: parsed };
    }

    return {
      diagnostic: parsed,
      vouchers: Array.isArray(parsed.vouchers) ? parsed.vouchers : [],
    };
  } catch (err) {
    return {
      diagnostic: buildProxyUnavailableDiagnostic(targetUrl, err),
    };
  }
}

/**
 * Pushes TallyPrime XML vouchers strictly through /api/tallyProxy.
 * Never performs direct browser HTTP fetch calls to port 9472.
 */
export async function pushXmlToTallyServer(
  config: CloudErpConnectionConfig,
  xmlPayload: string,
  options?: { userRole?: string; userId?: string }
): Promise<TallyConnectionDiagnostic> {
  const rawTargetUrl = (
    config.tallyEndpointUrl ||
    SHOBHIT_ENTERPRISES_TALLY_PROFILE.tallyEndpointUrl ||
    ''
  ).trim();
  const targetUrl = isLegacyShobhitEndpoint(rawTargetUrl)
    ? SHOBHIT_ENTERPRISES_TALLY_PROFILE.tallyEndpointUrl || 'http://103.49.124.156:9472'
    : rawTargetUrl;

  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    };
    if (options?.userRole) headers['X-ERP-User-Role'] = options.userRole;
    if (options?.userId) headers['X-ERP-User-Id'] = options.userId;

    const resp = await fetchWithTimeout(
      TALLY_PROXY_ENDPOINT,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action: 'push',
          targetUrl: targetUrl || undefined,
          xmlPayload,
        }),
      },
      12000
    );

    const parsed = await parseProxyJsonResponse<TallyConnectionDiagnostic>(resp);
    if (!parsed) {
      return buildProxyUnavailableDiagnostic(targetUrl, `HTTP ${resp.status}`);
    }
    return parsed;
  } catch (err) {
    return buildProxyUnavailableDiagnostic(targetUrl, err);
  }
}

export const TALLY_DATA_PROXY_ENDPOINT = '/api/tally/data';

/**
 * Fetches Ledgers, Outstanding Bills, Stock Summary, Cost Centers, and Voucher counts
 * from TallyPrime port 9472 strictly through the backend proxy (/api/tally/data).
 */
export async function fetchTallyFinancialData(params: {
  targetUrl?: string;
  companyName?: string;
  fromDate?: string;
  toDate?: string;
}): Promise<import('../types/tallyDataView').TallyDataFetchResponse> {
  const rawTargetUrl = (
    params.targetUrl ||
    SHOBHIT_ENTERPRISES_TALLY_PROFILE.tallyEndpointUrl ||
    ''
  ).trim();
  const targetUrl = isLegacyShobhitEndpoint(rawTargetUrl)
    ? SHOBHIT_ENTERPRISES_TALLY_PROFILE.tallyEndpointUrl || 'http://103.49.124.156:9472'
    : rawTargetUrl;

  try {
    const resp = await fetchWithTimeout(
      TALLY_DATA_PROXY_ENDPOINT,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          targetUrl: targetUrl || undefined,
          companyName: params.companyName || undefined,
          fromDate: params.fromDate || undefined,
          toDate: params.toDate || undefined,
        }),
      },
      28000
    );

    const parsed = await parseProxyJsonResponse<
      TallyConnectionDiagnostic & {
        latencyMs?: number;
        snapshot?: import('../types/tallyDataView').TallyDataSnapshot;
      }
    >(resp);

    if (!parsed) {
      return {
        diagnostic: buildProxyUnavailableDiagnostic(targetUrl, `HTTP ${resp.status}`),
      };
    }

    if (!parsed.ok) {
      return { diagnostic: parsed };
    }

    return {
      diagnostic: parsed,
      snapshot: parsed.snapshot,
    };
  } catch (err) {
    return {
      diagnostic: buildProxyUnavailableDiagnostic(targetUrl, err),
    };
  }
}
