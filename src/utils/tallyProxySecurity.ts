/**
 * Server-side URL validation & SSRF protection for the TallyPrime / Cloud ERP proxy.
 * Shared as pure logic so both server.ts and node:test unit tests exercise identical rules.
 */

export interface TargetUrlValidationResult {
  valid: boolean;
  normalizedUrl?: string;
  hostname?: string;
  error?: string;
  code?: 'INVALID_URL' | 'UNSUPPORTED_PROTOCOL' | 'BLOCKED_PRIVATE_HOST' | 'HOST_NOT_ALLOWED';
}

export const DEFAULT_ALLOWED_TALLY_HOSTS: readonly string[] = [
  'shobhit.tallycloud.in',
  '*.tallycloud.in',
  '103.49.124.156',
  '103.49.124.156:9472',
  '103.49.124.155',
];

function isIpv4(host: string): boolean {
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(host);
}

function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split('.').map((n) => Number(n));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a >= 224) return true; // multicast / reserved
  return false;
}

function isBlockedHostname(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!h) return true;
  if (
    h === 'localhost' ||
    h.endsWith('.localhost') ||
    h.endsWith('.local') ||
    h.endsWith('.internal') ||
    h === 'metadata.google.internal' ||
    h === '::1' ||
    h === '0:0:0:0:0:0:0:1' ||
    h.startsWith('fe80:') ||
    h.startsWith('fc') ||
    h.startsWith('fd') ||
    h.startsWith('::ffff:')
  ) {
    return true;
  }
  if (isIpv4(h)) {
    return isPrivateOrReservedIpv4(h);
  }
  return false;
}

function matchesAllowlistPattern(hostname: string, hostWithPort: string, pattern: string): boolean {
  const h = hostname.toLowerCase();
  const hp = hostWithPort.toLowerCase();
  const p = pattern.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  if (!p) return false;
  if (p.startsWith('*.')) {
    const suffix = p.slice(1); // ".tallycloud.in"
    return h.endsWith(suffix) && h.length > suffix.length;
  }
  if (p.includes(':')) {
    return hp === p;
  }
  return h === p;
}

export interface ServerTallyEnvConfig {
  tallyXmlServerUrl: string;
  tallyCloudUrl: string;
  browserPortalUrl: string;
  companyName: string;
  serverName: string;
  gatewayAddress: string;
  dataPath: string;
  allowedHosts: string[];
  strictXmlTarget: boolean;
  requireTcpSocket: boolean;
  timeoutMs: number;
  apiToken?: string;
}

function extractHostnameSafe(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.hostname.toLowerCase() || null;
  } catch {
    return null;
  }
}

export function parseAllowedHostsEnv(rawEnv?: string): string[] {
  const extra = (rawEnv || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return Array.from(new Set([...DEFAULT_ALLOWED_TALLY_HOSTS, ...extra]));
}

export const CURRENT_SHOBHIT_XML_URL = 'http://103.49.124.156:9472';
export const CURRENT_SHOBHIT_GATEWAY = '103.49.124.155:20210';

export function isLegacyShobhitXmlUrl(rawUrl?: string | null): boolean {
  const normalized = String(rawUrl || '')
    .trim()
    .toLowerCase()
    .replace(/\/+$/, '');
  return (
    normalized === 'http://103.49.124.155:9000' ||
    normalized === 'https://103.49.124.155:9000' ||
    normalized === '103.49.124.155:9000' ||
    normalized === 'http://103.49.124.155:9472' ||
    normalized === 'https://103.49.124.155:9472' ||
    normalized === '103.49.124.155:9472' ||
    normalized === 'http://103.49.124.155' ||
    normalized === 'https://103.49.124.155' ||
    normalized === '103.49.124.155' ||
    normalized === 'http://103.49.124.156:9000' ||
    normalized === 'https://103.49.124.156:9000' ||
    normalized === '103.49.124.156:9000' ||
    normalized === 'http://103.49.124.156' ||
    normalized === 'https://103.49.124.156' ||
    normalized === '103.49.124.156'
  );
}

export function normalizeTallyXmlServerUrl(rawUrl?: string | null): string {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed || isLegacyShobhitXmlUrl(trimmed)) {
    return CURRENT_SHOBHIT_XML_URL;
  }
  return trimmed;
}

export function normalizeTallyGatewayAddress(rawGateway?: string | null): string {
  const trimmed = String(rawGateway || '').trim();
  if (!trimmed || trimmed === '103.49.124.156:20210') {
    return CURRENT_SHOBHIT_GATEWAY;
  }
  return trimmed;
}

/**
 * Resolves all server-side TallyPrime & Cloud ERP proxy settings from process.env
 * so hostnames, target URLs, timeouts, and optional API tokens stay centralized on the server.
 */
export function resolveServerTallyConfig(
  env: Record<string, string | undefined> = {}
): ServerTallyEnvConfig {
  const tallyXmlServerUrl = normalizeTallyXmlServerUrl(env.TALLY_XML_SERVER_URL);
  const browserPortalUrl = (
    env.TALLY_PORTAL_URL ||
    env.TALLY_CLOUD_URL ||
    'https://shobhit.tallycloud.in'
  ).trim();
  const tallyCloudUrl = (env.TALLY_CLOUD_URL || browserPortalUrl).trim();
  const companyName = (env.TALLY_COMPANY_NAME || 'Shobhit Enterprises').trim();
  const serverName = (env.TALLY_SERVER_NAME || 'WIN-1RM12NA6Q6E').trim();
  const gatewayAddress = normalizeTallyGatewayAddress(env.TALLY_GATEWAY_ADDRESS);
  const dataPath = (
    env.TALLY_DATA_PATH || 'D:\\clients\\ShobhitEnterprises\\FileManager\\Data'
  ).trim();
  const strictXmlTarget =
    String(env.TALLY_STRICT_XML_TARGET || '')
      .trim()
      .toLowerCase() === 'true';
  const requireTcpSocket =
    String(env.TALLY_REQUIRE_TCP_SOCKET || '')
      .trim()
      .toLowerCase() === 'true';

  const parsedTimeout = Number(env.TALLY_PROXY_TIMEOUT_MS);
  const timeoutMs =
    Number.isFinite(parsedTimeout) &&
    parsedTimeout >= 2000 &&
    parsedTimeout <= 30000 &&
    parsedTimeout !== 9472
      ? Math.round(parsedTimeout)
      : 8000;

  const envHosts = (env.ALLOWED_TALLY_HOSTS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  let xmlHostPort: string | null = null;
  try {
    xmlHostPort = new URL(tallyXmlServerUrl).host.toLowerCase();
  } catch {
    xmlHostPort = null;
  }

  let allowedHosts: string[];
  if (strictXmlTarget) {
    // Strict Worker mode: only allow the configured XML host:port (103.49.124.156:9472) and explicit non-portal hosts
    const nonPortalEnvHosts = envHosts.filter(
      (h) => h !== 'shobhit.tallycloud.in' && !h.endsWith('.tallycloud.in')
    );
    allowedHosts = Array.from(
      new Set([...(xmlHostPort ? [xmlHostPort] : ['103.49.124.156:9472']), ...nonPortalEnvHosts])
    );
  } else {
    // If ALLOWED_TALLY_HOSTS is explicitly set in env, honor it + configured env target hosts;
    // when legacy Shobhit hosts are present, also include 103.49.124.156 & 103.49.124.156:9472.
    const hasShobhitHost = envHosts.some(
      (h) => h === '103.49.124.155' || h === 'shobhit.tallycloud.in' || h === '103.49.124.156'
    );
    const baseHosts =
      envHosts.length > 0
        ? hasShobhitHost
          ? [...envHosts, '103.49.124.156', '103.49.124.156:9472']
          : envHosts
        : [...DEFAULT_ALLOWED_TALLY_HOSTS];

    const xmlHost = extractHostnameSafe(tallyXmlServerUrl);
    const cloudHost = extractHostnameSafe(tallyCloudUrl);

    allowedHosts = Array.from(
      new Set([...baseHosts, ...(xmlHost ? [xmlHost] : []), ...(cloudHost ? [cloudHost] : [])])
    );
  }

  const apiToken = env.TALLY_API_TOKEN?.trim() || undefined;

  return {
    tallyXmlServerUrl,
    tallyCloudUrl,
    browserPortalUrl,
    companyName,
    serverName,
    gatewayAddress,
    dataPath,
    allowedHosts,
    strictXmlTarget,
    requireTcpSocket,
    timeoutMs,
    apiToken,
  };
}

export function validateProxyTargetUrl(
  rawUrl: string,
  allowedHosts: readonly string[] = DEFAULT_ALLOWED_TALLY_HOSTS
): TargetUrlValidationResult {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    return { valid: false, code: 'INVALID_URL', error: 'Target endpoint URL is required.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      code: 'INVALID_URL',
      error: `Invalid URL format: "${trimmed}". Include http:// or https://.`,
    };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      valid: false,
      code: 'UNSUPPORTED_PROTOCOL',
      error: `Unsupported URL protocol "${parsed.protocol}". Only http:// and https:// are allowed.`,
    };
  }

  const hostname = parsed.hostname.toLowerCase();
  if (isBlockedHostname(hostname)) {
    return {
      valid: false,
      code: 'BLOCKED_PRIVATE_HOST',
      error: `Host "${hostname}" is a local/private address and cannot be reached through the cloud server proxy.`,
    };
  }

  const hostWithPort = parsed.host.toLowerCase();
  const allowed = allowedHosts.some((pattern) =>
    matchesAllowlistPattern(hostname, hostWithPort, pattern)
  );
  if (!allowed) {
    return {
      valid: false,
      code: 'HOST_NOT_ALLOWED',
      error: `Host "${hostname}" is not in ALLOWED_TALLY_HOSTS (${allowedHosts.join(
        ', '
      )}). Add it to ALLOWED_TALLY_HOSTS in server environment settings to enable proxy access.`,
    };
  }

  return {
    valid: true,
    normalizedUrl: parsed.toString(),
    hostname,
  };
}
