<template>
  <div class="search-page">
    <header class="search-top">
      <button class="back-btn" type="button" aria-label="返回" @click="goBack">
        <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
          <path d="M15 5l-7 7 7 7" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
      </button>
      <div class="search-bar">
        <img class="search-icon" :src="searchIcon" alt="" />
        <input
          ref="inputEl"
          v-model="inputValue"
          class="search-input"
          type="search"
          enterkeyhint="search"
          autocomplete="off"
          placeholder="搜索视频或用户"
          @input="onInput"
          @keyup.enter="doSearch()"
        />
        <button v-if="inputValue" class="clear-btn" type="button" aria-label="清空" @click.prevent="clearInput">
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
            <circle cx="12" cy="12" r="10" fill="#6B6F7D"/>
            <path d="M8.6 8.6l6.8 6.8M15.4 8.6l-6.8 6.8" stroke="#171B24" stroke-width="2" stroke-linecap="round"/>
          </svg>
        </button>
      </div>
      <button class="bar-action" type="button" @click="doSearch()">搜索</button>
    </header>

    <!-- 默认态：搜索历史 / 热门搜索 + 猜你想看 -->
    <div v-if="!searchedKeyword" ref="defaultScrollEl" class="default-state" @scroll.passive="onDefaultScroll">
      <div class="header-block">
        <template v-if="hasKeywordArea">
          <template v-if="history.length">
            <div class="history-list">
              <div v-for="(word, index) in visibleHistory" :key="word + index" class="history-row">
                <button class="history-main" type="button" @click="doSearch(word)">
                  <img class="history-icon" :src="historyIcon" alt="" />
                  <span class="history-word">{{ word }}</span>
                </button>
                <button class="history-del" type="button" aria-label="删除该搜索记录" @click="removeHistory(index)">
                  <img :src="closeIcon" alt="" />
                </button>
              </div>
              <button v-if="history.length > 3" class="history-expand" type="button" @click="toggleHistoryExpand">
                {{ historyExpanded ? '清除全部搜索记录' : '展开全部' }}
              </button>
            </div>
          </template>
          <template v-else>
            <div class="section-head">
              <h3>热门搜索</h3>
            </div>
            <div v-if="displayKeywords.length" class="keyword-grid">
              <button
                v-for="word in displayKeywords"
                :key="word"
                class="keyword-item"
                type="button"
                @click="doSearch(word)"
              >{{ word }}</button>
            </div>
            <div v-else class="keyword-grid keyword-skeleton" aria-hidden="true">
              <span v-for="n in 6" :key="n" class="keyword-placeholder"></span>
            </div>
          </template>
        </template>
        <h3 class="recommend-title" :class="{ first: !hasKeywordArea }">猜你想看</h3>
      </div>

      <div class="loading-row" v-if="defaultLoading && !defaultItems.length"><i></i><i></i></div>
      <div class="empty-state lock-state" v-else-if="defaultGate">
        <p>{{ auth.isLogin ? (defaultGate.message || '需要开通会员才能访问该板块') : '登录后才能访问该板块' }}</p>
        <button class="retry-btn lock-action" type="button" @click="gateAction">{{ auth.isLogin ? '去开通会员' : '去登录' }}</button>
      </div>
      <div class="empty-state" v-else-if="defaultError && !defaultItems.length">
        <p>搜索失败，请稍后重试</p>
        <button class="retry-btn" type="button" @click="loadDefault(true)">重试</button>
      </div>
      <div class="empty-state" v-else-if="defaultLoaded && !defaultItems.length"><p>暂无推荐内容</p></div>

      <div class="waterfall" v-else>
        <div v-for="(col, ci) in defaultCols" :key="ci" class="wf-col">
          <article
            v-for="v in col"
            :key="v.id"
            class="wf-card"
            @click="openVideo(v, false)"
          >
            <div class="cover" :style="{ '--ratio': v.ratio }">
              <img v-if="v.cover" :src="v.cover" alt="" loading="lazy" />
              <span class="play-badge">
                <svg viewBox="0 0 24 24" width="10" height="10" aria-hidden="true"><path d="M7 4.5v15l13-7.5z" fill="#fff"/></svg>
              </span>
            </div>
            <h4 class="wf-title">{{ v.title || '无标题' }}</h4>
            <div class="wf-author">
              <img v-if="v.avatar" :src="v.avatar" alt="" loading="lazy" />
              <span v-else class="avatar-fallback"></span>
              <span class="wf-name">{{ v.authorName || '佚名' }}</span>
              <span class="wf-like">
                <svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true"><path d="M12 20.5S3.5 15.4 3.5 9.3A4.8 4.8 0 0112 6.7a4.8 4.8 0 018.5 2.6c0 6.1-8.5 11.2-8.5 11.2z" fill="none" stroke="#B8B8C0" stroke-width="1.7"/></svg>
                {{ fmtCount(v.likeCount) }}
              </span>
            </div>
          </article>
        </div>
      </div>
      <div class="loading-row" v-if="defaultLoading && defaultItems.length"><i></i><i></i></div>
    </div>

    <!-- 搜索态：视频 / 用户 -->
    <div v-else class="result-state">
      <div class="result-tabs">
        <button
          v-for="tab in tabs"
          :key="tab.key"
          class="result-tab"
          :class="{ active: activeTab === tab.key }"
          type="button"
          @click="switchTab(tab.key)"
        >{{ tab.label }}<span v-if="activeTab === tab.key" class="tab-indicator"></span></button>
      </div>

      <div ref="resultScrollEl" class="result-scroll" @scroll.passive="onResultScroll">
        <div class="loading-row" v-if="searchLoading && !currentList.length"><i></i><i></i></div>
        <div class="empty-state lock-state" v-else-if="activeTab === 'video' && resultGate">
          <p>{{ auth.isLogin ? (resultGate.message || '需要开通会员才能访问该板块') : '登录后才能访问该板块' }}</p>
          <button class="retry-btn lock-action" type="button" @click="gateAction">{{ auth.isLogin ? '去开通会员' : '去登录' }}</button>
        </div>
        <div class="empty-state" v-else-if="searchError && !currentList.length">
          <p>搜索失败，请稍后重试</p>
          <button class="retry-btn" type="button" @click="runSearch(true)">重试</button>
        </div>
        <div class="empty-state" v-else-if="!searchLoading && !currentList.length"><p>没有找到相关内容</p></div>

        <template v-else>
          <div v-if="activeTab === 'video'" class="waterfall result-waterfall">
            <div v-for="(col, ci) in resultCols" :key="ci" class="wf-col">
              <article
                v-for="v in col"
                :key="v.id"
                class="wf-card"
                @click="openVideo(v, true)"
              >
                <div class="cover" :style="{ '--ratio': v.ratio }">
                  <img v-if="v.cover" :src="v.cover" alt="" loading="lazy" />
                  <span class="play-badge">
                    <svg viewBox="0 0 24 24" width="10" height="10" aria-hidden="true"><path d="M7 4.5v15l13-7.5z" fill="#fff"/></svg>
                  </span>
                </div>
                <h4 class="wf-title">{{ v.title || '无标题' }}</h4>
                <div class="wf-author">
                  <img v-if="v.avatar" :src="v.avatar" alt="" loading="lazy" />
                  <span v-else class="avatar-fallback"></span>
                  <span class="wf-name">{{ v.authorName || '佚名' }}</span>
                  <span class="wf-like">
                    <svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true"><path d="M12 20.5S3.5 15.4 3.5 9.3A4.8 4.8 0 0112 6.7a4.8 4.8 0 018.5 2.6c0 6.1-8.5 11.2-8.5 11.2z" fill="none" stroke="#B8B8C0" stroke-width="1.7"/></svg>
                    {{ fmtCount(v.likeCount) }}
                  </span>
                </div>
              </article>
            </div>
          </div>

          <div v-else class="user-list">
            <div v-for="u in resultUsers" :key="u.id" class="user-row" @click="openUser(u)">
              <img v-if="u.avatar" class="user-avatar" :src="u.avatar" alt="" loading="lazy" />
              <span v-else class="user-avatar avatar-fallback"></span>
              <div class="user-info">
                <div class="user-name">{{ u.nickname || '用户' }}</div>
                <div class="user-sub">{{ fmtCount(u.videoCount) }} 个作品</div>
              </div>
            </div>
          </div>

          <div class="loading-row" v-if="searchLoading && currentList.length"><i></i><i></i></div>
        </template>
      </div>
    </div>

    <div v-if="toast" class="search-toast">{{ toast }}</div>
  </div>
</template>

<script setup>
import { computed, nextTick, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter, onBeforeRouteLeave } from 'vue-router'
import { feedApi, searchApi, siteApi } from '@/api'
import { useAuthStore } from '@/stores/auth'
import { assetUrl } from '@/utils/request'
import { setPlayQueue } from '@/utils/playQueue'
import searchIcon from '@/assets/icons/search-gray.png'
import historyIcon from '@/assets/icons/search-history-clock.png'
import closeIcon from '@/assets/icons/gray-close.png'

const HISTORY_KEY = 'sv_search_history'
const HOT_CACHE_KEY = 'sv_hot_search_keywords'
const HISTORY_MAX = 20
const SHOW_KEYWORDS = 6
const PAGE_LIMIT = 10

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()

function readStoredHistory() {
  try {
    const raw = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]')
    if (Array.isArray(raw)) return raw.filter(x => typeof x === 'string' && x.trim()).slice(0, HISTORY_MAX)
  } catch (_) {}
  return []
}
function readHotCache() {
  try {
    return parseHot(localStorage.getItem(HOT_CACHE_KEY) || '')
  } catch (_) { return [] }
}

const inputEl = ref(null)
const defaultScrollEl = ref(null)
const resultScrollEl = ref(null)
const inputValue = ref(String(route.query.keyword || '').trim())
const searchedKeyword = ref('')

const history = ref(readStoredHistory())
const historyExpanded = ref(false)
const cachedHot = parseHot(auth.site?.hot_search_keywords || '')
const hotKeywords = ref(cachedHot.length ? cachedHot : readHotCache())
const hotLoading = ref(!history.value.length && !hotKeywords.value.length)
const activeTab = ref('video')
const tabs = [
  { key: 'video', label: '视频' },
  { key: 'user', label: '用户' }
]

const defaultItems = ref([])
// 固定两列瀑布流：先按估算高度决定新卡片进哪一列，之后只往列尾追加，已有卡片永不重排
const defaultCols = ref([[], []])
const defaultColScore = [0, 0]
function resetColumns(cols, scores) {
  cols.value = [[], []]
  scores[0] = 0
  scores[1] = 0
}
function appendToColumns(cols, scores, list) {
  for (const item of list) {
    const target = scores[0] <= scores[1] ? 0 : 1
    cols.value[target].push(item)
    const ratio = Number(item.ratio) || 0.75
    // 封面高度占比 1/ratio，再给标题/作者区估一个固定高度
    scores[target] += 1000 / ratio + 110
  }
}
const defaultPage = ref(0)
const defaultHasMore = ref(true)
const defaultSeed = ref('')
const defaultLoading = ref(false)
const defaultLoaded = ref(false)
const defaultError = ref(false)
const defaultGate = ref(null)
let defaultSeq = 0

const resultVideos = ref([])
const resultCols = ref([[], []])
const resultColScore = [0, 0]
const resultUsers = ref([])
const resultPage = ref(0)
const resultHasMore = ref(true)
const searchLoading = ref(false)
const searchError = ref(false)
const resultGate = ref(null)
let searchSeq = 0

const toast = ref('')
let toastTimer = null

const displayKeywords = computed(() => hotKeywords.value.slice(0, SHOW_KEYWORDS))
const visibleHistory = computed(() => (historyExpanded.value ? history.value : history.value.slice(0, 3)))
const hasKeywordArea = computed(() => history.value.length > 0 || hotKeywords.value.length > 0 || hotLoading.value)
const currentList = computed(() => (activeTab.value === 'video' ? resultVideos.value : resultUsers.value))

function showToast(msg) {
  toast.value = msg
  if (toastTimer) clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toast.value = '' }, 1800)
}

function fmtCount(n) {
  const v = Number(n) || 0
  if (v >= 100000000) return `${(v / 100000000).toFixed(1).replace(/\.0$/, '')}亿`
  if (v >= 10000) return `${(v / 10000).toFixed(1).replace(/\.0$/, '')}万`
  return String(v)
}

function saveHistory() {
  try { localStorage.setItem(HISTORY_KEY, JSON.stringify(history.value)) } catch (_) {}
}
function addHistory(keyword) {
  const kw = String(keyword || '').trim()
  if (!kw) return
  history.value = [kw, ...history.value.filter(x => x !== kw)].slice(0, HISTORY_MAX)
  saveHistory()
}
function clearHistory() {
  history.value = []
  historyExpanded.value = false
  try { localStorage.removeItem(HISTORY_KEY) } catch (_) {}
  showToast('已清空搜索历史')
}
function removeHistory(index) {
  history.value = history.value.filter((_, i) => i !== index)
  saveHistory()
  if (history.value.length <= 3) historyExpanded.value = false
}
function toggleHistoryExpand() {
  if (!historyExpanded.value) {
    historyExpanded.value = true
    return
  }
  if (window.confirm('是否清空历史记录？')) clearHistory()
}

function parseHot(raw) {
  const str = typeof raw === 'string' ? raw : ''
  return str.split(/[\n,，]+/).map(x => x.trim()).filter(Boolean)
}

function ratioFor(raw, idx) {
  const w = Number(raw?.width || 0)
  const h = Number(raw?.height || 0)
  if (w > 0 && h > 0 && h > w * 1.05) return Math.min(0.95, Math.max(0.62, w / h))
  return [0.75, 0.82, 0.68, 0.78][idx % 4]
}

function normalizeVideo(raw, idx) {
  const a = raw?.author || raw?.user || {}
  const avatar = a.avatar || a.avatar_url || raw?.avatar || raw?.authorFace || raw?.author_face || raw?.author_avatar || raw?.authorAvatar || ''
  return {
    id: raw.id,
    title: raw.title || raw.desc || raw.description || '',
    cover: assetUrl(raw.cover_url || raw.coverUrl || raw.cover || (Array.isArray(raw.cover_urls) ? raw.cover_urls[0] : '') || ''),
    duration: Number(raw.duration) || 0,
    likeCount: Number(raw.like_count ?? raw.likeCount ?? 0) || 0,
    // 后端 maskPlayUrls 会按内部 kind 补出 section：feed=首页推荐 / short_video=首页短视频
    section: String(raw.section || raw.board || ''),
    authorId: Number(a.id || raw?.author_id || raw?.authorId || raw?.user_id || 0) || 0,
    authorName: a.nickname || a.name || raw?.authorName || raw?.author_name || raw?.nickname || '',
    avatar: avatar ? assetUrl(avatar) : '',
    ratio: ratioFor(raw, idx)
  }
}

function normalizeUser(raw) {
  return {
    id: raw.id,
    nickname: raw.nickname || raw.name || '',
    avatar: raw.avatar ? assetUrl(raw.avatar) : '',
    videoCount: Number(raw.video_count ?? raw.videoCount ?? 0) || 0
  }
}

/* ---------------- 默认态：猜你想看 ---------------- */
async function loadDefault(reset = false) {
  if (defaultLoading.value) return
  if (!reset && (!defaultHasMore.value || defaultLoaded.value === false)) return
  const seq = ++defaultSeq
  const page = reset ? 1 : defaultPage.value + 1
  if (reset) {
    defaultSeed.value = ''
    defaultLoaded.value = false
    defaultError.value = false
    defaultGate.value = null
  }
  defaultLoading.value = true
  try {
    const params = { page, limit: PAGE_LIMIT }
    if (defaultSeed.value) params.seed = defaultSeed.value
    const data = await feedApi.list(params)
    if (seq !== defaultSeq) return
    const list = data?.list || data?.videos || data?.items || []
    const startIdx = reset ? 0 : defaultItems.value.length
    // 猜你想看来自首页推荐流（/feed），统一标记为 feed 板块，播放页按 feed 矩阵执行可看秒数
    const mapped = list.map((raw, i) => ({ ...normalizeVideo(raw, startIdx + i), section: String(raw.section || 'feed') }))
    let fresh = mapped
    if (reset) {
      defaultItems.value = mapped
      resetColumns(defaultCols, defaultColScore)
    } else {
      const exist = new Set(defaultItems.value.map(x => x.id))
      fresh = mapped.filter(x => !exist.has(x.id))
      if (fresh.length) defaultItems.value = defaultItems.value.concat(fresh)
    }
    appendToColumns(defaultCols, defaultColScore, fresh)
    if (data?.seed) defaultSeed.value = data.seed
    defaultPage.value = page
    const more = data?.has_more ?? data?.hasMore
    const total = Number(data?.total ?? NaN)
    if (typeof more === 'boolean') defaultHasMore.value = more
    else if (!Number.isNaN(total)) defaultHasMore.value = defaultItems.value.length < total
    else defaultHasMore.value = list.length >= PAGE_LIMIT
    if (!list.length) defaultHasMore.value = false
    defaultLoaded.value = true
    defaultError.value = false
  } catch (e) {
    if (seq !== defaultSeq) return
    if (reset) {
      const code = Number(e?.code || e?.httpStatus || 0)
      if (code === 403) {
        defaultGate.value = {
          message: String(e?.message || '').trim(),
          guest: !auth.isLogin,
          needLevel: e?.data?.need_level ?? null
        }
        defaultItems.value = []
        resetColumns(defaultCols, defaultColScore)
        defaultHasMore.value = false
      } else {
        defaultError.value = true
      }
    }
    defaultLoaded.value = true
  } finally {
    if (seq === defaultSeq) defaultLoading.value = false
  }
}

function onDefaultScroll() {
  const el = defaultScrollEl.value
  if (!el || defaultLoading.value || !defaultHasMore.value || defaultError.value) return
  if (el.scrollTop + el.clientHeight >= el.scrollHeight - 360) loadDefault(false)
}

/* ---------------- 搜索 ---------------- */
function resetSearchData() {
  resultVideos.value = []
  resultUsers.value = []
  resultPage.value = 0
  resultHasMore.value = true
  searchError.value = false
  searchLoading.value = false
  resultGate.value = null
  resetColumns(resultCols, resultColScore)
  if (resultScrollEl.value) resultScrollEl.value.scrollTop = 0
}

async function runSearch(reset = false) {
  const kw = searchedKeyword.value
  if (!kw) return
  if (!reset && (searchLoading.value || !resultHasMore.value)) return
  const seq = ++searchSeq
  const type = activeTab.value
  const page = reset ? 1 : resultPage.value + 1
  if (reset) {
    searchError.value = false
    searchLoading.value = false
    resultGate.value = null
  }
  searchLoading.value = true
  try {
    const data = await searchApi.search({ keyword: kw, type, page, limit: PAGE_LIMIT })
    if (seq !== searchSeq || kw !== searchedKeyword.value || type !== activeTab.value) return
    let list = []
    if (type === 'video') {
      list = Array.isArray(data?.videos) ? data.videos : (data?.list || [])
      // 后端按来源板块矩阵过滤；全部被拦截时返回 video_gate，页面显示登录/会员提示而不是“没有找到”
      if (data?.video_gate?.blocked) {
        resultGate.value = data.video_gate
        resultVideos.value = []
        resetColumns(resultCols, resultColScore)
        list = []
      } else {
        resultGate.value = null
        const startIdx = reset ? 0 : resultVideos.value.length
        const mapped = list.map((raw, i) => normalizeVideo(raw, startIdx + i))
        if (reset) {
          resultVideos.value = mapped
          resetColumns(resultCols, resultColScore)
          appendToColumns(resultCols, resultColScore, mapped)
        } else {
          const exist = new Set(resultVideos.value.map(x => x.id))
          const fresh = mapped.filter(x => !exist.has(x.id))
          if (fresh.length) {
            resultVideos.value = resultVideos.value.concat(fresh)
            appendToColumns(resultCols, resultColScore, fresh)
          }
        }
      }
      if (page === 1) addHistory(kw)
    } else {
      list = Array.isArray(data?.users) ? data.users : (data?.list || [])
      const mapped = list.map(normalizeUser)
      if (reset) resultUsers.value = mapped
      else {
        const exist = new Set(resultUsers.value.map(x => x.id))
        resultUsers.value = resultUsers.value.concat(mapped.filter(x => !exist.has(x.id)))
      }
    }
    resultPage.value = page
    const more = data?.has_more ?? data?.hasMore
    if (typeof more === 'boolean') resultHasMore.value = more
    else resultHasMore.value = list.length >= PAGE_LIMIT
    if (!list.length) resultHasMore.value = false
    searchError.value = false
  } catch (e) {
    if (seq !== searchSeq) return
    if (reset) {
      resultVideos.value = []
      resetColumns(resultCols, resultColScore)
      resultUsers.value = []
      searchError.value = true
    }
  } finally {
    if (seq === searchSeq) searchLoading.value = false
  }
}

function doSearch(word) {
  const kw = String(typeof word === 'string' ? word : inputValue.value || '').trim()
  if (!kw) return
  inputValue.value = kw
  // 从默认搜索页进入结果页时记一下默认页滚动位置，返回到默认页时恢复
  if (!searchedKeyword.value) savedDefaultScroll = defaultScrollEl.value?.scrollTop || 0
  searchedKeyword.value = kw
  activeTab.value = 'video'
  resetSearchData()
  searchSeq++
  inputEl.value?.blur()
  // 关键词同步进地址栏：从播放页返回 / 页面刷新后仍能恢复同一批搜索结果，而不是掉回猜你想看
  const currentKw = String(route.query.keyword || '').trim()
  if (currentKw !== kw) {
    // 从默认搜索页进关键词结果是压一层历史，保证结果页再点返回能回到默认搜索页，而不是直接掉回首页推荐
    const nav = { path: '/search', query: { keyword: kw } }
    if (currentKw) router.replace(nav).catch(() => {})
    else router.push(nav).catch(() => {})
  }
  runSearch(true)
}

function onInput() {
  if (!String(inputValue.value || '').trim()) resetToDefault()
}

function clearInput() {
  inputValue.value = ''
  resetToDefault()
  nextTick(() => inputEl.value?.focus())
}

function resetToDefault() {
  searchSeq++
  searchedKeyword.value = ''
  resetSearchData()
  if (route.query.keyword) router.replace({ path: '/search' }).catch(() => {})
  if (!defaultLoaded.value) loadDefault(true)
}

// 同组件从关键词结果页后退回默认搜索页时，route.query 变化不会触发 keep-alive 的 onActivated，需要在这里同步状态
watch(() => route.query.keyword, (raw) => {
  const kw = String(raw || '').trim()
  if (kw) {
    if (kw === searchedKeyword.value) return
    inputValue.value = kw
    doSearch(kw)
    return
  }
  if (!searchedKeyword.value) return
  inputValue.value = ''
  searchedKeyword.value = ''
  resetSearchData()
  if (!defaultLoaded.value) loadDefault(true)
  nextTick(() => {
    if (defaultScrollEl.value) defaultScrollEl.value.scrollTop = savedDefaultScroll
  })
})

function switchTab(tab) {
  if (activeTab.value === tab) return
  activeTab.value = tab
  resetSearchData()
  searchSeq++
  runSearch(true)
}

function onResultScroll() {
  const el = resultScrollEl.value
  if (!el || searchLoading.value || !resultHasMore.value || searchError.value) return
  if (el.scrollTop + el.clientHeight >= el.scrollHeight - 360) runSearch(false)
}

function goBack() {
  if (searchedKeyword.value) {
    const back = String(window.history.state?.back || '')
    // 正常从默认搜索页进入结果页：back 回默认搜索页；若上一页不是首页（如从播放页搜关键词进来），也按原路返回
    if (back && back !== '/') {
      router.back()
      return
    }
    // 直接打开结果页或上一页是首页时，先退回搜索默认页，不直接掉回首页推荐
    inputValue.value = ''
    resetToDefault()
    return
  }
  if (window.history.length > 1) router.back()
  else router.replace('/')
}

function lockAction() {
  if (!auth.isLogin) router.push({ name: 'login', query: { redirect: route.fullPath } })
  else router.push('/vip')
}
function gateAction() {
  lockAction()
}

function openVideo(item, fromSearch) {
  const list = fromSearch ? resultVideos.value : defaultItems.value
  const section = String(item.section || (fromSearch ? '' : 'feed')).trim()
  const queueItems = list.map(v => ({
    id: v.id,
    title: v.title,
    cover: v.cover,
    duration: v.duration,
    section: String(v.section || (fromSearch ? '' : 'feed')).trim(),
    authorId: Number(v.authorId || 0) || 0,
    authorName: v.authorName || '',
    authorAvatar: v.avatar || ''
  }))
  const startIndex = Math.max(0, list.findIndex(v => String(v.id) === String(item.id)))
  const source = fromSearch && searchedKeyword.value
    ? { type: 'search', keyword: searchedKeyword.value, page: resultPage.value || 1, hasMore: !!resultHasMore.value, limit: PAGE_LIMIT }
    : null
  // 注意：setPlayQueue 接收对象 { items, index, section }，直接传数组会导致队列被清空
  setPlayQueue({ items: queueItems, index: startIndex, section, detailSection: section, source })
  // 2026-12-25：按搜索结果的真实来源板块跳转（feed 走 /video/:id；short_video 走受控 section-video 详情），
  // 播放页据此套用该板块的矩阵试看秒数/拦截文案。
  const query = { section }
  if (fromSearch && searchedKeyword.value) query.keyword = searchedKeyword.value
  router.push({ path: `/play/${item.id}`, query })
}

function openUser(u) {
  router.push(`/user/${u.id}`)
}

onMounted(async () => {
  const initial = String(route.query.keyword || '').trim()
  if (initial) {
    inputValue.value = initial
    doSearch(initial)
  } else {
    nextTick(() => inputEl.value?.focus({ preventScroll: true }))
    loadDefault(true)
  }
  try {
    let raw = ''
    try { const st = JSON.parse(localStorage.getItem('sv_site_cache') || 'null'); raw = st?.hot_search_keywords || '' } catch (_) {}
    if (!raw) {
      const cfg = await siteApi.config()
      raw = cfg?.hot_search_keywords ?? cfg?.config?.hot_search_keywords ?? ''
    }
    const list = parseHot(raw)
    if (list.length) {
      hotKeywords.value = list
      try { localStorage.setItem(HOT_CACHE_KEY, list.join('\n')) } catch (_) {}
    }
  } catch (_) {} finally {
    hotLoading.value = false
  }
})

// 从播放页返回时保留猜你想看/搜索结果和滚动位置，不重新请求；从其他页面重新进入搜索才刷新
let leavingForPlay = false
let activatedOnce = false
// keep-alive 会把节点移出文档再挂回，浏览器会重置内部滚动容器的 scrollTop，需要自己记住再还原
let savedDefaultScroll = 0
let savedResultScroll = 0

onBeforeRouteLeave((to) => {
  const p = String(to?.path || '')
  leavingForPlay = p.startsWith('/play/') || p.startsWith('/video/') || p.startsWith('/section-video/')
  if (leavingForPlay) {
    savedDefaultScroll = defaultScrollEl.value?.scrollTop || 0
    savedResultScroll = resultScrollEl.value?.scrollTop || 0
  }
})

function restoreScroll() {
  const restore = () => {
    if (defaultScrollEl.value) defaultScrollEl.value.scrollTop = savedDefaultScroll
    if (resultScrollEl.value) resultScrollEl.value.scrollTop = savedResultScroll
  }
  nextTick(() => {
    restore()
    requestAnimationFrame(() => {
      restore()
      requestAnimationFrame(restore)
    })
  })
}

onDeactivated(() => {
  // 兜底：若未经过路由守卫，也按当前路径判断一次
  if (!leavingForPlay) {
    const path = String(router.currentRoute.value?.path || '')
    leavingForPlay = path.startsWith('/play/') || path.startsWith('/video/') || path.startsWith('/section-video/')
  }
})
onActivated(() => {
  if (!activatedOnce) { activatedOnce = true; return }
  if (leavingForPlay) {
    leavingForPlay = false
    restoreScroll()
    return
  }
  const initial = String(route.query.keyword || '').trim()
  if (initial) {
    inputValue.value = initial
    doSearch(initial)
  } else {
    inputValue.value = ''
    searchedKeyword.value = ''
    resetSearchData()
    savedDefaultScroll = 0
    savedResultScroll = 0
    if (defaultScrollEl.value) defaultScrollEl.value.scrollTop = 0
    loadDefault(true)
  }
})

onBeforeUnmount(() => {
  if (toastTimer) clearTimeout(toastTimer)
  defaultSeq++
  searchSeq++
})
</script>

<style scoped>
.search-page {
  flex: 1;
  width: 100%;
  min-width: 0;
  height: 100%;
  min-height: 0;
  display: flex;
  flex-direction: column;
  background: #151724;
  color: #F5F5F7;
  overflow: hidden;
}
.search-top {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  padding: 10px 10px 10px 6px;
  background: #151724;
}
.back-btn {
  width: 40px;
  height: 40px;
  margin-right: 4px;
  border: none;
  background: transparent;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  padding: 0;
  cursor: pointer;
}
.search-bar {
  flex: 1;
  min-width: 0;
  height: 36px;
  border-radius: 2px;
  background: rgba(58, 58, 70, 0.4);
  border: none;
  display: flex;
  align-items: center;
  overflow: hidden;
}
.search-icon {
  width: 22px;
  height: 22px;
  margin-left: 7px;
  flex-shrink: 0;
}
.search-input {
  flex: 1;
  min-width: 0;
  height: 100%;
  border: none;
  outline: none;
  background: transparent;
  color: #fff;
  font-size: 14px;
  padding: 0 7px;
  -webkit-appearance: none;
}
.search-input::placeholder { color: rgb(186, 186, 187); }
.search-input::-webkit-search-cancel-button { display: none; }
.clear-btn {
  width: 24px;
  height: 24px;
  margin-right: 8px;
  padding: 0;
  border: none;
  background: transparent;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  cursor: pointer;
}
.bar-action {
  margin-left: 15px;
  padding: 0;
  border: none;
  background: transparent;
  color: #FF2C55;
  font-size: 14px;
  font-weight: 400;
  flex-shrink: 0;
  cursor: pointer;
  white-space: nowrap;
}

.default-state,
.result-state {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.default-state {
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: none;
}
.default-state::-webkit-scrollbar,
.result-scroll::-webkit-scrollbar { display: none; }
.result-state { background: #151724; }

.header-block { padding: 4px 10px 2px; }
.section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.section-head h3,
.recommend-title {
  margin: 0;
  font-size: 16px;
  font-weight: 700;
  color: #F5F5F7;
  line-height: 22px;
}
.recommend-title { margin: 12px 0 2px; }
.recommend-title.first { margin-top: 8px; }
.history-list { margin-top: 4px; }
.history-row {
  display: flex;
  align-items: center;
  min-height: 50px;
}
.history-main {
  flex: 1;
  min-width: 0;
  height: 50px;
  display: flex;
  align-items: center;
  padding: 0;
  border: none;
  background: transparent;
  text-align: left;
  cursor: pointer;
}
.history-icon {
  width: 15px;
  height: 15px;
  margin-right: 10px;
  flex-shrink: 0;
}
.history-word {
  flex: 1;
  min-width: 0;
  font-size: 14px;
  color: #fff;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.history-del {
  width: 36px;
  height: 36px;
  margin-right: -8px;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: none;
  background: transparent;
  flex-shrink: 0;
  cursor: pointer;
}
.history-del img {
  width: 14px;
  height: 14px;
  display: block;
}
.history-expand {
  display: block;
  width: 100%;
  padding: 10px 0;
  border: none;
  background: transparent;
  text-align: center;
  font-size: 14px;
  color: rgb(186, 186, 187);
  cursor: pointer;
}
.keyword-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  margin-top: 8px;
}
.keyword-item {
  height: 36px;
  padding: 9px 12px;
  background: #202530;
  border: 1px solid #2C3444;
  border-radius: 12px;
  color: #B8B8C0;
  font-size: 13px;
  text-align: left;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  display: flex;
  align-items: center;
  cursor: pointer;
}
.keyword-placeholder {
  height: 36px;
  border-radius: 12px;
  background: #202530;
  border: 1px solid #2C3444;
  display: block;
}

.waterfall {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  padding: 8px 8px 16px;
}
.wf-col {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.wf-card {
  width: 100%;
  margin: 0;
  cursor: pointer;
  background: transparent;
}
.cover {
  position: relative;
  width: 100%;
  aspect-ratio: var(--ratio, 0.75);
  border-radius: 10px;
  overflow: hidden;
  background: #1B202A;
}
.cover img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.play-badge {
  position: absolute;
  top: 8px;
  right: 8px;
  width: 26px;
  height: 26px;
  border-radius: 50%;
  background: rgba(0, 0, 0, .4);
  display: flex;
  align-items: center;
  justify-content: center;
}
.play-badge svg { margin-left: 2px; }
.wf-title {
  margin: 8px 0 0;
  padding: 0 8px;
  font-size: 13.5px;
  line-height: 1.35;
  min-height: calc(13.5px * 1.35 * 2);
  color: #F5F5F7;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  word-break: break-word;
}
.wf-author {
  display: flex;
  align-items: center;
  margin-top: 6px;
  padding: 0 8px 9px;
}
.wf-author img,
.avatar-fallback {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  object-fit: cover;
  background: #2A3040;
  flex-shrink: 0;
}
.wf-name {
  margin-left: 6px;
  font-size: 12px;
  color: #B8B8C0;
  flex: 1;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.wf-like {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-size: 12px;
  color: #B8B8C0;
  flex-shrink: 0;
  margin-left: 6px;
}

.result-tabs {
  flex-shrink: 0;
  display: flex;
  height: 44px;
  background: #171B24;
  border-bottom: 1px solid rgba(44, 52, 68, .45);
}
.result-tab {
  position: relative;
  flex: 1;
  border: none;
  background: transparent;
  color: #B8B8C0;
  font-size: 15px;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  padding: 0;
}
.result-tab.active {
  color: #FF2C55;
  font-weight: 700;
}
.tab-indicator {
  position: absolute;
  bottom: 0;
  left: 50%;
  transform: translateX(-50%);
  width: 24px;
  height: 3px;
  border-radius: 3px;
  background: #FF2C55;
}
.result-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: none;
}
.result-waterfall { column-gap: 6px; padding: 8px 8px 16px; }

.user-list { padding: 0; }
.user-row {
  display: flex;
  align-items: center;
  padding: 12px 16px;
  cursor: pointer;
}
.user-avatar {
  width: 46px;
  height: 46px;
  border-radius: 50%;
  object-fit: cover;
  background: #202530;
  flex-shrink: 0;
  display: block;
}
.user-info { margin-left: 12px; min-width: 0; flex: 1; }
.user-name {
  font-size: 15px;
  font-weight: 700;
  color: #F5F5F7;
  line-height: 20px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.user-sub {
  margin-top: 4px;
  font-size: 12px;
  color: #B8B8C0;
  line-height: 17px;
}

.loading-row {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 22px 0;
}
.loading-row i {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #B8B8C0;
  animation: search-dot 1s infinite ease-in-out;
}
.loading-row i:last-child { animation-delay: .18s; }
@keyframes search-dot {
  0%, 80%, 100% { opacity: .3; transform: scale(.8); }
  40% { opacity: 1; transform: scale(1); }
}
.empty-state.lock-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
  padding: 48px 24px;
  text-align: center;
}
.empty-state.lock-state p {
  color: #E6E6EB;
  font-size: 14px;
  line-height: 1.6;
}
.empty-state.lock-state .lock-action {
  min-width: 132px;
  padding-left: 20px;
  padding-right: 20px;
}
.empty-state {
  padding: 64px 16px;
  text-align: center;
  color: #B8B8C0;
  font-size: 14px;
}
.empty-state p { margin: 0; }
.retry-btn {
  margin-top: 14px;
  padding: 8px 24px;
  border-radius: 18px;
  border: 1px solid #2C3444;
  background: #202530;
  color: #F5F5F7;
  font-size: 14px;
  cursor: pointer;
}
.search-toast {
  position: fixed;
  left: 50%;
  bottom: 96px;
  transform: translateX(-50%);
  z-index: 4000;
  max-width: 80vw;
  padding: 9px 16px;
  border-radius: 8px;
  background: rgba(20, 22, 30, .92);
  color: #fff;
  font-size: 13px;
  line-height: 18px;
  text-align: center;
  pointer-events: none;
}
</style>