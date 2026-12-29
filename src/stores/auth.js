import { defineStore } from 'pinia'
import { authApi, siteApi, userApi } from '@/api'
import { getToken, setToken } from '@/utils/request'
import { clearAllMineSnapshots, clearMineSnapshot } from '@/utils/mineSnapshot'
import { useUserCacheStore } from './userCache'

const USER_CACHE_KEY = 'sv_user_cache'

function readCachedUser() {
  if (!getToken()) return null
  try {
    const raw = localStorage.getItem(USER_CACHE_KEY)
    if (!raw) return null
    const u = JSON.parse(raw)
    return u && typeof u === 'object' ? u : null
  } catch (_) {
    return null
  }
}

function writeCachedUser(user) {
  try {
    if (user) localStorage.setItem(USER_CACHE_KEY, JSON.stringify(user))
    else localStorage.removeItem(USER_CACHE_KEY)
  } catch (_) {}
}

const cachedUser = readCachedUser()
let profilePromise = null

export const useAuthStore = defineStore('auth', {
  state: () => ({
    token: getToken(),
    user: cachedUser,
    site: { site_name: '96社区', site_logo: '' },
    loaded: !!cachedUser
  }),
  getters: {
    isLogin: (s) => !!s.token,
    siteName: (s) => s.site?.site_name || '96社区',
    vipEnabled: (s) => Number(s.site?.vip_switch ?? 1) !== 0,
    commentOpen: (s) => Number(s.site?.comment_open ?? 1) !== 0,
    commentNeedAudit: (s) => Number(s.site?.comment_need_audit ?? 0) === 1
  },
  actions: {
    async loadSite() {
      try {
        const data = await siteApi.config()
        if (data && typeof data === 'object') this.site = { ...this.site, ...data }
      } catch (_) {}
    },
    async fetchProfile() {
      if (!this.token) return null
      if (profilePromise) return profilePromise
      profilePromise = userApi.profile()
        .then((data) => {
          const user = data?.user || data || null
          this.applyUser(user)
          return user
        })
        .finally(() => { profilePromise = null })
      return profilePromise
    },
    applyUser(user) {
      if (!user || typeof user !== 'object') return
      this.user = user
      this.loaded = true
      writeCachedUser(user)
    },
    /** 局部合并用户字段（我的页模块化快照回填用，绝不清掉本地已有的其它字段）。 */
    mergeUser(patch) {
      if (!patch || typeof patch !== 'object') return
      this.user = { ...(this.user || {}), ...patch }
      this.loaded = true
      writeCachedUser(this.user)
    },
    async login(payload) {
      const data = await authApi.login(payload)
      if (data?.need_2fa) return { need2fa: true, ticket: data.ticket }
      this.applyLogin(data)
      return { need2fa: false }
    },
    async login2fa(ticket, code) {
      const data = await authApi.login2fa(ticket, code)
      this.applyLogin(data)
    },
    applyLogin(data) {
      const prevId = this.user?.id || this.user?.user_no || ''
      if (data?.token) {
        if (data.token !== this.token) {
          if (prevId) useUserCacheStore().reset()
          this.token = data.token
          setToken(data.token)
        }
      }
      if (data?.user) {
        const nextId = data.user.id || data.user.user_no || ''
        if (prevId && nextId && String(prevId) !== String(nextId)) {
          clearMineSnapshot(prevId)
          useUserCacheStore().reset()
        }
        this.user = data.user
        this.loaded = true
        writeCachedUser(data.user)
      }
      // 登录成功：后台预热一次「我的」首屏全量基线（不阻塞跳转；失败不影响登录）
      try { useUserCacheStore().warmMineSummary() } catch (_) {}
    },
    clearLocalSession() {
      this.token = ''
      this.user = null
      this.loaded = false
      profilePromise = null
      setToken('')
      writeCachedUser(null)
      clearAllMineSnapshots()
      useUserCacheStore().reset()
    },
    async logout() {
      try { await authApi.logout() } catch (_) {}
      this.clearLocalSession()
    }
  }
})