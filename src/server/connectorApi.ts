/**
 * /api/connector — settings, test and sync for the connector screen, stored in Supabase.
 */
import { handleTallyProxyRequest } from './tallyProxyCore';
import { CONNECTOR_KEY_HEADER, GateEnv, GateFetch, supabaseRpc } from './connectorGate';

type Env = GateEnv & Record<string, unknown>;

const SETTING_KEYS = [
  'providerName', 'tallyCompanyName', 'tallyEndpointUrl', 'endpointUrl',
  'serverName', 'gatewayAddress', 'dataPath', 'syncSource',
] as const;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });

export function cleanSettings(input: unknown): Record<string, string> {
  const source = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const out: Record<string, string> = {};
  for (const key of SETTING_KEYS) {
    if (typeof source[key] === 'string') out[key] = (source[key] as string).trim().slice(0, 300);
  }
  return out;
}

/** The caller has already passed checkConnectorKey. */
export async function handleConnectorRequest(
  request: Request,
  env: Env,
  fetchImpl: GateFetch = fetch
): Promise<Response> {
  if (request.method !== 'POST') return json(405, { ok: false, summary: 'Use POST.' });
  const key = request.headers.get(CONNECTOR_KEY_HEADER) || '';
  let body: { action?: string; settings?: unknown };
  try {
    body = await request.json();
  } catch {
    return json(400, { ok: false, summary: 'Body must be JSON.' });
  }

  try {
    if (body.action === 'load') {
      const data = await supabaseRpc<object>(env, 'tally_load', { p_key: key }, fetchImpl);
      return json(200, { ok: true, ...data });
    }

    const settings = cleanSettings(body.settings);
    if (body.action === 'save') {
      await supabaseRpc(env, 'tally_save', { p_key: key, p_settings: settings }, fetchImpl);
      return json(200, { ok: true, summary: 'Settings saved.' });
    }

    if (body.action === 'test' || body.action === 'sync') {
      const mode = settings.syncSource === 'cloud-json-api' ? 'cloud-json-api' : 'tally-xml-9000';
      const result = await handleTallyProxyRequest(
        {
          method: 'POST',
          pathname: '/api/tallyProxy',
          headers: { 'content-type': 'application/json' },
          body: {
            action: body.action,
            mode,
            targetUrl: mode === 'tally-xml-9000' ? settings.tallyEndpointUrl : settings.endpointUrl,
            companyName: settings.tallyCompanyName,
          },
        },
        env as Record<string, string | undefined>,
        fetchImpl
      );
      const out = (result.body || {}) as Record<string, unknown>;
      await supabaseRpc(
        env,
        'tally_record',
        {
          p_key: key,
          p_action: body.action,
          p_ok: out.ok === true,
          p_code: String(out.code || 'UNKNOWN'),
          p_summary: String(out.summary || ''),
          p_vouchers: body.action === 'sync' && out.ok === true ? out.vouchers || [] : null,
        },
        fetchImpl
      );
      return json(result.status, out);
    }

    return json(400, { ok: false, summary: 'Unknown action.' });
  } catch (err) {
    return json(503, { ok: false, summary: err instanceof Error ? err.message : 'Storage error.' });
  }
}
