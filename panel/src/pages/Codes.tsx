import { useEffect, useState, type FormEvent } from 'react';

import { apiFetch, errorMessage } from '../api';
import { formatDate } from '../format';
import type { AccessCode } from '../types';

interface CodesProps {
  credits: number;
  onChanged: () => void;
}

const EMPTY_FORM = {
  label: '',
  host: '',
  server_username: '',
  server_password: '',
  customer_password: '',
  max_devices: 1,
  expires_at: '',
};

type Notice = { kind: 'ok' | 'error'; text: string } | null;

export function Codes({ credits, onChanged }: CodesProps) {
  const [codes, setCodes] = useState<AccessCode[]>([]);
  const [form, setForm] = useState(EMPTY_FORM);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);

  async function load() {
    const data = await apiFetch<{ codes: AccessCode[] }>('/codes');
    setCodes(data.codes);
  }

  useEffect(() => {
    load().catch((err) => setNotice({ kind: 'error', text: errorMessage(err, 'Falha ao carregar os códigos.') }));
  }, []);

  const field = (key: keyof typeof EMPTY_FORM, value: string | number) => setForm((prev) => ({ ...prev, [key]: value }));

  async function testConnection() {
    setBusy(true);
    setNotice(null);
    try {
      const result = await apiFetch<{ status: string; live_categories: number }>('/codes/test-connection', {
        method: 'POST',
        body: JSON.stringify({ host: form.host, server_username: form.server_username, server_password: form.server_password }),
      });
      setNotice({
        kind: 'ok',
        text: `Conexão feita! Conta "${result.status}", ${result.live_categories} categoria(s) de canais.`,
      });
    } catch (err) {
      setNotice({ kind: 'error', text: errorMessage(err, 'Não foi possível conectar ao servidor.') });
    } finally {
      setBusy(false);
    }
  }

  async function create(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      const { code } = await apiFetch<{ code: AccessCode }>('/codes', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          expires_at: form.expires_at ? `${form.expires_at}T23:59:59` : null,
        }),
      });
      setNotice({ kind: 'ok', text: `Código ${code.code} criado. Envie o código e a senha do cliente para ele.` });
      setForm(EMPTY_FORM);
      await load();
      onChanged();
    } catch (err) {
      setNotice({ kind: 'error', text: errorMessage(err, 'Não foi possível cadastrar o código.') });
    } finally {
      setBusy(false);
    }
  }

  async function act(code: AccessCode, action: string, extra: Record<string, unknown> = {}) {
    setNotice(null);
    try {
      await apiFetch(`/codes/${code.id}`, { method: 'PATCH', body: JSON.stringify({ action, ...extra }) });
      await load();
    } catch (err) {
      setNotice({ kind: 'error', text: errorMessage(err, 'Não foi possível alterar o código.') });
    }
  }

  async function test(code: AccessCode) {
    setNotice(null);
    try {
      const result = await apiFetch<{ status: string; live_categories: number }>(`/codes/${code.id}/test`, { method: 'POST' });
      setNotice({ kind: 'ok', text: `${code.code}: conexão feita (${result.status}, ${result.live_categories} categorias).` });
    } catch (err) {
      setNotice({ kind: 'error', text: `${code.code}: ${errorMessage(err, 'falha na conexão.')}` });
    }
  }

  async function remove(code: AccessCode) {
    const warning = code.last_login_at
      ? 'Este código já foi usado. Remover mesmo assim? O usuário não volta para o seu saldo.'
      : 'Remover este código? O usuário volta para o seu saldo.';
    if (!window.confirm(warning)) return;
    setNotice(null);
    try {
      await apiFetch(`/codes/${code.id}`, { method: 'DELETE' });
      await load();
      onChanged();
    } catch (err) {
      setNotice({ kind: 'error', text: errorMessage(err, 'Não foi possível remover o código.') });
    }
  }

  const inputClass =
    'mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 outline-none focus:border-emerald-500';
  const buttonClass = 'rounded-lg bg-slate-800 px-3 py-1.5 text-sm transition hover:bg-slate-700';

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
        <h2 className="text-lg font-semibold">Novo código</h2>
        <p className="mt-1 text-sm text-slate-400">
          Você tem {credits} usuário(s). O cliente entra no app com o código e a senha que você definir aqui.
        </p>

        <form onSubmit={create} className="mt-4 grid gap-3 sm:grid-cols-2">
          <label>
            <span className="text-sm text-slate-300">Host do servidor</span>
            <input
              className={inputClass}
              placeholder="http://seuservidor.com:8080"
              value={form.host}
              onChange={(e) => field('host', e.target.value)}
              required
            />
          </label>
          <label>
            <span className="text-sm text-slate-300">Nome do cliente (opcional)</span>
            <input className={inputClass} value={form.label} onChange={(e) => field('label', e.target.value)} />
          </label>
          <label>
            <span className="text-sm text-slate-300">Usuário do servidor</span>
            <input
              className={inputClass}
              value={form.server_username}
              onChange={(e) => field('server_username', e.target.value)}
              autoComplete="off"
              required
            />
          </label>
          <label>
            <span className="text-sm text-slate-300">Senha do servidor</span>
            <input
              type="password"
              className={inputClass}
              value={form.server_password}
              onChange={(e) => field('server_password', e.target.value)}
              autoComplete="new-password"
              required
            />
          </label>
          <label>
            <span className="text-sm text-slate-300">Senha que o cliente vai digitar</span>
            <input
              className={inputClass}
              value={form.customer_password}
              onChange={(e) => field('customer_password', e.target.value)}
              minLength={4}
              autoComplete="new-password"
              required
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label>
              <span className="text-sm text-slate-300">Aparelhos</span>
              <select
                className={inputClass}
                value={form.max_devices}
                onChange={(e) => field('max_devices', Number(e.target.value))}
              >
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="text-sm text-slate-300">Válido até (opcional)</span>
              <input
                type="date"
                className={inputClass}
                value={form.expires_at}
                onChange={(e) => field('expires_at', e.target.value)}
              />
            </label>
          </div>

          <div className="sm:col-span-2 flex flex-wrap gap-2">
            <button type="button" onClick={() => void testConnection()} disabled={busy} className={buttonClass}>
              Testar conexão
            </button>
            <button
              type="submit"
              disabled={busy || credits < 1}
              className="rounded-lg bg-emerald-500 px-4 py-2 font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
            >
              {busy ? 'Aguarde…' : 'Cadastrar código (usa 1 usuário)'}
            </button>
          </div>
        </form>

        {notice && (
          <p className={`mt-3 text-sm ${notice.kind === 'ok' ? 'text-emerald-300' : 'text-red-300'}`}>{notice.text}</p>
        )}
      </section>

      <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
        <h2 className="text-lg font-semibold">Códigos cadastrados</h2>
        {codes.length === 0 ? (
          <p className="mt-2 text-sm text-slate-400">Nenhum código ainda.</p>
        ) : (
          <ul className="mt-3 space-y-3">
            {codes.map((code) => (
              <li key={code.id} className="rounded-xl border border-slate-800 bg-slate-950 p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-lg font-bold tracking-wider">{code.code}</span>
                  {code.label && <span className="text-slate-300">{code.label}</span>}
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs ${
                      code.status === 'active' ? 'bg-emerald-500/10 text-emerald-300' : 'bg-red-500/10 text-red-300'
                    }`}
                  >
                    {code.status === 'active' ? 'Ativo' : 'Bloqueado'}
                  </span>
                  {code.expires_at && <span className="text-xs text-slate-400">Válido até {formatDate(code.expires_at)}</span>}
                </div>

                <p className="mt-1 text-sm text-slate-400">
                  {code.host} · usuário {code.server_username} · até {code.max_devices} aparelho(s)
                </p>
                <p className="text-sm text-slate-400">
                  Aparelho: {code.device_name || code.device_id || 'nenhum'} · último acesso: {formatDate(code.last_login_at)}
                </p>

                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    className={buttonClass}
                    onClick={() => void act(code, code.status === 'active' ? 'block' : 'unblock')}
                  >
                    {code.status === 'active' ? 'Bloquear' : 'Desbloquear'}
                  </button>
                  <button type="button" className={buttonClass} onClick={() => void act(code, 'reset_device')}>
                    Liberar aparelho
                  </button>
                  <button
                    type="button"
                    className={buttonClass}
                    onClick={() => {
                      const next = window.prompt('Nova senha do cliente (4 a 100 caracteres):');
                      if (next) void act(code, 'reset_password', { customer_password: next });
                    }}
                  >
                    Trocar senha
                  </button>
                  <button
                    type="button"
                    className={buttonClass}
                    onClick={() => {
                      const next = window.prompt('Válido até (AAAA-MM-DD). Deixe vazio para sem prazo:', code.expires_at ? code.expires_at.slice(0, 10) : '');
                      if (next === null) return;
                      void act(code, 'set_expiry', { expires_at: next ? `${next}T23:59:59` : null });
                    }}
                  >
                    Validade
                  </button>
                  <button type="button" className={buttonClass} onClick={() => void test(code)}>
                    Testar
                  </button>
                  <button
                    type="button"
                    className="rounded-lg bg-red-500/10 px-3 py-1.5 text-sm text-red-300 transition hover:bg-red-500/20"
                    onClick={() => void remove(code)}
                  >
                    Remover
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
