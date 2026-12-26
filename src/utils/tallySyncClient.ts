import {
  CloudErpConnectionConfig,
  CloudErpVoucherRecord,
  CloudSyncSourceMode,
  TallyConnectionDiagnostic,
} from '../types/billingTally';
import {
  fetchWithTimeout,
  isHtmlPortalResponse,
  SHOBHIT_ENTERPRISES_TALLY_PROFILE,
} from './tallyConnector';

export const TALLY_PROXY_ENDPOINT = '/api/tallyProxy';

const KEY_STORAGE = 'ssa_connector_key';

/** The key is kept only for this browser tab. */
export function getConnectorKey(): string {
  try {
    return sessionStorage.getItem(KEY_STORAGE) || '';
  } catch {
    return '';
  }
}

export function setConnectorKey(key: string): void {
  try {
    sessionStorage.setItem(KEY_STORAGE, key);
  } catch {
    // storage blocked: the key has to be entered again
  }
}

export function connectorHeaders(): Record<string, string> {
  const key = getConnectorKey();
  return key ? { 'X-Connector-Key': key } : {};
}

export interface ServerProxyInfo {
  ok: boolean;
  proxy: string;
  route: string;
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

  const targetUrl =
    mode === 'tally-xml-9000'
      ? (config.tallyEndpointUrl || SHOBHIT_ENTERPRISES_TALLY_PROFILE.tallyEndpointUrl || '').trim()
      : (config.endpointUrl || SHOBHIT_ENTERPRISES_TALLY_PROFILE.endpointUrl || '').trim();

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
        headers: { Accept: 'application/json', ...connectorHeaders() },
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
 * Tests connectivity to TallyPrime XML (port 9000) or Cloud ERP strictly through /api/tallyProxy.
 * Never makes direct browser HTTP fetch calls (eliminates HTTPS Mixed Content & CORS errors).
 */
export async function testTallyConnection(
  config: CloudErpConnectionConfig
): Promise<TallyConnectionDiagnostic> {
  const { targetUrl, mode } = resolveActiveSyncTarget(config);

  try {
    const resp = await fetchWithTimeout(
      TALLY_PROXY_ENDPOINT,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          ...connectorHeaders(),
        },
        body: JSON.stringify({
          action: 'test',
          targetUrl: targetUrl || undefined,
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
 * Pulls vouchers from TallyPrime XML Server (port 9000) or Cloud ERP strictly through /api/tallyProxy.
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
          ...connectorHeaders(),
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
 * Never performs direct browser HTTP fetch calls to port 9000.
 */
export async function pushXmlToTallyServer(
  config: CloudErpConnectionConfig,
  xmlPayload: string
): Promise<TallyConnectionDiagnostic> {
  const targetUrl = (
    config.tallyEndpointUrl ||
    SHOBHIT_ENTERPRISES_TALLY_PROFILE.tallyEndpointUrl ||
    ''
  ).trim();

  try {
    const resp = await fetchWithTimeout(
      TALLY_PROXY_ENDPOINT,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          ...connectorHeaders(),
        },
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
 * from TallyPrime port 9000 strictly through the backend proxy (/api/tally/data).
 */
export async function fetchTallyFinancialData(params: {
  targetUrl?: string;
  companyName?: string;
  fromDate?: string;
  toDate?: string;
}): Promise<import('../types/tallyDataView').TallyDataFetchResponse> {
  const targetUrl = (
    params.targetUrl ||
    SHOBHIT_ENTERPRISES_TALLY_PROFILE.tallyEndpointUrl ||
    ''
  ).trim();

  try {
    const resp = await fetchWithTimeout(
      TALLY_DATA_PROXY_ENDPOINT,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          ...connectorHeaders(),
        },
        body: JSON.stringify({
          targetUrl: targetUrl || undefined,
          companyName: params.companyName || undefined,
          fromDate: params.fromDate || undefined,
          toDate: params.toDate || undefined,
        }),
      },
      14000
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
