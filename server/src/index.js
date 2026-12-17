import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express from 'express';

import { assertConfig, config } from './config.js';
import { hashPassword } from './crypto.js';
import { getPool, migrate } from './db.js';
import { errorHandler } from './middleware.js';
import { adminRouter } from './routes/admin.js';
import { appRouter } from './routes/app.js';
import { panelRouter } from './routes/panel.js';
import { webhookRouter } from './routes/webhook.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(here, '../..');

function mountStatic(app, prefix, dir) {
  if (!fs.existsSync(dir)) return;
  app.use((req, res, next) => {
    if (req.path === prefix) return res.redirect(`${prefix}/`);
    return next();
  });
  app.use(prefix, express.static(dir, { index: false }));
  app.use(prefix, (req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api/')) return next();
    return res.sendFile(path.join(dir, 'index.html'));
  });
}

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });

  app.get('/api/health', (req, res) => res.json({ ok: true }));

  // O app roda em origens próprias nas TVs (app://, file://), então o CORS é liberado.
  app.use(
    '/api/app',
    cors({ origin: config.appAllowedOrigins.length ? config.appAllowedOrigins : '*' }),
    appRouter,
  );
  app.use('/api/panel', panelRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api/webhooks', webhookRouter);
  app.use('/api', (req, res) => res.status(404).json({ error: 'Rota não encontrada.' }));

  mountStatic(app, '/painel', path.join(rootDir, 'panel/dist'));
  mountStatic(app, '/app', path.join(rootDir, 'app/dist'));
  app.get('/', (req, res) => res.redirect('/painel/'));

  app.use(errorHandler);
  return app;
}

// Cria a conta de administrador na primeira vez que o servidor sobe.
export async function ensureAdmin() {
  if (!config.adminEmail || !config.adminPassword) return;
  const pool = getPool();
  const r = await pool.query('SELECT id FROM resellers WHERE email = $1', [config.adminEmail]);
  if (r.rows[0]) {
    await pool.query('UPDATE resellers SET is_admin = TRUE WHERE id = $1', [r.rows[0].id]);
    return;
  }
  if (config.adminPassword.length < 8) {
    console.warn('⚠️ [ADMIN] ADMIN_PASSWORD precisa ter pelo menos 8 caracteres; a conta de admin não foi criada.');
    return;
  }
  await pool.query('INSERT INTO resellers (id, name, email, password_hash, is_admin) VALUES ($1, $2, $3, $4, TRUE)', [
    randomUUID(),
    'Administrador',
    config.adminEmail,
    await hashPassword(config.adminPassword),
  ]);
  console.log(`✅ [ADMIN] Conta de administrador criada: ${config.adminEmail}`);
}

export async function start() {
  assertConfig();
  await migrate();
  await ensureAdmin();

  const app = createApp();
  app.listen(config.port, () => {
    console.log(`🚀 MTPLAYER rodando na porta ${config.port}`);
    const payments = config.mercadoPagoToken
      ? 'Mercado Pago (Pix automático)'
      : config.manualPixKey
        ? 'Pix manual'
        : 'não configurados';
    console.log(`   Pagamentos: ${payments}`);
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  start().catch((err) => {
    console.error('❌ Falha ao iniciar o servidor:', err.message);
    process.exit(1);
  });
}
