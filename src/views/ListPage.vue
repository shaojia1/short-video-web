<template>
  <div class="list-page" :class="pageClass">
    <!-- 我的收藏 / 我喜欢的：App CoverGridListActivity -->
    <template v-if="isGrid">
      <header class="grid-topbar">
        <button v-if="type !== 'history'" class="back-btn" type="button" aria-label="返回" @click="goBack">
          <AppIcon name="ic_back_chevron" :size="20" color="#F5F5F7" />
        </button>
        <button v-else class="back-btn history-back" type="button" aria-label="返回" @click="goBack">
          <AppIcon name="ic_back_chevron" :size="20" color="#F5F5F7" />
        </button>

        <div class="grid-title" :class="{ history: type === 'history' }">{{ title }}</div>

        <div v-if="type === 'history'" class="history-actions">
          <button class="icon-btn" type="button" aria-label="搜索浏览记录" @click="toggleSearch">
            <svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="#F5F5F7" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.6-3.6" /></svg>
          </button>
          <button class="icon-btn" type="button" aria-label="清空浏览记录" @click="openClear">
            <AppIcon name="ic_trash_white" :size="22" color="#F5F5F7" />
          </button>
        </div>
        <div v-else class="right-holder"></div>
      </header>

      <div v-if="type === 'history' && searchOpen" class="history-search">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#F5F5F7" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.6-3.6" /></svg>
        <input ref="searchInput" v-model="keyword" class="search-input" type="text" placeholder="搜索作品标题" />
        <button class="search-cancel" type="button" @click="toggleSearch(true)">取消</button>
      </div>

      <div class="grid-body">
        <Transition name="sv-fade">
          <div v-if="booting" class="grid-skeleton sv-sk-panel" aria-hidden="true">
            <div class="cover-grid">
              <span v-for="n in 12" :key="n" class="sk-cover"></span>
            </div>
          </div>
        </Transition>
        <template v-if="items.length">
          <div class="cover-grid">
            <button
              v-for="(it, i) in displayItems"
              :key="it.uid || it.id || i"
              class="cover-cell cascade-item"
              type="button"
              :style="{ '--cascade-i': Math.min(i % 20, 11) }"
              :aria-label="it.title"
              @click="onCellClick(it)"
              @pointerdown="onPressStart($event, it)"
              @pointerup="onPressEnd"
              @pointerleave="onPressEnd"
              @pointercancel="onPressEnd"
              @contextmenu.prevent
            >
              <img v-if="it.cover" :src="it.cover" alt="" :loading="i < 6 ? 'eager' : 'lazy'" draggable="false" />
              <span v-if="it.dead" class="dead-tag">视频已删除</span>
            </button>
          </div>
          <div v-if="loading" class="grid-more"><div class="two-dot small"><i></i><i></i></div></div>
        </template>
        <template v-else-if="!booting">
          <div v-if="error" class="grid-state">
            <div class="state-text">{{ error }}</div>
            <button class="retry-btn" type="button" @click="load(true)">重试</button>
          </div>
          <div v-else class="grid-state">
            <div class="state-text">{{ filtered ? '没有找到相关记录' : emptyText }}</div>
          </div>
        </template>
      </div>
    </template>

    <!-- 关注 / 粉丝：App FollowListActivity -->
    <template v-else>
      <header class="follow-topbar">
        <button class="back-btn follow-back" type="button" aria-label="返回" @click="goBack">
          <AppIcon name="ic_back_chevron" :size="20" color="#F5F5F7" />
        </button>
        <div class="follow-title">{{ title }}</div>
      </header>

      <div class="follow-body" @scroll.passive="onScroll">
        <Transition name="sv-fade">
          <div v-if="booting" class="follow-skeleton sv-sk-panel" aria-hidden="true">
            <div v-for="n in 9" :key="n" class="sk-follow-row">
              <span class="sk-ava"></span>
              <div class="sk-lines">
                <span class="sk-line l1"></span>
                <span class="sk-line l2"></span>
              </div>
              <span class="sk-action"></span>
            </div>
          </div>
        </Transition>
        <template v-if="items.length">
          <div v-for="(u, i) in items" :key="u.uid || i" class="follow-row">
            <button class="avatar-btn" type="button" aria-label="用户头像" @click="openUser(u)">
              <img v-if="u.cover" :src="u.cover" alt="" :loading="i < 8 ? 'eager' : 'lazy'" />
              <span v-else>{{ (u.title || '用').slice(0, 1) }}</span>
            </button>
            <button class="follow-main" type="button" @click="openUser(u)">
              <span class="follow-name">{{ u.title }}</span>
              <span class="follow-sub">{{ u.sub }}</span>
            </button>
            <template v-if="u.mutual && u.following">
              <span class="mutual-label">互相关注</span>
            </template>
            <template v-if="type === 'following'">
              <button class="action-btn followed" type="button" @click="askUnfollow(u)">已关注</button>
            </template>
            <template v-else>
              <button v-if="!u.following" class="action-btn accent" type="button" @click="doFollow(u)">回关</button>
            </template>
          </div>
          <div v-if="loading" class="follow-more"><div class="two-dot small"><i></i><i></i></div></div>
        </template>
        <template v-else-if="!booting">
          <div v-if="error" class="follow-state">
            <div class="state-text">{{ error }}</div>
            <button class="retry-btn" type="button" @click="load(true)">重试</button>
          </div>
          <div v-else class="follow-state">
            <div class="state-text">{{ emptyText }}</div>
          </div>
        </template>
      </div>
    </template>

    <!-- 取消收藏确认 -->
    <div v-if="unfav.open" class="dialog-mask" @click.self="unfav.open = false">
      <div class="app-dialog">
        <div class="dialog-title">取消收藏这条视频？</div>
        <div class="dialog-actions">
          <button class="dialog-btn ghost" type="button" @click="unfav.open = false">取消</button>
          <button class="dialog-btn primary" type="button" :disabled="unfav.busy" @click="confirmUnfavorite">确定</button>
        </div>
      </div>
    </div>

    <!-- 取消关注确认 -->
    <div v-if="unfollow.open" class="dialog-mask" @click.self="unfollow.open = false">
      <div class="app-dialog">
        <div class="dialog-title">确定不再关注 TA 吗？</div>
        <div class="dialog-actions">
          <button class="dialog-btn ghost" type="button" @click="unfollow.open = false">取消</button>
          <button class="dialog-btn primary" type="button" :disabled="unfollow.busy" @click="confirmUnfollow">确定</button>
        </div>
      </div>
    </div>

    <!-- 清空浏览记录确认（dialog_clear_history） -->
    <div v-if="clearDialog" class="dialog-mask" @click.self="clearDialog = false">
      <div class="app-dialog clear-dialog">
        <div class="dialog-title">确定清空浏览记录？</div>
        <div class="dialog-sub">清空后不可恢复</div>
        <div class="dialog-actions">
          <button class="dialog-btn ghost" type="button" @click="clearDialog = false">取消</button>
          <button class="dialog-btn primary" type="button" :disabled="clearBusy" @click="confirmClear">清空</button>
        </div>
      </div>
    </div>

    <div v-if="toastMsg" class="toast">{{ toastMsg }}</div>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppIcon from '@/components/AppIcon.vue'
import { favoriteApi, historyApi, userApi } from '@/api'
import { assetUrl } from '@/utils/request'
import { setPlayQueue } from '@/utils/playQueue'

const route = useRoute()
const router = useRouter()

const type = computed(() => String(route.params.type || 'favorites'))
const isGrid = computed(() => ['favorites', 'likes', 'history'].includes(type.value))
const pageClass = computed(() => (isGrid.value ? 'grid-mode' : 'follow-mode'))

const config = computed(() => {
  const map = {
    favorites: { title: '我的收藏', empty: '还没有收藏', api: favoriteApi.list, video: true },
    likes: { title: '我喜欢的', empty: '还没有喜欢的作品', api: userApi.likes, video: true },
    history: { title: '观看历史', empty: '还没有浏览记录', api: historyApi.list, video: true },
    following: { title: '关注', empty: '还没有关注的人', api: userApi.following, video: false },
    fans: { title: '粉丝', empty: '还没有粉丝', api: userApi.fans, video: false }
  }
  return map[type.value] || map.favorites
})
const title = computed(() => config.value.title)
const emptyText = computed(() => config.value.empty)

const items = ref([])
const loading = ref(false)
const booting = ref(true)
const error = ref('')
const hasMore = ref(true)
const page = ref(0)
let reqSeq = 0

const keyword = ref('')
const searchOpen = ref(false)
const searchInput = ref(null)
const filtered = computed(() => type.value === 'history' && keyword.value.trim() !== '')
const displayItems = computed(() => {
  if (!filtered.value) return items.value
  const kw = keyword.value.trim().toLowerCase()
  return items.value.filter((it) => String(it.title || '').toLowerCase().includes(kw))
})

const toastMsg = ref('')
let toastTimer = null
function toast(msg) {
  toastMsg.value = msg
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toastMsg.value = '' }, 1800)
}

function goBack() {
  if (window.history.length > 1) router.back()
  else router.replace('/profile')
}

function normalize(row, idx) {
  if (!row || typeof row !== 'object') return null
  if (config.value.video) {
    const v = row.video && typeof row.video === 'object' ? row.video : row
    const vid = Number(v.id || row.video_id || row.id || 0)
    const coverRaw = v.cover_url || v.cover || (Array.isArray(v.cover_urls) ? v.cover_urls[0] : '') || row.cover_url || row.cover
    const cover = coverRaw ? assetUrl(coverRaw) : ''
    const title = v.title || v.desc || row.title || '未命名作品'
    const dead = v.id === null || v.is_deleted === 1 || Number(v.status || 1) === 0 || (!v.title && !cover && !!row.video_id)
    const sec = String(v.section || row.section || '')
      return { uid: `${vid}-${idx}`, id: vid, title, cover, dead, section: sec, duration: Number(v.duration) || 0 }
  }
  const uid = Number(row.user_id || row.id || idx)
  const nickname = row.nickname || '未知用户'
  const idLine = `ID：${row.user_no ?? 0}`
  const sub = row.bio ? `${idLine} · ${row.bio}` : idLine
  return {
    uid,
    id: uid,
    title: nickname,
    sub,
    cover: row.avatar ? assetUrl(row.avatar) : '',
    following: !!Number(row.is_following ?? 0),
    mutual: !!Number(row.is_mutual ?? row.is_fan ?? 0)
  }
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

async function load(reset = false) {
  if (loading.value && !reset) return
  if (reset) {
    page.value = 0
    hasMore.value = true
    items.value = []
    error.value = ''
    booting.value = true
  }
  if (!hasMore.value && !reset) return
  const seq = ++reqSeq
  loading.value = true
  error.value = ''
  try {
    const next = page.value + 1
    const data = await config.value.api({ page: next, limit: 24 })
    if (seq !== reqSeq) return
    const raw = Array.isArray(data) ? data : (data?.list || data?.items || [])
    const list = raw.map(normalize).filter(Boolean)
    items.value = reset ? list : items.value.concat(list)
    page.value = next
    hasMore.value = data && typeof data === 'object' && !Array.isArray(data)
      ? (data.has_more != null ? !!Number(data.has_more) : list.length >= 24)
      : list.length >= 24
    if (reset && list.length) await waitImages(list.slice(0, config.value.video ? 6 : 8).map((x) => x.cover))
  } catch (e) {
    if (seq !== reqSeq) return
    error.value = e?.message || '加载失败，请重试'
  } finally {
    if (seq === reqSeq) {
      loading.value = false
      booting.value = false
    }
  }
}

function onScroll(e) {
  if (filtered.value) return
  const el = e.target
  if (el.scrollHeight - el.scrollTop - el.clientHeight < 160) load(false)
}

function onGridScroll() {
  // 网格页滚动容器在根节点内部，由 .grid-body 自身处理
}

function toggleSearch(forceHide = false) {
  const show = forceHide ? false : !searchOpen.value
  searchOpen.value = show
  if (show) {
    nextTick(() => searchInput.value?.focus())
  } else {
    keyword.value = ''
  }
}

/* 点击封面进播放页（网页版走长视频详情） */
let pressTimer = null
let longPressed = false
function onPressStart(e, it) {
  if (type.value !== 'favorites') return
  longPressed = false
  clearTimeout(pressTimer)
  pressTimer = setTimeout(() => {
    longPressed = true
    unfav.item = it
    unfav.open = true
  }, 600)
}
function onPressEnd() {
  clearTimeout(pressTimer)
  pressTimer = null
}
function onCellClick(it) {
  if (longPressed) { longPressed = false; return }
  if (!it?.id) return
  if (it.dead) {
    toast('作品已下架')
    return
  }
  const playable = displayItems.value.filter(x => x && x.id && !x.dead)
  const index = Math.max(0, playable.findIndex(x => String(x.id) === String(it.id)))
  if (!playable.length) return
  const clickedSection = it.section || ''
  setPlayQueue({
    items: playable.map(x => ({
      id: x.id,
      title: x.title || '',
      cover: x.cover || '',
      section: x.section || '',
      duration: Number(x.duration) || 0
    })),
    index,
    section: clickedSection,
    detailSection: clickedSection
  })
  router.push({ path: '/play/' + it.id })
}

const unfav = reactive({ open: false, busy: false, item: null })
async function confirmUnfavorite() {
  if (unfav.busy || !unfav.item) return
  unfav.busy = true
  try {
    await favoriteApi.toggle(unfav.item.id)
    items.value = items.value.filter((x) => x.id !== unfav.item.id)
    unfav.open = false
    toast('已取消收藏')
  } catch (e) {
    toast(e?.message || '操作失败，请重试')
  } finally {
    unfav.busy = false
  }
}

const clearDialog = ref(false)
const clearBusy = ref(false)
function openClear() {
  clearDialog.value = true
}
async function confirmClear() {
  if (clearBusy.value) return
  clearBusy.value = true
  try {
    await historyApi.clear()
    items.value = []
    hasMore.value = false
    keyword.value = ''
    searchOpen.value = false
    clearDialog.value = false
    toast('已清空浏览记录')
  } catch (e) {
    toast(e?.message || '清空失败，请重试')
  } finally {
    clearBusy.value = false
  }
}

/* 关注 / 回关 / 取消关注 */
const unfollow = reactive({ open: false, busy: false, item: null })
function openUser(u) {
  const id = u?.uid || u?.id || u?.user_id
  if (!id) return
  router.push({ name: 'userHome', params: { id } })
}
async function doFollow(u) {
  try {
    await userApi.follow(u.id)
    u.following = true
    u.mutual = true
    toast('已关注')
  } catch (e) {
    toast(e?.message || '关注失败，请重试')
  }
}
function askUnfollow(u) {
  unfollow.item = u
  unfollow.open = true
}
async function confirmUnfollow() {
  if (unfollow.busy || !unfollow.item) return
  unfollow.busy = true
  try {
    await userApi.unfollow(unfollow.item.id)
    items.value = items.value.filter((x) => x.uid !== unfollow.item.uid)
    unfollow.open = false
    toast('已取消关注')
  } catch (e) {
    toast(e?.message || '操作失败，请重试')
  } finally {
    unfollow.busy = false
  }
}

/* 网格页滚动：监听 .grid-body 自身 */
function bindGridScroll() {
  const el = document.querySelector('.grid-body')
  if (el) el.addEventListener('scroll', onScroll, { passive: true })
}
onMounted(() => {
  load(true)
  nextTick(bindGridScroll)
})
onBeforeUnmount(() => {
  clearTimeout(pressTimer)
  clearTimeout(toastTimer)
  const el = document.querySelector('.grid-body')
  if (el) el.removeEventListener('scroll', onScroll)
})
watch(type, async () => {
  keyword.value = ''
  searchOpen.value = false
  await nextTick()
  bindGridScroll()
  load(true)
})
</script>

<style scoped>
.list-page { position: relative; flex: 1; min-height: 0; display: flex; flex-direction: column; overflow: hidden; color: #F5F5F7; }
.list-page.grid-mode { background: #0E0E10; }
.list-page.follow-mode { background: #171B24; }

/* 顶栏共用 */
.back-btn { flex: none; width: 40px; height: 40px; border: 0; padding: 8px; background: transparent; display: flex; align-items: center; justify-content: center; cursor: pointer; box-sizing: border-box; }
.grid-topbar { flex: none; position: relative; min-height: 56px; display: flex; align-items: center; justify-content: space-between; padding: 8px 8px 8px 8px; box-sizing: border-box; }
.grid-title { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); max-width: 62%; font-size: 17px; font-weight: 700; color: #F5F5F7; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.grid-title.history { font-weight: 500; }
.right-holder { width: 40px; height: 1px; }
.history-back { width: 28px; height: 28px; margin-left: 6px; padding: 2px; }
.history-actions { display: flex; align-items: center; gap: 22px; margin-right: 8px; }
.icon-btn { width: 28px; height: 28px; border: 0; padding: 0; background: transparent; display: flex; align-items: center; justify-content: center; cursor: pointer; }

/* 历史搜索条 */
.history-search { flex: none; height: 40px; margin: 0 12px 6px; padding: 0 6px 0 12px; border-radius: 20px; background: #1C1C22; display: flex; align-items: center; box-sizing: border-box; }
.search-input { flex: 1; min-width: 0; height: 100%; margin-left: 8px; padding: 0; border: 0; outline: none; background: transparent; color: #F5F5F7; font-size: 14px; font-family: inherit; }
.search-input::placeholder { color: #B8B8C0; }
.search-cancel { flex: none; height: 100%; padding: 0 10px 0 8px; border: 0; background: transparent; color: #B8B8C0; font-size: 13px; font-family: inherit; cursor: pointer; }

/* 封面网格 */
.grid-body { position: relative; flex: 1; min-height: 0; overflow-y: auto; -webkit-overflow-scrolling: touch; scrollbar-width: none; }
.grid-body::-webkit-scrollbar { display: none; }
.grid-state { min-height: 100%; box-sizing: border-box; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 32px; }
.state-text { font-size: 14px; color: #B8B8C0; text-align: center; line-height: 20px; }
.two-dot { display: flex; gap: 8px; align-items: center; height: 20px; }
.two-dot i { width: 8px; height: 8px; border-radius: 50%; background: #FF2C55; animation: listBounce 1s infinite ease-in-out; }
.two-dot i:last-child { animation-delay: .15s; background: #F5F5F7; }
.two-dot.small i { width: 6px; height: 6px; }
@keyframes listBounce { 0%, 80%, 100% { transform: translateY(0); opacity: .45; } 40% { transform: translateY(-7px); opacity: 1; } }
.retry-btn { height: 44px; margin-top: 16px; padding: 0 28px; border: 0; border-radius: 4px; background: #FF2C55; color: #ffffff; font-size: 14px; font-weight: 600; font-family: inherit; cursor: pointer; }
.cover-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 1px; padding: 16px 0 12px; }
.cover-cell { position: relative; aspect-ratio: 3 / 4; width: 100%; padding: 0; margin: 0; border: 0; border-radius: 1px; background: #1C1C22; overflow: hidden; cursor: pointer; display: block; -webkit-touch-callout: none; user-select: none; }
.cover-cell img { width: 100%; height: 100%; object-fit: cover; display: block; pointer-events: none; }
.dead-tag { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); padding: 2px 6px; border-radius: 2px; background: rgba(0, 0, 0, 0.6); color: #fff; font-size: 10px; white-space: nowrap; }
.grid-more { display: flex; justify-content: center; padding: 0 0 12px; }
.grid-skeleton { background: #0E0E10; overflow: hidden; }
.grid-skeleton .cover-grid { padding: 16px 0 12px; }
.sk-cover { display: block; width: 100%; aspect-ratio: 3 / 4; border-radius: 1px; background: #1C1C22; }

/* 关注/粉丝列表 */
.follow-topbar { flex: none; min-height: 56px; display: flex; align-items: center; padding: 0 12px 0 8px; box-sizing: border-box; }
.follow-back { margin-right: 2px; }
.follow-title { margin-left: 10px; font-size: 17px; font-weight: 700; color: #F5F5F7; }
.follow-body { position: relative; flex: 1; min-height: 0; overflow-y: auto; -webkit-overflow-scrolling: touch; padding-bottom: 12px; box-sizing: border-box; scrollbar-width: none; }
.follow-body::-webkit-scrollbar { display: none; }
.follow-state { min-height: 100%; box-sizing: border-box; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 32px; }
.follow-row { display: flex; align-items: center; padding: 12px 16px; box-sizing: border-box; }
.avatar-btn { flex: none; width: 46px; height: 46px; border-radius: 50%; border: 0; padding: 0; background: #202530; overflow: hidden; display: flex; align-items: center; justify-content: center; color: #B8B8C0; font-size: 18px; font-weight: 700; cursor: pointer; }
.avatar-btn img { width: 100%; height: 100%; object-fit: cover; display: block; }
.follow-main { flex: 1; min-width: 0; margin-left: 12px; padding: 0; border: 0; background: transparent; display: flex; flex-direction: column; align-items: flex-start; text-align: left; font-family: inherit; cursor: pointer; }
.follow-name { display: block; width: 100%; font-size: 15px; font-weight: 700; color: #F5F5F7; line-height: 20px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.follow-sub { display: block; width: 100%; margin-top: 4px; font-size: 12px; color: #B8B8C0; line-height: 16px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mutual-label { flex: none; margin-right: 8px; font-size: 12px; color: #B8B8C0; white-space: nowrap; }
.action-btn { flex: none; height: 32px; min-width: 76px; padding: 0 14px; border: 0; border-radius: 4px; font-size: 13px; font-family: inherit; font-weight: 500; cursor: pointer; white-space: nowrap; box-sizing: border-box; }
.action-btn.accent { background: #FF2C55; color: #ffffff; }
.action-btn.followed { background: #202530; color: #B8B8C0; }
.follow-more { display: flex; justify-content: center; padding: 8px 0 12px; }
.follow-skeleton { background: #171B24; overflow: hidden; padding-top: 2px; }
.sk-follow-row { display: flex; align-items: center; padding: 12px 16px; box-sizing: border-box; }
.sk-ava { flex: none; width: 46px; height: 46px; border-radius: 50%; background: #202530; }
.sk-lines { flex: 1; min-width: 0; margin-left: 12px; }
.sk-line { display: block; height: 12px; border-radius: 6px; background: #202530; }
.sk-line.l1 { width: 38%; height: 14px; }
.sk-line.l2 { width: 58%; height: 10px; margin-top: 9px; opacity: .72; }
.sk-action { flex: none; width: 76px; height: 32px; border-radius: 4px; background: #202530; margin-left: 12px; }

/* 弹窗（AppDialog） */
.dialog-mask { position: absolute; inset: 0; z-index: 30; background: rgba(0, 0, 0, 0.6); display: flex; align-items: center; justify-content: center; padding: 32px; }
.app-dialog { width: 100%; max-width: 300px; padding: 22px 20px 14px; border-radius: 18px; background: #1C1C22; box-sizing: border-box; text-align: center; }
.dialog-title { font-size: 16px; font-weight: 700; color: #F5F5F7; line-height: 22px; }
.dialog-sub { margin-top: 8px; font-size: 13px; color: #B8B8C0; line-height: 18px; }
.dialog-actions { display: flex; gap: 10px; margin-top: 20px; }
.dialog-btn { flex: 1; height: 42px; border: 0; border-radius: 999px; font-size: 14px; font-weight: 600; font-family: inherit; cursor: pointer; }
.dialog-btn.ghost { background: #202530; color: #B8B8C0; }
.dialog-btn.primary { background: #FF2C55; color: #ffffff; }
.dialog-btn:disabled { opacity: 0.55; }
.toast { position: absolute; left: 50%; bottom: 60px; transform: translateX(-50%); z-index: 40; padding: 9px 16px; border-radius: 20px; background: rgba(0, 0, 0, 0.78); color: #fff; font-size: 13px; white-space: nowrap; }
</style>




