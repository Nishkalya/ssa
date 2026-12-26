import React, { useState } from 'react';
import { CheckCircle2, Cloud, KeyRound, RefreshCw, X, XCircle } from 'lucide-react';
import { CloudErpConnectionConfig, CloudErpVoucherRecord, CloudSyncSourceMode } from '../types/billingTally';
import { SHOBHIT_ENTERPRISES_TALLY_PROFILE as PROFILE } from '../utils/tallyConnector';
import { connectorHeaders, getConnectorKey, setConnectorKey } from '../utils/tallySyncClient';

interface Props {
  config: CloudErpConnectionConfig;
  onConfigChange: (next: CloudErpConnectionConfig) => void;
  onRecords: (records: CloudErpVoucherRecord[]) => void;
  onClose: () => void;
}

interface Reply {
  ok: boolean;
  code?: string;
  summary?: string;
  actionHint?: string;
  settings?: Partial<CloudErpConnectionConfig>;
  vouchers?: CloudErpVoucherRecord[];
  logs?: { id: number; action: string; ok: boolean; code: string; created_at: string }[];
}

const FIELDS: [keyof CloudErpConnectionConfig, string][] = [
  ['tallyCompanyName', 'Tally company name'],
  ['tallyEndpointUrl', 'TallyPrime XML address (port 9000)'],
  ['providerName', 'Provider name'],
  ['endpointUrl', 'Cloud JSON API address'],
  ['serverName', 'Server host'],
  ['gatewayAddress', 'Gateway address'],
  ['dataPath', 'Data path'],
];

async function callConnector(action: string, settings?: unknown): Promise<Reply> {
  try {
    const resp = await fetch('/api/connector', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...connectorHeaders() },
      body: JSON.stringify({ action, settings }),
    });
    return (await resp.json()) as Reply;
  } catch {
    return { ok: false, code: 'PROXY_UNAVAILABLE', summary: 'The server could not be reached.' };
  }
}

export const TallyConnectorPanel: React.FC<Props> = ({ config, onConfigChange, onRecords, onClose }) => {
  const [key, setKey] = useState(getConnectorKey());
  const [unlocked, setUnlocked] = useState(false);
  const [busy, setBusy] = useState('');
  const [reply, setReply] = useState<Reply | null>(null);
  const [logs, setLogs] = useState<NonNullable<Reply['logs']>>([]);
  const [form, setForm] = useState<CloudErpConnectionConfig>({
    ...PROFILE,
    ...config,
    syncSource: config.syncSource || 'tally-xml-9000',
  });

  const run = async (action: 'load' | 'save' | 'test' | 'sync') => {
    setBusy(action);
    setReply(null);
    setConnectorKey(key.trim());
    try {
      if (action === 'load') {
        const data = await callConnector('load');
        if (!data.ok) return setReply(data);
        setForm((prev) => ({ ...prev, ...data.settings }));
        setLogs(data.logs || []);
        setUnlocked(true);
        return;
      }
      const saved = await callConnector('save', form);
      if (!saved.ok) return setReply(saved);
      const next: CloudErpConnectionConfig = { ...form, connected: true, routingMode: 'server-proxy' };
      const result = action === 'save' ? saved : await callConnector(action, form);
      if (action !== 'save') {
        next.lastError = result.ok ? null : result.summary || 'Failed';
        next.lastDiagnosticCode = (result.code || null) as CloudErpConnectionConfig['lastDiagnosticCode'];
      }
      if (action === 'sync' && result.ok && result.vouchers) {
        next.lastSyncedAt = new Date().toISOString();
        onRecords(result.vouchers);
      }
      onConfigChange(next);
      setReply(result);
      const data = await callConnector('load');
      if (data.ok) setLogs(data.logs || []);
    } finally {
      setBusy('');
    }
  };

  const input =
    'mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#115e38] focus:outline-none';
  const button = 'rounded-lg px-4 py-2 text-xs font-semibold disabled:opacity-50 cursor-pointer';

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/40"
      role="dialog"
      aria-modal="true"
      aria-label="Cloud ERP and TallyPrime Connector"
    >
      <div className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
        <header className="flex items-center justify-between bg-[#115e38] px-5 py-4 text-white">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <Cloud className="h-4 w-4" /> Cloud ERP &amp; TallyPrime Connector
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className="cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {!unlocked ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void run('load');
              }}
              className="space-y-3"
            >
              <label className="block text-xs font-medium text-slate-700">
                <span className="flex items-center gap-1.5">
                  <KeyRound className="h-3.5 w-3.5" /> Connector key
                </span>
                <input
                  type="password"
                  autoFocus
                  value={key}
                  onChange={(e) => setKey(e.target.value)}
                  className={input}
                />
              </label>
              <button type="submit" disabled={!key.trim() || !!busy} className={`${button} bg-[#115e38] text-white`}>
                {busy ? 'Checking…' : 'Unlock'}
              </button>
            </form>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
                {(
                  [
                    ['tally-xml-9000', 'Tally XML :9000'],
                    ['cloud-json-api', 'Cloud JSON API'],
                  ] as [CloudSyncSourceMode, string][]
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setForm({ ...form, syncSource: value })}
                    className={`${button} ${form.syncSource === value ? 'bg-white shadow' : 'text-slate-500'}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {FIELDS.map(([name, label]) => (
                <label key={name} className="block text-xs font-medium text-slate-700">
                  {label}
                  <input
                    value={String(form[name] || '')}
                    onChange={(e) => setForm({ ...form, [name]: e.target.value })}
                    className={input}
                  />
                </label>
              ))}
            </>
          )}

          {reply && (
            <div
              role="status"
              className={`flex gap-2 rounded-xl border p-3 text-xs ${
                reply.ok
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : 'border-amber-200 bg-amber-50 text-amber-900'
              }`}
            >
              {reply.ok ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <XCircle className="h-4 w-4 shrink-0" />}
              <div>
                <p className="font-semibold">{reply.summary || reply.code}</p>
                {reply.actionHint && reply.actionHint !== reply.summary && <p>{reply.actionHint}</p>}
              </div>
            </div>
          )}

          {unlocked && logs.length > 0 && (
            <section>
              <h3 className="mb-1 text-xs font-semibold text-slate-700">Recent activity</h3>
              <ul className="divide-y divide-slate-100 text-[11px] text-slate-600">
                {logs.map((log) => (
                  <li key={log.id} className="flex justify-between py-1">
                    <span>
                      {log.ok ? '✓' : '✗'} {log.action} · {log.code}
                    </span>
                    <span>{new Date(log.created_at).toLocaleString('en-IN')}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        {unlocked && (
          <footer className="flex justify-end gap-2 border-t border-slate-200 p-4">
            <button type="button" disabled={!!busy} onClick={() => void run('save')} className={`${button} text-slate-600`}>
              Save
            </button>
            <button type="button" disabled={!!busy} onClick={() => void run('test')} className={`${button} border border-slate-300`}>
              {busy === 'test' ? 'Testing…' : 'Test connection'}
            </button>
            <button
              type="button"
              disabled={!!busy}
              onClick={() => void run('sync')}
              className={`${button} flex items-center gap-1.5 bg-[#115e38] text-white`}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${busy === 'sync' ? 'animate-spin' : ''}`} /> Sync vouchers
            </button>
          </footer>
        )}
      </div>
    </div>
  );
};
