import assert from 'node:assert/strict';
import test from 'node:test';
import { handleWorkerFetch } from '../../worker';

const env = { REQUIRE_CONNECTOR_KEY: 'true', SUPABASE_URL: 'https://x.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'k' };

test('proxy refuses requests without a key and health hides server details', async () => {
  const push = await handleWorkerFetch(new Request('https://a.test/api/tallyProxy', { method: 'POST', body: '{}' }), env);
  assert.equal(push.status, 401);
  const data = await handleWorkerFetch(new Request('https://a.test/api/tally/data', { method: 'POST', body: '{}' }), env);
  assert.equal(data.status, 401);
  const health = await handleWorkerFetch(new Request('https://a.test/api/tallyProxy?action=health'), env);
  assert.deepEqual(await health.json(), { ok: true, proxy: 'active' });
  const get = await handleWorkerFetch(new Request('https://a.test/api/tallyProxy?action=sync'), env);
  assert.equal(get.status, 401);
});

test('missing Supabase settings fail closed', async () => {
  const res = await handleWorkerFetch(
    new Request('https://a.test/api/connector', { method: 'POST', body: '{}' }),
    { REQUIRE_CONNECTOR_KEY: 'true' }
  );
  assert.equal(res.status, 503);
});
