/**
 * 创作者中心本地缓存（按 userId 隔离，sessionStorage + 内存兜底）。
 * 目的：从「我的」/其他人主页/底部 tab 反复进入创作者中心时先秒显缓存，TTL 内不重复拉接口。
 * 上传成功、改价成功、手动刷新时调用 clearCreatorCache 使缓存失效。
 */
const PREFIX = 'sv_creator_cache_v1_'
const TTL = {
  overview: 5 * 60 * 1000,
  earnings: 3 * 60 * 1000,
  works: 3 * 60 * 1000,
  settings: 10 * 60 * 1000
}
const mem = {}

function keyOf(uid) {
  return PREFIX + String(uid ?? '')
}

export function creatorCacheTtl(kind) {
  return TTL[kind] || 3 * 60 * 1000
}

export function isCacheFresh(slot, kind) {
  if (!slot || !slot.at) return false
  return Date.now() - Number(slot.at) < creatorCacheTtl(kind)
}

export function loadCreatorCache(uid) {
  const key = keyOf(uid)
  if (!String(uid ?? '').trim()) return {}
  if (mem[key]) return mem[key]
  try {
    const raw = sessionStorage.getItem(key)
    if (!raw) return {}
    const data = JSON.parse(raw)
    if (!data || typeof data !== 'object') return {}
    mem[key] = data
    return data
  } catch (_) {
    return {}
  }
}

export function patchCreatorCache(uid, patch) {
  if (!String(uid ?? '').trim()) return
  const key = keyOf(uid)
  const next = { ...(mem[key] || loadCreatorCache(uid)), ...(patch || {}) }
  mem[key] = next
  try { sessionStorage.setItem(key, JSON.stringify(next)) } catch (_) {}
}

export function clearCreatorCache(uid) {
  if (!String(uid ?? '').trim()) return
  const key = keyOf(uid)
  delete mem[key]
  try { sessionStorage.removeItem(key) } catch (_) {}
}