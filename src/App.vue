<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useAppStateStore } from '@/stores/appState'
import { useTabBadgeStore } from '@/stores/tabBadges'
import { assetUrl } from '@/utils/request'
import { triggerHomeRefresh } from '@/utils/homeRefresh'
import { homeTopTab } from '@/utils/homeTopTab'
import { homeSidebarShift, homeSidebarDragging, requestCloseHomeSidebar } from '@/utils/homeSidebar'
import { homeAuthorRevealPx, homeAuthorDragging, homeAuthorAnimating } from '@/utils/homeAuthorReveal'
import { videoLayout, updateVideoLayout, VIDEO_LAYOUT_MODES } from '@/utils/videoLayout'
import { feedZoom } from '@/utils/feedZoom'
import GlobalDialogs from '@/components/GlobalDialogs.vue'
import GlassTabBar from '@/components/GlassTabBar.vue'
import GalleryMorphOverlay from '@/components/GalleryMorphOverlay.vue'
import { startPresence, stopPresence, resetPresence } from '@/utils/presence'

const auth = useAuthStore()
const appState = useAppStateStore()
const tabBadges = useTabBadgeStore()
const route = useRoute()
const router = useRouter()

const GUEST_OK_ROUTES = ['login', 'register', 'agreement', 'privacy-policy', 'not-found']

onMounted(async () => {
  await auth.loadSite()
  if (String(auth.site?.web_presence_on ?? '1') !== '0') { try { startPresence() } catch (_) {} }
  appState.refreshSite(auth.site)
  appState.init(auth.site)
  if (auth.token) {
    try { await auth.fetchProfile() } catch (_) {}
  }
})

watch(
  [() => route.meta.title, () => route.name, () => auth.site?.site_name, () => auth.site?.site_keywords, () => auth.site?.site_description],
  () => {
    if (typeof document === 'undefined') return
    const siteName = String(auth.site?.site_name || '96社区').trim() || '96社区'
    const pageTitle = String(route.meta?.title || '').trim()
    document.title = pageTitle && pageTitle !== siteName ? `${pageTitle} - ${siteName}` : siteName
    const setMeta = (name, content) => {
      const val = String(content || '').trim()
      let el = document.head.querySelector(`meta[name="${name}"]`)
      if (!val) { if (el) el.remove(); return }
      if (!el) { el = document.createElement('meta'); el.setAttribute('name', name); document.head.appendChild(el) }
      el.setAttribute('content', val)
    }
    setMeta('keywords', auth.site?.site_keywords)
    setMeta('description', auth.site?.site_description)
  },
  { immediate: true }
)

watch(
  [() => appState.booted, () => appState.forceLogin, () => auth.isLogin, () => route.name],
  ([booted, forceLogin, logged, routeName]) => {
    if (!booted || !forceLogin || logged) return
    if (GUEST_OK_ROUTES.includes(routeName)) return
    router.replace({ name: 'login', query: { redirect: route.fullPath && route.fullPath !== '/' ? route.fullPath : undefined } })
  },
  { immediate: true }
)

const TABS = [
  { key: 'home', label: '首页', path: '/' },
  { key: 'resource', label: '资源', path: '/resource' },
  { key: 'community', label: '社区', path: '/community' },
  { key: 'welfare', label: '福利', path: '/welfare' },
  { key: 'mine', label: '我的', path: '/profile' }
]

const KEEP_ALIVE_NAMES = ['Home', 'Resource', 'Community', 'Welfare', 'Profile', 'SearchPage']

const homeRefreshing = ref(false)
let homeRefreshTimer = null

const tabBadgeMap = computed(() => {
  const map = {}
  for (const t of TABS) {
    const count = tabBadges.badgeOf(t.key)
    if (count) map[t.key] = count
  }
  return map
})

function onTabSelect(t) {
  if (t.key === 'home' && route.path === '/') {
    if (homeRefreshing.value) return
    triggerHomeRefresh()
    homeRefreshing.value = true
    clearTimeout(homeRefreshTimer)
    homeRefreshTimer = setTimeout(() => {
      homeRefreshing.value = false
    }, 2000)
    return
  }
  if (route.path === t.path) return
  router.push(t.path)
}

const footerStyle = computed(() => ({
  transform: `translate3d(${homeSidebarShift.value - homeAuthorRevealPx.value}px, 0, 0)`,
  transition: homeSidebarDragging.value || homeAuthorDragging.value
    ? 'none'
    : (homeAuthorAnimating.value ? 'transform 220ms cubic-bezier(0.22, 0.61, 0.36, 1)' : 'transform 0.3s cubic-bezier(0.22, 0.61, 0.36, 1)')
}))

function onFooterCapture(e) {
  if (route.name === 'home' && homeSidebarShift.value > 0) {
    e.stopPropagation()
    e.preventDefault()
    requestCloseHomeSidebar()
  }
}
function onFooterPointerDownCapture(e) {
  if (route.name === 'home' && homeSidebarShift.value > 0) {
    e.stopPropagation()
    e.preventDefault()
    requestCloseHomeSidebar()
  }
}

let lastHiddenAt = 0
function resetHomeTransientState() {
  homeSidebarShift.value = 0
  homeSidebarDragging.value = false
  homeAuthorRevealPx.value = 0
  homeAuthorDragging.value = false
  homeAuthorAnimating.value = false
}
function healInteractionState() {
  resetHomeTransientState()
  if (!appState.maintainOn && !appState.popupOpen && !appState.sessionDialog) {
    if (document.documentElement.style.overflow === 'hidden') document.documentElement.style.overflow = ''
    if (document.body && document.body.style.overflow === 'hidden') document.body.style.overflow = ''
  }
  try { window.dispatchEvent(new CustomEvent('sv:recover-interactions')) } catch (_) {}
}
function onVisibilityChange() {
  if (document.hidden) {
    lastHiddenAt = Date.now()
    return
  }
  if (lastHiddenAt && Date.now() - lastHiddenAt > 8000) healInteractionState()
  lastHiddenAt = 0
}
function onPageShow() {
  healInteractionState()
}
watch(() => route.fullPath, () => {
  resetHomeTransientState()
  try { window.dispatchEvent(new CustomEvent('sv:route-change')) } catch (_) {}
}, { flush: 'post' })
onMounted(() => {
  document.addEventListener('visibilitychange', onVisibilityChange)
  window.addEventListener('pageshow', onPageShow)
})
onBeforeUnmount(() => {
  clearTimeout(homeRefreshTimer)
  document.removeEventListener('visibilitychange', onVisibilityChange)
  window.removeEventListener('pageshow', onPageShow)
  try { stopPresence() } catch (_) {}
})

watch(() => auth.token, () => { try { resetPresence() } catch (_) {} })

const bare = computed(() => !!route.meta.bare)
const isHome = computed(() => route.name === 'home')
const hideTopbar = computed(() => !!route.meta.hideTopbar)
const fill = computed(() => !!route.meta.fill)
// 推荐 / 关注 / 短视频是竖屏视频流：按窗口宽高比自动决定底栏占位（TOP/SAFE）还是悬浮（FULL）
const HOME_VIDEO_FEEDS = ['following', 'short', 'recommend']
const HOME_TOP_HEIGHT = 44
const isHomeVideoFeed = computed(() => isHome.value && HOME_VIDEO_FEEDS.includes(homeTopTab.value))
const isShortVideoFeed = computed(() => isHome.value && homeTopTab.value === 'short')
const videoMode = computed(() => videoLayout.mode)
// 短视频板块固定让底部 Tab 占位，画面从顶部铺到 Tab 上沿，不盖住底部
const dockFooter = computed(() => isHomeVideoFeed.value && (isShortVideoFeed.value || videoMode.value !== VIDEO_LAYOUT_MODES.FULL))

const frameEl = ref(null)
const footerEl = ref(null)
let layoutObserver = null
let layoutRaf = 0
function measureVideoLayout() {
  if (layoutRaf) cancelAnimationFrame(layoutRaf)
  layoutRaf = requestAnimationFrame(() => {
    layoutRaf = 0
    const el = frameEl.value
    if (!el) return
    const footerH = footerEl.value?.offsetHeight || 72
    updateVideoLayout(el.clientWidth, el.clientHeight, footerH, HOME_TOP_HEIGHT)
  })
}
onMounted(() => {
  measureVideoLayout()
  if (typeof ResizeObserver !== 'undefined') {
    layoutObserver = new ResizeObserver(measureVideoLayout)
    if (frameEl.value) layoutObserver.observe(frameEl.value)
    if (footerEl.value) layoutObserver.observe(footerEl.value)
  }
  window.addEventListener('resize', measureVideoLayout)
  window.addEventListener('orientationchange', measureVideoLayout)
  if (window.visualViewport) window.visualViewport.addEventListener('resize', measureVideoLayout)
})
onBeforeUnmount(() => {
  if (layoutRaf) cancelAnimationFrame(layoutRaf)
  if (layoutObserver) layoutObserver.disconnect()
  window.removeEventListener('resize', measureVideoLayout)
  window.removeEventListener('orientationchange', measureVideoLayout)
  if (window.visualViewport) window.visualViewport.removeEventListener('resize', measureVideoLayout)
})

const activeKey = computed(() => {
  const p = route.path
  if (p === '/') return 'home'
  if (p.startsWith('/resource')) return 'resource'
  if (p.startsWith('/community')) return 'community'
  if (p.startsWith('/welfare')) return 'welfare'
  if (p.startsWith('/profile')) return 'mine'
  return ''
})

const onLogout = async () => {
  await auth.logout()
  router.replace('/')
}
</script>

<template>
  <div
    ref="frameEl"
    class="app-frame"
    :class="{
      bare,
      'sidebar-active': homeSidebarShift > 0,
      'footer-docked': dockFooter,
      'video-feed-active': isHomeVideoFeed,
      'feed-zooming': feedZoom.active,
      'feed-zoom-preview': feedZoom.chromeHidden,
      'community-wide': route.name === 'community',
      [`video-mode-${videoMode}`]: isHomeVideoFeed
    }"
    :data-video-mode="isHomeVideoFeed ? videoMode : ''"
  >
    <img
      v-if="auth.user?.avatar"
      class="avatar-preload"
      :src="assetUrl(auth.user.avatar)"
      alt=""
      aria-hidden="true"
      loading="eager"
      decoding="sync"
    />
    <header v-if="!bare && !isHome && !hideTopbar" class="topbar">
      <div class="brand" @click="router.push('/')">
        <img v-if="auth.site?.site_logo" :src="assetUrl(auth.site.site_logo)" alt="" class="logo" />
        <span>{{ auth.siteName }}</span>
      </div>
      <div class="top-actions">
        <template v-if="auth.isLogin">
          <span class="user-chip">{{ auth.user?.nickname || auth.user?.username || '已登录' }}</span>
          <button class="btn-ghost" @click="onLogout">退出</button>
        </template>
        <template v-else>
          <button class="btn-ghost" @click="router.push('/login')">登录</button>
          <button v-if="appState.registerOpen" class="btn-primary sm" @click="router.push('/register')">注册</button>
        </template>
      </div>
    </header>

    <main class="app-main" :class="{ 'home-main': isHome, 'fill-main': fill }">
      <router-view v-slot="{ Component }">
        <keep-alive :include="KEEP_ALIVE_NAMES">
          <component :is="Component" />
        </keep-alive>
      </router-view>
    </main>

    <nav
      v-if="!bare"
      ref="footerEl"
      class="footer"
      :style="footerStyle"
      @click.capture="onFooterCapture"
      @pointerdown.capture="onFooterPointerDownCapture"
    >
      <GlassTabBar
        :tabs="TABS"
        :active-key="activeKey"
        :badges="tabBadgeMap"
        :refresh-home="homeRefreshing"
        :video-feed="isHomeVideoFeed"
        @select="onTabSelect"
      />
    </nav>
    <GlobalDialogs />
    <GalleryMorphOverlay />
  </div>
</template>
<style scoped>
.app-frame.sidebar-active { background: rgb(22, 22, 22); }
.avatar-preload {
  position: fixed;
  left: 0;
  top: 0;
  width: 1px;
  height: 1px;
  opacity: 0;
  pointer-events: none;
  z-index: -1;
}
</style>
