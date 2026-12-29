<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { userApi } from '@/api'
import SubHeader from '@/components/SubHeader.vue'
import AppIcon from '@/components/AppIcon.vue'

const router = useRouter()
const loading = ref(true)
const values = reactive({ work: 'public', favorite: 'private', like: 'private' })
const confirmed = { work: 'public', favorite: 'private', like: 'private' }
const saveSeq = { work: 0, favorite: 0, like: 0 }
const saveQueues = { work: Promise.resolve(), favorite: Promise.resolve(), like: Promise.resolve() }
const toastMsg = ref('')
let toastTimer = null

const options = [
  { value: 'public', label: '公开', desc: '所有人都能看到你的%T%' },
  { value: 'follower', label: '关注我的人可见', desc: '只有关注你的人能看到你的%T%' },
  { value: 'mutual', label: '互相关注可见', desc: '只有互相关注的人能看到你的%T%' },
  { value: 'private', label: '隐藏', desc: '任何人都看不到你的%T%' }
]
const rows = [
  { key: 'work', label: '作品', icon: 'ic_grid_creator', noun: '作品' },
  { key: 'favorite', label: '收藏', icon: 'ic_menu_favorite', noun: '收藏' },
  { key: 'like', label: '喜欢', icon: 'ic_grid_like', noun: '喜欢' }
]
const dialog = reactive({ open: false, key: '', label: '', noun: '' })
const dialogOptions = computed(() => options.map(o => ({ ...o, desc: o.desc.replace('%T%', dialog.noun) })))
const sheetEl = ref(null)
const dragging = ref(false)
const drag = { active: false, startX: 0, startY: 0, startTime: 0, dy: 0, moved: false }
let dragCloseTimer = null
let suppressClick = false
let suppressClickTimer = null

function toast(msg) {
  toastMsg.value = msg
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toastMsg.value = '' }, 2200)
}
function labelOf(v) {
  return options.find(o => o.value === v)?.label || '隐藏'
}
function resetDrag() {
  clearTimeout(dragCloseTimer)
  drag.active = false
  drag.dy = 0
  drag.moved = false
  dragging.value = false
  if (sheetEl.value) {
    sheetEl.value.style.transition = ''
    sheetEl.value.style.transform = ''
  }
}
function openOptions(row) {
  resetDrag()
  dialog.open = true
  dialog.key = row.key
  dialog.label = row.label
  dialog.noun = row.noun
}
function closeDialog() {
  resetDrag()
  dialog.open = false
}
function onSheetDragStart(e) {
  if (!dialog.open) return
  const t = e.touches?.[0]
  if (!t) return
  const el = sheetEl.value
  if (el && el.scrollTop > 0) return
  clearTimeout(dragCloseTimer)
  drag.active = true
  drag.startX = t.clientX
  drag.startY = t.clientY
  drag.startTime = Date.now()
  drag.dy = 0
  drag.moved = false
  dragging.value = true
  if (el) el.style.transition = 'none'
}
function onSheetDragMove(e) {
  if (!drag.active) return
  const t = e.touches?.[0]
  if (!t) return
  const el = sheetEl.value
  const dx = t.clientX - drag.startX
  const rawDy = t.clientY - drag.startY
  if (Math.abs(dx) > Math.abs(rawDy) && !drag.moved) return
  if (rawDy > 0) {
    if (e.cancelable) e.preventDefault()
    const maxDy = el ? el.offsetHeight : rawDy
    drag.dy = Math.min(rawDy, maxDy)
    if (Math.abs(drag.dy) > 8) drag.moved = true
    if (el) el.style.transform = `translate3d(0, ${drag.dy}px, 0)`
  } else if (!drag.moved) {
    drag.dy = 0
    if (el) el.style.transform = 'translate3d(0, 0, 0)'
  }
}
function onSheetDragEnd() {
  if (!drag.active) return
  drag.active = false
  dragging.value = false
  const el = sheetEl.value
  const dy = drag.dy
  const moved = drag.moved
  drag.dy = 0
  drag.moved = false
  if (moved) {
    suppressClick = true
    clearTimeout(suppressClickTimer)
    suppressClickTimer = setTimeout(() => { suppressClick = false }, 350)
  }
  if (!el) return
  const threshold = Math.max(72, Math.min(120, el.offsetHeight * 0.28))
  if (dy >= threshold) {
    el.style.transition = 'transform .24s cubic-bezier(.22, .8, .26, 1)'
    el.style.transform = 'translate3d(0, 100%, 0)'
    dragCloseTimer = setTimeout(() => {
      dialog.open = false
    }, 240)
  } else {
    el.style.transition = 'transform .26s cubic-bezier(.22, .8, .26, 1)'
    el.style.transform = 'translate3d(0, 0, 0)'
    dragCloseTimer = setTimeout(() => {
      if (!drag.active && sheetEl.value) {
        sheetEl.value.style.transition = ''
        sheetEl.value.style.transform = ''
      }
    }, 280)
  }
}
function pickOption(val) {
  if (suppressClick) return
  const key = dialog.key
  closeDialog()
  if (val === values[key]) return
  values[key] = val
  const seq = ++saveSeq[key]
  const task = saveQueues[key]
    .catch(() => {})
    .then(() => userApi.savePrivacy({ [key]: val }))
  saveQueues[key] = task
  task.then(() => {
    confirmed[key] = val
  }).catch((e) => {
    if (saveSeq[key] === seq) {
      values[key] = confirmed[key]
      toast(e?.message || '保存失败，请重试')
    }
  })
}

onMounted(async () => {
  try {
    const d = await userApi.privacy()
    if (d?.work) { values.work = d.work; confirmed.work = d.work }
    if (d?.favorite) { values.favorite = d.favorite; confirmed.favorite = d.favorite }
    if (d?.like) { values.like = d.like; confirmed.like = d.like }
  } catch (e) {
    toast(e?.message || '加载失败，请重试')
  } finally {
    loading.value = false
  }
})

onBeforeUnmount(() => {
  clearTimeout(dragCloseTimer)
  clearTimeout(suppressClickTimer)
  clearTimeout(toastTimer)
})
</script>

<template>
  <div class="privacy-page">
    <SubHeader title="隐私设置" />

    <div class="privacy-scroll">
      <div class="privacy-inner">
        <div class="card">
          <div class="card-title big">谁可以看到我的内容</div>
          <div class="card-tip">作品默认公开，收藏与喜欢默认隐藏；修改后立即生效。</div>
          <template v-for="(row, idx) in rows" :key="row.key">
            <button class="p-row" type="button" @click="openOptions(row)">
              <span class="p-icon"><AppIcon :name="row.icon" :size="16" color="#FF6B8A" /></span>
              <span class="p-label">{{ row.label }}</span>
              <span class="p-value">{{ labelOf(values[row.key]) }}</span>
              <span class="p-arrow">›</span>
            </button>
            <div v-if="idx < rows.length - 1" class="p-line"></div>
          </template>
        </div>

        <div class="card second">
          <div class="card-title">安全与隐私</div>
          <button class="p-row tall" type="button" @click="router.push('/blacklist')">
            <span class="p-icon"><AppIcon name="ic_lock" :size="16" color="#FF6B8A" /></span>
            <span class="p-main">
              <span class="p-label">黑名单</span>
              <span class="p-sub">在对方主页右上角「更多」里可以加入黑名单</span>
            </span>
            <span class="p-arrow">›</span>
          </button>
        </div>
      </div>
    </div>

    <Transition name="fade">
      <div v-if="dialog.open" class="sheet-mask" @click="closeDialog"></div>
    </Transition>
    <Transition name="sheet" @after-leave="resetDrag">
      <section
        v-if="dialog.open"
        ref="sheetEl"
        class="sheet"
        :class="{ dragging }"
        role="dialog"
        aria-modal="true"
        :aria-label="`${dialog.label} · 谁能看到`"
        @touchstart.passive="onSheetDragStart"
        @touchmove="onSheetDragMove"
        @touchend="onSheetDragEnd"
        @touchcancel="onSheetDragEnd"
      >
        <div class="sheet-handle" aria-hidden="true"></div>
        <div class="sheet-title">{{ dialog.label }} · 谁能看到</div>
        <div class="opt-list">
          <button v-for="o in dialogOptions" :key="o.value" class="opt-row" :class="{ picked: values[dialog.key] === o.value }" type="button" @click="pickOption(o.value)">
            <span class="opt-text">
              <span class="opt-label">{{ o.label }}</span>
              <span class="opt-desc">{{ o.desc }}</span>
            </span>
            <span class="opt-check" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4.8 12.4l4.8 4.8L19.2 7.6" /></svg>
            </span>
          </button>
        </div>
      </section>
    </Transition>

    <div v-if="loading" class="loading">加载中…</div>
    <div v-if="toastMsg" class="toast">{{ toastMsg }}</div>
  </div>
</template>

<style scoped>
.privacy-page {
  position: relative;
  flex: 1;
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  background: linear-gradient(180deg, #141821 0%, #191E28 100%);
  overflow: hidden;
  color: #F5F5F7;
}
.privacy-scroll { flex: 1; overflow-y: auto; -webkit-overflow-scrolling: touch; scrollbar-width: none; }
.privacy-scroll::-webkit-scrollbar { display: none; }
.privacy-inner { padding: 12px 10px 28px; }
.card {
  padding: 4px 0;
  border-radius: 16px;
  border: 1px solid #2C3444;
  background: #202530;
  overflow: hidden;
}
.card.second { margin-top: 10px; }
.card-title { padding: 12px 16px 4px; font-size: 15px; font-weight: 700; color: #F5F5F7; }
.card-title.big { padding-bottom: 4px; }
.card-tip { padding: 2px 16px 8px; font-size: 11px; color: #7A7A85; line-height: 1.5; }
.p-row {
  width: 100%;
  height: 60px;
  padding: 0 16px;
  border: 0;
  background: transparent;
  color: #F5F5F7;
  display: flex;
  align-items: center;
  text-align: left;
  cursor: pointer;
}
.p-row.tall { height: 64px; }
.p-icon {
  width: 32px;
  height: 32px;
  flex-shrink: 0;
  border-radius: 50%;
  background: #FF8FA326;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.p-label { flex: 1; margin-left: 12px; font-size: 15px; color: #F5F5F7; }
.p-value { margin-right: 8px; font-size: 13px; color: #FF6B8A; }
.p-arrow { font-size: 16px; color: #7A7A85; line-height: 1; }
.p-line { height: 0.5px; margin: 0 16px 0 60px; background: #252C39; }
.p-main { flex: 1; min-width: 0; margin-left: 12px; display: flex; flex-direction: column; }
.p-main .p-label { margin-left: 0; }
.p-sub { margin-top: 2px; font-size: 11px; color: #7A7A85; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

.sheet-mask {
  position: absolute; inset: 0; z-index: 90;
  background: rgba(0, 0, 0, .55);
}
.sheet {
  position: absolute; left: 0; right: 0; bottom: 0; z-index: 91;
  max-height: 82%; overflow-y: auto; box-sizing: border-box;
  padding: 0 10px calc(18px + env(safe-area-inset-bottom, 0px));
  background: #1B202A;
  border-radius: 20px 20px 0 0;
  box-shadow: 0 -12px 40px rgba(0, 0, 0, .35);
  will-change: transform;
}
.sheet.dragging { transition: none !important; }
.sheet-handle {
  width: 36px; height: 4px; margin: 10px auto 0;
  border-radius: 999px; background: rgba(255, 255, 255, .22);
}
.sheet-title {
  padding: 14px 6px 12px;
  font-size: 13px; color: #9AA0AD; line-height: 18px;
}
.opt-list {
  border-radius: 14px; overflow: hidden;
  background: #202530;
  border: 1px solid rgba(255, 255, 255, .06);
}
.opt-row {
  position: relative; width: 100%; min-height: 58px; box-sizing: border-box;
  padding: 12px 16px; border: 0; background: transparent;
  display: flex; align-items: center; gap: 12px;
  text-align: left; color: #F5F5F7; font-family: inherit; cursor: pointer;
}
.opt-row:active { background: rgba(255, 255, 255, .04); }
.opt-row + .opt-row::before {
  content: ''; position: absolute; left: 16px; right: 16px; top: 0;
  height: 0.5px; background: #2C3444;
}
.opt-text { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.opt-label { font-size: 15px; line-height: 21px; color: #F5F5F7; }
.opt-desc { margin-top: 2px; font-size: 12px; color: #8B90A0; line-height: 1.4; }
.opt-check {
  width: 22px; height: 22px; flex-shrink: 0;
  display: inline-flex; align-items: center; justify-content: center;
  color: #FF6B8A; opacity: 0;
}
.opt-row.picked .opt-check { opacity: 1; }

.loading { position: absolute; inset: 52px 0 0; background: rgba(21,23,36,.7); display: flex; align-items: center; justify-content: center; font-size: 13px; color: #B8B8C0; }
.toast { position: absolute; left: 50%; bottom: 36px; transform: translateX(-50%); max-width: 80%; padding: 10px 16px; border-radius: 10px; background: rgba(0,0,0,.82); color: #fff; font-size: 13px; z-index: 95; }
.fade-enter-active, .fade-leave-active { transition: opacity .22s ease; }
.fade-enter-from, .fade-leave-to { opacity: 0; }
.sheet-enter-active, .sheet-leave-active { transition: transform .28s cubic-bezier(.22, .8, .26, 1); }
.sheet-enter-from, .sheet-leave-to { transform: translateY(100%); }
</style>
