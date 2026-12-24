import assert from 'node:assert/strict';
import test from 'node:test';
import {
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

test('OPTIONS preflight returns 204 without HTTP 405 and avoids wildcard CORS', async () => {
  const res = await handleTallyProxyRequest({
    method: 'OPTIONS',
    pathname: '/api/TallyProxy',
    headers: {
      origin: 'https://evil.example.com',
      host: 'erp.shobhit.in',
    },
  });
  assert.equal(res.status, 204);
  assert.equal(res.headers['Access-Control-Allow-Origin'], undefined);

  const sameOriginHeaders = buildSafeCorsHeaders({
    origin: 'https://erp.shobhit.in',
    host: 'erp.shobhit.in',
  });
  assert.equal(sameOriginHeaders['Access-Control-Allow-Origin'], 'https://erp.shobhit.in');
});

test('GET /api/TallyProxy returns active Shobhit Enterprises profile without exposing tokens', async () => {
  const res = await handleTallyProxyRequest(
    { method: 'GET', pathname: '/api/TallyProxy' },
    { TALLY_API_TOKEN: 'super-secret-token' }
  );
  assert.equal(res.status, 200);
  assert.equal(res.body?.ok, true);
  assert.equal(res.body?.proxy, 'active');
  const profile = res.body?.profile as Record<string, unknown>;
  assert.equal(profile.tallyCompanyName, 'Shobhit Enterprises');
  assert.equal(profile.tallyEndpointUrl, 'http://103.49.124.155:9000');
  assert.equal(profile.hasApiToken, true);
  assert.equal(JSON.stringify(res.body).includes('super-secret-token'), false);
});

test('enforces SSRF allowlist and supports host:port patterns like 103.49.124.155:9000', async () => {
  const portMatch = validateProxyTargetUrl('http://103.49.124.155:9000', ['103.49.124.155:9000']);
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

test('Web Fetch adapter handles POST XML and JSON requests cleanly for serverless functions', async () => {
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
