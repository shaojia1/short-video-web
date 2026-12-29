<script setup>
import { computed, nextTick, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { creatorApi } from '@/api'
import { useAuthStore } from '@/stores/auth'
import { assetUrl } from '@/utils/request'
import { setPlayQueue } from '@/utils/playQueue'
import { formatCount } from '@/utils/format'
import { isCacheFresh, loadCreatorCache, patchCreatorCache } from '@/utils/creatorCache'
import SubHeader from '@/components/SubHeader.vue'
import AppIcon from '@/components/AppIcon.vue'
import CreatorBadge from '@/components/CreatorBadge.vue'
import CoinPricePicker from '@/components/CoinPricePicker.vue'

const router = useRouter()
const route = useRoute()
const auth = useAuthStore()
const uid = computed(() => String(auth.user?.id || '').trim())
const range = ref(defaultRange())
const overview = ref(null)
const overviewLoading = ref(false)
const overviewReady = ref(false)
const earnings = ref(null)
const creatorSettings = reactive({ coin_per_yuan: 100 })
const toastMsg = ref('')
let toastTimer = null
const scrollRef = ref(null)
const tabBarRef = ref(null)

function defaultRange() { return 7 }
function coinRate() {
  return Math.max(1, Number(creatorSettings.coin_per_yuan) || Number(earnings.value?.coin_per_yuan) || 100)
}

const tabs = [
  { key: 'works', label: '作品', empty: '还没有已发布的作品' },
  { key: 'private', label: '私密', empty: '还没有私密作品' },
  { key: 'audit', label: '待审核', empty: '没有待审核的作品' },
  { key: 'rejected', label: '未通过', empty: '没有未通过的作品' }
]
const active = ref(0)
const lists = reactive({ works: [], private: [], audit: [], rejected: [] })
const state = reactive({
  works: { loading: false, loaded: false, error: '', page: 0, hasMore: true },
  private: { loading: false, loaded: false, error: '', page: 0, hasMore: true },
  audit: { loading: false, loaded: false, error: '', page: 0, hasMore: true },
  rejected: { loading: false, loaded: false, error: '', page: 0, hasMore: true }
})

function toast(msg) {
  toastMsg.value = msg
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toastMsg.value = '' }, 2200)
}

const isCreator = computed(() => Number(overview.value?.is_creator) === 1)
const applyStatus = computed(() => Number(overview.value?.status ?? -1))
const profile = computed(() => {
  const cached = auth.user || {}
  const ov = overview.value?.profile || {}
  return { ...cached, ...ov, nickname: ov.nickname || cached.nickname || '', avatar: ov.avatar || cached.avatar || '' }
})
const totals = computed(() => overview.value?.totals || {})
const nickname = computed(() => profile.value.nickname || '…')
const avatar = computed(() => assetUrl(profile.value.avatar || ''))
const avatarLetter = computed(() => (nickname.value || '…').trim().slice(0, 1) || '…')

const pillText = computed(() => isCreator.value ? '创作者' : '未入驻')
const subText = computed(() => isCreator.value ? '欢迎回来，继续保持创作' : '点亮创作者标识，解锁更多权益')

const series = computed(() => Array.isArray(overview.value?.series) ? overview.value.series : [])
const metrics = computed(() => {
  const sum = (k) => series.value.reduce((a, p) => a + Number(p?.[k] || 0), 0)
  const c = overview.value?.compare || {}
  return [
    { label: '播放', value: sum('play'), rate: Number(c.play_rate || 0) },
    { label: '点赞', value: sum('like'), rate: Number(c.like_rate || 0) },
    { label: '评论', value: sum('comment'), rate: Number(c.comment_rate || 0) },
    { label: '涨粉', value: sum('fans'), rate: Number(c.fans_rate || 0) }
  ]
})

const earnDesc = computed(() => {
  const e = earnings.value || {}
  const unlocks = Number(e.unlock_count || 0)
  const coins = Number(e.coins || 0)
  const balance = e.balance ?? '0.00'
  return `${unlocks} 次解锁 · ${formatCount(coins)} 金币 · 余额 ¥${balance}`
})

function rateText(rate) {
  if (rate > 0.05) return `+${Math.abs(rate).toFixed(1)}%`
  if (rate < -0.05) return `-${Math.abs(rate).toFixed(1)}%`
  return '0%'
}
function rateClass(rate) {
  if (rate > 0.05) return 'up'
  if (rate < -0.05) return 'down'
  return 'flat'
}

const chart = computed(() => {
  const W = 300, H = 54, padTop = 6, padBottom = 6
  const chartH = H - padTop - padBottom
  const vals = series.value.map(p => Number(p?.play || 0))
  const baseY = H - padBottom
  if (vals.length < 2) {
    return { line: '', area: '', dot: null, flat: true, baseY, midY: padTop + chartH / 2 }
  }
  const max = Math.max(...vals)
  const min = Math.min(...vals)
  const span = max - min || 1
  const pts = vals.map((v, i) => ({
    x: (W * i) / (vals.length - 1),
    y: padTop + chartH * (1 - ((max === min ? 0.5 : (v - min) / span)))
  }))
  let d = `M ${pts[0].x.toFixed(2)} ${pts[0].y.toFixed(2)}`
  for (let i = 1; i < pts.length; i++) {
    const prev = pts[i - 1]
    const cur = pts[i]
    const midX = (prev.x + cur.x) / 2
    d += ` C ${midX.toFixed(2)} ${prev.y.toFixed(2)} ${midX.toFixed(2)} ${cur.y.toFixed(2)} ${cur.x.toFixed(2)} ${cur.y.toFixed(2)}`
  }
  const last = pts[pts.length - 1]
  const first = pts[0]
  const area = `${d} L ${last.x.toFixed(2)} ${baseY} L ${first.x.toFixed(2)} ${baseY} Z`
  return { line: d, area, dot: last, flat: false, baseY }
})

const applyCard = computed(() => {
  if (applyStatus.value === 1 || isCreator.value) {
    return { title: '已通过', desc: '审核已通过，你已成为创作者', btn: '', action: '' }
  }
  if (applyStatus.value === 0) {
    return { title: '审核中', desc: '申请审核中，请耐心等待', btn: '查看申请进度', action: 'progress' }
  }
  if (applyStatus.value === 2) {
    const r = String(overview.value?.remark || '').trim()
    return {
      title: '未通过',
      desc: r ? `上次申请未通过：${r}` : '提交联系方式与创作方向，审核通过后点亮标识',
      btn: '重新申请',
      action: 'apply'
    }
  }
  return { title: '申请成为创作者', desc: '提交联系方式与创作方向，审核通过后点亮标识', btn: '立即申请', action: 'apply' }
})

function onApplyBtn() {
  if (applyCard.value.action === 'apply') router.push('/creator/apply')
  else toast('申请审核中，请耐心等待')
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

async function loadOverview(nextRange = range.value, force = true) {
  if (overviewLoading.value) return
  overviewLoading.value = true
  try {
    const data = await creatorApi.overview(nextRange)
    if (uid.value) patchCreatorCache(uid.value, {
      overview: { range: nextRange, data, at: Date.now() }
    })
    if (nextRange === range.value) overview.value = data
    overviewReady.value = true
  } catch (e) {
    if (!overview.value) toast(e?.message || '加载失败，请重试')
  } finally {
    overviewLoading.value = false
    overviewReady.value = true
  }
}
function setRange(v) {
  if (range.value === v || overviewLoading.value) return
  range.value = v
  overview.value = { ...(overview.value || {}) }
  loadOverview(v)
}

async function loadEarnings(force = true) {
  try {
    const data = await creatorApi.earnings()
    earnings.value = data
    if (data && data.coin_per_yuan) creatorSettings.coin_per_yuan = Number(data.coin_per_yuan) || 100
    if (uid.value) patchCreatorCache(uid.value, {
      earnings: { data, at: Date.now() }
    })
  } catch (_) {}
}

async function loadSettings(force = true) {
  try {
    const data = await creatorApi.settings()
    if (data && data.coin_per_yuan) creatorSettings.coin_per_yuan = Math.max(1, Number(data.coin_per_yuan) || 100)
    if (uid.value) patchCreatorCache(uid.value, {
      settings: { data, at: Date.now() }
    })
  } catch (_) {}
}

function coverOf(row) {
  const list = Array.isArray(row?.cover_urls) ? row.cover_urls : []
  return assetUrl(row?.cover_url || row?.cover || list[0] || '')
}
function mapVideo(row) {
  return {
    id: row.id,
    title: row.title || '',
    cover: coverOf(row),
    audit: Number(row.audit_status ?? row.auditStatus ?? 1),
    kind: Number(row.kind || 1),
    kindText: row.kind_text || '',
    price: Number(row.price || 0),
    coinPrice: Number(row.coin_price ?? -1),
    chargeMode: Number(row.charge_mode ?? 1),
    chargeText: row.charge_text || (Number(row.charge_mode ?? 1) === 0 ? '会员免费' : '强制收费'),
    incomeYuan: row.income_yuan || '',
    reason: String(row.audit_reason || ''),
    duration: Number(row.duration || 0)
  }
}
async function loadTab(tab, reset = false, silent = false) {
  const st = state[tab]
  if (st.loading) return
  if (!reset && (!st.hasMore || !st.loaded)) return
  if (reset) {
    if (!silent) lists[tab] = []
    st.page = 0
    st.hasMore = true
    st.error = ''
    st.loaded = false
  }
  st.loading = true
  st.error = ''
  try {
    const res = await creatorApi.works({ tab, page: st.page + 1, limit: 30 })
    const rows = Array.isArray(res?.list) ? res.list : []
    const mapped = rows.map(mapVideo)
    if (reset && silent) lists[tab] = mapped
    else if (mapped.length) lists[tab].push(...mapped)
    st.page = Number(res?.page || (st.page + 1))
    st.hasMore = !!res?.has_more && rows.length > 0
    if (lists[tab].length && !silent) await waitImages(lists[tab].slice(0, 6).map((x) => x.cover))
    st.loaded = true
    if (st.page === 1 && uid.value) {
      patchCreatorCache(uid.value, {
        works: { tab, list: mapped, page: st.page, hasMore: st.hasMore, at: Date.now() }
      })
    }
  } catch (e) {
    if (!silent || !lists[tab].length) st.error = e?.message || '加载失败，请重试'
  } finally {
    st.loading = false
  }
}

function loadMore() {
  const tab = tabs[active.value].key
  const st = state[tab]
  if (st.loaded && st.hasMore && !st.loading) loadTab(tab, false)
}

async function selectTab(idx, scrollToTabs = false) {
  if (idx < 0 || idx >= tabs.length) return
  active.value = idx
  const tab = tabs[idx].key
  if (!state[tab].loaded) loadTab(tab, true)
  if (scrollToTabs) {
    await nextTick()
    const bar = tabBarRef.value
    const scroller = scrollRef.value
    if (bar && scroller) {
      const top = bar.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop
      if (scroller.scrollTop > top || scroller.scrollTop < top) {
        scroller.scrollTo({ top, behavior: 'auto' })
      }
    }
  }
}

function onScroll(e) {
  const el = e.target
  if (el.scrollHeight - el.scrollTop - el.clientHeight < 200) loadMore()
}

let touchStart = null
function onTouchStart(e) {
  const t = e.touches[0]
  touchStart = { x: t.clientX, y: t.clientY }
}
function onTouchEnd(e) {
  if (!touchStart) return
  const t = e.changedTouches[0]
  const dx = t.clientX - touchStart.x
  const dy = t.clientY - touchStart.y
  touchStart = null
  if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.3) {
    if (dx < 0 && active.value < tabs.length - 1) selectTab(active.value + 1, true)
    else if (dx > 0 && active.value > 0) selectTab(active.value - 1, true)
  }
}

function openVideo(v) {
  if (!v?.id) return
  const tabKey = tabs[active.value]?.key || 'works'
  if (tabKey === 'audit') {
    toast('作品正在审核中，通过后会进入「作品」')
    return
  }
  if (tabKey === 'rejected') {
    toast(v.reason ? ('未通过：' + v.reason) : '该作品未通过审核')
    return
  }
  if (Number(v.kind) === 2) {
    router.push('/resource/' + v.id)
    return
  }
  if (Number(v.kind) === 4) {
    router.push('/long-video/' + v.id)
    return
  }
  const list = (lists[tabKey] || []).filter(x => x && x.id && Number(x.kind || 1) === Number(v.kind || 1))
  const index = Math.max(0, list.findIndex(x => String(x.id) === String(v.id)))
  setPlayQueue({
    items: list.map(x => ({
      id: x.id,
      title: x.title || '',
      cover: x.cover || '',
      duration: Number(x.duration) || 0,
      section: ''
    })),
    index,
    section: '',
    detailSection: ''
  })
  router.push('/play/' + v.id)
}

/* ---------------- 收益流水 ---------------- */
const ledger = reactive({
  open: false, list: [], page: 0, hasMore: true, total: 0,
  loading: false, loaded: false, error: ''
})
async function loadLedger(reset = false) {
  if (ledger.loading) return
  if (!reset && (!ledger.hasMore || !ledger.loaded)) return
  if (reset) {
    ledger.list = []
    ledger.page = 0
    ledger.hasMore = true
    ledger.loaded = false
    ledger.error = ''
  }
  ledger.loading = true
  try {
    const res = await creatorApi.income({ page: ledger.page + 1, limit: 20 })
    const rows = Array.isArray(res?.list) ? res.list : []
    if (rows.length) ledger.list.push(...rows)
    ledger.page = Number(res?.page || (ledger.page + 1))
    ledger.total = Number(res?.total || ledger.list.length)
    ledger.hasMore = !!res?.has_more && rows.length > 0
    ledger.loaded = true
  } catch (e) {
    ledger.error = e?.message || '加载失败，请重试'
  } finally {
    ledger.loading = false
  }
}
function openLedger() {
  ledger.open = true
  if (!ledger.loaded) loadLedger(true)
}
function closeLedger() { ledger.open = false }

/* ---------------- 修改已发布作品金币/收费模式 ---------------- */
const editSheet = reactive({
  open: false, id: 0, title: '', coin_price: '0', charge_mode: '0',
  saving: false, error: ''
})
function openEdit(v) {
  if (!v?.id) return
  editSheet.open = true
  editSheet.id = Number(v.id)
  editSheet.title = v.title || ''
  editSheet.coin_price = String(v.coinPrice >= 0 ? v.coinPrice : v.price)
  editSheet.charge_mode = Number(v.chargeMode) === 1 ? '1' : '0'
  editSheet.saving = false
  editSheet.error = ''
}
function closeEdit() {
  if (editSheet.saving) return
  editSheet.open = false
}
function applyVideoPatch(id, data) {
  Object.keys(lists).forEach((k) => {
    lists[k].forEach((item) => {
      if (String(item.id) !== String(id)) return
      item.coinPrice = Number(data.coin_price)
      item.chargeMode = Number(data.charge_mode)
      item.chargeText = data.charge_text || (Number(data.charge_mode) === 0 ? '会员免费' : '强制收费')
      item.price = Number(data.price || 0)
      item.incomeYuan = data.income_yuan || ''
    })
  })
}
async function saveEdit() {
  if (editSheet.saving) return
  const raw = String(editSheet.coin_price ?? '').trim()
  if (!/^\d+$/.test(raw)) { editSheet.error = '金币价格必须为不小于 0 的整数'; return }
  const price = Number(raw)
  if (price > 100000) { editSheet.error = '金币价格范围 0 ~ 100000（0 为免费）'; return }
  editSheet.saving = true
  editSheet.error = ''
  try {
    const res = await creatorApi.updateVideo({
      id: editSheet.id,
      coin_price: price,
      charge_mode: Number(editSheet.charge_mode)
    })
    applyVideoPatch(editSheet.id, res || { coin_price: price, charge_mode: Number(editSheet.charge_mode), price })
    // 只回写当前作品列表缓存，其余缓存（概览/收益/设置）继续复用
    if (uid.value) {
      const tab = tabs[active.value]?.key || 'works'
      patchCreatorCache(uid.value, {
        works: { tab, list: lists[tab], page: state[tab].page || 1, hasMore: state[tab].hasMore, at: Date.now() }
      })
    }
    editSheet.open = false
    toast('已保存')
  } catch (e) {
    editSheet.error = e?.message || '保存失败，请稍后重试'
  } finally {
    editSheet.saving = false
  }
}

onMounted(async () => {
  // 1) 先读缓存秒显（overview / earnings / settings / 当前 tab 第一页作品）
  const cache = loadCreatorCache(uid.value)
  if (cache.overview?.data) {
    overview.value = cache.overview.data
    range.value = Number(cache.overview.range) === 30 ? 30 : 7
    overviewReady.value = true
  }
  if (cache.earnings?.data) earnings.value = cache.earnings.data
  if (cache.settings?.data?.coin_per_yuan) creatorSettings.coin_per_yuan = Math.max(1, Number(cache.settings.data.coin_per_yuan) || 100)

  const queryTab = String(route.query.tab || '')
  const idx = tabs.findIndex(t => t.key === queryTab)
  if (idx > 0) active.value = idx
  const tab = tabs[active.value].key
  if (cache.works?.tab === tab && Array.isArray(cache.works.list)) {
    lists[tab] = cache.works.list
    state[tab].page = Number(cache.works.page || 1)
    state[tab].hasMore = !!cache.works.hasMore
    state[tab].loaded = true
    if (!isCacheFresh(cache.works, 'works')) loadTab(tab, true, true)
  } else {
    loadTab(tab, true)
  }

  // 2) 缓存新鲜则不重复请求；过期才后台静默刷新
  const tasks = []
  if (!cache.overview?.data || !isCacheFresh(cache.overview, 'overview')) tasks.push(loadOverview(range.value))
  if (!cache.earnings?.data || !isCacheFresh(cache.earnings, 'earnings')) tasks.push(loadEarnings())
  if (!cache.settings?.data || !isCacheFresh(cache.settings, 'settings')) tasks.push(loadSettings())
  await Promise.allSettled(tasks)
  // 缓存命中时补充一次 settings（若缓存缺比例）
  if (!creatorSettings.coin_per_yuan) loadSettings()
})
</script>

<template>
  <div class="creator-page">
    <SubHeader title="创作者中心" variant="plain" />

    <div ref="scrollRef" class="creator-scroll" @scroll.passive="onScroll">
      <div class="creator-inner">
        <div class="hero-card">
          <div class="hero-top">
            <div class="hero-avatar">
              <img v-if="avatar" :src="avatar" alt="" />
              <span v-else class="avatar-letter">{{ avatarLetter }}</span>
            </div>
            <div class="hero-info">
              <div class="hero-name-row">
                <span class="hero-name">{{ nickname }}</span>
                <CreatorBadge v-if="isCreator" :size="18" />
                <span v-else class="identity-pill">{{ pillText }}</span>
              </div>
              <div class="hero-sub">{{ subText }}</div>
            </div>
            <button class="home-entry" type="button" @click="router.push('/profile')">主页</button>
          </div>
          <div class="hero-stats">
            <div class="h-stat">
              <div class="h-val"><span v-if="!overviewReady" class="sk-inline"></span><template v-else>{{ formatCount(totals.video_count || 0) }}</template></div>
              <div class="h-label">作品</div>
            </div>
            <div class="h-stat">
              <div class="h-val"><span v-if="!overviewReady" class="sk-inline"></span><template v-else>{{ formatCount(totals.like_count || 0) }}</template></div>
              <div class="h-label">获赞</div>
            </div>
            <div class="h-stat">
              <div class="h-val"><span v-if="!overviewReady" class="sk-inline"></span><template v-else>{{ formatCount(totals.fans_count || 0) }}</template></div>
              <div class="h-label">粉丝</div>
            </div>
          </div>
        </div>

        <div v-if="isCreator" class="quick-row">
          <button class="quick-card primary" type="button" @click="router.push('/creator/upload')">
            <AppIcon name="ic_benefit_video" :size="20" color="#fff" />
            <span>上传视频</span>
          </button>
          <button class="quick-card" type="button" @click="selectTab(0, true)">
            <AppIcon name="ic_grid_creator" :size="20" color="#F5F5F7" />
            <span>我的作品</span>
          </button>
          <button class="quick-card" type="button" @click="router.push('/wallet')">
            <AppIcon name="ic_benefit_coin" :size="20" color="#F5F5F7" />
            <span>我的钱包</span>
          </button>
        </div>

        <div v-if="isCreator" class="cc-card earn-card" role="button" tabindex="0" @click="openLedger">
          <span class="earn-icon"><AppIcon name="ic_benefit_coin" :size="20" color="#FFC24B" /></span>
          <div class="earn-main">
            <div class="earn-row">
              <span class="earn-title">创作收益</span>
              <span class="earn-badge">余额 · 流水 ›</span>
            </div>
            <div class="earn-desc">{{ earnDesc }}</div>
          </div>
          <span class="earn-amount">¥{{ earnings?.amount || '0.00' }}</span>
        </div>

        <div v-if="!isCreator" class="quick-row">
          <button class="quick-card" type="button" @click="router.push('/list/likes')">
            <AppIcon name="ic_grid_like" :size="20" color="#F5F5F7" />
            <span>我喜欢的</span>
          </button>
          <button class="quick-card" type="button" @click="router.push('/list/favorites')">
            <AppIcon name="ic_grid_star" :size="20" color="#F5F5F7" />
            <span>我收藏的</span>
          </button>
          <button class="quick-card" type="button" @click="router.push('/creator/apply')">
            <AppIcon name="ic_grid_creator" :size="20" color="#F5F5F7" />
            <span>创作申请</span>
          </button>
        </div>

        <div class="cc-card data-card">
          <div class="data-head">
            <div class="data-title">数据概览</div>
            <div class="seg">
              <button class="seg-btn" :class="{ on: range === 7 }" type="button" @click="setRange(7)">近7天</button>
              <button class="seg-btn" :class="{ on: range === 30 }" type="button" @click="setRange(30)">近30天</button>
            </div>
          </div>
          <div class="data-body" :class="{ dim: overviewLoading && overviewReady }">
            <Transition name="sv-fade">
              <div v-if="!overviewReady" class="cc-data-sk sv-sk-panel" aria-hidden="true">
                <div class="sk-metrics">
                  <span v-for="n in 4" :key="n" class="sk-metric"><i class="v"></i><i class="l"></i></span>
                </div>
                <span class="sk-chart"></span>
              </div>
            </Transition>
            <div class="metrics">
              <div v-for="m in metrics" :key="m.label" class="metric">
                <div class="metric-val">{{ formatCount(m.value) }}</div>
                <div class="metric-sub">
                  <span class="metric-label">{{ m.label }}</span>
                  <span class="metric-rate" :class="rateClass(m.rate)">{{ rateText(m.rate) }}</span>
                </div>
              </div>
            </div>
            <svg class="spark" viewBox="0 0 300 54" preserveAspectRatio="none" aria-hidden="true">
              <defs>
                <linearGradient id="ccTrendFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stop-color="#FF5C8A" stop-opacity=".4" />
                  <stop offset="100%" stop-color="#FF5C8A" stop-opacity="0" />
                </linearGradient>
              </defs>
              <line x1="0" :y1="chart.baseY" x2="300" :y2="chart.baseY" stroke="#252C39" stroke-width="1" />
              <template v-if="chart.flat">
                <line x1="0" :y1="chart.midY" x2="300" :y2="chart.midY" stroke="#FF2C55" stroke-opacity=".24" stroke-width="2" stroke-linecap="round" />
              </template>
              <template v-else>
                <path :d="chart.area" fill="url(#ccTrendFill)" />
                <path :d="chart.line" fill="none" stroke="#FF2C55" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
                <template v-if="chart.dot">
                  <circle :cx="chart.dot.x" :cy="chart.dot.y" r="5" fill="#FF2C55" fill-opacity=".27" />
                  <circle :cx="chart.dot.x" :cy="chart.dot.y" r="2.6" fill="#FF2C55" />
                </template>
              </template>
            </svg>
          </div>
        </div>

        <div v-if="!isCreator" class="cc-card apply-card">
          <div class="apply-title">{{ applyCard.title }}</div>
          <div class="apply-desc">{{ applyCard.desc }}</div>
          <button v-if="applyCard.btn" class="apply-btn" type="button" @click="onApplyBtn">{{ applyCard.btn }}</button>
        </div>

        <div class="cc-card benefit-card">
          <div class="benefit-title">创作者权益</div>
          <div class="benefit-row">
            <div class="benefit-item"><AppIcon name="ic_cc_v" :size="14" colorful /><span>专属创作者标识</span></div>
            <div class="benefit-item"><AppIcon name="ic_cc_v" :size="14" colorful /><span>作品优先审核</span></div>
            <div class="benefit-item"><AppIcon name="ic_cc_v" :size="14" colorful /><span>专属活动资格</span></div>
          </div>
        </div>
      </div>

      <div ref="tabBarRef" class="creator-tabs">
        <button
          v-for="(t, i) in tabs"
          :key="t.key"
          class="ctab"
          :class="{ active: active === i }"
          type="button"
          @click="selectTab(i, true)"
        >
          <span class="ctab-text">{{ t.label }}</span>
          <span class="ctab-ind"></span>
        </button>
      </div>
      <div class="tabs-line"></div>

      <div class="pane" @touchstart.passive="onTouchStart" @touchend.passive="onTouchEnd">
        <Transition name="sv-fade">
          <div
            v-if="!state[tabs[active].key].loaded && !state[tabs[active].key].error && !lists[tabs[active].key].length"
            class="cc-pane-sk sv-sk-panel"
            aria-hidden="true"
          >
            <div class="cover-grid">
              <span v-for="n in 9" :key="n" class="sk-cell"></span>
            </div>
          </div>
        </Transition>
        <template v-if="state[tabs[active].key].error && !lists[tabs[active].key].length">
          <div class="pane-state">
            <div class="state-text">{{ state[tabs[active].key].error }}</div>
            <button class="retry-btn" type="button" @click="loadTab(tabs[active].key, true)">重试</button>
          </div>
        </template>
        <template v-else-if="lists[tabs[active].key].length">
          <div class="cover-grid">
            <button v-for="(v, i) in lists[tabs[active].key]" :key="v.id" class="cover-cell" type="button" @click="openVideo(v)">
              <img v-if="v.cover" :src="v.cover" :loading="i < 6 ? 'eager' : 'lazy'" alt="" />
              <span v-if="v.audit === 0" class="cover-badge pending">审核中</span>
              <span v-else-if="v.audit === 2" class="cover-badge rejected">未通过</span>
              <span v-else-if="v.kind === 2" class="cover-badge kind">资源</span>
              <span v-if="v.audit === 1" class="cover-price" :class="{ free: v.price <= 0 }">
                <b>{{ v.price > 0 ? (v.price + ' 金币') : '免费' }}</b>
                <i v-if="v.price > 0">{{ v.chargeText }}</i>
              </span>
              <button
                v-if="tabs[active].key === 'works' && v.audit === 1"
                class="cover-edit"
                type="button"
                @click.stop="openEdit(v)"
              >改价</button>
            </button>
          </div>
          <div v-if="state[tabs[active].key].loading" class="load-more"><div class="two-dot small"><i></i><i></i></div></div>
        </template>
        <template v-else-if="state[tabs[active].key].loaded">
          <div class="pane-state">
            <div class="state-text">{{ tabs[active].empty }}</div>
            <div v-if="active === 2 || active === 3" class="state-hint">审核由后台处理，通过后自动进入「作品」</div>
          </div>
        </template>
      </div>
      <div class="bottom-space"></div>
    </div>

    <!-- 收益流水 -->
    <div v-if="ledger.open" class="cc-sheet-mask" @click.self="closeLedger">
      <div class="cc-sheet">
        <div class="cc-sheet-head">
          <div>
            <div class="cc-sheet-title">收益流水</div>
            <div class="cc-sheet-sub">累计 {{ earnings?.coins || 0 }} 金币 · ¥{{ earnings?.amount || '0.00' }}（{{ coinRate() }} 金币 = 1 元）</div>
          </div>
          <button class="cc-sheet-close" type="button" @click="closeLedger">×</button>
        </div>
        <div class="cc-sheet-body">
          <div v-if="ledger.loading && !ledger.list.length" class="ledger-state">加载中…</div>
          <div v-else-if="ledger.error && !ledger.list.length" class="ledger-state">
            <span>{{ ledger.error }}</span>
            <button class="retry-btn" type="button" @click="loadLedger(true)">重试</button>
          </div>
          <div v-else-if="!ledger.list.length && ledger.loaded" class="ledger-state">还没有收益记录，作品被他人用金币解锁后会显示在这里</div>
          <div v-for="item in ledger.list" :key="item.id" class="ledger-row">
            <div class="ledger-main">
              <div class="ledger-video">{{ item.video_title || ('视频 #' + item.video_id) }}</div>
              <div class="ledger-time">{{ item.create_time || '' }} · {{ item.rate || coinRate() }} 金币/元</div>
            </div>
            <div class="ledger-amount">
              <b>¥{{ item.amount }}</b>
              <span>{{ item.coins }} 金币</span>
            </div>
          </div>
          <button v-if="ledger.list.length && ledger.hasMore" class="ledger-more" type="button" :disabled="ledger.loading" @click="loadLedger(false)">
            {{ ledger.loading ? '加载中…' : '加载更多' }}
          </button>
          <div v-else-if="ledger.list.length" class="ledger-end">共 {{ ledger.total || ledger.list.length }} 条记录</div>
        </div>
      </div>
    </div>

    <!-- 修改已发布作品金币/收费模式 -->
    <div v-if="editSheet.open" class="cc-sheet-mask" @click.self="closeEdit">
      <div class="cc-sheet cc-edit-sheet">
        <div class="cc-sheet-head">
          <div>
            <div class="cc-sheet-title">修改作品收费</div>
            <div class="cc-sheet-sub">{{ editSheet.title }}</div>
          </div>
          <button class="cc-sheet-close" type="button" :disabled="editSheet.saving" @click="closeEdit">×</button>
        </div>
        <div class="cc-sheet-body">
          <CoinPricePicker
            v-model="editSheet.coin_price"
            :coin-per-yuan="coinRate()"
            :max="100000"
            :disabled="editSheet.saving"
            title="观看金币"
            note="其他用户每解锁一次，金币会按上方比例折算进你的余额"
          />

          <div class="edit-label">收费模式</div>
          <div class="charge-row">
            <button type="button" class="charge-option" :class="{ active: editSheet.charge_mode === '0' }" :disabled="editSheet.saving" @click="editSheet.charge_mode = '0'">
              <span class="charge-name">会员免费</span>
              <span class="charge-desc">会员观看免费，非会员按金币价支付</span>
            </button>
            <button type="button" class="charge-option" :class="{ active: editSheet.charge_mode === '1' }" :disabled="editSheet.saving" @click="editSheet.charge_mode = '1'">
              <span class="charge-name">强制收费</span>
              <span class="charge-desc">即使是会员，观看也要支付金币</span>
            </button>
          </div>
          <div v-if="editSheet.error" class="edit-error">{{ editSheet.error }}</div>
          <button class="main-btn edit-save" type="button" :disabled="editSheet.saving" @click="saveEdit">
            {{ editSheet.saving ? '保存中…' : '保存修改' }}
          </button>
        </div>
      </div>
    </div>

    <div v-if="toastMsg" class="toast">{{ toastMsg }}</div>
  </div>
</template>

<style scoped>
.creator-page {
  position: relative;
  flex: 1;
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  background: #171B24;
  overflow: hidden;
  color: #F5F5F7;
}
.creator-scroll {
  flex: 1;
  overflow-y: auto;
  overflow-x: hidden;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: none;
}
.creator-scroll::-webkit-scrollbar { display: none; }
.creator-inner { padding: 0 10px; }

.hero-card {
  padding: 16px 16px 14px;
  border-radius: 20px;
  border: 1px solid rgba(255,194,75,.22);
  background: linear-gradient(135deg, #241A22 0%, #2F1C27 100%);
}
.hero-top { display: flex; align-items: center; }
.hero-avatar {
  width: 56px; height: 56px; flex-shrink: 0; border-radius: 50%;
  border: 2px solid #fff; background: #2B3342; overflow: hidden;
  display: flex; align-items: center; justify-content: center;
}
.hero-avatar img { width: 100%; height: 100%; object-fit: cover; display: block; }
.avatar-letter { font-size: 22px; font-weight: 700; color: #fff; }
.hero-info { flex: 1; min-width: 0; margin-left: 12px; }
.hero-name-row { display: flex; align-items: center; min-width: 0; }
.hero-name { max-width: 130px; font-size: 18px; font-weight: 700; color: #F5F5F7; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.hero-name-row :deep(.app-icon-img) { margin-left: 5px; flex-shrink: 0; }
.identity-pill {
  flex-shrink: 0; margin-left: 8px; padding: 2px 8px; border-radius: 999px;
  background: #FFFFFF1A; color: #B8B8C0; font-size: 10px; font-weight: 700; line-height: 1.35;
}
.identity-pill.gold { background: #FFC24B33; color: #FFC24B; }
.hero-sub { margin-top: 5px; font-size: 11px; color: #B8B8C0; line-height: 1.3; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.home-entry { flex-shrink: 0; padding: 6px 8px 6px 8px; border: 0; background: transparent; color: #B8B8C0; font-size: 11px; cursor: pointer; }
.hero-stats { display: flex; margin-top: 14px; }
.h-stat { flex: 1; text-align: center; }
.h-val { font-size: 17px; font-weight: 700; color: #F5F5F7; line-height: 1.25; }
.sk-inline { display: inline-block; width: 28px; height: 13px; border-radius: 7px; background: #342A32; vertical-align: middle; }
.h-label { margin-top: 2px; font-size: 10px; color: #B8B8C0; line-height: 1.2; }

.quick-row { display: flex; gap: 8px; margin-top: 12px; }
.quick-card {
  flex: 1; min-width: 0; display: flex; align-items: center; padding: 12px;
  border-radius: 16px; border: 1px solid rgba(255,255,255,.1); background: #1C1C22;
  color: #F5F5F7; font-size: 12px; cursor: pointer; white-space: nowrap;
}
.quick-card span { margin-left: 7px; overflow: hidden; text-overflow: ellipsis; }

.cc-card { border-radius: 16px; border: 1px solid rgba(255,255,255,.1); background: #1C1C22; }

.data-card { margin-top: 12px; padding: 14px 14px 10px; }
.data-body { position: relative; transition: opacity .15s; }
.data-body.dim { opacity: .55; }
.cc-data-sk { background: #1C1C22; overflow: hidden; z-index: 2; }
.data-head { display: flex; align-items: center; justify-content: space-between; }
.data-title { font-size: 14px; font-weight: 700; color: #F5F5F7; }
.seg { display: flex; padding: 2px; border-radius: 999px; background: #FFFFFF1A; }
.seg-btn { padding: 4px 10px; border: 0; border-radius: 999px; background: transparent; color: #B8B8C0; font-size: 10px; line-height: 1.3; cursor: pointer; }
.seg-btn.on { background: #1C1C22; color: #F5F5F7; font-weight: 700; }
.metrics { display: flex; margin-top: 14px; transition: opacity .15s; }
.metrics.dim { opacity: .55; }
.cc-data-sk .sk-metrics { display: flex; margin-top: 14px; }
.sk-metric { flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: center; }
.sk-metric .v { display: block; width: 30px; height: 14px; border-radius: 7px; background: #2A2A33; }
.sk-metric .l { display: block; width: 36px; height: 9px; border-radius: 5px; margin-top: 7px; background: #2A2A33; opacity: .72; }
.cc-data-sk .sk-chart { display: block; width: 100%; height: 54px; margin-top: 12px; border-radius: 8px; background: #25252E; }
.metric { flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: center; }
.metric-val { font-size: 16px; font-weight: 700; color: #F5F5F7; line-height: 1.25; }
.metric-sub { display: flex; align-items: center; margin-top: 2px; white-space: nowrap; }
.metric-label { font-size: 10px; color: #B8B8C0; line-height: 1.2; }
.metric-rate { margin-left: 4px; font-size: 9px; line-height: 1.2; }
.metric-rate.up { color: #FF2C55; }
.metric-rate.down { color: #B8B8C0; }
.metric-rate.flat { color: #7A7A85; }
.spark { display: block; width: 100%; height: 54px; margin-top: 10px; }

.earn-card { width: 100%; margin-top: 12px; padding: 14px; display: flex; align-items: center; text-align: left; color: inherit; cursor: pointer; }
.earn-icon { width: 40px; height: 40px; flex-shrink: 0; border-radius: 50%; background: #FFC24B33; display: inline-flex; align-items: center; justify-content: center; }
.earn-main { flex: 1; min-width: 0; margin-left: 12px; display: flex; flex-direction: column; }
.earn-row { display: flex; align-items: center; }
.earn-title { font-size: 14px; font-weight: 700; color: #F5F5F7; line-height: 1.25; }
.earn-badge { margin-left: 6px; padding: 1px 7px; border-radius: 999px; background: #FFC24B33; color: #FFC24B; font-size: 9px; font-weight: 700; line-height: 1.4; }
.earn-desc { margin-top: 3px; font-size: 10px; color: #B8B8C0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.earn-amount { flex-shrink: 0; margin-left: 8px; font-size: 16px; font-weight: 700; color: #FFC24B; }
.earn-unit { flex-shrink: 0; margin-left: 2px; font-size: 10px; color: #B8B8C0; }
.earn-arrow { flex-shrink: 0; margin-left: 6px; transform: rotate(180deg); opacity: .4; }

.apply-card { margin-top: 12px; padding: 14px; }
.apply-title { font-size: 14px; font-weight: 700; color: #F5F5F7; line-height: 1.3; }
.apply-desc { margin-top: 4px; font-size: 11px; color: #B8B8C0; line-height: 1.5; }
.apply-btn {
  width: 100%; height: 38px; margin-top: 12px; border: 0; border-radius: 999px;
  background: linear-gradient(90deg, #FF2C55 0%, #D91F45 100%);
  color: #fff; font-size: 13px; font-weight: 700; cursor: pointer;
}

.benefit-card { margin-top: 12px; margin-bottom: 10px; padding: 12px 14px; }
.benefit-title { font-size: 13px; font-weight: 700; color: #F5F5F7; line-height: 1.3; }
.benefit-row { display: flex; align-items: center; margin-top: 10px; }
.benefit-item { flex: 1; min-width: 0; display: flex; align-items: center; gap: 5px; font-size: 10px; color: #B8B8C0; white-space: nowrap; }

.creator-tabs {
  position: sticky; top: 0; z-index: 5;
  display: flex; padding: 0 8px; background: #171B24;
}
.ctab { flex: 1; min-width: 0; height: 46px; border: 0; background: transparent; position: relative; display: flex; align-items: center; justify-content: center; cursor: pointer; padding: 0; }
.ctab-text { font-size: 15px; color: #7A7A85; line-height: 1.2; }
.ctab.active .ctab-text { color: #F5F5F7; font-weight: 700; }
.ctab-ind { position: absolute; left: 50%; bottom: 5px; width: 24px; height: 3px; margin-left: -12px; border-radius: 1.5px; background: transparent; }
.ctab.active .ctab-ind { background: #FF2C55; }
.tabs-line { height: 0.5px; background: #252C39; }

.pane { position: relative; min-height: 300px; }
.cc-pane-sk { background: #171B24; overflow: hidden; }
.cc-pane-sk .cover-grid { padding: 10px 10px 16px; }
.cc-pane-sk .sk-cell { display: block; width: 100%; aspect-ratio: 3 / 4; border-radius: 1px; background: #202530; }
.cover-grid {
  display: grid; grid-template-columns: repeat(3, 1fr);
  gap: 1px; padding: 10px 10px 16px;
}
.cover-cell {
  position: relative; aspect-ratio: 3 / 4; border: 0; padding: 0; margin: 0;
  border-radius: 1px; background: #202530; overflow: hidden; cursor: pointer;
}
.cover-cell img { width: 100%; height: 100%; object-fit: cover; display: block; }

.pane-state { min-height: 260px; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 32px; text-align: center; }
.state-text { font-size: 14px; color: #B8B8C0; line-height: 1.4; }
.state-hint { margin-top: 6px; font-size: 12px; color: #7A7A85; line-height: 1.4; }
.retry-btn { margin-top: 16px; height: 44px; padding: 0 28px; border-radius: 999px; border: 0; background: #FF2C55; color: #fff; font-size: 13px; cursor: pointer; }
.load-more { display: flex; justify-content: center; padding-bottom: 12px; }
.two-dot { display: flex; gap: 8px; align-items: center; height: 20px; }
.two-dot i { width: 8px; height: 8px; border-radius: 50%; background: #FF2C55; animation: ccBounce 1s infinite ease-in-out; }
.two-dot i:last-child { animation-delay: .15s; background: #F5F5F7; }
.two-dot.small i { width: 6px; height: 6px; }
@keyframes ccBounce { 0%, 80%, 100% { transform: translateY(0); opacity: .45; } 40% { transform: translateY(-7px); opacity: 1; } }
.bottom-space { height: 16px; }
.toast {
  position: absolute; left: 50%; bottom: 36px; transform: translateX(-50%);
  max-width: 80%; padding: 10px 16px; border-radius: 10px;
  background: rgba(0,0,0,.82); color: #fff; font-size: 13px; z-index: 95; text-align: center;
}

/* 创作者中心新增：主操作卡 / 收益卡 / 作品角标 */
.quick-card.primary {
  border-color: rgba(255,44,85,.55);
  background: linear-gradient(135deg, #FF2C55 0%, #D91F45 100%);
  color: #fff;
  font-weight: 700;
}
.earn-card { cursor: pointer; }
.cover-badge {
  position: absolute; left: 6px; top: 6px; padding: 2px 6px; border-radius: 6px;
  font-size: 10px; line-height: 1.4; font-weight: 600; color: #fff;
  background: rgba(0,0,0,.62); backdrop-filter: blur(4px);
}
.cover-badge.pending { background: rgba(255,168,26,.9); }
.cover-badge.rejected { background: rgba(255,44,85,.9); }
.cover-badge.kind { background: rgba(86,140,255,.9); left: auto; right: 6px; }
.cover-price {
  position: absolute; right: 5px; bottom: 5px; padding: 2px 6px; border-radius: 6px;
  display: flex; flex-direction: column; align-items: flex-end;
  font-size: 10px; line-height: 1.3; font-weight: 700; color: #FFC24B;
  background: rgba(0,0,0,.68);
}
.cover-price b { font-weight: 700; }
.cover-price i { font-style: normal; font-size: 9px; font-weight: 500; color: rgba(255,255,255,.82); }
.cover-price.free { color: #3ddc97; }
.cover-edit {
  position: absolute; left: 5px; bottom: 5px; height: 24px; padding: 0 8px;
  border: 0; border-radius: 999px; background: rgba(0,0,0,.68);
  color: #fff; font-size: 10px; font-weight: 600; cursor: pointer;
}

.cc-sheet-mask {
  position: absolute; inset: 0; z-index: 80;
  background: rgba(0,0,0,.55);
  display: flex; align-items: flex-end; justify-content: center;
}
.cc-sheet {
  width: 100%; max-height: 78%; display: flex; flex-direction: column;
  border-radius: 20px 20px 0 0; background: #1C1C22;
  border-top: 1px solid rgba(255,255,255,.1);
  box-shadow: 0 -12px 36px rgba(0,0,0,.35);
  animation: ccSheetUp .22s ease-out;
}
@keyframes ccSheetUp { from { transform: translateY(24px); opacity: .4; } to { transform: translateY(0); opacity: 1; } }
.cc-sheet-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; padding: 16px 16px 10px; }
.cc-sheet-title { font-size: 16px; font-weight: 700; color: #F5F5F7; }
.cc-sheet-sub { margin-top: 4px; font-size: 11px; color: #9A9AA4; line-height: 1.45; word-break: break-all; }
.cc-sheet-close { flex-shrink: 0; width: 28px; height: 28px; border: 0; border-radius: 50%; background: rgba(255,255,255,.1); color: #D8D8DE; font-size: 18px; line-height: 1; cursor: pointer; }
.cc-sheet-body { flex: 1; overflow-y: auto; padding: 4px 16px 22px; -webkit-overflow-scrolling: touch; }

.ledger-state { padding: 30px 10px; text-align: center; font-size: 12.5px; color: #9A9AA4; line-height: 1.6; }
.ledger-row { display: flex; align-items: center; gap: 10px; padding: 11px 0; border-bottom: 1px solid rgba(255,255,255,.07); }
.ledger-main { flex: 1; min-width: 0; }
.ledger-video { font-size: 13px; color: #F5F5F7; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ledger-time { margin-top: 3px; font-size: 10.5px; color: #8E8E98; }
.ledger-amount { flex-shrink: 0; display: flex; flex-direction: column; align-items: flex-end; }
.ledger-amount b { font-size: 14px; color: #3ddc97; }
.ledger-amount span { margin-top: 2px; font-size: 10px; color: #FFC24B; }
.ledger-more { display: block; width: 100%; height: 38px; margin-top: 12px; border-radius: 999px; border: 1px solid rgba(255,255,255,.14); background: transparent; color: #D8D8DE; font-size: 12px; cursor: pointer; }
.ledger-more:disabled { opacity: .5; }
.ledger-end { padding: 14px 0 2px; text-align: center; font-size: 10.5px; color: #7A7A85; }

.edit-label { margin-top: 12px; font-size: 12px; color: #B8B8C0; }
.edit-label:first-child { margin-top: 0; }
.edit-error { margin-top: 10px; padding: 8px 10px; border-radius: 8px; background: rgba(255,44,85,.12); color: #FF8098; font-size: 11.5px; }
.edit-save { height: 42px; margin-top: 16px; border: 0; border-radius: 999px; background: linear-gradient(90deg, #FF2C55 0%, #D91F45 100%); color: #fff; font-size: 13px; font-weight: 700; cursor: pointer; }
.edit-save:disabled { opacity: .55; }
.charge-row { display: flex; gap: 8px; margin-top: 8px; }
.charge-option { flex: 1; min-width: 0; padding: 10px; border-radius: 12px; border: 1px solid rgba(255,255,255,.12); background: rgba(255,255,255,.03); display: flex; flex-direction: column; align-items: flex-start; text-align: left; color: #F5F5F7; cursor: pointer; }
.charge-option.active { border-color: #FF2C55; background: rgba(255,44,85,.12); box-shadow: inset 0 0 0 1px rgba(255,44,85,.35); }
.charge-option:disabled { opacity: .55; }
.charge-name { font-size: 12px; font-weight: 700; }
.charge-desc { margin-top: 3px; font-size: 10px; color: #9A9AA4; line-height: 1.4; }
</style>
