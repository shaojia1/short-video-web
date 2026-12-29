<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'

const props = defineProps({
  open: { type: Boolean, default: false },
  images: { type: Array, default: () => [] },
  index: { type: Number, default: 0 }
})
const emit = defineEmits(['update:open', 'update:index'])

const PREVIEW_EASE_MS = 240
const PREVIEW_ZOOM_EASE_MS = 200
const PREVIEW_MAX_SCALE = 4
const PREVIEW_DOUBLE_SCALE = 2.5

const currentIndex = computed({
  get: () => Math.min(Math.max(0, Number(props.index) || 0), Math.max(0, props.images.length - 1)),
  set: (v) => emit('update:index', v)
})

const previewStageEl = ref(null)
const previewImgEl = ref(null)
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
function closePreview() {
  resetPreviewDrag()
  emit('update:open', false)
}
function previewCanStep(dir) {
  const total = props.images?.length || 0
  const next = currentIndex.value + dir
  return next >= 0 && next < total
}
function previewSlideStyle(which) {
  const base = which === 'prev' ? -1 : which === 'next' ? 1 : 0
  return {
    transform: `translate3d(calc(${base * 100}% + ${previewDrag.dx}px), 0, 0)`,
    transition: previewDrag.animating && !previewDrag.active
      ? `transform ${PREVIEW_EASE_MS}ms cubic-bezier(.22,.61,.36,1)`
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
  }, PREVIEW_EASE_MS)
}
function previewStep(dir) {
  if (previewDrag.animating || !previewCanStep(dir)) return
  resetPreviewZoom(false)
  const width = previewDrag.width > 2 ? previewDrag.width : (window.innerWidth || 1)
  previewDrag.active = false
  previewDrag.animating = true
  previewDrag.dx = dir > 0 ? -width : width
  clearPreviewTimer()
  previewDrag.timer = setTimeout(() => {
    currentIndex.value += dir
    previewDrag.animating = false
    previewDrag.dx = 0
    previewDrag.timer = null
  }, PREVIEW_EASE_MS)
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
    const total = props.images?.length || 0
    let dx = e.clientX - previewDrag.startX
    const dy = e.clientY - previewDrag.startY
    if (Math.max(Math.abs(dx), Math.abs(dy)) > 6) previewGesture.moved = true
    if (!previewDrag.axis) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 5) return
      previewDrag.axis = Math.abs(dx) >= Math.abs(dy) ? 'h' : 'v'
    }
    if (previewDrag.axis !== 'h') return
    if (e.cancelable) e.preventDefault()
    const atStart = currentIndex.value <= 0 && dx > 0
    const atEnd = currentIndex.value >= total - 1 && dx < 0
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
function onKey(e) {
  if (!props.open) return
  if (e.key === 'Escape') closePreview()
  else if (e.key === 'ArrowLeft') previewStep(-1)
  else if (e.key === 'ArrowRight') previewStep(1)
}

watch(() => props.open, (open) => {
  if (open) resetPreviewDrag()
  else resetPreviewDrag()
})
watch(() => props.index, () => {
  if (props.open) resetPreviewZoom(false)
})

onMounted(() => document.addEventListener('keydown', onKey))
onBeforeUnmount(() => {
  document.removeEventListener('keydown', onKey)
  clearPreviewTimer()
  clearPreviewZoomTimer()
})
</script>

<template>
  <Teleport to="body">
    <Transition name="igv-fade">
      <div v-if="open" class="igv-mask" @click.self="closePreview">
        <div class="igv-top">
          <button class="igv-back" type="button" aria-label="关闭预览" @click="closePreview">
            <svg viewBox="0 0 512 512" width="24" height="24" aria-hidden="true">
              <path d="M328 112L184 256l144 144" fill="none" stroke="#fff" stroke-width="40" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
          </button>
          <span class="igv-counter">{{ currentIndex + 1 }} / {{ images.length }}</span>
          <span style="width:44px"></span>
        </div>
        <div
          ref="previewStageEl"
          class="igv-stage"
          @pointerdown="onPreviewPointerDown"
          @pointermove="onPreviewPointerMove"
          @pointerup="onPreviewPointerUp"
          @pointercancel="onPreviewPointerCancel"
          @click.stop
        >
          <div v-if="currentIndex > 0" class="igv-slide prev" :style="previewSlideStyle('prev')">
            <img class="igv-img" :src="images[currentIndex - 1] || ''" alt="" draggable="false" />
          </div>
          <div class="igv-slide current" :style="previewSlideStyle('current')">
            <img
              ref="previewImgEl"
              class="igv-img"
              :style="previewImageStyle"
              :src="images[currentIndex] || ''"
              alt=""
              draggable="false"
            />
          </div>
          <div v-if="currentIndex < images.length - 1" class="igv-slide next" :style="previewSlideStyle('next')">
            <img class="igv-img" :src="images[currentIndex + 1] || ''" alt="" draggable="false" />
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style>
.igv-mask {
  position: fixed; inset: 0; z-index: 1000; background: rgba(0, 0, 0, .96);
  overflow: hidden;
}
.igv-top {
  position: absolute; left: 0; right: 0; top: 0; z-index: 4;
  display: flex; align-items: center; justify-content: space-between;
  height: 56px; padding: 0 8px; color: #fff;
  pointer-events: none;
}
.igv-back { width: 44px; height: 44px; border: 0; background: transparent; display: flex; align-items: center; justify-content: center; cursor: pointer; pointer-events: auto; }
.igv-counter { font-size: 14px; color: #fff; }
.igv-stage {
  position: absolute; inset: 0; overflow: hidden;
  pointer-events: auto; touch-action: none;
}
.igv-slide {
  position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
  will-change: transform; pointer-events: none;
  transform: translate3d(0, 0, 0);
}
.igv-img {
  max-width: 100vw; max-height: 100vh; width: auto; height: auto;
  object-fit: contain; user-select: none; -webkit-user-select: none; -webkit-user-drag: none;
  pointer-events: none; touch-action: none;
  transform-origin: 50% 50%; will-change: transform;
}
.igv-fade-enter-active, .igv-fade-leave-active { transition: opacity .18s; }
.igv-fade-enter-from, .igv-fade-leave-to { opacity: 0; }
</style>