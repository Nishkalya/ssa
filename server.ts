import 'dotenv/config';
import express, { Request, Response, NextFunction } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import {
  DEFAULT_ALLOWED_TALLY_HOSTS,
  resolveServerTallyConfig,
  validateProxyTargetUrl,
} from './src/utils/tallyProxySecurity';
import {
  buildTallyPingRequestXml,
  buildTallyVoucherExportRequestXml,
  diagnoseBrowserSyncFailure,
  isHtmlPortalResponse,
  parseTallyImportResponse,
  parseTallyXmlVouchers,
  validateCloudJsonResponse,
  validateTallyXmlResponse,
} from './src/utils/tallyConnector';
import { normalizeCloudErpPayload } from './src/utils/billingTally';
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
} from './src/utils/tallyDataView';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MAX_RESPONSE_BYTES = 5 * 1024 * 1024; // 5 MB safety cap

function getServerTallyConfig() {
  return resolveServerTallyConfig(process.env);
}

/**
 * Same-origin / XHR header guard on all mutating proxy endpoints to prevent cross-site CSRF calls.
 */
function requireSameOriginOrXhr(req: Request, res: Response, next: NextFunction) {
  const xRequestedWith = String(req.headers['x-requested-with'] || '').toLowerCase();
  const origin = String(req.headers.origin || '');
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').toLowerCase();

  if (xRequestedWith === 'xmlhttprequest') {
    return next();
  }
  if (origin && host) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      if (originHost === host) return next();
    } catch {
      // fall through
    }
  }
  return res.status(403).json({
    ok: false,
    code: 'HTTP_ERROR',
    via: 'server-proxy',
    summary: 'Cross-origin request to /api/tallyProxy rejected.',
    actionHint: 'Retry from inside the Shobhit ERP workspace.',
  });
}

async function fetchBoundedWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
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
    const resp = await fetch(url, {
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

async function handleTallyTest(req: Request, res: Response) {
  const envConfig = getServerTallyConfig();
  const {
    targetUrl,
    mode = 'tally-xml-9000',
  } = (req.body || {}) as {
    targetUrl?: string;
    mode?: 'tally-xml-9000' | 'cloud-json-api';
  };

  const resolvedRawUrl =
    String(targetUrl || '').trim() ||
    (mode === 'tally-xml-9000' ? envConfig.tallyXmlServerUrl : envConfig.tallyCloudUrl);

  const validation = validateProxyTargetUrl(resolvedRawUrl, envConfig.allowedHosts);
  if (!validation.valid || !validation.normalizedUrl) {
    return res.status(400).json({
      ok: false,
      code: validation.code === 'HOST_NOT_ALLOWED' ? 'HOST_NOT_ALLOWED' : 'HTTP_ERROR',
      via: 'server-proxy',
      targetUrl: resolvedRawUrl,
      summary: validation.error || 'Invalid endpoint URL.',
      actionHint:
        'Use the server-configured Shobhit Enterprises profile or update ALLOWED_TALLY_HOSTS in server environment settings.',
    });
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
            envConfig.timeoutMs
          )
        : await fetchBoundedWithTimeout(
            url,
            {
              method: 'GET',
              headers: cloudHeaders,
            },
            envConfig.timeoutMs
          );

    if (upstream.status >= 300 && upstream.status < 400) {
      return res.json({
        ok: false,
        code: 'HTML_PORTAL_RESPONSE',
        via: 'server-proxy',
        targetUrl: url,
        httpStatus: upstream.status,
        contentType: upstream.contentType,
        summary: `${url} redirected (HTTP ${upstream.status}) to a web login page rather than returning an API response.`,
        actionHint:
          'Use Sync Source "TallyPrime XML Server (Port 9000)" via /api/tallyProxy, or paste/export JSON & TallyPrime XML.',
      });
    }

    if (!upstream.ok || upstream.errorCode) {
      return res.json({
        ...diagnoseBrowserSyncFailure({
          targetUrl: url,
          via: 'server-proxy',
          error: upstream.errorCode ? { code: upstream.errorCode, message: upstream.errorMessage } : undefined,
          httpStatus: upstream.errorCode ? undefined : upstream.status,
          contentType: upstream.contentType,
          responsePreview: upstream.bodyText,
          timeoutMs: envConfig.timeoutMs,
        }),
        elapsedMs: upstream.elapsedMs,
      });
    }

    if (mode === 'tally-xml-9000') {
      const xmlCheck = validateTallyXmlResponse(upstream.bodyText, upstream.contentType);
      if (!xmlCheck.valid) {
        return res.json({
          ok: false,
          code: xmlCheck.code || 'INVALID_XML',
          via: 'server-proxy',
          targetUrl: url,
          httpStatus: upstream.status,
          contentType: upstream.contentType,
          summary: xmlCheck.reason || `Endpoint ${url} did not return valid TallyPrime XML.`,
          actionHint:
            'Verify TallyPrime Client/Server & ODBC Server is enabled on port 9000 (F1 -> Settings -> Connectivity -> Client/Server configuration).',
        });
      }
      return res.json({
        ok: true,
        code: 'OK',
        via: 'server-proxy',
        targetUrl: url,
        httpStatus: upstream.status,
        contentType: upstream.contentType || 'application/xml',
        summary: `Connected to TallyPrime XML Server at ${url} via /api/tallyProxy (HTTP ${upstream.status}).`,
        actionHint: 'Ready for live voucher reconciliation and direct TallyPrime XML punching.',
      });
    }

    // Cloud JSON API test with crisp schema validation
    const jsonCheck = validateCloudJsonResponse(upstream.bodyText, upstream.contentType);
    if (!jsonCheck.valid) {
      return res.json({
        ok: false,
        code: jsonCheck.code || 'INVALID_JSON',
        via: 'server-proxy',
        targetUrl: url,
        httpStatus: upstream.status,
        contentType: upstream.contentType,
        summary:
          jsonCheck.code === 'HTML_PORTAL_RESPONSE'
            ? `${url} returned a TallyCloud web portal page (HTML) instead of a JSON voucher feed.`
            : jsonCheck.reason || `${url} returned invalid JSON.`,
        actionHint:
          'Switch Sync Source to "TallyPrime XML Server (Port 9000)" via /api/tallyProxy, or paste a JSON snapshot / use Export JSON & TallyPrime XML.',
      });
    }

    const normalized = normalizeCloudErpPayload(jsonCheck.parsed);
    return res.json({
      ok: true,
      code: 'OK',
      via: 'server-proxy',
      targetUrl: url,
      httpStatus: upstream.status,
      contentType: upstream.contentType || 'application/json',
      voucherCount: normalized.length,
      summary: `Cloud ERP API reachable at ${url} via /api/tallyProxy (${normalized.length} voucher(s) detected).`,
      actionHint: 'Click Save & Reconcile to sync vouchers into the dual-column workspace.',
    });
  } catch (err) {
    return res.json(
      diagnoseBrowserSyncFailure({
        targetUrl: url,
        via: 'server-proxy',
        error: err,
        timeoutMs: envConfig.timeoutMs,
      })
    );
  }
}

async function handleTallySync(req: Request, res: Response) {
  const envConfig = getServerTallyConfig();
  const {
    targetUrl,
    companyName,
    mode = 'tally-xml-9000',
  } = (req.body || {}) as {
    targetUrl?: string;
    companyName?: string;
    mode?: 'tally-xml-9000' | 'cloud-json-api';
  };

  const effectiveCompany = String(companyName || '').trim() || envConfig.companyName;
  const resolvedRawUrl =
    String(targetUrl || '').trim() ||
    (mode === 'tally-xml-9000' ? envConfig.tallyXmlServerUrl : envConfig.tallyCloudUrl);

  const validation = validateProxyTargetUrl(resolvedRawUrl, envConfig.allowedHosts);
  if (!validation.valid || !validation.normalizedUrl) {
    return res.status(400).json({
      ok: false,
      code: validation.code === 'HOST_NOT_ALLOWED' ? 'HOST_NOT_ALLOWED' : 'HTTP_ERROR',
      via: 'server-proxy',
      targetUrl: resolvedRawUrl,
      summary: validation.error || 'Invalid endpoint URL.',
      actionHint:
        'Use the server-configured Shobhit Enterprises profile or add your host to ALLOWED_TALLY_HOSTS.',
      vouchers: [],
    });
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
            envConfig.timeoutMs
          )
        : await fetchBoundedWithTimeout(
            url,
            {
              method: 'GET',
              headers: cloudHeaders,
            },
            envConfig.timeoutMs
          );

    if (upstream.status >= 300 && upstream.status < 400) {
      return res.json({
        ok: false,
        code: 'HTML_PORTAL_RESPONSE',
        via: 'server-proxy',
        targetUrl: url,
        httpStatus: upstream.status,
        contentType: upstream.contentType,
        summary: `${url} redirected (HTTP ${upstream.status}) to a TallyCloud web portal page instead of returning voucher data.`,
        actionHint:
          'Switch Sync Source to "TallyPrime XML Server (Port 9000)" via /api/tallyProxy or paste a JSON snapshot in Configure Connector.',
        vouchers: [],
      });
    }

    if (!upstream.ok || upstream.errorCode) {
      return res.json({
        ...diagnoseBrowserSyncFailure({
          targetUrl: url,
          via: 'server-proxy',
          error: upstream.errorCode ? { code: upstream.errorCode, message: upstream.errorMessage } : undefined,
          httpStatus: upstream.errorCode ? undefined : upstream.status,
          contentType: upstream.contentType,
          responsePreview: upstream.bodyText,
          timeoutMs: envConfig.timeoutMs,
        }),
        elapsedMs: upstream.elapsedMs,
        vouchers: [],
      });
    }

    if (mode === 'tally-xml-9000') {
      const xmlCheck = validateTallyXmlResponse(upstream.bodyText, upstream.contentType);
      if (!xmlCheck.valid) {
        return res.json({
          ok: false,
          code: xmlCheck.code || 'INVALID_XML',
          via: 'server-proxy',
          targetUrl: url,
          httpStatus: upstream.status,
          contentType: upstream.contentType,
          summary: xmlCheck.reason || `Endpoint ${url} returned invalid TallyPrime XML.`,
          actionHint:
            'Confirm company "Shobhit Enterprises" is open in TallyPrime and XML/ODBC port 9000 is active. Cached snapshot & XML export remain ready.',
          vouchers: [],
        });
      }

      const vouchers = parseTallyXmlVouchers(upstream.bodyText);
      return res.json({
        ok: true,
        code: 'OK',
        via: 'server-proxy',
        targetUrl: url,
        httpStatus: upstream.status,
        contentType: upstream.contentType || 'application/xml',
        voucherCount: vouchers.length,
        summary: `Pulled ${vouchers.length} voucher(s) from TallyPrime (${effectiveCompany}) via /api/tallyProxy.`,
        actionHint: 'Dual-column reconciliation updated.',
        vouchers,
      });
    }

    // Cloud JSON API mode with strict validation
    const jsonCheck = validateCloudJsonResponse(upstream.bodyText, upstream.contentType);
    if (!jsonCheck.valid) {
      return res.json({
        ok: false,
        code: jsonCheck.code || 'INVALID_JSON',
        via: 'server-proxy',
        targetUrl: url,
        httpStatus: upstream.status,
        contentType: upstream.contentType,
        summary:
          jsonCheck.code === 'HTML_PORTAL_RESPONSE'
            ? `${url} returned a TallyCloud web portal page (HTML) instead of a JSON voucher feed.`
            : jsonCheck.reason || `${url} returned invalid JSON.`,
        actionHint:
          'Switch Sync Source to "TallyPrime XML Server (Port 9000)" via /api/tallyProxy or import a valid JSON feed in Configure Connector.',
        vouchers: [],
      });
    }

    const vouchers = normalizeCloudErpPayload(jsonCheck.parsed);
    return res.json({
      ok: true,
      code: 'OK',
      via: 'server-proxy',
      targetUrl: url,
      httpStatus: upstream.status,
      contentType: upstream.contentType || 'application/json',
      voucherCount: vouchers.length,
      summary: `Synced ${vouchers.length} voucher(s) from ${url} via /api/tallyProxy.`,
      actionHint: 'Dual-column reconciliation updated.',
      vouchers,
    });
  } catch (err) {
    return res.json({
      ...diagnoseBrowserSyncFailure({
        targetUrl: url,
        via: 'server-proxy',
        error: err,
        timeoutMs: envConfig.timeoutMs,
      }),
      vouchers: [],
    });
  }
}

async function handleTallyPush(req: Request, res: Response) {
  const envConfig = getServerTallyConfig();
  const { targetUrl, xmlPayload } = (req.body || {}) as {
    targetUrl?: string;
    xmlPayload?: string;
  };

  if (!xmlPayload || typeof xmlPayload !== 'string' || !xmlPayload.includes('<ENVELOPE>')) {
    return res.status(400).json({
      ok: false,
      code: 'INVALID_XML',
      via: 'server-proxy',
      targetUrl: String(targetUrl || envConfig.tallyXmlServerUrl),
      summary: 'Invalid TallyPrime XML payload (<ENVELOPE> root missing).',
      actionHint: 'Use Export TallyPrime XML to download the voucher package directly.',
    });
  }

  const resolvedRawUrl = String(targetUrl || '').trim() || envConfig.tallyXmlServerUrl;
  const validation = validateProxyTargetUrl(resolvedRawUrl, envConfig.allowedHosts);
  if (!validation.valid || !validation.normalizedUrl) {
    return res.status(400).json({
      ok: false,
      code: validation.code === 'HOST_NOT_ALLOWED' ? 'HOST_NOT_ALLOWED' : 'HTTP_ERROR',
      via: 'server-proxy',
      targetUrl: resolvedRawUrl,
      summary: validation.error || 'Invalid TallyPrime server URL.',
      actionHint: 'XML file download fallback remains immediately available for manual TallyPrime import.',
    });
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
      envConfig.timeoutMs
    );

    if (upstream.status >= 300 && upstream.status < 400) {
      return res.json({
        ok: false,
        code: 'HTML_PORTAL_RESPONSE',
        via: 'server-proxy',
        targetUrl: url,
        httpStatus: upstream.status,
        summary: `${url} redirected (HTTP ${upstream.status}) instead of accepting TallyPrime XML.`,
        actionHint: 'Verify port 9000 points to TallyPrime XML Server. XML fallback file downloaded.',
      });
    }

    if (!upstream.ok || upstream.errorCode || isHtmlPortalResponse(upstream.bodyText, upstream.contentType)) {
      return res.json({
        ...diagnoseBrowserSyncFailure({
          targetUrl: url,
          via: 'server-proxy',
          error: upstream.errorCode ? { code: upstream.errorCode, message: upstream.errorMessage } : undefined,
          httpStatus: upstream.errorCode ? undefined : upstream.status,
          contentType: upstream.contentType,
          responsePreview: upstream.bodyText,
          timeoutMs: envConfig.timeoutMs,
        }),
        elapsedMs: upstream.elapsedMs,
      });
    }

    const xmlCheck = validateTallyXmlResponse(upstream.bodyText, upstream.contentType);
    const parsed = parseTallyImportResponse(upstream.bodyText);
    if (!xmlCheck.valid || !parsed.ok) {
      return res.json({
        ok: false,
        code: xmlCheck.code || 'HTTP_ERROR',
        via: 'server-proxy',
        targetUrl: url,
        httpStatus: upstream.status,
        summary: parsed.lineError
          ? `TallyPrime reported an import error: ${parsed.lineError}`
          : xmlCheck.reason || `TallyPrime returned ${parsed.errors} error(s) while importing vouchers.`,
        actionHint:
          `Ensure company "${envConfig.companyName}" is open in TallyPrime and ledgers exist, or import the downloaded XML manually.`,
        tallyResult: parsed,
      });
    }

    return res.json({
      ok: true,
      code: 'OK',
      via: 'server-proxy',
      targetUrl: url,
      httpStatus: upstream.status,
      summary: `Pushed directly to TallyPrime at ${url} via /api/tallyProxy (${parsed.created} created, ${parsed.altered} altered).`,
      actionHint: 'Vouchers are live inside TallyPrime.',
      tallyResult: parsed,
    });
  } catch (err) {
    return res.json(
      diagnoseBrowserSyncFailure({
        targetUrl: url,
        via: 'server-proxy',
        error: err,
        timeoutMs: envConfig.timeoutMs,
      })
    );
  }
}

async function handleTallyDataFetch(req: Request, res: Response) {
  const envConfig = getServerTallyConfig();
  const { targetUrl, companyName, fromDate, toDate } = (req.body || {}) as {
    targetUrl?: string;
    companyName?: string;
    fromDate?: string;
    toDate?: string;
  };

  const effectiveCompany = String(companyName || '').trim() || envConfig.companyName;
  const resolvedRawUrl = String(targetUrl || '').trim() || envConfig.tallyXmlServerUrl;

  const validation = validateProxyTargetUrl(resolvedRawUrl, envConfig.allowedHosts);
  if (!validation.valid || !validation.normalizedUrl) {
    return res.status(400).json({
      ok: false,
      code: validation.code === 'HOST_NOT_ALLOWED' ? 'HOST_NOT_ALLOWED' : 'HTTP_ERROR',
      via: 'server-proxy',
      targetUrl: resolvedRawUrl,
      summary: validation.error || 'Invalid TallyPrime server URL.',
      actionHint:
        'Use the server-configured Shobhit Enterprises TallyPrime server or update ALLOWED_TALLY_HOSTS.',
    });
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
      envConfig.timeoutMs
    );

  try {
    // Probe Ledgers first so unreachable/timeout fails cleanly in a single round-trip instead of 5 parallel timeouts
    const ledgersUpstream = await postTallyXml(
      buildTallyLedgersRequestXml(effectiveCompany, fromDate, toDate)
    );
    const firstLatencyMs = Date.now() - startedAt;

    if (ledgersUpstream.status >= 300 && ledgersUpstream.status < 400) {
      return res.json({
        ok: false,
        code: 'HTML_PORTAL_RESPONSE',
        via: 'server-proxy',
        targetUrl: url,
        httpStatus: ledgersUpstream.status,
        latencyMs: firstLatencyMs,
        summary: `${url} redirected (HTTP ${ledgersUpstream.status}) instead of returning TallyPrime XML.`,
        actionHint: 'Ensure TallyPrime XML Server port 9000 is reachable without web portal redirects.',
      });
    }

    if (!ledgersUpstream.ok || ledgersUpstream.errorCode) {
      return res.json({
        ...diagnoseBrowserSyncFailure({
          targetUrl: url,
          via: 'server-proxy',
          error: ledgersUpstream.errorCode ? { code: ledgersUpstream.errorCode, message: ledgersUpstream.errorMessage } : undefined,
          httpStatus: ledgersUpstream.errorCode ? undefined : ledgersUpstream.status,
          contentType: ledgersUpstream.contentType,
          responsePreview: ledgersUpstream.bodyText,
          timeoutMs: envConfig.timeoutMs,
        }),
        elapsedMs: ledgersUpstream.elapsedMs,
        latencyMs: ledgersUpstream.elapsedMs,
      });
    }

    const ledgerXmlCheck = validateTallyXmlResponse(
      ledgersUpstream.bodyText,
      ledgersUpstream.contentType
    );
    if (!ledgerXmlCheck.valid) {
      return res.json({
        ok: false,
        code: ledgerXmlCheck.code || 'INVALID_XML',
        via: 'server-proxy',
        targetUrl: url,
        httpStatus: ledgersUpstream.status,
        latencyMs: firstLatencyMs,
        summary: ledgerXmlCheck.reason || `Endpoint ${url} did not return valid TallyPrime XML.`,
        actionHint: `Verify company "${effectiveCompany}" is open in TallyPrime and XML/ODBC port 9000 is enabled.`,
      });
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

    return res.json({
      ok: true,
      code: 'OK',
      via: 'server-proxy',
      targetUrl: url,
      httpStatus: ledgersUpstream.status,
      latencyMs: totalLatencyMs,
      summary: `Synced ${ledgers.length} ledger(s), ${outstandingBills.length} outstanding bill(s), ${stockSummary.length} stock item(s), and ${costCenters.length} cost center(s) from ${effectiveCompany}.`,
      actionHint: 'Tally Data View updated via /api/tally/data.',
      snapshot,
    });
  } catch (err) {
    return res.json({
      ...diagnoseBrowserSyncFailure({
        targetUrl: url,
        via: 'server-proxy',
        error: err,
        timeoutMs: envConfig.timeoutMs,
      }),
      latencyMs: Date.now() - startedAt,
    });
  }
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

  const buildHealthPayload = () => {
    const cfg = getServerTallyConfig();
    return {
      ok: true,
      proxy: 'active',
      route: '/api/tallyProxy',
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
  };

  // Canonical unified TallyPrime & Cloud ERP backend proxy route supporting all methods (GET, POST, OPTIONS, PUT, DELETE) without HTTP 405
  async function handleTallyProxyUnified(req: Request, res: Response) {
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS, PUT, DELETE');
    res.header('Access-Control-Allow-Headers', 'Content-Type, X-Requested-With, Authorization');

    if (req.method === 'OPTIONS') {
      return res.sendStatus(204);
    }

    if (req.method === 'GET') {
      const action = String(req.query.action || '').trim().toLowerCase();
      if (action === 'test') {
        req.body = { targetUrl: req.query.targetUrl, mode: req.query.mode };
        return handleTallyTest(req, res);
      }
      if (action === 'sync') {
        req.body = { targetUrl: req.query.targetUrl, companyName: req.query.companyName, mode: req.query.mode };
        return handleTallySync(req, res);
      }
      if (action === 'data') {
        req.body = {
          targetUrl: req.query.targetUrl,
          companyName: req.query.companyName,
          fromDate: req.query.fromDate,
          toDate: req.query.toDate,
        };
        return handleTallyDataFetch(req, res);
      }
      return res.json(buildHealthPayload());
    }

    const body = req.body;
    if (typeof body === 'string' && body.includes('<ENVELOPE>')) {
      req.body = { xmlPayload: body, targetUrl: req.query.targetUrl };
      return handleTallyPush(req, res);
    }
    const action = String(
      (body as { action?: string })?.action || req.query.action || 'sync'
    ).toLowerCase();
    if (action === 'test') return handleTallyTest(req, res);
    if (action === 'push') return handleTallyPush(req, res);
    if (action === 'data') return handleTallyDataFetch(req, res);
    if (action === 'sync') return handleTallySync(req, res);
    return handleTallySync(req, res);
  }

  app.all('/api/tallyProxy', handleTallyProxyUnified);

  // Dedicated /api/tally/* proxy routes supporting all methods
  app.all('/api/tally/health', (_req, res) => res.json(buildHealthPayload()));
  app.all('/api/tally/test', handleTallyTest);
  app.all('/api/tally/sync', handleTallySync);
  app.all('/api/tally/push', handleTallyPush);
  app.all('/api/tally/data', handleTallyDataFetch);

  // Mount Vite middleware in development, or serve built dist/ in production
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[ERP Server] Running on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
