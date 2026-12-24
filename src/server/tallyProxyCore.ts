import {
  DEFAULT_ALLOWED_TALLY_HOSTS,
  resolveServerTallyConfig,
  ServerTallyEnvConfig,
  validateProxyTargetUrl,
} from '../utils/tallyProxySecurity';
import {
  buildTallyPingRequestXml,
  buildTallyVoucherExportRequestXml,
  diagnoseBrowserSyncFailure,
  isHtmlPortalResponse,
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
  parseTallyLedgersXml,
  parseTallyOutstandingBillsXml,
  parseTallyStockSummaryXml,
  parseTallyVoucherStatsXml,
} from '../utils/tallyDataView';

const MAX_RESPONSE_BYTES = 5 * 1024 * 1024; // 5 MB safety cap

export type TallyProxyRouteAction = 'health' | 'test' | 'sync' | 'push' | 'data';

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
 * Only reflects an explicit Origin when it matches the request's Host / X-Forwarded-Host
 * or configured APP_URL (never emits wildcard `*` for cross-origin hosts).
 */
export function buildSafeCorsHeaders(
  headers: Record<string, string | string[] | undefined> | undefined,
  env: Record<string, string | undefined> = {}
): Record<string, string> {
  const out: Record<string, string> = {
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS, PUT, DELETE',
    'Access-Control-Allow-Headers': 'Content-Type, X-Requested-With, Authorization',
    'Cache-Control': 'no-store',
    Vary: 'Origin',
  };

  const origin = getSingleHeader(headers, 'origin').trim();
  const host = (
    getSingleHeader(headers, 'x-forwarded-host') || getSingleHeader(headers, 'host')
  )
    .trim()
    .toLowerCase();

  if (!origin) {
    return out;
  }

  try {
    const parsedOrigin = new URL(origin);
    const originHost = parsedOrigin.host.toLowerCase();
    const configuredAppUrl = (env.APP_URL || '').trim();
    let appOrigin = '';
    if (configuredAppUrl) {
      try {
        appOrigin = new URL(configuredAppUrl).origin.toLowerCase();
      } catch {
        // ignore malformed APP_URL
      }
    }

    if (
      (host && originHost === host) ||
      (appOrigin && parsedOrigin.origin.toLowerCase() === appOrigin)
    ) {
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
    if (queryAction === 'test' || queryAction === 'sync' || queryAction === 'data') {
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

export function buildHealthPayload(cfg: ServerTallyEnvConfig): Record<string, unknown> {
  return {
    ok: true,
    proxy: 'active',
    route: '/api/tallyProxy',
    aliases: ['/api/TallyProxy', '/api/tally/health', '/api/tally/test', '/api/tally/sync', '/api/tally/push', '/api/tally/data'],
    timeoutMs: cfg.timeoutMs,
    allowedHosts: cfg.allowedHosts,
    defaultHosts: DEFAULT_ALLOWED_TALLY_HOSTS,
    profile: {
      providerName: 'Shobhit TallyCloud',
      endpointUrl: cfg.tallyCloudUrl,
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
    const errorCode = ok ? undefined : resp.status >= 400 ? 'TALLY_HTTP_ERROR' : undefined;

    return {
      status: resp.status,
      ok,
      contentType,
      bodyText: text.slice(0, MAX_RESPONSE_BYTES),
      elapsedMs,
      errorCode,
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

function normalizeBodyParams(input: ProxyRequestInput): Record<string, unknown> {
  const queryParams: Record<string, unknown> = {
    targetUrl: getQueryParam(input.query, 'targetUrl') || undefined,
    companyName: getQueryParam(input.query, 'companyName') || undefined,
    mode: getQueryParam(input.query, 'mode') || undefined,
    fromDate: getQueryParam(input.query, 'fromDate') || undefined,
    toDate: getQueryParam(input.query, 'toDate') || undefined,
  };

  if (typeof input.body === 'string') {
    const trimmed = input.body.trim();
    if (trimmed.includes('<ENVELOPE>')) {
      return { ...queryParams, xmlPayload: trimmed };
    }
    if (trimmed.startsWith('{')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (parsed && typeof parsed === 'object') {
          return { ...queryParams, ...(parsed as Record<string, unknown>) };
        }
      } catch {
        // leave queryParams
      }
    }
    return queryParams;
  }

  if (input.body && typeof input.body === 'object') {
    return { ...queryParams, ...(input.body as Record<string, unknown>) };
  }

  return queryParams;
}

async function runTallyTest(
  params: Record<string, unknown>,
  envConfig: ServerTallyEnvConfig,
  fetchImpl: ProxyFetchImpl
): Promise<{ status: number; body: Record<string, unknown> }> {
  const mode: 'tally-xml-9000' | 'cloud-json-api' =
    params.mode === 'cloud-json-api' ? 'cloud-json-api' : 'tally-xml-9000';
  const resolvedRawUrl =
    String(params.targetUrl || '').trim() ||
    (mode === 'tally-xml-9000' ? envConfig.tallyXmlServerUrl : envConfig.tallyCloudUrl);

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

    const upstream =
      mode === 'tally-xml-9000'
        ? await fetchBoundedWithTimeout(
            url,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/xml; charset=utf-8',
                Accept: 'application/xml, text/xml, */*',
              },
              body: buildTallyPingRequestXml(),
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
          summary: `${url} redirected (HTTP ${upstream.status}) to a web login page rather than returning an API response.`,
          actionHint:
            'Use Sync Source "TallyPrime XML Server (Port 9000)" via /api/tallyProxy, or paste/export JSON & TallyPrime XML.',
        },
      };
    }

    if (!upstream.ok || upstream.errorCode) {
      return {
        status: 200,
        body: {
          ...diagnoseBrowserSyncFailure({
            targetUrl: url,
            via: 'server-proxy',
            error: upstream.errorCode
              ? { code: upstream.errorCode, message: upstream.errorMessage }
              : undefined,
            httpStatus: upstream.errorCode ? undefined : upstream.status,
            contentType: upstream.contentType,
            responsePreview: upstream.bodyText,
            timeoutMs: envConfig.timeoutMs,
          }),
          elapsedMs: upstream.elapsedMs,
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
            summary: xmlCheck.reason || `Endpoint ${url} did not return valid TallyPrime XML.`,
            actionHint:
              'Verify TallyPrime Client/Server & ODBC Server is enabled on port 9000 (F1 -> Settings -> Connectivity -> Client/Server configuration).',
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
          contentType: upstream.contentType || 'application/xml',
          elapsedMs: upstream.elapsedMs,
          summary: `Connected to TallyPrime XML Server at ${url} via /api/tallyProxy (HTTP ${upstream.status}).`,
          actionHint: 'Ready for live voucher reconciliation and direct TallyPrime XML punching.',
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
            'Switch Sync Source to "TallyPrime XML Server (Port 9000)" via /api/tallyProxy, or paste a JSON snapshot / use Export JSON & TallyPrime XML.',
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
      },
    };
  }
}

async function runTallySync(
  params: Record<string, unknown>,
  envConfig: ServerTallyEnvConfig,
  fetchImpl: ProxyFetchImpl
): Promise<{ status: number; body: Record<string, unknown> }> {
  const mode: 'tally-xml-9000' | 'cloud-json-api' =
    params.mode === 'cloud-json-api' ? 'cloud-json-api' : 'tally-xml-9000';
  const effectiveCompany = String(params.companyName || '').trim() || envConfig.companyName;
  const resolvedRawUrl =
    String(params.targetUrl || '').trim() ||
    (mode === 'tally-xml-9000' ? envConfig.tallyXmlServerUrl : envConfig.tallyCloudUrl);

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
        targetUrl: resolvedRawUrl,
        summary: validation.error || 'Invalid endpoint URL.',
        actionHint:
          'Use the server-configured Shobhit Enterprises profile or add your host to ALLOWED_TALLY_HOSTS.',
        vouchers: [],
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

    const upstream =
      mode === 'tally-xml-9000'
        ? await fetchBoundedWithTimeout(
            url,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/xml; charset=utf-8',
                Accept: 'application/xml, text/xml, */*',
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
            'Switch Sync Source to "TallyPrime XML Server (Port 9000)" via /api/tallyProxy or paste a JSON snapshot in Configure Connector.',
          vouchers: [],
        },
      };
    }

    if (!upstream.ok || upstream.errorCode) {
      return {
        status: 200,
        body: {
          ...diagnoseBrowserSyncFailure({
            targetUrl: url,
            via: 'server-proxy',
            error: upstream.errorCode
              ? { code: upstream.errorCode, message: upstream.errorMessage }
              : undefined,
            httpStatus: upstream.errorCode ? undefined : upstream.status,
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
              'Confirm company "Shobhit Enterprises" is open in TallyPrime and XML/ODBC port 9000 is active. Cached snapshot & XML export remain ready.',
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
            'Switch Sync Source to "TallyPrime XML Server (Port 9000)" via /api/tallyProxy or import a valid JSON feed in Configure Connector.',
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
  fetchImpl: ProxyFetchImpl
): Promise<{ status: number; body: Record<string, unknown> }> {
  const xmlPayload = typeof params.xmlPayload === 'string' ? params.xmlPayload : '';
  const targetUrl = params.targetUrl;

  if (!xmlPayload || !xmlPayload.includes('<ENVELOPE>')) {
    return {
      status: 400,
      body: {
        ok: false,
        code: 'INVALID_XML',
        via: 'server-proxy',
        targetUrl: String(targetUrl || envConfig.tallyXmlServerUrl),
        summary: 'Invalid TallyPrime XML payload (<ENVELOPE> root missing).',
        actionHint: 'Use Export TallyPrime XML to download the voucher package directly.',
      },
    };
  }

  const resolvedRawUrl = String(targetUrl || '').trim() || envConfig.tallyXmlServerUrl;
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
        targetUrl: resolvedRawUrl,
        summary: validation.error || 'Invalid TallyPrime server URL.',
        actionHint: 'XML file download fallback remains immediately available for manual TallyPrime import.',
      },
    };
  }

  const url = validation.normalizedUrl;

  try {
    const upstream = await fetchBoundedWithTimeout(
      url,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/xml; charset=utf-8',
          Accept: 'application/xml, text/xml, */*',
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
          actionHint: 'Verify port 9000 points to TallyPrime XML Server. XML fallback file downloaded.',
        },
      };
    }

    if (
      !upstream.ok ||
      upstream.errorCode ||
      isHtmlPortalResponse(upstream.bodyText, upstream.contentType)
    ) {
      return {
        status: 200,
        body: {
          ...diagnoseBrowserSyncFailure({
            targetUrl: url,
            via: 'server-proxy',
            error: upstream.errorCode
              ? { code: upstream.errorCode, message: upstream.errorMessage }
              : undefined,
            httpStatus: upstream.errorCode ? undefined : upstream.status,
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
  fetchImpl: ProxyFetchImpl
): Promise<{ status: number; body: Record<string, unknown> }> {
  const effectiveCompany = String(params.companyName || '').trim() || envConfig.companyName;
  const resolvedRawUrl = String(params.targetUrl || '').trim() || envConfig.tallyXmlServerUrl;
  const fromDate = typeof params.fromDate === 'string' ? params.fromDate : undefined;
  const toDate = typeof params.toDate === 'string' ? params.toDate : undefined;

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
        targetUrl: resolvedRawUrl,
        summary: validation.error || 'Invalid TallyPrime server URL.',
        actionHint:
          'Use the server-configured Shobhit Enterprises TallyPrime server or update ALLOWED_TALLY_HOSTS.',
      },
    };
  }

  const url = validation.normalizedUrl;
  const startedAt = Date.now();

  const postTallyXml = (xmlBody: string) =>
    fetchBoundedWithTimeout(
      url,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/xml; charset=utf-8',
          Accept: 'application/xml, text/xml, */*',
        },
        body: xmlBody,
      },
      envConfig.timeoutMs,
      fetchImpl
    );

  try {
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
            'Ensure TallyPrime XML Server port 9000 is reachable without web portal redirects.',
        },
      };
    }

    if (!ledgersUpstream.ok || ledgersUpstream.errorCode) {
      return {
        status: 200,
        body: {
          ...diagnoseBrowserSyncFailure({
            targetUrl: url,
            via: 'server-proxy',
            error: ledgersUpstream.errorCode
              ? { code: ledgersUpstream.errorCode, message: ledgersUpstream.errorMessage }
              : undefined,
            httpStatus: ledgersUpstream.errorCode ? undefined : ledgersUpstream.status,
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
          actionHint: `Verify company "${effectiveCompany}" is open in TallyPrime and XML/ODBC port 9000 is enabled.`,
        },
      };
    }

    const [billsSettled, stockSettled, costSettled, vouchersSettled] = await Promise.allSettled([
      postTallyXml(buildTallyOutstandingBillsRequestXml(effectiveCompany, fromDate, toDate)),
      postTallyXml(buildTallyStockSummaryRequestXml(effectiveCompany, fromDate, toDate)),
      postTallyXml(buildTallyCostCentersRequestXml(effectiveCompany, fromDate, toDate)),
      postTallyXml(buildTallyVoucherStatsRequestXml(effectiveCompany, fromDate, toDate)),
    ]);

    const ledgers = parseTallyLedgersXml(ledgersUpstream.bodyText);
    const outstandingBills =
      billsSettled.status === 'fulfilled' && billsSettled.value.ok
        ? parseTallyOutstandingBillsXml(billsSettled.value.bodyText)
        : [];
    const stockSummary =
      stockSettled.status === 'fulfilled' && stockSettled.value.ok
        ? parseTallyStockSummaryXml(stockSettled.value.bodyText)
        : [];
    const costCenters =
      costSettled.status === 'fulfilled' && costSettled.value.ok
        ? parseTallyCostCentersXml(costSettled.value.bodyText)
        : [];
    const voucherStats =
      vouchersSettled.status === 'fulfilled' && vouchersSettled.value.ok
        ? parseTallyVoucherStatsXml(vouchersSettled.value.bodyText)
        : { ...EMPTY_VOUCHER_BREAKDOWN };

    const totalLatencyMs = Date.now() - startedAt;
    const anyPartialError = [billsSettled, stockSettled, costSettled, vouchersSettled].some(
      (r) => r.status === 'rejected' || !r.value.ok
    );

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
    };

    return {
      status: 200,
      body: {
        ok: true,
        code: 'OK',
        via: 'server-proxy',
        targetUrl: url,
        httpStatus: ledgersUpstream.status,
        latencyMs: totalLatencyMs,
        summary: `Synced ${ledgers.length} ledger(s), ${outstandingBills.length} outstanding bill(s), ${stockSummary.length} stock item(s), and ${costCenters.length} cost center(s) from ${effectiveCompany}.`,
        actionHint: 'Tally Data View updated via /api/tally/data.',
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

  if (method === 'OPTIONS') {
    return { status: 204, headers: corsHeaders, body: null };
  }

  const envConfig = resolveServerTallyConfig(env);
  const action = resolveTallyProxyAction(input);
  const params = normalizeBodyParams(input);

  const jsonHeaders: Record<string, string> = {
    ...corsHeaders,
    'Content-Type': 'application/json; charset=utf-8',
  };

  if (action === 'health') {
    return { status: 200, headers: jsonHeaders, body: buildHealthPayload(envConfig) };
  }
  if (action === 'test') {
    const result = await runTallyTest(params, envConfig, fetchImpl);
    return { status: result.status, headers: jsonHeaders, body: result.body };
  }
  if (action === 'push') {
    const result = await runTallyPush(params, envConfig, fetchImpl);
    return { status: result.status, headers: jsonHeaders, body: result.body };
  }
  if (action === 'data') {
    const result = await runTallyDataFetch(params, envConfig, fetchImpl);
    return { status: result.status, headers: jsonHeaders, body: result.body };
  }

  const result = await runTallySync(params, envConfig, fetchImpl);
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

  let body: unknown = undefined;
  const method = request.method.toUpperCase();
  if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') {
    const contentType = (request.headers.get('content-type') || '').toLowerCase();
    const rawText = await request.text();
    if (rawText.length > 2 * 1024 * 1024) {
      return new Response(
        JSON.stringify({
          ok: false,
          code: 'PAYLOAD_TOO_LARGE',
          summary: 'Request payload exceeds the 2 MB limit.',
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
    if (rawText) {
      const trimmed = rawText.trim();
      if (contentType.includes('application/json') || trimmed.startsWith('{') || trimmed.startsWith('[')) {
        try {
          body = JSON.parse(trimmed);
        } catch {
          body = rawText;
        }
      } else {
        body = rawText;
      }
    }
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
