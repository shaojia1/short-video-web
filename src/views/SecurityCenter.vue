<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { userApi } from '@/api'
import { useAppStateStore } from '@/stores/appState'
import SubHeader from '@/components/SubHeader.vue'

const router = useRouter()
const appState = useAppStateStore()
const loading = ref(true)
const busy = ref(false)
const status = reactive({ has_pay_password: false })
const dialog = reactive({ open: false, old_password: '', password: '', confirm: '' })
const errorText = ref('')
const toastMsg = ref('')
let toastTimer = null

const hasPay = computed(() => !!status.has_pay_password)

function toast(msg) {
  toastMsg.value = msg
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toastMsg.value = '' }, 2400)
}

async function loadStatus() {
  try {
    const d = await userApi.securityStatus()
    status.has_pay_password = !!d?.has_pay_password
  } catch (e) {
    toast(e?.message || '安全信息加载失败，请稍后重试')
  } finally {
    loading.value = false
  }
}

function openDialog() {
  dialog.old_password = ''
  dialog.password = ''
  dialog.confirm = ''
  errorText.value = ''
  dialog.open = true
}

async function submit() {
  if (busy.value) return
  if (hasPay.value && !/^\d{6}$/.test(dialog.old_password.trim())) { errorText.value = '请输入 6 位数字原支付密码'; return }
  if (!/^\d{6}$/.test(dialog.password.trim())) { errorText.value = '请输入 6 位数字支付密码'; return }
  if (dialog.password.trim() !== dialog.confirm.trim()) { errorText.value = '两次输入的支付密码不一致，请重新设置'; return }
  busy.value = true
  errorText.value = ''
  try {
    const payload = { password: dialog.password.trim() }
    if (hasPay.value) payload.old_password = dialog.old_password.trim()
    await userApi.setPayPassword(payload)
    dialog.open = false
    toast(hasPay.value ? '支付密码修改成功' : '支付密码设置成功')
    loadStatus()
  } catch (e) {
    errorText.value = e?.message || '操作失败，请稍后重试'
  } finally {
    busy.value = false
  }
}

onMounted(loadStatus)
</script>

<template>
  <div class="sub-page">
    <SubHeader title="安全中心" />
    <div class="scroll">
      <div class="inner">
        <div class="card">
          <button class="sec-row" type="button" @click="openDialog">
            <div class="sec-main">
              <div class="sec-title">支付密码</div>
              <div class="sec-desc">仅用于余额提现验证，金币消费无需支付密码</div>
            </div>
            <span class="sec-action">{{ hasPay ? '修改支付密码' : '设置支付密码' }}</span>
            <span class="arrow">›</span>
          </button>
        </div>

        <div class="tip-card">
          <div class="tip-title">支付密码说明</div>
          <div class="tip-text">· 支付密码为 6 位数字，仅在「余额提现」时验证；<br />· 金币消费、会员购买、解锁作品等无需支付密码；<br />· 忘记支付密码可联系在线客服申诉重置。</div>
        </div>

        <button v-if="appState.kfOpen" class="appeal" type="button" @click="router.push('/service')">联系在线客服申诉</button>
      </div>
    </div>

    <div v-if="dialog.open" class="mask" @click.self="dialog.open = false">
      <div class="sheet">
        <div class="sheet-title">{{ hasPay ? '修改支付密码' : '设置支付密码' }}</div>
        <template v-if="hasPay">
          <div class="label">验证原支付密码</div>
          <input v-model="dialog.old_password" class="input" type="password" inputmode="numeric" maxlength="6" placeholder="请输入 6 位数字原支付密码" />
        </template>
        <div class="label">新支付密码</div>
        <input v-model="dialog.password" class="input" type="password" inputmode="numeric" maxlength="6" placeholder="请设置 6 位数字支付密码" />
        <div class="label">确认支付密码</div>
        <input v-model="dialog.confirm" class="input" type="password" inputmode="numeric" maxlength="6" placeholder="请再次输入确认" />
        <div v-if="errorText" class="error">{{ errorText }}</div>
        <div class="dialog-actions">
          <button class="dialog-btn cancel" type="button" @click="dialog.open = false">取消</button>
          <button class="dialog-btn ok" type="button" :disabled="busy" @click="submit">{{ busy ? '处理中…' : '确定' }}</button>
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
.inner { padding: 12px 10px 30px; }
.card { padding: 4px 0; border-radius: 16px; border: 1px solid #2C3444; background: #202530; overflow: hidden; }
.sec-row { width: 100%; min-height: 64px; padding: 12px 16px; border: 0; background: transparent; display: flex; align-items: center; text-align: left; color: inherit; cursor: pointer; }
.sec-main { flex: 1; min-width: 0; }
.sec-title { font-size: 15px; color: #F5F5F7; line-height: 1.3; }
.sec-desc { margin-top: 3px; font-size: 11px; color: #B8B8C0; line-height: 1.4; }
.sec-action { font-size: 12px; color: #FF6B8A; }
.arrow { margin-left: 6px; font-size: 16px; color: #7A7A85; line-height: 1; }
.tip-card { margin-top: 10px; padding: 14px; border-radius: 16px; border: 1px solid #2C3444; background: #202530; }
.tip-title { font-size: 13px; font-weight: 700; color: #F5F5F7; }
.tip-text { margin-top: 8px; font-size: 12px; color: #B8B8C0; line-height: 1.65; }
.appeal { width: 100%; margin-top: 16px; padding: 12px; border: 0; background: transparent; color: #FF6B8A; font-size: 13px; text-align: center; cursor: pointer; }
.mask { position: absolute; inset: 0; z-index: 90; background: rgba(0,0,0,.6); display: flex; align-items: center; justify-content: center; padding: 24px; }
.sheet { width: 100%; max-width: 330px; padding: 20px 16px 14px; border-radius: 16px; background: #202530; border: 1px solid #2C3444; }
.sheet-title { margin-bottom: 14px; font-size: 16px; font-weight: 700; color: #F5F5F7; text-align: center; }
.label { margin-top: 10px; font-size: 12px; color: #B8B8C0; }
.input { width: 100%; height: 44px; margin-top: 6px; padding: 0 12px; border-radius: 10px; border: 1px solid #2C3444; background: #171B24; color: #F5F5F7; font-size: 15px; letter-spacing: 2px; outline: 0; box-sizing: border-box; }
.input::placeholder { font-size: 13px; letter-spacing: 0; color: #7A7A85; }
.error { margin-top: 10px; font-size: 12px; color: #FF4D6D; text-align: center; }
.dialog-actions { margin-top: 16px; display: flex; gap: 10px; }
.dialog-btn { flex: 1; height: 40px; border-radius: 10px; border: 1px solid #2C3444; font-size: 13px; cursor: pointer; }
.dialog-btn.cancel { background: transparent; color: #B8B8C0; }
.dialog-btn.ok { background: #FF2C55; border-color: #FF2C55; color: #fff; font-weight: 600; }
.toast { position: absolute; left: 50%; bottom: 36px; transform: translateX(-50%); max-width: 80%; padding: 10px 16px; border-radius: 10px; background: rgba(0,0,0,.82); color: #fff; font-size: 13px; z-index: 95; text-align: center; }
</style>
