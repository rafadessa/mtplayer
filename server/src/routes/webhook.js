import { Router } from 'express';

import { config } from '../config.js';
import { handleMercadoPagoWebhook, verifyMercadoPagoSignature } from '../pix.js';

export const webhookRouter = Router();

webhookRouter.post('/mercadopago', (req, res) => {
  // Responde na hora: o Mercado Pago não espera o processamento.
  res.sendStatus(200);

  if (!config.mercadoPagoToken) return;
  if (config.mercadoPagoWebhookSecret && !verifyMercadoPagoSignature(req, config.mercadoPagoWebhookSecret)) {
    console.warn('⚠️ [PIX] Webhook com assinatura inválida ignorado.');
    return;
  }
  handleMercadoPagoWebhook(req).catch((err) => console.error('❌ [PIX] Erro no webhook:', err.message));
});
