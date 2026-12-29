/**
 * 网页端真实播放上报器（去重 v2 / 观看时长统计）
 *
 * 设计目标：
 *   - 只统计「视频真正在播放」的时长（playing → pause/切走/卸载），不再拿 currentTime 当观看秒数（循环播放会归零）；
 *   - 登录用户才上报（/play/batch 在登录组内；游客靠服务端 served/exposed 短期去重）；
 *   - 每 8 秒轻量 flush 一次累计时长（同一视频多次上报服务端取 max，幂等），切走/暂停/隐藏页面时立即 flush(keepalive)；
 *   - 上报失败不影响播放，任何异常全部吞掉。
 */
import { apiBase, getToken } from '@/utils/request'

function pad(n) { return n < 10 ? `0${n}` : String(n) }
function localDateTime(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

let state = null
let timer = null
let listenersBound = false
let lastSentWatch = 0
let lastSentFinish = false

function accumulate() {
  if (!state || !state.playing) return
  const now = Date.now()
  const delta = Math.max(0, Math.min(30000, now - (state.lastTick || now)))
  state.watchMs += delta
  state.lastTick = now
}

function ensureTimer() {
  if (timer) return
  timer = setInterval(() => {
    if (!state) return
    accumulate()
    if (state.watchMs <= 0) return
    if (state.watchMs >= lastSentWatch + 2000 || (state.finish && !lastSentFinish)) {
      flush()
    }
  }, 8000)
}

function clearTimer() {
  if (timer) {
    clearInterval(timer)
    timer = null
  }
}

function bindLifecycle() {
  if (listenersBound || typeof window === 'undefined') return
  listenersBound = true
  const flushNow = () => {
    try {
      accumulate()
      flush()
    } catch (_) {}
  }
  window.addEventListener('pagehide', flushNow)
  window.addEventListener('beforeunload', flushNow)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushNow()
  })
  // 从 bfcache 回来时重新计时，避免把暂停时间算成观看时间
  window.addEventListener('pageshow', () => {
    if (state) state.lastTick = Date.now()
  })
}

export function beginPlay(id, source = 'feed', duration = 0) {
  try {
    const vid = Number(id) || 0
    if (vid <= 0) return
    if (!getToken()) {
      endPlay()
      return
    }
    bindLifecycle()
    if (state && Number(state.id) === vid) {
      if (!state.playing) {
        state.playing = true
        state.lastTick = Date.now()
      }
      if (Number(duration) > 0) state.duration = Number(duration)
      ensureTimer()
      return
    }
    if (state) endPlay()
    state = {
      id: vid,
      source: source || 'feed',
      startedAt: Date.now(),
      watchMs: 0,
      playing: true,
      lastTick: Date.now(),
      duration: Number(duration) || 0,
      finish: false
    }
    lastSentWatch = 0
    lastSentFinish = false
    ensureTimer()
  } catch (_) {}
}

export function pausePlay() {
  try {
    if (!state) return
    accumulate()
    state.playing = false
    if (state.watchMs >= lastSentWatch + 1500 || (state.finish && !lastSentFinish)) flush()
  } catch (_) {}
}

export function progressPlay(current, duration) {
  try {
    if (!state) return
    accumulate()
    const dur = Number(duration) || state.duration || 0
    const cur = Number(current) || 0
    if (dur > 0) state.duration = dur
    if (dur > 0 && cur >= dur - 0.35) state.finish = true
  } catch (_) {}
}

export function flushPlay() {
  try {
    if (state) {
      accumulate()
      flush()
    }
  } catch (_) {}
}

export function endPlay() {
  try {
    if (!state) return
    accumulate()
    state.playing = false
    flush(true)
    clearTimer()
    state = null
    lastSentWatch = 0
    lastSentFinish = false
  } catch (_) {}
}

function flush(force = false) {
  // 2026-12-25：不再用 flushing 拦截并发。结束/切走时若上一次 8s 轻量 flush 还在飞，
  // 旧逻辑会把最后一段真实观看时长直接丢掉；服务端按 max 幂等合并，允许强制补发一次。
  if (!state) return
  const token = getToken()
  if (!token) {
    if (force) {
      clearTimer()
      state = null
    }
    return
  }
  const watchMs = Math.max(0, Math.round(state.watchMs))
  if (!force && watchMs < 500) return
  if (watchMs < 300 && !state.finish) return
  // 同一个累计值不重复发
  if (!force && watchMs <= lastSentWatch && !(state.finish && !lastSentFinish)) return
  if (force && watchMs <= lastSentWatch && !(state.finish && !lastSentFinish)) return

  const item = {
    video_id: state.id,
    duration_ms: watchMs,
    finish: state.finish ? 1 : 0,
    played_at: localDateTime(new Date()),
    source: state.source || 'feed'
  }
  lastSentWatch = Math.max(lastSentWatch, watchMs)
  lastSentFinish = lastSentFinish || state.finish

  try {
    const url = apiBase() + '/play/batch'
    const body = JSON.stringify({ items: [item] })
    // keepalive 让切走/关闭页面时请求也能发出去；失败静默，服务端还有 served/exposed 兜底
    fetch(url, {
      method: 'POST',
      keepalive: true,
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + token
      },
      body
    }).catch(() => {})
  } catch (_) {}
}

export default {
  beginPlay,
  pausePlay,
  progressPlay,
  flushPlay,
  endPlay
}