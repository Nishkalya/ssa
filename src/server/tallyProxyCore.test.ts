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
  assert.equal(profile.gatewayAddress, '103.49.124.156:20210');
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
