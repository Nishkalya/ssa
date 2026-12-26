import assert from 'node:assert/strict';
import test from 'node:test';
import { CloudflareWorkerEnv, handleWorkerFetch } from './worker';

test('Cloudflare Worker handles GET, POST, and OPTIONS on /api/tallyProxy, /api/TallyProxy, and /api/tally/* without hitting ASSETS', async () => {
  let assetsCalls = 0;
  const env: CloudflareWorkerEnv = {
    TALLY_XML_SERVER_URL: 'http://103.49.124.155:9000',
    TALLY_COMPANY_NAME: 'Shobhit Enterprises',
    ALLOWED_TALLY_HOSTS: '103.49.124.155:9000,shobhit.tallycloud.in',
    ASSETS: {
      fetch: async () => {
        assetsCalls += 1;
        return new Response('<html>SPA</html>', {
          status: 200,
          headers: { 'content-type': 'text/html' },
        });
      },
    },
  };

  const mockUpstreamFetch = async () =>
    new Response(
      '<ENVELOPE><HEADER><STATUS>1</STATUS></HEADER><BODY><DATA><CREATED>1</CREATED></DATA></BODY></ENVELOPE>',
      { status: 200, headers: { 'content-type': 'application/xml' } }
    );

  // 1. OPTIONS preflight on /api/tallyProxy
  const optRes = await handleWorkerFetch(
    new Request('https://shobhit-erp.workers.dev/api/tallyProxy', {
      method: 'OPTIONS',
      headers: { Origin: 'https://shobhit-erp.workers.dev' },
    }),
    env,
    mockUpstreamFetch
  );
  assert.equal(optRes.status, 204);
  assert.equal(optRes.headers.get('Allow'), 'GET, POST, OPTIONS');
  assert.equal(optRes.headers.get('Access-Control-Allow-Methods'), 'GET, POST, OPTIONS');
  assert.equal(optRes.headers.get('Access-Control-Allow-Origin'), 'https://shobhit-erp.workers.dev');

  // 2. GET /api/TallyProxy (case-exact)
  const getRes = await handleWorkerFetch(
    new Request('https://shobhit-erp.workers.dev/api/TallyProxy', { method: 'GET' }),
    env,
    mockUpstreamFetch
  );
  assert.equal(getRes.status, 200);
  const getJson = (await getRes.json()) as Record<string, unknown>;
  assert.equal(getJson.ok, true);
  assert.equal(getJson.proxy, 'active');

  // 3. POST /api/tallyProxy JSON test action
  const postRes = await handleWorkerFetch(
    new Request('https://shobhit-erp.workers.dev/api/tallyProxy', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'test', mode: 'tally-xml-9000' }),
    }),
    env,
    mockUpstreamFetch
  );
  assert.equal(postRes.status, 200);
  const postJson = (await postRes.json()) as Record<string, unknown>;
  assert.equal(postJson.ok, true);
  assert.equal(postJson.code, 'OK');

  // 4. POST /api/tally/push raw XML
  const pushRes = await handleWorkerFetch(
    new Request('https://shobhit-erp.workers.dev/api/tally/push', {
      method: 'POST',
      headers: { 'content-type': 'application/xml' },
      body: '<ENVELOPE><HEADER><TALLYREQUEST>Import Data</TALLYREQUEST></HEADER></ENVELOPE>',
    }),
    env,
    mockUpstreamFetch
  );
  assert.equal(pushRes.status, 200);
  const pushJson = (await pushRes.json()) as Record<string, unknown>;
  assert.equal(pushJson.ok, true);

  // 5. Unsupported method DELETE returns 405 + Allow header
  const delRes = await handleWorkerFetch(
    new Request('https://shobhit-erp.workers.dev/api/tallyProxy', { method: 'DELETE' }),
    env,
    mockUpstreamFetch
  );
  assert.equal(delRes.status, 405);
  assert.equal(delRes.headers.get('Allow'), 'GET, POST, OPTIONS');
  const delJson = (await delRes.json()) as Record<string, unknown>;
  assert.equal(delJson.code, 'METHOD_NOT_ALLOWED');

  // 6. Unknown /api/* path returns JSON 404 without hitting ASSETS
  const notFoundRes = await handleWorkerFetch(
    new Request('https://shobhit-erp.workers.dev/api/unknown', { method: 'POST' }),
    env,
    mockUpstreamFetch
  );
  assert.equal(notFoundRes.status, 404);
  const notFoundJson = (await notFoundRes.json()) as Record<string, unknown>;
  assert.equal(notFoundJson.code, 'API_ROUTE_NOT_FOUND');

  // None of the API requests should ever touch static ASSETS
  assert.equal(assetsCalls, 0);
});

test('Cloudflare Worker serves static frontend routes via ASSETS binding with SPA index.html fallback', async () => {
  const requestedPaths: string[] = [];
  const env: CloudflareWorkerEnv = {
    ASSETS: {
      fetch: async (input) => {
        const reqUrl = typeof input === 'string' ? input : input.url;
        const p = new URL(reqUrl).pathname;
        requestedPaths.push(p);
        if (p === '/index.html') {
          return new Response('<!doctype html><html><body>ERP</body></html>', {
            status: 200,
            headers: { 'content-type': 'text/html' },
          });
        }
        return new Response('Not Found', { status: 404 });
      },
    },
  };

  const spaRes = await handleWorkerFetch(
    new Request('https://shobhit-erp.workers.dev/billing', { method: 'GET' }),
    env
  );
  assert.equal(spaRes.status, 200);
  assert.deepEqual(requestedPaths, ['/billing', '/index.html']);
});
