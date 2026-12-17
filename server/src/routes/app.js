import { randomUUID } from 'node:crypto';
import { Router } from 'express';

import { decryptSecret, hashPassword, normalizeAccessCode, randomToken, sha256, verifyPassword } from '../crypto.js';
import { getPool } from '../db.js';
import { clientIp, createRateLimiter } from '../http.js';
import { requireAppSession } from '../middleware.js';
import {
  mapCategories,
  mapLiveStreams,
  mapSeries,
  mapSeriesInfo,
  mapVodInfo,
  mapVodStreams,
  xtreamCall,
} from '../xtream.js';

export const appRouter = Router();

const SESSION_DAYS = 90;

let dummyHash = null;
async function getDummyHash() {
  if (!dummyHash) dummyHash = await hashPassword('senha-inexistente');
  return dummyHash;
}

// Contra força bruta: por IP e por código.
const ipLimiter = createRateLimiter({ windowMs: 15 * 60_000, max: 30, keyFn: clientIp });
const codeLimiter = createRateLimiter({
  windowMs: 15 * 60_000,
  max: 12,
  keyFn: (req) => normalizeAccessCode(req.body?.code) || clientIp(req),
});

appRouter.post('/login', ipLimiter, codeLimiter, async (req, res) => {
  const code = normalizeAccessCode(req.body?.code);
  const password = String(req.body?.password || '');
  const deviceId = String(req.body?.device_id || '').trim().slice(0, 100);
  const deviceName = String(req.body?.device_name || '').trim().slice(0, 120);

  if (!code || !password || !deviceId) {
    return res.status(400).json({ error: 'Informe o código, a senha e o aparelho.' });
  }

  const pool = getPool();
  const r = await pool.query('SELECT * FROM access_codes WHERE code = $1', [code]);
  const row = r.rows[0];
  // Sem código, confere contra um hash fixo para o tempo de resposta não entregar se o código existe.
  const ok = await verifyPassword(password, row ? row.password_hash : await getDummyHash());
  if (!row || !ok) return res.status(401).json({ error: 'Código ou senha incorretos.' });

  if (row.status !== 'active') {
    return res.status(403).json({ error: 'Este código está bloqueado. Fale com quem te enviou o acesso.' });
  }
  if (row.expires_at && new Date(row.expires_at).getTime() < Date.now()) {
    return res.status(403).json({ error: 'Este acesso expirou. Renove com quem te enviou.' });
  }

  // Limite de aparelhos: conta as sessões ativas de outros aparelhos.
  const sessions = await pool.query(
    'SELECT DISTINCT device_id FROM app_sessions WHERE code_id = $1 AND expires_at > NOW()',
    [row.id],
  );
  const devices = new Set(sessions.rows.map((s) => s.device_id));
  if (!devices.has(deviceId) && devices.size >= row.max_devices) {
    return res.status(403).json({
      error: 'Este código já está em uso em outro aparelho. Peça para liberar o aparelho ou use outro código.',
    });
  }

  const token = randomToken();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400_000);
  await pool.query(
    'INSERT INTO app_sessions (id, code_id, token_hash, device_id, expires_at) VALUES ($1, $2, $3, $4, $5)',
    [randomUUID(), row.id, sha256(token), deviceId, expiresAt],
  );
  await pool.query(
    `UPDATE access_codes
     SET device_id = COALESCE(device_id, $1), device_name = COALESCE(device_name, $2), last_login_at = NOW()
     WHERE id = $3`,
    [deviceId, deviceName, row.id],
  );

  return res.json({
    token,
    expires_at: expiresAt.toISOString(),
    profile: { code: row.code, label: row.label },
    server: {
      host: row.host,
      username: row.server_username,
      password: decryptSecret(row.server_password_enc),
    },
  });
});

appRouter.post('/logout', requireAppSession, async (req, res) => {
  await getPool().query('DELETE FROM app_sessions WHERE id = $1', [req.appSession.session_id]);
  res.json({ ok: true });
});

appRouter.get('/me', requireAppSession, (req, res) => {
  res.json({
    code: req.appSession.code,
    label: req.appSession.label,
    expires_at: req.appSession.expires_at,
  });
});

// ------------------------------------------------------------------
// Catálogo (o servidor do revenda é consultado pelo backend)
// ------------------------------------------------------------------

function callSession(req, action, params = {}) {
  const s = req.appSession;
  return xtreamCall({
    codeId: s.id,
    host: s.host,
    username: s.server_username,
    password: decryptSecret(s.server_password_enc),
    action,
    params,
  });
}

function fail(res, result) {
  return res.status(502).json({ error: result.error });
}

const TYPES = {
  live: { categories: 'get_live_categories', streams: 'get_live_streams', map: mapLiveStreams },
  vod: { categories: 'get_vod_categories', streams: 'get_vod_streams', map: mapVodStreams },
  series: { categories: 'get_series_categories', streams: 'get_series', map: mapSeries },
};

appRouter.get('/catalog', requireAppSession, async (req, res) => {
  const type = TYPES[req.query.type];
  if (!type) return res.status(400).json({ error: 'Tipo inválido. Use live, vod ou series.' });

  const result = await callSession(req, type.categories);
  if (!result.ok) return fail(res, result);
  return res.json({ items: mapCategories(result.data) });
});

appRouter.get('/streams', requireAppSession, async (req, res) => {
  const type = TYPES[req.query.type];
  if (!type) return res.status(400).json({ error: 'Tipo inválido. Use live, vod ou series.' });

  const categoryId = String(req.query.category_id || '');
  if (!categoryId) return res.status(400).json({ error: 'Informe a categoria.' });

  const result = await callSession(req, type.streams, { category_id: categoryId });
  if (!result.ok) return fail(res, result);
  return res.json({ items: type.map(result.data) });
});

appRouter.get('/series/:id', requireAppSession, async (req, res) => {
  const result = await callSession(req, 'get_series_info', { series_id: req.params.id });
  if (!result.ok) return fail(res, result);
  return res.json(mapSeriesInfo(result.data));
});

appRouter.get('/vod/:id', requireAppSession, async (req, res) => {
  const result = await callSession(req, 'get_vod_info', { vod_id: req.params.id });
  if (!result.ok) return fail(res, result);
  return res.json(mapVodInfo(result.data));
});

appRouter.get('/epg/:id', requireAppSession, async (req, res) => {
  const result = await callSession(req, 'get_short_epg', { stream_id: req.params.id });
  if (!result.ok) return fail(res, result);
  const listings = Array.isArray(result.data?.epg_listings) ? result.data.epg_listings : [];
  return res.json({
    items: listings.map((e) => ({
      title: String(e.title || ''),
      description: String(e.description || ''),
      start: String(e.start || ''),
      end: String(e.end || ''),
    })),
  });
});
