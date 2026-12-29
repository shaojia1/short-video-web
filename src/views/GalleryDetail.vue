<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { welfareApi } from '@/api'
import { useAuthStore } from '@/stores/auth'
import { assetUrl } from '@/utils/request'
import { markGalleryDetailReady, prefersGalleryReducedMotion } from '@/utils/galleryTransition'
import CommentSheet from '@/components/CommentSheet.vue'
import iconLike from '@/assets/icons/love.svg'
import iconLiked from '@/assets/icons/loved.svg'
import iconStar from '@/assets/icons/star-white.svg'
import iconStarActive from '@/assets/icons/star-active.svg'
import iconComment from '@/assets/icons/comment.svg'
import iconShare from '@/assets/icons/share-white-full.png'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()

const loading = ref(true)
const error = ref('')
const notFound = ref(false)
const detail = ref(null)
const descExpanded = ref(false)
const dialog = ref(null)
const toastMsg = ref('')
let toastTimer = null
function toast(msg) {
  if (!msg) return
  toastMsg.value = msg
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toastMsg.value = '' }, 2200)
}

const galleryId = computed(() => route.params.id)

function normalizeImages(raw, cover) {
  let arr = raw
  if (typeof arr === 'string') arr = arr.split(',')
  let list = Array.isArray(arr) ? arr.map(x => {
    const s = typeof x === 'string' ? x : (x?.url || x?.image_url || x?.image || '')
    return assetUrl(String(s || '').trim())
  }).filter(Boolean) : []
  if (!list.length && cover) list = [assetUrl(cover)]
  return list
}

function normalizeRecommend(raw) {
  if (!Array.isArray(raw)) return []
  const current = Number(route.params.id)
  return raw.map(x => ({
    id: x.id,
    title: String(x.title || ''),
    cover: assetUrl(x.cover || x.cover_url || ''),
    imageCount: Number(x.image_count ?? x.imageCount ?? 0) || 0
  })).filter(x => x.id && Number(x.id) !== current).slice(0, 6)
}

function normalizeDetail(raw) {
  return {
    id: raw.id,
    title: String(raw.title || ''),
    authorName: String(raw.author_name || raw.authorName || '').trim() || '官方',
    createTime: raw.create_time || raw.createTime || '',
    description: String(raw.description || '').trim(),
    images: normalizeImages(raw.images, raw.cover || raw.cover_url || ''),
    canDownload: raw.can_download === true || raw.can_download === 1 || raw.canDownload === true,
    downloadReason: String(raw.download_reason || raw.downloadReason || '').trim().toLowerCase(),
    likeCount: Number(raw.like_count ?? raw.likeCount ?? 0) || 0,
    liked: Number(raw.liked) === 1 || raw.liked === true,
    favoriteCount: Number(raw.favorite_count ?? raw.favoriteCount ?? 0) || 0,
    favorited: Number(raw.favorited) === 1 || raw.favorited === true,
    commentCount: Number(raw.comment_count ?? raw.commentCount ?? 0) || 0,
    shareCount: Number(raw.share_count ?? raw.shareCount ?? 0) || 0,
    viewCount: Number(raw.view_count ?? raw.viewCount ?? 0) || 0,
    recommend: normalizeRecommend(raw.recommend)
  }
}

/* ---------------- 图片顺序加载：骨架屏 + 解码完成后再显示 ---------------- */
const IMAGE_CONCURRENCY = 2
const IMAGE_LOAD_WINDOW = 3
const IMAGE_TIMEOUT_MS = 30000
const IMAGE_REVEAL_GAP_MS = 70

const imageStates = ref([])
const imageSources = ref([])
const imageAttempts = ref([])
let imageRunToken = 0
let imageActive = false
let imageLoadCursor = 0
let imageRevealCursor = 0
let imageInFlight = 0
const imageTimers = new Map()
let imageRevealTimer = null

const singleImageWrapStyle = computed(() => {
  const st = imageStates.value[0]
  if (st && Number(st.aspect) > 0) return { aspectRatio: String(st.aspect) }
  return {}
})

function clearImageTimer(i) {
  const t = imageTimers.get(i)
  if (t) clearTimeout(t)
  imageTimers.delete(i)
}
function clearImageRevealTimer() {
  if (imageRevealTimer) clearTimeout(imageRevealTimer)
  imageRevealTimer = null
}
function stopGalleryImageLoading() {
  imageActive = false
  imageRunToken += 1
  imageLoadCursor = 0
  imageRevealCursor = 0
  imageInFlight = 0
  for (const t of imageTimers.values()) clearTimeout(t)
  imageTimers.clear()
  clearImageRevealTimer()
}
function startGalleryImageLoading(images) {
  stopGalleryImageLoading()
  const list = Array.isArray(images) ? images : []
  imageStates.value = list.map(() => ({ status: 'pending', aspect: 0 }))
  imageSources.value = list.map(() => '')
  imageAttempts.value = list.map(() => 0)
  if (!list.length) return
  imageActive = true
  const token = imageRunToken
  nextTick(() => {
    if (token !== imageRunToken || !imageActive) return
    pumpImageLoads()
  })
}
function armImageTimer(i) {
  clearImageTimer(i)
  const token = imageRunToken
  const timer = setTimeout(() => {
    if (token !== imageRunToken) return
    imageTimers.delete(i)
    const item = imageStates.value[i]
    if (!item || item.status !== 'loading') return
    imageSources.value[i] = ''
    imageInFlight = Math.max(0, imageInFlight - 1)
    item.status = i < imageRevealCursor ? 'error' : 'failed'
    pumpImageLoads()
    pumpImageReveal()
  }, IMAGE_TIMEOUT_MS)
  imageTimers.set(i, timer)
}
function startImageLoad(i) {
  if (!imageActive) return
  const url = detail.value?.images?.[i]
  const item = imageStates.value[i]
  if (!url || !item || item.status !== 'pending') return
  item.status = 'loading'
  imageSources.value[i] = url
  imageInFlight += 1
  armImageTimer(i)
}
function pumpImageLoads() {
  if (!imageActive) return
  const total = detail.value?.images?.length || 0
  while (
    imageInFlight < IMAGE_CONCURRENCY &&
    imageLoadCursor < total &&
    imageLoadCursor - imageRevealCursor < IMAGE_LOAD_WINDOW
  ) {
    const idx = imageLoadCursor++
    startImageLoad(idx)
  }
}
function pumpImageReveal() {
  if (!imageActive || imageRevealTimer) return
  const total = detail.value?.images?.length || 0
  while (imageRevealCursor < total) {
    const item = imageStates.value[imageRevealCursor]
    if (!item) return
    if (item.status === 'failed') {
      item.status = 'error'
      imageRevealCursor += 1
      pumpImageLoads()
      continue
    }
    if (item.status !== 'ready') return
    item.status = 'visible'
    imageRevealCursor += 1
    pumpImageLoads()
    const next = imageStates.value[imageRevealCursor]
    if (next && next.status === 'ready') {
      imageRevealTimer = setTimeout(() => {
        imageRevealTimer = null
        pumpImageReveal()
      }, IMAGE_REVEAL_GAP_MS)
      return
    }
    if (next && next.status === 'failed') continue
    return
  }
}
async function onImageLoad(i, event) {
  const item = imageStates.value[i]
  if (!item || item.status !== 'loading') return
  const img = event?.target
  const token = imageRunToken
  clearImageTimer(i)
  try {
    if (img && typeof img.decode === 'function') await img.decode()
  } catch (_) {}
  if (token !== imageRunToken) return
  const cur = imageStates.value[i]
  if (!cur || cur.status !== 'loading') return
  imageInFlight = Math.max(0, imageInFlight - 1)
  if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
    cur.aspect = img.naturalWidth / img.naturalHeight
  }
  if (i < imageRevealCursor) {
    cur.status = 'visible'
  } else {
    cur.status = 'ready'
  }
  pumpImageLoads()
  pumpImageReveal()
}
function onImageError(i) {
  const item = imageStates.value[i]
  if (!item || item.status !== 'loading') return
  clearImageTimer(i)
  imageSources.value[i] = ''
  imageInFlight = Math.max(0, imageInFlight - 1)
  item.status = i < imageRevealCursor ? 'error' : 'failed'
  pumpImageLoads()
  pumpImageReveal()
}
function retryImage(i) {
  const item = imageStates.value[i]
  const url = detail.value?.images?.[i]
  if (!imageActive || !item || !url || item.status !== 'error') return
  imageAttempts.value[i] = (imageAttempts.value[i] || 0) + 1
  item.status = 'loading'
  imageSources.value[i] = url
  imageInFlight += 1
  armImageTimer(i)
}
function onImageClick(i, event) {
  const st = imageStates.value[i]?.status
  if (st === 'visible') openPreview(i, event)
  else if (st === 'error') retryImage(i)
}

let loadSeq = 0
async function loadDetail() {
  const seq = ++loadSeq
  stopGalleryImageLoading()
  loading.value = true
  error.value = ''
  notFound.value = false
  detail.value = null
  dialog.value = null
  descExpanded.value = false
  try {
    const data = await welfareApi.galleryDetail(galleryId.value)
    if (seq !== loadSeq) return
    const raw = data?.gallery || data?.detail || data
    detail.value = normalizeDetail(raw || {})
    document.title = `${detail.value.title || '图集详情'} - 96社区`
    startGalleryImageLoading(detail.value.images)
    welfareApi.view(galleryId.value).catch(() => {})
  } catch (e) {
    if (seq !== loadSeq) return
    const code = Number(e?.code || e?.httpStatus || 0)
    if (code === 403) {
      const guest = !auth.isLogin
      error.value = e?.message || '当前无法查看该内容'
      dialog.value = {
        title: guest ? '登录后查看' : '无法查看',
        message: error.value,
        negative: '再逛逛',
        positive: guest ? '登录 / 注册' : (auth.vipEnabled ? '去开通会员' : '知道了'),
        action: guest ? 'login' : (auth.vipEnabled ? 'vip' : '')
      }
    } else if (code === 404) {
      notFound.value = true
      error.value = '内容不存在或已下架'
    } else {
      error.value = '加载失败，请稍后重试'
    }
  } finally {
    if (seq === loadSeq) {
      loading.value = false
      markGalleryDetailReady(galleryId.value)
    }
  }
}

function closeDialog() { dialog.value = null }
function onDialogPositive() {
  const action = dialog.value?.action
  dialog.value = null
  if (action === 'login') router.push({ name: 'login', query: { redirect: route.fullPath } })
  else if (action === 'vip') router.push('/vip')
}

/* ---------------- 点赞 / 收藏 ---------------- */
const likeBusy = ref(false)
const favBusy = ref(false)

async function toggleLike() {
  if (!detail.value || likeBusy.value) return
  if (!auth.isLogin) {
    toast('请先登录后再点赞')
    router.push({ name: 'login', query: { redirect: route.fullPath } })
    return
  }
  const prevLiked = detail.value.liked
  const prevCount = detail.value.likeCount
  const next = !prevLiked
  detail.value.liked = next
  detail.value.likeCount = Math.max(0, prevCount + (next ? 1 : -1))
  likeBusy.value = true
  try {
    const res = await welfareApi.like('gallery', detail.value.id)
    if (res && res.like_count !== undefined) detail.value.likeCount = Math.max(0, Number(res.like_count) || 0)
    if (res && res.count !== undefined && res.like_count === undefined) detail.value.likeCount = Math.max(0, Number(res.count) || 0)
    if (res && res.liked !== undefined) detail.value.liked = Number(res.liked) === 1 || res.liked === true
  } catch (e) {
    detail.value.liked = prevLiked
    detail.value.likeCount = prevCount
    toast(e?.message || '操作失败，请稍后重试')
  } finally {
    likeBusy.value = false
  }
}

async function toggleFavorite() {
  if (!detail.value || favBusy.value) return
  if (!auth.isLogin) {
    toast('请先登录后再收藏')
    router.push({ name: 'login', query: { redirect: route.fullPath } })
    return
  }
  const prevFav = detail.value.favorited
  const prevCount = detail.value.favoriteCount
  const next = !prevFav
  detail.value.favorited = next
  detail.value.favoriteCount = Math.max(0, prevCount + (next ? 1 : -1))
  favBusy.value = true
  try {
    const res = await welfareApi.favoriteToggle('gallery', detail.value.id)
    if (res && res.count !== undefined) detail.value.favoriteCount = Math.max(0, Number(res.count) || 0)
    if (res && res.favorited !== undefined) detail.value.favorited = Number(res.favorited) === 1 || res.favorited === true
    toast(detail.value.favorited ? '已收藏' : '已取消收藏')
  } catch (e) {
    detail.value.favorited = prevFav
    detail.value.favoriteCount = prevCount
    toast(e?.message || '操作失败，请稍后重试')
  } finally {
    favBusy.value = false
  }
}

/* ---------------- 分享 ---------------- */
function reportShare(galleryId) {
  if (!auth.isLogin || !galleryId) return
  welfareApi.share('gallery', galleryId).then((res) => {
    if (detail.value && String(detail.value.id) === String(galleryId) && res && res.share_count !== undefined) {
      detail.value.shareCount = Math.max(0, Number(res.share_count) || 0)
    }
  }).catch(() => {})
}
async function shareGallery() {
  if (!detail.value) return
  const gid = detail.value.id
  const url = window.location.href
  const payload = { title: detail.value.title || '96社区', text: detail.value.title || '', url }
  try {
    if (navigator.share) {
      await navigator.share(payload)
      reportShare(gid)
      return
    }
  } catch (e) {
    if (e?.name === 'AbortError') return
  }
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(url)
    } else {
      const ta = document.createElement('textarea')
      ta.value = url
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.select()
      const ok = document.execCommand('copy')
      ta.remove()
      if (!ok) throw new Error('copy failed')
    }
    reportShare(gid)
    toast('链接已复制')
  } catch (_) {
    toast('分享失败，请手动复制地址')
  }
}

/* ---------------- 保存到相册（网页下载） ---------------- */
const downloading = ref(false)
const downloadDone = ref(0)
const downloadTotal = ref(0)
const downloadProgress = computed(() => {
  if (!downloadTotal.value) return 0
  return Math.round((downloadDone.value / downloadTotal.value) * 100)
})

function showDownloadUnavailable() {
  const d = detail.value
  if (!d) return
  const reason = d.downloadReason
  const u = auth.user || {}
  const isVip = !!(u?.vip?.is_valid || Number(u?.level || 0) > 0 || Number(u?.vip_level || 0) > 0)
  if (reason === 'vip' || (!reason && !isVip)) {
    dialog.value = {
      title: '保存到相册',
      message: '开通会员后可下载该图集',
      negative: '取消',
      positive: '开通会员',
      action: 'vip'
    }
  } else if (reason === 'permission') {
    if (!auth.isLogin) {
      dialog.value = {
        title: '保存到相册',
        message: '登录后可下载该图集',
        negative: '取消',
        positive: '去登录',
        action: 'login'
      }
    } else {
      toast('当前不可下载')
    }
  } else if (reason === 'forbidden') {
    dialog.value = {
      title: '保存到相册',
      message: '该内容不提供下载',
      negative: '',
      positive: '确定',
      action: ''
    }
  } else {
    dialog.value = {
      title: '保存到相册',
      message: '当前不可下载',
      negative: '',
      positive: '确定',
      action: ''
    }
  }
}

function safeFileName(url, index) {
  const title = (detail.value?.title || '图集').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 30)
  let ext = 'jpg'
  try {
    const path = new URL(url, window.location.origin).pathname
    const m = path.match(/\.(jpe?g|png|webp|gif|bmp)$/i)
    if (m) ext = m[1].toLowerCase()
  } catch (_) {}
  return `${title}_${String(index + 1).padStart(2, '0')}.${ext}`
}

async function downloadImages() {
  const d = detail.value
  if (!d || downloading.value) return
  if (!d.canDownload) {
    showDownloadUnavailable()
    return
  }
  const imgs = d.images || []
  if (!imgs.length) {
    toast('暂无可保存的图片')
    return
  }
  downloading.value = true
  downloadDone.value = 0
  downloadTotal.value = imgs.length
  let ok = 0
  try {
    for (let i = 0; i < imgs.length; i++) {
      const url = imgs[i]
      try {
        const res = await fetch(url, { mode: 'cors' })
        if (!res.ok) throw new Error('fetch failed')
        const blob = await res.blob()
        const objectUrl = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = objectUrl
        a.download = safeFileName(url, i)
        a.style.display = 'none'
        document.body.appendChild(a)
        a.click()
        a.remove()
        setTimeout(() => URL.revokeObjectURL(objectUrl), 5000)
        ok += 1
      } catch (_) {
        // 跨域受限时退回新标签打开原图，用户可长按/另存
        window.open(url, '_blank', 'noopener')
      }
      downloadDone.value = i + 1
    }
    toast(ok ? `已保存 ${ok}/${imgs.length} 张` : '已打开图片，可长按或右键保存')
  } finally {
    downloading.value = false
  }
}

/* ---------------- 大图预览（左右滑切 + 双击/双指缩放拖拽） ---------------- */
const PREVIEW_EASE_MS = 300
const PREVIEW_ZOOM_EASE_MS = 200
const PREVIEW_ENTER_MS = 320
const PREVIEW_CLOSE_MS = 260
const PREVIEW_MAX_SCALE = 4
const PREVIEW_DOUBLE_SCALE = 2.5
const preview = ref({ open: false, index: 0 })
const previewStageEl = ref(null)
const previewImgEl = ref(null)
const previewEntering = ref(false)
const previewClosing = ref(false)
const previewGhost = ref(null)
let previewTransitionTimer = null
let previewTransitionRaf = 0
const previewDrag = reactive({
  active: false,
  animating: false,
  startX: 0,
  startY: 0,
  startT: 0,
  dx: 0,
  width: 1,
  pointerId: null,
  axis: '',
  timer: null
})
const previewZoom = reactive({
  scale: 1,
  tx: 0,
  ty: 0,
  animating: false,
  timer: null
})
const previewPointers = new Map()
const previewGesture = {
  mode: 'idle',
  startX: 0,
  startY: 0,
  startTx: 0,
  startTy: 0,
  moved: false,
  lastTapT: 0,
  lastTapX: 0,
  lastTapY: 0,
  pinchStartDist: 1,
  pinchStartMidX: 0,
  pinchStartMidY: 0,
  pinchStartScale: 1,
  pinchStartTx: 0,
  pinchStartTy: 0
}

const previewImageStyle = computed(() => ({
  transform: `translate3d(${previewZoom.tx}px, ${previewZoom.ty}px, 0) scale(${previewZoom.scale})`,
  transition: previewZoom.animating
    ? `transform ${PREVIEW_ZOOM_EASE_MS}ms cubic-bezier(.22,.61,.36,1)`
    : 'none'
}))

const previewGhostStyle = computed(() => {
  const g = previewGhost.value
  if (!g || !g.show) return {}
  const r = g.moving ? g.to : g.from
  const dur = g.closing ? PREVIEW_CLOSE_MS : PREVIEW_ENTER_MS
  const easing = 'cubic-bezier(.2,.72,.2,1)'
  const radius = g.moving ? (g.closing ? (g.to.radius || 0) : 0) : (g.from.radius || 0)
  return {
    left: `${r.left}px`,
    top: `${r.top}px`,
    width: `${r.width}px`,
    height: `${r.height}px`,
    borderRadius: `${radius}px`,
    transition: g.moving
      ? `left ${dur}ms ${easing}, top ${dur}ms ${easing}, width ${dur}ms ${easing}, height ${dur}ms ${easing}, border-radius ${dur}ms ${easing}`
      : 'none'
  }
})

function clearPreviewTimer() {
  if (previewDrag.timer) clearTimeout(previewDrag.timer)
  previewDrag.timer = null
}
function clearPreviewZoomTimer() {
  if (previewZoom.timer) clearTimeout(previewZoom.timer)
  previewZoom.timer = null
}
function getPreviewMetrics() {
  const stage = previewStageEl.value
  const img = previewImgEl.value
  const sw = stage?.clientWidth || window.innerWidth || 1
  const sh = stage?.clientHeight || window.innerHeight || 1
  const iw = img?.clientWidth || sw
  const ih = img?.clientHeight || sh
  return { sw, sh, iw, ih }
}
function clampPreviewTranslate(tx, ty, scale) {
  const { sw, sh, iw, ih } = getPreviewMetrics()
  const s = Math.max(1, scale)
  const maxX = Math.max(0, (iw * s - sw) / 2)
  const maxY = Math.max(0, (ih * s - sh) / 2)
  return {
    tx: Math.min(maxX, Math.max(-maxX, tx)),
    ty: Math.min(maxY, Math.max(-maxY, ty))
  }
}
function setPreviewZoom(scale, tx, ty) {
  const s = Math.min(PREVIEW_MAX_SCALE, Math.max(1, scale))
  const c = clampPreviewTranslate(tx, ty, s)
  previewZoom.scale = s
  previewZoom.tx = c.tx
  previewZoom.ty = c.ty
}
function animatePreviewZoom(scale, tx, ty) {
  clearPreviewZoomTimer()
  setPreviewZoom(scale, tx, ty)
  previewZoom.animating = true
  previewZoom.timer = setTimeout(() => {
    previewZoom.animating = false
    previewZoom.timer = null
  }, PREVIEW_ZOOM_EASE_MS)
}
function resetPreviewZoom(animate = false) {
  clearPreviewZoomTimer()
  previewZoom.scale = 1
  previewZoom.tx = 0
  previewZoom.ty = 0
  if (animate) {
    previewZoom.animating = true
    previewZoom.timer = setTimeout(() => {
      previewZoom.animating = false
      previewZoom.timer = null
    }, PREVIEW_ZOOM_EASE_MS)
  } else {
    previewZoom.animating = false
  }
}
function resetPreviewDrag() {
  clearPreviewTimer()
  clearPreviewZoomTimer()
  previewDrag.active = false
  previewDrag.animating = false
  previewDrag.dx = 0
  previewDrag.pointerId = null
  previewDrag.axis = ''
  previewPointers.clear()
  previewGesture.mode = 'idle'
  previewGesture.moved = false
  previewGesture.lastTapT = 0
  previewZoom.scale = 1
  previewZoom.tx = 0
  previewZoom.ty = 0
  previewZoom.animating = false
}
function clearPreviewTransition() {
  if (previewTransitionTimer) clearTimeout(previewTransitionTimer)
  previewTransitionTimer = null
  if (previewTransitionRaf) cancelAnimationFrame(previewTransitionRaf)
  previewTransitionRaf = 0
}
function resetPreviewOverlayState() {
  clearPreviewTransition()
  previewEntering.value = false
  previewClosing.value = false
  previewGhost.value = null
  resetPreviewDrag()
}
function rectOf(el) {
  if (!el?.getBoundingClientRect) return null
  const r = el.getBoundingClientRect()
  if (!r || r.width < 2 || r.height < 2) return null
  return { left: r.left, top: r.top, width: r.width, height: r.height }
}
function radiusOf(el) {
  if (!el || typeof window === 'undefined') return 0
  const own = parseFloat(window.getComputedStyle(el)?.borderTopLeftRadius) || 0
  if (own > 0) return Math.min(16, own)
  const parent = parseFloat(el.parentElement ? window.getComputedStyle(el.parentElement)?.borderTopLeftRadius : 0) || 0
  return Math.min(16, parent)
}
function capturePreviewOrigin(index, event) {
  let el = event?.currentTarget || null
  if (el && el.tagName !== 'IMG') el = el.querySelector?.('img') || el
  if (!el || el.tagName !== 'IMG') {
    const thumb = document.querySelector(`[data-gallery-thumb="${index}"]`)
    el = thumb?.tagName === 'IMG' ? thumb : thumb?.querySelector?.('img')
  }
  if (!el) return null
  const rect = rectOf(el)
  if (!rect) return null
  return {
    index,
    src: el.currentSrc || el.src || detail.value?.images?.[index] || '',
    rect,
    radius: radiusOf(el),
    naturalWidth: Number(el.naturalWidth) || 0,
    naturalHeight: Number(el.naturalHeight) || 0
  }
}
function computePreviewTargetRect(naturalWidth, naturalHeight, fallbackRect) {
  const vw = window.innerWidth || 1
  const vh = window.innerHeight || 1
  let nw = Number(naturalWidth) || 0
  let nh = Number(naturalHeight) || 0
  if (!nw || !nh) {
    nw = fallbackRect?.width || 1
    nh = fallbackRect?.height || 1
  }
  const fit = Math.min(vw / nw, vh / nh)
  const width = Math.max(1, nw * fit)
  const height = Math.max(1, nh * fit)
  return { left: (vw - width) / 2, top: (vh - height) / 2, width, height, radius: 0 }
}
function findVisibleThumb(index) {
  const holder = document.querySelector(`[data-gallery-thumb="${index}"]`)
  if (!holder) return null
  const img = holder.tagName === 'IMG' ? holder : holder.querySelector('img')
  const target = img || holder
  const rect = rectOf(target)
  if (!rect) return null
  const viewport = document.querySelector('.gallery-detail .content-scroll')?.getBoundingClientRect()
  if (viewport) {
    const cx = rect.left + rect.width / 2
    const cy = rect.top + rect.height / 2
    if (cx < viewport.left || cx > viewport.right || cy < viewport.top || cy > viewport.bottom) return null
  }
  return {
    rect,
    radius: radiusOf(target),
    src: img?.currentSrc || img?.src || detail.value?.images?.[index] || ''
  }
}
function openPreview(i, event) {
  if (preview.value.open) return
  resetPreviewDrag()
  clearPreviewTransition()
  previewClosing.value = false
  const origin = capturePreviewOrigin(i, event)
  preview.value = { open: true, index: i }
  if (prefersGalleryReducedMotion() || !origin) {
    previewEntering.value = false
    previewGhost.value = null
    return
  }
  previewEntering.value = true
  const from = { ...origin.rect, radius: origin.radius }
  previewGhost.value = {
    show: true,
    src: origin.src,
    from,
    to: from,
    closing: false,
    moving: false
  }
  nextTick(() => {
    if (!preview.value.open || !previewEntering.value || !previewGhost.value) return
    previewGhost.value.to = computePreviewTargetRect(origin.naturalWidth, origin.naturalHeight, origin.rect)
    previewTransitionRaf = requestAnimationFrame(() => {
      previewTransitionRaf = requestAnimationFrame(() => {
        if (!preview.value.open || !previewEntering.value || !previewGhost.value) return
        previewGhost.value.moving = true
      })
    })
    previewTransitionTimer = setTimeout(finishPreviewEnter, PREVIEW_ENTER_MS + 60)
  })
}
function finishPreviewEnter() {
  clearPreviewTransition()
  previewEntering.value = false
  previewGhost.value = null
}
function finishPreviewClose() {
  clearPreviewTransition()
  preview.value.open = false
  previewClosing.value = false
  previewEntering.value = false
  previewGhost.value = null
  resetPreviewDrag()
}
function closePreview() {
  if (!preview.value.open || previewClosing.value) return
  clearPreviewTransition()
  if (previewEntering.value) {
    finishPreviewEnter()
  }
  if (prefersGalleryReducedMotion()) {
    finishPreviewClose()
    return
  }
  const index = preview.value.index
  const thumb = findVisibleThumb(index)
  const imgRect = rectOf(previewImgEl.value)
  previewClosing.value = true
  if (thumb && imgRect) {
    previewGhost.value = {
      show: true,
      src: detail.value?.images?.[index] || thumb.src || '',
      from: { ...imgRect, radius: 0 },
      to: thumb.rect,
      closing: true,
      moving: false
    }
    previewTransitionTimer = setTimeout(finishPreviewClose, PREVIEW_CLOSE_MS + 70)
    requestAnimationFrame(() => {
      previewTransitionRaf = requestAnimationFrame(() => {
        if (!previewClosing.value || !previewGhost.value) return
        previewGhost.value.to = { ...thumb.rect, radius: thumb.radius }
        previewGhost.value.moving = true
      })
    })
  } else {
    previewTransitionTimer = setTimeout(finishPreviewClose, PREVIEW_CLOSE_MS + 30)
  }
}
function previewCanStep(dir) {
  const total = detail.value?.images?.length || 0
  const next = preview.value.index + dir
  return next >= 0 && next < total
}
function previewSlideWidth() {
  return previewDrag.width > 2 ? previewDrag.width : (window.innerWidth || 1)
}
function previewSlideStyle(which) {
  const width = previewSlideWidth()
  const dx = previewDrag.dx
  const base = which === 'prev' ? -1 : which === 'next' ? 1 : 0
  const offset = base * width + dx
  const reduced = prefersGalleryReducedMotion()
  const focus = Math.max(0, Math.min(1, 1 - Math.abs(offset) / width))
  const scale = reduced ? 1 : 0.92 + 0.08 * focus
  const opacity = reduced ? 1 : 0.2 + 0.8 * focus
  return {
    transform: `translate3d(${offset}px, 0, 0) scale(${scale.toFixed(4)})`,
    opacity: opacity.toFixed(3),
    transition: previewDrag.animating && !previewDrag.active && !reduced
      ? `transform ${PREVIEW_EASE_MS}ms cubic-bezier(.22,.72,.24,1), opacity ${PREVIEW_EASE_MS}ms ease-out`
      : 'none'
  }
}
function previewSnapBack() {
  previewDrag.active = false
  previewDrag.animating = true
  previewDrag.dx = 0
  clearPreviewTimer()
  previewDrag.timer = setTimeout(() => {
    previewDrag.animating = false
    previewDrag.timer = null
  }, prefersGalleryReducedMotion() ? 0 : PREVIEW_EASE_MS + 20)
}
function previewStep(dir) {
  if (previewEntering.value || previewClosing.value) return
  if (previewDrag.animating || !previewCanStep(dir)) return
  resetPreviewZoom(false)
  const width = previewSlideWidth()
  previewDrag.active = false
  previewDrag.animating = true
  previewDrag.dx = dir > 0 ? -width : width
  clearPreviewTimer()
  previewDrag.timer = setTimeout(() => {
    preview.value.index += dir
    previewDrag.animating = false
    previewDrag.dx = 0
    previewDrag.timer = null
  }, prefersGalleryReducedMotion() ? 0 : PREVIEW_EASE_MS + 20)
}
function previewStageCenter() {
  const rect = previewStageEl.value?.getBoundingClientRect()
  if (!rect) return { cx: (window.innerWidth || 0) / 2, cy: (window.innerHeight || 0) / 2 }
  return { cx: rect.left + rect.width / 2, cy: rect.top + rect.height / 2 }
}
function zoomPreviewAt(clientX, clientY, targetScale) {
  const { cx, cy } = previewStageCenter()
  const px = clientX - cx
  const py = clientY - cy
  const oldScale = previewZoom.scale || 1
  const nextScale = Math.min(PREVIEW_MAX_SCALE, Math.max(1, targetScale))
  if (nextScale <= 1.02) {
    resetPreviewZoom(true)
    return
  }
  const ratio = nextScale / oldScale
  const ntx = px - (px - previewZoom.tx) * ratio
  const nty = py - (py - previewZoom.ty) * ratio
  animatePreviewZoom(nextScale, ntx, nty)
}
function handlePreviewTap(clientX, clientY) {
  const now = performance.now()
  const dt = now - previewGesture.lastTapT
  const dist = Math.hypot(clientX - previewGesture.lastTapX, clientY - previewGesture.lastTapY)
  if (dt < 320 && dist < 32) {
    previewGesture.lastTapT = 0
    if (previewZoom.scale > 1.02) resetPreviewZoom(true)
    else zoomPreviewAt(clientX, clientY, PREVIEW_DOUBLE_SCALE)
    return
  }
  previewGesture.lastTapT = now
  previewGesture.lastTapX = clientX
  previewGesture.lastTapY = clientY
}
function beginPanWithPointer(pointerId, pointer) {
  previewGesture.mode = 'pan'
  previewGesture.startX = pointer.x
  previewGesture.startY = pointer.y
  previewGesture.startTx = previewZoom.tx
  previewGesture.startTy = previewZoom.ty
  previewGesture.moved = true
  previewDrag.active = true
  previewDrag.pointerId = pointerId
  previewDrag.axis = ''
  previewDrag.dx = 0
}
function onPreviewPointerDown(e) {
  if (previewEntering.value || previewClosing.value) return
  if (e.pointerType === 'mouse' && e.button !== 0) return
  if (previewDrag.animating) return
  clearPreviewTimer()
  clearPreviewZoomTimer()
  previewZoom.animating = false
  try { e.currentTarget.setPointerCapture?.(e.pointerId) } catch (_) {}
  previewPointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
  if (previewPointers.size === 1) {
    previewDrag.animating = false
    previewDrag.startX = e.clientX
    previewDrag.startY = e.clientY
    previewDrag.startT = performance.now()
    previewDrag.dx = 0
    previewDrag.width = window.innerWidth || 1
    previewDrag.pointerId = e.pointerId
    previewDrag.axis = ''
    previewDrag.active = true
    previewGesture.moved = false
    if (previewZoom.scale > 1.02) {
      previewGesture.mode = 'pan'
      previewGesture.startX = e.clientX
      previewGesture.startY = e.clientY
      previewGesture.startTx = previewZoom.tx
      previewGesture.startTy = previewZoom.ty
    } else {
      previewGesture.mode = 'swipe'
    }
  } else if (previewPointers.size === 2) {
    const list = [...previewPointers.values()]
    const a = list[0], b = list[1]
    const midX = (a.x + b.x) / 2
    const midY = (a.y + b.y) / 2
    const { cx, cy } = previewStageCenter()
    previewGesture.mode = 'pinch'
    previewGesture.moved = true
    previewDrag.active = false
    previewDrag.axis = ''
    previewDrag.dx = 0
    previewGesture.pinchStartDist = Math.max(1, Math.hypot(b.x - a.x, b.y - a.y))
    previewGesture.pinchStartMidX = midX - cx
    previewGesture.pinchStartMidY = midY - cy
    previewGesture.pinchStartScale = previewZoom.scale || 1
    previewGesture.pinchStartTx = previewZoom.tx
    previewGesture.pinchStartTy = previewZoom.ty
  } else {
    previewGesture.moved = true
  }
}
function onPreviewPointerMove(e) {
  const tracked = previewPointers.get(e.pointerId)
  if (!tracked) return
  tracked.x = e.clientX
  tracked.y = e.clientY
  if (previewGesture.mode === 'pinch' && previewPointers.size >= 2) {
    if (e.cancelable) e.preventDefault()
    const list = [...previewPointers.values()]
    const a = list[0], b = list[1]
    const dist = Math.max(1, Math.hypot(b.x - a.x, b.y - a.y))
    const midX = (a.x + b.x) / 2
    const midY = (a.y + b.y) / 2
    const { cx, cy } = previewStageCenter()
    const g = previewGesture
    const nextScale = Math.min(PREVIEW_MAX_SCALE, Math.max(1, g.pinchStartScale * (dist / g.pinchStartDist)))
    const ratio = nextScale / g.pinchStartScale
    const ntx = (midX - cx) - (g.pinchStartMidX - g.pinchStartTx) * ratio
    const nty = (midY - cy) - (g.pinchStartMidY - g.pinchStartTy) * ratio
    previewZoom.animating = false
    setPreviewZoom(nextScale, ntx, nty)
    return
  }
  if (previewGesture.mode === 'pan') {
    const g = previewGesture
    const dx = e.clientX - g.startX
    const dy = e.clientY - g.startY
    if (!g.moved && Math.hypot(dx, dy) > 6) g.moved = true
    if (e.cancelable) e.preventDefault()
    previewZoom.animating = false
    setPreviewZoom(previewZoom.scale, g.startTx + dx, g.startTy + dy)
    return
  }
  if (previewGesture.mode === 'swipe' && e.pointerId === previewDrag.pointerId) {
    const total = detail.value?.images?.length || 0
    let dx = e.clientX - previewDrag.startX
    const dy = e.clientY - previewDrag.startY
    if (Math.max(Math.abs(dx), Math.abs(dy)) > 6) previewGesture.moved = true
    if (!previewDrag.axis) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 5) return
      previewDrag.axis = Math.abs(dx) >= Math.abs(dy) ? 'h' : 'v'
    }
    if (previewDrag.axis !== 'h') return
    if (e.cancelable) e.preventDefault()
    const atStart = preview.value.index <= 0 && dx > 0
    const atEnd = preview.value.index >= total - 1 && dx < 0
    if (atStart || atEnd) dx *= 0.3
    previewDrag.dx = dx
  }
}
function finishSwipePointerUp(e) {
  const dx = previewDrag.dx
  const axis = previewDrag.axis
  previewDrag.active = false
  previewDrag.axis = ''
  previewGesture.mode = 'idle'
  if (axis === 'h' && dx) {
    const dt = Math.max(1, performance.now() - previewDrag.startT)
    const velocity = dx / dt
    const threshold = Math.min(90, previewDrag.width * 0.22)
    let step = 0
    if (dx < -threshold || (velocity < -0.35 && dx < -16)) step = 1
    else if (dx > threshold || (velocity > 0.35 && dx > 16)) step = -1
    if (step !== 0 && previewCanStep(step)) previewStep(step)
    else previewSnapBack()
    previewGesture.moved = false
    return
  }
  previewDrag.dx = 0
  previewDrag.animating = false
  if (!previewGesture.moved) handlePreviewTap(e.clientX, e.clientY)
  previewGesture.moved = false
}
function onPreviewPointerUp(e) {
  if (!previewPointers.has(e.pointerId)) return
  previewPointers.delete(e.pointerId)
  try { e.currentTarget.releasePointerCapture?.(e.pointerId) } catch (_) {}
  const g = previewGesture
  if (g.mode === 'pinch') {
    g.moved = true
    if (previewPointers.size === 1) {
      const remainEntry = [...previewPointers.entries()][0]
      const remain = remainEntry[1]
      if (previewZoom.scale <= 1.02) {
        resetPreviewZoom(false)
        previewGesture.mode = 'swipe'
        previewDrag.active = true
        previewDrag.startX = remain.x
        previewDrag.startY = remain.y
        previewDrag.startT = performance.now()
        previewDrag.dx = 0
        previewDrag.axis = ''
        previewDrag.pointerId = remainEntry[0]
      } else {
        setPreviewZoom(previewZoom.scale, previewZoom.tx, previewZoom.ty)
        beginPanWithPointer(remainEntry[0], remain)
      }
    } else if (previewPointers.size === 0) {
      previewDrag.active = false
      previewDrag.axis = ''
      previewDrag.dx = 0
      previewGesture.mode = 'idle'
      if (previewZoom.scale <= 1.02) resetPreviewZoom(true)
      else setPreviewZoom(previewZoom.scale, previewZoom.tx, previewZoom.ty)
      previewGesture.moved = false
    }
    return
  }
  if (previewPointers.size > 0) return
  if (g.mode === 'pan') {
    g.mode = 'idle'
    previewDrag.active = false
    previewDrag.axis = ''
    previewDrag.dx = 0
    if (!g.moved) handlePreviewTap(e.clientX, e.clientY)
    g.moved = false
    return
  }
  if (g.mode === 'swipe') {
    finishSwipePointerUp(e)
  }
}
function onPreviewPointerCancel(e) {
  if (e && e.pointerId !== undefined) previewPointers.delete(e.pointerId)
  if (previewGesture.mode === 'pinch') {
    if (previewPointers.size === 1) {
      const remainEntry = [...previewPointers.entries()][0]
      if (previewZoom.scale <= 1.02) {
        resetPreviewZoom(false)
        previewGesture.mode = 'idle'
        previewDrag.active = false
      } else {
        beginPanWithPointer(remainEntry[0], remainEntry[1])
      }
      return
    }
  }
  previewPointers.clear()
  previewDrag.active = false
  previewDrag.axis = ''
  previewDrag.dx = 0
  previewDrag.animating = false
  previewGesture.mode = 'idle'
  previewGesture.moved = false
  if (previewZoom.scale <= 1.02) resetPreviewZoom(false)
  else setPreviewZoom(previewZoom.scale, previewZoom.tx, previewZoom.ty)
}
function onPreviewKey(e) {
  if (!preview.value.open) return
  if (e.key === 'Escape') closePreview()
  else if (e.key === 'ArrowLeft') previewStep(-1)
  else if (e.key === 'ArrowRight') previewStep(1)
}

/* ---------------- 评论 ---------------- */
const commentOpen = ref(false)
function openComments() {
  if (!auth.isLogin) {
    toast('请先登录后再查看评论')
    router.push({ name: 'login', query: { redirect: route.fullPath } })
    return
  }
  commentOpen.value = true
}
function onCommentCount(total) {
  if (detail.value) detail.value.commentCount = Number(total) || 0
}

function openRecommend(item) {
  if (!item?.id) return
  router.push(`/welfare/gallery/${item.id}`)
}

function goBack() {
  if (window.history.length > 1) router.back()
  else router.push('/welfare')
}

watch(() => route.params.id, (id, old) => {
  if (id && id !== old) {
    dialog.value = null
    resetPreviewOverlayState()
    preview.value.open = false
    commentOpen.value = false
    loadDetail()
  }
})

onMounted(() => {
  document.addEventListener('keydown', onPreviewKey)
  loadDetail()
})
onBeforeUnmount(() => {
  clearTimeout(toastTimer)
  clearPreviewTimer()
  clearPreviewTransition()
  clearPreviewZoomTimer()
  stopGalleryImageLoading()
  document.removeEventListener('keydown', onPreviewKey)
})
</script>

<template>
  <div class="gallery-detail">
    <header class="detail-bar">
      <button class="back-btn" type="button" aria-label="返回" @click="goBack">
        <svg viewBox="0 0 512 512" width="24" height="24" aria-hidden="true">
          <path d="M328 112L184 256l144 144" fill="none" stroke="currentColor" stroke-width="40" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>
      <div class="bar-title">{{ detail?.title || '图集详情' }}</div>
      <button class="share-btn" type="button" aria-label="分享" @click="shareGallery">
        <img :src="iconShare" alt="" />
      </button>
    </header>

    <div class="detail-body">
      <Transition name="sv-cross">
        <div v-if="loading" key="skeleton" class="sv-sk-panel gd-skeleton" aria-hidden="true">
          <div class="gd-sk-inner">
            <div class="gd-sk-meta">
              <span class="sv-sk-box" style="width: 92px; height: 12px;"></span>
              <span class="sv-sk-box" style="width: 58px; height: 10px; margin-left: 12px; opacity: .7;"></span>
            </div>
            <span class="sv-sk-box gd-sk-label" style="width: 34px; height: 11px;"></span>
            <span class="sv-sk-box gd-sk-desc" style="width: 100%; height: 12px;"></span>
            <span class="sv-sk-box gd-sk-desc" style="width: 88%; height: 12px;"></span>
            <span class="sv-sk-box gd-sk-desc" style="width: 62%; height: 12px;"></span>
            <div class="gd-sk-grid">
              <span v-for="n in 6" :key="n" class="sv-sk-box"></span>
            </div>
            <div class="gd-sk-divider"></div>
            <span class="sv-sk-box" style="width: 128px; height: 40px; border-radius: 20px; margin-top: 12px;"></span>
            <div class="gd-sk-actions">
              <span v-for="n in 3" :key="n" class="sv-sk-box" style="width: 48px; height: 22px;"></span>
            </div>
            <span class="sv-sk-box gd-sk-rec-title"></span>
            <div class="gd-sk-rec-grid">
              <div v-for="n in 2" :key="n" class="gd-sk-rec-card">
                <span class="sv-sk-box gd-sk-rec-cover"></span>
                <span class="sv-sk-box gd-sk-rec-line"></span>
              </div>
            </div>
          </div>
        </div>

        <div v-else-if="error && !detail" key="state" class="detail-state">
          <p>{{ error }}</p>
          <button v-if="!notFound" class="state-retry" type="button" @click="loadDetail">重试</button>
        </div>

        <div v-else-if="detail" key="content" class="content-scroll">
        <div class="content-inner">
          <div class="meta-row">
            <span class="author-name">{{ detail.authorName }}</span>
            <span class="create-time">{{ detail.createTime }}</span>
          </div>

          <template v-if="detail.description">
            <div class="desc-label">简介</div>
            <p class="desc" :class="{ collapsed: !descExpanded }">{{ detail.description }}</p>
            <button class="desc-toggle" type="button" @click="descExpanded = !descExpanded">
              {{ descExpanded ? '收起' : '展开' }}
            </button>
          </template>

          <button
            v-if="detail.images.length === 1"
            class="single-image-wrap"
            :class="`is-${imageStates[0]?.status || 'pending'}`"
            type="button"
            data-gallery-thumb="0"
            :style="singleImageWrapStyle"
            :aria-busy="imageStates[0]?.status !== 'visible' && imageStates[0]?.status !== 'error'"
            @click="onImageClick(0, $event)"
          >
            <img
              v-if="imageSources[0]"
              :key="`single-${imageAttempts[0] || 0}`"
              class="single-image"
              :class="{ 'is-visible': imageStates[0]?.status === 'visible' }"
              :src="imageSources[0]"
              alt=""
              draggable="false"
              @load="onImageLoad(0, $event)"
              @error="onImageError(0)"
            />
            <span v-if="imageStates[0]?.status === 'error'" class="image-error">
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                <path d="M12 5a7 7 0 1 1-6.2 3.8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
                <path d="M5 4v5h5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
              <span>重新加载</span>
            </span>
            <span v-else-if="imageStates[0]?.status !== 'visible'" class="image-skeleton" aria-hidden="true"></span>
            <span class="image-count-badge">共 {{ detail.images.length }} 张</span>
          </button>
          <div v-else-if="detail.images.length > 1" class="image-grid">
            <button
              v-for="(img, i) in detail.images"
              :key="i"
              class="image-cell"
              :class="`is-${imageStates[i]?.status || 'pending'}`"
              type="button"
              :data-gallery-thumb="i"
              :aria-busy="imageStates[i]?.status !== 'visible' && imageStates[i]?.status !== 'error'"
              @click="onImageClick(i, $event)"
            >
              <img
                v-if="imageSources[i]"
                :key="`grid-${i}-${imageAttempts[i] || 0}`"
                :class="{ 'is-visible': imageStates[i]?.status === 'visible' }"
                :src="imageSources[i]"
                alt=""
                draggable="false"
                @load="onImageLoad(i, $event)"
                @error="onImageError(i)"
              />
              <span v-if="imageStates[i]?.status === 'error'" class="image-error">
                <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                  <path d="M12 5a7 7 0 1 1-6.2 3.8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
                  <path d="M5 4v5h5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
                </svg>
                <span>重新加载</span>
              </span>
              <span v-else-if="imageStates[i]?.status !== 'visible'" class="image-skeleton" aria-hidden="true"></span>
            </button>
            <span class="image-count-badge grid-badge">共 {{ detail.images.length }} 张</span>
          </div>

          <div class="divider"></div>

          <div class="download-row">
            <button
              class="download-btn"
              :class="{ disabled: !detail.canDownload, downloading }"
              type="button"
              @click="downloadImages"
            >
              {{ downloading ? `保存中 ${downloadDone}/${downloadTotal}` : '保存到相册' }}
            </button>
          </div>
          <div v-if="downloading" class="download-progress">
            <span class="download-bar" :style="{ width: downloadProgress + '%' }"></span>
          </div>

          <div class="action-row">
            <button class="action-btn" type="button" :class="{ active: detail.liked }" :disabled="likeBusy" @click="toggleLike">
              <img :src="detail.liked ? iconLiked : iconLike" alt="" />
              <span>{{ detail.likeCount }}</span>
            </button>
            <button class="action-btn" type="button" :class="{ favorited: detail.favorited }" :disabled="favBusy" @click="toggleFavorite">
              <img :src="detail.favorited ? iconStarActive : iconStar" alt="" />
              <span>{{ detail.favoriteCount }}</span>
            </button>
            <button v-if="auth.commentOpen" class="action-btn" type="button" @click="openComments">
              <img :src="iconComment" alt="" />
              <span>{{ detail.commentCount }}</span>
            </button>
          </div>

          <template v-if="detail.recommend.length">
            <div class="recommend-title">相关推荐</div>
            <div class="recommend-grid">
              <button
                v-for="item in detail.recommend"
                :key="item.id"
                class="recommend-card"
                type="button"
                @click="openRecommend(item)"
              >
                <span class="recommend-cover">
                  <img v-if="item.cover" :src="item.cover" alt="" loading="lazy" />
                  <span v-if="item.imageCount" class="recommend-badge">共 {{ item.imageCount }} 张</span>
                </span>
                <span class="recommend-name">{{ item.title }}</span>
              </button>
            </div>
          </template>
        </div>
        </div>
      </Transition>
    </div>

    <!-- 大图预览 -->
    <Teleport to="body">
      <div
        v-if="preview.open"
        class="preview-mask"
        :class="{
          'is-entering': previewEntering,
          'is-closing': previewClosing,
          'is-morphing': previewClosing && previewGhost?.show
        }"
        @click.self="closePreview"
      >
        <div class="preview-top">
          <button class="preview-back" type="button" aria-label="关闭预览" @click="closePreview">
            <svg viewBox="0 0 512 512" width="24" height="24" aria-hidden="true">
              <path d="M328 112L184 256l144 144" fill="none" stroke="#fff" stroke-width="40" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
          </button>
          <Transition name="preview-counter" mode="out-in">
            <span :key="preview.index" class="preview-counter">{{ preview.index + 1 }} / {{ detail?.images?.length || 0 }}</span>
          </Transition>
          <span style="width:44px"></span>
        </div>
        <div
          class="preview-stage"
          :class="{ 'is-entering': previewEntering }"
          ref="previewStageEl"
          @pointerdown="onPreviewPointerDown"
          @pointermove="onPreviewPointerMove"
          @pointerup="onPreviewPointerUp"
          @pointercancel="onPreviewPointerCancel"
          @click.stop
        >
          <div
            v-if="preview.index > 0"
            class="preview-slide prev"
            :style="previewSlideStyle('prev')"
          >
            <img
              class="preview-img"
              :src="detail?.images?.[preview.index - 1] || ''"
              alt=""
              draggable="false"
            />
          </div>
          <div
            class="preview-slide current"
            :style="previewSlideStyle('current')"
          >
            <img
              ref="previewImgEl"
              class="preview-img"
              :style="previewImageStyle"
              :src="detail?.images?.[preview.index] || ''"
              alt=""
              draggable="false"
            />
          </div>
          <div
            v-if="preview.index < (detail?.images?.length || 0) - 1"
            class="preview-slide next"
            :style="previewSlideStyle('next')"
          >
            <img
              class="preview-img"
              :src="detail?.images?.[preview.index + 1] || ''"
              alt=""
              draggable="false"
            />
          </div>
        </div>
        <div v-if="previewGhost?.show" class="preview-ghost" :style="previewGhostStyle" aria-hidden="true">
          <img :src="previewGhost.src" alt="" draggable="false">
        </div>
      </div>
    </Teleport>

    <CommentSheet
      v-model="commentOpen"
      :video-id="detail?.id || ''"
      kind="gallery"
      @count-change="onCommentCount"
    />

    <Transition name="fade">
      <div v-if="dialog" class="app-dialog-mask" @click.self="closeDialog">
        <div class="app-dialog" role="dialog" aria-modal="true">
          <h3 class="app-dialog-title">{{ dialog.title }}</h3>
          <p class="app-dialog-message">{{ dialog.message }}</p>
          <div class="app-dialog-actions">
            <button v-if="dialog.negative" class="app-dialog-btn secondary" type="button" @click="closeDialog">{{ dialog.negative }}</button>
            <button class="app-dialog-btn primary" type="button" @click="onDialogPositive">{{ dialog.positive }}</button>
          </div>
        </div>
      </div>
    </Transition>

    <Transition name="fade">
      <div v-if="toastMsg" class="detail-toast">{{ toastMsg }}</div>
    </Transition>
  </div>
</template>

<style scoped>
.gallery-detail {
  position: relative;
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  background: #171B24;
  color: #F5F5F7;
  overflow: hidden;
  animation: gdPageIn 360ms cubic-bezier(.2, .72, .2, 1) both;
}
@keyframes gdPageIn {
  from { opacity: .35; transform: scale(.985); }
  to { opacity: 1; transform: none; }
}
.detail-bar {
  height: 56px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  padding: 0 12px 0 8px;
  background: #171B24;
}
.back-btn {
  width: 40px; height: 40px; flex-shrink: 0; padding: 0; border: 0; border-radius: 50%;
  background: transparent; color: #F5F5F7; display: flex; align-items: center; justify-content: center; cursor: pointer;
}
.bar-title {
  margin-left: 10px; flex: 1; min-width: 0; font-size: 17px; font-weight: 700; color: #F5F5F7;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.share-btn {
  width: 40px; height: 40px; flex-shrink: 0; padding: 9px; border: 0; border-radius: 50%;
  background: transparent; display: flex; align-items: center; justify-content: center; cursor: pointer;
}
.share-btn img { width: 22px; height: 22px; object-fit: contain; display: block; opacity: .88; }
.detail-state {
  flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 18px; padding: 0 32px; text-align: center; background: #171B24;
}
.detail-state p { margin: 0; color: #B8B8C0; font-size: 14px; line-height: 1.5; }
.state-retry {
  min-width: 96px; height: 44px; padding: 0 28px; border: 0; border-radius: 22px;
  background: #FF2C55; color: #fff; font-size: 14px; font-weight: 500; cursor: pointer;
}
.two-dots { display: inline-flex; align-items: center; gap: 6px; }
.two-dots .dot { width: 8px; height: 8px; border-radius: 50%; animation: dotBounce 1s infinite ease-in-out; }
.two-dots .dot-blue { background: #2F8CFF; animation-delay: -.15s; }
.two-dots .dot-red { background: #FF2C55; }
@keyframes dotBounce { 0%,100% { transform: translateY(-4px); opacity: .5; } 50% { transform: translateY(4px); opacity: 1; } }

.content-scroll { flex: 1; min-height: 0; overflow-y: auto; overflow-x: hidden; -webkit-overflow-scrolling: touch; scrollbar-width: none; }
.content-scroll::-webkit-scrollbar { display: none; }
.content-inner { padding: 12px 16px 24px; }

.meta-row { display: flex; align-items: center; min-width: 0; }
.author-name { font-size: 13px; color: #B8B8C0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.create-time { flex: 1; min-width: 0; margin-left: 10px; font-size: 12px; color: #7A7A85; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

.desc-label { margin-top: 14px; color: #B8B8C0; font-size: 13px; line-height: 1.4; }
.desc { margin: 6px 0 0; font-size: 14px; line-height: 1.72; color: #F5F5F7; white-space: pre-wrap; word-break: break-word; }
.desc.collapsed { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; line-clamp: 3; overflow: hidden; }
.desc-toggle { margin-top: 6px; padding: 6px 10px 6px 0; border: 0; background: transparent; color: #FF2C55; font-size: 13px; cursor: pointer; }

.single-image-wrap {
  position: relative; display: block; width: 100%; margin-top: 12px; padding: 0; border: 0;
  border-radius: 16px; overflow: hidden; background: #202530;
  font: inherit; text-align: left; cursor: default; -webkit-tap-highlight-color: transparent;
}
.single-image-wrap.is-visible, .image-cell.is-visible { cursor: zoom-in; }
.single-image-wrap.is-error, .image-cell.is-error { cursor: pointer; }
.single-image {
  position: absolute; inset: 0; display: block; width: 100%; height: 100%;
  object-fit: contain; opacity: 0; transition: opacity .22s ease; pointer-events: none;
}
.single-image.is-visible { opacity: 1; }
.image-grid { position: relative; margin-top: 12px; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 3px; border-radius: 16px; overflow: hidden; background: #202530; }
.image-cell { position: relative; padding: 0; border: 0; aspect-ratio: 1; background: #202530; overflow: hidden; cursor: default; -webkit-tap-highlight-color: transparent; }
.image-cell img {
  position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; display: block;
  opacity: 0; transition: opacity .22s ease; pointer-events: none;
}
.image-cell img.is-visible { opacity: 1; }
.image-skeleton {
  position: absolute; inset: 0; z-index: 1; pointer-events: none;
  background: #262C38; animation: gdImgBreath 1.9s ease-in-out infinite;
}
@keyframes gdImgBreath { 0%, 100% { opacity: 1; } 50% { opacity: .38; } }
.image-error {
  position: absolute; inset: 0; z-index: 2; display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 5px; background: #202530; color: #B8B8C0; font-size: 12px; line-height: 1.2; pointer-events: none;
}
.image-error svg { display: block; opacity: .72; }
.image-count-badge {
  position: absolute; right: 8px; bottom: 8px; padding: 2px 7px; border-radius: 10px;
  background: rgba(0,0,0,.62); color: #fff; font-size: 11px; line-height: 1.4; pointer-events: none; z-index: 2;
}
.grid-badge { right: 7px; bottom: 7px; }

.divider { height: 1px; margin-top: 14px; background: #252C39; }
.download-row { margin-top: 12px; display: flex; }
.download-btn {
  min-width: 128px; height: 40px; padding: 0 18px; border: 0; border-radius: 20px;
  background: #FF2C55; color: #fff; font-size: 14px; font-weight: 500; cursor: pointer;
}
.download-btn.disabled { background: #2A303C; color: #7A7A85; }
.download-btn.downloading { opacity: .85; }
.download-progress { width: 160px; max-width: 100%; height: 4px; margin-top: 8px; border-radius: 2px; background: #252C39; overflow: hidden; }
.download-bar { display: block; height: 100%; background: #FF2C55; transition: width .18s ease; }

.action-row { margin-top: 10px; padding: 10px 0; display: flex; justify-content: flex-end; align-items: center; gap: 20px; }
.action-btn {
  display: inline-flex; align-items: center; gap: 6px; padding: 0; border: 0; background: transparent;
  color: #B8B8C0; font-size: 13px; cursor: pointer;
}
.action-btn img { width: 22px; height: 22px; object-fit: contain; display: block; opacity: .76; }
.action-btn.active img { opacity: 1; }
.action-btn.favorited { color: #B8B8C0; }
.action-btn.favorited img { opacity: 1; }

.recommend-title { margin-top: 10px; font-size: 15px; font-weight: 700; color: #F5F5F7; }
.recommend-grid { margin-top: 10px; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px 8px; }
.recommend-card {
  display: flex; flex-direction: column; padding: 4px 4px 8px; border: 0; background: transparent;
  text-align: left; color: #F5F5F7; cursor: pointer; min-width: 0;
}
.recommend-cover { position: relative; width: 100%; aspect-ratio: 16 / 9; border-radius: 8px; background: #202530; overflow: hidden; display: block; }
.recommend-cover img { width: 100%; height: 100%; object-fit: cover; display: block; }
.recommend-badge {
  position: absolute; right: 5px; bottom: 5px; padding: 1px 5px; border-radius: 4px;
  background: rgba(0,0,0,.65); color: #F5F5F7; font-size: 10px; line-height: 1.4;
}
.recommend-name {
  margin-top: 6px; font-size: 12px; line-height: 1.45; min-height: 2.9em;
  display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden;
  word-break: break-word;
}

.detail-toast {
  position: fixed; left: 50%; bottom: 70px; transform: translateX(-50%); z-index: 60;
  max-width: 80%; padding: 10px 18px; border-radius: 20px; background: rgba(0,0,0,.82);
  color: #fff; font-size: 13px; text-align: center; pointer-events: none;
}
.app-dialog-mask {
  position: fixed; inset: 0; z-index: 70; background: rgba(0,0,0,.55);
  display: flex; align-items: center; justify-content: center; padding: 0 32px;
}
.app-dialog { width: 100%; max-width: 320px; background: #1B202A; border-radius: 18px; padding: 22px 20px 18px; text-align: center; box-shadow: 0 10px 40px rgba(0,0,0,.4); }
.app-dialog-title { margin: 0; font-size: 17px; font-weight: 700; color: #F5F5F7; }
.app-dialog-message { margin: 12px 0 0; font-size: 14px; line-height: 1.6; color: #B8B8C0; }
.app-dialog-actions { display: flex; gap: 10px; margin-top: 20px; }
.app-dialog-btn { flex: 1; height: 42px; border-radius: 21px; font-size: 14px; cursor: pointer; }
.app-dialog-btn.secondary { background: transparent; border: 1px solid #2C3444; color: #B8B8C0; }
.app-dialog-btn.primary { border: 0; background: #FF2C55; color: #fff; font-weight: 700; }
.fade-enter-active, .fade-leave-active { transition: opacity .18s; }
.fade-enter-from, .fade-leave-to { opacity: 0; }
@media (prefers-reduced-motion: reduce) {
  .gallery-detail { animation: none; }
}
</style>

<style>
.preview-mask {
  position: fixed; inset: 0; z-index: 1000; background: rgba(0,0,0,.96);
  overflow: hidden;
}
.preview-mask.is-entering {
  animation: previewMaskIn 260ms ease-out both;
}
.preview-mask.is-closing {
  animation: previewMaskOut 260ms ease-in both;
  pointer-events: none;
}
@keyframes previewMaskIn {
  from { background-color: rgba(0,0,0,0); }
  to { background-color: rgba(0,0,0,.96); }
}
@keyframes previewMaskOut {
  from { background-color: rgba(0,0,0,.96); }
  to { background-color: rgba(0,0,0,0); }
}
.preview-top {
  position: absolute; left: 0; right: 0; top: 0; z-index: 7;
  display: flex; align-items: center; justify-content: space-between;
  height: 56px; padding: 0 8px; color: #fff;
  pointer-events: none;
}
.preview-mask.is-entering .preview-top {
  animation: previewTopIn 220ms ease-out 60ms both;
}
.preview-mask.is-closing .preview-top {
  opacity: 0;
  transition: opacity 120ms ease-out;
}
@keyframes previewTopIn {
  from { opacity: 0; transform: translateY(-6px); }
  to { opacity: 1; transform: none; }
}
.preview-back { width: 44px; height: 44px; border: 0; background: transparent; display: flex; align-items: center; justify-content: center; cursor: pointer; pointer-events: auto; }
.preview-counter { display: inline-block; font-size: 14px; color: #fff; }
.preview-counter-enter-active, .preview-counter-leave-active { transition: opacity .12s ease, transform .12s ease; }
.preview-counter-enter-from { opacity: 0; transform: translateY(4px); }
.preview-counter-leave-to { opacity: 0; transform: translateY(-4px); }
.preview-stage {
  position: absolute; inset: 0; overflow: hidden;
  pointer-events: auto; touch-action: none;
}
.preview-stage.is-entering { opacity: 0; }
.preview-mask.is-closing .preview-stage { animation: previewStageOut 240ms ease-in both; }
.preview-mask.is-closing.is-morphing .preview-stage { animation: none; opacity: 0; }
@keyframes previewStageOut {
  from { opacity: 1; transform: scale(1); }
  to { opacity: 0; transform: scale(.94); }
}
.preview-slide {
  position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
  will-change: transform, opacity; pointer-events: none;
  transform: translate3d(0, 0, 0);
  transform-origin: 50% 50%;
}
.preview-img {
  max-width: 100vw; max-height: 100vh; width: auto; height: auto;
  object-fit: contain; user-select: none; -webkit-user-select: none; -webkit-user-drag: none;
  pointer-events: none; touch-action: none;
  transform-origin: 50% 50%; will-change: transform;
}
.preview-ghost {
  position: fixed; z-index: 6; overflow: hidden; pointer-events: none;
  background: #1B202A;
  box-shadow: 0 14px 44px rgba(0, 0, 0, .26);
  will-change: left, top, width, height;
}
.preview-ghost img {
  display: block; width: 100%; height: 100%; object-fit: cover;
  user-select: none; -webkit-user-select: none; -webkit-user-drag: none;
  pointer-events: none;
}
@media (prefers-reduced-motion: reduce) {
  .gallery-detail .image-skeleton { animation: none !important; }
  .gallery-detail .single-image,
  .gallery-detail .image-cell img { transition-duration: .01s !important; }
  .preview-mask.is-entering,
  .preview-mask.is-closing,
  .preview-mask.is-entering .preview-top,
  .preview-mask.is-closing .preview-stage { animation: none; }
}

/* ===== 图集详情统一骨架屏 ===== */
.detail-body {
  position: relative;
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: #171B24;
}
.gd-skeleton { background: #171B24; }
.gd-sk-inner { padding: 12px 16px 24px; }
.gd-sk-meta { display: flex; align-items: center; }
.gd-sk-label { margin-top: 14px; }
.gd-sk-desc { margin-top: 8px; }
.gd-sk-grid { margin-top: 12px; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 3px; }
.gd-sk-grid .sv-sk-box { aspect-ratio: 1; border-radius: 4px; }
.gd-sk-divider { height: 1px; margin-top: 14px; background: #252C39; }
.gd-sk-actions { display: flex; justify-content: flex-end; align-items: center; gap: 20px; margin-top: 12px; height: 22px; }
.gd-sk-rec-title { display: block; width: 64px; height: 15px; border-radius: 5px; background: #202530; margin-top: 18px; }
.gd-sk-rec-grid { margin-top: 10px; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px 8px; }
.gd-sk-rec-card { display: flex; flex-direction: column; padding: 4px 4px 8px; box-sizing: border-box; }
.gd-sk-rec-cover { width: 100%; aspect-ratio: 16 / 9; border-radius: 8px; }
.gd-sk-rec-line { width: 74%; height: 11px; margin-top: 8px; border-radius: 5px; }
</style>
