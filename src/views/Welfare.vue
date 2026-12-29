<script setup>
defineOptions({ name: 'Welfare' })
import { computed, nextTick, onActivated, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useKeepAliveScroll } from '@/utils/keepAliveScroll'
import { useAuthStore } from '@/stores/auth'
import { contentApi, welfareApi } from '@/api'
import { assetUrl } from '@/utils/request'
import { formatCount, formatDuration } from '@/utils/format'

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const rootEl = ref(null)
useKeepAliveScroll(rootEl)

const PAGE_SIZE = 10
const FILL_MAX_TABS = 4
const TABS_FALLBACK_HEIGHT = 39
const TABS_HIDE_ACCUM = 8
const TABS_SHOW_ACCUM = 2
const TOP_TABS = [
  { key: 'gallery', label: '图集' },
  { key: 'anime', label: '动漫' },
  { key: 'audio', label: '语音' }
]

const topTab = ref('gallery')
const topTrackIndex = computed(() => {
  const idx = TOP_TABS.findIndex((t) => t.key === topTab.value)
  return idx < 0 ? 0 : idx
})

const toast = ref('')
let toastTimer = null

function showToast(msg) {
  toast.value = msg
  if (toastTimer) clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toast.value = '' }, 1800)
}

/* ------------------------------ 准入 / 作品锁（post 矩阵） ------------------------------ */
const access = ref(null)
const accessLoaded = ref(false)
let accessPromise = null
const dialog = ref(null)

async function loadAccess(force = false) {
  if (accessPromise && !force) return accessPromise
  accessPromise = (async () => {
    try {
      access.value = (await contentApi.access()) || null
    } catch (_) {
      access.value = null
    } finally {
      accessLoaded.value = true
    }
  })()
  return accessPromise
}

async function ensureAccessLoaded() {
  if (!accessLoaded.value) await loadAccess()
}

function lockKind(section) {
  const data = access.value
  if (!data) return accessLoaded.value ? (auth.isLogin ? 'vip' : 'guest') : 'none'
  const level = data.my_level ?? (auth.isLogin ? -1 : 0)
  const entry = data.matrix?.[String(level)]?.[section]
  // fail-closed：矩阵缺格同样拦，不默认放行
  if (!entry || Number(entry.allow) !== 1) return auth.isLogin ? 'vip' : 'guest'
  return 'none'
}

function lockMessage(section, fallback) {
  // 未登录先提示登录，不直接甩会员开通文案
  if (!auth.isLogin) return '登录后才能浏览'
  const need = access.value?.section_need?.[section]
  if (need && need.need_level !== null && need.need_level !== undefined) {
    const needLevel = Number(need.need_level)
    if (needLevel >= 1) return `需要开通「${need.need_level_name || '会员'}」才能浏览`
    if (needLevel === 0) return '需要登录后才能浏览'
    return '需要注册登录后才能浏览'
  }
  return fallback
}

function showLockDialog(section, kind) {
  if (kind === 'guest') {
    dialog.value = {
      title: '登录后查看',
      message: '该板块需要登录后才能浏览',
      negative: '再逛逛',
      positive: '登录 / 注册',
      action: 'login'
    }
    return
  }
  if (!auth.vipEnabled) {
    dialog.value = {
      title: '暂未开放',
      message: '会员功能暂未开放，暂时无法浏览该板块',
      negative: '再逛逛',
      positive: '知道了',
      action: ''
    }
    return
  }
  dialog.value = {
    title: '需要会员',
    message: lockMessage(section, '该板块需要会员才能浏览'),
    negative: '再逛逛',
    positive: '去开通会员',
    action: 'profile'
  }
}

function closeDialog() {
  dialog.value = null
}

function dialogPositive() {
  const action = dialog.value?.action
  dialog.value = null
  if (action === 'login') router.push({ name: 'login', query: { redirect: route.fullPath } })
  else if (action === 'profile') router.push('/profile')
}

/* ------------------------------ 数据状态（一级 3 页各自独立） ------------------------------ */
function makeSection(key) {
  return {
    key,
    inited: false,
    guest: false,
    tabs: [],
    tabsLoaded: false,
    tabsLoading: false,
    activeTabId: 0,
    states: {}
  }
}

const sections = reactive({
  gallery: makeSection('gallery'),
  anime: makeSection('anime'),
  audio: makeSection('audio')
})

const scrollEls = {}
const tabsScrollEls = {}

function setScrollEl(key, el) {
  if (el) scrollEls[key] = el
  else delete scrollEls[key]
}

const tabsTracking = {}

function makeTabsTracking() {
  return {
    baseHeight: 0,
    mode: 'top', // top：顶部跟手收缩；hidden：已收起；sticky：手动唤出的吸顶态
    lastTop: 0,
    accum: 0,
    lastDir: 0
  }
}

function trackingOf(key) {
  if (!tabsTracking[key]) tabsTracking[key] = makeTabsTracking()
  return tabsTracking[key]
}

function tabsHeight(key) {
  const tr = trackingOf(key)
  if (tr.baseHeight > 0) return tr.baseHeight
  const wrap = tabsScrollEls[key]
  const row = wrap?.querySelector('.wf-tabs-row')
  const h = wrap?.offsetHeight || row?.offsetHeight || wrap?.scrollHeight || 0
  if (h > 0) tr.baseHeight = h
  return tr.baseHeight || TABS_FALLBACK_HEIGHT
}

const tabsRefSetters = {
  gallery: (el) => setTabsScrollEl('gallery', el),
  anime: (el) => setTabsScrollEl('anime', el),
  audio: (el) => setTabsScrollEl('audio', el)
}

function setTabsScrollEl(key, el) {
  if (el) {
    tabsScrollEls[key] = el
    const tr = trackingOf(key)
    const row = el.querySelector('.wf-tabs-row')
    const h = el.offsetHeight || row?.offsetHeight || el.scrollHeight
    if (h > 0) tr.baseHeight = h
    if (!el.dataset.wfTabsInit) {
      el.dataset.wfTabsInit = '1'
      el.classList.remove('is-tabs-hidden')
      el.classList.add('is-tabs-follow')
      el.style.transform = ''
      el.style.opacity = ''
      el.style.removeProperty('--wf-tabs-y')
      el.style.removeProperty('--wf-tabs-scale')
      tr.mode = 'top'
      tr.lastTop = 0
      tr.accum = 0
      tr.lastDir = 0
    }
  } else {
    delete tabsScrollEls[key]
  }
}

/** 顶部阶段（scrollTop 0 ~ 分类栏高度）：只改 transform/opacity，分类栏贴在列表上沿逐步收缩移出 */
function applyTabsTop(key, top) {
  const wrap = tabsScrollEls[key]
  if (!wrap) return
  const h = tabsHeight(key)
  const p = Math.min(1, Math.max(0, top / h))
  wrap.style.transform = `translate3d(0, ${(-top).toFixed(2)}px, 0)`
  wrap.style.opacity = `${Math.max(0, 1 - p * 1.05).toFixed(3)}`
  wrap.style.setProperty('--wf-tabs-y', `${(-p * 8).toFixed(2)}px`)
  wrap.style.setProperty('--wf-tabs-scale', `${(1 - p * 0.18).toFixed(3)}`)
}

function setTabsMode(key, next, top = 0) {
  const wrap = tabsScrollEls[key]
  if (!wrap) return
  const tr = trackingOf(key)
  tr.mode = next
  wrap.classList.toggle('is-tabs-follow', next === 'top')
  wrap.classList.toggle('is-tabs-hidden', next === 'hidden')
  if (next === 'top') {
    applyTabsTop(key, top)
    return
  }
  // sticky / hidden 交给 CSS transition 做平滑上滑/下滑
  wrap.style.transform = ''
  wrap.style.opacity = ''
  wrap.style.removeProperty('--wf-tabs-y')
  wrap.style.removeProperty('--wf-tabs-scale')
}

/** 按当前滚动位置重置手势状态：切分类、切板块、返回页面时用 */
function resetTabsTracking(key, scrollTop, { show = false } = {}) {
  const top = Math.max(0, Number(scrollTop) || 0)
  const h = tabsHeight(key)
  const tr = trackingOf(key)
  tr.lastTop = top
  tr.accum = 0
  tr.lastDir = 0
  if (top <= 1) {
    setTabsMode(key, 'top', 0)
  } else if (show) {
    setTabsMode(key, 'sticky')
  } else if (top < h) {
    setTabsMode(key, 'top', top)
  } else {
    setTabsMode(key, 'hidden')
  }
}

function handleTabsScroll(key, scrollTop) {
  const wrap = tabsScrollEls[key]
  if (!wrap) return
  const tr = trackingOf(key)
  const top = Math.max(0, Number(scrollTop) || 0)
  const h = tabsHeight(key)
  const delta = top - tr.lastTop
  tr.lastTop = top

  if (top <= 1) {
    tr.accum = 0
    tr.lastDir = 0
    if (tr.mode !== 'top') setTabsMode(key, 'top', 0)
    else applyTabsTop(key, 0)
    return
  }

  // 还在顶部分类栏高度范围内：跟手贴边收缩（纯 transform，无高度重排）
  if (top < h) {
    if (tr.mode === 'top' || tr.mode === 'hidden') {
      if (tr.mode !== 'top') setTabsMode(key, 'top', top)
      else applyTabsTop(key, top)
    } else if (tr.mode === 'sticky') {
      // 吸顶展示时保持可见，等列表滑过分类栏高度后再判断收起
      if (delta > 0) tr.accum += delta
      else if (delta < 0) tr.accum = 0
    }
    return
  }

  // 列表已经滑过分类栏高度
  if (tr.mode === 'top') {
    setTabsMode(key, 'hidden')
    tr.accum = 0
    tr.lastDir = 0
    return
  }
  if (!delta) return
  const dir = delta > 0 ? 1 : -1
  if (dir !== tr.lastDir) {
    tr.lastDir = dir
    tr.accum = 0
  }
  tr.accum += Math.abs(delta)

  // 任意滚动深度：手指往下带（列表往回滚）一点点就立刻唤出分类栏
  if (tr.mode === 'hidden' && dir === -1 && tr.accum >= TABS_SHOW_ACCUM) {
    setTabsMode(key, 'sticky')
    tr.accum = 0
    tr.lastDir = 0
  } else if (tr.mode === 'sticky' && dir === 1 && tr.accum >= TABS_HIDE_ACCUM) {
    setTabsMode(key, 'hidden')
    tr.accum = 0
    tr.lastDir = 0
  }
}

function sectionOf(key) {
  return sections[key]
}

function makeSubState() {
  return {
    items: [],
    page: 1,
    total: 0,
    hasMore: false,
    loaded: false,
    loading: false,
    loadingMore: false,
    error: '',
    scrollTop: 0,
    seq: 0
  }
}

function getState(sectionKey, tabId) {
  const s = sections[sectionKey]
  const k = String(tabId || 0)
  if (!s.states[k]) s.states[k] = makeSubState()
  return s.states[k]
}

function peekState(sectionKey, tabId) {
  const s = sections[sectionKey]
  return s.states[String(tabId || 0)] || null
}

function activeStateOf(sectionKey) {
  return peekState(sectionKey, sections[sectionKey].activeTabId)
}

/* ------------------------------ 数据整理 ------------------------------ */
function ratioOf(w, h) {
  const W = Number(w), H = Number(h)
  return W > 0 && H > 0 ? W / H : 0
}

function coverOf(raw) {
  const list = Array.isArray(raw?.cover_urls) ? raw.cover_urls : []
  return assetUrl(raw?.cover_url || raw?.cover || list[0] || '')
}

function normalizeItem(sectionKey, raw) {
  const author = String(raw?.author_name || '').trim() || '官方'
  const title = String(raw?.title || '').trim() || '无标题'
  if (sectionKey === 'gallery') {
    const imageCount = Number(raw?.image_count) > 0
      ? Number(raw.image_count)
      : (Array.isArray(raw?.images) ? raw.images.length : 0)
    const likeCount = Number(raw?.like_count) || 0
    return {
      id: raw?.id,
      title,
      cover: coverOf(raw),
      coverRatio: ratioOf(raw?.cover_width, raw?.cover_height) || 0.75,
      imageCount,
      author,
      likeCount,
      likeText: formatCount(likeCount),
      liked: !!raw?.liked
    }
  }
  if (sectionKey === 'anime') {
    const imageCount = Number(raw?.image_count) > 0
      ? Number(raw.image_count)
      : (Array.isArray(raw?.images) ? raw.images.length : 0)
    const pages = imageCount > 0 ? imageCount : (Number(raw?.pdf_pages) || 0)
    return {
      id: raw?.id,
      title,
      cover: coverOf(raw),
      pages,
      author
    }
  }
  const duration = Number(raw?.duration) || 0
  const playCount = Number(raw?.play_count) || 0
  return {
    id: raw?.id,
    title,
    cover: coverOf(raw),
    author,
    duration,
    durationText: duration > 0 ? formatDuration(duration) : '',
    playCount,
    playCountText: formatCount(playCount),
    needVip: !!raw?.need_vip
  }
}

function apiOf(sectionKey) {
  if (sectionKey === 'anime') return welfareApi.anime
  if (sectionKey === 'audio') return welfareApi.audio
  return welfareApi.gallery
}

/* ------------------------------ 图集：对齐社区的自然比例瀑布流 ------------------------------ */
const GALLERY_WIDE_BREAKPOINT = 768
const GALLERY_WIDE_MAX = 1120
const GALLERY_MOBILE_MAX = 500
const galleryCols = ref(
  typeof window !== 'undefined' && window.innerWidth >= GALLERY_WIDE_BREAKPOINT ? 3 : 2
)
const galleryLayouts = reactive({})

function galleryColumnWidth() {
  const cols = galleryCols.value
  const viewport = typeof window !== 'undefined' ? window.innerWidth : 390
  const frameW = Math.min(viewport, cols >= 3 ? GALLERY_WIDE_MAX : GALLERY_MOBILE_MAX)
  if (cols >= 3) return Math.max(140, (frameW - 40 - 14 * (cols - 1)) / cols)
  return Math.max(120, (frameW - 20 - 8) / cols)
}

function estimateGalleryCardHeight(item) {
  const w = galleryColumnWidth()
  const coverH = w / (item.coverRatio || 0.75)
  // 标题最多两行 + 底部作者/点赞行 + 卡片内边距，与社区帖子卡片同口径
  return coverH + 82
}

function buildGalleryLayout(tabId, { reset = false } = {}) {
  const key = String(tabId || 0)
  const st = peekState('gallery', tabId)
  if (!st) return
  const cols = galleryCols.value
  const prev = galleryLayouts[key]
  if (!prev || prev.cols !== cols || reset || prev.count > st.items.length) {
    galleryLayouts[key] = {
      cols,
      columns: Array.from({ length: cols }, () => []),
      heights: new Array(cols).fill(0),
      count: 0
    }
  }
  const layout = galleryLayouts[key]
  for (let i = layout.count; i < st.items.length; i += 1) {
    const item = st.items[i]
    let shortest = 0
    for (let c = 1; c < cols; c += 1) {
      if (layout.heights[c] < layout.heights[shortest]) shortest = c
    }
    layout.columns[shortest].push(item)
    layout.heights[shortest] += estimateGalleryCardHeight(item)
  }
  layout.count = st.items.length
}

function galleryColumnsFor(tabId) {
  const layout = galleryLayouts[String(tabId || 0)]
  if (layout && layout.cols === galleryCols.value) return layout.columns
  const st = peekState('gallery', tabId)
  return [st ? st.items : []]
}

function rebuildAllGalleryLayouts() {
  Object.keys(galleryLayouts).forEach((key) => { delete galleryLayouts[key] })
  const s = sections.gallery
  if (!s) return
  Object.keys(s.states).forEach((key) => {
    const st = s.states[key]
    if (st && st.items && st.items.length) buildGalleryLayout(key, { reset: true })
  })
}

function updateGalleryCols() {
  const next = typeof window !== 'undefined' && window.innerWidth >= GALLERY_WIDE_BREAKPOINT ? 3 : 2
  if (next === galleryCols.value) return
  galleryCols.value = next
  rebuildAllGalleryLayouts()
}

function onGalleryCoverLoad(item, event) {
  const img = event?.target
  const ratio = ratioOf(img?.naturalWidth, img?.naturalHeight)
  if (!ratio) return
  if (Math.abs(ratio - (item.coverRatio || 0)) > 0.015) item.coverRatio = ratio
}

const galleryLikeBurstId = ref(0)
const galleryLikeBurstKey = ref(0)
let galleryLikeBurstTimer = null
function triggerGalleryLikeBurst(id) {
  galleryLikeBurstId.value = Number(id)
  galleryLikeBurstKey.value += 1
  if (galleryLikeBurstTimer) clearTimeout(galleryLikeBurstTimer)
  galleryLikeBurstTimer = setTimeout(() => { galleryLikeBurstId.value = 0 }, 560)
}

function galleryAuthorInitial(name) {
  const text = String(name || '').trim()
  return text ? text.slice(0, 1) : '官'
}

async function onGalleryLike(item) {
  if (!item?.id) return
  if (!auth.isLogin) {
    showToast('登录后可点赞')
    return
  }
  const prevLiked = !!item.liked
  const prevCount = Number(item.likeCount) || 0
  const next = !prevLiked
  item.liked = next
  item.likeCount = Math.max(0, prevCount + (next ? 1 : -1))
  if (next) triggerGalleryLikeBurst(item.id)
  try {
    const res = await welfareApi.like('gallery', item.id)
    if (res && res.like_count !== undefined) item.likeCount = Math.max(0, Number(res.like_count) || 0)
    if (res && res.count !== undefined && res.like_count === undefined) item.likeCount = Math.max(0, Number(res.count) || 0)
    if (res && res.liked !== undefined) item.liked = Number(res.liked) === 1 || res.liked === true
  } catch (e) {
    item.liked = prevLiked
    item.likeCount = prevCount
    showToast(e?.message || '操作失败，请稍后重试')
  }
}

/* ------------------------------ 二级标签与列表请求 ------------------------------ */
function scrollTabIntoView(sectionKey, tabId) {
  nextTick(() => {
    const wrap = tabsScrollEls[sectionKey]
    if (!wrap) return
    const btn = wrap.querySelector(`[data-tab-id="${tabId}"]`)
    if (!btn) return
    const left = Math.max(0, (btn.offsetLeft || 0) - 12)
    wrap.scrollTo({ left, behavior: 'smooth' })
  })
}

function maybeLoadMoreIfShort(sectionKey, tabId) {
  nextTick(() => {
    if (Number(sections[sectionKey].activeTabId) !== Number(tabId)) return
    const el = scrollEls[sectionKey]
    const st = peekState(sectionKey, tabId)
    if (!el || !st || !st.hasMore || st.loading || st.loadingMore) return
    if (el.scrollHeight <= el.clientHeight + 4) {
      fetchPage(sectionKey, tabId, st.page + 1)
    }
  })
}

async function fetchPage(sectionKey, tabId, page) {
  const st = getState(sectionKey, tabId)
  if (st.loading || st.loadingMore) return
  if (page > 1 && !st.hasMore) return

  if (page > 1) st.loadingMore = true
  else {
    st.loading = true
    st.error = ''
  }
  const seq = ++st.seq
  try {
    const res = await apiOf(sectionKey)({
      page,
      limit: PAGE_SIZE,
      tab_id: Number(tabId) || 0
    })
    if (seq !== st.seq) return
    const list = (res?.list || []).map((item) => normalizeItem(sectionKey, item))
    if (page <= 1) {
      st.items = list
      st.page = 1
    } else {
      const known = new Set(st.items.map((it) => it.id))
      st.items = st.items.concat(list.filter((it) => !known.has(it.id)))
      st.page = page
    }
    st.total = Number(res?.total) || 0
    st.hasMore = !!res?.has_more
    st.loaded = true
    st.error = ''
    if (sectionKey === 'gallery') buildGalleryLayout(tabId, { reset: page <= 1 })
    if (Number(sections[sectionKey].activeTabId) === Number(tabId)) {
      maybeLoadMoreIfShort(sectionKey, tabId)
    }
  } catch (e) {
    if (seq !== st.seq) return
    if (e?.code === 401 || e?.httpStatus === 401) {
      sections[sectionKey].guest = true
      return
    }
    if (page <= 1) {
      st.error = e?.message || '加载失败，请稍后重试'
    } else {
      showToast(e?.message || '加载失败，请稍后重试')
    }
  } finally {
    if (seq === st.seq) {
      st.loading = false
      st.loadingMore = false
    }
  }
}

async function ensureSectionInit(sectionKey) {
  const s = sections[sectionKey]
  if (s.inited) return
  s.inited = true
  s.tabsLoading = true
  try {
    const res = await welfareApi.tabs(sectionKey)
    const list = Array.isArray(res) ? res : (res?.list || [])
    s.tabs = Array.isArray(list) ? list : []
  } catch (_) {
    s.tabs = []
  } finally {
    s.tabsLoaded = true
    s.tabsLoading = false
  }
  const def = s.tabs.find((t) => t.sort_mode === 'new') || s.tabs[0]
  s.activeTabId = def ? Number(def.id) : 0
  if (s.tabs.length) scrollTabIntoView(sectionKey, s.activeTabId)
  fetchPage(sectionKey, s.activeTabId, 1)
}

function selectSubTab(sectionKey, tabId) {
  const s = sections[sectionKey]
  const next = Number(tabId)
  if (Number(s.activeTabId) === next) return
  const el = scrollEls[sectionKey]
  const cur = peekState(sectionKey, s.activeTabId)
  if (el && cur) cur.scrollTop = el.scrollTop
  s.activeTabId = next
  const st = getState(sectionKey, next)
  scrollTabIntoView(sectionKey, next)
  if (!st.loaded && !st.loading) fetchPage(sectionKey, next, 1)
  nextTick(() => {
    const scroll = scrollEls[sectionKey]
    if (scroll) scroll.scrollTop = st.scrollTop || 0
    resetTabsTracking(sectionKey, scroll ? scroll.scrollTop : 0, { show: true })
  })
}

function onListScroll(e, sectionKey) {
  const el = e.target
  if (!el) return
  const s = sections[sectionKey]
  const st = peekState(sectionKey, s.activeTabId)
  if (!st) return
  st.scrollTop = el.scrollTop
  handleTabsScroll(sectionKey, el.scrollTop)
  if (st.loaded && st.hasMore && !st.loading && !st.loadingMore &&
      el.scrollHeight - el.scrollTop - el.clientHeight < 380) {
    fetchPage(sectionKey, s.activeTabId, st.page + 1)
  }
}

function retrySection(sectionKey) {
  const s = sections[sectionKey]
  if (s.guest) s.guest = false
  if (!s.inited) {
    ensureSectionInit(sectionKey)
    return
  }
  const st = getState(sectionKey, s.activeTabId)
  st.error = ''
  st.seq++
  st.loading = false
  st.loadingMore = false
  fetchPage(sectionKey, s.activeTabId, 1)
}

/* ------------------------------ 一级 TAB 左右滑（ViewPager2 手感） ------------------------------ */
function makeSwipeState() {
  return reactive({
    offset: 0,
    animating: false,
    axis: '',
    startX: 0,
    startY: 0,
    startT: 0,
    width: 1,
    timer: null
  })
}

const topSwipe = makeSwipeState()

function trackStyle(index, swipe) {
  const x = `calc(${-index * 100}% + ${swipe.offset}px)`
  return {
    transform: `translate3d(${x}, 0, 0)`,
    transition: swipe.animating ? 'transform .24s cubic-bezier(.22,.61,.36,1)' : 'none'
  }
}

function stopSwipeAnimation(swipe) {
  if (swipe.timer) clearTimeout(swipe.timer)
  swipe.timer = null
  swipe.animating = false
  swipe.offset = 0
  swipe.axis = ''
}

function onSwipeStart(swipe, e) {
  if (!e.touches || e.touches.length !== 1) return
  if (swipe.timer) clearTimeout(swipe.timer)
  swipe.timer = null
  const t = e.touches[0]
  swipe.animating = false
  swipe.axis = ''
  swipe.offset = 0
  swipe.startX = t.clientX
  swipe.startY = t.clientY
  swipe.startT = performance.now()
  swipe.width = e.currentTarget?.clientWidth || 1
}

function onSwipeMove(swipe, e, index, count) {
  if (!e.touches || e.touches.length !== 1) return
  if (count <= 1) return
  const t = e.touches[0]
  const dx = t.clientX - swipe.startX
  const dy = t.clientY - swipe.startY
  if (!swipe.axis) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 6) return
    swipe.axis = Math.abs(dx) > Math.abs(dy) ? 'h' : 'v'
  }
  if (swipe.axis !== 'h') return
  if (e.cancelable) e.preventDefault()
  const atStart = index <= 0 && dx > 0
  const atEnd = index >= count - 1 && dx < 0
  swipe.offset = atStart || atEnd ? dx * 0.3 : dx
}

function onSwipeEnd(swipe, index, count, stepFn) {
  if (swipe.axis !== 'h') {
    swipe.axis = ''
    swipe.offset = 0
    return
  }
  const dx = swipe.offset
  const dt = Math.max(1, performance.now() - swipe.startT)
  const velocity = dx / dt
  const threshold = Math.min(90, swipe.width * 0.22)
  let step = 0
  if (dx < -threshold || (velocity < -0.35 && dx < -16)) step = 1
  else if (dx > threshold || (velocity > 0.35 && dx > 16)) step = -1
  const canMove = step !== 0 && ((step === 1 && index < count - 1) || (step === -1 && index > 0))
  if (canMove) stepFn(step)
  swipe.axis = ''
  swipe.offset = 0
  swipe.animating = true
  swipe.timer = setTimeout(() => {
    swipe.animating = false
    swipe.timer = null
  }, 260)
}

function onSwipeCancel(swipe) {
  if (swipe.axis === 'h') {
    swipe.animating = true
    swipe.timer = setTimeout(() => {
      swipe.animating = false
      swipe.timer = null
    }, 260)
  }
  swipe.offset = 0
  swipe.axis = ''
}

function selectTopTab(key, { instant = false } = {}) {
  if (topTab.value === key) return
  if (!instant) stopSwipeAnimation(topSwipe)
  topTab.value = key
  ensureSectionInit(key)
  nextTick(() => {
    const sc = scrollEls[key]
    resetTabsTracking(key, sc ? sc.scrollTop : 0)
  })
}

function moveTopByStep(step) {
  const next = topTrackIndex.value + step
  if (next < 0 || next >= TOP_TABS.length) return false
  selectTopTab(TOP_TABS[next].key, { instant: true })
  return true
}

/* ------------------------------ 点击内容（作品锁） ------------------------------ */
async function openWelfare(sectionKey, item) {
  if (!item?.id) return
  await ensureAccessLoaded()
  const kind = lockKind('post')
  if (kind !== 'none') {
    showLockDialog('post', kind)
    return
  }
  if (sectionKey === 'gallery') {
    router.push('/welfare/gallery/' + item.id)
  } else if (sectionKey === 'anime') {
    router.push('/welfare/anime/' + item.id)
  } else {
    router.push('/welfare/audio/' + item.id)
  }
}

function goLogin() {
  router.push({ name: 'login', query: { redirect: route.fullPath } })
}

function hideBrokenImg(e) {
  if (e?.target) e.target.style.opacity = '0'
}

onMounted(() => {
  ensureSectionInit('gallery')
  if (typeof window !== 'undefined') window.addEventListener('resize', updateGalleryCols)
})

onActivated(() => {
  nextTick(() => {
    TOP_TABS.forEach((t) => resetTabsTracking(t.key, scrollEls[t.key]?.scrollTop || 0))
  })
})

onBeforeUnmount(() => {
  if (toastTimer) clearTimeout(toastTimer)
  if (galleryLikeBurstTimer) clearTimeout(galleryLikeBurstTimer)
  if (typeof window !== 'undefined') window.removeEventListener('resize', updateGalleryCols)
  stopSwipeAnimation(topSwipe)
})
</script>

<template>
  <div ref="rootEl" class="wf-page">
    <header class="wf-top">
      <button
        v-for="tab in TOP_TABS"
        :key="tab.key"
        type="button"
        class="wf-top-tab"
        :class="{ active: topTab === tab.key }"
        @click="selectTopTab(tab.key)"
      >{{ tab.label }}</button>
    </header>

    <div
      class="wf-viewport"
      @touchstart="onSwipeStart(topSwipe, $event)"
      @touchmove="onSwipeMove(topSwipe, $event, topTrackIndex, TOP_TABS.length)"
      @touchend="onSwipeEnd(topSwipe, topTrackIndex, TOP_TABS.length, moveTopByStep)"
      @touchcancel="onSwipeCancel(topSwipe)"
    >
      <div class="wf-track" :style="trackStyle(topTrackIndex, topSwipe)">
        <section v-for="top in TOP_TABS" :key="top.key" class="wf-slide">
          <template v-if="sectionOf(top.key).guest">
            <div class="wf-guest">
              <h3 class="wf-guest-title">请先登录</h3>
              <p class="wf-guest-hint">登录后可继续浏览福利内容</p>
              <button type="button" class="wf-guest-btn" @click="goLogin">登录 / 注册</button>
            </div>
          </template>
          <template v-else>
            <div
              v-if="sectionOf(top.key).tabs.length"
              class="wf-tabs-scroll is-scroll-tabs"
              :ref="tabsRefSetters[top.key]"
            >
              <div
                class="wf-tabs-row"
                :class="{ 'is-fill': sectionOf(top.key).tabs.length <= FILL_MAX_TABS }"
              >
                <button
                  v-for="t in sectionOf(top.key).tabs"
                  :key="t.id"
                  type="button"
                  class="wf-subtab"
                  :class="{ active: Number(sectionOf(top.key).activeTabId) === Number(t.id) }"
                  :data-tab-id="t.id"
                  @click="selectSubTab(top.key, t.id)"
                >
                  <span class="wf-subtab-label">{{ t.name }}</span>
                  <i class="wf-subtab-indicator"></i>
                </button>
              </div>
            </div>

            <div class="wf-body">
              <div
                class="wf-scroll"
                :class="{ 'is-scroll-tabs': sectionOf(top.key).tabs.length }"
                :ref="(el) => setScrollEl(top.key, el)"
                @scroll="onListScroll($event, top.key)"
              >
                <template v-if="activeStateOf(top.key)">
                  <div
                    v-if="activeStateOf(top.key).error && !activeStateOf(top.key).items.length"
                    class="wf-state"
                  >
                    <p class="wf-state-text">{{ activeStateOf(top.key).error }}</p>
                    <button type="button" class="wf-state-btn" @click="retrySection(top.key)">重试</button>
                  </div>

                  <div
                    v-else-if="activeStateOf(top.key).loaded && !activeStateOf(top.key).items.length && !activeStateOf(top.key).loading"
                    class="wf-state"
                  >
                    <p class="wf-state-text">暂无内容</p>
                  </div>

                  <template v-else-if="activeStateOf(top.key).items.length">
                    <div v-if="top.key === 'gallery'" class="wf-gallery-waterfall">
                      <div
                        v-for="(column, colIdx) in galleryColumnsFor(sectionOf(top.key).activeTabId)"
                        :key="colIdx"
                        class="wf-gallery-col"
                      >
                        <article
                          v-for="(item, idx) in column"
                          :key="item.id"
                          class="wf-gallery-card cascade-item"
                          :style="{ '--cascade-i': Math.min(idx % 20, 11) }"
                          @click="openWelfare('gallery', item)"
                        >
                          <div
                            class="wf-gallery-cover-wrap"
                            :style="{ aspectRatio: String(item.coverRatio || 0.75) }"
                          >
                            <img
                              class="wf-gallery-cover"
                              :src="item.cover"
                              :alt="item.title"
                              loading="lazy"
                              decoding="async"
                              @load="onGalleryCoverLoad(item, $event)"
                              @error="hideBrokenImg"
                            >
                            <span v-if="item.imageCount > 1" class="wf-gallery-pill">
                              <svg viewBox="0 0 24 24" width="11" height="11" aria-hidden="true">
                                <rect x="3.5" y="7" width="13" height="13" rx="2.2" fill="none" stroke="currentColor" stroke-width="2" />
                                <path d="M7.5 4h10a2.5 2.5 0 0 1 2.5 2.5v10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
                              </svg>
                              <span>{{ item.imageCount }}图</span>
                            </span>
                          </div>
                          <div class="wf-gallery-body">
                            <h4 class="wf-gallery-title">{{ item.title }}</h4>
                            <div class="wf-gallery-meta">
                              <span class="wf-gallery-avatar" aria-hidden="true">{{ galleryAuthorInitial(item.author) }}</span>
                              <span class="wf-gallery-author">{{ item.author }}</span>
                              <button
                                type="button"
                                class="wf-gallery-like"
                                :class="{ liked: item.liked, burst: galleryLikeBurstId === Number(item.id) }"
                                :aria-label="item.liked ? '取消点赞' : '点赞'"
                                @click.stop="onGalleryLike(item)"
                              >
                                <span class="wf-gallery-heart-wrap">
                                  <svg class="wf-gallery-heart" viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
                                    <path d="M12 20.3 4.9 13.7C2 11 2 6.6 4.8 4.3 7 2.5 10 2.9 12 5c2-2.1 5-2.5 7.2-.7C22 6.6 22 11 19.1 13.7L12 20.3z" />
                                  </svg>
                                  <span v-if="galleryLikeBurstId === Number(item.id)" :key="galleryLikeBurstKey" class="wf-gallery-like-burst" aria-hidden="true">♥</span>
                                </span>
                                <span class="wf-gallery-like-count">{{ formatCount(item.likeCount) }}</span>
                              </button>
                            </div>
                          </div>
                        </article>
                      </div>
                    </div>

                    <div v-else-if="top.key === 'anime'" class="wf-anime-grid">
                      <button
                        v-for="(item, idx) in activeStateOf(top.key).items"
                        :key="item.id"
                        type="button"
                        class="wf-anime-card cascade-item"
                        :style="{ '--cascade-i': Math.min(idx % 20, 11) }"
                        @click="openWelfare('anime', item)"
                      >
                        <div class="wf-anime-cover-wrap">
                          <img
                            class="wf-anime-cover"
                            :src="item.cover"
                            :alt="item.title"
                            loading="lazy"
                            @error="hideBrokenImg"
                          >
                          <span v-if="item.pages > 0" class="wf-anime-pill">共 {{ item.pages }} 页</span>
                        </div>
                        <span class="wf-anime-title">{{ item.title }}</span>
                        <span class="wf-anime-author">{{ item.author }}</span>
                      </button>
                    </div>

                    <div v-else class="wf-voice-list">
                      <button
                        v-for="(item, idx) in activeStateOf(top.key).items"
                        :key="item.id"
                        type="button"
                        class="wf-voice-item cascade-item"
                        :style="{ '--cascade-i': Math.min(idx % 20, 11) }"
                        @click="openWelfare('audio', item)"
                      >
                        <div class="wf-voice-cover-wrap">
                          <img
                            class="wf-voice-cover"
                            :src="item.cover"
                            :alt="item.title"
                            loading="lazy"
                            @error="hideBrokenImg"
                          >
                          <svg class="wf-voice-play" viewBox="0 0 28 28" aria-hidden="true">
                            <path fill="currentColor" d="M10.138 3.382C8.304 2.31 6 3.632 6 5.756v16.489c0 2.123 2.304 3.445 4.138 2.374l14.697-8.59c1.552-0.907 1.552-3.15 0-4.057z" />
                          </svg>
                        </div>
                        <div class="wf-voice-body">
                          <div class="wf-voice-title-row">
                            <span class="wf-voice-title">{{ item.title }}</span>
                            <span v-if="item.needVip" class="wf-voice-vip">会员</span>
                          </div>
                          <div class="wf-voice-author">{{ item.author }}</div>
                          <div class="wf-voice-meta">
                            <span v-if="item.duration > 0" class="wf-voice-duration">{{ item.durationText }}</span>
                            <span class="wf-voice-plays">{{ item.playCountText }} 次播放</span>
                          </div>
                        </div>
                      </button>
                    </div>
                  </template>
                </template>
              </div>

              <Transition name="sv-fade">
                <div
                  v-if="!activeStateOf(top.key) || (activeStateOf(top.key).loading && !activeStateOf(top.key).items.length)"
                  class="wf-skeleton sv-sk-panel"
                  aria-hidden="true"
                >
                  <div v-if="!sectionOf(top.key).tabs.length" class="wf-sk-tabs">
                    <span class="sv-sk-box wf-sk-tab" style="width: 52px;"></span>
                    <span class="sv-sk-box wf-sk-tab" style="width: 64px;"></span>
                    <span class="sv-sk-box wf-sk-tab" style="width: 56px;"></span>
                  </div>
                  <div v-if="top.key === 'gallery'" class="wf-sk-grid wf-sk-gallery">
                    <div v-for="n in 6" :key="n" class="wf-sk-card">
                      <span class="sv-sk-box wf-sk-cover"></span>
                      <span class="sv-sk-box wf-sk-line w70"></span>
                      <span class="sv-sk-box wf-sk-line w40 small"></span>
                    </div>
                  </div>
                  <div v-else-if="top.key === 'anime'" class="wf-sk-grid wf-sk-anime">
                    <div v-for="n in 9" :key="n" class="wf-sk-card">
                      <span class="sv-sk-box wf-sk-cover"></span>
                      <span class="sv-sk-box wf-sk-line w80"></span>
                      <span class="sv-sk-box wf-sk-line w50 small"></span>
                    </div>
                  </div>
                  <div v-else class="wf-sk-voice">
                    <div v-for="n in 6" :key="n" class="wf-sk-voice-row">
                      <span class="sv-sk-box wf-sk-vcover"></span>
                      <div class="wf-sk-vmain">
                        <span class="sv-sk-box wf-sk-line w70"></span>
                        <span class="sv-sk-box wf-sk-line w36 small"></span>
                        <span class="sv-sk-box wf-sk-line w44 small"></span>
                      </div>
                    </div>
                  </div>
                </div>
              </Transition>

              <div
                v-if="activeStateOf(top.key) && activeStateOf(top.key).items.length && (activeStateOf(top.key).loading || activeStateOf(top.key).loadingMore)"
                class="wf-paging-float"
              >
                <span class="sv-two-dots"><i></i><i></i></span>
              </div>
            </div>
          </template>
        </section>
      </div>
    </div>

    <!-- 作品锁弹窗 -->
    <div v-if="dialog" class="app-dialog-mask" @click.self="closeDialog">
      <div class="app-dialog">
        <div class="app-dialog-accent"></div>
        <h3 class="app-dialog-title">{{ dialog.title }}</h3>
        <p class="app-dialog-message">{{ dialog.message }}</p>
        <div class="app-dialog-actions">
          <button type="button" class="app-dialog-btn secondary" @click="closeDialog">{{ dialog.negative }}</button>
          <button type="button" class="app-dialog-btn primary" @click="dialogPositive">{{ dialog.positive }}</button>
        </div>
      </div>
    </div>

    <div v-if="toast" class="wf-toast">{{ toast }}</div>
  </div>
</template>

<style scoped>
.wf-page {
  position: relative;
  flex: 1;
  width: 100%;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  background: #151724;
  color: #F5F5F7;
  font-family: -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', sans-serif;
}

/* 顶部一级 TAB：图集 / 动漫 / 语音 */
.wf-top {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  padding: 8px 16px;
  background: #151724;
}
.wf-top-tab {
  border: 0;
  background: transparent;
  padding: 4px 6px 4px 0;
  margin: 0;
  color: #B8B8C0;
  font-size: 19px;
  line-height: 26px;
  font-weight: 400;
  cursor: pointer;
}
.wf-top-tab + .wf-top-tab { margin-left: 18px; }
.wf-top-tab.active { color: #F5F5F7; font-weight: 700; }

/* 三页常驻 + 横向跟手滑动 */
.wf-viewport {
  position: relative;
  flex: 1;
  min-height: 0;
  overflow: hidden;
  touch-action: pan-y;
}
.wf-track {
  display: flex;
  width: 100%;
  height: 100%;
  will-change: transform;
}
.wf-slide {
  position: relative;
  flex: 0 0 100%;
  width: 100%;
  min-width: 0;
  height: 100%;
  display: flex;
  flex-direction: column;
  background: #151724;
}

/* 二级标签：文字 + 底部指示线 */
.wf-tabs-scroll {
  flex-shrink: 0;
  overflow-x: auto;
  overflow-y: hidden;
  scrollbar-width: none;
  -webkit-overflow-scrolling: touch;
  background: #151724;
}
.wf-tabs-scroll::-webkit-scrollbar { display: none; }
.wf-tabs-row {
  display: flex;
  width: max-content;
  min-width: 100%;
  box-sizing: border-box;
  padding: 0 8px;
}
.wf-tabs-row.is-fill { width: 100%; }
/* 图集分类栏：悬浮在列表上方，跟随滚动做纯 transform 收缩 / 唤出，避免高度重排 */
.wf-tabs-scroll.is-scroll-tabs {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  z-index: 3;
  height: 39px;
  transform: translate3d(0, 0, 0);
  opacity: 1;
  transition: transform 0.24s cubic-bezier(0.22, 0.61, 0.36, 1), opacity 0.2s ease;
  will-change: transform, opacity;
}
.wf-tabs-scroll.is-scroll-tabs.is-tabs-follow {
  transition: none;
}
.wf-tabs-scroll.is-scroll-tabs.is-tabs-hidden {
  transform: translate3d(0, -100%, 0);
  opacity: 0;
  pointer-events: none;
}
.wf-tabs-scroll.is-scroll-tabs .wf-tabs-row {
  transform: translate3d(0, var(--wf-tabs-y, 0px), 0) scale(var(--wf-tabs-scale, 1));
  transform-origin: 50% 0;
  transition: transform 0.24s cubic-bezier(0.22, 0.61, 0.36, 1);
  will-change: transform;
}
.wf-tabs-scroll.is-scroll-tabs.is-tabs-follow .wf-tabs-row {
  transition: none;
}
.wf-tabs-scroll.is-scroll-tabs.is-tabs-hidden .wf-tabs-row {
  --wf-tabs-y: -6px;
  --wf-tabs-scale: 0.92;
}
.wf-subtab {
  flex: 0 0 auto;
  min-width: 72px;
  display: flex;
  flex-direction: column;
  align-items: center;
  border: 0;
  background: transparent;
  padding: 0;
  margin: 0;
  cursor: pointer;
}
.wf-tabs-row.is-fill .wf-subtab { flex: 1 1 0; }
.wf-subtab-label {
  display: block;
  padding: 9px 12px 7px;
  color: #B8B8C0;
  font-size: 14px;
  line-height: 20px;
  font-weight: 400;
  white-space: nowrap;
}
.wf-subtab.active .wf-subtab-label {
  color: #FF2C55;
  font-weight: 700;
}
.wf-subtab-indicator {
  display: block;
  width: 28px;
  height: 3px;
  background: #FF2C55;
  visibility: hidden;
}
.wf-subtab.active .wf-subtab-indicator { visibility: visible; }

/* 列表区 */
.wf-body {
  position: relative;
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.wf-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior: contain;
  scrollbar-width: none;
  padding-bottom: calc(86px + env(safe-area-inset-bottom, 0px));
}
.wf-scroll::-webkit-scrollbar { display: none; }
.wf-scroll.is-scroll-tabs { padding-top: 39px; }

.wf-state {
  min-height: 55%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 40px 32px;
  box-sizing: border-box;
  color: #B8B8C0;
}
.wf-state-text {
  margin: 0;
  color: #B8B8C0;
  font-size: 14px;
  line-height: 1.6;
  text-align: center;
}
.wf-state-btn {
  height: 44px;
  padding: 0 28px;
  border-radius: 8px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: #202530;
  color: #F5F5F7;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
}

/* 游客态（401 兜底） */
.wf-guest {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 0 32px;
  box-sizing: border-box;
  text-align: center;
}
.wf-guest-title {
  margin: 0;
  color: #F5F5F7;
  font-size: 16px;
  font-weight: 700;
  line-height: 1.4;
}
.wf-guest-hint {
  margin: 8px 0 0;
  color: #B8B8C0;
  font-size: 13px;
  line-height: 1.5;
}
.wf-guest-btn {
  height: 44px;
  margin-top: 18px;
  padding: 0 28px;
  border: 0;
  border-radius: 8px;
  background: #FF2C55;
  color: #FFFFFF;
  font-size: 14px;
  font-weight: 700;
  cursor: pointer;
}

/* 图集：对齐社区帖子卡片标准（上封面 + 下实色卡片 + 自然比例瀑布流） */
.wf-gallery-waterfall {
  display: flex;
  align-items: flex-start;
  gap: 2px;
  padding: 0 2px 24px;
  box-sizing: border-box;
}
.wf-gallery-col {
  flex: 1 1 0;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.wf-gallery-card {
  position: relative;
  display: block;
  width: 100%;
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
  background: transparent;
  color: #F5F5F7;
  text-align: left;
  font: inherit;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
  touch-action: manipulation;
}
.wf-gallery-card:active { transform: scale(0.985); }
.wf-gallery-cover-wrap {
  position: relative;
  width: 100%;
  overflow: hidden;
  border-radius: 4px 4px 0 0;
  background: #2A3147;
}
.wf-gallery-cover {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 0.55s cubic-bezier(0.22, 0.61, 0.36, 1);
}
.wf-gallery-pill {
  position: absolute;
  top: 7px;
  right: 7px;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 3px 7px 3px 6px;
  border-radius: 999px;
  background: rgba(10, 12, 20, 0.5);
  -webkit-backdrop-filter: blur(8px);
  backdrop-filter: blur(8px);
  color: #fff;
  font-size: 10px;
  line-height: 1.4;
  pointer-events: none;
}
.wf-gallery-pill svg { display: block; }
.wf-gallery-body {
  position: relative;
  padding: 8px 11px 7px;
  border: 1px solid rgba(255, 255, 255, 0.065);
  border-top: 0;
  border-radius: 0 0 4px 4px;
  background: #1F2436;
  box-shadow: 0 6px 14px -4px rgba(0, 0, 0, 0.34);
  box-sizing: border-box;
}
.wf-gallery-title {
  margin: 0;
  color: #F4F5F8;
  font-size: 14px;
  font-weight: 600;
  line-height: 1.42;
  letter-spacing: 0.05px;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
  word-break: break-word;
}
.wf-gallery-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  min-height: 26px;
  margin: 4px 0 0;
  min-width: 0;
}
.wf-gallery-avatar {
  flex: 0 0 auto;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  background: linear-gradient(135deg, #3b435d, #282f45);
  box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.06);
  color: rgba(255, 255, 255, 0.65);
  font-size: 9px;
  font-weight: 600;
  line-height: 1;
}
.wf-gallery-author {
  flex: 0 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: rgba(255, 255, 255, 0.58);
  font-size: 11px;
  line-height: 1.2;
}
.wf-gallery-like {
  position: relative;
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-left: auto;
  border: 0;
  background: transparent;
  padding: 7px 0 7px 10px;
  color: rgba(255, 255, 255, 0.55);
  font-size: 11px;
  line-height: 1;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
  transition: color 0.22s ease, transform 0.15s ease;
}
.wf-gallery-like:active { transform: scale(0.92); }
.wf-gallery-heart-wrap {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.wf-gallery-heart-wrap::after {
  content: "";
  position: absolute;
  left: 50%;
  top: 50%;
  width: 18px;
  height: 18px;
  margin: -9px 0 0 -9px;
  border-radius: 50%;
  border: 1.5px solid rgba(255, 44, 85, 0.55);
  opacity: 0;
  transform: scale(0.4);
  pointer-events: none;
}
.wf-gallery-heart {
  display: block;
  fill: transparent;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linejoin: round;
  transition: fill 0.22s ease, stroke 0.22s ease, color 0.22s ease;
}
.wf-gallery-like-count {
  display: inline-block;
  min-width: 12px;
  text-align: left;
  font-variant-numeric: tabular-nums;
}
.wf-gallery-like.liked { color: #FF2C55; }
.wf-gallery-like.liked .wf-gallery-heart { fill: currentColor; }
.wf-gallery-like.burst .wf-gallery-heart { animation: wfGalleryHeartPop 0.48s cubic-bezier(0.2, 1.4, 0.4, 1); }
.wf-gallery-like.burst .wf-gallery-like-count { animation: wfGalleryCountPop 0.34s ease; }
.wf-gallery-like.burst .wf-gallery-heart-wrap::after { animation: wfGalleryHeartRing 0.45s ease-out; }
.wf-gallery-like-burst {
  position: absolute;
  left: 50%;
  top: 50%;
  color: #FF2C55;
  font-size: 11px;
  line-height: 1;
  pointer-events: none;
  animation: wfGalleryLikeFloat 0.54s ease-out forwards;
}
@keyframes wfGalleryHeartPop {
  0% { transform: scale(1); }
  35% { transform: scale(1.32); }
  62% { transform: scale(0.9); }
  100% { transform: scale(1); }
}
@keyframes wfGalleryCountPop {
  0% { transform: translateY(0); }
  40% { transform: translateY(-3px); }
  100% { transform: translateY(0); }
}
@keyframes wfGalleryLikeFloat {
  0% { opacity: 0; transform: translate(-50%, -50%) scale(0.6) rotate(-8deg); }
  20% { opacity: 1; }
  100% { opacity: 0; transform: translate(-115%, -230%) scale(1.25) rotate(10deg); }
}
@keyframes wfGalleryHeartRing {
  0% { opacity: 0.7; transform: scale(0.35); }
  70% { opacity: 0.18; transform: scale(1.55); }
  100% { opacity: 0; transform: scale(1.85); }
}
@media (hover: hover) {
  .wf-gallery-card:hover .wf-gallery-cover { transform: scale(1.035); }
  .wf-gallery-like:hover { color: rgba(255, 255, 255, 0.78); }
  .wf-gallery-like.liked:hover { color: #FF2C55; }
}

/* 动漫：3 列网格 */
.wf-anime-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  padding: 10px 12px 20px;
  box-sizing: border-box;
  align-items: start;
}
.wf-anime-card {
  display: flex;
  flex-direction: column;
  min-width: 0;
  border: 0;
  background: transparent;
  padding: 0;
  margin: 0;
  color: inherit;
  text-align: left;
  font: inherit;
  cursor: pointer;
}
.wf-anime-cover-wrap {
  position: relative;
  width: 100%;
  aspect-ratio: 3 / 4;
  border-radius: 8px;
  overflow: hidden;
  background: #202530;
}
.wf-anime-cover {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.wf-anime-pill {
  position: absolute;
  right: 6px;
  bottom: 6px;
  padding: 2px 5px;
  background: rgba(0, 0, 0, 0.60);
  color: #FFFFFF;
  font-size: 10px;
  line-height: 1.4;
  white-space: nowrap;
}
.wf-anime-title {
  margin-top: 6px;
  color: #F5F5F7;
  font-size: 13px;
  line-height: 18px;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
  word-break: break-word;
}
.wf-anime-author {
  margin-top: 2px;
  color: #B8B8C0;
  font-size: 11px;
  line-height: 15px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* 语音：单列行列表 */
.wf-voice-list {
  display: flex;
  flex-direction: column;
  padding: 0 0 16px;
}
.wf-voice-item {
  display: flex;
  align-items: center;
  width: 100%;
  box-sizing: border-box;
  padding: 10px 14px;
  border: 0;
  background: transparent;
  margin: 0;
  color: inherit;
  text-align: left;
  font: inherit;
  cursor: pointer;
}
.wf-voice-cover-wrap {
  position: relative;
  flex: 0 0 64px;
  width: 64px;
  height: 64px;
  border-radius: 12px;
  overflow: hidden;
  background: #1B202A;
}
.wf-voice-cover {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.wf-voice-play {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 24px;
  height: 24px;
  transform: translate(-50%, -50%);
  color: #FFFFFF;
  opacity: 0.9;
  pointer-events: none;
}
.wf-voice-body {
  flex: 1;
  min-width: 0;
  margin-left: 12px;
}
.wf-voice-title-row {
  display: flex;
  align-items: center;
  min-width: 0;
}
.wf-voice-title {
  flex: 1;
  min-width: 0;
  color: #F5F5F7;
  font-size: 14px;
  line-height: 20px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.wf-voice-vip {
  flex: 0 0 auto;
  margin-left: 8px;
  padding: 2px 5px;
  border-radius: 3px;
  background: #FFD84D;
  color: #3B2A00;
  font-size: 10px;
  font-weight: 700;
  line-height: 1.4;
  white-space: nowrap;
}
.wf-voice-author {
  margin-top: 3px;
  color: #7A7A85;
  font-size: 11px;
  line-height: 15px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.wf-voice-meta {
  display: flex;
  align-items: center;
  margin-top: 5px;
}
.wf-voice-duration,
.wf-voice-plays {
  color: #B8B8C0;
  font-size: 11px;
  line-height: 15px;
  white-space: nowrap;
}
.wf-voice-plays { margin-left: 10px; }

/* 双球分页浮层（底部居中） */
.wf-paging-float {
  position: absolute;
  left: 50%;
  bottom: 20px;
  transform: translateX(-50%);
  z-index: 2;
  pointer-events: none;
}
.sv-two-dots {
  position: relative;
  display: inline-block;
  width: 22px;
  height: 12px;
}
.sv-two-dots i {
  position: absolute;
  top: 1px;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  animation: sv-dot-a 400ms ease-in-out infinite alternate;
}
.sv-two-dots i:first-child { left: 1px; background: #5F9EA0; }
.sv-two-dots i:last-child { right: 1px; background: #FC2F56; animation-name: sv-dot-b; }
@keyframes sv-dot-a {
  from { transform: translateX(0) scale(1); }
  to { transform: translateX(10px) scale(1.2); }
}
@keyframes sv-dot-b {
  from { transform: translateX(0) scale(1); }
  to { transform: translateX(-10px) scale(1.2); }
}

/* 作品锁弹窗（与资源页同款） */
.app-dialog-mask {
  position: fixed;
  inset: 0;
  z-index: 95;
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

/* 轻提示 */
.wf-toast {
  position: fixed;
  left: 50%;
  bottom: 84px;
  z-index: 100;
  transform: translateX(-50%);
  padding: 8px 16px;
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.82);
  color: #fff;
  font-size: 13px;
  line-height: 1.5;
  white-space: nowrap;
  pointer-events: none;
}

/* ===== 福利图集 / 动漫 / 语音 统一骨架屏 ===== */
.wf-skeleton {
  padding: 39px 0 16px;
  background: #151724;
}
.wf-sk-tabs {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 39px;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 12px;
  box-sizing: border-box;
}
.wf-sk-tab { height: 14px; border-radius: 7px; }
.wf-sk-grid { display: grid; align-items: start; }
.wf-sk-gallery { grid-template-columns: repeat(2, minmax(0, 1fr)); column-gap: 2px; row-gap: 2px; padding: 0 2px 24px; }
.wf-sk-anime { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; padding: 10px 12px 20px; }
.wf-sk-card { min-width: 0; }
.wf-sk-gallery .wf-sk-cover { width: 100%; aspect-ratio: 3 / 4; border-radius: 4px 4px 0 0; }
.wf-sk-anime .wf-sk-cover { width: 100%; aspect-ratio: 3 / 4; border-radius: 8px; }
.wf-sk-line { height: 12px; border-radius: 5px; margin-top: 8px; }
.wf-sk-line.small { height: 9px; margin-top: 6px; opacity: .65; }
.wf-sk-line.w70 { width: 70%; }
.wf-sk-line.w80 { width: 80%; }
.wf-sk-line.w50 { width: 50%; }
.wf-sk-line.w40 { width: 40%; }
.wf-sk-line.w36 { width: 36%; }
.wf-sk-line.w44 { width: 44%; }
.wf-sk-voice { padding: 0; }
.wf-sk-voice-row { display: flex; align-items: center; gap: 12px; padding: 10px 14px; }
.wf-sk-vcover { flex: 0 0 64px; width: 64px; height: 64px; border-radius: 12px; }
.wf-sk-vmain { flex: 1; min-width: 0; }
.wf-sk-voice .wf-sk-line { margin-top: 0; }
.wf-sk-voice .wf-sk-line + .wf-sk-line { margin-top: 7px; }

@media (min-width: 768px) {
  .wf-gallery-waterfall { gap: 10px; padding: 4px 12px 30px; }
  .wf-gallery-col { gap: 10px; }
  .wf-sk-gallery { grid-template-columns: repeat(3, minmax(0, 1fr)); column-gap: 10px; row-gap: 10px; padding: 4px 12px 30px; }
}
@media (prefers-reduced-motion: reduce) {
  .wf-gallery-card, .wf-gallery-cover, .wf-gallery-heart { transition: none !important; }
  .wf-gallery-like.burst .wf-gallery-heart,
  .wf-gallery-like.burst .wf-gallery-like-count,
  .wf-gallery-like-burst,
  .wf-gallery-like.burst .wf-gallery-heart-wrap::after { animation: none !important; }
}
</style>

