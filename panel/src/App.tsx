import { useCallback, useEffect, useState } from 'react';

import { apiFetch, getToken, setToken, setUnauthorizedHandler } from './api';
import { formatBRL } from './format';
import { Admin } from './pages/Admin';
import { Auth } from './pages/Auth';
import { Codes } from './pages/Codes';
import { Credits } from './pages/Credits';
import type { Reseller, Tab } from './types';

export default function App() {
  const [reseller, setReseller] = useState<Reseller | null>(null);
  const [priceCents, setPriceCents] = useState(0);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<Tab>('credits');

  const refresh = useCallback(async () => {
    const data = await apiFetch<{ reseller: Reseller; price_cents: number }>('/auth/me');
    setReseller(data.reseller);
    setPriceCents(data.price_cents);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => setReseller(null));
    if (!getToken()) {
      setLoading(false);
      return;
    }
    refresh()
      .catch(() => setToken(''))
      .finally(() => setLoading(false));
  }, [refresh]);

  function logout() {
    setToken('');
    setReseller(null);
    setTab('credits');
  }

  if (loading) {
    return <div className="flex min-h-screen items-center justify-center text-slate-400">Carregando…</div>;
  }

  if (!reseller) {
    return (
      <Auth
        onAuthenticated={(token) => {
          setToken(token);
          void refresh();
        }}
      />
    );
  }

  const tabs: { id: Tab; label: string }[] = [
    { id: 'credits', label: 'Usuários' },
    { id: 'codes', label: 'Códigos' },
    ...(reseller.is_admin ? [{ id: 'admin' as Tab, label: 'Administração' }] : []),
  ];

  return (
    <div className="min-h-screen">
      <header className="border-b border-slate-800 bg-slate-900">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-3 px-4 py-3">
          <span className="text-lg font-bold">MTPLAYER</span>
          <span className="text-sm text-slate-400">{reseller.name}</span>
          <span className="ml-auto rounded-full bg-emerald-500/10 px-3 py-1 text-sm text-emerald-300">
            {reseller.credits} usuário(s) · {formatBRL(priceCents)} cada
          </span>
          <button
            type="button"
            onClick={logout}
            className="rounded-lg bg-slate-800 px-3 py-1.5 text-sm transition hover:bg-slate-700"
          >
            Sair
          </button>
        </div>
        <nav className="mx-auto flex max-w-5xl gap-1 px-4 pb-2">
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                tab === item.id ? 'bg-emerald-500 text-slate-950' : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-6">
        {tab === 'credits' && <Credits credits={reseller.credits} priceCents={priceCents} onChanged={refresh} />}
        {tab === 'codes' && <Codes credits={reseller.credits} onChanged={refresh} />}
        {tab === 'admin' && reseller.is_admin && <Admin onChanged={refresh} />}
      </main>
    </div>
  );
}
