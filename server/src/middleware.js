import jwt from 'jsonwebtoken';

import { config } from './config.js';
import { sha256 } from './crypto.js';
import { getPool } from './db.js';
import { HttpError } from './http.js';

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function bearerToken(req) {
  const header = String(req.headers.authorization || '');
  return header.startsWith('Bearer ') ? header.slice(7).trim() : '';
}

// Login do painel: revenda ou administrador.
export async function requireReseller(req, res, next) {
  const token = bearerToken(req);
  if (!token) return res.status(401).json({ error: 'Sessão expirada. Entre de novo.' });

  let payload;
  try {
    payload = jwt.verify(token, config.jwtSecret);
  } catch {
    return res.status(401).json({ error: 'Sessão expirada. Entre de novo.' });
  }

  const r = await getPool().query('SELECT id, name, email, credits, is_admin, blocked FROM resellers WHERE id = $1', [
    payload.sub,
  ]);
  const reseller = r.rows[0];
  if (!reseller) return res.status(401).json({ error: 'Sessão expirada. Entre de novo.' });
  if (reseller.blocked) return res.status(403).json({ error: 'Conta bloqueada. Fale com o suporte.' });

  req.reseller = reseller;
  return next();
}

export function requireAdmin(req, res, next) {
  if (!req.reseller?.is_admin) return res.status(403).json({ error: 'Acesso restrito ao administrador.' });
  return next();
}

// Sessão do app: token opaco ligado a um código e a um aparelho.
const sessionTouch = new Map();

export async function requireAppSession(req, res, next) {
  const token = bearerToken(req);
  if (!token) return res.status(401).json({ error: 'Sessão expirada. Entre de novo.' });

  const hash = sha256(token);
  const r = await getPool().query(
    `SELECT s.id AS session_id, s.expires_at AS session_expires_at, c.*
     FROM app_sessions s
     JOIN access_codes c ON c.id = s.code_id
     WHERE s.token_hash = $1 AND s.expires_at > NOW()`,
    [hash],
  );
  const row = r.rows[0];
  if (!row) return res.status(401).json({ error: 'Sessão expirada. Entre de novo.' });
  if (row.status !== 'active') {
    return res.status(403).json({ error: 'Este código está bloqueado. Fale com quem te enviou o acesso.' });
  }
  if (row.expires_at && new Date(row.expires_at).getTime() < Date.now()) {
    return res.status(403).json({ error: 'Este acesso expirou. Renove com quem te enviou.' });
  }

  req.appSession = row;

  // "Visto por último" é atualizado no máximo a cada 5 minutos por sessão.
  const now = Date.now();
  if ((sessionTouch.get(hash) || 0) < now - 5 * 60_000) {
    sessionTouch.set(hash, now);
    if (sessionTouch.size > 10000) sessionTouch.clear();
    getPool()
      .query('UPDATE app_sessions SET last_seen_at = NOW() WHERE id = $1', [row.session_id])
      .catch(() => {});
  }
  return next();
}

export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'JSON inválido.' });
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Requisição grande demais.' });

  const status = err instanceof HttpError ? err.status : Number(err.status) || 500;
  if (status >= 500) {
    console.error(`❌ [ERRO] ${req.method} ${req.originalUrl}:`, err.message);
  }
  const message = err instanceof HttpError || status < 500 ? err.message : 'Erro interno do servidor.';
  return res.status(status).json({ error: message });
}
