import { useEffect, useRef, useState } from 'react';

import { apiFetch, errorMessage } from '../api';
import { formatBRL, formatDate, purchaseStatusLabel, reasonLabel } from '../format';
import type { LedgerEntry, Purchase } from '../types';

interface CreditsProps {
  credits: number;
  priceCents: number;
  onChanged: () => void;
}

export function Credits({ credits, priceCents, onChanged }: CreditsProps) {
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [quantity, setQuantity] = useState(10);
  const [pending, setPending] = useState<Purchase | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | null>(null);

  async function load() {
    const data = await apiFetch<{ purchases: Purchase[]; ledger: LedgerEntry[] }>('/credits');
    setPurchases(data.purchases);
    setLedger(data.ledger);
  }

  useEffect(() => {
    load().catch((err) => setError(errorMessage(err, 'Falha ao carregar o saldo.')));
  }, []);

  // Enquanto houver uma compra pendente, consulta o status de 5 em 5 segundos.
  const pendingId = pending?.id;
  const pendingCredited = Boolean(pending?.credited_at);
  useEffect(() => {
    if (!pendingId || pendingCredited) return;
    timer.current = window.setInterval(() => {
      apiFetch<{ purchase: Purchase }>(`/purchases/${pendingId}`)
        .then(({ purchase }) => {
          setPending(purchase);
          if (purchase.credited_at) {
            onChanged();
            load().catch(() => {});
          }
        })
        .catch(() => {});
    }, 5000);
    return () => {
      if (timer.current) window.clearInterval(timer.current);
    };
  }, [pendingId, pendingCredited, onChanged]);

  async function buy() {
    setBusy(true);
    setError('');
    setCopied(false);
    try {
      const { purchase } = await apiFetch<{ purchase: Purchase }>('/purchases', {
        method: 'POST',
        body: JSON.stringify({ quantity }),
      });
      setPending(purchase);
      await load();
    } catch (err) {
      setError(errorMessage(err, 'Não foi possível gerar o Pix.'));
    } finally {
      setBusy(false);
    }
  }

  async function copyPix() {
    if (!pending?.pix_payload) return;
    try {
      await navigator.clipboard.writeText(pending.pix_payload);
      setCopied(true);
    } catch {
      setError('Não foi possível copiar. Selecione o código e copie manualmente.');
    }
  }

  const total = quantity * priceCents;

  return (
    <div className="space-y-6">
      <section className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
          <p className="text-sm text-slate-400">Usuários disponíveis</p>
          <p className="mt-1 text-4xl font-bold text-emerald-400">{credits}</p>
          <p className="mt-2 text-sm text-slate-400">Cada código cadastrado usa 1 usuário.</p>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
          <p className="text-sm text-slate-400">Comprar usuários</p>
          <div className="mt-2 flex items-end gap-3">
            <label className="flex-1">
              <span className="text-sm text-slate-300">Quantidade</span>
              <input
                type="number"
                min={1}
                max={1000}
                value={quantity}
                onChange={(e) => setQuantity(Math.max(1, Math.min(1000, Number(e.target.value) || 1)))}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 outline-none focus:border-emerald-500"
              />
            </label>
            <button
              type="button"
              onClick={() => void buy()}
              disabled={busy}
              className="rounded-lg bg-emerald-500 px-4 py-2 font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
            >
              {busy ? 'Gerando…' : `Gerar Pix · ${formatBRL(total)}`}
            </button>
          </div>
          <p className="mt-2 text-sm text-slate-400">{formatBRL(priceCents)} por usuário.</p>
          {error && <p className="mt-2 text-sm text-red-300">{error}</p>}
        </div>
      </section>

      {pending && (
        <section className="rounded-2xl border border-emerald-500/30 bg-slate-900 p-5">
          {pending.credited_at ? (
            <p className="text-emerald-300">
              Pagamento confirmado! {pending.quantity} usuário(s) foram adicionados à sua conta.
            </p>
          ) : (
            <>
              <h2 className="text-lg font-semibold">Pague para liberar {pending.quantity} usuário(s)</h2>
              <p className="text-sm text-slate-400">Valor: {formatBRL(pending.amount_cents)}</p>

              {pending.provider === 'mercadopago' ? (
                <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-center">
                  {pending.pix_qr_base64 && (
                    <img
                      src={`data:image/png;base64,${pending.pix_qr_base64}`}
                      alt="QR Code do Pix"
                      className="h-44 w-44 rounded-lg bg-white p-2"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-slate-300">Pix copia e cola:</p>
                    <p className="mt-1 break-all rounded-lg border border-slate-700 bg-slate-950 p-3 text-xs text-slate-300">
                      {pending.pix_payload}
                    </p>
                    <button
                      type="button"
                      onClick={() => void copyPix()}
                      className="mt-2 rounded-lg bg-slate-800 px-3 py-1.5 text-sm hover:bg-slate-700"
                    >
                      {copied ? 'Copiado!' : 'Copiar código'}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="mt-4 space-y-1 text-sm text-slate-300">
                  <p>
                    Chave Pix: <strong className="select-all">{pending.manual_pix_key}</strong>
                  </p>
                  {pending.manual_pix_name && <p>Recebedor: {pending.manual_pix_name}</p>}
                  <p className="text-slate-400">
                    Depois de pagar, os usuários são liberados assim que o pagamento for confirmado.
                  </p>
                </div>
              )}
              <p className="mt-4 text-sm text-slate-400">Aguardando confirmação do pagamento…</p>
            </>
          )}
        </section>
      )}

      <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
        <h2 className="text-lg font-semibold">Compras</h2>
        {purchases.length === 0 ? (
          <p className="mt-2 text-sm text-slate-400">Nenhuma compra ainda.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-slate-400">
                <tr>
                  <th className="py-2 pr-4">Data</th>
                  <th className="py-2 pr-4">Usuários</th>
                  <th className="py-2 pr-4">Valor</th>
                  <th className="py-2">Status</th>
                </tr>
              </thead>
              <tbody>
                {purchases.map((p) => (
                  <tr key={p.id} className="border-t border-slate-800">
                    <td className="py-2 pr-4">{formatDate(p.created_at)}</td>
                    <td className="py-2 pr-4">{p.quantity}</td>
                    <td className="py-2 pr-4">{formatBRL(p.amount_cents)}</td>
                    <td className="py-2">{purchaseStatusLabel(p.status, p.credited_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
        <h2 className="text-lg font-semibold">Extrato</h2>
        {ledger.length === 0 ? (
          <p className="mt-2 text-sm text-slate-400">Nenhuma movimentação ainda.</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-800 text-sm">
            {ledger.map((entry) => (
              <li key={entry.id} className="flex items-center justify-between py-2">
                <span>
                  {reasonLabel(entry.reason)}
                  <span className="ml-2 text-slate-500">{formatDate(entry.created_at)}</span>
                </span>
                <span className={entry.delta > 0 ? 'font-semibold text-emerald-400' : 'font-semibold text-red-300'}>
                  {entry.delta > 0 ? `+${entry.delta}` : entry.delta}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
