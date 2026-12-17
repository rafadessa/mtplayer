import { randomUUID } from 'node:crypto';
import { Router } from 'express';

import { getPool, withTransaction } from '../db.js';
import { requireAdmin, requireReseller, UUID_RE } from '../middleware.js';
import { creditPurchase, getCreditPriceCents, publicPurchase, setCreditPriceCents } from '../pix.js';

export const adminRouter = Router();

adminRouter.use(requireReseller, requireAdmin);

adminRouter.get('/overview', async (req, res) => {
  const pool = getPool();
  const [resellers, purchases, priceCents] = await Promise.all([
    pool.query(
      `SELECT r.id, r.name, r.email, r.credits, r.blocked, r.created_at,
              (SELECT COUNT(*) FROM access_codes c WHERE c.reseller_id = r.id) AS codes
       FROM resellers r
       ORDER BY r.created_at DESC LIMIT 200`,
    ),
    pool.query(
      `SELECT p.*, r.name AS reseller_name, r.email AS reseller_email
       FROM credit_purchases p
       JOIN resellers r ON r.id = p.reseller_id
       ORDER BY p.created_at DESC LIMIT 100`,
    ),
    getCreditPriceCents(),
  ]);

  res.json({
    price_cents: priceCents,
    resellers: resellers.rows.map((r) => ({ ...r, codes: Number(r.codes) })),
    purchases: purchases.rows.map((p) => ({
      ...publicPurchase(p),
      reseller_name: p.reseller_name,
      reseller_email: p.reseller_email,
    })),
  });
});

adminRouter.put('/settings/price', async (req, res) => {
  const cents = Number(req.body?.price_cents);
  if (!Number.isInteger(cents) || cents < 1 || cents > 1_000_000) {
    return res.status(400).json({ error: 'Informe o preço em centavos (entre 1 e 1000000).' });
  }
  await setCreditPriceCents(cents);
  return res.json({ price_cents: cents });
});

// Libera os créditos de uma compra pendente (usado no Pix manual).
adminRouter.post('/purchases/:id/approve', async (req, res) => {
  if (!UUID_RE.test(req.params.id)) return res.status(404).json({ error: 'Compra não encontrada.' });
  const result = await creditPurchase(req.params.id);
  if (!result.ok) return res.status(404).json({ error: result.error });
  return res.json({ status: result.status, purchase: publicPurchase(result.purchase) });
});

adminRouter.post('/purchases/:id/cancel', async (req, res) => {
  if (!UUID_RE.test(req.params.id)) return res.status(404).json({ error: 'Compra não encontrada.' });
  const r = await getPool().query(
    "UPDATE credit_purchases SET status = 'cancelled' WHERE id = $1 AND status = 'pending' AND credited_at IS NULL RETURNING *",
    [req.params.id],
  );
  if (!r.rows[0]) return res.status(400).json({ error: 'Só é possível cancelar uma compra pendente.' });
  return res.json({ purchase: publicPurchase(r.rows[0]) });
});

adminRouter.post('/resellers/:id/credits', async (req, res) => {
  if (!UUID_RE.test(req.params.id)) return res.status(404).json({ error: 'Revenda não encontrada.' });
  const delta = Number(req.body?.delta);
  if (!Number.isInteger(delta) || delta === 0 || Math.abs(delta) > 100000) {
    return res.status(400).json({ error: 'Informe quantos usuários somar ou subtrair.' });
  }

  const result = await withTransaction(async (client) => {
    const r = await client.query('UPDATE resellers SET credits = GREATEST(credits + $1, 0) WHERE id = $2 RETURNING credits', [
      delta,
      req.params.id,
    ]);
    if (!r.rows[0]) return null;
    await client.query('INSERT INTO credit_ledger (id, reseller_id, delta, reason, ref_id) VALUES ($1, $2, $3, $4, $5)', [
      randomUUID(),
      req.params.id,
      delta,
      'admin_adjust',
      null,
    ]);
    return r.rows[0].credits;
  });

  if (result === null) return res.status(404).json({ error: 'Revenda não encontrada.' });
  return res.json({ credits: result });
});

adminRouter.post('/resellers/:id/block', async (req, res) => {
  if (!UUID_RE.test(req.params.id)) return res.status(404).json({ error: 'Revenda não encontrada.' });
  const blocked = Boolean(req.body?.blocked);
  const pool = getPool();
  const r = await pool.query('UPDATE resellers SET blocked = $1 WHERE id = $2 RETURNING id', [blocked, req.params.id]);
  if (!r.rows[0]) return res.status(404).json({ error: 'Revenda não encontrada.' });
  if (blocked) {
    // Encerra as sessões do app ligadas aos códigos dessa revenda.
    await pool.query(
      'DELETE FROM app_sessions WHERE code_id IN (SELECT id FROM access_codes WHERE reseller_id = $1)',
      [req.params.id],
    );
  }
  return res.json({ blocked });
});
