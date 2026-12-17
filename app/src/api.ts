import type { Category, ContentType, SeriesInfo, StreamItem, VodInfo } from './types';

// Nos testes locais fica vazio (mesma origem). No pacote das TVs, aponte para a
// API pública com VITE_API_URL na hora de compilar.
const API_BASE = String(import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');
const TOKEN_KEY = 'stv:app:token';
const SERVER_KEY = 'stv:app:server';
const DEVICE_KEY = 'stv:app:device';

export interface ServerCreds {
  host: string;
  username: string;
  password: string;
}

export interface Profile {
  code: string;
  label: string;
}

export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export function getToken(): string {
  return localStorage.getItem(TOKEN_KEY) || '';
}

export function getServer(): ServerCreds | null {
  try {
    const raw = localStorage.getItem(SERVER_KEY);
    return raw ? (JSON.parse(raw) as ServerCreds) : null;
  } catch {
    return null;
  }
}

export function clearSession(): void {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(SERVER_KEY);
}

function randomId(): string {
  const c = window.crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  const bytes = new Uint8Array(16);
  if (c && typeof c.getRandomValues === 'function') c.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  return Array.from(bytes, (b) => `0${b.toString(16)}`.slice(-2)).join('');
}

// Identificador do aparelho, guardado no próprio aparelho.
export function getDeviceId(): string {
  let id = localStorage.getItem(DEVICE_KEY);
  if (!id) {
    id = randomId();
    localStorage.setItem(DEVICE_KEY, id);
  }
  return id;
}

export function platformName(): string {
  const ua = navigator.userAgent || '';
  if (/Web0S|webOS/i.test(ua)) return 'webOS';
  if (/Tizen/i.test(ua)) return 'Tizen';
  if (/VIDAA|Hisense/i.test(ua)) return 'Vidaa';
  if (/Android/i.test(ua)) return 'Android';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'iOS';
  if (/Roku/i.test(ua)) return 'Roku';
  return 'Navegador';
}

function deviceName(): string {
  return `${platformName()} ${getDeviceId().slice(0, 6)}`;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getToken();
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/api/app${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(init.headers || {}),
      },
    });
  } catch {
    throw new ApiError(0, 'Sem conexão com o servidor. Verifique a internet e tente de novo.');
  }

  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }

  if (!res.ok) {
    if (res.status === 401 && token) {
      clearSession();
      window.dispatchEvent(new Event('stv:unauthorized'));
    }
    throw new ApiError(res.status, (data as { error?: string } | null)?.error || `Erro HTTP ${res.status}`);
  }
  return data as T;
}

export async function login(code: string, password: string): Promise<Profile> {
  const data = await request<{ token: string; profile: Profile; server: ServerCreds }>('/login', {
    method: 'POST',
    body: JSON.stringify({
      code,
      password,
      device_id: getDeviceId(),
      device_name: deviceName(),
      platform: platformName(),
    }),
  });
  localStorage.setItem(TOKEN_KEY, data.token);
  localStorage.setItem(SERVER_KEY, JSON.stringify(data.server));
  return data.profile;
}

export function checkSession(): Promise<Profile> {
  return request<Profile>('/me');
}

export async function logout(): Promise<void> {
  try {
    await request('/logout', { method: 'POST' });
  } finally {
    clearSession();
  }
}

export async function getCategories(type: ContentType): Promise<Category[]> {
  const data = await request<{ items: Category[] }>(`/catalog?type=${type}`);
  return data.items;
}

export async function getStreams(type: ContentType, categoryId: string): Promise<StreamItem[]> {
  const data = await request<{ items: StreamItem[] }>(`/streams?type=${type}&category_id=${encodeURIComponent(categoryId)}`);
  return data.items;
}

export function getSeriesInfo(id: string): Promise<SeriesInfo> {
  return request<SeriesInfo>(`/series/${encodeURIComponent(id)}`);
}

export function getVodInfo(id: string): Promise<VodInfo> {
  return request<VodInfo>(`/vod/${encodeURIComponent(id)}`);
}

// O vídeo vem direto do servidor do revenda; o app só monta a URL.
const seg = (value: string) => encodeURIComponent(value);

export function liveUrl(server: ServerCreds, item: StreamItem): string {
  if (item.direct_source && /^https?:\/\//i.test(item.direct_source)) return item.direct_source;
  return `${server.host}/live/${seg(server.username)}/${seg(server.password)}/${seg(item.id)}.m3u8`;
}

export function vodUrl(server: ServerCreds, id: string, extension: string): string {
  return `${server.host}/movie/${seg(server.username)}/${seg(server.password)}/${seg(id)}.${extension}`;
}

export function episodeUrl(server: ServerCreds, id: string, extension: string): string {
  return `${server.host}/series/${seg(server.username)}/${seg(server.password)}/${seg(id)}.${extension}`;
}

export function errorMessage(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}
