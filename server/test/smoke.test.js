// Teste de ponta a ponta do servidor com banco em memória e um painel
// Xtream falso. NODE_ENV=test precisa estar definido antes de carregar a
// configuração, por isso os módulos do servidor são importados dinamicamente.
import assert from 'node:assert/strict';
import http from 'node:http';
import { after, test } from 'node:test';
import { newDb } from 'pg-mem';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'segredo-de-teste-com-tamanho-suficiente';
process.env.APP_ENCRYPTION_KEY = 'a'.repeat(64);
process.env.ADMIN_EMAIL = 'admin@teste.local';
process.env.ADMIN_PASSWORD = 'admin12345';
process.env.MANUAL_PIX_KEY = 'chave-pix-de-teste';
process.env.MANUAL_PIX_NAME = 'Teste';

// Painel Xtream falso
const xtream = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  const send = (data, status = 200) => {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(data));
  };
  if (url.pathname !== '/player_api.php') return send({ message: 'Not Found' }, 404);

  const user = url.searchParams.get('username');
  const pass = url.searchParams.get('password');
  const action = url.searchParams.get('action') || '';
  if (user !== 'srvuser' || pass !== 'srvpass') return send({ user_info: { auth: 0, status: 'Disabled' } });

  switch (action) {
    case '':
      return send({
        user_info: { auth: 1, status: 'Active', exp_date: '1893456000', max_connections: '1' },
        server_info: { url: '127.0.0.1' },
      });
    case 'get_live_categories':
      return send([{ category_id: '1', category_name: 'Esportes' }]);
    case 'get_live_streams':
      return send([
        { stream_id: 10, name: 'Canal 1', stream_icon: '', category_id: '1', epg_channel_id: 'c1', tv_archive: 0 },
      ]);
    case 'get_series_info':
      return send({
        info: { name: 'Série X', cover: '', plot: 'Resumo' },
        seasons: [{ id: 1, season_number: 1, name: 'Temporada 1' }],
        episodes: { 1: [{ id: 5, title: 'Ep 1', episode_num: 1, container_extension: 'mp4', info: {} }] },
      });
    default:
      return send([]);
  }
});
await new Promise((resolve) => xtream.listen(0, '127.0.0.1', resolve));
const xtreamPort = xtream.address().port;
process.env.ALLOWED_HOST_PORTS = `80,443,${xtreamPort}`;

const { config } = await import('../src/config.js');
const { createApp, ensureAdmin } = await import('../src/index.js');
const { migrate, setPoolForTests } = await import('../src/db.js');
const { normalizeHost } = await import('../src/xtream.js');
const { safeGet } = await import('../src/http.js');

const db = newDb();
const { Pool } = db.adapters.createPg();
setPoolForTests(new Pool());
await migrate();
await ensureAdmin();

const server = createApp().listen(0, '127.0.0.1');
await new Promise((resolve) => server.once('listening', resolve));
const base = `http://127.0.0.1:${server.address().port}`;

after(() => {
  server.close();
  xtream.close();
});

const state = {};
const host = `http://127.0.0.1:${xtreamPort}`;

async function api(method, path, { token, body } = {}) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data, headers: res.headers };
}

const credits = async () => (await api('GET', '/api/panel/auth/me', { token: state.token })).data.reseller.credits;

test('health', async () => {
  const r = await api('GET', '/api/health');
  assert.equal(r.status, 200);
  assert.equal(r.data.ok, true);
});

test('cadastro e login do revenda', async () => {
  const signup = await api('POST', '/api/panel/auth/signup', {
    body: { name: 'Revenda Teste', email: 'revenda@teste.local', password: 'senha12345' },
  });
  assert.equal(signup.status, 201);
  state.token = signup.data.token;

  const dup = await api('POST', '/api/panel/auth/signup', {
    body: { name: 'Outro', email: 'revenda@teste.local', password: 'senha12345' },
  });
  assert.equal(dup.status, 409);

  const weak = await api('POST', '/api/panel/auth/signup', {
    body: { name: 'Outro', email: 'x@teste.local', password: '123' },
  });
  assert.equal(weak.status, 400);

  const wrong = await api('POST', '/api/panel/auth/login', {
    body: { email: 'revenda@teste.local', password: 'errada' },
  });
  assert.equal(wrong.status, 401);

  const login = await api('POST', '/api/panel/auth/login', {
    body: { email: 'revenda@teste.local', password: 'senha12345' },
  });
  assert.equal(login.status, 200);
});

test('sem usuários não cadastra código', async () => {
  const r = await api('POST', '/api/panel/codes', {
    token: state.token,
    body: { host, server_username: 'srvuser', server_password: 'srvpass', customer_password: '1234' },
  });
  assert.equal(r.status, 402);
});

test('compra pendente e liberação pelo admin', async () => {
  const buy = await api('POST', '/api/panel/purchases', { token: state.token, body: { quantity: 2 } });
  assert.equal(buy.status, 201);
  assert.equal(buy.data.purchase.status, 'pending');
  assert.equal(buy.data.purchase.amount_cents, 1000);
  assert.equal(buy.data.purchase.manual_pix_key, 'chave-pix-de-teste');
  state.purchaseId = buy.data.purchase.id;

  const adminLogin = await api('POST', '/api/panel/auth/login', {
    body: { email: 'admin@teste.local', password: 'admin12345' },
  });
  assert.equal(adminLogin.status, 200);
  state.adminToken = adminLogin.data.token;

  const notAdmin = await api('GET', '/api/admin/overview', { token: state.token });
  assert.equal(notAdmin.status, 403);

  const approve = await api('POST', `/api/admin/purchases/${state.purchaseId}/approve`, { token: state.adminToken });
  assert.equal(approve.status, 200);
  assert.equal(approve.data.status, 'credited');

  const again = await api('POST', `/api/admin/purchases/${state.purchaseId}/approve`, { token: state.adminToken });
  assert.equal(again.data.status, 'already_credited');

  assert.equal(await credits(), 2);
});

test('teste de conexão e cadastro do código', async () => {
  const good = await api('POST', '/api/panel/codes/test-connection', {
    token: state.token,
    body: { host: `127.0.0.1:${xtreamPort}`, server_username: 'srvuser', server_password: 'srvpass' },
  });
  assert.equal(good.status, 200);
  assert.equal(good.data.live_categories, 1);
  assert.equal(good.data.status, 'Active');

  const bad = await api('POST', '/api/panel/codes/test-connection', {
    token: state.token,
    body: { host, server_username: 'srvuser', server_password: 'errada' },
  });
  assert.equal(bad.status, 400);
  assert.match(bad.data.error, /inválidos/);

  const create = await api('POST', '/api/panel/codes', {
    token: state.token,
    body: {
      host: `${host}/`,
      server_username: 'srvuser',
      server_password: 'srvpass',
      customer_password: '1234',
      label: 'Cliente 1',
    },
  });
  assert.equal(create.status, 201);
  assert.match(create.data.code.code, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  assert.equal(create.data.code.host, host);
  assert.equal(create.data.code.server_password, undefined);
  state.code = create.data.code;

  assert.equal(await credits(), 1);
});

test('login no app', async () => {
  const wrong = await api('POST', '/api/app/login', {
    body: { code: state.code.code, password: 'errada', device_id: 'tv-1' },
  });
  assert.equal(wrong.status, 401);

  const unknown = await api('POST', '/api/app/login', {
    body: { code: 'ABCD-2345', password: '1234', device_id: 'tv-1' },
  });
  assert.equal(unknown.status, 401);

  const ok = await api('POST', '/api/app/login', {
    body: {
      code: state.code.code.toLowerCase().replace('-', ' '),
      password: '1234',
      device_id: 'tv-1',
      device_name: 'LG da sala',
      platform: 'webos',
    },
  });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.server.host, host);
  assert.equal(ok.data.server.username, 'srvuser');
  assert.equal(ok.data.server.password, 'srvpass');
  assert.equal(ok.headers.get('access-control-allow-origin'), '*');
  state.appToken = ok.data.token;
});

test('catálogo pelo app', async () => {
  const catalog = await api('GET', '/api/app/catalog?type=live', { token: state.appToken });
  assert.deepEqual(catalog.data.items, [{ id: '1', name: 'Esportes' }]);

  const streams = await api('GET', '/api/app/streams?type=live&category_id=1', { token: state.appToken });
  assert.equal(streams.data.items.length, 1);
  assert.equal(streams.data.items[0].name, 'Canal 1');

  const series = await api('GET', '/api/app/series/7', { token: state.appToken });
  assert.equal(series.data.info.name, 'Série X');
  assert.equal(series.data.episodes['1'][0].id, '5');

  const noToken = await api('GET', '/api/app/catalog?type=live');
  assert.equal(noToken.status, 401);

  const badType = await api('GET', '/api/app/catalog?type=xxx', { token: state.appToken });
  assert.equal(badType.status, 400);
});

test('limite de aparelhos', async () => {
  const other = await api('POST', '/api/app/login', {
    body: { code: state.code.code, password: '1234', device_id: 'tv-2' },
  });
  assert.equal(other.status, 403);

  const reset = await api('PATCH', `/api/panel/codes/${state.code.id}`, {
    token: state.token,
    body: { action: 'reset_device' },
  });
  assert.equal(reset.status, 200);

  const again = await api('POST', '/api/app/login', {
    body: { code: state.code.code, password: '1234', device_id: 'tv-2' },
  });
  assert.equal(again.status, 200);

  const old = await api('GET', '/api/app/me', { token: state.appToken });
  assert.equal(old.status, 401);
  state.appToken = again.data.token;
});

test('bloqueio do código', async () => {
  const block = await api('PATCH', `/api/panel/codes/${state.code.id}`, {
    token: state.token,
    body: { action: 'block' },
  });
  assert.equal(block.data.code.status, 'blocked');

  const session = await api('GET', '/api/app/catalog?type=live', { token: state.appToken });
  assert.equal(session.status, 401);

  const login = await api('POST', '/api/app/login', {
    body: { code: state.code.code, password: '1234', device_id: 'tv-2' },
  });
  assert.equal(login.status, 403);

  await api('PATCH', `/api/panel/codes/${state.code.id}`, { token: state.token, body: { action: 'unblock' } });
  // O bloqueio encerrou a sessão: o aparelho precisa entrar de novo.
  const relogin = await api('POST', '/api/app/login', {
    body: { code: state.code.code, password: '1234', device_id: 'tv-2' },
  });
  assert.equal(relogin.status, 200);
  state.appToken = relogin.data.token;

  const ok = await api('GET', '/api/app/catalog?type=live', { token: state.appToken });
  assert.equal(ok.status, 200);
});

test('remoção devolve o usuário não usado', async () => {
  const before = await credits();
  const create = await api('POST', '/api/panel/codes', {
    token: state.token,
    body: { host, server_username: 'srvuser', server_password: 'srvpass', customer_password: '1234' },
  });
  assert.equal(create.status, 201);
  assert.equal(await credits(), before - 1);

  const del = await api('DELETE', `/api/panel/codes/${create.data.code.id}`, { token: state.token });
  assert.equal(del.data.refunded, true);
  assert.equal(await credits(), before);

  const used = await api('DELETE', `/api/panel/codes/${state.code.id}`, { token: state.token });
  assert.equal(used.data.refunded, false);
  assert.equal(await credits(), before);
});

test('host inválido ou interno é recusado', async () => {
  const previous = config.allowPrivateHosts;
  config.allowPrivateHosts = false;
  try {
    const blocked = [
      `http://127.0.0.1:${xtreamPort}`,
      `http://[::1]:${xtreamPort}`,
      `http://10.0.0.1:${xtreamPort}`,
      'http://169.254.169.254',
      'http://192.168.0.10',
      'ftp://exemplo.com',
      'http://exemplo.com:22',
      'http://user:senha@exemplo.com',
    ];
    for (const blockedHost of blocked) {
      const r = await api('POST', '/api/panel/codes', {
        token: state.token,
        body: { host: blockedHost, server_username: 'u', server_password: 'p', customer_password: '1234' },
      });
      assert.equal(r.status, 400, blockedHost);
    }

    // Endereço interno é recusado pelo endereço, não pela porta.
    assert.throws(() => normalizeHost(`http://127.0.0.1:${xtreamPort}`), /não é permitido/);

    assert.equal(normalizeHost('exemplo.com'), 'http://exemplo.com');
    assert.equal(normalizeHost('https://exemplo.com/'), 'https://exemplo.com');

    // Nome que resolve para a rede interna é barrado na conexão.
    await assert.rejects(safeGet(`http://localhost:${xtreamPort}/player_api.php`), /não permitido/);
  } finally {
    config.allowPrivateHosts = previous;
  }
});

test('força bruta no login do app é limitada', async () => {
  let limited = false;
  for (let i = 0; i < 20; i++) {
    const r = await api('POST', '/api/app/login', {
      body: { code: 'ZZZZ-9999', password: `errada-${i}`, device_id: 'tv-9' },
    });
    if (r.status === 429) {
      limited = true;
      break;
    }
  }
  assert.equal(limited, true);
});

test('webhook sem Mercado Pago e rota inexistente', async () => {
  const hook = await api('POST', '/api/webhooks/mercadopago', { body: { data: { id: '123' } } });
  assert.equal(hook.status, 200);

  const missing = await api('GET', '/api/nao-existe');
  assert.equal(missing.status, 404);
});
