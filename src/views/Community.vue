<script setup>
defineOptions({ name: 'Community' })
import { computed, nextTick, onActivated, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { contentApi, postApi } from '@/api'
import { assetUrl } from '@/utils/request'
import { formatDuration } from '@/utils/format'
import PostSkeletonList from '@/components/PostSkeletonList.vue'

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()

const PAGE_SIZE = 20

const toast = ref('')
let toastTimer = null

function showToast(msg) {
  toast.value = msg
  if (toastTimer) clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toast.value = '' }, 1800)
}

/* ------------------------------ 准入 / 板块锁 ------------------------------ */
const access = ref(null)
const accessLoaded = ref(false)
let accessPromise = null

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

const communityLock = computed(() => (accessLoaded.value ? lockKind('community') : 'none'))
const communityGuestHint = computed(() => lockMessage('community', '该板块需要登录后才能浏览'))
const communityVipHint = computed(() => lockMessage('community', '该板块需要会员才能浏览'))

/* ------------------------------ 社区数据 ------------------------------ */
const postTabs = ref([])
const activePostTabId = ref(0)
const postStates = reactive({})
const postTabsScrollRef = ref(null)
let postTabsLoaded = false
let postTabsLoading = false
let postInitialDone = false
let communityInited = false
const communityBootVisible = ref(true)
const communityBootError = ref('')

function makePostState() {
  return { items: [], page: 1, total: 0, hasMore: false, loaded: false, loading: false, loadingMore: false, error: '', scrollTop: 0 }
}

function getPostState(tabId) {
  const key = String(tabId || 0)
  if (!postStates[key]) postStates[key] = makePostState()
  return postStates[key]
}

const postTrackIndex = computed(() => {
  const idx = postTabs.value.findIndex((t) => Number(t.id) === Number(activePostTabId.value))
  return idx < 0 ? 0 : idx
})

function peekPostState(tabId) {
  return postStates[String(tabId || 0)] || null
}

function clampWaterfallRatio(value) {
  const n = Number(value)
  if (!Number.isFinite(n) || n <= 0) return 0
  return Math.min(2.4, Math.max(0.5, n))
}

function ratioOf(width, height) {
  const w = Number(width) || 0
  const h = Number(height) || 0
  if (w <= 0 || h <= 0) return 0
  return clampWaterfallRatio(w / h)
}

function normalizePost(raw) {
  const images = Array.isArray(raw?.images) ? raw.images.map(assetUrl).filter(Boolean) : []
  const videos = Array.isArray(raw?.videos) ? raw.videos : []
  const v0 = videos[0] || {}
  const videoUrl = raw?.video_url || v0.url || v0.play_url || ''
  const videoCover = assetUrl(raw?.video_cover || v0.cover || v0.cover_url || '')
  const videoDuration = Number(raw?.video_duration || v0.duration || 0)
  const author = raw?.author || {}
  const hasVideo = !!(videoUrl || videoCover || videos.length)
  // 2026-12-27：后台/发帖指定了封面（首图/首视频）就按指定项展示；旧数据未指定沿用旧口径（有视频优先视频封面）
  const coverType = String(raw?.cover_type || '')
  const rawCoverIndex = Number(raw?.cover_index)
  const coverIndex = Number.isInteger(rawCoverIndex) && rawCoverIndex >= 0 ? rawCoverIndex : -1
  let coverKind = hasVideo ? 'video' : (images.length ? 'image' : 'text')
  let coverSrc = hasVideo ? (videoCover || images[0] || '') : (images[0] || '')
  let coverDuration = videoDuration
  let coverRatio = ratioOf(raw?.cover_width, raw?.cover_height)
    || ratioOf(v0.cover_width, v0.cover_height)
    || ratioOf(raw?.video_width || v0.width, raw?.video_height || v0.height)
    || 0.75
  if (coverType === 'image' && (images[coverIndex] || raw?.cover_url)) {
    coverKind = 'image'
    coverSrc = images[coverIndex] || assetUrl(raw?.cover_url || '')
    coverDuration = 0
    // 图片封面不用视频分辨率兜底：缺尺寸先按 3:4 占位，图片加载后由 @load 纠正
    coverRatio = ratioOf(raw?.cover_width, raw?.cover_height) || 0.75
  } else if (coverType === 'video' && (videos[coverIndex] || raw?.cover_url || hasVideo)) {
    const cv = videos[coverIndex] || v0 || {}
    coverKind = 'video'
    coverSrc = assetUrl(raw?.cover_url || cv.cover || cv.cover_url || '') || images[0] || ''
    coverDuration = Number(raw?.cover_duration || cv.duration || 0)
    coverRatio = ratioOf(raw?.cover_width, raw?.cover_height)
      || ratioOf(cv.cover_width, cv.cover_height)
      || ratioOf(cv.width, cv.height)
      || ratioOf(raw?.video_width, raw?.video_height)
      || 0.75
  } else if (!hasVideo && images.length) {
    coverKind = 'image'
    coverSrc = images[0] || ''
    coverDuration = 0
    coverRatio = ratioOf(raw?.cover_width, raw?.cover_height) || 0.75
  }
  return {
    id: raw?.id,
    title: String(raw?.title || '').trim(),
    content: String(raw?.content || '').trim(),
    images,
    hasVideo,
    coverKind,
    coverSrc,
    coverRatio,
    coverDurationText: coverDuration > 0 ? formatDuration(coverDuration) : '',
    imageCount: images.length,
    videoUrl,
    videoCover,
    videoDurationText: videoDuration > 0 ? formatDuration(videoDuration) : '',
    author: {
      nickname: String(author.nickname || '').trim() || '未知作者',
      userNo: author.user_no ?? author.userNo ?? '',
      avatar: assetUrl(author.avatar || '')
    },
    likeCount: Number(raw?.like_count) || 0,
    commentCount: Number(raw?.comment_count) || 0,
    viewCount: Number(raw?.view_count) || 0,
    liked: !!Number(raw?.liked),
    isTop: !!Number(raw?.is_top),
    createTime: raw?.create_time || ''
  }
}

function onCoverLoad(post, event) {
  const img = event?.target
  const ratio = ratioOf(img?.naturalWidth, img?.naturalHeight)
  if (!ratio) return
  if (Math.abs(ratio - (post.coverRatio || 0)) > 0.015) post.coverRatio = ratio
}

/* ------------------------------ 小红书式瀑布流列分配 ------------------------------ */
const WATERFALL_WIDE_BREAKPOINT = 768
const WATERFALL_WIDE_MAX = 1120
const WATERFALL_MOBILE_MAX = 500
const waterfallCols = ref(
  typeof window !== 'undefined' && window.innerWidth >= WATERFALL_WIDE_BREAKPOINT ? 3 : 2
)
const wfLayouts = reactive({})

function waterfallColumnWidth() {
  const cols = waterfallCols.value
  const viewport = typeof window !== 'undefined' ? window.innerWidth : 390
  const frameW = Math.min(viewport, cols >= 3 ? WATERFALL_WIDE_MAX : WATERFALL_MOBILE_MAX)
  if (cols >= 3) return Math.max(140, (frameW - 40 - 14 * (cols - 1)) / cols)
  return Math.max(120, (frameW - 20 - 8) / cols)
}

function estimatePostCardHeight(post) {
  const w = waterfallColumnWidth()
  const coverH = post.coverKind === 'text' ? 88 : w / (post.coverRatio || 0.75)
  const mainText = post.title || post.content || ''
  const charsPerLine = Math.max(6, Math.floor(w / 14))
  const titleLines = mainText ? Math.min(2, Math.max(1, Math.ceil(mainText.length / charsPerLine))) : 0
  const titleH = titleLines ? titleLines * 20 + 8 : 0
  let excerptH = 0
  if (post.coverKind === 'text' && post.title && post.content && post.content !== post.title) {
    const lines = Math.min(2, Math.max(1, Math.ceil(post.content.length / Math.max(6, Math.floor(w / 12)))))
    excerptH = lines * 18 + 4
  }
  return coverH + titleH + excerptH + 28 + 14
}

function buildPostLayout(tabId, { reset = false } = {}) {
  const key = String(tabId || 0)
  const st = getPostState(tabId)
  const cols = waterfallCols.value
  const prev = wfLayouts[key]
  if (!prev || prev.cols !== cols || reset || prev.count > st.items.length) {
    wfLayouts[key] = {
      cols,
      columns: Array.from({ length: cols }, () => []),
      heights: new Array(cols).fill(0),
      count: 0
    }
  }
  // 必须取 reactive 代理再改，直接改上面新建的原始对象不会触发视图更新
  const layout = wfLayouts[key]
  for (let i = layout.count; i < st.items.length; i += 1) {
    const post = st.items[i]
    let shortest = 0
    for (let c = 1; c < cols; c += 1) {
      if (layout.heights[c] < layout.heights[shortest]) shortest = c
    }
    layout.columns[shortest].push(post)
    layout.heights[shortest] += estimatePostCardHeight(post)
  }
  layout.count = st.items.length
}

function waterfallColumnsFor(tabId) {
  const layout = wfLayouts[String(tabId || 0)]
  if (layout && layout.cols === waterfallCols.value) return layout.columns
  return [getPostState(tabId).items]
}

function rebuildAllWaterfallLayouts() {
  Object.keys(wfLayouts).forEach((key) => { delete wfLayouts[key] })
  Object.keys(postStates).forEach((key) => {
    const st = postStates[key]
    if (st && st.items && st.items.length) buildPostLayout(key, { reset: true })
  })
}

function updateWaterfallCols() {
  const next = typeof window !== 'undefined' && window.innerWidth >= WATERFALL_WIDE_BREAKPOINT ? 3 : 2
  if (next === waterfallCols.value) return
  waterfallCols.value = next
  rebuildAllWaterfallLayouts()
}

const activePostSortLabel = computed(() => {
  const tab = postTabs.value.find((t) => Number(t.id) === Number(activePostTabId.value))
  return tab && tab.sort_mode === 'like' ? '最热优先' : '最新发布'
})

const likeBurstId = ref(0)
const likeBurstKey = ref(0)
let likeBurstTimer = null
function triggerLikeBurst(id) {
  likeBurstId.value = Number(id)
  likeBurstKey.value += 1
  if (likeBurstTimer) clearTimeout(likeBurstTimer)
  likeBurstTimer = setTimeout(() => { likeBurstId.value = 0 }, 560)
}

async function loadPostTabs() {
  if (postTabsLoaded || postTabsLoading) return
  postTabsLoading = true
  try {
    const res = await postApi.tabs()
    const list = Array.isArray(res) ? res : (res?.list || [])
    postTabs.value = Array.isArray(list) ? list : []
  } catch (_) {
    postTabs.value = []
  } finally {
    postTabsLoaded = true
    postTabsLoading = false
  }
  if (postInitialDone && postTabs.value.length) ensureValidPostTab()
}

function ensureValidPostTab() {
  if (!postTabs.value.length) return
  const exists = postTabs.value.some((t) => Number(t.id) === Number(activePostTabId.value))
  if (exists) return
  const first = postTabs.value[0]
  activePostTabId.value = Number(first.id)
  const st = getPostState(first.id)
  if (!st.loaded && !st.loading) fetchPostPage(first.id, 1)
}

function applyPostResponse(st, res, page) {
  const list = (res?.list || []).map(normalizePost)
  if (page <= 1) {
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

async function fetchPostPage(tabId, page) {
  const st = getPostState(tabId)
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
    const res = await postApi.list(params)
    applyPostResponse(st, res, page)
    buildPostLayout(tabId, { reset: page <= 1 })
  } catch (e) {
    if (page <= 1) st.error = e?.message || '加载失败，请稍后重试'
    else showToast(e?.message || '加载失败，请重试')
  } finally {
    if (page <= 1) st.loading = false
    else st.loadingMore = false
  }
}

function waitPostBootAssets(items) {
  const urls = []
  for (const p of (items || []).slice(0, 6)) {
    if (p?.author?.avatar) urls.push(p.author.avatar)
    if (p?.coverSrc) urls.push(p.coverSrc)
  }
  const list = [...new Set(urls.filter((u) => typeof u === 'string' && u))].slice(0, 10)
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
    const timer = setTimeout(finish, 1800)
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

async function initCommunity() {
  if (communityInited) return
  communityInited = true
  communityBootVisible.value = true
  communityBootError.value = ''
  await loadPostTabs()
  if (!postTabs.value.length) {
    communityBootError.value = '分类加载失败，请稍后重试'
    communityBootVisible.value = false
    postInitialDone = true
    return
  }
  const firstId = Number(postTabs.value[0].id) || 0
  activePostTabId.value = firstId
  const st = getPostState(firstId)
  st.loading = true
  st.error = ''
  try {
    const params = { page: 1, limit: PAGE_SIZE }
    if (firstId > 0) params.tab_id = firstId
    const res = await postApi.list(params)
    applyPostResponse(st, res, 1)
    buildPostLayout(firstId, { reset: true })
    st.loading = false
    postInitialDone = true
    await waitPostBootAssets(st.items)
    await nextTick()
    communityBootVisible.value = false
    ensureValidPostTab()
  } catch (e) {
    st.loading = false
    st.loaded = true
    st.error = e?.message || '加载失败，请稍后重试'
    postInitialDone = true
    communityBootVisible.value = false
  }
}

function retryCommunityBoot() {
  if (postTabsLoading) return
  postTabsLoaded = false
  postTabsLoading = false
  postInitialDone = false
  communityInited = false
  communityBootError.value = ''
  communityBootVisible.value = true
  initCommunity()
}

async function ensureCommunity() {
  await ensureAccessLoaded()
  if (communityLock.value === 'none') initCommunity()
}

/* ------------------------------ 分类栏滚动收缩 / 唤出 ------------------------------ */
const POST_TABS_FALLBACK_HEIGHT = 39
const POST_TABS_HIDE_ACCUM = 8
const POST_TABS_SHOW_ACCUM = 2
let postTabsWrapEl = null
let postTabsBaseHeight = 0
let postTabsMode = 'top'
let postTabsLastTop = 0
let postTabsAccum = 0
let postTabsLastDir = 0
const postScrollEls = {}

function setPostScrollEl(tabId, el) {
  const key = String(tabId || 0)
  if (el) postScrollEls[key] = el
  else delete postScrollEls[key]
}

function activePostScrollEl() {
  return postScrollEls[String(activePostTabId.value || 0)] || null
}

function postTabsHeight() {
  if (postTabsBaseHeight > 0) return postTabsBaseHeight
  const h = postTabsWrapEl?.offsetHeight || postTabsWrapEl?.scrollHeight || 0
  if (h > 0) postTabsBaseHeight = h
  return postTabsBaseHeight || POST_TABS_FALLBACK_HEIGHT
}

function measurePostTabsHeight() {
  const el = postTabsWrapEl
  if (!el) return
  const h = el.offsetHeight || el.scrollHeight || 0
  if (h <= 0) return
  postTabsBaseHeight = h
  el.parentElement?.style.setProperty('--post-tabs-h', `${h}px`)
}

function applyPostTabsTop(top) {
  const wrap = postTabsWrapEl
  if (!wrap) return
  const h = postTabsHeight()
  const p = Math.min(1, Math.max(0, top / h))
  wrap.style.transform = `translate3d(0, ${(-top).toFixed(2)}px, 0)`
  wrap.style.opacity = `${Math.max(0, 1 - p * 1.05).toFixed(3)}`
  wrap.style.setProperty('--post-tabs-y', `${(-p * 8).toFixed(2)}px`)
  wrap.style.setProperty('--post-tabs-scale', `${(1 - p * 0.18).toFixed(3)}`)
}

function setPostTabsMode(next, top = 0) {
  const wrap = postTabsWrapEl
  if (!wrap) return
  postTabsMode = next
  wrap.classList.toggle('is-tabs-follow', next === 'top')
  wrap.classList.toggle('is-tabs-hidden', next === 'hidden')
  if (next === 'top') {
    applyPostTabsTop(top)
    return
  }
  wrap.style.transform = ''
  wrap.style.opacity = ''
  wrap.style.removeProperty('--post-tabs-y')
  wrap.style.removeProperty('--post-tabs-scale')
}

function setPostTabsWrapEl(el) {
  if (!el) {
    postTabsWrapEl = null
    return
  }
  postTabsWrapEl = el
  measurePostTabsHeight()
  if (!el.dataset.postTabsInit) {
    el.dataset.postTabsInit = '1'
    el.classList.remove('is-tabs-hidden')
    el.classList.add('is-tabs-follow')
    el.style.transform = ''
    el.style.opacity = ''
    el.style.removeProperty('--post-tabs-y')
    el.style.removeProperty('--post-tabs-scale')
    postTabsMode = 'top'
    postTabsLastTop = 0
    postTabsAccum = 0
    postTabsLastDir = 0
    applyPostTabsTop(0)
  }
}

function resetPostTabsTracking(scrollTop, { show = false } = {}) {
  const top = Math.max(0, Number(scrollTop) || 0)
  const h = postTabsHeight()
  postTabsLastTop = top
  postTabsAccum = 0
  postTabsLastDir = 0
  if (top <= 1) {
    setPostTabsMode('top', 0)
  } else if (show) {
    setPostTabsMode('sticky')
  } else if (top < h) {
    setPostTabsMode('top', top)
  } else {
    setPostTabsMode('hidden')
  }
}

function handlePostTabsScroll(scrollTop) {
  const wrap = postTabsWrapEl
  if (!wrap) return
  const top = Math.max(0, Number(scrollTop) || 0)
  const h = postTabsHeight()
  const delta = top - postTabsLastTop
  postTabsLastTop = top

  if (top <= 1) {
    postTabsAccum = 0
    postTabsLastDir = 0
    if (postTabsMode !== 'top') setPostTabsMode('top', 0)
    else applyPostTabsTop(0)
    return
  }

  if (top < h) {
    if (postTabsMode === 'top' || postTabsMode === 'hidden') {
      if (postTabsMode !== 'top') setPostTabsMode('top', top)
      else applyPostTabsTop(top)
    } else if (postTabsMode === 'sticky') {
      if (delta > 0) postTabsAccum += delta
      else if (delta < 0) postTabsAccum = 0
    }
    return
  }

  if (postTabsMode === 'top') {
    setPostTabsMode('hidden')
    postTabsAccum = 0
    postTabsLastDir = 0
    return
  }
  if (!delta) return
  const dir = delta > 0 ? 1 : -1
  if (dir !== postTabsLastDir) {
    postTabsLastDir = dir
    postTabsAccum = 0
  }
  postTabsAccum += Math.abs(delta)

  if (postTabsMode === 'hidden' && dir === -1 && postTabsAccum >= POST_TABS_SHOW_ACCUM) {
    setPostTabsMode('sticky')
    postTabsAccum = 0
    postTabsLastDir = 0
  } else if (postTabsMode === 'sticky' && dir === 1 && postTabsAccum >= POST_TABS_HIDE_ACCUM) {
    setPostTabsMode('hidden')
    postTabsAccum = 0
    postTabsLastDir = 0
  }
}

function selectPostTab(tabId, { instant = false } = {}) {
  const id = Number(tabId)
  if (Number(activePostTabId.value) === id) return
  if (!instant) stopSwipeAnimation(postSwipe)
  activePostTabId.value = id
  const st = getPostState(id)
  nextTick(() => {
    scrollPostTabIntoView(id)
    const sc = postScrollEls[String(id)]
    resetPostTabsTracking(sc ? sc.scrollTop : (st.scrollTop || 0), { show: true })
    if (!st.loaded && !st.loading) fetchPostPage(id, 1)
  })
}

function movePostByStep(step) {
  const tabs = postTabs.value
  const next = postTrackIndex.value + step
  if (next < 0 || next >= tabs.length) return false
  selectPostTab(tabs[next].id, { instant: true })
  return true
}

function scrollPostTabIntoView(tabId) {
  const sc = postTabsScrollRef.value
  if (!sc) return
  const tab = sc.querySelector(`[data-ptid="${tabId}"]`)
  if (!tab) return
  const target = tab.offsetLeft - (sc.clientWidth - tab.offsetWidth) / 2
  sc.scrollTo({ left: Math.max(0, target), behavior: 'smooth' })
}

function onCommunityScroll(e, tabId) {
  const el = e.target
  const st = peekPostState(tabId)
  if (!el || !st) return
  st.scrollTop = el.scrollTop
  if (Number(tabId) === Number(activePostTabId.value)) handlePostTabsScroll(el.scrollTop)
  if (st.loaded && st.hasMore && !st.loading && !st.loadingMore && el.scrollHeight - el.scrollTop - el.clientHeight < 420) {
    fetchPostPage(tabId, st.page + 1)
  }
}

function retryPost(tabId = activePostTabId.value) {
  const st = peekPostState(tabId)
  if (!st) return
  st.error = ''
  fetchPostPage(tabId, 1)
}

function openPostDetail(post) {
  if (!post?.id) return
  router.push('/post/' + post.id)
}

async function onPostLike(post) {
  if (!post?.id) return
  if (!auth.isLogin) {
    showToast('登录后可点赞')
    return
  }
  const prevLiked = !!post.liked
  const prevCount = Number(post.likeCount) || 0
  const next = !prevLiked
  post.liked = next
  post.likeCount = Math.max(0, prevCount + (next ? 1 : -1))
  if (next) triggerLikeBurst(post.id)
  try {
    const res = await postApi.like(post.id)
    if (res && res.like_count !== undefined) post.likeCount = Math.max(0, Number(res.like_count) || 0)
    if (res && res.liked !== undefined) post.liked = Number(res.liked) === 1 || res.liked === true
  } catch (e) {
    post.liked = prevLiked
    post.likeCount = prevCount
    showToast(e?.message || '操作失败，请稍后重试')
  }
}

/* ------------------------------ 横向滑动切分类 ------------------------------ */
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

const postSwipe = makeSwipeState()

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

function onSearch() {
  router.push('/search')
}

function goPublish() {
  if (!auth.isLogin) {
    router.push({ name: 'login', query: { redirect: '/community/create' } })
    return
  }
  router.push('/community/create')
}

function goMyPosts() {
  if (!auth.isLogin) {
    router.push({ name: 'login', query: { redirect: '/community/mine' } })
    return
  }
  router.push('/community/mine')
}

function onResize() {
  updateWaterfallCols()
  nextTick(() => {
    measurePostTabsHeight()
    if (postTabsMode === 'top') applyPostTabsTop(postTabsLastTop)
  })
}

watch(() => auth.token, async () => {
  await loadAccess(true)
  await ensureCommunity()
})

onMounted(() => {
  updateWaterfallCols()
  loadAccess()
  ensureCommunity()
  window.addEventListener('resize', onResize)
})

onActivated(() => {
  nextTick(() => {
    updateWaterfallCols()
    measurePostTabsHeight()
    const sc = activePostScrollEl()
    resetPostTabsTracking(sc ? sc.scrollTop : (peekPostState(activePostTabId.value)?.scrollTop || 0))
  })
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', onResize)
  if (toastTimer) clearTimeout(toastTimer)
  if (likeBurstTimer) clearTimeout(likeBurstTimer)
  stopSwipeAnimation(postSwipe)
})
</script>

<template>
  <div class="community-page">
    <header class="cm-top">
      <h1 class="cm-title">社区</h1>
      <div class="cm-actions">
        <button type="button" class="cm-icon-btn" aria-label="我的帖子" @click="goMyPosts">
          <svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true">
            <path d="M7 3.8h7.2L18.6 8v12.2H7a1.8 1.8 0 0 1-1.8-1.8V5.6A1.8 1.8 0 0 1 7 3.8z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" />
            <path d="M14 4v4.2h4.3M9 12h6.6M9 15.4h4.6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </button>
        <button type="button" class="cm-icon-btn" aria-label="搜索" @click="onSearch">
          <svg viewBox="0 0 24 24" width="21" height="21" aria-hidden="true">
            <path d="M15.5,14h-0.79l-0.28,-0.27C15.41,12.59 16,11.11 16,9.5 16,5.91 13.09,3 9.5,3S3,5.91 3,9.5 5.91,16 9.5,16c1.61,0 3.09,-0.59 4.23,-1.57l0.27,0.28v0.79l5,4.99L20.49,19l-4.99,-5zm-6,0C7.01,14 5,11.99 5,9.5S7.01,5 9.5,5 14,7.01 14,9.5 11.99,14 9.5,14z" fill="currentColor" />
          </svg>
        </button>
        <button type="button" class="cm-publish-btn" aria-label="发布帖子" @click="goPublish">
          <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
            <path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" />
          </svg>
          <span>发帖</span>
        </button>
      </div>
    </header>

    <section class="res-pane res-pane-community">
      <div
        v-if="accessLoaded && communityLock === 'none' && postTabs.length"
        :ref="setPostTabsWrapEl"
        class="post-tabs-wrap"
      >
        <div class="post-tabs-inner">
          <div class="post-tabs-bar">
            <div ref="postTabsScrollRef" class="post-tabs-scroll">
              <button
                v-for="t in postTabs"
                :key="t.id"
                type="button"
                class="post-tab"
                :class="{ active: Number(t.id) === Number(activePostTabId) }"
                :data-ptid="t.id"
                @click="selectPostTab(t.id)"
              >
                <span class="post-tab-label">{{ t.name }}</span>
              </button>
            </div>
            <span :key="activePostTabId" class="post-sort-label">
              {{ activePostSortLabel }}
              <svg viewBox="0 0 24 24" width="11" height="11" aria-hidden="true">
                <path d="m7 10 5 5 5-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
            </span>
          </div>
        </div>
      </div>

      <div v-if="accessLoaded && communityLock !== 'none'" class="res-scroll">
        <div class="community-lock-wrap">
          <div class="community-lock-card">
            <h3 class="community-lock-title">{{ communityLock === 'guest' ? '登录后查看' : (auth.vipEnabled ? '需要会员' : '暂未开放') }}</h3>
            <p class="community-lock-hint">{{ communityLock === 'guest' ? communityGuestHint : (auth.vipEnabled ? communityVipHint : '会员功能暂未开放，暂时无法浏览社区内容') }}</p>
            <button
              v-if="communityLock === 'guest'"
              type="button"
              class="community-lock-btn"
              @click="router.push({ name: 'login', query: { redirect: route.fullPath } })"
            >登录 / 注册</button>
            <button
              v-else-if="auth.vipEnabled"
              type="button"
              class="community-lock-btn"
              @click="router.push('/profile')"
            >去开通会员</button>
          </div>
        </div>
      </div>
      <div v-else-if="accessLoaded && !postTabs.length" class="res-scroll">
        <div class="state-center">
          <p class="state-text">{{ communityBootError || '加载失败，请稍后重试' }}</p>
          <button v-if="communityBootError" type="button" class="state-retry" @click="retryCommunityBoot">重试</button>
        </div>
      </div>
      <div
        v-else
        class="res-viewport"
        @touchstart.passive="onSwipeStart(postSwipe, $event)"
        @touchmove="onSwipeMove(postSwipe, $event, postTrackIndex, postTabs.length)"
        @touchend="onSwipeEnd(postSwipe, postTrackIndex, postTabs.length, movePostByStep)"
        @touchcancel="onSwipeCancel(postSwipe)"
      >
        <div class="res-track" :style="trackStyle(postTrackIndex, postSwipe)">
          <div v-for="t in postTabs" :key="t.id" class="res-slide">
            <div
              class="res-scroll"
              :class="{ 'is-post-tabs-scroll': postTabs.length }"
              :ref="(el) => setPostScrollEl(t.id, el)"
              @scroll.passive="onCommunityScroll($event, t.id)"
            >
              <template v-for="st in [peekPostState(t.id)]" :key="'ps-' + t.id">
                <template v-if="st">
                  <div v-if="st.error && !st.items.length" class="state-center">
                    <p class="state-text">{{ st.error }}</p>
                    <button type="button" class="state-retry" @click="retryPost(t.id)">重试</button>
                  </div>
                  <div v-else-if="st.loaded && !st.items.length" class="state-center">
                    <p class="state-text">还没有帖子，来发第一条吧</p>
                  </div>
                  <template v-else-if="st.items.length">
                    <div class="post-waterfall">
                      <div
                        v-for="(column, colIdx) in waterfallColumnsFor(t.id)"
                        :key="colIdx"
                        class="wf-col"
                      >
                        <article
                          v-for="(post, idx) in column"
                          :key="post.id"
                          class="post-card"
                          :class="{ 'is-text': post.coverKind === 'text' }"
                          :style="{ '--i': Math.min(idx, 6) }"
                          @click="openPostDetail(post)"
                        >
                          <div
                            v-if="post.coverKind !== 'text'"
                            class="post-cover"
                            :class="'is-' + post.coverKind"
                            :style="{ aspectRatio: String(post.coverRatio) }"
                          >
                            <img
                              v-if="post.coverSrc"
                              :src="post.coverSrc"
                              alt=""
                              loading="lazy"
                              decoding="async"
                              @load="onCoverLoad(post, $event)"
                            />
                            <span v-if="post.coverKind === 'video'" class="post-cover-play" aria-hidden="true">
                              <svg viewBox="0 0 24 24" width="11" height="11" aria-hidden="true">
                                <path d="M8.2 5.6v12.8a.6.6 0 0 0 .93.5l9.4-6.4a.6.6 0 0 0 0-1L9.13 5.1a.6.6 0 0 0-.93.5z" fill="currentColor" />
                              </svg>
                            </span>
                            <span v-if="post.coverKind === 'video' && post.coverDurationText" class="post-cover-duration">{{ post.coverDurationText }}</span>
                            <span v-else-if="post.coverKind === 'image' && post.imageCount > 1" class="post-cover-count">
                              <svg viewBox="0 0 24 24" width="11" height="11" aria-hidden="true">
                                <rect x="3.5" y="7" width="13" height="13" rx="2.2" fill="none" stroke="currentColor" stroke-width="2" />
                                <path d="M7.5 4h10a2.5 2.5 0 0 1 2.5 2.5v10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
                              </svg>
                              <span>{{ post.imageCount }}图</span>
                            </span>
                          </div>

                          <div class="post-body">
                            <h4
                              v-if="post.title || post.content"
                              class="post-title"
                              :class="{ 'is-lead': post.coverKind === 'text' }"
                            >{{ post.title || post.content }}</h4>
                            <p
                              v-if="post.coverKind === 'text' && post.title && post.content && post.content !== post.title"
                              class="post-excerpt"
                            >{{ post.content }}</p>

                            <div class="post-meta">
                              <img v-if="post.author.avatar" class="post-meta-avatar" :src="post.author.avatar" alt="" loading="lazy" decoding="async" />
                              <span v-else class="post-meta-avatar post-meta-avatar-empty" aria-hidden="true">{{ post.author.nickname.slice(0, 1) }}</span>
                              <span class="post-meta-name">{{ post.author.nickname }}</span>
                              <span v-if="post.isTop" class="post-top-badge">置顶</span>
                              <button
                                type="button"
                                class="post-like-btn"
                                :class="{ liked: post.liked, burst: likeBurstId === Number(post.id) }"
                                :aria-label="post.liked ? '取消点赞' : '点赞'"
                                @click.stop="onPostLike(post)"
                              >
                                <span class="heart-wrap">
                                  <svg class="heart-svg" viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
                                    <path d="M12 20.3 4.9 13.7C2 11 2 6.6 4.8 4.3 7 2.5 10 2.9 12 5c2-2.1 5-2.5 7.2-.7C22 6.6 22 11 19.1 13.7L12 20.3z" />
                                  </svg>
                                  <span v-if="likeBurstId === Number(post.id)" :key="likeBurstKey" class="like-burst" aria-hidden="true">♥</span>
                                </span>
                                <span class="like-count">{{ post.likeCount }}</span>
                              </button>
                            </div>
                          </div>
                        </article>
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
                v-if="peekPostState(t.id) && peekPostState(t.id).loading && !peekPostState(t.id).items.length"
                class="post-skeleton sv-sk-panel"
                aria-hidden="true"
              >
                <PostSkeletonList />
              </div>
            </Transition>
          </div>
        </div>
      </div>
      <Transition name="cm-boot-fade">
        <div
          v-if="communityBootVisible && (!accessLoaded || communityLock === 'none')"
          class="cm-boot-sk sv-sk-panel"
          aria-hidden="true"
        >
          <div class="cm-boot-tabs">
            <span class="cm-boot-tab" style="width: 58px;"></span>
            <span class="cm-boot-tab" style="width: 58px;"></span>
            <span class="cm-boot-sort"></span>
          </div>
          <div class="cm-boot-body">
            <PostSkeletonList />
          </div>
        </div>
      </Transition>
    </section>

    <div v-if="toast" class="res-toast">{{ toast }}</div>
  </div>
</template>

<style scoped>
.community-page {
  position: relative;
  flex: 1;
  width: 100%;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  background: #131520;
  color: #F5F5F7;
  font-family: -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', sans-serif;
  -webkit-font-smoothing: antialiased;
}
.cm-top {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  padding: 12px 16px 8px;
  background: #131520;
  animation: cmTopIn 0.42s cubic-bezier(0.22, 0.61, 0.36, 1) both;
}
.cm-title {
  margin: 0;
  color: #F5F5F7;
  font-size: 22px;
  line-height: 1.1;
  font-weight: 800;
  letter-spacing: 0.4px;
}
.cm-actions {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 0 0 auto;
}
.cm-icon-btn {
  flex: 0 0 auto;
  width: 34px;
  height: 34px;
  border: 0;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.06);
  color: rgba(255, 255, 255, 0.92);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
  transition: background 0.2s ease, transform 0.18s cubic-bezier(0.22, 0.61, 0.36, 1);
}
.cm-icon-btn svg { display: block; width: 19px; height: 19px; }
.cm-icon-btn:active { transform: scale(0.9); background: rgba(255, 255, 255, 0.11); }
.cm-publish-btn {
  flex: 0 0 auto;
  height: 34px;
  padding: 0 12px 0 10px;
  border: 0;
  border-radius: 17px;
  background: #fff;
  color: #151724;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-size: 13px;
  font-weight: 700;
  line-height: 1;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.18);
  transition: transform 0.18s cubic-bezier(0.22, 0.61, 0.36, 1), background 0.2s ease;
}
.cm-publish-btn svg { display: block; width: 15px; height: 15px; }
.cm-publish-btn:active { transform: scale(0.93); background: #ECEEF5; }
@keyframes cmTopIn {
  from { opacity: 0; transform: translate3d(0, -8px, 0); }
  to { opacity: 1; transform: translate3d(0, 0, 0); }
}

.res-pane {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  background: #131520;
}
.res-pane-community { position: relative; }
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
.res-scroll::-webkit-scrollbar { display: none; }
.res-scroll { scrollbar-width: none; }
.res-scroll.is-post-tabs-scroll { padding-top: var(--post-tabs-h, 38px); }

/* 社区分类栏：精简胶囊式 tab + 悬浮滚动收缩/唤出 */
.post-tabs-wrap {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  z-index: 3;
  background: rgba(19, 21, 32, 0.94);
  -webkit-backdrop-filter: blur(16px);
  backdrop-filter: blur(16px);
  transform: translate3d(0, 0, 0);
  opacity: 1;
  transition: transform 0.24s cubic-bezier(0.22, 0.61, 0.36, 1), opacity 0.2s ease;
  will-change: transform, opacity;
}
.post-tabs-wrap::after {
  content: "";
  position: absolute;
  left: 16px;
  right: 16px;
  bottom: 0;
  height: 1px;
  background: linear-gradient(90deg, rgba(255, 255, 255, 0.09), rgba(255, 255, 255, 0.025));
  opacity: 0;
  transition: opacity 0.22s ease;
  pointer-events: none;
}
.post-tabs-wrap:not(.is-tabs-follow):not(.is-tabs-hidden)::after { opacity: 1; }
.post-tabs-wrap.is-tabs-follow { transition: none; }
.post-tabs-wrap.is-tabs-hidden {
  transform: translate3d(0, -100%, 0);
  opacity: 0;
  pointer-events: none;
}
.post-tabs-inner {
  width: 100%;
  min-width: 0;
  transform: translate3d(0, var(--post-tabs-y, 0px), 0) scale(var(--post-tabs-scale, 1));
  transform-origin: 50% 0;
  transition: transform 0.24s cubic-bezier(0.22, 0.61, 0.36, 1);
  will-change: transform;
}
.post-tabs-wrap.is-tabs-follow .post-tabs-inner { transition: none; }
.post-tabs-wrap.is-tabs-hidden .post-tabs-inner {
  --post-tabs-y: -6px;
  --post-tabs-scale: 0.92;
}
.post-tabs-bar {
  display: flex;
  align-items: center;
  height: 38px;
  padding: 0 16px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
}
.post-tabs-scroll {
  position: relative;
  flex: 1;
  min-width: 0;
  height: 38px;
  display: flex;
  align-items: center;
  gap: 8px;
  overflow-x: auto;
  overflow-y: hidden;
  scrollbar-width: none;
  padding: 0 1px;
}
.post-tabs-scroll::-webkit-scrollbar { display: none; }
.post-tab {
  flex: 0 0 auto;
  position: relative;
  height: 28px;
  display: inline-flex;
  align-items: center;
  margin: 0;
  padding: 0 14px;
  border: 0;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.055);
  color: rgba(255, 255, 255, 0.5);
  font-size: 13px;
  font-weight: 500;
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
  transition: background-color 0.26s cubic-bezier(0.22, 0.61, 0.36, 1), color 0.22s ease, transform 0.18s cubic-bezier(0.22, 0.61, 0.36, 1), box-shadow 0.26s ease;
}
.post-tab-label {
  display: block;
  max-width: 100%;
  padding: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.post-tab:active { transform: scale(0.94); }
.post-tab.active {
  background: #fff;
  color: #151724;
  font-weight: 700;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.2);
  animation: postTabPop 0.34s cubic-bezier(0.22, 0.61, 0.36, 1);
}
@keyframes postTabPop {
  0% { transform: scale(0.93); }
  55% { transform: scale(1.035); }
  100% { transform: scale(1); }
}
.post-sort-label {
  flex: 0 0 auto;
  margin-left: 12px;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  color: rgba(255, 255, 255, 0.34);
  font-size: 11px;
  line-height: 1;
  white-space: nowrap;
  animation: sortLabelIn 0.26s ease both;
}
@keyframes sortLabelIn {
  from { opacity: 0; transform: translate3d(0, 3px, 0); }
  to { opacity: 1; transform: translate3d(0, 0, 0); }
}

/* 社区帖子列表：小红书式自然比例瀑布流（手机 2 列 / ≥768px 3 列） */
.post-waterfall {
  display: flex;
  align-items: flex-start;
  gap: 2px;
  padding: 0 2px 24px;
}
.wf-col {
  flex: 1 1 0;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.post-card {
  position: relative;
  min-width: 0;
  color: #F5F5F7;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
  touch-action: manipulation;
  animation: postEnter 0.44s cubic-bezier(0.22, 0.61, 0.36, 1) backwards;
  animation-delay: calc(var(--i, 0) * 42ms);
  transition: transform 0.16s cubic-bezier(0.22, 0.61, 0.36, 1);
}
.post-card:active { transform: scale(0.985); }
@keyframes postEnter {
  from { opacity: 0; transform: translate3d(0, 14px, 0); }
  to { opacity: 1; transform: translate3d(0, 0, 0); }
}
.post-cover {
  position: relative;
  width: 100%;
  overflow: hidden;
  border-radius: 4px 4px 0 0;
  background: #2A3147;
}
.post-body {
  position: relative;
  padding: 8px 11px 7px;
  border: 1px solid rgba(255, 255, 255, 0.065);
  border-top: 0;
  border-radius: 0 0 4px 4px;
  background: #1F2436;
  box-shadow: 0 6px 14px -4px rgba(0, 0, 0, 0.34);
  box-sizing: border-box;
  transition: box-shadow 0.22s ease;
}
.post-cover img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 0.55s cubic-bezier(0.22, 0.61, 0.36, 1);
}
.post-cover-play {
  position: absolute;
  top: 7px;
  right: 7px;
  width: 24px;
  height: 24px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  background: rgba(10, 12, 20, 0.42);
  -webkit-backdrop-filter: blur(8px);
  backdrop-filter: blur(8px);
  color: rgba(255, 255, 255, 0.94);
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.22);
  pointer-events: none;
}
.post-cover-play svg { display: block; margin-left: 1px; }
.post-cover-duration {
  position: absolute;
  right: 7px;
  bottom: 7px;
  padding: 2px 6px;
  border-radius: 5px;
  background: rgba(0, 0, 0, 0.56);
  -webkit-backdrop-filter: blur(8px);
  backdrop-filter: blur(8px);
  color: #fff;
  font-size: 10px;
  line-height: 1.45;
  font-variant-numeric: tabular-nums;
  pointer-events: none;
}
.post-cover-count {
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
.post-cover-count svg { display: block; }
.post-title {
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
  transition: color 0.2s ease;
}
.post-title.is-lead { margin-top: 0; font-size: 15px; }
.post-excerpt {
  margin: 4px 0 0;
  color: rgba(255, 255, 255, 0.52);
  font-size: 12px;
  line-height: 1.55;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
  word-break: break-word;
  white-space: pre-wrap;
}
.post-card.is-text .post-body {
  padding: 13px 12px 8px;
  border-top: 1px solid rgba(255, 255, 255, 0.065);
  border-radius: 4px;
  background: linear-gradient(160deg, #262c44 0%, #1d2234 100%);
  box-shadow: 0 6px 16px rgba(0, 0, 0, 0.28);
}
.post-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  min-height: 26px;
  margin: 4px 0 0;
}
.post-meta-avatar {
  flex: 0 0 auto;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: linear-gradient(135deg, #3b435d, #282f45);
  box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.06);
  object-fit: cover;
  display: block;
}
.post-meta-avatar-empty {
  display: flex;
  align-items: center;
  justify-content: center;
  color: rgba(255, 255, 255, 0.65);
  font-size: 9px;
  font-weight: 600;
  line-height: 1;
}
.post-meta-name {
  flex: 0 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: rgba(255, 255, 255, 0.58);
  font-size: 11px;
  line-height: 1.2;
}
.post-top-badge {
  flex: 0 0 auto;
  padding: 2px 5px;
  border-radius: 4px;
  background: rgba(255, 44, 85, 0.13);
  color: #FF5878;
  font-size: 8.5px;
  font-weight: 700;
  line-height: 1.2;
  letter-spacing: 0.3px;
}
.post-like-btn {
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
.post-like-btn:active { transform: scale(0.92); }
.heart-wrap {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.heart-wrap::after {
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
.heart-svg {
  display: block;
  fill: transparent;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linejoin: round;
  transition: fill 0.22s ease, stroke 0.22s ease, color 0.22s ease;
}
.like-count { display: inline-block; min-width: 12px; text-align: left; font-variant-numeric: tabular-nums; }
.post-like-btn.liked { color: #FF2C55; }
.post-like-btn.liked .heart-svg { fill: currentColor; }
.post-like-btn.burst .heart-svg { animation: heartPop 0.48s cubic-bezier(0.2, 1.4, 0.4, 1); }
.post-like-btn.burst .like-count { animation: countPop 0.34s ease; }
.post-like-btn.burst .heart-wrap::after { animation: heartRing 0.45s ease-out; }
.like-burst {
  position: absolute;
  left: 50%;
  top: 50%;
  color: #FF2C55;
  font-size: 11px;
  line-height: 1;
  pointer-events: none;
  animation: likeFloat 0.54s ease-out forwards;
}
@keyframes heartPop {
  0% { transform: scale(1); }
  35% { transform: scale(1.32); }
  62% { transform: scale(0.9); }
  100% { transform: scale(1); }
}
@keyframes countPop {
  0% { transform: translateY(0); }
  40% { transform: translateY(-3px); }
  100% { transform: translateY(0); }
}
@keyframes likeFloat {
  0% { opacity: 0; transform: translate(-50%, -50%) scale(0.6) rotate(-8deg); }
  20% { opacity: 1; }
  100% { opacity: 0; transform: translate(-115%, -230%) scale(1.25) rotate(10deg); }
}
@keyframes heartRing {
  0% { opacity: 0.7; transform: scale(0.35); }
  100% { opacity: 0; transform: scale(1.45); }
}
@media (hover: hover) {
  .post-card:hover .post-body { box-shadow: 0 8px 18px -4px rgba(0, 0, 0, 0.42); }
  .post-card:hover .post-cover img { transform: scale(1.03); }
  .post-card:hover .post-title { color: #fff; }
}

/* 宽屏：同一套自然比例卡片，3 列瀑布流 */
@media (min-width: 768px) {
  .cm-top { padding: 16px 22px 8px; }
  .cm-title { font-size: 24px; }
  .post-tabs-bar { padding: 0 22px; }
  .post-tabs-wrap::after { left: 22px; right: 22px; }
  .post-waterfall { gap: 10px; padding: 4px 12px 30px; }
  .wf-col { gap: 10px; }
  .post-body { padding: 10px 13px 9px; border-radius: 0 0 6px 6px; }
  .post-card.is-text .post-body { padding: 15px 14px 10px; border-radius: 6px; }
  .post-cover { border-radius: 6px 6px 0 0; }
  .post-cover-play { top: 10px; right: 10px; width: 28px; height: 28px; }
  .post-cover-play svg { width: 13px; height: 13px; }
  .post-cover-duration { right: 10px; bottom: 10px; padding: 3px 7px; font-size: 11px; }
  .post-cover-count { top: 10px; right: 10px; padding: 4px 9px 4px 7px; font-size: 11px; }
  .post-cover-count svg { width: 13px; height: 13px; }
  .post-title { margin-top: 0; font-size: 15px; line-height: 1.45; }
  .post-meta { margin-top: 6px; gap: 7px; }
  .post-meta-avatar { width: 20px; height: 20px; }
  .post-meta-name, .post-like-btn { font-size: 12px; }
  .post-like-btn .heart-svg { width: 16px; height: 16px; }
}

/* 首屏骨架 */
.res-scroll.boot-loading { position: relative; overflow: hidden; }
.post-skeleton {
  padding: 14px 2px 24px;
  background: #131520;
  overflow: hidden;
}
.post-skeleton.sv-sk-panel { background: #131520; }
.res-slide > .post-skeleton {
  padding-top: calc(var(--post-tabs-h, 38px) + 14px);
}
.post-skeleton-boot { padding-top: 10px; }
.cm-boot-sk {
  z-index: 6;
  background: #131520;
  opacity: 1;
}
.cm-boot-fade-leave-active { transition: opacity 0.32s ease; }
.cm-boot-fade-leave-to { opacity: 0; }
.cm-boot-fade-enter-active { transition: none; }
.cm-boot-tabs {
  height: 38px;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 16px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
}
.cm-boot-tab { flex: 0 0 auto; height: 28px; border-radius: 14px; background: #202530; }
.cm-boot-sort { flex: 0 0 auto; margin-left: auto; width: 50px; height: 12px; border-radius: 6px; background: #202530; opacity: 0.7; }
.cm-boot-body { padding: 0 2px 24px; }

@media (min-width: 768px) {
  .cm-boot-tabs { padding: 0 22px; }
  .post-skeleton { padding: 14px 20px 24px; }
  .res-slide > .post-skeleton { padding-top: calc(var(--post-tabs-h, 38px) + 14px); }
  .cm-boot-body { padding: 0 20px 30px; }
}

@media (prefers-reduced-motion: reduce) {
  .cm-top, .post-card, .post-sort-label { animation: none !important; }
  .post-card, .post-cover img, .post-tab-label,
  .post-tab-indicator, .cm-search-btn, .heart-svg { transition: none !important; }
}

/* 社区被整块拦截时的状态位 */
.community-lock-wrap {
  min-height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px 16px;
}
.community-lock-card {
  width: 100%;
  max-width: 300px;
  padding: 24px 20px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 16px;
  background: #1B1F2E;
  box-shadow: 0 18px 46px rgba(0, 0, 0, 0.24);
  text-align: center;
}
.community-lock-title {
  margin: 0;
  color: #F5F5F7;
  font-size: 17px;
  font-weight: 700;
}
.community-lock-hint {
  margin: 12px 0 0;
  color: #B8B8C0;
  font-size: 14px;
  line-height: 1.6;
}
.community-lock-btn {
  margin-top: 20px;
  width: 100%;
  height: 42px;
  border: 0;
  border-radius: 21px;
  background: #FF2C55;
  color: #fff;
  font-size: 15px;
  font-weight: 700;
  cursor: pointer;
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
</style>