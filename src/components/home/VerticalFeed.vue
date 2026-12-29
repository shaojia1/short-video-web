<script setup>
import { computed, onMounted, onBeforeUnmount, reactive, ref, watch } from 'vue'
import VideoSlide from './VideoSlide.vue'
import { collectPlayCandidates } from '@/utils/mediaFallback'
import { createFeedZoomController } from '@/utils/feedZoom'

const props = defineProps({
  items: { type: Array, default: () => [] },
  index: { type: Number, default: 0 },
  previewSeconds: { type: Number, default: 0 },
  forcePreviewSeconds: { type: Number, default: 0 },
  active: { type: Boolean, default: true },
  commentsOpen: { type: Boolean, default: false },
  commentDragY: { type: Number, default: 0 },
  commentDragging: { type: Boolean, default: false },
  commentClosing: { type: Boolean, default: false },
  commentExpanded: { type: Boolean, default: false },
  // 短视频板块：竖屏画面铺满舞台、底部对齐，多余高度只裁顶部
  bottomFill: { type: Boolean, default: false },
  // 当前板块活跃时，是否允许在「下一条」就绪后继续预加载「再下一条」
  allowNext2: { type: Boolean, default: true },
  // 板块未激活时（如首页推荐页预热短视频），只静默缓冲当前定位这一条
  warmActive: { type: Boolean, default: false },
  // 仅首页竖屏 feed 开启双指放大（关注/短视频/推荐）；他人主页等复用不受影响
  pinchZoom: { type: Boolean, default: false }
})
const emit = defineEmits(['update:index', 'change', 'needMore', 'refresh', 'notify', 'openComments', 'openUser', 'likeChanged', 'favoriteChanged', 'followChanged', 'shareChanged', 'dislike', 'unlock', 'unlocked', 'needRefreshUrls', 'nextPreloadReady', 'warmPreloadReady'])

const container = ref(null)
const height = ref(0)
const pullHint = ref(false)
let resizeObserver = null
let lastWheel = 0
let suppressClick = false
const gesturePointers = new Map()
const slideRefs = new Map()
let suppressClickTimer = null

function setSlideRef(id, el) {
  const key = String(id)
  if (el) slideRefs.set(key, el)
  else slideRefs.delete(key)
}
function currentSlide() {
  const cur = props.items[props.index]
  return cur ? (slideRefs.get(String(cur.id)) || null) : null
}
const zoom = createFeedZoomController(currentSlide)

const drag = reactive({
  active: false,
  startY: 0,
  startTime: 0,
  rawDy: 0,
  offset: 0,
  moved: false,
  animating: false
})

const windowRows = computed(() => {
  const total = props.items.length
  if (!total) return []
  // 上一条 + 当前 + 下一条 + 再下一条，供 B/C 静默预加载
  const span = Math.min(4, total)
  let start = props.index - 1
  if (start < 0) start = 0
  if (start + span > total) start = total - span
  const rows = []
  for (let i = start; i < start + span; i++) {
    if (props.items[i]) rows.push({ item: props.items[i], index: i })
  }
  return rows
})

function playSig(item) {
  if (!item) return ''
  return `${item.id}||${collectPlayCandidates(item).join('\n')}`
}

const preloadState = reactive({})
const currentPlaying = ref(false)

const nextItem = computed(() => props.items[props.index + 1] || null)
const nextSig = computed(() => playSig(nextItem.value))
const nextState = computed(() => nextSig.value ? preloadState[nextSig.value] : '')
const nextSettled = computed(() => nextState.value === 'ready' || nextState.value === 'error')

const warmItem = computed(() => props.items[props.index] || null)
const warmSig = computed(() => playSig(warmItem.value))
const warmState = computed(() => warmSig.value ? preloadState[warmSig.value] : '')

function preloadForRow(row) {
  if (!props.active) {
    return !!(props.warmActive && row.index === props.index)
  }
  const sig = playSig(row.item)
  const st = sig ? preloadState[sig] : ''
  const already = st === 'ready' || st === 'loading'
  if (row.index === props.index + 1) {
    // 切换后新“下一条”（原 C）已经在缓冲的不要清掉重下；首次预加载仍等当前 A 真正起播
    return currentPlaying.value || already
  }
  if (row.index === props.index + 2) {
    // C 必须等 B 就绪后才开始，且 A 起播后才启动
    return !!(props.allowNext2 && nextSettled.value && (currentPlaying.value || already))
  }
  return false
}

function onPreloadStart(payload) {
  if (payload?.sig) preloadState[payload.sig] = 'loading'
}
function onPreloadReady(payload) {
  if (payload?.sig) preloadState[payload.sig] = 'ready'
}
function onPreloadError(payload) {
  if (payload?.sig) preloadState[payload.sig] = 'error'
}
function onPlayStarted(payload) {
  if (!props.active) return
  const cur = props.items[props.index]
  if (cur && String(cur.id) === String(payload?.id)) currentPlaying.value = true
}

watch(() => props.index, () => {
  currentPlaying.value = false
}, { flush: 'post' })

watch(() => props.active, (active) => {
  currentPlaying.value = false
  if (!active) {
    for (const k of Object.keys(preloadState)) delete preloadState[k]
  }
}, { flush: 'post' })

// 下一条从 loading 变成 canplay/error 时通知首页，用于推荐页协调短视频首条预热与再下一条的启动顺序
watch([nextState, nextSig], ([state, sig]) => {
  if (!props.active || !sig) return
  if (state === 'ready' || state === 'error') {
    emit('nextPreloadReady', { id: nextItem.value?.id, state, sig })
  }
}, { flush: 'post' })

// 未激活的短视频板块：首条/当前条预热完成后通知首页
watch([warmState, warmSig, () => props.warmActive, () => props.active], ([state, sig, warm, active]) => {
  if (active || !warm || !sig) return
  if (state === 'ready' || state === 'error') {
    emit('warmPreloadReady', { id: warmItem.value?.id, state, sig })
  }
}, { flush: 'post' })

const trackStyle = computed(() => ({
  transform: `translate3d(0, ${-(props.index * height.value) + drag.offset}px, 0)`,
  transition: drag.animating ? 'transform 300ms cubic-bezier(.22,.61,.36,1)' : 'none'
}))

// 切条时只给右侧操作栏、左下作者/标题做渐隐，视频画面保持不动
// 离屏进度 f=0 → 原样；f=1 → opacity 0.4（前段淡得更快）
const SWIPE_ALPHA_DROP = 0.6
const SWIPE_ALPHA_CURVE = 0.65
function slideFxStyle(index) {
  const h = height.value || 1
  const dist = Math.abs((index - props.index) * h + drag.offset)
  const f = Math.min(1, Math.max(0, dist / h))
  const alpha = 1 - SWIPE_ALPHA_DROP * Math.pow(f, SWIPE_ALPHA_CURVE)
  return {
    '--swipe-alpha': `${alpha}`,
    '--swipe-fx-transition': drag.animating
      ? 'opacity 300ms cubic-bezier(.22,.61,.36,1)'
      : 'none'
  }
}

function measure() {
  height.value = container.value ? container.value.clientHeight : 0
}

function blockNativeGesture(e) {
  e.preventDefault()
}
onMounted(() => {
  measure()
  resizeObserver = new ResizeObserver(measure)
  if (container.value) resizeObserver.observe(container.value)
  window.addEventListener('resize', measure)
  if (props.pinchZoom && container.value) {
    // iOS Safari 的系统级双指缩放，不让它抢走画面里的捏合手势
    container.value.addEventListener('gesturestart', blockNativeGesture, { passive: false })
    container.value.addEventListener('gesturechange', blockNativeGesture, { passive: false })
    container.value.addEventListener('gestureend', blockNativeGesture, { passive: false })
  }
})
function clearSuppressClickSoon(ms = 320) {
  suppressClick = true
  clearTimeout(suppressClickTimer)
  suppressClickTimer = setTimeout(() => { suppressClick = false }, ms)
}
function cancelDrag() {
  const wasActive = drag.active
  const wasMoved = drag.moved
  if (zoom.isActive()) zoom.abort()
  gesturePointers.clear()
  drag.active = false
  drag.moved = false
  drag.animating = false
  drag.rawDy = 0
  drag.offset = 0
  pullHint.value = false
  suppressClick = false
  if (wasActive && wasMoved) {
    try { window.dispatchEvent(new CustomEvent('sv:feed-drag-end')) } catch (_) {}
  }
}
function abortZoomForContextChange() {
  if (!zoom.isActive()) {
    gesturePointers.clear()
    return
  }
  zoom.abort()
  gesturePointers.clear()
  clearSuppressClickSoon(320)
}
// 首页横向切板块 / 左滑侧栏 / 左滑作者页会在 .feed-wrap 的 capture 阶段 stopPropagation，
// 导致 .v-feed 收不到 pointerup；这里在 window capture 兜底清理残留指针与竖向拖拽状态。
function onWindowPointerEnd(e) {
  const pid = e?.pointerId
  if (pid === undefined || pid === null || !gesturePointers.has(pid)) return
  window.setTimeout(() => {
    if (!gesturePointers.has(pid)) return
    gesturePointers.delete(pid)
    if (zoom.isActive()) {
      zoom.up(pid)
      return
    }
    if (drag.active) {
      drag.active = false
      drag.moved = false
      drag.rawDy = 0
      drag.offset = 0
      drag.animating = false
      pullHint.value = false
    }
  }, 0)
}
onMounted(() => {
  window.addEventListener('sv:recover-interactions', cancelDrag)
  window.addEventListener('sv:route-change', abortZoomForContextChange)
  window.addEventListener('pointerup', onWindowPointerEnd, true)
  window.addEventListener('pointercancel', onWindowPointerEnd, true)
})
onBeforeUnmount(() => {
  clearTimeout(suppressClickTimer)
  zoom.abort()
  gesturePointers.clear()
  if (resizeObserver) resizeObserver.disconnect()
  window.removeEventListener('resize', measure)
  window.removeEventListener('sv:recover-interactions', cancelDrag)
  window.removeEventListener('sv:route-change', abortZoomForContextChange)
  window.removeEventListener('pointerup', onWindowPointerEnd, true)
  window.removeEventListener('pointercancel', onWindowPointerEnd, true)
  const el = container.value
  if (el) {
    el.removeEventListener('gesturestart', blockNativeGesture)
    el.removeEventListener('gesturechange', blockNativeGesture)
    el.removeEventListener('gestureend', blockNativeGesture)
  }
})

watch(() => props.index, () => {
  emit('notify', '')
  abortZoomForContextChange()
}, { flush: 'post' })
watch(() => [props.active, props.pinchZoom], ([active, pinchZoom]) => {
  if ((!active || !pinchZoom) && zoom.isActive()) abortZoomForContextChange()
})

function canAdvanceForward() {
  const ni = props.index + 1
  if (ni >= props.items.length) return false
  const item = props.items[ni]
  if (!item) return false
  // 矩阵/权限原因没有播放地址的条目，不拦截，让用户滑过去看到锁态
  if (!item.playUrl && !(Array.isArray(item.playUrls) && item.playUrls.length)) return true
  return nextSettled.value
}

function switchBy(dir) {
  const ni = props.index + dir
  if (ni < 0 || ni >= props.items.length) return false
  // 下一条未缓冲好就静默回弹，不弹任何提示；往回看放行
  if (dir > 0 && props.active && !canAdvanceForward()) return false
  drag.animating = true
  drag.offset = 0
  emit('update:index', ni)
  emit('change', ni)
  try { window.dispatchEvent(new CustomEvent('sv:feed-change')) } catch (_) {}
  if (ni >= props.items.length - 3) emit('needMore')
  return true
}

function stopDragForZoom() {
  const wasMoved = drag.moved
  drag.active = false
  drag.moved = false
  drag.rawDy = 0
  drag.offset = 0
  drag.animating = false
  pullHint.value = false
  // 点击抑制统一交给 zoom 会话守卫（会话中 + 结束后 320ms），这里不要留常驻 true
  suppressClick = false
  if (wasMoved) {
    try { window.dispatchEvent(new CustomEvent('sv:feed-drag-end')) } catch (_) {}
  }
}

function down(e) {
  if (e.pointerType === 'mouse' && e.button !== 0) return
  if (zoom.isSettling()) zoom.abort()
  gesturePointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
  try { container.value?.setPointerCapture(e.pointerId) } catch (_) {}
  if (zoom.isActive()) {
    zoom.down(e.pointerId, e.clientX, e.clientY)
    return
  }
  if (props.pinchZoom && props.active && gesturePointers.size >= 2) {
    // 第二根手指落下：取消竖滑，交给双指放大
    stopDragForZoom()
    const slide = currentSlide()
    const entries = [...gesturePointers.entries()].map(([id, p]) => ({ id, x: p.x, y: p.y }))
    const started = slide ? zoom.start(entries, slide) : false
    if (!started) {
      gesturePointers.clear()
      drag.active = false
      clearSuppressClickSoon(320)
    }
    return
  }
  drag.active = true
  drag.startY = e.clientY
  drag.startTime = performance.now()
  drag.rawDy = 0
  drag.offset = 0
  drag.moved = false
  drag.animating = false
}

function move(e) {
  if (gesturePointers.has(e.pointerId)) {
    gesturePointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
  }
  if (zoom.isActive()) {
    zoom.move(e.pointerId, e.clientX, e.clientY)
    if (e.cancelable) e.preventDefault()
    return
  }
  if (!drag.active) return
  const dy = e.clientY - drag.startY
  if (!drag.moved && Math.abs(dy) < 6) return
  if (!drag.moved) {
    drag.moved = true
    suppressClick = true
    // 竖滑开始：通知底栏暂停玻璃取样/渲染，避免和视频滑动抢帧
    try { window.dispatchEvent(new CustomEvent('sv:feed-drag-start')) } catch (_) {}
  }
  drag.rawDy = dy
  const first = props.index <= 0 && dy > 0
  const last = props.index >= props.items.length - 1 && dy < 0
  drag.offset = first || last ? dy * 0.32 : dy
  pullHint.value = first && dy > 40
}

function up(e) {
  if (e?.pointerId !== undefined) gesturePointers.delete(e.pointerId)
  if (zoom.isActive()) {
    if (e?.pointerId !== undefined) zoom.up(e.pointerId)
    return
  }
  if (!drag.active) return
  drag.active = false
  const H = height.value || 1
  const dy = drag.offset
  const raw = drag.rawDy
  const dt = performance.now() - drag.startTime
  const quick = Math.abs(dy) > 20 && dt < 160
  const dir = dy < 0 ? 1 : -1
  const moved = drag.moved

  if (raw > 0 && props.index === 0) {
    drag.animating = true
    drag.offset = 0
    pullHint.value = false
    if (raw > 85) emit('refresh')
  } else if (moved && (Math.abs(dy) > H / 3 || quick)) {
    if (!switchBy(dir)) {
      drag.animating = true
      drag.offset = 0
    }
  } else {
    drag.animating = true
    drag.offset = 0
  }

  if (moved) {
    setTimeout(() => { suppressClick = false }, 220)
  } else {
    suppressClick = false
  }
  // 竖向拖动结束（无论是否切页）：通知底栏恢复取样
  try { window.dispatchEvent(new CustomEvent('sv:feed-drag-end')) } catch (_) {}
}

function onPointerCancel(e) {
  if (e?.pointerId !== undefined) gesturePointers.delete(e.pointerId)
  if (zoom.isActive()) {
    zoom.abort()
    gesturePointers.clear()
    clearSuppressClickSoon(320)
    return
  }
  cancelDrag()
}

function clickCapture(e) {
  if (suppressClick || zoom.shouldSuppressClick()) {
    e.stopPropagation()
    e.preventDefault()
  }
}

function wheel(e) {
  if (drag.active || zoom.isActive() || !props.active) return
  if (Math.abs(e.deltaY) < 24) return
  const now = Date.now()
  if (now - lastWheel < 420) return
  lastWheel = now
  switchBy(e.deltaY > 0 ? 1 : -1)
}

function setCommentDrag(dy) {
  currentSlide()?.setCommentDrag?.(dy)
}
function endCommentDrag(isClose) {
  currentSlide()?.endCommentDrag?.(isClose)
}
defineExpose({ setCommentDrag, endCommentDrag })
</script>

<template>
  <div
    ref="container"
    class="v-feed"
    :class="{ dragging: drag.moved }"
    @pointerdown="down"
    @pointermove="move"
    @pointerup="up"
    @pointercancel="onPointerCancel"
    @click.capture="clickCapture"
    @wheel.prevent="wheel"
  >
    <div class="v-track" :style="trackStyle">
      <VideoSlide
        v-for="row in windowRows"
        :key="row.item.id"
        :ref="(el) => setSlideRef(row.item.id, el)"
        :item="row.item"
        :preview-seconds="previewSeconds"
        :force-preview-seconds="forcePreviewSeconds"
        :active="active && row.index === index"
        :page-active="active || (warmActive && row.index === index)"
        :preload="preloadForRow(row)"
        :comments-open="commentsOpen && row.index === index"
        :comment-drag-y="commentsOpen && row.index === index ? commentDragY : 0"
        :comment-dragging="commentsOpen && row.index === index && commentDragging"
        :comment-closing="row.index === index && commentClosing"
        :comment-expanded="commentsOpen && row.index === index && commentExpanded"
        :bottom-fill="bottomFill"
        :style="[{ top: row.index * height + 'px', height: height + 'px' }, slideFxStyle(row.index)]"
        @notify="emit('notify', $event)"
        @play-started="onPlayStarted"
        @preload-start="onPreloadStart"
        @preload-ready="onPreloadReady"
        @preload-error="onPreloadError"
        @open-comments="emit('openComments', $event)"
        @open-user="emit('openUser', $event)"
        @like-changed="emit('likeChanged', $event)"
        @favorite-changed="emit('favoriteChanged', $event)"
        @follow-changed="emit('followChanged', $event)"
        @share-changed="emit('shareChanged', $event)"
        @dislike="emit('dislike', $event)"
        @unlock="emit('unlock', $event)"
        @unlocked="emit('unlocked', $event)"
        @need-refresh-urls="emit('needRefreshUrls', $event)"
      />
    </div>
    <div v-if="pullHint" class="pull-hint">下拉刷新内容</div>
  </div>
</template>

<style scoped>
.v-feed {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: #000;
  touch-action: none;
  -webkit-user-select: none;
  user-select: none;
  -webkit-touch-callout: none;
  -webkit-tap-highlight-color: transparent;
  cursor: grab;
}
.v-feed.dragging { cursor: grabbing; }
.v-track {
  position: absolute;
  left: 0;
  top: 0;
  width: 100%;
  height: 100%;
  will-change: transform;
}
.pull-hint {
  position: absolute;
  left: 0; right: 0; top: 58px;
  text-align: center;
  color: #fff;
  font-size: 13px;
  opacity: 0.9;
  pointer-events: none;
  z-index: 5;
}
</style>