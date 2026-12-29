<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { postApi, videoApi } from '@/api'
import { useAuthStore } from '@/stores/auth'
import { assetUrl } from '@/utils/request'
import ImageGestureViewer from '@/components/ImageGestureViewer.vue'
import iconPlay from '@/assets/icons/play.svg'
import iconLove from '@/assets/icons/love.svg'
import iconLoved from '@/assets/icons/loved.svg'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()

const loading = ref(true)
const error = ref('')
const notFound = ref(false)
const post = ref(null)
const dialog = ref(null)
const toastMsg = ref('')
let toastTimer = null
function toast(msg) {
  if (!msg) return
  toastMsg.value = msg
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toastMsg.value = '' }, 2200)
}

function formatTime(raw) {
  if (raw === undefined || raw === null || raw === '') return ''
  let ms = NaN
  if (typeof raw === 'number') ms = raw < 1e12 ? raw * 1000 : raw
  else {
    const text = String(raw).trim()
    if (!text) return ''
    if (/^\d+$/.test(text)) { const n = Number(text); ms = n < 1e12 ? n * 1000 : n }
    else ms = new Date(text.replace(' ', 'T')).getTime()
  }
  if (!isFinite(ms)) return String(raw)
  const diff = Date.now() - ms
  if (diff < 60 * 1000) return '刚刚'
  if (diff < 60 * 60 * 1000) return `${Math.floor(diff / 60000)}分钟前`
  if (diff < 24 * 60 * 60 * 1000) return `${Math.floor(diff / 3600000)}小时前`
  if (diff < 2 * 24 * 60 * 60 * 1000) return '1天前'
  if (diff < 3 * 24 * 60 * 60 * 1000) return '2天前'
  if (diff < 4 * 24 * 60 * 60 * 1000) return '3天前'
  const date = new Date(ms)
  const now = new Date()
  if (date.getFullYear() === now.getFullYear()) return `${date.getMonth() + 1}-${date.getDate()}`
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`
}
function fmtDuration(sec) {
  sec = Math.max(0, Math.floor(Number(sec) || 0))
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

function normalizeImages(raw) {
  let arr = raw
  if (typeof arr === 'string') arr = arr.split(',')
  if (!Array.isArray(arr)) return []
  return arr.map(x => {
    const s = typeof x === 'string' ? x : (x?.url || x?.image_url || x?.image || '')
    return assetUrl(String(s || '').trim())
  }).filter(Boolean)
}

function normalizePost(raw) {
  const author = raw.author || raw.user || {}
  return {
    id: raw.id,
    title: String(raw.title || '').trim(),
    content: String(raw.content || '').trim(),
    images: normalizeImages(raw.images),
    videoUrl: assetUrl(raw.video_url || ''),
    videoCover: assetUrl(raw.video_cover || ''),
    videoDuration: Number(raw.video_duration) || 0,
    videoWidth: Number(raw.video_width) || 0,
    videoHeight: Number(raw.video_height) || 0,
    videos: Array.isArray(raw.videos) ? raw.videos.map(v => ({
      url: assetUrl(typeof v === 'string' ? v : (v?.url || v?.video_url || '')),
      cover: assetUrl(typeof v === 'string' ? '' : (v?.cover || v?.cover_url || v?.video_cover || '')),
      duration: Number(typeof v === 'string' ? 0 : (v?.duration || v?.video_duration || 0)) || 0,
      width: Number(typeof v === 'string' ? 0 : (v?.width || v?.video_width || 0)) || 0,
      height: Number(typeof v === 'string' ? 0 : (v?.height || v?.video_height || 0)) || 0
    })).filter(v => v.url) : [],
    authorId: author.id || 0,
    authorName: author.nickname || '用户',
    authorNo: author.user_no || '',
    authorAvatar: assetUrl(author.avatar || ''),
    likeCount: Number(raw.like_count) || 0,
    liked: Number(raw.liked) === 1 || raw.liked === true,
    commentCount: Number(raw.comment_count) || 0,
    viewCount: Number(raw.view_count) || 0,
    hotValue: Number(raw.hot_value) || 0,
    isMine: raw.is_mine !== undefined ? !!Number(raw.is_mine) : false,
    auditStatus: Number(raw.audit_status ?? 1),
    auditReason: String(raw.audit_reason || '').trim(),
    visibility: Number(raw.visibility ?? 0),
    createTime: raw.create_time || '',
    timeText: formatTime(raw.create_time || '')
  }
}

let loadPostSeq = 0
let commentsSeq = 0
const commentLikeBusyIds = new Set()

async function loadPost() {
  const seq = ++loadPostSeq
  commentsSeq += 1
  commentsLoading.value = false
  commentsLoadingMore.value = false
  commentsError.value = ''
  loading.value = true
  error.value = ''
  notFound.value = false
  post.value = null
  dialog.value = null
  resetVideo()
  try {
    const data = await postApi.detail(route.params.id)
    if (seq !== loadPostSeq) return
    const raw = data?.post || data
    const p = normalizePost(raw || {})
    post.value = p
    document.title = `${p.title || '帖子详情'} - 96社区`
    loadComments(true)
  } catch (e) {
    if (seq !== loadPostSeq) return
    const code = Number(e?.code || e?.httpStatus || 0)
    if (code === 403) {
      const guest = !auth.isLogin
      error.value = e?.message || '当前无法查看该帖子'
      dialog.value = {
        title: guest ? '登录后查看' : '无法查看',
        message: error.value,
        negative: '再逛逛',
        positive: guest ? '登录 / 注册' : (auth.vipEnabled ? '去开通会员' : '知道了'),
        action: guest ? 'login' : (auth.vipEnabled ? 'vip' : '')
      }
    } else if (code === 404) {
      notFound.value = true
      error.value = e?.message || '帖子不存在'
    } else {
      error.value = '加载失败，请稍后重试'
    }
  } finally {
    if (seq === loadPostSeq) loading.value = false
  }
}

function closeDialog() { dialog.value = null }
function onDialogPositive() {
  const action = dialog.value?.action
  dialog.value = null
  if (action === 'login') router.push({ name: 'login', query: { redirect: route.fullPath } })
  else if (action === 'vip') router.push('/vip')
  else if (action === 'delete') confirmDeletePost()
}

const deleting = ref(false)
function askDeletePost() {
  if (!post.value || deleting.value) return
  dialog.value = {
    title: '删除帖子',
    message: '删除后帖子将从社区和个人主页移除，且无法恢复。',
    negative: '取消',
    positive: '确认删除',
    action: 'delete'
  }
}
async function confirmDeletePost() {
  if (!post.value || deleting.value) return
  deleting.value = true
  try {
    await postApi.remove(post.value.id)
    toast('帖子已删除')
    setTimeout(() => {
      if (window.history.length > 1) router.back()
      else router.replace('/community/mine')
    }, 460)
  } catch (e) {
    toast(e?.message || '删除失败，请稍后重试')
  } finally {
    deleting.value = false
  }
}

/* ---------------- 视频 ---------------- */
const videoStage = ref(null)
const videoEl = ref(null)
const activeVideoIndex = ref(0)
const videoStarted = ref(false)
const videoPlaying = ref(false)
const videoLoading = ref(false)
const videoFailed = ref(false)
const videoCurrent = ref(0)
const videoDuration = ref(0)
const videoMetaRatio = ref(0)
const isFullscreen = ref(false)

const videoList = computed(() => {
  const p = post.value
  if (!p) return []
  if (p.videos?.length) return p.videos
  if (p.videoUrl) return [{ url: p.videoUrl, cover: p.videoCover, duration: p.videoDuration, width: p.videoWidth, height: p.videoHeight }]
  return []
})
const currentVideo = computed(() => videoList.value[activeVideoIndex.value] || videoList.value[0] || null)
const displayVideoDuration = computed(() => videoDuration.value || Number(currentVideo.value?.duration) || 0)
const videoProgress = computed(() => {
  const d = displayVideoDuration.value
  if (!d) return 0
  return Math.min(100, Math.max(0, (videoCurrent.value / d) * 100))
})
/* 视频区按真实宽高比铺满宽度：竖屏视频不再套 16:9 黑底，详情页自然变长 */
const videoAspectRatio = computed(() => {
  if (videoMetaRatio.value > 0) return videoMetaRatio.value
  const v = currentVideo.value
  const w = Number(v?.width) || 0
  const h = Number(v?.height) || 0
  if (w > 0 && h > 0) return w / h
  return 16 / 9
})
const videoBoxStyle = computed(() => (isFullscreen.value ? {} : { aspectRatio: String(videoAspectRatio.value) }))

function resetVideo() {
  videoStarted.value = false
  videoPlaying.value = false
  videoLoading.value = false
  videoFailed.value = false
  videoCurrent.value = 0
  videoDuration.value = 0
  videoMetaRatio.value = 0
  activeVideoIndex.value = 0
}

async function toggleVideo() {
  const el = videoEl.value
  if (!el) return
  if (videoFailed.value) { retryVideo(); return }
  if (el.ended) {
    try { el.currentTime = 0 } catch (_) {}
    videoCurrent.value = 0
  }
  if (el.paused) {
    videoStarted.value = true
    videoLoading.value = true
    try { await el.play() } catch (_) { videoLoading.value = false; videoPlaying.value = false }
  } else {
    el.pause()
  }
}
function onVideoSurfaceClick() { toggleVideo() }
function onVideoPlay() { videoStarted.value = true; videoPlaying.value = true; videoLoading.value = false; videoFailed.value = false }
function onVideoPause() { videoPlaying.value = false; videoLoading.value = false }
function onVideoEnded() {
  videoPlaying.value = false
  videoLoading.value = false
  videoCurrent.value = displayVideoDuration.value
}
function onVideoWaiting() { if (videoPlaying.value) videoLoading.value = true }
function onVideoCanPlay() { videoLoading.value = false }
function onVideoTime() {
  const el = videoEl.value
  if (!el) return
  videoCurrent.value = el.currentTime || 0
  if (Number.isFinite(el.duration) && el.duration > 0) videoDuration.value = el.duration
}
function onVideoMeta() {
  const el = videoEl.value
  if (!el) return
  if (Number.isFinite(el.duration) && el.duration > 0) videoDuration.value = el.duration
  if (Number(el.videoWidth) > 0 && Number(el.videoHeight) > 0) {
    videoMetaRatio.value = el.videoWidth / el.videoHeight
  }
}
function onVideoError() { videoLoading.value = false; videoPlaying.value = false; videoFailed.value = true }
function retryVideo() {
  const el = videoEl.value
  if (!el) return
  videoFailed.value = false
  videoStarted.value = false
  videoCurrent.value = 0
  try { el.load() } catch (_) {}
  toggleVideo()
}
function onVideoSeek(e) {
  const el = videoEl.value
  const d = displayVideoDuration.value
  if (!el || !d) return
  const val = Number(e.target.value) || 0
  const target = (val / 1000) * d
  videoCurrent.value = target
  try { el.currentTime = target } catch (_) {}
}
function switchVideo(i) {
  if (i === activeVideoIndex.value) return
  activeVideoIndex.value = i
  resetVideo()
}

/* ---------------- 视频全屏（竖屏保持竖屏，横屏全屏带进度条等控制） ---------------- */
function syncFullscreenState() {
  const el = videoStage.value
  isFullscreen.value = !!(el && document.fullscreenElement === el)
}
async function toggleFullscreen() {
  const el = videoStage.value
  if (!el) return
  try {
    if (document.fullscreenElement === el) {
      await document.exitFullscreen()
      return
    }
    if (el.requestFullscreen) {
      await el.requestFullscreen()
    } else if (el.webkitRequestFullscreen) {
      el.webkitRequestFullscreen()
    } else {
      const v = videoEl.value
      if (v && v.webkitEnterFullscreen) v.webkitEnterFullscreen()
    }
  } catch (_) {}
}
function onFullscreenChange() { syncFullscreenState() }

/* ---------------- 点赞 ---------------- */
const likeBusy = ref(false)
async function togglePostLike() {
  if (!post.value || likeBusy.value) return
  if (!auth.isLogin) {
    toast('请先登录后再点赞')
    router.push({ name: 'login', query: { redirect: route.fullPath } })
    return
  }
  const prevLiked = post.value.liked
  const prevCount = post.value.likeCount
  const next = !prevLiked
  post.value.liked = next
  post.value.likeCount = Math.max(0, prevCount + (next ? 1 : -1))
  likeBusy.value = true
  try {
    const res = await postApi.like(post.value.id)
    if (res && res.like_count !== undefined) post.value.likeCount = Math.max(0, Number(res.like_count) || 0)
    if (res && res.liked !== undefined) post.value.liked = Number(res.liked) === 1 || res.liked === true
  } catch (e) {
    post.value.liked = prevLiked
    post.value.likeCount = prevCount
    toast(e?.message || '操作失败，请稍后重试')
  } finally {
    likeBusy.value = false
  }
}

/* ---------------- 评论 ---------------- */
const comments = ref([])
const commentsLoading = ref(false)
const commentsLoadingMore = ref(false)
const commentsError = ref('')
const commentsPage = ref(1)
const commentsHasMore = ref(true)
const commentsTotal = ref(0)
const commentInput = ref('')
const commentSending = ref(false)
const contentScroll = ref(null)

function normalizeComment(raw) {
  const u = raw.user || raw.author || {}
  const nickname = u.nickname || '用户'
  return {
    id: raw.id || `c-${Math.random()}`,
    content: raw.content || '',
    nickname,
    avatarUrl: assetUrl(u.avatar || ''),
    letter: nickname.trim().slice(0, 1) || '用',
    userNo: u.user_no || '',
    isMine: raw.is_mine === true || raw.is_mine === 1,
    timeText: formatTime(raw.create_time || ''),
    likeCount: Number(raw.like_count) || 0,
    liked: !!raw.liked
  }
}

async function loadComments(reset = false) {
  if (!post.value?.id) return
  if (!reset && (commentsLoading.value || commentsLoadingMore.value || !commentsHasMore.value)) return
  const reqSeq = ++commentsSeq
  const page = reset ? 1 : commentsPage.value
  if (reset) {
    commentsLoading.value = true
    commentsError.value = ''
    commentsHasMore.value = true
  } else {
    commentsLoadingMore.value = true
  }
  try {
    const data = await postApi.comments(post.value.id, { page, limit: 20 })
    if (reqSeq !== commentsSeq) return
    const rows = Array.isArray(data?.list) ? data.list.map(normalizeComment) : []
    if (reset) comments.value = rows
    else {
      const seen = new Set(comments.value.map(x => x.id))
      comments.value = comments.value.concat(rows.filter(x => !seen.has(x.id)))
    }
    commentsTotal.value = Number(data?.total ?? (reset ? rows.length : commentsTotal.value)) || 0
    commentsPage.value = (Number(data?.page) || page) + 1
    commentsHasMore.value = data?.has_more !== undefined ? !!data.has_more : rows.length >= 20
  } catch (e) {
    if (reqSeq !== commentsSeq) return
    if (reset) commentsError.value = e?.message || '评论加载失败，请稍后重试'
    else toast(e?.message || '加载更多失败')
  } finally {
    if (reqSeq === commentsSeq) {
      commentsLoading.value = false
      commentsLoadingMore.value = false
    }
  }
}

function onContentScroll() {
  const el = contentScroll.value
  if (!el) return
  if (el.scrollTop + el.clientHeight >= el.scrollHeight - 160) loadComments(false)
}

async function sendComment() {
  const content = commentInput.value.trim()
  if (!content || commentSending.value) return
  if (!auth.isLogin) {
    toast('请先登录后再评论')
    router.push({ name: 'login', query: { redirect: route.fullPath } })
    return
  }
  commentSending.value = true
  try {
    const res = await postApi.comment(route.params.id, { content })
    const status = Number(res?.status ?? 1)
    if (status === 1) {
      const u = auth.user || {}
      const nickname = u.nickname || u.username || '我'
      comments.value.unshift({
        id: res?.id || `local-${Date.now()}`,
        content,
        nickname,
        avatarUrl: assetUrl(u.avatar || ''),
        letter: nickname.trim().slice(0, 1) || '我',
        userNo: u.user_no || '',
        isMine: true,
        timeText: '刚刚',
        likeCount: 0,
        liked: false
      })
      commentsTotal.value += 1
      if (post.value) post.value.commentCount = (post.value.commentCount || 0) + 1
      toast('评论已发表')
    } else {
      toast('评论已提交，等待审核')
    }
    commentInput.value = ''
    nextTick(() => {
      const el = contentScroll.value
      if (el) {
        // 滚到评论区顶部附近（评论插在列表头，不强制抢滚动）
      }
    })
  } catch (e) {
    toast(e?.message || '评论发送失败，请稍后重试')
  } finally {
    commentSending.value = false
  }
}

async function toggleCommentLike(c) {
  if (!auth.isLogin) {
    toast('请先登录后再点赞')
    router.push({ name: 'login', query: { redirect: route.fullPath } })
    return
  }
  const id = Number(c.id)
  if (!id || commentLikeBusyIds.has(id)) return
  const prevLiked = !!c.liked
  const prevCount = Number(c.likeCount) || 0
  const next = !prevLiked
  // 乐观更新：先变状态与数字，再上报服务器
  c.liked = next
  c.likeCount = Math.max(0, prevCount + (next ? 1 : -1))
  commentLikeBusyIds.add(id)
  try {
    const res = next ? await videoApi.commentLike(id) : await videoApi.commentUnlike(id)
    const cur = comments.value.find(x => Number(x.id) === id)
    if (cur) {
      if (res && res.liked !== undefined) cur.liked = res.liked === true || Number(res.liked) === 1
      if (res && res.like_count !== undefined) cur.likeCount = Math.max(0, Number(res.like_count) || 0)
    }
  } catch (e) {
    const cur = comments.value.find(x => Number(x.id) === id)
    if (cur) {
      cur.liked = prevLiked
      cur.likeCount = prevCount
    }
    toast(e?.message || '操作失败，请重试')
  } finally {
    commentLikeBusyIds.delete(id)
  }
}

/* ---------------- 图片预览（复用图集查看器手势：左右滑 + 双击/双指缩放拖拽） ---------------- */
const preview = ref({ open: false, index: 0 })
function openPreview(i) {
  preview.value = { open: true, index: Math.max(0, Number(i) || 0) }
}
function closePreview() { preview.value.open = false }

function goBack() {
  if (window.history.length > 1) router.back()
  else router.push('/resource')
}

watch(() => route.params.id, (id, old) => {
  if (id && id !== old) {
    comments.value = []
    commentsTotal.value = 0
    commentInput.value = ''
    preview.value.open = false
    loadPost()
  }
})

onMounted(() => {
  loadPost()
  document.addEventListener('fullscreenchange', onFullscreenChange)
  document.addEventListener('webkitfullscreenchange', onFullscreenChange)
})
onBeforeUnmount(() => {
  clearTimeout(toastTimer)
  document.removeEventListener('fullscreenchange', onFullscreenChange)
  document.removeEventListener('webkitfullscreenchange', onFullscreenChange)
  if (videoStage.value && document.fullscreenElement === videoStage.value) {
    document.exitFullscreen().catch(() => {})
  }
  if (videoEl.value) { try { videoEl.value.pause() } catch (_) {} }
})
</script>

<template>
  <div class="post-detail">
    <header class="detail-bar">
      <button class="back-btn" type="button" aria-label="返回" @click="goBack">
        <svg viewBox="0 0 512 512" width="24" height="24" aria-hidden="true">
          <path d="M328 112L184 256l144 144" fill="none" stroke="#fff" stroke-width="40" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>
      <div class="bar-title">帖子详情</div>
      <button v-if="post && post.isMine" class="bar-delete-btn" type="button" :disabled="deleting" @click="askDeletePost">
        {{ deleting ? '删除中…' : '删除' }}
      </button>
    </header>

    <div class="detail-body">
      <Transition name="pd-cross">
        <!-- 初始加载骨架屏：按真实帖子详情结构排布，白光从左往右循环扫过 -->
        <div v-if="loading" key="skeleton" class="pd-skeleton" aria-hidden="true">
          <div class="pd-sk-scroll">
            <div class="pd-sk-header">
              <div class="pd-sk-author">
                <span class="pd-sk-box pd-sk-avatar"></span>
                <div class="pd-sk-author-main">
                  <span class="pd-sk-box pd-sk-line" style="width: 96px; height: 13px;"></span>
                  <span class="pd-sk-box pd-sk-line" style="width: 58px; height: 10px; margin-top: 7px;"></span>
                </div>
                <span class="pd-sk-box pd-sk-line" style="width: 40px; height: 10px;"></span>
              </div>

              <span class="pd-sk-box pd-sk-title"></span>

              <div class="pd-sk-copy">
                <span class="pd-sk-box pd-sk-line w100"></span>
                <span class="pd-sk-box pd-sk-line w94"></span>
                <span class="pd-sk-box pd-sk-line w68"></span>
              </div>

              <div class="pd-sk-stats">
                <span class="pd-sk-box" style="width: 56px; height: 12px;"></span>
                <span class="pd-sk-box" style="width: 46px; height: 12px;"></span>
                <span class="pd-sk-box" style="width: 46px; height: 12px;"></span>
              </div>

              <div class="pd-sk-media">
                <span class="pd-sk-box"></span>
                <span class="pd-sk-box"></span>
                <span class="pd-sk-box"></span>
              </div>

              <div class="pd-sk-divider"></div>
              <div class="pd-sk-like"><span class="pd-sk-box" style="width: 46px; height: 20px;"></span></div>
            </div>

            <div class="pd-sk-comments">
              <div v-for="n in 3" :key="n" class="pd-sk-comment">
                <span class="pd-sk-box pd-sk-cavatar"></span>
                <div class="pd-sk-cmain">
                  <div class="pd-sk-cname-row">
                    <span class="pd-sk-box pd-sk-line" style="width: 72px; height: 11px;"></span>
                    <span class="pd-sk-box pd-sk-line" style="width: 30px; height: 9px;"></span>
                  </div>
                  <span class="pd-sk-box pd-sk-line" style="width: 100%; height: 12px; margin-top: 9px;"></span>
                  <span class="pd-sk-box pd-sk-line" style="width: 62%; height: 12px; margin-top: 7px;"></span>
                </div>
                <span class="pd-sk-box pd-sk-clike"></span>
              </div>
            </div>
          </div>

          <div class="pd-sk-bar">
            <span class="pd-sk-box pd-sk-input"></span>
            <span class="pd-sk-box pd-sk-send"></span>
          </div>
        </div>

        <div v-else-if="error && !post" key="state" class="detail-state">
          <p>{{ error }}</p>
          <button v-if="!notFound" class="state-retry" type="button" @click="loadPost">重试</button>
        </div>

        <div v-else-if="post" key="content" class="pd-content">
          <div ref="contentScroll" class="content-scroll" @scroll.passive="onContentScroll">
        <!-- 帖子主体（header） -->
        <article class="post-header">
          <div class="author-row">
            <button class="author-avatar-btn" type="button" @click="post.authorId && router.push('/user/' + post.authorId)">
              <img v-if="post.authorAvatar" class="author-avatar" :src="post.authorAvatar" alt="" />
              <span v-else class="author-avatar fallback">{{ post.authorName.slice(0, 1) || '用' }}</span>
            </button>
            <div class="author-main">
              <div class="author-name">{{ post.authorName }}</div>
              <div class="author-no">ID：{{ post.authorNo ?? '' }}</div>
            </div>
            <div class="post-time">{{ post.timeText }}</div>
          </div>

          <h1 v-if="post.title" class="post-title">{{ post.title }}</h1>
          <div v-if="post.content" class="post-content">{{ post.content }}</div>

          <div class="stats-row">
            <span class="stat-hot">热搜度 {{ post.hotValue }}</span>
            <span class="stat-item">阅读 {{ post.viewCount }}</span>
            <span class="stat-item">评论 {{ post.commentCount }}</span>
          </div>

          <div v-if="post.isMine && post.auditStatus === 0" class="audit-banner pending">
            <span class="audit-dot"></span>
            <div>
              <strong>审核中</strong>
              <p>帖子已提交，当前仅自己可见；管理员在后台「帖子管理 → 帖子审核」通过后公开展示。</p>
            </div>
          </div>
          <div v-else-if="post.isMine && post.auditStatus === 2" class="audit-banner rejected">
            <span class="audit-dot"></span>
            <div>
              <strong>帖子未通过审核</strong>
              <p>{{ post.auditReason || '不符合社区规范，请修改后重新发布。' }}</p>
            </div>
          </div>
          <div v-else-if="post.isMine && post.auditStatus === 1 && post.visibility === 1" class="audit-banner pending">
            <span class="audit-dot"></span>
            <div>
              <strong>仅自己可见</strong>
              <p>该帖子当前为私密状态，其他人无法在社区列表中看到。</p>
            </div>
          </div>

          <!-- 图片：单张原比例 / 多张三列九宫格 -->
          <template v-if="post.images.length">
            <div v-if="post.images.length === 1" class="single-image-wrap">
              <img class="single-image" :src="post.images[0]" alt="" @click="openPreview(0)" />
              <span class="image-count-badge">共 {{ post.images.length }} 张</span>
            </div>
            <div v-else class="image-grid">
              <button
                v-for="(img, i) in post.images.slice(0, 9)"
                :key="i"
                class="image-cell"
                type="button"
                @click="openPreview(i)"
              >
                <img :src="img" alt="" loading="lazy" />
                <span v-if="i === 8 && post.images.length > 9" class="image-more">+{{ post.images.length - 9 }}</span>
              </button>
              <span class="image-count-badge grid-badge">共 {{ post.images.length }} 张</span>
            </div>
          </template>

          <!-- 视频 -->
          <div v-if="currentVideo" class="video-wrap">
            <div
              ref="videoStage"
              class="video-box"
              :class="{ 'is-fullscreen': isFullscreen }"
              :style="videoBoxStyle"
              @click="onVideoSurfaceClick"
            >
              <video
                ref="videoEl"
                :key="currentVideo.url"
                class="post-video"
                :src="currentVideo.url"
                :poster="currentVideo.cover || post.videoCover || undefined"
                playsinline
                webkit-playsinline
                preload="metadata"
                @play="onVideoPlay"
                @pause="onVideoPause"
                @ended="onVideoEnded"
                @waiting="onVideoWaiting"
                @canplay="onVideoCanPlay"
                @loadedmetadata="onVideoMeta"
                @durationchange="onVideoMeta"
                @timeupdate="onVideoTime"
                @error="onVideoError"
              ></video>

              <button v-if="isFullscreen" class="video-fs-back" type="button" aria-label="退出全屏" @click.stop="toggleFullscreen">
                <svg viewBox="0 0 512 512" width="24" height="24" aria-hidden="true">
                  <path d="M328 112L184 256l144 144" fill="none" stroke="#fff" stroke-width="40" stroke-linecap="round" stroke-linejoin="round" />
                </svg>
              </button>

              <button v-if="!videoPlaying && !videoLoading && !videoFailed" class="video-play-overlay" type="button" aria-label="播放视频" @click.stop="toggleVideo">
                <img :src="iconPlay" alt="" />
              </button>
              <span v-if="videoLoading" class="video-loading">
                <span class="two-dots"><i class="dot dot-blue"></i><i class="dot dot-red"></i></span>
              </span>
              <button v-if="videoFailed" class="video-error" type="button" @click.stop="retryVideo">视频加载失败，点击重试</button>
              <span v-if="!videoStarted && displayVideoDuration" class="video-duration">{{ fmtDuration(displayVideoDuration) }}</span>

              <div v-if="videoStarted || videoPlaying" class="video-timebar" @click.stop>
                <span class="v-time">{{ fmtDuration(videoCurrent) }}</span>
                <input
                  class="v-seek"
                  type="range"
                  min="0"
                  max="1000"
                  step="1"
                  aria-label="视频进度"
                  :value="Math.round(videoProgress * 10)"
                  :style="{ '--p': videoProgress + '%' }"
                  @input="onVideoSeek"
                />
                <span class="v-time total">{{ fmtDuration(displayVideoDuration) }}</span>
                <button class="v-fs-btn" type="button" :aria-label="isFullscreen ? '退出全屏' : '全屏'" @click.stop="toggleFullscreen">
                  <svg v-if="isFullscreen" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                    <path fill="#fff" d="M4 4h6v2H6v4H4V4zm10 0h6v6h-2V6h-4V4zM4 14h2v4h4v2H4v-6zm14 0h2v6h-6v-2h4v-4z" />
                  </svg>
                  <svg v-else viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                    <path fill="#fff" d="M4 9V4h5v2H6v3zM15 4h5v5h-2V6h-3zM20 15v5h-5v-2h3v-3zM9 20H4v-5h2v3h3z" />
                  </svg>
                </button>
              </div>
            </div>

            <div v-if="videoList.length > 1" class="extra-videos">
              <button
                v-for="(v, i) in videoList"
                :key="i"
                class="extra-video-item"
                :class="{ active: i === activeVideoIndex }"
                type="button"
                @click="switchVideo(i)"
              >
                <span class="extra-idx">{{ i + 1 }}</span>
                <span class="extra-cover" :style="v.cover ? { backgroundImage: `url(${v.cover})` } : {}"></span>
                <span class="extra-main">
                  <span class="extra-title">视频 {{ i + 1 }}</span>
                  <span class="extra-sub">{{ v.duration ? fmtDuration(v.duration) : '点击播放' }}</span>
                </span>
                <span class="extra-play">▶</span>
              </button>
            </div>
          </div>

          <div class="divider"></div>

          <div class="like-row">
            <button class="post-like-btn" type="button" :class="{ active: post.liked }" :disabled="likeBusy" @click="togglePostLike">
              <img :src="post.liked ? iconLoved : iconLove" alt="" />
              <span>{{ post.likeCount }}</span>
            </button>
          </div>
        </article>

        <!-- 评论列表 -->
        <section class="comments-section">
          <div v-if="commentsLoading && !comments.length" class="comments-state">
            <span class="two-dots"><i class="dot dot-blue"></i><i class="dot dot-red"></i></span>
          </div>
          <div v-else-if="commentsError && !comments.length" class="comments-state">
            <span>{{ commentsError }}</span>
            <button class="retry-link" type="button" @click="loadComments(true)">重试</button>
          </div>
          <div v-else-if="!comments.length" class="comments-state">还没有评论，来抢沙发</div>
          <div v-else class="comment-list">
            <div v-for="c in comments" :key="c.id" class="comment-item">
              <img v-if="c.avatarUrl" class="comment-avatar" :src="c.avatarUrl" alt="" />
              <span v-else class="comment-avatar fallback">{{ c.letter }}</span>
              <div class="comment-main">
                <div class="comment-top">
                  <span class="comment-name">{{ c.nickname }}</span>
                  <span v-if="c.isMine" class="mine-badge">我</span>
                  <span class="comment-time">{{ c.timeText }}</span>
                </div>
                <div v-if="c.userNo" class="comment-no">ID：{{ c.userNo }}</div>
                <div class="comment-text">{{ c.content }}</div>
              </div>
              <button class="comment-like-btn" type="button" :class="{ active: c.liked }" @click="toggleCommentLike(c)">
                <img :src="c.liked ? iconLoved : iconLove" alt="" />
                <span>{{ c.likeCount }}</span>
              </button>
            </div>
            <div v-if="commentsLoadingMore" class="comments-more">加载中…</div>
            <div v-else-if="!commentsHasMore && comments.length" class="comments-more">没有更多了</div>
          </div>
        </section>
      </div>

      <!-- 底部评论输入栏 -->
      <div class="input-bar">
        <input
          v-model="commentInput"
          class="comment-input"
          type="text"
          maxlength="500"
          placeholder="善语结善缘，恶言伤人心"
          @keyup.enter="sendComment"
        />
        <button class="send-btn" type="button" :disabled="commentSending" @click="sendComment">
          {{ commentSending ? '发送中' : '发送' }}
        </button>
      </div>
        </div>
      </Transition>
    </div>

    <!-- 图片全屏预览：复用图集查看器手势（双击/双指缩放、放大拖拽、左右滑切换） -->
    <ImageGestureViewer
      :open="preview.open"
      :images="post?.images || []"
      :index="preview.index"
      @update:open="preview.open = $event"
      @update:index="preview.index = $event"
    />

    <Transition name="fade">
      <div v-if="dialog" class="app-dialog-mask" @click.self="closeDialog">
        <div class="app-dialog" role="dialog" aria-modal="true">
          <h3 class="app-dialog-title">{{ dialog.title }}</h3>
          <p class="app-dialog-message">{{ dialog.message }}</p>
          <div class="app-dialog-actions">
            <button class="app-dialog-btn secondary" type="button" @click="closeDialog">{{ dialog.negative }}</button>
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
.post-detail {
  position: relative;
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  background: #171B24;
  color: #F5F5F7;
  overflow: hidden;
}
.detail-bar {
  height: 56px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  padding: 0 12px 0 8px;
  background: #171B24;
}
.back-btn {
  width: 40px; height: 40px; flex-shrink: 0; padding: 0; border: 0; border-radius: 50%;
  background: transparent; display: flex; align-items: center; justify-content: center; cursor: pointer;
}
.bar-title {
  margin-left: 10px; flex: 1; min-width: 0; font-size: 17px; font-weight: 700; color: #F5F5F7;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.bar-delete-btn {
  flex: 0 0 auto;
  height: 30px;
  padding: 0 12px;
  border: 1px solid rgba(255, 86, 112, 0.32);
  border-radius: 15px;
  background: rgba(255, 44, 85, 0.1);
  color: #FF6B83;
  font-size: 12px;
  font-weight: 600;
  line-height: 1;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
  transition: transform 0.16s ease, background 0.2s ease;
}
.bar-delete-btn:active { transform: scale(0.94); background: rgba(255, 44, 85, 0.18); }
.bar-delete-btn:disabled { opacity: 0.55; }
.audit-banner {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  margin-top: 12px;
  padding: 11px 12px;
  border-radius: 10px;
  font-size: 12px;
  line-height: 1.5;
}
.audit-banner.pending { background: rgba(255, 193, 7, 0.1); border: 1px solid rgba(255, 193, 7, 0.18); color: #E9C46A; }
.audit-banner.rejected { background: rgba(255, 44, 85, 0.09); border: 1px solid rgba(255, 44, 85, 0.2); color: #FF8097; }
.audit-banner .audit-dot { width: 7px; height: 7px; margin-top: 5px; border-radius: 50%; background: currentColor; flex: 0 0 auto; }
.audit-banner strong { display: block; font-size: 12.5px; margin-bottom: 1px; }
.audit-banner p { margin: 0; color: inherit; opacity: 0.88; font-size: 12px; }
.detail-state {
  flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 18px; padding: 0 32px; text-align: center; background: #171B24;
}
.detail-state p { margin: 0; color: #B8B8C0; font-size: 14px; line-height: 1.5; }
.state-retry {
  min-width: 96px; height: 44px; padding: 0 28px; border: 0; border-radius: 22px;
  background: #FF2C55; color: #fff; font-size: 14px; font-weight: 500; cursor: pointer;
}
.two-dots { display: inline-flex; align-items: center; gap: 6px; }
.two-dots .dot { width: 8px; height: 8px; border-radius: 50%; animation: dotBounce 1s infinite ease-in-out; }
.two-dots .dot-blue { background: #2F8CFF; animation-delay: -.15s; }
.two-dots .dot-red { background: #FF2C55; }
@keyframes dotBounce { 0%,100% { transform: translateY(-4px); opacity: .5; } 50% { transform: translateY(4px); opacity: 1; } }

/* 内容区固定占满剩余高度：骨架与真实内容都在这层里交叉淡入，布局不跳动 */
.detail-body {
  position: relative;
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: #171B24;
}
.pd-content {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.pd-cross-enter-active { transition: opacity .34s ease; }
.pd-cross-leave-active { transition: opacity .3s ease; }
.pd-cross-enter-from,
.pd-cross-leave-to { opacity: 0; }

.pd-skeleton {
  position: absolute;
  inset: 0;
  z-index: 2;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: #171B24;
  pointer-events: none;
}
.pd-skeleton::after {
  content: '';
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  width: 100%;
  pointer-events: none;
  background: linear-gradient(102deg, transparent 36%, rgba(255,255,255,.055) 45%, rgba(255,255,255,.14) 50%, rgba(255,255,255,.055) 55%, transparent 64%);
  transform: translateX(-100%);
  animation: pdSkSweep 1.8s cubic-bezier(.4, 0, .2, 1) infinite;
}
@keyframes pdSkSweep {
  0% { transform: translateX(-100%); }
  100% { transform: translateX(100%); }
}
.pd-sk-scroll { flex: 1; min-height: 0; overflow: hidden; }
.pd-sk-box { display: block; background: #202530; border-radius: 6px; }
.pd-sk-line { border-radius: 4px; }
.pd-sk-header { padding: 12px 16px 8px; }
.pd-sk-author { display: flex; align-items: center; }
.pd-sk-avatar { width: 38px; height: 38px; flex: 0 0 auto; border-radius: 50%; }
.pd-sk-author-main { flex: 1; min-width: 0; margin-left: 10px; }
.pd-sk-title { width: 78%; height: 17px; margin-top: 14px; border-radius: 5px; }
.pd-sk-copy { margin-top: 13px; display: flex; flex-direction: column; gap: 10px; }
.pd-sk-copy .pd-sk-line { height: 12px; }
.pd-sk-line.w100 { width: 100%; }
.pd-sk-line.w94 { width: 94%; }
.pd-sk-line.w68 { width: 68%; }
.pd-sk-stats { display: flex; align-items: center; gap: 16px; margin-top: 13px; }
.pd-sk-media { margin-top: 12px; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 3px; }
.pd-sk-media .pd-sk-box { aspect-ratio: 1; border-radius: 4px; }
.pd-sk-divider { height: 1px; margin-top: 14px; background: #252C39; }
.pd-sk-like { display: flex; justify-content: flex-end; padding: 10px 8px 8px; }
.pd-sk-comments { padding-top: 2px; }
.pd-sk-comment { display: flex; align-items: flex-start; padding: 17px 16px 7px; }
.pd-sk-cavatar { width: 37px; height: 37px; flex: 0 0 auto; margin-right: 12px; border-radius: 50%; }
.pd-sk-cmain { flex: 1; min-width: 0; margin-right: 20px; }
.pd-sk-cname-row { display: flex; align-items: center; gap: 8px; }
.pd-sk-clike { width: 20px; height: 20px; flex: 0 0 auto; margin-top: 7px; border-radius: 6px; }
.pd-sk-bar {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 12px calc(8px + env(safe-area-inset-bottom, 0px));
  border-top: 1px solid #252C39;
  background: #171B24;
}
.pd-sk-input { flex: 1; min-width: 0; height: 42px; border-radius: 12px; }
.pd-sk-send { width: 68px; height: 42px; flex: 0 0 auto; border-radius: 21px; }
@media (prefers-reduced-motion: reduce) {
  .pd-skeleton::after { animation: none; opacity: 0; }
  .pd-cross-enter-active, .pd-cross-leave-active { transition-duration: .01s; }
}

.content-scroll { flex: 1; min-height: 0; overflow-y: auto; overflow-x: hidden; -webkit-overflow-scrolling: touch; scrollbar-width: none; }
.content-scroll::-webkit-scrollbar { display: none; }

.post-header { padding: 12px 16px 8px; }
.author-row { display: flex; align-items: center; }
.author-avatar-btn { width: 38px; height: 38px; flex-shrink: 0; padding: 0; border: 0; border-radius: 50%; background: #202530; overflow: hidden; cursor: pointer; }
.author-avatar { width: 38px; height: 38px; border-radius: 50%; object-fit: cover; display: block; background: #202530; }
.author-avatar.fallback { display: flex; align-items: center; justify-content: center; color: #fff; font-size: 15px; font-weight: 600; }
.author-main { flex: 1; min-width: 0; margin-left: 10px; }
.author-name { font-size: 14px; color: #F5F5F7; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.author-no { margin-top: 2px; font-size: 11px; color: #7A7A85; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.post-time { flex-shrink: 0; margin-left: 8px; font-size: 11px; color: #7A7A85; }
.post-title { margin: 12px 0 0; font-size: 17px; font-weight: 700; line-height: 1.55; color: #F5F5F7; word-break: break-word; }
.post-content { margin-top: 8px; font-size: 15px; line-height: 1.75; color: #F5F5F7; white-space: pre-wrap; word-break: break-word; }
.stats-row { display: flex; align-items: center; flex-wrap: wrap; margin-top: 8px; font-size: 13px; }
.stat-hot { color: #FF2C55; }
.stat-item { margin-left: 16px; color: #B8B8C0; }

.single-image-wrap { position: relative; margin-top: 10px; border-radius: 8px; overflow: hidden; background: #202530; }
.single-image { display: block; width: 100%; height: auto; max-width: 100%; object-fit: contain; cursor: zoom-in; }
.image-count-badge {
  position: absolute; right: 8px; bottom: 8px; padding: 2px 7px; border-radius: 10px;
  background: rgba(0,0,0,.62); color: #fff; font-size: 11px; line-height: 1.4; pointer-events: none; z-index: 2;
}
.image-grid { position: relative; margin-top: 10px; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 3px; }
.image-cell { position: relative; padding: 0; border: 0; aspect-ratio: 1; background: #202530; overflow: hidden; cursor: zoom-in; }
.image-cell img { width: 100%; height: 100%; object-fit: cover; display: block; }
.image-more { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; background: rgba(0,0,0,.55); color: #fff; font-size: 20px; font-weight: 600; }
.grid-badge { right: 4px; bottom: 4px; }

.video-wrap { margin-top: 10px; }
.video-box {
  position: relative; width: 100%; aspect-ratio: 16 / 9; background: #000; overflow: hidden; border-radius: 4px;
  cursor: pointer; user-select: none; -webkit-tap-highlight-color: transparent; touch-action: manipulation;
}
.video-box.is-fullscreen,
.video-box:fullscreen {
  position: fixed; inset: 0; width: 100vw; height: 100vh; height: 100dvh; max-width: none;
  aspect-ratio: auto !important; border-radius: 0; background: #000; z-index: 9999;
}
.video-box:fullscreen::backdrop { background: #000; }
.post-video { width: 100%; height: 100%; display: block; object-fit: contain; background: #000; }
.video-box.is-fullscreen .post-video,
.video-box:fullscreen .post-video { width: 100%; height: 100%; max-width: 100vw; max-height: 100dvh; object-fit: contain; }
.video-fs-back {
  position: absolute; top: calc(8px + env(safe-area-inset-top, 0px)); left: 10px; z-index: 6;
  width: 42px; height: 42px; padding: 0; border: 0; border-radius: 50%;
  background: rgba(0,0,0,.42); display: flex; align-items: center; justify-content: center; cursor: pointer;
}
.video-play-overlay {
  position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%);
  width: 56px; height: 56px; padding: 0; border: 0; border-radius: 50%;
  background: rgba(0,0,0,.38); display: flex; align-items: center; justify-content: center; cursor: pointer;
  z-index: 2;
}
.video-play-overlay img { width: 28px; height: 28px; margin-left: 3px; }
.video-box.is-fullscreen .video-play-overlay { width: 66px; height: 66px; background: rgba(0,0,0,.46); }
.video-box.is-fullscreen .video-play-overlay img { width: 32px; height: 32px; }
.video-loading { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; background: rgba(0,0,0,.25); pointer-events: none; }
.video-error {
  position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); z-index: 5;
  padding: 6px 12px; border: 0; border-radius: 8px; background: rgba(0,0,0,.6);
  color: #fff; font-size: 13px; white-space: nowrap; cursor: pointer;
}
.video-duration {
  position: absolute; right: 8px; bottom: 8px; padding: 2px 6px; border-radius: 4px;
  background: rgba(0,0,0,.6); color: #fff; font-size: 12px; line-height: 1.35; pointer-events: none;
}
.video-timebar {
  position: absolute; left: 0; right: 0; bottom: 0; z-index: 5; display: flex; align-items: center; gap: 8px;
  padding: 4px 8px calc(4px + env(safe-area-inset-bottom, 0px)); background: rgba(0,0,0,.45);
}
.video-box.is-fullscreen .video-timebar,
.video-box:fullscreen .video-timebar {
  gap: 10px; padding: 10px 14px calc(12px + env(safe-area-inset-bottom, 0px));
  background: linear-gradient(to bottom, rgba(0,0,0,0) 0%, rgba(0,0,0,.25) 35%, rgba(0,0,0,.68) 100%);
}
.v-time { min-width: 34px; font-size: 11px; color: #fff; text-align: center; flex-shrink: 0; }
.v-time.total { text-align: right; }
.v-seek { flex: 1; min-width: 0; height: 24px; margin: 0; -webkit-appearance: none; appearance: none; background: transparent; cursor: pointer; touch-action: none; }
.v-seek::-webkit-slider-runnable-track { height: 3px; border-radius: 2px; background: linear-gradient(to right, #fff 0%, #fff var(--p), rgba(255,255,255,.4) var(--p), rgba(255,255,255,.4) 100%); }
.v-seek::-webkit-slider-thumb { -webkit-appearance: none; width: 12px; height: 12px; margin-top: -4.5px; border-radius: 50%; background: #fff; }
.v-seek::-moz-range-track { height: 3px; background: rgba(255,255,255,.4); }
.v-seek::-moz-range-progress { height: 3px; background: #fff; }
.video-box.is-fullscreen .v-seek { height: 32px; }
.video-box.is-fullscreen .v-seek::-webkit-slider-runnable-track { height: 4px; border-radius: 2px; }
.video-box.is-fullscreen .v-seek::-webkit-slider-thumb { width: 14px; height: 14px; margin-top: -5px; }
.v-fs-btn {
  flex: 0 0 auto; width: 32px; height: 32px; padding: 0; border: 0; border-radius: 50%;
  background: transparent; display: flex; align-items: center; justify-content: center; cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
.video-box.is-fullscreen .v-fs-btn { width: 40px; height: 40px; }
.video-box.is-fullscreen .v-time { font-size: 12px; min-width: 40px; }
.extra-videos { margin-top: 8px; display: flex; flex-direction: column; gap: 6px; }
.extra-video-item {
  display: flex; align-items: center; gap: 10px; padding: 8px; border-radius: 10px;
  border: 1px solid #2C3444; background: #202530; color: #F5F5F7; text-align: left; cursor: pointer;
}
.extra-video-item.active { border-color: #FF2C55; }
.extra-idx { width: 22px; height: 22px; border-radius: 11px; background: #FF2C55; color: #fff; font-size: 12px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
.extra-cover { width: 72px; height: 40px; border-radius: 6px; background: #10131B center / cover no-repeat; flex-shrink: 0; }
.extra-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.extra-title { font-size: 13px; font-weight: 600; }
.extra-sub { font-size: 11px; color: #7A7A85; }
.extra-play { color: #B8B8C0; font-size: 12px; }

.divider { height: 1px; margin-top: 14px; background: #252C39; }
.like-row { display: flex; justify-content: flex-end; }
.post-like-btn {
  display: flex; align-items: center; gap: 6px; padding: 8px; border: 0; background: transparent;
  color: #B8B8C0; font-size: 13px; cursor: pointer;
}
.post-like-btn img { width: 20px; height: 20px; display: block; }
.post-like-btn.active { color: #E73A57; }

.comments-section { padding-bottom: 16px; }
.comments-state { display: flex; align-items: center; justify-content: center; gap: 10px; padding: 26px 16px; color: #7A7A85; font-size: 13px; text-align: center; }
.retry-link { border: 0; background: transparent; color: #FF2C55; font-size: 13px; cursor: pointer; padding: 4px; }
.comment-item { display: flex; align-items: flex-start; padding: 17px 16px 7px; }
.comment-avatar { width: 37px; height: 37px; flex-shrink: 0; margin-right: 12px; border-radius: 50%; object-fit: cover; background: #202530; display: block; }
.comment-avatar.fallback { display: flex; align-items: center; justify-content: center; color: #fff; font-size: 14px; font-weight: 600; }
.comment-main { flex: 1; min-width: 0; margin-right: 20px; }
.comment-top { display: flex; align-items: center; gap: 6px; }
.comment-name { flex: 1; min-width: 0; font-size: 13px; color: #BABABB; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.mine-badge { flex-shrink: 0; padding: 0 5px; border-radius: 6px; background: rgba(255,44,85,.16); color: #FF2C55; font-size: 10px; line-height: 1.5; }
.comment-time { flex-shrink: 0; font-size: 10px; color: #C4C3C3; }
.comment-no { margin-top: 2px; font-size: 10px; color: #C4C3C3; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.comment-text { margin-top: 4px; font-size: 15px; line-height: 1.65; color: #F5F5F7; white-space: pre-wrap; word-break: break-word; }
.comment-like-btn {
  flex-shrink: 0; width: 34px; padding: 0; border: 0; background: transparent;
  display: flex; flex-direction: column; align-items: center; gap: 2px;
  color: #808080; font-size: 13px; cursor: pointer;
}
.comment-like-btn img { width: 17px; height: 17px; object-fit: contain; display: block; }
.comment-like-btn.active { color: #E73A57; }
.comments-more { padding: 12px 0 2px; text-align: center; font-size: 12px; color: #7A7A85; }

.input-bar {
  flex-shrink: 0; display: flex; align-items: center; gap: 10px;
  padding: 8px 12px calc(8px + env(safe-area-inset-bottom, 0px));
  border-top: 1px solid #252C39; background: #171B24;
}
.comment-input {
  flex: 1; min-width: 0; height: 42px; padding: 0 14px; border-radius: 12px;
  border: 1px solid #2C3444; background: #202530; color: #F5F5F7; font-size: 14px; outline: none;
}
.comment-input::placeholder { color: #7A7A85; }
.send-btn {
  flex-shrink: 0; height: 42px; padding: 0 20px; border: 0; border-radius: 21px;
  background: #FF2C55; color: #fff; font-size: 14px; font-weight: 600; cursor: pointer;
}
.send-btn:disabled { opacity: .55; cursor: not-allowed; }

.detail-toast {
  position: fixed; left: 50%; bottom: 90px; transform: translateX(-50%); z-index: 60;
  max-width: 80%; padding: 10px 18px; border-radius: 20px; background: rgba(0,0,0,.82);
  color: #fff; font-size: 13px; text-align: center; pointer-events: none;
}
.app-dialog-mask {
  position: fixed; inset: 0; z-index: 70; background: rgba(0,0,0,.55);
  display: flex; align-items: center; justify-content: center; padding: 0 32px;
}
.app-dialog { width: 100%; max-width: 320px; background: #1B202A; border-radius: 18px; padding: 22px 20px 18px; text-align: center; box-shadow: 0 10px 40px rgba(0,0,0,.4); }
.app-dialog-title { margin: 0; font-size: 17px; font-weight: 700; color: #F5F5F7; }
.app-dialog-message { margin: 12px 0 0; font-size: 14px; line-height: 1.6; color: #B8B8C0; }
.app-dialog-actions { display: flex; gap: 10px; margin-top: 20px; }
.app-dialog-btn { flex: 1; height: 42px; border-radius: 21px; font-size: 14px; cursor: pointer; }
.app-dialog-btn.secondary { background: transparent; border: 1px solid #2C3444; color: #B8B8C0; }
.app-dialog-btn.primary { border: 0; background: #FF2C55; color: #fff; font-weight: 700; }
.fade-enter-active, .fade-leave-active { transition: opacity .18s; }
.fade-enter-from, .fade-leave-to { opacity: 0; }
</style>

<style>
.preview-mask {
  position: fixed; inset: 0; z-index: 1000; background: rgba(0,0,0,.96);
  display: flex; align-items: center; justify-content: center;
}
.preview-top {
  position: absolute; left: 0; right: 0; top: 0; z-index: 2;
  display: flex; align-items: center; justify-content: space-between;
  height: 56px; padding: 0 8px; color: #fff;
}
.preview-back { width: 44px; height: 44px; border: 0; background: transparent; display: flex; align-items: center; justify-content: center; cursor: pointer; }
.preview-counter { font-size: 14px; color: #fff; }
.preview-img { max-width: 100vw; max-height: 100vh; width: auto; height: auto; object-fit: contain; user-select: none; }
.preview-nav {
  position: absolute; top: 50%; transform: translateY(-50%); z-index: 3;
  width: 44px; height: 64px; border: 0; border-radius: 10px;
  background: rgba(255,255,255,.12); color: #fff; font-size: 34px; line-height: 1; cursor: pointer;
}
.preview-nav.prev { left: 8px; }
.preview-nav.next { right: 8px; }
</style>