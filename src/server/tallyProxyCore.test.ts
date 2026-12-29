import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ALLOWED_PROXY_METHODS_HEADER,
  buildSafeCorsHeaders,
  handleTallyProxyRequest,
  handleWebFetchRequest,
  resolveTallyProxyAction,
} from './tallyProxyCore';
import { validateProxyTargetUrl } from '../utils/tallyProxySecurity';

test('supports case-insensitive /api/tallyProxy, /api/TallyProxy, and /api/tally/* route dispatch', () => {
  assert.equal(resolveTallyProxyAction({ method: 'GET', pathname: '/api/tallyProxy' }), 'health');
  assert.equal(resolveTallyProxyAction({ method: 'GET', pathname: '/api/TallyProxy' }), 'health');
  assert.equal(resolveTallyProxyAction({ method: 'GET', pathname: '/api/tally/health' }), 'health');
  assert.equal(resolveTallyProxyAction({ method: 'POST', pathname: '/api/tally/data' }), 'data');
  assert.equal(resolveTallyProxyAction({ method: 'POST', pathname: '/api/tally/test' }), 'test');
  assert.equal(resolveTallyProxyAction({ method: 'POST', pathname: '/api/tally/push' }), 'push');
  assert.equal(
    resolveTallyProxyAction({
      method: 'POST',
      pathname: '/api/TallyProxy',
      body: { action: 'test' },
    }),
    'test'
  );
  assert.equal(
    resolveTallyProxyAction({
      method: 'POST',
      pathname: '/api/TallyProxy',
      body: '<ENVELOPE><HEADER></HEADER></ENVELOPE>',
    }),
    'push'
  );
});

test('OPTIONS preflight returns 204 with Allow header, CORS preflight headers, and never wildcard Origin', async () => {
  const res = await handleTallyProxyRequest({
    method: 'OPTIONS',
    pathname: '/api/TallyProxy',
    headers: {
      origin: 'https://evil.example.com',
      host: 'erp.shobhit.in',
    },
  });
  assert.equal(res.status, 204);
  assert.equal(res.headers.Allow, ALLOWED_PROXY_METHODS_HEADER);
  assert.equal(res.headers['Access-Control-Allow-Methods'], 'GET, POST, OPTIONS');
  assert.equal(res.headers['Access-Control-Max-Age'], '86400');
  assert.equal(res.headers['Access-Control-Allow-Origin'], undefined);

  const sameOriginHeaders = buildSafeCorsHeaders({
    origin: 'https://erp.shobhit.in',
    'x-forwarded-host': 'erp.shobhit.in, internal.proxy',
  });
  assert.equal(sameOriginHeaders['Access-Control-Allow-Origin'], 'https://erp.shobhit.in');

  const extraOriginHeaders = buildSafeCorsHeaders(
    {
      origin: 'https://portal.shobhit.in',
      host: 'api.shobhit.in',
    },
    { ALLOWED_CORS_ORIGINS: '*, https://portal.shobhit.in' }
  );
  assert.equal(extraOriginHeaders['Access-Control-Allow-Origin'], 'https://portal.shobhit.in');
});

test('unsupported HTTP methods return 405 Method Not Allowed with Allow header and debuggable JSON', async () => {
  for (const method of ['PUT', 'PATCH', 'DELETE', 'TRACE']) {
    const res = await handleTallyProxyRequest({
      method,
      pathname: '/api/tallyProxy',
      headers: {
        origin: 'https://erp.shobhit.in',
        host: 'erp.shobhit.in',
      },
    });
    assert.equal(res.status, 405);
    assert.equal(res.headers.Allow, 'GET, POST, OPTIONS');
    assert.equal(res.headers['Access-Control-Allow-Origin'], 'https://erp.shobhit.in');
    assert.equal(res.body?.ok, false);
    assert.equal(res.body?.code, 'METHOD_NOT_ALLOWED');
    assert.equal(res.body?.method, method);
    assert.deepEqual(res.body?.allowedMethods, ['GET', 'POST', 'OPTIONS']);
    assert.match(String(res.body?.summary || ''), new RegExp(method));
  }

  // Also verify Web Fetch adapter returns 405 + Allow header
  const webResp = await handleWebFetchRequest(
    new Request('https://erp.shobhit.in/api/TallyProxy', { method: 'DELETE' }),
    {}
  );
  assert.equal(webResp.status, 405);
  assert.equal(webResp.headers.get('Allow'), 'GET, POST, OPTIONS');
  const webBody = (await webResp.json()) as Record<string, unknown>;
  assert.equal(webBody.code, 'METHOD_NOT_ALLOWED');
});

test('GET /api/TallyProxy returns active Shobhit Enterprises profile without exposing tokens', async () => {
  const res = await handleTallyProxyRequest(
    { method: 'GET', pathname: '/api/TallyProxy' },
    { TALLY_API_TOKEN: 'super-secret-token' }
  );
  assert.equal(res.status, 200);
  assert.equal(res.body?.ok, true);
  assert.equal(res.body?.proxy, 'active');
  assert.deepEqual(res.body?.allowedMethods, ['GET', 'POST', 'OPTIONS']);
  const profile = res.body?.profile as Record<string, unknown>;
  assert.equal(profile.tallyCompanyName, 'Shobhit Enterprises');
  assert.equal(profile.tallyEndpointUrl, 'http://103.49.124.156:9472');
  assert.equal(profile.gatewayAddress, '103.49.124.155:20210');
  assert.equal(profile.hasApiToken, true);
  assert.equal(JSON.stringify(res.body).includes('super-secret-token'), false);
});

test('handles POST JSON, raw XML, Buffer, malformed JSON, and invalid actions cleanly', async () => {
  const mockFetch = async () =>
    new Response('<ENVELOPE><HEADER><STATUS>1</STATUS></HEADER><BODY><DATA><CREATED>1</CREATED></DATA></BODY></ENVELOPE>', {
      status: 200,
      headers: { 'content-type': 'application/xml' },
    });

  // Buffer payload (raw XML)
  const bufRes = await handleTallyProxyRequest(
    {
      method: 'POST',
      pathname: '/api/tallyProxy',
      headers: { 'content-type': 'application/xml' },
      body: new TextEncoder().encode('<ENVELOPE><HEADER><TALLYREQUEST>Import Data</TALLYREQUEST></HEADER></ENVELOPE>'),
    },
    {},
    mockFetch
  );
  assert.equal(bufRes.status, 200);
  assert.equal(bufRes.body?.ok, true);

  // Express urlencoded single-key JSON fallback (curl -X POST -d '{"action":"health"}')
  const urlencodedRes = await handleTallyProxyRequest({
    method: 'POST',
    pathname: '/api/tallyProxy',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: { '{"action":"health"}': '' },
  });
  assert.equal(urlencodedRes.status, 200);
  assert.equal(urlencodedRes.body?.proxy, 'active');

  // Malformed JSON -> 400 INVALID_JSON
  const badJsonRes = await handleTallyProxyRequest({
    method: 'POST',
    pathname: '/api/tallyProxy',
    headers: { 'content-type': 'application/json' },
    body: '{"action": "test"',
  });
  assert.equal(badJsonRes.status, 400);
  assert.equal(badJsonRes.body?.code, 'INVALID_JSON');

  // Unknown explicit action -> 400 INVALID_ACTION
  const badActionRes = await handleTallyProxyRequest({
    method: 'POST',
    pathname: '/api/tallyProxy',
    headers: { 'content-type': 'application/json' },
    body: { action: 'drop_database' },
  });
  assert.equal(badActionRes.status, 400);
  assert.equal(badActionRes.body?.code, 'INVALID_ACTION');
  assert.deepEqual(badActionRes.body?.allowedActions, ['health', 'test', 'sync', 'push', 'data']);
});

test('enforces SSRF allowlist and supports host:port patterns like 103.49.124.156:9472', async () => {
  const portMatch = validateProxyTargetUrl('http://103.49.124.156:9472', ['103.49.124.156:9472']);
  assert.equal(portMatch.valid, true);

  const blockedMeta = await handleTallyProxyRequest({
    method: 'POST',
    pathname: '/api/TallyProxy',
    body: { action: 'test', targetUrl: 'http://169.254.169.254/latest/meta-data/' },
  });
  assert.equal(blockedMeta.status, 400);
  assert.equal(blockedMeta.body?.code, 'BLOCKED_PRIVATE_HOST');

  const blockedUnlisted = await handleTallyProxyRequest({
    method: 'POST',
    pathname: '/api/tallyProxy',
    body: { action: 'test', targetUrl: 'https://example.com' },
  });
  assert.equal(blockedUnlisted.status, 400);
  assert.equal(blockedUnlisted.body?.code, 'HOST_NOT_ALLOWED');
});

test('Web Fetch adapter handles POST JSON, malformed JSON, and oversized payloads cleanly', async () => {
  const mockFetch = async () =>
    new Response('<ENVELOPE><HEADER><STATUS>1</STATUS></HEADER><BODY><DATA><CREATED>1</CREATED></DATA></BODY></ENVELOPE>', {
      status: 200,
      headers: { 'content-type': 'application/xml' },
    });

  const req = new Request('https://erp.shobhit.in/api/TallyProxy', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ action: 'test', mode: 'tally-xml-9000' }),
  });

  const resp = await handleWebFetchRequest(req, {}, mockFetch);
  assert.equal(resp.status, 200);
  const data = (await resp.json()) as Record<string, unknown>;
  assert.equal(data.ok, true);
  assert.equal(data.code, 'OK');

  const badReq = new Request('https://erp.shobhit.in/api/TallyProxy', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{invalid-json',
  });
  const badResp = await handleWebFetchRequest(badReq, {}, mockFetch);
  assert.equal(badResp.status, 400);
  const badData = (await badResp.json()) as Record<string, unknown>;
  assert.equal(badData.code, 'INVALID_JSON');
});

test('handles upstream timeout with TALLY_TIMEOUT error code instead of generic 405/500', async () => {
  const abortingFetch = async () => {
    const err = new Error('The operation was aborted.');
    err.name = 'AbortError';
    throw err;
  };

  const res = await handleTallyProxyRequest(
    {
      method: 'POST',
      pathname: '/api/TallyProxy',
      body: { action: 'test', mode: 'tally-xml-9000' },
    },
    {},
    abortingFetch
  );
  assert.equal(res.status, 200);
  assert.equal(res.body?.ok, false);
  assert.equal(res.body?.code, 'TALLY_TIMEOUT');
  assert.equal(typeof res.body?.elapsedMs, 'number');
});

test('preserves numeric HTTP status in TALLY_HTTP_ERROR instead of returning status unknown', async () => {
  const errFetch = async () =>
    new Response('Bad Gateway', {
      status: 502,
      statusText: 'Bad Gateway',
      headers: { 'content-type': 'text/plain' },
    });

  const res = await handleTallyProxyRequest(
    {
      method: 'POST',
      pathname: '/api/tallyProxy',
      body: { action: 'test', mode: 'tally-xml-9000', targetUrl: 'http://103.49.124.156:9472' },
    },
    {},
    errFetch
  );

  assert.equal(res.status, 200);
  assert.equal(res.body?.ok, false);
  assert.equal(res.body?.code, 'TALLY_HTTP_ERROR');
  assert.equal(res.body?.httpStatus, 502);
  assert.match(String(res.body?.summary || ''), /HTTP 502/);
  assert.doesNotMatch(String(res.body?.summary || ''), /status unknown/i);
});

test('classifies 0-byte HTTP 200 and ECONNRESET socket closes as TALLY_EMPTY_RESPONSE', async () => {
  const emptyFetch = async () =>
    new Response('', {
      status: 200,
      headers: { 'content-type': 'application/xml' },
    });

  const emptyRes = await handleTallyProxyRequest(
    {
      method: 'POST',
      pathname: '/api/tally/data',
      body: { targetUrl: 'http://103.49.124.156:9472', companyName: 'Shobhit Enterprises' },
    },
    {},
    emptyFetch
  );
  assert.equal(emptyRes.status, 200);
  assert.equal(emptyRes.body?.ok, false);
  assert.equal(emptyRes.body?.code, 'TALLY_EMPTY_RESPONSE');
  assert.match(String(emptyRes.body?.summary || ''), /0-byte|empty/i);

  const resetFetch = async () => {
    const err = Object.assign(new TypeError('fetch failed'), {
      cause: { code: 'ECONNRESET' },
    });
    throw err;
  };
  const resetRes = await handleTallyProxyRequest(
    {
      method: 'POST',
      pathname: '/api/tallyProxy',
      body: { action: 'test', mode: 'tally-xml-9000', targetUrl: 'http://103.49.124.156:9472' },
    },
    {},
    resetFetch
  );
  assert.equal(resetRes.status, 200);
  assert.equal(resetRes.body?.code, 'TALLY_EMPTY_RESPONSE');
});

test('auto-upgrades legacy 103.49.124.155:9472 targetUrl to 103.49.124.156:9472 and circuit-breaks stalled secondary /api/tally/data queries', async () => {
  const seenUrls: string[] = [];
  let callCount = 0;
  const mockFetch = async (url: string, init?: RequestInit) => {
    seenUrls.push(url);
    callCount += 1;
    const method = (init?.method || 'GET').toUpperCase();
    const body = typeof init?.body === 'string' ? init.body : '';

    if (method === 'GET') {
      return new Response('<RESPONSE>TallyPrime Server is Running</RESPONSE>', {
        status: 200,
        headers: { 'content-type': 'text/xml' },
      });
    }
    if (body.includes('List of Companies')) {
      return new Response(
        '<ENVELOPE><BODY><DATA><COLLECTION><COMPANY NAME="Shobhit Enterprises"><NAME>Shobhit Enterprises</NAME></COMPANY></COLLECTION></DATA></BODY></ENVELOPE>',
        { status: 200, headers: { 'content-type': 'application/xml' } }
      );
    }
    if (body.includes('ERPTallyLedgers')) {
      return new Response(
        '<ENVELOPE><BODY><DATA><COLLECTION><LEDGER NAME="ICICI Bank"><PARENT>Bank Accounts</PARENT><CLOSINGBALANCE>-5000</CLOSINGBALANCE></LEDGER></COLLECTION></DATA></BODY></ENVELOPE>',
        { status: 200, headers: { 'content-type': 'application/xml' } }
      );
    }
    const abortErr = new Error('The operation was aborted.');
    abortErr.name = 'AbortError';
    throw abortErr;
  };

  const res = await handleTallyProxyRequest(
    {
      method: 'POST',
      pathname: '/api/tally/data',
      body: { targetUrl: 'http://103.49.124.155:9472/', companyName: 'Shobhit Enterprises' },
    },
    {},
    mockFetch
  );

  assert.equal(res.status, 200);
  assert.equal(res.body?.ok, true);
  assert.equal(res.body?.targetUrl, 'http://103.49.124.156:9472/');
  assert.equal(res.body?.companyVerified, true);
  assert.deepEqual(res.body?.loadedCompanies, ['Shobhit Enterprises']);
  // Pre-flight (GET + List of Companies) + Ledgers + 1 tripped secondary = 4 calls (not 7)
  assert.equal(callCount, 4);
  assert.ok(seenUrls.every((u) => u === 'http://103.49.124.156:9472/'));
  const snapshot = res.body?.snapshot as Record<string, unknown>;
  assert.equal(snapshot.connectivity, 'degraded');
  assert.equal(Array.isArray(snapshot.ledgers) ? snapshot.ledgers.length : 0, 1);
});

test('2-stage health probe distinguishes TALLY_MODAL_BLOCKED, TALLY_COMPANY_NOT_LOADED, and live loaded Shobhit Enterprises', async () => {
  // 1. Stage 1 GET / succeeds ("TallyPrime Server is Running"), Stage 2 POST times out -> TALLY_MODAL_BLOCKED
  const modalBlockedFetch = async (_url: string, init?: RequestInit) => {
    if (init?.method === 'GET') {
      return new Response('<RESPONSE>TallyPrime Server is Running</RESPONSE>', {
        status: 200,
        headers: { 'content-type': 'text/xml' },
      });
    }
    const err = new Error('The operation was aborted.');
    err.name = 'AbortError';
    throw err;
  };

  const blockedRes = await handleTallyProxyRequest(
    {
      method: 'POST',
      pathname: '/api/tallyProxy',
      body: { action: 'test', mode: 'tally-xml-9000', companyName: 'Shobhit Enterprises' },
    },
    { __TALLY_PROXY_TRANSPORT: 'cloudflare-sockets' },
    modalBlockedFetch
  );
  assert.equal(blockedRes.status, 200);
  assert.equal(blockedRes.body?.ok, false);
  assert.equal(blockedRes.body?.code, 'TALLY_MODAL_BLOCKED');
  assert.equal(blockedRes.body?.listenerAlive, true);
  assert.equal(blockedRes.body?.transport, 'cloudflare-sockets');

  // 2. Stage 1 GET / succeeds, Stage 2 returns different company -> TALLY_COMPANY_NOT_LOADED
  const wrongCompanyFetch = async (_url: string, init?: RequestInit) => {
    if (init?.method === 'GET') {
      return new Response('<RESPONSE>TallyPrime Server is Running</RESPONSE>', {
        status: 200,
        headers: { 'content-type': 'text/xml' },
      });
    }
    return new Response(
      '<ENVELOPE><BODY><DATA><COLLECTION><COMPANY NAME="Demo Trading Co"><NAME>Demo Trading Co</NAME></COMPANY></COLLECTION></DATA></BODY></ENVELOPE>',
      { status: 200, headers: { 'content-type': 'application/xml' } }
    );
  };

  const missingCoRes = await handleTallyProxyRequest(
    {
      method: 'POST',
      pathname: '/api/tallyProxy',
      body: { action: 'test', mode: 'tally-xml-9000', companyName: 'Shobhit Enterprises' },
    },
    {},
    wrongCompanyFetch
  );
  assert.equal(missingCoRes.status, 200);
  assert.equal(missingCoRes.body?.ok, false);
  assert.equal(missingCoRes.body?.code, 'TALLY_COMPANY_NOT_LOADED');
  assert.equal(missingCoRes.body?.listenerAlive, true);
  assert.deepEqual(missingCoRes.body?.loadedCompanies, ['Demo Trading Co']);

  // 3. Stage 1 GET / succeeds, Stage 2 returns Shobhit Enterprises -> OK
  const readyFetch = async (_url: string, init?: RequestInit) => {
    if (init?.method === 'GET') {
      return new Response('<RESPONSE>TallyPrime Server is Running</RESPONSE>', {
        status: 200,
        headers: { 'content-type': 'text/xml' },
      });
    }
    return new Response(
      '<ENVELOPE><BODY><DATA><COLLECTION><COMPANY NAME="Shobhit Enterprises"><NAME>Shobhit Enterprises</NAME></COMPANY></COLLECTION></DATA></BODY></ENVELOPE>',
      { status: 200, headers: { 'content-type': 'application/xml' } }
    );
  };

  const okRes = await handleTallyProxyRequest(
    {
      method: 'POST',
      pathname: '/api/tallyProxy',
      body: { action: 'test', mode: 'tally-xml-9000', companyName: 'Shobhit Enterprises' },
    },
    {},
    readyFetch
  );
  assert.equal(okRes.status, 200);
  assert.equal(okRes.body?.ok, true);
  assert.equal(okRes.body?.code, 'OK');
  assert.equal(okRes.body?.listenerAlive, true);
  assert.equal(okRes.body?.activeCompanyMatched, true);
  assert.deepEqual(okRes.body?.loadedCompanies, ['Shobhit Enterprises']);
});

test('aborts /api/tally/data and /api/tally/sync before syncing when Tally Company is not loaded', async () => {
  const seenPayloads: string[] = [];
  const companyClosedFetch = async (_url: string, init?: RequestInit) => {
    const method = (init?.method || 'GET').toUpperCase();
    const body = typeof init?.body === 'string' ? init.body : '';
    seenPayloads.push(`${method}:${body.slice(0, 120)}`);
    if (method === 'GET') {
      return new Response('<RESPONSE>TallyPrime Server is Running</RESPONSE>', {
        status: 200,
        headers: { 'content-type': 'text/xml' },
      });
    }
    return new Response('<ENVELOPE><BODY><DATA><COLLECTION></COLLECTION></DATA></BODY></ENVELOPE>', {
      status: 200,
      headers: { 'content-type': 'application/xml' },
    });
  };

  const dataRes = await handleTallyProxyRequest(
    {
      method: 'POST',
      pathname: '/api/tally/data',
      body: { targetUrl: 'http://103.49.124.156:9472', companyName: 'Shobhit Enterprises' },
    },
    {},
    companyClosedFetch
  );
  assert.equal(dataRes.status, 200);
  assert.equal(dataRes.body?.ok, false);
  assert.equal(dataRes.body?.code, 'TALLY_COMPANY_NOT_LOADED');
  assert.equal(dataRes.body?.listenerAlive, true);
  assert.equal(dataRes.body?.companyVerified, false);
  assert.equal(seenPayloads.some((p) => p.includes('ERPTallyLedgers')), false);

  seenPayloads.length = 0;
  const syncRes = await handleTallyProxyRequest(
    {
      method: 'POST',
      pathname: '/api/tally/sync',
      body: { mode: 'tally-xml-9000', targetUrl: 'http://103.49.124.156:9472', companyName: 'Shobhit Enterprises' },
    },
    {},
    companyClosedFetch
  );
  assert.equal(syncRes.status, 200);
  assert.equal(syncRes.body?.ok, false);
  assert.equal(syncRes.body?.code, 'TALLY_COMPANY_NOT_LOADED');
  assert.equal(syncRes.body?.companyVerified, false);
  assert.equal(seenPayloads.some((p) => p.includes('ERPReconciliationVouchers')), false);
});

test('strictly isolates shobhit.tallycloud.in as a manual browser portal and enforces strict XML target routing', async () => {
  let upstreamCalls = 0;
  const guardFetch = async () => {
    upstreamCalls += 1;
    return new Response('<RESPONSE>unexpected</RESPONSE>', { status: 200 });
  };

  for (const pathname of ['/api/tally/test', '/api/tally/sync', '/api/tally/data', '/api/tally/push']) {
    const portalRes = await handleTallyProxyRequest(
      {
        method: 'POST',
        pathname,
        body: {
          mode: 'tally-xml-9000',
          targetUrl: 'https://shobhit.tallycloud.in',
          companyName: 'Shobhit Enterprises',
          xmlPayload: '<ENVELOPE><HEADER></HEADER></ENVELOPE>',
        },
      },
      { TALLY_STRICT_XML_TARGET: 'true' },
      guardFetch
    );
    assert.equal(portalRes.status, 200);
    assert.equal(portalRes.body?.ok, false);
    assert.equal(portalRes.body?.code, 'HTML_PORTAL_RESPONSE');
    assert.equal(portalRes.body?.browserPortalUrl, 'https://shobhit.tallycloud.in');
    assert.equal(portalRes.body?.xmlTargetUrl, 'http://103.49.124.156:9472');
  }

  // Strict XML target rejects alternate host:port even if listed in ALLOWED_TALLY_HOSTS
  const wrongHostRes = await handleTallyProxyRequest(
    {
      method: 'POST',
      pathname: '/api/tally/data',
      body: { targetUrl: 'http://203.0.113.50:9472', companyName: 'Shobhit Enterprises' },
    },
    {
      TALLY_XML_SERVER_URL: 'http://103.49.124.156:9472',
      ALLOWED_TALLY_HOSTS: '103.49.124.156:9472,203.0.113.50:9472',
      TALLY_STRICT_XML_TARGET: 'true',
    },
    guardFetch
  );
  assert.equal(wrongHostRes.status, 400);
  assert.equal(wrongHostRes.body?.code, 'HOST_NOT_ALLOWED');
  assert.equal(upstreamCalls, 0);
});
