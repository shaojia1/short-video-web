<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { feedApi, videoApi, resourceApi, cunzhiApi } from '@/api'
import { setPlayQueue } from '@/utils/playQueue'
import { useAuthStore } from '@/stores/auth'
import { assetUrl } from '@/utils/request'
import { collectPlayCandidates, chooseInitialMediaUrl, nextMediaCandidate, markMediaSuccess, clearMediaFailures } from '@/utils/mediaFallback'
import { formatCount, formatDate, formatDuration } from '@/utils/format'
import CommentSheet from '@/components/CommentSheet.vue'
import VideoDetailSkeleton from '@/components/VideoDetailSkeleton.vue'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()

const loading = ref(true)
const error = ref('')
const notFound = ref(false)
const blocked = ref(false)
const detail = ref(null)
const descExpanded = ref(false)

const dialog = ref(null)

function normalizeResource(raw) {
  const playUrls = collectPlayCandidates(raw).map((u) => assetUrl(String(u || ''))).filter(Boolean)
  const playUrl = chooseInitialMediaUrl(playUrls) || ''
  const coverRaw = raw.cover_url || raw.coverUrl || raw.cover || (Array.isArray(raw.cover_urls) ? raw.cover_urls[0] : '') || ''
  const tagName = raw.category || raw.tag || (Array.isArray(raw.tags) && raw.tags[0] ? raw.tags[0].name : '') || ''
  return {
    id: raw.id,
    title: raw.title || raw.titleShort || '',
    cover: assetUrl(String(coverRaw || '')),
    playUrl,
    playUrls,
    fallbackCount: 0,
    duration: Number(raw.duration) || 0,
    category: String(tagName || '').trim(),
    description: raw.description || raw.desc || '',
    width: Number(raw.width) || 0,
    height: Number(raw.height) || 0
  }
}

let detailSeq = 0
async function loadDetail() {
  const seq = ++detailSeq
  loading.value = true
  error.value = ''
  notFound.value = false
  blocked.value = false
  dialog.value = null
  detail.value = null
  descExpanded.value = false
  resetPlayer()
  const id = route.params.id
  try {
    const data = await resourceApi.detail(id)
    if (seq !== detailSeq) return
    const raw = data?.resource || data?.detail || data
    const v = normalizeResource(raw || {})
    detail.value = v
    document.title = `${v.title || '资源详情'} - 96社区`
  } catch (e) {
    if (seq !== detailSeq) return
    const code = Number(e?.code || e?.response?.status || 0)
    if (code === 403) {
      blocked.value = true
      const msg = e?.message || '需要会员才能浏览'
      error.value = msg
      const guest = !auth.isLogin
      dialog.value = {
        title: guest ? '登录后查看' : '需要会员',
        message: msg,
        negative: '再逛逛',
        positive: guest ? '登录 / 注册' : (auth.vipEnabled ? '去开通会员' : '知道了'),
        action: guest ? 'login' : (auth.vipEnabled ? 'vip' : '')
      }
    } else if (code === 404) {
      notFound.value = true
      error.value = '资源不存在'
    } else {
      error.value = '加载失败，请稍后重试'
    }
  } finally {
    if (seq === detailSeq) loading.value = false
  }
}

function onDialogNegative() {
  dialog.value = null
}

function onDialogPositive() {
  const action = dialog.value?.action
  dialog.value = null
  if (action === 'login') {
    router.push({ name: 'login', query: { redirect: route.fullPath } })
  } else if (action === 'vip') {
    router.push('/vip')
  }
}

/* ---------------- 播放器 ---------------- */
const playerWrap = ref(null)
const videoEl = ref(null)
const coverReady = ref(false)
const controlsVisible = ref(false)
const playing = ref(false)
const ended = ref(false)
const buffering = ref(false)
const currentTime = ref(0)
const duration = ref(0)
const isFullscreen = ref(false)
const videoStarted = ref(false)
const videoError = ref(false)

let hideTimer = null
let clickTimer = null
let startedOnce = false
let pendingSeekAt = 0

const displayDuration = computed(() => duration.value || detail.value?.duration || 0)

function resetPlayer() {
  clearTimeout(hideTimer)
  clearTimeout(clickTimer)
  coverReady.value = false
  controlsVisible.value = false
  playing.value = false
  ended.value = false
  buffering.value = false
  currentTime.value = 0
  duration.value = 0
  videoStarted.value = false
  videoError.value = false
  startedOnce = false
  pendingSeekAt = 0
  if (document.fullscreenElement && document.fullscreenElement === playerWrap.value) {
    document.exitFullscreen().catch(() => {})
  }
}

function scheduleHide() {
  clearTimeout(hideTimer)
  if (!playing.value) return
  hideTimer = setTimeout(() => {
    if (playing.value && !seeking.value) controlsVisible.value = false
  }, 3000)
}

function showControls(autoHide = true) {
  controlsVisible.value = true
  clearTimeout(hideTimer)
  if (autoHide && playing.value) scheduleHide()
}

function hideControls() {
  clearTimeout(hideTimer)
  controlsVisible.value = false
}

function toggleControls() {
  if (controlsVisible.value) hideControls()
  else showControls()
}

function onPlayerClick() {
  if (clickTimer) return
  clickTimer = setTimeout(() => {
    clickTimer = null
    if (showBubble.value || seeking.value) return
    toggleControls()
  }, 220)
}

function onPlayerDblClick() {
  clearTimeout(clickTimer)
  clickTimer = null
  togglePlayback()
  if (!playing.value) showControls(false)
}

async function togglePlayback() {
  if (videoError.value) { retryPlayback(); return }
  const el = videoEl.value
  if (!el) return
  if (el.ended || ended.value) {
    el.currentTime = 0
    ended.value = false
    currentTime.value = 0
  }
  if (el.paused) {
    el.muted = false
    try {
      await el.play()
      showControls()
    } catch (_) {
      showControls(false)
    }
  } else {
    el.pause()
    showControls(false)
  }
}

function seekBy(delta) {
  const el = videoEl.value
  if (!el) return
  const total = el.duration || displayDuration.value
  if (!Number.isFinite(total) || total <= 0) return
  const target = Math.min(Math.max((el.currentTime || 0) + delta, 0), total)
  el.currentTime = target
  currentTime.value = target
  ended.value = false
  if (el.paused) showControls(false)
  else showControls()
}

function onLoadedMetadata() {
  const el = videoEl.value
  if (!el) return
  if (Number.isFinite(el.duration)) duration.value = el.duration
  if (pendingSeekAt > 0) {
    const at = pendingSeekAt
    pendingSeekAt = 0
    try {
      const max = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : at
      el.currentTime = Math.min(at, max)
      currentTime.value = Math.min(at, max)
    } catch (_) {}
  }
}

async function tryAutoPlay() {
  if (startedOnce) return
  const el = videoEl.value
  if (!el || !detail.value?.playUrl) return
  startedOnce = true
  try {
    el.muted = false
    await el.play()
    videoStarted.value = true
    showControls()
  } catch (_) {
    // 浏览器拦截带声音自动播放时，停在首帧并显示播放按钮
    videoStarted.value = true
    showControls(false)
  }
}

function onCanPlay() {
  buffering.value = false
  videoError.value = false
  if (detail.value?.playUrl) markMediaSuccess(detail.value.playUrl)
  tryAutoPlay()
}

function onPlaying() {
  playing.value = true
  ended.value = false
  buffering.value = false
  videoError.value = false
  coverReady.value = true
  videoStarted.value = true
  if (detail.value?.playUrl) markMediaSuccess(detail.value.playUrl)
  scheduleHide()
}

function onVideoError() {
  const el = videoEl.value
  const d = detail.value
  buffering.value = false
  playing.value = false
  if (!el || !d || el.error?.code === 1) return
  const next = nextMediaCandidate(d.playUrls || [], d.playUrl)
  if (!next || (Number(d.fallbackCount) || 0) >= 2) {
    videoError.value = true
    startedOnce = false
    return
  }
  d.fallbackCount = (Number(d.fallbackCount) || 0) + 1
  const at = Number.isFinite(el.currentTime) ? el.currentTime : 0
  pendingSeekAt = at > 0.05 ? at : 0
  videoError.value = false
  buffering.value = true
  d.playUrl = next
  startedOnce = false
  nextTick(() => {
    const v = videoEl.value
    if (!v) return
    try { v.load() } catch (_) {}
  })
}

function retryPlayback() {
  const d = detail.value
  const el = videoEl.value
  if (!d) return
  if (d.playUrls?.length) {
    d.fallbackCount = 0
    clearMediaFailures(d.playUrls)
    const first = chooseInitialMediaUrl(d.playUrls)
    if (first) d.playUrl = first
  }
  videoError.value = false
  buffering.value = true
  startedOnce = false
  pendingSeekAt = 0
  nextTick(() => {
    const v = videoEl.value || el
    if (!v) return
    try { v.load() } catch (_) {}
  })
}

function onPause() {
  playing.value = false
  clearTimeout(hideTimer)
  if (!ended.value) controlsVisible.value = true
}

function onEnded() {
  playing.value = false
  ended.value = true
  buffering.value = false
  showControls(false)
}

function onWaiting() {
  if (playing.value) buffering.value = true
}

function onTimeUpdate() {
  const el = videoEl.value
  if (!el || seeking.value) return
  currentTime.value = el.currentTime || 0
}

/* 拖动进度条 */
const seekBar = ref(null)
const seeking = ref(false)
const seekRatio = ref(0)
const seekValue = ref(0)
const showBubble = ref(false)

const progressPercent = computed(() => {
  if (seeking.value) return Math.min(100, Math.max(0, seekRatio.value * 100))
  const total = displayDuration.value
  if (!total) return 0
  return Math.min(100, Math.max(0, (currentTime.value / total) * 100))
})

const bubbleText = computed(() => `${formatDuration(seekValue.value)} / ${formatDuration(displayDuration.value)}`)

function updateSeekFromEvent(e) {
  const el = seekBar.value
  if (!el) return
  const rect = el.getBoundingClientRect()
  if (!rect.width) return
  const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width))
  seekRatio.value = ratio
  seekValue.value = ratio * displayDuration.value
}

function onSeekDown(e) {
  if (!displayDuration.value) return
  e.preventDefault()
  e.stopPropagation()
  seeking.value = true
  showBubble.value = true
  showControls(false)
  updateSeekFromEvent(e)
  window.addEventListener('pointermove', onSeekMove)
  window.addEventListener('pointerup', onSeekUp)
  window.addEventListener('pointercancel', onSeekUp)
}

function onSeekMove(e) {
  if (!seeking.value) return
  updateSeekFromEvent(e)
}

function onSeekUp(e) {
  if (!seeking.value) return
  updateSeekFromEvent(e)
  const target = seekValue.value
  const el = videoEl.value
  if (el) {
    el.currentTime = target
    currentTime.value = target
    ended.value = false
  }
  seeking.value = false
  showBubble.value = false
  window.removeEventListener('pointermove', onSeekMove)
  window.removeEventListener('pointerup', onSeekUp)
  window.removeEventListener('pointercancel', onSeekUp)
  if (playing.value) scheduleHide()
  else showControls(false)
}

/* 全屏 */
function onFullscreenChange() {
  isFullscreen.value = document.fullscreenElement === playerWrap.value
  showControls()
}

async function toggleFullscreen() {
  const el = playerWrap.value
  if (!el) return
  try {
    if (document.fullscreenElement === el) await document.exitFullscreen()
    else if (el.requestFullscreen) await el.requestFullscreen()
  } catch (_) {}
}

/* ---------------- 猜你喜欢 / 相关视频 ---------------- */
const guessItems = ref([])
const relatedItems = ref([])
const recLoading = ref(false)
const recLoaded = ref(false)
const recError = ref('')
const recCoverState = reactive({})
const recRetryKey = reactive({})
const detailScroll = ref(null)

/* ---------------- 内嵌评论区 ---------------- */
const inlineComments = ref([])
const commentTotal = ref(0)
const commentLoading = ref(false)
const commentError = ref('')
const commentInput = ref('')
const commentSending = ref(false)
const commentToast = ref('')
const allCommentsOpen = ref(false)
let commentToastTimer = null

function normalizeRec(raw, kind) {
  const playUrl = assetUrl(String(raw.play_url || raw.playUrl || (Array.isArray(raw.play_urls) ? raw.play_urls[0] : '') || ''))
  const coverRaw = raw.cover_url || raw.coverUrl || raw.cover || (Array.isArray(raw.cover_urls) ? raw.cover_urls[0] : '') || ''
  const id = raw.id
  return {
    key: `${kind}-${id}`,
    id,
    kind,
    title: raw.title || raw.titleShort || '',
    cover: assetUrl(String(coverRaw || '')),
    playUrl,
    duration: Number(raw.duration) || 0,
    authorName: raw.author?.nickname || raw.authorName || '',
    width: Number(raw.width) || 0,
    height: Number(raw.height) || 0
  }
}

function shuffle(list) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    const t = list[i]
    list[i] = list[j]
    list[j] = t
  }
  return list
}

async function loadRecommend() {
  if (recLoading.value) return
  recLoading.value = true
  recError.value = ''
  Object.keys(recCoverState).forEach(k => delete recCoverState[k])
  try {
    const tasks = [
      ...[1, 2].map(p => resourceApi.list({ page: p, limit: 20 }).then(d => ({ kind: 'resource', rows: d?.list || [] }))),
      ...[1, 2].map(p => cunzhiApi.list({ page: p, limit: 20 }).then(d => ({ kind: 'cunzhi', rows: d?.list || [] }))),
      feedApi.longVideo({ page: 1, limit: 20 }).then(d => ({ kind: 'long', rows: d?.list || d?.items || [] }))
    ]
    const settled = await Promise.allSettled(tasks)
    const currentId = String(route.params.id)
    const seen = new Set()
    const pool = []
    for (const s of settled) {
      if (s.status !== 'fulfilled') continue
      const { kind, rows } = s.value
      for (const raw of rows) {
        const item = normalizeRec(raw, kind)
        if (!item.id) continue
        if (kind === 'resource' && String(item.id) === currentId) continue
        if (seen.has(item.key)) continue
        seen.add(item.key)
        pool.push(item)
      }
    }
    if (!pool.length) throw new Error('暂无推荐内容')
    shuffle(pool)
    const guess = pool.slice(0, 6)
    const related = pool.slice(6, 11)
    if (related.length < 5) {
      const used = new Set(related.map(x => x.key))
      for (const item of guess.concat(pool)) {
        if (related.length >= 5) break
        if (used.has(item.key)) continue
        used.add(item.key)
        related.push(item)
      }
    }
    guessItems.value = guess
    relatedItems.value = related
    recLoaded.value = true
  } catch (e) {
    recError.value = e?.message || '加载失败，请稍后重试'
  } finally {
    recLoading.value = false
  }
}
function formatCommentTime(raw) {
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

function mapInlineComment(raw) {
  const author = raw.author || {}
  const nickname = author.nickname || '用户'
  return {
    id: raw.id,
    content: raw.content || '',
    nickname,
    avatarUrl: assetUrl(author.avatar || ''),
    letter: nickname.trim().slice(0, 1) || '用',
    timeText: formatCommentTime(raw.create_time || raw.createTime || '')
  }
}

async function loadInlineComments() {
  const id = route.params.id
  if (!id) return
  commentLoading.value = true
  commentError.value = ''
  try {
    const data = await videoApi.comments(id, { page: 1, limit: 3 })
    const rows = Array.isArray(data?.list) ? data.list : []
    inlineComments.value = rows.map(mapInlineComment)
    commentTotal.value = Number(data?.total ?? rows.length) || 0
  } catch (e) {
    commentError.value = e?.message || '评论加载失败，请稍后重试'
  } finally {
    commentLoading.value = false
  }
}

function showCommentToast(msg) {
  if (!msg) return
  commentToast.value = msg
  clearTimeout(commentToastTimer)
  commentToastTimer = setTimeout(() => { commentToast.value = '' }, 2200)
}

async function sendInlineComment() {
  const content = commentInput.value.trim()
  if (!content || commentSending.value) return
  if (!auth.isLogin) {
    showCommentToast('请先登录后再评论')
    return
  }
  commentSending.value = true
  try {
    const res = await videoApi.comment(route.params.id, { content })
    const status = Number(res?.status ?? 1)
    if (status === 1) {
      const u = auth.user || {}
      const nickname = u.nickname || u.username || '我'
      inlineComments.value.unshift({
        id: res?.id || `local-${Date.now()}`,
        content,
        nickname,
        avatarUrl: assetUrl(u.avatar || ''),
        letter: nickname.trim().slice(0, 1) || '我',
        timeText: '刚刚'
      })
      inlineComments.value = inlineComments.value.slice(0, 3)
      commentTotal.value += 1
      showCommentToast('评论已发表')
    } else {
      showCommentToast('评论已提交，等待审核')
    }
    commentInput.value = ''
  } catch (e) {
    showCommentToast(e?.message || '评论发送失败，请稍后重试')
  } finally {
    commentSending.value = false
  }
}

function openAllComments() {
  allCommentsOpen.value = true
}

function onAllCommentsCount(total) {
  commentTotal.value = Number(total) || 0
  loadInlineComments()
}

function onAllCommentsClose() {
  loadInlineComments()
}

function onRecCardClick(item) {
  if (!item?.id) return
  if (item.kind === 'cunzhi') {
    setPlayQueue({
      items: [{ id: item.id, title: item.title, cover: item.cover, duration: item.duration }],
      index: 0, section: 'cunzhi', detailSection: 'cunzhi'
    })
    router.push({ name: 'singleVideo', params: { id: item.id }, query: { section: 'cunzhi', detail: 'cunzhi' } })
  } else if (item.kind === 'long') {
    router.push({ name: 'longVideoDetail', params: { id: item.id } })
  } else {
    router.push({ name: 'resourceDetail', params: { id: item.id } })
  }
}

function recId(item) { return item.key || item.id }
function onRecCoverLoad(item) {
  recCoverState[recId(item)] = 'ok'
}
function onRecCoverError(item) {
  recCoverState[recId(item)] = 'fail'
}
function retryRecCover(item, e) {
  e.stopPropagation()
  recCoverState[recId(item)] = 'loading'
  recRetryKey[recId(item)] = (recRetryKey[recId(item)] || 0) + 1
}
function recReady(item) {
  return recCoverState[recId(item)] === 'ok' || recCoverState[recId(item)] === 'fail'
}
function recFailed(item) {
  return recCoverState[recId(item)] === 'fail'
}

/* ---------------- 生命周期 ---------------- */
function goBack() {
  if (window.history.length > 1) router.back()
  else router.push('/')
}

watch(() => route.params.id, (id, old) => {
  if (id && id !== old) {
    allCommentsOpen.value = false
    commentInput.value = ''
    commentToast.value = ''
    inlineComments.value = []
    commentTotal.value = 0
    loadDetail()
    guessItems.value = []
    relatedItems.value = []
    recLoaded.value = false
    loadRecommend()
    loadInlineComments()
  }
})

onMounted(async () => {
  document.addEventListener('fullscreenchange', onFullscreenChange)
  await loadDetail()
  loadRecommend()
  loadInlineComments()
})

onBeforeUnmount(() => {
  clearTimeout(hideTimer)
  clearTimeout(clickTimer)
  clearTimeout(commentToastTimer)
  document.removeEventListener('fullscreenchange', onFullscreenChange)
  window.removeEventListener('pointermove', onSeekMove)
  window.removeEventListener('pointerup', onSeekUp)
  window.removeEventListener('pointercancel', onSeekUp)
  if (videoEl.value) {
    try { videoEl.value.pause() } catch (_) {}
  }
})
</script>

<template>
  <div class="lv-detail">
    <header class="detail-bar">
      <button class="back-btn" type="button" aria-label="返回" @click="goBack">
        <svg viewBox="0 0 512 512" width="24" height="24" aria-hidden="true">
          <path d="M328 112L184 256l144 144" fill="none" stroke="#fff" stroke-width="40" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>
    </header>

    <div class="detail-body">
      <Transition name="sv-cross">
        <div v-if="loading" key="skeleton" class="sv-sk-panel rd-skeleton" aria-hidden="true">
          <VideoDetailSkeleton />
        </div>

        <div v-else-if="error" key="state" class="detail-state">
          <p>{{ error }}</p>
          <button v-if="!blocked && !notFound" class="state-retry" type="button" @click="loadDetail">重试</button>
        </div>

        <div v-else-if="detail" key="content" ref="pageScroll" class="page-scroll">
      <div
        ref="playerWrap"
        class="player"
        :class="{ 'is-fullscreen': isFullscreen }"
        @click="onPlayerClick"
        @dblclick="onPlayerDblClick"
      >
        <video
          ref="videoEl"
          class="player-video"
          :src="detail.playUrl"
          :poster="detail.cover"
          playsinline
          webkit-playsinline
          preload="metadata"
          @loadedmetadata="onLoadedMetadata"
          @canplay="onCanPlay"
          @playing="onPlaying"
          @pause="onPause"
          @ended="onEnded"
          @waiting="onWaiting"
          @timeupdate="onTimeUpdate"
          @error="onVideoError"
        ></video>

        <div v-if="!coverReady" class="cover-gate">
          <img :src="detail.cover" alt="" />
        </div>

        <button v-if="videoError" class="player-error" type="button" @click.stop="retryPlayback">
          视频加载失败，点击重试
        </button>

        <div class="controls" :class="{ show: controlsVisible }">
          <div class="scrim top"></div>
          <div class="scrim bottom"></div>

          <div v-if="isFullscreen" class="fullscreen-top" @click.stop>
            <button class="fs-back" type="button" aria-label="退出全屏" @click="toggleFullscreen">
              <svg viewBox="0 0 512 512" width="24" height="24" aria-hidden="true">
                <path d="M328 112L184 256l144 144" fill="none" stroke="#fff" stroke-width="40" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
            </button>
            <div class="fs-title">{{ detail.title }}</div>
          </div>

          <div class="center-row">
            <button class="step-btn" type="button" aria-label="快退15秒" @click.stop="seekBy(-15)">
              <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true">
                <path fill="#fff" d="M12,5V1.5L7.5,6l4.5,4.5V7a5,5 0 1 1 -4.9,6H4.1A7.5,7.5 0 1 0 12,5z" />
              </svg>
              <span>15</span>
            </button>
            <button class="play-btn" type="button" :aria-label="ended ? '重播' : (playing ? '暂停' : '播放')" @click.stop="togglePlayback">
              <svg v-if="playing" viewBox="0 0 28 28" width="44" height="44" aria-hidden="true">
                <path fill="#fff" d="M6.75 3A2.75 2.75 0 0 0 4 5.75v16.5A2.75 2.75 0 0 0 6.75 25h3a2.75 2.75 0 0 0 2.75-2.75V5.75A2.75 2.75 0 0 0 9.75 3zm11.5 0a2.75 2.75 0 0 0-2.75 2.75v16.5A2.75 2.75 0 0 0 18.25 25h3A2.75 2.75 0 0 0 24 22.25V5.75A2.75 2.75 0 0 0 21.25 3z" />
              </svg>
              <svg v-else viewBox="0 0 28 28" width="44" height="44" aria-hidden="true">
                <path fill="#fff" d="M10.138 3.382C8.304 2.31 6 3.632 6 5.756v16.489c0 2.123 2.304 3.445 4.138 2.374l14.697-8.59c1.552-.907 1.552-3.15 0-4.057z" />
              </svg>
            </button>
            <button class="step-btn" type="button" aria-label="快进15秒" @click.stop="seekBy(15)">
              <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true">
                <path fill="#fff" d="M12,5V1.5L16.5,6 12,10.5V7a5,5 0 1 0 4.9,6h3.5A7.5,7.5 0 1 1 12,5z" />
              </svg>
              <span>15</span>
            </button>
          </div>

          <div class="bottom-row" @click.stop>
            <span class="time current">{{ formatDuration(currentTime) }}</span>
            <div
              ref="seekBar"
              class="seek"
              :class="{ dragging: seeking }"
              @pointerdown="onSeekDown"
            >
              <div class="seek-track">
                <div class="seek-played" :style="{ width: progressPercent + '%' }"></div>
              </div>
              <div v-if="seeking" class="seek-thumb" :style="{ left: progressPercent + '%' }"></div>
              <div v-if="showBubble" class="seek-bubble" :style="{ left: progressPercent + '%' }">
                {{ bubbleText }}
              </div>
            </div>
            <span class="time total">{{ formatDuration(displayDuration) }}</span>
            <button class="fs-btn" type="button" aria-label="全屏" @click="toggleFullscreen">
              <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
                <path fill="#fff" d="M4,9V4h5v2H6v3zM15,4h5v5h-2V6h-3zM20,15v5h-5v-2h3v-3zM9,20H4v-5h2v3h3z" />
              </svg>
            </button>
          </div>
        </div>

        <span v-if="buffering" class="buffer-dots">
          <span class="two-dots">
            <i class="dot dot-blue"></i>
            <i class="dot dot-red"></i>
          </span>
        </span>
      </div>

      <div ref="detailScroll" class="detail-scroll">
        <div class="detail-info">
        <h1 class="detail-title"><span class="detail-title-text">{{ detail.title || '无标题' }}</span></h1>
        <div v-if="detail.category" class="detail-category">{{ detail.category }}</div>

        <template v-if="detail.description">
          <div class="desc-label">简介</div>
          <p class="desc" :class="{ collapsed: !descExpanded }">{{ detail.description }}</p>
          <button class="desc-toggle" type="button" @click="descExpanded = !descExpanded">
            {{ descExpanded ? '收起' : '展开' }}
          </button>
        </template>

        <template v-if="guessItems.length">
          <div class="section-heading">猜你喜欢</div>
          <div class="guess-scroll">
            <div
              v-for="item in guessItems"
              :key="`g-${recId(item)}`"
              class="guess-card"
              :class="{ 'is-skeleton': !recReady(item) }"
              @click="onRecCardClick(item)"
            >
              <div class="guess-cover-wrap">
                <img
                  :key="`g-${recId(item)}-${recRetryKey[recId(item)] || 0}`"
                  class="guess-cover"
                  :class="{ 'is-hidden': recFailed(item) }"
                  :src="item.cover"
                  alt=""
                  loading="lazy"
                  @load="onRecCoverLoad(item)"
                  @error="onRecCoverError(item)"
                />
                <div v-if="recFailed(item)" class="cover-fail" @click="retryRecCover(item, $event)">
                  <svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true">
                    <path fill="rgba(255,255,255,.4)" d="M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM5 17h14l-4.2-5.4-3.1 3.9-2.3-2.7z" />
                    <path fill="rgba(255,255,255,.4)" d="M8.6 10.4a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z" />
                  </svg>
                </div>
                <span v-if="recReady(item)" class="guess-duration">{{ formatDuration(item.duration) }}</span>
              </div>
              <div class="guess-title">{{ (item.title || '').trim() || '无标题' }}</div>
            </div>
          </div>
        </template>

        <template v-if="relatedItems.length">
          <div class="section-heading">相关视频</div>
          <div class="related-list">
            <div
              v-for="item in relatedItems"
              :key="`r-${recId(item)}`"
              class="related-item"
              :class="{ 'is-skeleton': !recReady(item) }"
              @click="onRecCardClick(item)"
            >
              <div class="related-cover-wrap">
                <img
                  :key="`r-${recId(item)}-${recRetryKey[recId(item)] || 0}`"
                  class="related-cover"
                  :class="{ 'is-hidden': recFailed(item) }"
                  :src="item.cover"
                  alt=""
                  loading="lazy"
                  @load="onRecCoverLoad(item)"
                  @error="onRecCoverError(item)"
                />
                <div v-if="recFailed(item)" class="cover-fail" @click="retryRecCover(item, $event)">
                  <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
                    <path fill="rgba(255,255,255,.4)" d="M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM5 17h14l-4.2-5.4-3.1 3.9-2.3-2.7z" />
                    <path fill="rgba(255,255,255,.4)" d="M8.6 10.4a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z" />
                  </svg>
                </div>
              </div>
              <div class="related-main">
                <div class="related-title">{{ (item.title || '').trim() || '无标题' }}</div>
                <div class="related-meta">{{ item.authorName || ' ' }}</div>
                <span class="related-duration">{{ formatDuration(item.duration) }}</span>
              </div>
            </div>
          </div>
        </template>

        <div v-if="recError && !guessItems.length && !relatedItems.length" class="rec-footer">
          <button class="rec-error-btn" type="button" @click="loadRecommend">{{ recError }}</button>
        </div>
        <div v-else-if="recLoading && !guessItems.length && !relatedItems.length" class="rec-footer">加载中…</div>
        <div v-else-if="recLoaded && !guessItems.length && !relatedItems.length" class="rec-footer">暂无资源</div>

        <template v-if="auth.commentOpen">
        <div class="section-heading comments-heading">{{ commentTotal ? commentTotal + '条评论' : '评论' }}</div>
        <div class="inline-comment-input-row">
          <input
            v-model="commentInput"
            class="inline-comment-input"
            type="text"
            maxlength="500"
            placeholder="善语结善缘，恶言伤人心"
            @keyup.enter="sendInlineComment"
          />
          <button
            class="inline-comment-send"
            :class="{ sending: commentSending }"
            type="button"
            :disabled="commentSending"
            @click="sendInlineComment"
          >发送</button>
        </div>

        <div v-if="commentLoading" class="inline-comment-state">评论加载中…</div>
        <div v-else-if="commentError" class="inline-comment-state">
          <button class="inline-retry" type="button" @click="loadInlineComments">{{ commentError }}，点击重试</button>
        </div>
        <div v-else-if="!inlineComments.length" class="inline-comment-state">还没有评论，来抢沙发</div>
        <div v-else class="inline-comment-list">
          <div v-for="row in inlineComments" :key="row.id" class="inline-comment-item">
            <img v-if="row.avatarUrl" class="inline-comment-avatar" :src="row.avatarUrl" alt="" />
            <span v-else class="inline-comment-avatar fallback">{{ row.letter }}</span>
            <div class="inline-comment-main">
              <div class="inline-comment-top">
                <span class="inline-comment-name">{{ row.nickname }}</span>
                <span class="inline-comment-time">{{ row.timeText }}</span>
              </div>
              <div class="inline-comment-text">{{ row.content }}</div>
            </div>
          </div>
        </div>
        <button v-if="commentTotal > 3" class="all-comments-btn" type="button" @click="openAllComments">
          查看全部评论（{{ commentTotal }}）
        </button>
        </template>
        </div>
      </div>
      </div>
      </Transition>
    </div>

    <CommentSheet
      v-model="allCommentsOpen"
      :video-id="route.params.id"
      @close="onAllCommentsClose"
      @notify="showCommentToast"
      @count-change="onAllCommentsCount"
    />

    <Transition name="fade">
      <div v-if="commentToast" class="detail-toast">{{ commentToast }}</div>
    </Transition>

    <Transition name="fade">
      <div v-if="dialog" class="app-dialog-mask" @click.self="onDialogNegative">
        <div class="app-dialog" role="dialog" aria-modal="true">
          <div class="app-dialog-accent"></div>
          <h3 class="app-dialog-title">{{ dialog.title }}</h3>
          <p class="app-dialog-message">{{ dialog.message }}</p>
          <div class="app-dialog-actions">
            <button class="app-dialog-btn secondary" type="button" @click="onDialogNegative">{{ dialog.negative }}</button>
            <button class="app-dialog-btn primary" type="button" @click="onDialogPositive">{{ dialog.positive }}</button>
          </div>
        </div>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.lv-detail {
  position: relative;
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  background: #151724;
  color: #F5F5F7;
  overflow: hidden;
}
.detail-bar {
  height: 56px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  padding: 0 12px 0 8px;
  background: #151724;
}
.back-btn {
  width: 40px;
  height: 40px;
  flex-shrink: 0;
  padding: 8px;
  border: 0;
  border-radius: 50%;
  background: transparent;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
.bar-title {
  margin-left: 8px;
  flex: 1;
  min-width: 0;
  font-size: 15px;
  font-weight: 400;
  color: #fff;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.detail-state {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 18px;
  padding: 0 32px;
  text-align: center;
  background: #151724;
}
.detail-state p {
  margin: 0;
  color: #B8B8C0;
  font-size: 14px;
  line-height: 1.5;
}
.state-retry {
  min-width: 96px;
  height: 44px;
  padding: 0 28px;
  border: 0;
  border-radius: 22px;
  background: #FF2C55;
  color: #fff;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
}

.player {
  position: relative;
  width: 100%;
  aspect-ratio: 16 / 9;
  flex-shrink: 0;
  background: #000;
  overflow: hidden;
  user-select: none;
  -webkit-tap-highlight-color: transparent;
}
.player.is-fullscreen,
.player:fullscreen {
  width: 100vw;
  height: 100vh;
  aspect-ratio: auto;
}
.player-video {
  width: 100%;
  height: 100%;
  display: block;
  object-fit: contain;
  background: #000;
}
.player.is-fullscreen .player-video,
.player:fullscreen .player-video {
  object-fit: contain;
}
.cover-gate {
  position: absolute;
  inset: 0;
  background: #000;
  pointer-events: none;
}
.cover-gate img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.controls {
  position: absolute;
  inset: 0;
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.15s;
}
.controls.show { opacity: 1; }
.controls.show .fullscreen-top,
.controls.show .step-btn,
.controls.show .play-btn,
.controls.show .bottom-row {
  pointer-events: auto;
}
.scrim {
  position: absolute;
  left: 0;
  right: 0;
  height: 64px;
  pointer-events: none;
}
.scrim.top {
  top: 0;
  background: linear-gradient(to bottom, rgba(0, 0, 0, 0.6) 0%, rgba(0, 0, 0, 0.25) 45%, rgba(0, 0, 0, 0) 100%);
}
.scrim.bottom {
  bottom: 0;
  background: linear-gradient(to bottom, rgba(0, 0, 0, 0) 0%, rgba(0, 0, 0, 0.25) 45%, rgba(0, 0, 0, 0.6) 100%);
}

.fullscreen-top {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 56px;
  display: flex;
  align-items: center;
  padding: 0 16px;
  pointer-events: none;
}
.fs-back {
  width: 48px;
  height: 48px;
  padding: 12px;
  border: 0;
  background: transparent;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}
.fs-title {
  flex: 1;
  min-width: 0;
  padding: 0 16px 0 0;
  text-align: center;
  color: #fff;
  font-size: 15px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.center-row {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
}
.step-btn {
  width: 58px;
  height: 58px;
  border: 0;
  border-radius: 50%;
  background: transparent;
  padding: 0;
  color: #fff;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  pointer-events: none;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
.step-btn span {
  font-size: 9px;
  line-height: 11px;
  color: #fff;
}
.play-btn {
  width: 64px;
  height: 64px;
  margin: 0 28px;
  padding: 10px;
  border: 0;
  border-radius: 50%;
  background: transparent;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}

.bottom-row {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  min-height: 48px;
  display: flex;
  align-items: center;
  padding: 0 16px;
  pointer-events: none;
}
.time {
  flex-shrink: 0;
  min-width: 44px;
  color: #fff;
  opacity: 0.9;
  font-size: 11px;
  line-height: 1;
}
.time.current { text-align: right; }
.time.total { text-align: left; }
.seek {
  position: relative;
  flex: 1;
  height: 48px;
  margin: 0 8px;
  display: flex;
  align-items: center;
  cursor: pointer;
  touch-action: none;
}
.seek-track {
  width: 100%;
  height: 4px;
  border-radius: 2px;
  background: rgba(255, 255, 255, 0.3);
  overflow: hidden;
  transition: height 0.12s;
}
.seek.dragging .seek-track { height: 6px; }
.seek-played {
  height: 100%;
  background: #fff;
  border-radius: 2px;
}
.seek-thumb {
  position: absolute;
  top: 50%;
  width: 14px;
  height: 14px;
  margin-left: -7px;
  border-radius: 50%;
  background: #fff;
  transform: translateY(-50%);
  pointer-events: none;
}
.seek-bubble {
  position: absolute;
  bottom: 42px;
  transform: translateX(-50%);
  padding: 6px 12px;
  border-radius: 6px;
  background: rgba(0, 0, 0, 0.7);
  color: #fff;
  font-size: 14px;
  line-height: 1.3;
  white-space: nowrap;
  pointer-events: none;
}
.fs-btn {
  width: 48px;
  height: 48px;
  flex-shrink: 0;
  margin-left: 8px;
  padding: 12px;
  border: 0;
  border-radius: 50%;
  background: transparent;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}

.buffer-dots {
  position: absolute;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  pointer-events: none;
}

.player-error {
  position: absolute;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  z-index: 6;
  max-width: calc(100% - 48px);
  padding: 10px 16px;
  border: 1px solid rgba(255, 255, 255, 0.22);
  border-radius: 999px;
  background: rgba(16, 18, 26, 0.82);
  color: #fff;
  font-size: 13px;
  line-height: 1.4;
  cursor: pointer;
  backdrop-filter: blur(8px);
}

.detail-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  background: #151724;
  padding: 12px 12px 24px;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: none;
}
.detail-scroll::-webkit-scrollbar { display: none; }
.detail-title {
  margin: 0;
  color: #fff;
  font-size: 15px;
  font-weight: 700;
  line-height: 1.5;
  max-height: 45px;
  overflow: hidden;
}
.detail-title-text {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  overflow: hidden;
  text-overflow: ellipsis;
  max-height: 45px;
  word-break: break-word;
}
.detail-author {
  margin-top: 6px;
  color: #B8B8C0;
  font-size: 12px;
  line-height: 1.4;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.section-label {
  margin-top: 16px;
  color: #B8B8C0;
  font-size: 13px;
  line-height: 1.4;
}
.desc {
  margin: 6px 0 0;
  color: #fff;
  font-size: 14px;
  line-height: 1.6;
  word-break: break-word;
  white-space: pre-wrap;
}
.desc.collapsed {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
  overflow: hidden;
}
.desc-toggle {
  margin-top: 4px;
  padding: 0;
  border: 0;
  background: transparent;
  color: #FF2C55;
  font-size: 13px;
  line-height: 1.4;
  cursor: pointer;
}

.section-heading {
  margin-top: 20px;
  color: #F5F5F7;
  font-size: 15px;
  font-weight: 700;
  line-height: 1.35;
}
.comments-heading { margin-top: 20px; }

.guess-scroll {
  margin-top: 10px;
  display: flex;
  align-items: flex-start;
  overflow-x: auto;
  overflow-y: hidden;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: none;
}
.guess-scroll::-webkit-scrollbar { display: none; }
.guess-card {
  flex: 0 0 152px;
  width: 152px;
  padding: 4px 4px 12px;
  box-sizing: border-box;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
  user-select: none;
}
.guess-cover-wrap {
  position: relative;
  width: 100%;
  aspect-ratio: 16 / 9;
  border-radius: 8px;
  background: #3A3F45;
  overflow: hidden;
}
.guess-cover {
  width: 100%;
  height: 100%;
  display: block;
  object-fit: cover;
}
.guess-cover.is-hidden { visibility: hidden; }
.guess-duration {
  position: absolute;
  right: 5px;
  bottom: 5px;
  z-index: 2;
  padding: 1px 5px;
  border-radius: 4px;
  background: rgba(0, 0, 0, 0.62);
  color: #F5F5F7;
  font-size: 10px;
  line-height: 1.35;
  white-space: nowrap;
  pointer-events: none;
}
.guess-title {
  margin-top: 6px;
  color: #F5F5F7;
  font-size: 12px;
  line-height: 16px;
  min-height: 32px;
  max-height: 32px;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  overflow: hidden;
  text-overflow: ellipsis;
  word-break: break-word;
}
.guess-card.is-skeleton .guess-cover-wrap { background: #262C38; }
.guess-card.is-skeleton .guess-cover,
.guess-card.is-skeleton .guess-title { visibility: hidden; }

.related-list { margin-top: 6px; }
.related-item {
  display: flex;
  align-items: center;
  padding: 8px 0;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
  user-select: none;
}
.related-cover-wrap {
  position: relative;
  width: 132px;
  height: 74px;
  flex: 0 0 132px;
  border-radius: 8px;
  background: #3A3F45;
  overflow: hidden;
}
.related-cover {
  width: 100%;
  height: 100%;
  display: block;
  object-fit: cover;
}
.related-cover.is-hidden { visibility: hidden; }
.related-main {
  flex: 1;
  min-width: 0;
  margin-left: 10px;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
}
.related-title {
  color: #F5F5F7;
  font-size: 13px;
  line-height: 1.4;
  max-height: 36px;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  overflow: hidden;
  text-overflow: ellipsis;
  word-break: break-word;
}
.related-meta {
  margin-top: 6px;
  max-width: 100%;
  color: #B8B8C0;
  font-size: 11px;
  line-height: 1.35;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.related-duration {
  margin-top: 4px;
  padding: 1px 6px;
  border-radius: 10px;
  background: #202530;
  color: #B8B8C0;
  font-size: 10px;
  line-height: 1.35;
}
.related-item.is-skeleton .related-cover-wrap { background: #262C38; }
.related-item.is-skeleton .related-cover,
.related-item.is-skeleton .related-title,
.related-item.is-skeleton .related-meta,
.related-item.is-skeleton .related-duration { visibility: hidden; }

.cover-fail {
  position: absolute;
  inset: 0;
  z-index: 2;
  background: #3A3F45;
  display: flex;
  align-items: center;
  justify-content: center;
}

.inline-comment-input-row {
  margin-top: 10px;
  display: flex;
  align-items: center;
}
.inline-comment-input {
  flex: 1;
  min-width: 0;
  height: 40px;
  padding: 0 12px;
  border: 1px solid #2C3444;
  border-radius: 12px;
  background: #202530;
  color: #F5F5F7;
  font-size: 13px;
  outline: none;
}
.inline-comment-input::placeholder { color: #7A7F8C; }
.inline-comment-input:focus { border-color: #3A4356; }
.inline-comment-send {
  flex-shrink: 0;
  margin-left: 8px;
  height: 36px;
  padding: 0 18px;
  border: 0;
  border-radius: 18px;
  background: #FE2C55;
  color: #fff;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
}
.inline-comment-send.sending { opacity: 0.6; }
.inline-comment-state {
  padding: 16px 0 8px;
  text-align: center;
  color: #7A7F8C;
  font-size: 13px;
  line-height: 1.5;
}
.inline-retry {
  border: 0;
  background: transparent;
  color: #7A7F8C;
  font-size: 13px;
  padding: 0;
  cursor: pointer;
}
.inline-comment-list { margin-top: 4px; }
.inline-comment-item { display: flex; padding: 8px 0; }
.inline-comment-avatar {
  width: 30px;
  height: 30px;
  flex: 0 0 30px;
  border-radius: 50%;
  object-fit: cover;
  background: #2B3342;
}
.inline-comment-avatar.fallback {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: #C5C9D4;
  font-size: 13px;
  font-weight: 600;
}
.inline-comment-main {
  flex: 1;
  min-width: 0;
  margin-left: 10px;
}
.inline-comment-top { display: flex; align-items: center; }
.inline-comment-name {
  flex: 1;
  min-width: 0;
  color: #B8B8C0;
  font-size: 12px;
  line-height: 1.4;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.inline-comment-time {
  flex-shrink: 0;
  margin-left: 8px;
  color: #7A7F8C;
  font-size: 11px;
  line-height: 1.4;
}
.inline-comment-text {
  margin-top: 3px;
  color: #F5F5F7;
  font-size: 14px;
  line-height: 1.55;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
  line-clamp: 3;
  overflow: hidden;
  word-break: break-word;
  white-space: pre-wrap;
}
.all-comments-btn {
  width: 100%;
  padding: 10px 0 6px;
  border: 0;
  background: transparent;
  color: #FF2C55;
  font-size: 13px;
  cursor: pointer;
}
.detail-toast {
  position: absolute;
  left: 50%;
  bottom: 24px;
  transform: translateX(-50%);
  z-index: 60;
  padding: 7px 14px;
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.78);
  color: #fff;
  font-size: 13px;
  white-space: nowrap;
  pointer-events: none;
}

.rec-footer {
  min-height: 44px;
  padding: 12px 0 0;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #7A7A85;
  font-size: 13px;
  text-align: center;
}
.rec-error-btn {
  border: 0;
  background: transparent;
  color: #7A7A85;
  font-size: 13px;
  padding: 0;
  cursor: pointer;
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

.app-dialog-mask {
  position: absolute;
  inset: 0;
  z-index: 70;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.55);
}
.app-dialog {
  width: 304px;
  max-width: calc(100% - 40px);
  box-sizing: border-box;
  padding: 26px 22px 18px;
  border-radius: 24px;
  background: #1B202A;
  border: 1px solid #2C3444;
  text-align: center;
}
.app-dialog-accent {
  width: 36px;
  height: 4px;
  margin: 0 auto;
  border-radius: 8px;
  background: linear-gradient(135deg, #FF7A8F, #FF4D6D, #FF2C55);
  opacity: 0.85;
}
.app-dialog-title {
  margin: 16px 0 0;
  color: #F5F5F7;
  font-size: 18px;
  font-weight: 700;
  line-height: 1.35;
}
.app-dialog-message {
  margin: 10px 0 0;
  color: #B8B8C0;
  font-size: 14px;
  line-height: 1.65;
}
.app-dialog-actions {
  display: flex;
  gap: 10px;
  margin-top: 22px;
}
.app-dialog-btn {
  flex: 1;
  height: 46px;
  border-radius: 24px;
  font-size: 15px;
  font-weight: 700;
  cursor: pointer;
}
.app-dialog-btn.secondary {
  background: #202530;
  border: 1px solid #2C3444;
  color: #B8B8C0;
}
.app-dialog-btn.primary {
  background: linear-gradient(315deg, #FF7A8F, #FF4D6D, #FF2C55);
  border: 1px solid rgba(255, 255, 255, 0.2);
  color: #fff;
}

.fade-enter-active, .fade-leave-active { transition: opacity 0.2s; }
.fade-enter-from, .fade-leave-to { opacity: 0; }

/* ---------------- 资源详情（对齐 ResourceDetailActivity） ---------------- */
.page-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: none;
  background: #171B24;
}
.page-scroll::-webkit-scrollbar { display: none; }
.page-scroll .detail-scroll {
  flex: none;
  min-height: 0;
  overflow: visible;
  padding: 0;
  background: #171B24;
}
.detail-info { padding: 14px 16px 24px; }
.lv-detail .detail-title {
  font-size: 17px;
  font-weight: 700;
  line-height: 1.5;
  max-height: none;
  overflow: visible;
}
.lv-detail .detail-title-text {
  display: block;
  -webkit-line-clamp: unset;
  line-clamp: unset;
  max-height: none;
  overflow: visible;
  white-space: normal;
}
.detail-category {
  display: inline-block;
  margin-top: 12px;
  padding: 3px 10px;
  border-radius: 12px;
  background: #202530;
  color: #FF2C55;
  font-size: 12px;
  line-height: 1.45;
}
.desc-label {
  margin-top: 16px;
  color: #B8B8C0;
  font-size: 13px;
  line-height: 1.4;
}
.lv-detail .desc {
  margin-top: 6px;
  color: #F5F5F7;
  font-size: 14px;
  line-height: 1.6;
}
.lv-detail .desc.collapsed {
  -webkit-line-clamp: 2;
  line-clamp: 2;
}
.lv-detail .desc-toggle {
  margin-top: 6px;
  padding: 6px 10px 6px 0;
  color: #FF2C55;
  font-size: 13px;
}
/* ===== 资源详情统一骨架屏 ===== */
.detail-body {
  position: relative;
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: #151724;
}
.rd-skeleton { background: #151724; }
</style>



