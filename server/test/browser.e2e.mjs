// Teste de fumaça do app no navegador: compila o app, sobe o servidor real (banco em
// memória) com um painel Xtream falso, abre o app no Chrome sem janela e navega como
// um controle remoto. Precisa do Chrome ou do Edge instalado.
//
//   npm run test:browser -w server
//
// Variáveis opcionais:
//   E2E_VIDEO    caminho de um MP4 para servir como filme e episódio
//   E2E_SHOTS    pasta das capturas de tela (padrão: pasta temporária do sistema)
//   E2E_VIEWPORT tamanho da tela, por exemplo 1920x1080 (padrão: 1280x720)
//   CHROME_PATH  executável do Chrome ou Edge
//   E2E_PACKAGED index.html de um pacote gerado (por exemplo packages/webos/index.html)
//   E2E_API_URL  endereço da API usado no pacote; com os dois, o teste confere que
//                o pacote chama esse endereço
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { newDb } from 'pg-mem';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'segredo-de-teste-com-tamanho-suficiente';
process.env.APP_ENCRYPTION_KEY = 'a'.repeat(64);
process.env.ADMIN_EMAIL = 'admin@teste.local';
process.env.ADMIN_PASSWORD = 'admin12345';
process.env.MANUAL_PIX_KEY = 'chave-pix-de-teste';
process.env.MANUAL_PIX_NAME = 'Teste';

const here = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(here, '../..');
const shotsDir = process.env.E2E_SHOTS || path.join(os.tmpdir(), 'stv-e2e-shots');
const videoFile = process.env.E2E_VIDEO || '';
fs.mkdirSync(shotsDir, { recursive: true });

// Compila o app sem endereço fixo de API: o servidor publica em /app/ e o app usa /api.
const viteBin = [
  path.join(rootDir, 'app/node_modules/vite/bin/vite.js'),
  path.join(rootDir, 'node_modules/vite/bin/vite.js'),
].find((file) => fs.existsSync(file));
if (!viteBin) throw new Error('Vite não encontrado. Rode "npm install" na raiz do projeto.');
const appBuild = spawnSync(process.execPath, [viteBin, 'build'], {
  cwd: path.join(rootDir, 'app'),
  // NODE_ENV=production: sem isso o React de desenvolvimento entra no pacote (este teste roda com NODE_ENV=test).
  env: { ...process.env, NODE_ENV: 'production', VITE_API_URL: '' },
  stdio: 'inherit',
});
if (appBuild.status !== 0) throw new Error('Não foi possível compilar o app.');

// ------------------------------------------------------------------
// Painel Xtream falso
// ------------------------------------------------------------------
const liveStreams = Array.from({ length: 75 }, (_, i) => ({
  stream_id: 10 + i,
  name: `Canal ${i + 1}`,
  stream_icon: '',
  category_id: '1',
  epg_channel_id: `c${i + 1}`,
  tv_archive: 0,
}));
const vodStreams = [
  { stream_id: 100, name: 'Filme 1', stream_icon: '', category_id: '10', container_extension: 'mp4', year: '2024' },
  { stream_id: 101, name: 'Filme 2', stream_icon: '', category_id: '10', container_extension: 'mp4', year: '2023' },
];
const episode = (id, num, title) => ({
  id,
  title,
  episode_num: num,
  container_extension: 'mp4',
  info: { plot: 'Resumo do episódio' },
});
const seriesInfo = {
  info: { name: 'Série X', cover: '', plot: 'Resumo da série', year: '2020', genre: 'Drama' },
  seasons: [
    { id: 1, season_number: 1, name: 'Temporada 1' },
    { id: 2, season_number: 2, name: 'Temporada 2' },
  ],
  episodes: { 1: [episode(301, 1, 'Ep 1'), episode(302, 2, 'Ep 2')], 2: [episode(303, 1, 'Ep 3')] },
};
const vodInfo = {
  info: { name: 'Filme 1', movie_image: '', plot: 'Resumo do filme', year: '2024', genre: 'Ação', duration: '1h 30m' },
  movie_data: { stream_id: 100, name: 'Filme 1', container_extension: 'mp4' },
};

const requested = [];
const xtream = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  requested.push(url.pathname);
  const send = (data, status = 200) => {
    res.writeHead(status, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
    res.end(JSON.stringify(data));
  };

  if (url.pathname === '/player_api.php') {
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
        return send([
          { category_id: '1', category_name: 'Esportes' },
          { category_id: '2', category_name: 'Notícias' },
        ]);
      case 'get_live_streams':
        return send(liveStreams);
      case 'get_vod_categories':
        return send([{ category_id: '10', category_name: 'Ação' }]);
      case 'get_vod_streams':
        return send(vodStreams);
      case 'get_vod_info':
        return send(vodInfo);
      case 'get_series_categories':
        return send([{ category_id: '20', category_name: 'Drama' }]);
      case 'get_series':
        return send([{ series_id: 200, name: 'Série X', cover: '', category_id: '20' }]);
      case 'get_series_info':
        return send(seriesInfo);
      default:
        return send([]);
    }
  }

  if (/^\/(movie|series)\/srvuser\/srvpass\/\d+\.mp4$/.test(url.pathname) && fs.existsSync(videoFile)) {
    const size = fs.statSync(videoFile).size;
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    if (range) {
      const start = range[1] ? Number(range[1]) : 0;
      const end = range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
      res.writeHead(206, {
        'Content-Type': 'video/mp4',
        'Content-Range': `bytes ${start}-${end}/${size}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': end - start + 1,
      });
      return fs.createReadStream(videoFile, { start, end }).pipe(res);
    }
    res.writeHead(200, { 'Content-Type': 'video/mp4', 'Content-Length': size, 'Accept-Ranges': 'bytes' });
    return fs.createReadStream(videoFile).pipe(res);
  }

  if (/^\/live\/srvuser\/srvpass\/\d+\.m3u8$/.test(url.pathname)) {
    // Lista de reprodução sem segmentos de verdade: serve para ver o tratamento de erro.
    res.writeHead(200, { 'Content-Type': 'application/vnd.apple.mpegurl', 'Access-Control-Allow-Origin': '*' });
    return res.end('#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:4\n#EXTINF:4.0,\nsegmento.ts\n#EXT-X-ENDLIST\n');
  }

  res.writeHead(404, { 'Access-Control-Allow-Origin': '*' });
  res.end();
});
await new Promise((resolve) => xtream.listen(0, '127.0.0.1', resolve));
const xtreamPort = xtream.address().port;
const host = `http://127.0.0.1:${xtreamPort}`;
process.env.ALLOWED_HOST_PORTS = `80,443,${xtreamPort}`;

// ------------------------------------------------------------------
// Servidor real com banco em memória
// ------------------------------------------------------------------
const { createApp, ensureAdmin } = await import('../src/index.js');
const { migrate, setPoolForTests } = await import('../src/db.js');

const db = newDb();
const { Pool } = db.adapters.createPg();
setPoolForTests(new Pool());
await migrate();
await ensureAdmin();

const server = createApp().listen(0, '127.0.0.1');
await new Promise((resolve) => server.once('listening', resolve));
const base = `http://127.0.0.1:${server.address().port}`;

async function api(method, urlPath, { token, body } = {}) {
  const res = await fetch(`${base}${urlPath}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, data: await res.json().catch(() => null) };
}

const signup = await api('POST', '/api/panel/auth/signup', {
  body: { name: 'Revenda', email: 'revenda@teste.local', password: 'senha12345' },
});
const resellerToken = signup.data.token;
const purchase = await api('POST', '/api/panel/purchases', { token: resellerToken, body: { quantity: 3 } });
const admin = await api('POST', '/api/panel/auth/login', { body: { email: 'admin@teste.local', password: 'admin12345' } });
await api('POST', `/api/admin/purchases/${purchase.data.purchase.id}/approve`, { token: admin.data.token });
const created = await api('POST', '/api/panel/codes', {
  token: resellerToken,
  body: {
    host,
    server_username: 'srvuser',
    server_password: 'srvpass',
    customer_password: '1234',
    label: 'TV da sala',
  },
});
if (created.status !== 201) throw new Error('Não foi possível cadastrar o código: ' + JSON.stringify(created.data));
const code = created.data.code.code;
console.log(`Código de teste: ${code}`);

// ------------------------------------------------------------------
// Chrome sem janela
// ------------------------------------------------------------------
const chromePath = [
  process.env.CHROME_PATH,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].find((candidate) => candidate && fs.existsSync(candidate));
if (!chromePath) throw new Error('Chrome ou Edge não encontrado.');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Espera por uma condição do lado do Node (por exemplo, um pedido que chegou ao servidor falso).
async function waitUntil(predicate, label, timeout = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (predicate()) return;
    await sleep(100);
  }
  throw new Error(`Tempo esgotado esperando: ${label}`);
}

let profileDir = null;
let chrome = null;
let cdp = null;
const pageErrors = [];
const pageLogs = [];
let failed = false;

// Encerra só os processos do Chrome que usam o perfil deste teste.
function killTestChrome(dir) {
  if (!dir) return;
  if (process.platform === 'win32') {
    const command = `Get-CimInstance Win32_Process -Filter "Name = 'chrome.exe'" | Where-Object { $_.CommandLine -like '*${dir}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`;
    spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], { stdio: 'ignore' });
  } else {
    spawnSync('pkill', ['-f', dir], { stdio: 'ignore' });
  }
}

async function connect(wsUrl) {
  const ws = new WebSocket(wsUrl);
  const pending = new Map();
  const listeners = [];
  let nextId = 0;
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', () => reject(new Error('Falha ao conectar no Chrome.')), { once: true });
  });
  ws.addEventListener('message', (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id) {
      const entry = pending.get(msg.id);
      if (!entry) return;
      pending.delete(msg.id);
      if (msg.error) entry.reject(new Error(`${entry.method}: ${msg.error.message}`));
      else entry.resolve(msg.result);
    } else {
      for (const fn of listeners) fn(msg);
    }
  });
  return {
    send(method, params = {}) {
      const id = ++nextId;
      ws.send(JSON.stringify({ id, method, params }));
      return new Promise((resolve, reject) => pending.set(id, { resolve, reject, method }));
    },
    on(fn) {
      listeners.push(fn);
    },
    close() {
      ws.close();
    },
  };
}

try {
  profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stv-chrome-'));
  chrome = spawn(
    chromePath,
    [
      '--headless=new',
      '--remote-debugging-port=0',
      `--user-data-dir=${profileDir}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-gpu',
      '--hide-scrollbars',
      '--mute-audio',
      '--autoplay-policy=no-user-gesture-required',
      '--window-size=1280,720',
      'about:blank',
    ],
    { stdio: 'ignore' },
  );
  chrome.on('error', () => {
    // o erro aparece na espera pela porta, logo abaixo
  });

  // O atalho do Chrome sai na hora e o navegador de verdade continua em segundo plano:
  // a porta de depuração aparece num arquivo dentro do perfil.
  const portFile = path.join(profileDir, 'DevToolsActivePort');
  const deadline = Date.now() + 30000;
  let debugPort = null;
  while (!debugPort && Date.now() < deadline) {
    if (fs.existsSync(portFile)) {
      const lines = fs
        .readFileSync(portFile, 'utf8')
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);
      if (lines.length >= 2) debugPort = lines[0];
    }
    if (!debugPort) await sleep(200);
  }
  if (!debugPort) throw new Error('O Chrome não abriu a porta de depuração.');

  let pageTarget = null;
  for (let attempt = 0; !pageTarget && attempt < 25; attempt++) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
      pageTarget = targets.find((target) => target.type === 'page') || null;
    } catch {
      // ainda subindo
    }
    if (!pageTarget) await sleep(200);
  }
  if (!pageTarget) throw new Error('Nenhuma página aberta no Chrome.');

  cdp = await connect(pageTarget.webSocketDebuggerUrl);
  cdp.on((msg) => {
    if (msg.method === 'Runtime.exceptionThrown') {
      const details = msg.params.exceptionDetails;
      pageErrors.push(details.exception?.description || details.text);
    }
    if (msg.method === 'Runtime.consoleAPICalled') {
      const text = msg.params.args.map((arg) => arg.value ?? arg.description ?? '').join(' ');
      pageLogs.push(`[${msg.params.type}] ${text}`);
      if (msg.params.type === 'error') pageErrors.push(text);
    }
  });
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  const [viewportWidth, viewportHeight] = (process.env.E2E_VIEWPORT || '1280x720').split('x').map(Number);
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: viewportWidth,
    height: viewportHeight,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true });

  // ------------------------------------------------------------------
  // Comandos na página
  // ------------------------------------------------------------------
  async function evalJs(expression) {
    const result = await cdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) {
      const details = result.exceptionDetails;
      throw new Error('Erro na página: ' + (details.exception?.description || details.text));
    }
    return result.result.value;
  }

  async function waitFor(expression, label, timeout = 15000) {
    const start = Date.now();
    let lastError = null;
    while (Date.now() - start < timeout) {
      try {
        if (await evalJs(`!!(${expression})`)) return;
        lastError = null;
      } catch (err) {
        lastError = err;
      }
      await sleep(150);
    }
    let pageText = '';
    try {
      pageText = await evalJs('document.body.innerText');
    } catch {
      // sem página para mostrar
    }
    throw new Error(
      `Tempo esgotado esperando: ${label}${lastError ? ` (${lastError.message})` : ''}\nTexto da página:\n${pageText}`,
    );
  }

  // A camada de cima é a última da pilha.
  const TOP = '.layer:last-of-type';
  const top = (selector) => `document.querySelector('${TOP} ${selector}')`;
  const topAll = (selector) => `document.querySelectorAll('${TOP} ${selector}')`;
  const pageText = () => evalJs('document.body.innerText');
  const activeText = () => evalJs('document.activeElement ? document.activeElement.textContent.trim() : ""');

  const navigate = (url) => cdp.send('Page.navigate', { url });

  async function shot(name) {
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
    const file = path.join(shotsDir, `${name}.png`);
    fs.writeFileSync(file, Buffer.from(data, 'base64'));
    console.log(`   captura: ${file}`);
  }

  const KEYS = {
    ArrowLeft: { code: 'ArrowLeft', vk: 37 },
    ArrowUp: { code: 'ArrowUp', vk: 38 },
    ArrowRight: { code: 'ArrowRight', vk: 39 },
    ArrowDown: { code: 'ArrowDown', vk: 40 },
    Enter: { code: 'Enter', vk: 13, text: '\r' },
    Tab: { code: 'Tab', vk: 9 },
    Escape: { code: 'Escape', vk: 27 },
  };

  async function press(name, delay = 40) {
    const key = KEYS[name];
    const base = { key: name, code: key.code, windowsVirtualKeyCode: key.vk, nativeVirtualKeyCode: key.vk };
    await cdp.send('Input.dispatchKeyEvent', {
      type: key.text ? 'keyDown' : 'rawKeyDown',
      ...base,
      ...(key.text ? { text: key.text } : {}),
    });
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
    await sleep(delay);
  }

  const type = (text) => cdp.send('Input.insertText', { text });

  async function step(name, fn) {
    console.log(`▶ ${name}`);
    await fn();
  }

  // ------------------------------------------------------------------
  // Fluxo
  // ------------------------------------------------------------------
  await step('tela de login', async () => {
    await navigate(`${base}/app/`);
    await waitFor("document.querySelector('.card input')", 'tela de login');
    assert.equal(await evalJs('document.activeElement && document.activeElement.placeholder'), 'XXXX-XXXX');
    const nativeHls = await evalJs("document.createElement('video').canPlayType('application/vnd.apple.mpegurl')");
    console.log(`   HLS nativo informado pelo navegador: "${nativeHls}"`);
    await shot('01-login');
  });

  await step('senha errada', async () => {
    await type(code);
    await press('Tab');
    await type('errada');
    await press('Tab');
    assert.equal(await evalJs('document.activeElement && document.activeElement.type'), 'submit');
    await press('Enter');
    await waitFor("document.querySelector('.card .error')", 'mensagem de erro');
    assert.match(await pageText(), /Código ou senha incorretos/);
    await shot('02-login-erro');
  });

  await step('login e tela inicial', async () => {
    await cdp.send('Page.reload');
    await waitFor("document.querySelector('.card input')", 'tela de login');
    await type(code);
    await press('Tab');
    await type('1234');
    await press('Tab');
    await press('Enter');
    await waitFor("document.querySelectorAll('.tile').length === 3", 'tela inicial');
    assert.match(await activeText(), /Ao vivo/);
    assert.match(await pageText(), /TV da sala/);
    await shot('03-home');
  });

  await step('setas na tela inicial', async () => {
    await press('ArrowRight');
    assert.match(await activeText(), /Filmes/);
    await press('ArrowRight');
    assert.match(await activeText(), /Séries/);
    await press('ArrowLeft');
    assert.match(await activeText(), /Filmes/);
    await press('ArrowLeft');
    assert.match(await activeText(), /Ao vivo/);
  });

  await step('canais ao vivo', async () => {
    await press('Enter');
    await waitFor(`${topAll('.row-item')}.length === 60`, 'lista de canais');
    assert.match(await activeText(), /Esportes/);
    assert.ok(await evalJs(`!!${top('.more')}`), 'botão "Mostrar mais"');
    await shot('04-ao-vivo');

    // Da primeira categoria: 1ª seta vai para o Canal 1; a 61ª chega em "Mostrar mais".
    for (let i = 0; i < 61; i++) await press('ArrowDown', 10);
    assert.match(await activeText(), /Mostrar mais/);
    await press('Enter');
    await waitFor(`${topAll('.row-item')}.length === 75`, 'mais canais');
    assert.match(await activeText(), /Canal 61/);
    for (let i = 0; i < 14; i++) await press('ArrowDown', 10);
    assert.match(await activeText(), /Canal 75/);

    await press('Enter');
    await waitFor(`${top('.player video')}`, 'player');
    await waitFor(`${top('.overlay h2')}.textContent === 'Canal 75'`, 'título no player');
    await waitFor(`${top('.player video')}.currentSrc.indexOf('blob:') === 0`, 'hls.js anexado');
    await waitUntil(() => requested.includes('/live/srvuser/srvpass/84.m3u8'), 'o app pedir o canal 75 ao servidor');
    await shot('05-player-ao-vivo');
    // O fluxo falso não tem segmentos: o app tem de avisar, e não ficar tentando para sempre.
    await waitFor(`${top('.player-error')}`, 'mensagem de erro do player', 30000);
    assert.match(await activeText(), /Tentar de novo/);
    await shot('06-player-erro');

    await press('Escape');
    await waitFor(`${topAll('.row-item')}.length === 75 && !${top('.player')}`, 'volta para a lista');
    assert.match(await activeText(), /Canal 75/);
    assert.ok((await evalJs(`${top('.screen-scroll')}.scrollTop`)) > 0, 'a rolagem foi mantida');
    await shot('07-ao-vivo-voltou');

    await press('Escape');
    await waitFor(`${topAll('.tile')}.length === 3`, 'volta para a tela inicial');
    assert.match(await activeText(), /Ao vivo/);
  });

  await step('filme', async () => {
    await press('ArrowRight');
    await press('Enter');
    await waitFor(`${topAll('.card-item')}.length === 2`, 'lista de filmes');
    assert.match(await activeText(), /Ação/);
    await shot('08-filmes');

    await press('ArrowDown');
    assert.match(await activeText(), /Filme 1/);
    await press('Enter');
    await waitFor(`${top('[data-autofocus].primary')}`, 'detalhes do filme');
    assert.match(await activeText(), /Assistir/);
    assert.match(await pageText(), /Resumo do filme/);
    await shot('09-detalhe-filme');

    await press('Enter');
    await waitFor(`${top('.player video')}`, 'player do filme');
    assert.equal(await evalJs(`${top('.player video')}.currentSrc`), `${host}/movie/srvuser/srvpass/100.mp4`);
    if (videoFile) {
      await waitFor(`${top('.player video')}.readyState >= 2 && ${top('.player video')}.videoWidth > 0`, 'vídeo carregado');
      await sleep(1500);
      const info = await evalJs(
        `(() => { const v = ${top('.player video')}; return { currentTime: v.currentTime, duration: v.duration, width: v.videoWidth, height: v.videoHeight, paused: v.paused }; })()`,
      );
      console.log(`   vídeo: ${JSON.stringify(info)}`);
      assert.ok(info.currentTime > 0, 'o vídeo não está avançando');
      assert.equal(info.paused, false);
    }
    await shot('10-player-filme');

    await press('Escape');
    await waitFor(`${top('[data-autofocus].primary')}`, 'volta para os detalhes');
    assert.match(await activeText(), /Assistir/);
    await press('Escape');
    await waitFor(`${topAll('.card-item')}.length === 2`, 'volta para a lista');
    assert.match(await activeText(), /Filme 1/);
    await press('Escape');
    await waitFor(`${topAll('.tile')}.length === 3`, 'volta para a tela inicial');
    assert.match(await activeText(), /Filmes/);
  });

  await step('série', async () => {
    await press('ArrowRight');
    assert.match(await activeText(), /Séries/);
    await press('Enter');
    await waitFor(`${topAll('.card-item')}.length === 1`, 'lista de séries');
    await press('ArrowDown');
    assert.match(await activeText(), /Série X/);
    await press('Enter');
    await waitFor(`${topAll('.episodes .row-item')}.length === 2`, 'episódios da temporada 1');
    assert.match(await activeText(), /Temporada 1/);
    await shot('11-detalhe-serie');

    await press('ArrowDown');
    assert.match(await activeText(), /Ep 1/);
    await press('Enter');
    await waitFor(`${top('.player video')}`, 'player do episódio');
    assert.equal(await evalJs(`${top('.player video')}.currentSrc`), `${host}/series/srvuser/srvpass/301.mp4`);
    if (videoFile) await waitFor(`${top('.player video')}.readyState >= 2`, 'episódio carregado');

    await press('Escape');
    await waitFor(`${topAll('.episodes .row-item')}.length === 2`, 'volta para a série');
    assert.match(await activeText(), /Ep 1/);
    await press('ArrowUp');
    assert.match(await activeText(), /Temporada 1/);
    await press('ArrowRight');
    assert.match(await activeText(), /Temporada 2/);
    // Mover o foco não troca a temporada: é preciso confirmar com OK.
    await press('Enter');
    await waitFor(`${topAll('.episodes .row-item')}.length === 1`, 'episódios da temporada 2');
    await shot('12-serie-temporada-2');
  });

  await step('sessão guardada', async () => {
    await cdp.send('Page.reload');
    await waitFor("document.querySelectorAll('.tile').length === 3", 'tela inicial após recarregar');
    assert.match(await activeText(), /Ao vivo/);
  });

  await step('sair', async () => {
    await press('ArrowUp');
    assert.match(await activeText(), /Sair/);
    await press('Enter');
    await waitFor("document.querySelector('.card input')", 'tela de login');
    assert.equal(await evalJs("localStorage.getItem('stv:app:token')"), null);
    assert.equal(await evalJs("localStorage.getItem('stv:app:server')"), null);
  });

  await step('abrir o arquivo direto (file://)', async () => {
    await navigate(pathToFileURL(path.join(rootDir, 'app/dist/index.html')).href);
    await waitFor("document.querySelector('.card input')", 'login pelo arquivo');
    await shot('13-arquivo');
  });

  // Pacote gerado com o endereço da API: confere que o app abre do arquivo e usa o endereço certo.
  // A API é simulada aqui, para o teste não depender de rede.
  if (process.env.E2E_PACKAGED && process.env.E2E_API_URL) {
    const apiUrl = process.env.E2E_API_URL.replace(/\/+$/, '');
    const paused = [];
    await cdp.send('Fetch.enable', { patterns: [{ urlPattern: `${apiUrl}/*` }] });
    cdp.on((msg) => {
      if (msg.method !== 'Fetch.requestPaused') return;
      const { requestId, request } = msg.params;
      paused.push(request.url);
      const cors = [
        { name: 'Access-Control-Allow-Origin', value: '*' },
        { name: 'Access-Control-Allow-Headers', value: 'content-type' },
        { name: 'Access-Control-Allow-Methods', value: 'GET, POST, OPTIONS' },
      ];
      const response =
        request.method === 'OPTIONS'
          ? { responseCode: 204, responseHeaders: cors, body: '' }
          : {
              responseCode: 401,
              responseHeaders: [...cors, { name: 'Content-Type', value: 'application/json' }],
              body: Buffer.from(JSON.stringify({ error: 'Resposta de teste do pacote.' })).toString('base64'),
            };
      cdp.send('Fetch.fulfillRequest', { requestId, ...response }).catch(() => {});
    });

    await step('pacote com o endereço da API', async () => {
      await evalJs('localStorage.clear()');
      await navigate(pathToFileURL(path.resolve(process.env.E2E_PACKAGED)).href);
      await waitFor("document.querySelector('.card input')", 'login do pacote');
      await type(code);
      await press('Tab');
      await type('1234');
      await press('Tab');
      await press('Enter');
      await waitFor("document.querySelector('.card .error')", 'resposta da API');
      assert.match(await pageText(), /Resposta de teste do pacote/);
      assert.ok(
        paused.includes(`${apiUrl}/api/app/login`),
        `o pacote não chamou ${apiUrl}/api/app/login (pedidos: ${JSON.stringify(paused)})`,
      );
      await shot('14-pacote');
    });
  }

  if (pageErrors.length) {
    console.log('\nErros no console da página:');
    for (const error of pageErrors) console.log(` - ${error}`);
    failed = true;
  } else {
    console.log('\nNenhum erro no console da página.');
  }
  if (!failed) console.log('\n✅ Fluxo do app verificado no navegador.');
} catch (err) {
  failed = true;
  console.error('\n❌ Falha:', err);
  try {
    const videoRequests = requested.filter((urlPath) => !urlPath.startsWith('/player_api'));
    console.error('Pedidos de vídeo ao servidor falso:', JSON.stringify(videoRequests));
    const video = await evalJs(
      "(() => { const v = document.querySelector('video'); return v ? { readyState: v.readyState, networkState: v.networkState, error: v.error && v.error.code, currentSrc: v.currentSrc, paused: v.paused } : null; })()",
    );
    console.error('Vídeo:', JSON.stringify(video));
  } catch {
    // página indisponível
  }
  console.error('Console da página:');
  for (const log of pageLogs) console.error(` - ${log}`);
} finally {
  try {
    if (cdp) cdp.close();
  } catch {
    // já fechado
  }
  killTestChrome(profileDir);
  server.close();
  xtream.close();
  await sleep(800);
  try {
    if (profileDir) fs.rmSync(profileDir, { recursive: true, force: true });
  } catch {
    // o Chrome ainda pode estar soltando arquivos
  }
}
process.exit(failed ? 1 : 0);
