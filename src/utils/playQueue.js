/**
 * 全屏播放页的临时播放队列（列表点封面进入时写入，刷新后从 sessionStorage 恢复）。
 * 只存展示必需字段，详情在播放页按当前条目懒加载。
 */
const KEY = 'sv_play_queue_v1'

let state = { items: [], index: 0, section: '', detailSection: '', source: null }

function persist() {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(state))
  } catch (_) {}
}

export function setPlayQueue({ items = [], index = 0, section = '', detailSection = '', source = null }) {
  const safeIndex = Math.max(0, Math.min(Number(index) || 0, Math.max(0, items.length - 1)))
  const safeItems = (items || []).filter(x => x && x.id).map(x => {
    const a = x.author && typeof x.author === 'object' ? x.author : {}
    return {
      id: x.id,
      title: x.title || '',
      cover: x.cover || x.cover_url || x.coverUrl || '',
      duration: Number(x.duration) || 0,
      // 2026-12-25：保留每条视频所属板块，播放页按板块走对应详情接口并套用各自矩阵试看秒数
      section: String(x.section || ''),
      authorId: Number(x.authorId || x.author_id || x.user_id || a.id || 0) || 0,
      authorName: String(x.authorName || x.author_name || a.nickname || a.nickName || '').trim(),
      authorAvatar: String(x.authorAvatar || x.author_avatar || a.avatar || a.avatar_url || '')
    }
  })
  state = {
    items: safeItems,
    index: safeIndex,
    section: section || '',
    detailSection: detailSection === undefined ? (section || '') : detailSection,
    source: source && typeof source === 'object' ? source : null
  }
  persist()
  return state
}

export function getPlayQueue() {
  if (state.items.length) return state
  try {
    const raw = sessionStorage.getItem(KEY)
    if (!raw) return state
    const parsed = JSON.parse(raw)
    if (parsed && Array.isArray(parsed.items)) {
      state = {
        items: parsed.items,
        index: Number(parsed.index) || 0,
        section: parsed.section || '',
        detailSection: parsed.detailSection ?? (parsed.section || ''),
        source: parsed.source && typeof parsed.source === 'object' ? parsed.source : null
      }
    }
  } catch (_) {}
  return state
}

export function setPlayQueueIndex(index) {
  const q = getPlayQueue()
  const safeIndex = Math.max(0, Math.min(Number(index) || 0, Math.max(0, q.items.length - 1)))
  state = { ...q, index: safeIndex }
  persist()
}

export function mergePlayQueueItem(item) {
  const q = getPlayQueue()
  if (!item?.id) return q
  const idx = q.items.findIndex(x => String(x.id) === String(item.id))
  if (idx < 0) return q
  q.items[idx] = { ...q.items[idx], ...item }
  state = { ...q, items: q.items.slice() }
  persist()
  return state
}