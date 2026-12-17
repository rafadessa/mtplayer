export interface Reseller {
  id: string;
  name: string;
  email: string;
  credits: number;
  is_admin: boolean;
}

export interface Purchase {
  id: string;
  quantity: number;
  amount_cents: number;
  status: string;
  provider: string;
  pix_payload: string | null;
  pix_qr_base64: string | null;
  manual_pix_key: string;
  manual_pix_name: string;
  created_at: string;
  paid_at: string | null;
  credited_at: string | null;
  reseller_name?: string;
  reseller_email?: string;
}

export interface LedgerEntry {
  id: string;
  delta: number;
  reason: string;
  ref_id: string | null;
  created_at: string;
}

export interface AccessCode {
  id: string;
  code: string;
  label: string;
  host: string;
  server_username: string;
  status: 'active' | 'blocked';
  max_devices: number;
  device_id: string | null;
  device_name: string | null;
  expires_at: string | null;
  last_login_at: string | null;
  created_at: string;
}

export interface AdminReseller {
  id: string;
  name: string;
  email: string;
  credits: number;
  blocked: boolean;
  created_at: string;
  codes: number;
}

export type Tab = 'credits' | 'codes' | 'admin';
