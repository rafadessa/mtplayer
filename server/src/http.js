import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';

import { config } from './config.js';

export class HttpError extends Error {
  constructor(message, status = 502) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
  }
}

function isPrivateIpv4(ip) {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a === 169 && b === 254) return true; // link-local e metadados de nuvem
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && (b === 0 || b === 168)) return true;
  if (a === 198 && (b === 18 || b === 19 || b === 51)) return true;
  if (a === 203 && b === 0) return true;
  if (a >= 224) return true; // multicast e reservados
  return false;
}

function isPrivateIpv6(ip) {
  const addr = ip.toLowerCase().split('%')[0].replace(/^\[|\]$/g, '');
  if (addr === '::1' || addr === '::') return true;
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(addr);
  if (mapped) return isPrivateIpv4(mapped[1]);
  if (addr.startsWith('fc') || addr.startsWith('fd')) return true; // rede local única
  if (/^fe[89ab]/.test(addr)) return true; // link-local
  if (addr.startsWith('ff')) return true; // multicast
  if (addr.startsWith('64:ff9b:')) return true; // NAT64
  if (addr.startsWith('2002:')) {
    // 6to4: o IPv4 embutido decide.
    const parts = addr.split(':');
    const hi = parseInt(parts[1], 16);
    const lo = parseInt(parts[2], 16);
    return isPrivateIpv4(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
  }
  return false;
}

// Endereços que o servidor não pode acessar: rede interna, localhost e metadados.
export function isBlockedAddress(ip) {
  if (config.allowPrivateHosts) return false;
  const version = net.isIP(ip);
  if (version === 4) return isPrivateIpv4(ip);
  if (version === 6) return isPrivateIpv6(ip);
  return true;
}

// Resolve o nome só para endereços públicos. Como a validação acontece na
// própria resolução, um DNS que muda de resposta depois não passa.
function safeLookup(hostname, options, callback) {
  dns.lookup(hostname, { all: true, verbatim: true }, (err, addresses) => {
    if (err) return callback(err);
    const list = Array.isArray(addresses) ? addresses : [addresses];
    if (!list.length) return callback(new Error('Host sem endereço'));
    if (list.some((a) => isBlockedAddress(a.address))) {
      return callback(new Error('Endereço de rede não permitido'));
    }
    if (options && options.all) return callback(null, list);
    return callback(null, list[0].address, list[0].family);
  });
}

// GET com tempo limite, tamanho máximo e sem acesso à rede interna.
export function safeGet(rawUrl, { timeoutMs = 15000, maxBytes = 25 * 1024 * 1024, maxRedirects = 2 } = {}) {
  return new Promise((resolve, reject) => {
    let url;
    try {
      url = new URL(rawUrl);
    } catch {
      return reject(new HttpError('URL inválida.', 400));
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return reject(new HttpError('Protocolo não permitido.', 400));
    }

    const transport = url.protocol === 'https:' ? https : http;
    const req = transport.request(
      url,
      {
        method: 'GET',
        lookup: safeLookup,
        headers: { Accept: 'application/json', 'User-Agent': 'SergioTV/1.0' },
        timeout: timeoutMs,
      },
      (res) => {
        const status = res.statusCode || 0;
        const location = res.headers.location;
        if ([301, 302, 303, 307, 308].includes(status) && location) {
          res.resume();
          if (maxRedirects <= 0) return reject(new HttpError('Redirecionamentos demais.', 502));
          let next;
          try {
            next = new URL(location, url).toString();
          } catch {
            return reject(new HttpError('Redirecionamento inválido.', 502));
          }
          return resolve(safeGet(next, { timeoutMs, maxBytes, maxRedirects: maxRedirects - 1 }));
        }

        const chunks = [];
        let size = 0;
        res.on('data', (chunk) => {
          size += chunk.length;
          if (size > maxBytes) req.destroy(new Error('Resposta grande demais.'));
          else chunks.push(chunk);
        });
        res.on('end', () => resolve({ status, body: Buffer.concat(chunks).toString('utf8') }));
        res.on('error', (err) => reject(new HttpError(`Falha na conexão: ${err.message}`)));
      },
    );
    req.on('timeout', () => req.destroy(new Error('Tempo esgotado.')));
    req.on('error', (err) => {
      if (err.code === 'ENOTFOUND') return reject(new HttpError('Servidor não encontrado.', 502));
      reject(new HttpError(`Falha na conexão: ${err.message}`));
    });
    req.end();
  });
}

export function clientIp(req) {
  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return forwarded || req.socket?.remoteAddress || 'unknown';
}

// Limitador simples em memória: N tentativas por janela de tempo e por chave.
export function createRateLimiter({ windowMs, max, keyFn }) {
  const hits = new Map();
  return (req, res, next) => {
    const key = keyFn(req);
    const now = Date.now();
    const list = (hits.get(key) || []).filter((ts) => now - ts < windowMs);
    list.push(now);
    hits.set(key, list);
    if (hits.size > 5000) {
      for (const [k, times] of hits) {
        if (!times.length || now - times[times.length - 1] > windowMs) hits.delete(k);
      }
    }
    if (list.length > max) {
      return res.status(429).json({ error: 'Muitas tentativas. Aguarde alguns minutos e tente de novo.' });
    }
    return next();
  };
}
