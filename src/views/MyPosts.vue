<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { postApi } from '@/api'
import { assetUrl } from '@/utils/request'

const route = useRoute()
const router = useRouter()

const items = ref([])
const page = ref(1)
const total = ref(0)
const hasMore = ref(false)
const loading = ref(true)
const loadingMore = ref(false)
const error = ref('')
const scrollEl = ref(null)
const deletingId = ref(0)
const togglingId = ref(0)
const retryingId = ref(0)
const confirmTarget = ref(null)
const toastMsg = ref('')
let toastTimer = null
let mediaPollTimer = null

const justPublished = computed(() => route.query.published === '1')
const publishedNeedAudit = computed(() => route.query.needAudit === '1')

function toast(msg) {
  if (!msg) return
  toastMsg.value = msg
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toastMsg.value = '' }, 2200)
}

function formatTime(v) {
  if (!v) return ''
  const t = new Date(String(v).replace(/-/g, '/'))
  if (Number.isNaN(t.getTime())) return String(v)
  const now = new Date()
  const diff = now.getTime() - t.getTime()
  if (diff >= 0 && diff < 60 * 1000) return '刚刚'
  if (diff >= 0 && diff < 60 * 60 * 1000) return Math.floor(diff / 60000) + ' 分钟前'
  const m = String(t.getMonth() + 1).padStart(2, '0')
  const d = String(t.getDate()).padStart(2, '0')
  if (t.getFullYear() === now.getFullYear()) return `${m}-${d} ${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`
  return `${t.getFullYear()}-${m}-${d}`
}

function normalize(raw) {
  const images = Array.isArray(raw?.images) ? raw.images.map(assetUrl).filter(Boolean) : []
  const videos = Array.isArray(raw?.videos) ? raw.videos.filter(Boolean).map((v) => ({ ...v, url: assetUrl(v?.url || ''), cover: assetUrl(v?.cover || '') })) : []
  // 2026-12-27：优先按指定封面（首图/首视频）展示；老数据缺 cover_url 时回退旧口径
  const coverType = String(raw?.cover_type || '')
  const coverIndex = Number(raw?.cover_index)
  let cover = ''
  if (coverType === 'image' && Number.isInteger(coverIndex) && images[coverIndex]) {
    cover = images[coverIndex]
  } else if (coverType === 'video' && Number.isInteger(coverIndex) && videos[coverIndex]?.cover) {
    cover = videos[coverIndex].cover
  }
  if (!cover) {
    cover = assetUrl(raw?.cover_url || raw?.video_cover || raw?.videoCover || videos[0]?.cover || images[0] || '')
  }
  return {
    id: Number(raw?.id) || 0,
    title: String(raw?.title || '').trim(),
    content: String(raw?.content || '').trim(),
    images,
    videos,
    cover,
    viewCount: Number(raw?.view_count) || 0,
    likeCount: Number(raw?.like_count) || 0,
    commentCount: Number(raw?.comment_count) || 0,
    auditStatus: Number(raw?.audit_status ?? 1),
    auditReason: String(raw?.audit_reason || '').trim(),
    status: Number(raw?.status ?? 1),
    visibility: Number(raw?.visibility ?? 0),
    createTime: raw?.create_time || '',
    timeText: formatTime(raw?.create_time || ''),
    mediaState: Number(raw?.media_state ?? 0) || 0,
    mediaText: String(raw?.media_state_text || '').trim(),
    mediaProgress: Math.max(0, Math.min(100, Number(raw?.media_progress ?? 0) || 0)),
    mediaError: String(raw?.media_error || '').trim(),
    hasMedia: images.length > 0 || videos.length > 0
  }
}

function statusInfo(p) {
  if (p.status === 0) return { key: 'hidden', label: '已隐藏', note: '管理员已隐藏该帖子' }
  if (p.auditStatus === 0) return { key: 'pending', label: '待审核', note: '仅自己可见，等待管理员审核' }
  if (p.auditStatus === 2) return { key: 'rejected', label: '已驳回', note: p.auditReason || '未通过审核' }
  if (p.visibility === 1) return { key: 'private', label: '仅自己可见', note: '当前为私密状态' }
  return { key: 'public', label: '展示中', note: '' }
}

function excerpt(p) {
  if (p.content) return p.content
  if (p.title) return ''
  if (p.images.length) return '图片帖子'
  if (p.videos.length) return '视频帖子'
  return ''
}

function hasProcessingMedia() {
  return items.value.some((p) => p.mediaState === 1)
}

function stopMediaPolling() {
  if (mediaPollTimer) {
    clearInterval(mediaPollTimer)
    mediaPollTimer = null
  }
}

function ensureMediaPolling() {
  if (mediaPollTimer) {
    if (!hasProcessingMedia()) stopMediaPolling()
    return
  }
  if (!hasProcessingMedia()) return
  mediaPollTimer = setInterval(refreshMediaStatus, 4000)
}

async function refreshMediaStatus() {
  if (!hasProcessingMedia()) {
    stopMediaPolling()
    return
  }
  try {
    const limit = Math.max(10, Math.min(50, items.value.length))
    const res = await postApi.mine({ page: 1, limit })
    const map = new Map((res?.list || []).map((raw) => [Number(raw?.id) || 0, raw]))
    items.value.forEach((p) => {
      const raw = map.get(p.id)
      if (!raw) return
      p.mediaState = Number(raw.media_state ?? 0) || 0
      p.mediaText = String(raw.media_state_text || '').trim()
      p.mediaProgress = Math.max(0, Math.min(100, Number(raw.media_progress ?? 0) || 0))
      p.mediaError = String(raw.media_error || '').trim()
    })
    if (!hasProcessingMedia()) stopMediaPolling()
  } catch (_) {
    // 静默重试，不打断列表浏览
  }
}

function waitImages(urls, timeout = 1800) {
  const list = [...new Set((urls || []).filter(Boolean))].slice(0, 8)
  if (!list.length) return Promise.resolve()
  return new Promise((resolve) => {
    let left = list.length
    let settled = false
    const finish = () => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve()
    }
    const timer = setTimeout(finish, timeout)
    list.forEach((src) => {
      const img = new Image()
      img.onload = img.onerror = () => {
        left -= 1
        if (left <= 0) finish()
      }
      img.src = src
    })
  })
}

async function loadPage(p, reset = false) {
  if (reset) {
    loading.value = true
    error.value = ''
  } else {
    if (loadingMore.value || !hasMore.value) return
    loadingMore.value = true
  }
  try {
    const res = await postApi.mine({ page: p, limit: 10 })
    const list = (res?.list || []).map(normalize)
    if (p <= 1) items.value = list
    else items.value = items.value.concat(list)
    if (p <= 1 && list.length) await waitImages(list.slice(0, 6).map((x) => x.cover))
    page.value = p
    total.value = Number(res?.total) || items.value.length
    hasMore.value = res?.has_more !== undefined ? !!res.has_more : list.length >= 10
    ensureMediaPolling()
  } catch (e) {
    if (p <= 1) error.value = e?.message || '加载失败，请稍后重试'
    else toast(e?.message || '加载更多失败')
  } finally {
    loading.value = false
    loadingMore.value = false
  }
}

function onScroll() {
  const el = scrollEl.value
  if (!el || loading.value || loadingMore.value || !hasMore.value) return
  if (el.scrollTop + el.clientHeight >= el.scrollHeight - 160) {
    loadPage(page.value + 1, false)
  }
}

function onRefresh() {
  loadPage(1, true)
}

function goBack() {
  if (window.history.length > 1) router.back()
  else router.replace('/community')
}

function goDetail(p) {
  router.push(`/post/${p.id}`)
}

function askDelete(p) {
  if (deletingId.value) return
  confirmTarget.value = p
}

function cancelDelete() {
  confirmTarget.value = null
}

async function confirmDelete() {
  const p = confirmTarget.value
  if (!p || deletingId.value) return
  deletingId.value = p.id
  confirmTarget.value = null
  try {
    await postApi.remove(p.id)
    items.value = items.value.filter((x) => x.id !== p.id)
    total.value = Math.max(0, total.value - 1)
    toast('帖子已删除')
  } catch (e) {
    toast(e?.message || '删除失败，请稍后重试')
  } finally {
    deletingId.value = 0
  }
}

async function toggleVisibility(p) {
  if (!p || togglingId.value) return
  const next = p.visibility === 1 ? 0 : 1
  togglingId.value = p.id
  try {
    await postApi.setVisibility(p.id, next)
    p.visibility = next
    toast(next === 1 ? '已设为仅自己可见' : (p.auditStatus === 1 ? '已设为公开' : '已设为公开，审核通过后展示'))
  } catch (e) {
    toast(e?.message || '设置失败，请稍后重试')
  } finally {
    togglingId.value = 0
  }
}

async function retryMedia(p) {
  if (!p || retryingId.value) return
  retryingId.value = p.id
  try {
    await postApi.retryMedia(p.id)
    p.mediaState = 1
    p.mediaText = '排队等待处理'
    p.mediaProgress = 0
    p.mediaError = ''
    toast('已重新加入压缩上传队列')
    ensureMediaPolling()
  } catch (e) {
    toast(e?.message || '重试失败，请稍后重试')
  } finally {
    retryingId.value = 0
  }
}

onMounted(() => {
  loadPage(1, true)
})
onBeforeUnmount(() => {
  clearTimeout(toastTimer)
  stopMediaPolling()
})
</script>

<template>
  <div class="mp-page">
    <header class="mp-bar">
      <button class="mp-back" type="button" aria-label="返回" @click="goBack">
        <svg viewBox="0 0 512 512" width="24" height="24" aria-hidden="true">
          <path d="M328 112L184 256l144 144" fill="none" stroke="#fff" stroke-width="40" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>
      <div class="mp-bar-title">我的帖子</div>
      <button class="mp-new-btn" type="button" @click="router.push('/community/create')">
        <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
          <path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" />
        </svg>
        <span>发帖</span>
      </button>
    </header>

    <div v-if="justPublished" class="mp-published-tip">
      <span class="mp-tip-dot"></span>
      <span v-if="publishedNeedAudit">已提交审核，审核通过后会自动公开展示；你可以在下方查看进度或删除帖子。</span>
      <span v-else>发布成功，帖子已公开展示。</span>
    </div>

    <div ref="scrollEl" class="mp-scroll" @scroll.passive="onScroll">
      <Transition name="sv-fade">
        <div v-if="loading && !items.length" class="mp-skeleton sv-sk-panel" aria-hidden="true">
          <div class="mp-sk-inner">
            <div v-for="n in 4" :key="n" class="mp-sk-card">
              <div class="mp-sk-main">
                <div class="mp-sk-row"><span class="sk-pill"></span><span class="sk-time"></span></div>
                <span class="sk-title"></span>
                <span class="sk-line"></span>
                <span class="sk-line short"></span>
                <div class="mp-sk-meta"><span></span><span></span><span></span></div>
                <div class="mp-sk-ops"><span></span><span></span><span></span></div>
              </div>
              <span class="sk-thumb"></span>
            </div>
          </div>
        </div>
      </Transition>
      <div class="mp-inner">
        <div v-if="error && !items.length && !loading" class="mp-state">
          <p>{{ error }}</p>
          <button class="mp-retry" type="button" @click="onRefresh">重新加载</button>
        </div>

        <div v-else-if="!items.length && !loading" class="mp-empty">
          <div class="mp-empty-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="34" height="34">
              <path d="M7 3.8h7.2L18.6 8v12.2H7a1.8 1.8 0 0 1-1.8-1.8V5.6A1.8 1.8 0 0 1 7 3.8z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" />
              <path d="M14 4v4.2h4.3M9 12h6.6M9 15.4h4.6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
          </div>
          <h2>还没有发布过帖子</h2>
          <p>去社区发第一条动态，和更多人分享你的生活与想法。</p>
          <button class="mp-empty-btn" type="button" @click="router.push('/community/create')">去发帖</button>
        </div>

        <template v-else-if="items.length">
          <div class="mp-total">共 {{ total }} 条帖子</div>
          <article
            v-for="p in items"
            :key="p.id"
            class="mp-card"
            :style="p.cover ? { '--thumb': `url(${p.cover})` } : {}"
            @click="p.status !== 0 && goDetail(p)"
          >
            <div class="mp-main">
              <div class="mp-head">
                <span class="mp-status" :class="statusInfo(p).key">
                  <i></i>{{ statusInfo(p).label }}
                </span>
                <span class="mp-time">{{ p.timeText }}</span>
              </div>
              <h3 v-if="p.title" class="mp-title">{{ p.title }}</h3>
              <p v-if="excerpt(p)" class="mp-excerpt">{{ excerpt(p) }}</p>
              <div v-if="p.auditStatus === 2 && p.auditReason" class="mp-reason">
                驳回原因：{{ p.auditReason }}
              </div>
              <div v-else-if="p.auditStatus === 0" class="mp-hint">
                待审核：当前仅自己可见，管理员在后台「帖子管理 → 帖子审核」通过后公开。
              </div>
              <div v-if="p.hasMedia && p.mediaState" class="mp-media" :class="'s' + p.mediaState">
                <template v-if="p.mediaState === 1">
                  <div class="mp-media-row">
                    <span class="mp-media-text">{{ p.mediaText || '压缩上传中' }} {{ p.mediaProgress }}%</span>
                    <span class="mp-media-sub">图片→Bunny · 视频→R2</span>
                  </div>
                  <div class="mp-media-bar"><i :style="{ width: p.mediaProgress + '%' }"></i></div>
                </template>
                <template v-else-if="p.mediaState === 2">
                  <span class="mp-media-text done">媒体已压缩上云</span>
                </template>
                <template v-else-if="p.mediaState === 3">
                  <div class="mp-media-row">
                    <span class="mp-media-text fail">媒体处理失败{{ p.mediaError ? '：' + p.mediaError : '' }}</span>
                    <button class="mp-media-retry" type="button" :disabled="retryingId === p.id" @click.stop="retryMedia(p)">
                      {{ retryingId === p.id ? '重试中…' : '重试' }}
                    </button>
                  </div>
                </template>
                <template v-else-if="p.mediaState === 4">
                  <span class="mp-media-text">媒体处理已取消</span>
                </template>
              </div>
              <div class="mp-meta">
                <span class="mp-stat">
                  <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
                    <path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" />
                    <circle cx="12" cy="12" r="2.4" fill="none" stroke="currentColor" stroke-width="1.7" />
                  </svg>
                  浏览 {{ p.viewCount }}
                </span>
                <span class="mp-stat">赞 {{ p.likeCount }}</span>
                <span class="mp-stat">评论 {{ p.commentCount }}</span>
              </div>
              <div class="mp-ops" @click.stop>
                <button v-if="p.status !== 0" class="mp-op-btn view" type="button" @click="goDetail(p)">查看</button>
                <button
                  v-if="p.status !== 0"
                  class="mp-op-btn hide"
                  type="button"
                  :disabled="togglingId === p.id"
                  @click="toggleVisibility(p)"
                >{{ togglingId === p.id ? '处理中…' : (p.visibility === 1 ? '设为公开' : '设为隐藏') }}</button>
                <button class="mp-op-btn del" type="button" :disabled="deletingId === p.id" @click="askDelete(p)">
                  {{ deletingId === p.id ? '删除中…' : '删除' }}
                </button>
              </div>
            </div>
            <div v-if="p.cover" class="mp-thumb"><img :src="p.cover" alt="" loading="lazy" decoding="async" /></div>
          </article>

          <div class="mp-more">
            <span v-if="loadingMore">加载中…</span>
            <span v-else-if="hasMore" @click="loadPage(page + 1, false)">上拉加载更多</span>
            <span v-else>已经到底了</span>
          </div>
        </template>
      </div>
    </div>

    <Transition name="mp-fade">
      <div v-if="confirmTarget" class="mp-dialog-mask" @click.self="cancelDelete">
        <div class="mp-dialog" role="dialog" aria-modal="true">
          <h3>删除帖子</h3>
          <p>删除后该帖子将从社区和个人主页移除，且无法恢复。</p>
          <div class="mp-dialog-actions">
            <button class="mp-dialog-btn neg" type="button" @click="cancelDelete">取消</button>
            <button class="mp-dialog-btn pos" type="button" @click="confirmDelete">确认删除</button>
          </div>
        </div>
      </div>
    </Transition>

    <Transition name="mp-toast">
      <div v-if="toastMsg" class="mp-toast">{{ toastMsg }}</div>
    </Transition>
  </div>
</template>

<style scoped>
.mp-page {
  width: 100%; max-width: 620px; flex: 1 1 auto; margin: 0 auto;
  height: 100%; min-height: 0; display: flex; flex-direction: column;
  background: #131520; color: #F5F5F7; position: relative;
  font-family: -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', sans-serif;
}
.mp-bar {
  height: 56px; flex: 0 0 auto; display: flex; align-items: center; padding: 0 12px 0 8px;
  background: #131520;
}
.mp-back {
  width: 40px; height: 40px; flex: 0 0 auto; padding: 0; border: 0; border-radius: 50%;
  background: transparent; display: flex; align-items: center; justify-content: center; cursor: pointer;
}
.mp-back:active { background: rgba(255,255,255,.07); }
.mp-bar-title { margin-left: 6px; flex: 1; font-size: 17px; font-weight: 700; }
.mp-new-btn {
  height: 32px; padding: 0 12px 0 10px; border: 0; border-radius: 16px;
  background: #fff; color: #151724; display: inline-flex; align-items: center; gap: 3px;
  font-size: 12.5px; font-weight: 700; cursor: pointer;
  transition: transform .16s ease, background .2s ease;
}
.mp-new-btn:active { transform: scale(.94); background: #E9ECF4; }
.mp-published-tip {
  flex: 0 0 auto; margin: 0 16px 8px; padding: 10px 12px; border-radius: 10px;
  background: rgba(75, 197, 134, .11); border: 1px solid rgba(75, 197, 134, .18);
  color: #7ED6A7; font-size: 12px; line-height: 1.55; display: flex; gap: 8px; align-items: flex-start;
}
.mp-tip-dot { width: 6px; height: 6px; border-radius: 50%; margin-top: 5px; flex: 0 0 auto; background: currentColor; }
.mp-scroll { position: relative; flex: 1; min-height: 0; overflow-y: auto; overflow-x: hidden; -webkit-overflow-scrolling: touch; }
.mp-skeleton { background: #131520; overflow: hidden; z-index: 5; }
.mp-sk-inner { width: 100%; max-width: 620px; margin: 0 auto; padding: 2px 16px 30px; box-sizing: border-box; }
.mp-sk-card { display: flex; gap: 12px; padding: 14px 0 12px; border-bottom: 1px solid rgba(255, 255, 255, .065); }
.mp-sk-main { flex: 1; min-width: 0; }
.mp-sk-row { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; }
.sk-pill { width: 52px; height: 21px; border-radius: 10px; background: #202530; }
.sk-time { width: 82px; height: 10px; border-radius: 5px; background: #202530; opacity: .7; }
.sk-title { display: block; width: 62%; height: 14px; border-radius: 7px; background: #202530; }
.sk-line { display: block; width: 92%; height: 10px; border-radius: 5px; background: #202530; margin-top: 9px; }
.sk-line.short { width: 64%; }
.mp-sk-meta { display: flex; gap: 14px; margin-top: 11px; }
.mp-sk-meta span { width: 42px; height: 10px; border-radius: 5px; background: #202530; opacity: .8; }
.mp-sk-ops { display: flex; gap: 7px; margin-top: 12px; }
.mp-sk-ops span { width: 56px; height: 29px; border-radius: 15px; background: #202530; }
.sk-thumb { flex: 0 0 auto; width: 84px; height: 84px; border-radius: 10px; background: #1B1F2E; margin-top: 2px; }
.mp-scroll::-webkit-scrollbar { display: none; }
.mp-inner { width: 100%; max-width: 620px; margin: 0 auto; padding: 2px 16px 30px; }
.mp-state {
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 16px;
  padding: 110px 20px 0; color: #B8B8C0; font-size: 14px;
}
.mp-state p { margin: 0; }
.two-dots { display: inline-flex; align-items: center; gap: 6px; }
.two-dots .dot { width: 8px; height: 8px; border-radius: 50%; animation: dotBounce 1s infinite ease-in-out; }
.two-dots .dot-red { animation-delay: .16s; }
@keyframes dotBounce { 0%,80%,100%{opacity:.35;transform:translateY(0)} 40%{opacity:1;transform:translateY(-5px)} }
.mp-retry {
  height: 38px; padding: 0 20px; border: 0; border-radius: 19px; background: rgba(255,255,255,.08);
  color: #fff; font-size: 13px; cursor: pointer;
}
.mp-empty { padding: 86px 18px 0; display: flex; flex-direction: column; align-items: center; text-align: center; }
.mp-empty-icon {
  width: 78px; height: 78px; border-radius: 50%; display: flex; align-items: center; justify-content: center;
  background: rgba(255,255,255,.045); border: 1px solid rgba(255,255,255,.07);
  color: rgba(255,255,255,.45); margin-bottom: 18px;
}
.mp-empty h2 { margin: 0 0 8px; font-size: 17px; font-weight: 700; color: #F5F5F7; }
.mp-empty p { margin: 0; max-width: 260px; color: rgba(255,255,255,.46); font-size: 13px; line-height: 1.65; }
.mp-empty-btn {
  margin-top: 22px; height: 42px; padding: 0 28px; border: 0; border-radius: 21px;
  background: #fff; color: #151724; font-size: 14px; font-weight: 700; cursor: pointer;
}
.mp-total { padding: 8px 2px 10px; font-size: 11.5px; color: rgba(255,255,255,.32); }
.mp-card {
  position: relative; display: flex; gap: 12px; padding: 14px 0 12px;
  border-bottom: 1px solid rgba(255,255,255,.065); cursor: pointer;
  animation: mpCardIn .36s cubic-bezier(.22,.61,.36,1) both;
}
.mp-card:active { opacity: .92; }
@keyframes mpCardIn { from { opacity: 0; transform: translate3d(0, 10px, 0); } to { opacity: 1; transform: none; } }
.mp-main { flex: 1; min-width: 0; }
.mp-head { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; }
.mp-status {
  display: inline-flex; align-items: center; gap: 5px; height: 21px; padding: 0 8px;
  border-radius: 10px; font-size: 10.5px; font-weight: 600; line-height: 1;
}
.mp-status i { width: 5px; height: 5px; border-radius: 50%; background: currentColor; }
.mp-status.public { background: rgba(75,197,134,.12); color: #7ED6A7; }
.mp-status.pending { background: rgba(255,193,7,.12); color: #E9C46A; }
.mp-status.rejected { background: rgba(255,44,85,.12); color: #FF8097; }
.mp-status.hidden { background: rgba(255,255,255,.07); color: rgba(255,255,255,.5); }
.mp-status.private { background: rgba(123,151,255,.13); color: #9BAEFF; }
.mp-time { color: rgba(255,255,255,.3); font-size: 11px; }
.mp-title {
  margin: 0 0 5px; font-size: 15px; font-weight: 700; line-height: 1.45; color: #F5F5F7;
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
}
.mp-excerpt {
  margin: 0; color: rgba(255,255,255,.62); font-size: 13px; line-height: 1.65;
  display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden;
  white-space: pre-wrap; word-break: break-word;
}
.mp-reason {
  margin-top: 8px; padding: 8px 10px; border-radius: 8px;
  background: rgba(255,44,85,.08); color: #FF8097; font-size: 12px; line-height: 1.5;
}
.mp-hint { margin-top: 8px; color: #D9B96E; font-size: 11.5px; line-height: 1.5; }
.mp-media {
  margin-top: 9px; padding: 8px 10px; border-radius: 9px;
  background: rgba(255,255,255,.035); border: 1px solid rgba(255,255,255,.055);
  font-size: 11.5px; line-height: 1.5;
}
.mp-media-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.mp-media-text { color: #E9C46A; font-weight: 600; word-break: break-word; }
.mp-media-text.done { color: #7ED6A7; }
.mp-media-text.fail { color: #FF8097; }
.mp-media-sub { flex: 0 0 auto; color: rgba(255,255,255,.32); font-size: 10.5px; }
.mp-media-bar {
  margin-top: 7px; height: 4px; border-radius: 2px; overflow: hidden;
  background: rgba(255,255,255,.08);
}
.mp-media-bar i {
  display: block; height: 100%; border-radius: 2px;
  background: linear-gradient(90deg, #7B97FF, #A8B8FF);
  transition: width .45s cubic-bezier(.22,.61,.36,1);
}
.mp-media-retry {
  flex: 0 0 auto; height: 25px; padding: 0 11px; border: 0; border-radius: 13px;
  background: rgba(255,255,255,.1); color: #fff; font-size: 11.5px; font-weight: 600; cursor: pointer;
}
.mp-media-retry:disabled { opacity: .5; }
.mp-meta { display: flex; align-items: center; gap: 14px; margin-top: 11px; color: rgba(255,255,255,.38); font-size: 11.5px; }
.mp-stat { display: inline-flex; align-items: center; gap: 4px; }
.mp-stat svg { display: block; }
.mp-thumb {
  width: 84px; height: 84px; flex: 0 0 auto; border-radius: 10px; overflow: hidden;
  background-color: #1B1F2E; margin-top: 2px;
}
.mp-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
.mp-ops { display: flex; gap: 7px; margin-top: 12px; }
.mp-op-btn {
  height: 29px; padding: 0 13px; border-radius: 15px; border: 0;
  font-size: 12px; font-weight: 600; cursor: pointer;
  transition: transform .15s ease, background .2s ease;
}
.mp-op-btn:active:not(:disabled) { transform: scale(.95); }
.mp-op-btn.view { background: rgba(255,255,255,.075); color: rgba(255,255,255,.82); }
.mp-op-btn.hide { background: rgba(123,151,255,.12); color: #A8B8FF; }
.mp-op-btn.del { background: rgba(255,44,85,.1); color: #FF6B83; }
.mp-op-btn:disabled { opacity: .5; }
.mp-more { padding: 20px 0 6px; text-align: center; color: rgba(255,255,255,.3); font-size: 12px; }
.mp-more span[role="button"], .mp-more span { display: inline-block; padding: 6px 10px; }
.mp-dialog-mask {
  position: fixed; inset: 0; z-index: 80; background: rgba(0,0,0,.6);
  display: flex; align-items: center; justify-content: center; padding: 24px;
  -webkit-backdrop-filter: blur(3px); backdrop-filter: blur(3px);
}
.mp-dialog {
  width: min(300px, 100%); padding: 22px 20px 16px; border-radius: 18px;
  background: #202433; border: 1px solid rgba(255,255,255,.08);
  box-shadow: 0 18px 50px rgba(0,0,0,.42);
}
.mp-dialog h3 { margin: 0 0 8px; font-size: 16px; font-weight: 700; text-align: center; }
.mp-dialog p { margin: 0; color: rgba(255,255,255,.56); font-size: 13px; line-height: 1.6; text-align: center; }
.mp-dialog-actions { display: flex; gap: 9px; margin-top: 20px; }
.mp-dialog-btn {
  flex: 1; height: 40px; border: 0; border-radius: 20px; font-size: 13.5px; font-weight: 600; cursor: pointer;
}
.mp-dialog-btn.neg { background: rgba(255,255,255,.075); color: rgba(255,255,255,.8); }
.mp-dialog-btn.pos { background: #FF2C55; color: #fff; }
.mp-dialog-btn:active { transform: scale(.97); }
.mp-fade-enter-active, .mp-fade-leave-active { transition: opacity .18s ease; }
.mp-fade-enter-from, .mp-fade-leave-to { opacity: 0; }
.mp-toast {
  position: fixed; left: 50%; bottom: 64px; transform: translateX(-50%);
  max-width: min(310px, 82vw); padding: 10px 16px; border-radius: 20px;
  background: rgba(34,38,54,.96); color: #fff; font-size: 13px; line-height: 1.4; text-align: center;
  z-index: 90; pointer-events: none; box-shadow: 0 8px 26px rgba(0,0,0,.32);
}
.mp-toast-enter-active, .mp-toast-leave-active { transition: opacity .2s ease, transform .2s ease; }
.mp-toast-enter-from, .mp-toast-leave-to { opacity: 0; transform: translate(-50%, 8px); }
</style>