import assert from 'node:assert/strict';
import test from 'node:test';
import worker from './worker';
import type { CloudflareSocketConnectFn } from './src/server/cloudflareSocketFetch';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function createMockTallySocket(
  onRequest: (rawHttpRequest: string) => string,
  seenAddresses: Array<{ hostname: string; port: number }>
): CloudflareSocketConnectFn {
  return (address) => {
    seenAddresses.push({ hostname: address.hostname, port: address.port });
    let captured = '';
    let resolveWritten: (() => void) | null = null;
    const writtenReady = new Promise<void>((resolve) => {
      resolveWritten = resolve;
    });

    const writable = new WritableStream<Uint8Array>({
      write(chunk) {
        captured += decoder.decode(chunk);
        resolveWritten?.();
      },
      close() {
        resolveWritten?.();
      },
    });

    const readable = new ReadableStream<Uint8Array>({
      async start(controller) {
        await writtenReady;
        const body = onRequest(captured);
        const raw = `HTTP/1.1 200 OK\r\nContent-Type: application/xml\r\nContent-Length: ${encoder.encode(body).byteLength}\r\n\r\n${body}`;
        controller.enqueue(encoder.encode(raw));
        controller.close();
      },
    });

    return {
      readable,
      writable,
      close: async () => {},
    };
  };
}

test('Cloudflare Worker handles /api/tallyProxy, /api/TallyProxy, strict XML metadata, and ASSETS SPA fallback', async () => {
  const assetRequests: string[] = [];
  const env = {
    TALLY_XML_SERVER_URL: 'http://103.49.124.156:9472',
    TALLY_PORTAL_URL: 'https://shobhit.tallycloud.in',
    TALLY_GATEWAY_ADDRESS: '103.49.124.155:20210',
    TALLY_COMPANY_NAME: 'Shobhit Enterprises',
    TALLY_STRICT_XML_TARGET: 'true',
    TALLY_REQUIRE_TCP_SOCKET: 'true',
    ALLOWED_TALLY_HOSTS: '103.49.124.156:9472,shobhit.tallycloud.in',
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
  const getJson = (await getRes.json()) as {
    ok: boolean;
    strictXmlTarget: boolean;
    requireTcpSocket: boolean;
    xmlTargetUrl: string;
    browserPortalUrl: string;
    allowedHosts: string[];
    profile: Record<string, unknown>;
  };
  assert.equal(getJson.ok, true);
  assert.equal(getJson.strictXmlTarget, true);
  assert.equal(getJson.requireTcpSocket, true);
  assert.equal(getJson.xmlTargetUrl, 'http://103.49.124.156:9472');
  assert.equal(getJson.browserPortalUrl, 'https://shobhit.tallycloud.in');
  assert.equal(getJson.allowedHosts.includes('shobhit.tallycloud.in'), false);
  assert.equal(getJson.allowedHosts.includes('103.49.124.156:9472'), true);
  assert.equal(getJson.profile.tallyEndpointUrl, 'http://103.49.124.156:9472');
  assert.equal(getJson.profile.browserPortalUrl, 'https://shobhit.tallycloud.in');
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

test('Cloudflare Worker strictly routes XML over TCP sockets to 103.49.124.156:9472, verifies company loaded before sync, and blocks shobhit.tallycloud.in', async () => {
  const env = {
    TALLY_XML_SERVER_URL: 'http://103.49.124.156:9472',
    TALLY_PORTAL_URL: 'https://shobhit.tallycloud.in',
    TALLY_COMPANY_NAME: 'Shobhit Enterprises',
    TALLY_STRICT_XML_TARGET: 'true',
    TALLY_REQUIRE_TCP_SOCKET: 'true',
    ALLOWED_TALLY_HOSTS: '103.49.124.156:9472',
  };

  // 1. Live sync over Cloudflare TCP sockets verifies Shobhit Enterprises loaded first, then pulls data
  const seenAddresses: Array<{ hostname: string; port: number }> = [];
  const seenStages: string[] = [];
  const mockConnect = createMockTallySocket((rawReq) => {
    if (rawReq.startsWith('GET / ')) {
      seenStages.push('GET /');
      return '<RESPONSE>TallyPrime Server is Running</RESPONSE>';
    }
    if (rawReq.includes('List of Companies')) {
      seenStages.push('List of Companies');
      return '<ENVELOPE><BODY><DATA><COLLECTION><COMPANY NAME="Shobhit Enterprises"><NAME>Shobhit Enterprises</NAME></COMPANY></COLLECTION></DATA></BODY></ENVELOPE>';
    }
    if (rawReq.includes('ERPTallyLedgers')) {
      seenStages.push('ERPTallyLedgers');
      return '<ENVELOPE><BODY><DATA><COLLECTION><LEDGER NAME="Cash"><PARENT>Cash-in-Hand</PARENT><CLOSINGBALANCE>-12000</CLOSINGBALANCE></LEDGER></COLLECTION></DATA></BODY></ENVELOPE>';
    }
    seenStages.push('Secondary');
    return '<ENVELOPE><BODY><DATA><COLLECTION></COLLECTION></DATA></BODY></ENVELOPE>';
  }, seenAddresses);

  const dataRes = await worker.fetch(
    new Request('https://ssa.workers.dev/api/tally/data', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ companyName: 'Shobhit Enterprises' }),
    }),
    env,
    undefined,
    undefined,
    mockConnect
  );

  assert.equal(dataRes.status, 200);
  const dataJson = (await dataRes.json()) as Record<string, unknown>;
  assert.equal(dataJson.ok, true);
  assert.equal(dataJson.transport, 'cloudflare-sockets');
  assert.equal(dataJson.companyVerified, true);
  assert.equal(seenStages[0], 'GET /');
  assert.equal(seenStages[1], 'List of Companies');
  assert.equal(seenStages[2], 'ERPTallyLedgers');
  assert.ok(seenAddresses.length >= 3);
  assert.ok(seenAddresses.every((a) => a.hostname === '103.49.124.156' && a.port === 9472));

  // 2. Portal URL is strictly rejected without opening any TCP socket
  const portalAddresses: Array<{ hostname: string; port: number }> = [];
  const portalSocket = createMockTallySocket(() => '<RESPONSE>unreachable</RESPONSE>', portalAddresses);
  const portalRes = await worker.fetch(
    new Request('https://ssa.workers.dev/api/tally/data', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ targetUrl: 'https://shobhit.tallycloud.in', companyName: 'Shobhit Enterprises' }),
    }),
    env,
    undefined,
    undefined,
    portalSocket
  );
  assert.equal(portalRes.status, 200);
  const portalJson = (await portalRes.json()) as Record<string, unknown>;
  assert.equal(portalJson.ok, false);
  assert.equal(portalJson.code, 'HTML_PORTAL_RESPONSE');
  assert.equal(portalAddresses.length, 0);

  // 3. When company is closed, sync aborts before ERPTallyLedgers
  const closedStages: string[] = [];
  const closedSocket = createMockTallySocket((rawReq) => {
    if (rawReq.startsWith('GET / ')) {
      closedStages.push('GET /');
      return '<RESPONSE>TallyPrime Server is Running</RESPONSE>';
    }
    closedStages.push('List of Companies');
    return '<ENVELOPE><BODY><DATA><COLLECTION></COLLECTION></DATA></BODY></ENVELOPE>';
  }, []);
  const closedRes = await worker.fetch(
    new Request('https://ssa.workers.dev/api/tally/data', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ companyName: 'Shobhit Enterprises' }),
    }),
    env,
    undefined,
    undefined,
    closedSocket
  );
  assert.equal(closedRes.status, 200);
  const closedJson = (await closedRes.json()) as Record<string, unknown>;
  assert.equal(closedJson.ok, false);
  assert.equal(closedJson.code, 'TALLY_COMPANY_NOT_LOADED');
  assert.deepEqual(closedStages, ['GET /', 'List of Companies']);
});

test('Cloudflare Worker serves /api/admin-config/* with strict Admin-only enforcement and env-only Tally config', async () => {
  const env = {
    TALLY_XML_SERVER_URL: 'http://103.49.124.156:9472',
    ALLOWED_TALLY_HOSTS: '103.49.124.156:9472',
    TALLY_COMPANY_NAME: 'Shobhit Enterprises',
    ORIGIN_URL: 'https://ssa.nishkalyaapp.workers.dev',
    API_BASE_URL: 'https://ssa.nishkalyaapp.workers.dev',
  };

  // Preflight OPTIONS succeeds with safe reflected Origin from ORIGIN_URL
  const optRes = await worker.fetch(
    new Request('https://ssa.nishkalyaapp.workers.dev/api/admin-config/state', {
      method: 'OPTIONS',
      headers: { Origin: 'https://ssa.nishkalyaapp.workers.dev' },
    }),
    env
  );
  assert.equal(optRes.status, 204);
  assert.equal(
    optRes.headers.get('Access-Control-Allow-Origin'),
    'https://ssa.nishkalyaapp.workers.dev'
  );

  // Non-Admin blocked with 403 ADMIN_ONLY_FORBIDDEN
  const unauthRes = await worker.fetch(
    new Request('https://ssa.nishkalyaapp.workers.dev/api/admin-config/state', {
      method: 'GET',
      headers: { 'X-ERP-User-Role': 'Viewer' },
    }),
    env
  );
  assert.equal(unauthRes.status, 403);
  const unauthJson = (await unauthRes.json()) as Record<string, unknown>;
  assert.equal(unauthJson.ok, false);
  assert.equal(unauthJson.code, 'ADMIN_ONLY_FORBIDDEN');

  // Admin gets valid JSON state with clear Tally unreachable error when network fails
  const failingFetch = async () => {
    throw new Error('connect ECONNREFUSED');
  };
  const adminRes = await worker.fetch(
    new Request('https://ssa.nishkalyaapp.workers.dev/api/admin-config/state', {
      method: 'GET',
      headers: { 'X-ERP-User-Role': 'Admin' },
    }),
    env,
    undefined,
    failingFetch
  );
  assert.equal(adminRes.status, 200);
  const adminJson = (await adminRes.json()) as {
    ok: boolean;
    settings: { tally: { host: string; port: number }; email: { erpBaseUrl: string } };
    health: { tallyOnline: boolean; tallyStatusLabel: string };
    lastSyncRunSummary: { status: string; message: string };
  };
  assert.equal(adminJson.ok, true);
  assert.equal(adminJson.settings.tally.host, '103.49.124.156');
  assert.equal(adminJson.settings.tally.port, 9472);
  assert.equal(adminJson.settings.email.erpBaseUrl, 'https://ssa.nishkalyaapp.workers.dev');
  assert.equal(adminJson.health.tallyOnline, false);
  assert.equal(adminJson.health.tallyStatusLabel, 'Offline');
  assert.equal(adminJson.lastSyncRunSummary.status, 'TALLY_UNREACHABLE');
  assert.match(adminJson.lastSyncRunSummary.message, /unreachable/i);

  // Admin test-connection returns clear JSON error (not 404 route error)
  const testConnRes = await worker.fetch(
    new Request('https://ssa.nishkalyaapp.workers.dev/api/admin-config/test-connection', {
      method: 'POST',
      headers: { 'X-ERP-User-Role': 'Admin' },
    }),
    env,
    undefined,
    failingFetch
  );
  assert.equal(testConnRes.status, 200);
  const testConnJson = (await testConnRes.json()) as {
    ok: boolean;
    testResult: { online: boolean; code: string; message: string };
  };
  assert.equal(testConnJson.ok, false);
  assert.equal(testConnJson.testResult.online, false);
  assert.equal(testConnJson.testResult.code, 'TALLY_UNREACHABLE');
});

test('Cloudflare Worker serves /api/sales-order-sync/*, /api/tally-history/*, /api/tally/scan-masters, and audit routes with exact permission checks', async () => {
  const env = {
    TALLY_XML_SERVER_URL: 'http://103.49.124.156:9472',
    ALLOWED_TALLY_HOSTS: '103.49.124.156:9472',
    TALLY_COMPANY_NAME: 'Shobhit Enterprises',
    ORIGIN_URL: 'https://ssa.nishkalyaapp.workers.dev',
  };

  const failingFetch = async () => {
    throw new Error('Connection timed out');
  };

  // GET /api/sales-order-sync/state returns JSON with clear Tally offline error when unreachable
  const soStateRes = await worker.fetch(
    new Request('https://ssa.nishkalyaapp.workers.dev/api/sales-order-sync/state', {
      method: 'GET',
      headers: { 'X-ERP-User-Role': 'Admin' },
    }),
    env,
    undefined,
    failingFetch
  );
  assert.equal(soStateRes.status, 200);
  const soStateJson = (await soStateRes.json()) as {
    ok: boolean;
    connection: { online: boolean; statusLabel: string; lastError: string };
  };
  assert.equal(soStateJson.ok, true);
  assert.equal(soStateJson.connection.online, false);
  assert.equal(soStateJson.connection.statusLabel, 'Offline');
  assert.match(soStateJson.connection.lastError, /unreachable|timed out/i);

  // POST /api/sales-order-sync/orders blocks Viewer role (403)
  const soCreateDenied = await worker.fetch(
    new Request('https://ssa.nishkalyaapp.workers.dev/api/sales-order-sync/orders', {
      method: 'POST',
      headers: { 'X-ERP-User-Role': 'Viewer', 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    }),
    env,
    undefined,
    failingFetch
  );
  assert.equal(soCreateDenied.status, 403);

  // POST /api/sales-order-sync/sync blocks Viewer role (403) and returns clear TALLY_UNREACHABLE JSON for Admin
  const soSyncDenied = await worker.fetch(
    new Request('https://ssa.nishkalyaapp.workers.dev/api/sales-order-sync/sync', {
      method: 'POST',
      headers: { 'X-ERP-User-Role': 'Viewer', 'Content-Type': 'application/json' },
      body: JSON.stringify({ dryRun: true }),
    }),
    env,
    undefined,
    failingFetch
  );
  assert.equal(soSyncDenied.status, 403);

  const soSyncAdmin = await worker.fetch(
    new Request('https://ssa.nishkalyaapp.workers.dev/api/sales-order-sync/sync', {
      method: 'POST',
      headers: { 'X-ERP-User-Role': 'Admin', 'Content-Type': 'application/json' },
      body: JSON.stringify({ dryRun: true }),
    }),
    env,
    undefined,
    failingFetch
  );
  assert.equal(soSyncAdmin.status, 200);
  const soSyncJson = (await soSyncAdmin.json()) as { ok: boolean; code: string };
  assert.equal(soSyncJson.ok, false);
  assert.equal(soSyncJson.code, 'TALLY_UNREACHABLE');

  // POST /api/sales-order-sync/orders/:id/push and /retry return 403 for Viewer and clear Tally error for Admin
  for (const action of ['push', 'retry']) {
    const denied = await worker.fetch(
      new Request(`https://ssa.nishkalyaapp.workers.dev/api/sales-order-sync/orders/so-1/${action}`, {
        method: 'POST',
        headers: { 'X-ERP-User-Role': 'Viewer' },
      }),
      env,
      undefined,
      failingFetch
    );
    assert.equal(denied.status, 403);

    const allowed = await worker.fetch(
      new Request(`https://ssa.nishkalyaapp.workers.dev/api/sales-order-sync/orders/so-1/${action}`, {
        method: 'POST',
        headers: { 'X-ERP-User-Role': 'Admin' },
      }),
      env,
      undefined,
      failingFetch
    );
    assert.equal(allowed.status, 200);
    const body = (await allowed.json()) as { ok: boolean; code: string };
    assert.equal(body.ok, false);
    assert.equal(body.code, 'TALLY_UNREACHABLE');
  }

  // GET /api/sales-order-sync/state with wrong method returns 405
  const wrongMethod = await worker.fetch(
    new Request('https://ssa.nishkalyaapp.workers.dev/api/sales-order-sync/state', {
      method: 'DELETE',
    }),
    env
  );
  assert.equal(wrongMethod.status, 405);

  // GET /api/tally-history/state & POST /api/audit/login return JSON
  const histRes = await worker.fetch(
    new Request('https://ssa.nishkalyaapp.workers.dev/api/tally-history/state', {
      method: 'GET',
      headers: { 'X-ERP-User-Role': 'Admin' },
    }),
    env,
    undefined,
    failingFetch
  );
  assert.equal(histRes.status, 200);
  const histJson = (await histRes.json()) as { ok: boolean };
  assert.equal(histJson.ok, true);

  const auditRes = await worker.fetch(
    new Request('https://ssa.nishkalyaapp.workers.dev/api/audit/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: 'u1', role: 'Admin' }),
    }),
    env
  );
  assert.equal(auditRes.status, 200);
  assert.equal(((await auditRes.json()) as { ok: boolean }).ok, true);

  // Missing TALLY_XML_SERVER_URL returns TALLY_NOT_CONFIGURED (never hard-codes an IP)
  const missingEnvRes = await worker.fetch(
    new Request('https://ssa.nishkalyaapp.workers.dev/api/tallyProxy', { method: 'GET' }),
    {}
  );
  assert.equal(missingEnvRes.status, 503);
  const missingEnvJson = (await missingEnvRes.json()) as { ok: boolean; code: string };
  assert.equal(missingEnvJson.ok, false);
  assert.equal(missingEnvJson.code, 'TALLY_NOT_CONFIGURED');

  // Unknown route still returns 404 API_ROUTE_NOT_FOUND
  const unknownRes = await worker.fetch(
    new Request('https://ssa.nishkalyaapp.workers.dev/api/does-not-exist', { method: 'GET' }),
    env
  );
  assert.equal(unknownRes.status, 404);
  assert.equal(((await unknownRes.json()) as { code: string }).code, 'API_ROUTE_NOT_FOUND');
});
