import { defineStore } from 'pinia'
import { appApi, noticeApi } from '@/api'

const DEVICE_KEY = 'sv_web_device_id'
const NOTICE_STATE_KEY = 'sv_web_notice_state_v2'

function getDeviceId() {
  let id = ''
  try { id = localStorage.getItem(DEVICE_KEY) || '' } catch (_) {}
  if (!id) {
    id = 'web_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 12)
    try { localStorage.setItem(DEVICE_KEY, id) } catch (_) {}
  }
  return id
}

function todayStr() {
  const d = new Date()
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

function readNoticeState() {
  try {
    const raw = localStorage.getItem(NOTICE_STATE_KEY)
    const v = raw ? JSON.parse(raw) : null
    return v && typeof v === 'object' ? v : {}
  } catch (_) { return {} }
}

function writeNoticeState(v) {
  try { localStorage.setItem(NOTICE_STATE_KEY, JSON.stringify(v || {})) } catch (_) {}
}

function sanitizeNoticeHtml(html) {
  const raw = String(html || '')
  if (!raw.trim()) return ''
  try {
    const doc = new DOMParser().parseFromString(raw, 'text/html')
    doc.querySelectorAll('script,iframe,object,embed,form,style,link,meta').forEach((el) => el.remove())
    doc.querySelectorAll('*').forEach((el) => {
      Array.from(el.attributes || []).forEach((attr) => {
        const name = String(attr.name || '').toLowerCase()
        const val = String(attr.value || '').trim()
        if (name.startsWith('on')) el.removeAttribute(attr.name)
        if ((name === 'href' || name === 'src' || name === 'xlink:href') && /^javascript:/i.test(val)) {
          el.removeAttribute(attr.name)
        }
      })
      if (el.tagName === 'A') {
        el.setAttribute('target', '_blank')
        el.setAttribute('rel', 'noopener noreferrer')
      }
      if (el.tagName === 'IMG') {
        el.setAttribute('loading', 'lazy')
        el.addEventListener('error', () => { el.style.display = 'none' })
      }
    })
    return doc.body.innerHTML
  } catch (_) {
    return raw.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/\son\w+="[^"]*"/gi, '')
  }
}

function normalizeNotice(n) {
  if (!n || typeof n !== 'object') return null
  const id = Number(n.id || 0)
  if (!id) return null
  const freqRaw = String(n.freq || n.popup_freq || n.frequency || 'once').toLowerCase()
  const freq = freqRaw === 'every' ? 'always' : (['once', 'daily', 'always'].includes(freqRaw) ? freqRaw : 'once')
  const title = String(n.title || '').trim() || '公告'
  const buttonText = String(n.button_text || n.buttonText || '').trim() || '我知道了'
  const contentHtmlRaw = String(n.content_html || n.contentHtml || '').trim()
  const content = String(n.content || '').trim()
  return {
    id,
    title,
    content,
    contentHtml: sanitizeNoticeHtml(contentHtmlRaw || (content ? content.replace(/\n/g, '<br>') : '')),
    buttonText,
    version: Number(n.version || 1),
    freq
  }
}

export const useAppStateStore = defineStore('appState', {
  state: () => ({
    booted: false,
    configLoaded: false,
    config: {
      maintain: { on: 0, msg: '系统维护中，请稍后再试' },
      kf: { open: 1, wx: '', qq: '' },
      features: { force_login: 0, register_open: 1 },
      announce: { mode: 'off', text: '' }
    },
    popupNotice: null,
    popupOpen: false,
    legacyAnnounceOpen: false,
    sessionDialog: null,
    _site: {},
    _popupAcking: false
  }),
  getters: {
    maintainOn: (s) => Number(s.config?.maintain?.on) === 1,
    maintainMsg: (s) => String(s.config?.maintain?.msg || '').trim() || '系统维护中，请稍后再试',
    kfOpen: (s) => Number(s.config?.kf?.open ?? 1) === 1,
    kfWx: (s) => String(s.config?.kf?.wx || '').trim(),
    kfQq: (s) => String(s.config?.kf?.qq || '').trim(),
    forceLogin: (s) => Number(s.config?.features?.force_login ?? 0) === 1,
    registerOpen: (s) => Number(s.config?.features?.register_open ?? 1) === 1,
    legacyAnnounce: (s) => {
      const mode = String(s.config?.announce?.mode || 'off')
      const text = String(s.config?.announce?.text || '').trim()
      return mode !== 'off' && text ? { mode, text } : null
    },
    customerServiceText: (s) => String(s._site?.customer_service_text || '').trim()
  },
  actions: {
    async init(site = null) {
      if (site) this._site = { ...site }
      const tasks = [
        appApi.config({ platform: 'web' }).then((data) => {
          if (data && typeof data === 'object') {
            this.config = {
              maintain: { on: Number(data.maintain?.on || 0), msg: data.maintain?.msg || '系统维护中，请稍后再试' },
              kf: { open: Number(data.kf?.open ?? 1), wx: data.kf?.wx || '', qq: data.kf?.qq || '' },
              features: {
                force_login: Number(data.features?.force_login || 0),
                register_open: Number(data.features?.register_open ?? 1)
              },
              announce: { mode: data.announce?.mode || 'off', text: data.announce?.text || '' }
            }
          }
          this.configLoaded = true
        }).catch(() => { this.configLoaded = true }),
        appApi.bootstrap({ platform: 'web' }).then((data) => {
          const n = normalizeNotice(data?.popup_notice || data?.popup || null)
          if (n && this.shouldShowNotice(n)) {
            this.popupNotice = n
            this.popupOpen = true
          }
        }).catch(() => {})
      ]
      await Promise.allSettled(tasks)
      this.maybeShowLegacyAnnounce()
      this.booted = true
    },
    maybeShowLegacyAnnounce() {
      const a = this.legacyAnnounce
      if (!a || this.maintainOn || this.popupOpen) return
      if (a.mode === 'always') {
        this.legacyAnnounceOpen = true
        return
      }
      // once：同一份公告文案只展示一次
      let hash = 0
      for (let i = 0; i < a.text.length; i += 1) hash = ((hash << 5) - hash + a.text.charCodeAt(i)) | 0
      const key = 'sv_legacy_announce_seen'
      try {
        if (localStorage.getItem(key) === String(hash)) return
      } catch (_) {}
      this.legacyAnnounceOpen = true
    },
    closeLegacyAnnounce() {
      const a = this.legacyAnnounce
      this.legacyAnnounceOpen = false
      if (!a) return
      if (a.mode === 'always') return
      let hash = 0
      for (let i = 0; i < a.text.length; i += 1) hash = ((hash << 5) - hash + a.text.charCodeAt(i)) | 0
      try { localStorage.setItem('sv_legacy_announce_seen', String(hash)) } catch (_) {}
    },
    refreshSite(site) {
      this._site = { ...(site || {}) }
    },
    shouldShowNotice(n) {
      const st = readNoticeState()
      const key = `${n.id}:${n.version}`
      try {
        if (sessionStorage.getItem('sv_notice_shown_' + key) === '1' && n.freq === 'always') return false
      } catch (_) {}
      if (n.freq === 'always') return true
      if (n.freq === 'daily') {
        return !(Number(st.id) === n.id && Number(st.version) === n.version && st.date === todayStr())
      }
      // once：同一 id 且版本未变大不再弹
      return !(Number(st.id) === n.id && Number(st.version) >= n.version)
    },
    async closePopupNotice() {
      const n = this.popupNotice
      this.popupOpen = false
      if (!n) return
      writeNoticeState({ id: n.id, version: n.version, date: todayStr(), shownAt: Date.now() })
      try { sessionStorage.setItem(`sv_notice_shown_${n.id}:${n.version}`, '1') } catch (_) {}
      if (this._popupAcking) return
      this._popupAcking = true
      try {
        await noticeApi.ack({ notice_id: n.id, device_id: getDeviceId() })
      } catch (_) {
        // 确认失败不阻塞关闭
      } finally {
        this._popupAcking = false
      }
    },
    showBanDialog(message, payload = {}) {
      this.sessionDialog = {
        type: 'ban',
        title: '账号已被封禁',
        message: message || '账号已被封禁，请联系客服',
        reason: payload.reason || '',
        banUntil: payload.ban_until || payload.banUntil || '',
        canRelogin: false
      }
    },
    showKickDialog(message, payload = {}) {
      const isAdmin = String(message || '').includes('管理员') || payload.admin === true
      this.sessionDialog = {
        type: isAdmin ? 'adminkick' : 'kick',
        title: isAdmin ? '已下线' : '下线提醒',
        message: message || (isAdmin
          ? '你已被管理员强制下线，请重新登录'
          : '账号已在其他设备登录，你已下线。如非本人操作，请及时修改密码。'),
        canRelogin: true
      }
    },
    handleUnauthorized(payload = {}) {
      const msg = String(payload?.msg || '')
      const data = payload?.data && typeof payload?.data === 'object' ? payload.data : {}
      if (data.banned === true || msg.includes('封禁') || msg.includes('禁用')) {
        this.showBanDialog(msg, data)
        return true
      }
      if (msg.includes('强制下线') || msg.includes('管理员') || msg.includes('其他设备登录')) {
        this.showKickDialog(msg, data)
        return true
      }
      return false
    },
    closeSessionDialog() {
      this.sessionDialog = null
    }
  }
})