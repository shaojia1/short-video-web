<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { contentApi, cunzhiApi, feedApi, historyApi, resourceApi, searchApi, userApi, videoApi } from '@/api'
import playTracker from '@/utils/playTracker'
import { useAuthStore } from '@/stores/auth'
import { assetUrl } from '@/utils/request'
import { collectPlayCandidates, chooseInitialMediaUrl, nextMediaCandidate, markMediaSuccess, clearMediaFailures } from '@/utils/mediaFallback'
import { playerMuted } from '@/utils/playerState'
import { getPlayQueue, mergePlayQueueItem, setPlayQueue, setPlayQueueIndex } from '@/utils/playQueue'
import CommentSheet from '@/components/CommentSheet.vue'
import ShareSheet from '@/components/ShareSheet.vue'
import iconAddLight from '@/assets/icons/add-light.png'
import iconOkRed from '@/assets/icons/ok-red.png'
import iconLove from '@/assets/icons/love.svg'
import iconLoved from '@/assets/icons/loved.svg'
import { playSpringPop } from '@/utils/springPop'
import iconComment from '@/assets/icons/comment.svg'
import iconStarWhite from '@/assets/icons/star-white.svg'
import iconStarActive from '@/assets/icons/star-active.svg'
import iconShare from '@/assets/icons/share-white-full.png'
import iconMute from '@/assets/icons/mute.svg'
import iconPlay from '@/assets/icons/play.svg'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()

const rootEl = ref(null)
function currentRailImage(selector) {
  return rootEl.value?.querySelector(`.slide-shell.current .rail ${selector}`) || null
}
function popLikeHeart() {
  const now = performance.now()
  if (now - lastLikePop < 140) return
  lastLikePop = now
  playSpringPop(currentRailImage('.love-image'))
}
// 收藏与点赞同款弹簧阻尼回弹；分享只回弹，不变颜色
let lastFavPop = 0
let lastSharePop = 0
function popFavStar() {
  const now = performance.now()
  if (now - lastFavPop < 140) return
  lastFavPop = now
  playSpringPop(currentRailImage('.star-icon'))
}
function popShareBtn() {
  const now = performance.now()
  if (now - lastSharePop < 140) return
  lastSharePop = now
  playSpringPop(currentRailImage('.share-image'))
}
const stageWrapEl = ref(null)
const muted = playerMuted
const commentAvatar = computed(() => {
  const raw = auth.user?.avatar || auth.user?.avatar_url || ''
  return assetUrl(String(raw || ''))
})

/* ---------------- 队列与模式 ---------------- */
const queueItems = ref([])
const currentIndex = ref(0)
const section = ref('')
const detailSection = ref('')
const keyword = ref('')
const queueSource = ref(null)
const queueLoadingMore = ref(false)
let queueMorePromise = null

const cunzhiMode = computed(() => {
  const ds = effectiveSectionForItem()
  return ds === 'cunzhi' || ['cunzhi', 'resource', 'short_video', 'long_video'].includes(ds)
})

function effectiveSectionForItem(item = null) {
  const it = item || queueItems.value[currentIndex.value]
  return String(it?.section || '') || detailSection.value || section.value || ''
}
function isShortVideoItem(item = null) {
  return effectiveSectionForItem(item) === 'short_video'
}

function initQueue() {
  const q = getPlayQueue()
  const qSection = String(route.query.section || q.section || '')
  const qDetail = String(route.query.detail || q.detailSection || qSection || '')
  section.value = qSection
  detailSection.value = qDetail
  const routeId = String(route.params.id || '')
  let items = q.items && q.items.length ? q.items.slice() : []
  let idx = items.findIndex(x => String(x.id) === routeId)
  if (!items.length || idx < 0) {
    const cover = route.query.cover ? assetUrl(String(route.query.cover)) : ''
    items = [{ id: route.params.id, title: String(route.query.title || ''), cover, duration: 0 }]
    idx = 0
  }
  queueItems.value = items.map(x => ({
    id: x.id,
    title: x.title || '',
    cover: x.cover || '',
    duration: Number(x.duration) || 0,
    section: String(x.section || qDetail || ''),
    authorId: Number(x.authorId || x.author?.id || 0) || 0,
    authorName: String(x.authorName || x.author?.nickname || x.author?.nickName || '').trim(),
    authorAvatar: assetUrl(String(x.authorAvatar || x.authorFace || x.author?.avatar || x.author?.avatar_url || ''))
  }))
  currentIndex.value = idx
  const cur = queueItems.value[idx]
  if (cur?.authorAvatar && typeof Image !== 'undefined') {
    const pre = new Image()
    pre.src = cur.authorAvatar
  }
  const routeKw = String(route.query.keyword || '').trim()
  const savedSource = q.source && q.source.type === 'search' && q.source.keyword ? q.source : null
  queueSource.value = savedSource || (routeKw && items.length > 1
    ? { type: 'search', keyword: routeKw, page: Math.max(1, Math.ceil(items.length / 10)), hasMore: true, limit: 10 }
    : null)
  setPlayQueue({ items: queueItems.value, index: idx, section: section.value, detailSection: detailSection.value, source: queueSource.value })
}

const SEARCH_QUEUE_LIMIT = 10
function mapSearchQueueItem(raw) {
  const a = raw.author || raw.user || {}
  const coverRaw = raw.cover_url || raw.coverUrl || raw.cover || (Array.isArray(raw.cover_urls) ? raw.cover_urls[0] : '') || ''
  return {
    id: raw.id,
    title: String(raw.title || raw.name || ''),
    cover: assetUrl(String(coverRaw || '')),
    duration: Number(raw.duration) || 0,
    section: String(raw.section || raw.board || ''),
    authorId: Number(a.id || raw.author_id || raw.authorId || raw.user_id || 0) || 0,
    authorName: String(a.nickname || a.name || raw.authorName || raw.author_name || raw.nickname || '').trim(),
    authorAvatar: assetUrl(String(a.avatar || a.avatar_url || raw.avatar || raw.authorFace || raw.author_face || raw.author_avatar || raw.authorAvatar || ''))
  }
}

function maybeLoadMoreQueue(idx) {
  const src = queueSource.value
  if (!src || src.hasMore === false) return
  if (idx >= queueItems.value.length - 2) loadMoreQueue()
}

function loadMoreQueue() {
  const src = queueSource.value
  if (!src || src.type !== 'search' || !src.keyword) return Promise.resolve(0)
  if (src.hasMore === false) return Promise.resolve(0)
  if (queueMorePromise) return queueMorePromise
  queueLoadingMore.value = true
  const nextPage = (Number(src.page) || 1) + 1
  const limit = Number(src.limit) || SEARCH_QUEUE_LIMIT
  queueMorePromise = (async () => {
    try {
      const data = await searchApi.search({ keyword: src.keyword, type: 'video', page: nextPage, limit })
      const list = Array.isArray(data?.videos) ? data.videos : (data?.list || [])
      const exist = new Set(queueItems.value.map(x => String(x.id)))
      const added = list.map(mapSearchQueueItem).filter(x => x.id != null && !exist.has(String(x.id)))
      if (added.length) queueItems.value = queueItems.value.concat(added)
      const hasMore = !data?.video_gate?.blocked && (data?.has_more !== undefined ? !!data.has_more : (data?.hasMore !== undefined ? !!data.hasMore : list.length >= limit)) && list.length > 0
      queueSource.value = { ...src, page: nextPage, hasMore }
      setPlayQueue({ items: queueItems.value, index: currentIndex.value, section: section.value, detailSection: detailSection.value, source: queueSource.value })
      return added.length
    } catch (_) {
      return 0
    } finally {
      queueLoadingMore.value = false
      queueMorePromise = null
    }
  })()
  return queueMorePromise
}

/* 寸止只有一个作者：详情接口返回过的作者信息缓存到本地，下次进入可以直接显示头像，不必等详情 */
const CUNZHI_AUTHOR_CACHE_KEY = 'sv_cunzhi_author_v1'
function getCachedCunzhiAuthor() {
  try {
    const raw = sessionStorage.getItem(CUNZHI_AUTHOR_CACHE_KEY)
    const obj = raw ? JSON.parse(raw) : null
    return obj && typeof obj === 'object' ? obj : null
  } catch (_) { return null }
}
function saveCachedCunzhiAuthor(author) {
  if (!author || !author.id) return
  try {
    sessionStorage.setItem(CUNZHI_AUTHOR_CACHE_KEY, JSON.stringify(author))
  } catch (_) {}
}

/* ---------------- 详情缓存与懒加载 ---------------- */
const cache = reactive({})
const queueKey = (item) => `${effectiveSectionForItem(item)}-${item.id}`

const slideViews = computed(() => queueItems.value.map((item, i) => {
  const key = queueKey(item)
  const entry = cache[key]
  return {
    item,
    index: i,
    key,
    entry: entry || null,
    loading: !entry || !!entry.loading,
    data: entry?.data || null,
    error: entry?.error || '',
    code: Number(entry?.code || 0)
  }
}))
const activeView = computed(() => slideViews.value[currentIndex.value] || null)
const activeDetail = computed(() => activeView.value?.data || null)

function normalizeDetail(raw, kind, fallbackItem = null) {
  const author = raw.author || raw.user || {}
  const cachedAuthor = kind === 'cunzhi' ? getCachedCunzhiAuthor() : null
  const fallbackAuthor = {
    id: fallbackItem?.authorId || fallbackItem?.author?.id || 0,
    nickname: fallbackItem?.authorName || fallbackItem?.author?.nickname || '',
    avatar: fallbackItem?.authorAvatar || fallbackItem?.author?.avatar || ''
  }
  const authorId = Number(author.id || raw.author_id || raw.authorId || raw.user_id || fallbackAuthor.id || (kind === 'cunzhi' ? cachedAuthor?.id : 0) || 0) || 0
  const authorName = String(
    author.nickname || author.nickName || raw.author_name || raw.authorName || raw.nickname
    || fallbackAuthor.nickname || (kind === 'cunzhi' ? cachedAuthor?.nickname : '') || '未知作者'
  ).trim() || '未知作者'
  const authorAvatar = assetUrl(String(
    author.avatar || author.avatar_url || raw.author_avatar || raw.authorAvatar || raw.authorFace || raw.author_face
    || fallbackAuthor.avatar || (kind === 'cunzhi' ? cachedAuthor?.avatar : '') || ''
  ))
  if (kind === 'cunzhi' && authorAvatar && (authorId || authorName !== '未知作者')) {
    saveCachedCunzhiAuthor({ id: authorId, nickname: authorName, avatar: authorAvatar })
  }
  const playUrls = collectPlayCandidates(raw).map((u) => assetUrl(String(u || ''))).filter(Boolean)
  const playUrl = chooseInitialMediaUrl(playUrls) || ''
  const rawImg = raw.images
  let cover = raw.cover_url || raw.cover || raw.video_cover || raw.thumbnail || ''
  if (!cover && Array.isArray(rawImg) && rawImg.length) cover = rawImg[0]
  if (!cover) cover = fallbackItem?.cover || ''
  const liked = Number(raw.liked) === 1 || raw.liked === true
  const favorited = Number(raw.favorited) === 1 || raw.favorited === true || Number(raw.is_favorited) === 1
  return {
    id: raw.id ?? fallbackItem?.id,
    kind,
    title: String(raw.title || raw.name || '').trim() || '未命名视频',
    cover: assetUrl(String(cover || '')),
    playUrl,
    playUrls,
    fallbackCount: 0,
    duration: Number(raw.duration) || 0,
    width: Number(raw.width) || 0,
    height: Number(raw.height) || 0,
    description: String(raw.description || '').trim(),
    createTime: raw.create_time || raw.createTime || '',
    authorId,
    authorName,
    authorAvatar,
    likeCount: Number(raw.like_count ?? raw.likeCount ?? 0) || 0,
    liked,
    commentCount: Number(raw.comment_count ?? raw.commentCount ?? 0) || 0,
    collectCount: Number(raw.collect_count ?? raw.favorite_count ?? raw.collectCount ?? 0) || 0,
    favorited,
    shareCount: Number(raw.share_count ?? raw.shareCount ?? 0) || 0,
    followed: Number(raw.followed ?? author.followed ?? author.is_following ?? 0) === 1 || raw.followed === true || author.is_following === true,
    price: raw.price === undefined || raw.price === null ? null : Number(raw.price),
    chargeMode: Number(raw.charge_mode ?? 1),
    unlocked: raw.unlocked === undefined ? true : (Number(raw.unlocked) === 1 || raw.unlocked === true)
  }
}

async function fetchDetail(item, kind) {
  if (kind === 'cunzhi') {
    const data = await cunzhiApi.detail(item.id)
    const raw = data?.cunzhi || data?.resource || data?.detail || data || {}
    return normalizeDetail(raw, 'cunzhi', item)
  }
  if (kind === 'resource') {
    const data = await resourceApi.detail(item.id)
    const raw = data?.resource || data?.detail || data || {}
    return normalizeDetail(raw, 'resource', item)
  }
  if (kind === 'short_video') {
    // 短视频必须走受控板块详情接口，直连 /video/:id 会绕过矩阵且查不到分区视频
    const data = await feedApi.shortVideoDetail(item.id)
    const raw = data?.video || data?.detail || data || {}
    return normalizeDetail(raw, 'short_video', item)
  }
  if (kind === 'long_video') {
    const data = await feedApi.longVideoDetail(item.id)
    const raw = data?.video || data?.detail || data || {}
    return normalizeDetail(raw, 'long_video', item)
  }
  const data = await videoApi.detail(item.id)
  const raw = data?.video || data?.detail || data || {}
  return normalizeDetail(raw, 'video', item)
}

function queuePreviewDetail(item, kind) {
  const cachedAuthor = kind === 'cunzhi' ? getCachedCunzhiAuthor() : null
  return {
    id: item.id,
    kind,
    title: item.title || '未命名视频',
    cover: assetUrl(String(item.cover || '')),
    playUrl: '',
    playUrls: [],
    fallbackCount: 0,
    duration: Number(item.duration) || 0,
    width: 0,
    height: 0,
    description: '',
    createTime: '',
    authorId: Number(item.authorId || item.author?.id || cachedAuthor?.id || 0) || 0,
    authorName: item.authorName || item.author?.nickname || cachedAuthor?.nickname || '未知作者',
    authorAvatar: assetUrl(String(item.authorAvatar || item.author?.avatar || cachedAuthor?.avatar || '')),
    likeCount: 0,
    liked: false,
    commentCount: 0,
    collectCount: 0,
    favorited: false,
    shareCount: 0,
    followed: false,
    unlocked: true
  }
}

async function loadDetailForIndex(i, force = false) {
  const isForce = force
  const item = queueItems.value[i]
  if (!item) return
  const key = queueKey(item)
  if (!force && cache[key] && (cache[key].loading || cache[key].data)) return
  if (!force && cache[key]?.error && !cache[key].loading) return
  const kind = effectiveSectionForItem(item)
  // 2026-12-25：先拿矩阵准入，板块被整板块拦截时连详情都不请求，直接显示登录/开通会员提示
  await ensureAccess()
  if (access.value) {
    const gate = sectionGate(kind)
    if (gate.blocked) {
      cache[key] = { loading: false, data: null, error: gate.message, code: 403 }
      if (i === currentIndex.value) {
        pauseAllVideos()
        player.playing = false
        player.loading = false
      }
      return
    }
  }
  cache[key] = { loading: true, data: cache[key]?.data || queuePreviewDetail(item, kind), error: '', code: 0 }
  try {
    const data = await fetchDetail(item, kind)
    if (!queueItems.value[i] || String(queueItems.value[i].id) !== String(item.id)) return
    cache[key] = { loading: false, data, error: '', code: 0 }
    const qi = queueItems.value[i]
    if (data.title && data.title !== '未命名视频') qi.title = data.title
    if (data.cover && !qi.cover) qi.cover = data.cover
    if (data.duration && !qi.duration) qi.duration = data.duration
    mergePlayQueueItem({ id: item.id, title: qi.title, cover: qi.cover, duration: qi.duration })
    if (i === currentIndex.value && isForce) {
      syncPlayerFromDetail()
      startPlayback()
    }
    // 预取相邻两条
    if (i + 1 < queueItems.value.length) loadDetailForIndex(i + 1)
    if (i - 1 >= 0) loadDetailForIndex(i - 1)
  } catch (e) {
    const code = Number(e?.code || e?.httpStatus || 0)
    const msg = code === 403
      ? (e?.message || '当前内容需要相应权限后观看')
      : (code === 404 ? '内容不存在或已下架' : (e?.message || '视频加载失败，点击重试'))
    cache[key] = { loading: false, data: null, error: msg, code }
    if (i === currentIndex.value) {
      pauseAllVideos()
      player.playing = false
      player.loading = false
      player.failed = code !== 403 && code !== 404
    }
  }
}

/* ---------------- 播放器 ---------------- */
const videoRefs = new Map()
const pendingSeek = new Map()
function setVideoRef(i, el) {
  if (el) videoRefs.set(i, el)
  else videoRefs.delete(i)
}

const player = reactive({
  playing: false,
  loading: false,
  failed: false,
  current: 0,
  duration: 0
})

/* ---------------- 矩阵试看（2026-12-25） ----------------
 * 首页推荐(feed) / 首页短视频(short_video) 等板块矩阵 max_seconds > 0 时，
 * 从搜索/猜你想看/他人主页等入口进入 SingleVideo 也按同一秒数拦截，不能整段白看。
 */
const access = ref(null)
let accessPromise = null
async function ensureAccess() {
  if (accessPromise) return accessPromise
  accessPromise = (async () => {
    try {
      const data = await contentApi.access()
      access.value = data || null
    } catch (_) {
      if (!access.value) access.value = null
    }
  })()
  return accessPromise
}

function accessLevel() {
  const data = access.value
  if (!data) return auth.isLogin ? -1 : 0
  return Number(data.my_level ?? (auth.isLogin ? -1 : 0))
}

function sectionGate(section) {
  const data = access.value
  const guest = !auth.isLogin
  if (!section) return { blocked: false, guest, message: '', needLevel: null, section: '' }
  if (!data) return { blocked: false, guest, message: '', needLevel: null, section }
  const levelRaw = data.my_level ?? (auth.isLogin ? -1 : 0)
  const entry = data.matrix?.[String(levelRaw)]?.[section]
  const blocked = !entry || Number(entry.allow) !== 1
  let needLevel = null
  if (blocked) {
    const higher = Object.keys(data.matrix || {})
      .map(Number)
      .filter((n) => Number.isFinite(n) && n > Number(levelRaw))
      .sort((a, b) => a - b)
    for (const n of higher) {
      if (Number(data.matrix?.[String(n)]?.[section]?.allow) === 1) { needLevel = n; break }
    }
  }
  let message = ''
  if (blocked) {
    if (Number(levelRaw) === 0) message = '登录后才能观看'
    else if (needLevel === null) message = '该板块暂未开放'
    else if (needLevel > 0) message = '需要开通「会员」才能观看'
    else if (Number(levelRaw) < 0) message = '登录后才能观看'
    else message = '注册登录后才能观看'
  }
  return { blocked, guest: Number(levelRaw) === 0, message, needLevel, section }
}

const activeSection = computed(() => effectiveSectionForItem())
const unlockPrice = computed(() => {
  const raw = activeDetail.value?.price
  const n = (raw === undefined || raw === null) ? (Number(auth.site?.unlock_video_coins) || 0) : Number(raw)
  return Math.max(0, Number.isFinite(n) ? n : 0)
})
// 强制收费：即使是有效 VIP 也必须用金币解锁（charge_mode=1 且价格 > 0）
const forceCharge = computed(() => {
  const d = activeDetail.value
  return !!d && Number(d.chargeMode) === 1 && unlockPrice.value > 0
})
const previewLimit = computed(() => {
  const data = access.value
  const section = activeSection.value
  if (!data || !section) return 0
  const levelRaw = data.my_level ?? (auth.isLogin ? -1 : 0)
  const level = Number(levelRaw)
  const entry = data.matrix?.[String(levelRaw)]?.[section]
  const ownMax = (entry && Number(entry.allow) === 1) ? Math.max(0, Number(entry.max_seconds) || 0) : 0
  if (auth.isLogin && level > 0) {
    if (!forceCharge.value) return 0
    // VIP 遇到「强制收费」视频：按普通用户试看时长拦截，至少要拦 1 秒，解锁后才放行
    if (ownMax > 0) return ownMax
    let fallback = 0
    Object.keys(data.matrix || {}).forEach((k) => {
      const e = data.matrix[k]?.[section]
      if (e && Number(e.allow) === 1) fallback = Math.max(fallback, Math.max(0, Number(e.max_seconds) || 0))
    })
    return fallback > 0 ? fallback : 1
  }
  if (!entry || Number(entry.allow) !== 1) return 0
  return ownMax
})
const previewLimited = computed(() => {
  const lim = previewLimit.value
  const d = activeDetail.value
  if (lim <= 0 || !d || !d.playUrl) return false
  if (d.unlocked === true || Number(d.unlocked) === 1) return false
  const dur = Number(d.duration) || Number(player.duration) || 0
  return !(dur > 0 && dur <= lim)
})
const previewLocked = ref(false)
const previewTip = ref('')
const needRecharge = ref(false)
const gateBusy = ref(false)
const goldLabel = computed(() => {
  if (!auth.isLogin) return '登录解锁'
  if (needRecharge.value) return '去充值'
  return unlockPrice.value > 0 ? `金币解锁（${unlockPrice.value} 金币）` : '金币解锁'
})

function holdPreview(i) {
  const v = videoRefs.get(i)
  if (v) {
    try { v.pause() } catch (_) {}
    const at = previewLimit.value
    if (at > 0 && (v.currentTime || 0) > at + 0.02) {
      try { v.currentTime = at } catch (_) {}
    }
  }
  const at = previewLimit.value
  if (at > 0) player.current = at
  player.playing = false
  player.loading = false
  previewLocked.value = true
  previewTip.value = ''
  needRecharge.value = false
}

function enforcePreview(i) {
  if (i !== currentIndex.value) return false
  if (!previewLimited.value) return false
  if (previewLocked.value) return true
  const v = videoRefs.get(i)
  if (!v) return false
  const lim = previewLimit.value
  if (lim > 0 && (v.currentTime || 0) >= lim - 0.05) {
    holdPreview(i)
    return true
  }
  return false
}

async function onGoldClick() {
  if (gateBusy.value) return
  if (!auth.isLogin) {
    router.push({ name: 'login', query: { redirect: route.fullPath } })
    return
  }
  if (needRecharge.value) {
    router.push({ name: 'memberCenter', query: { tab: 'coin' } })
    return
  }
  const d = activeDetail.value
  if (!d || d.unlocked === true || Number(d.unlocked) === 1) return
  gateBusy.value = true
  previewTip.value = ''
  try {
    const res = await videoApi.unlock(d.id)
    const ok = res && (res.unlocked === true || Number(res.unlocked) === 1)
    if (!ok) {
      previewTip.value = '解锁失败，请稍后重试'
      return
    }
    d.unlocked = true
    previewLocked.value = false
    needRecharge.value = false
    previewTip.value = ''
    showToast('解锁成功')
    const v = videoRefs.get(currentIndex.value)
    if (v) {
      player.loading = true
      v.play().catch(() => { player.loading = false; player.playing = false })
    }
  } catch (err) {
    const code = Number(err?.code || 0)
    const msg = String(err?.message || '').trim()
    if (code === 401) previewTip.value = msg || '请先登录'
    else if (code === 422) {
      previewTip.value = msg || '金币不足，请先充值'
      if (msg.includes('金币不足')) needRecharge.value = true
    } else previewTip.value = msg || '解锁失败，请稍后重试'
    if (previewLimited.value) previewLocked.value = true
  } finally {
    gateBusy.value = false
  }
}
function goMemberCenter() {
  router.push({ name: 'memberCenter' })
}

watch(previewLimit, (lim) => {
  if (lim > 0 && currentIndex.value >= 0) enforcePreview(currentIndex.value)
})

const stageW = ref(390)
const stageH = ref(780)
let resizeObserver = null

function measureStage() {
  const el = stageWrapEl.value
  if (!el) return
  const rect = el.getBoundingClientRect()
  if (rect.width > 0) stageW.value = rect.width
  if (rect.height > 0) stageH.value = rect.height
}

function displayDuration() {
  const d = player.duration || Number(activeDetail.value?.duration) || 0
  return d > 0 ? d : 0
}

const progressPct = computed(() => {
  const d = displayDuration()
  if (!d) return 0
  const cur = scrub.dragging ? scrub.previewTime : player.current
  return Math.min(100, Math.max(0, (cur / d) * 100))
})

const currentDisplayTime = computed(() => scrub.dragging ? scrub.previewTime : player.current)
// 复刻参考项目 BaseVideo：时长 > 15 秒常显；否则仅拖动或暂停时显示
const showProgressDetail = computed(() => {
  const d = displayDuration()
  return d > 15 || scrub.dragging || !player.playing
})

function fmt(n) {
  n = Number(n) || 0
  if (n >= 100000000) return (n / 100000000).toFixed(1) + '亿'
  if (n >= 10000) return (n / 10000).toFixed(1) + '万'
  return String(n)
}
function fmtTime(s) {
  s = Math.max(0, Math.floor(Number(s) || 0))
  const m = Math.floor(s / 60)
  const r = s % 60
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`
}
function canRenderVideo(i) {
  return Math.abs(i - currentIndex.value) <= 1
}

function pauseAllVideos(except = -1) {
  videoRefs.forEach((v, idx) => {
    if (idx === except) return
    try { v.pause() } catch (_) {}
  })
}

function syncPlayerFromDetail() {
  const d = activeDetail.value
  clearTimeout(scrubMoveTimer)
  scrubMoveTimer = null
  scrub.active = false
  scrub.moved = false
  scrub.dragging = false
  player.playing = false
  player.loading = false
  player.failed = false
  player.current = 0
  player.duration = Number(d?.duration) || 0
  previewLocked.value = false
  previewTip.value = ''
  needRecharge.value = false
  gateBusy.value = false
  clearTimeout(singleTapTimer)
  singleTapTimer = null
  lastTapTime = 0
  loveBursts.value = []
}

async function startPlayback() {
  await nextTick()
  measureStage()
  const d = activeDetail.value
  const i = currentIndex.value
  const v = videoRefs.get(i)
  if (!d || !d.playUrl) {
    player.loading = false
    player.playing = false
    return
  }
  if (!v) {
    // 等下一帧 ref 就绪
    setTimeout(() => { if (currentIndex.value === i && activeDetail.value?.playUrl) startPlayback() }, 60)
    return
  }
  pauseAllVideos(i)
  clearTimeout(singleTapTimer)
  singleTapTimer = null
  lastTapTime = 0
  try { v.currentTime = 0 } catch (_) {}
  v.muted = muted.value
  player.failed = false
  player.loading = true
  player.playing = false
  player.current = 0
  const p = v.play()
  if (p && p.catch) {
    p.catch(() => {
      if (i !== currentIndex.value) return
      player.loading = false
      player.playing = false
    })
  }
  recordHistoryOnce(d)
}

const historyRecorded = new Set()
function recordHistoryOnce(detail) {
  if (cunzhiMode.value || !auth.isLogin || !detail?.id) return
  const key = String(detail.id)
  if (historyRecorded.has(key)) return
  historyRecorded.add(key)
  try { historyApi.record(detail.id).catch(() => {}) } catch (_) {}
}

function retryPlayback() {
  const i = currentIndex.value
  const d = activeDetail.value
  if (d?.playUrls?.length) {
    d.fallbackCount = 0
    clearMediaFailures(d.playUrls)
    const first = chooseInitialMediaUrl(d.playUrls)
    if (first) d.playUrl = first
  }
  pendingSeek.delete(i)
  player.failed = false
  player.loading = true
  nextTick(() => {
    const v = videoRefs.get(i)
    if (!v) { startPlayback(); return }
    try { v.load() } catch (_) {}
    v.muted = muted.value
    const p = v.play()
    if (p && p.catch) p.catch(() => {
      if (i !== currentIndex.value) return
      player.loading = false
      player.playing = false
      player.failed = true
    })
  })
}

function playDetailSource(i, d, nextUrl, at = 0) {
  d.playUrl = nextUrl
  if (at > 0.05) pendingSeek.set(i, at)
  else pendingSeek.delete(i)
  if (i !== currentIndex.value) return
  player.failed = false
  player.loading = true
  player.playing = false
  player.current = at > 0 ? at : 0
  nextTick(() => {
    const v = videoRefs.get(i)
    if (!v) return
    try { v.load() } catch (_) {}
    v.muted = muted.value
    const p = v.play()
    if (p && p.catch) {
      p.catch(() => {
        if (i !== currentIndex.value) return
        player.loading = false
        player.playing = false
      })
    }
  })
}

function onVideoPlay(i) {
  if (i !== currentIndex.value) return
  player.playing = true
  player.loading = false
  player.failed = false
  if (activeDetail.value?.playUrl) markMediaSuccess(activeDetail.value.playUrl)
  recordHistoryOnce(activeDetail.value)
}
function onVideoPause(i) {
  if (i !== currentIndex.value) return
  player.playing = false
  try { playTracker.pausePlay() } catch (_) {}
}
function onVideoPlaying(i) {
  if (i !== currentIndex.value) return
  player.playing = true
  player.loading = false
  player.failed = false
  if (activeDetail.value?.playUrl) markMediaSuccess(activeDetail.value.playUrl)
  const d = activeDetail.value
  if (d?.id) {
    try { playTracker.beginPlay(d.id, 'single', d.duration || player.duration) } catch (_) {}
  }
}
function onVideoWaiting(i) {
  if (i !== currentIndex.value) return
  if (player.playing || player.loading) player.loading = true
}
function onVideoCanPlay(i) {
  if (i !== currentIndex.value) return
  player.loading = false
  if (activeDetail.value?.playUrl) markMediaSuccess(activeDetail.value.playUrl)
}
function onVideoTime(i) {
  if (i !== currentIndex.value) return
  const v = videoRefs.get(i)
  if (!v) return
  if (!scrub.dragging) player.current = v.currentTime || 0
  if (isFinite(v.duration) && v.duration > 0) player.duration = v.duration
  try { playTracker.progressPlay(v.currentTime || 0, isFinite(v.duration) && v.duration > 0 ? v.duration : player.duration) } catch (_) {}
  enforcePreview(i)
}
function onVideoMeta(i) {
  if (i !== currentIndex.value) return
  const v = videoRefs.get(i)
  if (!v) return
  if (isFinite(v.duration) && v.duration > 0) player.duration = v.duration
  if (pendingSeek.has(i)) {
    const at = pendingSeek.get(i)
    pendingSeek.delete(i)
    try {
      const max = isFinite(v.duration) && v.duration > 0 ? v.duration : at
      v.currentTime = Math.min(at, max)
      player.current = Math.min(at, max)
    } catch (_) {}
  }
}
function onVideoError(i) {
  if (i !== currentIndex.value) return
  const v = videoRefs.get(i)
  const d = activeDetail.value
  player.loading = false
  player.playing = false
  if (!v || !d || v.error?.code === 1) return
  const next = nextMediaCandidate(d.playUrls || [], d.playUrl)
  if (!next || (Number(d.fallbackCount) || 0) >= 2) {
    player.failed = true
    return
  }
  d.fallbackCount = (Number(d.fallbackCount) || 0) + 1
  const at = Number.isFinite(v.currentTime) ? v.currentTime : 0
  playDetailSource(i, d, next, at)
}

function togglePlay() {
  if (player.failed) { retryPlayback(); return }
  if (previewLocked.value && previewLimited.value) return
  const v = videoRefs.get(currentIndex.value)
  if (!v) return
  if (v.paused) {
    player.loading = true
    v.play().catch(() => { player.loading = false; player.playing = false })
  } else {
    v.pause()
  }
}

/* ---------------- 上下滑切条 ---------------- */
const dragging = ref(false)
const dragY = ref(0)
const animating = ref(false)
const dragState = { active: false, startX: 0, startY: 0, moved: false, pointerId: -1 }
let suppressClick = false
let animTimer = null

function goToIndex(next, fromDrag = false) {
  const len = queueItems.value.length
  if (next < 0 || next >= len) return
  pauseAllVideos(next)
  currentIndex.value = next
  setPlayQueueIndex(next)
  dragY.value = 0
  animating.value = true
  clearTimeout(animTimer)
  animTimer = setTimeout(() => { animating.value = false }, 300)
  syncPlayerFromDetail()
  loadDetailForIndex(next)
}

function onStagePointerDown(e) {
  if (e.button !== undefined && e.button !== 0) return
  const target = e.target
  if (target && target.closest && target.closest('button, input, a, .rail, .top-bar, .progress, .comment-bar, .cunzhi-nav')) return
  if (!activeDetail.value?.playUrl && activeView.value?.loading) return
  dragState.active = true
  dragState.moved = false
  dragState.startX = e.clientX
  dragState.startY = e.clientY
  dragState.pointerId = e.pointerId
  dragging.value = true
  dragY.value = 0
  animating.value = false
  try { e.currentTarget.setPointerCapture?.(e.pointerId) } catch (_) {}
}

function onStagePointerMove(e) {
  if (!dragState.active) return
  const dx = e.clientX - dragState.startX
  const dy = e.clientY - dragState.startY
  if (!dragState.moved) {
    if (Math.abs(dy) < 8) return
    if (Math.abs(dx) > Math.abs(dy) * 1.2) return
    dragState.moved = true
  }
  e.preventDefault()
  const limit = stageH.value * 0.9
  dragY.value = Math.max(-limit, Math.min(limit, dy))
}

function onStagePointerUp(e) {
  if (!dragState.active) return
  const wasMove = dragState.moved
  const dy = dragY.value
  dragState.active = false
  dragState.moved = false
  dragging.value = false
  try { e.currentTarget.releasePointerCapture?.(e.pointerId) } catch (_) {}
  if (!wasMove) {
    dragY.value = 0
    return
  }
  suppressClick = true
  setTimeout(() => { suppressClick = false }, 280)
  const threshold = Math.min(120, stageH.value * 0.18)
  let target = currentIndex.value
  const snapBack = () => {
    animating.value = true
    dragY.value = 0
    clearTimeout(animTimer)
    animTimer = setTimeout(() => { animating.value = false }, 300)
  }
  if (dy < -threshold && currentIndex.value >= queueItems.value.length - 1) {
    const from = currentIndex.value
    if (queueSource.value && queueSource.value.hasMore !== false) {
      loadMoreQueue().then((added) => {
        if (currentIndex.value !== from || dragState.active) return
        if (added > 0 && from + 1 < queueItems.value.length) goToIndex(from + 1, true)
        else snapBack()
      })
    } else snapBack()
    return
  }
  if (dy < -threshold && currentIndex.value < queueItems.value.length - 1) target = currentIndex.value + 1
  else if (dy > threshold && currentIndex.value > 0) target = currentIndex.value - 1
  if (target !== currentIndex.value) goToIndex(target, true)
  else snapBack()
}

function onStagePointerCancel() {
  if (!dragState.active) return
  dragState.active = false
  dragState.moved = false
  dragging.value = false
  animating.value = true
  dragY.value = 0
  clearTimeout(animTimer)
  animTimer = setTimeout(() => { animating.value = false }, 300)
}

const trackStyle = computed(() => {
  const h = stageH.value
  return {
    transform: `translate3d(0, ${-currentIndex.value * h + dragY.value}px, 0)`,
    transition: dragging.value || !animating.value ? 'none' : 'transform 0.26s cubic-bezier(0.22, 0.61, 0.36, 1)'
  }
})
// 切条时只给右侧控件、左下作者/标题做渐隐，视频画面保持不动
// 离屏进度 f=0 → 原样；f=1 → opacity 0.4（前段淡得更快）
const SWIPE_ALPHA_DROP = 0.6
const SWIPE_ALPHA_CURVE = 0.65
function slideStyleFor(index) {
  void index
  return { height: `${stageH.value}px` }
}
function overlayFxFor(index) {
  const h = stageH.value || 1
  const dist = Math.abs((index - currentIndex.value) * h + dragY.value)
  const f = Math.min(1, Math.max(0, dist / h))
  const alpha = 1 - SWIPE_ALPHA_DROP * Math.pow(f, SWIPE_ALPHA_CURVE)
  return {
    opacity: `${alpha}`,
    transition: dragging.value || !animating.value
      ? 'none'
      : 'opacity 0.26s cubic-bezier(0.22, 0.61, 0.36, 1)'
  }
}

/* ---------------- 氛围底色（寸止） ---------------- */
const ambientColors = reactive({})
const ambientColor = computed(() => {
  const cover = activeDetail.value?.cover || activeView.value?.item?.cover || ''
  return ambientColors[cover] || '#0b0d12'
})

function ensureAmbient(url) {
  if (!url || ambientColors[url]) return
  const img = new Image()
  img.crossOrigin = 'anonymous'
  img.onload = () => {
    try {
      const canvas = document.createElement('canvas')
      canvas.width = 10
      canvas.height = 10
      const ctx = canvas.getContext('2d')
      const sw = img.naturalWidth || 1
      const sh = img.naturalHeight || 1
      const cw = Math.max(1, sw * 0.1)
      const ch = Math.max(1, sh * 0.1)
      ctx.drawImage(img, (sw - cw) / 2, (sh - ch) / 2, cw, ch, 0, 0, 10, 10)
      const data = ctx.getImageData(0, 0, 10, 10).data
      let r = 0, g = 0, b = 0, count = 0
      for (let i = 0; i < data.length; i += 4) { r += data[i]; g += data[i + 1]; b += data[i + 2]; count++ }
      if (!count) throw new Error('empty')
      r = Math.round((r / count) * 0.42)
      g = Math.round((g / count) * 0.42)
      b = Math.round((b / count) * 0.42)
      ambientColors[url] = `rgb(${r}, ${g}, ${b})`
    } catch (_) {
      ambientColors[url] = '#0b0d12'
    }
  }
  img.onerror = () => { ambientColors[url] = '#0b0d12' }
  img.src = url
}

const cunzhiFrameStyle = computed(() => {
  if (!cunzhiMode.value) return {}
  const w = Number(activeDetail.value?.width) || 1080
  const h = Number(activeDetail.value?.height) || 1920
  const ratio = w / h
  const frameHeight = stageW.value * (h / w)
  // 明显宽于 9:16（含横屏）=> 垂直居中；否则底边贴进度条上沿
  if (ratio > 9 / 16 + 0.005) {
    return {
      width: '100%',
      height: `${Math.round(frameHeight)}px`,
      left: '0',
      top: '50%',
      transform: 'translateY(-50%)',
      bottom: 'auto'
    }
  }
  return {
    width: '100%',
    height: `${Math.round(frameHeight)}px`,
    left: '0',
    top: 'auto',
    transform: 'none',
    bottom: '0px'
  }
})

/* ---------------- 进度条拖动（1:1 复刻首页推荐 VideoSlide 的手势与状态机） ---------------- */
const scrub = reactive({
  active: false,
  moved: false,
  dragging: false,
  startX: 0,
  startTime: 0,
  previewTime: 0
})
let wasPlayingBeforeScrub = false
let scrubMoveTimer = null
const scrubEl = ref(null)

function onScrubDown(e) {
  e.stopPropagation()
  const v = videoRefs.get(currentIndex.value)
  scrub.active = true
  scrub.moved = false
  scrub.startX = e.clientX
  scrub.startTime = (v && Number.isFinite(v.currentTime) ? v.currentTime : player.current) || 0
  scrub.previewTime = scrub.startTime
  wasPlayingBeforeScrub = !!player.playing
  try { e.currentTarget.setPointerCapture?.(e.pointerId) } catch (_) {}
}
function onScrubMove(e) {
  e.stopPropagation()
  if (!scrub.active) return
  const el = scrubEl.value
  if (!el) return
  const dx = e.clientX - scrub.startX
  if (!scrub.moved && Math.abs(dx) < 3) return
  if (!scrub.moved) {
    scrub.moved = true
    scrub.dragging = true
    clearTimeout(scrubMoveTimer)
    scrubMoveTimer = null
    const v = videoRefs.get(currentIndex.value)
    if (v && !v.paused) {
      try { v.pause() } catch (_) {}
    }
  }
  const rect = el.getBoundingClientRect()
  const d = displayDuration()
  if (!rect.width || !d) return
  const target = Math.min(d, Math.max(0, scrub.startTime + (dx / rect.width) * d))
  scrub.previewTime = target
  player.current = target
}
function onScrubUp(e) {
  e.stopPropagation()
  if (!scrub.active) return
  scrub.active = false
  if (!scrub.moved) return
  scrub.moved = false
  const v = videoRefs.get(currentIndex.value)
  const target = scrub.previewTime
  player.current = target
  if (v) {
    try { v.currentTime = target } catch (_) {}
    const p = v.play()
    if (p && p.catch) p.catch(() => {})
  }
  clearTimeout(scrubMoveTimer)
  scrubMoveTimer = setTimeout(() => { scrub.dragging = false }, 1000)
}

/* ---------------- 点击 / 双击点赞 ---------------- */
let singleTapTimer = null
let lastTapTime = 0
let lastTapX = 0
let lastTapY = 0
const loveBursts = ref([])
let burstSeq = 0
let likeSeq = 0
let likeBusy = false

function onStageClick(e) {
  if (suppressClick || commentsOpen.value) return
  const now = Date.now()
  if (now - lastTapTime < 230 && Math.abs(e.clientX - lastTapX) < 70 && Math.abs(e.clientY - lastTapY) < 70) {
    clearTimeout(singleTapTimer)
    singleTapTimer = null
    lastTapTime = 0
    doubleLike(e)
    return
  }
  lastTapTime = now
  lastTapX = e.clientX
  lastTapY = e.clientY
  clearTimeout(singleTapTimer)
  singleTapTimer = setTimeout(() => {
    singleTapTimer = null
    togglePlay()
  }, 220)
}

function spawnLove(e) {
  const root = rootEl.value
  if (!root) return
  const rect = root.getBoundingClientRect()
  const id = ++burstSeq
  const side = Math.random() < 0.5 ? 'left' : 'right'
  loveBursts.value.push({
    id,
    side,
    left: e.clientX - rect.left - 45,
    top: e.clientY - rect.top - 90
  })
  setTimeout(() => { loveBursts.value = loveBursts.value.filter(x => x.id !== id) }, 1100)
}

function updateActiveDetail(patch) {
  const view = activeView.value
  if (!view) return
  if (cache[view.key]?.data) Object.assign(cache[view.key].data, patch)
}

function applyLike(next) {
  const d = activeDetail.value
  if (!d || next === d.liked || likeBusy) return
  const prevLiked = d.liked
  const prevCount = d.likeCount
  d.liked = next
  d.likeCount = Math.max(0, d.likeCount + (next ? 1 : -1))
  const seq = ++likeSeq
  likeBusy = true
  const id = d.id
  const req = next ? videoApi.like(id) : videoApi.unlike(id)
  req.then((res) => {
    if (seq !== likeSeq) return
    const cur = cache[activeView.value?.key]?.data
    if (cur && String(cur.id) === String(id)) {
      if (res && res.like_count !== undefined) cur.likeCount = Math.max(0, Number(res.like_count) || 0)
      if (res && res.liked !== undefined) cur.liked = Number(res.liked) === 1 || res.liked === true
    }
  }).catch((err) => {
    if (seq !== likeSeq) return
    const cur = cache[activeView.value?.key]?.data
    if (cur && String(cur.id) === String(id)) {
      cur.liked = prevLiked
      cur.likeCount = prevCount
    }
    showToast(err?.message || '点赞失败，请重试')
  }).finally(() => { likeBusy = false })
}

function doubleLike(e) {
  spawnLove(e)
  popLikeHeart()
  if (!auth.isLogin) { showToast('请先登录'); return }
  if (activeDetail.value && !activeDetail.value.liked) applyLike(true)
}

function toggleLike() {
  popLikeHeart()
  if (!auth.isLogin) { showToast('请先登录'); return }
  if (activeDetail.value) applyLike(!activeDetail.value.liked)
}

let favBusy = false
let followBusy = false
function toggleFavorite() {
  const d = activeDetail.value
  if (!d || favBusy) return
  if (!auth.isLogin) { showToast('请先登录'); return }
  const prevFav = d.favorited
  const prevCount = d.collectCount
  const next = !prevFav
  d.favorited = next
  d.collectCount = Math.max(0, prevCount + (next ? 1 : -1))
  favBusy = true
  videoApi.favorite(d.id).then((res) => {
    const cur = cache[activeView.value?.key]?.data
    if (!cur || String(cur.id) !== String(d.id)) return
    if (res && res.collect_count !== undefined) cur.collectCount = Math.max(0, Number(res.collect_count) || 0)
    if (res && res.favorited !== undefined) cur.favorited = Number(res.favorited) === 1 || res.favorited === true
    showToast(cur.favorited ? '已收藏' : '已取消收藏')
  }).catch((err) => {
    const cur = cache[activeView.value?.key]?.data
    if (cur && String(cur.id) === String(d.id)) {
      cur.favorited = prevFav
      cur.collectCount = prevCount
    }
    showToast(err?.message || '操作失败，请重试')
  }).finally(() => { favBusy = false })
}

function toggleFollow() {
  const d = activeDetail.value
  if (!d || !d.authorId || followBusy) return
  if (!auth.isLogin) { showToast('请先登录'); return }
  const prev = d.followed
  d.followed = !prev
  followBusy = true
  const req = d.followed ? userApi.follow(d.authorId) : userApi.unfollow(d.authorId)
  req.then((res) => {
    const cur = cache[activeView.value?.key]?.data
    if (!cur || String(cur.id) !== String(d.id)) return
    if (res && res.following !== undefined) cur.followed = Number(res.following) === 1 || res.following === true
    showToast(cur.followed ? '已关注' : '已取消关注')
  }).catch((err) => {
    const cur = cache[activeView.value?.key]?.data
    if (cur && String(cur.id) === String(d.id)) {
      cur.followed = prev
      showToast(err?.message || '操作失败，请重试')
    }
  }).finally(() => { followBusy = false })
}

async function shareCurrent() {
  if (!activeDetail.value) return
  shareOpen.value = true
}
async function onShared() {
  const d = activeDetail.value
  if (!d) return
  // 游客只复制链接，不参与分享计数
  if (!auth.isLogin) return
  const videoId = d.id
  const prevCount = Number(d.shareCount) || 0
  const cur = cache[activeView.value?.key]?.data
  if (cur && String(cur.id) === String(videoId)) cur.shareCount = prevCount + 1
  try {
    const res = await videoApi.share(videoId)
    const cur2 = cache[activeView.value?.key]?.data
    if (cur2 && String(cur2.id) === String(videoId) && res && res.share_count !== undefined) {
      cur2.shareCount = Math.max(0, Number(res.share_count) || 0)
    }
  } catch (_) {
    const cur3 = cache[activeView.value?.key]?.data
    if (cur3 && String(cur3.id) === String(videoId)) {
      cur3.shareCount = prevCount
    }
  }
}
function onShareDislike() {
  if (currentIndex.value < queueItems.value.length - 1) goToIndex(currentIndex.value + 1)
}
function searchAction() {
  const kw = String(keyword.value || '').trim()
  if (!kw) {
    showToast('请输入搜索内容')
    return
  }
  router.push({ path: '/search', query: { keyword: kw } })
}
function openReport() { showToast('举报功能下一步接入') }
function openAuthor() {
  const d = activeDetail.value
  if (d?.authorId) router.push(`/user/${d.authorId}`)
}

const commentsOpen = ref(false)
const commentDragY = ref(0)
const commentDragging = ref(false)
const commentClosing = ref(false)
const commentExpanded = ref(false)
let commentCloseTimer = null
function currentCommentVideoEl() {
  return videoRefs.get(currentIndex.value) || null
}
function resetCommentVideoStyle() {
  const v = currentCommentVideoEl()
  if (!v) return
  v.style.removeProperty('height')
  v.style.removeProperty('transition-duration')
}
function onCommentDragMove(dy) {
  if (!commentsOpen.value) return
  const v = currentCommentVideoEl()
  if (!v) return
  if (commentClosing.value) {
    clearTimeout(commentCloseTimer)
    commentClosing.value = false
  }
  const d = Math.max(0, Number(dy) || 0)
  v.style.setProperty('transition-duration', '0ms', 'important')
  v.style.setProperty('height', `calc(30dvh + ${d}px)`, 'important')
}
function onCommentDragEnd(payload = {}) {
  const isClose = !!payload.isClose
  const v = currentCommentVideoEl()
  if (v) {
    v.style.setProperty('transition-duration', '300ms', 'important')
    if (isClose) v.style.setProperty('height', '100%', 'important')
    else v.style.removeProperty('height')
  }
  commentDragging.value = false
  commentDragY.value = 0
  // 拖动关闭由 CommentSheet 滑完 250ms 后发 update:modelValue(false)，再由 commentsOpen watch 收尾，避免闪回
}
function onCommentExpand(val) {
  commentExpanded.value = !!val
}
const shareOpen = ref(false)
const shareUrl = computed(() => activeDetail.value ? `${window.location.origin}/play/${activeDetail.value.id}` : '')
function openComments() {
  if (!auth.isLogin) { showToast('请先登录后再评论'); return }
  commentsOpen.value = true
}
function onCommentCount(total) {
  updateActiveDetail({ commentCount: Number(total) || 0 })
}

function applyMutedToVideos(val) {
  videoRefs.forEach(v => {
    try {
      v.muted = !!val
      if (!val) v.volume = 1
    } catch (_) {}
  })
}
// 与推荐页 VideoSlide 保持一致：解除静音后按钮直接隐藏，不再提供静音切换
function unmute() {
  muted.value = false
  applyMutedToVideos(false)
  const v = videoRefs.get(currentIndex.value)
  if (v) {
    try {
      v.muted = false
      v.volume = 1
    } catch (_) {}
  }
}
watch(muted, (val) => {
  applyMutedToVideos(val)
})

/* ---------------- Toast ---------------- */
const toastMsg = ref('')
let toastTimer = null
function showToast(msg) {
  if (!msg) return
  toastMsg.value = msg
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toastMsg.value = '' }, 2000)
}

/* ---------------- 返回与底部 TAB ---------------- */
function goBack() {
  const back = String(window.history.state?.back || '')
  const kw = String(route.query.keyword || '').trim()
  // 从搜索关键词结果点进来的：上一页就是搜索页，直接原路返回恢复结果与滚动位置
  if (back.startsWith('/search')) {
    router.back()
    return
  }
  // 直接打开/刷新过播放页导致 history 丢失上一页时，带关键词的仍回搜索结果
  if (kw) {
    const query = { keyword: kw }
    const sec = String(route.query.section || '').trim()
    if (sec) query.section = sec
    router.replace({ path: '/search', query })
    return
  }
  if (window.history.length > 1) router.back()
  else router.push(cunzhiMode.value ? '/resource' : '/profile')
}

function lockAction() {
  if (!auth.isLogin) router.push({ name: 'login', query: { redirect: route.fullPath } })
  else router.push('/vip')
}
function retryActiveDetail() {
  loadDetailForIndex(currentIndex.value, true)
}

function goSearchKeyword() {
  if (!keyword.value) return
  router.push({ path: '/search', query: { keyword: keyword.value } })
}

/* ---------------- 监听与生命周期 ---------------- */
watch(currentIndex, (idx) => {
  try { playTracker.endPlay() } catch (_) {}
  shareOpen.value = false
  previewLocked.value = false
  previewTip.value = ''
  needRecharge.value = false
  loadDetailForIndex(idx)
  if (idx - 1 >= 0) loadDetailForIndex(idx - 1)
  if (idx + 1 < queueItems.value.length) loadDetailForIndex(idx + 1)
  maybeLoadMoreQueue(idx)
})

watch(() => activeView.value?.data?.cover, (cover) => {
  if (cunzhiMode.value && cover) ensureAmbient(cover)
}, { immediate: true })

watch(() => (activeView.value?.key || '') + '||' + (activeDetail.value?.playUrl || ''), () => {
  if (!activeDetail.value?.playUrl) return
  syncPlayerFromDetail()
  startPlayback()
})

watch(() => route.params.id, (id, old) => {
  if (!id || id === old) return
  initQueue()
  cache && Object.keys(cache).forEach(k => delete cache[k])
  const idx = currentIndex.value
  loadDetailForIndex(idx)
  if (idx - 1 >= 0) loadDetailForIndex(idx - 1)
  if (idx + 1 < queueItems.value.length) loadDetailForIndex(idx + 1)
  maybeLoadMoreQueue(idx)
})

watch(() => route.query.keyword, () => { keyword.value = '' })

watch(commentsOpen, (open, prevOpen) => {
  clearTimeout(commentCloseTimer)
  commentDragY.value = 0
  commentDragging.value = false
  if (open) {
    commentClosing.value = false
    resetCommentVideoStyle()
  } else {
    commentExpanded.value = false
    if (prevOpen) {
      commentClosing.value = true
      commentCloseTimer = setTimeout(() => { commentClosing.value = false }, 320)
    } else {
      commentClosing.value = false
    }
  }
  nextTick(() => {
    measureStage()
    if (open) {
      const v = videoRefs.get(currentIndex.value)
      if (v && v.paused) v.play().catch(() => {})
    }
  })
})
watch(commentClosing, (closing) => {
  if (!closing) resetCommentVideoStyle()
})

onMounted(async () => {
  initQueue()
  ensureAccess()
  measureStage()
  if (stageWrapEl.value && 'ResizeObserver' in window) {
    resizeObserver = new ResizeObserver(() => measureStage())
    resizeObserver.observe(stageWrapEl.value)
  }
  window.addEventListener('resize', measureStage)
  loadDetailForIndex(currentIndex.value)
  if (currentIndex.value - 1 >= 0) loadDetailForIndex(currentIndex.value - 1)
  if (currentIndex.value + 1 < queueItems.value.length) loadDetailForIndex(currentIndex.value + 1)
  if (cunzhiMode.value && queueItems.value[currentIndex.value]?.cover) {
    ensureAmbient(queueItems.value[currentIndex.value].cover)
  }
})

onBeforeUnmount(() => {
  try { playTracker.endPlay() } catch (_) {}
  clearTimeout(singleTapTimer)
  clearTimeout(commentCloseTimer)
  clearTimeout(toastTimer)
  clearTimeout(animTimer)
  clearTimeout(scrubMoveTimer)
  window.removeEventListener('resize', measureStage)
  if (resizeObserver) resizeObserver.disconnect()
  videoRefs.forEach(v => { try { v.pause() } catch (_) {} })
  videoRefs.clear()
})
</script>

<template>
  <div
    ref="rootEl"
    class="single-video"
    :class="{
      'cunzhi-mode': cunzhiMode,
      'comments-open': commentsOpen,
      'comments-shrink': commentsOpen && !commentClosing,
      'comments-closing': commentClosing,
      'comments-expanded': commentExpanded,
      'comment-dragging': commentDragging
    }"
    :style="{ '--slide-h': stageH + 'px', '--stage-h': stageH + 'px', '--comment-drag-y': commentDragY + 'px' }"
  >
    <div ref="stageWrapEl" class="stage-wrap" :style="cunzhiMode ? { backgroundColor: ambientColor } : {}">
      <div
        class="stage"
        @pointerdown="onStagePointerDown"
        @pointermove="onStagePointerMove"
        @pointerup="onStagePointerUp"
        @pointercancel="onStagePointerCancel"
        @click="onStageClick"
      >
        <!-- 竖向队列轨道 -->
        <div class="slides-track" :style="trackStyle">
          <div
            v-for="view in slideViews"
            :key="view.key"
            class="slide-shell"
            :class="{ current: view.index === currentIndex }"
            :style="slideStyleFor(view.index)"
          >
            <!-- 背景封面 -->
            <!-- 当前视频有播放源时不再铺封面背景，画面高度不够的上下区域保持黑色 -->
            <img
              v-if="(view.item.cover || view.data?.cover) && (cunzhiMode || view.index !== currentIndex || !view.data?.playUrl)"
              class="slide-cover"
              :class="{ cunzhi: cunzhiMode, dim: cunzhiMode, 'short-bottom': isShortVideoItem(view.item) }"
              :src="view.data?.cover || assetUrl(view.item.cover)"
              alt=""
            />
            <!-- 氛围遮罩（寸止） -->
            <div v-if="cunzhiMode" class="ambient-layer"></div>

            <!-- 视频元素：当前与相邻预加载 -->
            <video
              v-if="canRenderVideo(view.index) && view.data?.playUrl"
              :ref="el => setVideoRef(view.index, el)"
              class="slide-video"
              :class="{ cunzhi: cunzhiMode, 'short-bottom': isShortVideoItem(view.item) }"
              :style="view.index === currentIndex && !isShortVideoItem(view.item) ? cunzhiFrameStyle : {}"
              :src="view.data.playUrl"
              :poster="view.data.cover || undefined"
              :muted="muted"
              loop
              playsinline
              webkit-playsinline
              x5-playsinline
              x5-video-player-type="h5-page"
              preload="metadata"
              @play="onVideoPlay(view.index)"
              @playing="onVideoPlaying(view.index)"
              @pause="onVideoPause(view.index)"
              @waiting="onVideoWaiting(view.index)"
              @canplay="onVideoCanPlay(view.index)"
              @loadedmetadata="onVideoMeta(view.index)"
              @durationchange="onVideoMeta(view.index)"
              @timeupdate="onVideoTime(view.index)"
              @error="onVideoError(view.index)"
            ></video>

            <!-- 当前页加载 / 错误 / 锁 -->
            <template v-if="view.index === currentIndex">
              <!-- 矩阵试看到点整屏解锁层（与首页/App 同款口径） -->
              <div v-if="previewLocked && previewLimited" class="preview-gate" @pointerdown.stop @click.stop>
                <div class="pg-box">
                  <p class="pg-title">解锁完整视频</p>
                  <p v-if="forceCharge" class="pg-sub">本视频为强制收费，需支付 {{ unlockPrice }} 金币解锁</p>
                  <p v-else-if="auth.vipEnabled" class="pg-sub">开通VIP 全站视频免费看</p>
                  <p v-else class="pg-sub">金币解锁后可观看完整视频</p>
                  <p v-if="previewTip" class="pg-tip">{{ previewTip }}</p>
                  <div class="pg-actions">
                    <button type="button" class="pg-btn pg-gold" :disabled="gateBusy" @pointerdown.stop @click.stop="onGoldClick">{{ goldLabel }}</button>
                    <button v-if="auth.vipEnabled && !forceCharge" type="button" class="pg-btn pg-red" @pointerdown.stop @click.stop="goMemberCenter">开通会员免费看</button>
                  </div>
                </div>
              </div>
              <div v-if="view.entry?.loading && !view.data?.playUrl" class="center-state">
                <span class="two-dots"><i class="dot dot-blue"></i><i class="dot dot-red"></i></span>
              </div>

              <div v-else-if="view.code === 403" class="center-state lock-state" @pointerdown.stop>
                <div class="lock-badge">
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
                    <rect x="5" y="10" width="14" height="10" rx="2" />
                    <path d="M8 10V7a4 4 0 0 1 8 0v3" />
                  </svg>
                  <span>{{ !auth.isLogin ? '登录后才能观看' : (view.error || '当前内容需要相应权限后观看') }}</span>
                </div>
                <button v-if="!auth.isLogin || auth.vipEnabled" class="lock-action" type="button" @click.stop="lockAction">
                  {{ auth.isLogin ? '去开通会员' : '去登录' }}
                </button>
              </div>

              <div v-else-if="view.entry?.error" class="center-state error-state" @pointerdown.stop>
                <button class="retry-text" type="button" @click.stop="retryActiveDetail">
                  {{ view.code === 404 ? view.error : '视频加载失败，点击重试' }}
                </button>
              </div>

              <div v-else-if="view.data && !view.data.playUrl" class="center-state error-state">
                <span class="retry-text">暂不可播放</span>
              </div>

              <template v-else-if="view.data?.playUrl">
                <div v-if="player.loading" class="center-state" aria-label="加载中">
                  <span class="two-dots"><i class="dot dot-blue"></i><i class="dot dot-red"></i></span>
                </div>
                <div v-else-if="player.failed" class="center-state error-state" @pointerdown.stop>
                  <button class="retry-text" type="button" @click.stop="retryPlayback">视频加载失败，点击重试</button>
                </div>
                <img
                  v-else-if="!player.playing"
                  class="pause-icon"
                  :src="iconPlay"
                  alt=""
                />
              </template>
            </template>

            <!-- 右侧操作栏：跟着各自视频页一起滑动 -->
            <aside v-if="view.data" class="rail" :style="overlayFxFor(view.index)" @pointerdown.stop @click.stop>
              <div class="avatar-ctn">
                <button class="avatar-btn" type="button" aria-label="作者主页" @click="openAuthor">
                  <img v-if="view.data.authorAvatar" class="avatar-img" :src="view.data.authorAvatar" alt="" />
                  <span v-else class="avatar-fallback">{{ (view.data.authorName || '用').slice(0, 1) }}</span>
                </button>
                <button class="follow-options" :class="{ attention: view.data.followed }" type="button" aria-label="关注" @click.stop="toggleFollow">
                  <img class="no" :src="iconAddLight" alt="" />
                  <img class="yes" :src="iconOkRed" alt="" />
                </button>
              </div>

              <button class="rail-btn love" type="button" @pointerdown="popLikeHeart" @click="toggleLike">
                <img class="love-image" :src="view.data.liked ? iconLoved : iconLove" alt="" />
                <span>{{ fmt(view.data.likeCount) }}</span>
              </button>

              <button v-if="auth.commentOpen" class="rail-btn message" type="button" @click="openComments">
                <img class="comment-icon" :src="iconComment" alt="" />
                <span>{{ fmt(view.data.commentCount) }}</span>
              </button>

              <button class="rail-btn collect" type="button" @pointerdown="popFavStar" @click="toggleFavorite">
                <img class="star-icon" :src="view.data.favorited ? iconStarActive : iconStarWhite" alt="" />
                <span>{{ fmt(view.data.collectCount) }}</span>
              </button>

              <button class="rail-btn share" type="button" @pointerdown="popShareBtn" @click="shareCurrent">
                <img class="share-image" :src="iconShare" alt="" />
                <span>{{ fmt(view.data.shareCount) }}</span>
              </button>

              <div class="music-slot">
                <button v-if="muted" class="mute-box" type="button" aria-label="取消静音" @pointerdown.stop @click.stop="unmute">
                  <img class="mute-img" :src="iconMute" alt="" />
                </button>
              </div>
            </aside>

            <!-- 左下信息：跟着各自视频页一起滑动 -->
            <div v-if="view.data" class="bottom-info" :style="overlayFxFor(view.index)" @click.stop>
              <div class="author-line">@{{ view.data.authorName || '未知作者' }}</div>
              <div class="single-title">{{ view.data.title || '未命名视频' }}</div>
            </div>
          </div>
        </div>

        <!-- 双击点赞爱心动画 -->
        <img
          v-for="b in loveBursts"
          :key="b.id"
          class="love-dbclick"
          :class="b.side"
          :src="iconLoved"
          :style="{ left: b.left + 'px', top: b.top + 'px' }"
          alt=""
        />

        <!-- 顶栏：参考长视频详情，返回 + 半透明搜索框（右侧 | 搜索） -->
        <header class="top-bar" @pointerdown.stop @click.stop>
          <button class="back-btn" type="button" aria-label="返回" @click="goBack">
            <svg viewBox="0 0 512 512" width="26" height="26" aria-hidden="true">
              <path d="M328 112L184 256l144 144" fill="none" stroke="#fff" stroke-width="40" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
          </button>
          <form class="search-capsule" @submit.prevent="searchAction">
            <div class="search-left">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
                <circle cx="11" cy="11" r="7" />
                <path d="M20 20l-3.5-3.5" />
              </svg>
              <input
                v-model="keyword"
                class="search-input"
                type="search"
                placeholder="猜你想看的"
                enterkeyhint="search"
                autocomplete="off"
              />
            </div>
            <div class="search-right">
              <span class="search-divider">|</span>
              <button class="search-btn" type="submit">搜索</button>
            </div>
          </form>
        </header>

        <!-- 底部进度条（1:1 复刻首页推荐 VideoSlide：位置 / 状态 / 尺寸一致） -->
        <div
          v-if="!commentsOpen"
          ref="scrubEl"
          class="progress"
          :class="scrub.dragging ? 'move' : (!player.playing ? 'stop' : '')"
          @pointerdown.stop="onScrubDown"
          @pointermove.stop="onScrubMove"
          @pointerup.stop="onScrubUp"
          @pointercancel.stop="onScrubUp"
          @click.stop
        >
          <div v-if="scrub.dragging" class="time">
            <span class="currentTime">{{ fmtTime(currentDisplayTime) }}</span>
            <span class="duration"> / {{ fmtTime(displayDuration()) }}</span>
          </div>
          <template v-if="showProgressDetail">
            <div class="bg"></div>
            <div class="progress-line" :style="{ width: `max(0px, calc(${progressPct}% - 4px))` }"></div>
            <div class="point"></div>
          </template>
        </div>
      </div>
    </div>

    <!-- 底部评论输入条（对齐参考项目 other/VideoDetail：头像 + 提示语 + 图片/@/表情） -->
    <div v-if="auth.commentOpen" class="comment-bar" @pointerdown.stop @click="openComments">
      <div class="comment-box">
        <img v-if="commentAvatar" class="comment-avatar" :src="commentAvatar" alt="" />
        <span v-else class="comment-avatar">{{ (auth.user?.nickname || '游').slice(0, 1) }}</span>
        <span class="comment-hint">善语结善缘，恶言伤人心</span>
        <span class="comment-icons">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <rect x="3" y="4" width="18" height="16" rx="3" />
            <circle cx="8.5" cy="9.5" r="1.5" />
            <path d="M21 16l-5-5-8 8" />
          </svg>
          <span class="c-icon at">@</span>
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="9" />
            <path d="M8 14.5c1 1.4 2.3 2.1 4 2.1s3-.7 4-2.1" />
            <circle cx="9" cy="10" r="1" fill="currentColor" stroke="none" />
            <circle cx="15" cy="10" r="1" fill="currentColor" stroke="none" />
          </svg>
        </span>
      </div>
    </div>

    <CommentSheet
      v-model="commentsOpen"
      :video-id="activeDetail?.id || ''"
      kind="video"
      @count-change="onCommentCount"
      @drag-move="onCommentDragMove"
      @drag-end="onCommentDragEnd"
      @expand-change="onCommentExpand"
    />

    <ShareSheet
      v-model="shareOpen"
      :video-id="activeDetail?.id || ''"
      :title="activeDetail?.title || ''"
      :url="shareUrl"
      @shared="onShared"
      @dislike="onShareDislike"
      @notify="showToast"
    />

    <Transition name="fade">
      <div v-if="toastMsg" class="single-toast">{{ toastMsg }}</div>
    </Transition>
  </div>
</template>

<style scoped>
.single-video {
  position: relative;
  flex: 1;
  min-height: 0;
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  background: #000;
  color: #fff;
  overflow: hidden;
  user-select: none;
  -webkit-tap-highlight-color: transparent;
}
.stage-wrap {
  position: relative;
  flex: 1;
  min-height: 0;
  width: 100%;
  overflow: hidden;
  background: #000;
  transition: flex-basis 0.25s ease, height 0.25s ease;
}
.stage {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: hidden;
  touch-action: none;
  background: transparent;
}
.slides-track {
  position: absolute;
  left: 0;
  top: 0;
  width: 100%;
  will-change: transform;
}
.slide-shell {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: #000;
}
.slide-cover {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
  transform-origin: center;
}
.slide-cover.dim { filter: brightness(0.45); }
.ambient-layer {
  position: absolute;
  inset: 0;
  background: linear-gradient(180deg, rgba(0,0,0,.18), rgba(0,0,0,.34));
  pointer-events: none;
}
.slide-video {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: contain;
  background: transparent;
  display: block;
  z-index: 1;
}
.slide-video.cunzhi {
  inset: auto;
}
/* 短视频板块：与首页短视频一致，竖屏铺满舞台并底边对齐，只裁顶部，不漏出封面 */
.slide-video.short-bottom {
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center bottom;
  transform: none;
}
.slide-cover.short-bottom {
  object-position: center bottom;
}

.center-state {
  position: absolute;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  z-index: 15;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
  text-align: center;
  padding: 0 24px;
  pointer-events: none;
}
.center-state.lock-state,
.center-state.error-state { pointer-events: auto; }
.two-dots { display: inline-flex; align-items: center; gap: 6px; }
.two-dots .dot { width: 8px; height: 8px; border-radius: 50%; animation: dotBounce 1s infinite ease-in-out; }
.two-dots .dot-blue { background: #2F8CFF; animation-delay: -.15s; }
.two-dots .dot-red { background: #FF2C55; }
@keyframes dotBounce { 0%,100% { transform: translateY(-4px); opacity: .5; } 50% { transform: translateY(4px); opacity: 1; } }
.lock-badge {
  display: inline-flex; align-items: center; gap: 6px; color: #fff;
  background: rgba(0,0,0,.55); border: 1px solid rgba(255,255,255,.18);
  border-radius: 999px; padding: 8px 14px; font-size: 13px; backdrop-filter: blur(8px);
}
.lock-action {
  height: 40px; padding: 0 22px; border: 0; border-radius: 20px;
  background: #FF2C55; color: #fff; font-size: 14px; font-weight: 600; cursor: pointer;
}
.retry-text {
  padding: 8px 14px; border: 0; border-radius: 999px;
  background: rgba(0,0,0,.55); color: #fff; font-size: 14px; cursor: pointer;
}
.pause-icon {
  width: 60px;
  height: 60px;
  opacity: 0.3;
  position: absolute;
  left: 0; top: 0; right: 0; bottom: 0;
  margin: auto;
  display: block;
  object-fit: contain;
  pointer-events: none;
  z-index: 6;
  animation: pause-animation 1.1s linear;
}
@keyframes pause-animation {
  0% { opacity: 0; transform: scale(2); }
  10% { opacity: 0.3; transform: scale(1.2); }
  100% { opacity: 0.3; transform: scale(1.2); }
}

/* 双击爱心动画（与首页一致） */
.love-dbclick {
  position: absolute;
  width: 90px;
  height: 90px;
  z-index: 30;
  pointer-events: none;
  will-change: transform, opacity;
}
.love-dbclick.left { animation: loveLeft 1.1s linear; }
.love-dbclick.right { animation: loveRight 1.1s linear; }
@keyframes loveLeft {
  0% { opacity: 0; transform: scale(2.2) rotate(-10deg); }
  10% { opacity: 1; transform: scale(1) rotate(-10deg); }
  15% { opacity: 1; transform: scale(1.2) rotate(-10deg); }
  40% { opacity: 1; transform: scale(1.2) rotate(-10deg); }
  100% { transform: translateY(-12px) scale(2) rotate(-10deg); opacity: 0; }
}
@keyframes loveRight {
  0% { opacity: 0; transform: scale(2.2) rotate(10deg); }
  10% { opacity: 1; transform: scale(1) rotate(10deg); }
  15% { opacity: 1; transform: scale(1.2) rotate(10deg); }
  40% { opacity: 1; transform: scale(1.2) rotate(10deg); }
  100% { transform: translateY(-12px) scale(2) rotate(10deg); opacity: 0; }
}

/* 顶栏（参考 douyin-vue 长视频详情页：半透明搜索框） */
.top-bar {
  position: absolute;
  left: 0; right: 0; top: 8px;
  z-index: 20;
  display: flex;
  align-items: center;
  gap: 15px;
  padding: 0 15px;
  box-sizing: border-box;
  pointer-events: auto;
}
.back-btn {
  width: 28px; height: 32px; flex-shrink: 0; padding: 0; border: 0;
  background: transparent; display: flex; align-items: center; justify-content: center; cursor: pointer;
}
.search-capsule {
  flex: 1; min-width: 0; min-height: 36px;
  padding: 8px; border: 0; border-radius: 8px;
  background: rgba(171, 169, 169, 0.4);
  display: flex; align-items: center; justify-content: space-between;
  box-sizing: border-box; cursor: pointer;
}
.search-left {
  flex: 1; min-width: 0;
  display: flex; align-items: center; gap: 5px;
  color: gainsboro; font-size: 15px; line-height: 1;
}
.search-left svg { flex-shrink: 0; }
.search-input {
  flex: 1; min-width: 0; height: 18px; padding: 0;
  border: 0; outline: none; background: transparent;
  color: #fff; font-size: 15px; line-height: 18px;
  -webkit-appearance: none; appearance: none;
}
.search-input::placeholder { color: gainsboro; opacity: 1; }
.search-input::-webkit-search-cancel-button { display: none; }
.search-right {
  flex-shrink: 0;
  display: flex; align-items: center; gap: 10px;
  margin-left: 8px; font-size: 16px; line-height: 1;
}
.search-divider { color: dimgrey; }
.search-btn {
  padding: 0; border: 0; background: transparent;
  color: #fff; font-size: 16px; line-height: 1; cursor: pointer;
}

/* 右侧操作栏（对齐 App activity_single_video 数值） */
.rail {
  position: absolute;
  right: 10px;
  bottom: 10px;
  z-index: 18;
  display: flex;
  flex-direction: column;
  align-items: center;
  color: #fff;
  pointer-events: auto;
}
.avatar-ctn { position: relative; width: 51px; height: 51px; margin-bottom: 20px; }
.avatar-btn {
  width: 51px; height: 51px; padding: 3px; border: 0; border-radius: 50%;
  background: #fff; overflow: hidden; display: flex; align-items: center; justify-content: center; cursor: pointer;
}
.avatar-img { width: 45px; height: 45px; object-fit: cover; border-radius: 50%; display: block; }
.avatar-fallback { width: 45px; height: 45px; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: #333; color: #fff; font-weight: 700; font-size: 17px; }
.follow-options {
  position: absolute; left: 50%; bottom: -5px; transform: translateX(-50%);
  width: 18px; height: 18px; padding: 0; border: 0; border-radius: 50%; background: #FF2C55;
  display: flex; align-items: center; justify-content: center; cursor: pointer; transition: all .6s;
}
.follow-options img { position: absolute; width: 14px; height: 14px; transition: all 1s; }
.follow-options .yes { opacity: 0; transform: rotate(-180deg); }
.follow-options.attention { background: #fff; }
.follow-options.attention .no { opacity: 0; transform: rotate(180deg); }
.follow-options.attention .yes { opacity: 1; transform: rotate(0deg); }

.rail-btn {
  border: 0; padding: 0; background: transparent; color: #fff;
  display: flex; flex-direction: column; justify-content: center; align-items: center;
  cursor: pointer; filter: drop-shadow(0 1px 3px rgba(0,0,0,.35));
}
.rail-btn span { font-size: 12px; line-height: 1.25; font-weight: 500; margin-top: 2px; }
.rail-btn.love { margin-bottom: 13px; }
.rail-btn.message { margin-bottom: 13px; }
.rail-btn.collect { margin-bottom: 16px; }
.rail-btn.share { margin-bottom: 0; }
.love-image { width: 35px; height: 35px; display: block; will-change: transform; transform-origin: center; backface-visibility: hidden; }
.comment-icon { width: 40px; height: 40px; display: block; }
.star-icon { width: 40px; height: 40px; display: block; will-change: transform; transform-origin: center; backface-visibility: hidden; }
.share-image { width: 48px; height: 48px; padding: 7px; box-sizing: border-box; display: block; object-fit: contain; will-change: transform; transform-origin: center; backface-visibility: hidden; }

.music-slot { width: 45px; height: 45px; flex-shrink: 0; display: flex; align-items: center; justify-content: center; }
.mute-box {
  width: 45px; height: 45px; padding: 0; border: 0; border-radius: 50%;
  background: #fff; display: flex; align-items: center; justify-content: center; overflow: hidden; cursor: pointer;
}
.mute-img { width: 22px; height: 22px; display: block; }

.rail-btn.same-style { margin-top: 20px; }
.same-circle {
  width: 32px; height: 32px; border-radius: 50%; background: rgba(0,0,0,.35);
  display: flex; align-items: center; justify-content: center;
}
.same-circle img { width: 18px; height: 18px; display: block; }

/* 左下信息：对齐推荐页 VideoSlide 的 .desc（left 10 / bottom 10 / width 70% / 作者 18px 700 / 标题 14px） */
.bottom-info {
  position: absolute;
  left: 10px;
  bottom: 10px;
  width: 70%;
  z-index: 18;
  color: #fff;
  text-align: left;
  /* 纯展示文字层不拦截触摸，否则会盖住右下角静音按钮导致点击无效 */
  pointer-events: none;
}
.author-line {
  font-size: 18px;
  font-weight: 700;
  margin-bottom: 10px;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.single-title {
  font-size: 14px;
  line-height: normal;
  color: #fff;
  word-break: break-word;
}

/* 进度条：1:1 复刻首页推荐 VideoSlide 的 .progress（位置 / 状态 / 尺寸 / 拖动反馈一致） */
.progress {
  z-index: 10;
  position: absolute;
  bottom: -1px;
  height: 10px;
  left: 5%;
  width: 90%;
  display: flex;
  align-items: flex-end;
  margin-bottom: 2px;
  cursor: pointer;
  touch-action: none;
  pointer-events: auto;
}
.progress .time {
  position: absolute;
  z-index: 9;
  font-size: 24px;
  bottom: 50px;
  left: 0;
  right: 0;
  color: #fff;
  text-align: center;
  pointer-events: none;
  text-shadow: 0 1px 4px rgba(0, 0, 0, .45);
}
.progress .time .duration { color: darkgray; }
.progress .bg {
  transition: height 0.3s;
  position: absolute;
  width: 100%;
  height: 2px;
  background: #4f4f4f;
  border-radius: 10px;
}
.progress .progress-line {
  transition: height 0.3s;
  height: 2.5px;
  border-radius: 10px 0 0 10px;
  background: #777;
  z-index: 1;
}
.progress .point {
  transition: all 0.2s;
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: gray;
  z-index: 2;
  transform: translate(-1px, 1px);
  flex-shrink: 0;
}
.progress.move .bg {
  height: 10px;
  background: rgb(31, 37, 52);
}
.progress.move .progress-line {
  height: 10px;
  background: rgb(186, 186, 187);
}
.progress.move .point {
  width: 12px;
  height: 12px;
  background: #fff;
}
.progress.stop .bg { height: 4px; }
.progress.stop .progress-line {
  height: 4px;
  background: #fff;
}
.progress.stop .point {
  width: 6px;
  height: 6px;
  background: #fff;
}
/* 相关搜索条 */
.related-search {
  flex-shrink: 0;
  height: 44px;
  margin: 0 12px 8px;
  padding: 0 12px 0 16px;
  border: 0;
  border-radius: 12px;
  background: rgba(255,255,255,.3);
  color: #fff;
  display: flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
  text-align: left;
}
.related-text {
  flex: 1; min-width: 0; font-size: 14px; color: rgba(255,255,255,.95);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.related-arrow { font-size: 20px; color: rgba(255,255,255,.7); line-height: 1; }

/* 底部评论条：高度与底部 Tab 一致（51px + 安全区），视频画面截止在评论条上沿，与推荐页视频截止在 Tab 上沿一致 */
.comment-bar {
  flex-shrink: 0;
  height: calc(51px + env(safe-area-inset-bottom, 0px));
  background: #000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0 10px env(safe-area-inset-bottom, 0px);
  box-sizing: border-box;
  cursor: pointer;
}
.comment-box {
  width: 100%;
  height: 75%;
  padding: 0 10px;
  border-radius: 50px;
  background: rgb(37, 37, 37);
  display: flex;
  align-items: center;
  gap: 10px;
  box-sizing: border-box;
}
.comment-avatar {
  width: 30px;
  height: 30px;
  border-radius: 50%;
  object-fit: cover;
  flex-shrink: 0;
  background: #3a3a3a;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  font-size: 12px;
  font-weight: 600;
}
.comment-hint {
  flex: 1;
  min-width: 0;
  font-size: 14px;
  color: #a5a5a5;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.comment-icons { flex-shrink: 0; display: flex; align-items: center; gap: 15px; margin-left: 4px; color: #d0d0d0; }
.c-icon { display: inline-flex; align-items: center; justify-content: center; }
.c-icon.at { font-size: 22px; line-height: 1; }

/* 评论展开时：对齐参考项目，视频画面按评论区高度实时缩放，底边贴住评论区顶部 */
.single-video.comments-open .top-bar,
.single-video.comments-open .rail,
.single-video.comments-open .bottom-info,
.single-video.comments-open .progress,
.single-video.comments-open .comment-bar,
.single-video.comments-open .related-search {
  opacity: 0;
  pointer-events: none;
}
.single-video.comments-open .stage-wrap { background: #000 !important; }
.single-video.comments-shrink .slide-video,
.single-video.comments-shrink .slide-video.cunzhi,
.single-video.comments-shrink .slide-video.short-bottom {
  top: 0 !important;
  left: 50% !important;
  right: auto !important;
  bottom: auto !important;
  width: auto !important;
  max-width: 100% !important;
  height: 30vh !important;
  height: calc(30dvh + var(--comment-drag-y, 0px)) !important;
  aspect-ratio: auto !important;
  object-fit: contain !important;
  object-position: center !important;
  transform: translateX(-50%) !important;
  transition: height 0.3s ease !important;
}
.single-video.comments-shrink.comments-expanded .slide-video,
.single-video.comments-shrink.comments-expanded .slide-video.cunzhi,
.single-video.comments-shrink.comments-expanded .slide-video.short-bottom {
  height: 9vh !important;
  height: calc(9dvh + var(--comment-drag-y, 0px)) !important;
}
.single-video.comment-dragging .slide-video { transition: none !important; }
.single-video.comments-shrink .slide-cover,
.single-video.comments-closing .slide-cover {
  top: 0;
  left: 50%;
  width: auto;
  max-width: 100%;
  height: 30vh;
  height: calc(30dvh + var(--comment-drag-y, 0px));
  object-fit: contain;
  object-position: center;
  transform: translateX(-50%);
  background: #000;
  transition: height 0.3s ease;
}
.single-video.comments-shrink.comments-expanded .slide-cover {
  height: 9vh;
  height: calc(9dvh + var(--comment-drag-y, 0px));
}
.single-video.comments-closing .slide-video,
.single-video.comments-closing .slide-video.cunzhi,
.single-video.comments-closing .slide-video.short-bottom {
  top: 0 !important;
  left: 50% !important;
  right: auto !important;
  bottom: auto !important;
  width: auto !important;
  max-width: 100% !important;
  height: 100% !important;
  aspect-ratio: auto !important;
  object-fit: contain !important;
  object-position: center !important;
  transform: translateX(-50%) !important;
  transition: height 0.3s ease !important;
}
.single-video.comments-closing .slide-cover {
  height: 100%;
  transition: height 0.3s ease;
}

.single-toast {
  position: fixed;
  left: 50%;
  bottom: 120px;
  transform: translateX(-50%);
  z-index: 60;
  max-width: 80%;
  padding: 10px 18px;
  border-radius: 20px;
  background: rgba(0,0,0,.82);
  color: #fff;
  font-size: 13px;
  text-align: center;
  pointer-events: none;
}
.fade-enter-active, .fade-leave-active { transition: opacity .18s; }
.fade-enter-from, .fade-leave-to { opacity: 0; }

/* 矩阵试看到点解锁层（与首页 VideoSlide 同款） */
.preview-gate {
  position: absolute;
  inset: 0;
  z-index: 40;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.55);
  touch-action: pan-y;
  -webkit-user-select: none;
  user-select: none;
}
.pg-box { width: 100%; max-width: 340px; padding: 0 20px; box-sizing: border-box; text-align: center; }
.pg-title { margin: 0; color: #fff; font-size: 22px; font-weight: 700; line-height: 1.35; letter-spacing: 0.5px; text-shadow: 0 1px 8px rgba(0, 0, 0, 0.45); }
.pg-sub { margin: 8px 0 0; color: rgba(255, 255, 255, 0.82); font-size: 13px; line-height: 1.5; }
.pg-tip { margin: 10px 0 0; color: #FFB4B4; font-size: 12.5px; line-height: 1.5; }
.pg-actions { display: flex; align-items: center; justify-content: center; gap: 10px; margin-top: 18px; }
.pg-btn { flex: 1 1 0; min-width: 0; max-width: 150px; height: 36px; padding: 0 8px; box-sizing: border-box; border: 0; border-radius: 999px; font-family: inherit; font-size: 13px; font-weight: 700; line-height: 36px; text-align: center; white-space: nowrap; cursor: pointer; -webkit-tap-highlight-color: transparent; }
.pg-btn:disabled { opacity: 0.65; cursor: default; }
.pg-gold { background: #FFD84D; color: #1A1A1A; }
.pg-red { background: #FF2C55; color: #fff; }
</style>
