#!/usr/bin/env node
/**
 * 网页端前台 API（Node BFF） 2026-12-25
 *
 * 浏览器只访问本机前台 /api/*，由这里签名后转调后端 /api/v1：
 *   · 后台地址 / App Key / App Secret 只在本服务环境变量里，不下发浏览器；
 *   · 转发时用 App Secret 对 method + path?query + 时间戳 + 随机串 + body 摘要做 HMAC；
 *   · 登录令牌由本服务放进前台域 HttpOnly Cookie，浏览器 JS 拿不到真实后台令牌；
 *   · 用户真实 IP 由本服务强制写入 X-Real-IP，后台只信任白名单前台服务器传来的这个头。
 */
import http from 'node:http';
import https from 'node:https';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function loadEnvFile(file) {
  if (!fs.existsSync(file)) return;
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const s = line.trim();
    if (!s || s.startsWith('#')) continue;
    const i = s.indexOf('=');
    if (i < 1) continue;
    const k = s.slice(0, i).trim();
    const v = s.slice(i + 1).trim().replace(/^['"]|['"]$/g, '');
    if (!(k in process.env)) process.env[k] = v;
  }
}
loadEnvFile(path.join(__dirname, '.env'));

const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT || 8787);
const BACKEND_API_BASE = String(process.env.BACKEND_API_BASE || '').replace(/\/+$/, '');
const APP_KEY = String(process.env.API_APP_KEY || '');
const APP_SECRET = String(process.env.API_APP_SECRET || '');
const SITE_ORIGINS = String(process.env.SITE_ORIGIN || '').split(',').map((s) => s.trim()).filter(Boolean);
const TRUST_PROXY = String(process.env.TRUST_PROXY || '0') === '1';
const COOKIE_NAME = String(process.env.COOKIE_NAME || 'sv_web_session');
const COOKIE_SECRET = String(process.env.COOKIE_SECRET || APP_SECRET || '');
const COOKIE_SECURE_ENV = String(process.env.COOKIE_SECURE || '').trim(); // ''=auto, '1'=force, '0'=off
const MAX_BODY_BYTES = Number(process.env.MAX_BODY_BYTES || 128 * 1024 * 1024);
const UPSTREAM_TIMEOUT_MS = Number(process.env.UPSTREAM_TIMEOUT_MS || 30000);
// 创作者中心上传视频上限 500MB（请求里还带表单头/可选封面，留 20MB 余量）
const CREATOR_UPLOAD_PATH = '/creator/upload';
const CREATOR_UPLOAD_MAX_BYTES = 520 * 1024 * 1024;
const CREATOR_UPLOAD_TIMEOUT_MS = 600000;

if (!BACKEND_API_BASE || !APP_KEY || !APP_SECRET) {
  console.error('[bff] 缺少配置：BACKEND_API_BASE / API_APP_KEY / API_APP_SECRET');
  process.exit(1);
}
if (!COOKIE_SECRET) {
  console.error('[bff] 缺少配置：COOKIE_SECRET（未设置时需提供 API_APP_SECRET）');
  process.exit(1);
}
let backendUrl;
try {
  backendUrl = new URL(BACKEND_API_BASE);
} catch (e) {
  console.error('[bff] BACKEND_API_BASE 不是合法 URL');
  process.exit(1);
}
if (!['http:', 'https:'].includes(backendUrl.protocol)) {
  console.error('[bff] BACKEND_API_BASE 只支持 http:// 或 https://');
  process.exit(1);
}
// 安全强制：只有本机回环地址（127.0.0.1 / localhost / ::1）允许 HTTP；
// 跨机/公网/局域网部署必须 https://，避免 AppSecret 与业务数据明文传输。
const backendHostRaw = String(backendUrl.hostname || '').replace(/^\[|\]$/g, '').toLowerCase();
const backendIsLoopback = backendHostRaw === '127.0.0.1'
  || backendHostRaw === 'localhost'
  || backendHostRaw === '::1'
  || /^127(?:\.\d{1,3}){3}$/.test(backendHostRaw);
if (backendUrl.protocol === 'http:' && !backendIsLoopback) {
  console.error('[bff] 安全校验失败：非本机后端地址必须使用 https://（仅 127.0.0.1/localhost/::1 允许 HTTP）');
  process.exit(1);
}
const BACKEND_MODULE = backendUrl.protocol === 'https:' ? https : http;
const BACKEND_BASE_PATH = backendUrl.pathname.replace(/\/+$/, '');
const AUTH_TOKEN_PATHS = new Set(['/auth/login', '/auth/login/2fa', '/auth/refresh', '/auth/register']);
const ALLOW_METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']);
const SESSION_KEY = crypto.createHash('sha256').update(COOKIE_SECRET).digest();

function nowSec() { return Math.floor(Date.now() / 1000); }
function randomNonce() { return crypto.randomBytes(16).toString('hex'); }
function sha256Hex(buf) { return crypto.createHash('sha256').update(buf).digest('hex'); }

function sealToken(token) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', SESSION_KEY, iv);
  const enc = Buffer.concat([cipher.update(String(token), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return 'v1.' + iv.toString('base64url') + '.' + tag.toString('base64url') + '.' + enc.toString('base64url');
}

function unsealToken(value) {
  try {
    const parts = String(value || '').split('.');
    if (parts.length !== 4 || parts[0] !== 'v1') return '';
    const iv = Buffer.from(parts[1], 'base64url');
    const tag = Buffer.from(parts[2], 'base64url');
    const enc = Buffer.from(parts[3], 'base64url');
    const decipher = crypto.createDecipheriv('aes-256-gcm', SESSION_KEY, iv);
    decipher.setAuthTag(tag);
    const plain = Buffer.concat([decipher.update(enc), decipher.final()]).toString('utf8');
    return /^[0-9a-fA-F]{64}$/.test(plain) ? plain : '';
  } catch (e) {
    return '';
  }
}

function parseCookies(header) {
  const out = {};
  String(header || '').split(';').forEach((part) => {
    const i = part.indexOf('=');
    if (i < 1) return;
    const k = part.slice(0, i).trim();
    let v = part.slice(i + 1).trim();
    try { v = decodeURIComponent(v); } catch (e) {}
    out[k] = v;
  });
  return out;
}

function getSessionToken(req) {
  const cookies = parseCookies(req.headers.cookie || '');
  return unsealToken(cookies[COOKIE_NAME] || '');
}

function isHttpsRequest(req) {
  if (COOKIE_SECURE_ENV === '1') return true;
  if (COOKIE_SECURE_ENV === '0') return false;
  return String(req.headers['x-forwarded-proto'] || '').toLowerCase() === 'https' || Boolean(req.socket.encrypted);
}

function sessionCookie(req, value, maxAgeSec) {
  const attrs = [
    `${COOKIE_NAME}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${Math.max(0, Math.floor(maxAgeSec))}`
  ];
  if (isHttpsRequest(req)) attrs.push('Secure');
  return attrs.join('; ');
}

function setSessionCookie(req, res, token, expireTime) {
  let maxAge = 30 * 86400;
  const ts = Date.parse(String(expireTime || ''));
  if (Number.isFinite(ts)) {
    maxAge = Math.max(60, Math.min(30 * 86400, Math.floor((ts - Date.now()) / 1000)));
  }
  appendSetCookie(res, sessionCookie(req, sealToken(token), maxAge));
}

function clearSessionCookie(req, res) {
  appendSetCookie(res, sessionCookie(req, '', 0));
}

function appendSetCookie(res, cookie) {
  const prev = res.getHeader('Set-Cookie');
  if (!prev) res.setHeader('Set-Cookie', [cookie]);
  else res.setHeader('Set-Cookie', (Array.isArray(prev) ? prev : [String(prev)]).concat(cookie));
}

function sendJson(res, status, obj, extraHeaders = {}) {
  const body = Buffer.from(JSON.stringify(obj));
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...extraHeaders
  });
  res.end(body);
}

function readBody(req, maxBytes = MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(Object.assign(new Error('请求体过大'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function clientIp(req) {
  if (TRUST_PROXY) {
    const xr = String(req.headers['x-real-ip'] || '').trim();
    if (xr) return xr;
    const xff = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    if (xff) return xff;
  }
  return String(req.socket.remoteAddress || '').replace(/^::ffff:/, '');
}

function allowedOrigins(req) {
  const set = new Set(SITE_ORIGINS);
  const host = String(req.headers.host || '').trim();
  if (host) {
    const proto = String(req.headers['x-forwarded-proto'] || (req.socket.encrypted ? 'https' : 'http')).split(',')[0].trim();
    set.add(`${proto}://${host}`);
  }
  return set;
}

function checkOrigin(req) {
  const method = String(req.method || '').toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;
  const origin = String(req.headers.origin || '').trim();
  if (!origin) return true;
  return allowedOrigins(req).has(origin);
}

function signHeaders(method, pathWithQuery, timestamp, nonce, body) {
  const canonical = `${method}\n${pathWithQuery}\n${timestamp}\n${nonce}\n${sha256Hex(body)}`;
  return crypto.createHmac('sha256', APP_SECRET).update(canonical).digest('hex');
}

function dummySessionToken() {
  return 'web_' + crypto.randomBytes(20).toString('hex');
}

function modifyAuthJson(apiSubPath, req, res, obj) {
  if (!obj || typeof obj !== 'object') return false;
  let changed = false;
  const code = obj.code;
  if (code === 0) {
    if (apiSubPath === '/auth/logout') {
      clearSessionCookie(req, res);
      changed = true;
    }
    if (obj.data && typeof obj.data === 'object' && AUTH_TOKEN_PATHS.has(apiSubPath) && typeof obj.data.token === 'string' && /^[0-9a-fA-F]{64}$/.test(obj.data.token)) {
      const realToken = obj.data.token;
      setSessionCookie(req, res, realToken, obj.data.expire_time || '');
      obj.data.token = dummySessionToken();
      changed = true;
    }
  }
  if (code === 401) {
    clearSessionCookie(req, res);
    changed = true;
  }
  return changed;
}

async function handleProxy(req, res) {
  const rawUrl = String(req.url || '/');
  const u = new URL(rawUrl, 'http://local.invalid');
  const pathname = u.pathname;
  if (!(pathname === '/api/v1' || pathname.startsWith('/api/v1/'))) {
    sendJson(res, 404, { code: 404, msg: '接口不存在', data: null });
    return;
  }
  if (!checkOrigin(req)) {
    sendJson(res, 403, { code: 403, msg: '来源校验失败', data: null });
    return;
  }
  const method = String(req.method || 'GET').toUpperCase();
  if (!ALLOW_METHODS.has(method)) {
    sendJson(res, 405, { code: 405, msg: '请求方式不支持', data: null });
    return;
  }
  if (method === 'OPTIONS') {
    res.writeHead(204, { 'Cache-Control': 'no-store' });
    res.end();
    return;
  }

  const suffix = pathname.slice('/api/v1'.length);
  const upstreamPathOnly = (BACKEND_BASE_PATH + suffix) || '/';
  const upstreamPathWithQuery = upstreamPathOnly + (u.search || '');

  // 只有创作者中心上传视频允许大请求体与长超时，其余接口维持原有限制
  const isCreatorUpload = suffix === CREATOR_UPLOAD_PATH;
  const bodyLimit = isCreatorUpload ? Math.max(MAX_BODY_BYTES, CREATOR_UPLOAD_MAX_BYTES) : MAX_BODY_BYTES;
  const upstreamTimeout = isCreatorUpload ? Math.max(UPSTREAM_TIMEOUT_MS, CREATOR_UPLOAD_TIMEOUT_MS) : UPSTREAM_TIMEOUT_MS;

  let body = Buffer.alloc(0);
  if (!['GET', 'HEAD'].includes(method)) {
    try {
      body = await readBody(req, bodyLimit);
    } catch (e) {
      sendJson(res, e.status || 400, { code: 400, msg: e.message || '读取请求体失败', data: null });
      return;
    }
  }

  const ts = String(nowSec());
  const nonce = randomNonce();
  const signature = signHeaders(method, upstreamPathWithQuery, ts, nonce, body);
  const userIp = clientIp(req);
  const sessionToken = getSessionToken(req);

  const headers = {
    'X-Api-Key': APP_KEY,
    'X-Timestamp': ts,
    'X-Nonce': nonce,
    'X-Signature': signature,
    'Accept': String(req.headers.accept || 'application/json'),
    'X-Requested-With': 'XMLHttpRequest',
    'X-Real-IP': userIp,
    'X-Forwarded-For': userIp,
    // 前台对外域名/协议：后台生成 ws 地址等会按请求 Host 反推，不能暴露内网后端地址
    'Host': String(req.headers.host || ''),
    'X-Forwarded-Proto': String(req.headers['x-forwarded-proto'] || (req.socket.encrypted ? 'https' : 'http')).split(',')[0].trim(),
    // 网页前台固定标识 web：后台网页版限流/风控据此生效
    'X-Client-Platform': 'web'
  };
  // 后台按 127.0.0.1 访问，但 Host 必须是前台域名（Nginx 已按 $host 覆盖）
  if (!headers.Host) delete headers.Host;
  if (req.headers['content-type']) headers['Content-Type'] = String(req.headers['content-type']);
  if (req.headers['accept-language']) headers['Accept-Language'] = String(req.headers['accept-language']);
  if (req.headers['user-agent']) headers['User-Agent'] = String(req.headers['user-agent']);
  if (sessionToken) headers.Authorization = `Bearer ${sessionToken}`;
  if (body.length > 0 || !['GET', 'HEAD'].includes(method)) headers['Content-Length'] = String(body.length);

  const upstreamReq = BACKEND_MODULE.request({
    protocol: backendUrl.protocol,
    hostname: backendUrl.hostname,
    port: backendUrl.port || (backendUrl.protocol === 'https:' ? 443 : 80),
    method,
    path: upstreamPathWithQuery,
    headers,
    timeout: upstreamTimeout
  }, (upRes) => {
    const chunks = [];
    upRes.on('data', (c) => chunks.push(c));
    upRes.on('end', () => {
      const upBody = Buffer.concat(chunks);
      const status = upRes.statusCode || 502;
      const ct = String(upRes.headers['content-type'] || '');
      const outHeaders = {
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': String(upRes.headers['cache-control'] || 'no-store')
      };
      if (upRes.headers.etag) outHeaders.ETag = String(upRes.headers.etag);
      if (ct) outHeaders['Content-Type'] = ct;

      let outBody = upBody;
      const isJson = ct.toLowerCase().includes('application/json');
      if (isJson) {
        try {
          const obj = JSON.parse(upBody.toString('utf8'));
          const before = res.getHeader('Set-Cookie');
          const changed = modifyAuthJson(suffix, req, res, obj);
          if (changed) outBody = Buffer.from(JSON.stringify(obj));
          if (!changed && (status === 401 || obj.code === 401)) clearSessionCookie(req, res);
          if (before && res.getHeader('Set-Cookie') !== before) {
            // Set-Cookie 已在 res 上，保留
          }
        } catch (e) {
          // 非标准 JSON 原样透传
        }
      } else if (status === 401) {
        clearSessionCookie(req, res);
      }
      outHeaders['Content-Length'] = String(outBody.length);
      const pendingCookies = res.getHeader('Set-Cookie');
      if (pendingCookies) {
        outHeaders['Set-Cookie'] = Array.isArray(pendingCookies) ? pendingCookies : [String(pendingCookies)];
        res.removeHeader('Set-Cookie');
      }
      res.writeHead(status, outHeaders);
      if (method === 'HEAD') res.end(); else res.end(outBody);
    });
  });

  upstreamReq.on('timeout', () => {
    upstreamReq.destroy(Object.assign(new Error('后台接口超时'), { code: 'ETIMEDOUT' }));
  });
  upstreamReq.on('error', (err) => {
    if (res.headersSent) {
      try { res.destroy(); } catch (e) {}
      return;
    }
    console.error('[bff] upstream error:', err && err.message ? err.message : err);
    sendJson(res, 504, { code: 504, msg: '后台服务暂时不可用，请稍后重试', data: null });
  });
  if (body.length > 0) upstreamReq.write(body);
  upstreamReq.end();
}

const server = http.createServer((req, res) => {
  const u = new URL(String(req.url || '/'), 'http://local.invalid');
  if (u.pathname === '/api/health') {
    sendJson(res, 200, { ok: true, service: 'sv-web-bff' });
    return;
  }
  handleProxy(req, res).catch((e) => {
    console.error('[bff] unhandled:', e && e.stack ? e.stack : e);
    if (!res.headersSent) sendJson(res, 500, { code: 500, msg: '前台接口异常，请稍后重试', data: null });
    else try { res.destroy(); } catch (_) {}
  });
});
server.keepAliveTimeout = 65000;
server.headersTimeout = 70000;
// 允许慢速网络上传 500MB（Node 18+ 默认 requestTimeout 为 5 分钟，会中断大文件上传）
server.requestTimeout = 900000;
server.listen(PORT, HOST, () => {
  console.log(`[bff] listening on http://${HOST}:${PORT} -> ${BACKEND_API_BASE} key=${APP_KEY.slice(0, 8)}...`);
});