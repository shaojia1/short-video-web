import { userApi } from '@/api'
import { assetUrl, getToken } from '@/utils/request'

const MAX_ENTRIES = 3
const TTL_MS = 10 * 60 * 1000
const cache = new Map()
const inflight = new Map()

function normalizeId(id) {
  return String(id ?? '').trim()
}

function coverOf(raw) {
  const src = raw && raw.video && typeof raw.video === 'object' ? raw.video : raw || {}
  return src.cover_url || src.coverUrl || src.cover || (Array.isArray(src.cover_urls) ? src.cover_urls[0] : '') || ''
}

function isExpiredUrl(url) {
  const full = assetUrl(url)
  if (!full) return false
  try {
    const u = new URL(full, window.location.origin)
    const raw = u.searchParams.get('Expires') || u.searchParams.get('expires') || u.searchParams.get('x-expires')
    const exp = Number(raw)
    if (Number.isFinite(exp) && exp > 1000000000) return exp * 1000 <= Date.now()
  } catch (_) {}
  return false
}

function playUrlOf(raw) {
  const src = raw && raw.video && typeof raw.video === 'object' ? raw.video : raw || {}
  const list = src.play_urls || src.playUrls
  const firstListed = Array.isArray(list) ? list.find(Boolean) : ''
  return src.play_url || src.playUrl || firstListed || ''
}

function coversUsable(data) {
  const rows = data?.videos || data?.list || []
  const covers = rows.map(coverOf).filter(Boolean)
  if (covers.length && !covers.some(u => !isExpiredUrl(u))) return false
  // 缓存里第一条可用播放地址的签名已过期时，整份缓存作废，避免打开主页后立即播放失败
  for (const raw of rows) {
    const p = playUrlOf(raw)
    if (p) {
      if (isExpiredUrl(p)) return false
      break
    }
  }
  return true
}

export function getCachedUserHome(userId) {
  const key = normalizeId(userId)
  if (!key) return null
  const entry = cache.get(key)
  if (!entry) return null
  if (entry.token !== getToken() || Date.now() - entry.at > TTL_MS || !coversUsable(entry.data)) {
    cache.delete(key)
    return null
  }
  cache.delete(key)
  cache.set(key, entry)
  return entry.data
}

export function cacheUserHomeData(userId, data) {
  const key = normalizeId(userId)
  if (!key || !data) return
  cache.delete(key)
  cache.set(key, { at: Date.now(), token: getToken(), data })
  while (cache.size > MAX_ENTRIES) {
    const oldest = cache.keys().next().value
    cache.delete(oldest)
  }
}

export function patchCachedUserHomeUser(userId, patch) {
  const key = normalizeId(userId)
  const entry = cache.get(key)
  if (!entry || entry.token !== getToken()) return
  entry.data = { ...entry.data, user: { ...(entry.data?.user || {}), ...patch } }
}

export function preloadUserHomeImages(data) {
  if (!data || typeof Image === 'undefined') return
  const rows = data?.videos || data?.list || []
  const urls = [data?.user?.cover, data?.user?.avatar, ...rows.slice(0, 9).map(coverOf)]
  for (const url of urls) {
    const src = assetUrl(url)
    if (!src) continue
    const img = new Image()
    img.decoding = 'async'
    img.src = src
  }
}

export function loadUserHomeData(userId, { force = false } = {}) {
  const key = normalizeId(userId)
  if (!key) return Promise.reject(new Error('用户不存在'))
  if (!force) {
    const cached = getCachedUserHome(key)
    if (cached) return Promise.resolve(cached)
  }
  if (inflight.has(key)) return inflight.get(key)
  const token = getToken()
  const p = userApi.home(key, { page: 1, limit: 21 })
    .then((data) => {
      if (token === getToken()) {
        cacheUserHomeData(key, data)
        preloadUserHomeImages(data)
      }
      return data
    })
    .finally(() => {
      if (inflight.get(key) === p) inflight.delete(key)
    })
  inflight.set(key, p)
  return p
}

export function preloadUserHome(userId) {
  return loadUserHomeData(userId).catch(() => null)
}

export function clearUserHomePreload() {
  cache.clear()
  inflight.clear()
}