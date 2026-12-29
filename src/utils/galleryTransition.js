import { reactive } from 'vue'

export const GALLERY_EXPAND_MS = 380
export const GALLERY_FADE_MS = 200
export const GALLERY_DETAIL_WAIT_MS = 650

function isReducedMotion() {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
}

export const galleryMorph = reactive({
  active: false,
  token: 0,
  src: '',
  from: null,
  to: null,
  detailReady: false,
  pendingId: null
})

/** 记录图集卡片位置并启动「原位展开」：卡片封面在 app-frame 内放大铺满，详情内容就绪后淡出露出详情页。 */
export function startGalleryExpand({ id, src, rect } = {}) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false
  if (isReducedMotion()) {
    clearGalleryMorph()
    return false
  }
  const frame = document.querySelector('.app-frame')?.getBoundingClientRect()
  if (!frame || !rect || rect.width < 2 || rect.height < 2) return false
  const left = Math.max(frame.left, rect.left)
  const top = Math.max(frame.top, rect.top)
  const right = Math.min(frame.right, rect.left + rect.width)
  const bottom = Math.min(frame.bottom, rect.top + rect.height)
  const w = Math.max(0, right - left)
  const h = Math.max(0, bottom - top)
  if (w < 2 || h < 2) return false
  galleryMorph.active = true
  galleryMorph.token += 1
  galleryMorph.src = src || ''
  galleryMorph.from = {
    x: left - frame.left,
    y: top - frame.top,
    w,
    h,
    radius: Math.min(14, w * 0.08)
  }
  galleryMorph.to = { x: 0, y: 0, w: frame.width, h: frame.height, radius: 0 }
  galleryMorph.detailReady = false
  galleryMorph.pendingId = id != null ? String(id) : null
  return true
}

/** 详情页数据/错误状态落定后调用，通知过渡层可以开始淡出。 */
export function markGalleryDetailReady(id) {
  if (!galleryMorph.active) return
  if (galleryMorph.pendingId && id != null && String(id) !== galleryMorph.pendingId) return
  galleryMorph.detailReady = true
}

export function clearGalleryMorph() {
  galleryMorph.active = false
  galleryMorph.src = ''
  galleryMorph.from = null
  galleryMorph.to = null
  galleryMorph.detailReady = false
  galleryMorph.pendingId = null
}

export function prefersGalleryReducedMotion() {
  return isReducedMotion()
}