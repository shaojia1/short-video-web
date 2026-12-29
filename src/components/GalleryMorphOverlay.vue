<script setup>
import { nextTick, onBeforeUnmount, ref, watch } from 'vue'
import {
  galleryMorph,
  clearGalleryMorph,
  GALLERY_EXPAND_MS,
  GALLERY_FADE_MS,
  GALLERY_DETAIL_WAIT_MS
} from '@/utils/galleryTransition'

const heroEl = ref(null)
const scrimEl = ref(null)
let runId = 0
let activeAnims = []

function stopAnims() {
  for (const anim of activeAnims) {
    try { anim.cancel() } catch (_) {}
  }
  activeAnims = []
}

async function runMorph() {
  const id = ++runId
  stopAnims()
  if (!galleryMorph.active) return
  await nextTick()
  if (id !== runId || !galleryMorph.active) return
  const hero = heroEl.value
  const scrim = scrimEl.value
  const from = galleryMorph.from
  const to = galleryMorph.to
  if (!hero || !from || !to) {
    clearGalleryMorph()
    return
  }

  hero.style.left = `${from.x}px`
  hero.style.top = `${from.y}px`
  hero.style.width = `${from.w}px`
  hero.style.height = `${from.h}px`
  hero.style.borderRadius = `${from.radius || 0}px`
  hero.style.opacity = '1'
  if (scrim) scrim.style.opacity = '0'

  const expand = hero.animate(
    [
      { left: `${from.x}px`, top: `${from.y}px`, width: `${from.w}px`, height: `${from.h}px`, borderRadius: `${from.radius || 0}px` },
      { left: `${to.x}px`, top: `${to.y}px`, width: `${to.w}px`, height: `${to.h}px`, borderRadius: `${to.radius || 0}px` }
    ],
    { duration: GALLERY_EXPAND_MS, easing: 'cubic-bezier(0.2, 0.72, 0.2, 1)', fill: 'forwards' }
  )
  activeAnims.push(expand)
  if (scrim) {
    const scrimIn = scrim.animate(
      [{ opacity: 0 }, { opacity: 1 }],
      { duration: Math.round(GALLERY_EXPAND_MS * 0.72), easing: 'ease-out', fill: 'forwards' }
    )
    activeAnims.push(scrimIn)
  }
  try { await expand.finished } catch (_) { return }
  if (id !== runId || !galleryMorph.active) return

  // 等详情接口落定（最多等 GALLERY_DETAIL_WAIT_MS），再淡出过渡层露出真实详情页
  const waitStart = performance.now()
  while (
    id === runId &&
    galleryMorph.active &&
    !galleryMorph.detailReady &&
    performance.now() - waitStart < GALLERY_DETAIL_WAIT_MS
  ) {
    await new Promise((resolve) => setTimeout(resolve, 30))
  }
  if (id !== runId || !galleryMorph.active) return

  const fade = hero.animate(
    [{ opacity: 1 }, { opacity: 0 }],
    { duration: GALLERY_FADE_MS, easing: 'ease-out', fill: 'forwards' }
  )
  activeAnims.push(fade)
  const waits = [fade.finished.catch(() => {})]
  if (scrim) {
    const scrimOut = scrim.animate(
      [{ opacity: 1 }, { opacity: 0 }],
      { duration: GALLERY_FADE_MS, easing: 'ease-out', fill: 'forwards' }
    )
    activeAnims.push(scrimOut)
    waits.push(scrimOut.finished.catch(() => {}))
  }
  await Promise.all(waits)
  if (id !== runId) return
  stopAnims()
  clearGalleryMorph()
}

watch(
  () => galleryMorph.token,
  () => { runMorph() },
  { flush: 'post' }
)

onBeforeUnmount(() => {
  runId += 1
  stopAnims()
})
</script>

<template>
  <div v-if="galleryMorph.active" class="gm-overlay" aria-hidden="true">
    <div ref="scrimEl" class="gm-scrim"></div>
    <div ref="heroEl" class="gm-hero">
      <img class="gm-img" :src="galleryMorph.src" alt="" draggable="false">
    </div>
  </div>
</template>

<style scoped>
.gm-overlay {
  position: absolute;
  inset: 0;
  z-index: 900;
  overflow: hidden;
  pointer-events: auto;
  touch-action: none;
}
.gm-scrim {
  position: absolute;
  inset: 0;
  background: #171B24;
  opacity: 0;
}
.gm-hero {
  position: absolute;
  left: 0;
  top: 0;
  overflow: hidden;
  background: #1B202A;
  box-shadow: 0 14px 44px rgba(0, 0, 0, 0.32);
  will-change: left, top, width, height;
  pointer-events: none;
}
.gm-img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  pointer-events: none;
  user-select: none;
  -webkit-user-select: none;
  -webkit-user-drag: none;
}
@media (prefers-reduced-motion: reduce) {
  .gm-overlay { display: none; }
}
</style>