<template>
  <div class="msg-page">
    <SubHeader title="消息中心" back="/profile" />
    <div class="msg-tabs">
      <button v-for="t in tabs" :key="t.key" type="button" class="msg-tab" :class="{ on: cat === t.key }" @click="switchTab(t.key)">
        {{ t.label }}<em v-if="countOf(t.key) > 0">{{ countOf(t.key) > 99 ? '99+' : countOf(t.key) }}</em>
      </button>
    </div>
    <div class="msg-actions">
      <span>{{ totalCount }} 条消息 · {{ unreadCount }} 条未读</span>
      <button v-if="unreadCount > 0" type="button" class="msg-link" @click="readAll">全部已读</button>
    </div>
    <div class="msg-body">
      <Transition name="sv-fade">
        <div v-if="loading" class="msg-skeleton sv-sk-panel" aria-hidden="true">
          <div class="msg-sk-inner">
            <div v-for="n in 6" :key="n" class="msg-sk-card">
              <div class="msg-sk-head">
                <span class="sv-sk-box msg-sk-pill"></span>
                <span class="sv-sk-box msg-sk-time"></span>
              </div>
              <span class="sv-sk-box msg-sk-title"></span>
              <span class="sv-sk-box msg-sk-line"></span>
              <span class="sv-sk-box msg-sk-line short"></span>
            </div>
          </div>
        </div>
      </Transition>
      <template v-if="!loading && !list.length">
        <div class="msg-empty">暂时没有消息</div>
      </template>
      <template v-else-if="!loading">
        <div v-for="m in list" :key="m.id" class="msg-card" :class="{ unread: !m.is_read }" @click="openDetail(m)">
          <div class="msg-card-head">
            <span class="msg-cat">{{ m.category_name || '消息' }}</span>
            <span class="msg-time">{{ m.create_time || '' }}</span>
          </div>
          <div class="msg-title">{{ m.title || '' }}</div>
          <div class="msg-content">{{ m.content || '' }}</div>
          <div v-if="m.link" class="msg-link-btn">查看详情 ›</div>
        </div>
        <button v-if="hasMore" type="button" class="msg-more" :disabled="loadingMore" @click="loadMore">{{ loadingMore ? '加载中…' : '加载更多' }}</button>
      </template>
    </div>

    <div v-if="active" class="msg-mask" @click.self="active = null">
      <div class="msg-sheet">
        <div class="msg-sheet-head">
          <span>{{ active.category_name || '消息' }}</span>
          <button type="button" class="msg-close" @click="active = null">×</button>
        </div>
        <div class="msg-sheet-body">
          <div class="msg-sheet-title">{{ active.title }}</div>
          <div class="msg-sheet-time">{{ active.create_time || '' }}</div>
          <div class="msg-sheet-content">{{ active.content || '' }}</div>
        </div>
        <div class="msg-sheet-foot">
          <button v-if="active.link" type="button" class="msg-btn primary" @click="goLink(active.link)">前往查看</button>
          <button type="button" class="msg-btn" @click="removeOne(active)">删除</button>
        </div>
      </div>
    </div>
    <div v-if="toastMsg" class="toast">{{ toastMsg }}</div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import SubHeader from '@/components/SubHeader.vue'
import { messageApi } from '@/api'

const router = useRouter()
const tabs = [
  { key: '', label: '全部' },
  { key: 'interaction', label: '互动' },
  { key: 'system', label: '系统' },
  { key: 'announcement', label: '公告' },
  { key: 'service', label: '客服' }
]
const cat = ref('')
const list = ref([])
const page = ref(1)
const hasMore = ref(false)
const loading = ref(true)
const loadingMore = ref(false)
const summary = ref({})
const active = ref(null)
const toastMsg = ref('')
let toastTimer = null

const totalCount = computed(() => Number(summary.value.total || 0))
const unreadCount = computed(() => Number(summary.value.unread || 0))
function countOf(key) {
  if (!key) return unreadCount.value
  const row = (summary.value.categories || []).find((x) => x && x.key === key)
  return Number(row?.unread || 0)
}
function toast(msg) {
  toastMsg.value = msg
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toastMsg.value = '' }, 2000)
}
async function loadSummary() {
  try { summary.value = await messageApi.summary() || {} } catch (_) {}
}
async function loadList(reset = true) {
  if (reset) { loading.value = true; page.value = 1; list.value = [] }
  try {
    const data = await messageApi.list({ category: cat.value, page: page.value, limit: 20 })
    const rows = data?.list || []
    list.value = reset ? rows : list.value.concat(rows)
    hasMore.value = !!data?.has_more
  } catch (e) { toast(e?.message || '加载失败') } finally { loading.value = false; loadingMore.value = false }
}
function switchTab(k) {
  if (cat.value === k) return
  cat.value = k
  loadList(true)
}
function loadMore() {
  if (loadingMore.value) return
  loadingMore.value = true
  page.value += 1
  loadList(false)
}
async function openDetail(m) {
  active.value = m
  if (!m.is_read) {
    m.is_read = 1
    try { await messageApi.read({ ids: [m.id] }); loadSummary() } catch (_) {}
  }
}
async function readAll() {
  try {
    await messageApi.read({ all: 1, category: cat.value })
    list.value.forEach((m) => { m.is_read = 1 })
    await loadSummary()
    toast('已全部标为已读')
  } catch (e) { toast(e?.message || '操作失败') }
}
async function removeOne(m) {
  try {
    await messageApi.remove({ ids: [m.id] })
    list.value = list.value.filter((x) => x.id !== m.id)
    active.value = null
    await loadSummary()
    toast('已删除')
  } catch (e) { toast(e?.message || '删除失败') }
}
function goLink(link) {
  active.value = null
  const url = String(link || '').trim()
  if (!url) return
  if (/^https?:\/\//i.test(url)) {
    window.open(url, '_blank', 'noopener,noreferrer')
    return
  }
  if (url.startsWith('/') && !url.startsWith('//')) {
    router.push(url).catch(() => {})
  }
}
onMounted(async () => {
  await Promise.all([loadSummary(), loadList(true)])
})
</script>

<style scoped>
.msg-page { position: relative; flex: 1; width: 100%; height: 100%; min-width: 0; display: flex; flex-direction: column; background: #0d1016; color: #eef1f7; overflow: hidden; box-sizing: border-box; }
.msg-tabs { flex: none; display: flex; gap: 8px; padding: 10px 10px 6px; overflow-x: auto; scrollbar-width: none; }
.msg-tabs::-webkit-scrollbar { display: none; }
.msg-tab { position: relative; flex: none; border: 0; padding: 7px 15px; border-radius: 999px; background: #1a1f2b; color: #aab2c5; font-size: 13px; }
.msg-tab.on { background: linear-gradient(135deg, #5b7cfa, #7d5cff); color: #fff; font-weight: 600; }
.msg-tab em { font-style: normal; margin-left: 5px; min-width: 16px; height: 16px; line-height: 16px; padding: 0 4px; display: inline-block; border-radius: 8px; background: #ff4d6d; color: #fff; font-size: 10px; text-align: center; box-sizing: border-box; }
.msg-actions { flex: none; display: flex; justify-content: space-between; align-items: center; padding: 6px 10px 10px; font-size: 12px; color: #8b93a7; }
.msg-link { background: none; border: 0; color: #7c9bff; font-size: 12px; padding: 6px 8px; }
.msg-body { position: relative; flex: 1; min-height: 0; overflow-y: auto; -webkit-overflow-scrolling: touch; padding: 0 10px 30px; box-sizing: border-box; display: flex; flex-direction: column; gap: 10px; }
.msg-skeleton { background: #0d1016; z-index: 5; }
.msg-skeleton.sv-fade-leave-active { transition: opacity .32s ease; }
.msg-skeleton.sv-fade-enter-active { transition: none; }
.msg-skeleton.sv-fade-enter-from { opacity: 1; }
.msg-sk-inner { display: flex; flex-direction: column; gap: 10px; padding: 0 10px 30px; box-sizing: border-box; }
.msg-sk-card { flex: none; min-height: 92px; padding: 13px 14px; border-radius: 14px; border: 1px solid #232939; background: #171c27; box-sizing: border-box; }
.msg-sk-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; }
.msg-sk-pill { width: 46px; height: 18px; border-radius: 9px; }
.msg-sk-time { width: 72px; height: 10px; border-radius: 5px; opacity: .7; }
.msg-sk-title { display: block; width: 58%; height: 15px; border-radius: 7px; margin-bottom: 10px; }
.msg-sk-line { display: block; width: 92%; height: 12px; border-radius: 6px; margin-top: 8px; }
.msg-sk-line.short { width: 64%; }
.msg-card { background: #171c27; border: 1px solid #232939; border-radius: 14px; padding: 13px 14px; cursor: pointer; position: relative; }
.msg-card.unread { border-color: rgba(108, 141, 255, .45); }
.msg-card.unread::before { content: ''; position: absolute; left: 5px; top: 18px; width: 6px; height: 6px; border-radius: 50%; background: #ff4d6d; }
.msg-card-head { display: flex; justify-content: space-between; font-size: 11px; color: #8b93a7; margin-bottom: 6px; }
.msg-cat { color: #9db4ff; background: rgba(108, 141, 255, .12); padding: 1px 8px; border-radius: 8px; }
.msg-title { font-size: 15px; font-weight: 600; line-height: 21px; }
.msg-content { font-size: 13px; color: #a8b0c2; line-height: 19px; margin-top: 5px; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.msg-link-btn { margin-top: 7px; font-size: 12px; color: #7c9bff; }
.msg-empty { text-align: center; color: #778096; padding: 70px 0; font-size: 13px; }
.msg-more { border: 0; background: #1a1f2b; color: #9aa5bb; border-radius: 10px; padding: 10px; font-size: 13px; margin-top: 4px; }
.msg-mask { position: fixed; inset: 0; z-index: 90; background: rgba(0,0,0,.55); display: flex; align-items: flex-end; }
.msg-sheet { width: 100%; max-height: 80vh; background: #171c27; border-radius: 18px 18px 0 0; display: flex; flex-direction: column; }
.msg-sheet-head { display: flex; justify-content: space-between; align-items: center; padding: 15px 18px 10px; font-size: 14px; color: #9db4ff; }
.msg-close { border: 0; background: none; color: #8b93a7; font-size: 24px; line-height: 1; }
.msg-sheet-body { padding: 6px 18px 14px; overflow-y: auto; }
.msg-sheet-title { font-size: 18px; font-weight: 700; line-height: 25px; }
.msg-sheet-time { font-size: 12px; color: #7b8398; margin: 6px 0 12px; }
.msg-sheet-content { font-size: 14px; color: #c6ccda; line-height: 22px; white-space: pre-wrap; }
.msg-sheet-foot { display: flex; gap: 10px; padding: 10px 18px calc(14px + env(safe-area-inset-bottom)); border-top: 1px solid #222838; }
.msg-btn { flex: 1; height: 42px; border: 0; border-radius: 12px; background: #232939; color: #c6ccda; font-size: 14px; }
.msg-btn.primary { background: linear-gradient(135deg, #5b7cfa, #7d5cff); color: #fff; font-weight: 600; }
.toast { position: fixed; left: 50%; bottom: 90px; transform: translateX(-50%); background: rgba(25, 30, 42, .95); color: #fff; padding: 9px 16px; border-radius: 10px; font-size: 13px; z-index: 120; }
</style>