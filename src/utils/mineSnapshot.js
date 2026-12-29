/**
 * 「我的」首屏模块化快照（v2）—— 按 userId 隔离存 localStorage。
 *
 * 结构：{ schema:1, userId, versions:{profile,wallet,unread,agent}, profile, counts,
 *        wallet, unread:{notice,cs,message,total}, agent:{is_creator,promotion_badge}, savedAt }
 *
 * 注意：
 *  - 版本号是服务端按「模块当前内容 md5」算的，客户端只原样回传，不解析、不自造；
 *  - 读取时校验 schema + userId，不符直接丢弃；
 *  - 任何 localStorage 异常（隐私模式/配额满）都静默降级为无快照。
 */
const PREFIX = 'sv_mine_snap_v2_'
const SCHEMA = 1

function keyOf(userId) {
  return `${PREFIX}${String(userId ?? '')}`
}

function cleanId(v) {
  return String(v ?? '').trim()
}

export function loadMineSnapshot(userId) {
  const uid = cleanId(userId)
  if (!uid) return null
  try {
    const raw = localStorage.getItem(keyOf(uid))
    if (!raw) return null
    const snap = JSON.parse(raw)
    if (!snap || typeof snap !== 'object') return null
    if (Number(snap.schema) !== SCHEMA || cleanId(snap.userId) !== uid) {
      localStorage.removeItem(keyOf(uid))
      return null
    }
    if (!snap.versions || typeof snap.versions !== 'object') return null
    return snap
  } catch (_) {
    return null
  }
}

export function saveMineSnapshot(userId, snap) {
  const uid = cleanId(userId)
  if (!uid || !snap || typeof snap !== 'object') return
  try {
    const payload = {
      ...snap,
      schema: SCHEMA,
      userId: uid,
      savedAt: Date.now()
    }
    localStorage.setItem(keyOf(uid), JSON.stringify(payload))
  } catch (_) {}
}

export function clearMineSnapshot(userId) {
  const uid = cleanId(userId)
  if (!uid) return
  try { localStorage.removeItem(keyOf(uid)) } catch (_) {}
}

export function clearAllMineSnapshots() {
  try {
    const keys = []
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i)
      if (k && k.startsWith(PREFIX)) keys.push(k)
    }
    keys.forEach((k) => localStorage.removeItem(k))
  } catch (_) {}
}