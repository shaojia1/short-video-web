<template>
  <div class="edit-page">
    <div ref="pullScrollRef" class="edit-scroll">
      <div class="edit-inner">
        <section class="cover">
          <img v-if="coverSrc" class="cover-img" :src="coverSrc" alt="封面" />
          <div v-else-if="avatarSrc" class="cover-bg" :style="{ backgroundImage: `url(${avatarSrc})` }"></div>
          <div class="cover-shade"></div>
          <div class="cover-top">
            <button class="cover-back" type="button" aria-label="返回" @click="goBack">
              <AppIcon name="ic_back_chevron" :size="20" color="#ffffff" />
            </button>
            <button class="cover-edit" type="button" :disabled="coverUploading" @click="pickCover">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8.5h3l1.5-2h7L17 8.5h3v10.5H4z" /><circle cx="12" cy="13.7" r="3" /></svg>
              <span>{{ coverUploading ? '上传中…' : '更换封面' }}</span>
            </button>
          </div>
        </section>

        <section class="profile-card">
          <button class="avatar-wrap" type="button" :disabled="uploading" aria-label="更换头像" @click="pickAvatar">
            <img v-if="avatarSrc" class="avatar-img" :src="avatarSrc" alt="当前头像" />
            <span v-else class="avatar-fallback">{{ initial }}</span>
            <span class="avatar-overlay">
              <span class="avatar-cam">
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#ffffff" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8.5h3l1.5-2h7L17 8.5h3v10.5H4z" /><circle cx="12" cy="13.7" r="3" /></svg>
              </span>
              <span class="avatar-overlay-text">{{ uploading ? '上传中…' : '更换头像' }}</span>
            </span>
          </button>

          <div class="completion">
            <div class="completion-track"><i :style="{ width: completion + '%' }"></i></div>
            <div class="completion-text">资料完成度 <b>{{ completion }}%</b></div>
          </div>

          <div class="info-list">
            <button class="info-row" type="button" @click="openTextSheet('name')">
              <span class="row-label">名字</span>
              <span class="row-value" :class="{ unset: !form.nickname }">{{ form.nickname || '未设置' }}</span>
              <AppIcon name="ic_back_chevron" :size="16" color="#5F6575" class="row-arrow" />
            </button>

            <button class="info-row" type="button" @click="openTextSheet('bio')">
              <span class="row-label">简介</span>
              <span class="row-value bio-value" :class="{ unset: !form.bio }">{{ form.bio || '介绍喜好、个性或@你的亲友' }}</span>
              <AppIcon name="ic_back_chevron" :size="16" color="#5F6575" class="row-arrow" />
            </button>

            <button class="info-row" type="button" @click="openGenderSheet">
              <span class="row-label">性别</span>
              <span class="row-value" :class="{ unset: !form.gender }">{{ genderText }}</span>
              <AppIcon name="ic_back_chevron" :size="16" color="#5F6575" class="row-arrow" />
            </button>

            <button class="info-row" type="button" @click="pickRegion">
              <span class="row-label">所在地</span>
              <span class="row-value" :class="{ unset: !form.region_text }">{{ form.region_text || '暂不设置' }}</span>
              <AppIcon name="ic_back_chevron" :size="16" color="#5F6575" class="row-arrow" />
            </button>

            <button class="info-row" type="button" @click="copyUserId">
              <span class="row-label">账号 ID</span>
              <span class="row-value">{{ form.user_no || '--' }}</span>
              <AppIcon name="ic_back_chevron" :size="16" color="#5F6575" class="row-arrow" />
            </button>
          </div>
        </section>
      </div>
    </div>

    <input ref="fileInput" class="file-input" type="file" accept="image/jpeg,image/png,image/webp" @change="onFileChange" />
    <input ref="coverInput" class="file-input" type="file" accept="image/*" @change="onCoverFileChange" />

    <Transition name="fade">
      <div v-if="cropOpen" class="crop-modal" role="dialog" aria-modal="true" aria-label="裁剪封面">
        <div class="crop-head">
          <button class="crop-cancel" type="button" :disabled="cropExporting" @click="closeCrop">取消</button>
          <div class="crop-title">裁剪封面</div>
          <button class="crop-confirm" type="button" :disabled="cropExporting || !cropSourceReady" @click="confirmCrop">
            {{ cropExporting ? '处理中…' : '完成' }}
          </button>
        </div>
        <div class="crop-body">
          <div
            ref="cropStage"
            class="crop-viewport"
            @pointerdown="onCropPointerDown"
            @pointermove="onCropPointerMove"
            @pointerup="onCropPointerUp"
            @pointercancel="onCropPointerUp"
            @wheel.prevent="onCropWheel"
          >
            <img v-if="cropState.src" class="crop-img" :src="cropState.src" alt="" draggable="false" :style="cropImgStyle" />
          </div>
          <div class="crop-hint">拖动调整位置 · 双指或滑块缩放</div>
          <div class="crop-zoom">
            <span>缩放</span>
            <input type="range" min="0" max="100" step="0.1" :value="cropZoomValue" aria-label="缩放封面" @input="onCropZoomInput" />
          </div>
        </div>
      </div>
    </Transition>

    <Transition name="fade">
      <div v-if="sheetType" class="sheet-mask" @click="closeSheet"></div>
    </Transition>
    <Transition name="sheet" @after-leave="resetSheetDrag">
      <section
        v-if="sheetType"
        ref="sheetEl"
        class="sheet"
        :class="{ dragging: sheetDragging }"
        role="dialog"
        aria-modal="true"
        :aria-label="sheetTitle"
        @touchstart.passive="onSheetDragStart"
        @touchmove="onSheetDragMove"
        @touchend="onSheetDragEnd"
        @touchcancel="onSheetDragEnd"
        @click.capture="onSheetClickCapture"
      >
        <div class="sheet-handle" aria-hidden="true"></div>
        <div class="sheet-title">{{ sheetTitle }}</div>

        <template v-if="sheetType === 'gender'">
          <div class="sheet-options">
            <button
              v-for="opt in genderOptions"
              :key="opt.value"
              class="sheet-option"
              :class="{ picked: Number(form.gender) === opt.value }"
              type="button"
              @click="chooseGender(opt.value)"
            >
              <span class="sheet-option-text">
                <span class="sheet-option-label">{{ opt.label }}</span>
                <span v-if="opt.hint" class="sheet-option-hint">{{ opt.hint }}</span>
              </span>
              <span class="sheet-check" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4.8 12.4l4.8 4.8L19.2 7.6" /></svg>
              </span>
            </button>
          </div>
        </template>

        <template v-else>
          <div class="sheet-editor">
            <textarea
              v-if="sheetType === 'bio'"
              v-model="draft"
              class="sheet-textarea"
              maxlength="100"
              placeholder="介绍喜好、个性或@你的亲友"
            ></textarea>
            <input
              v-else
              v-model="draft"
              class="sheet-input"
              type="text"
              maxlength="20"
              placeholder="2-20 个字"
              @keyup.enter="saveTextField"
            />
            <div v-if="sheetType === 'bio'" class="sheet-count">{{ draftLen }}/100</div>
            <div v-if="sheetError" class="sheet-error">{{ sheetError }}</div>
            <button class="sheet-save" type="button" :disabled="savingField" @click="saveTextField">
              {{ savingField ? '保存中…' : '保存' }}
            </button>
          </div>
        </template>
      </section>
    </Transition>

    <RegionPickerSheet
      :open="regionOpen"
      :current-code="form.region_code"
      @close="regionOpen = false"
      @select="onRegionSelect"
    />

    <div v-if="toastMsg" class="toast">{{ toastMsg }}</div>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import AppIcon from '@/components/AppIcon.vue'
import RegionPickerSheet from '@/components/RegionPickerSheet.vue'
import { useAuthStore } from '@/stores/auth'
import { userApi } from '@/api'
import { assetUrl } from '@/utils/request'

const router = useRouter()
const auth = useAuthStore()

const form = reactive({
  nickname: '',
  bio: '',
  gender: 0,
  region_text: '',
  region_code: '',
  user_no: '',
  avatar: '',
  cover: ''
})

const uploading = ref(false)
const coverUploading = ref(false)
const toastMsg = ref('')
const fileInput = ref(null)
const coverInput = ref(null)
let toastTimer = null

const cropOpen = ref(false)
const cropStage = ref(null)
const cropExporting = ref(false)
const cropSourceReady = ref(false)
const cropState = reactive({
  src: '',
  natW: 0,
  natH: 0,
  vw: 0,
  vh: 0,
  scale: 1,
  minScale: 1,
  maxScale: 4,
  offsetX: 0,
  offsetY: 0
})
const cropPointers = new Map()
const cropGesture = {
  mode: '',
  startX: 0,
  startY: 0,
  startOffX: 0,
  startOffY: 0,
  startDist: 1,
  startScale: 1,
  startMidX: 0,
  startMidY: 0,
  startImageX: 0,
  startImageY: 0
}
let cropSourceImg = null
let cropSourceUrl = ''

const sheetType = ref('')
const draft = ref('')
const sheetError = ref('')
const savingField = ref(false)
const sheetEl = ref(null)
const sheetDragging = ref(false)
const sheetDrag = { active: false, startX: 0, startY: 0, touchId: null, dx: 0, moved: false }
let sheetCloseTimer = null
let suppressSheetClick = false
let suppressSheetClickTimer = null
let genderSaveSeq = 0
let regionSaveSeq = 0
const regionOpen = ref(false)

const genderOptions = [
  { value: 1, label: '男', hint: '' },
  { value: 2, label: '女', hint: '' },
  { value: 3, label: '不展示', hint: '他人将看不到你的性别' }
]

const genderText = computed(() => {
  const g = Number(form.gender || 0)
  if (g === 1) return '男'
  if (g === 2) return '女'
  if (g === 3) return '不展示'
  return '未设置'
})

const avatarSrc = computed(() => (form.avatar ? assetUrl(form.avatar) : ''))
const coverSrc = computed(() => (form.cover ? assetUrl(form.cover) : ''))
const initial = computed(() => Array.from(String(form.nickname || '我'))[0] || '我')
const draftLen = computed(() => Array.from(String(draft.value || '')).length)

const cropImgStyle = computed(() => ({
  width: `${cropState.natW}px`,
  height: `${cropState.natH}px`,
  transform: `translate3d(${cropState.offsetX}px, ${cropState.offsetY}px, 0) scale(${cropState.scale})`
}))

const cropZoomValue = computed(() => {
  const span = cropState.maxScale - cropState.minScale
  if (span <= 0) return 0
  return Math.max(0, Math.min(100, ((cropState.scale - cropState.minScale) / span) * 100))
})

const completion = computed(() => {
  const filled = [
    avatarSrc.value,
    String(form.nickname || '').trim(),
    String(form.bio || '').trim(),
    Number(form.gender || 0) > 0,
    String(form.region_text || '').trim()
  ].filter(Boolean).length
  return Math.round((filled / 5) * 100)
})

const sheetTitle = computed(() => {
  if (sheetType.value === 'name') return '名字'
  if (sheetType.value === 'bio') return '简介'
  if (sheetType.value === 'gender') return '性别'
  return ''
})

function toast(msg) {
  toastMsg.value = msg
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toastMsg.value = '' }, 1800)
}

function applyUser(user) {
  if (!user) return
  form.nickname = user.nickname || ''
  form.bio = user.bio || ''
  form.gender = Number(user.gender || 0)
  form.region_text = user.region_text || ''
  form.region_code = user.region_code || ''
  form.user_no = user.user_no || ''
  form.avatar = user.avatar || ''
  form.cover = user.cover || ''
}

/* ---------------- 编辑资料页下拉弹性回弹（与我的页同手感） ---------------- */
const PULL_MAX = 112
const pullScrollRef = ref(null)
let pullEl = null
let pullTouchId = null
let pullStartY = 0
let pullLastY = 0
let pullLastTime = 0
let pullVelocity = 0
let pullValue = 0
let pullDragging = false
let pullSpringRaf = 0
let pullSpringRunning = false

function editPullDamp(dy) {
  if (dy <= 0) return 0
  if (dy <= 80) return dy * 0.52
  return 41.6 + (PULL_MAX - 41.6) * (1 - Math.exp(-(dy - 80) / 150))
}

function applyEditPull(value) {
  if (!pullEl) return
  const v = Math.max(-4, Math.min(PULL_MAX, Number(value) || 0))
  pullEl.style.setProperty('--pull', `${v.toFixed(2)}px`)
}

function stopEditPullSpring() {
  pullSpringRunning = false
  if (pullSpringRaf) {
    cancelAnimationFrame(pullSpringRaf)
    pullSpringRaf = 0
  }
}

function resetEditPull() {
  stopEditPullSpring()
  pullTouchId = null
  pullDragging = false
  pullValue = 0
  pullVelocity = 0
  applyEditPull(0)
}

function startEditPullSpring(initialVelocity = 0) {
  if (!pullEl || !pullEl.isConnected) return
  stopEditPullSpring()
  let x = pullValue
  let v = Math.max(-900, Math.min(900, Number(initialVelocity) || 0))
  let last = performance.now()
  pullSpringRunning = true
  const step = (now) => {
    if (!pullSpringRunning || !pullEl || !pullEl.isConnected) {
      pullSpringRunning = false
      pullSpringRaf = 0
      return
    }
    const dt = Math.min(0.032, Math.max(0.001, (now - last) / 1000))
    last = now
    const k = 140
    const c = 12
    const a = -k * x - c * v
    v += a * dt
    x += v * dt
    if (Math.abs(x) < 0.25 && Math.abs(v) < 3) {
      pullValue = 0
      applyEditPull(0)
      pullSpringRunning = false
      pullSpringRaf = 0
      return
    }
    pullValue = x
    applyEditPull(x)
    pullSpringRaf = requestAnimationFrame(step)
  }
  pullSpringRaf = requestAnimationFrame(step)
}

function onEditPullStart(e) {
  if (!e.touches || e.touches.length !== 1) {
    resetEditPull()
    return
  }
  const sc = pullScrollRef.value
  if (!sc) return
  if (sc.scrollTop > 0.5) return
  stopEditPullSpring()
  pullEl = sc
  pullTouchId = e.touches[0].identifier
  pullStartY = e.touches[0].clientY
  pullLastY = pullStartY
  pullLastTime = performance.now()
  pullVelocity = 0
  pullDragging = false
  if (pullValue !== 0) {
    pullValue = 0
    applyEditPull(0)
  }
}

function onEditPullMove(e) {
  if (pullTouchId === null || !pullEl || !pullEl.isConnected) return
  if (!e.touches || e.touches.length !== 1) return
  let touch = null
  for (let i = 0; i < e.touches.length; i += 1) {
    if (e.touches[i].identifier === pullTouchId) {
      touch = e.touches[i]
      break
    }
  }
  if (!touch) return
  const dy = touch.clientY - pullStartY
  if (!pullDragging) {
    if (pullEl.scrollTop > 0.5) {
      pullTouchId = null
      return
    }
    if (dy <= 0) return
    pullDragging = true
    pullLastY = touch.clientY
    pullLastTime = performance.now()
    pullVelocity = 0
  }
  if (dy <= 0) {
    pullDragging = false
    pullValue = 0
    applyEditPull(0)
    return
  }
  if (e.cancelable) e.preventDefault()
  const now = performance.now()
  const dt = Math.max(1, now - pullLastTime)
  const nextVelocity = ((touch.clientY - pullLastY) / dt) * 1000
  pullVelocity = Math.max(-2200, Math.min(2200, nextVelocity))
  pullLastY = touch.clientY
  pullLastTime = now
  pullValue = editPullDamp(dy)
  applyEditPull(pullValue)
}

function onEditPullEnd(e) {
  if (pullTouchId === null) return
  if (e.touches && e.touches.length) {
    for (let i = 0; i < e.touches.length; i += 1) {
      if (e.touches[i].identifier === pullTouchId) return
    }
  }
  const shouldSpring = pullDragging || pullValue > 0.5
  pullTouchId = null
  pullDragging = false
  if (!shouldSpring) {
    pullValue = 0
    applyEditPull(0)
    return
  }
  const idle = performance.now() - pullLastTime
  const releaseV = idle > 120 ? 0 : Math.max(-900, Math.min(900, pullVelocity * 0.65))
  startEditPullSpring(releaseV)
}

function bindEditPull() {
  const el = pullScrollRef.value
  if (!el) return
  el.addEventListener('touchstart', onEditPullStart, { passive: true })
  el.addEventListener('touchmove', onEditPullMove, { passive: false })
  el.addEventListener('touchend', onEditPullEnd, { passive: true })
  el.addEventListener('touchcancel', onEditPullEnd, { passive: true })
}

function unbindEditPull() {
  const el = pullScrollRef.value
  if (!el) return
  el.removeEventListener('touchstart', onEditPullStart)
  el.removeEventListener('touchmove', onEditPullMove)
  el.removeEventListener('touchend', onEditPullEnd)
  el.removeEventListener('touchcancel', onEditPullEnd)
}

onMounted(async () => {
  bindEditPull()
  applyUser(auth.user)
  try {
    const user = await auth.fetchProfile()
    applyUser(user)
  } catch (e) {
    if (auth.user) applyUser(auth.user)
  }
})

function goBack() {
  if (window.history.length > 1) router.back()
  else router.replace('/profile')
}

function resetSheetDrag() {
  clearTimeout(sheetCloseTimer)
  sheetDrag.active = false
  sheetDrag.touchId = null
  sheetDrag.dx = 0
  sheetDrag.moved = false
  sheetDragging.value = false
  if (sheetEl.value) {
    sheetEl.value.style.transition = ''
    sheetEl.value.style.transform = ''
  }
}

function closeSheet() {
  resetSheetDrag()
  sheetType.value = ''
  sheetError.value = ''
}

function openTextSheet(type) {
  resetSheetDrag()
  sheetError.value = ''
  sheetType.value = type
  draft.value = type === 'name' ? (form.nickname || '') : (form.bio || '')
}

function openGenderSheet() {
  resetSheetDrag()
  sheetError.value = ''
  sheetType.value = 'gender'
}

function onSheetDragStart(e) {
  if (!sheetType.value) return
  if (e.target && typeof e.target.closest === 'function' && e.target.closest('input, textarea')) return
  const t = e.touches?.[0]
  if (!t) return
  const el = sheetEl.value
  if (el && el.scrollTop > 0) return
  clearTimeout(sheetCloseTimer)
  sheetDrag.active = true
  sheetDrag.touchId = t.identifier
  sheetDrag.startX = t.clientX
  sheetDrag.startY = t.clientY
  sheetDrag.dx = 0
  sheetDrag.moved = false
  sheetDragging.value = true
  if (el) el.style.transition = 'none'
}

function onSheetDragMove(e) {
  if (!sheetDrag.active) return
  let t = null
  for (let i = 0; i < e.touches.length; i += 1) {
    if (e.touches[i].identifier === sheetDrag.touchId) {
      t = e.touches[i]
      break
    }
  }
  if (!t) return
  const dy = t.clientY - sheetDrag.startY
  const dx = t.clientX - sheetDrag.startX
  if (Math.abs(dx) > Math.abs(dy) && !sheetDrag.moved) return
  if (dy > 0) {
    if (e.cancelable) e.preventDefault()
    const el = sheetEl.value
    const maxDy = el ? el.offsetHeight : dy
    sheetDrag.dx = Math.min(dy, maxDy)
    if (sheetDrag.dx > 8) sheetDrag.moved = true
    if (el) el.style.transform = `translate3d(0, ${sheetDrag.dx}px, 0)`
  } else if (!sheetDrag.moved) {
    sheetDrag.dx = 0
    if (sheetEl.value) sheetEl.value.style.transform = 'translate3d(0, 0, 0)'
  }
}

function onSheetDragEnd() {
  if (!sheetDrag.active) return
  sheetDrag.active = false
  sheetDragging.value = false
  const el = sheetEl.value
  const dy = sheetDrag.dx
  const moved = sheetDrag.moved
  sheetDrag.dx = 0
  sheetDrag.moved = false
  if (moved) {
    suppressSheetClick = true
    clearTimeout(suppressSheetClickTimer)
    suppressSheetClickTimer = setTimeout(() => { suppressSheetClick = false }, 350)
  }
  if (!el) return
  const threshold = Math.max(72, Math.min(120, el.offsetHeight * 0.28))
  if (dy >= threshold) {
    el.style.transition = 'transform .24s cubic-bezier(.22, .8, .26, 1)'
    el.style.transform = 'translate3d(0, 100%, 0)'
    sheetCloseTimer = setTimeout(() => {
      sheetType.value = ''
    }, 240)
  } else {
    el.style.transition = 'transform .26s cubic-bezier(.22, .8, .26, 1)'
    el.style.transform = 'translate3d(0, 0, 0)'
    sheetCloseTimer = setTimeout(() => {
      if (!sheetDrag.active && sheetEl.value) {
        sheetEl.value.style.transition = ''
        sheetEl.value.style.transform = ''
      }
    }, 280)
  }
}

function onSheetClickCapture(e) {
  if (!suppressSheetClick) return
  e.preventDefault()
  e.stopPropagation()
}

async function refreshProfile() {
  try { await auth.fetchProfile() } catch (_) {}
}

async function saveTextField() {
  if (savingField.value) return
  sheetError.value = ''
  const value = String(draft.value || '').trim()
  if (sheetType.value === 'name') {
    const len = Array.from(value).length
    if (len < 2 || len > 20) {
      sheetError.value = '名字需为 2-20 个字'
      return
    }
    if (value === form.nickname) {
      closeSheet()
      return
    }
    savingField.value = true
    try {
      await userApi.updateProfile({ nickname: value })
      form.nickname = value
      await refreshProfile()
      closeSheet()
    } catch (e) {
      sheetError.value = e?.message || '保存失败，请重试'
    } finally {
      savingField.value = false
    }
    return
  }
  if (sheetType.value === 'bio') {
    if (Array.from(value).length > 100) {
      sheetError.value = '简介最多 100 个字'
      return
    }
    if (value === form.bio) {
      closeSheet()
      return
    }
    savingField.value = true
    try {
      await userApi.updateProfile({ bio: value })
      form.bio = value
      await refreshProfile()
      closeSheet()
    } catch (e) {
      sheetError.value = e?.message || '保存失败，请重试'
    } finally {
      savingField.value = false
    }
  }
}

async function chooseGender(value) {
  if (suppressSheetClick) return
  const prev = Number(form.gender || 0)
  if (prev === value) {
    closeSheet()
    return
  }
  form.gender = value
  closeSheet()
  const seq = ++genderSaveSeq
  try {
    await userApi.updateProfile({ gender: String(value) })
    if (seq === genderSaveSeq) await refreshProfile()
  } catch (e) {
    if (seq === genderSaveSeq) {
      form.gender = prev
      toast(e?.message || '保存失败，请重试')
    }
  }
}

function pickRegion() {
  if (sheetType.value) closeSheet()
  regionOpen.value = true
}

async function onRegionSelect(payload) {
  const code = String(payload?.code || '')
  const text = String(payload?.text || '')
  regionOpen.value = false
  const prevCode = form.region_code
  const prevText = form.region_text
  if (code === prevCode) return
  form.region_code = code
  form.region_text = text
  const seq = ++regionSaveSeq
  try {
    await userApi.updateProfile({ region_code: code })
    if (seq === regionSaveSeq) await refreshProfile()
  } catch (e) {
    if (seq === regionSaveSeq) {
      form.region_code = prevCode
      form.region_text = prevText
      toast(e?.message || '保存失败，请重试')
    }
  }
}

function pickCover() {
  if (coverUploading.value) return
  coverInput.value?.click()
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('image load failed'))
    img.src = src
  })
}

async function onCoverFileChange(e) {
  const file = e.target.files?.[0]
  e.target.value = ''
  if (!file) return
  if (!/^image\//i.test(file.type || '')) {
    toast('请选择图片文件')
    return
  }
  if (file.size > 30 * 1024 * 1024) {
    toast('图片不能超过 30MB，请换一张')
    return
  }
  await openCropForFile(file)
}

async function openCropForFile(file) {
  if (cropOpen.value) closeCrop()
  const originalUrl = URL.createObjectURL(file)
  let img = null
  try {
    img = await loadImage(originalUrl)
  } catch (_) {
    URL.revokeObjectURL(originalUrl)
    toast('当前浏览器无法读取这张图片，请换 JPG / PNG 格式')
    return
  }

  let finalUrl = originalUrl
  let finalImg = img
  const iw = img.naturalWidth || img.width
  const ih = img.naturalHeight || img.height
  const maxEdge = 2400
  if (Math.max(iw, ih) > maxEdge) {
    try {
      const ratio = Math.min(maxEdge / iw, maxEdge / ih)
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(iw * ratio))
      canvas.height = Math.max(1, Math.round(ih * ratio))
      const ctx = canvas.getContext('2d')
      ctx.imageSmoothingEnabled = true
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92))
      if (blob) {
        const scaledUrl = URL.createObjectURL(blob)
        try {
          const scaledImg = await loadImage(scaledUrl)
          URL.revokeObjectURL(originalUrl)
          finalUrl = scaledUrl
          finalImg = scaledImg
        } catch (_) {
          URL.revokeObjectURL(scaledUrl)
        }
      }
    } catch (_) {
      // 缩放失败不影响继续用原图裁剪
    }
  }

  cropSourceImg = finalImg
  cropSourceUrl = finalUrl
  cropState.src = finalUrl
  cropState.natW = finalImg.naturalWidth || finalImg.width
  cropState.natH = finalImg.naturalHeight || finalImg.height
  cropSourceReady.value = true
  cropOpen.value = true
  await nextTick()
  if (!measureCropStage()) {
    closeCrop()
    toast('封面裁剪区域初始化失败，请重试')
    return
  }
  resetCropFit()
  window.addEventListener('resize', onCropResize)
}

function measureCropStage() {
  const rect = cropStage.value?.getBoundingClientRect()
  if (!rect || rect.width <= 0 || rect.height <= 0) return false
  cropState.vw = rect.width
  cropState.vh = rect.height
  return true
}

function resetCropFit() {
  const { natW, natH, vw, vh } = cropState
  if (natW <= 0 || natH <= 0 || vw <= 0 || vh <= 0) return
  const minScale = Math.max(vw / natW, vh / natH)
  cropState.minScale = minScale
  cropState.maxScale = minScale * 4
  cropState.scale = minScale
  cropState.offsetX = (vw - natW * minScale) / 2
  cropState.offsetY = (vh - natH * minScale) / 2
  clampCropOffsets()
}

function clampCropOffsets() {
  const w = cropState.natW * cropState.scale
  const h = cropState.natH * cropState.scale
  const minX = Math.min(0, cropState.vw - w)
  const minY = Math.min(0, cropState.vh - h)
  cropState.offsetX = Math.min(0, Math.max(minX, cropState.offsetX))
  cropState.offsetY = Math.min(0, Math.max(minY, cropState.offsetY))
}

function setCropScale(next, anchorX, anchorY) {
  const prev = cropState.scale
  if (!Number.isFinite(next) || prev <= 0) return
  const clamped = Math.min(cropState.maxScale, Math.max(cropState.minScale, next))
  if (Math.abs(clamped - prev) < 0.00001) return
  const cx = Number.isFinite(anchorX) ? anchorX : cropState.vw / 2
  const cy = Number.isFinite(anchorY) ? anchorY : cropState.vh / 2
  cropState.offsetX = cx - (cx - cropState.offsetX) * (clamped / prev)
  cropState.offsetY = cy - (cy - cropState.offsetY) * (clamped / prev)
  cropState.scale = clamped
  clampCropOffsets()
}

function onCropZoomInput(e) {
  const v = Number(e.target?.value || 0)
  const span = cropState.maxScale - cropState.minScale
  setCropScale(cropState.minScale + span * (v / 100), cropState.vw / 2, cropState.vh / 2)
}

function cropPoint(e) {
  const rect = cropStage.value.getBoundingClientRect()
  return { x: e.clientX - rect.left, y: e.clientY - rect.top }
}

function startCropGesture() {
  const pts = Array.from(cropPointers.values())
  if (pts.length === 1) {
    cropGesture.mode = 'drag'
    cropGesture.startX = pts[0].x
    cropGesture.startY = pts[0].y
    cropGesture.startOffX = cropState.offsetX
    cropGesture.startOffY = cropState.offsetY
  } else if (pts.length >= 2) {
    const a = pts[0]
    const b = pts[1]
    cropGesture.mode = 'pinch'
    cropGesture.startDist = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y))
    cropGesture.startScale = cropState.scale
    cropGesture.startMidX = (a.x + b.x) / 2
    cropGesture.startMidY = (a.y + b.y) / 2
    cropGesture.startOffX = cropState.offsetX
    cropGesture.startOffY = cropState.offsetY
    cropGesture.startImageX = (cropGesture.startMidX - cropGesture.startOffX) / cropState.scale
    cropGesture.startImageY = (cropGesture.startMidY - cropGesture.startOffY) / cropState.scale
  }
}

function onCropPointerDown(e) {
  if (!cropOpen.value || cropExporting.value) return
  if (e.pointerType === 'mouse' && e.button !== 0) return
  e.preventDefault()
  cropPointers.set(e.pointerId, cropPoint(e))
  try { cropStage.value?.setPointerCapture(e.pointerId) } catch (_) {}
  startCropGesture()
}

function onCropPointerMove(e) {
  if (!cropPointers.has(e.pointerId)) return
  e.preventDefault()
  cropPointers.set(e.pointerId, cropPoint(e))
  const pts = Array.from(cropPointers.values())
  if (cropGesture.mode === 'drag' && pts.length === 1) {
    const p = pts[0]
    cropState.offsetX = cropGesture.startOffX + (p.x - cropGesture.startX)
    cropState.offsetY = cropGesture.startOffY + (p.y - cropGesture.startY)
    clampCropOffsets()
  } else if (cropGesture.mode === 'pinch' && pts.length >= 2) {
    const a = pts[0]
    const b = pts[1]
    const dist = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y))
    const midX = (a.x + b.x) / 2
    const midY = (a.y + b.y) / 2
    const next = Math.min(cropState.maxScale, Math.max(cropState.minScale, cropGesture.startScale * (dist / cropGesture.startDist)))
    cropState.scale = next
    cropState.offsetX = midX - cropGesture.startImageX * next
    cropState.offsetY = midY - cropGesture.startImageY * next
    clampCropOffsets()
  }
}

function onCropPointerUp(e) {
  if (!cropPointers.has(e.pointerId)) return
  cropPointers.delete(e.pointerId)
  try { cropStage.value?.releasePointerCapture(e.pointerId) } catch (_) {}
  if (cropPointers.size === 0) {
    cropGesture.mode = ''
  } else {
    startCropGesture()
  }
}

function onCropWheel(e) {
  if (!cropOpen.value || cropExporting.value) return
  const p = cropPoint(e)
  const factor = Math.exp(-Number(e.deltaY || 0) * 0.0015)
  setCropScale(cropState.scale * factor, p.x, p.y)
}

function onCropResize() {
  if (!cropOpen.value || !cropStage.value) return
  const rect = cropStage.value.getBoundingClientRect()
  if (!rect.width || !rect.height) return
  if (Math.abs(rect.width - cropState.vw) < 0.5 && Math.abs(rect.height - cropState.vh) < 0.5) return
  measureCropStage()
  resetCropFit()
}

function closeCrop() {
  if (cropExporting.value) return
  cropOpen.value = false
  cropSourceReady.value = false
  cropPointers.clear()
  cropGesture.mode = ''
  window.removeEventListener('resize', onCropResize)
  if (cropSourceUrl) {
    URL.revokeObjectURL(cropSourceUrl)
    cropSourceUrl = ''
  }
  cropSourceImg = null
  cropState.src = ''
  cropState.natW = 0
  cropState.natH = 0
}

async function confirmCrop() {
  if (cropExporting.value || !cropSourceImg) return
  cropExporting.value = true
  let blob = null
  try {
    const outW = 1080
    const outH = 540
    const canvas = document.createElement('canvas')
    canvas.width = outW
    canvas.height = outH
    const ctx = canvas.getContext('2d')
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.fillStyle = '#000000'
    ctx.fillRect(0, 0, outW, outH)
    const sx = Math.max(0, (0 - cropState.offsetX) / cropState.scale)
    const sy = Math.max(0, (0 - cropState.offsetY) / cropState.scale)
    const sw = Math.min(cropState.natW - sx, cropState.vw / cropState.scale)
    const sh = Math.min(cropState.natH - sy, cropState.vh / cropState.scale)
    ctx.drawImage(cropSourceImg, sx, sy, sw, sh, 0, 0, outW, outH)
    blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9))
    if (!blob) throw new Error('封面生成失败，请重试')
  } catch (err) {
    cropExporting.value = false
    toast(err?.message || '封面处理失败，请重试')
    return
  }
  cropExporting.value = false
  const previewUrl = URL.createObjectURL(blob)
  const prevCover = form.cover
  form.cover = previewUrl
  closeCrop()
  await uploadCoverBlob(blob, previewUrl, prevCover)
}

async function uploadCoverBlob(blob, previewUrl, prevCover) {
  coverUploading.value = true
  try {
    const fd = new FormData()
    fd.append('file', blob, `cover-${Date.now()}.jpg`)
    const data = await userApi.uploadCover(fd)
    const serverCover = String(data?.cover || '')
    if (!serverCover) throw new Error('封面地址无效，请重试')
    form.cover = serverCover
    try { await auth.fetchProfile() } catch (_) {}
  } catch (err) {
    form.cover = prevCover
    toast(err?.message || '封面上传失败，请重试')
  } finally {
    URL.revokeObjectURL(previewUrl)
    coverUploading.value = false
  }
}

async function copyUserId() {
  const id = String(form.user_no || '').trim()
  if (!id) return
  try {
    await navigator.clipboard.writeText(id)
    toast('账号 ID 已复制')
  } catch (_) {
    toast(`账号 ID：${id}`)
  }
}

function pickAvatar() {
  if (uploading.value) return
  fileInput.value?.click()
}

async function onFileChange(e) {
  const file = e.target.files?.[0]
  e.target.value = ''
  if (!file) return
  if (!/^image\//i.test(file.type || '')) {
    toast('请选择图片文件')
    return
  }
  if (file.size > 5 * 1024 * 1024) {
    toast('图片不能超过 5MB，请换一张')
    return
  }
  const preview = URL.createObjectURL(file)
  const prevAvatar = form.avatar
  form.avatar = preview
  uploading.value = true
  try {
    const fd = new FormData()
    fd.append('file', file)
    const data = await userApi.uploadAvatar(fd)
    form.avatar = data?.avatar || prevAvatar
    try { await auth.fetchProfile() } catch (_) {}
  } catch (err) {
    form.avatar = prevAvatar
    toast(err?.message || '头像上传失败，请重试')
  } finally {
    URL.revokeObjectURL(preview)
    uploading.value = false
  }
}

onBeforeUnmount(() => {
  unbindEditPull()
  resetEditPull()
  clearTimeout(toastTimer)
  clearTimeout(sheetCloseTimer)
  clearTimeout(suppressSheetClickTimer)
  window.removeEventListener('resize', onCropResize)
  if (cropSourceUrl) {
    URL.revokeObjectURL(cropSourceUrl)
    cropSourceUrl = ''
  }
})
</script>

<style scoped>
.edit-page {
  position: relative;
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  background: #171B24;
  color: #F5F5F7;
  overflow: hidden;
}
.edit-scroll { flex: 1; min-height: 0; overflow-y: auto; overflow-x: hidden; -webkit-overflow-scrolling: touch; overscroll-behavior-y: contain; scrollbar-width: none; }
.edit-scroll::-webkit-scrollbar { display: none; }
.edit-inner { padding: 0 0 calc(30px + env(safe-area-inset-bottom, 0px)); }

/* 顶部封面 */
.cover {
  position: relative;
  width: 100%;
  height: calc(50vw + var(--pull, 0px));
  max-height: calc(250px + var(--pull, 0px));
  border-radius: 0;
  overflow: hidden;
  background: linear-gradient(135deg, #243F63 0%, #2F5C86 42%, #6D4C7C 78%, #303754 100%);
}
.cover-img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.cover-bg {
  position: absolute;
  inset: -24px;
  background-size: cover;
  background-position: center;
  filter: blur(22px) saturate(1.15);
  transform: scale(1.16);
  opacity: .9;
}
.cover-shade {
  position: absolute;
  inset: 0;
  background: linear-gradient(180deg, rgba(15, 18, 28, .12) 0%, rgba(15, 18, 28, .18) 50%, rgba(23, 27, 36, .6) 100%);
}
.cover-top {
  position: relative;
  z-index: 2;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px;
}
.cover-back {
  width: 40px;
  height: 40px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: rgba(15, 17, 24, .4);
  backdrop-filter: blur(10px);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}
.cover-edit {
  height: 36px;
  padding: 0 14px;
  border: 0;
  border-radius: 18px;
  background: rgba(15, 17, 24, .4);
  backdrop-filter: blur(10px);
  color: #ffffff;
  font-size: 13px;
  font-family: inherit;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
}
.cover-edit:disabled { opacity: .65; cursor: default; }

/* 资料卡片 */
.profile-card {
  position: relative;
  margin-top: -28px;
  padding: 98px 0 10px;
  border-radius: 24px 24px 0 0;
  background: #1B202A;
  border-top: 1px solid rgba(255, 255, 255, .07);
  box-shadow: 0 -6px 24px rgba(0, 0, 0, .25);
}
.avatar-wrap {
  position: absolute;
  top: -30px;
  left: 50%;
  width: 116px;
  height: 116px;
  padding: 0;
  transform: translateX(-50%);
  border: 3px solid #272D3A;
  border-radius: 50%;
  box-sizing: border-box;
  background: #202530;
  overflow: hidden;
  box-shadow: 0 8px 24px rgba(0, 0, 0, .4);
  cursor: pointer;
  z-index: 3;
}
.avatar-wrap:disabled { cursor: default; }
.avatar-img { width: 100%; height: 100%; object-fit: cover; display: block; }
.avatar-fallback {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  background: linear-gradient(135deg, #FF7A8F, #FF2C55);
  color: #fff;
  font-size: 42px;
  font-weight: 700;
}
.avatar-overlay {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  background: linear-gradient(180deg, rgba(0, 0, 0, .14) 0%, rgba(0, 0, 0, .48) 100%);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  color: #ffffff;
}
.avatar-cam {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background: rgba(0, 0, 0, .3);
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.avatar-overlay-text {
  font-size: 11px;
  line-height: 14px;
  text-shadow: 0 1px 4px rgba(0, 0, 0, .55);
}
.completion {
  position: absolute;
  top: 12px;
  right: 14px;
  width: 90px;
}
.completion-track {
  height: 3px;
  border-radius: 999px;
  background: rgba(255, 255, 255, .14);
  overflow: hidden;
}
.completion-track i {
  display: block;
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, #FF8FA3, #FF2C55);
  transition: width .25s ease;
}
.completion-text {
  margin-top: 6px;
  font-size: 10px;
  line-height: 14px;
  color: #8B90A0;
  white-space: nowrap;
}
.completion-text b { color: #FF6B8A; font-weight: 600; }

.info-list { padding: 0 4px 0; }
.info-row {
  position: relative;
  width: 100%;
  height: 60px;
  padding: 0 12px;
  border: 0;
  background: transparent;
  display: flex;
  align-items: center;
  gap: 8px;
  text-align: left;
  color: #F5F5F7;
  font-family: inherit;
  cursor: pointer;
}
.info-row:active { background: rgba(255, 255, 255, .03); border-radius: 12px; }
.info-row + .info-row::before {
  content: '';
  position: absolute;
  top: 0;
  left: 12px;
  right: 12px;
  height: 0.5px;
  background: #262D3B;
}
.row-label { width: 76px; flex: none; font-size: 14px; color: #8B90A0; line-height: 20px; }
.row-value {
  flex: 1;
  min-width: 0;
  font-size: 15px;
  line-height: 21px;
  color: #F5F5F7;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.row-value.unset { color: #6F7585; }
.row-value.bio-value { font-size: 14px; }
.row-arrow { flex: none; margin-left: 4px; transform: rotate(180deg); }

.file-input { display: none; }

/* 封面裁剪 */
.crop-modal {
  position: absolute;
  inset: 0;
  z-index: 60;
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  padding-top: max(10px, env(safe-area-inset-top, 0px));
  background: #0C0E14;
  color: #F5F5F7;
}
.crop-head {
  flex: none;
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  gap: 8px;
  padding: 6px 12px 12px;
}
.crop-cancel {
  justify-self: start;
  height: 36px;
  padding: 0 8px;
  border: 0;
  background: transparent;
  color: #F5F5F7;
  font-size: 15px;
  font-family: inherit;
  cursor: pointer;
}
.crop-title { font-size: 16px; font-weight: 600; }
.crop-confirm {
  justify-self: end;
  height: 34px;
  padding: 0 16px;
  border: 0;
  border-radius: 17px;
  background: linear-gradient(135deg, #FF6B8A, #FF2C55);
  color: #ffffff;
  font-size: 14px;
  font-weight: 600;
  font-family: inherit;
  cursor: pointer;
}
.crop-cancel:disabled,
.crop-confirm:disabled { opacity: .55; cursor: default; }
.crop-body {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  justify-content: center;
  padding: 0 12px calc(22px + env(safe-area-inset-bottom, 0px));
}
.crop-viewport {
  position: relative;
  width: 100%;
  aspect-ratio: 4 / 2;
  overflow: hidden;
  border-radius: 10px;
  background: #000000;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  box-shadow: 0 0 0 1px rgba(255, 255, 255, .18), 0 12px 36px rgba(0, 0, 0, .4);
  cursor: grab;
}
.crop-viewport:active { cursor: grabbing; }
.crop-viewport::after {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 2;
  pointer-events: none;
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, .08);
  background:
    linear-gradient(to right, transparent calc(33.333% - .5px), rgba(255, 255, 255, .18) 33.333%, transparent calc(33.333% + .5px), transparent calc(66.666% - .5px), rgba(255, 255, 255, .18) 66.666%, transparent calc(66.666% + .5px)),
    linear-gradient(to bottom, transparent calc(33.333% - .5px), rgba(255, 255, 255, .18) 33.333%, transparent calc(33.333% + .5px), transparent calc(66.666% - .5px), rgba(255, 255, 255, .18) 66.666%, transparent calc(66.666% + .5px));
}
.crop-img {
  position: absolute;
  top: 0;
  left: 0;
  max-width: none;
  transform-origin: 0 0;
  will-change: transform;
  pointer-events: none;
  user-select: none;
  -webkit-user-drag: none;
}
.crop-hint {
  margin-top: 22px;
  text-align: center;
  font-size: 12px;
  line-height: 18px;
  color: #8B90A0;
}
.crop-zoom {
  margin-top: 20px;
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 0 6px;
  font-size: 12px;
  color: #9AA0AD;
}
.crop-zoom input[type="range"] {
  flex: 1;
  min-width: 0;
  height: 24px;
  accent-color: #FF6B8A;
}

/* 底部弹层 */
.sheet-mask { position: absolute; inset: 0; z-index: 40; background: rgba(0, 0, 0, .55); }
.sheet {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 41;
  max-height: 82%;
  overflow-y: auto;
  box-sizing: border-box;
  padding: 0 10px calc(16px + env(safe-area-inset-bottom, 0px));
  background: #1B202A;
  border-radius: 20px 20px 0 0;
  box-shadow: 0 -12px 40px rgba(0, 0, 0, .35);
  will-change: transform;
}
.sheet.dragging { transition: none !important; }
.sheet-handle {
  width: 36px;
  height: 4px;
  margin: 10px auto 0;
  border-radius: 999px;
  background: rgba(255, 255, 255, .22);
}
.sheet-title { padding: 14px 6px 12px; font-size: 13px; color: #9AA0AD; line-height: 18px; }
.sheet-options {
  border-radius: 14px;
  overflow: hidden;
  background: #202530;
  border: 1px solid rgba(255, 255, 255, .06);
}
.sheet-option {
  position: relative;
  width: 100%;
  min-height: 56px;
  box-sizing: border-box;
  padding: 12px 16px;
  border: 0;
  background: transparent;
  display: flex;
  align-items: center;
  gap: 12px;
  text-align: left;
  color: #F5F5F7;
  font-family: inherit;
  cursor: pointer;
}
.sheet-option:active { background: rgba(255, 255, 255, .04); }
.sheet-option + .sheet-option::before {
  content: '';
  position: absolute;
  top: 0;
  left: 16px;
  right: 16px;
  height: 0.5px;
  background: #2C3444;
}
.sheet-option-text { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.sheet-option-label { font-size: 15px; line-height: 21px; }
.sheet-option-hint { margin-top: 2px; font-size: 12px; color: #8B90A0; line-height: 1.4; }
.sheet-check {
  width: 22px;
  height: 22px;
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: #FF6B8A;
  opacity: 0;
}
.sheet-option.picked .sheet-check { opacity: 1; }
.sheet-editor { padding: 0 0 2px; }
.sheet-input,
.sheet-textarea {
  display: block;
  width: 100%;
  box-sizing: border-box;
  background: #202530;
  border: 1px solid rgba(255, 255, 255, .08);
  border-radius: 14px;
  color: #F5F5F7;
  font-family: inherit;
  font-size: 15px;
  outline: none;
}
.sheet-input { height: 52px; padding: 0 16px; }
.sheet-textarea { height: 118px; padding: 14px 16px; line-height: 22px; resize: none; }
.sheet-input::placeholder,
.sheet-textarea::placeholder { color: #6F7585; }
.sheet-input:focus,
.sheet-textarea:focus { border-color: #FF6B8A; }
.sheet-count { margin-top: 6px; text-align: right; font-size: 11px; color: #6F7585; line-height: 15px; }
.sheet-error { margin-top: 10px; font-size: 12px; color: #FF5A78; line-height: 17px; }
.sheet-save {
  display: block;
  width: 100%;
  height: 48px;
  margin-top: 14px;
  border: 0;
  border-radius: 24px;
  background: linear-gradient(135deg, #FF6B8A, #FF2C55);
  color: #ffffff;
  font-size: 15px;
  font-weight: 600;
  font-family: inherit;
  cursor: pointer;
}
.sheet-save:disabled { opacity: .6; }

.toast {
  position: absolute;
  left: 50%;
  bottom: 60px;
  transform: translateX(-50%);
  z-index: 70;
  max-width: 80%;
  padding: 9px 16px;
  border-radius: 20px;
  background: rgba(0, 0, 0, .78);
  color: #ffffff;
  font-size: 13px;
  white-space: nowrap;
}
.fade-enter-active, .fade-leave-active { transition: opacity .22s ease; }
.fade-enter-from, .fade-leave-to { opacity: 0; }
.sheet-enter-active, .sheet-leave-active { transition: transform .28s cubic-bezier(.22, .8, .26, 1); }
.sheet-enter-from, .sheet-leave-to { transform: translateY(100%); }
</style>