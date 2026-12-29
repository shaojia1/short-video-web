<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { userApi } from '@/api'
import SubHeader from '@/components/SubHeader.vue'

const loading = ref(true)
const error = ref('')
const busy = ref(false)
const devices = ref([])
const toastMsg = ref('')
let toastTimer = null

const confirm = reactive({ open: false, action: '', id: 0, title: '', message: '' })

const otherCount = computed(() => devices.value.filter(d => !d.is_current).length)

function toast(msg) {
  toastMsg.value = msg
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toastMsg.value = '' }, 2400)
}

function fmtTime(v) {
  const s = String(v || '')
  return s.length >= 16 ? s.slice(0, 16) : (s || '未知')
}

async function load() {
  loading.value = true
  error.value = ''
  try {
    const d = await userApi.devices()
    devices.value = Array.isArray(d?.devices) ? d.devices : []
  } catch (e) {
    error.value = e?.message || '设备列表加载失败，请稍后重试'
  } finally {
    loading.value = false
  }
}

function askKickOther() {
  if (busy.value || otherCount.value <= 0) return
  confirm.open = true
  confirm.action = 'others'
  confirm.id = 0
  confirm.title = '下线其他设备'
  confirm.message = `确定下线除当前设备外的 ${otherCount.value} 台设备吗？下线后这些设备需要重新登录。`
}

function askKickOne(d) {
  if (busy.value || d.is_current) return
  confirm.open = true
  confirm.action = 'one'
  confirm.id = d.id
  confirm.title = '下线设备'
  confirm.message = `确定下线「${d.device_name}」吗？下线后该设备需要重新登录。`
}

async function doConfirm() {
  if (busy.value) return
  busy.value = true
  try {
    if (confirm.action === 'others') {
      const d = await userApi.kickOtherDevices()
      toast(d?.count > 0 ? `已下线 ${d.count} 台设备` : '没有其他在线设备')
    } else {
      await userApi.kickDevice(confirm.id)
      toast('设备已下线')
    }
    confirm.open = false
    await load()
  } catch (e) {
    toast(e?.message || '操作失败，请稍后重试')
  } finally {
    busy.value = false
  }
}

onMounted(load)
</script>

<template>
  <div class="sub-page">
    <SubHeader title="设备管理" />
    <div class="scroll">
      <div class="inner">
        <div class="tip">
          <div class="tip-title">已登录设备</div>
          <div class="tip-text">这里只展示当前账号仍在有效期内、保持登录的设备。若发现陌生设备，建议立即下线并修改登录密码。</div>
        </div>

        <div v-if="loading" class="state">加载中…</div>
        <div v-else-if="error" class="state">
          <div>{{ error }}</div>
          <button class="retry-btn" type="button" @click="load">重试</button>
        </div>
        <div v-else-if="!devices.length" class="state">暂无登录设备</div>
        <div v-else class="card">
          <template v-for="(d, idx) in devices" :key="d.id">
            <div class="device-row">
              <div class="device-main">
                <div class="device-title">
                  <span class="device-name">{{ d.device_name }}</span>
                  <span v-if="d.is_current" class="badge">当前设备</span>
                </div>
                <div class="device-meta">IP：{{ d.ip || '未知' }}</div>
                <div class="device-meta">最近活跃：{{ fmtTime(d.last_active) }}</div>
                <div class="device-meta">登录时间：{{ fmtTime(d.created_at) }}</div>
              </div>
              <button v-if="!d.is_current" class="kick-btn" type="button" :disabled="busy" @click="askKickOne(d)">下线</button>
            </div>
            <div v-if="idx < devices.length - 1" class="line"></div>
          </template>
        </div>

        <button v-if="devices.length && otherCount > 0" class="kick-all" type="button" :disabled="busy" @click="askKickOther">
          {{ busy ? '处理中…' : '下线其他设备' }}
        </button>
      </div>
    </div>

    <div v-if="confirm.open" class="mask" @click.self="confirm.open = false">
      <div class="dialog">
        <div class="dialog-title">{{ confirm.title }}</div>
        <div class="dialog-msg">{{ confirm.message }}</div>
        <div class="dialog-actions">
          <button class="dialog-btn cancel" type="button" :disabled="busy" @click="confirm.open = false">取消</button>
          <button class="dialog-btn ok" type="button" :disabled="busy" @click="doConfirm">{{ busy ? '处理中…' : '确认下线' }}</button>
        </div>
      </div>
    </div>

    <div v-if="toastMsg" class="toast">{{ toastMsg }}</div>
  </div>
</template>

<style scoped>
.sub-page { position: relative; flex: 1; width: 100%; height: 100%; display: flex; flex-direction: column; background: linear-gradient(180deg, #141821 0%, #191E28 100%); overflow: hidden; color: #F5F5F7; }
.scroll { flex: 1; overflow-y: auto; -webkit-overflow-scrolling: touch; scrollbar-width: none; }
.scroll::-webkit-scrollbar { display: none; }
.inner { padding: 10px 10px 30px; }
.tip { padding: 14px; border-radius: 16px; border: 1px solid #2C3444; background: #202530; margin-bottom: 10px; }
.tip-title { font-size: 13px; font-weight: 700; color: #F5F5F7; }
.tip-text { margin-top: 6px; font-size: 12px; color: #B8B8C0; line-height: 1.6; }
.card { padding: 2px 0; border-radius: 16px; border: 1px solid #2C3444; background: #202530; overflow: hidden; }
.device-row { display: flex; align-items: center; gap: 10px; padding: 14px; }
.device-main { flex: 1; min-width: 0; }
.device-title { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.device-name { font-size: 15px; font-weight: 600; color: #F5F5F7; word-break: break-all; }
.badge { padding: 2px 7px; border-radius: 999px; background: rgba(255, 44, 85, .16); color: #FF6B8A; font-size: 11px; line-height: 1.4; }
.device-meta { margin-top: 4px; font-size: 12px; color: #B8B8C0; line-height: 1.45; word-break: break-all; }
.line { height: 0.5px; margin: 0 14px; background: #2C3444; }
.kick-btn { flex-shrink: 0; padding: 7px 12px; border-radius: 9px; border: 1px solid rgba(255, 107, 138, .45); background: transparent; color: #FF6B8A; font-size: 12px; cursor: pointer; }
.kick-btn:disabled, .kick-all:disabled { opacity: .55; cursor: default; }
.kick-all { width: 100%; height: 44px; margin-top: 14px; border: 0; border-radius: 12px; background: #FF2C55; color: #fff; font-size: 14px; font-weight: 600; cursor: pointer; }
.state { padding: 36px 12px; text-align: center; font-size: 13px; color: #B8B8C0; }
.retry-btn { margin-top: 10px; padding: 7px 14px; border-radius: 9px; border: 1px solid #3A4152; background: transparent; color: #F5F5F7; font-size: 12px; cursor: pointer; }
.mask { position: absolute; inset: 0; z-index: 90; background: rgba(0,0,0,.6); display: flex; align-items: center; justify-content: center; padding: 24px; }
.dialog { width: 100%; max-width: 330px; padding: 20px 16px 14px; border-radius: 16px; background: #202530; border: 1px solid #2C3444; }
.dialog-title { font-size: 16px; font-weight: 700; color: #F5F5F7; text-align: center; }
.dialog-msg { margin-top: 10px; font-size: 13px; color: #B8B8C0; line-height: 1.55; text-align: center; }
.dialog-actions { margin-top: 16px; display: flex; gap: 10px; }
.dialog-btn { flex: 1; height: 40px; border-radius: 10px; border: 1px solid #2C3444; font-size: 13px; cursor: pointer; }
.dialog-btn.cancel { background: transparent; color: #B8B8C0; }
.dialog-btn.ok { background: #FF2C55; border-color: #FF2C55; color: #fff; font-weight: 600; }
.toast { position: absolute; left: 50%; bottom: 36px; transform: translateX(-50%); max-width: 80%; padding: 10px 16px; border-radius: 10px; background: rgba(0,0,0,.82); color: #fff; font-size: 13px; z-index: 95; text-align: center; }
</style>