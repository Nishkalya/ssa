/**
 * HTTP/1.1-over-TCP transport powered by Cloudflare Workers `cloudflare:sockets` (`connect()`).
 *
 * Why this exists:
 * In Cloudflare Workers production, standard `fetch("http://103.49.124.156:9472/")` silently strips
 * arbitrary non-standard ports (like 9472 or 9000) and falls back to port 80, causing timeouts.
 * Cloudflare's native `cloudflare:sockets` API opens direct outbound TCP sockets to arbitrary
 * public IPv4/IPv6/hostname ports (except port 25 and Cloudflare-owned ranges).
 */

export interface CloudflareTcpSocket {
  readable: ReadableStream<Uint8Array>;
  writable: WritableStream<Uint8Array>;
  closed?: Promise<void>;
  close: () => Promise<void> | void;
}

export type CloudflareSocketConnectFn = (
  address: { hostname: string; port: number },
  options?: { secureTransport?: 'off' | 'on' | 'starttls'; allowHalfOpen?: boolean }
) => CloudflareTcpSocket;

const MAX_SOCKET_RESPONSE_BYTES = 5 * 1024 * 1024; // 5 MB safety cap
const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder('utf-8', { fatal: false });

/**
 * Returns true when an outbound request targets a plain `http://` URL on a non-standard port
 * (anything other than 80), such as TallyPrime XML/ODBC `http://103.49.124.156:9472/`.
 */
export function shouldUseRawTcpSocket(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:') return false;
    if (!parsed.port) return false;
    const portNum = Number(parsed.port);
    return Number.isInteger(portNum) && portNum > 0 && portNum <= 65535 && portNum !== 80;
  } catch {
    return false;
  }
}

function normalizeHeadersMap(headersInit?: HeadersInit): Record<string, string> {
  const out: Record<string, string> = {};
  if (!headersInit) return out;
  if (headersInit instanceof Headers) {
    headersInit.forEach((value, key) => {
      out[key] = value;
    });
    return out;
  }
  if (Array.isArray(headersInit)) {
    for (const [key, value] of headersInit) {
      out[key] = value;
    }
    return out;
  }
  for (const [key, value] of Object.entries(headersInit)) {
    if (value !== undefined) {
      out[key] = String(value);
    }
  }
  return out;
}

function encodeRequestBody(body: BodyInit | null | undefined): Uint8Array {
  if (body == null) return new Uint8Array(0);
  if (typeof body === 'string') return textEncoder.encode(body);
  if (body instanceof Uint8Array) return body;
  if (body instanceof ArrayBuffer) return new Uint8Array(body);
  if (ArrayBuffer.isView(body)) {
    return new Uint8Array(body.buffer, body.byteOffset, body.byteLength);
  }
  return textEncoder.encode(String(body));
}

function sanitizeHeaderValue(value: string): string {
  return String(value).replace(/[\r\n]+/g, ' ').trim();
}

/**
 * Serializes an HTTP/1.1 request (request line, headers, and exact UTF-8 body bytes).
 */
export function serializeHttp11Request(rawUrl: string, init?: RequestInit): Uint8Array {
  const parsed = new URL(rawUrl);
  const method = String(init?.method || 'GET').toUpperCase();
  const pathAndQuery = `${parsed.pathname || '/'}${parsed.search || ''}`;
  const bodyBytes = encodeRequestBody(init?.body);

  const inputHeaders = normalizeHeadersMap(init?.headers);
  const lowerHeaderKeys = new Set(Object.keys(inputHeaders).map((k) => k.toLowerCase()));

  const headerLines: string[] = [`${method} ${pathAndQuery} HTTP/1.1`];

  if (!lowerHeaderKeys.has('host')) {
    headerLines.push(`Host: ${parsed.host}`);
  }
  if (!lowerHeaderKeys.has('user-agent')) {
    headerLines.push('User-Agent: ShobhitERP-TallyProxy/1.0');
  }
  if (!lowerHeaderKeys.has('accept')) {
    headerLines.push('Accept: application/xml, text/xml, */*');
  }

  for (const [key, value] of Object.entries(inputHeaders)) {
    const lower = key.toLowerCase();
    // Always enforce Connection: close and compute exact Content-Length from bodyBytes
    if (lower === 'connection' || lower === 'content-length') continue;
    headerLines.push(`${sanitizeHeaderValue(key)}: ${sanitizeHeaderValue(value)}`);
  }

  if (bodyBytes.length > 0 || method === 'POST' || method === 'PUT' || method === 'PATCH') {
    headerLines.push(`Content-Length: ${bodyBytes.length}`);
  }
  headerLines.push('Connection: close');

  const headBytes = textEncoder.encode(`${headerLines.join('\r\n')}\r\n\r\n`);
  if (bodyBytes.length === 0) return headBytes;

  const combined = new Uint8Array(headBytes.length + bodyBytes.length);
  combined.set(headBytes, 0);
  combined.set(bodyBytes, headBytes.length);
  return combined;
}

function concatUint8Arrays(chunks: Uint8Array[], totalLength: number): Uint8Array {
  const merged = new Uint8Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.length;
  }
  return merged;
}

function findHeaderEnd(bytes: Uint8Array): { index: number; delimiterLength: number } {
  for (let i = 0; i <= bytes.length - 4; i += 1) {
    if (
      bytes[i] === 13 &&
      bytes[i + 1] === 10 &&
      bytes[i + 2] === 13 &&
      bytes[i + 3] === 10
    ) {
      return { index: i, delimiterLength: 4 };
    }
  }
  for (let i = 0; i <= bytes.length - 2; i += 1) {
    if (bytes[i] === 10 && bytes[i + 1] === 10) {
      return { index: i, delimiterLength: 2 };
    }
  }
  return { index: -1, delimiterLength: 0 };
}

/**
 * Decodes HTTP/1.1 Transfer-Encoding: chunked payloads cleanly.
 */
export function decodeChunkedBody(rawBody: Uint8Array): Uint8Array {
  const outChunks: Uint8Array[] = [];
  let totalOut = 0;
  let cursor = 0;

  while (cursor < rawBody.length) {
    let lineEnd = -1;
    for (let i = cursor; i < rawBody.length; i += 1) {
      if (rawBody[i] === 10) {
        lineEnd = i;
        break;
      }
    }
    if (lineEnd === -1) break;

    const sizeLine = textDecoder
      .decode(rawBody.subarray(cursor, lineEnd))
      .replace(/\r$/, '')
      .split(';')[0]
      .trim();
    const chunkSize = parseInt(sizeLine, 16);
    if (!Number.isFinite(chunkSize) || chunkSize < 0) break;
    cursor = lineEnd + 1;

    if (chunkSize === 0) break;

    const endOffset = Math.min(cursor + chunkSize, rawBody.length);
    const slice = rawBody.subarray(cursor, endOffset);
    outChunks.push(slice);
    totalOut += slice.length;
    cursor = endOffset;

    if (rawBody[cursor] === 13 && rawBody[cursor + 1] === 10) {
      cursor += 2;
    } else if (rawBody[cursor] === 10) {
      cursor += 1;
    }
  }

  return concatUint8Arrays(outChunks, totalOut);
}

/**
 * Parses raw TCP bytes from an HTTP/1.1 server (including TallyPrime XML servers)
 * into status, statusText, Headers, and decoded body bytes.
 */
export function parseHttp11Response(rawBytes: Uint8Array): {
  status: number;
  statusText: string;
  headers: Headers;
  body: Uint8Array;
} {
  if (rawBytes.length === 0) {
    const err = new Error('Empty response (0 bytes received over TCP socket)') as Error & {
      code?: string;
    };
    err.code = 'TALLY_EMPTY_RESPONSE';
    throw err;
  }

  const { index: headerEnd, delimiterLength } = findHeaderEnd(rawBytes);

  // Rare TallyPrime edge case: raw XML returned without HTTP headers
  if (headerEnd === -1) {
    const preview = textDecoder.decode(rawBytes.subarray(0, Math.min(rawBytes.length, 64))).trim();
    if (/^<(?:RESPONSE|ENVELOPE|\?xml)/i.test(preview)) {
      const headers = new Headers({ 'content-type': 'application/xml; charset=utf-8' });
      return { status: 200, statusText: 'OK', headers, body: rawBytes };
    }
    const err = new Error('Malformed HTTP response from TallyPrime TCP socket') as Error & {
      code?: string;
    };
    err.code = 'TALLY_EMPTY_RESPONSE';
    throw err;
  }

  const headerText = textDecoder.decode(rawBytes.subarray(0, headerEnd));
  const rawBody = rawBytes.subarray(headerEnd + delimiterLength);
  const lines = headerText.split(/\r?\n/);
  const statusLine = lines[0] || '';
  const statusMatch = statusLine.match(/^HTTP\/\d+(?:\.\d+)?\s+(\d{3})(?:\s+(.*))?$/i);

  const status = statusMatch ? Number(statusMatch[1]) : 200;
  const statusText = statusMatch ? (statusMatch[2] || '').trim() : 'OK';

  const headers = new Headers();
  for (let i = 1; i < lines.length; i += 1) {
    const line = lines[i];
    const colonIdx = line.indexOf(':');
    if (colonIdx <= 0) continue;
    const key = line.slice(0, colonIdx).trim();
    const val = line.slice(colonIdx + 1).trim();
    if (key) {
      headers.append(key, val);
    }
  }

  const transferEncoding = (headers.get('transfer-encoding') || '').toLowerCase();
  const contentLengthRaw = headers.get('content-length');
  let body = rawBody;

  if (transferEncoding.includes('chunked')) {
    body = decodeChunkedBody(rawBody);
  } else if (contentLengthRaw !== null) {
    const expectedLen = parseInt(contentLengthRaw.trim(), 10);
    if (Number.isFinite(expectedLen) && expectedLen >= 0 && rawBody.length > expectedLen) {
      body = rawBody.subarray(0, expectedLen);
    }
  }

  return { status, statusText, headers, body };
}

function createAbortError(): Error {
  const err = new Error('The operation was aborted due to timeout');
  err.name = 'AbortError';
  return err;
}

/**
 * Performs an HTTP/1.1 request directly over a Cloudflare Workers TCP socket (`cloudflare:sockets`).
 */
export async function fetchViaCloudflareSocket(
  rawUrl: string,
  init: RequestInit | undefined,
  connectFn: CloudflareSocketConnectFn
): Promise<Response> {
  const signal = init?.signal;
  if (signal?.aborted) {
    throw createAbortError();
  }

  const parsed = new URL(rawUrl);
  const hostname = parsed.hostname.replace(/^\[|\]$/g, '');
  const port = Number(parsed.port || (parsed.protocol === 'https:' ? 443 : 80));

  const socket = connectFn(
    { hostname, port },
    {
      secureTransport: parsed.protocol === 'https:' ? 'on' : 'off',
      allowHalfOpen: false,
    }
  );

  const onAbort = () => {
    try {
      void socket.close();
    } catch {
      // ignore close errors during abort
    }
  };
  signal?.addEventListener('abort', onAbort, { once: true });

  const writer = socket.writable.getWriter();
  const reader = socket.readable.getReader();

  try {
    const requestBytes = serializeHttp11Request(rawUrl, init);
    await writer.write(requestBytes);
    try {
      writer.releaseLock();
    } catch {
      // ignore
    }

    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    let parsedHeaderEnd = -1;
    let expectedTotalBytes: number | null = null;
    let isChunked = false;

    while (true) {
      if (signal?.aborted) {
        throw createAbortError();
      }
      const { value, done } = await reader.read();
      if (done) break;
      if (value && value.byteLength > 0) {
        const remainingCap = MAX_SOCKET_RESPONSE_BYTES - totalBytes;
        if (remainingCap <= 0) break;
        const slice =
          value.byteLength > remainingCap ? value.subarray(0, remainingCap) : value;
        chunks.push(slice);
        totalBytes += slice.byteLength;

        // Inspect headers once we have them so we can stop reading immediately on Content-Length completion
        if (parsedHeaderEnd === -1 && totalBytes >= 16) {
          const snapshot = concatUint8Arrays(chunks, totalBytes);
          const found = findHeaderEnd(snapshot);
          if (found.index !== -1) {
            parsedHeaderEnd = found.index + found.delimiterLength;
            const headStr = textDecoder.decode(snapshot.subarray(0, found.index));
            const teMatch = headStr.match(/^transfer-encoding:\s*([^\r\n]+)/im);
            if (teMatch && teMatch[1].toLowerCase().includes('chunked')) {
              isChunked = true;
            }
            const clMatch = headStr.match(/^content-length:\s*(\d+)/im);
            if (!isChunked && clMatch) {
              const cl = parseInt(clMatch[1], 10);
              if (Number.isFinite(cl) && cl >= 0) {
                expectedTotalBytes = parsedHeaderEnd + cl;
              }
            }
          }
        }

        if (expectedTotalBytes !== null && totalBytes >= expectedTotalBytes) {
          break;
        }
      }
    }

    if (signal?.aborted) {
      throw createAbortError();
    }

    const fullBuffer = concatUint8Arrays(chunks, totalBytes);
    const parsedResp = parseHttp11Response(fullBuffer);
    const safeStatus =
      parsedResp.status >= 200 && parsedResp.status <= 599 ? parsedResp.status : 502;
    const responseBody =
      safeStatus === 204 || safeStatus === 304 ? null : (parsedResp.body as BodyInit);

    return new Response(responseBody, {
      status: safeStatus,
      statusText: parsedResp.statusText,
      headers: parsedResp.headers,
    });
  } catch (err) {
    if (signal?.aborted) {
      throw createAbortError();
    }
    throw err;
  } finally {
    signal?.removeEventListener('abort', onAbort);
    try {
      reader.releaseLock();
    } catch {
      // ignore
    }
    try {
      await socket.close();
    } catch {
      // ignore
    }
  }
}

/**
 * Wraps a fallback `fetch` implementation so any plain HTTP non-standard port (e.g. `:9472`)
 * automatically uses Cloudflare's native `cloudflare:sockets` TCP API instead of Cloudflare `fetch()`.
 * When `requireTcpSocket` is true, non-standard HTTP ports fail explicitly if `cloudflare:sockets`
 * is unavailable rather than silently letting Cloudflare `fetch()` strip port 9472.
 */
export function createCloudflareAwareFetch(
  connectFn: CloudflareSocketConnectFn | null,
  fallbackFetch: (input: string, init?: RequestInit) => Promise<Response> = fetch,
  options?: { requireTcpSocket?: boolean }
): (input: string, init?: RequestInit) => Promise<Response> {
  return async (input: string, init?: RequestInit): Promise<Response> => {
    if (shouldUseRawTcpSocket(input)) {
      if (connectFn) {
        return fetchViaCloudflareSocket(input, init, connectFn);
      }
      if (options?.requireTcpSocket) {
        const err = new Error(
          `Cloudflare TCP socket (cloudflare:sockets) is required to connect to ${input} on a non-standard port.`
        ) as Error & { code?: string };
        err.code = 'TALLY_UNREACHABLE';
        throw err;
      }
    }
    return fallbackFetch(input, init);
  };
}
