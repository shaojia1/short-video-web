<script setup>
defineOptions({ name: 'Resource' })
import { computed, nextTick, onActivated, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useKeepAliveScroll } from '@/utils/keepAliveScroll'
import { useAuthStore } from '@/stores/auth'
import { contentApi, resourceApi, cunzhiApi } from '@/api'
import { assetUrl } from '@/utils/request'
import { formatDuration, formatCount } from '@/utils/format'
import { setPlayQueue } from '@/utils/playQueue'

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const rootEl = ref(null)
useKeepAliveScroll(rootEl)

const PAGE_SIZE = 20
const MAIN_TABS = [
  { key: 'resource', label: '资源' },
  { key: 'cunzhi', label: '寸止' }
]
const RESOURCE_STYLES = ['card16_9', 'portrait4_5', 'portrait3_4', 'grid3', 'waterfall']

const mainTab = ref('resource')
const sheetOpen = ref(false)
const toast = ref('')
let toastTimer = null

function showToast(msg) {
  toast.value = msg
  if (toastTimer) clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toast.value = '' }, 1800)
}

/* ------------------------------ 准入 / 作品锁 ------------------------------ */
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
      title: '登录后查看资源',
      message: '资源板块需要登录后才能浏览与播放',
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

/* ------------------------------ 公共数据整理 ------------------------------ */
function normalizeResource(raw) {
  const coverList = Array.isArray(raw?.cover_urls) ? raw.cover_urls : []
  const rawCover = raw?.cover_url || raw?.cover || coverList[0] || ''
  const duration = Number(raw?.duration) || 0
  const playCount = Number(raw?.play_count) || 0
  return {
    id: raw?.id,
    title: String(raw?.title || '').trim() || '无标题',
    cover: assetUrl(rawCover),
    coverList: coverList.map(assetUrl).filter(Boolean),
    duration,
    durationText: duration > 0 ? formatDuration(duration) : '',
    playCount,
    playCountText: playCount > 0 ? formatCount(playCount) : '',
    /** 是否参与卡片级交错入场；从骨架首屏直接出现的首批卡片交给整块交叉淡入，避免两层透明度叠加发虚 */
    animate: true,
    author: {
      id: Number(raw?.author?.id || raw?.user_id || raw?.author_id || 0) || 0,
      nickname: String(raw?.author?.nickname || raw?.author_name || raw?.nickname || '').trim(),
      avatar: assetUrl(String(raw?.author?.avatar || raw?.author?.avatar_url || raw?.author_avatar || ''))
    }
  }
}

function normalizeStyle(style, fallback) {
  return RESOURCE_STYLES.includes(style) ? style : fallback
}

/* ------------------------------ 资源 TAB ------------------------------ */
const resourceTabs = ref([])
const activeResourceTabId = ref(0)
const resourceStates = reactive({})
const resourceScrollRef = ref(null)
const resourceTabsScrollRef = ref(null)
const resourceOverflow = ref(false)
const resourceTabsReady = ref(false)
const resourceInitialReady = ref(false)
let resourceTabsLoaded = false
let resourceTabsLoading = false
let resourceInitialDone = false
let resourceInited = false

/* 资源分类栏：悬浮在列表上方，跟随滚动做纯 transform 收缩 / 唤出，避免高度重排 */
const RESOURCE_TABS_FALLBACK_HEIGHT = 48
const RESOURCE_TABS_HIDE_ACCUM = 8
const RESOURCE_TABS_SHOW_ACCUM = 2
let resSubtabsEl = null
let resourceTabsBaseHeight = 0
let resourceTabsMode = 'top' // top：顶部跟手收缩；hidden：已收起；sticky：手动唤出的吸顶态
let resourceTabsLastTop = 0
let resourceTabsAccum = 0
let resourceTabsLastDir = 0
const resourceScrollEls = {}

function setResourceScrollEl(tabId, el) {
  const key = String(tabId || 0)
  if (el) resourceScrollEls[key] = el
  else delete resourceScrollEls[key]
}

function activeResourceScrollEl() {
  return resourceScrollEls[String(activeResourceTabId.value || 0)] || null
}

function resourceTabsHeight() {
  if (resourceTabsBaseHeight > 0) return resourceTabsBaseHeight
  const h = resSubtabsEl?.offsetHeight || resSubtabsEl?.scrollHeight || 0
  if (h > 0) resourceTabsBaseHeight = h
  return resourceTabsBaseHeight || RESOURCE_TABS_FALLBACK_HEIGHT
}

function measureResourceTabsHeight() {
  const el = resSubtabsEl
  if (!el) return
  const h = el.offsetHeight || el.scrollHeight || 0
  if (h <= 0) return
  resourceTabsBaseHeight = h
  // 把实际高度写到所在 pane 上，让列表 padding-top 始终与分类栏等高
  el.parentElement?.style.setProperty('--res-tabs-h', `${h}px`)
}

/** 顶部阶段（scrollTop 0 ~ 分类栏高度）：只改 transform/opacity，分类栏贴在列表上沿逐步收缩移出 */
function applyResourceTabsTop(top) {
  const wrap = resSubtabsEl
  if (!wrap) return
  const h = resourceTabsHeight()
  const p = Math.min(1, Math.max(0, top / h))
  wrap.style.transform = `translate3d(0, ${(-top).toFixed(2)}px, 0)`
  wrap.style.opacity = `${Math.max(0, 1 - p * 1.05).toFixed(3)}`
  wrap.style.setProperty('--res-tabs-y', `${(-p * 8).toFixed(2)}px`)
  wrap.style.setProperty('--res-tabs-scale', `${(1 - p * 0.18).toFixed(3)}`)
}

function setResourceTabsMode(next, top = 0) {
  const wrap = resSubtabsEl
  if (!wrap) return
  resourceTabsMode = next
  wrap.classList.toggle('is-tabs-follow', next === 'top')
  wrap.classList.toggle('is-tabs-hidden', next === 'hidden')
  if (next === 'top') {
    applyResourceTabsTop(top)
    return
  }
  // sticky / hidden 交给 CSS transition 做平滑上滑/下滑
  wrap.style.transform = ''
  wrap.style.opacity = ''
  wrap.style.removeProperty('--res-tabs-y')
  wrap.style.removeProperty('--res-tabs-scale')
}

function setResSubtabsEl(el) {
  if (!el) {
    resSubtabsEl = null
    return
  }
  resSubtabsEl = el
  measureResourceTabsHeight()
  if (!el.dataset.resTabsInit) {
    el.dataset.resTabsInit = '1'
    el.classList.remove('is-tabs-hidden')
    el.classList.add('is-tabs-follow')
    el.style.transform = ''
    el.style.opacity = ''
    el.style.removeProperty('--res-tabs-y')
    el.style.removeProperty('--res-tabs-scale')
    resourceTabsMode = 'top'
    resourceTabsLastTop = 0
    resourceTabsAccum = 0
    resourceTabsLastDir = 0
    applyResourceTabsTop(0)
  }
}

/** 按当前滚动位置重置手势状态：切分类、返回页面时用 */
function resetResourceTabsTracking(scrollTop, { show = false } = {}) {
  const top = Math.max(0, Number(scrollTop) || 0)
  const h = resourceTabsHeight()
  resourceTabsLastTop = top
  resourceTabsAccum = 0
  resourceTabsLastDir = 0
  if (top <= 1) {
    setResourceTabsMode('top', 0)
  } else if (show) {
    setResourceTabsMode('sticky')
  } else if (top < h) {
    setResourceTabsMode('top', top)
  } else {
    setResourceTabsMode('hidden')
  }
}

function handleResourceTabsScroll(scrollTop) {
  const wrap = resSubtabsEl
  if (!wrap) return
  const top = Math.max(0, Number(scrollTop) || 0)
  const h = resourceTabsHeight()
  const delta = top - resourceTabsLastTop
  resourceTabsLastTop = top

  if (top <= 1) {
    resourceTabsAccum = 0
    resourceTabsLastDir = 0
    if (resourceTabsMode !== 'top') setResourceTabsMode('top', 0)
    else applyResourceTabsTop(0)
    return
  }

  // 还在顶部分类栏高度范围内：跟手贴边收缩（纯 transform，无高度重排）
  if (top < h) {
    if (resourceTabsMode === 'top' || resourceTabsMode === 'hidden') {
      if (resourceTabsMode !== 'top') setResourceTabsMode('top', top)
      else applyResourceTabsTop(top)
    } else if (resourceTabsMode === 'sticky') {
      if (delta > 0) resourceTabsAccum += delta
      else if (delta < 0) resourceTabsAccum = 0
    }
    return
  }

  // 列表已经滑过分类栏高度
  if (resourceTabsMode === 'top') {
    setResourceTabsMode('hidden')
    resourceTabsAccum = 0
    resourceTabsLastDir = 0
    return
  }
  if (!delta) return
  const dir = delta > 0 ? 1 : -1
  if (dir !== resourceTabsLastDir) {
    resourceTabsLastDir = dir
    resourceTabsAccum = 0
  }
  resourceTabsAccum += Math.abs(delta)

  // 任意滚动深度：手指往下带（列表往回滚）一点点就立刻唤出分类栏
  if (resourceTabsMode === 'hidden' && dir === -1 && resourceTabsAccum >= RESOURCE_TABS_SHOW_ACCUM) {
    setResourceTabsMode('sticky')
    resourceTabsAccum = 0
    resourceTabsLastDir = 0
  } else if (resourceTabsMode === 'sticky' && dir === 1 && resourceTabsAccum >= RESOURCE_TABS_HIDE_ACCUM) {
    setResourceTabsMode('hidden')
    resourceTabsAccum = 0
    resourceTabsLastDir = 0
  }
}

function makeResourceState() {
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
    prefetched: false,
    coversPreloaded: false
  }
}

function getResourceState(tabId) {
  const key = String(tabId || 0)
  if (!resourceStates[key]) resourceStates[key] = makeResourceState()
  return resourceStates[key]
}

const activeResourceState = computed(() => resourceStates[String(activeResourceTabId.value || 0)] || null)
const activeResourceTab = computed(() => resourceTabs.value.find((t) => Number(t.id) === Number(activeResourceTabId.value)) || null)
const resourceStyle = computed(() => normalizeStyle(activeResourceTab.value?.display_style, 'card16_9'))
const initialSkeletonStyle = computed(() => {
  const tab = activeResourceTab.value || resourceTabs.value[0]
  return resourceStyleOf(tab)
})

const displayResourceTabs = computed(() => {
  if (resourceTabs.value.length) return resourceTabs.value
  return [{ id: activeResourceTabId.value || 0, name: '', display_style: '' }]
})
const resourceTrackIndex = computed(() => {
  const idx = displayResourceTabs.value.findIndex((t) => Number(t.id) === Number(activeResourceTabId.value))
  return idx < 0 ? 0 : idx
})

function peekResourceState(tabId) {
  return resourceStates[String(tabId || 0)] || null
}

function resourceStyleOf(tab) {
  return normalizeStyle(tab?.display_style, 'card16_9')
}

const STAGGER_STEP_MS = 34
const STAGGER_MAX_STEPS = 11
/** 交错入场序号：同一批（首屏 / 切分类 / 加载下一页）内从 0 开始，封顶避免后面的等太久 */
function staggerDelayIndex(index) {
  const i = Math.max(0, Number(index) || 0) % PAGE_SIZE
  return Math.min(i, STAGGER_MAX_STEPS)
}

function resourceColsOf(tabId) {
  const cols = [[], []]
  const items = peekResourceState(tabId)?.items || []
  items.forEach((item, index) => cols[index % 2].push(item))
  return cols
}

function updateResourceOverflow() {
  const sc = resourceTabsScrollRef.value
  if (!sc || !resourceTabs.value.length) {
    resourceOverflow.value = false
    return
  }
  resourceOverflow.value = sc.scrollWidth > sc.clientWidth + 2
  nextTick(() => {
    measureResourceTabsHeight()
    if (resourceTabsMode === 'top') applyResourceTabsTop(resourceTabsLastTop)
  })
}

function scrollResourceChipIntoView(tabId) {
  const sc = resourceTabsScrollRef.value
  if (!sc) return
  const chip = sc.querySelector(`[data-rid="${tabId}"]`)
  if (!chip) return
  const target = chip.offsetLeft - (sc.clientWidth - chip.offsetWidth) / 2
  sc.scrollTo({ left: Math.max(0, target), behavior: 'smooth' })
}

async function loadResourceTabs() {
  if (resourceTabsLoaded || resourceTabsLoading) return
  resourceTabsLoading = true
  try {
    const res = await resourceApi.tabs()
    const list = Array.isArray(res) ? res : (res?.list || [])
    resourceTabs.value = Array.isArray(list) ? list : []
  } catch (_) {
    resourceTabs.value = []
  } finally {
    resourceTabsLoaded = true
    resourceTabsLoading = false
    resourceTabsReady.value = true
  }
  await nextTick()
  updateResourceOverflow()
  if (resourceInitialDone && resourceTabs.value.length) {
    ensureValidResourceTab()
    preloadNextResourceCategory()
  }
}

function ensureValidResourceTab() {
  if (!resourceTabs.value.length) return true
  const exists = resourceTabs.value.some((t) => Number(t.id) === Number(activeResourceTabId.value))
  if (exists) return false
  const first = resourceTabs.value[0]
  activeResourceTabId.value = Number(first.id)
  const st = getResourceState(first.id)
  if (!st.loaded && !st.loading) fetchResourcePage(first.id, 1)
  return true
}

function applyResourceResponse(st, res, page, fromSkeleton = false) {
  const list = (res?.list || []).map(normalizeResource)
  if (page <= 1) {
    if (fromSkeleton) list.forEach((it) => { it.animate = false })
    st.items = list
    st.page = 1
  } else {
    st.items = st.items.concat(list)
    st.page = page
  }
  st.total = Number(res?.total) || st.items.length
  st.hasMore = res?.has_more !== undefined ? !!res.has_more : list.length >= PAGE_SIZE
  st.loaded = true
  st.error = ''
}

async function fetchResourcePage(tabId, page) {
  const st = getResourceState(tabId)
  if (page <= 1) {
    if (st.loading) return
    st.loading = true
    st.error = ''
  } else {
    if (st.loading || st.loadingMore) return
    st.loadingMore = true
  }
  try {
    const params = { page, limit: PAGE_SIZE }
    if (Number(tabId) > 0) params.tab_id = tabId
    const res = await resourceApi.list(params)
    const fromSkeleton = page <= 1 && !st.items.length && Number(activeResourceTabId.value) === Number(tabId)
    if (fromSkeleton) {
      const list = (res?.list || []).map(normalizeResource)
      await waitCoverImages(list)
    }
    applyResourceResponse(st, res, page, fromSkeleton)
  } catch (e) {
    if (page <= 1) st.error = e?.message || '加载失败，请稍后重试'
    else showToast(e?.message || '加载失败，请重试')
  } finally {
    if (page <= 1) st.loading = false
    else st.loadingMore = false
  }
}

function preloadCoverImages(items) {
  if (!items || !items.length) return
  items.slice(0, PAGE_SIZE).forEach((item) => {
    const src = item.cover || item.coverList?.[0]
    if (!src) return
    const img = new Image()
    img.decoding = 'async'
    img.src = src
  })
}

/** 首屏骨架退场前等前几张封面就绪：骨架直接淡出到已加载好的封面，避免露出空封面再突然贴图 */
const FIRST_SCREEN_COVERS = 8
function waitCoverImages(items, timeout = 1800) {
  const urls = (items || [])
    .slice(0, FIRST_SCREEN_COVERS)
    .map((item) => item.cover || item.coverList?.[0])
    .filter(Boolean)
  if (!urls.length) return Promise.resolve()
  return new Promise((resolve) => {
    let left = urls.length
    let finished = false
    const finish = () => {
      if (finished) return
      finished = true
      clearTimeout(timer)
      resolve()
    }
    const timer = setTimeout(finish, timeout)
    urls.forEach((src) => {
      const img = new Image()
      img.decoding = 'async'
      let settled = false
      const done = () => {
        if (settled) return
        settled = true
        left -= 1
        if (left <= 0) finish()
      }
      img.onload = done
      img.onerror = done
      img.src = src
      if (img.complete && img.naturalWidth > 0) done()
    })
  })
}

function preloadNextResourceCategory() {
  if (!resourceTabs.value.length) return
  const index = resourceTabs.value.findIndex((t) => Number(t.id) === Number(activeResourceTabId.value))
  if (index < 0 || index + 1 >= resourceTabs.value.length) return
  const next = resourceTabs.value[index + 1]
  const st = getResourceState(next.id)
  if (st.loaded) {
    if (!st.coversPreloaded) {
      st.coversPreloaded = true
      preloadCoverImages(st.items)
    }
    return
  }
  if (st.prefetched || st.loading || st.loadingMore) return
  st.prefetched = true
  st.loading = true
  resourceApi.list({ page: 1, limit: PAGE_SIZE, tab_id: next.id })
    .then((res) => {
      applyResourceResponse(st, res, 1)
      st.coversPreloaded = true
      preloadCoverImages(st.items)
      if (Number(activeResourceTabId.value) === Number(next.id)) preloadNextResourceCategory()
    })
    .catch(() => {
      st.prefetched = false
    })
    .finally(() => {
      st.loading = false
      // 预取期间用户已切到该分类：预取失败或未落数据时，立即补一次正式加载，避免切过去空白无重试
      if (Number(activeResourceTabId.value) === Number(next.id) && !st.loaded) {
        fetchResourcePage(next.id, 1).then(() => {
          if (Number(activeResourceTabId.value) === Number(next.id) && st.loaded) preloadNextResourceCategory()
        })
      }
    })
}

async function initResource() {
  if (resourceInited) return
  resourceInited = true
  loadResourceTabs()
  const defaultState = getResourceState(0)
  defaultState.loading = true
  try {
    const res = await resourceApi.list({ page: 1, limit: PAGE_SIZE })
    const actualId = Number(res?.tab_id) || 0
    const st = getResourceState(actualId)
    st.loading = true
    activeResourceTabId.value = actualId
    await waitCoverImages((res?.list || []).map(normalizeResource))
    applyResourceResponse(st, res, 1, true)
    st.loading = false
    resourceInitialReady.value = true
    resourceInitialDone = true
    if (actualId !== 0) defaultState.loading = false
    await nextTick()
    ensureValidResourceTab()
    preloadNextResourceCategory()
  } catch (e) {
    defaultState.loading = false
    defaultState.loaded = true
    defaultState.error = e?.message || '加载失败，请稍后重试'
    resourceInitialReady.value = true
    resourceInitialDone = true
  }
}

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

const resourceSwipe = makeSwipeState()
const cunzhiSwipe = makeSwipeState()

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

function selectResourceTab(tabId, { instant = false } = {}) {
  const id = Number(tabId)
  if (Number(activeResourceTabId.value) === id) return
  if (!instant) stopSwipeAnimation(resourceSwipe)
  activeResourceTabId.value = id
  const st = getResourceState(id)
  nextTick(() => {
    scrollResourceChipIntoView(id)
    const sc = resourceScrollEls[String(id)]
    resetResourceTabsTracking(sc ? sc.scrollTop : (st.scrollTop || 0), { show: true })
    if (!st.loaded && !st.loading) {
      fetchResourcePage(id, 1).then(() => {
        if (Number(activeResourceTabId.value) === id) preloadNextResourceCategory()
      })
    } else if (st.loaded) {
      preloadNextResourceCategory()
    }
  })
}

function moveResourceByStep(step) {
  const tabs = displayResourceTabs.value
  const next = resourceTrackIndex.value + step
  if (next < 0 || next >= tabs.length) return false
  selectResourceTab(tabs[next].id, { instant: true })
  return true
}

function pickSheetTab(tabId) {
  sheetOpen.value = false
  selectResourceTab(tabId)
}

function onResourceScroll(e, tabId) {
  const el = e.target
  const st = peekResourceState(tabId)
  if (!el || !st) return
  st.scrollTop = el.scrollTop
  if (Number(tabId) === Number(activeResourceTabId.value)) handleResourceTabsScroll(el.scrollTop)
  if (st.loaded && st.hasMore && !st.loading && !st.loadingMore && el.scrollHeight - el.scrollTop - el.clientHeight < 380) {
    fetchResourcePage(tabId, st.page + 1)
  }
}

function retryResource(tabId = activeResourceTabId.value) {
  const st = peekResourceState(tabId)
  if (!st) return
  st.error = ''
  fetchResourcePage(tabId, 1)
}

function buildPlayQueueFromList(items, clickedId) {
  const safeItems = (items || []).filter(x => x && x.id)
  const idx = Math.max(0, safeItems.findIndex(x => String(x.id) === String(clickedId)))
  return {
    items: safeItems.map(x => ({
      id: x.id,
      title: x.title || '',
      cover: x.cover || x.cover_url || '',
      duration: Number(x.duration) || 0,
      authorId: Number(x.author?.id || 0) || 0,
      authorName: String(x.author?.nickname || '').trim(),
      authorAvatar: String(x.author?.avatar || '')
    })),
    index: idx
  }
}

async function openResource(item, tabId = activeResourceTabId.value) {
  if (!item?.id) return
  await ensureAccessLoaded()
  const kind = lockKind('resource')
  if (kind !== 'none') {
    showLockDialog('resource', kind)
    return
  }
  const tab = resourceTabs.value.find(t => Number(t.id) === Number(tabId)) || activeResourceTab.value
  const style = resourceStyleOf(tab)
  if (style === 'waterfall') {
    const st = peekResourceState(tabId) || getResourceState(tabId)
    const q = buildPlayQueueFromList(st?.items || [item], item.id)
    setPlayQueue({ items: q.items, index: q.index, section: 'cunzhi', detailSection: 'resource' })
    router.push({ path: '/play/' + item.id, query: { section: 'cunzhi', detail: 'resource' } })
    return
  }
  router.push('/resource/' + item.id)
}

/* ------------------------------ 寸止 TAB ------------------------------ */
const cunzhiTabs = ref([])
const activeCunzhiTabId = ref(0)
const cunzhiStates = reactive({})
const cunzhiScrollRef = ref(null)
const cunzhiTabsReady = ref(false)
const cunzhiInitialReady = ref(false)
let cunzhiTabsLoaded = false
let cunzhiTabsLoading = false
let cunzhiInitialDone = false
let cunzhiInited = false

/* 寸止分类栏：悬浮在列表上方，跟随滚动做纯 transform 收缩 / 唤出，避免高度重排 */
const CUNZHI_TABS_FALLBACK_HEIGHT = 45
const CUNZHI_TABS_HIDE_ACCUM = 8
const CUNZHI_TABS_SHOW_ACCUM = 2
let cuTabsEl = null
let cunzhiTabsBaseHeight = 0
let cunzhiTabsMode = 'top'
let cunzhiTabsLastTop = 0
let cunzhiTabsAccum = 0
let cunzhiTabsLastDir = 0
const cunzhiScrollEls = {}

function setCunzhiScrollEl(tabId, el) {
  const key = String(tabId || 0)
  if (el) cunzhiScrollEls[key] = el
  else delete cunzhiScrollEls[key]
}

function activeCunzhiScrollEl() {
  return cunzhiScrollEls[String(activeCunzhiTabId.value || 0)] || null
}

function cunzhiTabsHeight() {
  if (cunzhiTabsBaseHeight > 0) return cunzhiTabsBaseHeight
  const h = cuTabsEl?.offsetHeight || cuTabsEl?.scrollHeight || 0
  if (h > 0) cunzhiTabsBaseHeight = h
  return cunzhiTabsBaseHeight || CUNZHI_TABS_FALLBACK_HEIGHT
}

function measureCunzhiTabsHeight() {
  const el = cuTabsEl
  if (!el) return
  const h = el.offsetHeight || el.scrollHeight || 0
  if (h <= 0) return
  cunzhiTabsBaseHeight = h
  el.parentElement?.style.setProperty('--cu-tabs-h', `${h}px`)
}

function applyCunzhiTabsTop(top) {
  const wrap = cuTabsEl
  if (!wrap) return
  const h = cunzhiTabsHeight()
  const p = Math.min(1, Math.max(0, top / h))
  wrap.style.transform = `translate3d(0, ${(-top).toFixed(2)}px, 0)`
  wrap.style.opacity = `${Math.max(0, 1 - p * 1.05).toFixed(3)}`
  wrap.style.setProperty('--cu-tabs-y', `${(-p * 8).toFixed(2)}px`)
  wrap.style.setProperty('--cu-tabs-scale', `${(1 - p * 0.18).toFixed(3)}`)
}

function setCunzhiTabsMode(next, top = 0) {
  const wrap = cuTabsEl
  if (!wrap) return
  cunzhiTabsMode = next
  wrap.classList.toggle('is-tabs-follow', next === 'top')
  wrap.classList.toggle('is-tabs-hidden', next === 'hidden')
  if (next === 'top') {
    applyCunzhiTabsTop(top)
    return
  }
  wrap.style.transform = ''
  wrap.style.opacity = ''
  wrap.style.removeProperty('--cu-tabs-y')
  wrap.style.removeProperty('--cu-tabs-scale')
}

function setCuTabsEl(el) {
  if (!el) {
    cuTabsEl = null
    return
  }
  cuTabsEl = el
  measureCunzhiTabsHeight()
  if (!el.dataset.cuTabsInit) {
    el.dataset.cuTabsInit = '1'
    el.classList.remove('is-tabs-hidden')
    el.classList.add('is-tabs-follow')
    el.style.transform = ''
    el.style.opacity = ''
    el.style.removeProperty('--cu-tabs-y')
    el.style.removeProperty('--cu-tabs-scale')
    cunzhiTabsMode = 'top'
    cunzhiTabsLastTop = 0
    cunzhiTabsAccum = 0
    cunzhiTabsLastDir = 0
    applyCunzhiTabsTop(0)
  }
}

function resetCunzhiTabsTracking(scrollTop, { show = false } = {}) {
  const top = Math.max(0, Number(scrollTop) || 0)
  const h = cunzhiTabsHeight()
  cunzhiTabsLastTop = top
  cunzhiTabsAccum = 0
  cunzhiTabsLastDir = 0
  if (top <= 1) {
    setCunzhiTabsMode('top', 0)
  } else if (show) {
    setCunzhiTabsMode('sticky')
  } else if (top < h) {
    setCunzhiTabsMode('top', top)
  } else {
    setCunzhiTabsMode('hidden')
  }
}

function handleCunzhiTabsScroll(scrollTop) {
  const wrap = cuTabsEl
  if (!wrap) return
  const top = Math.max(0, Number(scrollTop) || 0)
  const h = cunzhiTabsHeight()
  const delta = top - cunzhiTabsLastTop
  cunzhiTabsLastTop = top

  if (top <= 1) {
    cunzhiTabsAccum = 0
    cunzhiTabsLastDir = 0
    if (cunzhiTabsMode !== 'top') setCunzhiTabsMode('top', 0)
    else applyCunzhiTabsTop(0)
    return
  }

  if (top < h) {
    if (cunzhiTabsMode === 'top' || cunzhiTabsMode === 'hidden') {
      if (cunzhiTabsMode !== 'top') setCunzhiTabsMode('top', top)
      else applyCunzhiTabsTop(top)
    } else if (cunzhiTabsMode === 'sticky') {
      if (delta > 0) cunzhiTabsAccum += delta
      else if (delta < 0) cunzhiTabsAccum = 0
    }
    return
  }

  if (cunzhiTabsMode === 'top') {
    setCunzhiTabsMode('hidden')
    cunzhiTabsAccum = 0
    cunzhiTabsLastDir = 0
    return
  }
  if (!delta) return
  const dir = delta > 0 ? 1 : -1
  if (dir !== cunzhiTabsLastDir) {
    cunzhiTabsLastDir = dir
    cunzhiTabsAccum = 0
  }
  cunzhiTabsAccum += Math.abs(delta)

  if (cunzhiTabsMode === 'hidden' && dir === -1 && cunzhiTabsAccum >= CUNZHI_TABS_SHOW_ACCUM) {
    setCunzhiTabsMode('sticky')
    cunzhiTabsAccum = 0
    cunzhiTabsLastDir = 0
  } else if (cunzhiTabsMode === 'sticky' && dir === 1 && cunzhiTabsAccum >= CUNZHI_TABS_HIDE_ACCUM) {
    setCunzhiTabsMode('hidden')
    cunzhiTabsAccum = 0
    cunzhiTabsLastDir = 0
  }
}

function makeCunzhiState() {
  return { items: [], page: 1, total: 0, hasMore: false, loaded: false, loading: false, loadingMore: false, error: '', scrollTop: 0 }
}

function getCunzhiState(tabId) {
  const key = String(tabId || 0)
  if (!cunzhiStates[key]) cunzhiStates[key] = makeCunzhiState()
  return cunzhiStates[key]
}

const activeCunzhiState = computed(() => cunzhiStates[String(activeCunzhiTabId.value || 0)] || null)
const activeCunzhiTab = computed(() => cunzhiTabs.value.find((t) => Number(t.id) === Number(activeCunzhiTabId.value)) || null)
const cunzhiStyle = computed(() => normalizeStyle(activeCunzhiTab.value?.display_style, 'portrait4_5'))
const displayCunzhiTabs = computed(() => {
  if (cunzhiTabs.value.length) return cunzhiTabs.value
  return [{ id: activeCunzhiTabId.value || 0, name: '', display_style: 'portrait4_5' }]
})
const cunzhiTrackIndex = computed(() => {
  const idx = displayCunzhiTabs.value.findIndex((t) => Number(t.id) === Number(activeCunzhiTabId.value))
  return idx < 0 ? 0 : idx
})

function peekCunzhiState(tabId) {
  return cunzhiStates[String(tabId || 0)] || null
}

function cunzhiColsOf(tabId) {
  const cols = [[], []]
  const items = peekCunzhiState(tabId)?.items || []
  items.forEach((item, index) => cols[index % 2].push(item))
  return cols
}

async function loadCunzhiTabs() {
  if (cunzhiTabsLoaded || cunzhiTabsLoading) return
  cunzhiTabsLoading = true
  try {
    const res = await cunzhiApi.tabs()
    const list = Array.isArray(res) ? res : (res?.list || [])
    cunzhiTabs.value = Array.isArray(list) ? list : []
  } catch (_) {
    cunzhiTabs.value = []
  } finally {
    cunzhiTabsLoaded = true
    cunzhiTabsLoading = false
    cunzhiTabsReady.value = true
  }
  if (cunzhiInitialDone && cunzhiTabs.value.length) ensureValidCunzhiTab()
}

function ensureValidCunzhiTab() {
  if (!cunzhiTabs.value.length) return
  const exists = cunzhiTabs.value.some((t) => Number(t.id) === Number(activeCunzhiTabId.value))
  if (exists) return
  const first = cunzhiTabs.value[0]
  activeCunzhiTabId.value = Number(first.id)
  const st = getCunzhiState(first.id)
  if (!st.loaded && !st.loading) fetchCunzhiPage(first.id, 1)
}

function applyCunzhiResponse(st, res, page, fromSkeleton = false) {
  const list = (res?.list || []).map(normalizeResource)
  if (page <= 1) {
    if (fromSkeleton) list.forEach((it) => { it.animate = false })
    st.items = list
    st.page = 1
  } else {
    st.items = st.items.concat(list)
    st.page = page
  }
  st.total = Number(res?.total) || st.items.length
  st.hasMore = res?.has_more !== undefined ? !!res.has_more : list.length >= PAGE_SIZE
  st.loaded = true
  st.error = ''
}

async function fetchCunzhiPage(tabId, page) {
  const st = getCunzhiState(tabId)
  if (page <= 1) {
    if (st.loading) return
    st.loading = true
    st.error = ''
  } else {
    if (st.loading || st.loadingMore) return
    st.loadingMore = true
  }
  try {
    const params = { page, limit: PAGE_SIZE }
    if (Number(tabId) > 0) params.tab_id = tabId
    const res = await cunzhiApi.list(params)
    const fromSkeleton = page <= 1 && !st.items.length && Number(activeCunzhiTabId.value) === Number(tabId)
    if (fromSkeleton) await waitCoverImages((res?.list || []).map(normalizeResource))
    applyCunzhiResponse(st, res, page, fromSkeleton)
  } catch (e) {
    if (page <= 1) st.error = e?.message || '加载失败，请稍后重试'
    else showToast(e?.message || '加载失败，请重试')
  } finally {
    if (page <= 1) st.loading = false
    else st.loadingMore = false
  }
}

async function initCunzhi() {
  if (cunzhiInited) return
  cunzhiInited = true
  loadCunzhiTabs()
  const defaultState = getCunzhiState(0)
  defaultState.loading = true
  try {
    const res = await cunzhiApi.list({ page: 1, limit: PAGE_SIZE })
    const actualId = Number(res?.tab_id) || 0
    const st = getCunzhiState(actualId)
    st.loading = true
    activeCunzhiTabId.value = actualId
    await waitCoverImages((res?.list || []).map(normalizeResource))
    applyCunzhiResponse(st, res, 1, true)
    st.loading = false
    cunzhiInitialReady.value = true
    cunzhiInitialDone = true
    if (actualId !== 0) defaultState.loading = false
    ensureValidCunzhiTab()
  } catch (e) {
    defaultState.loading = false
    defaultState.loaded = true
    defaultState.error = e?.message || '加载失败，请稍后重试'
    cunzhiInitialReady.value = true
    cunzhiInitialDone = true
  }
}

function selectCunzhiTab(tabId, { instant = false } = {}) {
  const id = Number(tabId)
  if (Number(activeCunzhiTabId.value) === id) return
  if (!instant) stopSwipeAnimation(cunzhiSwipe)
  activeCunzhiTabId.value = id
  const st = getCunzhiState(id)
  nextTick(() => {
    const sc = cunzhiScrollEls[String(id)]
    resetCunzhiTabsTracking(sc ? sc.scrollTop : (st.scrollTop || 0), { show: true })
    if (!st.loaded && !st.loading) fetchCunzhiPage(id, 1)
  })
}

function moveCunzhiByStep(step) {
  const tabs = displayCunzhiTabs.value
  const next = cunzhiTrackIndex.value + step
  if (next < 0 || next >= tabs.length) return false
  selectCunzhiTab(tabs[next].id, { instant: true })
  return true
}

function onCunzhiScroll(e, tabId) {
  const el = e.target
  const st = peekCunzhiState(tabId)
  if (!el || !st) return
  st.scrollTop = el.scrollTop
  if (Number(tabId) === Number(activeCunzhiTabId.value)) handleCunzhiTabsScroll(el.scrollTop)
  if (st.loaded && st.hasMore && !st.loading && !st.loadingMore && el.scrollHeight - el.scrollTop - el.clientHeight < 380) {
    fetchCunzhiPage(tabId, st.page + 1)
  }
}

function retryCunzhi(tabId = activeCunzhiTabId.value) {
  const st = peekCunzhiState(tabId)
  if (!st) return
  st.error = ''
  fetchCunzhiPage(tabId, 1)
}

async function openCunzhi(item, tabId = activeCunzhiTabId.value) {
  if (!item?.id) return
  await ensureAccessLoaded()
  const kind = lockKind('cunzhi')
  if (kind !== 'none') {
    showLockDialog('cunzhi', kind)
    return
  }
  const st = peekCunzhiState(tabId) || getCunzhiState(tabId)
  const q = buildPlayQueueFromList(st?.items || [item], item.id)
  setPlayQueue({ items: q.items, index: q.index, section: 'cunzhi', detailSection: 'cunzhi' })
  router.push({ path: '/play/' + item.id, query: { section: 'cunzhi', detail: 'cunzhi' } })
}

/* ------------------------------ 顶部 TAB / 搜索 / 弹层 ------------------------------ */
function switchMainTab(key) {
  if (mainTab.value === key) return
  mainTab.value = key
  if (key === 'resource') {
    nextTick(() => {
      updateResourceOverflow()
      const sc = activeResourceScrollEl()
      resetResourceTabsTracking(sc ? sc.scrollTop : (peekResourceState(activeResourceTabId.value)?.scrollTop || 0))
    })
  } else if (key === 'cunzhi') {
    initCunzhi()
    nextTick(() => {
      measureCunzhiTabsHeight()
      const sc = activeCunzhiScrollEl()
      resetCunzhiTabsTracking(sc ? sc.scrollTop : (peekCunzhiState(activeCunzhiTabId.value)?.scrollTop || 0))
    })
  }
}

function onSearch() {
  router.push('/search')
}

function onResize() {
  nextTick(() => {
    updateResourceOverflow()
    measureCunzhiTabsHeight()
    if (mainTab.value === 'cunzhi' && cunzhiTabsMode === 'top') applyCunzhiTabsTop(cunzhiTabsLastTop)
  })
}

function onKeydown(e) {
  if (e.key !== 'Escape') return
  if (dialog.value) dialog.value = null
  else if (sheetOpen.value) sheetOpen.value = false
}

watch(() => auth.token, async () => {
  await loadAccess(true)
})

onMounted(() => {
  loadAccess()
  initResource()
  window.addEventListener('resize', onResize)
  window.addEventListener('keydown', onKeydown)
})

onActivated(() => {
  nextTick(() => {
    updateResourceOverflow()
    measureCunzhiTabsHeight()
    if (mainTab.value === 'resource') {
      const sc = activeResourceScrollEl()
      resetResourceTabsTracking(sc ? sc.scrollTop : (peekResourceState(activeResourceTabId.value)?.scrollTop || 0))
    } else if (mainTab.value === 'cunzhi') {
      const sc = activeCunzhiScrollEl()
      resetCunzhiTabsTracking(sc ? sc.scrollTop : (peekCunzhiState(activeCunzhiTabId.value)?.scrollTop || 0))
    }
  })
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', onResize)
  window.removeEventListener('keydown', onKeydown)
  if (toastTimer) clearTimeout(toastTimer)
})
</script>

<template>
  <div ref="rootEl" class="resource-page">
    <!-- 顶栏：资源 / 寸止 + 搜索 -->
    <header class="res-top">
      <button
        v-for="t in MAIN_TABS"
        :key="t.key"
        type="button"
        class="res-top-tab"
        :class="{ active: mainTab === t.key }"
        @click="switchMainTab(t.key)"
      >{{ t.label }}</button>
      <button type="button" class="res-search-btn" aria-label="搜索" @click="onSearch">
        <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
          <path d="M15.5,14h-0.79l-0.28,-0.27C15.41,12.59 16,11.11 16,9.5 16,5.91 13.09,3 9.5,3S3,5.91 3,9.5 5.91,16 9.5,16c1.61,0 3.09,-0.59 4.23,-1.57l0.27,0.28v0.79l5,4.99L20.49,19l-4.99,-5zm-6,0C7.01,14 5,11.99 5,9.5S7.01,5 9.5,5 14,7.01 14,9.5 11.99,14 9.5,14z" fill="currentColor" />
        </svg>
      </button>
    </header>

    <!-- 资源 TAB -->
    <section v-show="mainTab === 'resource'" class="res-pane res-pane-resource">
      <div v-if="resourceTabs.length" :ref="setResSubtabsEl" class="res-subtabs">
        <div class="res-subtabs-inner">
          <div ref="resourceTabsScrollRef" class="res-chips-scroll">
            <button
              v-for="t in resourceTabs"
              :key="t.id"
              type="button"
              class="res-chip"
              :class="{ active: Number(t.id) === Number(activeResourceTabId) }"
              :data-rid="t.id"
              @click="selectResourceTab(t.id)"
            >{{ t.name }}</button>
          </div>
          <button v-if="resourceOverflow" type="button" class="res-all-btn" aria-label="全部分类" @click="sheetOpen = true">
            <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
              <path d="M4.5,6.5 L16.5,6.5" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" />
              <path d="M4.5,12 L16.5,12" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" />
              <path d="M4.5,17.5 L16.5,17.5" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" />
              <circle cx="19" cy="17.5" r="1.6" fill="currentColor" />
            </svg>
            <span class="res-all-dot"></span>
          </button>
        </div>
      </div>

      <div
        class="res-viewport"
        @touchstart.passive="onSwipeStart(resourceSwipe, $event)"
        @touchmove="onSwipeMove(resourceSwipe, $event, resourceTrackIndex, displayResourceTabs.length)"
        @touchend="onSwipeEnd(resourceSwipe, resourceTrackIndex, displayResourceTabs.length, moveResourceByStep)"
        @touchcancel="onSwipeCancel(resourceSwipe)"
      >
        <div class="res-track" :style="trackStyle(resourceTrackIndex, resourceSwipe)">
          <div v-for="t in displayResourceTabs" :key="t.id" class="res-slide">
            <div
              class="res-scroll"
              :class="{ 'is-res-tabs-scroll': resourceTabs.length }"
              :ref="(el) => setResourceScrollEl(t.id, el)"
              @scroll.passive="onResourceScroll($event, t.id)"
            >
              <template v-for="st in [peekResourceState(t.id)]" :key="'rs-' + t.id">
                <template v-if="st">
                  <div v-if="st.error && !st.items.length" class="state-center">
                    <p class="state-text">{{ st.error }}</p>
                    <button type="button" class="state-retry" @click="retryResource(t.id)">重试</button>
                  </div>
                  <div v-else-if="st.loaded && !st.items.length" class="state-center">
                    <p class="state-text">暂无资源</p>
                  </div>
                  <template v-else-if="st.items.length">
                    <div class="res-content">
                    <!-- card16_9：2 列无卡片，封面 16:9 + 圆角 8 + 标题 2 行 -->
                    <div v-if="resourceStyleOf(t) === 'card16_9'" class="res-grid res-grid-card16">
                      <button
                        v-for="(item, idx) in st.items"
                        :key="item.id"
                        type="button"
                        class="res-card"
                        :class="{ 'res-card-anim': item.animate !== false }"
                        :style="{ '--res-i': staggerDelayIndex(idx) }"
                        @click="openResource(item, t.id)"
                      >
                        <span class="cover-wrap cover-16x9">
                          <img :src="item.cover" alt="" :loading="idx < 6 ? 'eager' : 'lazy'" decoding="async" />
                          <span v-if="item.durationText" class="dur-pill">{{ item.durationText }}</span>
                          <span v-if="item.playCountText" class="play-pill">{{ item.playCountText }}</span>
                        </span>
                        <span class="res-title">{{ item.title }}</span>
                      </button>
                    </div>

                    <!-- portrait4_5 / waterfall：2 列错落，无卡片，封面 4:5 + 标题 3 行 -->
                    <div v-else-if="resourceStyleOf(t) === 'portrait4_5' || resourceStyleOf(t) === 'waterfall'" class="res-waterfall">
                      <div v-for="(col, ci) in resourceColsOf(t.id)" :key="ci" class="wf-col">
                        <button
                          v-for="item in col"
                          :key="item.id"
                          type="button"
                          class="res-card"
                          :class="{ 'res-card-anim': item.animate !== false }"
                          :style="{ '--res-i': staggerDelayIndex(st.items.indexOf(item)) }"
                          @click="openResource(item, t.id)"
                        >
                          <span class="cover-wrap cover-4x5">
                            <img :src="item.cover" alt="" :loading="st.items.indexOf(item) < 6 ? 'eager' : 'lazy'" decoding="async" />
                            <span v-if="item.durationText" class="dur-pill">{{ item.durationText }}</span>
                            <span v-if="item.playCountText" class="play-pill">{{ item.playCountText }}</span>
                          </span>
                          <span class="res-title res-title-3">{{ item.title }}</span>
                        </button>
                      </div>
                    </div>

                    <!-- portrait3_4 / grid3：纯封面 -->
                    <div v-else class="res-grid" :class="resourceStyleOf(t) === 'grid3' ? 'res-grid-3' : 'res-grid-34'">
                      <button
                        v-for="(item, idx) in st.items"
                        :key="item.id"
                        type="button"
                        class="res-card plain-cover"
                        :class="{ 'res-card-anim': item.animate !== false }"
                        :style="{ '--res-i': staggerDelayIndex(idx) }"
                        @click="openResource(item, t.id)"
                      >
                        <span class="cover-wrap cover-3x4">
                          <img :src="item.cover" alt="" :loading="idx < 6 ? 'eager' : 'lazy'" decoding="async" />
                        </span>
                      </button>
                    </div>

                    <div v-if="st.loadingMore" class="paging-loading">
                      <span class="sv-two-dots"><i></i><i></i></span>
                    </div>
                    </div>
                  </template>
                </template>
              </template>
            </div>
            <Transition name="sv-fade">
              <div
                v-if="resourceInitialReady && peekResourceState(t.id) && peekResourceState(t.id).loading && !peekResourceState(t.id).items.length"
                class="res-skeleton sv-sk-panel"
                :class="{ 'has-tabs': !!resourceTabs.length || !resourceTabsReady }"
                aria-hidden="true"
              >
                <div v-if="!resourceTabs.length && !resourceTabsReady" class="res-sk-tabs">
                  <span v-for="(w, i) in [52, 64, 48, 60, 56]" :key="i" class="sv-sk-box res-sk-tab" :style="{ width: w + 'px' }"></span>
                </div>
                <div v-if="resourceStyleOf(t) === 'card16_9'" class="res-grid res-grid-card16">
                  <div v-for="n in 6" :key="n" class="res-sk-card">
                    <span class="sv-sk-box res-sk-cover cover-16x9"></span>
                    <span class="sv-sk-box res-sk-title"></span>
                    <span class="sv-sk-box res-sk-title short"></span>
                  </div>
                </div>
                <div v-else-if="resourceStyleOf(t) === 'portrait4_5' || resourceStyleOf(t) === 'waterfall'" class="res-waterfall">
                  <div v-for="ci in 2" :key="ci" class="wf-col">
                    <div v-for="n in 3" :key="n" class="res-sk-card res-sk-wf-card">
                      <span class="sv-sk-box res-sk-cover cover-4x5"></span>
                      <span class="sv-sk-box res-sk-title"></span>
                      <span class="sv-sk-box res-sk-title short"></span>
                      <span class="sv-sk-box res-sk-title tiny"></span>
                    </div>
                  </div>
                </div>
                <div v-else class="res-grid" :class="resourceStyleOf(t) === 'grid3' ? 'res-grid-3' : 'res-grid-34'">
                  <span v-for="n in 6" :key="n" class="sv-sk-box res-sk-cover cover-3x4 res-sk-plain"></span>
                </div>
              </div>
            </Transition>
          </div>
        </div>
      </div>

      <!-- 首次进入：分类与列表共用一个常驻骨架层，避免分类接口先回来时骨架消失 / 跳版 -->
      <Transition name="sv-fade">
        <div
          v-if="!resourceInitialReady"
          class="res-skeleton res-initial-skeleton sv-sk-panel"
          :class="{ 'has-tabs': !!resourceTabs.length || !resourceTabsReady }"
          aria-hidden="true"
        >
          <div v-if="!resourceTabs.length && !resourceTabsReady" class="res-sk-tabs">
            <span v-for="(w, i) in [52, 64, 48, 60, 56]" :key="i" class="sv-sk-box res-sk-tab" :style="{ width: w + 'px' }"></span>
          </div>
          <div v-if="initialSkeletonStyle === 'card16_9'" class="res-grid res-grid-card16">
            <div v-for="n in 6" :key="n" class="res-sk-card">
              <span class="sv-sk-box res-sk-cover cover-16x9"></span>
              <span class="sv-sk-box res-sk-title"></span>
              <span class="sv-sk-box res-sk-title short"></span>
            </div>
          </div>
          <div v-else-if="initialSkeletonStyle === 'portrait4_5' || initialSkeletonStyle === 'waterfall'" class="res-waterfall">
            <div v-for="ci in 2" :key="ci" class="wf-col">
              <div v-for="n in 3" :key="n" class="res-sk-card res-sk-wf-card">
                <span class="sv-sk-box res-sk-cover cover-4x5"></span>
                <span class="sv-sk-box res-sk-title"></span>
                <span class="sv-sk-box res-sk-title short"></span>
                <span class="sv-sk-box res-sk-title tiny"></span>
              </div>
            </div>
          </div>
          <div v-else class="res-grid" :class="initialSkeletonStyle === 'grid3' ? 'res-grid-3' : 'res-grid-34'">
            <span v-for="n in 6" :key="n" class="sv-sk-box res-sk-cover cover-3x4 res-sk-plain"></span>
          </div>
        </div>
      </Transition>
    </section>

    <!-- 寸止 TAB -->
    <section v-show="mainTab === 'cunzhi'" class="res-pane res-pane-cunzhi">
      <div v-if="cunzhiTabs.length" :ref="setCuTabsEl" class="cu-tabs">
        <div class="cu-tabs-inner">
          <button
            v-for="t in cunzhiTabs"
            :key="t.id"
            type="button"
            class="cu-tab"
            :class="{ active: Number(t.id) === Number(activeCunzhiTabId) }"
            @click="selectCunzhiTab(t.id)"
          >
            <span class="cu-tab-label">{{ t.name }}</span>
            <span class="cu-tab-indicator"></span>
          </button>
        </div>
      </div>

      <div
        class="res-viewport"
        @touchstart.passive="onSwipeStart(cunzhiSwipe, $event)"
        @touchmove="onSwipeMove(cunzhiSwipe, $event, cunzhiTrackIndex, displayCunzhiTabs.length)"
        @touchend="onSwipeEnd(cunzhiSwipe, cunzhiTrackIndex, displayCunzhiTabs.length, moveCunzhiByStep)"
        @touchcancel="onSwipeCancel(cunzhiSwipe)"
      >
        <div class="res-track" :style="trackStyle(cunzhiTrackIndex, cunzhiSwipe)">
          <div v-for="t in displayCunzhiTabs" :key="t.id" class="res-slide">
            <div
              class="res-scroll"
              :class="{ 'is-cunzhi-tabs-scroll': cunzhiTabs.length }"
              :ref="(el) => setCunzhiScrollEl(t.id, el)"
              @scroll.passive="onCunzhiScroll($event, t.id)"
            >
              <template v-for="st in [peekCunzhiState(t.id)]" :key="'cs-' + t.id">
                <template v-if="st">
                  <div v-if="st.error && !st.items.length" class="state-center">
                    <p class="state-text">{{ st.error }}</p>
                    <button type="button" class="state-retry" @click="retryCunzhi(t.id)">重试</button>
                  </div>
                  <div v-else-if="st.loaded && !st.items.length" class="state-center">
                    <p class="state-text">暂无内容</p>
                  </div>
                  <template v-else-if="st.items.length">
                    <div class="cu-waterfall">
                      <div v-for="(col, ci) in cunzhiColsOf(t.id)" :key="ci" class="wf-col">
                        <button
                          v-for="item in col"
                          :key="item.id"
                          type="button"
                          class="cunzhi-card"
                          :class="{ 'cascade-item': item.animate !== false }"
                          :style="item.animate !== false ? { '--cascade-i': Math.min(st.items.indexOf(item) % 20, 11) } : undefined"
                          @click="openCunzhi(item, t.id)"
                        >
                          <span class="cover-wrap cover-4x5">
                            <img :src="item.cover" alt="" :loading="st.items.indexOf(item) < 6 ? 'eager' : 'lazy'" decoding="async" />
                            <span v-if="item.durationText" class="dur-pill">{{ item.durationText }}</span>
                          </span>
                          <span class="cunzhi-title">{{ item.title }}</span>
                        </button>
                      </div>
                    </div>
                    <div v-if="st.loadingMore" class="paging-loading">
                      <span class="sv-two-dots"><i></i><i></i></span>
                    </div>
                  </template>
                </template>
              </template>
            </div>
            <Transition name="sv-fade">
              <div
                v-if="cunzhiInitialReady && peekCunzhiState(t.id) && peekCunzhiState(t.id).loading && !peekCunzhiState(t.id).items.length"
                class="res-skeleton cu-skeleton sv-sk-panel"
                :class="{ 'has-tabs': cunzhiTabs.length }"
                aria-hidden="true"
              >
                <div class="cu-waterfall">
                  <div v-for="ci in 2" :key="ci" class="wf-col">
                    <div v-for="n in 3" :key="n" class="cu-sk-card">
                      <span class="sv-sk-box cu-sk-cover cover-4x5"></span>
                      <span class="sv-sk-box cu-sk-line"></span>
                      <span class="sv-sk-box cu-sk-line short"></span>
                    </div>
                  </div>
                </div>
              </div>
            </Transition>
          </div>
        </div>
      </div>

      <!-- 首次进入寸止：分类与列表共用一个常驻骨架层 -->
      <Transition name="sv-fade">
        <div
          v-if="!cunzhiInitialReady"
          class="res-skeleton cu-skeleton res-initial-skeleton sv-sk-panel"
          :class="{ 'has-tabs': !!cunzhiTabs.length || !cunzhiTabsReady }"
          aria-hidden="true"
        >
          <div v-if="!cunzhiTabs.length && !cunzhiTabsReady" class="cu-sk-tabs">
            <span v-for="n in 5" :key="n" class="sv-sk-box cu-sk-tab"></span>
          </div>
          <div class="cu-waterfall">
            <div v-for="ci in 2" :key="ci" class="wf-col">
              <div v-for="n in 3" :key="n" class="cu-sk-card">
                <span class="sv-sk-box cu-sk-cover cover-4x5"></span>
                <span class="sv-sk-box cu-sk-line"></span>
                <span class="sv-sk-box cu-sk-line short"></span>
              </div>
            </div>
          </div>
        </div>
      </Transition>
    </section>

    <!-- 全部分类底部弹层 -->
    <div v-if="sheetOpen" class="sheet-mask" @click.self="sheetOpen = false">
      <div class="sheet-panel" role="dialog" aria-modal="true" aria-label="全部分类">
        <div class="sheet-handle"></div>
        <div class="sheet-head">
          <h3 class="sheet-title">全部分类</h3>
          <button type="button" class="sheet-close" @click="sheetOpen = false">关闭</button>
        </div>
        <div class="sheet-scroll">
          <div class="sheet-grid">
            <button
              v-for="t in resourceTabs"
              :key="t.id"
              type="button"
              class="sheet-item"
              :class="{ active: Number(t.id) === Number(activeResourceTabId) }"
              @click="pickSheetTab(t.id)"
            >{{ t.name }}</button>
          </div>
        </div>
      </div>
    </div>

    <!-- App 自绘作品锁弹窗 -->
    <div v-if="dialog" class="app-dialog-mask" @click.self="closeDialog">
      <div class="app-dialog" role="dialog" aria-modal="true">
        <div class="app-dialog-accent"></div>
        <h3 class="app-dialog-title">{{ dialog.title }}</h3>
        <p class="app-dialog-message">{{ dialog.message }}</p>
        <div class="app-dialog-actions">
          <button type="button" class="app-dialog-btn secondary" @click="closeDialog">{{ dialog.negative }}</button>
          <button type="button" class="app-dialog-btn primary" @click="dialogPositive">{{ dialog.positive }}</button>
        </div>
      </div>
    </div>

    <div v-if="toast" class="res-toast">{{ toast }}</div>
  </div>
</template>

<style scoped>
.resource-page {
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

/* 顶栏 */
.res-top {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  padding: 8px 8px 8px 16px;
  background: #151724;
}
.res-top-tab {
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
.res-top-tab + .res-top-tab { margin-left: 18px; }
.res-top-tab.active { color: #F5F5F7; font-weight: 700; }
.res-search-btn {
  margin-left: auto;
  flex: 0 0 auto;
  width: 40px;
  height: 40px;
  border: 0;
  border-radius: 50%;
  background: rgba(0, 0, 0, 0.30);
  color: #F5F5F7;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 8px;
  cursor: pointer;
}
.res-search-btn svg { display: block; width: 24px; height: 24px; }

.res-pane {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  background: #151724;
}
.res-pane-resource,
.res-pane-cunzhi { position: relative; }
.res-viewport {
  position: relative;
  flex: 1;
  min-height: 0;
  overflow: hidden;
  touch-action: pan-y;
}
.res-track {
  display: flex;
  width: 100%;
  height: 100%;
  will-change: transform;
}
.res-slide {
  position: relative;
  flex: 0 0 100%;
  width: 100%;
  min-width: 0;
  height: 100%;
  display: flex;
  flex-direction: column;
}
.res-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior: contain;
  padding-bottom: calc(86px + env(safe-area-inset-bottom, 0px));
}
.res-scroll.is-res-tabs-scroll { padding-top: var(--res-tabs-h, 48px); }
.res-scroll.is-cunzhi-tabs-scroll { padding-top: var(--cu-tabs-h, 38px); }

/* 资源分类胶囊：悬浮在列表上方，跟随滚动做纯 transform 收缩 / 唤出，避免高度重排 */
.res-subtabs {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  z-index: 3;
  display: flex;
  align-items: center;
  padding: 4px 4px 4px 8px;
  background: #151724;
  transform: translate3d(0, 0, 0);
  opacity: 1;
  transition: transform 0.24s cubic-bezier(0.22, 0.61, 0.36, 1), opacity 0.2s ease;
  will-change: transform, opacity;
}
.res-subtabs.is-tabs-follow { transition: none; }
.res-subtabs.is-tabs-hidden {
  transform: translate3d(0, -100%, 0);
  opacity: 0;
  pointer-events: none;
}
.res-subtabs-inner {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  transform: translate3d(0, var(--res-tabs-y, 0px), 0) scale(var(--res-tabs-scale, 1));
  transform-origin: 50% 0;
  transition: transform 0.24s cubic-bezier(0.22, 0.61, 0.36, 1);
  will-change: transform;
}
.res-subtabs.is-tabs-follow .res-subtabs-inner { transition: none; }
.res-subtabs.is-tabs-hidden .res-subtabs-inner {
  --res-tabs-y: -6px;
  --res-tabs-scale: 0.92;
}
.res-chips-scroll {
  position: relative;
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  overflow-x: auto;
  overflow-y: hidden;
  scrollbar-width: none;
  -webkit-overflow-scrolling: touch;
}
.res-chips-scroll::-webkit-scrollbar { display: none; }
.res-chip {
  flex: 0 0 auto;
  margin: 0 4px;
  padding: 8px 12px;
  border: 0;
  border-radius: 8px;
  background: #2B3342;
  color: #F5F5F7;
  font-size: 14px;
  line-height: 17px;
  font-weight: 400;
  white-space: nowrap;
  cursor: pointer;
}
.res-chip.active {
  background: #FF2C55;
  color: #FFFFFF;
  font-weight: 700;
}
.res-all-btn {
  position: relative;
  flex: 0 0 auto;
  width: 40px;
  height: 40px;
  margin-left: 2px;
  padding: 0;
  border: 0;
  background: transparent;
  color: #F5F5F7;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}
.res-all-btn svg { display: block; width: 24px; height: 24px; }
.res-all-dot {
  position: absolute;
  top: 6px;
  right: 6px;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #FF2C55;
}

/* 资源卡片：card16_9（深色无卡片，仅封面 + 标题） */
.res-grid { display: grid; }
.res-grid-card16 {
  grid-template-columns: repeat(2, minmax(0, 1fr));
  column-gap: 4px;
  row-gap: 10px;
  padding: 13px 4px 21px;
}
.res-card {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  text-align: left;
  font-family: inherit;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
/* 资源列表入场：交错延迟 + 微弱弹性上滑（Spring Cascade） */
.res-card.res-card-anim {
  animation: resCardSpring 560ms cubic-bezier(.22, 1.12, .36, 1) backwards;
  animation-delay: calc(var(--res-i, 0) * 34ms);
  will-change: transform, opacity;
}
/* 从骨架切到内容：整块内容交叉淡入（不再和卡片级淡入叠两层） */
/* 骨架到内容：内容层保持不透明、首批卡片不参与交错淡入，只让上层骨架淡出，
   才是真正的交叉淡入；且退场前已等内容封面就绪，不会露出空封面再突然贴图。 */
.res-content {
  opacity: 1;
}
@keyframes resCardSpring {
  0% { opacity: 0; transform: translate3d(0, 16px, 0) scale(.982); }
  62% { opacity: 1; transform: translate3d(0, -2px, 0) scale(1.004); }
  82% { opacity: 1; transform: translate3d(0, 1px, 0) scale(.999); }
  100% { opacity: 1; transform: translate3d(0, 0, 0) scale(1); }
}
@media (prefers-reduced-motion: reduce) {
  .res-card.res-card-anim,
  .res-content {
    animation: none !important;
    will-change: auto;
  }
}
.cover-wrap {
  position: relative;
  display: block;
  width: 100%;
  overflow: hidden;
  border-radius: 8px;
  background: #1B202A;
}
.cover-wrap img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.cover-16x9 { aspect-ratio: 16 / 9; }
.cover-4x5 { aspect-ratio: 4 / 5; }
.cover-3x4 { aspect-ratio: 3 / 4; }
.dur-pill {
  position: absolute;
  right: 6px;
  bottom: 6px;
  padding: 1px 6px;
  border-radius: 16px;
  background: #1B202A;
  color: #F5F5F7;
  font-size: 11px;
  line-height: 1.35;
  white-space: nowrap;
}
.play-pill {
  position: absolute;
  left: 6px;
  bottom: 6px;
  padding: 1px 6px;
  border-radius: 16px;
  background: #1B202A;
  color: #F5F5F7;
  font-size: 10px;
  line-height: 1.35;
  white-space: nowrap;
}
.res-title {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
  padding: 4px 6px 0;
  margin-bottom: 8px;
  color: #F5F5F7;
  font-size: 13px;
  line-height: 18px;
  word-break: break-word;
}
.res-title-3 { -webkit-line-clamp: 3; }

/* 资源竖版 / 瀑布流 */
.res-waterfall {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 13px 13px 21px;
}
.wf-col {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

/* 资源纯封面档 */
.res-grid-3 {
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 2px;
  padding: 8px 8px 16px;
}
.res-grid-34 {
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 2px;
  padding: 8px 8px 16px;
}
.plain-cover .cover-wrap { border-radius: 2px; }

/* 寸止分类（旧版文字 + 指示线，1:1 照 App）：悬浮在列表上方，跟随滚动做纯 transform 收缩 / 唤出 */
.cu-tabs {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  z-index: 3;
  padding: 0 8px;
  background: #151724;
  transform: translate3d(0, 0, 0);
  opacity: 1;
  transition: transform 0.24s cubic-bezier(0.22, 0.61, 0.36, 1), opacity 0.2s ease;
  will-change: transform, opacity;
}
.cu-tabs.is-tabs-follow { transition: none; }
.cu-tabs.is-tabs-hidden {
  transform: translate3d(0, -100%, 0);
  opacity: 0;
  pointer-events: none;
}
.cu-tabs-inner {
  display: flex;
  flex-wrap: wrap;
  width: 100%;
  transform: translate3d(0, var(--cu-tabs-y, 0px), 0) scale(var(--cu-tabs-scale, 1));
  transform-origin: 50% 0;
  transition: transform 0.24s cubic-bezier(0.22, 0.61, 0.36, 1);
  will-change: transform;
}
.cu-tabs.is-tabs-follow .cu-tabs-inner { transition: none; }
.cu-tabs.is-tabs-hidden .cu-tabs-inner {
  --cu-tabs-y: -6px;
  --cu-tabs-scale: 0.92;
}
.cu-tab {
  flex: 1 1 20%;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  margin: 0;
  padding: 0;
  border: 0;
  background: transparent;
  color: #B8B8C0;
  font-size: 14px;
  font-weight: 400;
  cursor: pointer;
}
.cu-tab-label {
  display: block;
  max-width: 100%;
  padding: 9px 6px 7px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.cu-tab-indicator {
  display: block;
  width: 28px;
  height: 3px;
  background: transparent;
}
.cu-tab.active { color: #FF2C55; font-weight: 700; }
.cu-tab.active .cu-tab-indicator { background: #FF2C55; }

/* 寸止卡片：2 列卡片（4:5 封面 + 标题条） */
.cu-waterfall {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 21px 5px 17px;
}
.cunzhi-card {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  min-width: 0;
  margin: 0;
  padding: 0;
  overflow: hidden;
  border: 1px solid #2C3444;
  border-radius: 8px;
  background: #202530;
  color: #F5F5F7;
  text-align: left;
  font-family: inherit;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
.cunzhi-card .cover-wrap { border-radius: 0; background: #1B202A; }
.cunzhi-title {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
  overflow: hidden;
  box-sizing: border-box;
  padding: 8px 6px 0;
  border-bottom: 8px solid #202530;
  background: #202530;
  color: #F5F5F7;
  font-size: 13px;
  line-height: 18px;
  word-break: break-word;
}

/* 状态位 / 双球 */
.state-center {
  min-height: 55%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 40px 20px;
  color: #B8B8C0;
}
.state-text { margin: 0; color: #B8B8C0; font-size: 14px; line-height: 1.6; text-align: center; }
.state-retry {
  padding: 7px 18px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  border-radius: 999px;
  background: transparent;
  color: #F5F5F7;
  font-size: 13px;
  cursor: pointer;
}
.paging-loading {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 14px 0 18px;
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

/* 全部分类底部弹层 */
.sheet-mask {
  position: fixed;
  inset: 0;
  z-index: 90;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  background: rgba(0, 0, 0, 0.5);
}
.sheet-panel {
  width: 100%;
  max-width: 500px;
  max-height: 80vh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border-radius: 20px 20px 0 0;
  background: #160F14;
}
.sheet-handle {
  flex: 0 0 auto;
  width: 40px;
  height: 4px;
  margin: 12px auto 8px;
  border-radius: 2px;
  background: rgba(255, 255, 255, 0.3);
}
.sheet-head {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  padding: 4px 20px 8px;
}
.sheet-title {
  flex: 1;
  margin: 0;
  color: #FCF6F8;
  font-size: 16px;
  font-weight: 700;
  line-height: 1.4;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.sheet-close {
  border: 0;
  background: transparent;
  padding: 6px 2px 6px 10px;
  color: #B0969E;
  font-size: 14px;
  cursor: pointer;
}
.sheet-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 0 16px 16px;
}
.sheet-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  padding: 4px 0 8px;
}
.sheet-item {
  display: block;
  width: 100%;
  min-width: 0;
  padding: 10px;
  border: 0;
  border-radius: 12px;
  background: #2B3342;
  color: #F5F5F7;
  font-size: 14px;
  line-height: 1.3;
  text-align: center;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  cursor: pointer;
}
.sheet-item.active {
  background: #FF2C55;
  color: #FFFFFF;
  font-weight: 700;
}

/* 作品锁弹窗（与首页 AppDialog 同款） */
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
.res-toast {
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

/* ===== 资源 / 寸止 统一骨架屏 ===== */
.res-skeleton {
  background: #151724;
  padding-top: 0;
}
/* 内容与骨架的交叉淡入：内容层已就绪且不透明，只让骨架淡出；
   骨架出现必须立即生效，避免切分类时先闪空底再淡入。 */
.res-skeleton.sv-fade-leave-active {
  transition: opacity .32s ease;
}
.res-skeleton.sv-fade-enter-active {
  transition: none;
}
.res-skeleton.sv-fade-enter-from {
  opacity: 1;
}
.res-skeleton.has-tabs { padding-top: var(--res-tabs-h, 48px); }
.res-skeleton.cu-skeleton { padding-top: 0; }
.res-skeleton.cu-skeleton.has-tabs { padding-top: var(--cu-tabs-h, 38px); }
/* 首次进入时分类栏也在加载：骨架里先扫分类胶囊，和真实分类栏同高同位置，加载完不跳版 */
.res-sk-tabs {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: var(--res-tabs-h, 48px);
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 8px;
  box-sizing: border-box;
}
.res-sk-tab {
  flex: 0 0 auto;
  height: 33px;
  border-radius: 8px;
  background: #202530;
}
.cu-sk-tabs {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: var(--cu-tabs-h, 38px);
  display: flex;
  align-items: center;
  gap: 18px;
  padding: 0 14px;
  box-sizing: border-box;
}
.cu-sk-tab {
  flex: 1 1 0;
  height: 14px;
  border-radius: 5px;
  background: #202530;
}
.res-sk-cover { width: 100%; background: #202530; }
.res-sk-title { height: 12px; border-radius: 5px; margin: 8px 6px 0; width: calc(100% - 12px); }
.res-sk-title.short { width: 62%; height: 10px; margin-top: 6px; opacity: .65; }
.res-sk-title.tiny { width: 42%; }
.res-sk-card { min-width: 0; display: flex; flex-direction: column; }
.res-sk-wf-card { margin-bottom: 10px; }
.res-sk-plain { width: 100%; border-radius: 2px; }
.cu-sk-cover { width: 100%; border-radius: 0; }
.cu-sk-card { display: flex; flex-direction: column; margin-bottom: 10px; border-bottom: 8px solid #202530; padding-bottom: 4px; }
.cu-sk-line { height: 12px; margin: 8px 6px 0; width: calc(100% - 12px); border-radius: 5px; }
.cu-sk-line.short { width: 64%; height: 10px; opacity: .65; }
</style>






