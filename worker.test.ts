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

test('Cloudflare Worker returns 404 API_ROUTE_NOT_FOUND for non-Tally /api/* routes like /api/admin-config/state', async () => {
  const env = {
    TALLY_XML_SERVER_URL: 'http://103.49.124.156:9472',
    TALLY_PORTAL_URL: 'https://shobhit.tallycloud.in',
  };

  const optRes = await worker.fetch(
    new Request('https://ssa.workers.dev/api/admin-config/state', {
      method: 'OPTIONS',
      headers: { Origin: 'https://ssa.workers.dev' },
    }),
    env
  );
  assert.equal(optRes.status, 204);

  const getRes = await worker.fetch(
    new Request('https://ssa.workers.dev/api/admin-config/state', { method: 'GET' }),
    env
  );
  assert.equal(getRes.status, 404);
  const body = (await getRes.json()) as Record<string, unknown>;
  assert.equal(body.ok, false);
  assert.equal(body.code, 'API_ROUTE_NOT_FOUND');
  assert.equal(body.proxy, undefined);
});
