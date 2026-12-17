import { useCallback, useEffect, useState } from 'react';

import { checkSession, clearSession, getServer, getToken, liveUrl, logout, type Profile } from './api';
import Layer from './components/Layer';
import { useRemote } from './remote';
import Browse from './screens/Browse';
import Detail from './screens/Detail';
import Home from './screens/Home';
import Login from './screens/Login';
import Player from './screens/Player';
import type { ContentType, Route, StreamItem } from './types';

const HOME: Route[] = [{ name: 'home' }];

export default function App() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [checking, setChecking] = useState(true);
  const [stack, setStack] = useState<Route[]>(HOME);

  // Ao abrir, confere se a sessão guardada no aparelho ainda vale.
  useEffect(() => {
    let active = true;
    if (!getToken()) {
      setChecking(false);
      return;
    }
    checkSession()
      .then((current) => {
        if (active) setProfile(current);
      })
      .catch(() => {
        if (active) clearSession();
      })
      .finally(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const onUnauthorized = () => {
      setProfile(null);
      setStack(HOME);
    };
    window.addEventListener('stv:unauthorized', onUnauthorized);
    return () => window.removeEventListener('stv:unauthorized', onUnauthorized);
  }, []);

  const goBack = useCallback(() => {
    setStack((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev));
  }, []);

  useRemote(goBack);

  const navigate = useCallback((route: Route) => {
    setStack((prev) => [...prev, route]);
  }, []);

  const openItem = useCallback(
    (type: ContentType, item: StreamItem) => {
      const server = getServer();
      if (!server) return; // A tela de sessão encerrada aparece logo abaixo.
      if (type === 'live') {
        navigate({ name: 'player', title: item.name, url: liveUrl(server, item), isLive: true });
      } else {
        navigate({ name: 'detail', type, item });
      }
    },
    [navigate],
  );

  const handleLogout = useCallback(async () => {
    try {
      await logout();
    } finally {
      setProfile(null);
      setStack(HOME);
    }
  }, []);

  if (checking) {
    return (
      <div className="screen center">
        <p className="muted">Carregando…</p>
      </div>
    );
  }

  if (!profile) {
    return (
      <Login
        onSuccess={(current) => {
          setProfile(current);
          setStack(HOME);
        }}
      />
    );
  }

  const server = getServer();
  if (!server) {
    return (
      <div className="screen center">
        <div className="card">
          <h1>Sessão encerrada</h1>
          <p className="muted">Entre de novo para continuar.</p>
          <button
            className="btn primary"
            data-autofocus=""
            onClick={() => {
              clearSession();
              setProfile(null);
            }}
          >
            Entrar de novo
          </button>
        </div>
      </div>
    );
  }

  const screen = (route: Route) => {
    switch (route.name) {
      case 'browse':
        return <Browse type={route.type} onBack={goBack} onOpen={(item) => openItem(route.type, item)} />;
      case 'detail':
        return (
          <Detail
            type={route.type}
            item={route.item}
            server={server}
            onBack={goBack}
            onPlay={(title, url, isLive) => navigate({ name: 'player', title, url, isLive })}
          />
        );
      case 'player':
        return <Player title={route.title} url={route.url} isLive={route.isLive} />;
      default:
        return (
          <Home
            profile={profile}
            onOpen={(type) => navigate({ name: 'browse', type })}
            onLogout={handleLogout}
          />
        );
    }
  };

  // Cada tela fica na sua camada; só a de cima aparece.
  return (
    <>
      {stack.map((route, index) => (
        <Layer key={index} active={index === stack.length - 1}>
          {screen(route)}
        </Layer>
      ))}
    </>
  );
}
