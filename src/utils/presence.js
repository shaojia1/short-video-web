/**
 * 网页端在线长连接（2026-12-25）
 * GET /api/v1/presence/ticket?platform=web → 一次性票据 pr1_…
 * → WebSocket <ws>?ticket=… → 每 30s 发 {"v":1,"type":"ping"}
 * 连接在=在线，断开=离线；静默降级（服务端未开启/票据不可用 → 不重试、不打扰）
 */
import { getToken } from '@/utils/request'

const BACKOFF = [1000, 3000, 5000, 10000]
let ws = null
let ticketTimer = null
let pingTimer = null
let retryTimer = null
let retryCount = 0
let stopped = true
let connecting = false
let hbMs = 30000
let gen = 0

function emit(online, extra) {
  try { window.dispatchEvent(new CustomEvent('sv:presence', { detail: { online, ...(extra || {}) } })) } catch (_) {}
}

function clearTimers() {
  clearInterval(pingTimer); pingTimer = null
  clearTimeout(retryTimer); retryTimer = null
  clearTimeout(ticketTimer); ticketTimer = null
}

function stopRetrying(genAt) {
  if (genAt !== gen) return
  connecting = false
  emit(false, { reason: 'offline' })
  if (!stopped && retryCount < BACKOFF.length) {
    const wait = BACKOFF[retryCount++]
    retryTimer = setTimeout(() => connect(), wait)
  }
}

function connect() {
  if (stopped || connecting) return
  connecting = true
  const myGen = gen
  const base = String(window.SV_CONFIG?.apiBase || '').replace(/\/+$/, '') + '/api/v1'
  fetch(base + '/presence/ticket?platform=web', { credentials: 'include', headers: { ...(getToken() ? { Authorization: 'Bearer ' + getToken() } : {}) } })
    .then((r) => r.json())
    .then((j) => {
      if (myGen !== gen || stopped) return
      if (!j || Number(j.code) !== 0) throw new Error('ticket failed')
      const d = j.data || {}
      if (!d.ticket || d.fallback === 'off' || d.fallback === 'poll') {
        // 服务端关闭或 Redis 不可用：静默放弃（不再重试）
        connecting = false
        stopped = true
        return
      }
      hbMs = Math.max(5000, Math.min(300000, Number(d.heartbeat || 30) * 1000))
      const url = String(d.ws || '').replace(/^http/i, 'ws') + '?ticket=' + encodeURIComponent(d.ticket)
      try { ws = new WebSocket(url) } catch (_) { stopRetrying(myGen); return }
      ws.onopen = () => {
        if (myGen !== gen) return
        connecting = false
        retryCount = 0
        emit(true)
        clearInterval(pingTimer)
        pingTimer = setInterval(() => {
          try { if (ws && ws.readyState === 1) ws.send(JSON.stringify({ v: 1, type: 'ping' })) } catch (_) {}
        }, hbMs)
      }
      ws.onmessage = (ev) => {
        const raw = typeof ev.data === 'string' ? ev.data : ''
        if (!raw) return
        let msg = null
        try { msg = JSON.parse(raw) } catch (_) { msg = null }
        if (msg && msg.type === 'kicked') {
          stopped = true
          try { window.dispatchEvent(new CustomEvent('sv:presence-kicked', { detail: msg })) } catch (_) {}
        }
      }
      ws.onclose = () => {
        if (myGen !== gen) return
        clearInterval(pingTimer); pingTimer = null
        ws = null
        connecting = false
        stopRetrying(myGen)
      }
      ws.onerror = () => { try { ws && ws.close() } catch (_) {} }
    })
    .catch(() => { if (myGen === gen) stopRetrying(myGen) })
}

export function startPresence() {
  if (!stopped) return
  stopped = false
  retryCount = 0
  gen++
  connect()
}

export function stopPresence() {
  stopped = true
  gen++
  connecting = false
  clearTimers()
  try { ws && ws.close() } catch (_) {}
  ws = null
}

export function resetPresence() {
  // 登录态/账号切换后重连（重新取票，带上新身份）
  if (stopped) return
  gen++
  connecting = false
  clearTimers()
  try { ws && ws.close() } catch (_) {}
  ws = null
  retryCount = 0
  connect()
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => { if (!stopped) { retryCount = 0; resetPresence() } })
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !stopped && (!ws || ws.readyState > 1)) { retryCount = 0; resetPresence() }
  })
  window.addEventListener('pagehide', () => stopPresence())
  window.addEventListener('pageshow', () => { if (stopped) startPresence() })
}