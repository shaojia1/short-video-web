<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { authApi } from '@/api'
import { useAuthStore } from '@/stores/auth'
import { useAppStateStore } from '@/stores/appState'
import appLogo from '@/assets/app-logo-round.png'

const auth = useAuthStore()
const appState = useAppStateStore()
const route = useRoute()
const router = useRouter()

const mode = computed(() => (route.name === 'register' ? 'register' : 'login'))
const isRegister = computed(() => mode.value === 'register')

const account = ref('')
const password = ref('')
const confirm = ref('')
const nickname = ref('')
const inviteCode = ref('')

const showPassword = ref(false)
const showConfirm = ref(false)
const focusedField = ref('')

const loading = ref(false)
const error = ref('')
const inviteError = ref('')

const need2fa = ref(false)
const ticket = ref('')
const code = ref('')

const agreement = ref(null)
const agreed = ref(false)
const agreeTip = ref('')

function toggleAgree() {
  agreed.value = !agreed.value
  if (agreed.value) agreeTip.value = ''
}

const accountInput = ref(null)
const passwordInput = ref(null)
const confirmInput = ref(null)
const nicknameInput = ref(null)
const inviteCodeInput = ref(null)
const codeInput = ref(null)

const showBack = computed(() => need2fa.value || !!route.query.redirect)

async function hideErrors() {
  error.value = ''
  inviteError.value = ''
}

function toggleMode() {
  if (loading.value) return
  hideErrors()
  const target = isRegister.value ? 'login' : 'register'
  router.replace({ name: target, query: route.query })
}

watch(mode, () => {
  hideErrors()
  need2fa.value = false
})

function goBack() {
  if (need2fa.value) {
    need2fa.value = false
    code.value = ''
    error.value = ''
    return
  }
  if (window.history.length > 1) router.back()
  else router.push('/')
}

function finishLogin() {
  const raw = typeof route.query.redirect === 'string' ? route.query.redirect : '/'
  // 只允许站内路径，拒绝 //evil.com、http(s) 等外跳
  const redirect = raw.startsWith('/') && !raw.startsWith('//') ? raw : '/'
  router.replace(redirect)
}

async function submit() {
  if (loading.value) return
  const acc = account.value.trim()
  const pwd = password.value
  const pwdConfirm = confirm.value
  const nick = nickname.value.trim()
  const invite = inviteCode.value.trim()

  await hideErrors()
  agreeTip.value = ''

  if (isRegister.value && !appState.registerOpen) {
    error.value = '当前暂未开放注册'
    return
  }

  if (!acc) {
    error.value = '请输入账号'
    await nextTick()
    accountInput.value?.focus()
    return
  }
  if (!/^[A-Za-z0-9_]{3,20}$/.test(acc)) {
    error.value = '账号需为 3-20 位字母、数字或下划线'
    await nextTick()
    accountInput.value?.focus()
    return
  }
  if (!pwd) {
    error.value = '请输入密码'
    await nextTick()
    passwordInput.value?.focus()
    return
  }
  if (isRegister.value && (pwd.length < 6 || pwd.length > 32)) {
    error.value = '密码需为 6-32 位'
    await nextTick()
    passwordInput.value?.focus()
    return
  }
  if (isRegister.value && !pwdConfirm) {
    error.value = '请再次输入密码'
    await nextTick()
    confirmInput.value?.focus()
    return
  }
  if (isRegister.value && pwdConfirm !== pwd) {
    error.value = '两次输入的密码不一致'
    await nextTick()
    confirmInput.value?.focus()
    return
  }
  if (isRegister.value && nick.length > 32) {
    error.value = '昵称最多 32 个字'
    await nextTick()
    nicknameInput.value?.focus()
    return
  }
  if (!agreed.value) {
    agreeTip.value = '请先阅读并同意《用户协议》和《隐私政策》'
    return
  }

  const registering = isRegister.value
  loading.value = true
  try {
    if (registering) {
      const data = await authApi.register({
        account: acc,
        password: pwd,
        nickname: nick,
        invite_code: invite
      })
      auth.applyLogin(data)
      finishLogin()
    } else {
      const res = await auth.login({ account: acc, password: pwd })
      if (res.need2fa) {
        ticket.value = res.ticket || ''
        code.value = ''
        need2fa.value = true
        error.value = ''
      } else {
        finishLogin()
      }
    }
  } catch (e) {
    const msg = e?.message || '登录失败，请稍后重试'
    if (msg.includes('封禁') || msg.includes('禁用')) {
      appState.showBanDialog(msg, e?.data || {})
    } else if (registering && Number(e?.code) === 422 && msg.includes('邀请码')) {
      inviteError.value = msg
    } else {
      error.value = msg
    }
  } finally {
    loading.value = false
  }
}

async function submit2fa() {
  if (loading.value) return
  error.value = ''
  const value = code.value.trim()
  if (!/^\d{6}$/.test(value)) {
    error.value = '请输入 6 位数字安全码'
    await nextTick()
    codeInput.value?.focus()
    return
  }
  loading.value = true
  try {
    await auth.login2fa(ticket.value, value)
    finishLogin()
  } catch (e) {
    error.value = e?.message || '验证失败，请稍后重试'
  } finally {
    loading.value = false
  }
}

function openAgreement(type) {
  const title = type === 'privacy' ? '隐私政策' : '用户协议'
  const raw = type === 'privacy' ? auth.site?.site_privacy : auth.site?.site_agreement
  agreement.value = { title, content: String(raw || '').trim() || '暂无内容' }
}
</script>

<template>
  <div class="auth-page">
    <div class="orb orb-pink" aria-hidden="true"></div>
    <div class="orb orb-warm" aria-hidden="true"></div>

    <button v-if="showBack" class="auth-back" type="button" aria-label="返回" @click="goBack">
      <svg viewBox="0 0 512 512" width="24" height="24" aria-hidden="true">
        <path d="M328 112L184 256l144 144" fill="none" stroke="currentColor" stroke-width="40" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    </button>

    <div class="auth-scroll">
      <div class="auth-content">
        <div class="brand-header">
          <img class="brand-logo" :src="appLogo" alt="" />
          <div class="brand-text">
            <div class="brand-name">96社区</div>
            <div class="brand-tagline">记录每一个精彩瞬间</div>
          </div>
        </div>

        <div class="form-card">
          <template v-if="!need2fa">
            <div v-if="isRegister && !appState.registerOpen" class="register-closed">
              <div class="closed-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
                  <rect x="5" y="11" width="14" height="10" rx="3" />
                  <path d="M8 11V8a4 4 0 0 1 8 0v3" />
                </svg>
              </div>
              <div class="closed-title">暂未开放注册</div>
              <div class="closed-desc">当前仅支持已有账号登录，注册开放时间请留意公告</div>
              <button class="submit-btn" type="button" @click="router.replace({ name: 'login', query: route.query })">去登录</button>
            </div>
            <template v-else>
            <div :key="mode" class="auth-heading">
              <div class="kicker">{{ isRegister ? 'CREATE ACCOUNT' : 'WELCOME BACK' }}</div>
              <h1 class="title">{{ isRegister ? '注册' : '登录' }}</h1>
              <p class="subtitle">{{ isRegister ? '注册后即可观看视频与互动' : '登录后即可观看视频与互动' }}</p>
            </div>

            <form novalidate @submit.prevent="submit">
              <Transition name="field-rise">
                <div
                  v-if="isRegister"
                  class="field field-first"
                  :class="{ focused: focusedField === 'nickname', filled: !!nickname }"
                >
                  <span class="field-icon">
                    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
                      <circle cx="12" cy="8" r="3.4" />
                      <path d="M4.8 19.6c1.4-3.2 4.1-4.9 7.2-4.9s5.8 1.7 7.2 4.9" />
                    </svg>
                  </span>
                  <input
                    id="login-nickname"
                    ref="nicknameInput"
                    v-model="nickname"
                    class="field-input"
                    type="text"
                    maxlength="32"
                    autocomplete="nickname"
                    @focus="focusedField = 'nickname'"
                    @blur="focusedField = ''"
                  />
                  <label class="field-label" for="login-nickname">昵称（选填）</label>
                </div>
              </Transition>

              <div class="field" :class="{ focused: focusedField === 'account', filled: !!account }">
                <span class="field-icon">
                  <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
                    <rect x="3" y="6" width="18" height="12" rx="1" />
                    <circle cx="8.3" cy="10.6" r="1.7" />
                    <path d="M13.4 10.2h4.4M13.4 13.8h4.4M6.6 15.4a3.2 3.2 0 0 1 3.4-2.4 3.2 3.2 0 0 1 3.4 2.4" />
                  </svg>
                </span>
                <input
                  id="login-account"
                  ref="accountInput"
                  v-model="account"
                  class="field-input"
                  type="text"
                  maxlength="20"
                  autocomplete="username"
                  @focus="focusedField = 'account'"
                  @blur="focusedField = ''"
                />
                <label class="field-label" for="login-account">账号</label>
              </div>

              <div class="field" :class="{ focused: focusedField === 'password', filled: !!password }">
                <span class="field-icon">
                  <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor">
                    <path d="M12 2a5 5 0 0 0-5 5v2H6.5A2.5 2.5 0 0 0 4 11.5v8A2.5 2.5 0 0 0 6.5 22h11a2.5 2.5 0 0 0 2.5-2.5v-8A2.5 2.5 0 0 0 17.5 9H17V7a5 5 0 0 0-5-5zm0 2.2A2.8 2.8 0 0 1 14.8 7v2H9.2V7A2.8 2.8 0 0 1 12 4.2zM12 13a2 2 0 0 1 1 3.72V19h-2v-2.28A2 2 0 0 1 12 13z" />
                  </svg>
                </span>
                <input
                  id="login-password"
                  ref="passwordInput"
                  v-model="password"
                  class="field-input has-toggle"
                  :type="showPassword ? 'text' : 'password'"
                  maxlength="64"
                  :autocomplete="isRegister ? 'new-password' : 'current-password'"
                  @focus="focusedField = 'password'"
                  @blur="focusedField = ''"
                />
                <label class="field-label" for="login-password">密码</label>
                <button
                  class="toggle-eye"
                  type="button"
                  tabindex="-1"
                  :aria-label="showPassword ? '隐藏密码' : '显示密码'"
                  @click="showPassword = !showPassword"
                >
                  <svg v-if="showPassword" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.2A10.7 10.7 0 0 1 12 5c5 0 9 4.5 10 7a11.7 11.7 0 0 1-3.2 4.3M6.2 6.7A12.6 12.6 0 0 0 2 12c1 2.5 5 7 10 7 1.5 0 2.9-.4 4.2-1" />
                  </svg>
                  <svg v-else viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M2 12c1-2.5 5-7 10-7s9 4.5 10 7c-1 2.5-5 7-10 7S3 14.5 2 12z" />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                </button>
              </div>

              <Transition name="field-rise">
                <div
                  v-if="isRegister"
                  class="field"
                  :class="{ focused: focusedField === 'confirm', filled: !!confirm }"
                >
                  <span class="field-icon">
                    <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor">
                      <path d="M12 2a5 5 0 0 0-5 5v2H6.5A2.5 2.5 0 0 0 4 11.5v8A2.5 2.5 0 0 0 6.5 22h11a2.5 2.5 0 0 0 2.5-2.5v-8A2.5 2.5 0 0 0 17.5 9H17V7a5 5 0 0 0-5-5zm0 2.2A2.8 2.8 0 0 1 14.8 7v2H9.2V7A2.8 2.8 0 0 1 12 4.2zM12 13a2 2 0 0 1 1 3.72V19h-2v-2.28A2 2 0 0 1 12 13z" />
                    </svg>
                  </span>
                  <input
                    id="login-confirm"
                    ref="confirmInput"
                    v-model="confirm"
                    class="field-input has-toggle"
                    :type="showConfirm ? 'text' : 'password'"
                    maxlength="64"
                    autocomplete="new-password"
                    @focus="focusedField = 'confirm'"
                    @blur="focusedField = ''"
                  />
                  <label class="field-label" for="login-confirm">确认密码</label>
                  <button
                    class="toggle-eye"
                    type="button"
                    tabindex="-1"
                    :aria-label="showConfirm ? '隐藏密码' : '显示密码'"
                    @click="showConfirm = !showConfirm"
                  >
                    <svg v-if="showConfirm" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                      <path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.2A10.7 10.7 0 0 1 12 5c5 0 9 4.5 10 7a11.7 11.7 0 0 1-3.2 4.3M6.2 6.7A12.6 12.6 0 0 0 2 12c1 2.5 5 7 10 7 1.5 0 2.9-.4 4.2-1" />
                    </svg>
                    <svg v-else viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                      <path d="M2 12c1-2.5 5-7 10-7s9 4.5 10 7c-1 2.5-5 7-10 7S3 14.5 2 12z" />
                      <circle cx="12" cy="12" r="3" />
                    </svg>
                  </button>
                </div>
              </Transition>

              <Transition name="field-rise">
                <div
                  v-if="isRegister"
                  class="field"
                  :class="{ focused: focusedField === 'invite', filled: !!inviteCode }"
                >
                  <span class="field-icon">
                    <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor">
                      <path d="M15 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zM6 10V7H4v3H1v2h3v3h2v-3h3v-2H6zm9 4c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z" />
                    </svg>
                  </span>
                  <input
                    id="login-invite"
                    ref="inviteCodeInput"
                    v-model="inviteCode"
                    class="field-input"
                    type="text"
                    maxlength="32"
                    autocomplete="off"
                    @focus="focusedField = 'invite'"
                    @blur="focusedField = ''"
                  />
                  <label class="field-label" for="login-invite">邀请码（选填）</label>
                </div>
              </Transition>

              <Transition name="error-fade">
                <div v-if="inviteError" class="form-error invite-error">{{ inviteError }}</div>
              </Transition>

              <Transition name="error-fade">
                <div v-if="error" class="form-error">{{ error }}</div>
              </Transition>

              <div class="agree-check" :class="{ checked: agreed }">
                <button class="agree-box" type="button" role="checkbox" :aria-checked="agreed" @click="toggleAgree">
                  <svg v-if="agreed" viewBox="0 0 24 24" width="13" height="13" aria-hidden="true">
                    <path fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" d="M5 12.5l4.2 4.2L19 7" />
                  </svg>
                </button>
                <span class="agree-text" @click="toggleAgree">我已阅读并同意</span>
                <button class="agreement-link" type="button" @click.stop="openAgreement('user')">《用户协议》</button>
                <span class="agree-text">和</span>
                <button class="agreement-link" type="button" @click.stop="openAgreement('privacy')">《隐私政策》</button>
              </div>
              <Transition name="error-fade">
                <div v-if="agreeTip" class="form-error agree-tip">{{ agreeTip }}</div>
              </Transition>

              <button class="submit-btn" type="submit" :disabled="loading">
                {{
                  loading
                    ? (isRegister ? '注册中…' : '登录中…')
                    : (isRegister ? '注 册' : '登 录')
                }}
              </button>

              <div v-if="loading" class="loading-dots">
                <span class="two-dots" aria-label="加载中">
                  <i class="dot dot-blue"></i>
                  <i class="dot dot-red"></i>
                </span>
              </div>

              <button v-if="isRegister || appState.registerOpen" class="mode-switch" type="button" @click="toggleMode">
                {{ isRegister ? '已有账号？' : '没有账号？' }}<span class="mode-action">{{ isRegister ? '去登录' : '去注册' }}</span>
              </button>
              <div v-else class="register-off-tip">当前暂未开放注册</div>

              <div class="agreement">
                {{ isRegister ? '注册即代表同意' : '登录即代表同意' }}<button class="agreement-link" type="button" @click="openAgreement('user')">《用户协议》</button>和<button class="agreement-link" type="button" @click="openAgreement('privacy')">《隐私政策》</button>
              </div>
            </form>
            </template>
          </template>

          <template v-else>
            <div class="auth-heading">
              <div class="kicker">SECURITY CHECK</div>
              <h1 class="title">安全验证</h1>
              <p class="subtitle">请输入 6 位数字安全码完成登录</p>
            </div>

            <form novalidate @submit.prevent="submit2fa">
              <div class="field field-first security-field" :class="{ focused: focusedField === 'code', filled: !!code }">
                <span class="field-icon">
                  <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor">
                    <path d="M12 2 4 5v6c0 5.05 3.41 9.76 8 11 4.59-1.24 8-5.95 8-11V5l-8-3z" />
                  </svg>
                </span>
                <input
                  id="login-code"
                  ref="codeInput"
                  v-model="code"
                  class="field-input code-input"
                  type="text"
                  inputmode="numeric"
                  pattern="[0-9]*"
                  maxlength="6"
                  autocomplete="one-time-code"
                  @focus="focusedField = 'code'"
                  @blur="focusedField = ''"
                />
                <label class="field-label" for="login-code">6 位安全码</label>
              </div>

              <Transition name="error-fade">
                <div v-if="error" class="form-error">{{ error }}</div>
              </Transition>

              <button class="submit-btn" type="submit" :disabled="loading">
                {{ loading ? '验证中…' : '确认登录' }}
              </button>

              <div v-if="loading" class="loading-dots">
                <span class="two-dots" aria-label="验证中">
                  <i class="dot dot-blue"></i>
                  <i class="dot dot-red"></i>
                </span>
              </div>

              <button class="mode-switch" type="button" @click="need2fa = false; code = ''; error = ''">
                <span class="mode-action">返回登录</span>
              </button>
            </form>
          </template>
        </div>

        <div class="security-note">安全登录 · 守护每一次访问</div>
      </div>
    </div>

    <Transition name="fade">
      <div v-if="agreement" class="app-dialog-mask" @click.self="agreement = null">
        <div class="app-dialog" role="dialog" aria-modal="true">
          <div class="app-dialog-accent"></div>
          <h3 class="app-dialog-title">{{ agreement.title }}</h3>
          <div class="agreement-body">{{ agreement.content }}</div>
          <div class="app-dialog-actions single">
            <button class="app-dialog-btn primary" type="button" @click="agreement = null">知道了</button>
          </div>
        </div>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.auth-page {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: linear-gradient(180deg, #FFF6F8 0%, #F4F6FB 100%);
  color: #111111;
  transition: background 0.2s ease, color 0.2s ease;
}
.orb {
  position: absolute;
  border-radius: 50%;
  pointer-events: none;
  z-index: 0;
}
.orb-pink {
  width: 300px;
  height: 300px;
  top: -100px;
  right: -110px;
  background: radial-gradient(circle, rgba(255, 44, 85, 0.18) 0%, rgba(255, 44, 85, 0.08) 45%, rgba(255, 44, 85, 0) 100%);
}
.orb-warm {
  width: 240px;
  height: 240px;
  top: -90px;
  left: -110px;
  background: radial-gradient(circle, rgba(255, 179, 107, 0.18) 0%, rgba(255, 179, 107, 0.08) 45%, rgba(255, 179, 107, 0) 100%);
}

.auth-back {
  position: absolute;
  top: 12px;
  left: 12px;
  z-index: 6;
  width: 40px;
  height: 40px;
  padding: 8px;
  border: 1px solid rgba(17, 17, 17, 0.04);
  border-radius: 50%;
  background: #FFFFFF;
  color: #111111;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 2px 8px rgba(17, 24, 39, 0.1);
  cursor: pointer;
}

.auth-scroll {
  position: relative;
  z-index: 1;
  width: 100%;
  height: 100%;
  overflow-y: auto;
  overflow-x: hidden;
  scrollbar-width: none;
}
.auth-scroll::-webkit-scrollbar { display: none; }
.auth-content {
  min-height: 100%;
  box-sizing: border-box;
  padding: 26px 22px 24px;
  display: flex;
  flex-direction: column;
  justify-content: center;
}

.brand-header {
  display: flex;
  align-items: center;
  transform-origin: center;
  animation: brandIn 0.36s cubic-bezier(0.22, 1, 0.36, 1) both;
}
.brand-logo {
  width: 56px;
  height: 56px;
  border-radius: 50%;
  object-fit: cover;
  display: block;
  box-shadow: 0 4px 10px rgba(17, 24, 39, 0.16);
}
.brand-text { margin-left: 12px; }
.brand-name {
  font-size: 23px;
  font-weight: 700;
  letter-spacing: 0.02em;
  line-height: 1.2;
  color: #111111;
}
.brand-tagline {
  margin-top: 1px;
  font-size: 11.5px;
  letter-spacing: 0.03em;
  line-height: 1.3;
  color: #888888;
}

.form-card {
  margin-top: 20px;
  padding: 22px 20px 16px;
  border-radius: 28px;
  background: #FFFFFF;
  box-shadow: 0 10px 26px rgba(17, 24, 39, 0.08);
  animation: cardIn 0.46s cubic-bezier(0.22, 1, 0.36, 1) 70ms both;
}

.auth-heading { animation: headingIn 0.24s ease-out both; }
.kicker {
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.14em;
  line-height: 1.3;
  color: #FF2C55;
}
.title {
  margin: 5px 0 0;
  font-size: 27px;
  font-weight: 700;
  line-height: 1.25;
  color: #111111;
}
.subtitle {
  margin: 5px 0 0;
  font-size: 13px;
  line-height: 1.4;
  color: #888888;
}

.field {
  position: relative;
  margin-top: 14px;
}
.field.field-first { margin-top: 18px; }

.field-box,
.field {
  --field-border: #E5E5EA;
}
.field::before {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: 14px;
  background: #F9F9FB;
  border: 1px solid #E5E5EA;
  box-sizing: border-box;
  pointer-events: none;
  transition: border-color 0.18s, box-shadow 0.18s;
}
.field.focused::before {
  border-color: #FF2C55;
  box-shadow: inset 0 0 0 1px #FF2C55;
}

.field-icon {
  position: absolute;
  left: 12px;
  top: 50%;
  width: 24px;
  height: 24px;
  transform: translateY(-50%);
  display: flex;
  align-items: center;
  justify-content: center;
  color: #AAAAAA;
  pointer-events: none;
  transition: color 0.18s;
  z-index: 1;
}
.field.focused .field-icon { color: #FF2C55; }

.field-input {
  position: relative;
  z-index: 1;
  width: 100%;
  height: 56px;
  box-sizing: border-box;
  padding: 0 14px 0 44px;
  border: 0;
  border-radius: 14px;
  background: transparent;
  color: #111111;
  font-family: inherit;
  font-size: 15px;
  line-height: 1.2;
  outline: none;
  caret-color: #FF2C55;
}
.field-input.has-toggle { padding-right: 48px; }
.field-input:-webkit-autofill,
.field-input:-webkit-autofill:hover,
.field-input:-webkit-autofill:focus {
  -webkit-box-shadow: 0 0 0 1000px #F9F9FB inset;
  -webkit-text-fill-color: #111111;
  caret-color: #FF2C55;
  transition: background-color 9999s ease-out;
}

.field-label {
  position: absolute;
  z-index: 2;
  left: 44px;
  top: 50%;
  transform: translateY(-50%);
  font-size: 15px;
  line-height: 1.2;
  color: #AAAAAA;
  pointer-events: none;
  transition: top 0.16s ease, left 0.16s ease, font-size 0.16s ease, color 0.16s ease, padding 0.16s ease;
}
.field.focused .field-label,
.field.filled .field-label {
  top: 0;
  left: 40px;
  padding: 0 4px;
  font-size: 12px;
  background: #FFFFFF;
}
.field.focused .field-label { color: #FF2C55; }

.toggle-eye {
  position: absolute;
  z-index: 3;
  right: 4px;
  top: 50%;
  width: 48px;
  height: 54px;
  transform: translateY(-50%);
  padding: 0;
  border: 0;
  background: transparent;
  color: #AAAAAA;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
.field.focused .toggle-eye { color: #FF2C55; }

.form-error {
  margin-top: 10px;
  padding: 8px 10px;
  border-radius: 12px;
  background: #FFF1F3;
  color: #FF5A5F;
  font-size: 12px;
  line-height: 1.4;
  text-align: center;
}
.invite-error { margin-top: 8px; }

.submit-btn {
  width: 100%;
  height: 54px;
  margin-top: 22px;
  padding: 0;
  border: 0;
  border-radius: 27px;
  background: linear-gradient(90deg, #FF2C55 0%, #FF6785 100%);
  color: #fff;
  font-family: inherit;
  font-size: 16px;
  font-weight: 500;
  letter-spacing: 0.04em;
  box-shadow: 0 6px 14px rgba(255, 44, 85, 0.22);
  cursor: pointer;
  transition: transform 0.16s ease, opacity 0.18s ease;
  -webkit-tap-highlight-color: transparent;
}
.submit-btn:active:not(:disabled) { transform: scale(0.97); }
.submit-btn:disabled { opacity: 0.68; cursor: not-allowed; }

.loading-dots {
  display: flex;
  justify-content: center;
  margin-top: 16px;
}
.two-dots {
  position: relative;
  display: inline-block;
  width: 22px;
  height: 14px;
}
.two-dots .dot {
  position: absolute;
  top: 2px;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  animation: dotCross 0.8s ease-in-out infinite alternate;
}
.two-dots .dot-blue {
  left: 1px;
  background: #5F9EA0;
}
.two-dots .dot-red {
  right: 1px;
  background: #FC2F56;
  z-index: 1;
  animation-name: dotCrossRed;
}

.mode-switch {
  display: block;
  width: 100%;
  margin-top: 8px;
  padding: 11px 0;
  border: 0;
  border-radius: 14px;
  background: #F5F6F9;
  color: #888888;
  font-family: inherit;
  font-size: 13px;
  line-height: 1.35;
  text-align: center;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
.mode-action {
  color: #FF2C55;
  font-weight: 700;
}

.agreement {
  margin-top: 12px;
  font-size: 11px;
  line-height: 1.5;
  letter-spacing: 0;
  text-align: center;
  color: #AAAAAA;
}
.agreement-link {
  padding: 0;
  border: 0;
  background: transparent;
  color: #FF2C55;
  font: inherit;
  cursor: pointer;
}

.register-closed {
  padding: 22px 4px 10px;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
}
.closed-icon {
  width: 60px;
  height: 60px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #FF4D6D;
  background: rgba(255, 44, 85, 0.1);
}
.closed-title { margin-top: 16px; font-size: 19px; font-weight: 700; color: #111111; }
.closed-desc { margin-top: 8px; font-size: 13px; line-height: 1.7; color: #7A7A85; }
.register-closed .submit-btn { margin-top: 22px; width: 100%; }
.register-off-tip { margin-top: 14px; text-align: center; font-size: 12px; color: #9A9AA5; }

.agree-check {
  margin: 2px 0 12px;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 2px;
  font-size: 12px;
  line-height: 1.6;
  color: #8A8A96;
}
.agree-box {
  width: 17px;
  height: 17px;
  margin-right: 5px;
  padding: 0;
  border: 1.5px solid #C9CBD4;
  border-radius: 50%;
  background: #FFFFFF;
  color: #FFFFFF;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: background 0.15s ease, border-color 0.15s ease, transform 0.12s ease;
}
.agree-box:active { transform: scale(0.92); }
.agree-check.checked .agree-box {
  border-color: transparent;
  background: linear-gradient(135deg, #FF7A8F, #FF2C55);
}
.agree-text { color: #8A8A96; }
.agree-check .agreement-link { font-size: 12px; }
.agree-tip { margin-top: -4px; }

.security-note {
  margin-top: 14px;
  font-size: 10.5px;
  line-height: 1.4;
  letter-spacing: 0.06em;
  text-align: center;
  color: #AAAAAA;
}

.security-field { margin-top: 18px; }
.code-input { letter-spacing: 0.18em; }

.field-rise-enter-active {
  transition: opacity 0.24s ease, transform 0.24s ease;
}
.field-rise-enter-from {
  opacity: 0;
  transform: translateY(9px);
}
.field-rise-leave-active {
  transition: opacity 0.16s ease, transform 0.16s ease;
  position: absolute;
  width: 100%;
}
.field-rise-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}
.error-fade-enter-active { transition: opacity 0.18s ease, transform 0.18s ease; }
.error-fade-enter-from { opacity: 0; transform: translateY(4px); }
.error-fade-leave-active { transition: opacity 0.12s ease; }
.error-fade-leave-to { opacity: 0; }

.fade-enter-active, .fade-leave-active { transition: opacity 0.2s; }
.fade-enter-from, .fade-leave-to { opacity: 0; }

@keyframes brandIn {
  from { opacity: 0; transform: translateY(-10px); }
  to { opacity: 1; transform: translateY(0); }
}
@keyframes cardIn {
  from { opacity: 0; transform: translateY(22px); }
  to { opacity: 1; transform: translateY(0); }
}
@keyframes headingIn {
  from { opacity: 0; transform: translateY(9px); }
  to { opacity: 1; transform: translateY(0); }
}
@keyframes dotCross {
  from { transform: translateX(0) scale(1); }
  to { transform: translateX(10px) scale(1.2); }
}
@keyframes dotCrossRed {
  from { transform: translateX(0) scale(1); }
  to { transform: translateX(-10px) scale(1.2); }
}

.app-dialog-mask {
  position: absolute;
  inset: 0;
  z-index: 70;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  background: rgba(0, 0, 0, 0.35);
}
.app-dialog {
  width: 304px;
  max-width: 100%;
  box-sizing: border-box;
  padding: 26px 22px 18px;
  border-radius: 24px;
  background: #FFFFFF;
  border: 1px solid #E5E5EA;
  text-align: center;
  box-shadow: 0 16px 40px rgba(17, 24, 39, 0.14);
}
.app-dialog-accent {
  width: 36px;
  height: 4px;
  margin: 0 auto;
  border-radius: 8px;
  background: linear-gradient(135deg, #FF7A8F, #FF4D6D, #FF2C55);
  opacity: 0.85;
}
.app-dialog-title {
  margin: 16px 0 0;
  color: #111111;
  font-size: 18px;
  font-weight: 700;
  line-height: 1.35;
}
.agreement-body {
  margin-top: 12px;
  max-height: 46vh;
  overflow-y: auto;
  color: #666666;
  font-size: 13px;
  line-height: 1.7;
  text-align: left;
  white-space: pre-wrap;
  word-break: break-word;
}
.app-dialog-actions {
  display: flex;
  gap: 10px;
  margin-top: 22px;
}
.app-dialog-btn {
  flex: 1;
  height: 46px;
  border-radius: 24px;
  font-size: 15px;
  font-weight: 700;
  cursor: pointer;
}
.app-dialog-btn.primary {
  background: linear-gradient(315deg, #FF7A8F, #FF4D6D, #FF2C55);
  border: 1px solid rgba(255, 255, 255, 0.2);
  color: #fff;
}
</style>