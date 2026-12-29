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
const status = reactive({ login_2fa_enabled: false, has_security_code: false })
const toastMsg = ref('')
let toastTimer = null
const confirm = reactive({ open: false, title: '', message: '', action: '' })
const codeDialog = reactive({ open: false, old_code: '', code: '', confirm: '' })
const disableDialog = reactive({ open: false, code: '', password: '' })
const disableError = ref('')
const errorText = ref('')

const twoFaOn = computed(() => !!status.login_2fa_enabled)
const hasCode = computed(() => !!status.has_security_code)

function toast(msg) {
  toastMsg.value = msg
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toastMsg.value = '' }, 2400)
}

async function loadStatus() {
  try {
    const d = await userApi.securityStatus()
    status.login_2fa_enabled = !!d?.login_2fa_enabled
    status.has_security_code = !!d?.has_security_code
  } catch (e) {
    toast(e?.message || '安全信息加载失败，请稍后重试')
  } finally {
    loading.value = false
  }
}

function onToggle2fa() {
  if (busy.value) return
  if (twoFaOn.value) {
    disableDialog.code = ''
    disableDialog.password = ''
    disableError.value = ''
    disableDialog.open = true
  } else if (!hasCode.value) {
    openCodeDialog()
    toast('请先设置 6 位数字安全码')
  } else {
    confirm.open = true
    confirm.title = '开启登录双重验证'
    confirm.message = '开启后每次登录都需要输入安全码，账号更安全。确定开启？'
    confirm.action = 'enable'
  }
}

function openCodeDialog() {
  codeDialog.old_code = ''
  codeDialog.code = ''
  codeDialog.confirm = ''
  errorText.value = ''
  codeDialog.open = true
}

async function submitDisable() {
  if (busy.value) return
  const code = disableDialog.code.trim()
  if (!/^\d{6}$/.test(code)) { disableError.value = '请输入当前 6 位数字安全码'; return }
  if (!disableDialog.password) { disableError.value = '请输入登录密码'; return }
  busy.value = true
  disableError.value = ''
  try {
    await userApi.set2fa({ enabled: 0, code, password: disableDialog.password })
    status.login_2fa_enabled = false
    disableDialog.open = false
    toast('登录双重验证已关闭')
  } catch (e) {
    disableError.value = e?.message || '操作失败，请稍后重试'
  } finally {
    busy.value = false
  }
}

async function confirmAction() {
  if (busy.value) return
  busy.value = true
  try {
    await userApi.set2fa({ enabled: 1 })
    status.login_2fa_enabled = true
    toast('登录双重验证已开启')
    confirm.open = false
  } catch (e) {
    toast(e?.message || '操作失败，请稍后重试')
    confirm.open = false
  } finally {
    busy.value = false
  }
}

async function submitCode() {
  if (busy.value) return
  const oldCode = codeDialog.old_code.trim()
  const code = codeDialog.code.trim()
  const confirmCode = codeDialog.confirm.trim()
  const wasSet = hasCode.value
  if (wasSet && !/^\d{6}$/.test(oldCode)) { errorText.value = '请输入 6 位数字原安全码'; return }
  if (!/^\d{6}$/.test(code)) { errorText.value = '请输入 6 位数字安全码'; return }
  if (code !== confirmCode) { errorText.value = '两次输入的安全码不一致，请重新设置'; return }
  busy.value = true
  errorText.value = ''
  try {
    const payload = { code, code_confirm: confirmCode }
    if (wasSet) payload.old_code = oldCode
    await userApi.setSecurityCode(payload)
    status.has_security_code = true
    if (!wasSet) status.login_2fa_enabled = true
    codeDialog.open = false
    toast(wasSet ? '安全码修改成功' : '安全码设置成功，登录双重验证已开启')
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
    <SubHeader title="账号与安全" />
    <div class="scroll">
      <div class="inner">
        <div class="card">
          <div class="sec-row">
            <div class="sec-main">
              <div class="sec-title">登录双重验证</div>
              <div class="sec-desc">开启后，登录需账号密码 + 6 位数字安全码</div>
            </div>
            <button class="switch" :class="{ on: twoFaOn }" type="button" :disabled="loading || busy" @click="onToggle2fa">
              <span class="knob"></span>
            </button>
          </div>
          <div class="line"></div>
          <button class="sec-row link" type="button" @click="openCodeDialog">
            <div class="sec-main">
              <div class="sec-title">安全码</div>
              <div class="sec-desc">{{ hasCode ? '已设置，可修改安全码' : '未设置，用于登录二次验证' }}</div>
            </div>
            <span class="sec-action">{{ hasCode ? '修改安全码' : '设置安全码' }}</span>
            <span class="arrow">›</span>
          </button>
        </div>

        <div class="tip-card">
          <div class="tip-title">安全码说明</div>
          <div class="tip-text">· 安全码为 6 位数字，登录时用于二次验证；<br />· 开启登录双重验证前必须先设置安全码；<br />· 忘记安全码可通过下方「联系在线客服申诉」处理。</div>
        </div>

        <button v-if="appState.kfOpen" class="appeal" type="button" @click="router.push('/service')">联系在线客服申诉</button>
      </div>
    </div>

    <div v-if="confirm.open" class="mask" @click.self="confirm.open = false">
      <div class="dialog">
        <div class="dialog-title">{{ confirm.title }}</div>
        <div class="dialog-msg">{{ confirm.message }}</div>
        <div class="dialog-actions">
          <button class="dialog-btn cancel" type="button" @click="confirm.open = false">取消</button>
          <button class="dialog-btn ok" type="button" :disabled="busy" @click="confirmAction">{{ busy ? '处理中…' : '确定' }}</button>
        </div>
      </div>
    </div>

    <div v-if="disableDialog.open" class="mask" @click.self="disableDialog.open = false">
      <div class="sheet">
        <div class="sheet-title">关闭登录双重验证</div>
        <div class="label">当前安全码</div>
        <input v-model="disableDialog.code" class="input" type="password" inputmode="numeric" maxlength="6" placeholder="请输入当前 6 位数字安全码" />
        <div class="label">登录密码</div>
        <input v-model="disableDialog.password" class="input" type="password" autocomplete="current-password" placeholder="请输入当前登录密码" @keyup.enter="submitDisable" />
        <div v-if="disableError" class="error">{{ disableError }}</div>
        <div class="dialog-actions">
          <button class="dialog-btn cancel" type="button" @click="disableDialog.open = false">取消</button>
          <button class="dialog-btn ok" type="button" :disabled="busy" @click="submitDisable">{{ busy ? '处理中…' : '确认关闭' }}</button>
        </div>
      </div>
    </div>

    <div v-if="codeDialog.open" class="mask" @click.self="codeDialog.open = false">
      <div class="sheet">
        <div class="sheet-title">{{ hasCode ? '修改安全码' : '设置安全码' }}</div>
        <template v-if="hasCode">
          <div class="label">原安全码</div>
          <input v-model="codeDialog.old_code" class="input" type="password" inputmode="numeric" maxlength="6" placeholder="请输入原 6 位数字安全码" />
        </template>
        <div class="label">新安全码</div>
        <input v-model="codeDialog.code" class="input" type="password" inputmode="numeric" maxlength="6" placeholder="请输入 6 位数字安全码" />
        <div class="label">确认安全码</div>
        <input v-model="codeDialog.confirm" class="input" type="password" inputmode="numeric" maxlength="6" placeholder="请再次输入确认" />
        <div v-if="errorText" class="error">{{ errorText }}</div>
        <div class="dialog-actions">
          <button class="dialog-btn cancel" type="button" @click="codeDialog.open = false">取消</button>
          <button class="dialog-btn ok" type="button" :disabled="busy" @click="submitCode">{{ busy ? '处理中…' : '确定' }}</button>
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
.sec-row { width: 100%; min-height: 64px; padding: 12px 16px; border: 0; background: transparent; display: flex; align-items: center; text-align: left; color: inherit; }
.sec-row.link { cursor: pointer; }
.sec-main { flex: 1; min-width: 0; }
.sec-title { font-size: 15px; color: #F5F5F7; line-height: 1.3; }
.sec-desc { margin-top: 3px; font-size: 11px; color: #B8B8C0; line-height: 1.4; }
.line { height: 0.5px; margin: 0 16px; background: #252C39; }
.switch { width: 46px; height: 26px; border-radius: 13px; border: 0; background: #3A4152; position: relative; cursor: pointer; flex-shrink: 0; transition: background .18s; }
.switch.on { background: #FF2C55; }
.switch .knob { position: absolute; top: 3px; left: 3px; width: 20px; height: 20px; border-radius: 50%; background: #fff; transition: transform .18s; box-shadow: 0 1px 3px rgba(0,0,0,.3); }
.switch.on .knob { transform: translateX(20px); }
.sec-action { font-size: 12px; color: #FF6B8A; }
.arrow { margin-left: 6px; font-size: 16px; color: #7A7A85; line-height: 1; }
.tip-card { margin-top: 10px; padding: 14px; border-radius: 16px; border: 1px solid #2C3444; background: #202530; }
.tip-title { font-size: 13px; font-weight: 700; color: #F5F5F7; }
.tip-text { margin-top: 8px; font-size: 12px; color: #B8B8C0; line-height: 1.65; }
.appeal { width: 100%; margin-top: 16px; padding: 12px; border: 0; background: transparent; color: #FF6B8A; font-size: 13px; text-align: center; cursor: pointer; }

.mask { position: absolute; inset: 0; z-index: 90; background: rgba(0,0,0,.6); display: flex; align-items: center; justify-content: center; padding: 24px; }
.dialog, .sheet { width: 100%; max-width: 330px; padding: 20px 16px 14px; border-radius: 16px; background: #202530; border: 1px solid #2C3444; }
.dialog-title, .sheet-title { font-size: 16px; font-weight: 700; color: #F5F5F7; text-align: center; }
.sheet-title { margin-bottom: 14px; }
.dialog-msg { margin-top: 10px; font-size: 13px; color: #B8B8C0; line-height: 1.5; text-align: center; }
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
