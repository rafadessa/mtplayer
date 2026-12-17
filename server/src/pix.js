import crypto from 'node:crypto';
import { randomUUID } from 'node:crypto';

import { config } from './config.js';
import { getPool, withTransaction } from './db.js';
import { HttpError } from './http.js';

// ------------------------------------------------------------------
// Preço do usuário
// ------------------------------------------------------------------

export async function getCreditPriceCents() {
  const r = await getPool().query("SELECT value FROM settings WHERE key = 'credit_price_cents'");
  const value = Number(r.rows[0]?.value);
  return Number.isInteger(value) && value > 0 ? value : config.creditPriceCents;
}

export async function setCreditPriceCents(cents) {
  await getPool().query(
    "INSERT INTO settings (key, value) VALUES ('credit_price_cents', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value",
    [String(cents)],
  );
}

// ------------------------------------------------------------------
// Mercado Pago
// ------------------------------------------------------------------

async function mpRequest(path, { method = 'GET', body, idempotencyKey } = {}) {
  const res = await fetch(`https://api.mercadopago.com${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${config.mercadoPagoToken}`,
      'Content-Type': 'application/json',
      ...(idempotencyKey ? { 'X-Idempotency-Key': idempotencyKey } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new HttpError(
      data.message || data.cause?.[0]?.description || `O Mercado Pago respondeu com HTTP ${res.status}.`,
      502,
    );
  }
  return data;
}

// Confere a assinatura que o Mercado Pago envia no cabeçalho x-signature.
export function verifyMercadoPagoSignature(req, secret) {
  const signature = String(req.headers['x-signature'] || '');
  const requestId = String(req.headers['x-request-id'] || '');
  const dataId = String(req.body?.data?.id ?? req.query?.['data.id'] ?? '').toLowerCase();
  if (!signature || !dataId) return false;

  const parts = Object.fromEntries(
    signature.split(',').map((p) => {
      const [key, value] = p.split('=');
      return [String(key).trim(), String(value).trim()];
    }),
  );
  if (!parts.ts || !parts.v1) return false;

  const manifest = requestId ? `id:${dataId};request-id:${requestId};ts:${parts.ts};` : `id:${dataId};ts:${parts.ts};`;
  const expected = crypto.createHmac('sha256', secret).update(manifest).digest('hex');
  const received = Buffer.from(parts.v1);
  const computed = Buffer.from(expected);
  return received.length === computed.length && crypto.timingSafeEqual(received, computed);
}

// ------------------------------------------------------------------
// Compras de usuários
// ------------------------------------------------------------------

export function publicPurchase(row) {
  return {
    id: row.id,
    quantity: row.quantity,
    amount_cents: row.amount_cents,
    status: row.status,
    provider: row.provider,
    pix_payload: row.pix_payload,
    pix_qr_base64: row.pix_qr_base64,
    manual_pix_key: row.provider === 'manual' ? config.manualPixKey : '',
    manual_pix_name: row.provider === 'manual' ? config.manualPixName : '',
    created_at: row.created_at,
    paid_at: row.paid_at,
    credited_at: row.credited_at,
  };
}

// Cria a cobrança. Com token do Mercado Pago, gera o Pix na hora; sem token,
// fica pendente para o admin liberar depois que o revenda pagar na chave manual.
export async function createPurchase({ reseller, quantity }) {
  const priceCents = await getCreditPriceCents();
  const amountCents = quantity * priceCents;
  const id = randomUUID();

  let provider = 'manual';
  let providerPaymentId = null;
  let pixPayload = null;
  let pixQr = null;

  if (config.mercadoPagoToken) {
    provider = 'mercadopago';
    const payment = await mpRequest('/v1/payments', {
      method: 'POST',
      idempotencyKey: id,
      body: {
        transaction_amount: amountCents / 100,
        description: `SergioTV - ${quantity} usuario(s)`,
        payment_method_id: 'pix',
        payer: { email: reseller.email },
        external_reference: id,
        ...(config.publicUrl ? { notification_url: `${config.publicUrl}/api/webhooks/mercadopago` } : {}),
      },
    });
    providerPaymentId = String(payment.id || '');
    pixPayload = payment.point_of_interaction?.transaction_data?.qr_code || null;
    pixQr = payment.point_of_interaction?.transaction_data?.qr_code_base64 || null;
    if (!providerPaymentId || !pixPayload) {
      throw new HttpError('O Mercado Pago não devolveu o QR Code do Pix.', 502);
    }
  } else if (!config.manualPixKey) {
    throw new HttpError('Pagamentos ainda não configurados no servidor.', 503);
  }

  const r = await getPool().query(
    `INSERT INTO credit_purchases (id, reseller_id, quantity, amount_cents, status, provider, provider_payment_id, pix_payload, pix_qr_base64)
     VALUES ($1, $2, $3, $4, 'pending', $5, $6, $7, $8) RETURNING *`,
    [id, reseller.id, quantity, amountCents, provider, providerPaymentId, pixPayload, pixQr],
  );
  return r.rows[0];
}

// Credita a compra uma única vez. Pode ser chamado pelo webhook, pela
// confirmação do revenda ou pelo admin.
export async function creditPurchase(purchaseId) {
  return withTransaction(async (client) => {
    const r = await client.query('SELECT * FROM credit_purchases WHERE id = $1 FOR UPDATE', [purchaseId]);
    const purchase = r.rows[0];
    if (!purchase) return { ok: false, error: 'Compra não encontrada.' };
    if (purchase.credited_at) return { ok: true, status: 'already_credited', purchase };

    const upd = await client.query(
      `UPDATE credit_purchases
       SET status = 'paid', paid_at = COALESCE(paid_at, NOW()), credited_at = NOW()
       WHERE id = $1 AND credited_at IS NULL RETURNING *`,
      [purchaseId],
    );
    if (!upd.rows[0]) return { ok: true, status: 'already_credited', purchase };

    const res = await client.query('UPDATE resellers SET credits = credits + $1 WHERE id = $2 RETURNING credits', [
      purchase.quantity,
      purchase.reseller_id,
    ]);
    await client.query(
      'INSERT INTO credit_ledger (id, reseller_id, delta, reason, ref_id) VALUES ($1, $2, $3, $4, $5)',
      [randomUUID(), purchase.reseller_id, purchase.quantity, 'purchase', purchase.id],
    );
    return { ok: true, status: 'credited', purchase: upd.rows[0], credits: res.rows[0]?.credits };
  });
}

// Consulta o pagamento no Mercado Pago e credita se estiver aprovado.
// Nunca confia no corpo do webhook: o valor, a moeda e a referência são
// conferidos no próprio Mercado Pago.
export async function confirmPurchaseWithProvider(purchaseId, resellerId) {
  const r = resellerId
    ? await getPool().query('SELECT * FROM credit_purchases WHERE id = $1 AND reseller_id = $2', [purchaseId, resellerId])
    : await getPool().query('SELECT * FROM credit_purchases WHERE id = $1', [purchaseId]);
  const purchase = r.rows[0];
  if (!purchase) return { ok: false, error: 'Compra não encontrada.' };
  if (purchase.credited_at) return { ok: true, status: 'already_credited', purchase };
  if (purchase.provider !== 'mercadopago' || !purchase.provider_payment_id) {
    return { ok: true, status: purchase.status, purchase };
  }

  const payment = await mpRequest(`/v1/payments/${purchase.provider_payment_id}`);
  if (payment.status !== 'approved') return { ok: true, status: String(payment.status || purchase.status), purchase };
  if (String(payment.external_reference) !== String(purchase.id)) {
    return { ok: false, error: 'O pagamento não corresponde a esta compra.' };
  }
  if (String(payment.currency_id) !== 'BRL' || Math.round(Number(payment.transaction_amount) * 100) < purchase.amount_cents) {
    return { ok: false, error: 'O valor do pagamento é diferente do valor da compra.' };
  }
  return creditPurchase(purchase.id);
}

// Webhook do Mercado Pago: responde na hora e processa em segundo plano.
export async function handleMercadoPagoWebhook(req) {
  const paymentId = String(req.body?.data?.id ?? req.query?.['data.id'] ?? req.body?.id ?? '').replace(/\D/g, '');
  if (!paymentId) return;

  const r = await getPool().query('SELECT id FROM credit_purchases WHERE provider_payment_id = $1', [paymentId]);
  if (!r.rows[0]) return;

  try {
    const result = await confirmPurchaseWithProvider(r.rows[0].id);
    if (result.status === 'credited') console.log(`✅ [PIX] Compra ${r.rows[0].id} creditada.`);
  } catch (err) {
    console.error('❌ [PIX] Falha ao confirmar pagamento:', err.message);
  }
}
