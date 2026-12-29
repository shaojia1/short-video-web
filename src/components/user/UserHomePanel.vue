<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { contentApi, userApi } from '@/api'
import { useAuthStore } from '@/stores/auth'
import { assetUrl } from '@/utils/request'
import { collectPlayCandidates } from '@/utils/mediaFallback'
import { formatCount } from '@/utils/format'
import {
  getCachedUserHome,
  loadUserHomeData,
  cacheUserHomeData,
  preloadUserHomeImages,
  patchCachedUserHomeUser
} from '@/utils/userHomePreload'
import AppIcon from '@/components/AppIcon.vue'
import CreatorBadge from '@/components/CreatorBadge.vue'
import VerticalFeed from '@/components/home/VerticalFeed.vue'
import CommentSheet from '@/components/CommentSheet.vue'

const props = defineProps({
  userId: { type: [String, Number], default: '' },
  embedded: { type: Boolean, default: false }
})
const emit = defineEmits(['back'])

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()

const TAB_LABELS = {
  work: '作品',
  daily: '日常',
  favorite: '收藏',
  like: '喜欢'
}
const DEFAULT_TABS = [
  { key: 'work', visible: true, reason: '' },
  { key: 'daily', visible: true, reason: '' },
  { key: 'favorite', visible: true, reason: '' },
  { key: 'like', visible: true, reason: '' }
]

const loading = ref(true)
const error = ref('')
const notFound = ref(false)
const user = ref(null)
const tabs = ref([])
const activeTab = ref('work')
const following = ref(false)
const followBusy = ref(false)
const moreOpen = ref(false)
const blacklistBusy = ref(false)
const unfollowOpen = ref(false)
const scrollRef = ref(null)
const rootEl = ref(null)
const viewerItem = ref(null)
const viewerIndex = ref(0)
const viewerTabKey = ref('work')
const viewerCommentOpen = ref(false)
const viewerCommentDragY = ref(0)
const viewerCommentDragging = ref(false)
const viewerCommentClosing = ref(false)
const viewerCommentExpanded = ref(false)
const viewerFeedRef = ref(null)
let viewerCommentCloseTimer = null
function onViewerCommentDragMove(dy) {
  viewerFeedRef.value?.setCommentDrag?.(dy)
}
function onViewerCommentDragEnd({ isClose } = {}) {
  viewerFeedRef.value?.endCommentDrag?.(!!isClose)
  viewerCommentDragging.value = false
  viewerCommentDragY.value = 0
  // 拖动关闭由 CommentSheet 滑完 250ms 后自己发关闭，这里不提前改 viewerCommentOpen，避免闪回
}
function onViewerCommentExpand(v) {
  viewerCommentExpanded.value = !!v
}
watch(viewerCommentOpen, (v) => {
  if (viewerCommentCloseTimer) { clearTimeout(viewerCommentCloseTimer); viewerCommentCloseTimer = null }
  if (v) {
    viewerCommentClosing.value = false
    viewerCommentDragging.value = false
    viewerCommentDragY.value = 0
    viewerCommentExpanded.value = false
    return
  }
  viewerCommentDragging.value = false
  viewerCommentDragY.value = 0
  if (viewerCommentClosing.value) return
  viewerCommentClosing.value = true
  viewerCommentCloseTimer = setTimeout(() => {
    viewerCommentClosing.value = false
    viewerCommentExpanded.value = false
    viewerCommentCloseTimer = null
  }, 320)
})
const viewerSwipeDx = ref(0)
const viewerSwipeDragging = ref(false)
const viewerSwipeStyle = computed(() => ({
  transform: viewerSwipeDx.value ? `translate3d(${viewerSwipeDx.value}px, 0, 0)` : '',
  transition: viewerSwipeDragging.value ? 'none' : 'transform 0.18s cubic-bezier(.22,.61,.36,1)'
}))
const viewerCommentAvatar = computed(() => {
  const raw = auth.user?.avatar || auth.user?.avatar_url || ''
  return assetUrl(String(raw || ''))
})
const access = ref(null)
const accessLoaded = ref(false)
const toast = ref('')
let toastTimer = null

/* ---------------- 他人主页下拉弹性回弹 ---------------- */
const PULL_MAX = 112
let pullScrollEl = null
let pullTouchId = null
let pullStartY = 0
let pullLastY = 0
let pullLastTime = 0
let pullVelocity = 0
let pullValue = 0
let pullDragging = false
let pullSpringRaf = 0
let pullSpringRunning = false

function pullDamp(dy) {
  if (dy <= 0) return 0
  if (dy <= 80) return dy * 0.52
  return 41.6 + (PULL_MAX - 41.6) * (1 - Math.exp(-(dy - 80) / 150))
}

function applyPull(value) {
  if (!pullScrollEl) return
  const v = Math.max(-4, Math.min(PULL_MAX, Number(value) || 0))
  pullScrollEl.style.setProperty('--pull', `${v.toFixed(2)}px`)
}

function stopPullSpring() {
  pullSpringRunning = false
  if (pullSpringRaf) {
    cancelAnimationFrame(pullSpringRaf)
    pullSpringRaf = 0
  }
}

function resetPull() {
  stopPullSpring()
  pullTouchId = null
  pullDragging = false
  pullValue = 0
  pullVelocity = 0
  applyPull(0)
}

function startPullSpring(initialVelocity = 0) {
  if (!pullScrollEl || !pullScrollEl.isConnected) return
  stopPullSpring()
  let x = pullValue
  let v = Math.max(-900, Math.min(900, Number(initialVelocity) || 0))
  let last = performance.now()
  pullSpringRunning = true
  const step = (now) => {
    if (!pullSpringRunning || !pullScrollEl || !pullScrollEl.isConnected) {
      pullSpringRunning = false
      pullSpringRaf = 0
      return
    }
    const dt = Math.min(0.032, Math.max(0.001, (now - last) / 1000))
    last = now
    const k = 105
    const c = 17
    const a = -k * x - c * v
    v += a * dt
    x += v * dt
    if (x <= 0) {
      pullValue = 0
      applyPull(0)
      pullSpringRunning = false
      pullSpringRaf = 0
      return
    }
    if (Math.abs(x) < 0.25 && Math.abs(v) < 3) {
      pullValue = 0
      applyPull(0)
      pullSpringRunning = false
      pullSpringRaf = 0
      return
    }
    pullValue = x
    applyPull(x)
    pullSpringRaf = requestAnimationFrame(step)
  }
  pullSpringRaf = requestAnimationFrame(step)
}

function onPullTouchStart(e) {
  if (!e.touches || e.touches.length !== 1) {
    resetPull()
    return
  }
  const target = e.target
  const sc = target && typeof target.closest === 'function' ? target.closest('.uh-scroll') : null
  if (!sc || !rootEl.value?.contains(sc)) return
  if (sc.scrollTop > 0.5) return
  stopPullSpring()
  pullScrollEl = sc
  pullTouchId = e.touches[0].identifier
  pullStartY = e.touches[0].clientY
  pullLastY = pullStartY
  pullLastTime = performance.now()
  pullVelocity = 0
  pullDragging = false
  if (pullValue !== 0) {
    pullValue = 0
    applyPull(0)
  }
}

function onPullTouchMove(e) {
  if (pullTouchId === null || !pullScrollEl || !pullScrollEl.isConnected) return
  if (!e.touches || e.touches.length !== 1) return
  let touch = null
  for (let i = 0; i < e.touches.length; i += 1) {
    if (e.touches[i].identifier === pullTouchId) {
      touch = e.touches[i]
      break
    }
  }
  if (!touch) return
  const dy = touch.clientY - pullStartY
  if (!pullDragging) {
    if (pullScrollEl.scrollTop > 0.5) {
      pullTouchId = null
      return
    }
    if (dy <= 0 || dy < 5) return
    pullDragging = true
    pullLastY = touch.clientY
    pullLastTime = performance.now()
    pullVelocity = 0
  }
  if (dy <= 0) {
    pullDragging = false
    pullValue = 0
    applyPull(0)
    return
  }
  if (e.cancelable) e.preventDefault()
  const now = performance.now()
  const dt = Math.max(1, now - pullLastTime)
  const nextVelocity = ((touch.clientY - pullLastY) / dt) * 1000
  pullVelocity = Math.max(-2200, Math.min(2200, nextVelocity))
  pullLastY = touch.clientY
  pullLastTime = now
  pullValue = pullDamp(dy)
  applyPull(pullValue)
}

function onPullTouchEnd(e) {
  if (pullTouchId === null) return
  if (e.touches && e.touches.length) {
    for (let i = 0; i < e.touches.length; i += 1) {
      if (e.touches[i].identifier === pullTouchId) return
    }
  }
  const shouldSpring = pullDragging || pullValue > 0.5
  pullTouchId = null
  pullDragging = false
  if (!shouldSpring) {
    pullValue = 0
    applyPull(0)
    return
  }
  const idle = performance.now() - pullLastTime
  const releaseV = idle > 120 ? 0 : Math.max(-900, Math.min(900, pullVelocity * 0.65))
  startPullSpring(releaseV)
}

function bindPullListeners() {
  const el = rootEl.value
  if (!el) return
  el.addEventListener('touchstart', onPullTouchStart, { passive: true })
  el.addEventListener('touchmove', onPullTouchMove, { passive: false })
  el.addEventListener('touchend', onPullTouchEnd, { passive: true })
  el.addEventListener('touchcancel', onPullTouchEnd, { passive: true })
}

function unbindPullListeners() {
  const el = rootEl.value
  if (!el) return
  el.removeEventListener('touchstart', onPullTouchStart)
  el.removeEventListener('touchmove', onPullTouchMove)
  el.removeEventListener('touchend', onPullTouchEnd)
  el.removeEventListener('touchcancel', onPullTouchEnd)
}

// 他人主页「作品」是 sv_video kind=1（推荐流内容），受 feed 矩阵约束；缺格也按关闭处理（fail-closed）
const feedBlocked = computed(() => {
  const data = access.value
  if (!data) return true
  const level = data.my_level ?? (auth.isLogin ? -1 : 0)
  const entry = data.matrix?.[String(level)]?.feed
  return !entry || Number(entry.allow) !== 1
})
const feedGateText = computed(() => {
  if (!auth.isLogin) return '登录后才能查看该用户的作品'
  return '需要开通会员才能查看该用户的作品'
})
function feedGateAction() {
  if (!auth.isLogin) router.push({ name: 'login', query: { redirect: route.fullPath } })
  else router.push('/vip')
}
const feedPreviewSeconds = computed(() => {
  const data = access.value
  if (!data) return 0
  const levelRaw = data.my_level ?? (auth.isLogin ? -1 : 0)
  if (auth.isLogin && Number(levelRaw) > 0) return 0
  const entry = data.matrix?.[String(levelRaw)]?.feed
  if (!entry || Number(entry.allow) !== 1) return 0
  return Math.max(0, Number(entry.max_seconds) || 0)
})
// VIP 遇到「强制收费」视频仍要拦截试看，至少拦 1 秒
const feedForcePreviewSeconds = computed(() => {
  const data = access.value
  if (!data) return 1
  const levelRaw = data.my_level ?? (auth.isLogin ? -1 : 0)
  const own = data.matrix?.[String(levelRaw)]?.feed
  const ownMax = (own && Number(own.allow) === 1) ? Math.max(0, Number(own.max_seconds) || 0) : 0
  if (ownMax > 0) return ownMax
  let fallback = 0
  Object.keys(data.matrix || {}).forEach((k) => {
    const e = data.matrix[k]?.feed
    if (e && Number(e.allow) === 1) fallback = Math.max(fallback, Math.max(0, Number(e.max_seconds) || 0))
  })
  return fallback > 0 ? fallback : 1
})
async function loadAccess() {
  try {
    access.value = await contentApi.access()
  } catch (_) {
    access.value = null
  } finally {
    accessLoaded.value = true
  }
}

function makeState() {
  return {
    items: [],
    page: 2,
    hasMore: true,
    loaded: false,
    loading: false,
    error: '',
    privacy: false,
    privacyText: ''
  }
}
const tabStates = reactive({
  work: makeState(),
  daily: makeState(),
  favorite: makeState(),
  like: makeState()
})

const uid = computed(() => props.userId || route.params.id || '')
const isSelf = computed(() => !!auth.user && !!user.value && Number(auth.user.id) === Number(user.value.id))
const activeState = computed(() => tabStates[activeTab.value] || makeState())
const viewerItems = computed(() => tabStates[viewerTabKey.value]?.items || [])
const avatarSrc = computed(() => assetUrl(user.value?.avatar || ''))
const coverSrc = computed(() => assetUrl(user.value?.cover || ''))
const avatarLetter = computed(() => (user.value?.nickname || '用').trim().slice(0, 1) || '用')
const isCreator = computed(() => Number(user.value?.is_creator) === 1)
const idText = computed(() => {
  const u = user.value
  if (!u) return ''
  if (u.short_no) return `短剧号：${u.short_no}`
  if (u.user_no) return `ID: ${u.user_no}`
  return `ID: ${u.id || ''}`
})
const bioText = computed(() => String(user.value?.bio || '').trim())
const regionText = computed(() => String(user.value?.region_text || '').trim())
// 他人主页地区展示省级简称：云南省 昆明市 -> 云南；未选择地区显示「未知」
const regionShort = computed(() => {
  const raw = regionText.value
  if (!raw) return '未知'
  const first = raw.split(/\s+/)[0] || raw
  return first.replace(/(?:壮族自治区|回族自治区|维吾尔自治区|特别行政区|自治区|省|市)$/, '') || first
})
// 性别：后端只在 1男/2女 时下发，未设置或用户选择「不展示」均为空
const genderText = computed(() => {
  const g = Number(user.value?.gender || 0)
  if (g === 1) return '男'
  if (g === 2) return '女'
  return String(user.value?.gender_text || '').trim()
})
const workCountText = computed(() => formatCount(user.value?.video_count || 0))
const stats = computed(() => {
  const u = user.value || {}
  return [
    { label: '获赞', value: formatCount(u.like_count || 0) },
    { label: '关注', value: formatCount(u.follow_count || 0) },
    { label: '粉丝', value: formatCount(u.fans_count || 0) }
  ]
})
const emptyText = computed(() => {
  if (activeTab.value === 'work') return '该用户还没有发布作品'
  return '暂无内容'
})
const tabItems = computed(() => tabs.value.map(t => ({
  key: t.key,
  label: TAB_LABELS[t.key] || t.key,
  visible: t.visible !== false,
  reason: t.reason || ''
})))

function showToast(msg) {
  if (!msg) return
  toast.value = msg
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toast.value = '' }, 2200)
}

async function copyId() {
  const u = user.value || {}
  const text = String(u.short_no || u.user_no || u.id || '').trim()
  if (!text) return
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text)
    } else {
      const ta = document.createElement('textarea')
      ta.value = text
      ta.setAttribute('readonly', '')
      ta.style.position = 'fixed'
      ta.style.left = '-9999px'
      document.body.appendChild(ta)
      ta.select()
      const ok = document.execCommand('copy')
      document.body.removeChild(ta)
      if (!ok) throw new Error('copy failed')
    }
    showToast('ID 已复制')
  } catch (e) {
    showToast('复制失败')
  }
}

async function shareProfile() {
  const id = user.value?.id
  if (!id) return
  const link = `${window.location.origin}/user/${id}`
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(link)
    } else {
      const ta = document.createElement('textarea')
      ta.value = link
      ta.setAttribute('readonly', '')
      ta.style.position = 'fixed'
      ta.style.left = '-9999px'
      document.body.appendChild(ta)
      ta.select()
      const ok = document.execCommand('copy')
      document.body.removeChild(ta)
      if (!ok) throw new Error('copy failed')
    }
    showToast('主页链接已复制')
  } catch (e) {
    showToast('复制失败，请手动复制地址')
  }
}

function resetAll() {
  user.value = null
  tabs.value = []
  activeTab.value = 'work'
  following.value = false
  followBusy.value = false
  moreOpen.value = false
  unfollowOpen.value = false
  viewerItem.value = null
  viewerIndex.value = 0
  viewerTabKey.value = 'work'
  viewerCommentOpen.value = false
  error.value = ''
  notFound.value = false
  for (const key of Object.keys(tabStates)) Object.assign(tabStates[key], makeState())
}

function normalizeVideo(raw) {
  const src = raw && raw.video && typeof raw.video === 'object' ? raw.video : (raw && raw.video_info && typeof raw.video_info === 'object' ? raw.video_info : raw) || {}
  const a = src.author || raw?.author || {}
  const cover = src.cover_url || src.coverUrl || src.cover || (Array.isArray(src.cover_urls) ? src.cover_urls[0] : '') || ''
  const playUrls = collectPlayCandidates(src)
  const playUrl = playUrls[0] || ''
  const u = user.value || {}
  const author = {
    id: a.id || src.user_id || src.uid || u.id || 0,
    nickname: a.nickname || src.nickname || u.nickname || '未知作者',
    avatar: a.avatar || src.avatar || u.avatar || ''
  }
  return {
    id: src.id || raw?.id || raw?.video_id || 0,
    title: src.title || src.titleShort || src.desc || '',
    cover,
    coverSrc: assetUrl(cover),
    playUrl,
    playUrls,
    duration: Number(src.duration) || 0,
    width: Number(src.width) || 0,
    height: Number(src.height) || 0,
    author,
    authorName: author.nickname,
    likeCount: Number(src.like_count ?? src.likeCount ?? 0) || 0,
    commentCount: Number(src.comment_count ?? src.commentCount ?? 0) || 0,
    collectCount: Number(src.collect_count ?? src.collectCount ?? 0) || 0,
    shareCount: Number(src.share_count ?? src.shareCount ?? 0) || 0,
    playCount: Number(src.play_count ?? src.playCount ?? 0) || 0,
    liked: !!src.liked,
    favorited: !!src.favorited,
    isTop: Number(src.is_top ?? src.isTop ?? 0) === 1,
    description: src.description || '',
    createTime: src.create_time || src.createTime || '',
    unlocked: Number(src.unlocked ?? 0) === 1 ? 1 : 0,
    price: src.price === undefined || src.price === null ? null : Number(src.price),
    charge_mode: Number(src.charge_mode ?? 1),
    section: 'short'
  }
}

function attachTabState(key, data, append = false) {
  const st = tabStates[key]
  if (!st) return
  const rows = key === 'work'
    ? (data?.videos || data?.list || [])
    : (data?.list || data?.videos || [])
  const items = (Array.isArray(rows) ? rows : []).map(normalizeVideo)
  if (append) {
    const exist = new Set(st.items.map(x => x.id))
    st.items = st.items.concat(items.filter(x => !exist.has(x.id)))
  } else {
    st.items = items
  }
  const respPage = Number(data?.page) || (append ? st.page : 1)
  st.page = respPage + 1
  const more = data?.has_more ?? data?.hasMore
  if (typeof more === 'boolean') st.hasMore = more
  else if (data?.total !== undefined) st.hasMore = st.items.length < Number(data.total)
  else st.hasMore = items.length >= 21
  if (!items.length) st.hasMore = false
  st.loaded = true
  st.error = ''
  st.privacy = false
}

function waitImages(urls, timeout = 1800) {
  const list = [...new Set((urls || []).filter(Boolean))].slice(0, 8)
  if (!list.length) return Promise.resolve()
  return new Promise((resolve) => {
    let left = list.length
    let settled = false
    const finish = () => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve()
    }
    const timer = setTimeout(finish, timeout)
    list.forEach((src) => {
      const img = new Image()
      img.onload = img.onerror = () => {
        left -= 1
        if (left <= 0) finish()
      }
      img.src = src
    })
  })
}

function homeCoverUrls(data) {
  const rows = Array.isArray(data?.videos) ? data.videos : (Array.isArray(data?.list) ? data.list : [])
  const urls = rows.slice(0, 6).map((v) => {
    const raw = v?.cover_url || v?.cover || (Array.isArray(v?.cover_urls) ? v.cover_urls[0] : '')
    return raw ? assetUrl(raw) : ''
  })
  const av = data?.user?.avatar ? assetUrl(data.user.avatar) : ''
  const mv = data?.user?.cover ? assetUrl(data.user.cover) : ''
  if (av) urls.unshift(av)
  if (mv) urls.unshift(mv)
  return urls.filter(Boolean)
}

let requestSeq = 0
let lastRenderedAuthorId = ''

function applyHomeData(data) {
  const u = data?.user || {}
  user.value = { ...u }
  following.value = !!u.is_following
  tabs.value = Array.isArray(data?.tabs) && data.tabs.length ? data.tabs : DEFAULT_TABS
  activeTab.value = 'work'
  attachTabState('work', data, false)
  loading.value = false
  error.value = ''
  notFound.value = false
}

async function loadHome(force = false) {
  const id = uid.value
  const authorChanged = String(lastRenderedAuthorId) !== String(id)
  requestSeq += 1
  const seq = requestSeq
  resetAll()
  if (!id) {
    loading.value = true
    return
  }
  const cached = force ? null : getCachedUserHome(id)
  if (cached) {
    applyHomeData(cached)
    lastRenderedAuthorId = String(id)
    preloadUserHomeImages(cached)
    if (authorChanged || !props.embedded) nextTick(() => { if (scrollRef.value) scrollRef.value.scrollTop = 0 })
    return
  }
  loading.value = true
  try {
    const data = await loadUserHomeData(id, { force })
    if (seq !== requestSeq || String(id) !== String(uid.value)) return
    await waitImages(homeCoverUrls(data))
    if (seq !== requestSeq || String(id) !== String(uid.value)) return
    cacheUserHomeData(id, data)
    preloadUserHomeImages(data)
    applyHomeData(data)
    lastRenderedAuthorId = String(id)
    if (authorChanged || !props.embedded) nextTick(() => { if (scrollRef.value) scrollRef.value.scrollTop = 0 })
  } catch (e) {
    if (seq !== requestSeq) return
    const code = Number(e?.code || e?.response?.status || 0)
    loading.value = false
    if (code === 404) {
      notFound.value = true
      error.value = '用户不存在'
    } else {
      error.value = e?.message || '加载失败，请稍后重试'
    }
  }
}

async function loadTab(key, more = false) {
  const st = tabStates[key]
  if (!st || st.loading) return
  if (key === 'daily') {
    st.loaded = true
    st.items = []
    st.hasMore = false
    return
  }
  const meta = tabs.value.find(t => t.key === key)
  if (meta && meta.visible === false) {
    st.privacy = true
    st.privacyText = meta.reason || '对方已设置隐私'
    st.items = []
    st.loaded = true
    st.hasMore = false
    return
  }
  if (more && (!st.hasMore || st.error)) return
  st.loading = true
  if (!more) st.error = ''
  const page = more ? st.page : 1
  try {
    let data
    if (key === 'work') data = await userApi.home(uid.value, { page, limit: 21 })
    else if (key === 'favorite') data = await userApi.favorites({ user_id: uid.value, page, limit: 21 })
    else if (key === 'like') data = await userApi.likes({ user_id: uid.value, page, limit: 21 })
    if (key !== 'work' && data?.visible === false) {
      st.privacy = true
      st.privacyText = '对方已设置隐私'
      st.items = []
      st.loaded = true
      st.hasMore = false
      return
    }
    if (!more) await waitImages(homeCoverUrls(data))
    attachTabState(key, data, more)
  } catch (e) {
    const code = Number(e?.code || e?.response?.status || 0)
    if (key !== 'work' && (code === 403 || code === 422)) {
      st.privacy = true
      st.privacyText = e?.message || '对方已设置隐私'
      st.items = []
      st.loaded = true
      st.hasMore = false
    } else if (!more || !st.items.length) {
      st.error = e?.message || '加载失败，请稍后重试'
    } else {
      st.error = '加载失败，点此重试'
    }
  } finally {
    st.loading = false
  }
}

function selectTab(key) {
  if (activeTab.value === key) return
  activeTab.value = key
  const st = tabStates[key]
  if (!st) return
  const meta = tabs.value.find(t => t.key === key)
  if (meta && meta.visible === false) {
    st.privacy = true
    st.privacyText = meta.reason || '对方已设置隐私'
    st.items = []
    st.loaded = true
    st.hasMore = false
    return
  }
  if (key === 'daily') {
    st.loaded = true
    st.items = []
    st.hasMore = false
    return
  }
  if (!st.loaded && !st.loading) loadTab(key, false)
}

function retryActive() {
  const key = activeTab.value
  const st = tabStates[key]
  if (!st) return
  st.error = ''
  if (key === 'work') loadTab(key, false)
  else loadTab(key, false)
}

function retryMore() {
  const key = activeTab.value
  const st = tabStates[key]
  if (!st || st.loading) return
  st.error = ''
  loadTab(key, true)
}

function onScroll() {
  const el = scrollRef.value
  const st = activeState.value
  if (!el || !st || st.loading || !st.loaded || !st.hasMore || st.error || st.privacy) return
  if (el.scrollTop + el.clientHeight >= el.scrollHeight - 160) loadTab(activeTab.value, true)
}

function goBack() {
  if (props.embedded) {
    emit('back')
    return
  }
  if (window.history.length > 1) router.back()
  else router.push('/')
}

function requireLoginForAction() {
  if (auth.isLogin) return true
  router.push({ name: 'login', query: { redirect: props.embedded ? '/' : route.fullPath } })
  return false
}

function onFollowClick() {
  if (isSelf.value || followBusy.value) return
  if (!requireLoginForAction()) return
  if (following.value) {
    unfollowOpen.value = true
    return
  }
  applyFollow(true)
}

function confirmUnfollow() {
  unfollowOpen.value = false
  applyFollow(false)
}

async function applyFollow(target) {
  if (followBusy.value || isSelf.value) return
  const targetId = user.value?.id
  if (!targetId) return
  const prevFollowing = following.value
  const prevFans = Number(user.value.fans_count) || 0
  const nextFans = Math.max(0, prevFans + (target ? 1 : -1))
  following.value = target
  user.value.fans_count = nextFans
  patchCachedUserHomeUser(targetId, { is_following: target, fans_count: nextFans })
  followBusy.value = true
  try {
    if (target) await userApi.follow(targetId)
    else await userApi.unfollow(targetId)
  } catch (e) {
    following.value = prevFollowing
    user.value.fans_count = prevFans
    patchCachedUserHomeUser(targetId, { is_following: prevFollowing, fans_count: prevFans })
    showToast(e?.message || '操作失败，请重试')
  } finally {
    followBusy.value = false
  }
}

async function onBlacklist() {
  if (blacklistBusy.value) return
  if (!requireLoginForAction()) return
  const targetId = user.value?.id
  if (!targetId) return
  blacklistBusy.value = true
  try {
    await userApi.blacklistAdd(targetId)
    moreOpen.value = false
    showToast('已加入黑名单')
  } catch (e) {
    showToast(e?.message || '操作失败，请重试')
  } finally {
    blacklistBusy.value = false
  }
}

async function onCellClick(item) {
  if (!auth.isLogin) {
    showToast('登录后可查看')
    setTimeout(() => {
      router.push({ name: 'login', query: { redirect: route.fullPath } })
    }, 260)
    return
  }
  if (!accessLoaded.value) await loadAccess()
  if (feedBlocked.value) {
    if (!auth.isLogin) {
      router.push({ name: 'login', query: { redirect: route.fullPath } })
    } else {
      showToast('需要开通会员才能访问该板块')
    }
    return
  }
  if (!item?.playUrl) {
    showToast('该视频暂不可播放')
    return
  }
  const list = activeState.value.items || []
  const idx = list.findIndex(x => x.id === item.id)
  viewerTabKey.value = activeTab.value
  viewerIndex.value = idx >= 0 ? idx : 0
  resetViewerSwipe()
  viewerItem.value = { ...item }
  viewerCommentOpen.value = false
}

/* ---------------- 他人主页视频播放：右滑返回本人主页 ---------------- */
const VIEWER_SWIPE_IGNORE = '.progress, .share-layer, .uh-comment-bar, .uh-viewer-back, .preview-gate, .lock-wrap, button, input, textarea, select, a'
const viewerSwipe = {
  active: false,
  pointerId: null,
  startX: 0,
  startY: 0,
  startTime: 0,
  lastX: 0,
  lastT: 0,
  velocityX: 0,
  decided: false,
  horizontal: false,
  closing: false
}
let viewerCloseTimer = 0
let viewerSwipeSuppressClickUntil = 0

function resetViewerSwipe() {
  viewerSwipe.active = false
  viewerSwipe.pointerId = null
  viewerSwipe.decided = false
  viewerSwipe.horizontal = false
  viewerSwipe.closing = false
  viewerSwipeDragging.value = false
  viewerSwipeDx.value = 0
  if (viewerCloseTimer) {
    clearTimeout(viewerCloseTimer)
    viewerCloseTimer = 0
  }
}

function onViewerPointerDown(e) {
  if (viewerSwipe.closing) return
  if (!viewerItem.value || viewerCommentOpen.value) return
  if (e.pointerType === 'mouse' && e.button !== 0) return
  const target = e.target
  if (target && typeof target.closest === 'function' && target.closest(VIEWER_SWIPE_IGNORE)) return
  if (viewerSwipe.active) return
  viewerSwipe.active = true
  viewerSwipe.pointerId = e.pointerId
  viewerSwipe.startX = e.clientX
  viewerSwipe.startY = e.clientY
  viewerSwipe.startTime = performance.now()
  viewerSwipe.lastX = e.clientX
  viewerSwipe.lastT = viewerSwipe.startTime
  viewerSwipe.velocityX = 0
  viewerSwipe.decided = false
  viewerSwipe.horizontal = false
}

function onViewerPointerMove(e) {
  if (!viewerSwipe.active || e.pointerId !== viewerSwipe.pointerId) return
  const dx = e.clientX - viewerSwipe.startX
  const dy = e.clientY - viewerSwipe.startY
  if (!viewerSwipe.decided) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 12) return
    viewerSwipe.decided = true
    if (dx <= 0 || Math.abs(dy) > Math.abs(dx)) {
      viewerSwipe.active = false
      return
    }
    viewerSwipe.horizontal = true
    viewerSwipe.lastX = e.clientX
    viewerSwipe.lastT = performance.now()
    viewerSwipe.velocityX = 0
  }
  if (!viewerSwipe.horizontal) return
  if (e.cancelable) e.preventDefault()
  e.stopPropagation()
  const now = performance.now()
  const dt = now - viewerSwipe.lastT
  if (dt > 0) {
    const inst = ((e.clientX - viewerSwipe.lastX) / dt) * 1000
    viewerSwipe.velocityX = viewerSwipe.velocityX * 0.2 + inst * 0.8
  }
  viewerSwipe.lastX = e.clientX
  viewerSwipe.lastT = now
  viewerSwipeDragging.value = true
  viewerSwipeDx.value = Math.max(0, dx)
}

function finishViewerSwipe(commit, e) {
  if (!viewerSwipe.active) return
  if (viewerSwipe.pointerId !== null && e.pointerId !== viewerSwipe.pointerId) return
  const wasHorizontal = viewerSwipe.horizontal
  const dx = viewerSwipeDx.value
  const now = performance.now()
  const vx = now - viewerSwipe.lastT > 120 ? 0 : viewerSwipe.velocityX
  if (wasHorizontal) {
    e.stopPropagation()
    if (e.cancelable) e.preventDefault()
  }
  viewerSwipe.active = false
  viewerSwipe.pointerId = null
  viewerSwipe.decided = false
  viewerSwipe.horizontal = false
  if (!wasHorizontal) {
    viewerSwipeDragging.value = false
    viewerSwipeDx.value = 0
    return
  }
  const w = window.innerWidth || 375
  const threshold = Math.min(110, Math.max(64, w * 0.22))
  const shouldClose = commit && (dx >= threshold || (dx >= 36 && vx >= 650))
  if (shouldClose) {
    viewerSwipe.closing = true
    viewerSwipeSuppressClickUntil = performance.now() + 350
    viewerSwipeDragging.value = false
    viewerSwipeDx.value = w
    if (viewerCloseTimer) clearTimeout(viewerCloseTimer)
    viewerCloseTimer = setTimeout(() => {
      viewerCloseTimer = 0
      viewerSwipe.closing = false
      viewerSwipeDx.value = 0
      closeViewer()
    }, 160)
  } else {
    viewerSwipeDragging.value = false
    viewerSwipeDx.value = 0
  }
}

function onViewerPointerUp(e) { finishViewerSwipe(true, e) }
function onViewerPointerCancel(e) { finishViewerSwipe(false, e) }

function onHomeClickCapture(e) {
  if (performance.now() < viewerSwipeSuppressClickUntil) {
    e.stopPropagation()
    e.preventDefault()
  }
}

function closeViewer() {
  resetViewerSwipe()
  viewerCommentOpen.value = false
  viewerItem.value = null
}

function onViewerIndexChange(i) {
  const list = viewerItems.value
  const next = list[i]
  if (!next) return
  if (viewerIndex.value !== i) viewerCommentOpen.value = false
  viewerIndex.value = i
  viewerItem.value = next
}

function onViewerNeedMore() {
  if (!viewerTabKey.value) return
  loadTab(viewerTabKey.value, true)
}

async function onViewerRefresh() {
  const key = viewerTabKey.value
  if (!key) return
  await loadTab(key, false)
  viewerIndex.value = 0
  viewerItem.value = tabStates[key]?.items?.[0] || null
}

function syncVideoItem(payload) {
  if (!payload?.id) return
  for (const key of Object.keys(tabStates)) {
    const hit = tabStates[key].items.find(x => x.id === payload.id)
    if (hit) {
      if (payload.liked !== undefined) hit.liked = !!payload.liked
      if (payload.likeCount !== undefined) hit.likeCount = Number(payload.likeCount) || 0
      if (payload.favorited !== undefined) hit.favorited = !!payload.favorited
      if (payload.collectCount !== undefined) hit.collectCount = Number(payload.collectCount) || 0
      if (payload.shareCount !== undefined) hit.shareCount = Number(payload.shareCount) || 0
    }
  }
  const cur = viewerItem.value
  if (cur && cur.id === payload.id) {
    if (payload.liked !== undefined) cur.liked = !!payload.liked
    if (payload.likeCount !== undefined) cur.likeCount = Number(payload.likeCount) || 0
    if (payload.favorited !== undefined) cur.favorited = !!payload.favorited
    if (payload.collectCount !== undefined) cur.collectCount = Number(payload.collectCount) || 0
    if (payload.shareCount !== undefined) cur.shareCount = Number(payload.shareCount) || 0
  }
}

function onViewerLikeChanged(payload) {
  syncVideoItem(payload)
}

function onViewerFavoriteChanged(payload) {
  syncVideoItem(payload)
}

function onViewerShareChanged(payload) {
  syncVideoItem(payload)
}

function onViewerComments() {
  if (!viewerItem.value?.id) return
  viewerCommentOpen.value = true
}

function onViewerCommentCount(total) {
  const id = viewerItem.value?.id
  if (!id) return
  for (const key of Object.keys(tabStates)) {
    const hit = tabStates[key].items.find(x => x.id === id)
    if (hit) hit.commentCount = Number(total) || 0
  }
  if (viewerItem.value) viewerItem.value.commentCount = Number(total) || 0
}

function onViewerOpenUser(author) {
  const id = author?.id
  if (!id || Number(id) === Number(user.value?.id)) {
    showToast('已是当前主页')
    return
  }
  closeViewer()
  router.push({ name: 'userHome', params: { id } })
}

watch(() => String(uid.value || ''), (id, old) => {
  if (id && id !== old) loadHome()
})

watch(() => auth.token, () => {
  loadAccess()
  if (feedBlocked.value) closeViewer()
})

onMounted(() => {
  bindPullListeners()
  loadAccess()
  loadHome()
})

onBeforeUnmount(() => {
  unbindPullListeners()
  resetPull()
  resetViewerSwipe()
  if (toastTimer) clearTimeout(toastTimer)
})
</script>

<template>
  <div ref="rootEl" class="user-home" @click.capture="onHomeClickCapture">
    <Transition name="sv-fade">
      <div v-if="loading && !user" class="uh-home-sk sv-sk-panel" aria-hidden="true">
        <div class="uh-sk-cover">
          <div class="uh-sk-nav"><span class="sk-back"></span></div>
          <div class="uh-sk-header">
            <span class="sk-avatar"></span>
            <div class="sk-info">
              <span class="sk-name"></span>
              <span class="sk-id"></span>
            </div>
          </div>
        </div>
        <div class="uh-sk-card">
          <div class="uh-sk-stats"><span v-for="n in 3" :key="n" class="sk-stat"></span></div>
          <div class="uh-sk-bio"><span class="sk-bio"></span></div>
        </div>
        <div class="uh-sk-tabs">
          <span class="sk-tab active"></span>
          <span class="sk-tab"></span>
          <span class="sk-tab"></span>
          <span class="sk-tab"></span>
        </div>
        <div class="uh-sk-grid"><span v-for="n in 9" :key="n" class="sk-cell"></span></div>
      </div>
    </Transition>

    <div v-if="error && !user" class="uh-state">
      <p>{{ error }}</p>
      <button v-if="!notFound" class="uh-retry-btn" type="button" @click="loadHome(true)">重试</button>
    </div>

    <div v-if="user" ref="scrollRef" class="uh-scroll" @scroll.passive="onScroll">
      <div class="uh-head">
        <div class="uh-cover" :class="{ 'has-cover': !!coverSrc, 'has-avatar': !coverSrc && !!avatarSrc }">
          <img v-if="coverSrc" class="uh-cover-img" :src="coverSrc" alt="" loading="eager" decoding="async" />
          <img v-else-if="avatarSrc" class="uh-cover-blur" :src="avatarSrc" alt="" aria-hidden="true" />
          <div class="uh-cover-shade" aria-hidden="true"></div>

          <div class="uh-nav">
          <button class="uh-back" type="button" aria-label="返回" @click="goBack">
            <AppIcon name="ic_back_chevron" :size="22" color="#fff" />
          </button>
          <div class="uh-nav-right">
            <button v-if="!isSelf" class="uh-share" type="button" aria-label="分享主页" @click="shareProfile">
              <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M12 16V4" />
                <path d="m7.5 8.5 4.5-4.5 4.5 4.5" />
                <path d="M5 13v5.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V13" />
              </svg>
            </button>
            <button v-if="!isSelf && auth.isLogin" class="uh-more" type="button" aria-label="更多" @click="moreOpen = true">
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                <circle cx="5" cy="12" r="1.8" fill="currentColor" />
                <circle cx="12" cy="12" r="1.8" fill="currentColor" />
                <circle cx="19" cy="12" r="1.8" fill="currentColor" />
              </svg>
            </button>
          </div>
        </div>

        <div class="uh-header">
          <div class="uh-avatar-ring">
            <img v-if="avatarSrc" class="uh-avatar-img" :src="avatarSrc" alt="用户头像" />
            <span v-else class="uh-avatar-letter">{{ avatarLetter }}</span>
          </div>
          <div class="uh-user-info">
            <div class="uh-name-row">
              <div class="uh-nickname">{{ user.nickname || '短视频用户' }}</div>
              <CreatorBadge v-if="isCreator" :size="18" />
            </div>
            <button v-if="user.user_no || user.short_no" class="uh-id-line" type="button" aria-label="复制ID" @click="copyId">
              <span>{{ idText }}</span>
              <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true">
                <rect x="9" y="9" width="10" height="11" rx="2" fill="none" stroke="currentColor" stroke-width="1.7" />
                <path d="M5 15V5a1 1 0 0 1 1-1h9" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" />
              </svg>
            </button>
          </div>
        </div>
        </div>

        <div class="uh-profile-card">
        <div class="uh-stats">
          <div v-for="s in stats" :key="s.label" class="uh-stat">
            <span class="uh-stat-value">{{ s.value }}</span>
            <span class="uh-stat-label">{{ s.label }}</span>
          </div>
        </div>

        <div class="uh-bio-wrap" :class="{ 'has-bio': !!bioText }">
          <p v-if="bioText" class="uh-bio">{{ bioText }}</p>
          <div class="uh-region-tags">
            <span class="uh-region-tag uh-region-tag--ip">
              <svg viewBox="0 0 24 24" width="10" height="10" aria-hidden="true">
                <path d="M12 21s7-5.2 7-11a7 7 0 1 0-14 0c0 5.8 7 11 7 11z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" />
                <circle cx="12" cy="10" r="2.3" fill="none" stroke="currentColor" stroke-width="1.8" />
              </svg>
              <span>地区：{{ regionShort }}</span>
            </span>
            <span v-if="genderText" class="uh-region-tag uh-gender-tag" :class="genderText === '女' ? 'female' : 'male'">
              <svg v-if="genderText === '男'" viewBox="0 0 24 24" width="10" height="10" aria-hidden="true">
                <circle cx="10" cy="14" r="5" fill="none" stroke="currentColor" stroke-width="1.9" />
                <path d="M14 10l6-6M14 4h6v6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
              <svg v-else viewBox="0 0 24 24" width="10" height="10" aria-hidden="true">
                <circle cx="12" cy="9" r="5" fill="none" stroke="currentColor" stroke-width="1.9" />
                <path d="M12 14v7M9 18h6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" />
              </svg>
              <span>{{ genderText }}</span>
            </span>
          </div>
        </div>

        <div class="uh-actions" :class="{ self: isSelf }">
          <button
            v-if="!isSelf"
            class="uh-follow"
            :class="{ following }"
            type="button"
            :disabled="followBusy"
            @click="onFollowClick"
          >
            <svg v-if="!following" viewBox="0 0 640 512" width="16" height="16" aria-hidden="true">
              <path fill="currentColor" d="M96 128a128 128 0 1 1 256 0A128 128 0 1 1 96 128zM0 482.3C0 383.8 79.8 304 178.3 304l91.4 0C368.2 304 448 383.8 448 482.3c0 16.4-13.3 29.7-29.7 29.7L29.7 512C13.3 512 0 498.7 0 482.3zM504 312l0-64-64 0c-13.3 0-24-10.7-24-24s10.7-24 24-24l64 0 0-64c0-13.3 10.7-24 24-24s24 10.7 24 24l0 64 64 0c13.3 0 24 10.7 24 24s-10.7 24-24 24l-64 0 0 64c0 13.3-10.7 24-24 24s-24-10.7-24-24z" />
            </svg>
            <svg v-else viewBox="0 0 448 512" width="16" height="16" aria-hidden="true">
              <path fill="currentColor" d="M438.6 105.4c12.5 12.5 12.5 32.8 0 45.3l-256 256c-12.5 12.5-32.8 12.5-45.3 0l-128-128c-12.5-12.5-12.5-32.8 0-45.3s32.8-12.5 45.3 0L160 338.7 393.4 105.4c12.5-12.5 32.8-12.5 45.3 0z" />
            </svg>
            <span>{{ following ? '已关注' : '关注' }}</span>
          </button>
          <button v-if="!isSelf && auth.isLogin" class="uh-more-square" type="button" aria-label="更多操作" @click="moreOpen = true">
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
              <circle cx="5" cy="12" r="1.8" fill="currentColor" />
              <circle cx="12" cy="12" r="1.8" fill="currentColor" />
              <circle cx="19" cy="12" r="1.8" fill="currentColor" />
            </svg>
          </button>
        </div>
        </div>

        <div class="uh-tabs-wrap">
          <div class="uh-tabs">
            <button
              v-for="t in tabItems"
              :key="t.key"
              class="uh-tab"
              :class="{ active: activeTab === t.key }"
              type="button"
              @click="selectTab(t.key)"
            >
              <span>{{ t.label }}</span>
              <span v-if="t.key === 'work'" class="uh-tab-count">{{ workCountText }}</span>
            </button>
          </div>
        </div>
      </div>

      <div class="uh-body">
        <Transition name="sv-fade">
          <div v-if="activeState.loading && !activeState.items.length" class="uh-tab-sk sv-sk-panel" aria-hidden="true">
            <div class="uh-sk-grid"><span v-for="n in 9" :key="n" class="sk-cell"></span></div>
          </div>
        </Transition>
        <div v-if="activeTab === 'work' && accessLoaded && feedBlocked" class="uh-empty uh-gate">
          <p class="uh-gate-text">{{ feedGateText }}</p>
          <button class="uh-gate-btn" type="button" @click="feedGateAction">{{ auth.isLogin ? '去开通会员' : '去登录' }}</button>
        </div>

        <div v-else-if="activeState.privacy" class="uh-empty">
          {{ activeState.privacyText || '对方已设置隐私' }}
        </div>

        <div v-else-if="activeState.error && !activeState.items.length" class="uh-empty">
          <button class="uh-inline-retry" type="button" @click="retryActive">{{ activeState.error }}，点击重试</button>
        </div>

        <div v-else-if="activeState.loaded && !activeState.items.length" class="uh-empty">
          {{ emptyText }}
        </div>

        <template v-else>
          <div class="uh-grid">
            <div
              v-for="(item, idx) in activeState.items"
              :key="item.id"
              class="uh-cell cascade-item"
              :style="{ '--cascade-i': Math.min(idx % 20, 11) }"
              @click="onCellClick(item)"
            >
              <img v-if="item.coverSrc" :src="item.coverSrc" alt="" :loading="idx < 6 ? 'eager' : 'lazy'" />
              <div v-if="accessLoaded && feedBlocked" class="uh-lock-badge">暂未开放</div>
              <div v-if="item.isTop" class="uh-top-badge">置顶</div>
              <div class="uh-play-count"><span class="uh-play-tri">▶</span>{{ formatCount(item.playCount) }}</div>
            </div>
          </div>

          <div class="uh-list-footer">
            <span v-if="activeState.loading">加载中…</span>
            <button v-else-if="activeState.error" class="uh-inline-retry" type="button" @click="retryMore">{{ activeState.error }}</button>
            <span v-else-if="!activeState.hasMore">没有更多了</span>
          </div>
        </template>
      </div>
    </div>

    <!-- 作品全屏播放 -->
    <div
      v-if="viewerItem"
      class="uh-viewer"
      :class="{ 'has-comment-bar': !viewerCommentOpen && auth.commentOpen }"
      :style="viewerSwipeStyle"
      @pointerdown.capture="onViewerPointerDown"
      @pointermove.capture="onViewerPointerMove"
      @pointerup.capture="onViewerPointerUp"
      @pointercancel.capture="onViewerPointerCancel"
    >
      <VerticalFeed
        ref="viewerFeedRef"
        :items="viewerItems"
        :index="viewerIndex"
        :active="true"
        :preview-seconds="feedPreviewSeconds"
        :force-preview-seconds="feedForcePreviewSeconds"
        :comments-open="viewerCommentOpen"
        :comment-drag-y="viewerCommentOpen ? viewerCommentDragY : 0"
        :comment-dragging="viewerCommentOpen && viewerCommentDragging"
        :comment-closing="viewerCommentClosing"
        :comment-expanded="viewerCommentOpen && viewerCommentExpanded"
        @update:index="onViewerIndexChange"
        @change="onViewerIndexChange"
        @need-more="onViewerNeedMore"
        @refresh="onViewerRefresh"
        @notify="showToast"
        @open-comments="onViewerComments"
        @open-user="onViewerOpenUser"
        @like-changed="onViewerLikeChanged"
        @favorite-changed="onViewerFavoriteChanged"
        @share-changed="onViewerShareChanged"
      />
      <div v-if="!viewerCommentOpen && auth.commentOpen" class="uh-comment-wrap">
        <div class="uh-comment-bar" @pointerdown.stop @click.stop="onViewerComments">
          <div class="uh-comment-box">
            <img v-if="viewerCommentAvatar" class="uh-comment-avatar" :src="viewerCommentAvatar" alt="" />
            <span v-else class="uh-comment-avatar">{{ (auth.user?.nickname || '游').slice(0, 1) }}</span>
            <span class="uh-comment-hint">善语结善缘，恶言伤人心</span>
          </div>
        </div>
      </div>
      <button class="uh-viewer-back" type="button" aria-label="返回" @click="closeViewer">
        <AppIcon name="ic_back_chevron" :size="22" color="#fff" />
      </button>
    </div>

    <CommentSheet
      v-model="viewerCommentOpen"
      :video-id="viewerItem?.id || ''"
      @notify="showToast"
      @count-change="onViewerCommentCount"
      @drag-move="onViewerCommentDragMove"
      @drag-end="onViewerCommentDragEnd"
      @expand-change="onViewerCommentExpand"
    />

    <!-- 更多操作 -->
    <Transition name="fade">
      <div v-if="moreOpen" class="uh-mask" @click.self="moreOpen = false">
        <div class="uh-sheet">
          <div class="uh-sheet-title">更多操作</div>
          <button class="uh-sheet-btn danger" type="button" :disabled="blacklistBusy" @click="onBlacklist">加入黑名单</button>
          <button class="uh-sheet-btn cancel" type="button" @click="moreOpen = false">取消</button>
        </div>
      </div>
    </Transition>

    <!-- 取消关注确认 -->
    <Transition name="fade">
      <div v-if="unfollowOpen" class="uh-dialog-mask" @click.self="unfollowOpen = false">
        <div class="uh-dialog" role="dialog" aria-modal="true">
          <h3 class="uh-dialog-title">确定取消关注？</h3>
          <div class="uh-dialog-actions">
            <button class="uh-dialog-btn secondary" type="button" @click="unfollowOpen = false">再想想</button>
            <button class="uh-dialog-btn primary" type="button" @click="confirmUnfollow">取消关注</button>
          </div>
        </div>
      </div>
    </Transition>

    <Transition name="fade">
      <div v-if="toast" class="uh-toast">{{ toast }}</div>
    </Transition>
  </div>
</template>

<style scoped>
.user-home {
  position: relative;
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: #151724;
  color: #F5F5F7;
}
.uh-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior-y: contain;
  scrollbar-width: none;
  background: #151724;
}
.uh-scroll::-webkit-scrollbar { display: none; }
.uh-body { position: relative; min-height: 55vh; }

.uh-home-sk {
  z-index: 4;
  background: #151724;
  overflow: hidden;
  padding-bottom: 24px;
}
.uh-sk-cover {
  position: relative;
  width: 100%;
  aspect-ratio: 2 / 1;
  min-height: 184px;
  max-height: 250px;
  background: #242938;
  overflow: hidden;
}
.uh-sk-nav { height: 50px; box-sizing: border-box; padding: 8px 14px 0; display: flex; align-items: center; }
.sk-back { width: 34px; height: 34px; border-radius: 50%; background: #202530; }
.uh-sk-header { position: absolute; left: 16px; right: 16px; bottom: 46px; padding: 0; display: flex; align-items: center; }
.sk-avatar { width: 82px; height: 82px; flex: 0 0 82px; border-radius: 50%; background: #2B3342; }
.sk-info { flex: 1; min-width: 0; margin-left: 14px; }
.sk-name { display: block; width: 46%; height: 18px; border-radius: 9px; background: #2B3342; }
.sk-id { display: block; width: 34%; height: 10px; border-radius: 5px; background: #2B3342; margin-top: 10px; opacity: .72; }
.uh-sk-card {
  position: relative;
  z-index: 2;
  margin-top: -28px;
  padding: 2px 0;
  border-radius: 26px 26px 0 0;
  background: #1B202A;
}
.uh-sk-stats { display: flex; align-items: center; gap: 22px; padding: 17px 20px 4px; }
.sk-stat { width: 58px; height: 16px; border-radius: 8px; background: #2A3040; }
.uh-sk-bio { padding: 9px 20px 0; }
.sk-bio { display: block; width: 68%; height: 12px; border-radius: 6px; background: #2A3040; opacity: .85; }
.uh-sk-tabs {
  display: flex; align-items: center; gap: 28px; height: 46px; margin: 0;
  padding: 0 22px; box-sizing: border-box; border-bottom: 1px solid #242A3A;
  background: #1B202A;
}
.sk-tab { width: 34px; height: 14px; border-radius: 7px; background: #202530; }
.sk-tab.active { background: #2B3140; }
.uh-sk-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 2px; margin-top: 2px; }
.sk-cell { display: block; width: 100%; aspect-ratio: 3 / 4; background: #202530; }
.uh-tab-sk { background: #151724; overflow: hidden; }
.uh-tab-sk .uh-sk-grid { margin-top: 2px; }

.uh-head {
  flex-shrink: 0;
  background: #1B202A;
  padding-bottom: 4px;
}
.uh-cover {
  position: relative;
  width: 100%;
  height: calc(50vw + var(--pull, 0px));
  min-height: calc(184px + var(--pull, 0px));
  max-height: calc(250px + var(--pull, 0px));
  overflow: hidden;
  background: #1B202A;
}
.uh-cover-img,
.uh-cover-blur {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center;
  display: block;
  z-index: 0;
  pointer-events: none;
}
.uh-cover-blur {
  inset: -24px;
  width: calc(100% + 48px);
  height: calc(100% + 48px);
  filter: blur(22px) saturate(1.12);
  transform: scale(1.06);
  opacity: .96;
}
.uh-cover-shade {
  position: absolute;
  inset: 0;
  z-index: 1;
  background: linear-gradient(
    to bottom,
    rgba(8,10,18,.10) 0%,
    rgba(8,10,18,.04) 36%,
    rgba(10,13,22,.34) 62%,
    rgba(15,18,28,.84) 84%,
    #151724 100%
  );
  pointer-events: none;
}
.uh-nav {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  z-index: 4;
  height: 50px;
  box-sizing: border-box;
  padding: 8px 14px 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.uh-nav-right {
  display: flex;
  align-items: center;
  gap: 8px;
}
.uh-back,
.uh-share,
.uh-more {
  width: 36px;
  height: 36px;
  padding: 0;
  border: 1px solid rgba(255,255,255,.10);
  border-radius: 50%;
  background: rgba(14,16,24,.42);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
.uh-back { padding: 7px; box-sizing: border-box; }
.uh-share,
.uh-more { background: rgba(14,16,24,.38); }

.uh-header {
  position: absolute;
  left: 16px;
  right: 16px;
  bottom: 46px;
  z-index: 3;
  display: flex;
  align-items: center;
}
.uh-avatar-ring {
  width: 82px;
  height: 82px;
  flex: 0 0 82px;
  box-sizing: border-box;
  padding: 2px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.96);
  box-shadow: 0 2px 14px rgba(0, 0, 0, .28);
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
}
.uh-avatar-img {
  width: 100%;
  height: 100%;
  border-radius: 50%;
  object-fit: cover;
  display: block;
  background: #2B3342;
}
.uh-avatar-letter {
  width: 100%;
  height: 100%;
  border-radius: 50%;
  background: #2B3342;
  color: #fff;
  font-size: 28px;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
}
.uh-user-info {
  flex: 1;
  min-width: 0;
  margin-left: 14px;
}
.uh-name-row {
  display: flex;
  align-items: center;
  min-width: 0;
}
.uh-nickname {
  max-width: 230px;
  color: #fff;
  font-size: 21px;
  font-weight: 700;
  line-height: 1.3;
  text-shadow: 0 1px 10px rgba(0, 0, 0, .45);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.uh-creator {
  margin-left: 6px;
  flex-shrink: 0;
}
.uh-id-line {
  margin-top: 5px;
  padding: 0;
  border: 0;
  background: transparent;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  max-width: 100%;
  color: rgba(255, 255, 255, 0.82);
  font-size: 12px;
  line-height: 1.4;
  text-shadow: 0 1px 8px rgba(0, 0, 0, .4);
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
.uh-id-line span {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.uh-profile-card {
  position: relative;
  z-index: 2;
  margin-top: -28px;
  padding: 2px 0 2px;
  border-radius: 26px 26px 0 0;
  background: #1B202A;
  box-shadow: 0 -10px 28px rgba(0, 0, 0, .22);
}
.uh-stats {
  display: flex;
  align-items: baseline;
  gap: 22px;
  padding: 17px 20px 4px;
}
.uh-stat {
  display: flex;
  align-items: baseline;
  gap: 4px;
  min-width: 0;
}
.uh-stat-value {
  color: #fff;
  font-size: 16px;
  font-weight: 700;
  line-height: 1.25;
}
.uh-stat-label {
  color: #B8BAC2;
  font-size: 12px;
  line-height: 1.25;
}

.uh-bio-wrap { padding: 9px 20px 0; min-height: 22px; }
.uh-bio {
  margin: 0;
  color: #E8E9EF;
  font-size: 13px;
  line-height: 1.55;
  white-space: pre-wrap;
  word-break: break-word;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.uh-bio-wrap.has-bio .uh-region-tags { margin-top: 8px; }
.uh-region-tags {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  min-height: 18px;
}
.uh-region-tag {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 3px 7px;
  border-radius: 4px;
  background: rgba(255, 255, 255, 0.055);
  color: #B8BAC2;
  font-size: 10.5px;
  line-height: 1.35;
}
.uh-region-tag--ip { color: #C5C7D0; }
.uh-gender-tag.male { color: #8FB8FF; background: rgba(92, 142, 255, 0.12); }
.uh-gender-tag.female { color: #FF9CB8; background: rgba(255, 102, 150, 0.12); }

.uh-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 13px 20px 10px;
}
.uh-actions.self { justify-content: flex-end; }
.uh-follow {
  flex: 1;
  min-width: 0;
  height: 42px;
  padding: 0 16px;
  border: 0;
  border-radius: 10px;
  background: linear-gradient(90deg, #FF3B5C 0%, #FC2F56 100%);
  color: #fff;
  font-size: 15px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  box-shadow: 0 4px 14px rgba(252, 47, 86, .25);
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
.uh-follow.following {
  background: #2B2E40;
  color: #D7D9E2;
  box-shadow: none;
}
.uh-follow:disabled { opacity: 0.65; }
.uh-more-square {
  width: 42px;
  height: 42px;
  flex: 0 0 42px;
  padding: 0;
  border: 0;
  border-radius: 10px;
  background: #2B2E40;
  color: #D7D9E2;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}

.uh-tabs-wrap { margin: 0 10px; }
.uh-tabs {
  display: flex;
  align-items: stretch;
  height: 46px;
  border-bottom: 1px solid #242A3A;
}
.uh-tab {
  position: relative;
  flex: 1;
  height: 46px;
  padding: 0;
  border: 0;
  background: transparent;
  color: #8C909D;
  font-size: 13px;
  font-weight: 500;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  cursor: pointer;
  transition: color 0.2s;
  -webkit-tap-highlight-color: transparent;
}
.uh-tab.active {
  color: #fff;
  font-weight: 700;
  font-size: 14px;
}
.uh-tab.active::after {
  content: '';
  position: absolute;
  left: 50%;
  bottom: 0;
  width: 20px;
  height: 3px;
  border-radius: 2px;
  background: #FC2F56;
  transform: translateX(-50%);
}
.uh-tab-count {
  font-size: inherit;
  font-weight: inherit;
  color: inherit;
}

.uh-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 2px;
  margin-top: 2px;
  padding: 0 0 12px;
  background: #0F1119;
}
.uh-cell {
  position: relative;
  width: 100%;
  aspect-ratio: 3 / 4;
  background: #202530;
  overflow: hidden;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
.uh-cell img {
  width: 100%;
  height: 100%;
  display: block;
  object-fit: cover;
}
.uh-play-count {
  position: absolute;
  right: 6px;
  bottom: 6px;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  color: #fff;
  font-size: 12px;
  line-height: 1.2;
  text-shadow: 0 1px 3px rgba(0, 0, 0, 0.75);
  pointer-events: none;
}
.uh-play-tri {
  font-size: 10px;
  line-height: 1;
}
.uh-lock-badge {
  position: absolute;
  left: 6px;
  bottom: 6px;
  padding: 2px 7px;
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.62);
  border: 1px solid rgba(255, 255, 255, 0.22);
  color: #FFD54A;
  font-size: 10px;
  font-weight: 600;
  line-height: 1.5;
  pointer-events: none;
}
.uh-top-badge {
  position: absolute;
  left: 6px;
  top: 6px;
  padding: 1px 6px;
  border-radius: 4px;
  background: rgba(0, 0, 0, 0.55);
  color: #fff;
  font-size: 10px;
  line-height: 1.4;
  pointer-events: none;
}

.uh-empty.uh-gate {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
  padding: 48px 24px;
  text-align: center;
}
.uh-gate-text {
  margin: 0;
  color: #E6E6EB;
  font-size: 14px;
  line-height: 1.6;
}
.uh-gate-btn {
  min-width: 132px;
  height: 36px;
  padding: 0 20px;
  border: 0;
  border-radius: 999px;
  background: #FF2C55;
  color: #fff;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
}
.uh-empty {
  min-height: 280px;
  padding: 24px;
  display: flex;
  align-items: center;
  justify-content: center;
  text-align: center;
  color: #B8B8C0;
  font-size: 14px;
}
.uh-inline-retry {
  border: 0;
  background: transparent;
  color: #B8B8C0;
  font-size: 13px;
  padding: 0;
  cursor: pointer;
}
.uh-list-footer {
  min-height: 44px;
  padding: 8px 0 16px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #7A7A85;
  font-size: 13px;
  text-align: center;
}

.uh-state {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 24px 32px;
  text-align: center;
  color: #B8B8C0;
  font-size: 14px;
}
.uh-state p { margin: 0; }
.uh-spinner {
  width: 30px;
  height: 30px;
  border: 2.5px solid rgba(255, 255, 255, 0.18);
  border-top-color: #FF2C55;
  border-radius: 50%;
  animation: uhSpin 0.8s linear infinite;
}
@keyframes uhSpin { to { transform: rotate(360deg); } }
.uh-retry-btn {
  min-width: 96px;
  height: 44px;
  padding: 0 28px;
  border: 0;
  border-radius: 22px;
  background: #FF2C55;
  color: #fff;
  font-size: 14px;
  cursor: pointer;
}

.uh-viewer {
  position: absolute;
  inset: 0;
  z-index: 80;
  background: #000;
  overflow: hidden;
  touch-action: none;
  will-change: transform;
  box-sizing: border-box;
}
.uh-viewer.has-comment-bar {
  padding-bottom: calc(51px + env(safe-area-inset-bottom, 0px));
}
.uh-viewer :deep(.progress) {
  bottom: 2px;
}
.uh-viewer :deep(.desc),
.uh-viewer :deep(.rail) {
  bottom: 10px;
}
.uh-comment-wrap {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 44;
  background: #000;
  padding-bottom: env(safe-area-inset-bottom, 0px);
}
.uh-comment-bar {
  height: 51px;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0 10px;
  box-sizing: border-box;
  cursor: pointer;
}
.uh-comment-box {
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
.uh-comment-avatar {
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
.uh-comment-hint {
  flex: 1;
  min-width: 0;
  font-size: 14px;
  color: #a5a5a5;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.uh-viewer-back {
  position: absolute;
  top: 10px;
  left: 10px;
  z-index: 45;
  width: 40px;
  height: 40px;
  padding: 8px;
  border: 0;
  border-radius: 50%;
  background: rgba(0, 0, 0, 0.35);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}

.uh-mask {
  position: absolute;
  inset: 0;
  z-index: 200;
  background: rgba(0, 0, 0, 0.45);
  display: flex;
  align-items: flex-end;
  justify-content: center;
}
.uh-sheet {
  width: 100%;
  padding: 8px 12px 16px;
  border-radius: 16px 16px 0 0;
  background: #1B202A;
  box-sizing: border-box;
}
.uh-sheet-title {
  padding: 12px 0 10px;
  border-bottom: 1px solid #252C39;
  text-align: center;
  color: #B8B8C0;
  font-size: 13px;
}
.uh-sheet-btn {
  width: 100%;
  height: 50px;
  border: 0;
  background: transparent;
  color: #F5F5F7;
  font-size: 16px;
  cursor: pointer;
}
.uh-sheet-btn.danger { color: #FF2C55; }
.uh-sheet-btn.cancel {
  margin-top: 8px;
  height: 48px;
  border-radius: 12px;
  background: #202530;
  color: #B8B8C0;
}
.uh-sheet-btn:disabled { opacity: 0.55; }

.uh-dialog-mask {
  position: absolute;
  inset: 0;
  z-index: 210;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.55);
}
.uh-dialog {
  width: 304px;
  max-width: calc(100% - 40px);
  box-sizing: border-box;
  padding: 24px 20px 18px;
  border-radius: 22px;
  border: 1px solid #2C3444;
  background: #1B202A;
  text-align: center;
}
.uh-dialog-title {
  margin: 0;
  color: #F5F5F7;
  font-size: 17px;
  font-weight: 700;
  line-height: 1.4;
}
.uh-dialog-actions {
  display: flex;
  gap: 10px;
  margin-top: 22px;
}
.uh-dialog-btn {
  flex: 1;
  height: 44px;
  border-radius: 22px;
  font-size: 15px;
  font-weight: 700;
  cursor: pointer;
}
.uh-dialog-btn.secondary {
  border: 1px solid #2C3444;
  background: #202530;
  color: #B8B8C0;
}
.uh-dialog-btn.primary {
  border: 1px solid rgba(255, 255, 255, 0.18);
  background: linear-gradient(315deg, #FF7A8F, #FF4D6D, #FF2C55);
  color: #fff;
}

.uh-toast {
  position: absolute;
  left: 50%;
  bottom: 28px;
  transform: translateX(-50%);
  z-index: 260;
  padding: 7px 14px;
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.78);
  color: #fff;
  font-size: 13px;
  white-space: nowrap;
  pointer-events: none;
}
.fade-enter-active, .fade-leave-active { transition: opacity 0.2s; }
.fade-enter-from, .fade-leave-to { opacity: 0; }
</style>
