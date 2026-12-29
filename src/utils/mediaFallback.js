/**
 * 播放地址多线路回退（与 App PlayUrlFallback 口径一致）
 * - 顺序真源：play_urls（服务端排序）在前，play_url 最后兜底；去空、去重、保序
 * - 会话级记录失败域名：10 分钟内优先跳过；播放成功清除标记
 * - 不触碰 / 不泄露播放地址，仅在前端本地做候选切换
 */
const FAILURE_TTL_MS = 10 * 60 * 1000
const failedHosts = new Map()

function urlText(value) {
  if (!value) return ''
  if (typeof value === 'object') {
    return String(value.url || value.play_url || value.playUrl || '').trim()
  }
  return String(value).trim()
}

export function mediaHost(url) {
  const text = urlText(url)
  if (!text) return ''
  try {
    const base = (typeof window !== 'undefined' && window.location?.origin) ? window.location.origin : 'http://localhost'
    return new URL(text, base).host || ''
  } catch (_) {
    const m = text.match(/^[a-z][a-z0-9+.-]*:\/\/([^/]+)/i)
    return m ? m[1] : ''
  }
}

/** 候选归一化：extras（play_urls）在前，primary（play_url）兜底；去空、去重、保序 */
export function mediaCandidates(primary, extras = []) {
  const out = []
  const seen = new Set()
  const add = (value) => {
    const text = urlText(value)
    if (!text || seen.has(text)) return
    seen.add(text)
    out.push(text)
  }
  if (Array.isArray(extras)) extras.forEach(add)
  add(primary)
  return out
}

/** 从接口原始对象提取播放候选（兼容 play_urls/playUrls/play_url/playUrl/video_url/url） */
export function collectPlayCandidates(raw) {
  const row = raw || {}
  const primary = row.play_url || row.playUrl || row.video_url || row.url || ''
  const extras = Array.isArray(row.play_urls)
    ? row.play_urls
    : (Array.isArray(row.playUrls) ? row.playUrls : [])
  return mediaCandidates(primary, extras)
}

function isHostFailed(url) {
  const host = mediaHost(url)
  if (!host) return false
  const at = failedHosts.get(host)
  if (!at) return false
  if (Date.now() - at >= FAILURE_TTL_MS) {
    failedHosts.delete(host)
    return false
  }
  return true
}

/** 未失败域名在前（保持原顺序），失败域名在后；全失败时仍保留原顺序 */
export function orderMediaCandidates(candidates) {
  const list = Array.isArray(candidates) ? candidates.filter(Boolean) : []
  const fresh = []
  const stale = []
  for (const url of list) {
    if (isHostFailed(url)) stale.push(url)
    else fresh.push(url)
  }
  return fresh.concat(stale)
}

export function chooseInitialMediaUrl(candidates) {
  const ordered = orderMediaCandidates(candidates)
  return ordered[0] || ''
}

export function markMediaFailed(url) {
  const host = mediaHost(url)
  if (!host) return
  failedHosts.set(host, Date.now())
}

export function markMediaSuccess(url) {
  const host = mediaHost(url)
  if (!host) return
  if (failedHosts.has(host)) failedHosts.delete(host)
}

/** 手动重试时清除这些地址对应域名的失败记忆，避免冷却期内直接跳过备用线路 */
export function clearMediaFailures(candidates = []) {
  if (!Array.isArray(candidates)) return
  for (const url of candidates) {
    const host = mediaHost(url)
    if (host) failedHosts.delete(host)
  }
}

/** 当前地址失败后取下一个候选：去掉已失败域名，不再自动回环重试；手动重试前由调用方清记忆 */
export function nextMediaCandidate(candidates, currentUrl) {
  markMediaFailed(currentUrl)
  const list = Array.isArray(candidates) ? candidates.filter(Boolean) : []
  const remaining = list.filter((url) => url !== currentUrl && !isHostFailed(url))
  return remaining[0] || ''
}