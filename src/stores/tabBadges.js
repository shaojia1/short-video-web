import { defineStore } from 'pinia'

const STORAGE_KEY = 'sv_web_tab_badges_v2'
const DEFAULT_BADGES = {}

function readStored() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : null
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch (_) {
    return {}
  }
}

export const useTabBadgeStore = defineStore('tabBadges', {
  state: () => ({
    badges: { ...DEFAULT_BADGES, ...readStored() }
  }),
  actions: {
    setBadge(key, count) {
      const n = Math.max(0, Math.floor(Number(count) || 0))
      this.badges = { ...this.badges, [key]: n }
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.badges)) } catch (_) {}
    },
    clearBadge(key) {
      this.setBadge(key, 0)
    },
    badgeOf(key) {
      const n = Number(this.badges?.[key] || 0)
      return n > 0 ? String(n) : ''
    }
  }
})