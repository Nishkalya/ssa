/**
 * Access-key gate and Supabase storage for the Tally connector.
 * Shared by the Cloudflare Worker and the Express server.
 */
export type GateEnv = {
  REQUIRE_CONNECTOR_KEY?: string;
  SUPABASE_URL?: string;
  SUPABASE_PUBLISHABLE_KEY?: string;
};

export type GateFetch = (input: string, init?: RequestInit) => Promise<Response>;

export const CONNECTOR_KEY_HEADER = 'x-connector-key';

export async function supabaseRpc<T>(
  env: GateEnv,
  fn: 'tally_load' | 'tally_save' | 'tally_record',
  args: Record<string, unknown>,
  fetchImpl: GateFetch = fetch
): Promise<T> {
  const resp = await fetchImpl(`${env.SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: {
      apikey: env.SUPABASE_PUBLISHABLE_KEY || '',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(args),
  });
  if (!resp.ok) throw new Error(`Supabase ${fn} failed (HTTP ${resp.status})`);
  return (await resp.json()) as T;
}

function deny(status: number, code: string, summary: string) {
  return {
    status,
    body: { ok: false, code, via: 'server-proxy', targetUrl: '', summary, actionHint: summary },
  };
}

/** Returns null when the request may continue, otherwise the refusal to send back. */
export async function checkConnectorKey(
  env: GateEnv,
  key: string,
  fetchImpl: GateFetch = fetch
): Promise<{ status: number; body: Record<string, unknown> } | null> {
  if (env.REQUIRE_CONNECTOR_KEY !== 'true') return null;
  if (!env.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY) {
    return deny(503, 'CONNECTOR_NOT_CONFIGURED', 'Supabase settings are missing on the server.');
  }
  if (!key) return deny(401, 'KEY_REQUIRED', 'Enter your connector key in Configure Connector.');
  try {
    const data = await supabaseRpc<unknown>(env, 'tally_load', { p_key: key }, fetchImpl);
    return data ? null : deny(401, 'KEY_INVALID', 'The connector key is not correct.');
  } catch {
    return deny(503, 'CONNECTOR_STORE_UNAVAILABLE', 'Could not check the connector key in Supabase.');
  }
}
