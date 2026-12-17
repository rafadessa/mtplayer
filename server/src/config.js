import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const here = path.dirname(fileURLToPath(import.meta.url));

// As variáveis do ambiente têm prioridade; o .env da raiz só preenche o que falta.
dotenv.config({ path: path.resolve(here, '../../.env') });

const env = process.env;
const isTest = env.NODE_ENV === 'test';

const DEFAULT_HOST_PORTS = [80, 443, 8000, 8080, 8443, 8880, 2052, 2053, 2082, 2083, 2086, 2087, 2095, 2096];

function parsePorts(raw) {
  const ports = String(raw || '')
    .split(',')
    .map((p) => Number(p.trim()))
    .filter((p) => Number.isInteger(p) && p > 0 && p < 65536);
  return ports.length ? ports : DEFAULT_HOST_PORTS;
}

export const config = {
  env: env.NODE_ENV || 'development',
  isProduction: env.NODE_ENV === 'production',
  isTest,
  port: Number(env.PORT || 4000),
  databaseUrl: String(env.DATABASE_URL || '').trim(),
  jwtSecret: String(env.JWT_SECRET || '').trim(),
  encryptionKey: String(env.APP_ENCRYPTION_KEY || '').trim(),
  publicUrl: String(env.PUBLIC_URL || '').trim().replace(/\/+$/, ''),
  adminEmail: String(env.ADMIN_EMAIL || '').trim().toLowerCase(),
  adminPassword: String(env.ADMIN_PASSWORD || ''),
  allowSignup: String(env.ALLOW_SIGNUP ?? 'on').toLowerCase() !== 'off',
  creditPriceCents: Number(env.CREDIT_PRICE_CENTS || 500),
  mercadoPagoToken: String(env.MERCADO_PAGO_ACCESS_TOKEN || '').trim(),
  mercadoPagoWebhookSecret: String(env.MERCADO_PAGO_WEBHOOK_SECRET || '').trim(),
  manualPixKey: String(env.MANUAL_PIX_KEY || '').trim(),
  manualPixName: String(env.MANUAL_PIX_NAME || '').trim(),
  allowedHostPorts: parsePorts(env.ALLOWED_HOST_PORTS),
  appAllowedOrigins: String(env.APP_ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean),
  // Só os testes automáticos podem falar com um servidor local.
  allowPrivateHosts: isTest,
};

export function assertConfig() {
  const missing = [];
  if (!config.databaseUrl) missing.push('DATABASE_URL');
  if (!config.jwtSecret) missing.push('JWT_SECRET');
  if (!config.encryptionKey) missing.push('APP_ENCRYPTION_KEY');

  if (missing.length) {
    if (config.isProduction) {
      throw new Error(`Variáveis obrigatórias ausentes: ${missing.join(', ')}`);
    }
    console.warn(`⚠️ [CONFIG] ${missing.join(', ')} não definidas: usando valores temporários (só para desenvolvimento).`);
    if (!config.jwtSecret) config.jwtSecret = crypto.randomBytes(32).toString('hex');
    if (!config.encryptionKey) config.encryptionKey = crypto.randomBytes(32).toString('hex');
  }

  if (!/^[0-9a-f]{64}$/i.test(config.encryptionKey)) {
    throw new Error('APP_ENCRYPTION_KEY precisa ter 64 caracteres hexadecimais (32 bytes). Gere com: openssl rand -hex 32');
  }
  if (!Number.isInteger(config.creditPriceCents) || config.creditPriceCents <= 0) {
    throw new Error('CREDIT_PRICE_CENTS precisa ser um número inteiro positivo (em centavos).');
  }
}
