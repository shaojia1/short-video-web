import { defineStore } from 'pinia'
import { agentApi, noticeApi, serviceApi, userApi } from '@/api'
import { loadMineSnapshot, saveMineSnapshot } from '@/utils/mineSnapshot'
import { useAuthStore } from './auth'

let walletPromise = null
let overviewPromise = null
let minePromise = null

const MINE_PARTS = 'profile,wallet,unread,agent'

function uidOf(user) {
  return String(user?.id || user?.user_no || '').trim()
}

function cleanVersions(v) {
  const out = {}
  if (!v || typeof v !== 'object') return out
  for (const k of ['profile', 'wallet', 'unread', 'agent']) {
    const s = String(v[k] || '').trim()
    if (s) out[k] = s
  }
  return out
}

export const useUserCacheStore = defineStore('userCache', {
  state: () => ({
    wallet: null,
    walletLoaded: false,
    overview: null,
    overviewLoaded: false,
    noticeUnread: 0,
    csUnread: 0,
    messageUnread: 0,
    unreadLoaded: false,
    // v2：模块化「我的」快照状态
    mineVersions: {},
    mineProfile: null,
    mineCounts: null,
    mineAgent: null,
    mineHydratedFor: '',
    mineLastSyncAt: 0
  }),
  actions: {
    reset() {
      walletPromise = null
      overviewPromise = null
      minePromise = null
      this.wallet = null
      this.walletLoaded = false
      this.overview = null
      this.overviewLoaded = false
      this.noticeUnread = 0
      this.csUnread = 0
      this.messageUnread = 0
      this.unreadLoaded = false
      this.mineVersions = {}
      this.mineProfile = null
      this.mineCounts = null
      this.mineAgent = null
      this.mineHydratedFor = ''
      this.mineLastSyncAt = 0
    },

    /** 用本地快照先秒渲染（按 userId 隔离；不含网络请求）。 */
    hydrateMine(user) {
      const uid = uidOf(user) || uidOf(useAuthStore().user)
      if (!uid) return null
      if (this.mineHydratedFor === uid) return this.mineVersions
      const snap = loadMineSnapshot(uid)
      this.mineHydratedFor = uid
      if (!snap) return null
      this.mineVersions = cleanVersions(snap.versions)
      this.mineProfile = snap.profile && typeof snap.profile === 'object' ? snap.profile : null
      this.mineCounts = snap.counts && typeof snap.counts === 'object' ? snap.counts : null
      if (snap.wallet && typeof snap.wallet === 'object') {
        this.wallet = snap.wallet
        this.walletLoaded = true
      }
      if (snap.unread && typeof snap.unread === 'object') {
        this.noticeUnread = Number(snap.unread.notice || 0)
        this.csUnread = Number(snap.unread.cs || 0)
        this.messageUnread = Number(snap.unread.message || 0)
        this.unreadLoaded = true
      }
      this.mineAgent = snap.agent && typeof snap.agent === 'object' ? snap.agent : null
      if (this.mineProfile) {
        try { useAuthStore().mergeUser(this.mineProfile) } catch (_) {}
      }
      return this.mineVersions
    },

    persistMine(uid) {
      if (!uid) return
      saveMineSnapshot(uid, {
        versions: { ...this.mineVersions },
        profile: this.mineProfile,
        counts: this.mineCounts,
        wallet: this.wallet,
        unread: { notice: this.noticeUnread, cs: this.csUnread, message: this.messageUnread },
        agent: this.mineAgent
      })
    },

    /** 登录成功后后台预热首屏基线（失败静默、不阻塞登录跳转）。 */
    warmMineSummary() {
      const auth = useAuthStore()
      if (!auth.token || !auth.user) return null
      return this.syncMine({ force: false }).catch(() => null)
    },

    /**
     * 「我的」首屏唯一请求：GET /mine/summary?parts=profile,wallet,unread,agent + 各模块版本号。
     * - 未传版本/force=1 → 服务端回全量；
     * - 版本一致 → changed=[]，只带 versions，零大字段传输；
     * - 仅把 changed 且有 data 的模块覆盖到本地快照。
     */
    syncMine({ force = false } = {}) {
      const auth = useAuthStore()
      if (!auth.token || !auth.user) return Promise.resolve(null)
      if (minePromise) return minePromise
      const uid = uidOf(auth.user)
      if (!uid) return Promise.resolve(null)
      this.hydrateMine(auth.user)

      const params = { parts: MINE_PARTS, platform: 'web' }
      if (force) {
        params.force = '1'
      } else {
        const v = cleanVersions(this.mineVersions)
        if (v.profile) params.vp = v.profile
        if (v.wallet) params.vw = v.wallet
        if (v.unread) params.vu = v.unread
        if (v.agent) params.va = v.agent
      }

      minePromise = userApi.mineSummary(params)
        .then((res) => {
          // 身份守卫：请求在飞期间退出/换号 → 丢弃
          const nowUid = uidOf(useAuthStore().user)
          if (!auth.token || nowUid !== uid) return null
          if (!res || res.mode !== 'v2') return this.legacyFallback(uid)

          const incoming = res.versions && typeof res.versions === 'object' ? res.versions : {}
          const versions = { ...this.mineVersions }
          for (const k of ['profile', 'wallet', 'unread', 'agent']) {
            const token = String(incoming[k] || '').trim()
            if (token) versions[k] = token
          }
          this.mineVersions = versions

          const data = res.data && typeof res.data === 'object' ? res.data : {}
          if (data.profile && typeof data.profile === 'object') {
            this.mineProfile = data.profile
            auth.mergeUser(data.profile)
          }
          if (res.counts && typeof res.counts === 'object') {
            this.mineCounts = res.counts
          }
          if (data.wallet && typeof data.wallet === 'object') {
            this.wallet = data.wallet
            this.walletLoaded = true
          }
          if (data.unread && typeof data.unread === 'object') {
            this.noticeUnread = Number(data.unread.notice || 0)
            this.csUnread = Number(data.unread.cs || 0)
            this.messageUnread = Number(data.unread.message || 0)
            this.unreadLoaded = true
          }
          if (data.agent && typeof data.agent === 'object') {
            this.mineAgent = data.agent
            auth.mergeUser({ is_creator: Number(data.agent.is_creator) === 1 ? 1 : 0 })
          }
          this.mineLastSyncAt = Date.now()
          this.persistMine(uid)
          return res
        })
        .finally(() => { minePromise = null })

      return minePromise
    },

    /** 服务端尚未升级到 v2 时的兜底：走旧的三个独立接口（仍然不出错）。 */
    async legacyFallback(uid) {
      const auth = useAuthStore()
      const [profile, wallet, unread] = await Promise.allSettled([
        auth.fetchProfile(),
        this.refreshWallet(),
        this.loadUnread({ force: true })
      ])
      if (profile.status === 'fulfilled' && profile.value) {
        this.mineProfile = profile.value
      }
      if (uidOf(useAuthStore().user) === uid) this.persistMine(uid)
      return { mode: 'legacy', results: [profile, wallet, unread] }
    },

    async loadWallet({ force = false } = {}) {
      if (walletPromise) return walletPromise
      if (this.walletLoaded && !force) return this.wallet
      walletPromise = userApi.wallet()
        .then((data) => {
          this.wallet = data || {}
          this.walletLoaded = true
          return this.wallet
        })
        .finally(() => { walletPromise = null })
      return walletPromise
    },
    async refreshWallet() {
      return this.loadWallet({ force: true })
    },
    async loadOverview({ force = false } = {}) {
      if (overviewPromise) return overviewPromise
      if (this.overviewLoaded && !force) return this.overview
      overviewPromise = agentApi.overview()
        .then((data) => {
          this.overview = data || {}
          this.overviewLoaded = true
          return this.overview
        })
        .finally(() => { overviewPromise = null })
      return overviewPromise
    },
    async refreshOverview() {
      return this.loadOverview({ force: true })
    },
    async loadUnread({ force = false } = {}) {
      if (this.unreadLoaded && !force) return
      const [notice, cs] = await Promise.allSettled([noticeApi.list({ platform: 'web' }), serviceApi.csUnread()])
      if (notice.status === 'fulfilled') {
        this.noticeUnread = Number(notice.value?.unread || 0)
      }
      if (cs.status === 'fulfilled') {
        this.csUnread = Number(cs.value?.unread ?? cs.value?.count ?? 0)
      }
      this.unreadLoaded = true
    }
  }
})