<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { serviceApi, videoApi, reportApi } from '@/api'
import { useAuthStore } from '@/stores/auth'
import { useRoute } from 'vue-router'
import iconLink from '@/assets/icons/share/link.svg'
import iconDislike from '@/assets/icons/share/dislike.png'
import iconFeedback from '@/assets/icons/share/feedback.webp'
import iconWarning from '@/assets/icons/share/warring.png'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  videoId: { type: [String, Number], default: '' },
  title: { type: String, default: '' },
  url: { type: String, default: '' }
})
const emit = defineEmits(['update:modelValue', 'close', 'notify', 'shared', 'dislike'])

const auth = useAuthStore()
const route = useRoute()

const panelEl = ref(null)
const dragging = ref(false)
const dragState = { active: false, startY: 0, startTime: 0, moveY: 0 }
let dragCloseTimer = null

const feedbackOpen = ref(false)
const feedbackType = ref('')
const feedbackDesc = ref('')
const reportOpen = ref(false)
const reportReason = ref('')
const reportDesc = ref('')
const submitting = ref(false)

const FEEDBACK_OPTIONS = [
  '网络正常无法播放视频',
  '视频画面正常没声音',
  '播放几秒/中途卡顿',
  '画面内容不全',
  '播放过程中闪退回桌面',
  '画面模糊不清晰',
  '视频播放其他问题或建议'
]
const REPORT_OPTIONS = ['色情低俗', '违法违规', '侵权抄袭', '垃圾广告', '其他']

const canFeedbackSubmit = computed(() => {
  if (!feedbackType.value) return false
  if (feedbackType.value === FEEDBACK_OPTIONS[6]) return !!feedbackDesc.value.trim()
  return true
})
const canReportSubmit = computed(() => {
  if (!reportReason.value) return false
  if (reportReason.value === '其他') return !!reportDesc.value.trim()
  return true
})

watch(() => props.modelValue, (open) => {
  clearTimeout(dragCloseTimer)
  dragState.active = false
  dragging.value = false
  dragState.moveY = 0
  if (open) {
    nextTick(() => {
      if (panelEl.value) {
        panelEl.value.style.transition = ''
        panelEl.value.style.transform = ''
      }
    })
  } else if (panelEl.value) {
    panelEl.value.style.transition = ''
    panelEl.value.style.transform = ''
  }
})

function notify(msg) {
  if (msg) emit('notify', msg)
}

function close() {
  clearTimeout(dragCloseTimer)
  dragState.active = false
  dragging.value = false
  if (panelEl.value) {
    panelEl.value.style.transition = ''
    panelEl.value.style.transform = ''
  }
  emit('update:modelValue', false)
  emit('close')
}

watch(() => route.fullPath, () => {
  if (props.modelValue || feedbackOpen.value || reportOpen.value) {
    close()
    feedbackOpen.value = false
    reportOpen.value = false
  }
})

/* ---------- 下拉关闭（同参考项目 FromBottomDialog：超过面板半高关闭，否则回弹） ---------- */
function onDragStart(e) {
  if (!props.modelValue) return
  const t = e.touches?.[0]
  if (!t) return
  clearTimeout(dragCloseTimer)
  dragState.active = true
  dragState.startY = t.clientY
  dragState.startTime = Date.now()
  dragState.moveY = 0
  dragging.value = true
  if (panelEl.value) panelEl.value.style.transition = 'none'
}
function onDragMove(e) {
  if (!dragState.active) return
  const t = e.touches?.[0]
  if (!t) return
  const dy = t.clientY - dragState.startY
  if (dy > 0) {
    if (e.cancelable) e.preventDefault()
    dragState.moveY = dy
    if (panelEl.value) panelEl.value.style.transform = `translate3d(0, ${dy}px, 0)`
  } else {
    dragState.moveY = 0
    if (panelEl.value) panelEl.value.style.transform = 'translate3d(0, 0, 0)'
  }
}
function onDragEnd() {
  if (!dragState.active) return
  dragState.active = false
  dragging.value = false
  const el = panelEl.value
  if (!el) return
  el.style.transition = 'transform 250ms ease'
  if (Date.now() - dragState.startTime < 150 && Math.abs(dragState.moveY) < 30) {
    el.style.transform = 'translate3d(0, 0, 0)'
    dragState.moveY = 0
    return
  }
  if (Math.abs(dragState.moveY) > el.clientHeight / 2) {
    el.style.transform = 'translate3d(0, 100%, 0)'
    dragState.moveY = 0
    dragCloseTimer = setTimeout(() => {
      if (props.modelValue) {
        emit('update:modelValue', false)
        emit('close')
      }
    }, 250)
  } else {
    el.style.transform = 'translate3d(0, 0, 0)'
    dragState.moveY = 0
  }
}

/* ---------- 复制链接 ---------- */
function fallbackCopy(text) {
  const ta = document.createElement('textarea')
  ta.value = text
  ta.setAttribute('readonly', '')
  ta.style.position = 'fixed'
  ta.style.left = '-9999px'
  ta.style.top = '0'
  document.body.appendChild(ta)
  ta.focus()
  ta.select()
  let ok = false
  try { ok = document.execCommand('copy') } catch (_) { ok = false }
  document.body.removeChild(ta)
  return ok
}

async function copyLink() {
  const link = props.url || `${window.location.origin}/play/${props.videoId}`
  let ok = false
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(link)
      ok = true
    }
  } catch (_) { ok = false }
  if (!ok) ok = fallbackCopy(link)
  close()
  if (ok) emit('shared')
  notify(ok ? '复制成功' : '复制失败，请手动复制链接')
}

/* ---------- 不感兴趣 ---------- */
function chooseDislike() {
  const id = props.videoId
  close()
  if (id) videoApi.dislike(id).catch(() => {})
  notify('将减少此类内容')
  emit('dislike', id)
}

/* ---------- 播放反馈 ---------- */
function openFeedback() {
  emit('update:modelValue', false)
  feedbackType.value = ''
  feedbackDesc.value = ''
  feedbackOpen.value = true
}
function closeFeedback() {
  if (submitting.value) return
  feedbackOpen.value = false
}
async function submitFeedback() {
  if (!canFeedbackSubmit.value || submitting.value) return
  if (!auth.isLogin) {
    notify('请先登录后再提交反馈')
    return
  }
  const desc = feedbackDesc.value.trim()
  const content = `播放反馈：${feedbackType.value}${desc ? '；' + desc : ''}（视频ID：${props.videoId}）`
  submitting.value = true
  try {
    await serviceApi.feedback({ content })
    feedbackOpen.value = false
    notify('感谢你的反馈，我们会尽快处理')
  } catch (e) {
    notify(e?.message || '提交失败，请稍后重试')
  } finally {
    submitting.value = false
  }
}

/* ---------- 举报 ---------- */
function openReport() {
  emit('update:modelValue', false)
  reportReason.value = ''
  reportDesc.value = ''
  reportOpen.value = true
}
function closeReport() {
  if (submitting.value) return
  reportOpen.value = false
}
async function submitReport() {
  if (!canReportSubmit.value || submitting.value) return
  if (!auth.isLogin) {
    notify('请先登录后再举报')
    return
  }
  const desc = reportDesc.value.trim()
  const reason = reportReason.value === '其他'
    ? desc
    : (desc ? `${reportReason.value}：${desc}` : reportReason.value)
  submitting.value = true
  try {
    await reportApi.submit({ target_type: 'video', target_id: String(props.videoId), reason })
    reportOpen.value = false
    notify('举报已提交')
  } catch (e) {
    notify(e?.message || '举报失败，请稍后重试')
  } finally {
    submitting.value = false
  }
}

function closeDialog() {
  if (submitting.value) return
  feedbackOpen.value = false
  reportOpen.value = false
}
</script>

<template>
  <Teleport to="body">
    <div v-if="modelValue || feedbackOpen || reportOpen" class="share-layer">
      <Transition name="fade">
        <div v-if="modelValue" class="share-mask" @click="close"></div>
      </Transition>

      <Transition name="sheet">
        <section
          v-if="modelValue"
          ref="panelEl"
          class="share-panel"
          :class="{ dragging }"
          role="dialog"
          aria-modal="true"
          @touchstart.passive="onDragStart"
          @touchmove="onDragMove"
          @touchend="onDragEnd"
          @touchcancel="onDragEnd"
        >
          <div class="share-title">
            <span>分享给朋友</span>
            <button class="share-close" type="button" aria-label="关闭" @click.stop="close">
              <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </div>
          <div class="share-options">
            <button class="share-option" type="button" @click.stop="copyLink">
              <span class="opt-icon"><img class="opt-link" :src="iconLink" alt="" /></span>
              <span class="opt-label">复制链接</span>
            </button>
            <button class="share-option" type="button" @click.stop="chooseDislike">
              <span class="opt-icon"><img :src="iconDislike" alt="" /></span>
              <span class="opt-label">不感兴趣</span>
            </button>
            <button class="share-option" type="button" @click.stop="openFeedback">
              <span class="opt-icon"><img :src="iconFeedback" alt="" /></span>
              <span class="opt-label">播放反馈</span>
            </button>
            <button class="share-option" type="button" @click.stop="openReport">
              <span class="opt-icon"><img :src="iconWarning" alt="" /></span>
              <span class="opt-label">举报</span>
            </button>
          </div>
        </section>
      </Transition>

      <!-- 播放反馈 / 举报 弹窗 -->
      <Transition name="fade">
        <div v-if="feedbackOpen || reportOpen" class="share-dialog-mask" @click.self="closeDialog">
          <div v-if="feedbackOpen" class="share-dialog" role="dialog" aria-modal="true">
            <h3>播放反馈</h3>
            <p class="dialog-hint">请选择要反馈的问题</p>
            <div class="feedback-list">
              <label v-for="opt in FEEDBACK_OPTIONS" :key="opt" class="feedback-row" :class="{ active: feedbackType === opt }">
                <input v-model="feedbackType" type="radio" name="play-feedback" :value="opt" />
                <span class="radio-dot"></span>
                <span class="feedback-text">{{ opt }}</span>
              </label>
            </div>
            <textarea
              v-if="feedbackType === FEEDBACK_OPTIONS[6]"
              v-model="feedbackDesc"
              class="dialog-textarea"
              maxlength="300"
              placeholder="详细输入内容"
            ></textarea>
            <div class="dialog-actions">
              <button class="dialog-btn secondary" type="button" @click="closeFeedback">取消</button>
              <button class="dialog-btn primary" type="button" :disabled="!canFeedbackSubmit || submitting" @click="submitFeedback">
                {{ submitting ? '提交中…' : '提交' }}
              </button>
            </div>
          </div>

          <div v-else class="share-dialog" role="dialog" aria-modal="true">
            <h3>举报</h3>
            <p class="dialog-hint">请选择举报理由</p>
            <div class="report-options">
              <button
                v-for="opt in REPORT_OPTIONS"
                :key="opt"
                class="report-chip"
                :class="{ active: reportReason === opt }"
                type="button"
                @click="reportReason = opt"
              >{{ opt }}</button>
            </div>
            <textarea
              v-model="reportDesc"
              class="dialog-textarea"
              maxlength="200"
              :placeholder="reportReason === '其他' ? '请填写举报理由' : '补充说明（选填）'"
            ></textarea>
            <div class="dialog-actions">
              <button class="dialog-btn secondary" type="button" @click="closeReport">取消</button>
              <button class="dialog-btn primary" type="button" :disabled="!canReportSubmit || submitting" @click="submitReport">
                {{ submitting ? '提交中…' : '提交' }}
              </button>
            </div>
          </div>
        </div>
      </Transition>
    </div>
  </Teleport>
</template>

<style scoped>
.share-layer {
  position: fixed;
  left: 50%;
  top: 0;
  bottom: 0;
  transform: translateX(-50%);
  width: 100%;
  max-width: 500px;
  height: 100dvh;
  z-index: 9500;
  pointer-events: none;
}
.share-mask {
  position: absolute;
  inset: 0;
  background: rgba(0, 0, 0, 0.25);
  pointer-events: auto;
}
.share-panel {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  background: #262626;
  border-radius: 15px 15px 0 0;
  color: #fff;
  padding: 12px 0 26px;
  box-sizing: border-box;
  pointer-events: auto;
  transform: translate3d(0, 0, 0);
  transition: transform 250ms ease;
  will-change: transform;
  box-shadow: 0 -8px 28px rgba(0, 0, 0, 0.32);
}
.share-panel.dragging { transition: none; }
.share-title {
  padding: 2px 20px 12px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 14px;
  line-height: 22px;
  color: #fff;
}
.share-close {
  width: 26px;
  height: 26px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: rgba(58, 58, 70, 0.4);
  color: #fff;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}
.share-options {
  display: flex;
  align-items: flex-start;
  justify-content: center;
  gap: 26px;
  padding: 8px 20px 4px;
}
.share-option {
  width: 58px;
  padding: 0;
  border: 0;
  background: transparent;
  color: #fff;
  display: flex;
  flex-direction: column;
  align-items: center;
  cursor: pointer;
}
.opt-icon {
  width: 58px;
  height: 58px;
  border-radius: 50%;
  background: #333;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.opt-icon img {
  width: 30px;
  height: 30px;
  object-fit: contain;
  display: block;
}
.opt-icon .opt-link {
  width: 26px;
  height: 26px;
  color: #cdcdcd;
  filter: brightness(0) invert(0.8);
}
.opt-label {
  margin-top: 8px;
  font-size: 10px;
  line-height: 14px;
  white-space: nowrap;
  color: rgba(255, 255, 255, 0.92);
}

/* 反馈/举报弹窗 */
.share-dialog-mask {
  position: absolute;
  inset: 0;
  z-index: 20;
  background: rgba(0, 0, 0, 0.58);
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: auto;
}
.share-dialog {
  width: 320px;
  max-width: calc(100% - 36px);
  max-height: 78dvh;
  overflow-y: auto;
  box-sizing: border-box;
  padding: 20px 18px 16px;
  border-radius: 20px;
  background: #1B202A;
  border: 1px solid #2C3444;
  color: #F5F5F7;
  scrollbar-width: none;
}
.share-dialog::-webkit-scrollbar { display: none; }
.share-dialog h3 { margin: 0 0 8px; font-size: 17px; text-align: center; }
.dialog-hint { margin: 0 0 12px; font-size: 12px; color: #B8B8C0; text-align: center; }
.feedback-list { display: flex; flex-direction: column; gap: 4px; }
.feedback-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 4px;
  border-radius: 10px;
  font-size: 14px;
  color: #F5F5F7;
  cursor: pointer;
}
.feedback-row input { position: absolute; opacity: 0; pointer-events: none; }
.radio-dot {
  width: 17px;
  height: 17px;
  flex: 0 0 17px;
  border-radius: 50%;
  border: 1.5px solid #7A7A85;
  box-sizing: border-box;
  position: relative;
}
.feedback-row.active .radio-dot { border-color: #FF2C55; }
.feedback-row.active .radio-dot::after {
  content: '';
  position: absolute;
  inset: 3px;
  border-radius: 50%;
  background: #FF2C55;
}
.feedback-row.active .feedback-text { color: #FF2C55; }
.report-options { display: flex; flex-wrap: wrap; gap: 8px; }
.report-chip {
  padding: 7px 14px;
  border-radius: 999px;
  border: 1px solid #2C3444;
  background: #202530;
  color: #B8B8C0;
  font-size: 13px;
  cursor: pointer;
}
.report-chip.active {
  border-color: #FF2C55;
  background: rgba(255, 44, 85, 0.14);
  color: #FF2C55;
}
.dialog-textarea {
  width: 100%;
  height: 86px;
  margin-top: 12px;
  padding: 10px 12px;
  box-sizing: border-box;
  border-radius: 12px;
  border: 1px solid #2C3444;
  background: #202530;
  color: #F5F5F7;
  font-size: 14px;
  line-height: 20px;
  resize: none;
  outline: none;
}
.dialog-textarea::placeholder { color: #7A7A85; }
.dialog-actions { display: flex; gap: 10px; margin-top: 16px; }
.dialog-btn {
  flex: 1;
  height: 42px;
  border-radius: 21px;
  border: 0;
  font-size: 14px;
  font-weight: 700;
  cursor: pointer;
}
.dialog-btn.secondary { background: #202530; border: 1px solid #2C3444; color: #B8B8C0; }
.dialog-btn.primary { background: linear-gradient(135deg, #FF7A8F, #FF4D6D 50%, #FF2C55); color: #fff; }
.dialog-btn.primary:disabled { opacity: 0.45; cursor: default; }

.fade-enter-active, .fade-leave-active { transition: opacity 0.2s ease; }
.fade-enter-from, .fade-leave-to { opacity: 0; }
.sheet-enter-active, .sheet-leave-active { transition: transform 0.25s ease; }
.sheet-enter-from, .sheet-leave-to { transform: translate3d(0, 101%, 0); }
</style>