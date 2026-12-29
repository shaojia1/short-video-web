<script setup>
import { nextTick, reactive, ref, watch } from 'vue'
import { formatCount, formatDuration } from '@/utils/format'

const props = defineProps({
  items: { type: Array, default: () => [] },
  loading: { type: Boolean, default: false },
  loaded: { type: Boolean, default: false },
  error: { type: String, default: '' },
  hasMore: { type: Boolean, default: false },
  active: { type: Boolean, default: true }
})

const emit = defineEmits(['needMore', 'select', 'retry'])
const root = ref(null)
const coverState = reactive({})
const retryKey = reactive({})

function onCoverLoad(item) {
  coverState[item.id] = 'ok'
}

function onCoverError(item) {
  coverState[item.id] = 'fail'
}

function retryCover(item) {
  coverState[item.id] = 'loading'
  retryKey[item.id] = (retryKey[item.id] || 0) + 1
}

function isReady(item) {
  const s = coverState[item.id]
  return s === 'ok' || s === 'fail'
}

function isFailed(item) {
  return coverState[item.id] === 'fail'
}

function titleOf(item) {
  return (item.title || '').trim() || '无标题'
}

function onCardClick(item) {
  emit('select', item)
}

function maybeLoadMore() {
  if (!props.active || !props.loaded || props.loading || !props.hasMore) return
  const el = root.value
  if (!el) return
  const nearBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 760
  if (nearBottom) emit('needMore')
}

function onScroll() {
  maybeLoadMore()
}

watch(() => props.items.length, async () => {
  await nextTick()
  const el = root.value
  if (!el) return
  if (el.scrollHeight <= el.clientHeight + 760) maybeLoadMore()
})

watch(() => props.active, async (v) => {
  if (!v) return
  await nextTick()
  const el = root.value
  if (el && el.scrollHeight <= el.clientHeight + 760) maybeLoadMore()
})

defineExpose({
  scrollToTop() {
    if (root.value) root.value.scrollTop = 0
  }
})
</script>

<template>
  <div ref="root" class="lv-grid-page" @scroll.passive="onScroll">
    <div v-if="items.length" class="lv-grid">
      <div
        v-for="(item, idx) in items"
        :key="item.id"
        class="lv-card cascade-item"
        :style="{ '--cascade-i': Math.min(idx % 20, 11) }"
        :class="{
          'is-wide': item.isFeature === 1,
          'is-skeleton': !isReady(item),
          'is-ready': isReady(item)
        }"
        @click="onCardClick(item)"
      >
        <div class="lv-cover-wrap">
          <img
            :key="`${item.id}-${retryKey[item.id] || 0}`"
            class="lv-cover"
            :class="{ 'is-hidden': isFailed(item) }"
            :src="item.cover"
            alt=""
            loading="lazy"
            @load="onCoverLoad(item)"
            @error="onCoverError(item)"
          />
          <div v-if="isFailed(item)" class="lv-cover-fail" @click.stop="retryCover(item)">
            <svg viewBox="0 0 24 24" width="34" height="34" aria-hidden="true">
              <path fill="rgba(255,255,255,.4)" d="M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM5 17h14l-4.2-5.4-3.1 3.9-2.3-2.7z" />
              <path fill="rgba(255,255,255,.4)" d="M8.6 10.4a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z" />
            </svg>
          </div>
          <span v-if="isReady(item)" class="lv-duration">{{ formatDuration(item.duration) }}</span>
          <span v-if="isReady(item) && Number(item.playCount) > 0" class="lv-playcount">
            {{ formatCount(item.playCount) }} 次播放
          </span>
        </div>
        <div class="lv-title"><span class="lv-title-text">{{ titleOf(item) }}</span></div>
      </div>
    </div>

    <Transition name="sv-fade">
      <div v-if="!items.length && !loaded && loading" class="lv-skeleton sv-sk-panel" aria-hidden="true">
        <div class="lv-sk-grid">
          <div v-for="(wide, i) in [true, false, false, false, false, true]" :key="i" class="lv-sk-card" :class="{ wide }">
            <span class="sv-sk-box lv-sk-cover"></span>
            <span class="sv-sk-box lv-sk-title"></span>
            <span class="sv-sk-box lv-sk-title short"></span>
          </div>
        </div>
      </div>
    </Transition>

    <div v-if="error && !items.length" class="lv-state">
      <p>{{ error }}</p>
      <button class="lv-retry" type="button" @click="emit('retry')">重试</button>
    </div>

    <div v-else-if="loaded && !items.length" class="lv-state">
      <p>暂无资源</p>
    </div>

    <div v-if="items.length && loading" class="lv-more">
      <span class="two-dots" aria-label="加载更多">
        <i class="dot dot-blue"></i>
        <i class="dot dot-red"></i>
      </span>
    </div>
  </div>
</template>

<style scoped>
.lv-grid-page {
  position: relative;
  width: 100%;
  height: 100%;
  overflow-y: auto;
  overflow-x: hidden;
  background: #151724;
  padding: 57px 12px 21px;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: none;
}
.lv-grid-page::-webkit-scrollbar { display: none; }

.lv-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  column-gap: 8px;
  row-gap: 10px;
  align-items: start;
}
.lv-card {
  position: relative;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  border-radius: 8px;
  background: #202530;
  border: 1px solid #2C3444;
  overflow: hidden;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
  user-select: none;
}
.lv-card.is-wide { grid-column: span 2; }
.lv-card.is-skeleton {
  background: #262C38;
  border-color: transparent;
}
.lv-card.is-skeleton .lv-cover,
.lv-card.is-skeleton .lv-title {
  opacity: 0;
}

.lv-cover-wrap {
  position: relative;
  width: 100%;
  aspect-ratio: 16 / 9;
  background: #3A3F45;
  overflow: hidden;
  flex-shrink: 0;
}
.lv-card.is-skeleton .lv-cover-wrap { background: #262C38; }
.lv-cover {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  opacity: 1;
}
.lv-cover.is-hidden { visibility: hidden; }
.lv-cover-fail {
  position: absolute;
  inset: 0;
  background: #3A3F45;
  display: flex;
  align-items: center;
  justify-content: center;
}
.lv-duration,
.lv-playcount {
  position: absolute;
  bottom: 6px;
  z-index: 2;
  background: #1B202A;
  border-radius: 16px;
  color: #F5F5F7;
  padding: 1px 6px;
  line-height: 1.35;
  white-space: nowrap;
  pointer-events: none;
}
.lv-duration { right: 6px; font-size: 11px; }
.lv-playcount { left: 6px; font-size: 10px; }

.lv-title {
  padding: 8px 6px;
  background: #202530;
  max-height: 52px;
  overflow: hidden;
  flex-shrink: 0;
}
.lv-title-text {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  overflow: hidden;
  text-overflow: ellipsis;
  color: #F5F5F7;
  font-size: 13px;
  line-height: 18px;
  max-height: 36px;
  word-break: break-word;
}

.lv-state {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 18px;
  padding: 0 32px;
  text-align: center;
  pointer-events: none;
}
.lv-state p {
  margin: 0;
  color: #B8B8C0;
  font-size: 14px;
  line-height: 1.4;
}
.lv-retry {
  pointer-events: auto;
  min-width: 96px;
  height: 44px;
  padding: 0 28px;
  border-radius: 22px;
  border: 0;
  background: #FF2C55;
  color: #fff;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
}
.lv-more {
  height: 44px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.two-dots {
  position: relative;
  display: inline-block;
  width: 22px;
  height: 14px;
}
.two-dots .dot {
  position: absolute;
  top: 2px;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  animation: dotCross 0.8s ease-in-out infinite alternate;
}
.two-dots .dot-blue {
  left: 1px;
  background: #5F9EA0;
}
.two-dots .dot-red {
  right: 1px;
  background: #FC2F56;
  z-index: 1;
  animation-name: dotCrossRed;
}
@keyframes dotCross {
  from { transform: translateX(0) scale(1); }
  to { transform: translateX(10px) scale(1.2); }
}
@keyframes dotCrossRed {
  from { transform: translateX(0) scale(1); }
  to { transform: translateX(-10px) scale(1.2); }
}

/* ===== 首页长视频列表统一骨架屏 ===== */
.lv-skeleton { background: #151724; padding: 57px 12px 21px; }
.lv-sk-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  column-gap: 8px;
  row-gap: 10px;
  align-items: start;
}
.lv-sk-card {
  grid-column: span 1;
  display: flex;
  flex-direction: column;
  border-radius: 8px;
  overflow: hidden;
  background: #202530;
}
.lv-sk-card.wide { grid-column: span 2; }
.lv-sk-cover { width: 100%; aspect-ratio: 16 / 9; border-radius: 0; background: #252C39; }
.lv-sk-title { width: 72%; height: 12px; border-radius: 5px; margin: 10px 12px 0; background: #252C39; }
.lv-sk-title.short { width: 46%; height: 10px; margin-top: 6px; margin-bottom: 12px; opacity: .7; }
</style>
