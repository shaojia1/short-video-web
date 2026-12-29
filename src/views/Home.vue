<script setup>
defineOptions({ name: 'Home' })
import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { contentApi, feedApi, videoApi } from '@/api'
import { useAuthStore } from '@/stores/auth'
import { homeRefreshTick } from '@/utils/homeRefresh'
import { homeTopTab } from '@/utils/homeTopTab'
import { videoLayout } from '@/utils/videoLayout'
import {
  homeSidebarOpen as sidebarOpen,
  homeSidebarDragging as sidebarDragging,
  homeSidebarShift,
  homeSidebarCloseTick
} from '@/utils/homeSidebar'
import { homeAuthorRevealPx, homeAuthorDragging, homeAuthorAnimating } from '@/utils/homeAuthorReveal'
import { feedZoom } from '@/utils/feedZoom'
import { preloadUserHome, clearUserHomePreload } from '@/utils/userHomePreload'
import { assetUrl } from '@/utils/request'
import { collectPlayCandidates } from '@/utils/mediaFallback'
import VerticalFeed from '@/components/home/VerticalFeed.vue'
import LongVideoGrid from '@/components/home/LongVideoGrid.vue'
import UserHomePanel from '@/components/user/UserHomePanel.vue'
import CommentSheet from '@/components/CommentSheet.vue'

const TABS = [
  { key: 'following', label: '关注' },
  { key: 'long', label: '长视频' },
  { key: 'short', label: '短视频' },
  { key: 'recommend', label: '推荐' }
]

const SB_ARROW = '<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="4" d="m19 12l12 12l-12 12"/></svg>'

const SIDEBAR_FUNCS = [
  {
    label: '我的钱包',
    route: '/wallet',
    icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="18" height="14" rx="3" fill="none" stroke="currentColor" stroke-width="1.7"/><path fill="none" stroke="currentColor" stroke-width="1.7" d="M3 9.5h18M16.5 14.5h2"/><circle cx="16.4" cy="14.5" r=".8" fill="currentColor"/></svg>'
  },
  {
    label: '观看历史',
    route: '/list/history',
    icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7"><path d="M12 8v4l2.7 1.7"/><path d="M4.3 7.2A9 9 0 1 1 3 12"/><path d="M3 4.5v3.2h3.2"/></g></svg>'
  },
  {
    label: '我的收藏',
    route: '/list/favorites',
    icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="1.7" d="M12 20s-7-4.3-7-9.4A4.1 4.1 0 0 1 12 7.8a4.1 4.1 0 0 1 7 2.8c0 5.1-7 9.4-7 9.4Z"/></svg>'
  },
  {
    label: '会员中心',
    route: '/vip',
    vipOnly: true,
    icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="1.7" d="m3.5 8 4.6 3 3.9-5 3.9 5 4.6-3-1.7 9.5H5.2L3.5 8Z"/><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.7" d="M6 20h12"/></svg>'
  },
  {
    label: '每日签到',
    route: '/signin',
    icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15" rx="3" fill="none" stroke="currentColor" stroke-width="1.7"/><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.7" d="M7.5 3.5v3M16.5 3.5v3M3.5 9.5h17"/><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="m8.3 14.2 2.3 2.3 4.7-4.6"/></svg>'
  },
  {
    label: '消息通知',
    route: '/notices',
    icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7" d="M6 10a6 6 0 0 1 12 0c0 4 1.5 5.5 1.5 5.5h-15S6 14 6 10Z"/><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.7" d="M10 19a2.2 2.2 0 0 0 4 0"/></svg>'
  },
  {
    label: '创作者中心',
    route: '/creator',
    icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="12" height="12" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.7"/><path fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="1.7" d="m15 10 5-2.7v9.4L15 14"/></svg>'
  },
  {
    label: '在线客服',
    route: '/service',
    icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.7" d="M5 13v-1a7 7 0 0 1 14 0v1"/><rect x="3.5" y="12.5" width="3.5" height="5.5" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.7"/><rect x="17" y="12.5" width="3.5" height="5.5" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.7"/><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.7" d="M19 18c0 2-2 3-5 3h-1"/></svg>'
  },
  {
    label: '系统设置',
    route: '/settings',
    icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.7" d="M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z"/><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.7" d="M19.2 13.4v-2.8l-1.8-.7a5.8 5.8 0 0 0-.6-1.4l.8-1.7-2-2-1.7.8a5.8 5.8 0 0 0-1.4-.6L11.8 3H8.2l-.7 1.8a5.8 5.8 0 0 0-1.4.6l-1.7-.8-2 2 .8 1.7a5.8 5.8 0 0 0-.6 1.4L.8 10.6v2.8l1.8.7c.1.5.3.9.6 1.4l-.8 1.7 2 2 1.7-.8c.4.3.9.5 1.4.6l.7 1.8h3.6l.7-1.8c.5-.1.9-.3 1.4-.6l1.7.8 2-2-.8-1.7c.3-.4.5-.9.6-1.4l1.8-.7Z" transform="translate(1 0) scale(.92)"/></svg>'
  }
]

const SIDEBAR_EXPLORE = [
  { label: '资源专区', desc: '高清资源合集', route: '/resource' },
  { label: '福利专区', desc: '图集、动漫与音频', route: '/welfare' },
  { label: '编辑我的资料', desc: '头像、昵称与简介', route: '/profile/edit' }
]

const auth = useAuthStore()
const router = useRouter()
const sidebarFuncs = computed(() => SIDEBAR_FUNCS.filter((it) => !it.vipOnly || auth.vipEnabled))

const sidebarGreeting = computed(() => {
  const h = new Date().getHours()
  if (h < 6) return '夜深了'
  if (h < 12) return '上午好'
  if (h < 14) return '中午好'
  if (h < 18) return '下午好'
  return '晚上好'
})
const sidebarUserName = computed(() => {
  if (!auth.isLogin) return '点击登录 / 注册'
  return String(auth.user?.nickname || '我的账号').trim() || '我的账号'
})
const sidebarUserSub = computed(() => auth.isLogin ? '查看我的主页' : '登录后同步收藏、历史和消息')
const sidebarAvatar = computed(() => auth.isLogin ? assetUrl(auth.user?.avatar || '') : '')
const sidebarInitial = computed(() => (auth.isLogin ? (sidebarUserName.value.slice(0, 1) || '我') : '游'))

const homeEl = ref(null)
const feedWrapEl = ref(null)
const sidebarEl = ref(null)
const authorPanelEl = ref(null)
const trackWidth = ref(Math.min(window.innerWidth || 390, 500))
let resizeObs = null

const activeKey = homeTopTab
const pageActive = ref(true)
const activeIndex = computed(() => TABS.findIndex(t => t.key === activeKey.value))

const sidebarDragDx = ref(0)
const authorOpen = ref(false)
const authorDragging = ref(false)
const authorDragPx = ref(0)
const authorHomeUserId = ref('')
const playerActive = computed(() => pageActive.value && !sidebarOpen.value && !sidebarDragging.value && !authorOpen.value)
const sidebarWidth = computed(() => trackWidth.value * 0.8)
let authorAnimTimer = null

watch(
  () => (sidebarOpen.value ? sidebarWidth.value : 0) + (sidebarDragging.value ? sidebarDragDx.value : 0),
  (shift) => { homeSidebarShift.value = shift },
  { immediate: true }
)
watch(homeSidebarCloseTick, () => {
  if (sidebarOpen.value || sidebarDragging.value) closeSidebar()
})

const sliderStyle = computed(() => {
  const base = sidebarOpen.value ? 0 : -sidebarWidth.value
  const dx = sidebarDragging.value ? sidebarDragDx.value : 0
  return {
    transform: `translate3d(${base + dx}px, 0, 0)`,
    transition: sidebarDragging.value ? 'none' : 'transform 0.3s cubic-bezier(0.22, 0.61, 0.36, 1)'
  }
})

const authorOpenPx = computed(() => {
  const w = trackWidth.value || 1
  if (authorDragging.value) return Math.max(0, Math.min(w, authorDragPx.value))
  return authorOpen.value ? w : 0
})

const authorPanelStyle = computed(() => {
  const transition = authorDragging.value ? 'none' : 'transform 220ms cubic-bezier(0.22, 0.61, 0.36, 1)'
  // 关闭态始终按自身宽度（100%）移到屏幕右侧，避免 Home 被 keep-alive 隐藏后 trackWidth 变 0 导致面板停在可视区
  if (!authorOpen.value && !authorDragging.value) {
    return { transform: 'translate3d(100%, 0, 0)', transition }
  }
  const w = trackWidth.value || Math.min(window.innerWidth || 390, 500)
  return {
    transform: `translate3d(${w - authorOpenPx.value}px, 0, 0)`,
    transition
  }
})

const homeContentStyle = computed(() => ({
  transform: `translate3d(${-authorOpenPx.value}px, 0, 0)`,
  transition: authorDragging.value ? 'none' : 'transform 220ms cubic-bezier(0.22, 0.61, 0.36, 1)'
}))

watch([authorOpenPx, authorDragging], ([px, dragging]) => {
  homeAuthorRevealPx.value = px
  homeAuthorDragging.value = dragging
}, { immediate: true })

function markAuthorAnimating() {
  clearTimeout(authorAnimTimer)
  homeAuthorAnimating.value = true
  authorAnimTimer = setTimeout(() => { homeAuthorAnimating.value = false }, 230)
}

function closeAuthorPanel(animated = true) {
  clearTimeout(authorAnimTimer)
  authorDragging.value = false
  authorDragPx.value = 0
  auDrag.active = false
  auDrag.horizontal = false
  auDrag.decided = false
  auDrag.pointerId = null
  if (!authorOpen.value) {
    homeAuthorAnimating.value = false
    return
  }
  authorOpen.value = false
  if (animated) markAuthorAnimating()
  else homeAuthorAnimating.value = false
}

const trackDrag = reactive({
  active: false,
  pointerId: null,
  startX: 0,
  startY: 0,
  startTime: 0,
  dx: 0,
  decided: false,
  horizontal: false,
  outerSidebar: false,
  authorReveal: false,
  lastX: 0,
  lastT: 0,
  velocityX: 0
})

const auDrag = reactive({
  active: false,
  pointerId: null,
  startX: 0,
  startY: 0,
  startTime: 0,
  startReveal: 0,
  decided: false,
  horizontal: false,
  lastX: 0,
  lastT: 0,
  velocityX: 0
})

const sbDrag = reactive({
  active: false,
  pointerId: null,
  startX: 0,
  startY: 0,
  startTime: 0,
  decided: false,
  horizontal: false
})
let swipeSuppressUntil = 0

const makeState = () => ({
  items: [],
  index: 0,
  page: 1,
  hasMore: true,
  loaded: false,
  loading: false,
  error: '',
  seed: '',
  historyVersion: 0,
  historyChanged: false
})
const states = reactive(Object.fromEntries(TABS.map(t => [t.key, makeState()])))
const current = computed(() => states[activeKey.value])
const needsLogin = computed(() => activeKey.value === 'following' && !auth.isLogin)

const currentRecommendItem = computed(() => {
  const st = states.recommend
  if (!st || !st.items.length) return null
  return st.items[st.index] || st.items[0] || null
})
const currentRecommendAuthorId = computed(() => Number(currentRecommendItem.value?.author?.id) || 0)
let authorSyncTimer = null

function runAuthorSync(id) {
  if (!id || !pageActive.value || activeKey.value !== 'recommend') return
  if (currentRecommendAuthorId.value !== id) return
  authorHomeUserId.value = id
  preloadUserHome(id)
}

function scheduleAuthorPreload(id, immediate = false) {
  clearTimeout(authorSyncTimer)
  if (!id) return
  if (immediate) runAuthorSync(id)
  else authorSyncTimer = setTimeout(() => runAuthorSync(id), 300)
}

function ensureAuthorHomeForDrag() {
  const id = currentRecommendAuthorId.value
  if (!id) return
  clearTimeout(authorSyncTimer)
  if (String(authorHomeUserId.value) !== String(id)) authorHomeUserId.value = id
  preloadUserHome(id)
}

watch(
  [activeKey, pageActive, currentRecommendAuthorId],
  ([key, active, rawId]) => {
    const id = Number(rawId) || 0
    clearTimeout(authorSyncTimer)
    if (key !== 'recommend' || !active || !id) {
      if (authorOpen.value || authorDragging.value) closeAuthorPanel(false)
      return
    }
    if (String(authorHomeUserId.value) === String(id)) return
    scheduleAuthorPreload(id, !authorHomeUserId.value)
  },
  { immediate: true }
)

const access = ref(null)
const accessLoaded = ref(false)
let accessPromise = null
const longDialog = ref(null)
const TAB_SECTION_MAP = { recommend: 'feed', following: 'feed', short: 'short_video', long: 'long_video' }

function sectionLock(section) {
  const data = access.value
  if (!data) {
    if (!accessLoaded.value) return { blocked: false, guest: !auth.isLogin, message: '', section, needLevel: null, notOpen: false }
    return { blocked: true, guest: !auth.isLogin, message: '权限校验失败，请稍后重试', section, needLevel: null, notOpen: true }
  }
  const level = data.my_level ?? (auth.isLogin ? -1 : 0)
  const entry = data.matrix?.[String(level)]?.[section]
  // fail-closed：矩阵读不到 / 缺格时也不能默认放行
  const blocked = !entry || Number(entry.allow) !== 1
  // 以矩阵为准：找比当前等级更高、且该板块 allow=1 的最低等级
  let needLevel = null
  if (blocked) {
    const higher = Object.keys(data.matrix || {})
      .map(Number)
      .filter((n) => Number.isFinite(n) && n > Number(level))
      .sort((a, b) => a - b)
    for (const n of higher) {
      if (Number(data.matrix?.[String(n)]?.[section]?.allow) === 1) { needLevel = n; break }
    }
  }
  let message = ''
  let notOpen = false
  if (blocked) {
    if (Number(level) === 0) {
      // 未登录统一先提示登录；登录后仍非会员才提示开通会员
      message = '登录后才能观看'
    } else if (needLevel === null) {
      notOpen = true
      message = '该板块暂未开放'
    } else if (needLevel > 0) {
      message = '需要开通「会员」才能观看'
    } else if (Number(level) < 0) {
      message = '登录后才能观看'
    } else {
      message = '注册登录后才能观看'
    }
  }
  return { blocked, guest: Number(level) === 0, message, section, needLevel, notOpen }
}

function tabLockFor(key) {
  const section = TAB_SECTION_MAP[key]
  if (!section) return { blocked: false, guest: !auth.isLogin, message: '', section: '', needLevel: null }
  return sectionLock(section)
}

const longLock = computed(() => sectionLock('long_video'))

function sectionPreviewSeconds(section) {
  const data = access.value
  if (!data || !section) return 0
  const levelRaw = data.my_level ?? (auth.isLogin ? -1 : 0)
  const level = Number(levelRaw)
  // 矩阵等级 > 0 为付费会员：直接豁免试看（强制收费视频由 forcePreviewSeconds 单独拦截）
  if (auth.isLogin && level > 0) return 0
  const entry = data.matrix?.[String(levelRaw)]?.[section]
  if (!entry || Number(entry.allow) !== 1) return 0
  return Math.max(0, Number(entry.max_seconds) || 0)
}
// VIP 遇到「强制收费」视频时仍按普通用户试看时长拦截，至少拦 1 秒
function sectionForcePreviewSeconds(section) {
  const data = access.value
  if (!data || !section) return 1
  const levelRaw = data.my_level ?? (auth.isLogin ? -1 : 0)
  const own = data.matrix?.[String(levelRaw)]?.[section]
  const ownMax = (own && Number(own.allow) === 1) ? Math.max(0, Number(own.max_seconds) || 0) : 0
  if (ownMax > 0) return ownMax
  let fallback = 0
  Object.keys(data.matrix || {}).forEach((k) => {
    const e = data.matrix[k]?.[section]
    if (e && Number(e.allow) === 1) fallback = Math.max(fallback, Math.max(0, Number(e.max_seconds) || 0))
  })
  return fallback > 0 ? fallback : 1
}

// 与旧网页/App 同口径：推荐与关注共用 feed 矩阵；短视频 = short_video；长视频列表不在此处播
const tabPreviewSeconds = computed(() => ({
  recommend: sectionPreviewSeconds(TAB_SECTION_MAP.recommend),
  following: sectionPreviewSeconds(TAB_SECTION_MAP.recommend),
  short: sectionPreviewSeconds(TAB_SECTION_MAP.short),
  long: 0
}))
const tabForcePreviewSeconds = computed(() => ({
  recommend: sectionForcePreviewSeconds(TAB_SECTION_MAP.recommend),
  following: sectionForcePreviewSeconds(TAB_SECTION_MAP.recommend),
  short: sectionForcePreviewSeconds(TAB_SECTION_MAP.short),
  long: 1
}))

async function loadAccess(force = false) {
  if (accessPromise && !force) return accessPromise
  accessPromise = (async () => {
    try {
      const data = await contentApi.access()
      access.value = data || null
    } catch (_) {
      if (!access.value) access.value = null
    } finally {
      accessLoaded.value = true
    }
    return access.value
  })()
  return accessPromise
}

const toast = ref('')
let toastTimer = null
function showToast(msg) {
  if (!msg) return
  toast.value = msg
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toast.value = '' }, 1800)
}

function normalizeItem(raw, section) {
  const a = raw.author || {}
  const playUrls = collectPlayCandidates(raw)
  const playUrl = playUrls[0] || ''
  return {
    id: raw.id,
    title: raw.title || raw.titleShort || raw.desc || '',
    cover: raw.cover_url || raw.coverUrl || raw.cover || (Array.isArray(raw.cover_urls) ? raw.cover_urls[0] : '') || '',
    playUrl,
    playUrls,
    duration: Number(raw.duration) || 0,
    width: Number(raw.width) || 0,
    height: Number(raw.height) || 0,
    author: {
      id: a.id || raw.authorId || 0,
      nickname: a.nickname || raw.authorName || '未知作者',
      avatar: a.avatar || raw.authorFace || '',
      following: Number(a.following ?? a.is_following ?? 0) === 1 || a.following === true
    },
    likeCount: raw.like_count ?? raw.likeCount ?? 0,
    commentCount: raw.comment_count ?? raw.commentCount ?? 0,
    collectCount: raw.collect_count ?? raw.collectCount ?? 0,
    shareCount: raw.share_count ?? raw.shareCount ?? 0,
    playCount: raw.play_count ?? raw.playCount ?? 0,
    liked: !!raw.liked,
    favorited: !!raw.favorited,
    isFeature: Number(raw.isFeature ?? raw.is_feature ?? 0) === 1 ? 1 : 0,
    groupNum: Number(raw.groupNum ?? raw.group_num ?? 0),
    description: raw.description || '',
    createTime: raw.createTime || raw.create_time || '',
    unlocked: Number(raw.unlocked ?? 0),
    price: raw.price === undefined || raw.price === null ? null : Number(raw.price),
    charge_mode: Number(raw.charge_mode ?? 1),
    section
  }
}

let pendingRefreshKey = ''

async function fetchTabFeed(key, page, limit) {
  if (key === 'following') return feedApi.following({ page, limit })
  if (key === 'long') return feedApi.longVideo({ page, limit })
  const st = states[key]
  const params = { page, limit }
  // 推荐 / 短视频共用同一套 seed + 观看历史版本对账：翻页、续签必须带同一个 seed，否则服务端会整体重排
  if (st?.seed) params.seed = st.seed
  if (Number(st?.historyVersion) > 0) params.history_version = Number(st.historyVersion)
  if (key === 'short') return feedApi.shortVideo(params)
  return feedApi.list(params)
}

let feedEpoch = 0

async function loadTab(key, refresh = false) {
  const st = states[key]
  if (!st) return null
  if (st.loading) {
    if (refresh) pendingRefreshKey = key
    return null
  }
  if (key === 'following' && !auth.isLogin) {
    st.loaded = true
    return false
  }
  if (key === 'following' || key === 'short' || key === 'recommend' || key === 'long') {
    // 矩阵只锁「播放」，不锁列表：先拿到准入信息，封面列表照常渲染，未放行条目的 playUrl 由接口置空
    await loadAccess()
  }
  if (!refresh && st.loaded && !st.hasMore) return true
  const epoch = feedEpoch
  st.loading = true
  if (refresh) st.error = ''
  const page = refresh ? 1 : st.page || 1
  const limit = key === 'long' ? 20 : 10
  const sharedSeed = key === 'recommend' || key === 'short'
  const oldSeed = st.seed
  const oldHistoryVersion = st.historyVersion
  // 只有主动刷新/切账号才换 seed；请求失败要还原，不能把旧列表留在屏幕上却丢了原 seed
  if (refresh && sharedSeed) {
    st.seed = ''
    st.historyVersion = 0
    st.historyChanged = false
  }

  try {
    const data = await fetchTabFeed(key, page, limit)
    if (epoch !== feedEpoch) return null
    if (sharedSeed) {
      if (data?.seed) st.seed = String(data.seed)
      const hv = Number(data?.history_version)
      if (Number.isFinite(hv) && hv > 0) st.historyVersion = hv
      st.historyChanged = !!data?.history_changed
    }

    const list = data?.list || data?.items || []
    const respPage = Number(data?.page) || page
    // 记住每条来自第几页：后面按 id 续签地址时必须回原页取，不能再用当前下标 / 10 推算
    const items = list.map(x => {
      const item = normalizeItem(x, key)
      item.sourcePage = respPage
      return item
    })
    const total = Number(data?.total ?? NaN)

    if (refresh) {
      st.items = items
      st.index = 0
    } else {
      const exist = new Set(st.items.map(x => String(x.id)))
      st.items = st.items.concat(items.filter(x => !exist.has(String(x.id))))
    }
    st.page = respPage + 1
    const hasMoreFlag = data?.has_more ?? data?.hasMore
    if (typeof hasMoreFlag === 'boolean') st.hasMore = hasMoreFlag
    else if (!Number.isNaN(total)) st.hasMore = st.items.length < total
    else st.hasMore = items.length >= limit
    if (!items.length) st.hasMore = false
    st.loaded = true
    st.error = ''
    return true
  } catch (e) {
    if (epoch !== feedEpoch) return null
    if (refresh && sharedSeed) {
      st.seed = oldSeed
      st.historyVersion = oldHistoryVersion
    }
    if (e?.code === 401) {
      if (key === 'following') {
        st.error = '登录后查看关注内容'
      } else {
        st.error = e.message || '请重新登录'
      }
    } else if (e?.code === 403) {
      st.error = e.message || '暂无权限访问该板块'
    } else if (!st.items.length) {
      st.error = e.message || '加载失败，请稍后重试'
    } else {
      showToast(e.message || '加载失败')
    }
    return false
  } finally {
    if (epoch === feedEpoch) {
      st.loading = false
      if (pendingRefreshKey === key) {
        pendingRefreshKey = ''
        loadTab(key, true)
      }
    }
  }
}

async function ensureTabLoaded(key) {
  const st = states[key]
  if (!st) return
  const sec = TAB_SECTION_MAP[key]
  if (sec) await loadAccess()
  if (key === 'following' && !auth.isLogin) return
  if (!st.loaded && !st.loading) loadTab(key)
}

async function fetchSingleItemDetail(key, itemId) {
  let data
  if (key === 'short') data = await feedApi.shortVideoDetail(itemId)
  else if (key === 'long') data = await feedApi.longVideoDetail(itemId)
  else data = await videoApi.detail(itemId)
  return data?.video || data || null
}

function applyFreshPlayUrls(item, raw) {
  if (!item || !raw) return false
  const fresh = normalizeItem(raw, item.section || '')
  if (!fresh.playUrls?.length) return false
  item.playUrl = fresh.playUrl
  item.playUrls = fresh.playUrls
  item.unlocked = fresh.unlocked
  if (!item.cover && fresh.cover) item.cover = fresh.cover
  return true
}

// 播放地址带签名会过期：优先按视频 id 取单条详情换新地址，不动列表顺序/位置
async function refreshCurrentItemUrls(key, itemId) {
  const st = states[key]
  if (!st || itemId == null) return false
  const idx = st.items.findIndex(x => String(x.id) === String(itemId))
  if (idx < 0) return false
  const item = st.items[idx]

  // ① 单条详情接口（最轻，不会因为翻页/观看历史过滤把当前视频漏掉）
  try {
    const raw = await fetchSingleItemDetail(key, itemId)
    if (raw && applyFreshPlayUrls(item, raw)) return true
  } catch (_) {}

  // ② 单条详情不可用时，回该条原始来源页续签；沿用同一个 seed 和 history_version，绝不重排整表
  const limit = key === 'long' ? 20 : 10
  const targetPage = Number(item.sourcePage) || Math.floor(idx / limit) + 1
  const pages = [...new Set([targetPage, targetPage + 1, Math.max(1, targetPage - 1), 1])]
  for (const page of pages) {
    let data
    try {
      data = await fetchTabFeed(key, page, limit)
    } catch (_) {
      continue
    }
    const list = data?.list || data?.items || []
    if (!list.length) continue
    const raw = list.find(x => x && String(x.id) === String(itemId))
    if (!raw) continue
    if (applyFreshPlayUrls(item, raw)) return true
  }
  return false
}

const refreshingUrlKeys = new Set()
async function onFeedNeedRefresh(key, payload) {
  const itemId = payload?.id
  if (itemId == null) return
  const token = `${key}:${itemId}`
  if (refreshingUrlKeys.has(token)) return
  refreshingUrlKeys.add(token)
  try {
    // 只换这一条地址；失败就停在单条「点击重试」，不再把整个列表重拉/跳到别的内容
    await refreshCurrentItemUrls(key, itemId)
  } catch (_) {
  } finally {
    refreshingUrlKeys.delete(token)
  }
}

async function refreshAfterIdle(key, targetId) {
  if (targetId == null) return false
  // 长时间切后台回来只续签当前这一条地址；失败交给播放器单条重试，不重置列表
  return refreshCurrentItemUrls(key, targetId)
}

function selectTab(key) {
  if (key === activeKey.value) return
  activeKey.value = key
  ensureTabLoaded(key)
}

// 预加载优先级：推荐页当前 A → 推荐 B → 短视频板块第一条 → 推荐 C；不弹任何缓冲提示
const shortWarmArmed = ref(false)
const recommendAllowNext2 = ref(false)
let shortWarmFallbackTimer = null

function clearShortWarmFallback() {
  if (shortWarmFallbackTimer) clearTimeout(shortWarmFallbackTimer)
  shortWarmFallbackTimer = null
}

function skipShortWarmIfUnavailable() {
  if (!shortWarmArmed.value || activeKey.value !== 'recommend' || !pageActive.value) return false
  const st = states.short
  if (st.loading) return false
  const blocked = tabLockFor('short').blocked
  const empty = !st.items.length
  const unplayable = st.items.length > 0 && !st.items[0]?.playUrl && !(st.items[0]?.playUrls?.length)
  if (blocked || empty || unplayable) {
    recommendAllowNext2.value = true
    clearShortWarmFallback()
    return true
  }
  return false
}

function prefetchShortListForWarm() {
  if (activeKey.value !== 'recommend' || !pageActive.value) return
  const st = states.short
  if (st.loaded || st.loading) return
  if (!accessLoaded.value) {
    loadAccess().then(() => prefetchShortListForWarm())
    return
  }
  // 矩阵已经拦截短视频时不再白跑一次 403，用户主动点过去再正常展示登录/会员提示
  if (tabLockFor('short').blocked) return
  loadTab('short')
}

function armShortWarm() {
  if (shortWarmArmed.value) return
  shortWarmArmed.value = true
  clearShortWarmFallback()
  // 短视频首条很慢/不可用时别把推荐 C 永远卡死
  shortWarmFallbackTimer = setTimeout(() => {
    if (activeKey.value === 'recommend' && pageActive.value) recommendAllowNext2.value = true
  }, 4500)
  if (!skipShortWarmIfUnavailable()) prefetchShortListForWarm()
}

function onFeedNextPreloadReady(key) {
  if (key !== 'recommend') return
  if (activeKey.value !== 'recommend' || !pageActive.value) return
  if (!shortWarmArmed.value) armShortWarm()
}

function onShortWarmReady(payload) {
  if (activeKey.value !== 'recommend' || !pageActive.value) return
  if (payload?.state !== 'ready' && payload?.state !== 'error') return
  recommendAllowNext2.value = true
  clearShortWarmFallback()
}

watch([activeKey, pageActive], () => {
  clearShortWarmFallback()
  shortWarmArmed.value = false
  recommendAllowNext2.value = false
  // 首页默认在推荐页时，提前把短视频列表拿好（只拉列表，不切 Tab）；首条视频等推荐 B 就绪后再静默预热
  prefetchShortListForWarm()
}, { immediate: true })

watch(
  [() => states.short.loading, () => states.short.loaded, () => states.short.items.length, shortWarmArmed, activeKey, pageActive],
  () => { skipShortWarmIfUnavailable() }
)

function measureTrack() {
  const w = homeEl.value?.clientWidth || 0
  // keep-alive 切走时 Home 会被隐藏，clientWidth 变 0；保留上次有效宽度，避免作者面板定位回弹到 1px
  if (w > 0) trackWidth.value = w
}

function openSidebar() {
  sidebarDragging.value = false
  sidebarDragDx.value = 0
  sidebarOpen.value = true
  if (auth.isLogin && !auth.user) auth.fetchProfile().catch(() => {})
}

function closeSidebar() {
  sidebarDragging.value = false
  sidebarDragDx.value = 0
  sidebarOpen.value = false
}

function sidebarNav(path) {
  if (!path) return
  closeSidebar()
  router.push(path)
}

function sidebarProfileClick() {
  closeSidebar()
  if (!auth.isLogin) {
    router.push({ name: 'login', query: { redirect: '/' } })
    return
  }
  const id = auth.user?.id
  router.push(id ? `/user/${id}` : '/profile')
}

async function sidebarLogout() {
  if (!auth.isLogin) return
  try { await auth.logout() } catch (_) {}
  closeSidebar()
  showToast('已退出登录')
}

function sbDown(e) {
  if (!sidebarOpen.value || sidebarDragging.value) return
  if (e.pointerType === 'mouse' && e.button !== 0) return
  if (sbDrag.active) return
  sbDrag.active = true
  sbDrag.pointerId = e.pointerId
  sbDrag.startX = e.clientX
  sbDrag.startY = e.clientY
  sbDrag.startTime = performance.now()
  sbDrag.decided = false
  sbDrag.horizontal = false
}

function sbMove(e) {
  if (!sbDrag.active) return
  if (sbDrag.pointerId !== null && e.pointerId !== sbDrag.pointerId) return
  const rawDx = e.clientX - sbDrag.startX
  const rawDy = e.clientY - sbDrag.startY
  if (!sbDrag.decided) {
    if (Math.max(Math.abs(rawDx), Math.abs(rawDy)) < 20) return
    sbDrag.decided = true
    if (Math.abs(rawDx) <= Math.abs(rawDy)) {
      sbDrag.active = false
      return
    }
    if (rawDx >= 0) {
      sbDrag.active = false
      return
    }
    sbDrag.horizontal = true
    try { sidebarEl.value?.setPointerCapture?.(e.pointerId) } catch (_) {}
  }
  if (!sbDrag.horizontal) return
  e.stopPropagation()
  if (e.cancelable) e.preventDefault()
  swipeSuppressUntil = performance.now() + 350
  sidebarOpen.value = true
  sidebarDragging.value = true
  sidebarDragDx.value = Math.max(-sidebarWidth.value, rawDx)
}

function sbFinish(commit, e) {
  if (!sbDrag.active) return
  if (sbDrag.pointerId !== null && e.pointerId !== sbDrag.pointerId) return
  const wasHorizontal = sbDrag.horizontal
  const dx = sidebarDragDx.value
  const dt = performance.now() - sbDrag.startTime
  const w = trackWidth.value || 1
  if (wasHorizontal) {
    e.stopPropagation()
    if (e.cancelable) e.preventDefault()
  }
  sbDrag.active = false
  sbDrag.horizontal = false
  sbDrag.decided = false
  sbDrag.pointerId = null
  sidebarDragging.value = false
  sidebarDragDx.value = 0
  if (!wasHorizontal) return
  const pass = commit && Math.abs(dx) >= 20 && (Math.abs(dx) > w / 3 || dt < 150)
  sidebarOpen.value = !pass
  swipeSuppressUntil = performance.now() + 300
}

function sbUp(e) { sbFinish(true, e) }
function sbCancel(e) { sbFinish(false, e) }

function sampleVelocity(state, e) {
  const now = performance.now()
  const dt = now - state.lastT
  if (dt > 0) {
    const inst = ((e.clientX - state.lastX) / dt) * 1000
    state.velocityX = state.velocityX * 0.2 + inst * 0.8
  }
  state.lastX = e.clientX
  state.lastT = now
}

function auDown(e) {
  if (!authorOpen.value || authorDragging.value) return
  if (e.pointerType === 'mouse' && e.button !== 0) return
  if (e.target?.closest?.('input, textarea, select')) return
  // 他人主页里的全屏视频播放层：右滑返回由播放层自己处理，不能把整个他人主页面板一起拖走
  if (e.target?.closest?.('.uh-viewer')) return
  if (auDrag.active) return
  auDrag.active = true
  auDrag.pointerId = e.pointerId
  auDrag.startX = e.clientX
  auDrag.startY = e.clientY
  auDrag.startTime = performance.now()
  auDrag.startReveal = trackWidth.value || 1
  auDrag.decided = false
  auDrag.horizontal = false
  auDrag.lastX = e.clientX
  auDrag.lastT = auDrag.startTime
  auDrag.velocityX = 0
}

function auMove(e) {
  if (!auDrag.active) return
  if (auDrag.pointerId !== null && e.pointerId !== auDrag.pointerId) return
  const rawDx = e.clientX - auDrag.startX
  const rawDy = e.clientY - auDrag.startY
  if (!auDrag.decided) {
    if (Math.max(Math.abs(rawDx), Math.abs(rawDy)) < 20) return
    auDrag.decided = true
    if (Math.abs(rawDx) <= Math.abs(rawDy)) {
      auDrag.active = false
      return
    }
    if (rawDx <= 0) {
      auDrag.active = false
      return
    }
    auDrag.horizontal = true
    try { authorPanelEl.value?.setPointerCapture?.(e.pointerId) } catch (_) {}
  }
  if (!auDrag.horizontal) return
  e.stopPropagation()
  if (e.cancelable) e.preventDefault()
  swipeSuppressUntil = performance.now() + 350
  sampleVelocity(auDrag, e)
  const w = trackWidth.value || 1
  authorDragging.value = true
  homeAuthorAnimating.value = false
  authorDragPx.value = Math.max(0, Math.min(w, w - rawDx))
}

function auFinish(commit, e) {
  if (!auDrag.active) return
  if (auDrag.pointerId !== null && e.pointerId !== auDrag.pointerId) return
  const wasHorizontal = auDrag.horizontal
  const rawDx = e.clientX - auDrag.startX
  const w = trackWidth.value || 1
  const openPx = Math.max(0, Math.min(w, w - rawDx))
  const now = performance.now()
  const vx = now - auDrag.lastT > 100 ? 0 : auDrag.velocityX
  if (wasHorizontal) {
    e.stopPropagation()
    if (e.cancelable) e.preventDefault()
  }
  auDrag.active = false
  auDrag.horizontal = false
  auDrag.decided = false
  auDrag.pointerId = null
  authorDragging.value = false
  authorDragPx.value = 0
  if (!wasHorizontal) return
  const shouldClose = commit && (vx >= 1800 || (vx > -1800 && openPx <= w * 0.72))
  if (shouldClose) {
    closeAuthorPanel(true)
  } else {
    authorOpen.value = true
    markAuthorAnimating()
  }
  swipeSuppressUntil = performance.now() + 300
}

function auUp(e) { auFinish(true, e) }
function auCancel(e) { auFinish(false, e) }

const trackStyle = computed(() => {
  const w = trackWidth.value || 1
  const base = -activeIndex.value * w
  const tabDragging = trackDrag.horizontal && !trackDrag.outerSidebar && !trackDrag.authorReveal
  const dx = tabDragging ? trackDrag.dx : 0
  return {
    transform: `translate3d(${base + dx}px, 0, 0)`,
    transition: tabDragging ? 'none' : 'transform 0.3s cubic-bezier(.22,.61,.36,1)'
  }
})

const indicatorStyle = computed(() => {
  const w = trackWidth.value || 1
  const tabDragging = trackDrag.horizontal && !trackDrag.outerSidebar && !trackDrag.authorReveal
  const dragDelta = tabDragging ? -trackDrag.dx / w : 0
  const pos = activeIndex.value + dragDelta
  return { left: `calc(${12.5 + pos * 25}% - 13px)` }
})

const IGNORE_SWIPE_SELECTOR = '.progress, .rail, button, a, input, textarea, select, .lock-wrap, .preview-gate, .unlock-bar'

function feedPointerDown(e) {
  if (feedZoom.active) return
  if (e.pointerType === 'mouse' && e.button !== 0) return
  if (sidebarOpen.value || sidebarDragging.value || authorOpen.value || commentOpen.value || longDialog.value) return
  if (trackDrag.active) return
  if (e.target?.closest?.(IGNORE_SWIPE_SELECTOR)) return
  trackDrag.active = true
  trackDrag.pointerId = e.pointerId
  trackDrag.startX = e.clientX
  trackDrag.startY = e.clientY
  trackDrag.startTime = performance.now()
  trackDrag.dx = 0
  trackDrag.decided = false
  trackDrag.horizontal = false
  trackDrag.outerSidebar = false
  trackDrag.authorReveal = false
  trackDrag.lastX = e.clientX
  trackDrag.lastT = trackDrag.startTime
  trackDrag.velocityX = 0
}

function feedPointerMove(e) {
  if (feedZoom.active) return
  if (!trackDrag.active) return
  if (trackDrag.pointerId !== null && e.pointerId !== trackDrag.pointerId) return
  const rawDx = e.clientX - trackDrag.startX
  const rawDy = e.clientY - trackDrag.startY
  if (!trackDrag.decided) {
    if (Math.max(Math.abs(rawDx), Math.abs(rawDy)) < 10) return
    trackDrag.decided = true
    if (Math.abs(rawDx) <= Math.abs(rawDy)) {
      trackDrag.active = false
      return
    }
    trackDrag.horizontal = true
  }
  if (!trackDrag.horizontal) return
  e.stopPropagation()
  if (e.cancelable) e.preventDefault()
  swipeSuppressUntil = performance.now() + 350
  sampleVelocity(trackDrag, e)
  const idx = activeIndex.value
  if (trackDrag.outerSidebar) {
    sidebarDragDx.value = Math.min(sidebarWidth.value, Math.max(0, rawDx))
    return
  }
  if (trackDrag.authorReveal) {
    authorDragPx.value = Math.min(trackWidth.value || 1, Math.max(0, -rawDx))
    return
  }
  if (idx === 0 && rawDx > 0) {
    trackDrag.outerSidebar = true
    sidebarOpen.value = false
    sidebarDragging.value = true
    sidebarDragDx.value = Math.min(sidebarWidth.value, Math.max(0, rawDx))
    return
  }
  if (idx === TABS.length - 1 && rawDx < 0) {
    trackDrag.authorReveal = true
    authorDragging.value = true
    homeAuthorAnimating.value = false
    authorDragPx.value = Math.min(trackWidth.value || 1, Math.max(0, -rawDx))
    ensureAuthorHomeForDrag()
    return
  }
  const atEnd = idx === TABS.length - 1 && rawDx < 0
  trackDrag.dx = atEnd ? rawDx * 0.28 : rawDx
  const dir = rawDx < 0 ? 1 : -1
  const target = TABS[idx + dir]
  if (target) ensureTabLoaded(target.key)
}

function finishTrackDrag(commit) {
  if (!trackDrag.active) return
  const wasHorizontal = trackDrag.horizontal
  const wasOuter = trackDrag.outerSidebar
  const wasAuthor = trackDrag.authorReveal
  const dx = wasOuter ? sidebarDragDx.value : trackDrag.dx
  const openPx = authorDragPx.value
  const now = performance.now()
  const vx = now - trackDrag.lastT > 100 ? 0 : trackDrag.velocityX
  const dt = now - trackDrag.startTime
  const idx = activeIndex.value
  const w = trackWidth.value || 1
  trackDrag.active = false
  trackDrag.horizontal = false
  trackDrag.decided = false
  trackDrag.outerSidebar = false
  trackDrag.authorReveal = false
  trackDrag.pointerId = null
  trackDrag.dx = 0
  if (!wasHorizontal) return
  if (wasAuthor) {
    const shouldOpen = commit && (vx <= -1800 || (vx < 1800 && openPx >= w * 0.28))
    authorDragging.value = false
    authorDragPx.value = 0
    authorOpen.value = shouldOpen
    markAuthorAnimating()
    swipeSuppressUntil = now + 300
    return
  }
  if (wasOuter) {
    const pass = commit && dx >= 20 && (dx > w / 3 || dt < 150)
    sidebarOpen.value = pass
    sidebarDragging.value = false
    sidebarDragDx.value = 0
    swipeSuppressUntil = now + 300
    return
  }
  if (commit && Math.abs(dx) >= 20 && (Math.abs(dx) > w / 3 || dt < 150)) {
    const dir = dx < 0 ? 1 : -1
    const next = TABS[idx + dir]
    if (next) selectTab(next.key)
  }
  swipeSuppressUntil = now + 300
}

function feedPointerUp(e) {
  if (!trackDrag.active) return
  if (trackDrag.pointerId !== null && e.pointerId !== trackDrag.pointerId) return
  if (trackDrag.horizontal) {
    e.stopPropagation()
    if (e.cancelable) e.preventDefault()
  }
  finishTrackDrag(true)
}

function feedPointerCancel(e) {
  if (!trackDrag.active) return
  if (trackDrag.pointerId !== null && e.pointerId !== trackDrag.pointerId) return
  if (trackDrag.horizontal) e.stopPropagation()
  finishTrackDrag(false)
}

function feedClickCapture(e) {
  if (feedZoom.active || performance.now() < swipeSuppressUntil) {
    e.stopPropagation()
    e.preventDefault()
  }
}

// 双指放大开始：立刻撤掉横滑/侧栏/作者页拖拽，缩放会话期间不再响应横向手势
function cancelHorizontalGestureForZoom() {
  trackDrag.active = false
  trackDrag.horizontal = false
  trackDrag.decided = false
  trackDrag.outerSidebar = false
  trackDrag.authorReveal = false
  trackDrag.pointerId = null
  trackDrag.dx = 0
  if (!sidebarOpen.value) {
    sidebarDragging.value = false
    sidebarDragDx.value = 0
  }
  if (!authorOpen.value) {
    authorDragging.value = false
    authorDragPx.value = 0
  }
}
watch(() => feedZoom.active, (on) => {
  if (on) cancelHorizontalGestureForZoom()
}, { flush: 'sync' })

function onIndexChange(key, idx) {
  if (states[key]) states[key].index = idx
}

function onNeedMore(key = activeKey.value) {
  const st = states[key]
  if (st && st.loaded && st.hasMore && !st.loading) loadTab(key)
}

function onLongSelect(item) {
  if (!longLock.value.blocked && item.playUrl) {
    router.push({ name: 'longVideoDetail', params: { id: item.id } })
    return
  }
  openLockDialog(longLock.value, 'long_video')
}

function openLockDialog(lock, section = '') {
  if (!lock?.blocked) return
  if (lock.notOpen) {
    longDialog.value = {
      title: '暂未开放',
      message: lock.message || '该板块暂未开放',
      negative: '再逛逛',
      positive: '知道了',
      action: 'none'
    }
    return
  }
  if (lock.guest) {
    longDialog.value = {
      title: '登录后观看',
      message: lock.message || (section === 'long_video' ? '登录后观看长视频' : '登录后观看内容'),
      negative: '再逛逛',
      positive: '登录 / 注册',
      action: 'login'
    }
    return
  }
  if (!auth.vipEnabled) {
    longDialog.value = {
      title: '暂未开放',
      message: '会员功能暂未开放，暂时无法观看该内容',
      negative: '',
      positive: '知道了',
      action: 'none'
    }
    return
  }
  longDialog.value = {
    title: '需要会员',
    message: lock.message || '该内容需要会员才能观看',
    negative: '再逛逛',
    positive: '去开通会员',
    action: 'profile'
  }
}

function onFeedLock(key) {
  openLockDialog(tabLockFor(key), TAB_SECTION_MAP[key])
}

function onFeedUnlock(key) {
  const lock = tabLockFor(key)
  if (lock.blocked) openLockDialog(lock, TAB_SECTION_MAP[key])
  else showToast('暂不可播放')
}

function onFeedUnlocked(key, id) {
  const st = states[key]
  const it = st?.items?.find(x => String(x.id) === String(id))
  if (it) it.unlocked = 1
}

// 兜底：若接口仍返回了播放地址但矩阵未放行，也只展示封面、不加载视频流
const feedItems = computed(() => {
  const out = {}
  for (const key of ['following', 'short', 'recommend']) {
    const items = states[key]?.items || []
    out[key] = tabLockFor(key).blocked
      ? items.map((x) => ((x.playUrl || (Array.isArray(x.playUrls) && x.playUrls.length)) ? { ...x, playUrl: '', playUrls: [] } : x))
      : items
  }
  return out
})

function closeLongDialog() {
  longDialog.value = null
}

function longDialogPositive() {
  const action = longDialog.value?.action
  longDialog.value = null
  if (action === 'login') router.push({ name: 'login', query: { redirect: '/' } })
  else if (action === 'profile') router.push('/profile')
}

const commentOpen = ref(false)
const commentItem = ref(null)
const commentDragY = ref(0)
const commentDragging = ref(false)
const commentClosing = ref(false)
const commentExpanded = ref(false)
const feedRefs = new Map()
let commentCloseTimer = null
function setFeedRef(key, el) {
  if (el) feedRefs.set(key, el)
  else feedRefs.delete(key)
}
function activeFeedPlayer() {
  return feedRefs.get(activeKey.value) || null
}
function onCommentDragMove(dy) {
  // 同步直写当前播放视频样式，不走响应式状态
  activeFeedPlayer()?.setCommentDrag?.(dy)
}
function onCommentDragEnd({ isClose } = {}) {
  activeFeedPlayer()?.endCommentDrag?.(!!isClose)
  commentDragging.value = false
  commentDragY.value = 0
  // 拖动关闭由 CommentSheet 滑完 250ms 后自己发关闭，这里不提前改 commentOpen，避免闪回
}
function onCommentExpand(v) {
  commentExpanded.value = !!v
}
watch(commentOpen, (v) => {
  if (commentCloseTimer) { clearTimeout(commentCloseTimer); commentCloseTimer = null }
  if (v) {
    commentClosing.value = false
    commentDragging.value = false
    commentDragY.value = 0
    commentExpanded.value = false
    return
  }
  commentDragging.value = false
  commentDragY.value = 0
  if (commentClosing.value) return
  commentClosing.value = true
  commentCloseTimer = setTimeout(() => {
    commentClosing.value = false
    commentExpanded.value = false
    commentCloseTimer = null
  }, 320)
})

function openComments(item) {
  if (!item?.id) return
  commentItem.value = item
  commentOpen.value = true
}

function closeComments() {
  commentOpen.value = false
}

function onCommentCountChange(total) {
  const id = commentItem.value?.id
  if (!id) return
  for (const key of Object.keys(states)) {
    const st = states[key]
    const hit = st.items.find(x => String(x.id) === String(id))
    if (hit) hit.commentCount = Number(total) || 0
  }
}

function onLikeChanged(payload) {
  if (!payload?.id) return
  for (const key of Object.keys(states)) {
    const st = states[key]
    const hit = st.items.find(x => String(x.id) === String(payload.id))
    if (hit) {
      hit.liked = !!payload.liked
      hit.likeCount = Number(payload.likeCount) || 0
    }
  }
}

function onFavoriteChanged(payload) {
  if (!payload?.id) return
  for (const key of Object.keys(states)) {
    const st = states[key]
    const hit = st.items.find(x => String(x.id) === String(payload.id))
    if (hit) {
      hit.favorited = !!payload.favorited
      hit.collectCount = Number(payload.collectCount) || 0
    }
  }
}

function onFollowChanged(payload) {
  const authorId = Number(payload?.authorId || 0)
  if (!authorId) return
  for (const key of Object.keys(states)) {
    const st = states[key]
    for (const hit of st.items) {
      if (Number(hit.author?.id) === authorId) {
        hit.author.following = !!payload.following
      }
    }
  }
}

function onShareChanged(payload) {
  if (!payload?.id) return
  for (const key of Object.keys(states)) {
    const st = states[key]
    const hit = st.items.find(x => String(x.id) === String(payload.id))
    if (hit) hit.shareCount = Math.max(0, Number(payload.shareCount) || 0)
  }
}

function onDislike(key, id) {
  const st = states[key]
  if (!st) return
  const idx = st.items.findIndex(x => String(x.id) === String(id))
  if (idx < 0) return
  st.items.splice(idx, 1)
  if (!st.items.length) {
    st.index = 0
    st.loaded = false
    loadTab(key, true)
    return
  }
  if (idx < st.index) st.index = Math.max(0, st.index - 1)
  else if (idx === st.index) st.index = Math.min(idx, st.items.length - 1)
  if (st.items.length - st.index <= 3 && st.hasMore && !st.loading) loadTab(key)
}

function openUser(author) {
  if (!author?.id) {
    showToast('用户信息不存在')
    return
  }
  router.push({ name: 'userHome', params: { id: author.id } })
}

async function onRefresh(key = activeKey.value) {
  const ok = await loadTab(key, true)
  if (ok === true) showToast('已刷新')
  else if (ok === false) showToast('刷新失败，请稍后重试')
}

const idleRefreshing = ref(false)

function refreshCurrentTab() {
  const key = activeKey.value
  if (key === 'following' && !auth.isLogin) {
    showToast('请先登录')
    return
  }
  const sec = TAB_SECTION_MAP[key]
  if (sec) loadAccess(true)
  loadTab(key, true)
}

watch(homeRefreshTick, () => {
  refreshCurrentTab()
})

function retry(key = activeKey.value) {
  const st = states[key]
  if (!st) return
  st.loaded = false
  st.error = ''
  loadTab(key, true)
}

watch(() => auth.token, (t) => {
  // 退出登录/切换账号：所有 Tab 的列表、解锁态、旧签名地址全部作废，避免串号或继续放旧内容
  feedEpoch += 1
  pendingRefreshKey = ''
  refreshingUrlKeys.clear()
  for (const key of Object.keys(states)) {
    Object.assign(states[key], makeState())
  }
  clearUserHomePreload()
  clearShortWarmFallback()
  shortWarmArmed.value = false
  recommendAllowNext2.value = false
  clearTimeout(authorSyncTimer)
  closeAuthorPanel(false)
  authorHomeUserId.value = ''
  commentOpen.value = false
  const curKey = activeKey.value
  const sec = TAB_SECTION_MAP[curKey]
  loadAccess(true).then(() => {
    if (curKey === 'following') {
      if (t) loadTab('following')
    } else if (sec && curKey === activeKey.value && !states[curKey].loading) {
      // 登录态变化后播放票据/会员权限会变，当前板块强制重拉一次
      loadTab(curKey, true)
    }
    if (curKey === 'recommend' && activeKey.value === 'recommend') {
      // 账号切换后短视频准入/地址可能变化，重新给推荐页预热短视频首条
      if (!states.short.loading && !tabLockFor('short').blocked) loadTab('short', true)
    }
  })
  setTimeout(() => {
    if (pageActive.value && activeKey.value === 'recommend') {
      scheduleAuthorPreload(currentRecommendAuthorId.value, true)
    }
  }, 0)
})

onMounted(() => {
  loadAccess()
  loadTab('recommend')
  import('@/views/SearchPage.vue').catch(() => {})
  // 启动后预加载其它 tab 准入矩阵；若未拦截则在切换时再按需加载
  measureTrack()
  if (typeof ResizeObserver !== 'undefined') {
    resizeObs = new ResizeObserver(measureTrack)
    if (homeEl.value) resizeObs.observe(homeEl.value)
  }
  window.addEventListener('resize', measureTrack)
})

// 游客播放票据按 5 分钟时间片签发，离开超过 25 秒就主动换新；登录用户签名至少 1 小时，45 分钟换新
const GUEST_IDLE_REFRESH_MS = 25 * 1000
const MEMBER_IDLE_REFRESH_MS = 45 * 60 * 1000
let homeHiddenAt = 0
let homePageHidden = false

onActivated(() => {
  homePageHidden = false
  const gap = homeHiddenAt ? Date.now() - homeHiddenAt : 0
  homeHiddenAt = 0
  const key = activeKey.value
  const st = states[key]
  const playableTab = key === 'recommend' || key === 'following' || key === 'short'
  const threshold = auth.isLogin ? MEMBER_IDLE_REFRESH_MS : GUEST_IDLE_REFRESH_MS
  if (gap > threshold && playableTab && st && st.items.length && !st.loading) {
    // 先暂停恢复，等新地址回来再播，避免拿过期地址直接播放报失败
    pageActive.value = false
    idleRefreshing.value = true
    const targetId = st.items[st.index]?.id
    let idleTimer = 0
    const idleTimeout = new Promise((resolve) => {
      idleTimer = setTimeout(resolve, 12000)
    })
    Promise.race([refreshAfterIdle(key, targetId).catch(() => {}), idleTimeout]).finally(() => {
      clearTimeout(idleTimer)
      idleRefreshing.value = false
      if (!homePageHidden && activeKey.value === key) {
        pageActive.value = true
        measureTrack()
      }
    })
    return
  }
  pageActive.value = true
  measureTrack()
})

onDeactivated(() => {
  homePageHidden = true
  idleRefreshing.value = false
  homeHiddenAt = Date.now()
  pageActive.value = false
  commentOpen.value = false
  closeSidebar()
  clearTimeout(authorSyncTimer)
  closeAuthorPanel(false)
  authorHomeUserId.value = ''
  sbDrag.active = false
  sbDrag.horizontal = false
  trackDrag.active = false
  trackDrag.horizontal = false
  trackDrag.outerSidebar = false
  trackDrag.authorReveal = false
  trackDrag.dx = 0
  auDrag.active = false
  auDrag.horizontal = false
})

function recoverHomeInteractions() {
  sbDrag.active = false
  sbDrag.horizontal = false
  trackDrag.active = false
  trackDrag.horizontal = false
  trackDrag.outerSidebar = false
  trackDrag.authorReveal = false
  trackDrag.dx = 0
  auDrag.active = false
  auDrag.horizontal = false
  if (!sidebarOpen.value) {
    sidebarDragging.value = false
    sidebarDragDx.value = 0
  }
  if (!authorOpen.value) authorDragging.value = false
}
onMounted(() => {
  window.addEventListener('sv:recover-interactions', recoverHomeInteractions)
})
onBeforeUnmount(() => {
  clearTimeout(authorAnimTimer)
  clearTimeout(authorSyncTimer)
  homeAuthorRevealPx.value = 0
  homeAuthorDragging.value = false
  homeAuthorAnimating.value = false
  if (resizeObs) resizeObs.disconnect()
  window.removeEventListener('resize', measureTrack)
  window.removeEventListener('sv:recover-interactions', recoverHomeInteractions)
})
</script>

<template>
  <div ref="homeEl" class="home" :class="{ 'is-long': activeKey === 'long', 'sidebar-open': sidebarOpen, 'safe-top-reserve': activeKey !== 'long' && activeKey !== 'short' && videoLayout.mode === 'safe' }">
    <div class="home-slider">
      <div class="home-slider-track" :class="{ dragging: sidebarDragging }" :style="sliderStyle">
        <aside
          ref="sidebarEl"
          class="home-sidebar"
          aria-label="侧边栏"
          @pointerdown="sbDown"
          @pointermove="sbMove"
          @pointerup="sbUp"
          @pointercancel="sbCancel"
          @click.capture="feedClickCapture"
        >
          <div class="sb-head">
            <div class="sb-greeting">{{ sidebarGreeting }}</div>
            <div class="sb-brand">96社区</div>
          </div>

          <button class="sb-profile" type="button" @click="sidebarProfileClick">
            <span class="sb-profile-avatar">
              <img v-if="sidebarAvatar" :src="sidebarAvatar" alt="" />
              <span v-else>{{ sidebarInitial }}</span>
            </span>
            <span class="sb-profile-text">
              <span class="sb-profile-name">{{ sidebarUserName }}</span>
              <span class="sb-profile-sub">{{ sidebarUserSub }}</span>
            </span>
            <span class="sb-profile-arrow" v-html="SB_ARROW"></span>
          </button>

          <div class="sb-card">
            <div class="sb-card-head">
              <div class="left">常用功能</div>
            </div>
            <div class="sb-content">
              <button
                v-for="it in sidebarFuncs"
                :key="it.label"
                class="sb-item"
                type="button"
                @click="sidebarNav(it.route)"
              >
                <span class="sb-ico" v-html="it.icon"></span>
                <span>{{ it.label }}</span>
              </button>
            </div>
          </div>

          <div class="sb-card">
            <div class="sb-card-head">
              <div class="left">发现</div>
            </div>
            <div class="sb-links">
              <button
                v-for="it in SIDEBAR_EXPLORE"
                :key="it.route"
                class="sb-link-row"
                type="button"
                @click="sidebarNav(it.route)"
              >
                <span class="sb-link-main">
                  <span class="sb-link-label">{{ it.label }}</span>
                  <span class="sb-link-desc">{{ it.desc }}</span>
                </span>
                <span class="sb-arrow" v-html="SB_ARROW"></span>
              </button>
            </div>
          </div>

          <div class="sb-footer">
            <button v-if="auth.isLogin" class="sb-logout" type="button" @click="sidebarLogout">退出登录</button>
            <button v-else class="sb-login" type="button" @click="sidebarProfileClick">登录 / 注册</button>
            <p class="sb-foot-note">记录美好生活</p>
          </div>
        </aside>

        <div class="home-page">
          <div class="home-content" :style="homeContentStyle">
          <div class="home-top">
        <button class="home-menu" type="button" aria-label="打开侧边栏" @click="openSidebar">
          <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
            <path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6h16M7 12h13m-10 6h10" />
          </svg>
        </button>
        <div class="home-tabs">
          <button
            v-for="t in TABS"
            :key="t.key"
            class="home-tab"
            :class="{ active: activeKey === t.key }"
            type="button"
            @click="selectTab(t.key)"
          >{{ t.label }}</button>
          <span class="home-indicator" :class="{ dragging: trackDrag.horizontal }" :style="indicatorStyle"></span>
        </div>
        <button class="home-search" type="button" aria-label="搜索" @click="router.push('/search')">
          <svg viewBox="0 0 512 512" width="24" height="24" aria-hidden="true">
            <path fill="currentColor" d="M456.69 421.39L362.6 327.3a173.8 173.8 0 0 0 34.84-104.58C397.44 126.38 319.06 48 222.72 48S48 126.38 48 222.72s78.38 174.72 174.72 174.72A173.8 173.8 0 0 0 327.3 362.6l94.09 94.09a25 25 0 0 0 35.3-35.3M97.92 222.72a124.8 124.8 0 1 1 124.8 124.8a124.95 124.95 0 0 1-124.8-124.8" />
          </svg>
        </button>
      </div>

      <div
        ref="feedWrapEl"
        class="feed-wrap"
        @pointerdown.capture="feedPointerDown"
        @pointermove.capture="feedPointerMove"
        @pointerup.capture="feedPointerUp"
        @pointercancel.capture="feedPointerCancel"
        @click.capture="feedClickCapture"
      >
        <div class="home-track" :style="trackStyle">
          <section v-for="t in TABS" :key="t.key" class="home-pane" :data-tab="t.key">
            <LongVideoGrid
              v-if="t.key === 'long'"
              :items="states.long.items"
              :loading="states.long.loading"
              :loaded="states.long.loaded"
              :error="states.long.error"
              :has-more="states.long.hasMore"
              :active="playerActive && activeKey === 'long'"
              @needMore="onNeedMore('long')"
              @select="onLongSelect"
              @retry="retry('long')"
            />

            <template v-else>
              <div v-if="t.key === 'following' && !auth.isLogin" class="state-box">
                <svg viewBox="0 0 24 24" width="42" height="42" fill="none" stroke="rgba(255,255,255,.75)" stroke-width="1.6">
                  <circle cx="12" cy="8" r="4" />
                  <path d="M4 20c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5" />
                </svg>
                <p>登录后查看关注内容</p>
                <button class="btn-primary" type="button" @click="router.push({ name: 'login', query: { redirect: '/' } })">去登录</button>
              </div>

              <div v-else-if="!states[t.key].loaded && states[t.key].loading" class="state-box">
                <span class="big-spinner"></span>
                <p>加载中…</p>
              </div>

              <div v-else-if="states[t.key].error && !states[t.key].items.length" class="state-box">
                <p>{{ !auth.isLogin ? '登录后才能观看' : states[t.key].error }}</p>
                <button v-if="!auth.isLogin" class="btn-primary" type="button" @click="router.push({ name: 'login', query: { redirect: '/' } })">去登录</button>
                <button v-else-if="/会员|开通/.test(states[t.key].error)" class="btn-primary" type="button" @click="router.push('/vip')">去开通会员</button>
                <button v-else class="btn-ghost" type="button" @click="retry(t.key)">重新加载</button>
              </div>

              <div v-else-if="states[t.key].loaded && !states[t.key].items.length" class="state-box">
                <p>暂时没有内容</p>
                <button class="btn-ghost" type="button" @click="retry(t.key)">刷新</button>
              </div>

              <VerticalFeed
                v-else-if="states[t.key].items.length"
                :key="t.key"
                :ref="(el) => setFeedRef(t.key, el)"
                class="feed-layer"
                :items="feedItems[t.key]"
                :index="states[t.key].index"
                :preview-seconds="tabPreviewSeconds[t.key] || 0"
                :force-preview-seconds="tabForcePreviewSeconds[t.key] || 0"
                :active="playerActive && activeKey === t.key"
                :pinch-zoom="activeKey === t.key && playerActive && !commentOpen && !longDialog"
                :allow-next2="t.key === 'recommend' ? recommendAllowNext2 : true"
                :warm-active="t.key === 'short' && activeKey === 'recommend' && pageActive && shortWarmArmed"
                :comments-open="commentOpen && activeKey === t.key"
                :comment-drag-y="commentOpen && activeKey === t.key ? commentDragY : 0"
                :comment-dragging="commentOpen && activeKey === t.key && commentDragging"
                :comment-closing="activeKey === t.key && commentClosing"
                :comment-expanded="commentOpen && activeKey === t.key && commentExpanded"
                :bottom-fill="t.key === 'short'"
                @update:index="(v) => states[t.key].index = v"
                @change="(idx) => onIndexChange(t.key, idx)"
                @next-preload-ready="onFeedNextPreloadReady(t.key)"
                @warm-preload-ready="onShortWarmReady"
                @needMore="onNeedMore(t.key)"
                @refresh="onRefresh(t.key)"
                @notify="showToast"
                @open-comments="openComments"
                @open-user="openUser"
                @unlock="onFeedUnlock(t.key)"
                @unlocked="(id) => onFeedUnlocked(t.key, id)"
                @like-changed="onLikeChanged"
                @favorite-changed="onFavoriteChanged"
                @follow-changed="onFollowChanged"
                @share-changed="onShareChanged"
                @dislike="(id) => onDislike(t.key, id)"
                @need-refresh-urls="(payload) => onFeedNeedRefresh(t.key, payload)"
              />

              <div v-else class="state-box">
                <span class="big-spinner"></span>
                <p>加载中…</p>
              </div>
            </template>

            <div v-if="states[t.key].loading && states[t.key].items.length" class="more-loading">加载更多…</div>
          </section>
        </div>
      </div>
      <Transition name="fade">
        <div v-if="idleRefreshing" class="home-idle-loading">
          <span class="big-spinner"></span>
          <p>正在刷新播放…</p>
        </div>
      </Transition>
          </div>

      <div v-if="sidebarOpen" class="sidebar-close-mask" @click="closeSidebar"></div>
        </div>
      </div>
    </div>

    <CommentSheet
      v-model="commentOpen"
      :video-id="commentItem?.id || ''"
      @close="closeComments"
      @notify="showToast"
      @count-change="onCommentCountChange"
      @drag-move="onCommentDragMove"
      @drag-end="onCommentDragEnd"
      @expand-change="onCommentExpand"
    />

    <Transition name="fade">
      <div v-if="toast" class="home-toast">{{ toast }}</div>
    </Transition>

    <Transition name="fade">
      <div v-if="longDialog" class="app-dialog-mask" @click.self="closeLongDialog">
        <div class="app-dialog" role="dialog" aria-modal="true">
          <div class="app-dialog-accent"></div>
          <h3 class="app-dialog-title">{{ longDialog.title }}</h3>
          <p class="app-dialog-message">{{ longDialog.message }}</p>
          <div class="app-dialog-actions">
            <button class="app-dialog-btn secondary" type="button" @click="closeLongDialog">{{ longDialog.negative }}</button>
            <button class="app-dialog-btn primary" type="button" @click="longDialogPositive">{{ longDialog.positive }}</button>
          </div>
        </div>
      </div>
    </Transition>

    <Teleport to=".app-frame">
      <div
        v-if="pageActive && authorHomeUserId"
        ref="authorPanelEl"
        class="author-reveal-panel"
        :class="{ open: authorOpen, dragging: authorDragging }"
        :style="authorPanelStyle"
        :aria-hidden="!authorOpen && !authorDragging"
        @pointerdown.capture="auDown"
        @pointermove.capture="auMove"
        @pointerup.capture="auUp"
        @pointercancel.capture="auCancel"
        @click.capture="feedClickCapture"
      >
        <UserHomePanel
          :user-id="authorHomeUserId"
          :embedded="true"
          @back="closeAuthorPanel(true)"
        />
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.home {
  position: relative;
  width: 100%;
  height: 100%;
  background: #000;
  overflow: hidden;
}
.home-slider {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: #000;
}
.home-slider-track {
  display: flex;
  width: 100%;
  height: 100%;
  will-change: transform;
}
.home-sidebar {
  touch-action: pan-y;
  flex: 0 0 80%;
  width: 80%;
  height: 100%;
  overflow-y: auto;
  background: rgb(22, 22, 22);
  padding: 12px 10px 24px;
  box-sizing: border-box;
  color: #fff;
  font-size: 14px;
  user-select: none;
  -webkit-user-select: none;
  scrollbar-width: none;
}
.home-sidebar::-webkit-scrollbar { display: none; }
.sb-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 4px 6px 12px;
}
.sb-greeting {
  font-size: 18px;
  font-weight: 600;
  letter-spacing: .2px;
}
.sb-brand {
  font-size: 11px;
  color: #8a8a8a;
  padding: 3px 8px;
  border-radius: 10px;
  background: rgb(34, 34, 34);
}
.sb-profile {
  width: 100%;
  border: 0;
  padding: 14px;
  border-radius: 14px;
  background: linear-gradient(135deg, rgb(38, 38, 42), rgb(29, 29, 32));
  color: #fff;
  display: flex;
  align-items: center;
  gap: 12px;
  text-align: left;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
.sb-profile-avatar {
  width: 48px;
  height: 48px;
  flex: 0 0 48px;
  border-radius: 50%;
  overflow: hidden;
  background: rgb(54, 54, 60);
  color: #fff;
  font-size: 19px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.sb-profile-avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.sb-profile-text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.sb-profile-name {
  font-size: 16px;
  font-weight: 600;
  line-height: 22px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.sb-profile-sub {
  font-size: 12px;
  line-height: 16px;
  color: #9c9ca4;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.sb-profile-arrow {
  display: inline-flex;
  width: 16px;
  height: 16px;
  color: #77777f;
  flex-shrink: 0;
}
.sb-profile-arrow svg { width: 16px; height: 16px; display: block; }
.sb-card {
  margin-top: 10px;
  border-radius: 14px;
  padding: 14px 12px 10px;
  background: rgb(29, 29, 29);
}
.sb-card-head {
  margin-bottom: 4px;
  padding: 0 3px;
  font-size: 14px;
  display: flex;
  color: #fff;
  justify-content: space-between;
  align-items: center;
}
.sb-card-head .left { font-weight: 600; }
.sb-arrow {
  display: inline-flex;
  width: 16px;
  height: 16px;
  color: #77777f;
}
.sb-arrow svg { width: 16px; height: 16px; display: block; }
.sb-content {
  color: #fff;
  display: grid;
  grid-template-columns: 1fr 1fr 1fr;
}
.sb-item {
  min-height: 78px;
  border: 0;
  background: transparent;
  color: #fff;
  padding: 8px 0 4px;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  font-size: 13px;
  line-height: 18px;
  gap: 7px;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
.sb-item:active { opacity: .68; }
.sb-ico {
  display: inline-flex;
  width: 29px;
  height: 29px;
  color: #f1f1f3;
}
.sb-ico svg { width: 29px; height: 29px; display: block; }
.sb-links {
  display: flex;
  flex-direction: column;
  padding: 0 2px;
}
.sb-link-row {
  width: 100%;
  border: 0;
  border-bottom: 1px solid rgba(255, 255, 255, .055);
  background: transparent;
  color: #fff;
  padding: 11px 4px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  text-align: left;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
.sb-link-row:last-child { border-bottom: 0; }
.sb-link-row:active { opacity: .68; }
.sb-link-main {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}
.sb-link-label { font-size: 14px; line-height: 20px; }
.sb-link-desc { font-size: 11px; line-height: 15px; color: #8e8e96; }
.sb-footer {
  margin-top: 16px;
  padding: 0 2px;
}
.sb-logout,
.sb-login {
  width: 100%;
  height: 44px;
  border: 0;
  border-radius: 12px;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
.sb-logout {
  background: rgb(32, 32, 32);
  color: #ff6b74;
}
.sb-login {
  background: #FF2C55;
  color: #fff;
}
.sb-logout:active,
.sb-login:active { opacity: .78; }
.sb-foot-note {
  margin: 12px 0 0;
  text-align: center;
  font-size: 11px;
  color: #66666d;
}
.home-page {
  position: relative;
  flex: 0 0 100%;
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: #000;
}
.home-content {
  position: relative;
  flex: 1 1 auto;
  width: 100%;
  height: 100%;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: #000;
  will-change: transform;
}
.author-reveal-panel {
  position: absolute;
  inset: 0;
  z-index: 40;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: #171B24;
  will-change: transform;
  touch-action: pan-y;
  pointer-events: none;
}
.author-reveal-panel.open,
.author-reveal-panel.dragging {
  pointer-events: auto;
}
.sidebar-close-mask {
  position: absolute;
  inset: 0;
  z-index: 60;
  background: transparent;
}
.home-top {
  position: absolute;
  top: 0; left: 0; right: 0;
  height: 44px;
  z-index: 20;
  padding: 0 15px;
  display: flex;
  align-items: center;
  background: linear-gradient(to bottom, rgba(0, 0, 0, 0.5), transparent);
  pointer-events: none;
}
.home-menu {
  flex: 0 0 24px;
  width: 24px;
  height: 24px;
  margin-right: 8px;
  padding: 0;
  border: 0;
  background: transparent;
  color: #fff;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  pointer-events: auto;
}
.home-menu svg {
  width: 24px;
  height: 24px;
  display: block;
  transform: rotateY(180deg);
}
.home-tabs {
  position: relative;
  flex: 1;
  min-width: 0;
  height: 100%;
  display: flex;
  align-items: center;
  pointer-events: auto;
}
.home-search {
  flex: 0 0 24px;
  width: 24px;
  height: 24px;
  margin-left: 8px;
  padding: 0;
  border: 0;
  background: transparent;
  color: #fff;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  pointer-events: auto;
}
.home-search svg,
.home-search img { width: 24px; height: 24px; display: block; object-fit: contain; }
.home-tab {
  flex: 1;
  height: 100%;
  border: 0;
  background: transparent;
  padding: 0;
  color: rgba(255, 255, 255, 0.7);
  font-size: 17px;
  font-weight: 700;
  cursor: pointer;
  transition: color 0.25s;
  text-shadow: 0 1px 3px rgba(0, 0, 0, 0.35);
}
.home-tab.active { color: #fff; }
.home-indicator {
  position: absolute;
  bottom: 3px;
  left: calc(12.5% - 13px);
  width: 26px;
  height: 2.6px;
  border-radius: 5px;
  background: #fff;
  transition: left 0.3s cubic-bezier(0.22, 0.61, 0.36, 1);
}
.home-indicator.dragging { transition: none; }
.home.is-long { background: #151724; }
.home.is-long .home-top { background: #151724; }
.home.safe-top-reserve .home-top {
  position: relative;
  flex: 0 0 44px;
  background: #151724;
}
.home.is-long .home-page,
.home.is-long .home-content,
.home.is-long .feed-wrap { background: #151724; }
.feed-wrap {
  position: relative;
  flex: 1;
  min-height: 0;
  overflow: hidden;
  background: #000;
  touch-action: pan-y;
}
.home-track {
  display: flex;
  width: 100%;
  height: 100%;
  will-change: transform;
}
.home-pane {
  position: relative;
  flex: 0 0 100%;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: #000;
}
.home-pane[data-tab="long"] { background: #151724; }
.feed-layer { width: 100%; height: 100%; }

.state-box {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  color: rgba(255, 255, 255, 0.8);
  font-size: 14px;
  text-align: center;
  padding: 24px;
}
.state-box p { margin: 0; }
.big-spinner {
  width: 30px; height: 30px;
  border: 2.5px solid rgba(255, 255, 255, 0.22);
  border-top-color: #fff;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}
@keyframes spin { to { transform: rotate(360deg); } }

.home-idle-loading {
  position: absolute;
  inset: 0;
  z-index: 40;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  background: rgba(0, 0, 0, 0.45);
  color: #fff;
  font-size: 13px;
  pointer-events: none;
}
.more-loading {
  position: absolute;
  left: 50%; bottom: 14px;
  transform: translateX(-50%);
  color: rgba(255, 255, 255, 0.7);
  font-size: 12px;
  pointer-events: none;
}

.home-toast {
  position: absolute;
  left: 50%;
  bottom: 30px;
  transform: translateX(-50%);
  z-index: 40;
  padding: 7px 14px;
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.72);
  border: 1px solid rgba(255, 255, 255, 0.1);
  color: #fff;
  font-size: 13px;
  white-space: nowrap;
  pointer-events: none;
}

.app-dialog-mask {
  position: absolute;
  inset: 0;
  z-index: 70;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.55);
}
.app-dialog {
  width: 304px;
  max-width: calc(100% - 40px);
  box-sizing: border-box;
  padding: 26px 22px 18px;
  border-radius: 24px;
  background: #1B202A;
  border: 1px solid #2C3444;
  text-align: center;
}
.app-dialog-accent {
  width: 36px;
  height: 4px;
  margin: 0 auto;
  border-radius: 8px;
  background: linear-gradient(135deg, #FF7A8F, #FF4D6D, #FF2C55);
  opacity: 0.85;
}
.app-dialog-title {
  margin: 16px 0 0;
  color: #F5F5F7;
  font-size: 18px;
  font-weight: 700;
  line-height: 1.35;
}
.app-dialog-message {
  margin: 10px 0 0;
  color: #B8B8C0;
  font-size: 14px;
  line-height: 1.65;
}
.app-dialog-actions {
  display: flex;
  gap: 10px;
  margin-top: 22px;
}
.app-dialog-btn {
  flex: 1;
  height: 46px;
  border-radius: 24px;
  font-size: 15px;
  font-weight: 700;
  cursor: pointer;
}
.app-dialog-btn.secondary {
  background: #202530;
  border: 1px solid #2C3444;
  color: #B8B8C0;
}
.app-dialog-btn.primary {
  background: linear-gradient(315deg, #FF7A8F, #FF4D6D, #FF2C55);
  border: 1px solid rgba(255, 255, 255, 0.2);
  color: #fff;
}

.fade-enter-active, .fade-leave-active { transition: opacity 0.2s; }
.fade-enter-from, .fade-leave-to { opacity: 0; }
</style>