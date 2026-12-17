import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import jwt from 'jsonwebtoken';

import { config } from '../config.js';
import { decryptSecret, encryptSecret, generateAccessCode, hashPassword, verifyPassword } from '../crypto.js';
import { getPool, withTransaction } from '../db.js';
import { clientIp, createRateLimiter } from '../http.js';
import { requireReseller, UUID_RE } from '../middleware.js';
import { confirmPurchaseWithProvider, createPurchase, getCreditPriceCents, publicPurchase } from '../pix.js';
import { clearXtreamCache, normalizeHost, testXtreamConnection } from '../xtream.js';

export const panelRouter = Router();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const authLimiter = createRateLimiter({ windowMs: 15 * 60_000, max: 20, keyFn: clientIp });

let dummyHash = null;
async function getDummyHash() {
  if (!dummyHash) dummyHash = await hashPassword('senha-inexistente');
  return dummyHash;
}

function signToken(reseller) {
  return jwt.sign({}, config.jwtSecret, { subject: reseller.id, expiresIn: '7d' });
}

function publicReseller(row) {
  return { id: row.id, name: row.name, email: row.email, credits: row.credits, is_admin: row.is_admin };
}

function publicCode(row) {
  return {
    id: row.id,
    code: row.code,
    label: row.label,
    host: row.host,
    server_username: row.server_username,
    status: row.status,
    max_devices: row.max_devices,
    device_id: row.device_id,
    device_name: row.device_name,
    expires_at: row.expires_at,
    last_login_at: row.last_login_at,
    created_at: row.created_at,
  };
}

function parseExpiry(value) {
  if (value === null || value === undefined || value === '') return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new Error('Data de validade inválida.');
  return date;
}

// ------------------------------------------------------------------
// Conta
// ------------------------------------------------------------------

panelRouter.post('/auth/signup', authLimiter, async (req, res) => {
  if (!config.allowSignup) return res.status(403).json({ error: 'Novos cadastros estão fechados no momento.' });

  const name = String(req.body?.name || '').trim();
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  if (name.length < 2 || name.length > 120) return res.status(400).json({ error: 'Informe seu nome (2 a 120 caracteres).' });
  if (!EMAIL_RE.test(email) || email.length > 160) return res.status(400).json({ error: 'Informe um e-mail válido.' });
  if (password.length < 8 || password.length > 128) {
    return res.status(400).json({ error: 'A senha precisa ter entre 8 e 128 caracteres.' });
  }

  const passwordHash = await hashPassword(password);
  try {
    const r = await getPool().query(
      'INSERT INTO resellers (id, name, email, password_hash) VALUES ($1, $2, $3, $4) RETURNING *',
      [randomUUID(), name, email, passwordHash],
    );
    return res.status(201).json({ token: signToken(r.rows[0]), reseller: publicReseller(r.rows[0]) });
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'Já existe uma conta com este e-mail.' });
    throw err;
  }
});

panelRouter.post('/auth/login', authLimiter, async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');

  const r = await getPool().query('SELECT * FROM resellers WHERE email = $1', [email]);
  const reseller = r.rows[0];
  // Sem conta, confere contra um hash fixo para o tempo de resposta não entregar se o e-mail existe.
  const ok = await verifyPassword(password, reseller ? reseller.password_hash : await getDummyHash());
  if (!reseller || !ok) return res.status(401).json({ error: 'E-mail ou senha incorretos.' });
  if (reseller.blocked) return res.status(403).json({ error: 'Conta bloqueada. Fale com o suporte.' });

  return res.json({ token: signToken(reseller), reseller: publicReseller(reseller) });
});

panelRouter.get('/auth/me', requireReseller, async (req, res) => {
  const priceCents = await getCreditPriceCents();
  res.json({ reseller: publicReseller(req.reseller), price_cents: priceCents });
});

// ------------------------------------------------------------------
// Usuários (créditos)
// ------------------------------------------------------------------

panelRouter.get('/credits', requireReseller, async (req, res) => {
  const pool = getPool();
  const [ledger, purchases, priceCents] = await Promise.all([
    pool.query(
      'SELECT id, delta, reason, ref_id, created_at FROM credit_ledger WHERE reseller_id = $1 ORDER BY created_at DESC LIMIT 50',
      [req.reseller.id],
    ),
    pool.query('SELECT * FROM credit_purchases WHERE reseller_id = $1 ORDER BY created_at DESC LIMIT 20', [req.reseller.id]),
    getCreditPriceCents(),
  ]);
  res.json({
    credits: req.reseller.credits,
    price_cents: priceCents,
    ledger: ledger.rows,
    purchases: purchases.rows.map(publicPurchase),
  });
});

panelRouter.post('/purchases', requireReseller, async (req, res) => {
  const quantity = Number(req.body?.quantity);
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 1000) {
    return res.status(400).json({ error: 'Escolha uma quantidade entre 1 e 1000 usuários.' });
  }
  const purchase = await createPurchase({ reseller: req.reseller, quantity });
  return res.status(201).json({ purchase: publicPurchase(purchase) });
});

panelRouter.get('/purchases/:id', requireReseller, async (req, res) => {
  if (!UUID_RE.test(req.params.id)) return res.status(404).json({ error: 'Compra não encontrada.' });
  const r = await getPool().query('SELECT * FROM credit_purchases WHERE id = $1 AND reseller_id = $2', [
    req.params.id,
    req.reseller.id,
  ]);
  if (!r.rows[0]) return res.status(404).json({ error: 'Compra não encontrada.' });
  return res.json({ purchase: publicPurchase(r.rows[0]) });
});

// O próprio revenda pede a confirmação; o servidor confere no Mercado Pago.
panelRouter.post('/purchases/:id/confirm', requireReseller, async (req, res) => {
  if (!UUID_RE.test(req.params.id)) return res.status(404).json({ error: 'Compra não encontrada.' });
  const result = await confirmPurchaseWithProvider(req.params.id, req.reseller.id);
  if (!result.ok) {
    const status = result.error === 'Compra não encontrada.' ? 404 : 400;
    return res.status(status).json({ error: result.error });
  }
  return res.json({ status: result.status, purchase: publicPurchase(result.purchase) });
});

// ------------------------------------------------------------------
// Códigos de acesso
// ------------------------------------------------------------------

panelRouter.get('/codes', requireReseller, async (req, res) => {
  const r = await getPool().query('SELECT * FROM access_codes WHERE reseller_id = $1 ORDER BY created_at DESC', [
    req.reseller.id,
  ]);
  res.json({ codes: r.rows.map(publicCode) });
});

// Testa host, usuário e senha antes de gastar um usuário.
panelRouter.post('/codes/test-connection', requireReseller, async (req, res) => {
  const host = normalizeHost(req.body?.host);
  const username = String(req.body?.server_username || '').trim();
  const password = String(req.body?.server_password || '');
  if (!username || !password) return res.status(400).json({ error: 'Informe o usuário e a senha do servidor.' });

  const result = await testXtreamConnection({ codeId: `test:${req.reseller.id}`, host, username, password });
  if (!result.ok) return res.status(400).json({ ok: false, error: result.error });
  return res.json({ ok: true, ...result.data });
});

panelRouter.post('/codes', requireReseller, async (req, res) => {
  const host = normalizeHost(req.body?.host);
  const serverUsername = String(req.body?.server_username || '').trim();
  const serverPassword = String(req.body?.server_password || '');
  const customerPassword = String(req.body?.customer_password || '');
  const label = String(req.body?.label || '').trim().slice(0, 120);
  const maxDevices = Math.min(Math.max(Number(req.body?.max_devices) || 1, 1), 5);

  if (!serverUsername || serverUsername.length > 200) {
    return res.status(400).json({ error: 'Informe o usuário do servidor.' });
  }
  if (!serverPassword || serverPassword.length > 200) {
    return res.status(400).json({ error: 'Informe a senha do servidor.' });
  }
  if (customerPassword.length < 4 || customerPassword.length > 100) {
    return res.status(400).json({ error: 'A senha do cliente precisa ter entre 4 e 100 caracteres.' });
  }

  let expiresAt;
  try {
    expiresAt = parseExpiry(req.body?.expires_at);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }

  const passwordHash = await hashPassword(customerPassword);
  const encrypted = encryptSecret(serverPassword);

  const created = await withTransaction(async (client) => {
    const r = await client.query('SELECT credits FROM resellers WHERE id = $1 FOR UPDATE', [req.reseller.id]);
    if ((r.rows[0]?.credits || 0) < 1) return null;

    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        const ins = await client.query(
          `INSERT INTO access_codes (id, reseller_id, code, password_hash, label, host, server_username, server_password_enc, max_devices, expires_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING *`,
          [randomUUID(), req.reseller.id, generateAccessCode(), passwordHash, label, host, serverUsername, encrypted, maxDevices, expiresAt],
        );
        await client.query('UPDATE resellers SET credits = credits - 1 WHERE id = $1', [req.reseller.id]);
        await client.query('INSERT INTO credit_ledger (id, reseller_id, delta, reason, ref_id) VALUES ($1, $2, -1, $3, $4)', [
          randomUUID(),
          req.reseller.id,
          'code_created',
          ins.rows[0].id,
        ]);
        return ins.rows[0];
      } catch (err) {
        // Código repetido: tenta outro.
        if (err.code === '23505' && attempt < 4) continue;
        throw err;
      }
    }
    return null;
  });

  if (!created) {
    return res.status(402).json({ error: 'Você não tem usuários disponíveis. Compre mais para cadastrar um código.' });
  }
  return res.status(201).json({ code: publicCode(created) });
});

panelRouter.patch('/codes/:id', requireReseller, async (req, res) => {
  if (!UUID_RE.test(req.params.id)) return res.status(404).json({ error: 'Código não encontrado.' });

  const pool = getPool();
  const own = await pool.query('SELECT * FROM access_codes WHERE id = $1 AND reseller_id = $2', [req.params.id, req.reseller.id]);
  const code = own.rows[0];
  if (!code) return res.status(404).json({ error: 'Código não encontrado.' });

  const id = code.id;
  switch (req.body?.action) {
    case 'block':
      await pool.query("UPDATE access_codes SET status = 'blocked' WHERE id = $1", [id]);
      await pool.query('DELETE FROM app_sessions WHERE code_id = $1', [id]);
      break;
    case 'unblock':
      await pool.query("UPDATE access_codes SET status = 'active' WHERE id = $1", [id]);
      break;
    case 'reset_device':
      await pool.query('DELETE FROM app_sessions WHERE code_id = $1', [id]);
      await pool.query('UPDATE access_codes SET device_id = NULL, device_name = NULL WHERE id = $1', [id]);
      break;
    case 'reset_password': {
      const customerPassword = String(req.body?.customer_password || '');
      if (customerPassword.length < 4 || customerPassword.length > 100) {
        return res.status(400).json({ error: 'A senha do cliente precisa ter entre 4 e 100 caracteres.' });
      }
      await pool.query('UPDATE access_codes SET password_hash = $1 WHERE id = $2', [await hashPassword(customerPassword), id]);
      await pool.query('DELETE FROM app_sessions WHERE code_id = $1', [id]);
      break;
    }
    case 'set_expiry': {
      let expiresAt;
      try {
        expiresAt = parseExpiry(req.body?.expires_at);
      } catch (err) {
        return res.status(400).json({ error: err.message });
      }
      await pool.query('UPDATE access_codes SET expires_at = $1 WHERE id = $2', [expiresAt, id]);
      break;
    }
    case 'set_label':
      await pool.query('UPDATE access_codes SET label = $1 WHERE id = $2', [String(req.body?.label || '').trim().slice(0, 120), id]);
      break;
    case 'update_server': {
      const host = req.body?.host ? normalizeHost(req.body.host) : code.host;
      const serverUsername = req.body?.server_username ? String(req.body.server_username).trim() : code.server_username;
      const serverPassword = req.body?.server_password
        ? encryptSecret(String(req.body.server_password))
        : code.server_password_enc;
      if (!serverUsername || serverUsername.length > 200) {
        return res.status(400).json({ error: 'Informe o usuário do servidor.' });
      }
      await pool.query('UPDATE access_codes SET host = $1, server_username = $2, server_password_enc = $3 WHERE id = $4', [
        host,
        serverUsername,
        serverPassword,
        id,
      ]);
      clearXtreamCache(id);
      break;
    }
    default:
      return res.status(400).json({ error: 'Ação desconhecida.' });
  }

  const updated = await pool.query('SELECT * FROM access_codes WHERE id = $1', [id]);
  return res.json({ code: publicCode(updated.rows[0]) });
});

// Remove o código. Se ele nunca foi usado, o usuário volta para o saldo.
panelRouter.delete('/codes/:id', requireReseller, async (req, res) => {
  if (!UUID_RE.test(req.params.id)) return res.status(404).json({ error: 'Código não encontrado.' });

  const result = await withTransaction(async (client) => {
    const r = await client.query('SELECT * FROM access_codes WHERE id = $1 AND reseller_id = $2 FOR UPDATE', [
      req.params.id,
      req.reseller.id,
    ]);
    const code = r.rows[0];
    if (!code) return null;

    await client.query('DELETE FROM access_codes WHERE id = $1', [code.id]);
    let refunded = false;
    if (!code.last_login_at) {
      await client.query('UPDATE resellers SET credits = credits + 1 WHERE id = $1', [req.reseller.id]);
      await client.query('INSERT INTO credit_ledger (id, reseller_id, delta, reason, ref_id) VALUES ($1, $2, 1, $3, $4)', [
        randomUUID(),
        req.reseller.id,
        'code_removed',
        code.id,
      ]);
      refunded = true;
    }
    return { refunded };
  });

  if (!result) return res.status(404).json({ error: 'Código não encontrado.' });
  clearXtreamCache(req.params.id);
  return res.json({ ok: true, refunded: result.refunded });
});

panelRouter.post('/codes/:id/test', requireReseller, async (req, res) => {
  if (!UUID_RE.test(req.params.id)) return res.status(404).json({ error: 'Código não encontrado.' });
  const r = await getPool().query('SELECT * FROM access_codes WHERE id = $1 AND reseller_id = $2', [req.params.id, req.reseller.id]);
  const code = r.rows[0];
  if (!code) return res.status(404).json({ error: 'Código não encontrado.' });

  const result = await testXtreamConnection({
    codeId: code.id,
    host: code.host,
    username: code.server_username,
    password: decryptSecret(code.server_password_enc),
  });
  if (!result.ok) return res.status(400).json({ ok: false, error: result.error });
  return res.json({ ok: true, ...result.data });
});
