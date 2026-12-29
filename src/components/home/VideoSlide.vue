<script setup>
import { ref, computed, watch, nextTick, onBeforeUnmount } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { videoApi, userApi } from '@/api'
import { useAuthStore } from '@/stores/auth'
import { assetUrl } from '@/utils/request'
import { collectPlayCandidates, chooseInitialMediaUrl, nextMediaCandidate, markMediaSuccess, clearMediaFailures } from '@/utils/mediaFallback'
import { playerMuted } from '@/utils/playerState'
import iconAddLight from '@/assets/icons/add-light.png'
import iconOkRed from '@/assets/icons/ok-red.png'
import iconLove from '@/assets/icons/love.svg'
import iconLoved from '@/assets/icons/loved.svg'
import { playSpringPop } from '@/utils/springPop'
import playTracker from '@/utils/playTracker'
import { videoLayout, getVideoFillMode, VIDEO_FILL_MODES } from '@/utils/videoLayout'
import iconComment from '@/assets/icons/comment.svg'
import iconStarWhite from '@/assets/icons/star-white.svg'
import iconStarActive from '@/assets/icons/star-active.svg'
import iconShare from '@/assets/icons/share-white-full.png'
import iconMute from '@/assets/icons/mute.svg'
import iconPlay from '@/assets/icons/play.svg'
import ShareSheet from '@/components/ShareSheet.vue'

const props = defineProps({
  item: { type: Object, required: true },
  previewSeconds: { type: Number, default: 0 },
  forcePreviewSeconds: { type: Number, default: 0 },
  active: { type: Boolean, default: false },
  pageActive: { type: Boolean, default: true },
  commentsOpen: { type: Boolean, default: false },
  commentDragY: { type: Number, default: 0 },
  commentDragging: { type: Boolean, default: false },
  commentClosing: { type: Boolean, default: false },
  commentExpanded: { type: Boolean, default: false },
  // 短视频板块：竖屏画面底部对齐并只裁顶部，横屏/方图仍按原方式显示
  bottomFill: { type: Boolean, default: false },
  // 非当前条目时由列表调度：true 表示只做静默缓冲，不播放、不出声
  preload: { type: Boolean, default: false }
})
const emit = defineEmits(['notify', 'openComments', 'openUser', 'likeChanged', 'favoriteChanged', 'followChanged', 'shareChanged', 'dislike', 'unlock', 'unlocked', 'needRefreshUrls', 'playStarted', 'preloadStart', 'preloadReady', 'preloadError'])

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const rootEl = ref(null)
const videoEl = ref(null)
const corsFallback = ref(false)
const progressEl = ref(null)
const loveBursts = ref([])
let burstSeq = 0
let singleTapTimer = null
let lastTapTime = 0
let lastTapX = 0
let lastTapY = 0
let likeSeq = 0

const muted = playerMuted
const playing = ref(false)
const loading = ref(false)
const failed = ref(false)
const activeSrc = ref('')
let pendingSeekTime = 0
let urlRefreshTimer = null
let urlRefreshRequestedFor = ''
let preloadSig = ''
const playCandidates = computed(() => collectPlayCandidates(props.item))
function playSignature() {
  return `${props.item.id}||${playCandidates.value.join('\n')}`
}
const videoPreload = computed(() => (props.preload || (props.active && props.pageActive)) ? 'auto' : 'none')
const mediaW = ref(0)
const mediaH = ref(0)
const fillMode = computed(() => {
  const w = Number(props.item.width) || mediaW.value || 0
  const h = Number(props.item.height) || mediaH.value || 0
  if (props.bottomFill && (w <= 0 || h <= 0 || h > w)) return 'bottom'
  return getVideoFillMode(w, h, videoLayout.stageW, videoLayout.stageH)
})
function clearUrlRefreshWait() {
  if (urlRefreshTimer) clearTimeout(urlRefreshTimer)
  urlRefreshTimer = null
}
const scrubbing = ref(false)
const duration = ref(0)
const current = ref(0)
const localUnlocked = ref(Number(props.item.unlocked) === 1)
const previewLocked = ref(false)
const previewTip = ref('')
const needRecharge = ref(false)
const gateBusy = ref(false)

const likeImgEl = ref(null)
let lastLikePop = 0
function popLikeHeart() {
  const now = performance.now()
  if (now - lastLikePop < 140) return
  lastLikePop = now
  playSpringPop(likeImgEl.value)
}
// 收藏与点赞同款弹簧阻尼回弹；分享只回弹，不变颜色
const favImgEl = ref(null)
const shareImgEl = ref(null)
let lastFavPop = 0
let lastSharePop = 0
function popFavStar() {
  const now = performance.now()
  if (now - lastFavPop < 140) return
  lastFavPop = now
  playSpringPop(favImgEl.value)
}
function popShareBtn() {
  const now = performance.now()
  if (now - lastSharePop < 140) return
  lastSharePop = now
  playSpringPop(shareImgEl.value)
}
const liked = ref(!!props.item.liked)
const favorited = ref(!!props.item.favorited)
const followed = ref(!!props.item.author?.following)
const favBusy = ref(false)
const followBusy = ref(false)
const likeCount = ref(Number(props.item.likeCount) || 0)
const collectCount = ref(Number(props.item.collectCount) || 0)
const shareCount = ref(Number(props.item.shareCount) || 0)
const shareOpen = ref(false)
const shareUrl = computed(() => `${window.location.origin}/play/${props.item.id}`)

watch(() => props.item.id, () => {
  try { playTracker.endPlay() } catch (_) {}
  liked.value = !!props.item.liked
  favorited.value = !!props.item.favorited
  followed.value = !!props.item.author?.following
  favBusy.value = false
  followBusy.value = false
  likeCount.value = Number(props.item.likeCount) || 0
  collectCount.value = Number(props.item.collectCount) || 0
  shareCount.value = Number(props.item.shareCount) || 0
  shareOpen.value = false
  duration.value = Number(props.item.duration) || 0
  current.value = 0
  failed.value = false
  localUnlocked.value = Number(props.item.unlocked) === 1
  previewLocked.value = false
  previewTip.value = ''
  needRecharge.value = false
  gateBusy.value = false
  likeSeq += 1
  loveBursts.value = []
  clearTimeout(singleTapTimer)
  singleTapTimer = null
  lastTapTime = 0
})

watch(
  () => [props.item.id, playCandidates.value.join('\n')],
  ([newId, newSig], old) => {
    const oldId = old ? old[0] : undefined
    const oldSig = old ? old[1] : undefined
    const sameItem = newId === oldId
    if (sameItem && oldSig !== undefined && newSig !== oldSig) {
      // 同一个视频换了新播放地址（过期续签）：保留当前进度，重新加载后再播
      const v = videoEl.value
      const at = Number.isFinite(v?.currentTime) && v.currentTime > 0.05
        ? v.currentTime
        : (current.value > 0.05 ? current.value : 0)
      pendingSeekTime = at
      clearUrlRefreshWait()
      urlRefreshRequestedFor = ''
      failed.value = false
      activeSrc.value = chooseInitialMediaUrl(playCandidates.value)
      if (props.active && props.pageActive && activeSrc.value) {
        loading.value = true
        nextTick(() => {
          const nv = videoEl.value
          if (!nv || !props.active || !props.pageActive) return
          try { nv.load() } catch (_) {}
          nv.muted = muted.value
          const p = nv.play()
          if (p && p.catch) {
            p.catch(() => {
              loading.value = false
              playing.value = false
            })
          }
        })
      } else if (!activeSrc.value) {
        loading.value = false
      }
    } else {
      pendingSeekTime = 0
      activeSrc.value = chooseInitialMediaUrl(playCandidates.value)
    }
  },
  { immediate: true }
)

const cover = computed(() => assetUrl(props.item.cover))
const avatar = computed(() => assetUrl(props.item.author?.avatar))
const authorName = computed(() => props.item.author?.nickname || '未知作者')
const avatarChar = computed(() => authorName.value.slice(0, 1))
const isLandscape = computed(() => props.item.width && props.item.height && props.item.width > props.item.height)
const canPlay = computed(() => !!activeSrc.value)
const unlockPrice = computed(() => {
  const raw = props.item?.price
  const n = (raw === undefined || raw === null) ? (Number(auth.site?.unlock_video_coins) || 0) : Number(raw)
  return Math.max(0, Number.isFinite(n) ? n : 0)
})
// 强制收费（charge_mode=1 且价格>0）：VIP 也必须付金币，不能被会员豁免试看
const isForceCharge = computed(() => Number(props.item?.charge_mode) === 1 && unlockPrice.value > 0)
const previewLimit = computed(() => {
  const base = Math.max(0, Number(props.previewSeconds) || 0)
  if (base > 0) return base
  if (isForceCharge.value && Number(props.item?.unlocked) !== 1) {
    const force = Math.max(0, Number(props.forcePreviewSeconds) || 0)
    return force > 0 ? force : 1
  }
  return 0
})
const isDurationWithinLimit = computed(() => {
  const lim = previewLimit.value
  if (lim <= 0) return false
  const d = duration.value || Number(props.item.duration) || 0
  return d > 0 && d <= lim
})
// 试看限制只作用于「当前条目」：0 秒 / 会员 / 已解锁 / 片长本身不超过试看秒数 → 不拦截
const previewLimited = computed(() => previewLimit.value > 0 && !localUnlocked.value && !isDurationWithinLimit.value)
const goldLabel = computed(() => {
  if (!auth.isLogin) return '登录解锁'
  if (needRecharge.value) return '去充值'
  return unlockPrice.value > 0 ? `金币解锁（${unlockPrice.value} 金币）` : '金币解锁'
})
const showUnlockBar = computed(() => auth.isLogin && previewLimited.value && canPlay.value)
const unlockBarText = computed(() => {
  const d = duration.value || Number(props.item.duration) || 0
  return d > 0 ? `解锁完整视频 ${fmtClock(d)}` : '解锁完整视频'
})
const pct = computed(() => {
  const d = duration.value || Number(props.item.duration) || 0
  if (!d) return 0
  return Math.min(100, Math.max(0, (current.value / d) * 100))
})
// 复刻参考项目 BaseVideo：时长 > 15 秒常显；否则仅拖动或暂停时显示
const showProgressDetail = computed(() => {
  const d = duration.value || Number(props.item.duration) || 0
  return d > 15 || scrubbing.value || !playing.value
})

function fmt(n) {
  n = Number(n) || 0
  if (n >= 100000000) return (n / 100000000).toFixed(1) + '亿'
  if (n >= 10000) return (n / 10000).toFixed(1) + '万'
  return String(n)
}

function fmtTime(s) {
  s = Math.max(0, Math.floor(Number(s) || 0))
  const m = Math.floor(s / 60)
  const r = s % 60
  return `${m}:${String(r).padStart(2, '0')}`
}

function fmtClock(s) {
  s = Math.max(0, Math.floor(Number(s) || 0))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const r = s % 60
  const pad = (n) => (n < 10 ? `0${n}` : String(n))
  return h > 0 ? `${h}:${pad(m)}:${pad(r)}` : `${pad(m)}:${pad(r)}`
}

function previewPauseAt() {
  if (!previewLimited.value) return 0
  const lim = previewLimit.value
  if (lim <= 0) return 0
  const d = duration.value || Number(props.item.duration) || 0
  return d > 0 ? Math.min(lim, d) : lim
}

function holdPreview() {
  if (!previewLimited.value) return
  const v = videoEl.value
  const at = previewPauseAt()
  previewLocked.value = true
  previewTip.value = ''
  needRecharge.value = false
  if (v) {
    try { v.pause() } catch (_) {}
    if (at > 0 && (v.currentTime || 0) > at + 0.02) {
      try { v.currentTime = at } catch (_) {}
    }
  }
  if (at > 0) current.value = at
  scrubbing.value = false
  playing.value = false
  loading.value = false
  stopProgressRaf()
}

function maybeHoldPreview() {
  if (!previewLimited.value) return false
  const v = videoEl.value
  if (!v) return false
  if (previewLocked.value) {
    try { v.pause() } catch (_) {}
    return true
  }
  const at = previewPauseAt()
  if (at > 0 && (v.currentTime || 0) >= at - 0.05) {
    holdPreview()
    return true
  }
  return false
}

watch(() => props.item.unlocked, (val) => {
  if (Number(val) !== 1) return
  const wasLocked = previewLocked.value
  localUnlocked.value = true
  previewLocked.value = false
  previewTip.value = ''
  needRecharge.value = false
  if (wasLocked) resumeAfterUnlock()
})

watch(previewLimited, (on) => {
  if (on) return
  previewLocked.value = false
  previewTip.value = ''
  needRecharge.value = false
})

function resumeAfterUnlock() {
  if (!props.active || !props.pageActive) return
  const v = videoEl.value
  if (!v) return
  if (v.error) {
    try { v.load() } catch (_) {}
  }
  v.muted = muted.value
  loading.value = true
  const p = v.play()
  if (p && p.catch) {
    p.catch(() => {
      loading.value = false
      playing.value = false
    })
  }
}

async function onGoldClick() {
  if (gateBusy.value) return
  if (!auth.isLogin) {
    router.push({ name: 'login', query: { redirect: route.fullPath } })
    return
  }
  if (needRecharge.value) {
    router.push({ name: 'memberCenter', query: { tab: 'coin' } })
    return
  }
  if (localUnlocked.value) return
  gateBusy.value = true
  previewTip.value = ''
  try {
    const res = await videoApi.unlock(props.item.id)
    const ok = res && (res.unlocked === true || Number(res.unlocked) === 1)
    if (!ok) {
      previewTip.value = '解锁失败，请稍后重试'
      return
    }
    localUnlocked.value = true
    previewLocked.value = false
    needRecharge.value = false
    previewTip.value = ''
    emit('unlocked', props.item.id)
    emit('notify', '解锁成功')
    resumeAfterUnlock()
  } catch (err) {
    const code = Number(err?.code || 0)
    const msg = String(err?.message || '').trim()
    if (code === 401) {
      previewTip.value = msg || '请先登录'
    } else if (code === 422) {
      previewTip.value = msg || '金币不足，请先充值'
      if (msg.includes('金币不足')) needRecharge.value = true
    } else {
      previewTip.value = msg || '解锁失败，请稍后重试'
    }
    if (previewLimited.value) previewLocked.value = true
  } finally {
    gateBusy.value = false
  }
}

function goMemberCenter() {
  router.push({ name: 'memberCenter' })
}

function onUnlockBarClick() {
  onGoldClick()
}

function noop() {}

let resumeOnReturn = false
let progressRaf = 0

// 只静默缓冲、不播放：由 VerticalFeed 按优先级调度（下一条 > 再下一条）
function beginInactivePreload() {
  if (props.active || !props.preload || !props.pageActive || !canPlay.value) return
  nextTick(() => {
    const v = videoEl.value
    if (!v || props.active || !props.preload || !props.pageActive || !canPlay.value) return
    const sig = playSignature()
    emit('preloadStart', { id: props.item.id, sig })
    try { v.preload = 'auto' } catch (_) {}
    const reuse = preloadSig === sig && !v.error && v.readyState > 0
    if (!reuse) {
      preloadSig = sig
      try { v.load() } catch (_) {}
    }
    if (v.readyState >= 3) emit('preloadReady', { id: props.item.id, sig })
  })
}

function abortInactivePreload() {
  if (props.active) return
  const v = videoEl.value
  preloadSig = ''
  if (!v) return
  try { v.preload = 'none' } catch (_) {}
  if (!v.paused) {
    try { v.pause() } catch (_) {}
  }
  if (v.readyState > 0 || v.currentSrc) {
    try { v.currentTime = 0 } catch (_) {}
    try { v.load() } catch (_) {}
  }
  loading.value = false
  playing.value = false
}

watch(
  [() => props.active, () => props.pageActive, () => props.preload, () => playSignature(), () => activeSrc.value],
  ([active, page, preload]) => {
    if (active && page) return
    if (!active && preload && page) beginInactivePreload()
    else if (!active) abortInactivePreload()
  },
  { immediate: true, flush: 'post' }
)

function start() {
  resumeOnReturn = false
  if (!props.active || !props.pageActive) return
  emit('notify', '')
  if (!activeSrc.value || failed.value) {
    clearMediaFailures(playCandidates.value)
    activeSrc.value = chooseInitialMediaUrl(playCandidates.value)
    failed.value = false
    pendingSeekTime = 0
  }
  nextTick(() => {
    const v = videoEl.value
    if (!v || !canPlay.value) return
    failed.value = false
    loading.value = true
    if (v.error || v.readyState === 0) {
      try { v.load() } catch (_) {}
    }
    try { v.currentTime = 0 } catch (_) {}
    v.muted = muted.value
    const p = v.play()
    if (p && p.catch) {
      p.catch(() => {
        loading.value = false
        playing.value = false
      })
    }
  })
}

function stop() {
  try { playTracker.endPlay() } catch (_) {}
  resumeOnReturn = false
  stopProgressRaf()
  previewLocked.value = false
  previewTip.value = ''
  needRecharge.value = false
  gateBusy.value = false
  const v = videoEl.value
  if (!v) return
  v.pause()
  try { v.currentTime = 0 } catch (_) {}
  playing.value = false
  loading.value = false
  current.value = 0
  scrubbing.value = false
}

watch(() => props.active, (a) => {
  if (a) start()
  else stop()
}, { immediate: true, flush: 'post' })

function pauseForPage() {
  try { playTracker.endPlay() } catch (_) {}
  const v = videoEl.value
  resumeOnReturn = !!(v && !v.paused && !v.ended)
  if (v) {
    try { v.pause() } catch (_) {}
    if (!scrubbing.value) current.value = v.currentTime
  }
  stopProgressRaf()
  playing.value = false
  loading.value = false
}

function resumeForPage() {
  if (!props.active || !props.pageActive) return
  const hadError = failed.value
  failed.value = false
  if (!resumeOnReturn && !hadError) return
  resumeOnReturn = false
  if (previewLocked.value) return
  if (hadError) {
    pendingSeekTime = 0
    clearMediaFailures(playCandidates.value)
    const next = chooseInitialMediaUrl(playCandidates.value)
    if (next) activeSrc.value = next
  }
  nextTick(() => {
    const v = videoEl.value
    if (!v || !canPlay.value) return
    v.muted = muted.value
    if (v.error || hadError || v.readyState === 0) {
      try { v.load() } catch (_) {}
    }
    loading.value = true
    const p = v.play()
    if (p && p.catch) {
      p.catch(() => {
        loading.value = false
        playing.value = false
      })
    }
  })
}

watch(() => props.pageActive, (visible) => {
  if (visible) resumeForPage()
  else pauseForPage()
})

function onTap() {
  if (!props.active) return
  if (!canPlay.value) {
    emit('notify', props.item.section === 'long' ? '长视频需开通会员后在 App 内观看' : '该内容暂不可播放')
    return
  }
  if (previewLocked.value) return
  const v = videoEl.value
  if (!v) return
  if (failed.value) {
    // 先向首页要一份新播放地址（旧地址多半是签名过期），等新地址回来自动续播
    const sig = playSignature()
    const at = Number.isFinite(v.currentTime) && v.currentTime > 0.05
      ? v.currentTime
      : (current.value > 0.05 ? current.value : 0)
    if (props.active && props.pageActive && urlRefreshRequestedFor !== sig) {
      pendingSeekTime = at
      failed.value = false
      loading.value = true
      urlRefreshRequestedFor = sig
      emit('needRefreshUrls', { id: props.item.id, time: at })
      clearUrlRefreshWait()
      urlRefreshTimer = setTimeout(() => {
        if (sig === playSignature()) {
          loading.value = false
          failed.value = true
        }
      }, 5000)
      return
    }
    failed.value = false
    pendingSeekTime = at
    clearMediaFailures(playCandidates.value)
    activeSrc.value = chooseInitialMediaUrl(playCandidates.value) || activeSrc.value
    start()
    return
  }
  if (v.paused) {
    v.play().catch(() => {})
  } else {
    v.pause()
  }
}

function onMeta() {
  const v = videoEl.value
  if (!v) return
  if (v.videoWidth > 0 && v.videoHeight > 0) {
    mediaW.value = v.videoWidth
    mediaH.value = v.videoHeight
  }
  if (isFinite(v.duration) && v.duration > 0) duration.value = v.duration
  if (pendingSeekTime > 0) {
    const at = pendingSeekTime
    pendingSeekTime = 0
    try {
      const max = isFinite(v.duration) && v.duration > 0 ? v.duration : at
      v.currentTime = Math.min(at, max)
    } catch (_) {}
  }
}

function onTime() {
  const v = videoEl.value
  if (!v) return
  if (!dragState.active) current.value = v.currentTime
  if (isFinite(v.duration) && v.duration > 0) duration.value = v.duration
  try { playTracker.progressPlay(v.currentTime || 0, isFinite(v.duration) && v.duration > 0 ? v.duration : duration.value) } catch (_) {}
  maybeHoldPreview()
}

function onSeeked() {
  if (!previewLimited.value) return
  const v = videoEl.value
  if (!v) return
  const at = previewPauseAt()
  if (at > 0 && (v.currentTime || 0) > at + 0.05) holdPreview()
}

function onSeeking() {
  if (!previewLimited.value) return
  const v = videoEl.value
  if (!v) return
  const at = previewPauseAt()
  if (at > 0 && (v.currentTime || 0) > at + 0.05) holdPreview()
}

function stopProgressRaf() {
  if (progressRaf) cancelAnimationFrame(progressRaf)
  progressRaf = 0
}
function progressRafTick() {
  const v = videoEl.value
  if (!v || v.paused || v.ended) {
    progressRaf = 0
    if (v && !scrubbing.value) current.value = v.currentTime
    maybeHoldPreview()
    return
  }
  if (!dragState.active) current.value = v.currentTime
  if (isFinite(v.duration) && v.duration > 0) duration.value = v.duration
  if (maybeHoldPreview()) {
    progressRaf = 0
    return
  }
  progressRaf = requestAnimationFrame(progressRafTick)
}
function startProgressRaf() {
  if (!progressRaf) progressRaf = requestAnimationFrame(progressRafTick)
}
function onPlay() {
  if (previewLocked.value && previewLimited.value) {
    const v = videoEl.value
    if (v) {
      try { v.pause() } catch (_) {}
      const at = previewPauseAt()
      if (at > 0 && (v.currentTime || 0) > at + 0.02) {
        try { v.currentTime = at } catch (_) {}
      }
    }
    return
  }
  playing.value = true
  startProgressRaf()
}
function onCanPlay() {
  loading.value = false
  if (!props.active && props.preload) {
    emit('preloadReady', { id: props.item.id, sig: playSignature() })
  }
  if (activeSrc.value) markMediaSuccess(activeSrc.value)
}
function onPlaying() {
  loading.value = false
  playing.value = true
  failed.value = false
  if (props.active) emit('playStarted', { id: props.item.id, sig: playSignature() })
  if (activeSrc.value) markMediaSuccess(activeSrc.value)
  if (props.active && props.pageActive) {
    try { playTracker.beginPlay(props.item.id, 'feed', props.item.duration || duration.value) } catch (_) {}
  }
  startProgressRaf()
}
function onPause() {
  playing.value = false
  stopProgressRaf()
  try { playTracker.pausePlay() } catch (_) {}
  const v = videoEl.value
  if (v && !scrubbing.value) current.value = v.currentTime
}
function onVideoError() {
  const v = videoEl.value
  loading.value = false
  playing.value = false
  // KeepAlive 把播放器从文档摘走/放回时，部分浏览器会抛中止类或后台错误，不能当成真实加载失败
  if (!props.pageActive || v?.error?.code === 1) return
  if (!props.active && !props.preload) return
  // 少数视频线路没放行 CORS 时，anonymous 会导致视频直接加载失败：先去掉该属性重试一次保播放，
  // 失败后再走原来的候选地址/刷新地址流程。底栏 WebGL 拿不到纹理时会自动退回程序化玻璃。
  if (!corsFallback.value) {
    corsFallback.value = true
    if (props.active && props.pageActive) loading.value = true
    nextTick(() => {
      const nv = videoEl.value
      if (!nv) return
      try { nv.load() } catch (_) {}
      nv.muted = muted.value
      if (props.active && props.pageActive) {
        const p = nv.play()
        if (p && p.catch) {
          p.catch(() => {
            loading.value = false
            playing.value = false
          })
        }
      }
    })
    return
  }
  stopProgressRaf()
  const sig = playSignature()
  const next = nextMediaCandidate(playCandidates.value, activeSrc.value)
  if (next) {
    const at = v && Number.isFinite(v.currentTime) ? v.currentTime : 0
    pendingSeekTime = at > 0.05 ? at : 0
    activeSrc.value = next
    failed.value = false
    if (props.active && props.pageActive) {
      loading.value = true
      nextTick(() => {
        const nv = videoEl.value
        if (!nv) return
        try { nv.load() } catch (_) {}
        nv.muted = muted.value
        const p = nv.play()
        if (p && p.catch) {
          p.catch(() => {
            loading.value = false
            playing.value = false
          })
        }
      })
    }
    return
  }
  // 预加载全部候选失败：标记错误，列表允许用户滑过去由单条播放重试
  if (!props.active) {
    preloadSig = ''
    emit('preloadError', { id: props.item.id, sig })
    failed.value = true
    return
  }
  // 现有候选地址全部失败：很可能是签名过期，通知首页换一份新地址后自动续播
  if (props.active && props.pageActive && urlRefreshRequestedFor !== sig) {
    const at = v && Number.isFinite(v.currentTime) && v.currentTime > 0.05
      ? v.currentTime
      : (current.value > 0.05 ? current.value : 0)
    pendingSeekTime = at
    urlRefreshRequestedFor = sig
    failed.value = false
    loading.value = true
    emit('needRefreshUrls', { id: props.item.id, time: at })
    clearUrlRefreshWait()
    urlRefreshTimer = setTimeout(() => {
      if (sig === playSignature()) {
        loading.value = false
        failed.value = true
      }
    }, 5000)
    return
  }
  failed.value = true
}

const dragState = { active: false, moved: false, startX: 0, startTime: 0 }
let moveTimer = null

function pDown(e) {
  e.stopPropagation()
  if (!videoEl.value) return
  dragState.active = true
  dragState.moved = false
  dragState.startX = e.clientX
  dragState.startTime = videoEl.value.currentTime || current.value
  try { e.currentTarget.setPointerCapture(e.pointerId) } catch (_) {}
}
function pMove(e) {
  e.stopPropagation()
  if (!dragState.active) return
  const el = progressEl.value
  if (!el) return
  const dx = e.clientX - dragState.startX
  if (!dragState.moved && Math.abs(dx) < 3) return
  if (!dragState.moved) {
    dragState.moved = true
    scrubbing.value = true
    clearTimeout(moveTimer)
    videoEl.value?.pause()
  }
  const rect = el.getBoundingClientRect()
  const d = duration.value || Number(props.item.duration) || 0
  if (!d || !rect.width) return
  let target = Math.min(d, Math.max(0, dragState.startTime + (dx / rect.width) * d))
  const at = previewPauseAt()
  if (at > 0) target = Math.min(target, at)
  current.value = target
}
function pUp(e) {
  e.stopPropagation()
  if (!dragState.active) return
  dragState.active = false
  if (!dragState.moved) return
  const v = videoEl.value
  const at = previewPauseAt()
  const reachedLimit = at > 0 && current.value >= at - 0.05
  if (v) {
    if (at > 0 && current.value > at) current.value = at
    try { v.currentTime = current.value } catch (_) {}
    if (reachedLimit) {
      clearTimeout(moveTimer)
      holdPreview()
      return
    }
    if (props.active) v.play().catch(() => {})
  }
  clearTimeout(moveTimer)
  moveTimer = setTimeout(() => { scrubbing.value = false }, 1000)
}

function onRootClick(e) {
  if (!props.active || props.commentsOpen) return
  const now = Date.now()
  if (now - lastTapTime < 220 && Math.abs(e.clientX - lastTapX) < 70 && Math.abs(e.clientY - lastTapY) < 70) {
    clearTimeout(singleTapTimer)
    singleTapTimer = null
    lastTapTime = 0
    doubleLike(e)
    return
  }
  lastTapTime = now
  lastTapX = e.clientX
  lastTapY = e.clientY
  clearTimeout(singleTapTimer)
  singleTapTimer = setTimeout(() => {
    singleTapTimer = null
    onTap()
  }, 220)
}

function spawnLove(e) {
  const root = rootEl.value
  if (!root) return
  const rect = root.getBoundingClientRect()
  const id = ++burstSeq
  const side = Math.random() < 0.5 ? 'left' : 'right'
  loveBursts.value.push({
    id,
    side,
    left: e.clientX - rect.left - 40,
    top: e.clientY - rect.top - 120
  })
  setTimeout(() => {
    loveBursts.value = loveBursts.value.filter(x => x.id !== id)
  }, 1100)
}

function applyLike(next) {
  if (next === liked.value) return
  const prevLiked = liked.value
  const prevCount = likeCount.value
  liked.value = next
  likeCount.value = Math.max(0, likeCount.value + (next ? 1 : -1))
  const seq = ++likeSeq
  const videoId = props.item.id
  const req = next ? videoApi.like(videoId) : videoApi.unlike(videoId)
  req.then((res) => {
    if (seq !== likeSeq) return
    if (res && res.like_count !== undefined) likeCount.value = Math.max(0, Number(res.like_count) || 0)
    if (res && res.liked !== undefined) liked.value = Number(res.liked) === 1 || res.liked === true
    emit('likeChanged', { id: videoId, liked: liked.value, likeCount: likeCount.value })
  }).catch((err) => {
    if (seq !== likeSeq) return
    liked.value = prevLiked
    likeCount.value = prevCount
    emit('notify', err?.message || '点赞失败，请重试')
  })
}

function doubleLike(e) {
  spawnLove(e)
  popLikeHeart()
  if (!props.active || props.commentsOpen) return
  if (!auth.isLogin) {
    emit('notify', '请先登录')
    return
  }
  if (!liked.value) applyLike(true)
}

function toggleLike() {
  popLikeHeart()
  if (!auth.isLogin) {
    emit('notify', '请先登录')
    return
  }
  applyLike(!liked.value)
}

function openAuthor() {
  emit('openUser', props.item.author || {})
}

function openComments() {
  emit('openComments', props.item)
}

function openUnlock() {
  emit('unlock', props.item)
}

async function toggleFav() {
  if (favBusy.value) return
  if (!auth.isLogin) {
    notify('请先登录')
    return
  }
  const videoId = props.item.id
  const prevFav = favorited.value
  const prevCount = collectCount.value
  const next = !prevFav
  // 乐观更新：先变星标和数字，再上报服务器
  favorited.value = next
  collectCount.value = Math.max(0, prevCount + (next ? 1 : -1))
  favBusy.value = true
  try {
    const res = await videoApi.favorite(videoId)
    if (String(props.item.id) !== String(videoId)) return
    if (res && res.favorited !== undefined) {
      favorited.value = Number(res.favorited) === 1 || res.favorited === true
    }
    if (res && res.collect_count !== undefined) {
      collectCount.value = Math.max(0, Number(res.collect_count) || 0)
    }
    emit('favoriteChanged', { id: videoId, favorited: favorited.value, collectCount: collectCount.value })
  } catch (err) {
    if (String(props.item.id) === String(videoId)) {
      favorited.value = prevFav
      collectCount.value = prevCount
      notify(err?.message || '收藏失败，请重试')
    }
  } finally {
    favBusy.value = false
  }
}

async function toggleFollow() {
  if (followBusy.value) return
  if (!auth.isLogin) {
    notify('请先登录')
    return
  }
  const authorId = Number(props.item.author?.id || 0)
  if (!authorId) return
  const prevFollowed = followed.value
  const next = !prevFollowed
  // 乐观更新：先变关注按钮，再上报服务器
  followed.value = next
  followBusy.value = true
  try {
    if (next) await userApi.follow(authorId)
    else await userApi.unfollow(authorId)
    if (Number(props.item.author?.id || 0) === authorId) {
      emit('followChanged', { authorId, following: next })
    }
  } catch (err) {
    if (Number(props.item.author?.id || 0) === authorId) {
      followed.value = prevFollowed
      notify(err?.message || '关注失败，请重试')
    }
  } finally {
    followBusy.value = false
  }
}
function unmute() {
  muted.value = false
  if (videoEl.value) videoEl.value.muted = false
}
function notify(msg) {
  emit('notify', msg)
}
async function onShared() {
  // 游客只复制链接，不参与分享计数（与后端口径一致）
  if (!auth.isLogin) return
  const videoId = props.item.id
  const prevCount = shareCount.value
  shareCount.value = prevCount + 1
  try {
    const res = await videoApi.share(videoId)
    if (String(props.item.id) !== String(videoId)) return
    if (res && res.share_count !== undefined) {
      shareCount.value = Math.max(0, Number(res.share_count) || 0)
    }
    emit('shareChanged', { id: videoId, shareCount: shareCount.value })
  } catch (_) {
    if (String(props.item.id) === String(videoId)) {
      shareCount.value = prevCount
    }
  }
}
function onShareDislike(id) {
  emit('dislike', id || props.item.id)
}

// ---------- 首页双指放大：由 VerticalFeed 驱动，只对当前视频画面的 <video> 做 CSS 变换 ----------
function getZoomHost() {
  const el = videoEl.value
  const root = rootEl.value
  if (!el || !root) return null
  const w = el.offsetWidth
  const h = el.offsetHeight
  if (w <= 0 || h <= 0) return null
  const rect = root.getBoundingClientRect()
  const overscan = fillMode.value === VIDEO_FILL_MODES.OVERSCAN
  // CSS transform-origin 以元素本体左上角为原点；overscan 自带 translateY(-50%)，计算轴心时先扣掉这段基准位移
  return {
    w,
    h,
    originX: el.offsetLeft,
    originY: el.offsetTop - (overscan ? h / 2 : 0),
    stageLeft: rect.left,
    stageTop: rect.top,
    stageW: rect.width,
    stageH: rect.height
  }
}
function applyZoomTransform({ scale, tx, ty, pivotX, pivotY }) {
  const el = videoEl.value
  if (!el) return
  const overscan = fillMode.value === VIDEO_FILL_MODES.OVERSCAN
  el.style.transformOrigin = `${pivotX}px ${pivotY}px`
  el.style.transform = `translate3d(${tx}px, ${ty}px, 0) ${overscan ? 'translateY(-50%) ' : ''}scale(${scale})`
  el.style.willChange = 'transform'
}
function clearZoomTransform() {
  const el = videoEl.value
  if (!el) return
  el.style.transform = ''
  el.style.transformOrigin = ''
  el.style.willChange = ''
}
/* 评论区拖动：参考 douyin BaseVideo，在 touchmove 同一个回调里直接写 video 元素样式，不同步走响应式状态 */
function resetCommentVideoStyle() {
  const el = videoEl.value
  if (!el) return
  el.style.removeProperty('height')
  el.style.removeProperty('transition-duration')
}
function setCommentDrag(dy) {
  const el = videoEl.value
  if (!el || !props.commentsOpen) return
  const d = Math.max(0, Number(dy) || 0)
  el.style.setProperty('transition-duration', '0ms', 'important')
  el.style.setProperty('height', `calc(30dvh + ${d}px)`, 'important')
}
function endCommentDrag(isClose) {
  const el = videoEl.value
  if (!el) return
  el.style.setProperty('transition-duration', '300ms', 'important')
  if (isClose) {
    el.style.setProperty('height', '100%', 'important')
  } else {
    el.style.removeProperty('height')
  }
}
watch(() => props.commentsOpen, (open) => {
  if (open) resetCommentVideoStyle()
})
watch(() => props.commentClosing, (closing) => {
  if (!closing) resetCommentVideoStyle()
})

defineExpose({ getZoomHost, applyZoomTransform, clearZoomTransform, setCommentDrag, endCommentDrag })

onBeforeUnmount(() => {
  try { playTracker.endPlay() } catch (_) {}
  clearTimeout(singleTapTimer)
  singleTapTimer = null
  clearUrlRefreshWait()
  stopProgressRaf()
})
</script>

<template>
  <div ref="rootEl" class="video-slide" :data-video-id="item.id" :data-preload="preload ? '1' : '0'" :data-fill="fillMode" :style="{ '--comment-drag-y': commentDragY + 'px' }" :class="{ locked: !canPlay, 'comments-open': commentsOpen, 'comments-shrink': commentsOpen && !commentClosing, 'comments-closing': commentClosing, 'comments-expanded': commentExpanded, 'comment-dragging': commentDragging, 'fill-contain': fillMode === VIDEO_FILL_MODES.CONTAIN, 'fill-cover': fillMode === VIDEO_FILL_MODES.COVER, 'fill-overscan': fillMode === VIDEO_FILL_MODES.OVERSCAN, 'fill-bottom': fillMode === 'bottom' }" @click="onRootClick">
    <img v-if="cover && !canPlay" class="bg-cover" :src="cover" alt="" />
    <video
      v-if="canPlay"
      ref="videoEl"
      class="video-el"
      :src="activeSrc"
      :crossorigin="corsFallback ? null : 'anonymous'"
      :poster="cover"
      :muted="muted"
      loop
      playsinline
      webkit-playsinline
      x5-playsinline
      x5-video-player-type="h5-page"
      :preload="videoPreload"
      @loadedmetadata="onMeta"
      @durationchange="onMeta"
      @timeupdate="onTime"
      @seeking="onSeeking"
      @seeked="onSeeked"
      @playing="onPlaying"
      @play="onPlay"
      @pause="onPause"
      @waiting="loading = true"
      @canplay="onCanPlay"
      @error="onVideoError"
    ></video>

    <img
      v-for="b in loveBursts"
      :key="b.id"
      class="love-dbclick"
      :class="b.side"
      :src="iconLoved"
      :style="{ left: b.left + 'px', top: b.top + 'px' }"
      alt=""
    />

    <div v-if="previewLocked && previewLimited" class="preview-gate" @click.stop="noop">
      <div class="pg-box">
        <p class="pg-title">解锁完整视频</p>
        <p v-if="isForceCharge" class="pg-sub">本视频为强制收费，需支付 {{ unlockPrice }} 金币解锁</p>
        <p v-else-if="auth.vipEnabled" class="pg-sub">开通VIP 全站视频免费看</p>
        <p v-else class="pg-sub">金币解锁后可观看完整视频</p>
        <p v-if="previewTip" class="pg-tip">{{ previewTip }}</p>
        <div class="pg-actions">
          <button
            type="button"
            class="pg-btn pg-gold"
            :disabled="gateBusy"
            @pointerdown.stop
            @click.stop="onGoldClick"
          >{{ goldLabel }}</button>
          <button
            v-if="auth.vipEnabled && !isForceCharge"
            type="button"
            class="pg-btn pg-red"
            @pointerdown.stop
            @click.stop="goMemberCenter"
          >开通会员免费看</button>
        </div>
      </div>
    </div>

    <div v-if="!canPlay" class="lock-wrap" @click.stop="openUnlock">
      <div class="lock-badge">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
          <rect x="5" y="10" width="14" height="10" rx="2" />
          <path d="M8 10V7a4 4 0 0 1 8 0v3" />
        </svg>
        <span>{{ item.section === 'long' ? '长视频需会员观看' : (auth.isLogin ? '暂无播放权限' : '登录后观看') }}</span>
      </div>
    </div>

    <div v-if="active && loading && canPlay && !previewLocked" class="spinner"></div>
    <img v-if="active && pageActive && !playing && !loading && canPlay && !previewLocked" class="pause-icon" :src="iconPlay" alt="" />
    <div v-if="failed" class="fail-tip">视频加载失败，点击重试</div>

    <div v-if="!commentsOpen" class="desc" @click.stop>
      <div class="author">@{{ authorName }}</div>
      <div class="caption">{{ item.title }}</div>
      <button
        v-if="showUnlockBar"
        type="button"
        class="unlock-bar"
        @pointerdown.stop
        @click.stop="onUnlockBarClick"
      >{{ unlockBarText }}</button>
    </div>

    <aside v-if="!commentsOpen" class="rail" @click.stop>
      <div class="avatar-ctn">
        <button class="avatar-btn" type="button" @click="openAuthor">
          <img v-if="avatar" class="avatar-img" :src="avatar" alt="" />
          <span v-else class="avatar-fallback">{{ avatarChar }}</span>
        </button>
        <button class="follow-options" :class="{ attention: followed }" type="button" @click.stop="toggleFollow">
          <img class="no" :src="iconAddLight" alt="" />
          <img class="yes" :src="iconOkRed" alt="" />
        </button>
      </div>

      <button class="rail-btn love" type="button" @pointerdown="popLikeHeart" @click="toggleLike">
        <img ref="likeImgEl" class="love-image" :src="liked ? iconLoved : iconLove" alt="" />
        <span>{{ fmt(likeCount) }}</span>
      </button>

      <button v-if="auth.commentOpen" class="rail-btn message" type="button" @click="openComments">
        <img class="comment-icon" :src="iconComment" alt="" />
        <span>{{ fmt(item.commentCount) }}</span>
      </button>

      <button class="rail-btn collect" type="button" @pointerdown="popFavStar" @click="toggleFav">
        <img ref="favImgEl" class="star-icon" :src="favorited ? iconStarActive : iconStarWhite" alt="" />
        <span>{{ fmt(collectCount) }}</span>
      </button>

      <button class="rail-btn share" type="button" @pointerdown="popShareBtn" @click="shareOpen = true">
        <img ref="shareImgEl" class="share-image" :src="iconShare" alt="" />
        <span>{{ fmt(shareCount) }}</span>
      </button>

      <div class="music-slot">
        <button v-if="muted" class="mute-box" type="button" aria-label="取消静音" @click.stop="unmute">
          <img class="mute-img" :src="iconMute" alt="" />
        </button>
      </div>
    </aside>

    <div
      v-if="!commentsOpen"
      ref="progressEl"
      class="progress"
      :class="scrubbing ? 'move' : (!playing ? 'stop' : '')"
      @pointerdown.stop="pDown"
      @pointermove.stop="pMove"
      @pointerup.stop="pUp"
      @pointercancel.stop="pUp"
      @click.stop
    >
      <div v-if="scrubbing" class="time">
        <span class="currentTime">{{ fmtTime(current) }}</span>
        <span class="duration"> / {{ fmtTime(duration) }}</span>
      </div>
      <template v-if="showProgressDetail">
        <div class="bg"></div>
        <div class="progress-line" :style="{ width: `max(0px, calc(${pct}% - 4px))` }"></div>
        <div class="point"></div>
      </template>
    </div>

    <ShareSheet
      v-model="shareOpen"
      :video-id="item.id"
      :title="item.title"
      :url="shareUrl"
      @shared="onShared"
      @dislike="onShareDislike"
      @notify="notify"
    />
  </div>
</template>

<style scoped>
.video-slide {
  position: absolute;
  left: 0;
  top: 0;
  width: 100%;
  height: 100%;
  background: #000;
  overflow: hidden;
  user-select: none;
  text-align: center;
  font-size: 14px;
}
.video-slide .desc,
.video-slide .rail {
  opacity: var(--swipe-alpha, 1);
  transition: var(--swipe-fx-transition, none);
}
.bg-cover {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  filter: brightness(0.78);
}
.video-el {
  max-width: 100%;
  height: 100%;
  background: #000;
  transition: height 0.3s, margin-top 0.3s;
}
.video-slide.fill-cover .video-el {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center;
}
.video-slide.fill-overscan .video-el {
  position: absolute;
  left: 0;
  top: 50%;
  width: 100%;
  height: auto;
  aspect-ratio: 9 / 17.8;
  object-fit: cover;
  object-position: center;
  transform: translateY(-50%);
}
/* 短视频板块竖屏：铺满舞台并底部对齐，只裁顶部，不裁底部 */
.video-slide.fill-bottom .video-el {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center bottom;
}
.video-slide.fill-bottom .bg-cover {
  object-position: center bottom;
}
.video-slide.fill-bottom.comments-open .video-el {
  object-position: center;
}
/* 评论区展开：参考 douyin BaseVideo，改 video 元素自身宽高，按比例缩放且左右收缩，不裁剪画面 */
.video-slide.comments-shrink .video-el,
.video-slide.fill-cover.comments-shrink .video-el,
.video-slide.fill-overscan.comments-shrink .video-el,
.video-slide.fill-bottom.comments-shrink .video-el {
  position: absolute;
  left: 50%;
  top: 0;
  width: auto !important;
  max-width: 100% !important;
  height: 30vh !important;
  height: calc(30dvh + var(--comment-drag-y, 0px)) !important;
  aspect-ratio: auto !important;
  transform: translateX(-50%) !important;
  object-fit: contain !important;
  object-position: center !important;
  transition: height 0.3s ease, margin-top 0.3s ease !important;
}
.video-slide.comments-shrink.comments-expanded .video-el,
.video-slide.fill-cover.comments-shrink.comments-expanded .video-el,
.video-slide.fill-overscan.comments-shrink.comments-expanded .video-el,
.video-slide.fill-bottom.comments-shrink.comments-expanded .video-el {
  height: 9vh !important;
  height: calc(9dvh + var(--comment-drag-y, 0px)) !important;
}
.video-slide.comment-dragging .video-el { transition: none !important; }
.video-slide.comments-closing .video-el,
.video-slide.fill-cover.comments-closing .video-el,
.video-slide.fill-overscan.comments-closing .video-el,
.video-slide.fill-bottom.comments-closing .video-el {
  position: absolute;
  left: 50%;
  top: 0;
  width: auto !important;
  max-width: 100% !important;
  height: 100% !important;
  aspect-ratio: auto !important;
  transform: translateX(-50%) !important;
  object-fit: contain !important;
  object-position: center !important;
  transition: height 0.3s ease, margin-top 0.3s ease !important;
}
.love-dbclick {
  position: absolute;
  width: 90px;
  height: 90px;
  z-index: 30;
  pointer-events: none;
  will-change: transform, opacity;
}
.love-dbclick.left { animation: loveLeft 1.1s linear; }
.love-dbclick.right { animation: loveRight 1.1s linear; }
@keyframes loveLeft {
  0% { opacity: 0; transform: scale(2.2) rotate(-10deg); }
  10% { opacity: 1; transform: scale(1) rotate(-10deg); }
  15% { opacity: 1; transform: scale(1.2) rotate(-10deg); }
  40% { opacity: 1; transform: scale(1.2) rotate(-10deg); }
  100% { transform: translateY(-12px) scale(2) rotate(-10deg); opacity: 0; }
}
@keyframes loveRight {
  0% { opacity: 0; transform: scale(2.2) rotate(10deg); }
  10% { opacity: 1; transform: scale(1) rotate(10deg); }
  15% { opacity: 1; transform: scale(1.2) rotate(10deg); }
  40% { opacity: 1; transform: scale(1.2) rotate(10deg); }
  100% { transform: translateY(-12px) scale(2) rotate(10deg); opacity: 0; }
}
.spinner {
  position: absolute;
  left: 50%; top: 50%;
  width: 34px; height: 34px;
  margin: -17px 0 0 -17px;
  border: 2.5px solid rgba(255, 255, 255, 0.25);
  border-top-color: #fff;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
  pointer-events: none;
}
@keyframes spin { to { transform: rotate(360deg); } }
.pause-icon {
  width: 60px;
  height: 60px;
  opacity: 0.3;
  position: absolute;
  left: 0;
  top: 0;
  right: 0;
  bottom: 0;
  margin: auto;
  display: block;
  object-fit: contain;
  pointer-events: none;
  animation: pause-animation 1.1s linear;
}
@keyframes pause-animation {
  0% { opacity: 0; transform: scale(2); }
  10% { opacity: 0.3; transform: scale(1.2); }
  100% { opacity: 0.3; transform: scale(1.2); }
}
.fail-tip {
  position: absolute;
  left: 50%; top: 46%;
  transform: translate(-50%, -50%);
  color: #fff;
  font-size: 14px;
  background: rgba(0, 0, 0, 0.55);
  padding: 7px 14px;
  border-radius: 999px;
  pointer-events: none;
}
.desc {
  position: absolute;
  left: 10px;
  bottom: 10px;
  width: 70%;
  color: #fff;
  text-align: left;
}
.desc .author {
  font-size: 18px;
  font-weight: 700;
  margin-bottom: 10px;
}
.desc .caption {
  font-size: 14px;
  line-height: normal;
  word-break: break-word;
}
.unlock-bar {
  display: inline-block;
  margin-top: 6px;
  padding: 4px 10px;
  border: 0;
  border-radius: 999px;
  background: #FFD84D;
  color: #1A1A1A;
  font-family: inherit;
  font-size: 12px;
  font-weight: 700;
  line-height: 1.4;
  letter-spacing: 0;
  white-space: nowrap;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}

/* 试看到点整屏解锁层：对齐 App UnlockLayer（整屏变暗 + 两枚等宽胶囊按钮） */
.preview-gate {
  position: absolute;
  inset: 0;
  z-index: 40;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.55);
  touch-action: pan-y;
  -webkit-user-select: none;
  user-select: none;
}
.pg-box {
  width: 100%;
  max-width: 340px;
  padding: 0 20px;
  box-sizing: border-box;
  text-align: center;
}
.pg-title {
  margin: 0;
  color: #fff;
  font-size: 22px;
  font-weight: 700;
  line-height: 1.35;
  letter-spacing: 0.5px;
  text-shadow: 0 1px 8px rgba(0, 0, 0, 0.45);
}
.pg-sub {
  margin: 8px 0 0;
  color: rgba(255, 255, 255, 0.82);
  font-size: 13px;
  line-height: 1.5;
}
.pg-tip {
  margin: 10px 0 0;
  color: #FFB4B4;
  font-size: 12.5px;
  line-height: 1.5;
}
.pg-actions {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  margin-top: 18px;
}
.pg-btn {
  flex: 1 1 0;
  min-width: 0;
  max-width: 150px;
  height: 36px;
  padding: 0 8px;
  box-sizing: border-box;
  border: 0;
  border-radius: 999px;
  font-family: inherit;
  font-size: 13px;
  font-weight: 700;
  line-height: 36px;
  text-align: center;
  white-space: nowrap;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
.pg-btn:disabled { opacity: 0.65; cursor: default; }
.pg-gold { background: #FFD84D; color: #1A1A1A; }
.pg-red { background: #FF2C55; color: #fff; }

/* 右侧操作栏：图标、尺寸、间距、位置对齐参考项目 */
.rail {
  position: absolute;
  right: 10px;
  bottom: 10px;
  display: flex;
  flex-direction: column;
  align-items: center;
  color: #fff;
}
.avatar-ctn {
  position: relative;
  width: 51px;
  height: 51px;
  margin-bottom: 20px;
}
.avatar-btn {
  width: 51px;
  height: 51px;
  padding: 0;
  border: 3px solid #fff;
  border-radius: 50%;
  background: #333;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}
.avatar-img { width: 100%; height: 100%; object-fit: cover; border-radius: 50%; }
.avatar-fallback { color: #fff; font-weight: 700; font-size: 19px; }
.follow-options {
  position: absolute;
  left: 50%;
  bottom: -5px;
  transform: translateX(-50%);
  width: 18px;
  height: 18px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: red;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: all 0.6s;
}
.follow-options img {
  position: absolute;
  width: 14px;
  height: 14px;
  transition: all 1s;
}
.follow-options .yes { opacity: 0; transform: rotate(-180deg); }
.follow-options.attention { background: #fff; }
.follow-options.attention .no { opacity: 0; transform: rotate(180deg); }
.follow-options.attention .yes { opacity: 1; transform: rotate(0deg); }

.rail-btn {
  border: 0;
  padding: 0;
  background: transparent;
  color: #fff;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  margin-bottom: 20px;
  cursor: pointer;
  filter: drop-shadow(0 1px 3px rgba(0, 0, 0, 0.35));
}
.rail-btn span {
  font-size: 12px;
  line-height: 1.25;
  font-weight: 500;
  margin-top: 2px;
}
.love-image { width: 35px; height: 35px; display: block; will-change: transform; transform-origin: center; backface-visibility: hidden; }
.comment-icon { width: 40px; height: 40px; display: block; }
.star-icon { width: 40px; height: 40px; display: block; will-change: transform; transform-origin: center; backface-visibility: hidden; }
.share-image { width: 35px; height: 35px; display: block; will-change: transform; transform-origin: center; backface-visibility: hidden; }

/* 分享下面的固定槽位：解除静音后保留占位，右侧控件不位移 */
.music-slot {
  width: 45px;
  height: 45px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
}
.mute-box {
  width: 45px;
  height: 45px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  cursor: pointer;
  flex-shrink: 0;
}
.mute-img {
  width: 22px;
  height: 22px;
  display: block;
}

.progress {
  z-index: 10;
  position: absolute;
  bottom: -1px;
  height: 10px;
  left: 5%;
  width: 90%;
  display: flex;
  align-items: flex-end;
  margin-bottom: 2px;
  cursor: pointer;
  touch-action: none;
}
.progress .time {
  position: absolute;
  z-index: 9;
  font-size: 24px;
  bottom: 50px;
  left: 0;
  right: 0;
  color: #fff;
  text-align: center;
  pointer-events: none;
}
.progress .time .duration { color: darkgray; }
.progress .bg {
  transition: height 0.3s;
  position: absolute;
  width: 100%;
  height: 2px;
  background: #4f4f4f;
  border-radius: 10px;
}
.progress .progress-line {
  transition: height 0.3s;
  height: 2.5px;
  border-radius: 10px 0 0 10px;
  background: #777;
  z-index: 1;
}
.progress .point {
  transition: all 0.2s;
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: gray;
  z-index: 2;
  transform: translate(-1px, 1px);
  flex-shrink: 0;
}
.progress.move .bg {
  height: 10px;
  background: rgb(31, 37, 52);
}
.progress.move .progress-line {
  height: 10px;
  background: rgb(186, 186, 187);
}
.progress.move .point {
  width: 12px;
  height: 12px;
  background: #fff;
}
.progress.stop .bg { height: 4px; }
.progress.stop .progress-line {
  height: 4px;
  background: #fff;
}
.progress.stop .point {
  width: 6px;
  height: 6px;
  background: #fff;
}
.lock-wrap {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}
.lock-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: #fff;
  background: rgba(0, 0, 0, 0.55);
  border: 1px solid rgba(255, 255, 255, 0.18);
  border-radius: 999px;
  padding: 8px 14px;
  font-size: 13px;
  backdrop-filter: blur(8px);
}
</style>