import assert from 'node:assert/strict';
import test from 'node:test';
import worker from './worker';

test('Cloudflare Worker handles GET, OPTIONS, and DELETE on /api/tallyProxy and /api/TallyProxy with 103.49.124.156:9472 defaults', async () => {
  const env = {
    TALLY_XML_SERVER_URL: 'http://103.49.124.156:9472',
    TALLY_GATEWAY_ADDRESS: '103.49.124.156:20210',
    TALLY_COMPANY_NAME: 'Shobhit Enterprises',
    ALLOWED_TALLY_HOSTS: '103.49.124.156,103.49.124.156:9472,shobhit.tallycloud.in',
  };

  const optRes = await worker.fetch(
    new Request('https://shobhit-erp.workers.dev/api/tallyProxy', {
      method: 'OPTIONS',
      headers: { Origin: 'https://shobhit-erp.workers.dev' },
    }),
    env
  );
  assert.equal(optRes.status, 204);
  assert.equal(optRes.headers.get('Allow'), 'GET, POST, OPTIONS');
  assert.equal(optRes.headers.get('Access-Control-Allow-Origin'), 'https://shobhit-erp.workers.dev');

  const getRes = await worker.fetch(
    new Request('https://shobhit-erp.workers.dev/api/TallyProxy', { method: 'GET' }),
    env
  );
  assert.equal(getRes.status, 200);
  const getJson = (await getRes.json()) as { ok: boolean; profile: Record<string, unknown> };
  assert.equal(getJson.ok, true);
  assert.equal(getJson.profile.tallyEndpointUrl, 'http://103.49.124.156:9472');
  assert.equal(getJson.profile.gatewayAddress, '103.49.124.156:20210');

  const delRes = await worker.fetch(
    new Request('https://shobhit-erp.workers.dev/api/tallyProxy', { method: 'DELETE' }),
    env
  );
  assert.equal(delRes.status, 405);
  assert.equal(delRes.headers.get('Allow'), 'GET, POST, OPTIONS');
});
