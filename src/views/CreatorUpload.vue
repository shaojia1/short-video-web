<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { creatorApi } from '@/api'
import { useAuthStore } from '@/stores/auth'
import { clearCreatorCache } from '@/utils/creatorCache'
import SubHeader from '@/components/SubHeader.vue'
import CoinPricePicker from '@/components/CoinPricePicker.vue'

const router = useRouter()
const auth = useAuthStore()

const MAX_COINS = 100000
const EXT_RE = /\.(mp4|mov|m4v|webm)$/i

// 后台可控（默认 500MB，范围 1-1024MB；以 creatorApi.settings 返回为准）
const settings = reactive({
  upload_max_mb: 500,
  upload_max_bytes: 500 * 1024 * 1024,
  coin_per_yuan: 100
})
const maxMb = computed(() => Math.max(1, Math.min(1024, Number(settings.upload_max_mb) || 500)))
const maxBytes = computed(() => maxMb.value * 1024 * 1024)
const maxSizeText = computed(() => maxMb.value >= 1024 ? '1GB（1024MB）' : `${maxMb.value}MB`)
const coinPerYuan = computed(() => Math.max(1, Number(settings.coin_per_yuan) || 100))

const loading = ref(true)
const isCreator = ref(false)
const applyStatus = ref(-1)

const videoInput = ref(null)
const coverInput = ref(null)
const videoFile = ref(null)
const coverFile = ref(null)
const videoPreview = ref('')
const coverPreview = ref('')
const videoDuration = ref(0)

const form = reactive({
  board: 1,
  title: '',
  description: '',
  coin_price: '0',
  charge_mode: '0'
})


const boardOptions = [
  { value: 1, name: '首页', desc: '建议竖屏视频' },
  { value: 2, name: '资源板块', desc: '推荐横屏视频' }
]

const busy = ref(false)
const uploading = ref(false)
const progress = ref(0)
const submitting = ref(false)
const errorMsg = ref('')
const success = ref(false)

const canSubmit = computed(() => !!videoFile.value && !busy.value)

function toastlessError(msg) {
  errorMsg.value = msg || '操作失败，请重试'
}

function fmtSize(bytes) {
  const n = Number(bytes) || 0
  if (n >= 1024 * 1024) return (n / 1024 / 1024).toFixed(1) + ' MB'
  if (n >= 1024) return (n / 1024).toFixed(1) + ' KB'
  return n + ' B'
}

function revoke(url) {
  if (url) {
    try { URL.revokeObjectURL(url) } catch (_) {}
  }
}

function onPickVideo() {
  if (busy.value) return
  errorMsg.value = ''
  videoInput.value?.click()
}

function onVideoChange(e) {
  const file = e.target?.files?.[0]
  if (!file) return
  errorMsg.value = ''
  if (!EXT_RE.test(file.name || '')) {
    errorMsg.value = '仅支持 mp4 / mov / m4v / webm 格式的视频'
    e.target.value = ''
    return
  }
  if (file.size > maxBytes.value) {
    errorMsg.value = `视频大小不能超过 ${maxSizeText.value}（当前 ${fmtSize(file.size)}）`
    e.target.value = ''
    return
  }
  if (file.size <= 0) {
    errorMsg.value = '视频文件为空，请重新选择'
    e.target.value = ''
    return
  }
  revoke(videoPreview.value)
  videoFile.value = file
  videoDuration.value = 0
  videoPreview.value = URL.createObjectURL(file)
  if (!form.title.trim()) {
    form.title = (file.name || '').replace(/\.[^.]+$/, '').slice(0, 60)
  }
  e.target.value = ''
}

function onPickCover() {
  if (busy.value) return
  errorMsg.value = ''
  coverInput.value?.click()
}

function onCoverChange(e) {
  const file = e.target?.files?.[0]
  if (!file) return
  errorMsg.value = ''
  if (!/\.(jpg|jpeg|png|webp)$/i.test(file.name || '')) {
    errorMsg.value = '封面仅支持 jpg / png / webp 格式'
    e.target.value = ''
    return
  }
  if (file.size > 5 * 1024 * 1024) {
    errorMsg.value = '封面大小不能超过 5MB'
    e.target.value = ''
    return
  }
  revoke(coverPreview.value)
  coverFile.value = file
  coverPreview.value = URL.createObjectURL(file)
  e.target.value = ''
}

function removeCover() {
  if (busy.value) return
  revoke(coverPreview.value)
  coverFile.value = null
  coverPreview.value = ''
}


function validate() {
  if (!isCreator.value) return '仅创作者可以上传作品，请先申请入驻'
  if (!videoFile.value) return '请选择要上传的视频文件'
  if (videoFile.value.size > maxBytes.value) return `视频大小不能超过 ${maxSizeText.value}`
  const title = String(form.title || '').trim()
  if (!title) return '请填写作品标题'
  if (title.length > 60) return '标题最多 60 个字'
  if (String(form.description || '').trim().length > 500) return '简介最多 500 个字'
  const raw = String(form.coin_price ?? '').trim()
  if (!/^\d+$/.test(raw)) return '金币价格必须为不小于 0 的整数'
  const price = Number(raw)
  if (!Number.isInteger(price) || price < 0 || price > MAX_COINS) {
    return `金币价格范围 0 ~ ${MAX_COINS}（0 为免费）`
  }
  if (![1, 2].includes(Number(form.board))) return '请选择发布板块'
  if (!['0', '1'].includes(String(form.charge_mode))) return '请选择收费模式'
  return ''
}

function onVideoMeta(e) {
  const d = Number(e.target?.duration || 0)
  videoDuration.value = Number.isFinite(d) ? d : 0
}

async function submit() {
  if (busy.value) return
  errorMsg.value = ''
  const err = validate()
  if (err) {
    errorMsg.value = err
    return
  }

  busy.value = true
  uploading.value = true
  progress.value = 0
  submitting.value = false

  try {
    const fd = new FormData()
    fd.append('file', videoFile.value)
    if (coverFile.value) fd.append('cover', coverFile.value)

    const up = await creatorApi.upload(fd, (evt) => {
      if (evt && evt.total) {
        progress.value = Math.min(99, Math.round((evt.loaded / evt.total) * 100))
      }
    })
    progress.value = 100
    uploading.value = false
    submitting.value = true

    await creatorApi.createVideo({
      title: String(form.title || '').trim(),
      description: String(form.description || '').trim(),
      board: Number(form.board),
      coin_price: Number(String(form.coin_price || '0').trim()),
      charge_mode: Number(form.charge_mode),
      play_url: String(up?.play_url || ''),
      cover_url: String(up?.cover_url || ''),
      duration: Number(up?.duration || videoDuration.value || 0),
      width: Number(up?.width || 0),
      height: Number(up?.height || 0)
    })

    clearCreatorCache(auth.user?.id)
    success.value = true
    submitting.value = false
    busy.value = false
  } catch (e) {
    uploading.value = false
    submitting.value = false
    busy.value = false
    errorMsg.value = e?.message || '上传失败，请稍后重试'
  }
}

function resetForm() {
  revoke(videoPreview.value)
  revoke(coverPreview.value)
  videoFile.value = null
  coverFile.value = null
  videoPreview.value = ''
  coverPreview.value = ''
  videoDuration.value = 0
  form.board = 1
  form.title = ''
  form.description = ''
  form.coin_price = '0'
  form.charge_mode = '0'
  progress.value = 0
  errorMsg.value = ''
  success.value = false
}

function goAuditList() {
  router.replace({ path: '/creator', query: { tab: 'audit' } })
}

async function init() {
  loading.value = true
  try {
    const [ovRes, setRes] = await Promise.allSettled([creatorApi.overview(7), creatorApi.settings()])
    if (setRes.status === 'fulfilled' && setRes.value) {
      settings.upload_max_mb = Math.max(1, Math.min(1024, Number(setRes.value.upload_max_mb) || 500))
      settings.upload_max_bytes = Number(setRes.value.upload_max_bytes) || settings.upload_max_mb * 1024 * 1024
      settings.coin_per_yuan = Math.max(1, Number(setRes.value.coin_per_yuan) || 100)
      if (videoFile.value && videoFile.value.size > maxBytes.value) {
        errorMsg.value = `视频大小不能超过 ${maxSizeText.value}（当前 ${fmtSize(videoFile.value.size)}）`
      }
    }
    if (ovRes.status === 'fulfilled') {
      const ov = ovRes.value
      isCreator.value = Number(ov?.is_creator) === 1
      applyStatus.value = Number(ov?.status ?? -1)
    } else {
      errorMsg.value = ovRes.reason?.message || '加载失败，请重试'
    }
  } catch (e) {
    errorMsg.value = e?.message || '加载失败，请重试'
  } finally {
    loading.value = false
  }
}

onMounted(init)
onBeforeUnmount(() => {
  revoke(videoPreview.value)
  revoke(coverPreview.value)
})
</script>

<template>
  <div class="upload-page">
    <SubHeader title="上传视频" variant="plain" />

    <div class="upload-scroll">
      <div class="upload-inner">
        <div v-if="loading" class="state-card">
          <div class="spinner"></div>
          <div class="state-text">加载中…</div>
        </div>

        <div v-else-if="!isCreator" class="state-card">
          <div class="state-title">还未成为创作者</div>
          <div class="state-text">
            {{ applyStatus === 0 ? '你的创作者申请正在审核中，通过后即可上传作品。' : '申请成为创作者后，就能在这里上传作品并获得金币收益。' }}
          </div>
          <button class="main-btn" type="button" @click="router.replace(applyStatus === 0 ? '/creator' : '/creator/apply')">
            {{ applyStatus === 0 ? '返回创作者中心' : '去申请入驻' }}
          </button>
        </div>

        <div v-else-if="success" class="state-card">
          <div class="success-icon">✓</div>
          <div class="state-title">已提交审核</div>
          <div class="state-text">作品已进入后台「创作者中心」审核，通过后会自动进入你选择的板块。</div>
          <button class="main-btn" type="button" @click="goAuditList">查看审核进度</button>
          <button class="ghost-btn" type="button" @click="resetForm">继续上传视频</button>
        </div>

        <template v-else>
          <!-- 1. 作品信息 -->
          <section class="form-card">
            <div class="card-title">作品信息</div>
            <label class="field-label" for="cuTitle">标题</label>
            <input id="cuTitle" v-model="form.title" class="field-input" type="text" maxlength="60" placeholder="给作品起个标题" :disabled="busy" />
            <div class="field-count">{{ String(form.title || '').length }}/60</div>

            <label class="field-label" for="cuDesc">简介（可选）</label>
            <textarea id="cuDesc" v-model="form.description" class="field-textarea" maxlength="500" rows="3" placeholder="简单介绍一下作品内容" :disabled="busy"></textarea>
            <div class="field-count">{{ String(form.description || '').length }}/500</div>
          </section>

          <!-- 2. 选择视频 -->
          <section class="form-card">
            <div class="card-title">选择视频</div>
            <div class="card-hint">支持 mp4 / mov / m4v / webm，单个视频不超过 {{ maxSizeText }}</div>

            <input ref="videoInput" class="hidden-input" type="file" accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.m4v,.webm" @change="onVideoChange" />

            <div v-if="!videoFile" class="upload-drop" role="button" tabindex="0" @click="onPickVideo" @keydown.enter="onPickVideo">
              <div class="drop-icon">＋</div>
              <div class="drop-title">点击选择视频</div>
              <div class="drop-sub">最大 {{ maxSizeText }}</div>
            </div>

            <div v-else class="video-picked">
              <video class="video-preview" :src="videoPreview" controls playsinline preload="metadata" @loadedmetadata="onVideoMeta"></video>
              <div class="file-row">
                <div class="file-info">
                  <div class="file-name">{{ videoFile.name }}</div>
                  <div class="file-sub">{{ fmtSize(videoFile.size) }} · 已选择</div>
                </div>
                <button class="mini-btn" type="button" :disabled="busy" @click="onPickVideo">重新选择</button>
              </div>
            </div>
          </section>

          <!-- 3. 封面 -->
          <section class="form-card">
            <div class="card-title-row">
              <div class="card-title">封面（可选）</div>
              <button v-if="coverFile" class="mini-btn" type="button" :disabled="busy" @click="removeCover">移除</button>
            </div>
            <div class="card-hint">不上传封面时，系统会自动从视频里截取一帧作为封面</div>
            <input ref="coverInput" class="hidden-input" type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" @change="onCoverChange" />
            <div v-if="!coverPreview" class="cover-pick" role="button" tabindex="0" @click="onPickCover" @keydown.enter="onPickCover">
              <span>＋ 选择封面图片</span>
            </div>
            <div v-else class="cover-preview-wrap">
              <img class="cover-preview" :src="coverPreview" alt="封面预览" />
              <button class="mini-btn" type="button" :disabled="busy" @click="onPickCover">更换封面</button>
            </div>
          </section>

          <!-- 4. 发布板块 -->
          <section class="form-card">
            <div class="card-title">发布到哪个板块</div>
            <div class="card-hint">审核时管理员也可以根据内容调整到更合适的板块</div>
            <div class="board-row">
              <button
                v-for="b in boardOptions"
                :key="b.value"
                type="button"
                class="board-option"
                :class="{ active: Number(form.board) === b.value }"
                :disabled="busy"
                @click="form.board = b.value"
              >
                <span class="board-name">{{ b.name }}</span>
                <span class="board-desc">{{ b.desc }}</span>
              </button>
            </div>
          </section>

          <!-- 5. 金币价格与收费模式 -->
          <section class="form-card">
            <CoinPricePicker
              v-model="form.coin_price"
              :coin-per-yuan="coinPerYuan"
              :max="MAX_COINS"
              :disabled="busy"
              title="观看金币"
              note="其他用户支付金币解锁后，金币会按上方比例折算进你的余额；审核时可再调整"
            />

            <div class="charge-title">收费模式</div>
            <div class="charge-row">
              <button type="button" class="charge-option" :class="{ active: form.charge_mode === '0' }" :disabled="busy" @click="form.charge_mode = '0'">
                <span class="charge-name">会员免费</span>
                <span class="charge-desc">会员观看免费，非会员按金币价支付</span>
              </button>
              <button type="button" class="charge-option" :class="{ active: form.charge_mode === '1' }" :disabled="busy" @click="form.charge_mode = '1'">
                <span class="charge-name">强制收费</span>
                <span class="charge-desc">即使是会员，观看也要支付金币</span>
              </button>
            </div>
          </section>

          <div v-if="errorMsg" class="error-banner">{{ errorMsg }}</div>

          <div v-if="busy" class="progress-card">
            <div class="progress-top">
              <span>{{ uploading ? '视频上传中…' : '正在提交审核…' }}</span>
              <span v-if="uploading">{{ progress }}%</span>
            </div>
            <div class="progress-track"><div class="progress-fill" :style="{ width: (uploading ? progress : 100) + '%' }"></div></div>
          </div>

          <button class="main-btn submit-btn" type="button" :disabled="!canSubmit" @click="submit">
            {{ uploading ? `上传中 ${progress}%` : (submitting ? '提交中…' : '提交审核') }}
          </button>
          <div class="bottom-tip">提交后作品会进入后台审核，审核通过后自动进入所选板块</div>
          <div class="bottom-space"></div>
        </template>
      </div>
    </div>
  </div>
</template>

<style scoped>
.upload-page {
  position: relative;
  flex: 1;
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  background: #171B24;
  color: #F5F5F7;
  overflow: hidden;
}
.upload-scroll { flex: 1; overflow-y: auto; overflow-x: hidden; -webkit-overflow-scrolling: touch; scrollbar-width: none; }
.upload-scroll::-webkit-scrollbar { display: none; }
.upload-inner { padding: 4px 10px 0; }

.state-card {
  margin-top: 40px;
  padding: 28px 20px;
  border-radius: 18px;
  border: 1px solid rgba(255,255,255,.1);
  background: #1C1C22;
  text-align: center;
}
.state-title { font-size: 17px; font-weight: 700; margin-bottom: 8px; }
.state-text { font-size: 12.5px; line-height: 1.7; color: #B8B8C0; }
.state-card .main-btn, .state-card .ghost-btn { width: 100%; margin-top: 16px; }
.spinner {
  width: 26px; height: 26px; margin: 0 auto 12px; border-radius: 50%;
  border: 2px solid rgba(255,255,255,.15); border-top-color: #FF2C55;
  animation: upSpin .8s linear infinite;
}
@keyframes upSpin { to { transform: rotate(360deg); } }
.success-icon {
  width: 54px; height: 54px; margin: 0 auto 14px; border-radius: 50%;
  display: flex; align-items: center; justify-content: center;
  background: rgba(52,199,89,.16); color: #34C759; font-size: 28px; font-weight: 700;
}

.form-card {
  margin-top: 12px;
  padding: 14px;
  border-radius: 16px;
  border: 1px solid rgba(255,255,255,.1);
  background: #1C1C22;
}
.card-title-row { display: flex; align-items: center; justify-content: space-between; }
.card-title { font-size: 14px; font-weight: 700; color: #F5F5F7; line-height: 1.3; }
.card-hint { margin-top: 4px; font-size: 11px; color: #8E8E98; line-height: 1.55; }

.hidden-input { display: none; }
.upload-drop {
  margin-top: 12px;
  height: 128px;
  border-radius: 14px;
  border: 1px dashed rgba(255,255,255,.22);
  background: rgba(255,255,255,.03);
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  cursor: pointer;
}
.drop-icon {
  width: 38px; height: 38px; border-radius: 50%;
  display: flex; align-items: center; justify-content: center;
  background: rgba(255,44,85,.16); color: #FF5C7C; font-size: 24px; line-height: 1;
}
.drop-title { margin-top: 8px; font-size: 13px; font-weight: 600; color: #F5F5F7; }
.drop-sub { margin-top: 2px; font-size: 10.5px; color: #7A7A85; }

.video-picked { margin-top: 12px; }
.video-preview {
  display: block; width: 100%; max-height: 300px; border-radius: 12px;
  background: #000; object-fit: contain;
}
.file-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-top: 10px; }
.file-info { min-width: 0; flex: 1; }
.file-name { font-size: 12px; color: #F5F5F7; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.file-sub { margin-top: 2px; font-size: 10.5px; color: #8E8E98; }
.mini-btn {
  flex-shrink: 0; height: 28px; padding: 0 12px; border-radius: 999px;
  border: 1px solid rgba(255,255,255,.16); background: transparent;
  color: #D8D8DE; font-size: 11px; cursor: pointer;
}
.mini-btn:disabled { opacity: .45; }

.cover-pick {
  margin-top: 12px; height: 42px; border-radius: 12px;
  border: 1px dashed rgba(255,255,255,.22);
  display: flex; align-items: center; justify-content: center;
  font-size: 12px; color: #B8B8C0; cursor: pointer;
}
.cover-preview-wrap { margin-top: 12px; display: flex; align-items: flex-end; gap: 10px; }
.cover-preview { width: 84px; height: 112px; object-fit: cover; border-radius: 10px; background: #202530; display: block; }

.board-row { display: flex; gap: 10px; margin-top: 12px; }
.board-option {
  flex: 1; min-width: 0; padding: 12px 10px; border-radius: 12px;
  border: 1px solid rgba(255,255,255,.12); background: rgba(255,255,255,.03);
  display: flex; flex-direction: column; align-items: flex-start; text-align: left;
  color: #F5F5F7; cursor: pointer;
}
.board-option.active {
  border-color: #FF2C55; background: rgba(255,44,85,.12);
  box-shadow: inset 0 0 0 1px rgba(255,44,85,.35);
}
.board-name { font-size: 13px; font-weight: 700; }
.board-desc { margin-top: 3px; font-size: 10.5px; color: #9A9AA4; }

.field-label { display: block; margin-top: 12px; font-size: 11.5px; color: #B8B8C0; }
.field-input, .field-textarea {
  width: 100%; box-sizing: border-box; margin-top: 6px; padding: 10px 12px;
  border-radius: 10px; border: 1px solid rgba(255,255,255,.12);
  background: rgba(255,255,255,.04); color: #F5F5F7; font-size: 13px;
  outline: none; font-family: inherit;
}
.field-textarea { resize: vertical; min-height: 76px; line-height: 1.55; }
.field-input:focus, .field-textarea:focus { border-color: rgba(255,44,85,.65); }
.field-count { margin-top: 4px; text-align: right; font-size: 10px; color: #6E6E78; }
.field-hint { margin-top: 6px; font-size: 10.5px; color: #7A7A85; }

.charge-row { display: flex; gap: 10px; margin-top: 8px; }
.charge-option {
  flex: 1; min-width: 0; padding: 10px 11px; border-radius: 12px;
  border: 1px solid rgba(255,255,255,.12); background: rgba(255,255,255,.03);
  display: flex; flex-direction: column; align-items: flex-start; text-align: left;
  color: #F5F5F7; cursor: pointer;
}
.charge-option.active { border-color: #FF2C55; background: rgba(255,44,85,.12); box-shadow: inset 0 0 0 1px rgba(255,44,85,.35); }
.charge-option:disabled { opacity: .55; }
.charge-name { font-size: 12.5px; font-weight: 700; }
.charge-desc { margin-top: 3px; font-size: 10px; color: #9A9AA4; line-height: 1.4; }

.error-banner {
  margin-top: 12px; padding: 10px 12px; border-radius: 10px;
  background: rgba(255,44,85,.12); border: 1px solid rgba(255,44,85,.3);
  color: #FF8098; font-size: 12px; line-height: 1.5;
}
.progress-card {
  margin-top: 12px; padding: 12px; border-radius: 12px;
  background: #1C1C22; border: 1px solid rgba(255,255,255,.1);
}
.progress-top { display: flex; justify-content: space-between; font-size: 11.5px; color: #C8C8D0; }
.progress-track { margin-top: 8px; height: 5px; border-radius: 999px; background: rgba(255,255,255,.1); overflow: hidden; }
.progress-fill { height: 100%; border-radius: 999px; background: linear-gradient(90deg, #FF2C55, #FF6B8A); transition: width .2s; }

.main-btn {
  display: block; width: 100%; height: 44px; border: 0; border-radius: 999px;
  background: linear-gradient(90deg, #FF2C55 0%, #D91F45 100%);
  color: #fff; font-size: 14px; font-weight: 700; cursor: pointer;
}
.main-btn:disabled { opacity: .5; cursor: not-allowed; }
.ghost-btn {
  display: block; width: 100%; height: 42px; border-radius: 999px;
  border: 1px solid rgba(255,255,255,.16); background: transparent;
  color: #D8D8DE; font-size: 13px; cursor: pointer;
}
.submit-btn { margin-top: 16px; height: 46px; }
.bottom-tip { margin-top: 8px; text-align: center; font-size: 10.5px; color: #7A7A85; line-height: 1.5; }
.bottom-space { height: 24px; }
</style>