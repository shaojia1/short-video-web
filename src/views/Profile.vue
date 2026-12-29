<script setup>
defineOptions({ name: 'Profile' })
import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useKeepAliveScroll } from '@/utils/keepAliveScroll'
import { useAuthStore } from '@/stores/auth'
import { useAppStateStore } from '@/stores/appState'
import { useUserCacheStore } from '@/stores/userCache'
import { assetUrl } from '@/utils/request'
import { resolveProfileStyle } from '@/utils/profileStyle'
import AppIcon from '@/components/AppIcon.vue'
import ProfileLineIcon from '@/components/ProfileLineIcon.vue'
import CreatorBadge from '@/components/CreatorBadge.vue'

const router = useRouter()
const auth = useAuthStore()
const appState = useAppStateStore()
const cache = useUserCacheStore()
const rootEl = ref(null)
useKeepAliveScroll(rootEl)
const loading = ref(!auth.user)
const wallet = computed(() => cache.wallet || {})
const walletLoaded = computed(() => cache.walletLoaded)
const noticeUnread = computed(() => cache.noticeUnread)
const csUnread = computed(() => cache.csUnread)
const panelOpen = ref(false)
const panelEl = ref(null)
const panelDragging = ref(false)
const panelDrag = { active: false, touchId: null, startX: 0, startY: 0, dx: 0, horizontal: false, decided: false }
let panelCloseTimer = null
let suppressPanelClick = false
let suppressPanelClickTimer = null
const toastMsg = ref('')
let toastTimer = null

/* ---------------- 我的页下拉弹性回弹（三套布局共用） ---------------- */
const PULL_MAX = 112
let pullScrollEl = null
let pullTouchId = null
let pullStartY = 0
let pullLastY = 0
let pullLastTime = 0
let pullVelocity = 0
let pullValue = 0
let pullDragging = false
let pullSpringRaf = 0
let pullSpringRunning = false

function pullDamp(dy) {
  if (dy <= 0) return 0
  if (dy <= 80) return dy * 0.52
  return 41.6 + (PULL_MAX - 41.6) * (1 - Math.exp(-(dy - 80) / 150))
}

function applyPull(value) {
  if (!pullScrollEl) return
  const v = Math.max(-4, Math.min(PULL_MAX, Number(value) || 0))
  pullScrollEl.style.setProperty('--pull', `${v.toFixed(2)}px`)
}

function stopPullSpring() {
  pullSpringRunning = false
  if (pullSpringRaf) {
    cancelAnimationFrame(pullSpringRaf)
    pullSpringRaf = 0
  }
}

function resetPull() {
  stopPullSpring()
  pullTouchId = null
  pullDragging = false
  pullValue = 0
  pullVelocity = 0
  applyPull(0)
}

function startPullSpring(initialVelocity = 0) {
  if (!pullScrollEl || !pullScrollEl.isConnected) return
  stopPullSpring()
  let x = pullValue
  let v = Math.max(-900, Math.min(900, Number(initialVelocity) || 0))
  let last = performance.now()
  pullSpringRunning = true
  const step = (now) => {
    if (!pullSpringRunning || !pullScrollEl || !pullScrollEl.isConnected) {
      pullSpringRunning = false
      pullSpringRaf = 0
      return
    }
    const dt = Math.min(0.032, Math.max(0.001, (now - last) / 1000))
    last = now
    // 2026-12-29：调得更弹一点（原 k=105/c=17 阻尼偏大，且 x<=0 直接截断没有回弹余韵）
    // 稍提刚度、降低阻尼，允许极小的过冲回弹（CSS 侧 --pull 限制到 -4px）
    const k = 140
    const c = 12
    const a = -k * x - c * v
    v += a * dt
    x += v * dt
    if (Math.abs(x) < 0.25 && Math.abs(v) < 3) {
      pullValue = 0
      applyPull(0)
      pullSpringRunning = false
      pullSpringRaf = 0
      return
    }
    pullValue = x
    applyPull(x)
    pullSpringRaf = requestAnimationFrame(step)
  }
  pullSpringRaf = requestAnimationFrame(step)
}

function onProfileTouchStart(e) {
  if (panelOpen.value) return
  if (!e.touches || e.touches.length !== 1) {
    resetPull()
    return
  }
  const target = e.target
  const sc = target && typeof target.closest === 'function' ? target.closest('.profile-scroll') : null
  if (!sc || !rootEl.value?.contains(sc)) return
  if (sc.scrollTop > 0.5) return
  stopPullSpring()
  pullScrollEl = sc
  pullTouchId = e.touches[0].identifier
  pullStartY = e.touches[0].clientY
  pullLastY = pullStartY
  pullLastTime = performance.now()
  pullVelocity = 0
  pullDragging = false
  if (pullValue !== 0) {
    pullValue = 0
    applyPull(0)
  }
}

function onProfileTouchMove(e) {
  if (pullTouchId === null || !pullScrollEl || !pullScrollEl.isConnected) return
  if (!e.touches || e.touches.length !== 1) return
  let touch = null
  for (let i = 0; i < e.touches.length; i += 1) {
    if (e.touches[i].identifier === pullTouchId) {
      touch = e.touches[i]
      break
    }
  }
  if (!touch) return
  const dy = touch.clientY - pullStartY
  if (!pullDragging) {
    if (pullScrollEl.scrollTop > 0.5) {
      pullTouchId = null
      return
    }
    if (dy <= 0 || dy < 5) return
    pullDragging = true
    pullLastY = touch.clientY
    pullLastTime = performance.now()
    pullVelocity = 0
  }
  if (dy <= 0) {
    pullDragging = false
    pullValue = 0
    applyPull(0)
    return
  }
  if (e.cancelable) e.preventDefault()
  const now = performance.now()
  const dt = Math.max(1, now - pullLastTime)
  const nextVelocity = ((touch.clientY - pullLastY) / dt) * 1000
  pullVelocity = Math.max(-2200, Math.min(2200, nextVelocity))
  pullLastY = touch.clientY
  pullLastTime = now
  pullValue = pullDamp(dy)
  applyPull(pullValue)
}

function onProfileTouchEnd(e) {
  if (pullTouchId === null) return
  if (e.touches && e.touches.length) {
    for (let i = 0; i < e.touches.length; i += 1) {
      if (e.touches[i].identifier === pullTouchId) return
    }
  }
  const shouldSpring = pullDragging || pullValue > 0.5
  pullTouchId = null
  pullDragging = false
  if (!shouldSpring) {
    pullValue = 0
    applyPull(0)
    return
  }
  const idle = performance.now() - pullLastTime
  const shouldRefresh = pullValue >= 52
  const releaseV = idle > 120 ? 0 : Math.max(-900, Math.min(900, pullVelocity * 0.65))
  startPullSpring(releaseV)
  // 下拉超过阈值 = 用户主动强制全量（带 force=1，服务端回全部模块）
  if (shouldRefresh && auth.token) {
    cache.syncMine({ force: true }).catch(() => {})
  }
}

function bindPullListeners() {
  const el = rootEl.value
  if (!el) return
  el.addEventListener('touchstart', onProfileTouchStart, { passive: true })
  el.addEventListener('touchmove', onProfileTouchMove, { passive: false })
  el.addEventListener('touchend', onProfileTouchEnd, { passive: true })
  el.addEventListener('touchcancel', onProfileTouchEnd, { passive: true })
}

function unbindPullListeners() {
  const el = rootEl.value
  if (!el) return
  el.removeEventListener('touchstart', onProfileTouchStart)
  el.removeEventListener('touchmove', onProfileTouchMove)
  el.removeEventListener('touchend', onProfileTouchEnd)
  el.removeEventListener('touchcancel', onProfileTouchEnd)
}

const user = computed(() => auth.user || {})
const nickname = computed(() => user.value.nickname || user.value.username || '用户')
const avatar = computed(() => assetUrl(user.value.avatar || ''))
const cover = computed(() => assetUrl(user.value.cover || ''))
const avatarLetter = computed(() => (nickname.value || '用').slice(0, 1))
function formatStatCount(value) {
  const n = Math.max(0, Math.floor(Number(value) || 0))
  if (n < 10000) return String(n)
  return `${Math.floor(n / 10000)}万`
}
const isCreator = computed(() => Number(user.value.is_creator) === 1)
const creatorEntry = computed(() => (isCreator.value
  ? {
      title: '创作者中心',
      micro: 'STUDIO',
      sub: '数据中心 · 作品管理 · 创作收益',
      cta: '立即进入',
      route: '/creator'
    }
  : {
      title: '成为创作者',
      micro: 'CREATOR',
      sub: '发布作品 · 开启创作收益 · 申请认证',
      cta: '申请入驻',
      route: '/creator/apply'
    }))
function goCreator() {
  go(creatorEntry.value.route)
}
const walletBalance = computed(() => {
  if (!walletLoaded.value) return '余额 --'
  const n = Number(wallet.value?.balance ?? 0)
  return `余额 ${(Number.isFinite(n) ? Math.max(0, n) : 0).toFixed(2)}`
})
const vipSwitch = computed(() => auth.vipEnabled && (walletLoaded.value ? Number(cache.wallet?.vip_switch ?? 1) !== 0 : true))
const vip = computed(() => wallet.value?.vip || null)
const vipExpire = computed(() => String(vip.value?.expire_time || '').trim())
const vipValid = computed(() => !!vip.value?.is_valid && !!vipExpire.value)
const vipExpired = computed(() => !vipValid.value && !!vipExpire.value)
const profileStyle = computed(() => resolveProfileStyle(auth.user, auth.site))

// 轻奢风 / 极简风共用展示数据（全部来自真实接口，不写死演示值）
const joinedDays = computed(() => {
  const raw = String(user.value.create_time || '').trim()
  if (!raw) return 0
  const ts = Date.parse(raw.replace(/-/g, '/'))
  if (!Number.isFinite(ts)) return 0
  return Math.max(1, Math.floor((Date.now() - ts) / 86400000))
})
const joinedText = computed(() => (joinedDays.value > 0 ? `已加入 ${joinedDays.value} 天` : ''))
const balanceYuan = computed(() => {
  if (!walletLoaded.value) return '¥--'
  const n = Number(wallet.value?.balance ?? 0)
  return '¥' + (Number.isFinite(n) ? Math.max(0, n) : 0).toFixed(2)
})
const walletCoins = computed(() => {
  if (!walletLoaded.value) return '--'
  const n = Number(wallet.value?.coins ?? user.value.coins ?? 0)
  return String(Number.isFinite(n) ? Math.max(0, n) : 0)
})
const vipCardTitle = computed(() => {
  if (!walletLoaded.value) return '会员状态加载中…'
  if (vipValid.value) return 'VIP 会员已开通'
  if (vipExpired.value) return '会员已过期'
  return '开通会员 畅看全场'
})
const vipCardSub = computed(() => {
  if (!walletLoaded.value) return '稍等片刻'
  if (vipValid.value) return `有效期至 ${vipExpire.value.slice(0, 10)} · 剩余 ${vip.value?.days_left ?? '-'} 天`
  if (vipExpired.value) return '续费恢复专属权益'
  return '4K 超清 · 专属标识 · 全程免广告'
})
const vipCardCta = computed(() => {
  if (!walletLoaded.value) return '查看'
  if (vipValid.value) return '续费'
  if (vipExpired.value) return '立即续费'
  return '立即开通'
})
const vipShortTitle = computed(() => {
  if (!walletLoaded.value) return '会员加载中'
  if (vipValid.value) return '会员已开通'
  if (vipExpired.value) return '会员已过期'
  return '开通会员'
})
const vipShortSub = computed(() => {
  if (!walletLoaded.value) return '稍等片刻'
  if (vipValid.value) {
    const days = vip.value?.days_left
    const exp = vipExpire.value.slice(0, 10)
    if (days !== undefined && days !== null && days !== '') return `剩余 ${days} 天${exp ? ' · ' + exp + ' 到期' : ''}`
    return exp ? `${exp} 到期` : '专属权益生效中'
  }
  if (vipExpired.value) return '续费恢复专属权益'
  return '4K 超清 · 全程免广告'
})

const quickShortLabel = (key) => ({ favorite: '收藏', history: '历史', download: '下载', following: '关注' }[key] || key)
const luxuryQuickColor = (key) => ({ favorite: '#E1565B', history: '#D79342', download: '#4F9B78', following: '#7869C4' }[key] || '#E1565B')
const minimalQuickColor = (key) => ({ favorite: '#FF7A90', history: '#FFCB7A', download: '#5CE5C4', following: '#B8A5FF' }[key] || '#4FE6D7')
const minimalFuncColor = (idx) => ['#C4F8FF', '#DCD4FF', '#FFD1E8', '#C4F8FF'][idx % 4]

const quickCards = [
  { key: 'favorite', title: '我的收藏', desc: '收藏的视频', icon: 'ic_menu_favorite' },
  { key: 'history', title: '历史记录', desc: '看过的记录', icon: 'ic_menu_history' },
  { key: 'download', title: '我的下载', desc: '已下载文件', icon: 'ic_menu_download' },
  { key: 'following', title: '我的关注', desc: '关注的人', icon: 'ic_menu_profile' }
]
const quickLineIcon = (key) => ({ favorite: 'heart', history: 'clock', download: 'download', following: 'follow' }[key] || 'heart')
const funcLineIcon = (key) => ({
  creator: 'spark',
  creatorApply: 'spark',
  feedback: 'message',
  purchase: 'bag',
  like: 'heart',
  promotion: 'share',
  redeem: 'gift',
  group: 'users',
  posts: 'grid',
  account: 'account',
  lock: 'lock',
  message: 'message',
  reports: 'flag',
  service: 'service',
  signin: 'star',
  qr: 'qr',
  password: 'key'
}[key] || 'grid')
const funcFirstBase = [
  { key: 'creator', label: '创作中心', icon: 'ic_grid_creator' },
  { key: 'feedback', label: '意见反馈', icon: 'ic_grid_feedback' },
  { key: 'purchase', label: '我的购买', icon: 'ic_grid_purchase' },
  { key: 'like', label: '我的喜欢', icon: 'ic_grid_like' },
  { key: 'promotion', label: '推广中心', icon: 'ic_grid_share' },
  { key: 'redeem', label: '领取兑换', icon: 'ic_grid_gift' },
  { key: 'group', label: '官方社群', icon: 'ic_grid_group' },
  { key: 'posts', label: '帖子管理', icon: 'ic_grid_apps' }
]
const funcSecondBase = [
  { key: 'account', label: '账号凭证', icon: 'ic_grid_account' },
  { key: 'lock', label: '锁屏密码', icon: 'ic_grid_lock' },
  { key: 'message', label: '消息中心', icon: 'ic_grid_message', dot: 'notice' },
  { key: 'reports', label: '我的举报', icon: 'ic_grid_feedback' },
  { key: 'service', label: '在线客服', icon: 'ic_grid_service', dot: 'cs' },
  { key: 'signin', label: '每日签到', icon: 'ic_benefit_star' },
  { key: 'qr', label: '我的二维码', icon: 'ic_user_id_card' },
  { key: 'creatorApply', label: '成为创作者', icon: 'ic_menu_creator' },
  { key: 'password', label: '修改密码', icon: 'ic_lock' }
]

function toast(msg) {
  toastMsg.value = msg
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toastMsg.value = '' }, 2200)
}

function resetPanelDrag() {
  clearTimeout(panelCloseTimer)
  panelDrag.active = false
  panelDrag.touchId = null
  panelDrag.dx = 0
  panelDrag.horizontal = false
  panelDrag.decided = false
  panelDragging.value = false
  if (panelEl.value) {
    panelEl.value.style.transition = ''
    panelEl.value.style.transform = ''
  }
}
function openPanel() {
  resetPanelDrag()
  panelOpen.value = true
}
function closePanel() {
  resetPanelDrag()
  panelOpen.value = false
}
function onPanelTouchStart(e) {
  if (!panelOpen.value) return
  if (!e.touches || e.touches.length !== 1) return
  const t = e.touches[0]
  clearTimeout(panelCloseTimer)
  panelDrag.active = true
  panelDrag.touchId = t.identifier
  panelDrag.startX = t.clientX
  panelDrag.startY = t.clientY
  panelDrag.dx = 0
  panelDrag.horizontal = false
  panelDrag.decided = false
}
function onPanelTouchMove(e) {
  if (!panelDrag.active) return
  let t = null
  for (let i = 0; i < e.touches.length; i += 1) {
    if (e.touches[i].identifier === panelDrag.touchId) {
      t = e.touches[i]
      break
    }
  }
  if (!t) return
  const dx = t.clientX - panelDrag.startX
  const dy = t.clientY - panelDrag.startY
  if (!panelDrag.decided) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 8) return
    panelDrag.decided = true
    if (Math.abs(dy) >= Math.abs(dx) || dx <= 0) {
      panelDrag.active = false
      return
    }
    panelDrag.horizontal = true
    panelDragging.value = true
    if (panelEl.value) panelEl.value.style.transition = 'none'
  }
  if (!panelDrag.horizontal) return
  if (e.cancelable) e.preventDefault()
  const w = panelEl.value?.offsetWidth || 320
  panelDrag.dx = Math.max(0, Math.min(dx, w))
  if (panelEl.value) panelEl.value.style.transform = `translate3d(${panelDrag.dx}px, 0, 0)`
}
function onPanelTouchEnd() {
  if (!panelDrag.active && !panelDrag.horizontal) return
  const wasHorizontal = panelDrag.horizontal
  const dx = panelDrag.dx
  const el = panelEl.value
  panelDrag.active = false
  panelDrag.touchId = null
  panelDrag.dx = 0
  panelDrag.horizontal = false
  panelDrag.decided = false
  panelDragging.value = false
  if (!wasHorizontal) return
  suppressPanelClick = true
  clearTimeout(suppressPanelClickTimer)
  suppressPanelClickTimer = setTimeout(() => { suppressPanelClick = false }, 350)
  if (!el) return
  const threshold = Math.max(64, Math.min(110, el.offsetWidth * 0.28))
  if (dx >= threshold) {
    el.style.transition = 'transform .24s cubic-bezier(.22, .8, .26, 1)'
    el.style.transform = 'translate3d(100%, 0, 0)'
    panelCloseTimer = setTimeout(() => {
      panelOpen.value = false
    }, 240)
  } else {
    el.style.transition = 'transform .26s cubic-bezier(.22, .8, .26, 1)'
    el.style.transform = 'translate3d(0, 0, 0)'
    panelCloseTimer = setTimeout(() => {
      if (!panelDrag.active && panelEl.value) {
        panelEl.value.style.transition = ''
        panelEl.value.style.transform = ''
      }
    }, 280)
  }
}
function onPanelClickCapture(e) {
  if (!suppressPanelClick) return
  e.preventDefault()
  e.stopPropagation()
}

function go(path) {
  closePanel()
  router.push(path)
}

async function shareApp() {
  const url = location.origin + '/'
  try {
    if (navigator.share) {
      await navigator.share({ title: document.title, url })
      return
    }
    await navigator.clipboard.writeText(url)
    toast('链接已复制，快去分享吧')
  } catch (_) {
    toast(url)
  }
}

function accountDialog() {
  toast(`账号 ID：${user.value.user_no || '-'}｜${user.value.account || user.value.username || '-'}`)
}

const funcFirst = computed(() => {
  let list = appState.kfOpen ? funcFirstBase : funcFirstBase.filter((f) => f.key !== 'feedback')
  // 经典布局：创作者入口已提升到会员卡下方的主卡片，常用功能不再重复展示
  if (profileStyle.value === 'classic') list = list.filter((f) => f.key !== 'creator')
  return list
})
function handleFunc(key) {
  switch (key) {
    case 'creator': go('/creator'); break
    case 'feedback':
      if (!appState.kfOpen) { toast('客服暂未开放'); break }
      go('/service'); break
    case 'purchase': go('/wallet?tab=orders'); break
    case 'like': go('/list/likes'); break
    case 'promotion': go('/promotion'); break
    case 'redeem': go('/redeem'); break
    case 'group': go('/groups'); break
    case 'posts': go('/community/mine'); break
    case 'account': accountDialog(); break
    case 'lock': toast('锁屏密码为 App 专属功能，请在 App 中设置'); break
    case 'message': go('/messages'); break
    case 'reports': go('/my-reports'); break
    case 'service':
      if (!appState.kfOpen) { toast('客服暂未开放'); break }
      go('/service'); break
    case 'signin': go('/signin'); break
    case 'qr': go('/qr'); break
    case 'creatorApply': go('/creator/apply'); break
    case 'password': go('/settings/password'); break
  }
}

const funcSecond = computed(() => {
  const base = opts => opts.filter((f) => appState.kfOpen || f.key !== 'service')
  let list = base(funcSecondBase)
  if (profileStyle.value === 'classic') list = list.filter((f) => f.key !== 'creatorApply')
  return list
})

function handleQuick(key) {
  if (key === 'download') { toast('网页版请使用浏览器下载'); return }
  const map = { favorite: '/list/favorites', history: '/list/history', following: '/list/following' }
  go(map[key])
}

function handlePanel(key) {
  if (key === 'download') { toast('网页版请使用浏览器下载'); return }
  if (key === 'service' && !appState.kfOpen) { toast('客服暂未开放'); return }
  const map = { wallet: '/wallet', invite: '/promotion', history: '/list/history', service: '/service', qr: '/qr', privacy: '/settings/privacy' }
  go(map[key])
}

/**
 * 「我的」首屏加载（2026-12-25 v2 合并）：
 * 1. 先同步回填本地快照（按 userId 隔离）→ 秒渲染；没有快照才显示加载态；
 * 2. 只发 1 个请求 /mine/summary?parts=profile,wallet,unread,agent + 各模块版本号；
 *    服务端只回变化模块，没变化零大字段传输。
 */
async function load({ force = false } = {}) {
  if (!auth.token) {
    loading.value = false
    return
  }
  cache.hydrateMine(auth.user)
  const hasCached = !!auth.user || !!cache.mineProfile || cache.walletLoaded || cache.unreadLoaded
  loading.value = !hasCached
  try {
    await cache.syncMine({ force })
  } catch (_) {
    // 断网/异常：有快照就静默用旧快照；完全没数据时留骨架，用户可下拉重试
    if (!hasCached) loading.value = false
  }
}

let skipFirstActivate = true

onMounted(() => {
  bindPullListeners()
  window.addEventListener('sv:recover-interactions', resetPull)
  load()
})

onActivated(() => {
  resetPull()
  // keep-alive 首次激活紧跟 onMounted（那一次已经 load 过）→ 跳过；之后每次切回「我的」只对账这一个请求
  if (skipFirstActivate) {
    skipFirstActivate = false
    return
  }
  if (auth.token) load({ force: false })
})

onDeactivated(() => {
  resetPull()
  closePanel()
})

onBeforeUnmount(() => {
  resetPull()
  unbindPullListeners()
  window.removeEventListener('sv:recover-interactions', resetPull)
  clearTimeout(panelCloseTimer)
  clearTimeout(suppressPanelClickTimer)
})

watch(profileStyle, () => {
  resetPull()
  pullScrollEl = null
})
</script>

<template>
  <div ref="rootEl" class="profile-page" :class="`profile-page--${profileStyle}`">
    <!-- ================= 经典布局（现有） ================= -->
    <template v-if="profileStyle === 'classic'">
    <div class="profile-scroll">
      <div class="banner" :class="{ 'banner--cover': !!cover }">
        <img v-if="cover" class="banner-cover" :src="cover" alt="" loading="eager" decoding="async" />
        <button class="menu-btn" type="button" aria-label="设置面板" @click="openPanel">
          <span class="menu-circle"><AppIcon name="ic_setting_lines" :size="16" color="#fff" /></span>
        </button>
        <div class="banner-user">
          <div class="avatar-ring">
            <img v-if="avatar" class="avatar-img" :src="avatar" alt="" loading="eager" decoding="sync" />
            <span v-else class="avatar-fallback">{{ avatarLetter }}</span>
          </div>
          <div class="banner-info">
            <div class="name-row">
              <span class="nickname">{{ nickname }}</span>
              <CreatorBadge v-if="isCreator" :size="18" />
            </div>
            <div class="user-id">ID: {{ user.user_no || '-' }}</div>
          </div>
        </div>
      </div>

      <div class="profile-body">
        <div class="stats-row">
          <div class="stat"><div class="stat-val">{{ formatStatCount(user.like_count || 0) }}</div><div class="stat-label">获赞</div></div>
          <div class="stat"><div class="stat-val">{{ formatStatCount(user.video_count || 0) }}</div><div class="stat-label">作品</div></div>
          <button class="stat stat-btn" type="button" @click="go('/list/following')"><div class="stat-val">{{ formatStatCount(user.following_count || 0) }}</div><div class="stat-label">关注</div></button>
          <button class="stat stat-btn" type="button" @click="go('/list/fans')"><div class="stat-val">{{ formatStatCount(user.fans_count || 0) }}</div><div class="stat-label">粉丝</div></button>
          <button class="edit-btn" type="button" @click="go('/profile/edit')">编辑资料</button>
        </div>

        <div v-if="user.bio" class="bio">{{ user.bio }}</div>

        <div v-if="vipSwitch" class="vip-strip" @click="go('/vip')">
          <AppIcon name="ic_vip_crown" :size="20" colorful />
          <div class="vip-info">
            <template v-if="!walletLoaded">
              <div class="vip-line">会员状态加载中…</div>
            </template>
            <template v-else-if="vipValid">
              <div class="vip-line">剩余 {{ vip.days_left }} 天</div>
              <div class="vip-line second">会员有效期至 {{ vipExpire.slice(0, 10) }}</div>
            </template>
            <template v-else-if="vipExpired">
              <div class="vip-line">会员已过期 · 续费 ›</div>
            </template>
            <template v-else>
              <div class="vip-line">开通会员 限时特惠 畅看全场</div>
            </template>
          </div>
          <button v-if="walletLoaded && vipValid" class="vip-btn renew" type="button" @click.stop="go('/vip')">续费 ›</button>
          <button v-else-if="walletLoaded && !vipExpired" class="vip-btn open" type="button" @click.stop="go('/vip')">立即开通</button>
        </div>

        <button class="creator-studio" type="button" @click="goCreator">
          <span class="studio-ic"><ProfileLineIcon name="spark" :size="22" /></span>
          <span class="studio-main">
            <span class="studio-title-row">
              <span class="studio-title">{{ creatorEntry.title }}</span>
              <span class="studio-mini">{{ creatorEntry.micro }}</span>
            </span>
            <span class="studio-sub">{{ creatorEntry.sub }}</span>
          </span>
          <span class="studio-go">{{ creatorEntry.cta }}<ProfileLineIcon name="chev" :size="11" /></span>
        </button>

        <button class="wallet-card" type="button" @click="go('/wallet')">
          <AppIcon name="ic_entry_coin" :size="28" color="#F5F5F7" />
          <div class="wallet-text">
            <div class="wallet-title">我的钱包</div>
            <div class="wallet-balance">{{ walletBalance }}</div>
          </div>
          <span class="arrow">›</span>
        </button>

        <div class="section-title content-title">我的内容</div>
        <div class="quick-grid">
          <button v-for="c in quickCards" :key="c.key" class="quick-card" type="button" @click="handleQuick(c.key)">
            <span class="quick-ic" :class="'quick-ic--' + c.key"><ProfileLineIcon :name="quickLineIcon(c.key)" :size="19" /></span>
            <div class="quick-text">
              <div class="quick-title">{{ c.title }}</div>
              <div class="quick-desc">{{ c.desc }}</div>
            </div>
          </button>
        </div>

        <div class="section-title">常用功能</div>
        <div class="func-grid">
          <button v-for="f in funcFirst" :key="f.key" class="func-cell" type="button" @click="handleFunc(f.key)">
            <span class="func-icon-wrap"><ProfileLineIcon :name="funcLineIcon(f.key)" :size="18" /></span>
            <span class="func-label">{{ f.label }}</span>
          </button>
        </div>

        <div class="section-title account-title">账号与安全</div>
        <div class="func-grid">
          <button v-for="f in funcSecond" :key="f.key" class="func-cell" type="button" @click="handleFunc(f.key)">
            <span class="func-icon-wrap">
              <ProfileLineIcon :name="funcLineIcon(f.key)" :size="18" />
              <span v-if="f.dot === 'notice' && noticeUnread > 0 || f.dot === 'cs' && csUnread > 0" class="func-dot"></span>
            </span>
            <span class="func-label">{{ f.label }}</span>
          </button>
        </div>
      </div>
    </div>
    </template>

    <!-- ================= 轻奢风（方案 A） ================= -->
    <template v-else-if="profileStyle === 'luxury'">
      <div class="profile-scroll lx-scroll">
        <div class="profile-pull-inner">
        <div class="lx-top">
          <div>
            <div class="lx-kicker">96 COMMUNITY</div>
            <h1 class="lx-title">我的</h1>
          </div>
          <button class="lx-round" type="button" aria-label="设置面板" @click="openPanel">
            <AppIcon name="ic_setting_lines" :size="18" color="#4A4038" />
          </button>
        </div>

        <div class="lx-id-card">
          <div class="lx-id-top">
            <div class="lx-av">
              <img v-if="avatar" class="lx-av-img" :src="avatar" alt="" loading="eager" decoding="sync" />
              <span v-else class="lx-av-fallback">{{ avatarLetter }}</span>
            </div>
            <div class="lx-id-main">
              <div class="lx-name-row">
                <b class="lx-nickname">{{ nickname }}</b>
                <CreatorBadge v-if="isCreator" :size="17" />
              </div>
              <div class="lx-uid">ID {{ user.user_no || '-' }}{{ joinedText ? ' · ' + joinedText : '' }}</div>
              <div v-if="user.bio" class="lx-bio">{{ user.bio }}</div>
            </div>
            <button class="lx-edit" type="button" @click="go('/profile/edit')">编辑</button>
          </div>
          <div class="lx-stats">
            <div class="lx-stat"><b>{{ formatStatCount(user.like_count || 0) }}</b><span>获赞</span></div>
            <div class="lx-stat"><b>{{ formatStatCount(user.video_count || 0) }}</b><span>作品</span></div>
            <button class="lx-stat lx-stat-btn" type="button" @click="go('/list/following')"><b>{{ formatStatCount(user.following_count || 0) }}</b><span>关注</span></button>
            <button class="lx-stat lx-stat-btn" type="button" @click="go('/list/fans')"><b>{{ formatStatCount(user.fans_count || 0) }}</b><span>粉丝</span></button>
          </div>
        </div>

        <div v-if="vipSwitch" class="lx-vip-card" @click="go('/vip')">
          <span class="lx-crown"><AppIcon name="ic_vip_crown" :size="20" color="#fff" /></span>
          <div class="lx-vip-copy">
            <b>{{ vipCardTitle }}</b>
            <span>{{ vipCardSub }}</span>
          </div>
          <button class="lx-vip-cta" type="button" @click.stop="go('/vip')">{{ vipCardCta }}</button>
        </div>

        <button class="lx-wallet-row" type="button" @click="go('/wallet')">
          <span class="lx-w-icon"><AppIcon name="ic_entry_coin" :size="18" color="#E1565B" /></span>
          <span class="lx-w-copy">
            <b>我的钱包</b>
            <span>余额 · 金币 {{ walletCoins }}</span>
          </span>
          <span class="lx-w-val">{{ balanceYuan }}</span>
          <span class="lx-chev">›</span>
        </button>

        <div class="lx-sec"><h2>我的内容</h2><span>全部 ›</span></div>
        <div class="lx-quick">
          <button v-for="c in quickCards" :key="c.key" class="lx-q-card" type="button" @click="handleQuick(c.key)">
            <span class="lx-q-ic" :class="'lx-q-' + c.key"><AppIcon :name="c.icon" :size="19" :color="luxuryQuickColor(c.key)" /></span>
            <span class="lx-q-text"><b>{{ c.title }}</b><span>{{ c.desc }}</span></span>
          </button>
        </div>

        <div class="lx-sec"><h2>常用功能</h2><span>全部 ›</span></div>
        <div class="lx-grid-card">
          <button v-for="f in funcFirst" :key="f.key" class="lx-cell" type="button" @click="handleFunc(f.key)">
            <span class="lx-cell-ic"><AppIcon :name="f.icon" :size="19" color="#C96A5B" /></span>
            <span class="lx-lab">{{ f.label }}</span>
          </button>
        </div>

        <div class="lx-sec"><h2>账号与安全</h2><span>全部 ›</span></div>
        <div class="lx-grid-card">
          <button v-for="f in funcSecond" :key="f.key" class="lx-cell" type="button" @click="handleFunc(f.key)">
            <span class="lx-cell-ic">
              <AppIcon :name="f.icon" :size="19" color="#C96A5B" />
              <span v-if="(f.dot === 'notice' && noticeUnread > 0) || (f.dot === 'cs' && csUnread > 0)" class="lx-dot"></span>
            </span>
            <span class="lx-lab">{{ f.label }}</span>
          </button>
        </div>
        </div>
      </div>
    </template>

    <!-- ================= 极简风（方案 E） ================= -->
    <template v-else>
      <div class="profile-scroll mn-scroll">
        <div class="profile-pull-inner">
        <div class="mn-top">
          <div>
            <div class="mn-kicker">PROFILE · 96</div>
            <h1 class="mn-title">我的</h1>
          </div>
          <button class="mn-round" type="button" aria-label="设置面板" @click="openPanel">
            <AppIcon name="ic_setting_lines" :size="17" color="#B8F6F0" />
          </button>
        </div>

        <div class="mn-hero">
          <div class="mn-id-row">
            <div class="mn-av">
              <div class="mn-av-in">
                <img v-if="avatar" class="mn-av-img" :src="avatar" alt="" loading="eager" decoding="sync" />
                <span v-else class="mn-av-fallback">{{ avatarLetter }}</span>
              </div>
            </div>
            <div class="mn-id-main">
              <div class="mn-name-row">
                <b class="mn-nickname">{{ nickname }}</b>
                <CreatorBadge v-if="isCreator" :size="17" />
              </div>
              <div class="mn-uid">ID {{ user.user_no || '-' }}{{ joinedText ? ' · ' + joinedText : '' }}</div>
              <div v-if="user.bio" class="mn-bio">{{ user.bio }}</div>
            </div>
            <button class="mn-edit" type="button" @click="go('/profile/edit')">编辑</button>
          </div>
          <div class="mn-stats">
            <div class="mn-stat"><b>{{ formatStatCount(user.like_count || 0) }}</b><span>获赞</span></div>
            <div class="mn-stat"><b>{{ formatStatCount(user.video_count || 0) }}</b><span>作品</span></div>
            <button class="mn-stat mn-stat-btn" type="button" @click="go('/list/following')"><b>{{ formatStatCount(user.following_count || 0) }}</b><span>关注</span></button>
            <button class="mn-stat mn-stat-btn" type="button" @click="go('/list/fans')"><b>{{ formatStatCount(user.fans_count || 0) }}</b><span>粉丝</span></button>
          </div>
        </div>

        <div class="mn-sec"><h2>资产</h2><span>权益与余额 ›</span></div>
        <div class="mn-assets" :class="{ 'mn-assets-single': !vipSwitch }">
          <button v-if="vipSwitch" class="mn-vip-card" type="button" @click="go('/vip')">
            <div class="mn-vip-top"><AppIcon name="ic_vip_crown" :size="14" color="#fff" /> VIP MEMBER</div>
            <b>{{ vipShortTitle }}</b>
            <p>{{ vipShortSub }}</p>
            <span class="mn-vip-go">{{ vipCardCta }}</span>
          </button>
          <button class="mn-wallet-card" type="button" @click="go('/wallet')">
            <span class="mn-wallet-head"><AppIcon name="ic_entry_coin" :size="14" color="#4FE6D7" /> 我的钱包</span>
            <span class="mn-wallet-num">{{ balanceYuan }}</span>
            <span class="mn-wallet-sub">金币 {{ walletCoins }} · 明细 ›</span>
          </button>
        </div>

        <div class="mn-sec"><h2>常用功能</h2><span>全部 ›</span></div>
        <div class="mn-func-card">
          <button v-for="(f, idx) in funcFirst" :key="f.key" class="mn-cell" type="button" @click="handleFunc(f.key)">
            <span class="mn-cell-ic"><AppIcon :name="f.icon" :size="18" :color="minimalFuncColor(idx)" /></span>
            <span class="mn-lab">{{ f.label }}</span>
          </button>
        </div>

        <div class="mn-sec"><h2>我的内容</h2><span>全部 ›</span></div>
        <div class="mn-content-row">
          <button v-for="c in quickCards" :key="c.key" class="mn-c-card" type="button" @click="handleQuick(c.key)">
            <span class="mn-c-ic"><AppIcon :name="c.icon" :size="19" :color="minimalQuickColor(c.key)" /></span>
            <span>{{ quickShortLabel(c.key) }}</span>
          </button>
        </div>

        <div class="mn-sec"><h2>账号与安全</h2><span>全部 ›</span></div>
        <div class="mn-list-card">
          <button v-for="f in funcSecond" :key="f.key" class="mn-row" type="button" @click="handleFunc(f.key)">
            <span class="mn-row-ic"><AppIcon :name="f.icon" :size="17" color="#58E6DA" /></span>
            <span class="mn-row-txt">{{ f.label }}</span>
            <span v-if="(f.dot === 'notice' && noticeUnread > 0) || (f.dot === 'cs' && csUnread > 0)" class="mn-row-dot"></span>
            <span class="mn-row-arr">›</span>
          </button>
        </div>
        <div class="mn-bottom-space"></div>
        </div>
      </div>
    </template>

    <transition name="fade">
      <div v-if="panelOpen" class="panel-mask" @click="closePanel"></div>
    </transition>
    <transition name="slide" @after-leave="resetPanelDrag">
      <aside
        v-if="panelOpen"
        ref="panelEl"
        class="side-panel"
        :class="{ dragging: panelDragging }"
        @touchstart.passive="onPanelTouchStart"
        @touchmove="onPanelTouchMove"
        @touchend="onPanelTouchEnd"
        @touchcancel="onPanelTouchEnd"
        @click.capture="onPanelClickCapture"
      >
        <div class="panel-top">
          <button class="panel-settings" type="button" @click="go('/settings')">
            <AppIcon name="ic_menu_setting" :size="16" color="#ECECF1" />
            <span>设置</span>
          </button>
        </div>

        <button class="panel-item" type="button" @click="handlePanel('wallet')">
          <span class="panel-icon"><AppIcon name="ic_entry_coin" :size="18" color="#ECECF1" /></span>
          <span class="panel-label">我的钱包</span>
          <span class="panel-value">{{ walletLoaded ? '¥' + Number(wallet?.balance || 0).toFixed(2) : '--' }}</span>
          <span class="panel-arrow">›</span>
        </button>

        <div class="panel-gap-lg"></div>
        <button class="panel-item" type="button" @click="handlePanel('invite')">
          <span class="panel-icon"><AppIcon name="ic_menu_invite" :size="18" color="#ECECF1" /></span>
          <span class="panel-label">我的邀请码</span>
          <span class="panel-arrow">›</span>
        </button>
        <div class="panel-gap"></div>
        <button class="panel-item" type="button" @click="handlePanel('history')">
          <span class="panel-icon"><AppIcon name="ic_menu_history" :size="18" color="#ECECF1" /></span>
          <span class="panel-label">观看历史</span>
          <span class="panel-arrow">›</span>
        </button>
        <div class="panel-gap"></div>
        <button class="panel-item" type="button" @click="handlePanel('download')">
          <span class="panel-icon"><AppIcon name="ic_menu_download" :size="18" color="#ECECF1" /></span>
          <span class="panel-label">我的下载</span>
          <span class="panel-arrow">›</span>
        </button>
        <div class="panel-gap"></div>
        <button v-if="appState.kfOpen" class="panel-item" type="button" @click="handlePanel('service')">
          <span class="panel-icon"><AppIcon name="ic_menu_service" :size="18" color="#ECECF1" /></span>
          <span class="panel-label">我的客服</span>
          <span class="panel-arrow">›</span>
        </button>
        <div class="panel-gap-lg"></div>
        <button class="panel-item" type="button" @click="handlePanel('qr')">
          <span class="panel-icon"><AppIcon name="ic_user_id_card" :size="18" color="#ECECF1" /></span>
          <span class="panel-label">我的二维码</span>
          <span class="panel-arrow">›</span>
        </button>
        <div class="panel-gap"></div>
        <button class="panel-item" type="button" @click="handlePanel('privacy')">
          <span class="panel-icon"><AppIcon name="ic_lock" :size="18" color="#ECECF1" /></span>
          <span class="panel-label">隐私设置</span>
          <span class="panel-arrow">›</span>
        </button>
      </aside>
    </transition>

    <div v-if="loading" class="profile-loading">
      <div class="two-dot"><i></i><i></i></div>
      <span>加载中…</span>
    </div>

    <div v-if="toastMsg" class="toast">{{ toastMsg }}</div>
  </div>
</template>

<style scoped>
.profile-page {
  position: relative;
  flex: 1;
  width: 100%;
  height: 100%;
  background: #151724;
  overflow: hidden;
  color: #F5F5F7;
}
.profile-scroll {
  height: 100%;
  overflow-y: auto;
  overflow-x: hidden;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior-y: contain;
  scrollbar-width: none;
  padding-bottom: calc(86px + env(safe-area-inset-bottom, 0px));
}
.profile-scroll::-webkit-scrollbar { display: none; }
.profile-pull-inner {
  transform: translate3d(0, var(--pull, 0px), 0);
  will-change: transform;
}

.banner {
  position: relative;
  height: calc(156px + var(--pull, 0px));
  overflow: hidden;
  background:
    radial-gradient(circle at 0 0, rgba(255,255,255,.55) 0, rgba(255,255,255,0) 62%),
    linear-gradient(135deg, #FF4E6E 0%, #FF2C55 42%, #B01033 100%);
}
.banner--cover {
  height: calc(50vw + var(--pull, 0px));
  max-height: calc(250px + var(--pull, 0px));
}
.banner-cover {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center;
  display: block;
  z-index: 0;
  pointer-events: none;
}
.banner::after {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 1;
  background: linear-gradient(to bottom, rgba(21,23,36,0) 62%, rgba(21,23,36,.68) 88%, #151724 100%);
  pointer-events: none;
}
.banner--cover::after {
  background: linear-gradient(
    to bottom,
    rgba(8,10,18,0) 0%,
    rgba(8,10,18,.05) 38%,
    rgba(10,13,22,.42) 66%,
    rgba(15,18,28,.86) 88%,
    #151724 100%
  );
}
.menu-btn {
  position: absolute;
  top: 24px;
  right: 6px;
  width: 44px;
  height: 44px;
  border: 0;
  padding: 0;
  background: transparent;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  z-index: 2;
}
.menu-circle {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: rgba(0,0,0,.4);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 10px;
}
.banner-user {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 16px;
  padding: 0 10px;
  display: flex;
  align-items: flex-end;
  z-index: 2;
}
.avatar-ring {
  width: 72px;
  height: 72px;
  flex: 0 0 72px;
  border-radius: 50%;
  border: 2.5px solid #fff;
  background: #2B3342;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
}
.avatar-img { width: 100%; height: 100%; object-fit: cover; display: block; }
.avatar-fallback { font-size: 34px; font-weight: 700; color: #fff; line-height: 1; }
.banner-info { flex: 1; min-width: 0; margin-left: 14px; padding-bottom: 4px; }
.name-row { display: flex; align-items: center; min-width: 0; }
.nickname {
  max-width: 230px;
  font-size: 19px;
  font-weight: 700;
  color: #fff;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.name-row :deep(.app-icon-img) { margin-left: 6px; }
.user-id { margin-top: 6px; font-size: 12px; color: rgba(255,255,255,.9); }

.profile-body { padding: 0 0 28px; background: #151724; }
.stats-row { display: flex; align-items: center; padding: 12px 10px 4px; }
.stat {
  flex: 1;
  min-width: 0;
  text-align: center;
  background: transparent;
  border: 0;
  padding: 0;
  color: inherit;
}
.stat-btn { cursor: pointer; }
.stat-val { font-size: 15px; font-weight: 700; color: #F5F5F7; line-height: 1.3; white-space: nowrap; font-variant-numeric: tabular-nums; }
.stat-label { font-size: 11px; color: #B8B8C0; margin-top: 3px; line-height: 1.2; }
.edit-btn {
  flex-shrink: 0;
  margin-left: 4px;
  padding: 7px 14px;
  border-radius: 8px;
  border: 1px solid #2C3444;
  background: transparent;
  color: #F5F5F7;
  font-size: 13px;
  line-height: 1.2;
  cursor: pointer;
}
.bio { padding: 10px 10px 4px; font-size: 13px; color: #F5F5F7; line-height: 1.5; white-space: pre-wrap; }

.vip-strip {
  margin: 12px 10px 0;
  min-height: 56px;
  padding: 10px 14px;
  border-radius: 10px;
  background: linear-gradient(90deg, #FFD84D29, #FFD84D0A);
  display: flex;
  align-items: center;
  cursor: pointer;
}
.vip-info { flex: 1; min-width: 0; margin-left: 10px; }
.vip-line { font-size: 12.5px; color: #F0D89A; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; line-height: 1.35; }
.vip-line.second { margin-top: 2px; }
.vip-btn {
  flex-shrink: 0;
  margin-left: 10px;
  border: 1px solid rgba(255,255,255,.3);
  border-radius: 999px;
  font-weight: 700;
  cursor: pointer;
  white-space: nowrap;
}
.vip-btn.open {
  min-width: 92px;
  height: 38px;
  padding: 0 18px;
  font-size: 13px;
  color: #fff;
  background: linear-gradient(315deg, #FF7A8F, #FF4D6D 50%, #FF2C55);
}
.vip-btn.renew {
  height: 34px;
  padding: 0 16px;
  font-size: 12.5px;
  color: #3A2230;
  border-color: rgba(255,255,255,.4);
  background: linear-gradient(315deg, #FFEDB0, #FFD84D 50%, #E8A93A);
}

.creator-studio {
  position: relative;
  overflow: hidden;
  width: calc(100% - 20px);
  min-height: 56px;
  margin: 10px 10px 0;
  padding: 7px 12px;
  border-radius: 16px;
  border: 1px solid rgba(255,205,128,.30);
  background:
    radial-gradient(120px 80px at 0% 0%, rgba(255,196,100,.20), transparent 72%),
    linear-gradient(135deg, #2B2024 0%, #241F29 42%, #202530 100%);
  box-shadow: 0 10px 26px rgba(0,0,0,.22), inset 0 1px 0 rgba(255,255,255,.05);
  display: flex;
  align-items: center;
  gap: 10px;
  text-align: left;
  color: inherit;
  font: inherit;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
  appearance: none;
  transition: transform .16s ease;
}
.creator-studio::after {
  content: '';
  position: absolute;
  width: 86px;
  height: 86px;
  right: -28px;
  top: -38px;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(255,198,105,.22) 0, rgba(255,198,105,0) 70%);
  pointer-events: none;
}
.creator-studio:active { transform: scale(.985); }
.creator-studio:focus-visible { outline: 2px solid #FFD489; outline-offset: 2px; }
.studio-ic {
  width: 40px;
  height: 40px;
  flex: 0 0 40px;
  border-radius: 12px;
  background: linear-gradient(140deg, #FFE4AD 0%, #FFC35E 45%, #F29125 100%);
  box-shadow: 0 8px 18px rgba(242,145,37,.28), inset 0 1px 0 rgba(255,255,255,.5);
  display: flex;
  align-items: center;
  justify-content: center;
  color: #4D2D08;
}
.studio-main {
  position: relative;
  z-index: 1;
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
}
.studio-title-row { display: flex; align-items: center; gap: 6px; max-width: 100%; }
.studio-title { font-size: 15px; font-weight: 800; color: #FFF4E2; letter-spacing: .1px; line-height: 1.25; }
.studio-mini {
  flex-shrink: 0;
  padding: 2px 5px;
  border-radius: 5px;
  border: 1px solid rgba(255,195,94,.20);
  background: rgba(255,195,94,.10);
  color: #D9A857;
  font-size: 9px;
  font-weight: 800;
  letter-spacing: .8px;
  line-height: 1.25;
}
.studio-sub {
  max-width: 100%;
  margin-top: 4px;
  color: #B9AE9B;
  font-size: 11px;
  line-height: 1.3;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.studio-go {
  position: relative;
  z-index: 1;
  flex-shrink: 0;
  height: 30px;
  padding: 0 10px;
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  background: linear-gradient(135deg, #FFE2A5, #FFB44B);
  box-shadow: 0 6px 14px rgba(245,158,42,.24), inset 0 1px 0 rgba(255,255,255,.5);
  color: #3A2307;
  font-size: 12px;
  font-weight: 800;
  line-height: 1;
  white-space: nowrap;
}

.wallet-card {
  width: calc(100% - 20px);
  margin: 10px 10px 0;
  height: 60px;
  padding: 0 14px 0 16px;
  display: flex;
  align-items: center;
  text-align: left;
  border-radius: 16px;
  border: 1px solid #2C3444;
  background: #202530;
  color: inherit;
  cursor: pointer;
}
.wallet-text { flex: 1; min-width: 0; margin-left: 12px; }
.wallet-title { font-size: 15px; color: #F5F5F7; line-height: 1.25; }
.wallet-balance { font-size: 12px; color: #7A7A85; margin-top: 3px; line-height: 1.2; }
.arrow { color: #7A7A85; font-size: 18px; line-height: 1; margin-left: 8px; }

.section-title { padding: 0 14px; font-size: 15px; font-weight: 700; color: #F5F5F7; line-height: 1.3; }
.content-title { margin-top: 16px; }
.quick-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
  padding: 0 10px;
  margin-top: 10px;
}
.quick-grid + .section-title { margin-top: 16px; }
.quick-card {
  height: 64px;
  min-width: 0;
  display: flex;
  align-items: center;
  padding: 0 11px 0 12px;
  border-radius: 16px;
  border: 1px solid #2C3444;
  background: #202530;
  color: inherit;
  text-align: left;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
.quick-ic {
  width: 34px;
  height: 34px;
  flex: 0 0 34px;
  border-radius: 11px;
  background: rgba(255,255,255,.045);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: #FF889B;
}
.quick-ic--history { color: #FFBE7C; }
.quick-ic--download { color: #66DDBE; }
.quick-ic--following { color: #A79CFF; }
.quick-text { flex: 1; min-width: 0; margin-left: 9px; }
.quick-title { font-size: 14px; font-weight: 650; color: #F5F5F7; line-height: 1.25; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.quick-desc { font-size: 11px; color: #7A7A85; margin-top: 3px; line-height: 1.2; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

.func-grid { display: grid; grid-template-columns: repeat(4, 1fr); column-gap: 8px; padding: 0 10px; }
.func-grid + .section-title { margin-top: 16px; }
.func-grid:first-of-type { margin-top: 2px; }
.func-cell {
  padding: 12px 0;
  border: 0;
  background: transparent;
  display: flex;
  flex-direction: column;
  align-items: center;
  color: inherit;
  font: inherit;
  cursor: pointer;
  min-width: 0;
  -webkit-tap-highlight-color: transparent;
}
.func-icon-wrap {
  position: relative;
  width: 32px;
  height: 32px;
  border-radius: 11px;
  background: rgba(255,255,255,.045);
  color: #D6D9E6;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.func-dot { position: absolute; z-index: 1; top: -2px; right: -2px; width: 8px; height: 8px; border-radius: 50%; background: #FF2C55; }
.func-label { margin-top: 6px; font-size: 12px; color: #D7DAE5; line-height: 1.2; white-space: nowrap; }
.account-title { margin-top: 16px; }
.account-title + .func-grid { margin-top: 8px; }

.panel-mask {
  position: absolute;
  inset: 0;
  background: rgba(0,0,0,.55);
  z-index: 60;
}
.side-panel {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  width: 82%;
  padding: 18px 14px 16px;
  background: #1B1B21;
  border-radius: 18px 0 0 18px;
  z-index: 61;
  display: flex;
  flex-direction: column;
  overflow-y: auto;
  will-change: transform;
}
.side-panel.dragging { transition: none !important; }
.panel-top { display: flex; justify-content: flex-end; }
.panel-settings {
  height: 36px;
  padding: 0 14px;
  border: 0;
  border-radius: 18px;
  background: #26262E;
  color: #ECECF1;
  font-size: 14px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
}
.side-panel .panel-top { margin-bottom: 18px; }
.panel-item {
  width: 100%;
  height: 56px;
  flex-shrink: 0;
  padding: 0 12px;
  border: 0;
  border-radius: 12px;
  background: #23232A;
  color: #ECECF1;
  display: flex;
  align-items: center;
  text-align: left;
  cursor: pointer;
}
.panel-icon {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background: rgba(255,255,255,.1);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 5px;
  flex-shrink: 0;
}
.panel-label { flex: 1; margin-left: 10px; font-size: 14px; }
.panel-value { font-size: 13px; color: #8C8C99; }
.panel-arrow { margin-left: 4px; font-size: 16px; color: #5C5C66; line-height: 1; }
.panel-gap { height: 8px; }
.panel-gap-lg { height: 16px; }

.profile-loading {
  position: absolute;
  inset: 0;
  z-index: 40;
  background: #151724;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  color: #B8B8C0;
  font-size: 13px;
}
.two-dot { display: flex; gap: 8px; align-items: center; height: 20px; }
.two-dot i { width: 8px; height: 8px; border-radius: 50%; background: #FF2C55; animation: bounce 1s infinite ease-in-out; }
.two-dot i:last-child { animation-delay: .15s; background: #F5F5F7; }
@keyframes bounce { 0%, 80%, 100% { transform: translateY(0); opacity: .45; } 40% { transform: translateY(-8px); opacity: 1; } }

.toast {
  position: absolute;
  left: 50%;
  bottom: 84px;
  transform: translateX(-50%);
  max-width: 80%;
  padding: 10px 16px;
  border-radius: 10px;
  background: rgba(0,0,0,.82);
  color: #fff;
  font-size: 13px;
  z-index: 80;
  text-align: center;
}
.fade-enter-active, .fade-leave-active { transition: opacity .22s; }
.fade-enter-from, .fade-leave-to { opacity: 0; }
.slide-enter-active { transition: transform .24s ease; }
.slide-leave-active { transition: transform .18s ease; }
.slide-enter-from, .slide-leave-to { transform: translateX(100%); }

/* ============================================================
 * 轻奢风（方案 A）—— 暖白珊瑚 + 白卡
 * ============================================================ */
.profile-page--luxury {
  background: #F7F3EE;
  color: #24201D;
}
.profile-page--luxury .profile-loading {
  background: #F7F3EE;
  color: #7E6E61;
}
.profile-page--luxury .two-dot i { background: #F0525C; }
.profile-page--luxury .two-dot i:last-child { background: #C5A99E; }

.lx-scroll { padding: 0 16px 26px; }
.lx-scroll button { font-family: inherit; -webkit-tap-highlight-color: transparent; }
.lx-top { display: flex; align-items: center; justify-content: space-between; padding: 16px 2px 10px; }
.lx-kicker { font-size: 9px; font-weight: 700; letter-spacing: 2.2px; color: #C5A99E; margin-bottom: 2px; }
.lx-title { margin: 0; font-size: 24px; font-weight: 800; line-height: 1.1; color: #24201D; }
.lx-round {
  width: 38px; height: 38px; border-radius: 50%;
  background: #FFFBF7; border: 1px solid #EEE4DA;
  display: flex; align-items: center; justify-content: center;
  color: #4A4038; box-shadow: 0 4px 12px rgba(128,92,70,.06);
  cursor: pointer; padding: 0;
}
.lx-id-card {
  margin-top: 2px; background: #FFFBF7; border: 1px solid #F0E7DD;
  border-radius: 22px; padding: 14px 16px 10px;
  box-shadow: 0 8px 22px rgba(128,92,70,.06);
}
.lx-id-top { display: flex; align-items: center; }
.lx-av {
  width: 58px; height: 58px; border-radius: 50%; overflow: hidden; flex: 0 0 58px;
  border: 2.5px solid #FFD9D2; box-shadow: 0 4px 12px rgba(240,82,92,.15);
  background: #FFE9E5; display: flex; align-items: center; justify-content: center;
}
.lx-av-img { width: 100%; height: 100%; object-fit: cover; display: block; }
.lx-av-fallback { font-size: 22px; font-weight: 800; color: #E1565B; line-height: 1; }
.lx-id-main { flex: 1; min-width: 0; margin-left: 12px; }
.lx-name-row { display: flex; align-items: center; gap: 6px; min-width: 0; }
.lx-nickname {
  font-size: 19px; line-height: 1.2; color: #24201D;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.lx-badge {
  flex-shrink: 0; font-size: 9px; font-weight: 700; color: #D8514F;
  background: #FFE9E5; padding: 2px 6px; border-radius: 999px;
}
.lx-uid { font-size: 11px; color: #A19384; margin-top: 4px; line-height: 1.3; }
.lx-bio {
  font-size: 11.5px; color: #7E6E61; margin-top: 3px; line-height: 1.4;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.lx-edit {
  flex-shrink: 0; padding: 6px 11px; border-radius: 999px;
  border: 1px solid #EADFD3; background: #FFF;
  font-size: 11px; font-weight: 700; color: #4A4038; cursor: pointer;
}
.lx-stats {
  display: flex; margin-top: 12px; padding-top: 10px;
  border-top: 1px dashed #F0E4D8;
}
.lx-stat {
  flex: 1; text-align: center; background: transparent; border: 0;
  padding: 0; color: inherit; min-width: 0; font-family: inherit;
}
.lx-stat-btn { cursor: pointer; }
.lx-stat b {
  display: block; font-size: 15px; font-weight: 800; letter-spacing: -.2px;
  font-family: Bahnschrift, "DIN Alternate", sans-serif; color: #24201D; line-height: 1.3;
  white-space: nowrap; font-variant-numeric: tabular-nums;
}
.lx-stat span { display: block; font-size: 10px; color: #A19384; margin-top: 1px; }
.lx-vip-card {
  position: relative; overflow: hidden; margin-top: 10px; min-height: 78px;
  padding: 12px 13px; border-radius: 20px;
  background: linear-gradient(128deg, #FFF8F2 0%, #FFE9DE 55%, #FFDCD2 100%);
  border: 1px solid #FFE0D4; display: flex; align-items: center;
  box-shadow: 0 8px 20px rgba(224,102,80,.09); cursor: pointer;
}
.lx-vip-card::after {
  content: ''; position: absolute; right: -22px; top: -34px;
  width: 110px; height: 110px; border-radius: 50%;
  background: radial-gradient(circle, rgba(255,255,255,.8), rgba(255,255,255,0) 68%);
  pointer-events: none;
}
.lx-crown {
  width: 36px; height: 36px; border-radius: 12px;
  background: linear-gradient(135deg, #FF9A8D, #F0525C); color: #fff;
  display: flex; align-items: center; justify-content: center; flex-shrink: 0;
  box-shadow: 0 5px 12px rgba(240,82,92,.25); position: relative; z-index: 1;
}
.lx-vip-copy { flex: 1; min-width: 0; margin-left: 10px; position: relative; z-index: 1; }
.lx-vip-copy b { display: block; font-size: 14px; color: #5B2E2A; line-height: 1.3; }
.lx-vip-copy span {
  display: block; font-size: 10.5px; color: #A66B5E; margin-top: 2px;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.lx-vip-cta {
  position: relative; z-index: 1; padding: 7px 12px; border-radius: 999px; border: 0;
  background: linear-gradient(135deg, #FF8375, #F0525C); color: #fff;
  font-size: 11px; font-weight: 700; white-space: nowrap;
  box-shadow: 0 5px 12px rgba(240,82,92,.22); cursor: pointer; flex-shrink: 0;
}
.lx-wallet-row {
  margin-top: 9px; width: 100%; display: flex; align-items: center;
  padding: 10px 13px; background: #FFFBF7; border: 1px solid #F0E7DD;
  border-radius: 16px; text-align: left; color: inherit; cursor: pointer;
}
.lx-w-icon {
  width: 32px; height: 32px; border-radius: 10px; background: #FFE9E5;
  display: flex; align-items: center; justify-content: center; flex-shrink: 0;
}
.lx-w-copy { flex: 1; min-width: 0; margin-left: 9px; display: flex; flex-direction: column; }
.lx-w-copy b { display: block; font-size: 13px; color: #24201D; line-height: 1.3; }
.lx-w-copy span { display: block; font-size: 10.5px; color: #A19384; margin-top: 1px; }
.lx-w-val {
  font-family: Bahnschrift, "DIN Alternate", sans-serif; font-size: 14px; font-weight: 700;
  color: #E1565B; margin-right: 2px; flex-shrink: 0;
}
.lx-chev { color: #C5A99E; font-size: 16px; line-height: 1; margin-left: 4px; flex-shrink: 0; }
.lx-sec { display: flex; align-items: baseline; justify-content: space-between; padding: 14px 2px 8px; }
.lx-sec h2 { margin: 0; font-size: 14px; font-weight: 800; color: #24201D; line-height: 1.3; }
.lx-sec span { font-size: 10.5px; color: #B2A498; }
.lx-quick { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.lx-q-card {
  display: flex; align-items: center; text-align: left;
  padding: 10px 11px; height: 62px; border-radius: 16px;
  background: #FFFBF7; border: 1px solid #F0E7DD; color: inherit; cursor: pointer; min-width: 0;
}
.lx-q-ic {
  width: 34px; height: 34px; border-radius: 11px;
  display: flex; align-items: center; justify-content: center; flex-shrink: 0;
}
.lx-q-favorite { background: #FFE9E5; }
.lx-q-history { background: #FFF1DA; }
.lx-q-download { background: #EAF3EE; }
.lx-q-following { background: #EEEBFA; }
.lx-q-text { margin-left: 9px; min-width: 0; }
.lx-q-text b { display: block; font-size: 12.5px; color: #24201D; line-height: 1.3; }
.lx-q-text span {
  display: block; font-size: 10px; color: #A19384; margin-top: 2px;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.lx-grid-card {
  background: #FFFBF7; border: 1px solid #F0E7DD; border-radius: 18px;
  padding: 8px 4px 6px; display: grid; grid-template-columns: repeat(4, 1fr);
}
.lx-cell {
  position: relative; display: flex; flex-direction: column; align-items: center;
  padding: 8px 0 7px; min-width: 0; background: transparent; border: 0;
  color: inherit; cursor: pointer;
}
.lx-cell-ic {
  position: relative; width: 36px; height: 36px; border-radius: 12px;
  background: #FFF1EA; display: flex; align-items: center; justify-content: center;
}
.lx-lab {
  margin-top: 6px; font-size: 10.5px; color: #51463E; white-space: nowrap; line-height: 1.2;
}
.lx-dot {
  position: absolute; top: -2px; right: -2px; width: 7px; height: 7px;
  border-radius: 50%; background: #F0525C; border: 1.5px solid #FFFBF7;
}

/* ============================================================
 * 极简风（方案 E）—— 深蓝黑 + 青紫霓虹玻璃
 * ============================================================ */
.profile-page--minimal {
  background: #080B15;
  color: #F2F5FF;
}
.profile-page--minimal::before {
  content: '';
  position: absolute; inset: 0; pointer-events: none; z-index: 0;
  background:
    radial-gradient(220px 190px at 92% -10px, rgba(104,76,255,.34), rgba(8,11,21,0) 70%),
    radial-gradient(180px 160px at -12% 38%, rgba(20,214,196,.12), rgba(8,11,21,0) 72%);
}
.mn-scroll { padding: 14px 14px 26px; position: relative; z-index: 1; }
.mn-scroll button { font-family: inherit; -webkit-tap-highlight-color: transparent; }
.mn-top { display: flex; align-items: center; justify-content: space-between; padding: 2px 2px 10px; }
.mn-kicker { font-size: 8.5px; letter-spacing: 2.5px; font-weight: 700; color: #4FD9D0; margin-bottom: 2px; }
.mn-title { margin: 0; font-size: 23px; font-weight: 800; letter-spacing: -.2px; line-height: 1.1; color: #F2F5FF; }
.mn-round {
  width: 36px; height: 36px; border-radius: 13px; padding: 0;
  background: rgba(255,255,255,.07); border: 1px solid rgba(255,255,255,.12);
  display: flex; align-items: center; justify-content: center; color: #B8F6F0;
  backdrop-filter: blur(8px); cursor: pointer;
}
.mn-hero {
  position: relative; border-radius: 22px; padding: 13px 14px 12px;
  background: rgba(255,255,255,.055); border: 1px solid rgba(255,255,255,.12);
  box-shadow: 0 12px 30px rgba(0,0,0,.35); backdrop-filter: blur(14px); overflow: hidden;
}
.mn-hero::after {
  content: ''; position: absolute; left: -40px; top: -60px; width: 140px; height: 140px;
  border-radius: 50%; background: radial-gradient(circle, rgba(34,230,210,.16), rgba(255,255,255,0) 68%);
  pointer-events: none;
}
.mn-id-row { display: flex; align-items: center; position: relative; z-index: 1; }
.mn-av {
  width: 56px; height: 56px; flex: 0 0 56px; border-radius: 50%; padding: 2px;
  background: conic-gradient(from 210deg, #22E6D2, #7B5CFF, #FF5CA8, #22E6D2);
}
.mn-av-in {
  width: 100%; height: 100%; border-radius: 50%; overflow: hidden;
  border: 2px solid #0D1120; background: #141B33;
  display: flex; align-items: center; justify-content: center;
}
.mn-av-img { width: 100%; height: 100%; object-fit: cover; display: block; }
.mn-av-fallback { font-size: 20px; font-weight: 800; color: #4FE6D7; line-height: 1; }
.mn-id-main { flex: 1; min-width: 0; margin-left: 11px; }
.mn-name-row { display: flex; align-items: center; gap: 6px; min-width: 0; }
.mn-nickname {
  font-size: 18px; font-weight: 800; color: #F2F5FF;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.mn-tag {
  flex-shrink: 0; font-size: 8px; font-weight: 700; color: #081219;
  background: linear-gradient(135deg, #5CF2E4, #9A82FF);
  padding: 2px 6px; border-radius: 999px;
}
.mn-uid { font-size: 10px; color: #8A95B6; margin-top: 2px; line-height: 1.3; }
.mn-bio {
  font-size: 10.5px; color: #B6C0DC; margin-top: 2px; line-height: 1.35;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.mn-edit {
  flex-shrink: 0; padding: 6px 11px; border-radius: 999px;
  background: rgba(34,230,210,.1); border: 1px solid rgba(34,230,210,.32);
  color: #7BF3E8; font-size: 10px; font-weight: 700; cursor: pointer;
}
.mn-stats {
  display: flex; margin-top: 11px; padding-top: 9px;
  border-top: 1px solid rgba(255,255,255,.09); position: relative; z-index: 1;
}
.mn-stat {
  flex: 1; text-align: center; min-width: 0; font-family: inherit;
  background: transparent; border: 0; padding: 0; color: inherit;
}
.mn-stat-btn { cursor: pointer; }
.mn-stat b {
  display: block; font-family: Bahnschrift, "DIN Alternate", sans-serif;
  font-size: 14.5px; color: #EAF9FF; font-weight: 700; line-height: 1.3;
  white-space: nowrap; font-variant-numeric: tabular-nums;
}
.mn-stat span { display: block; font-size: 9px; color: #8792B1; margin-top: 1px; }
.mn-sec { display: flex; align-items: center; justify-content: space-between; padding: 14px 2px 8px; }
.mn-sec h2 { margin: 0; font-size: 13.5px; font-weight: 800; letter-spacing: .1px; color: #F2F5FF; line-height: 1.3; }
.mn-sec span { font-size: 9.5px; color: #7580A0; }
.mn-assets { display: grid; grid-template-columns: 1fr 1fr; gap: 9px; }
.mn-assets-single { grid-template-columns: 1fr; }
.mn-vip-card {
  position: relative; overflow: hidden; min-height: 96px; border-radius: 19px;
  padding: 11px 13px; border: 0;
  display: flex; flex-direction: column; align-items: flex-start;
  background: linear-gradient(135deg, #5236E8 0%, #7956FF 52%, #B36BFF 100%);
  box-shadow: 0 10px 24px rgba(89,58,232,.3); text-align: left; color: #fff; cursor: pointer;
}
.mn-vip-card::after {
  content: ''; position: absolute; right: -18px; top: -22px;
  width: 80px; height: 80px; border-radius: 50%; background: rgba(255,255,255,.16);
  pointer-events: none;
}
.mn-vip-top {
  display: flex; align-items: center; gap: 5px; font-size: 9.5px; font-weight: 700;
  letter-spacing: .8px; position: relative; z-index: 1;
}
.mn-vip-card b { display: block; font-size: 14px; margin-top: 6px; position: relative; z-index: 1; line-height: 1.3; }
.mn-vip-card p {
  margin: 2px 0 0; font-size: 9px; opacity: .8; position: relative; z-index: 1;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%;
}
.mn-vip-go {
  position: relative; z-index: 1; margin-top: 6px; display: inline-block;
  background: #fff; color: #5A3DE0; font-size: 9.5px; font-weight: 800;
  padding: 4px 9px; border-radius: 999px; white-space: nowrap;
}
.mn-wallet-card {
  min-height: 96px; border-radius: 19px; padding: 11px 13px;
  background: rgba(255,255,255,.055); border: 1px solid rgba(255,255,255,.11);
  text-align: left; display: flex; flex-direction: column; justify-content: space-between;
  backdrop-filter: blur(12px); color: inherit; cursor: pointer;
}
.mn-wallet-head { display: flex; align-items: center; gap: 5px; font-size: 9.5px; color: #94A0C2; }
.mn-wallet-num {
  font-family: Bahnschrift, "DIN Alternate", sans-serif;
  font-size: 18px; font-weight: 700; color: #5CF2E4; line-height: 1.2;
}
.mn-wallet-sub { font-size: 9px; color: #7B86A6; }
.mn-func-card {
  border-radius: 20px; background: rgba(255,255,255,.055);
  border: 1px solid rgba(255,255,255,.1); padding: 7px 3px 5px;
  display: grid; grid-template-columns: repeat(4, 1fr); backdrop-filter: blur(12px);
}
.mn-cell {
  display: flex; flex-direction: column; align-items: center;
  padding: 8px 0 7px; position: relative; min-width: 0;
  background: transparent; border: 0; color: inherit; cursor: pointer;
}
.mn-cell-ic {
  width: 34px; height: 34px; border-radius: 12px;
  display: flex; align-items: center; justify-content: center;
  background: linear-gradient(145deg, rgba(34,230,210,.18), rgba(123,92,255,.16));
  border: 1px solid rgba(255,255,255,.09);
}
.mn-cell:nth-child(4n+2) .mn-cell-ic {
  background: linear-gradient(145deg, rgba(123,92,255,.28), rgba(255,92,168,.14));
}
.mn-cell:nth-child(4n+3) .mn-cell-ic {
  background: linear-gradient(145deg, rgba(255,92,168,.2), rgba(123,92,255,.16));
}
.mn-lab { font-size: 10px; color: #B6C0DC; margin-top: 5px; white-space: nowrap; line-height: 1.2; }
.mn-content-row { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
.mn-c-card {
  height: 72px; border-radius: 16px; background: rgba(255,255,255,.05);
  border: 1px solid rgba(255,255,255,.1);
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 6px; color: #B6C0DC; font-size: 9.5px; cursor: pointer; min-width: 0;
}
.mn-c-ic { display: flex; align-items: center; justify-content: center; }
.mn-list-card {
  border-radius: 20px; background: rgba(255,255,255,.055);
  border: 1px solid rgba(255,255,255,.1); padding: 0 12px; backdrop-filter: blur(12px);
}
.mn-row {
  display: flex; align-items: center; width: 100%; height: 48px;
  text-align: left; background: transparent; border: 0;
  padding: 0; color: inherit; cursor: pointer;
}
.mn-row + .mn-row { border-top: 1px solid rgba(255,255,255,.075); }
.mn-row-ic { width: 20px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
.mn-row-txt { flex: 1; min-width: 0; margin-left: 8px; font-size: 12px; color: #DCE3F7; }
.mn-row-dot {
  width: 7px; height: 7px; border-radius: 50%; background: #FF5CA8;
  box-shadow: 0 0 8px #FF5CA8; margin-right: 6px; flex-shrink: 0;
}
.mn-row-arr { color: #657095; font-size: 15px; line-height: 1; margin-left: 4px; flex-shrink: 0; }
.mn-bottom-space { height: 6px; }
</style>

