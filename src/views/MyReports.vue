<template>
  <div class="rep-page">
    <SubHeader title="我的举报" back="/profile" />
    <div class="rep-body">
      <Transition name="sv-fade">
        <div v-if="loading" class="rep-skeleton sv-sk-panel" aria-hidden="true">
          <div class="rep-sk-inner">
            <div v-for="n in 4" :key="n" class="rep-sk-card">
              <div class="rep-sk-head">
                <span class="sv-sk-box rep-sk-status"></span>
                <span class="sv-sk-box rep-sk-time"></span>
              </div>
              <span class="sv-sk-box rep-sk-title"></span>
              <span class="sv-sk-box rep-sk-line"></span>
              <span class="sv-sk-box rep-sk-line short"></span>
            </div>
          </div>
        </div>
      </Transition>
      <template v-if="!loading && !list.length">
        <div class="rep-empty">还没有提交过举报</div>
      </template>
      <template v-else-if="!loading">
        <div v-for="r in list" :key="r.id" class="rep-card">
          <div class="rep-head">
            <span class="rep-status" :class="'s' + (r.status || 0)">{{ r.status_text || statusName(r.status) }}</span>
            <span class="rep-time">{{ r.create_time || '' }}</span>
          </div>
          <div class="rep-target">{{ r.target_title || targetName(r.target_type) }}</div>
          <div class="rep-reason">举报原因：{{ r.reason || '—' }}</div>
          <div v-if="r.reply || r.handle_remark" class="rep-reply">
            <b>平台处理结果：</b>{{ r.reply || r.handle_remark }}
          </div>
          <div v-if="r.handle_time" class="rep-handle-time">处理时间：{{ r.handle_time }}</div>
        </div>
        <button v-if="hasMore" type="button" class="rep-more" :disabled="loadingMore" @click="loadMore">{{ loadingMore ? '加载中…' : '加载更多' }}</button>
      </template>
    </div>
    <div v-if="toastMsg" class="toast">{{ toastMsg }}</div>
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import SubHeader from '@/components/SubHeader.vue'
import { reportApi } from '@/api'

const list = ref([])
const page = ref(1)
const hasMore = ref(false)
const loading = ref(true)
const loadingMore = ref(false)
const toastMsg = ref('')
let toastTimer = null
function toast(msg) { toastMsg.value = msg; clearTimeout(toastTimer); toastTimer = setTimeout(() => { toastMsg.value = '' }, 2000) }
function statusName(s) {
  const n = Number(s)
  if (n === 0) return '待处理'
  if (n === 1) return '已处理'
  if (n === 2) return '已忽略'
  return '处理中'
}
function targetName(t) {
  const map = { video: '视频', post: '帖子', audio: '语音', gallery: '图集', user: '用户' }
  return map[t] || '内容'
}
async function load(reset = true) {
  if (reset) { loading.value = true; page.value = 1; list.value = [] }
  try {
    const data = await reportApi.my({ page: page.value, limit: 20 })
    const rows = data?.list || []
    list.value = reset ? rows : list.value.concat(rows)
    hasMore.value = !!data?.has_more
  } catch (e) { toast(e?.message || '加载失败') } finally { loading.value = false; loadingMore.value = false }
}
function loadMore() {
  if (loadingMore.value) return
  loadingMore.value = true
  page.value += 1
  load(false)
}
onMounted(() => load(true))
</script>

<style scoped>
.rep-page { position: relative; flex: 1; width: 100%; height: 100%; min-width: 0; display: flex; flex-direction: column; background: #0d1016; color: #eef1f7; overflow: hidden; box-sizing: border-box; }
.rep-body { position: relative; flex: 1; min-height: 0; overflow-y: auto; -webkit-overflow-scrolling: touch; padding: 10px 10px 30px; box-sizing: border-box; display: flex; flex-direction: column; gap: 10px; }
.rep-skeleton { background: #0d1016; z-index: 5; }
.rep-skeleton.sv-fade-leave-active { transition: opacity .32s ease; }
.rep-skeleton.sv-fade-enter-active { transition: none; }
.rep-skeleton.sv-fade-enter-from { opacity: 1; }
.rep-sk-inner { display: flex; flex-direction: column; gap: 10px; padding: 10px 10px 30px; box-sizing: border-box; }
.rep-sk-card { flex: none; min-height: 94px; padding: 13px 14px; border-radius: 14px; border: 1px solid #232939; background: #171c27; box-sizing: border-box; }
.rep-sk-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; }
.rep-sk-status { width: 46px; height: 18px; border-radius: 9px; }
.rep-sk-time { width: 72px; height: 10px; border-radius: 5px; opacity: .7; }
.rep-sk-title { display: block; width: 56%; height: 15px; border-radius: 7px; margin-bottom: 10px; }
.rep-sk-line { display: block; width: 86%; height: 12px; border-radius: 6px; margin-top: 8px; }
.rep-sk-line.short { width: 58%; }
.rep-card { background: #171c27; border: 1px solid #232939; border-radius: 14px; padding: 13px 14px; }
.rep-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 7px; }
.rep-status { font-size: 11px; padding: 2px 9px; border-radius: 8px; background: #2a3145; color: #aab2c5; }
.rep-status.s1 { background: rgba(56, 199, 142, .15); color: #45d39c; }
.rep-status.s2 { background: rgba(255, 159, 67, .15); color: #ffb05c; }
.rep-time { font-size: 11px; color: #7b8398; }
.rep-target { font-size: 15px; font-weight: 600; line-height: 21px; }
.rep-reason { font-size: 13px; color: #a8b0c2; margin-top: 5px; line-height: 19px; }
.rep-reply { margin-top: 9px; font-size: 13px; color: #cfe0ff; background: rgba(91, 124, 250, .12); border-radius: 10px; padding: 9px 11px; line-height: 19px; }
.rep-handle-time { margin-top: 6px; font-size: 11px; color: #7b8398; }
.rep-empty { text-align: center; color: #778096; padding: 70px 0; font-size: 13px; }
.rep-more { border: 0; background: #1a1f2b; color: #9aa5bb; border-radius: 10px; padding: 10px; font-size: 13px; margin-top: 4px; }
.toast { position: fixed; left: 50%; bottom: 90px; transform: translateX(-50%); background: rgba(25, 30, 42, .95); color: #fff; padding: 9px 16px; border-radius: 10px; font-size: 13px; z-index: 120; }
</style>