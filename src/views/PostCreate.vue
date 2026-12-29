<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { postApi } from '@/api'
import { useAuthStore } from '@/stores/auth'
import { assetUrl } from '@/utils/request'

const router = useRouter()
const auth = useAuthStore()

const loading = ref(true)
const loadError = ref('')
const policy = ref({
  publish_role: 'all',
  is_vip: false,
  can_publish: true,
  reason: '',
  need_audit: false,
  max_images: 10,
  max_videos: 3,
  max_video_mb: 50
})

const title = ref('')
const content = ref('')
const images = ref([])
const videos = ref([])
// 2026-12-27：用户显式指定的列表封面（{ kind: 'image'|'video', key: 媒体项 key }）；
// 未指定或所选媒体被删时，按默认规则动态取第一张图（无图取第一个视频）。
const coverChoice = ref(null)
const imageInput = ref(null)
const videoInput = ref(null)
const submitting = ref(false)
const toastMsg = ref('')
let toastTimer = null
function makeClientKey() {
  try {
    if (window.crypto?.randomUUID) return window.crypto.randomUUID()
  } catch (_) {}
  return 'p_' + Date.now() + '_' + Math.random().toString(36).slice(2, 12)
}
let clientKey = makeClientKey()

function toast(msg) {
  if (!msg) return
  toastMsg.value = msg
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toastMsg.value = '' }, 2400)
}

async function loadPolicy() {
  loading.value = true
  loadError.value = ''
  try {
    const res = await postApi.config()
    policy.value = {
      publish_role: res?.publish_role === 'vip' ? 'vip' : 'all',
      is_vip: !!res?.is_vip,
      can_publish: !!res?.can_publish,
      reason: String(res?.reason || ''),
      need_audit: !!res?.need_audit,
      max_images: Math.max(1, Number(res?.max_images) || 10),
      max_videos: Math.max(1, Number(res?.max_videos) || 3),
      max_video_mb: Math.max(1, Number(res?.max_video_mb) || 50)
    }
  } catch (e) {
    loadError.value = e?.message || '加载失败，请稍后重试'
  } finally {
    loading.value = false
  }
}

function pickImages() {
  if (submitting.value) return
  const remain = policy.value.max_images - images.value.length
  if (remain <= 0) {
    toast(`最多上传 ${policy.value.max_images} 张图片`)
    return
  }
  imageInput.value?.click()
}

function pickVideos() {
  if (submitting.value) return
  const remain = policy.value.max_videos - videos.value.length
  if (remain <= 0) {
    toast(`最多上传 ${policy.value.max_videos} 个视频`)
    return
  }
  videoInput.value?.click()
}

function onImageChange(e) {
  const files = Array.from(e.target.files || [])
  e.target.value = ''
  if (!files.length) return
  const remain = policy.value.max_images - images.value.length
  if (remain <= 0) {
    toast(`最多上传 ${policy.value.max_images} 张图片`)
    return
  }
  if (files.length > remain) toast(`最多还能上传 ${remain} 张，已为你截取前 ${remain} 张`)
  files.slice(0, remain).forEach(uploadImage)
}

async function uploadImage(file) {
  if (!file.type?.startsWith('image/')) {
    toast('仅支持图片文件')
    return
  }
  if (file.size > 5 * 1024 * 1024) {
    toast(`图片不能超过 5MB：${file.name}`)
    return
  }
  const localUrl = URL.createObjectURL(file)
  images.value.push({ key: localUrl, preview: localUrl, url: '', uploading: true })
  // 取数组里的响应式代理再改状态，直接改 push 前的原始对象不会触发视图更新
  const item = images.value[images.value.length - 1]
  try {
    const fd = new FormData()
    fd.append('file', file)
    const res = await postApi.uploadImage(fd)
    const rawUrl = String(res?.url || '')
    if (!rawUrl) throw new Error('上传返回地址为空')
    item.url = rawUrl
    item.preview = assetUrl(rawUrl)
    item.uploading = false
  } catch (err) {
    item.uploading = false
    item.error = err?.message || '上传失败'
    toast(err?.message || '图片上传失败，请重试')
    images.value = images.value.filter((x) => x !== item)
  } finally {
    try { URL.revokeObjectURL(localUrl) } catch (_) {}
  }
}

function removeImage(i) {
  const arr = images.value
  if (i >= 0 && i < arr.length) {
    const removed = arr[i]
    arr.splice(i, 1)
    if (coverChoice.value?.kind === 'image' && coverChoice.value?.key === removed?.key) {
      coverChoice.value = null
    }
  }
}

function findCoverItem(kind, key) {
  const list = kind === 'image' ? images.value : videos.value
  return list.find((x) => x.key === key) || null
}

/** 当前生效封面：用户选过且仍存在 → 用它；否则默认第一张图（无图取第一个视频） */
function effectiveCover() {
  const picked = coverChoice.value
  if (picked && findCoverItem(picked.kind, picked.key)) return picked
  if (images.value.length) return { kind: 'image', key: images.value[0].key }
  if (videos.value.length) return { kind: 'video', key: videos.value[0].key }
  return { kind: '', key: '' }
}

function isCover(kind, item) {
  const target = effectiveCover()
  return target.kind === kind && target.key === item?.key
}

function selectCover(kind, item) {
  if (!item?.key) return
  coverChoice.value = { kind, key: item.key }
}

function onVideoChange(e) {
  const files = Array.from(e.target.files || [])
  e.target.value = ''
  if (!files.length) return
  const remain = policy.value.max_videos - videos.value.length
  if (remain <= 0) {
    toast(`最多上传 ${policy.value.max_videos} 个视频`)
    return
  }
  if (files.length > remain) toast(`最多还能上传 ${remain} 个，已为你截取前 ${remain} 个`)
  files.slice(0, remain).forEach(uploadVideo)
}

async function uploadVideo(file) {
  if (!file.type?.startsWith('video/')) {
    toast('仅支持视频文件')
    return
  }
  const maxBytes = policy.value.max_video_mb * 1024 * 1024
  if (file.size > maxBytes) {
    toast(`单个视频不能超过 ${policy.value.max_video_mb}MB`)
    return
  }
  const localUrl = URL.createObjectURL(file)
  videos.value.push({ key: localUrl + '_' + Date.now(), name: file.name, preview: localUrl, url: '', cover: '', duration: 0, width: 0, height: 0, uploading: true })
  // 同上：使用响应式代理更新上传状态
  const item = videos.value[videos.value.length - 1]
  try {
    const fd = new FormData()
    fd.append('file', file)
    const res = await postApi.uploadVideo(fd)
    const rawUrl = String(res?.video_url || res?.url || '')
    if (!rawUrl) throw new Error('上传返回地址为空')
    item.url = rawUrl
    item.cover = String(res?.cover_url || res?.cover || '')
    item.duration = Number(res?.duration) || 0
    item.width = Number(res?.width) || 0
    item.height = Number(res?.height) || 0
    item.uploading = false
  } catch (err) {
    item.uploading = false
    toast(err?.message || '视频上传失败，请重试')
    videos.value = videos.value.filter((x) => x !== item)
  } finally {
    try { URL.revokeObjectURL(localUrl) } catch (_) {}
  }
}

function removeVideo(i) {
  const arr = videos.value
  if (i >= 0 && i < arr.length) {
    const removed = arr[i]
    arr.splice(i, 1)
    if (coverChoice.value?.kind === 'video' && coverChoice.value?.key === removed?.key) {
      coverChoice.value = null
    }
  }
}

const uploading = computed(() => images.value.some((x) => x.uploading) || videos.value.some((x) => x.uploading))
const canSubmit = computed(() => {
  if (submitting.value || uploading.value) return false
  const hasText = title.value.trim().length > 0 || content.value.trim().length > 0
  return hasText || images.value.length > 0 || videos.value.length > 0
})

async function submit() {
  if (!policy.value.can_publish) return
  if (uploading.value) {
    toast('媒体还在上传，请稍候')
    return
  }
  if (submitting.value) return
  if (!title.value.trim() && !content.value.trim() && !images.value.length && !videos.value.length) {
    toast('写点内容，或者添加图片 / 视频')
    return
  }
  submitting.value = true
  try {
    const payload = {
      title: title.value.trim(),
      content: content.value.trim(),
      images: images.value.filter((x) => x.url).map((x) => x.url).join(','),
      visibility: 0,
      client_key: clientKey
    }
    const validVideos = videos.value.filter((x) => x.url)
    if (validVideos.length) {
      payload.videos = JSON.stringify(validVideos.map((v) => ({
        url: v.url,
        cover: v.cover || '',
        duration: v.duration || 0,
        width: v.width || 0,
        height: v.height || 0
      })))
    }
    // 2026-12-27：指定封面（image:N / video:N，0 起）；未选默认第一张图、无图取第一个视频
    const coverTarget = effectiveCover()
    if (coverTarget.kind === 'image') {
      const idx = images.value.findIndex((x) => x.key === coverTarget.key)
      if (idx >= 0) payload.cover_ref = 'image:' + idx
    } else if (coverTarget.kind === 'video') {
      const idx = validVideos.findIndex((x) => x.key === coverTarget.key)
      if (idx >= 0) payload.cover_ref = 'video:' + idx
    }
    const res = await postApi.create(payload)
    const postId = Number(res?.post?.id || res?.id || 0)
    const needAudit = !!policy.value.need_audit
    if (needAudit) toast('已提交，等待管理员审核')
    else if (postId) toast('发布成功')
    router.replace({ path: '/community/mine', query: { published: '1', needAudit: needAudit ? '1' : '0' } })
  } catch (e) {
    const code = Number(e?.code || e?.httpStatus || 0)
    if (code === 403) {
      toast(e?.message || '当前账号没有发帖权限')
      loadPolicy()
    } else {
      // 4xx 类业务失败（参数校验等）换新幂等键，让修改内容后可以重新提交；
      // 网络超时保留旧键，重试时服务端可以安全重放首次结果。
      if (code > 0 && code < 500) clientKey = makeClientKey()
      toast(e?.message || '发布失败，请稍后重试')
    }
  } finally {
    submitting.value = false
  }
}

function goBack() {
  if (window.history.length > 1) router.back()
  else router.replace('/community')
}

onMounted(loadPolicy)
</script>

<template>
  <div class="pc-page">
    <header class="pc-bar">
      <button class="pc-back" type="button" aria-label="返回" @click="goBack">
        <svg viewBox="0 0 512 512" width="24" height="24" aria-hidden="true">
          <path d="M328 112L184 256l144 144" fill="none" stroke="#fff" stroke-width="40" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>
      <div class="pc-bar-title">发布帖子</div>
      <button class="pc-bar-action" type="button" @click="router.push('/community/mine')">我的帖子</button>
    </header>

    <div v-if="loading" class="pc-state">
      <span class="two-dots" aria-label="加载中"><i class="dot dot-blue"></i><i class="dot dot-red"></i></span>
    </div>

    <div v-else-if="loadError" class="pc-state">
      <p>{{ loadError }}</p>
      <button class="pc-primary" type="button" @click="loadPolicy">重新加载</button>
    </div>

    <div v-else-if="!policy.can_publish" class="pc-lock">
      <div class="pc-lock-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="34" height="34">
          <rect x="4.5" y="10" width="15" height="10.5" rx="2.4" fill="none" stroke="currentColor" stroke-width="1.7" />
          <path d="M8 10V7.5a4 4 0 0 1 8 0V10" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" />
          <circle cx="12" cy="15.2" r="1.3" fill="currentColor" />
        </svg>
      </div>
      <h2>{{ auth.vipEnabled ? '仅 VIP 会员可发帖' : '发帖功能暂未开放' }}</h2>
      <p>{{ auth.vipEnabled ? (policy.reason || '当前社区开启了 VIP 发帖权限，开通会员后即可发布帖子。') : '会员功能暂未开放，暂时无法发布帖子。' }}</p>
      <div class="pc-lock-actions">
        <button v-if="auth.vipEnabled" class="pc-primary" type="button" @click="router.push('/vip')">去开通会员</button>
        <button class="pc-ghost" type="button" @click="router.replace('/community')">先逛逛社区</button>
      </div>
    </div>

    <template v-else>
      <div class="pc-scroll">
        <div class="pc-inner">
          <div class="pc-policy-hint" :class="{ audit: policy.need_audit }">
            <span class="pc-policy-dot"></span>
            <span v-if="policy.need_audit">发布后需要管理员审核，审核通过后其他人才能看到；你可以在「我的帖子」查看进度。</span>
            <span v-else>发布后立即公开展示；如内容违规，管理员可随时隐藏或删除。</span>
          </div>
          <p class="pc-media-tip">图片会压缩后上传 Bunny，视频会压缩转码后上传 R2；发布后可在「帖子管理」查看压缩上传进度，处理失败可一键重试。</p>
          <p v-if="images.length || videos.length" class="pc-cover-tip">点「设为封面」可指定社区列表主封面；不选默认第一张图片（无图片用第一个视频）。</p>

          <section class="pc-card">
            <input
              v-model="title"
              class="pc-title-input"
              type="text"
              maxlength="100"
              placeholder="标题（选填）"
              autocomplete="off"
            />
            <textarea
              v-model="content"
              class="pc-content-input"
              maxlength="2000"
              rows="6"
              placeholder="分享你的想法、经验或此刻的心情…"
            ></textarea>
            <div class="pc-count">{{ content.length }} / 2000</div>
          </section>

          <section class="pc-section">
            <div class="pc-section-head">
              <h3>图片</h3>
              <span>{{ images.length }} / {{ policy.max_images }}</span>
            </div>
            <div class="pc-media-grid">
              <div v-for="(img, i) in images" :key="img.key" class="pc-media-cell img-cell">
                <img :src="img.preview" alt="" />
                <div v-if="img.uploading" class="pc-uploading"><span class="pc-spinner"></span></div>
                <button
                  class="pc-img-cover-btn"
                  :class="{ active: isCover('image', img) }"
                  type="button"
                  :aria-pressed="isCover('image', img)"
                  @click.stop="selectCover('image', img)"
                >{{ isCover('image', img) ? '封面' : '设为封面' }}</button>
                <button class="pc-remove" type="button" aria-label="移除图片" @click="removeImage(i)">×</button>
              </div>
              <button
                v-if="images.length < policy.max_images"
                class="pc-media-cell add-cell"
                type="button"
                @click="pickImages"
              >
                <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
                  <path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
                </svg>
                <span>添加图片</span>
              </button>
            </div>
            <input ref="imageInput" class="pc-file" type="file" accept="image/*" multiple @change="onImageChange" />
          </section>

          <section v-if="policy.max_videos > 0" class="pc-section">
            <div class="pc-section-head">
              <h3>视频</h3>
              <span>{{ videos.length }} / {{ policy.max_videos }} · 单个 ≤ {{ policy.max_video_mb }}MB</span>
            </div>
            <div class="pc-video-list">
              <div v-for="(v, i) in videos" :key="v.key" class="pc-video-item">
                <div class="pc-video-thumb">
                  <video v-if="v.preview" :src="v.preview" muted playsinline preload="metadata"></video>
                  <div v-if="v.uploading" class="pc-uploading"><span class="pc-spinner"></span></div>
                  <span v-if="isCover('video', v)" class="pc-video-cover-badge">封面</span>
                </div>
                <div class="pc-video-meta">
                  <strong>{{ v.name || '视频' }}</strong>
                  <span>{{ v.uploading ? '上传中…' : '已上传' }}</span>
                  <button
                    class="pc-video-cover-btn"
                    :class="{ active: isCover('video', v) }"
                    type="button"
                    :aria-pressed="isCover('video', v)"
                    @click.stop="selectCover('video', v)"
                  >{{ isCover('video', v) ? '已设为封面' : '设为封面' }}</button>
                </div>
                <button class="pc-remove video-remove" type="button" aria-label="移除视频" @click="removeVideo(i)">×</button>
              </div>
              <button
                v-if="videos.length < policy.max_videos"
                class="pc-add-video"
                type="button"
                @click="pickVideos"
              >
                <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                  <path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
                </svg>
                <span>添加视频</span>
              </button>
            </div>
            <input ref="videoInput" class="pc-file" type="file" accept="video/*" multiple @change="onVideoChange" />
          </section>

          <div class="pc-bottom-space"></div>
        </div>
      </div>

      <footer class="pc-foot">
        <div class="pc-foot-inner">
          <button class="pc-publish" type="button" :disabled="!canSubmit" @click="submit">
            {{ submitting ? '发布中…' : (policy.need_audit ? '提交审核' : '发布') }}
          </button>
        </div>
      </footer>
    </template>

    <Transition name="pc-toast">
      <div v-if="toastMsg" class="pc-toast">{{ toastMsg }}</div>
    </Transition>
  </div>
</template>

<style scoped>
.pc-page {
  height: 100%;
  min-height: 0;
  display: flex;
  flex-direction: column;
  background: #131520;
  color: #F5F5F7;
  font-family: -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', sans-serif;
  position: relative;
}
.pc-bar {
  height: 56px;
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  padding: 0 12px 0 8px;
  background: #131520;
  position: relative;
  z-index: 3;
}
.pc-back {
  width: 40px; height: 40px; flex: 0 0 auto; padding: 0; border: 0; border-radius: 50%;
  background: transparent; display: flex; align-items: center; justify-content: center; cursor: pointer;
}
.pc-back:active { background: rgba(255,255,255,.07); }
.pc-bar-title { margin-left: 6px; flex: 1; font-size: 17px; font-weight: 700; }
.pc-bar-action {
  height: 30px; padding: 0 11px; border: 0; border-radius: 15px;
  background: rgba(255,255,255,.065); color: rgba(255,255,255,.82);
  font-size: 12px; font-weight: 600; cursor: pointer;
  transition: transform .16s ease, background .2s ease;
}
.pc-bar-action:active { transform: scale(.95); background: rgba(255,255,255,.11); }
.pc-state {
  flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 18px;
  padding: 0 32px; text-align: center; color: #B8B8C0; font-size: 14px;
}
.pc-state p { margin: 0; }
.two-dots { display: inline-flex; align-items: center; gap: 6px; }
.two-dots .dot { width: 8px; height: 8px; border-radius: 50%; animation: dotBounce 1s infinite ease-in-out; }
.two-dots .dot-red { animation-delay: .16s; }
@keyframes dotBounce { 0%,80%,100%{opacity:.35;transform:translateY(0)} 40%{opacity:1;transform:translateY(-5px)} }
.pc-primary {
  height: 44px; padding: 0 26px; border: 0; border-radius: 22px;
  background: #fff; color: #151724; font-size: 14px; font-weight: 700; cursor: pointer;
  transition: transform .16s ease, background .2s ease;
}
.pc-primary:active { transform: scale(.96); background: #ECEFF6; }
.pc-ghost {
  height: 44px; padding: 0 24px; border: 0; border-radius: 22px;
  background: rgba(255,255,255,.07); color: rgba(255,255,255,.82); font-size: 14px; font-weight: 600; cursor: pointer;
}
.pc-ghost:active { transform: scale(.96); }
.pc-lock {
  flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center;
  padding: 24px 34px 80px; text-align: center;
}
.pc-lock-icon {
  width: 76px; height: 76px; border-radius: 50%;
  background: radial-gradient(circle at 36% 30%, rgba(255,255,255,.16), rgba(255,255,255,.045));
  border: 1px solid rgba(255,255,255,.09);
  color: #F4D58D; display: flex; align-items: center; justify-content: center;
  margin-bottom: 20px;
}
.pc-lock h2 { margin: 0 0 10px; font-size: 19px; font-weight: 800; }
.pc-lock p { margin: 0; max-width: 300px; color: rgba(255,255,255,.56); font-size: 13.5px; line-height: 1.65; }
.pc-lock-actions { display: flex; flex-direction: column; gap: 10px; width: min(260px, 100%); margin-top: 26px; }
.pc-scroll { flex: 1; min-height: 0; overflow-y: auto; overflow-x: hidden; -webkit-overflow-scrolling: touch; }
.pc-scroll::-webkit-scrollbar { display: none; }
.pc-inner { width: 100%; max-width: 620px; margin: 0 auto; padding: 4px 16px 0; }
.pc-policy-hint {
  display: flex; align-items: flex-start; gap: 8px;
  padding: 10px 12px; border-radius: 10px;
  background: rgba(255,255,255,.045); color: rgba(255,255,255,.6);
  font-size: 12px; line-height: 1.55;
}
.pc-policy-hint.audit { background: rgba(255,193,7,.09); color: #E9C46A; }
.pc-policy-dot { width: 6px; height: 6px; border-radius: 50%; margin-top: 5px; flex: 0 0 auto; background: currentColor; }
.pc-media-tip {
  margin: 8px 2px 0; color: rgba(255,255,255,.34); font-size: 11.5px; line-height: 1.55;
}
.pc-cover-tip {
  margin: 6px 2px 0; color: rgba(244, 213, 141, .8); font-size: 11.5px; line-height: 1.55;
}
.pc-img-cover-btn {
  position: absolute; left: 5px; bottom: 5px; z-index: 2;
  height: 24px; padding: 0 8px; border: 0; border-radius: 12px;
  background: rgba(0, 0, 0, .64); color: rgba(255, 255, 255, .9);
  font-size: 10.5px; font-weight: 600; cursor: pointer;
  backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px);
}
.pc-img-cover-btn.active { background: #F4D58D; color: #1A1A22; }
.pc-video-cover-badge {
  position: absolute; left: 5px; top: 5px; z-index: 2;
  padding: 1px 6px; border-radius: 8px;
  background: #F4D58D; color: #1A1A22; font-size: 10px; font-weight: 700;
}
.pc-video-cover-btn {
  align-self: flex-start; margin-top: 1px;
  height: 24px; padding: 0 9px; border: 1px solid rgba(255, 255, 255, .16);
  border-radius: 12px; background: transparent; color: rgba(255, 255, 255, .7);
  font-size: 11px; font-weight: 600; cursor: pointer;
}
.pc-video-cover-btn.active { border-color: #F4D58D; background: rgba(244, 213, 141, .14); color: #F4D58D; }
.pc-card {
  margin-top: 12px; padding: 4px 14px 10px;
  border-radius: 14px; background: #181B28; border: 1px solid rgba(255,255,255,.055);
}
.pc-title-input {
  width: 100%; height: 48px; padding: 0; border: 0; outline: 0; background: transparent;
  color: #F5F5F7; font-size: 16px; font-weight: 700; border-bottom: 1px solid rgba(255,255,255,.065);
}
.pc-title-input::placeholder { color: rgba(255,255,255,.28); font-weight: 600; }
.pc-content-input {
  width: 100%; min-height: 128px; padding: 12px 0 4px; border: 0; outline: 0; resize: vertical;
  background: transparent; color: #EDEEF4; font-size: 14.5px; line-height: 1.75;
  font-family: inherit;
}
.pc-content-input::placeholder { color: rgba(255,255,255,.28); }
.pc-count { text-align: right; color: rgba(255,255,255,.28); font-size: 11px; }
.pc-section { margin-top: 20px; }
.pc-section-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 9px; }
.pc-section-head h3 { margin: 0; font-size: 13.5px; font-weight: 700; color: rgba(255,255,255,.9); }
.pc-section-head span { color: rgba(255,255,255,.34); font-size: 11.5px; }
.pc-media-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 7px; }
.pc-media-cell {
  position: relative; aspect-ratio: 1; border-radius: 10px; overflow: hidden;
  background: #1B1F2E; border: 1px solid rgba(255,255,255,.05);
}
.img-cell img { width: 100%; height: 100%; object-fit: cover; display: block; }
.add-cell {
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 5px;
  border: 1px dashed rgba(255,255,255,.16); color: rgba(255,255,255,.42);
  background: rgba(255,255,255,.022); font-size: 11px; cursor: pointer;
  transition: background .2s ease, border-color .2s ease, transform .16s ease;
}
.add-cell:active { transform: scale(.96); background: rgba(255,255,255,.055); border-color: rgba(255,255,255,.25); }
.pc-remove {
  position: absolute; right: 5px; top: 5px; width: 23px; height: 23px; padding: 0;
  border: 0; border-radius: 50%; background: rgba(0,0,0,.62); color: #fff;
  font-size: 17px; line-height: 20px; text-align: center; cursor: pointer; z-index: 2;
}
.pc-uploading {
  position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
  background: rgba(8,10,16,.58);
}
.pc-spinner {
  width: 22px; height: 22px; border-radius: 50%;
  border: 2px solid rgba(255,255,255,.22); border-top-color: #fff;
  animation: pcSpin .75s linear infinite;
}
@keyframes pcSpin { to { transform: rotate(360deg); } }
.pc-file { display: none; }
.pc-video-list { display: flex; flex-direction: column; gap: 8px; }
.pc-video-item {
  position: relative; display: flex; align-items: center; gap: 10px;
  padding: 8px; border-radius: 12px; background: #181B28; border: 1px solid rgba(255,255,255,.055);
}
.pc-video-thumb {
  position: relative; width: 76px; height: 52px; flex: 0 0 auto; border-radius: 8px; overflow: hidden;
  background: #0E1018;
}
.pc-video-thumb video { width: 100%; height: 100%; object-fit: cover; display: block; }
.pc-video-meta { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.pc-video-meta strong { font-size: 13px; font-weight: 600; color: rgba(255,255,255,.86); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pc-video-meta span { font-size: 11.5px; color: rgba(255,255,255,.38); }
.video-remove { position: static; flex: 0 0 auto; align-self: center; }
.pc-add-video {
  height: 48px; border-radius: 12px; border: 1px dashed rgba(255,255,255,.16);
  background: rgba(255,255,255,.022); color: rgba(255,255,255,.55);
  display: flex; align-items: center; justify-content: center; gap: 7px;
  font-size: 13px; font-weight: 600; cursor: pointer;
  transition: background .2s ease, transform .16s ease;
}
.pc-add-video:active { transform: scale(.98); background: rgba(255,255,255,.055); }
.pc-bottom-space { height: 26px; }
.pc-foot {
  flex: 0 0 auto; padding: 10px 16px calc(10px + env(safe-area-inset-bottom, 0px));
  background: linear-gradient(180deg, rgba(19,21,32,0), #131520 34%);
}
.pc-foot-inner { max-width: 588px; margin: 0 auto; }
.pc-publish {
  width: 100%; height: 46px; border: 0; border-radius: 23px;
  background: #fff; color: #151724; font-size: 15px; font-weight: 800;
  cursor: pointer; transition: transform .16s ease, opacity .2s ease, background .2s ease;
  box-shadow: 0 6px 18px rgba(0,0,0,.24);
}
.pc-publish:active:not(:disabled) { transform: scale(.975); background: #E9ECF4; }
.pc-publish:disabled { opacity: .38; cursor: not-allowed; box-shadow: none; }
.pc-toast {
  position: fixed; left: 50%; bottom: 92px; transform: translateX(-50%);
  max-width: min(320px, 84vw); padding: 10px 16px; border-radius: 20px;
  background: rgba(34, 38, 54, .96); color: #fff; font-size: 13px; line-height: 1.4;
  text-align: center; z-index: 40; pointer-events: none;
  box-shadow: 0 8px 26px rgba(0,0,0,.32);
}
.pc-toast-enter-active, .pc-toast-leave-active { transition: opacity .2s ease, transform .2s ease; }
.pc-toast-enter-from, .pc-toast-leave-to { opacity: 0; transform: translate(-50%, 8px); }
</style>