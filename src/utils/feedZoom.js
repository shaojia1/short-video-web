import { reactive } from 'vue'

// 首页竖屏 feed 双指放大（基础版）：双指缩放 + 单指平移 + 松手回弹。
// 口径对齐 App FeedFragment.zoomDetector / applyTwoFingerScale / springBackToBase：
// 最大 4x，轴心为双指中点，平移夹紧保证放大后的画面始终盖住宿主盒子，松手 280ms 轻回弹回 1x。
export const feedZoom = reactive({
  active: false,       // 双指会话中（含松手回弹动画）：锁翻页/横滑/侧栏，并隐藏右侧互动栏与简介
  chromeHidden: false, // 已经实际放大（scale > 1）：再隐藏顶栏与底部 Tab（只隐藏，不改变占位）
  scale: 1
})

export const FEED_ZOOM_MAX = 4
export const FEED_ZOOM_MIN_PINCH_SPAN = 24
const MIN_PINCH_STEP = 0.85
const MAX_PINCH_STEP = 1.18
const SETTLE_MS = 280
const SETTLE_TENSION = 1.35
const CLICK_GUARD_MS = 320

// 与 Android OvershootInterpolator(1.35) 一致的曲线：末段略微越过 1 再回落
export function overshootEase(t, tension = SETTLE_TENSION) {
  const u = Math.min(1, Math.max(0, t)) - 1
  return u * u * ((tension + 1) * u + tension) + 1
}

function prefersReducedMotion() {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function midpoint(list) {
  if (list.length < 2) return { x: list[0]?.x || 0, y: list[0]?.y || 0 }
  return { x: (list[0].x + list[1].x) / 2, y: (list[0].y + list[1].y) / 2 }
}

function spanOf(list) {
  if (list.length < 2) return 0
  return Math.hypot(list[0].x - list[1].x, list[0].y - list[1].y)
}

export function createFeedZoomController(getSlide) {
  const pointers = new Map()
  const st = {
    active: false,
    scale: 1,
    tx: 0,
    ty: 0,
    pivotX: 0,
    pivotY: 0,
    pivotReady: false,
    lastFocusX: 0,
    lastFocusY: 0,
    lastSpan: 0,
    settling: false,
    raf: 0,
    target: null,
    suppressClickUntil: 0
  }

  function hostOf(slide) {
    if (!slide || typeof slide.getZoomHost !== 'function') return null
    try { return slide.getZoomHost() } catch (_) { return null }
  }

  function pointList() {
    return [...pointers.values()].slice(0, 2)
  }

  // 把屏幕坐标换算成当前变换下「画面元素本地坐标」，用于换轴心时接续，避免跳变
  function focusInElement(host, clientX, clientY) {
    const px = clientX - host.stageLeft - host.originX
    const py = clientY - host.stageTop - host.originY
    if (!st.pivotReady || st.scale <= 1.0001) return { x: px, y: py }
    const inv = 1 / st.scale
    return {
      x: st.pivotX + (px - st.pivotX - st.tx) * inv,
      y: st.pivotY + (py - st.pivotY - st.ty) * inv
    }
  }

  function anchorAt(host, clientX, clientY) {
    const f = focusInElement(host, clientX, clientY)
    if (st.pivotReady) {
      st.tx += (st.pivotX - f.x) * (1 - st.scale)
      st.ty += (st.pivotY - f.y) * (1 - st.scale)
    }
    st.pivotX = f.x
    st.pivotY = f.y
    st.pivotReady = true
  }

  // 一维夹紧：放大到足以盖住舞台时保证画面盖满舞台；还没盖满（如平板上的 contain 两侧黑边）时限制在舞台范围内
  function clampAxis(T, O, size, stageSize, origin, s) {
    const shift = origin + O * (1 - s)
    const minCover = stageSize - size * s - shift
    const maxCover = -shift
    if (minCover <= maxCover) return Math.min(maxCover, Math.max(minCover, T))
    const minInside = -shift
    const maxInside = stageSize - size * s - shift
    return Math.min(Math.max(minInside, maxInside), Math.max(Math.min(minInside, maxInside), T))
  }

  function applyCurrent(hostOverride) {
    const slide = st.target || getSlide()
    const host = hostOverride || hostOf(slide)
    if (!slide || !host || !host.w || !host.h) return
    const s = st.scale
    const w = host.w
    const h = host.h
    const W = host.stageW || w
    const H = host.stageH || h
    st.tx = clampAxis(st.tx, st.pivotX, w, W, host.originX, s)
    st.ty = clampAxis(st.ty, st.pivotY, h, H, host.originY, s)
    if (s <= 1.0005 && Math.abs(st.tx) < 0.05 && Math.abs(st.ty) < 0.05) {
      slide.clearZoomTransform?.()
    } else {
      slide.applyZoomTransform?.({
        scale: s,
        tx: st.tx,
        ty: st.ty,
        pivotX: st.pivotX,
        pivotY: st.pivotY
      })
    }
    feedZoom.scale = Math.round(s * 1000) / 1000
    if (s > 1.001 && !feedZoom.chromeHidden) feedZoom.chromeHidden = true
  }

  function cancelSettle() {
    if (st.raf) cancelAnimationFrame(st.raf)
    st.raf = 0
    st.settling = false
  }

  function resetState() {
    cancelSettle()
    pointers.clear()
    st.active = false
    st.target = null
    st.scale = 1
    st.tx = 0
    st.ty = 0
    st.pivotX = 0
    st.pivotY = 0
    st.pivotReady = false
    st.lastFocusX = 0
    st.lastFocusY = 0
    st.lastSpan = 0
    feedZoom.active = false
    feedZoom.chromeHidden = false
    feedZoom.scale = 1
  }

  function finish() {
    const slide = st.target
    cancelSettle()
    if (slide && typeof slide.clearZoomTransform === 'function') {
      try { slide.clearZoomTransform() } catch (_) {}
    }
    resetState()
    st.suppressClickUntil = performance.now() + CLICK_GUARD_MS
  }

  function settle() {
    const slide = st.target
    const host = hostOf(slide)
    const fromS = st.scale
    const fromTx = st.tx
    const fromTy = st.ty
    const px = st.pivotX
    const py = st.pivotY
    if (!slide || !host || fromS <= 1.001 || prefersReducedMotion()) {
      finish()
      return
    }
    cancelSettle()
    st.settling = true
    const start = performance.now()
    const tick = (now) => {
      if (!st.settling || st.target !== slide) return
      const t = Math.min(1, (now - start) / SETTLE_MS)
      const p = overshootEase(t)
      // 网页端是画面元素自身缩放，低于 1x 会露黑边，因此把回弹的过冲限制在 1.5% 以内
      const s = Math.max(0.985, fromS + (1 - fromS) * p)
      const back = Math.min(1, Math.max(0, 1 - p))
      try {
        slide.applyZoomTransform?.({
          scale: Math.max(0.05, s),
          tx: fromTx * back,
          ty: fromTy * back,
          pivotX: px,
          pivotY: py
        })
      } catch (_) {}
      feedZoom.scale = Math.round(s * 1000) / 1000
      if (t < 1) {
        st.raf = requestAnimationFrame(tick)
      } else {
        finish()
      }
    }
    st.raf = requestAnimationFrame(tick)
  }

  function start(entries, slide) {
    if (st.active) return true
    const host = hostOf(slide)
    if (!host) return false
    cancelSettle()
    resetState()
    pointers.clear()
    for (const p of entries) pointers.set(p.id, { x: p.x, y: p.y })
    st.active = true
    st.target = slide
    st.suppressClickUntil = performance.now() + CLICK_GUARD_MS
    feedZoom.active = true
    feedZoom.chromeHidden = false
    feedZoom.scale = 1
    const list = pointList()
    const mid = midpoint(list)
    anchorAt(host, mid.x, mid.y)
    st.lastFocusX = mid.x
    st.lastFocusY = mid.y
    st.lastSpan = spanOf(list)
    applyCurrent(host)
    return true
  }

  function down(id, x, y) {
    if (!st.active || st.settling) return
    if (pointers.has(id)) {
      pointers.set(id, { x, y })
      return
    }
    const prev = pointers.size
    pointers.set(id, { x, y })
    if (prev === 1) {
      const host = hostOf(st.target)
      if (!host) return
      const list = pointList()
      const mid = midpoint(list)
      anchorAt(host, mid.x, mid.y)
      st.lastFocusX = mid.x
      st.lastFocusY = mid.y
      st.lastSpan = spanOf(list)
      applyCurrent(host)
    }
  }

  function move(id, x, y) {
    if (!st.active || st.settling) return false
    if (!pointers.has(id)) return false
    pointers.set(id, { x, y })
    const slide = st.target || getSlide()
    const host = hostOf(slide)
    if (!host) return false
    const list = pointList()
    if (list.length >= 2) {
      const mid = midpoint(list)
      const sp = spanOf(list)
      st.tx += mid.x - st.lastFocusX
      st.ty += mid.y - st.lastFocusY
      if (st.lastSpan > 0 && sp > 0 && sp >= FEED_ZOOM_MIN_PINCH_SPAN && st.lastSpan >= FEED_ZOOM_MIN_PINCH_SPAN) {
        let factor = sp / st.lastSpan
        factor = Math.min(MAX_PINCH_STEP, Math.max(MIN_PINCH_STEP, factor))
        st.scale = Math.min(FEED_ZOOM_MAX, Math.max(1, st.scale * factor))
      }
      st.lastFocusX = mid.x
      st.lastFocusY = mid.y
      st.lastSpan = sp
      applyCurrent(host)
      return true
    }
    if (list.length === 1) {
      const p = list[0]
      st.tx += p.x - st.lastFocusX
      st.ty += p.y - st.lastFocusY
      st.lastFocusX = p.x
      st.lastFocusY = p.y
      st.lastSpan = 0
      applyCurrent(host)
      return true
    }
    return false
  }

  function up(id) {
    if (!st.active) return false
    if (st.settling) return true
    if (!pointers.has(id)) return true
    pointers.delete(id)
    const list = pointList()
    if (list.length >= 2) {
      const mid = midpoint(list)
      st.lastFocusX = mid.x
      st.lastFocusY = mid.y
      st.lastSpan = spanOf(list)
      return true
    }
    if (list.length === 1) {
      st.lastFocusX = list[0].x
      st.lastFocusY = list[0].y
      st.lastSpan = 0
      return true
    }
    if (st.scale > 1.001) settle()
    else finish()
    return true
  }

  function abort() {
    if (!st.active) {
      pointers.clear()
      return
    }
    finish()
  }

  return {
    start,
    down,
    move,
    up,
    abort,
    isActive: () => st.active,
    isSettling: () => st.settling,
    shouldSuppressClick: () => st.active || performance.now() < st.suppressClickUntil
  }
}