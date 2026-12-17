-- Revendas que usam o painel
CREATE TABLE IF NOT EXISTS resellers (
  id UUID PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  credits INTEGER NOT NULL DEFAULT 0,
  is_admin BOOLEAN NOT NULL DEFAULT FALSE,
  blocked BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Configurações globais (preço do usuário, etc.)
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- Compras de usuários (créditos)
CREATE TABLE IF NOT EXISTS credit_purchases (
  id UUID PRIMARY KEY,
  reseller_id UUID NOT NULL REFERENCES resellers(id) ON DELETE CASCADE,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  amount_cents INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  provider TEXT NOT NULL,
  provider_payment_id TEXT,
  pix_payload TEXT,
  pix_qr_base64 TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  paid_at TIMESTAMPTZ,
  credited_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_purchases_reseller ON credit_purchases (reseller_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_purchases_provider_payment ON credit_purchases (provider_payment_id);

-- Códigos de acesso entregues aos clientes
CREATE TABLE IF NOT EXISTS access_codes (
  id UUID PRIMARY KEY,
  reseller_id UUID NOT NULL REFERENCES resellers(id) ON DELETE CASCADE,
  code TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT '',
  host TEXT NOT NULL,
  server_username TEXT NOT NULL,
  server_password_enc TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  max_devices INTEGER NOT NULL DEFAULT 1,
  device_id TEXT,
  device_name TEXT,
  expires_at TIMESTAMPTZ,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_codes_reseller ON access_codes (reseller_id, created_at DESC);

-- Sessões do app (um aparelho por sessão)
CREATE TABLE IF NOT EXISTS app_sessions (
  id UUID PRIMARY KEY,
  code_id UUID NOT NULL REFERENCES access_codes(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  device_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_code ON app_sessions (code_id);

-- Extrato de créditos do revenda
CREATE TABLE IF NOT EXISTS credit_ledger (
  id UUID PRIMARY KEY,
  reseller_id UUID NOT NULL REFERENCES resellers(id) ON DELETE CASCADE,
  delta INTEGER NOT NULL,
  reason TEXT NOT NULL,
  ref_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ledger_reseller ON credit_ledger (reseller_id, created_at DESC);
