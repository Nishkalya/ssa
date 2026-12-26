import assert from 'node:assert/strict';
import test from 'node:test';
import worker from './worker';

test('Cloudflare Worker handles /api/tallyProxy, /api/TallyProxy, and ASSETS SPA fallback with 103.49.124.156:9472 & gateway 103.49.124.155:20210', async () => {
  const assetRequests: string[] = [];
  const env = {
    TALLY_XML_SERVER_URL: 'http://103.49.124.156:9472',
    TALLY_GATEWAY_ADDRESS: '103.49.124.155:20210',
    TALLY_COMPANY_NAME: 'Shobhit Enterprises',
    ALLOWED_TALLY_HOSTS: '103.49.124.156,103.49.124.156:9472,103.49.124.155,shobhit.tallycloud.in',
    ASSETS: {
      fetch: async (input: Request | string) => {
        const reqUrl = typeof input === 'string' ? input : input.url;
        const p = new URL(reqUrl).pathname;
        assetRequests.push(p);
        if (p === '/index.html') {
          return new Response('<!doctype html><html></html>', { status: 200 });
        }
        return new Response('Not Found', { status: 404 });
      },
    },
  };

  const optRes = await worker.fetch(
    new Request('https://ssa.workers.dev/api/tallyProxy', {
      method: 'OPTIONS',
      headers: { Origin: 'https://ssa.workers.dev' },
    }),
    env
  );
  assert.equal(optRes.status, 204);
  assert.equal(optRes.headers.get('Allow'), 'GET, POST, OPTIONS');
  assert.equal(optRes.headers.get('Access-Control-Allow-Origin'), 'https://ssa.workers.dev');

  const getRes = await worker.fetch(
    new Request('https://ssa.workers.dev/api/TallyProxy', { method: 'GET' }),
    env
  );
  assert.equal(getRes.status, 200);
  const getJson = (await getRes.json()) as { ok: boolean; profile: Record<string, unknown> };
  assert.equal(getJson.ok, true);
  assert.equal(getJson.profile.tallyEndpointUrl, 'http://103.49.124.156:9472');
  assert.equal(getJson.profile.gatewayAddress, '103.49.124.155:20210');

  const delRes = await worker.fetch(
    new Request('https://ssa.workers.dev/api/tallyProxy', { method: 'DELETE' }),
    env
  );
  assert.equal(delRes.status, 405);
  assert.equal(delRes.headers.get('Allow'), 'GET, POST, OPTIONS');

  // API routes must never hit static ASSETS
  assert.equal(assetRequests.length, 0);

  // SPA navigation route falls back to /index.html via ASSETS
  const spaRes = await worker.fetch(
    new Request('https://ssa.workers.dev/billing', { method: 'GET' }),
    env
  );
  assert.equal(spaRes.status, 200);
  assert.deepEqual(assetRequests, ['/billing', '/index.html']);
});
