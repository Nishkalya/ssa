import {
  DEFAULT_ALLOWED_TALLY_HOSTS,
  isLegacyShobhitXmlUrl,
  resolveServerTallyConfig,
  ServerTallyEnvConfig,
  validateProxyTargetUrl,
} from '../utils/tallyProxySecurity';
import { hasServerRolePermission } from '../utils/permissions';
import {
  buildTallyPingRequestXml,
  buildTallyVoucherExportRequestXml,
  diagnoseBrowserSyncFailure,
  isHtmlPortalResponse,
  isTallyCloudWebPortalUrl,
  isTallyRunningBanner,
  parseTallyCompanyListXml,
  parseTallyImportResponse,
  parseTallyXmlVouchers,
  validateCloudJsonResponse,
  validateTallyXmlResponse,
} from '../utils/tallyConnector';
import { normalizeCloudErpPayload } from '../utils/billingTally';
import {
  buildTallyCostCentersRequestXml,
  buildTallyLedgersRequestXml,
  buildTallyOutstandingBillsRequestXml,
  buildTallyStockSummaryRequestXml,
  buildTallyVoucherStatsRequestXml,
  EMPTY_VOUCHER_BREAKDOWN,
  parseTallyCostCentersXml,
  parseTallyDayBookVouchersXml,
  parseTallyLedgersXml,
  parseTallyOutstandingBillsXml,
  parseTallyStockSummaryXml,
  parseTallyVoucherStatsXml,
} from '../utils/tallyDataView';

const MAX_RESPONSE_BYTES = 5 * 1024 * 1024; // 5 MB upstream safety cap
export const MAX_REQUEST_BODY_BYTES = 2 * 1024 * 1024; // 2 MB request body cap

export const ALLOWED_PROXY_METHODS = ['GET', 'POST', 'OPTIONS'] as const;
export const ALLOWED_PROXY_METHODS_HEADER = ALLOWED_PROXY_METHODS.join(', ');
export const VALID_PROXY_ACTIONS = ['health', 'test', 'sync', 'push', 'data'] as const;

export type TallyProxyRouteAction = (typeof VALID_PROXY_ACTIONS)[number];

export interface ProxyRequestInput {
  method: string;
  pathname: string;
  query?: Record<string, string | string[] | undefined>;
  body?: unknown;
  headers?: Record<string, string | string[] | undefined>;
}

export interface ProxyResponseOutput {
  status: number;
  headers: Record<string, string>;
  body: Record<string, unknown> | null;
}

export type ProxyFetchImpl = (input: string, init?: RequestInit) => Promise<Response>;

function getSingleHeader(
  headers: Record<string, string | string[] | undefined> | undefined,
  name: string
): string {
  if (!headers) return '';
  const target = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === target) {
      if (Array.isArray(v)) return String(v[0] || '');
      return String(v || '');
    }
  }
  return '';
}

function getQueryParam(
  query: Record<string, string | string[] | undefined> | undefined,
  key: string
): string {
  if (!query) return '';
  const val = query[key];
  if (Array.isArray(val)) return String(val[0] || '');
  return typeof val === 'string' ? val : '';
}

/**
 * Computes safe CORS response headers.
 * Only reflects an explicit Origin when it matches the request's Host / X-Forwarded-Host,
 * configured APP_URL, or comma-separated ALLOWED_CORS_ORIGINS (never emits wildcard `*`).
 */
export function buildSafeCorsHeaders(
  headers: Record<string, string | string[] | undefined> | undefined,
  env: Record<string, string | undefined> = {}
): Record<string, string> {
  const out: Record<string, string> = {
    'Access-Control-Allow-Methods': ALLOWED_PROXY_METHODS_HEADER,
    'Access-Control-Allow-Headers':
      'Content-Type, Accept, X-Requested-With, Authorization, X-ERP-User-Role, X-ERP-User-Id',
    'Access-Control-Max-Age': '86400',
    'Cache-Control': 'no-store',
    Vary: 'Origin, Access-Control-Request-Method, Access-Control-Request-Headers',
  };

  const origin = getSingleHeader(headers, 'origin').trim();
  const rawHost =
    getSingleHeader(headers, 'x-forwarded-host') || getSingleHeader(headers, 'host');
  const host = rawHost.split(',')[0].trim().toLowerCase();

  if (!origin) {
    return out;
  }

  try {
    const parsedOrigin = new URL(origin);
    const normalizedOrigin = parsedOrigin.origin.toLowerCase();
    const originHost = parsedOrigin.host.toLowerCase();

    const allowedOrigins = new Set<string>();
    const configuredAppUrl = (env.APP_URL || '').trim();
    if (configuredAppUrl) {
      try {
        allowedOrigins.add(new URL(configuredAppUrl).origin.toLowerCase());
      } catch {
        // ignore malformed APP_URL
      }
    }
    const extraOrigins = (env.ALLOWED_CORS_ORIGINS || '')
      .split(',')
      .map((entry) => entry.trim())
      .filter(Boolean);
    for (const candidate of extraOrigins) {
      if (candidate === '*') continue; // never allow wildcard via env
      try {
        allowedOrigins.add(new URL(candidate).origin.toLowerCase());
      } catch {
        // ignore malformed entry
      }
    }

    if ((host && originHost === host) || allowedOrigins.has(normalizedOrigin)) {
      out['Access-Control-Allow-Origin'] = parsedOrigin.origin;
    }
  } catch {
    // ignore malformed Origin
  }

  return out;
}

/**
 * Resolves the canonical action from route path, HTTP method, query string, and parsed body.
 * Supports case-insensitive /api/tallyProxy, /api/TallyProxy, and /api/tally/:action.
 */
export function resolveTallyProxyAction(input: ProxyRequestInput): TallyProxyRouteAction {
  const normalizedPath = String(input.pathname || '')
    .replace(/\/+$/, '')
    .toLowerCase();

  if (normalizedPath.endsWith('/api/tally/health')) return 'health';
  if (normalizedPath.endsWith('/api/tally/test')) return 'test';
  if (normalizedPath.endsWith('/api/tally/sync')) return 'sync';
  if (normalizedPath.endsWith('/api/tally/push')) return 'push';
  if (normalizedPath.endsWith('/api/tally/data')) return 'data';

  const queryAction = getQueryParam(input.query, 'action').trim().toLowerCase();
  const method = String(input.method || 'GET').toUpperCase();

  if (method === 'GET') {
    if (
      queryAction === 'health' ||
      queryAction === 'test' ||
      queryAction === 'sync' ||
      queryAction === 'data'
    ) {
      return queryAction;
    }
    return 'health';
  }

  if (typeof input.body === 'string' && input.body.includes('<ENVELOPE>')) {
    return 'push';
  }

  const bodyObj =
    input.body && typeof input.body === 'object' ? (input.body as Record<string, unknown>) : {};
  const bodyAction = String(bodyObj.action || queryAction || '').trim().toLowerCase();

  if (bodyAction === 'health') return 'health';
  if (bodyAction === 'test') return 'test';
  if (bodyAction === 'push') return 'push';
  if (bodyAction === 'data') return 'data';
  return 'sync';
}

export function buildHealthPayload(
  cfg: ServerTallyEnvConfig,
  transport: 'cloudflare-sockets' | 'fetch' = 'fetch'
): Record<string, unknown> {
  return {
    ok: true,
    proxy: 'active',
    route: '/api/tallyProxy',
    transport,
    strictXmlTarget: cfg.strictXmlTarget,
    requireTcpSocket: cfg.requireTcpSocket,
    xmlTargetUrl: cfg.tallyXmlServerUrl,
    browserPortalUrl: cfg.browserPortalUrl,
    allowedMethods: [...ALLOWED_PROXY_METHODS],
    aliases: [
      '/api/TallyProxy',
      '/api/tally/health',
      '/api/tally/test',
      '/api/tally/sync',
      '/api/tally/push',
      '/api/tally/data',
    ],
    timeoutMs: cfg.timeoutMs,
    allowedHosts: cfg.allowedHosts,
    defaultHosts: DEFAULT_ALLOWED_TALLY_HOSTS,
    profile: {
      providerName: 'Shobhit TallyCloud',
      endpointUrl: cfg.browserPortalUrl,
      browserPortalUrl: cfg.browserPortalUrl,
      tallyEndpointUrl: cfg.tallyXmlServerUrl,
      tallyCompanyName: cfg.companyName,
      serverName: cfg.serverName,
      gatewayAddress: cfg.gatewayAddress,
      dataPath: cfg.dataPath,
      hasApiToken: Boolean(cfg.apiToken),
    },
  };
}

async function fetchBoundedWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  fetchImpl: ProxyFetchImpl = fetch
): Promise<{
  status: number;
  ok: boolean;
  contentType: string;
  bodyText: string;
  elapsedMs: number;
  errorCode?: string;
  errorMessage?: string;
  redirectLocation?: string;
}> {
  const startedAt = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetchImpl(url, {
      ...init,
      redirect: 'manual', // Prevent open-redirect SSRF bypass
      signal: controller.signal,
    });
    const elapsedMs = Date.now() - startedAt;
    const contentType = resp.headers.get('content-type') || '';
    const redirectLocation = resp.headers.get('location') || undefined;

    if (resp.status >= 300 && resp.status < 400) {
      return {
        status: resp.status,
        ok: false,
        contentType,
        bodyText: '',
        elapsedMs,
        errorCode: 'TALLY_HTTP_ERROR',
        redirectLocation,
      };
    }

    const text = await resp.text();
    const ok = resp.ok;
    const isEmptySuccessBody = ok && text.trim().length === 0;
    const errorCode = isEmptySuccessBody
      ? 'TALLY_EMPTY_RESPONSE'
      : !ok
      ? 'TALLY_HTTP_ERROR'
      : undefined;

    return {
      status: resp.status,
      ok: ok && !isEmptySuccessBody,
      contentType,
      bodyText: text.slice(0, MAX_RESPONSE_BYTES),
      elapsedMs,
      errorCode,
      errorMessage: isEmptySuccessBody
        ? 'Empty response (0 bytes received)'
        : !ok
        ? resp.statusText || `HTTP ${resp.status}`
        : undefined,
    };
  } catch (err: unknown) {
    const elapsedMs = Date.now() - startedAt;
    const errName = err instanceof Error ? err.name : '';
    const errMsg = err instanceof Error ? err.message : String(err || '');
    const causeCode =
      (err as { cause?: { code?: string }; code?: string })?.cause?.code ||
      (err as { code?: string })?.code ||
      '';
    const upperCode = String(causeCode || '').toUpperCase();

    let errorCode = 'TALLY_UNREACHABLE';
    if (
      errName === 'AbortError' ||
      /timeout|aborted|ETIMEDOUT/i.test(errMsg) ||
      upperCode === 'ETIMEDOUT'
    ) {
      errorCode = 'TALLY_TIMEOUT';
    } else if (upperCode === 'ECONNREFUSED' || /ECONNREFUSED/i.test(errMsg)) {
      errorCode = 'TALLY_CONN_REFUSED';
    } else if (
      upperCode === 'ECONNRESET' ||
      upperCode === 'UND_ERR_SOCKET' ||
      /ECONNRESET|socket hang up|other side closed|empty reply/i.test(errMsg)
    ) {
      errorCode = 'TALLY_EMPTY_RESPONSE';
    } else if (
      /ENOTFOUND|EHOSTUNREACH|ENETUNREACH/i.test(errMsg) ||
      /ENOTFOUND|EHOSTUNREACH|ENETUNREACH/.test(upperCode)
    ) {
      errorCode = 'TALLY_UNREACHABLE';
    }

    return {
      status: 504,
      ok: false,
      contentType: 'application/json',
      bodyText: JSON.stringify({ error: errMsg }),
      elapsedMs,
      errorCode,
      errorMessage: errMsg,
    };
  } finally {
    clearTimeout(timer);
  }
}

function decodeRawBody(body: unknown): unknown {
  if (body instanceof Uint8Array) {
    return new TextDecoder().decode(body);
  }
  return body;
}

function parseProxyPayload(input: ProxyRequestInput): {
  ok: true;
  normalizedBody: unknown;
  params: Record<string, unknown>;
} | {
  ok: false;
  status: number;
  code: string;
  summary: string;
  actionHint: string;
} {
  const queryParams: Record<string, unknown> = {
    targetUrl: getQueryParam(input.query, 'targetUrl') || undefined,
    companyName: getQueryParam(input.query, 'companyName') || undefined,
    mode: getQueryParam(input.query, 'mode') || undefined,
    fromDate: getQueryParam(input.query, 'fromDate') || undefined,
    toDate: getQueryParam(input.query, 'toDate') || undefined,
  };

  const contentType = getSingleHeader(input.headers, 'content-type').toLowerCase();
  const decodedBody = decodeRawBody(input.body);

  if (typeof decodedBody === 'string') {
    const trimmed = decodedBody.trim();
    if (!trimmed) {
      return { ok: true, normalizedBody: undefined, params: queryParams };
    }
    if (trimmed.includes('<ENVELOPE>')) {
      return { ok: true, normalizedBody: trimmed, params: { ...queryParams, xmlPayload: trimmed } };
    }
    if (contentType.includes('application/json') || trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return {
            ok: true,
            normalizedBody: parsed,
            params: { ...queryParams, ...(parsed as Record<string, unknown>) },
          };
        }
        return {
          ok: false,
          status: 400,
          code: 'INVALID_JSON',
          summary: 'Request body must be a JSON object or a TallyPrime <ENVELOPE> XML payload.',
          actionHint: 'Send a JSON object such as {"action":"test"} or a valid <ENVELOPE> XML string.',
        };
      } catch {
        return {
          ok: false,
          status: 400,
          code: 'INVALID_JSON',
          summary: 'Malformed JSON body sent to the Tally proxy endpoint.',
          actionHint: 'Verify your POST payload is valid JSON (with Content-Type: application/json) or TallyPrime XML.',
        };
      }
    }
    return { ok: true, normalizedBody: trimmed, params: queryParams };
  }

  if (decodedBody && typeof decodedBody === 'object' && !Array.isArray(decodedBody)) {
    const obj = decodedBody as Record<string, unknown>;
    // Handle curl/form callers that omit Content-Type: application/json (Express urlencoded parses raw JSON as a single key)
    const keys = Object.keys(obj);
    if (keys.length === 1 && obj[keys[0]] === '') {
      const onlyKey = keys[0].trim();
      if (onlyKey.includes('<ENVELOPE>')) {
        return {
          ok: true,
          normalizedBody: onlyKey,
          params: { ...queryParams, xmlPayload: onlyKey },
        };
      }
      if (onlyKey.startsWith('{')) {
        try {
          const parsed = JSON.parse(onlyKey);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            return {
              ok: true,
              normalizedBody: parsed,
              params: { ...queryParams, ...(parsed as Record<string, unknown>) },
            };
          }
        } catch {
          return {
            ok: false,
            status: 400,
            code: 'INVALID_JSON',
            summary: 'Malformed JSON body sent to the Tally proxy endpoint.',
            actionHint: 'Include Content-Type: application/json and verify your JSON syntax.',
          };
        }
      }
    }

    return { ok: true, normalizedBody: obj, params: { ...queryParams, ...obj } };
  }

  if (Array.isArray(decodedBody)) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_JSON',
      summary: 'Request body must be a JSON object, not a JSON array.',
      actionHint: 'Wrap your request parameters in a JSON object such as {"action":"sync"}.',
    };
  }

  return { ok: true, normalizedBody: undefined, params: queryParams };
}

function buildPortalRejectionBody(
  targetUrl: string,
  envConfig: ServerTallyEnvConfig,
  transport: 'cloudflare-sockets' | 'fetch',
  includeEmptyVouchers = false
): Record<string, unknown> {
  return {
    ok: false,
    code: 'HTML_PORTAL_RESPONSE',
    via: 'server-proxy',
    transport,
    listenerAlive: false,
    targetUrl,
    xmlTargetUrl: envConfig.tallyXmlServerUrl,
    browserPortalUrl: envConfig.browserPortalUrl,
    summary: `${targetUrl} is strictly a separate browser portal for manual login, not a TallyPrime XML or JSON API endpoint.`,
    actionHint: `Open ${envConfig.browserPortalUrl} manually in a browser tab to sign into TallyPrime, while ERP XML traffic routes strictly to ${envConfig.tallyXmlServerUrl}.`,
    ...(includeEmptyVouchers ? { vouchers: [] } : {}),
  };
}

function resolveValidatedXmlTargetUrl(
  rawTargetUrl: unknown,
  envConfig: ServerTallyEnvConfig,
  transport: 'cloudflare-sockets' | 'fetch',
  includeEmptyVouchers = false
): { ok: true; url: string } | { ok: false; status: number; body: Record<string, unknown> } {
  const resolvedRawUrl = String(rawTargetUrl || '').trim() || envConfig.tallyXmlServerUrl;

  // Strictly block shobhit.tallycloud.in (and *.tallycloud.in browser portal URLs) from receiving XML traffic
  if (isTallyCloudWebPortalUrl(resolvedRawUrl)) {
    return {
      ok: false,
      status: 200,
      body: buildPortalRejectionBody(resolvedRawUrl, envConfig, transport, includeEmptyVouchers),
    };
  }

  const validation = validateProxyTargetUrl(resolvedRawUrl, envConfig.allowedHosts);
  if (!validation.valid || !validation.normalizedUrl) {
    return {
      ok: false,
      status: 400,
      body: {
        ok: false,
        code:
          validation.code === 'HOST_NOT_ALLOWED' || validation.code === 'BLOCKED_PRIVATE_HOST'
            ? validation.code
            : 'HTTP_ERROR',
        via: 'server-proxy',
        transport,
        targetUrl: resolvedRawUrl,
        summary: validation.error || 'Invalid TallyPrime server URL.',
        actionHint: `XML requests are strictly routed to ${envConfig.tallyXmlServerUrl}.`,
        ...(includeEmptyVouchers ? { vouchers: [] } : {}),
      },
    };
  }

  if (envConfig.strictXmlTarget) {
    const strictOrigin = new URL(envConfig.tallyXmlServerUrl).origin.toLowerCase();
    const candidateOrigin = new URL(validation.normalizedUrl).origin.toLowerCase();
    if (candidateOrigin !== strictOrigin) {
      return {
        ok: false,
        status: 400,
        body: {
          ok: false,
          code: 'HOST_NOT_ALLOWED',
          via: 'server-proxy',
          transport,
          targetUrl: resolvedRawUrl,
          summary: `Worker configuration strictly routes Tally XML requests only to ${envConfig.tallyXmlServerUrl}.`,
          actionHint: `Use ${envConfig.tallyXmlServerUrl} for XML sync and keep ${envConfig.browserPortalUrl} strictly as a separate browser login portal.`,
          ...(includeEmptyVouchers ? { vouchers: [] } : {}),
        },
      };
    }
  }

  return { ok: true, url: validation.normalizedUrl };
}

/**
 * 2-Stage TallyPrime Health Check:
 *   Stage 1: GET / -> verifies Port 9472 HTTP listener (`<RESPONSE>TallyPrime Server is Running</RESPONSE>`).
 *   Stage 2: POST List of Companies XML -> verifies no modal/EDU lock and that `expectedCompany` is loaded.
 * Used both by `/api/tally/test` and as a mandatory pre-flight gate before syncing or pushing XML.
 */
async function verifyTallyCompanyLoaded(
  url: string,
  expectedCompany: string,
  envConfig: ServerTallyEnvConfig,
  fetchImpl: ProxyFetchImpl,
  transport: 'cloudflare-sockets' | 'fetch'
): Promise<
  | {
      ok: true;
      httpStatus: number;
      contentType: string;
      elapsedMs: number;
      loadedCompanies: string[];
      summary: string;
      actionHint: string;
    }
  | {
      ok: false;
      body: Record<string, unknown>;
    }
> {
  const probeStart = Date.now();
  const stage1TimeoutMs = Math.min(envConfig.timeoutMs, 3500);
  const stage2TimeoutMs = Math.min(envConfig.timeoutMs, 5500);

  // Stage 1: Fast HTTP GET / liveness check (<RESPONSE>TallyPrime Server is Running</RESPONSE>)
  const stage1 = await fetchBoundedWithTimeout(
    url,
    {
      method: 'GET',
      headers: {
        Accept: 'application/xml, text/xml, */*',
        Connection: 'close',
      },
    },
    stage1TimeoutMs,
    fetchImpl
  );

  if (stage1.status >= 300 && stage1.status < 400) {
    return {
      ok: false,
      body: {
        ok: false,
        code: 'HTML_PORTAL_RESPONSE',
        via: 'server-proxy',
        transport,
        listenerAlive: false,
        targetUrl: url,
        httpStatus: stage1.status,
        contentType: stage1.contentType,
        elapsedMs: stage1.elapsedMs,
        summary: `${url} redirected (HTTP ${stage1.status}) to a web login page rather than returning TallyPrime XML.`,
        actionHint: `Verify TallyPrime XML Server URL points to ${envConfig.tallyXmlServerUrl}, not the ${envConfig.browserPortalUrl} browser portal.`,
      },
    };
  }

  // If GET / is rejected only with 405 Method Not Allowed, proceed straight to Stage 2 POST.
  const allowStage2AfterStage1 = stage1.status === 405;
  if ((!stage1.ok || stage1.errorCode) && !allowStage2AfterStage1) {
    const hasHttpStatus =
      !stage1.errorCode ||
      stage1.errorCode === 'TALLY_HTTP_ERROR' ||
      (stage1.errorCode === 'TALLY_EMPTY_RESPONSE' &&
        stage1.status >= 200 &&
        stage1.status < 500);
    return {
      ok: false,
      body: {
        ...diagnoseBrowserSyncFailure({
          targetUrl: url,
          via: 'server-proxy',
          error: stage1.errorCode
            ? { code: stage1.errorCode, message: stage1.errorMessage }
            : undefined,
          httpStatus: hasHttpStatus ? stage1.status : undefined,
          contentType: stage1.contentType,
          responsePreview: stage1.bodyText,
          timeoutMs: envConfig.timeoutMs,
        }),
        transport,
        listenerAlive: false,
        elapsedMs: stage1.elapsedMs,
        latencyMs: stage1.elapsedMs,
      },
    };
  }

  let listenerAlive = false;
  if (stage1.ok) {
    if (isTallyRunningBanner(stage1.bodyText)) {
      listenerAlive = true;
    } else {
      const stage1XmlCheck = validateTallyXmlResponse(stage1.bodyText, stage1.contentType);
      if (!stage1XmlCheck.valid) {
        return {
          ok: false,
          body: {
            ok: false,
            code: stage1XmlCheck.code || 'INVALID_XML',
            via: 'server-proxy',
            transport,
            listenerAlive: false,
            targetUrl: url,
            httpStatus: stage1.status,
            contentType: stage1.contentType,
            elapsedMs: stage1.elapsedMs,
            latencyMs: stage1.elapsedMs,
            summary:
              stage1XmlCheck.reason || `Endpoint ${url} did not return valid TallyPrime XML.`,
            actionHint:
              'Verify TallyPrime Client/Server & ODBC Server is enabled on port 9472 (F1 -> Settings -> Connectivity -> Client/Server configuration).',
          },
        };
      }
      listenerAlive = true;
    }
  }

  // Stage 2: POST List of Companies XML to verify company thread is unblocked and expectedCompany is loaded
  const stage2 = await fetchBoundedWithTimeout(
    url,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/xml; charset=utf-8',
        Accept: 'application/xml, text/xml, */*',
        Connection: 'close',
      },
      body: buildTallyPingRequestXml(),
    },
    stage2TimeoutMs,
    fetchImpl
  );
  const totalElapsedMs = Date.now() - probeStart;

  if (!stage2.ok || stage2.errorCode) {
    if (
      listenerAlive &&
      (stage2.errorCode === 'TALLY_TIMEOUT' || stage2.errorCode === 'TALLY_EMPTY_RESPONSE')
    ) {
      return {
        ok: false,
        body: {
          ok: false,
          code: 'TALLY_MODAL_BLOCKED',
          via: 'server-proxy',
          transport,
          listenerAlive: true,
          companyVerified: false,
          targetUrl: url,
          httpStatus: stage1.status,
          contentType: stage1.contentType || 'application/xml',
          elapsedMs: stage1.elapsedMs,
          latencyMs: stage1.elapsedMs,
          summary:
            'Port 9472 is reachable ("TallyPrime Server is Running"), but XML Export is blocked by an open popup, License/TVU limit screen, or Educational mode.',
          actionHint: `Open TallyCloud (${envConfig.serverName}), close any Client/Server configuration, About, or License/TVU popup (refresh Silver license if showing "TallyPrime EDU"), and leave "${expectedCompany}" open on Gateway of Tally.`,
        },
      };
    }

    const hasHttpStatus =
      !stage2.errorCode ||
      stage2.errorCode === 'TALLY_HTTP_ERROR' ||
      (stage2.errorCode === 'TALLY_EMPTY_RESPONSE' &&
        stage2.status >= 200 &&
        stage2.status < 500);
    return {
      ok: false,
      body: {
        ...diagnoseBrowserSyncFailure({
          targetUrl: url,
          via: 'server-proxy',
          error: stage2.errorCode
            ? { code: stage2.errorCode, message: stage2.errorMessage }
            : undefined,
          httpStatus: hasHttpStatus ? stage2.status : undefined,
          contentType: stage2.contentType,
          responsePreview: stage2.bodyText,
          timeoutMs: envConfig.timeoutMs,
        }),
        transport,
        listenerAlive,
        elapsedMs: totalElapsedMs,
        latencyMs: totalElapsedMs,
      },
    };
  }

  const xmlCheck = validateTallyXmlResponse(stage2.bodyText, stage2.contentType);
  if (!xmlCheck.valid) {
    return {
      ok: false,
      body: {
        ok: false,
        code: xmlCheck.code || 'INVALID_XML',
        via: 'server-proxy',
        transport,
        listenerAlive,
        targetUrl: url,
        httpStatus: stage2.status,
        contentType: stage2.contentType,
        elapsedMs: totalElapsedMs,
        latencyMs: totalElapsedMs,
        summary: xmlCheck.reason || `Endpoint ${url} did not return valid TallyPrime XML.`,
        actionHint:
          'Verify TallyPrime Client/Server & ODBC Server is enabled on port 9472 (F1 -> Settings -> Connectivity -> Client/Server configuration).',
      },
    };
  }

  const loadedCompanies = parseTallyCompanyListXml(stage2.bodyText);
  const hasCompanyCollection = /<COLLECTION\b/i.test(stage2.bodyText);
  const normalizedTarget = expectedCompany.toLowerCase();
  const activeCompanyMatched =
    loadedCompanies.length === 0
      ? !hasCompanyCollection
      : loadedCompanies.some((c) => {
          const lc = c.toLowerCase();
          return (
            lc === normalizedTarget ||
            lc.includes(normalizedTarget) ||
            normalizedTarget.includes(lc)
          );
        });

  if (hasCompanyCollection && !activeCompanyMatched) {
    return {
      ok: false,
      body: {
        ok: false,
        code: 'TALLY_COMPANY_NOT_LOADED',
        via: 'server-proxy',
        transport,
        listenerAlive: true,
        companyVerified: false,
        loadedCompanies,
        activeCompanyMatched: false,
        targetUrl: url,
        httpStatus: stage2.status,
        contentType: stage2.contentType || 'application/xml',
        elapsedMs: totalElapsedMs,
        latencyMs: totalElapsedMs,
        summary:
          loadedCompanies.length > 0
            ? `TallyPrime XML Server is running at ${url}, but "${expectedCompany}" is not loaded (open: ${loadedCompanies.join(', ')}).`
            : `TallyPrime XML Server is running at ${url}, but no company is currently loaded.`,
        actionHint: `Select and open "${expectedCompany}" in TallyPrime on ${envConfig.serverName} (Gateway of Tally), then retry Sync.`,
      },
    };
  }

  return {
    ok: true,
    httpStatus: stage2.status,
    contentType: stage2.contentType || 'application/xml',
    elapsedMs: totalElapsedMs,
    loadedCompanies,
    summary:
      loadedCompanies.length > 0
        ? `Connected to TallyPrime XML Server at ${url} — "${expectedCompany}" is loaded and ready (HTTP ${stage2.status}).`
        : `Connected to TallyPrime XML Server at ${url} via /api/tallyProxy (HTTP ${stage2.status}).`,
    actionHint:
      'Ready for live voucher reconciliation, Tally Data View sync, and direct TallyPrime XML punching.',
  };
}

async function runTallyTest(
  params: Record<string, unknown>,
  envConfig: ServerTallyEnvConfig,
  fetchImpl: ProxyFetchImpl,
  transport: 'cloudflare-sockets' | 'fetch' = 'fetch'
): Promise<{ status: number; body: Record<string, unknown> }> {
  const mode: 'tally-xml-9000' | 'cloud-json-api' =
    params.mode === 'cloud-json-api' ? 'cloud-json-api' : 'tally-xml-9000';
  const expectedCompany = String(params.companyName || '').trim() || envConfig.companyName;

  if (mode === 'tally-xml-9000') {
    const resolved = resolveValidatedXmlTargetUrl(params.targetUrl, envConfig, transport);
    if (!resolved.ok) {
      return { status: resolved.status, body: resolved.body };
    }
    const url = resolved.url;
    try {
      const probe = await verifyTallyCompanyLoaded(
        url,
        expectedCompany,
        envConfig,
        fetchImpl,
        transport
      );
      if (!probe.ok) {
        return { status: 200, body: probe.body };
      }
      return {
        status: 200,
        body: {
          ok: true,
          code: 'OK',
          via: 'server-proxy',
          transport,
          listenerAlive: true,
          companyVerified: true,
          loadedCompanies: probe.loadedCompanies,
          activeCompanyMatched: true,
          targetUrl: url,
          httpStatus: probe.httpStatus,
          contentType: probe.contentType,
          elapsedMs: probe.elapsedMs,
          summary: probe.summary,
          actionHint: probe.actionHint,
        },
      };
    } catch (err) {
      return {
        status: 200,
        body: {
          ...diagnoseBrowserSyncFailure({
            targetUrl: url,
            via: 'server-proxy',
            error: err,
            timeoutMs: envConfig.timeoutMs,
          }),
          transport,
        },
      };
    }
  }

  const resolvedRawUrl = String(params.targetUrl || '').trim() || envConfig.tallyCloudUrl;
  if (isTallyCloudWebPortalUrl(resolvedRawUrl)) {
    return {
      status: 200,
      body: buildPortalRejectionBody(resolvedRawUrl, envConfig, transport),
    };
  }

  const validation = validateProxyTargetUrl(resolvedRawUrl, envConfig.allowedHosts);
  if (!validation.valid || !validation.normalizedUrl) {
    return {
      status: 400,
      body: {
        ok: false,
        code:
          validation.code === 'HOST_NOT_ALLOWED' || validation.code === 'BLOCKED_PRIVATE_HOST'
            ? validation.code
            : 'HTTP_ERROR',
        via: 'server-proxy',
        transport,
        targetUrl: resolvedRawUrl,
        summary: validation.error || 'Invalid endpoint URL.',
        actionHint:
          'Use the server-configured Shobhit Enterprises profile or update ALLOWED_TALLY_HOSTS in server environment settings.',
      },
    };
  }

  const url = validation.normalizedUrl;

  try {

    const cloudHeaders: Record<string, string> = {
      Accept: 'application/json, text/plain, */*',
    };
    if (envConfig.apiToken) {
      cloudHeaders.Authorization = `Bearer ${envConfig.apiToken}`;
    }

    const upstream = await fetchBoundedWithTimeout(
      url,
      {
        method: 'GET',
        headers: cloudHeaders,
      },
      envConfig.timeoutMs,
      fetchImpl
    );

    if (upstream.status >= 300 && upstream.status < 400) {
      return {
        status: 200,
        body: {
          ok: false,
          code: 'HTML_PORTAL_RESPONSE',
          via: 'server-proxy',
          transport,
          targetUrl: url,
          httpStatus: upstream.status,
          contentType: upstream.contentType,
          elapsedMs: upstream.elapsedMs,
          summary: `${url} redirected (HTTP ${upstream.status}) to a web login page rather than returning an API response.`,
          actionHint:
            'Use Sync Source "TallyPrime XML Server (Port 9472)" via /api/tallyProxy, or paste/export JSON & TallyPrime XML.',
        },
      };
    }

    if (!upstream.ok || upstream.errorCode) {
      const hasHttpStatus =
        !upstream.errorCode ||
        upstream.errorCode === 'TALLY_HTTP_ERROR' ||
        (upstream.errorCode === 'TALLY_EMPTY_RESPONSE' && upstream.status >= 200 && upstream.status < 500);
      return {
        status: 200,
        body: {
          ...diagnoseBrowserSyncFailure({
            targetUrl: url,
            via: 'server-proxy',
            error: upstream.errorCode
              ? { code: upstream.errorCode, message: upstream.errorMessage }
              : undefined,
            httpStatus: hasHttpStatus ? upstream.status : undefined,
            contentType: upstream.contentType,
            responsePreview: upstream.bodyText,
            timeoutMs: envConfig.timeoutMs,
          }),
          transport,
          elapsedMs: upstream.elapsedMs,
        },
      };
    }

    const jsonCheck = validateCloudJsonResponse(upstream.bodyText, upstream.contentType);
    if (!jsonCheck.valid) {
      return {
        status: 200,
        body: {
          ok: false,
          code: jsonCheck.code || 'INVALID_JSON',
          via: 'server-proxy',
          transport,
          targetUrl: url,
          httpStatus: upstream.status,
          contentType: upstream.contentType,
          elapsedMs: upstream.elapsedMs,
          summary:
            jsonCheck.code === 'HTML_PORTAL_RESPONSE'
              ? `${url} returned a TallyCloud web portal page (HTML) instead of a JSON voucher feed.`
              : jsonCheck.reason || `${url} returned invalid JSON.`,
          actionHint:
            'Switch Sync Source to "TallyPrime XML Server (Port 9472)" via /api/tallyProxy, or paste a JSON snapshot / use Export JSON & TallyPrime XML.',
        },
      };
    }

    const normalized = normalizeCloudErpPayload(jsonCheck.parsed);
    return {
      status: 200,
      body: {
        ok: true,
        code: 'OK',
        via: 'server-proxy',
        transport,
        targetUrl: url,
        httpStatus: upstream.status,
        contentType: upstream.contentType || 'application/json',
        elapsedMs: upstream.elapsedMs,
        voucherCount: normalized.length,
        summary: `Cloud ERP API reachable at ${url} via /api/tallyProxy (${normalized.length} voucher(s) detected).`,
        actionHint: 'Click Save & Reconcile to sync vouchers into the dual-column workspace.',
      },
    };
  } catch (err) {
    return {
      status: 200,
      body: {
        ...diagnoseBrowserSyncFailure({
          targetUrl: url,
          via: 'server-proxy',
          error: err,
          timeoutMs: envConfig.timeoutMs,
        }),
        transport,
      },
    };
  }
}

async function runTallySync(
  params: Record<string, unknown>,
  envConfig: ServerTallyEnvConfig,
  fetchImpl: ProxyFetchImpl,
  transport: 'cloudflare-sockets' | 'fetch' = 'fetch'
): Promise<{ status: number; body: Record<string, unknown> }> {
  const mode: 'tally-xml-9000' | 'cloud-json-api' =
    params.mode === 'cloud-json-api' ? 'cloud-json-api' : 'tally-xml-9000';
  const effectiveCompany = String(params.companyName || '').trim() || envConfig.companyName;

  let url: string;
  if (mode === 'tally-xml-9000') {
    const resolved = resolveValidatedXmlTargetUrl(params.targetUrl, envConfig, transport, true);
    if (!resolved.ok) {
      return { status: resolved.status, body: resolved.body };
    }
    url = resolved.url;
  } else {
    const resolvedRawUrl = String(params.targetUrl || '').trim() || envConfig.tallyCloudUrl;
    if (isTallyCloudWebPortalUrl(resolvedRawUrl)) {
      return {
        status: 200,
        body: buildPortalRejectionBody(resolvedRawUrl, envConfig, transport, true),
      };
    }
    const validation = validateProxyTargetUrl(resolvedRawUrl, envConfig.allowedHosts);
    if (!validation.valid || !validation.normalizedUrl) {
      return {
        status: 400,
        body: {
          ok: false,
          code:
            validation.code === 'HOST_NOT_ALLOWED' || validation.code === 'BLOCKED_PRIVATE_HOST'
              ? validation.code
              : 'HTTP_ERROR',
          via: 'server-proxy',
          transport,
          targetUrl: resolvedRawUrl,
          summary: validation.error || 'Invalid endpoint URL.',
          actionHint:
            'Use the server-configured Shobhit Enterprises profile or add your host to ALLOWED_TALLY_HOSTS.',
          vouchers: [],
        },
      };
    }
    url = validation.normalizedUrl;
  }

  try {
    // Mandatory pre-flight health check: confirm TallyPrime port 9472 is running and target company is loaded before syncing
    let preflightCompanies: string[] = [];
    if (mode === 'tally-xml-9000') {
      const preflight = await verifyTallyCompanyLoaded(
        url,
        effectiveCompany,
        envConfig,
        fetchImpl,
        transport
      );
      if (!preflight.ok) {
        return {
          status: 200,
          body: {
            ...preflight.body,
            vouchers: [],
          },
        };
      }
      preflightCompanies = preflight.loadedCompanies;
    }

    const cloudHeaders: Record<string, string> = {
      Accept: 'application/json, text/plain, */*',
    };
    if (envConfig.apiToken) {
      cloudHeaders.Authorization = `Bearer ${envConfig.apiToken}`;
    }

    const upstream =
      mode === 'tally-xml-9000'
        ? await fetchBoundedWithTimeout(
            url,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/xml; charset=utf-8',
                Accept: 'application/xml, text/xml, */*',
                Connection: 'close',
              },
              body: buildTallyVoucherExportRequestXml(effectiveCompany),
            },
            envConfig.timeoutMs,
            fetchImpl
          )
        : await fetchBoundedWithTimeout(
            url,
            {
              method: 'GET',
              headers: cloudHeaders,
            },
            envConfig.timeoutMs,
            fetchImpl
          );

    if (upstream.status >= 300 && upstream.status < 400) {
      return {
        status: 200,
        body: {
          ok: false,
          code: 'HTML_PORTAL_RESPONSE',
          via: 'server-proxy',
          targetUrl: url,
          httpStatus: upstream.status,
          contentType: upstream.contentType,
          elapsedMs: upstream.elapsedMs,
          summary: `${url} redirected (HTTP ${upstream.status}) to a TallyCloud web portal page instead of returning voucher data.`,
          actionHint:
            'Switch Sync Source to "TallyPrime XML Server (Port 9472)" via /api/tallyProxy or paste a JSON snapshot in Configure Connector.',
          vouchers: [],
        },
      };
    }

    if (!upstream.ok || upstream.errorCode) {
      const hasHttpStatus =
        !upstream.errorCode ||
        upstream.errorCode === 'TALLY_HTTP_ERROR' ||
        (upstream.errorCode === 'TALLY_EMPTY_RESPONSE' && upstream.status >= 200 && upstream.status < 500);
      return {
        status: 200,
        body: {
          ...diagnoseBrowserSyncFailure({
            targetUrl: url,
            via: 'server-proxy',
            error: upstream.errorCode
              ? { code: upstream.errorCode, message: upstream.errorMessage }
              : undefined,
            httpStatus: hasHttpStatus ? upstream.status : undefined,
            contentType: upstream.contentType,
            responsePreview: upstream.bodyText,
            timeoutMs: envConfig.timeoutMs,
          }),
          elapsedMs: upstream.elapsedMs,
          vouchers: [],
        },
      };
    }

    if (mode === 'tally-xml-9000') {
      const xmlCheck = validateTallyXmlResponse(upstream.bodyText, upstream.contentType);
      if (!xmlCheck.valid) {
        return {
          status: 200,
          body: {
            ok: false,
            code: xmlCheck.code || 'INVALID_XML',
            via: 'server-proxy',
            targetUrl: url,
            httpStatus: upstream.status,
            contentType: upstream.contentType,
            elapsedMs: upstream.elapsedMs,
            summary: xmlCheck.reason || `Endpoint ${url} returned invalid TallyPrime XML.`,
            actionHint:
              'Confirm company "Shobhit Enterprises" is open in TallyPrime and XML/ODBC port 9472 is active. Cached snapshot & XML export remain ready.',
            vouchers: [],
          },
        };
      }

      const vouchers = parseTallyXmlVouchers(upstream.bodyText);
      return {
        status: 200,
        body: {
          ok: true,
          code: 'OK',
          via: 'server-proxy',
          transport,
          companyVerified: true,
          loadedCompanies: preflightCompanies,
          targetUrl: url,
          httpStatus: upstream.status,
          contentType: upstream.contentType || 'application/xml',
          elapsedMs: upstream.elapsedMs,
          voucherCount: vouchers.length,
          summary: `Pulled ${vouchers.length} voucher(s) from TallyPrime (${effectiveCompany}) via /api/tallyProxy.`,
          actionHint: 'Dual-column reconciliation updated.',
          vouchers,
        },
      };
    }

    const jsonCheck = validateCloudJsonResponse(upstream.bodyText, upstream.contentType);
    if (!jsonCheck.valid) {
      return {
        status: 200,
        body: {
          ok: false,
          code: jsonCheck.code || 'INVALID_JSON',
          via: 'server-proxy',
          targetUrl: url,
          httpStatus: upstream.status,
          contentType: upstream.contentType,
          elapsedMs: upstream.elapsedMs,
          summary:
            jsonCheck.code === 'HTML_PORTAL_RESPONSE'
              ? `${url} returned a TallyCloud web portal page (HTML) instead of a JSON voucher feed.`
              : jsonCheck.reason || `${url} returned invalid JSON.`,
          actionHint:
            'Switch Sync Source to "TallyPrime XML Server (Port 9472)" via /api/tallyProxy or import a valid JSON feed in Configure Connector.',
          vouchers: [],
        },
      };
    }

    const vouchers = normalizeCloudErpPayload(jsonCheck.parsed);
    return {
      status: 200,
      body: {
        ok: true,
        code: 'OK',
        via: 'server-proxy',
        targetUrl: url,
        httpStatus: upstream.status,
        contentType: upstream.contentType || 'application/json',
        elapsedMs: upstream.elapsedMs,
        voucherCount: vouchers.length,
        summary: `Synced ${vouchers.length} voucher(s) from ${url} via /api/tallyProxy.`,
        actionHint: 'Dual-column reconciliation updated.',
        vouchers,
      },
    };
  } catch (err) {
    return {
      status: 200,
      body: {
        ...diagnoseBrowserSyncFailure({
          targetUrl: url,
          via: 'server-proxy',
          error: err,
          timeoutMs: envConfig.timeoutMs,
        }),
        vouchers: [],
      },
    };
  }
}

async function runTallyPush(
  params: Record<string, unknown>,
  envConfig: ServerTallyEnvConfig,
  fetchImpl: ProxyFetchImpl,
  transport: 'cloudflare-sockets' | 'fetch' = 'fetch'
): Promise<{ status: number; body: Record<string, unknown> }> {
  const xmlPayload = typeof params.xmlPayload === 'string' ? params.xmlPayload : '';
  const targetUrl = params.targetUrl;
  const effectiveCompany = String(params.companyName || '').trim() || envConfig.companyName;

  const resolved = resolveValidatedXmlTargetUrl(targetUrl, envConfig, transport);
  if (!resolved.ok) {
    return { status: resolved.status, body: resolved.body };
  }

  if (!xmlPayload || !xmlPayload.includes('<ENVELOPE>')) {
    return {
      status: 400,
      body: {
        ok: false,
        code: 'INVALID_XML',
        via: 'server-proxy',
        transport,
        targetUrl: resolved.url,
        summary: 'Invalid TallyPrime XML payload (<ENVELOPE> root missing).',
        actionHint: 'Use Export TallyPrime XML to download the voucher package directly.',
      },
    };
  }

  const url = resolved.url;

  try {
    // Mandatory pre-flight health check: confirm company is loaded before punching XML vouchers
    const preflight = await verifyTallyCompanyLoaded(
      url,
      effectiveCompany,
      envConfig,
      fetchImpl,
      transport
    );
    if (!preflight.ok) {
      return { status: 200, body: preflight.body };
    }

    const upstream = await fetchBoundedWithTimeout(
      url,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/xml; charset=utf-8',
          Accept: 'application/xml, text/xml, */*',
          Connection: 'close',
        },
        body: xmlPayload,
      },
      envConfig.timeoutMs,
      fetchImpl
    );

    if (upstream.status >= 300 && upstream.status < 400) {
      return {
        status: 200,
        body: {
          ok: false,
          code: 'HTML_PORTAL_RESPONSE',
          via: 'server-proxy',
          targetUrl: url,
          httpStatus: upstream.status,
          elapsedMs: upstream.elapsedMs,
          summary: `${url} redirected (HTTP ${upstream.status}) instead of accepting TallyPrime XML.`,
          actionHint: 'Verify port 9472 points to TallyPrime XML Server. XML fallback file downloaded.',
        },
      };
    }

    if (
      !upstream.ok ||
      upstream.errorCode ||
      isHtmlPortalResponse(upstream.bodyText, upstream.contentType)
    ) {
      const hasHttpStatus =
        !upstream.errorCode ||
        upstream.errorCode === 'TALLY_HTTP_ERROR' ||
        (upstream.errorCode === 'TALLY_EMPTY_RESPONSE' && upstream.status >= 200 && upstream.status < 500);
      return {
        status: 200,
        body: {
          ...diagnoseBrowserSyncFailure({
            targetUrl: url,
            via: 'server-proxy',
            error: upstream.errorCode
              ? { code: upstream.errorCode, message: upstream.errorMessage }
              : undefined,
            httpStatus: hasHttpStatus ? upstream.status : undefined,
            contentType: upstream.contentType,
            responsePreview: upstream.bodyText,
            timeoutMs: envConfig.timeoutMs,
          }),
          elapsedMs: upstream.elapsedMs,
        },
      };
    }

    const xmlCheck = validateTallyXmlResponse(upstream.bodyText, upstream.contentType);
    const parsed = parseTallyImportResponse(upstream.bodyText);
    if (!xmlCheck.valid || !parsed.ok) {
      return {
        status: 200,
        body: {
          ok: false,
          code: xmlCheck.code || 'HTTP_ERROR',
          via: 'server-proxy',
          targetUrl: url,
          httpStatus: upstream.status,
          elapsedMs: upstream.elapsedMs,
          summary: parsed.lineError
            ? `TallyPrime reported an import error: ${parsed.lineError}`
            : xmlCheck.reason || `TallyPrime returned ${parsed.errors} error(s) while importing vouchers.`,
          actionHint: `Ensure company "${envConfig.companyName}" is open in TallyPrime and ledgers exist, or import the downloaded XML manually.`,
          tallyResult: parsed,
        },
      };
    }

    return {
      status: 200,
      body: {
        ok: true,
        code: 'OK',
        via: 'server-proxy',
        targetUrl: url,
        httpStatus: upstream.status,
        elapsedMs: upstream.elapsedMs,
        summary: `Pushed directly to TallyPrime at ${url} via /api/tallyProxy (${parsed.created} created, ${parsed.altered} altered).`,
        actionHint: 'Vouchers are live inside TallyPrime.',
        tallyResult: parsed,
      },
    };
  } catch (err) {
    return {
      status: 200,
      body: {
        ...diagnoseBrowserSyncFailure({
          targetUrl: url,
          via: 'server-proxy',
          error: err,
          timeoutMs: envConfig.timeoutMs,
        }),
      },
    };
  }
}

async function runTallyDataFetch(
  params: Record<string, unknown>,
  envConfig: ServerTallyEnvConfig,
  fetchImpl: ProxyFetchImpl,
  transport: 'cloudflare-sockets' | 'fetch' = 'fetch'
): Promise<{ status: number; body: Record<string, unknown> }> {
  const effectiveCompany = String(params.companyName || '').trim() || envConfig.companyName;
  const fromDate = typeof params.fromDate === 'string' ? params.fromDate : undefined;
  const toDate = typeof params.toDate === 'string' ? params.toDate : undefined;

  const resolved = resolveValidatedXmlTargetUrl(params.targetUrl, envConfig, transport);
  if (!resolved.ok) {
    return { status: resolved.status, body: resolved.body };
  }

  const url = resolved.url;
  const startedAt = Date.now();

  const postTallyXml = (xmlBody: string, timeoutOverrideMs = envConfig.timeoutMs) =>
    fetchBoundedWithTimeout(
      url,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/xml; charset=utf-8',
          Accept: 'application/xml, text/xml, */*',
          Connection: 'close',
        },
        body: xmlBody,
      },
      timeoutOverrideMs,
      fetchImpl
    );

  try {
    // Mandatory pre-flight health check: confirm Port 9472 is running & target company is loaded before syncing data collections
    const preflight = await verifyTallyCompanyLoaded(
      url,
      effectiveCompany,
      envConfig,
      fetchImpl,
      transport
    );
    if (!preflight.ok) {
      return { status: 200, body: preflight.body };
    }

    const ledgersUpstream = await postTallyXml(
      buildTallyLedgersRequestXml(effectiveCompany, fromDate, toDate)
    );
    const firstLatencyMs = Date.now() - startedAt;

    if (ledgersUpstream.status >= 300 && ledgersUpstream.status < 400) {
      return {
        status: 200,
        body: {
          ok: false,
          code: 'HTML_PORTAL_RESPONSE',
          via: 'server-proxy',
          targetUrl: url,
          httpStatus: ledgersUpstream.status,
          latencyMs: firstLatencyMs,
          summary: `${url} redirected (HTTP ${ledgersUpstream.status}) instead of returning TallyPrime XML.`,
          actionHint:
            'Ensure TallyPrime XML Server port 9472 is reachable without web portal redirects.',
        },
      };
    }

    if (!ledgersUpstream.ok || ledgersUpstream.errorCode) {
      const hasHttpStatus =
        !ledgersUpstream.errorCode ||
        ledgersUpstream.errorCode === 'TALLY_HTTP_ERROR' ||
        (ledgersUpstream.errorCode === 'TALLY_EMPTY_RESPONSE' &&
          ledgersUpstream.status >= 200 &&
          ledgersUpstream.status < 500);
      return {
        status: 200,
        body: {
          ...diagnoseBrowserSyncFailure({
            targetUrl: url,
            via: 'server-proxy',
            error: ledgersUpstream.errorCode
              ? { code: ledgersUpstream.errorCode, message: ledgersUpstream.errorMessage }
              : undefined,
            httpStatus: hasHttpStatus ? ledgersUpstream.status : undefined,
            contentType: ledgersUpstream.contentType,
            responsePreview: ledgersUpstream.bodyText,
            timeoutMs: envConfig.timeoutMs,
          }),
          elapsedMs: ledgersUpstream.elapsedMs,
          latencyMs: ledgersUpstream.elapsedMs,
        },
      };
    }

    const ledgerXmlCheck = validateTallyXmlResponse(
      ledgersUpstream.bodyText,
      ledgersUpstream.contentType
    );
    if (!ledgerXmlCheck.valid) {
      return {
        status: 200,
        body: {
          ok: false,
          code: ledgerXmlCheck.code || 'INVALID_XML',
          via: 'server-proxy',
          targetUrl: url,
          httpStatus: ledgersUpstream.status,
          latencyMs: firstLatencyMs,
          summary:
            ledgerXmlCheck.reason || `Endpoint ${url} did not return valid TallyPrime XML.`,
          actionHint: `Verify company "${effectiveCompany}" is open in TallyPrime and XML/ODBC port 9472 is enabled.`,
        },
      };
    }

    // Run secondary XML exports sequentially with a bounded per-query timeout and circuit breaker
    // so single-user TallyPrime Silver (port 9472) never stalls on concurrent sockets.
    const secondaryTimeoutMs = Math.min(envConfig.timeoutMs, 6000);
    const isTransportFailure = (code?: string) =>
      code === 'TALLY_TIMEOUT' ||
      code === 'TALLY_CONN_REFUSED' ||
      code === 'TALLY_UNREACHABLE' ||
      code === 'TALLY_EMPTY_RESPONSE';

    let circuitOpen = false;
    const partialWarnings: string[] = [];
    const runSecondary = async (label: string, xmlBody: string) => {
      if (circuitOpen) {
        partialWarnings.push(`${label} skipped after transport timeout`);
        return { ok: false, bodyText: '', errorCode: 'TALLY_TIMEOUT' };
      }
      const res = await postTallyXml(xmlBody, secondaryTimeoutMs);
      if (!res.ok) {
        partialWarnings.push(
          `${label} failed (${res.errorCode || `HTTP ${res.status}`})`
        );
        if (isTransportFailure(res.errorCode)) {
          circuitOpen = true;
        }
      }
      return res;
    };

    const billsResult = await runSecondary(
      'Outstanding Bills',
      buildTallyOutstandingBillsRequestXml(effectiveCompany, fromDate, toDate)
    );
    const stockResult = await runSecondary(
      'Stock Summary',
      buildTallyStockSummaryRequestXml(effectiveCompany, fromDate, toDate)
    );
    const costResult = await runSecondary(
      'Cost Centers',
      buildTallyCostCentersRequestXml(effectiveCompany, fromDate, toDate)
    );
    const vouchersResult = await runSecondary(
      'Voucher Stats',
      buildTallyVoucherStatsRequestXml(effectiveCompany, fromDate, toDate)
    );

    const ledgers = parseTallyLedgersXml(ledgersUpstream.bodyText);
    const outstandingBills = billsResult.ok
      ? parseTallyOutstandingBillsXml(billsResult.bodyText)
      : [];
    const stockSummary = stockResult.ok ? parseTallyStockSummaryXml(stockResult.bodyText) : [];
    const costCenters = costResult.ok ? parseTallyCostCentersXml(costResult.bodyText) : [];
    const voucherStats = vouchersResult.ok
      ? parseTallyVoucherStatsXml(vouchersResult.bodyText)
      : { ...EMPTY_VOUCHER_BREAKDOWN };
    const vouchers = vouchersResult.ok
      ? parseTallyDayBookVouchersXml(vouchersResult.bodyText)
      : [];

    const totalLatencyMs = Date.now() - startedAt;
    const anyPartialError = partialWarnings.length > 0;

    const snapshot = {
      companyName: effectiveCompany,
      serverName: envConfig.serverName,
      serverUrl: url,
      fetchedAt: new Date().toISOString(),
      latencyMs: totalLatencyMs,
      connectivity: anyPartialError ? ('degraded' as const) : ('online' as const),
      voucherStats,
      ledgers,
      outstandingBills,
      stockSummary,
      costCenters,
      vouchers,
      partialWarnings,
    };

    return {
      status: 200,
      body: {
        ok: true,
        code: 'OK',
        via: 'server-proxy',
        transport,
        companyVerified: true,
        loadedCompanies: preflight.loadedCompanies,
        targetUrl: url,
        httpStatus: ledgersUpstream.status,
        latencyMs: totalLatencyMs,
        summary: `Synced ${ledgers.length} ledger(s), ${outstandingBills.length} outstanding bill(s), ${stockSummary.length} stock item(s), and ${costCenters.length} cost center(s) from ${effectiveCompany}.`,
        actionHint: anyPartialError
          ? `Partial sync (${partialWarnings.join('; ')}). Retry Sync Tally Data when TallyPrime Silver is idle on Gateway of Tally.`
          : 'Tally Data View updated via /api/tally/data.',
        snapshot,
      },
    };
  } catch (err) {
    return {
      status: 200,
      body: {
        ...diagnoseBrowserSyncFailure({
          targetUrl: url,
          via: 'server-proxy',
          error: err,
          timeoutMs: envConfig.timeoutMs,
        }),
        latencyMs: Date.now() - startedAt,
      },
    };
  }
}

/**
 * Runtime-agnostic TallyProxy request handler shared across Express (`server.ts`),
 * Vercel Serverless Functions (`api/`), Netlify Functions (`netlify/functions/`),
 * and Cloudflare Pages Functions (`functions/api/`).
 */
export async function handleTallyProxyRequest(
  input: ProxyRequestInput,
  env: Record<string, string | undefined> = typeof process !== 'undefined' ? process.env : {},
  fetchImpl: ProxyFetchImpl = fetch
): Promise<ProxyResponseOutput> {
  const corsHeaders = buildSafeCorsHeaders(input.headers, env);
  const method = String(input.method || 'GET').toUpperCase();
  const pathname = String(input.pathname || '/api/tallyProxy');

  if (method === 'OPTIONS') {
    return {
      status: 204,
      headers: {
        ...corsHeaders,
        Allow: ALLOWED_PROXY_METHODS_HEADER,
      },
      body: null,
    };
  }

  const jsonHeaders: Record<string, string> = {
    ...corsHeaders,
    'Content-Type': 'application/json; charset=utf-8',
  };

  if (!ALLOWED_PROXY_METHODS.includes(method as (typeof ALLOWED_PROXY_METHODS)[number])) {
    return {
      status: 405,
      headers: {
        ...jsonHeaders,
        Allow: ALLOWED_PROXY_METHODS_HEADER,
      },
      body: {
        ok: false,
        code: 'METHOD_NOT_ALLOWED',
        via: 'server-proxy',
        method,
        path: pathname,
        allowedMethods: [...ALLOWED_PROXY_METHODS],
        summary: `HTTP ${method} is not allowed on ${pathname}. Allowed methods: ${ALLOWED_PROXY_METHODS_HEADER}.`,
        actionHint:
          'Use GET for health/status checks, POST with a JSON command or TallyPrime XML payload, or OPTIONS for CORS preflight.',
      },
    };
  }

  const parsedPayload = parseProxyPayload(input);
  if (!parsedPayload.ok) {
    return {
      status: parsedPayload.status,
      headers: jsonHeaders,
      body: {
        ok: false,
        code: parsedPayload.code,
        via: 'server-proxy',
        method,
        path: pathname,
        summary: parsedPayload.summary,
        actionHint: parsedPayload.actionHint,
      },
    };
  }

  // Validate explicit action parameter if provided on /api/tallyProxy (or /api/tally/:action)
  const normalizedPath = pathname.replace(/\/+$/, '').toLowerCase();
  const subActionMatch = normalizedPath.match(/\/api\/tally\/([^/]+)$/);
  const explicitActionRaw =
    subActionMatch?.[1] ||
    String(
      (parsedPayload.params.action as string | undefined) ||
        getQueryParam(input.query, 'action') ||
        ''
    )
      .trim()
      .toLowerCase();

  if (
    explicitActionRaw &&
    !VALID_PROXY_ACTIONS.includes(explicitActionRaw as TallyProxyRouteAction)
  ) {
    return {
      status: 400,
      headers: jsonHeaders,
      body: {
        ok: false,
        code: 'INVALID_ACTION',
        via: 'server-proxy',
        method,
        path: pathname,
        action: explicitActionRaw,
        allowedActions: [...VALID_PROXY_ACTIONS],
        summary: `Unsupported Tally proxy action "${explicitActionRaw}".`,
        actionHint: `Use one of: ${VALID_PROXY_ACTIONS.join(', ')}.`,
      },
    };
  }

  const envConfig = resolveServerTallyConfig(env);
  const action = resolveTallyProxyAction({
    ...input,
    body: parsedPayload.normalizedBody,
  });
  const params = { ...parsedPayload.params };
  if (typeof params.targetUrl === 'string' && isLegacyShobhitXmlUrl(params.targetUrl)) {
    params.targetUrl = envConfig.tallyXmlServerUrl;
  }

  const transport: 'cloudflare-sockets' | 'fetch' =
    env.__TALLY_PROXY_TRANSPORT === 'cloudflare-sockets' ? 'cloudflare-sockets' : 'fetch';

  if (action === 'health') {
    return { status: 200, headers: jsonHeaders, body: buildHealthPayload(envConfig, transport) };
  }
  if (action === 'test') {
    const result = await runTallyTest(params, envConfig, fetchImpl, transport);
    return { status: result.status, headers: jsonHeaders, body: result.body };
  }
  if (action === 'push') {
    const roleHeader = getSingleHeader(input.headers, 'x-erp-user-role').trim();
    if (roleHeader && !hasServerRolePermission(roleHeader, 'billing_tally.vouchers.punch')) {
      return {
        status: 403,
        headers: jsonHeaders,
        body: {
          ok: false,
          code: 'PERMISSION_DENIED',
          via: 'server-proxy',
          summary: 'Permission denied: your role cannot punch vouchers to Tally.',
          actionHint: 'Ask an ERP Administrator to enable Billing & Punch to Tally permissions.',
        },
      };
    }
    const result = await runTallyPush(params, envConfig, fetchImpl, transport);
    return { status: result.status, headers: jsonHeaders, body: result.body };
  }
  if (action === 'data') {
    const result = await runTallyDataFetch(params, envConfig, fetchImpl, transport);
    return { status: result.status, headers: jsonHeaders, body: result.body };
  }

  const result = await runTallySync(params, envConfig, fetchImpl, transport);
  return { status: result.status, headers: jsonHeaders, body: result.body };
}

/**
 * Web Fetch standard adapter for Cloudflare Pages Functions, Netlify Functions v2,
 * and Edge/Worker runtimes.
 */
export async function handleWebFetchRequest(
  request: Request,
  env: Record<string, string | undefined> = typeof process !== 'undefined' ? process.env : {},
  fetchImpl: ProxyFetchImpl = fetch
): Promise<Response> {
  const parsedUrl = new URL(request.url);
  const query: Record<string, string> = {};
  parsedUrl.searchParams.forEach((value, key) => {
    query[key] = value;
  });

  const headers: Record<string, string> = {};
  request.headers.forEach((value, key) => {
    headers[key] = value;
  });
  if (!headers.host && !headers['x-forwarded-host'] && parsedUrl.host) {
    headers.host = parsedUrl.host;
  }

  const method = request.method.toUpperCase();
  let body: unknown = undefined;

  // Only read request body for POST; OPTIONS and unsupported methods fail fast inside handleTallyProxyRequest
  if (method === 'POST') {
    const rawText = await request.text();
    if (rawText.length > MAX_REQUEST_BODY_BYTES) {
      return new Response(
        JSON.stringify({
          ok: false,
          code: 'PAYLOAD_TOO_LARGE',
          via: 'server-proxy',
          method,
          path: parsedUrl.pathname,
          summary: 'Request payload exceeds the 2 MB limit.',
          actionHint: 'Reduce payload size or split voucher XML batches into smaller chunks.',
        }),
        {
          status: 413,
          headers: {
            ...buildSafeCorsHeaders(headers, env),
            'Content-Type': 'application/json; charset=utf-8',
          },
        }
      );
    }
    body = rawText;
  }

  const result = await handleTallyProxyRequest(
    {
      method,
      pathname: parsedUrl.pathname,
      query,
      body,
      headers,
    },
    env,
    fetchImpl
  );

  if (result.status === 204 || result.body === null) {
    return new Response(null, { status: result.status, headers: result.headers });
  }

  return new Response(JSON.stringify(result.body), {
    status: result.status,
    headers: result.headers,
  });
}
