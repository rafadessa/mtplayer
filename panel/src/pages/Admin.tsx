import { useCallback, useEffect, useState } from 'react';

import { apiFetch, errorMessage } from '../api';
import { formatBRL, formatDate, purchaseStatusLabel } from '../format';
import type { AdminReseller, Purchase } from '../types';

interface AdminProps {
  onChanged: () => void;
}

interface Overview {
  price_cents: number;
  resellers: AdminReseller[];
  purchases: Purchase[];
}

export function Admin({ onChanged }: AdminProps) {
  const [data, setData] = useState<Overview | null>(null);
  const [price, setPrice] = useState('');
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const load = useCallback(async () => {
    const overview = await apiFetch<Overview>('/overview', {}, '/api/admin');
    setData(overview);
    setPrice((overview.price_cents / 100).toFixed(2));
  }, []);

  useEffect(() => {
    load().catch((err) => setNotice({ kind: 'error', text: errorMessage(err, 'Falha ao carregar a administração.') }));
  }, [load]);

  async function run(action: () => Promise<unknown>, okText: string) {
    setNotice(null);
    try {
      await action();
      setNotice({ kind: 'ok', text: okText });
      await load();
      onChanged();
    } catch (err) {
      setNotice({ kind: 'error', text: errorMessage(err, 'Não foi possível concluir a ação.') });
    }
  }

  async function savePrice() {
    const cents = Math.round(Number(price.replace(',', '.')) * 100);
    if (!Number.isInteger(cents) || cents < 1) {
      setNotice({ kind: 'error', text: 'Informe um preço válido.' });
      return;
    }
    await run(
      () => apiFetch('/settings/price', { method: 'PUT', body: JSON.stringify({ price_cents: cents }) }, '/api/admin'),
      'Preço atualizado.',
    );
  }

  const buttonClass = 'rounded-lg bg-slate-800 px-3 py-1.5 text-sm transition hover:bg-slate-700';

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
        <h2 className="text-lg font-semibold">Preço do usuário</h2>
        <div className="mt-3 flex items-end gap-3">
          <label className="w-40">
            <span className="text-sm text-slate-300">Valor (R$)</span>
            <input
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 outline-none focus:border-emerald-500"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
            />
          </label>
          <button
            type="button"
            onClick={() => void savePrice()}
            className="rounded-lg bg-emerald-500 px-4 py-2 font-semibold text-slate-950 hover:bg-emerald-400"
          >
            Salvar
          </button>
        </div>
        {notice && <p className={`mt-3 text-sm ${notice.kind === 'ok' ? 'text-emerald-300' : 'text-red-300'}`}>{notice.text}</p>}
      </section>

      <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
        <h2 className="text-lg font-semibold">Compras</h2>
        {!data || data.purchases.length === 0 ? (
          <p className="mt-2 text-sm text-slate-400">Nenhuma compra.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-slate-400">
                <tr>
                  <th className="py-2 pr-4">Data</th>
                  <th className="py-2 pr-4">Revenda</th>
                  <th className="py-2 pr-4">Usuários</th>
                  <th className="py-2 pr-4">Valor</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2">Ações</th>
                </tr>
              </thead>
              <tbody>
                {data.purchases.map((p) => (
                  <tr key={p.id} className="border-t border-slate-800">
                    <td className="py-2 pr-4">{formatDate(p.created_at)}</td>
                    <td className="py-2 pr-4">{p.reseller_name || p.reseller_email}</td>
                    <td className="py-2 pr-4">{p.quantity}</td>
                    <td className="py-2 pr-4">{formatBRL(p.amount_cents)}</td>
                    <td className="py-2 pr-4">{purchaseStatusLabel(p.status, p.credited_at)}</td>
                    <td className="py-2">
                      {!p.credited_at && p.status === 'pending' && (
                        <div className="flex gap-2">
                          <button
                            type="button"
                            className="rounded-lg bg-emerald-500/10 px-3 py-1 text-emerald-300 hover:bg-emerald-500/20"
                            onClick={() =>
                              void run(
                                () => apiFetch(`/purchases/${p.id}/approve`, { method: 'POST' }, '/api/admin'),
                                'Créditos liberados.',
                              )
                            }
                          >
                            Liberar
                          </button>
                          <button
                            type="button"
                            className={buttonClass}
                            onClick={() =>
                              void run(
                                () => apiFetch(`/purchases/${p.id}/cancel`, { method: 'POST' }, '/api/admin'),
                                'Compra cancelada.',
                              )
                            }
                          >
                            Cancelar
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
        <h2 className="text-lg font-semibold">Revendas</h2>
        {!data || data.resellers.length === 0 ? (
          <p className="mt-2 text-sm text-slate-400">Nenhuma revenda.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-slate-400">
                <tr>
                  <th className="py-2 pr-4">Nome</th>
                  <th className="py-2 pr-4">E-mail</th>
                  <th className="py-2 pr-4">Usuários</th>
                  <th className="py-2 pr-4">Códigos</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2">Ações</th>
                </tr>
              </thead>
              <tbody>
                {data.resellers.map((r) => (
                  <tr key={r.id} className="border-t border-slate-800">
                    <td className="py-2 pr-4">{r.name}</td>
                    <td className="py-2 pr-4">{r.email}</td>
                    <td className="py-2 pr-4">{r.credits}</td>
                    <td className="py-2 pr-4">{r.codes}</td>
                    <td className="py-2 pr-4">{r.blocked ? 'Bloqueada' : 'Ativa'}</td>
                    <td className="py-2">
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          className={buttonClass}
                          onClick={() => {
                            const value = window.prompt('Quantos usuários somar (ex: 5) ou subtrair (ex: -2):');
                            const delta = Number(value);
                            if (!value || !Number.isInteger(delta) || delta === 0) return;
                            void run(
                              () =>
                                apiFetch(
                                  `/resellers/${r.id}/credits`,
                                  { method: 'POST', body: JSON.stringify({ delta }) },
                                  '/api/admin',
                                ),
                              'Saldo ajustado.',
                            );
                          }}
                        >
                          Ajustar saldo
                        </button>
                        <button
                          type="button"
                          className={buttonClass}
                          onClick={() =>
                            void run(
                              () =>
                                apiFetch(
                                  `/resellers/${r.id}/block`,
                                  { method: 'POST', body: JSON.stringify({ blocked: !r.blocked }) },
                                  '/api/admin',
                                ),
                              r.blocked ? 'Revenda desbloqueada.' : 'Revenda bloqueada.',
                            )
                          }
                        >
                          {r.blocked ? 'Desbloquear' : 'Bloquear'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
