<script setup>
defineOptions({ name: 'AudioDetail' })
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { welfareApi, reportApi } from '@/api'
import { useAuthStore } from '@/stores/auth'
import { assetUrl } from '@/utils/request'
import CommentSheet from '@/components/CommentSheet.vue'
import iconShare from '@/assets/icons/share-white-full.png'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()

const audioId = computed(() => route.params.id)
const loading = ref(true)
const error = ref('')
const notFound = ref(false)
const detail = ref(null)
const commentOpen = ref(false)
const dialog = ref(null)
const toastMsg = ref('')
let toastTimer = null

function toast(msg) {
  if (!msg) return
  toastMsg.value = msg
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toastMsg.value = '' }, 2200)
}

function formatTime(sec) {
  const n = Math.max(0, Math.floor(Number(sec) || 0))
  const h = Math.floor(n / 3600)
  const m = Math.floor((n % 3600) / 60)
  const s = n % 60
  const p = (x) => String(x).padStart(2, '0')
  return h > 0 ? `${h}:${p(m)}:${p(s)}` : `${p(m)}:${p(s)}`
}

function normalizeRecommend(raw) {
  if (!Array.isArray(raw)) return []
  const current = String(route.params.id || '')
  const seen = new Set([current])
  return raw.map((x) => {
    const id = x?.id
    if (!id || seen.has(String(id))) return null
    seen.add(String(id))
    const duration = Number(x.duration) || 0
    return {
      id,
      title: String(x.title || '').trim() || '无标题',
      cover: assetUrl(x.cover || x.cover_url || (Array.isArray(x.cover_urls) ? x.cover_urls[0] : '') || ''),
      duration,
      audioUrl: assetUrl(x.audio_url || ''),
      canPlay: x.can_play === true || x.can_play === 1
    }
  }).filter(Boolean).slice(0, 6)
}

function normalizeDetail(raw) {
  const duration = Number(raw.duration) || 0
  const favRaw = raw.favorited ?? raw.is_favorited
  return {
    id: raw.id,
    title: String(raw.title || '').trim() || '无标题',
    authorName: String(raw.author_name || raw.authorName || '').trim() || '官方',
    createTime: String(raw.create_time || raw.createTime || '').trim(),
    cover: assetUrl(raw.cover || raw.cover_url || (Array.isArray(raw.cover_urls) ? raw.cover_urls[0] : '') || ''),
    duration,
    audioUrl: assetUrl(String(raw.audio_url || raw.audioUrl || '').trim()),
    canPlay: raw.can_play === true || raw.can_play === 1,
    needVip: raw.need_vip === true || raw.need_vip === 1,
    liked: raw.liked === true || Number(raw.liked) === 1,
    likeCount: Number(raw.like_count ?? raw.likeCount ?? 0) || 0,
    favorited: favRaw === true || Number(favRaw) === 1,
    favoriteCount: Number(raw.favorite_count ?? raw.favoriteCount ?? 0) || 0,
    commentCount: Number(raw.comment_count ?? raw.commentCount ?? 0) || 0,
    shareCount: Number(raw.share_count ?? raw.shareCount ?? 0) || 0,
    playCount: Number(raw.play_count ?? raw.playCount ?? 0) || 0,
    recommend: normalizeRecommend(raw.recommend)
  }
}

/* ---------------- 播放器状态 ---------------- */
const SPEED_OPTIONS = [1, 1.25, 1.5, 0.75]
const SPEED_LABELS = ['1.0x 倍速', '1.25x 倍速', '1.5x 倍速', '0.75x 倍速']
const SLEEP_OPTIONS = [0, 15, 30, 60]
const HINT_ERROR = '加载失败，点击重试'
const HINT_REPLAY = '重播'

let audio = null
let resettingAudio = false
const isPlaying = ref(false)
const currentTime = ref(0)
const audioDuration = ref(0)
const playerError = ref(false)
const isEnded = ref(false)
const playerHint = ref('')
const playReported = ref(false)
const speedIndex = ref(0)
const repeatMode = ref('off')
const sleepIndex = ref(0)
const sleepRemain = ref(0)
let sleepTimer = null

const playlist = computed(() => {
  const d = detail.value
  if (!d) return []
  const seen = new Set()
  const arr = [d, ...(d.recommend || [])]
  return arr.filter((x) => {
    if (!x?.id) return false
    const k = String(x.id)
    if (seen.has(k)) return false
    seen.add(k)
    return true
  })
})
const playlistIndex = computed(() => {
  const id = String(detail.value?.id || '')
  return playlist.value.findIndex((x) => String(x.id) === id)
})
const displayDuration = computed(() => {
  const d = Number(audioDuration.value) || 0
  if (Number.isFinite(d) && d > 0) return d
  return Number(detail.value?.duration) || 0
})
const totalDurationText = computed(() => formatTime(displayDuration.value))
const currentTimeText = computed(() => formatTime(displayCurrent.value))
const displayCurrent = computed(() => seekDrag.active ? seekDrag.time : currentTime.value)
const progressPercent = computed(() => {
  if (!(displayDuration.value > 0)) return 0
  return Math.min(100, Math.max(0, (displayCurrent.value / displayDuration.value) * 100))
})
const speedLabel = computed(() => SPEED_LABELS[speedIndex.value] || SPEED_LABELS[0])
const sleepLabel = computed(() => {
  if (sleepRemain.value <= 0) return '定时关闭'
  const m = Math.floor(sleepRemain.value / 60)
  const s = sleepRemain.value % 60
  return `定时 ${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
})
const repeatToast = computed(() => repeatMode.value === 'one' ? '单曲循环' : repeatMode.value === 'all' ? '列表循环' : '顺序播放')

function createAudio() {
  audio = new Audio()
  audio.preload = 'metadata'
  audio.addEventListener('loadedmetadata', onLoadedMeta)
  audio.addEventListener('durationchange', onLoadedMeta)
  audio.addEventListener('timeupdate', onTimeUpdate)
  audio.addEventListener('playing', onPlaying)
  audio.addEventListener('play', onPlay)
  audio.addEventListener('pause', onPause)
  audio.addEventListener('ended', onEnded)
  audio.addEventListener('error', onError)
}
function destroyAudio() {
  if (!audio) return
  resettingAudio = true
  try {
    audio.pause()
    audio.removeAttribute('src')
    audio.load()
  } catch (_) {}
  audio = null
}
function onLoadedMeta() {
  if (!audio) return
  const d = Number(audio.duration)
  if (Number.isFinite(d) && d > 0) audioDuration.value = d
}
function onTimeUpdate() {
  if (!audio) return
  if (seekDrag.active) return
  currentTime.value = Number(audio.currentTime) || 0
}
function onPlaying() {
  isPlaying.value = true
  playerError.value = false
  isEnded.value = false
  playerHint.value = ''
  reportPlayOnce()
}
function onPlay() {
  if (playerError.value) return
  isPlaying.value = true
}
function onPause() {
  isPlaying.value = false
}
function onEnded() {
  isPlaying.value = false
  if (!detail.value?.canPlay) return
  if (repeatMode.value === 'one') {
    try { audio.currentTime = 0; audio.play().catch(() => {}) } catch (_) {}
    return
  }
  if (repeatMode.value === 'all' && playlist.value.length > 0) {
    const idx = playlistIndex.value
    if (idx >= 0 && idx < playlist.value.length - 1) {
      switchTo(playlist.value[idx + 1].id)
      return
    }
    if (playlist.value.length > 1) {
      switchTo(playlist.value[0].id)
      return
    }
    try { audio.currentTime = 0; audio.play().catch(() => {}) } catch (_) {}
    return
  }
  isEnded.value = true
  playerHint.value = HINT_REPLAY
  currentTime.value = displayDuration.value
}
function onError() {
  if (resettingAudio || !audio || !audio.getAttribute('src')) return
  playerError.value = true
  isPlaying.value = false
  isEnded.value = false
  playerHint.value = HINT_ERROR
}
function reportPlayOnce() {
  if (playReported.value) return
  const d = detail.value
  if (!d?.id || !d.canPlay) return
  playReported.value = true
  welfareApi.audioPlay(d.id).catch(() => {})
}
function resetPlayerForLoad() {
  playerError.value = false
  isEnded.value = false
  playerHint.value = ''
  isPlaying.value = false
  currentTime.value = 0
  audioDuration.value = 0
  playReported.value = false
  if (audio) {
    resettingAudio = true
    try {
      audio.pause()
      audio.removeAttribute('src')
      audio.load()
    } catch (_) {}
    resettingAudio = false
  }
}
function prepareAudio(url, autoPlay = false) {
  if (!audio) return
  const safe = String(url || '').trim()
  if (!safe) return
  resettingAudio = true
  try {
    audio.pause()
    audio.src = safe
    audio.loop = repeatMode.value === 'one'
    audio.playbackRate = SPEED_OPTIONS[speedIndex.value] || 1
    audio.currentTime = 0
    audio.load()
  } catch (_) {}
  resettingAudio = false
  playerError.value = false
  isEnded.value = false
  playerHint.value = ''
  if (autoPlay) {
    const p = audio.play()
    if (p && typeof p.catch === 'function') {
      p.catch((e) => {
        if (e?.name === 'NotAllowedError' || e?.name === 'AbortError') {
          isPlaying.value = false
          return
        }
        playerError.value = true
        isPlaying.value = false
        playerHint.value = HINT_ERROR
      })
    }
  }
}
function togglePlay() {
  const d = detail.value
  if (!d) return
  if (!d.canPlay) {
    showNeedVipDialog()
    return
  }
  if (playerError.value) {
    retryPlayback()
    return
  }
  if (!audio || !d.audioUrl) {
    toast('暂无可播放音频')
    return
  }
  if (audio.paused) {
    if (isEnded.value || audio.ended) {
      try { audio.currentTime = 0 } catch (_) {}
      isEnded.value = false
      playerHint.value = ''
    }
    const p = audio.play()
    if (p && typeof p.catch === 'function') p.catch(() => { isPlaying.value = false })
  } else {
    audio.pause()
  }
}
function retryPlayback() {
  const d = detail.value
  if (!d?.canPlay) return
  const url = d.audioUrl
  if (!url) return
  prepareAudio(url, false)
  isPlaying.value = false
}
function onHintClick() {
  const d = detail.value
  if (!d) return
  if (!d.canPlay) {
    showNeedVipDialog()
    return
  }
  if (playerError.value) {
    retryPlayback()
    return
  }
  if (isEnded.value) {
    try { audio.currentTime = 0 } catch (_) {}
    isEnded.value = false
    playerHint.value = ''
    const p = audio.play()
    if (p && typeof p.catch === 'function') p.catch(() => { isPlaying.value = false })
  }
}
function cycleRepeatMode() {
  if (!detail.value?.canPlay) return
  const next = repeatMode.value === 'off' ? 'one' : repeatMode.value === 'one' ? 'all' : 'off'
  repeatMode.value = next
  if (audio) audio.loop = next === 'one'
  toast(repeatToast.value)
}
function playSibling(delta) {
  if (!detail.value?.canPlay) return
  if (!playlist.value.length) {
    toast('暂无相邻曲目')
    return
  }
  const idx = playlistIndex.value
  if (idx < 0) {
    toast('暂无相邻曲目')
    return
  }
  const target = idx + delta
  if (target < 0) {
    toast('已经是第一首')
    return
  }
  if (target >= playlist.value.length) {
    toast('已经是最后一首')
    return
  }
  const item = playlist.value[target]
  if (item && String(item.id) !== String(detail.value.id)) switchTo(item.id)
}
function switchTo(id) {
  if (!id || String(id) === String(detail.value?.id)) return
  router.push('/welfare/audio/' + id)
}
function cycleSpeed() {
  if (!detail.value?.canPlay) return
  speedIndex.value = (speedIndex.value + 1) % SPEED_OPTIONS.length
  if (audio) {
    try { audio.playbackRate = SPEED_OPTIONS[speedIndex.value] } catch (_) {}
  }
  toast(speedLabel.value)
}
function clearSleepTimer() {
  if (sleepTimer) clearInterval(sleepTimer)
  sleepTimer = null
}
function cycleSleepTimer() {
  if (!detail.value?.canPlay) return
  sleepIndex.value = (sleepIndex.value + 1) % SLEEP_OPTIONS.length
  clearSleepTimer()
  const minutes = SLEEP_OPTIONS[sleepIndex.value]
  if (minutes <= 0) {
    sleepRemain.value = 0
    toast('定时关闭')
    return
  }
  sleepRemain.value = minutes * 60
  toast(`${minutes} 分钟后自动暂停`)
  sleepTimer = setInterval(() => {
    sleepRemain.value -= 1
    if (sleepRemain.value <= 0) {
      clearSleepTimer()
      sleepRemain.value = 0
      sleepIndex.value = 0
      if (audio) audio.pause()
      isPlaying.value = false
      toast('定时结束，已暂停')
    }
  }, 1000)
}

/* ---------------- 进度条拖动 ---------------- */
const seekTrackEl = ref(null)
const seekDrag = reactive({ active: false, time: 0 })
function seekTimeFromEvent(e) {
  const el = seekTrackEl.value
  if (!el || !(displayDuration.value > 0)) return 0
  const rect = el.getBoundingClientRect()
  const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / Math.max(1, rect.width)))
  return ratio * displayDuration.value
}
function onSeekDown(e) {
  if (!detail.value?.canPlay) return
  if (e.pointerType === 'mouse' && e.button !== 0) return
  if (!(displayDuration.value > 0)) return
  seekDrag.active = true
  seekDrag.time = seekTimeFromEvent(e)
  currentTime.value = seekDrag.time
  try { e.currentTarget.setPointerCapture?.(e.pointerId) } catch (_) {}
}
function onSeekMove(e) {
  if (!seekDrag.active) return
  seekDrag.time = seekTimeFromEvent(e)
  currentTime.value = seekDrag.time
}
function onSeekUp(e) {
  if (!seekDrag.active) return
  const t = seekDrag.time
  seekDrag.active = false
  try { e.currentTarget.releasePointerCapture?.(e.pointerId) } catch (_) {}
  if (audio && displayDuration.value > 0) {
    try { audio.currentTime = t } catch (_) {}
    currentTime.value = t
    isEnded.value = false
    if (playerHint.value === HINT_REPLAY) playerHint.value = ''
  }
}
function onSeekCancel() {
  if (!seekDrag.active) return
  seekDrag.active = false
  currentTime.value = audio ? Number(audio.currentTime) || 0 : 0
}

/* ---------------- 详情加载 ---------------- */
let loadSeq = 0
async function loadDetail() {
  const seq = ++loadSeq
  loading.value = true
  error.value = ''
  notFound.value = false
  detail.value = null
  dialog.value = null
  commentOpen.value = false
  sheet.value = null
  resetPlayerForLoad()
  try {
    const data = await welfareApi.audioDetail(audioId.value)
    if (seq !== loadSeq) return
    const raw = data?.audio || data?.detail || data
    detail.value = normalizeDetail(raw || {})
    document.title = `${detail.value.title || '语音详情'} - 96社区`
    renderAndPlay()
  } catch (e) {
    if (seq !== loadSeq) return
    const code = Number(e?.code || e?.httpStatus || 0)
    if (code === 403) {
      const guest = !auth.isLogin
      error.value = e?.message || '当前无法查看该内容'
      dialog.value = {
        title: guest ? '登录后查看' : '无法查看',
        message: error.value,
        negative: '再逛逛',
        positive: guest ? '登录 / 注册' : (auth.vipEnabled ? '去开通会员' : '知道了'),
        action: guest ? 'login' : (auth.vipEnabled ? 'vip' : '')
      }
    } else if (code === 404) {
      notFound.value = true
      error.value = '内容不存在或已下架'
    } else {
      error.value = '加载失败，请稍后重试'
    }
  } finally {
    if (seq === loadSeq) loading.value = false
  }
}
function renderAndPlay() {
  const d = detail.value
  if (!d) return
  audioDuration.value = d.duration || 0
  if (d.canPlay && d.audioUrl) {
    prepareAudio(d.audioUrl, true)
  }
}
function closeDialog() { dialog.value = null }
function onDialogPositive() {
  const action = dialog.value?.action
  dialog.value = null
  if (action === 'login') router.push({ name: 'login', query: { redirect: route.fullPath } })
  else if (action === 'vip') router.push('/vip')
}
function showNeedVipDialog() {
  dialog.value = {
    title: '需要会员',
    message: '开通会员后可听',
    negative: '再逛逛',
    positive: '开通会员',
    action: 'vip'
  }
}

/* ---------------- 点赞 / 收藏 / 评论 / 分享 ---------------- */
const likeBusy = ref(false)
const favBusy = ref(false)
function needLogin() {
  toast('请先登录后再操作')
  router.push({ name: 'login', query: { redirect: route.fullPath } })
}
async function toggleLike() {
  const d = detail.value
  if (!d || likeBusy.value) return
  if (!auth.isLogin) { needLogin(); return }
  const oldLiked = d.liked
  const oldCount = d.likeCount
  const next = !oldLiked
  d.liked = next
  d.likeCount = Math.max(0, oldCount + (next ? 1 : -1))
  likeBusy.value = true
  try {
    const res = await welfareApi.like('audio', d.id)
    if (res && res.liked !== undefined) d.liked = res.liked === true || Number(res.liked) === 1
    if (res && res.like_count !== undefined) d.likeCount = Math.max(0, Number(res.like_count) || 0)
    else if (res && res.count !== undefined) d.likeCount = Math.max(0, Number(res.count) || 0)
  } catch (e) {
    d.liked = oldLiked
    d.likeCount = oldCount
    toast(e?.message || '操作失败，请稍后重试')
  } finally {
    likeBusy.value = false
  }
}
async function toggleFavorite() {
  const d = detail.value
  if (!d || favBusy.value) return
  if (!auth.isLogin) { needLogin(); return }
  const oldFav = d.favorited
  const oldCount = d.favoriteCount
  const next = !oldFav
  d.favorited = next
  d.favoriteCount = Math.max(0, oldCount + (next ? 1 : -1))
  favBusy.value = true
  try {
    const res = await welfareApi.favoriteToggle('audio', d.id)
    if (res) {
      const fv = res.favorited ?? res.is_favorited
      if (fv !== undefined) d.favorited = fv === true || Number(fv) === 1
      if (res.count !== undefined) d.favoriteCount = Math.max(0, Number(res.count) || 0)
      else if (res.favorite_count !== undefined) d.favoriteCount = Math.max(0, Number(res.favorite_count) || 0)
    }
    toast(d.favorited ? '已收藏' : '已取消收藏')
  } catch (e) {
    d.favorited = oldFav
    d.favoriteCount = oldCount
    toast(e?.message || '操作失败，请稍后重试')
  } finally {
    favBusy.value = false
  }
}
function openComments() {
  if (!auth.isLogin) { needLogin(); return }
  commentOpen.value = true
}
function onCommentCount(total) {
  if (detail.value) detail.value.commentCount = Number(total) || 0
}
function commentLabel() {
  const n = Number(detail.value?.commentCount) || 0
  return n > 0 ? `${n}条评论` : '评论'
}
function reportShare(id) {
  if (!auth.isLogin || !id) return
  welfareApi.share('audio', id).then((res) => {
    if (detail.value && String(detail.value.id) === String(id) && res && res.share_count !== undefined) {
      detail.value.shareCount = Math.max(0, Number(res.share_count) || 0)
    }
  }).catch(() => {})
}
async function shareVoice() {
  const d = detail.value
  if (!d) return
  const id = d.id
  const url = window.location.href
  const payload = { title: d.title || '96社区', text: d.title || '', url }
  try {
    if (navigator.share) {
      await navigator.share(payload)
      reportShare(id)
      return
    }
  } catch (e) {
    if (e?.name === 'AbortError') return
  }
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(url)
    } else {
      const ta = document.createElement('textarea')
      ta.value = url
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.select()
      const ok = document.execCommand('copy')
      ta.remove()
      if (!ok) throw new Error('copy failed')
    }
    reportShare(id)
    toast('链接已复制')
  } catch (_) {
    toast('分享失败，请手动复制地址')
  }
}

/* ---------------- 底部弹层：播放列表 / 更多 / 音频信息 / 举报 ---------------- */
const sheet = ref(null)
const REPORT_REASONS = ['违法违规', '侵权', '垃圾广告', '色情低俗', '其他']
const sheetTitle = computed(() => {
  const s = sheet.value
  if (!s) return ''
  if (s.type === 'playlist') return `播放列表 (${playlist.value.length})`
  if (s.type === 'more') return '更多'
  if (s.type === 'info') return '音频信息'
  if (s.type === 'report') return '举报'
  return ''
})
const sheetRows = computed(() => {
  const s = sheet.value
  if (!s) return []
  if (s.type === 'more') {
    return [
      { key: 'info', label: '音频信息', icon: 'info' },
      { key: 'copy', label: '复制音频链接', icon: 'copy' },
      { key: 'report', label: '举报该语音', icon: 'report', danger: true }
    ]
  }
  if (s.type === 'report') return REPORT_REASONS.map((r) => ({ key: r, label: r, icon: '' }))
  return []
})
const audioInfoMessage = computed(() => {
  const d = detail.value
  if (!d) return ''
  const dash = (v) => (v === undefined || v === null || String(v).trim() === '' ? '—' : String(v).trim())
  return [
    `标题：${dash(d.title)}`,
    `署名：${dash(d.authorName)}`,
    `时长：${d.duration > 0 ? formatTime(d.duration) : '—'}`,
    `发布时间：${dash(d.createTime)}`,
    `内容 ID：${d.id ? String(d.id) : '—'}`
  ].join('\n')
})
function closeSheet() { sheet.value = null }
function openMoreSheet() {
  if (!detail.value) return
  sheet.value = { type: 'more' }
}
function openPlaylistSheet() {
  if (!detail.value?.canPlay) return
  sheet.value = { type: 'playlist' }
}
function copyAudioLink() {
  const url = detail.value?.audioUrl || ''
  if (!url) {
    toast('暂无可复制的链接')
    return
  }
  const copy = async () => {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(url)
    } else {
      const ta = document.createElement('textarea')
      ta.value = url
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.select()
      const ok = document.execCommand('copy')
      ta.remove()
      if (!ok) throw new Error('copy failed')
    }
    toast('链接已复制')
  }
  copy().catch(() => toast('复制失败，请手动复制'))
}
async function submitReport(reason) {
  const d = detail.value
  if (!d?.id) return
  try {
    await reportApi.submit({ target_type: 'audio', target_id: String(d.id), reason })
    toast('举报已提交，我们会尽快处理')
  } catch (e) {
    toast(e?.message || '操作失败，请稍后重试')
  }
}
function onSheetPick(row) {
  const s = sheet.value
  if (!s) return
  if (s.type === 'more') {
    if (row.key === 'info') {
      sheet.value = { type: 'info' }
    } else if (row.key === 'copy') {
      sheet.value = null
      copyAudioLink()
    } else if (row.key === 'report') {
      sheet.value = null
      if (!auth.isLogin) {
        toast('请先登录后再操作')
        router.push({ name: 'login', query: { redirect: route.fullPath } })
      } else {
        sheet.value = { type: 'report' }
      }
    }
    return
  }
  if (s.type === 'report') {
    const reason = row.key
    sheet.value = null
    submitReport(reason)
  }
}
function onPickPlaylist(idx) {
  const item = playlist.value[idx]
  sheet.value = null
  if (item && String(item.id) !== String(detail.value?.id)) switchTo(item.id)
}

/* ---------------- 推荐 / 路由 ---------------- */
const displayRecommend = computed(() => {
  const d = detail.value
  if (!d) return []
  return (d.recommend || []).filter((x) => String(x.id) !== String(d.id)).slice(0, 6)
})
function openRecommend(item) {
  if (!item?.id) return
  router.push('/welfare/audio/' + item.id)
}
function goBack() {
  if (window.history.length > 1) router.back()
  else router.push('/welfare')
}

watch(() => route.params.id, (id, old) => {
  if (id && id !== old) {
    loadDetail()
  }
})

onMounted(() => {
  createAudio()
  loadDetail()
})
onBeforeUnmount(() => {
  clearTimeout(toastTimer)
  clearSleepTimer()
  loadSeq += 1
  destroyAudio()
})
</script>

<template>
  <div class="voice-detail" :class="{ locked: detail && !detail.canPlay }">
    <header class="voice-bar">
      <button class="bar-btn" type="button" aria-label="返回" @click="goBack">
        <svg viewBox="0 0 512 512" width="24" height="24" aria-hidden="true">
          <path d="M328 112L184 256l144 144" fill="none" stroke="currentColor" stroke-width="40" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>
      <div class="bar-title">{{ detail?.title || '语音' }}</div>
      <button class="bar-btn" type="button" aria-label="分享" @click="shareVoice">
        <img :src="iconShare" alt="" />
      </button>
      <button class="bar-btn more-btn" type="button" aria-label="更多" @click="openMoreSheet">⋯</button>
    </header>

    <div class="voice-body">
      <Transition name="sv-cross">
        <div v-if="loading" key="skeleton" class="sv-sk-panel vs-skeleton" aria-hidden="true">
          <div class="vs-sk-inner">
            <span class="sv-sk-box vs-sk-disc"></span>
            <span class="sv-sk-box vs-sk-title"></span>
            <span class="sv-sk-box vs-sk-author"></span>
            <div class="vs-sk-pills">
              <span v-for="n in 3" :key="n" class="sv-sk-box vs-sk-pill"></span>
            </div>
            <div class="vs-sk-chips">
              <span v-for="n in 3" :key="n" class="sv-sk-box vs-sk-chip"></span>
            </div>
            <div class="vs-sk-progress">
              <span class="sv-sk-box vs-sk-time"></span>
              <span class="sv-sk-box vs-sk-track"></span>
              <span class="sv-sk-box vs-sk-time"></span>
            </div>
            <div class="vs-sk-controls">
              <span class="sv-sk-box vs-sk-ctrl"></span>
              <span class="sv-sk-box vs-sk-ctrl"></span>
              <span class="sv-sk-box vs-sk-play"></span>
              <span class="sv-sk-box vs-sk-ctrl"></span>
              <span class="sv-sk-box vs-sk-ctrl"></span>
            </div>
            <div class="vs-sk-features">
              <span class="sv-sk-box vs-sk-feature"></span>
              <span class="sv-sk-box vs-sk-feature"></span>
            </div>
            <span class="sv-sk-box vs-sk-rec-title"></span>
            <div class="vs-sk-rec-grid">
              <div v-for="n in 3" :key="n" class="vs-sk-rec-card">
                <span class="sv-sk-box vs-sk-rec-cover"></span>
                <span class="sv-sk-box vs-sk-rec-line"></span>
              </div>
            </div>
          </div>
        </div>

        <div v-else-if="error && !detail" key="state" class="voice-state">
          <p>{{ error }}</p>
          <button class="state-retry" type="button" @click="loadDetail">重试</button>
        </div>

        <div v-else-if="detail" key="content" class="voice-scroll">
      <div class="voice-inner">
        <div class="disc" :class="{ playing: isPlaying && detail.canPlay }">
          <img v-if="detail.cover" class="disc-cover" :src="detail.cover" alt="" draggable="false" />
          <span v-else class="disc-cover disc-cover-empty" aria-hidden="true"></span>
          <span class="disc-hole" aria-hidden="true"></span>
        </div>

        <h1 class="song-title">{{ detail.title }}</h1>
        <div class="song-author">{{ detail.authorName }} · 语音</div>

        <div class="action-row">
          <button class="pill action-pill" :class="{ 'like-active': detail.liked }" type="button" aria-label="点赞" :disabled="likeBusy" @click="toggleLike">
            <svg viewBox="0 0 1024 1024" class="pill-icon" aria-hidden="true">
              <path fill="currentColor" d="M739.584 70.592c-92.224 0-177.792 63.04-228.224 109.568C460.864 133.632 375.36 70.592 283.008 70.592 108.48 70.592 0 176.96 0 348.16 0 492.8 130.688 608.256 131.2 608.64l340.544 328.512c10.432 10.432 24.448 16.256 39.552 16.256s29.056-5.824 39.296-16l341.248-328.64c30.656-29.376 130.752-134.848 130.752-260.544C1022.656 176.96 914.176 70.592 739.584 70.592z" />
            </svg>
            <span class="pill-count">{{ detail.likeCount }}</span>
          </button>
          <button class="pill action-pill" :class="{ 'fav-active': detail.favorited }" type="button" aria-label="收藏" :disabled="favBusy" @click="toggleFavorite">
            <svg viewBox="0 0 24 24" class="pill-icon" aria-hidden="true">
              <path fill="currentColor" d="M12 2.6l2.87 5.82 6.42.93-4.65 4.53 1.1 6.4L12 17.26l-5.74 3.02 1.1-6.4L2.71 9.35l6.42-.93z" />
            </svg>
            <span class="pill-count">{{ detail.favoriteCount }}</span>
          </button>
          <button v-if="auth.commentOpen" class="pill action-pill" type="button" aria-label="评论" @click="openComments">
            <svg viewBox="0 0 24 24" class="pill-icon" aria-hidden="true">
              <path fill="currentColor" d="M4 4h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9.4L5 21.2V18H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zm3 5v2h10V9H7zm0 4v2h6v-2H7z" />
            </svg>
            <span class="pill-count">{{ commentLabel() }}</span>
          </button>
        </div>

        <div class="chip-row">
          <span class="pill chip">语音</span>
          <span v-if="detail.duration > 0" class="pill chip">{{ formatTime(detail.duration) }}</span>
          <span class="pill chip">无损</span>
        </div>

        <div class="progress-row" :class="{ disabled: !detail.canPlay }">
          <span class="time-text">{{ currentTimeText }}</span>
          <div
            ref="seekTrackEl"
            class="seek-hit"
            role="slider"
            :aria-valuemin="0"
            :aria-valuemax="Math.floor(displayDuration)"
            :aria-valuenow="Math.floor(displayCurrent)"
            @pointerdown="onSeekDown"
            @pointermove="onSeekMove"
            @pointerup="onSeekUp"
            @pointercancel="onSeekCancel"
          >
            <div class="seek-track">
              <div class="seek-fill" :style="{ width: progressPercent + '%' }"></div>
              <span class="seek-thumb" :style="{ left: progressPercent + '%' }"></span>
            </div>
          </div>
          <span class="time-text total">{{ totalDurationText }}</span>
        </div>

        <div class="controls-row">
          <button class="ctrl-btn loop-btn" :class="{ off: repeatMode === 'off' }" type="button" aria-label="循环播放模式" :disabled="!detail.canPlay" @click="cycleRepeatMode">
            <svg v-if="repeatMode !== 'one'" viewBox="0 0 24 24" width="28" height="28" aria-hidden="true">
              <path fill="currentColor" d="M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4z" />
            </svg>
            <svg v-else viewBox="0 0 24 24" width="28" height="28" aria-hidden="true">
              <path fill="currentColor" d="M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4zM13 15V9h-1l-2 1v1h1.5v4H13z" />
            </svg>
          </button>
          <button class="ctrl-btn prev-btn" type="button" aria-label="上一首" :disabled="!detail.canPlay" @click="playSibling(-1)">
            <svg viewBox="0 0 24 24" width="34" height="34" aria-hidden="true">
              <path fill="currentColor" d="M6.2 5.4h2.2v13.2H6.2zM19.4 5.4v13.2L9.2 12z" />
            </svg>
          </button>
          <button class="play-btn" type="button" :aria-label="!detail.canPlay ? '仅会员可听' : (isPlaying ? '暂停' : '播放')" @click="togglePlay">
            <svg v-if="!detail.canPlay" viewBox="0 0 24 24" width="40" height="40" aria-hidden="true">
              <path fill="#fff" d="M17 9h-1V7a4 4 0 0 0-8 0v2H7a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2zm-7-2a2 2 0 0 1 4 0v2h-4V7zm2 11a2 2 0 1 1 0-4 2 2 0 0 1 0 4z" />
            </svg>
            <svg v-else-if="isPlaying" viewBox="0 0 28 28" width="40" height="40" aria-hidden="true">
              <path fill="#fff" d="M6.75 3A2.75 2.75 0 0 0 4 5.75v16.5A2.75 2.75 0 0 0 6.75 25h3a2.75 2.75 0 0 0 2.75-2.75V5.75A2.75 2.75 0 0 0 9.75 3zm11.5 0a2.75 2.75 0 0 0-2.75 2.75v16.5A2.75 2.75 0 0 0 18.25 25h3A2.75 2.75 0 0 0 24 22.25V5.75A2.75 2.75 0 0 0 21.25 3z" />
            </svg>
            <svg v-else viewBox="0 0 28 28" width="40" height="40" aria-hidden="true">
              <path fill="#fff" d="M10.138 3.382C8.304 2.31 6 3.632 6 5.756v16.489c0 2.123 2.304 3.445 4.138 2.374l14.697-8.59c1.552-.907 1.552-3.15 0-4.057z" />
            </svg>
          </button>
          <button class="ctrl-btn next-btn" type="button" aria-label="下一首" :disabled="!detail.canPlay" @click="playSibling(1)">
            <svg viewBox="0 0 24 24" width="34" height="34" aria-hidden="true">
              <path fill="currentColor" d="M4.6 5.4v13.2L14.8 12zM15.6 5.4h2.2v13.2h-2.2z" />
            </svg>
          </button>
          <button class="ctrl-btn playlist-btn" type="button" aria-label="播放列表" :disabled="!detail.canPlay" @click="openPlaylistSheet">
            <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true">
              <path fill="currentColor" d="M3.6 6h11.2v1.9H3.6zM3.6 11.05h11.2v1.9H3.6zM3.6 16.1h7v1.9h-7zM16.2 13.6l5 3.4-5 3.4z" />
            </svg>
          </button>
        </div>

        <button v-if="!detail.canPlay" class="pill play-locked" type="button" @click="showNeedVipDialog">仅会员可听</button>
        <button v-if="playerHint" class="player-hint" type="button" @click="onHintClick">{{ playerHint }}</button>

        <div class="feature-row">
          <button class="pill feature-pill" type="button" :disabled="!detail.canPlay" @click="cycleSpeed">{{ speedLabel }}</button>
          <button class="pill feature-pill sleep-pill" type="button" :disabled="!detail.canPlay" @click="cycleSleepTimer">
            <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
              <path fill="currentColor" d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2zm0 18a8 8 0 1 1 8-8 8 8 0 0 1-8 8zm1-13h-2v6l5.25 3.15 1-1.65-4.25-2.5z" />
            </svg>
            <span>{{ sleepLabel }}</span>
          </button>
        </div>

        <template v-if="displayRecommend.length">
          <div class="recommend-title">相关推荐</div>
          <div class="recommend-grid">
            <button
              v-for="item in displayRecommend"
              :key="item.id"
              class="recommend-card"
              type="button"
              @click="openRecommend(item)"
            >
              <span class="recommend-cover">
                <img v-if="item.cover" :src="item.cover" alt="" loading="lazy" draggable="false" />
                <span v-if="item.duration > 0" class="recommend-badge">{{ formatTime(item.duration) }}</span>
              </span>
              <span class="recommend-name">{{ item.title }}</span>
            </button>
          </div>
        </template>
      </div>
        </div>
      </Transition>
    </div>

    <!-- 播放列表 / 更多 / 音频信息 / 举报 弹层 -->
    <Teleport to="body">
      <Transition name="sheet-fade">
        <div v-if="sheet" class="sheet-mask" @click.self="closeSheet">
          <div class="sheet-panel" role="dialog" aria-modal="true">
            <div class="sheet-handle"></div>
            <div class="sheet-head">
              <span class="sheet-title">{{ sheetTitle }}</span>
              <button class="sheet-close" type="button" @click="closeSheet">关闭</button>
            </div>

            <div v-if="sheet.type === 'info'" class="sheet-message">{{ audioInfoMessage }}</div>

            <div v-else-if="sheet.type === 'playlist'" class="sheet-list">
              <div v-if="!playlist.length" class="sheet-empty">列表暂无其它曲目</div>
              <template v-else>
                <template v-for="(item, idx) in playlist" :key="item.id">
                  <button
                    class="sheet-row"
                    :class="{ current: String(item.id) === String(detail?.id) }"
                    type="button"
                    @click="onPickPlaylist(idx)"
                  >
                    <span class="row-leading">{{ String(item.id) === String(detail?.id) ? '♪' : idx + 1 }}</span>
                    <span class="row-title">{{ item.title || '无标题' }}</span>
                    <span v-if="item.duration > 0" class="row-trailing">{{ formatTime(item.duration) }}</span>
                  </button>
                  <div v-if="idx < playlist.length - 1" class="row-divider"></div>
                </template>
              </template>
            </div>

            <div v-else class="sheet-list">
              <template v-for="(row, idx) in sheetRows" :key="row.key">
                <button class="sheet-row" :class="{ danger: row.danger }" type="button" @click="onSheetPick(row)">
                  <span class="row-icon" aria-hidden="true">
                    <svg v-if="row.icon === 'info'" viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M11 7h2v2h-2zm0 4h2v6h-2zm1-9a10 10 0 1 0 10 10A10 10 0 0 0 12 2zm0 18a8 8 0 1 1 8-8 8 8 0 0 1-8 8z" /></svg>
                    <svg v-else-if="row.icon === 'copy'" viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M16 1H6a2 2 0 0 0-2 2v12h2V3h10zm3 4H10a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2zm0 16h-9V7h9z" /></svg>
                    <svg v-else-if="row.icon === 'report'" viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M6 3v18h2v-7h11l-2-4 2-4H8V3zm2 3h9.2l-1 2 1 2H8z" /></svg>
                  </span>
                  <span class="row-title">{{ row.label }}</span>
                </button>
                <div v-if="idx < sheetRows.length - 1" class="row-divider"></div>
              </template>
            </div>
          </div>
        </div>
      </Transition>
    </Teleport>

    <CommentSheet
      v-model="commentOpen"
      :video-id="detail?.id || ''"
      kind="audio"
      @count-change="onCommentCount"
    />

    <Transition name="fade">
      <div v-if="dialog" class="app-dialog-mask" @click.self="closeDialog">
        <div class="app-dialog" role="dialog" aria-modal="true">
          <h3 class="app-dialog-title">{{ dialog.title }}</h3>
          <p class="app-dialog-message">{{ dialog.message }}</p>
          <div class="app-dialog-actions">
            <button v-if="dialog.negative" class="app-dialog-btn secondary" type="button" @click="closeDialog">{{ dialog.negative }}</button>
            <button class="app-dialog-btn primary" type="button" @click="onDialogPositive">{{ dialog.positive }}</button>
          </div>
        </div>
      </div>
    </Transition>

    <Transition name="fade">
      <div v-if="toastMsg" class="detail-toast">{{ toastMsg }}</div>
    </Transition>
  </div>
</template>

<style scoped>
.voice-detail {
  position: relative;
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  background: linear-gradient(180deg, #200C14 0%, #080609 100%);
  color: #FCF6F8;
  overflow: hidden;
  font-family: -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', sans-serif;
}
button { font-family: inherit; }

.voice-bar {
  height: 56px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  padding: 0 4px;
  box-sizing: border-box;
}
.bar-btn {
  width: 40px; height: 40px; flex-shrink: 0; padding: 8px; border: 0; border-radius: 50%;
  background: transparent; color: #FCF6F8; display: flex; align-items: center; justify-content: center;
  cursor: pointer; box-sizing: border-box;
}
.bar-btn img { width: 20px; height: 20px; object-fit: contain; display: block; }
.more-btn { padding: 0; font-size: 22px; line-height: 1; }
.bar-title {
  flex: 1; min-width: 0; text-align: center; font-size: 15px; font-weight: 700; color: #FCF6F8;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}

.voice-state {
  flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 18px; padding: 0 32px; text-align: center;
}
.voice-state p { margin: 0; color: #B0969E; font-size: 14px; line-height: 1.6; }
.state-retry {
  min-width: 96px; height: 44px; padding: 0 28px; border: 0; border-radius: 22px;
  background: #FF2C55; color: #fff; font-size: 14px; font-weight: 500; cursor: pointer;
}
.two-dots { display: inline-flex; align-items: center; gap: 6px; }
.two-dots .dot { width: 8px; height: 8px; border-radius: 50%; animation: dotBounce 1s infinite ease-in-out; }
.two-dots .dot-blue { background: #2F8CFF; animation-delay: -.15s; }
.two-dots .dot-red { background: #FF2C55; }
@keyframes dotBounce { 0%,100% { transform: translateY(-4px); opacity: .5; } 50% { transform: translateY(4px); opacity: 1; } }

.voice-scroll { flex: 1; min-height: 0; overflow-y: auto; overflow-x: hidden; -webkit-overflow-scrolling: touch; scrollbar-width: none; }
.voice-scroll::-webkit-scrollbar { display: none; }
.voice-inner {
  width: 100%; max-width: 480px; margin: 0 auto; box-sizing: border-box;
  padding: 8px 24px 28px; display: flex; flex-direction: column; align-items: center;
}

/* 旋转唱片：盘面 + 圆形封面 58% + 26px 轴孔 */
.disc {
  position: relative;
  width: clamp(120px, calc(100vw - 128px), 208px);
  height: clamp(120px, calc(100vw - 128px), 208px);
  margin-top: 16px;
  flex-shrink: 0;
  border-radius: 50%;
  background: #160F14 url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 264 264'%3E%3Ccircle cx='132' cy='132' r='132' fill='%23160F14'/%3E%3Cg fill='none' stroke='%232E1E26' stroke-width='1'%3E%3Ccircle cx='132' cy='132' r='128'/%3E%3Ccircle cx='132' cy='132' r='120'/%3E%3Ccircle cx='132' cy='132' r='112'/%3E%3Ccircle cx='132' cy='132' r='104'/%3E%3Ccircle cx='132' cy='132' r='96'/%3E%3Ccircle cx='132' cy='132' r='88'/%3E%3Ccircle cx='132' cy='132' r='80'/%3E%3C/g%3E%3C/svg%3E") center / 100% 100% no-repeat;
  animation: discSpin 20s linear infinite;
  animation-play-state: paused;
  transition: opacity .2s ease;
}
.disc.playing { animation-play-state: running; }
.locked .disc { opacity: .5; animation-play-state: paused; }
@keyframes discSpin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
.disc-cover {
  position: absolute; left: 50%; top: 50%; width: 58%; height: 58%;
  transform: translate(-50%, -50%); border-radius: 50%; object-fit: cover; display: block;
  background: #160F14; user-select: none; -webkit-user-drag: none;
}
.disc-cover-empty { background: linear-gradient(180deg, #FF5C8A 0%, #6E3B63 100%); }
.disc-hole {
  position: absolute; left: 50%; top: 50%; width: 26px; height: 26px;
  transform: translate(-50%, -50%); border-radius: 50%; background: #080609;
}

.song-title {
  margin: 22px 0 0; width: 100%; text-align: center; color: #FCF6F8;
  font-size: 22px; line-height: 1.4; font-weight: 700; word-break: break-word;
  display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden;
}
.song-author {
  margin-top: 8px; width: 100%; text-align: center; color: #B0969E; font-size: 13px; line-height: 1.4;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}

.pill {
  display: inline-flex; align-items: center; justify-content: center; box-sizing: border-box;
  height: 30px; padding: 0 14px; border-radius: 15px;
  background: rgba(255, 70, 110, 0.10); border: 1px solid rgba(255, 70, 110, 0.24);
  color: #FFD6E0; font-size: 12px; line-height: 1; white-space: nowrap;
}
.action-row { margin-top: 12px; display: flex; align-items: center; justify-content: center; gap: 10px; flex-wrap: wrap; }
.action-pill { gap: 6px; cursor: pointer; }
.action-pill:disabled { opacity: .7; }
.pill-icon { width: 18px; height: 18px; display: block; flex-shrink: 0; color: #FFD6E0; }
.pill-count { font-size: 12px; color: #FFD6E0; }
.action-pill.like-active .pill-icon { color: #FF2C55; }
.action-pill.fav-active .pill-icon,
.action-pill.fav-active .pill-count { color: #FFB303; }

.chip-row { margin-top: 14px; display: flex; align-items: center; justify-content: center; gap: 8px; flex-wrap: wrap; }
.chip { cursor: default; }

.progress-row { margin-top: 26px; width: 100%; display: flex; align-items: center; }
.progress-row.disabled { pointer-events: none; }
.progress-row.disabled .time-text { opacity: .4; }
.progress-row.disabled .seek-hit { opacity: .4; }
.time-text { flex: 0 0 44px; color: #B0969E; font-size: 11px; line-height: 1.4; }
.time-text.total { text-align: right; }
.seek-hit { flex: 1; min-width: 0; height: 24px; margin: 0 8px; display: flex; align-items: center; cursor: pointer; touch-action: none; }
.seek-track { position: relative; width: 100%; height: 4px; border-radius: 2px; background: rgba(255, 255, 255, 0.2); }
.seek-fill { position: absolute; left: 0; top: 0; height: 100%; border-radius: 2px; background: #FF2C55; }
.seek-thumb {
  position: absolute; top: 50%; width: 9px; height: 9px; border-radius: 50%; background: #fff;
  transform: translate(-50%, -50%); pointer-events: none; box-shadow: 0 0 2px rgba(0, 0, 0, .35);
}

.controls-row { margin-top: 18px; width: 100%; display: flex; align-items: center; justify-content: center; }
.ctrl-btn {
  flex: 1 1 0; height: 44px; min-width: 0; padding: 0; border: 0; background: transparent;
  color: #ECC4CE; display: inline-flex; align-items: center; justify-content: center; cursor: pointer;
}
.ctrl-btn:disabled { opacity: .4; cursor: default; }
.loop-btn.off { opacity: .45; }
.loop-btn.off:disabled { opacity: .28; }
.play-btn {
  flex: 0 0 88px; width: 88px; height: 88px; margin: 0 10px; padding: 24px; box-sizing: border-box;
  border: 0; border-radius: 50%; background: #FF2C55; color: #fff;
  display: inline-flex; align-items: center; justify-content: center; cursor: pointer;
}
.play-btn svg { display: block; }

.play-locked { margin-top: 12px; height: auto; padding: 6px 14px; border-radius: 15px; font-size: 12px; cursor: pointer; }
.player-hint {
  margin-top: 12px; padding: 6px 10px 6px 0; border: 0; background: transparent;
  color: #FF2C55; font-size: 13px; line-height: 1.4; cursor: pointer;
}
.feature-row { margin-top: 18px; display: flex; align-items: center; justify-content: center; gap: 10px; }
.feature-pill { cursor: pointer; }
.feature-pill:disabled { opacity: .4; cursor: default; }
.sleep-pill { gap: 4px; }

.recommend-title { margin-top: 28px; width: 100%; color: #FCF6F8; font-size: 16px; font-weight: 700; line-height: 1.4; }
.recommend-grid { margin-top: 12px; width: 100%; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px 8px; }
.recommend-card {
  display: flex; flex-direction: column; min-width: 0; padding: 0 0 8px; border: 0; border-radius: 12px;
  background: #1E1015; color: #FCF6F8; text-align: left; cursor: pointer; overflow: hidden;
}
.recommend-cover { position: relative; width: 100%; aspect-ratio: 16 / 9; background: #2A1A20; display: block; overflow: hidden; }
.recommend-cover img { width: 100%; height: 100%; object-fit: cover; display: block; }
.recommend-badge {
  position: absolute; right: 5px; bottom: 5px; padding: 1px 5px; border-radius: 4px;
  background: rgba(0, 0, 0, .65); color: #FCF6F8; font-size: 10px; line-height: 1.4;
}
.recommend-name {
  margin-top: 6px; padding: 0 8px; font-size: 12px; line-height: 1.45; min-height: 2.9em;
  display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden;
  word-break: break-word; color: #FCF6F8;
}

/* 底部弹层 */
.sheet-mask { position: fixed; inset: 0; z-index: 1000; display: flex; align-items: flex-end; justify-content: center; background: transparent; }
.sheet-panel {
  width: 100%; max-width: 520px; max-height: 78vh; display: flex; flex-direction: column;
  background: #160F14; border-radius: 20px 20px 0 0; box-sizing: border-box;
  padding-bottom: env(safe-area-inset-bottom, 0px); overflow: hidden;
  box-shadow: 0 -8px 30px rgba(0, 0, 0, .35);
}
.sheet-handle { width: 40px; height: 4px; margin: 12px auto 8px; border-radius: 2px; background: rgba(255, 255, 255, .3); flex-shrink: 0; }
.sheet-head { display: flex; align-items: center; padding: 4px 20px 8px; flex-shrink: 0; }
.sheet-title { flex: 1; min-width: 0; color: #FCF6F8; font-size: 16px; font-weight: 700; line-height: 1.4; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sheet-close { border: 0; background: transparent; color: #B0969E; font-size: 14px; padding: 6px 2px 6px 10px; cursor: pointer; flex-shrink: 0; }
.sheet-message { padding: 4px 20px 12px; color: #FCF6F8; font-size: 14px; line-height: 1.9; white-space: pre-line; overflow-y: auto; }
.sheet-list { max-height: 55vh; overflow-y: auto; padding: 0 20px 8px; box-sizing: border-box; scrollbar-width: none; }
.sheet-list::-webkit-scrollbar { display: none; }
.sheet-empty { padding: 32px 0; text-align: center; color: #B0969E; font-size: 14px; }
.sheet-row {
  width: 100%; height: 56px; display: flex; align-items: center; padding: 0 8px; box-sizing: border-box;
  border: 0; border-radius: 12px; background: transparent; color: #FCF6F8; font-size: 15px;
  text-align: left; cursor: pointer;
}
.sheet-row:active { background: rgba(255, 255, 255, .06); }
.sheet-row.current { background: rgba(255, 70, 110, 0.10); }
.sheet-row.current .row-leading,
.sheet-row.current .row-title,
.sheet-row.danger .row-title,
.sheet-row.danger .row-icon { color: #FF2C55; }
.row-icon { width: 20px; height: 20px; margin-right: 12px; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; color: #FCF6F8; }
.row-leading { width: 28px; flex-shrink: 0; text-align: center; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; color: #B0969E; font-size: 13px; }
.row-title { flex: 1; min-width: 0; margin-left: 8px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-size: 15px; }
.sheet-row.current .row-title, .sheet-row.current .row-leading { color: #FF2C55; }
.row-trailing { margin-left: 8px; color: #B0969E; font-size: 13px; flex-shrink: 0; }
.row-divider { height: 1px; background: rgba(255, 255, 255, .12); }

.detail-toast {
  position: fixed; left: 50%; bottom: 70px; transform: translateX(-50%); z-index: 1200;
  max-width: 80%; padding: 10px 18px; border-radius: 20px; background: rgba(0, 0, 0, .82);
  color: #fff; font-size: 13px; text-align: center; pointer-events: none;
}
.app-dialog-mask {
  position: fixed; inset: 0; z-index: 1100; background: rgba(0, 0, 0, .55);
  display: flex; align-items: center; justify-content: center; padding: 0 32px;
}
.app-dialog { width: 100%; max-width: 320px; background: #1B202A; border-radius: 18px; padding: 22px 20px 18px; text-align: center; box-shadow: 0 10px 40px rgba(0, 0, 0, .4); }
.app-dialog-title { margin: 0; font-size: 17px; font-weight: 700; color: #F5F5F7; }
.app-dialog-message { margin: 12px 0 0; font-size: 14px; line-height: 1.6; color: #B8B8C0; }
.app-dialog-actions { display: flex; gap: 10px; margin-top: 20px; }
.app-dialog-btn { flex: 1; height: 42px; border-radius: 21px; font-size: 14px; cursor: pointer; }
.app-dialog-btn.secondary { background: transparent; border: 1px solid #2C3444; color: #B8B8C0; }
.app-dialog-btn.primary { border: 0; background: #FF2C55; color: #fff; font-weight: 700; }

.fade-enter-active, .fade-leave-active { transition: opacity .18s; }
.fade-enter-from, .fade-leave-to { opacity: 0; }
.sheet-fade-enter-active, .sheet-fade-leave-active { transition: opacity .2s; }
.sheet-fade-enter-active .sheet-panel, .sheet-fade-leave-active .sheet-panel { transition: transform .24s cubic-bezier(.22, .61, .36, 1); }
.sheet-fade-enter-from, .sheet-fade-leave-to { opacity: 0; }
.sheet-fade-enter-from .sheet-panel, .sheet-fade-leave-to .sheet-panel { transform: translateY(100%); }

/* 窄屏适配 */
@media (max-width: 340px) {
  .voice-inner { padding-left: 16px; padding-right: 16px; }
  .play-btn { flex-basis: 72px; width: 72px; height: 72px; padding: 18px; }
  .ctrl-btn svg { width: 24px; height: 24px; }
}

/* ===== 语音详情统一骨架屏 ===== */
.voice-body {
  position: relative;
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.vs-skeleton { background: linear-gradient(180deg, #200C14 0%, #080609 100%); }
.vs-skeleton .sv-sk-box { background: rgba(255, 228, 238, .11); }
.vs-sk-inner {
  width: 100%; max-width: 480px; margin: 0 auto; box-sizing: border-box;
  padding: 8px 24px 28px; display: flex; flex-direction: column; align-items: center;
}
.vs-sk-disc { width: clamp(120px, calc(100vw - 128px), 208px); aspect-ratio: 1; border-radius: 50%; margin-top: 16px; flex-shrink: 0; }
.vs-sk-title { width: 68%; height: 22px; border-radius: 6px; margin-top: 22px; }
.vs-sk-author { width: 36%; height: 12px; border-radius: 5px; margin-top: 10px; }
.vs-sk-pills { display: flex; gap: 10px; margin-top: 14px; }
.vs-sk-pill { width: 64px; height: 32px; border-radius: 16px; }
.vs-sk-chips { display: flex; gap: 8px; margin-top: 14px; }
.vs-sk-chip { width: 44px; height: 20px; border-radius: 10px; opacity: .8; }
.vs-sk-progress { width: 100%; display: flex; align-items: center; gap: 8px; margin-top: 26px; }
.vs-sk-time { width: 34px; height: 9px; border-radius: 4px; flex: 0 0 auto; }
.vs-sk-track { flex: 1; height: 4px; border-radius: 2px; }
.vs-sk-controls { width: 100%; display: flex; align-items: center; justify-content: space-around; margin-top: 18px; }
.vs-sk-ctrl { width: 34px; height: 34px; border-radius: 50%; }
.vs-sk-play { width: 64px; height: 64px; border-radius: 50%; }
.vs-sk-features { display: flex; gap: 10px; margin-top: 20px; }
.vs-sk-feature { width: 86px; height: 30px; border-radius: 15px; }
.vs-sk-rec-title { width: 72px; height: 15px; border-radius: 5px; margin-top: 26px; align-self: flex-start; }
.vs-sk-rec-grid { width: 100%; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin-top: 12px; }
.vs-sk-rec-card { min-width: 0; display: flex; flex-direction: column; }
.vs-sk-rec-cover { width: 100%; aspect-ratio: 1; border-radius: 10px; }
.vs-sk-rec-line { width: 76%; height: 10px; border-radius: 4px; margin-top: 7px; }
</style>