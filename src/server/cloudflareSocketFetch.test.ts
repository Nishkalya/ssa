import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CloudflareSocketConnectFn,
  createCloudflareAwareFetch,
  decodeChunkedBody,
  fetchViaCloudflareSocket,
  parseHttp11Response,
  serializeHttp11Request,
  shouldUseRawTcpSocket,
} from './cloudflareSocketFetch';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function createMockSocket(responseChunks: string[], capture: { written: string }): CloudflareSocketConnectFn {
  return (address) => {
    assert.equal(address.hostname, '103.49.124.156');
    assert.equal(address.port, 9472);

    const writable = new WritableStream<Uint8Array>({
      write(chunk) {
        capture.written += decoder.decode(chunk);
      },
    });

    const readable = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const text of responseChunks) {
          controller.enqueue(encoder.encode(text));
        }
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

test('shouldUseRawTcpSocket targets only non-standard plain HTTP ports like :9472', () => {
  assert.equal(shouldUseRawTcpSocket('http://103.49.124.156:9472/'), true);
  assert.equal(shouldUseRawTcpSocket('http://103.49.124.156:9000'), true);
  assert.equal(shouldUseRawTcpSocket('http://103.49.124.156:80/'), false);
  assert.equal(shouldUseRawTcpSocket('http://103.49.124.156/'), false);
  assert.equal(shouldUseRawTcpSocket('https://shobhit.tallycloud.in'), false);
  assert.equal(shouldUseRawTcpSocket('https://shobhit.tallycloud.in:443'), false);
});

test('serializeHttp11Request frames POST XML with Host, exact Content-Length, and Connection: close', () => {
  const xml = '<ENVELOPE><HEADER><TALLYREQUEST>Export</TALLYREQUEST></HEADER></ENVELOPE>';
  const raw = decoder.decode(
    serializeHttp11Request('http://103.49.124.156:9472/', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/xml; charset=utf-8',
      },
      body: xml,
    })
  );

  assert.match(raw, /^POST \/ HTTP\/1\.1\r\n/);
  assert.match(raw, /Host: 103\.49\.124\.156:9472\r\n/);
  assert.match(raw, /Content-Type: application\/xml; charset=utf-8\r\n/);
  assert.match(raw, new RegExp(`Content-Length: ${encoder.encode(xml).byteLength}\\r\\n`));
  assert.match(raw, /Connection: close\r\n\r\n/);
  assert.equal(raw.endsWith(xml), true);
});

test('parseHttp11Response handles Content-Length, Transfer-Encoding: chunked, EOF-terminated, and raw XML responses', () => {
  // 1. Standard Content-Length TallyPrime GET / banner
  const bannerXml = '<RESPONSE>TallyPrime Server is Running</RESPONSE>';
  const resp1 = parseHttp11Response(
    encoder.encode(
      `HTTP/1.1 200 OK\r\nContent-Type: text/xml\r\nContent-Length: ${bannerXml.length}\r\n\r\n${bannerXml}`
    )
  );
  assert.equal(resp1.status, 200);
  assert.equal(decoder.decode(resp1.body), bannerXml);

  // 2. Chunked XML response
  const chunkedHex = `${(10).toString(16)}\r\n<RESPONSE>\r\n${(13).toString(16)}\r\nOK</RESPONSE>\r\n0\r\n\r\n`;
  assert.equal(decoder.decode(decodeChunkedBody(encoder.encode(chunkedHex))), '<RESPONSE>OK</RESPONSE>');

  const resp2 = parseHttp11Response(
    encoder.encode(`HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n${chunkedHex}`)
  );
  assert.equal(decoder.decode(resp2.body), '<RESPONSE>OK</RESPONSE>');

  // 3. Raw XML fallback without HTTP headers
  const resp3 = parseHttp11Response(encoder.encode(bannerXml));
  assert.equal(resp3.status, 200);
  assert.equal(decoder.decode(resp3.body), bannerXml);
});

test('fetchViaCloudflareSocket and createCloudflareAwareFetch route port 9472 over TCP socket and HTTPS over fallback fetch', async () => {
  const capture = { written: '' };
  const bannerXml = '<RESPONSE>TallyPrime Server is Running</RESPONSE>';
  const mockConnect = createMockSocket(
    [`HTTP/1.1 200 OK\r\nContent-Type: text/xml\r\nContent-Length: ${bannerXml.length}\r\n\r\n`, bannerXml],
    capture
  );

  const directResp = await fetchViaCloudflareSocket(
    'http://103.49.124.156:9472/',
    { method: 'GET' },
    mockConnect
  );
  assert.equal(directResp.status, 200);
  assert.equal(await directResp.text(), bannerXml);
  assert.match(capture.written, /^GET \/ HTTP\/1\.1\r\nHost: 103\.49\.124\.156:9472\r\n/);

  let fallbackCalledWith = '';
  const awareFetch = createCloudflareAwareFetch(mockConnect, async (url) => {
    fallbackCalledWith = url;
    return new Response('<html>Portal</html>', { status: 200, headers: { 'content-type': 'text/html' } });
  });

  const httpsResp = await awareFetch('https://shobhit.tallycloud.in');
  assert.equal(fallbackCalledWith, 'https://shobhit.tallycloud.in');
  assert.equal(httpsResp.status, 200);
});

test('createCloudflareAwareFetch with requireTcpSocket refuses silent fetch() fallback on port 9472', async () => {
  let fallbackCalled = false;
  const strictFetch = createCloudflareAwareFetch(
    null,
    async () => {
      fallbackCalled = true;
      return new Response('should not run', { status: 200 });
    },
    { requireTcpSocket: true }
  );

  await assert.rejects(
    () => strictFetch('http://103.49.124.156:9472/', { method: 'GET' }),
    (err: unknown) => {
      assert.ok(err instanceof Error);
      assert.equal((err as Error & { code?: string }).code, 'TALLY_UNREACHABLE');
      assert.match(err.message, /cloudflare:sockets/i);
      return true;
    }
  );
  assert.equal(fallbackCalled, false);
});
