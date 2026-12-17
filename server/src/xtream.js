import net from 'node:net';

import { config } from './config.js';
import { HttpError, isBlockedAddress, safeGet } from './http.js';

// ------------------------------------------------------------------
// Host do servidor do revenda
// ------------------------------------------------------------------

// Valida e padroniza o host. Recusa rede interna, portas fora da lista e
// usuário ou senha embutidos na URL.
export function normalizeHost(input) {
  let raw = String(input || '').trim();
  if (!raw) throw new HttpError('Informe o host do servidor.', 400);
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) raw = `http://${raw}`;

  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new HttpError('Host inválido. Use algo como http://seuservidor.com:8080', 400);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new HttpError('O host precisa começar com http:// ou https://.', 400);
  }
  if (url.username || url.password) {
    throw new HttpError('Não coloque usuário e senha dentro do host.', 400);
  }
  if (!url.hostname) throw new HttpError('Host inválido.', 400);
  const hostname = url.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(hostname) && isBlockedAddress(hostname)) {
    throw new HttpError('Esse endereço não é permitido.', 400);
  }

  const port = url.port ? Number(url.port) : url.protocol === 'https:' ? 443 : 80;
  if (!config.allowedHostPorts.includes(port)) {
    throw new HttpError(`A porta ${port} não é permitida. Portas aceitas: ${config.allowedHostPorts.join(', ')}.`, 400);
  }

  const basePath = url.pathname.replace(/\/+$/, '');
  return `${url.protocol}//${url.host}${basePath}`;
}

// ------------------------------------------------------------------
// Chamada à API do painel (Xtream Codes) com cache curto
// ------------------------------------------------------------------

const CACHE_TTL_MS = {
  get_live_categories: 10 * 60_000,
  get_vod_categories: 10 * 60_000,
  get_series_categories: 10 * 60_000,
  get_live_streams: 5 * 60_000,
  get_vod_streams: 5 * 60_000,
  get_series: 5 * 60_000,
  get_series_info: 30 * 60_000,
  get_vod_info: 30 * 60_000,
  get_short_epg: 2 * 60_000,
};
const CACHE_MAX_ENTRIES = 400;
const cache = new Map();

export function clearXtreamCache(codeId) {
  if (!codeId) return cache.clear();
  for (const key of cache.keys()) {
    if (key.startsWith(`${codeId}|`)) cache.delete(key);
  }
}

function cacheKey(codeId, action, params) {
  const id = params.category_id ?? params.series_id ?? params.vod_id ?? params.stream_id ?? '';
  return `${codeId}|${action}|${id}`;
}

export async function xtreamCall({ codeId, host, username, password, action = '', params = {}, noCache = false }) {
  let url;
  try {
    url = new URL(`${host}/player_api.php`);
  } catch {
    return { ok: false, error: 'Host do servidor inválido.' };
  }
  url.searchParams.set('username', username);
  url.searchParams.set('password', password);
  if (action) url.searchParams.set('action', action);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value));
  }

  const key = cacheKey(codeId, action, params);
  const ttl = CACHE_TTL_MS[action] || 0;
  if (!noCache && ttl) {
    const hit = cache.get(key);
    if (hit && Date.now() - hit.ts < ttl) return { ok: true, data: hit.data, cached: true };
  }

  let response;
  try {
    response = await safeGet(url.toString(), { timeoutMs: 20000 });
  } catch (err) {
    return { ok: false, error: err.message || 'Não foi possível conectar ao servidor.' };
  }
  if (response.status !== 200) {
    return { ok: false, error: `O servidor respondeu com HTTP ${response.status}.` };
  }

  let data;
  try {
    data = JSON.parse(response.body);
  } catch {
    return { ok: false, error: 'O servidor não retornou um JSON válido. Confira se o host aponta para o painel.' };
  }

  const userInfo = data && !Array.isArray(data) ? data.user_info : null;
  if (userInfo) {
    if (Number(userInfo.auth) === 0) return { ok: false, error: 'Usuário ou senha do servidor inválidos.' };
    if (userInfo.status && String(userInfo.status) !== 'Active') {
      return { ok: false, error: `O usuário do servidor está com status "${userInfo.status}".` };
    }
  }

  if (ttl) {
    cache.set(key, { ts: Date.now(), data });
    if (cache.size > CACHE_MAX_ENTRIES) {
      // Descarta as entradas mais antigas.
      const entries = [...cache.entries()].sort((a, b) => a[1].ts - b[1].ts);
      for (const [oldKey] of entries.slice(0, Math.ceil(CACHE_MAX_ENTRIES / 4))) cache.delete(oldKey);
    }
  }
  return { ok: true, data };
}

// Testa a conexão do painel do revenda e devolve um resumo da conta.
export async function testXtreamConnection({ codeId, host, username, password }) {
  const account = await xtreamCall({ codeId, host, username, password, noCache: true });
  if (!account.ok) return account;
  const categories = await xtreamCall({ codeId, host, username, password, action: 'get_live_categories', noCache: true });
  if (!categories.ok) return categories;
  const info = account.data?.user_info || {};
  return {
    ok: true,
    data: {
      status: String(info.status || ''),
      expires_at: info.exp_date && String(info.exp_date) !== 'null' ? new Date(Number(info.exp_date) * 1000).toISOString() : null,
      max_connections: Number(info.max_connections) || null,
      live_categories: Array.isArray(categories.data) ? categories.data.length : 0,
    },
  };
}

// ------------------------------------------------------------------
// Conversão para o formato que o app consome
// ------------------------------------------------------------------

const str = (v) => (v === null || v === undefined ? '' : String(v));
const arr = (v) => (Array.isArray(v) ? v : []);

export function mapCategories(list) {
  return arr(list)
    .map((c) => ({ id: str(c.category_id), name: str(c.category_name) }))
    .filter((c) => c.id && c.name);
}

export function mapLiveStreams(list) {
  return arr(list).map((s) => ({
    id: str(s.stream_id),
    name: str(s.name),
    icon: str(s.stream_icon),
    category_id: str(s.category_id),
    epg_channel_id: str(s.epg_channel_id),
    has_archive: Number(s.tv_archive) === 1,
    direct_source: str(s.direct_source),
  }));
}

export function mapVodStreams(list) {
  return arr(list).map((s) => ({
    id: str(s.stream_id),
    name: str(s.name),
    icon: str(s.stream_icon),
    category_id: str(s.category_id),
    extension: str(s.container_extension) || 'mp4',
    rating: str(s.rating),
    year: str(s.year),
  }));
}

export function mapSeries(list) {
  return arr(list).map((s) => ({
    id: str(s.series_id),
    name: str(s.name),
    icon: str(s.cover),
    category_id: str(s.category_id),
    rating: str(s.rating),
    year: str(s.year),
  }));
}

export function mapSeriesInfo(data) {
  const info = data?.info || {};
  const episodes = {};
  for (const [season, list] of Object.entries(data?.episodes || {})) {
    episodes[str(season)] = arr(list).map((e) => ({
      id: str(e.id),
      title: str(e.title) || `Episódio ${str(e.episode_num)}`,
      number: str(e.episode_num),
      extension: str(e.container_extension) || 'mp4',
      duration: str(e.info?.duration),
      plot: str(e.info?.plot),
      icon: str(e.info?.movie_image),
    }));
  }
  return {
    info: {
      name: str(info.name),
      cover: str(info.cover),
      plot: str(info.plot),
      cast: str(info.cast),
      director: str(info.director),
      genre: str(info.genre),
      year: str(info.year),
      rating: str(info.rating),
    },
    seasons: arr(data?.seasons).map((s) => ({
      id: str(s.id),
      number: str(s.season_number),
      name: str(s.name) || `Temporada ${str(s.season_number)}`,
    })),
    episodes,
  };
}

export function mapVodInfo(data) {
  const info = data?.info || {};
  const movie = data?.movie_data || {};
  return {
    id: str(movie.stream_id),
    name: str(info.name) || str(movie.name),
    icon: str(info.movie_image),
    extension: str(movie.container_extension) || 'mp4',
    plot: str(info.plot),
    cast: str(info.cast),
    director: str(info.director),
    genre: str(info.genre),
    year: str(info.year),
    duration: str(info.duration),
    rating: str(info.rating),
  };
}
