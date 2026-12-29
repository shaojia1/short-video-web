<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { videoApi, welfareApi } from '@/api'
import { useAuthStore } from '@/stores/auth'
import { useRoute } from 'vue-router'
import { assetUrl } from '@/utils/request'
import iconLike from '@/assets/icons/comment/comment-like.svg'
import iconLiked from '@/assets/icons/comment/comment-liked.svg'
import iconUp from '@/assets/icons/comment/up.png'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  videoId: { type: [String, Number], default: '' },
  kind: { type: String, default: 'video' }
})
const emit = defineEmits(['update:modelValue', 'close', 'notify', 'countChange', 'dragMove', 'dragEnd', 'expandChange'])

const auth = useAuthStore()
const route = useRoute()

const list = ref([])
const total = ref(0)
const page = ref(1)
const hasMore = ref(true)
const loading = ref(false)
const loadingMore = ref(false)
const error = ref('')
const input = ref('')
const sending = ref(false)
const bodyEl = ref(null)
const panelEl = ref(null)
const inputEl = ref(null)
const expanded = ref(false)
const dragging = ref(false)
const dragClosing = ref(false)
const toast = ref('')
let toastTimer = null
const dragState = { active: false, startY: 0, startTime: 0, moveY: 0 }
let dragCloseTimer = null
let fetchSeq = 0
const likeBusyIds = new Set()

const titleText = computed(() => `${total.value}条评论`)
const commentOpen = computed(() => auth.commentOpen)

watch(() => props.modelValue, (open) => {
  clearTimeout(dragCloseTimer)
  dragState.active = false
  dragging.value = false
  dragState.moveY = 0
  if (open) {
    dragClosing.value = false
    input.value = ''
    error.value = ''
    expanded.value = false
    emit('expandChange', false)
    fetchComments(true)
    nextTick(() => {
      if (panelEl.value) {
        panelEl.value.style.transition = ''
        panelEl.value.style.transform = ''
      }
    })
  } else {
    fetchSeq += 1
    loading.value = false
    loadingMore.value = false
    // 参考 douyin FromBottomDialog：关闭时不重置面板内联 transform，交给离场动画从当前位置收尾
    list.value = []
    total.value = 0
    page.value = 1
    hasMore.value = true
    error.value = ''
    input.value = ''
  }
})

watch(() => [props.videoId, props.kind], () => {
  if (props.modelValue) fetchComments(true)
})

function showToast(msg) {
  if (!msg) return
  toast.value = msg
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toast.value = '' }, 2200)
}

function formatTime(raw) {
  if (raw === undefined || raw === null || raw === '') return ''
  let ms = NaN
  if (typeof raw === 'number') {
    ms = raw < 1e12 ? raw * 1000 : raw
  } else {
    const text = String(raw).trim()
    if (!text) return ''
    if (/^\d+$/.test(text)) {
      const n = Number(text)
      ms = n < 1e12 ? n * 1000 : n
    } else {
      ms = new Date(text.replace(' ', 'T')).getTime()
    }
  }
  if (!isFinite(ms)) return ''
  const diff = Date.now() - ms
  if (diff < 60 * 1000) return '刚刚'
  if (diff < 60 * 60 * 1000) return `${Math.floor(diff / (60 * 1000))}分钟前`
  if (diff < 24 * 60 * 60 * 1000) return `${Math.floor(diff / (60 * 60 * 1000))}小时前`
  if (diff < 2 * 24 * 60 * 60 * 1000) return '1天前'
  if (diff < 3 * 24 * 60 * 60 * 1000) return '2天前'
  if (diff < 4 * 24 * 60 * 60 * 1000) return '3天前'
  const date = new Date(ms)
  const now = new Date()
  if (date.getFullYear() === now.getFullYear()) return `${date.getMonth() + 1}-${date.getDate()}`
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`
}

function nowText() {
  const d = new Date()
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}

function mapComment(raw) {
  const author = raw.author || {}
  const nickname = author.nickname || raw.nickname || '用户'
  return {
    id: raw.id,
    content: raw.content || '',
    likeCount: Number(raw.like_count ?? raw.digg_count ?? 0) || 0,
    liked: raw.liked === true || Number(raw.liked) === 1,
    createTime: raw.create_time || raw.createTime || '',
    timeText: formatTime(raw.create_time || raw.createTime || ''),
    nickname,
    avatar: author.avatar || raw.avatar || '',
    avatarUrl: assetUrl(author.avatar || raw.avatar || ''),
    letter: nickname.trim().slice(0, 1) || '用',
    authorId: author.id || 0
  }
}

async function fetchComments(reset = false) {
  if (!props.videoId) return
  if (!reset && (loadingMore.value || loading.value || !hasMore.value)) return
  const reqSeq = ++fetchSeq
  if (reset) {
    loading.value = true
    loadingMore.value = false
    page.value = 1
    hasMore.value = true
    error.value = ''
  } else {
    loadingMore.value = true
  }
  const reqPage = reset ? 1 : page.value
  try {
    const params = { page: reqPage, limit: 20 }
    const data = props.kind === 'video'
      ? await videoApi.comments(props.videoId, params)
      : await welfareApi.comments(props.kind, props.videoId, params)
    if (reqSeq !== fetchSeq) return
    const rows = Array.isArray(data?.list) ? data.list : []
    const mapped = rows.map(mapComment)
    if (reset) {
      list.value = mapped
      total.value = Number(data?.total ?? mapped.length) || 0
      emit('countChange', total.value)
    } else {
      const exist = new Set(list.value.map(x => x.id))
      const next = mapped.filter(x => !exist.has(x.id))
      list.value = list.value.concat(next)
      if (data?.total !== undefined) total.value = Number(data.total) || list.value.length
    }
    const respPage = Number(data?.page) || reqPage
    page.value = respPage + 1
    const more = data?.has_more ?? data?.hasMore
    if (typeof more === 'boolean') hasMore.value = more
    else if (data?.total !== undefined) hasMore.value = list.value.length < Number(data.total)
    else hasMore.value = rows.length >= 20
    if (!rows.length) hasMore.value = false
    error.value = ''
    if (reset) nextTick(() => { if (bodyEl.value) bodyEl.value.scrollTop = 0 })
  } catch (e) {
    if (reqSeq !== fetchSeq) return
    if (reset) error.value = e?.message || '评论加载失败，请稍后重试'
    else showToast(e?.message || '加载更多失败')
  } finally {
    if (reqSeq === fetchSeq) {
      loading.value = false
      loadingMore.value = false
    }
  }
}

function onScroll() {
  const el = bodyEl.value
  if (!el) return
  if (el.scrollTop + el.clientHeight >= el.scrollHeight - 80) fetchComments(false)
}

async function toggleCommentLike(row) {
  if (!auth.isLogin) {
    showToast('请先登录后再点赞')
    return
  }
  const id = Number(row.id)
  if (!id || likeBusyIds.has(id)) return
  const prevLiked = !!row.liked
  const prevCount = Number(row.likeCount) || 0
  const next = !prevLiked
  // 乐观更新：先变状态与数字，再上报服务器
  row.liked = next
  row.likeCount = Math.max(0, prevCount + (next ? 1 : -1))
  likeBusyIds.add(id)
  try {
    const res = props.kind === 'video'
      ? (next ? await videoApi.commentLike(id) : await videoApi.commentUnlike(id))
      : (next ? await welfareApi.commentLike(id) : await welfareApi.commentUnlike(id))
    const cur = list.value.find(x => Number(x.id) === id)
    if (cur) {
      if (res && res.liked !== undefined) cur.liked = res.liked === true || Number(res.liked) === 1
      if (res && res.like_count !== undefined) cur.likeCount = Math.max(0, Number(res.like_count) || 0)
    }
  } catch (e) {
    const cur = list.value.find(x => Number(x.id) === id)
    if (cur) {
      cur.liked = prevLiked
      cur.likeCount = prevCount
    }
    showToast(e?.message || '操作失败，请重试')
  } finally {
    likeBusyIds.delete(id)
  }
}

function replyTo(row) {
  input.value = `回复 @${row.nickname}：`
  nextTick(() => {
    if (inputEl.value) {
      inputEl.value.focus()
      const len = input.value.length
      try { inputEl.value.setSelectionRange(len, len) } catch (_) {}
    }
  })
}

function toggleExpand() {
  expanded.value = !expanded.value
  emit('expandChange', expanded.value)
}

async function send() {
  const content = input.value.trim()
  if (!content || sending.value) return
  if (!commentOpen.value) {
    showToast('评论功能已关闭')
    return
  }
  if (!auth.isLogin) {
    showToast('请先登录后再评论')
    emit('notify', '请先登录后再评论')
    return
  }
  sending.value = true
  try {
    const res = props.kind === 'video'
      ? await videoApi.comment(props.videoId, { content })
      : await welfareApi.comment(props.kind, props.videoId, { content })
    const status = Number(res?.status ?? 1)
    if (status === 1) {
      const u = auth.user || {}
      const nickname = u.nickname || u.username || '我'
      const avatar = u.avatar || ''
      list.value.unshift({
        id: res?.id || `local-${Date.now()}`,
        content,
        likeCount: 0,
        liked: false,
        createTime: nowText(),
        timeText: '刚刚',
        nickname,
        avatar,
        avatarUrl: assetUrl(avatar),
        letter: nickname.trim().slice(0, 1) || '我',
        authorId: u.id || 0
      })
      total.value += 1
      emit('countChange', total.value)
      showToast('评论已发表')
    } else {
      showToast('评论已提交，等待审核')
    }
    input.value = ''
    nextTick(() => { if (bodyEl.value) bodyEl.value.scrollTop = 0 })
  } catch (e) {
    showToast(e?.message || '评论发送失败，请稍后重试')
  } finally {
    sending.value = false
  }
}

function close() {
  clearTimeout(dragCloseTimer)
  dragState.active = false
  dragging.value = false
  dragClosing.value = false
  if (panelEl.value) {
    panelEl.value.style.transition = ''
    panelEl.value.style.transform = ''
  }
  emit('update:modelValue', false)
  emit('close')
}

watch(() => route.fullPath, () => {
  if (props.modelValue) close()
})

/* 手指下拉关闭：参考 douyin FromBottomDialog，仅当列表滚动到顶部时响应 */
function onDragStart(e) {
  if (!props.modelValue) return
  if (bodyEl.value && bodyEl.value.scrollTop > 0) return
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
  if (bodyEl.value && bodyEl.value.scrollTop > 0) return
  const t = e.touches?.[0]
  if (!t) return
  const dy = t.clientY - dragState.startY
  if (dy > 0) {
    if (e.cancelable) e.preventDefault()
    dragState.moveY = dy
    if (panelEl.value) panelEl.value.style.transform = `translate3d(0, ${dy}px, 0)`
    emit('dragMove', dy)
  } else {
    dragState.moveY = 0
    if (panelEl.value) panelEl.value.style.transform = 'translate3d(0, 0, 0)'
    emit('dragMove', 0)
  }
}
function onDragEnd() {
  if (!dragState.active) return
  dragState.active = false
  dragging.value = false
  const el = panelEl.value
  if (!el) {
    emit('dragEnd', { isClose: false })
    return
  }
  el.style.transition = 'transform 250ms ease'
  if (Date.now() - dragState.startTime < 150 && Math.abs(dragState.moveY) < 30) {
    el.style.transform = 'translate3d(0, 0, 0)'
    dragState.moveY = 0
    emit('dragEnd', { isClose: false })
    return
  }
  const willClose = Math.abs(dragState.moveY) > el.clientHeight / 2
  emit('dragEnd', { isClose: willClose })
  if (willClose) {
    el.style.transform = 'translate3d(0, 100%, 0)'
    dragState.moveY = 0
    dragCloseTimer = setTimeout(() => {
      if (props.modelValue) {
        // 面板已滑到 100%，这里只发关闭，保留内联 transform，避免闪回
        emit('update:modelValue', false)
        emit('close')
      }
    }, 250)
  } else {
    el.style.transform = 'translate3d(0, 0, 0)'
    dragState.moveY = 0
  }
}

onBeforeUnmount(() => {
  clearTimeout(toastTimer)
  clearTimeout(dragCloseTimer)
})
</script>

<template>
  <Teleport to="body">
    <div class="comment-layer" :class="{ open: modelValue }">
      <Transition name="fade">
        <div v-if="modelValue" class="comment-mask" @click="close"></div>
      </Transition>

      <Transition name="sheet">
        <section
          v-if="modelValue"
          ref="panelEl"
          class="comment-panel"
          :class="{ dragging, closing: dragClosing, expanded }"
          role="dialog"
          aria-modal="true"
          @touchstart.passive="onDragStart"
          @touchmove="onDragMove"
          @touchend="onDragEnd"
          @touchcancel="onDragEnd"
        >
          <header class="comment-header">
            <div class="comment-title">{{ titleText }}</div>
            <div class="comment-actions">
              <button class="icon-circle" type="button" :aria-label="expanded ? '还原' : '放大'" @click.stop="toggleExpand">
                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                  <path v-if="!expanded" d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M8 21H5a2 2 0 0 1-2-2v-3" />
                  <path v-else d="M8 8H3V5M16 8h5V5M21 16v3h-5M8 21H3v-3" />
                </svg>
              </button>
              <button class="icon-circle close" type="button" aria-label="关闭" @click="close">
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round">
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              </button>
            </div>
          </header>

          <div ref="bodyEl" class="comment-body" @scroll="onScroll">
            <div v-if="loading" class="comment-state">
              <span class="comment-spinner"></span>
            </div>
            <div v-else-if="error" class="comment-state">
              <p>{{ error }}</p>
              <button class="retry-btn" type="button" @click="fetchComments(true)">重新加载</button>
            </div>
            <div v-else-if="!list.length" class="comment-state">
              <p>还没有评论，来抢沙发</p>
            </div>
            <div v-else class="comment-list">
              <div v-for="row in list" :key="row.id" class="comment-item">
                <img v-if="row.avatarUrl" class="comment-avatar" :src="row.avatarUrl" alt="" />
                <span v-else class="comment-avatar fallback">{{ row.letter }}</span>
                <div class="comment-main">
                  <div class="comment-name">{{ row.nickname }}</div>
                  <div class="comment-detail">{{ row.content }}</div>
                  <div class="comment-meta">
                    <div class="meta-left">
                      <span class="comment-time">{{ row.timeText }}</span>
                      <button class="comment-reply" type="button" @click="replyTo(row)">回复</button>
                    </div>
                    <button class="comment-like" :class="{ loved: row.liked }" type="button" @click="toggleCommentLike(row)">
                      <img class="like-img" :src="row.liked ? iconLiked : iconLike" alt="" />
                      <span v-if="row.likeCount">{{ row.likeCount }}</span>
                    </button>
                  </div>
                </div>
              </div>
              <div v-if="loadingMore" class="load-more"><span class="comment-spinner small"></span></div>
              <div v-else-if="!hasMore && list.length" class="no-more">没有更多评论了</div>
            </div>
          </div>

          <div v-if="commentOpen" class="input-toolbar">
            <div class="input-wrapper">
              <input
                ref="inputEl"
                v-model="input"
                class="comment-input"
                type="text"
                maxlength="500"
                placeholder="善语结善缘，恶言伤人心"
                @keyup.enter="send"
              />
            </div>
            <img v-if="input.trim()" class="send-img" :class="{ sending }" :src="iconUp" alt="发送" @click="send" />
          </div>
          <div v-else class="comment-closed-tip">评论已关闭</div>
        </section>
      </Transition>

      <Transition name="fade">
        <div v-if="toast" class="comment-toast">{{ toast }}</div>
      </Transition>
    </div>
  </Teleport>
</template>

<style scoped>
.comment-layer:not(.open) .comment-mask,
.comment-layer:not(.open) .comment-panel {
  pointer-events: none !important;
}
.comment-layer {
  position: fixed;
  left: 50%;
  top: 0;
  bottom: 0;
  transform: translateX(-50%);
  width: 100%;
  max-width: 500px;
  height: 100dvh;
  z-index: 9000;
  pointer-events: none;
}
.comment-mask {
  position: absolute;
  inset: 0;
  background: rgba(0, 0, 0, 0.25);
  pointer-events: auto;
}
.comment-panel {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 70vh;
  height: 70dvh;
  background: #fff;
  border-radius: 15px 15px 0 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  color: #111;
  pointer-events: auto;
  transform: translate3d(0, 0, 0);
  transition: transform 250ms ease;
  will-change: transform;
}
.comment-panel.dragging { transition: none; }
.comment-panel.closing { transition: none !important; transform: translate3d(0, 101%, 0) !important; }
.comment-header {
  position: relative;
  height: 40px;
  flex-shrink: 0;
  padding: 0 15px;
  background: #fff;
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.comment-title {
  position: absolute;
  left: 0;
  right: 0;
  text-align: center;
  font-size: 12px;
  font-weight: 700;
  color: #111;
  pointer-events: none;
}
.comment-actions {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 12px;
  position: relative;
  z-index: 2;
}
.icon-circle {
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: rgb(242, 242, 242);
  color: #000;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}
.comment-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: none;
}
.comment-body::-webkit-scrollbar { display: none; }
.comment-list {
  padding: 6px 0 20px;
}
.comment-item {
  display: flex;
  padding: 5px 0;
  width: 100%;
}
.comment-item:active { background: rgba(83, 83, 83, 0.13); }
.comment-avatar {
  margin: 0 10px 0 15px;
  width: 37px;
  height: 37px;
  flex: 0 0 37px;
  border-radius: 50%;
  object-fit: cover;
  background: #e9e9e9;
}
.comment-avatar.fallback {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: #666;
  font-size: 15px;
  font-weight: 600;
}
.comment-main {
  flex: 1;
  min-width: 0;
  margin-right: 20px;
  font-size: 14px;
}
.comment-name {
  color: #BABABB;
  font-size: 13px;
  line-height: 18px;
  margin-bottom: 5px;
  word-break: break-word;
}
.comment-detail {
  color: #111;
  font-size: 14px;
  line-height: 20px;
  margin-bottom: 5px;
  word-break: break-word;
  white-space: pre-wrap;
}
.comment-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 13px;
  line-height: 18px;
}
.meta-left {
  display: flex;
  align-items: center;
}
.comment-time {
  color: #c4c3c3;
  margin-right: 10px;
}
.comment-reply {
  color: #808080;
  padding: 0;
  border: 0;
  background: transparent;
  font: inherit;
  cursor: pointer;
}
.comment-panel.expanded { height: 91vh; height: 91dvh; }
.comment-like {
  display: inline-flex;
  align-items: center;
  padding: 0;
  border: 0;
  background: transparent;
  color: gray;
  font-size: 13px;
  cursor: pointer;
}
.comment-like.loved { color: rgb(231, 58, 87); }
.like-img {
  width: 17px;
  height: 17px;
  margin-right: 4px;
  display: block;
}
.comment-state {
  min-height: 200px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  color: #999;
  font-size: 14px;
  text-align: center;
  padding: 30px 20px;
}
.comment-state p { margin: 0; }
.comment-spinner {
  width: 28px;
  height: 28px;
  border: 2.5px solid #e6e6e6;
  border-top-color: #888;
  border-radius: 50%;
  animation: commentSpin 0.8s linear infinite;
}
.comment-spinner.small {
  width: 18px;
  height: 18px;
  border-width: 2px;
}
@keyframes commentSpin { to { transform: rotate(360deg); } }
.retry-btn {
  border: 0;
  background: transparent;
  color: #fe2c55;
  font-size: 13px;
  padding: 4px 8px;
  cursor: pointer;
}
.load-more {
  display: flex;
  justify-content: center;
  padding: 14px 0;
}
.no-more {
  text-align: center;
  color: #b5b5b5;
  font-size: 12px;
  padding: 14px 0 4px;
}

.input-toolbar {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  padding: 10px 15px;
  border-top: 1px solid #e2e1e1;
  background: #fff;
}
.comment-closed-tip {
  flex-shrink: 0;
  padding: 16px 15px;
  border-top: 1px solid #e2e1e1;
  background: #f7f6f4;
  color: #9a938b;
  font-size: 13px;
  line-height: 20px;
  text-align: center;
}
.input-wrapper {
  flex: 1;
  min-width: 0;
  height: 40px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 5px 10px;
  background: #eee;
  border-radius: 20px;
}
.comment-input {
  flex: 1;
  min-width: 0;
  width: 100%;
  border: 0;
  outline: 0;
  background: transparent;
  color: #111;
  font-size: 14px;
  line-height: 20px;
}
.comment-input::placeholder { color: #9b9b9b; }
.input-icons {
  display: flex;
  align-items: center;
  flex-shrink: 0;
}
.input-icons img {
  width: 25px;
  height: 25px;
  margin-left: 15px;
  border-radius: 50%;
  display: block;
  cursor: pointer;
}
.send-img {
  width: 25px;
  height: 25px;
  margin-left: 15px;
  border-radius: 50%;
  flex-shrink: 0;
  display: block;
  cursor: pointer;
}
.send-img.sending { opacity: 0.45; pointer-events: none; }

.comment-toast {
  position: absolute;
  left: 50%;
  bottom: 82px;
  transform: translateX(-50%);
  z-index: 10;
  padding: 7px 14px;
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.75);
  color: #fff;
  font-size: 13px;
  white-space: nowrap;
  pointer-events: none;
}

.fade-enter-active, .fade-leave-active { transition: opacity 0.25s ease; }
.fade-enter-from, .fade-leave-to { opacity: 0; }
.sheet-enter-active, .sheet-leave-active { transition: transform 0.25s ease; }
.sheet-enter-from, .sheet-leave-to { transform: translate3d(0, 101%, 0) !important; }
</style>

