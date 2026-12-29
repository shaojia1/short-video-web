<script setup>
defineOptions({ name: 'AnimeDetail' })
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { welfareApi } from '@/api'
import { useAuthStore } from '@/stores/auth'
import { assetUrl } from '@/utils/request'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()

const animeId = computed(() => route.params.id)
const loading = ref(true)
const error = ref('')
const notFound = ref(false)
const detail = ref(null)
const dialog = ref(null)
const pages = ref([])
const shown = reactive({})
const pageLoaded = reactive({})
const pageFailed = reactive({})
const scrollEl = ref(null)
const pagesWrapEl = ref(null)
const toastMsg = ref('')
let toastTimer = null
let observer = null
let loadSeq = 0

function toast(msg) {
  if (!msg) return
  toastMsg.value = msg
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toastMsg.value = '' }, 2200)
}

function normalizeImages(raw, cover) {
  let arr = raw
  if (typeof arr === 'string') arr = arr.split(',')
  let list = Array.isArray(arr) ? arr.map((x) => {
    const s = typeof x === 'string' ? x : (x?.url || x?.image_url || x?.image || '')
    return assetUrl(String(s || '').trim())
  }).filter(Boolean) : []
  if (!list.length && cover) list = [assetUrl(cover)]
  return list
}

function normalizeDetail(raw) {
  const pdfUrls = Array.isArray(raw.pdf_page_urls)
    ? raw.pdf_page_urls.map((u) => assetUrl(String(u || '').trim())).filter(Boolean)
    : []
  return {
    id: raw.id,
    title: String(raw.title || '').trim() || '动漫',
    authorName: String(raw.author_name || raw.authorName || '').trim() || '官方',
    createTime: raw.create_time || raw.createTime || '',
    description: String(raw.description || '').trim(),
    cover: assetUrl(raw.cover || raw.cover_url || ''),
    sourceType: String(raw.source_type || raw.sourceType || 'image').toLowerCase() === 'pdf' ? 'pdf' : 'image',
    pdfPages: Number(raw.pdf_pages ?? raw.pdfPages ?? 0) || 0,
    pdfUrl: assetUrl(String(raw.pdf_url || raw.pdfUrl || '').trim()),
    pdfPageUrls: pdfUrls,
    images: normalizeImages(raw.images, raw.cover || raw.cover_url || '')
  }
}

function buildPages(d) {
  if (d.sourceType === 'image') {
    pages.value = d.images.length ? d.images : (d.cover ? [d.cover] : [])
    return
  }
  if (d.pdfPageUrls.length) {
    pages.value = d.pdfPageUrls
    return
  }
  pages.value = d.images.length > 1 ? d.images : []
}

function clearVisibleState() {
  for (const k of Object.keys(shown)) delete shown[k]
  for (const k of Object.keys(pageLoaded)) delete pageLoaded[k]
  for (const k of Object.keys(pageFailed)) delete pageFailed[k]
}
function teardownObserver() {
  if (observer) observer.disconnect()
  observer = null
}
function setupObserver() {
  teardownObserver()
  nextTick(() => {
    const wrap = pagesWrapEl.value
    if (!wrap) return
    const cells = wrap.querySelectorAll('.page-cell')
    if (!cells.length) return
    if (typeof IntersectionObserver === 'undefined') {
      cells.forEach((el) => { shown[Number(el.dataset.index)] = true })
      return
    }
    observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return
        const idx = Number(entry.target.dataset.index)
        if (!Number.isNaN(idx)) {
          shown[idx] = true
          if (observer) observer.unobserve(entry.target)
        }
      })
    }, { root: scrollEl.value || null, rootMargin: '900px 0px' })
    cells.forEach((el) => observer.observe(el))
  })
}

async function loadDetail({ silent = false, preserveScroll = false } = {}) {
  const seq = ++loadSeq
  const prevScroll = preserveScroll ? (scrollEl.value?.scrollTop || 0) : 0
  if (!silent) {
    loading.value = true
    error.value = ''
    notFound.value = false
    detail.value = null
    pages.value = []
    dialog.value = null
  }
  try {
    const data = await welfareApi.animeDetail(animeId.value)
    if (seq !== loadSeq) return
    const raw = data?.anime || data?.detail || data
    const item = normalizeDetail(raw || {})
    teardownObserver()
    clearVisibleState()
    detail.value = item
    buildPages(item)
    document.title = `${item.title || '动漫详情'} - 96社区`
    welfareApi.animeView(animeId.value).catch(() => {})
    await nextTick()
    setupObserver()
    if (preserveScroll) {
      await nextTick()
      if (scrollEl.value) scrollEl.value.scrollTop = prevScroll
    }
  } catch (e) {
    if (seq !== loadSeq) return
    if (silent && detail.value) {
      toast(e?.message || '加载失败，请稍后重试')
      return
    }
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

function closeDialog() { dialog.value = null }
function onDialogPositive() {
  const action = dialog.value?.action
  dialog.value = null
  if (action === 'login') router.push({ name: 'login', query: { redirect: route.fullPath } })
  else if (action === 'vip') router.push('/vip')
}
function onPageLoad(i) {
  pageLoaded[i] = true
}
function onPageError(i) {
  pageFailed[i] = true
}
function retryPages() {
  loadDetail({ silent: true, preserveScroll: true })
}
function goBack() {
  if (window.history.length > 1) router.back()
  else router.push('/welfare')
}

watch(() => route.params.id, (id, old) => {
  if (id && id !== old) {
    if (scrollEl.value) scrollEl.value.scrollTop = 0
    loadDetail()
  }
})

onMounted(() => {
  loadDetail()
})
onBeforeUnmount(() => {
  loadSeq += 1
  clearTimeout(toastTimer)
  teardownObserver()
})
</script>

<template>
  <div class="anime-detail">
    <header class="detail-bar">
      <button class="back-btn" type="button" aria-label="返回" @click="goBack">
        <svg viewBox="0 0 512 512" width="24" height="24" aria-hidden="true">
          <path d="M328 112L184 256l144 144" fill="none" stroke="#fff" stroke-width="40" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>
      <div class="bar-title">{{ detail?.title || '动漫' }}</div>
    </header>

    <div class="detail-body">
      <Transition name="sv-cross">
        <div v-if="loading && !detail" key="skeleton" class="sv-sk-panel ad-skeleton" aria-hidden="true">
          <span v-for="n in 2" :key="n" class="sv-sk-box ad-sk-page"></span>
        </div>

        <div v-else-if="error && !detail" key="state" class="detail-state">
          <p>{{ error }}</p>
          <button class="state-retry" type="button" @click="loadDetail()">重试</button>
        </div>

        <div v-else-if="detail" key="content" ref="scrollEl" class="anime-scroll">
      <div v-if="pages.length" ref="pagesWrapEl" class="anime-pages">
        <div
          v-for="(url, i) in pages"
          :key="i"
          class="page-cell"
          :class="{ loaded: pageLoaded[i] && !pageFailed[i], failed: pageFailed[i] }"
          :data-index="i"
        >
          <img
            v-if="shown[i] && !pageFailed[i]"
            class="page-img"
            :src="url"
            :alt="`第 ${i + 1} 页`"
            loading="lazy"
            draggable="false"
            @load="onPageLoad(i)"
            @error="onPageError(i)"
          />
          <div v-if="!pageLoaded[i] || pageFailed[i]" class="page-placeholder">
            <template v-if="pageFailed[i]">
              <span>第 {{ i + 1 }} 页加载失败</span>
              <button class="page-retry" type="button" @click="retryPages">重试</button>
            </template>
            <span v-else class="page-no">{{ i + 1 }} / {{ pages.length }}</span>
          </div>
        </div>
      </div>
      <iframe v-else-if="detail.pdfUrl" class="pdf-frame" :src="detail.pdfUrl" title="动漫 PDF"></iframe>
      <div v-else class="detail-state">
        <p>暂无可显示的内容</p>
      </div>
        </div>
      </Transition>
    </div>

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
.anime-detail {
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

.anime-scroll {
  flex: 1; min-height: 0; overflow-y: auto; overflow-x: hidden;
  -webkit-overflow-scrolling: touch; scrollbar-width: none; background: #10131A;
}
.anime-scroll::-webkit-scrollbar { display: none; }
.anime-pages { width: 100%; max-width: 760px; margin: 0 auto; }
.page-cell { position: relative; width: 100%; aspect-ratio: 3 / 4; background: #1B202A; overflow: hidden; }
.page-cell.loaded { aspect-ratio: auto; background: transparent; }
.page-img { display: block; width: 100%; height: auto; user-select: none; -webkit-user-drag: none; }
.page-placeholder {
  position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 12px; padding: 16px; box-sizing: border-box; color: #7A7A85; font-size: 12px; text-align: center;
  background: #1B202A;
}
.page-cell.loaded .page-placeholder { display: none; }
.page-no { font-size: 12px; color: #5F6470; letter-spacing: .5px; }
.page-retry {
  height: 36px; padding: 0 22px; border: 0; border-radius: 18px;
  background: #FF2C55; color: #fff; font-size: 13px; cursor: pointer;
}
.pdf-frame { display: block; width: 100%; height: 100%; border: 0; background: #10131A; }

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

/* ===== 动漫详情统一骨架屏 ===== */
.detail-body {
  position: relative;
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: #171B24;
}
.ad-skeleton { background: #171B24; }
.ad-sk-page { width: 100%; max-width: 760px; aspect-ratio: 3 / 4; margin: 0 auto; border-radius: 0; background: #202530; }
.ad-sk-page + .ad-sk-page { margin-top: 1px; }
</style>