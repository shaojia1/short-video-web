<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useAppStateStore } from '@/stores/appState'
import { serviceApi, userApi } from '@/api'
import {
  PROFILE_STYLES,
  isProfileStyleForced,
  profileStyleDefault,
  profileStyleLabel,
  resolveProfileStyle
} from '@/utils/profileStyle'
import SubHeader from '@/components/SubHeader.vue'
import AppIcon from '@/components/AppIcon.vue'

const router = useRouter()
const auth = useAuthStore()
const siteFooter = computed(() => {
  const s = auth.site || {}
  return [
    String(s.site_description || '').trim(),
    String(s.site_copyright || '').trim(),
    String(s.site_icp || '').trim()
  ].filter(Boolean)
})
const appState = useAppStateStore()
const csUnread = ref(0)
const confirmOpen = ref(false)
const loggingOut = ref(false)
const styleSaving = ref('')
const toastMsg = ref('')
let toastTimer = null

const activeStyle = computed(() => resolveProfileStyle(auth.user, auth.site))
const styleForced = computed(() => isProfileStyleForced(auth.user, auth.site))
const styleForcedTarget = computed(() => activeStyle.value)
const styleCurrentLabel = computed(() => profileStyleLabel(activeStyle.value))

async function pickStyle(style) {
  if (styleSaving.value) return
  if (styleForced.value) {
    toast(`管理员已统一为「${profileStyleLabel(styleForcedTarget.value)}」，暂不可修改`)
    return
  }
  if (String(auth.user?.profile_style || '') === style) return
  styleSaving.value = style
  try {
    const data = await userApi.updateProfileStyle({ profile_style: style })
    if (data?.user) auth.applyUser(data.user)
    else await auth.fetchProfile()
    toast(`已切换为「${profileStyleLabel(style)}」`)
  } catch (err) {
    toast(err?.message || err?.msg || '切换失败，请稍后重试')
  } finally {
    styleSaving.value = ''
  }
}

function toast(msg) {
  toastMsg.value = msg
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toastMsg.value = '' }, 2200)
}

function go(path) { router.push(path) }

function openLogout() { confirmOpen.value = true }

async function doLogout() {
  if (loggingOut.value) return
  loggingOut.value = true
  try {
    await auth.logout()
  } finally {
    loggingOut.value = false
    confirmOpen.value = false
    router.replace('/')
  }
}

onMounted(async () => {
  // 进设置页刷新一次资料与站点配置，保证「我的页风格」与后台强制模式都是最新口径
  auth.fetchProfile().catch(() => {})
  auth.loadSite().catch(() => {})
  try {
    const d = await serviceApi.csUnread()
    csUnread.value = Number(d?.unread ?? d?.count ?? 0)
  } catch (_) {}
})
</script>

<template>
  <div class="settings-page">
    <SubHeader title="系统设置" />

    <div class="settings-scroll">
      <div class="settings-inner">
        <div class="settings-card">
          <button class="set-row" type="button" @click="go('/settings/privacy')">
            <span class="row-title">隐私设置</span>
            <span class="row-arrow">›</span>
          </button>
          <div class="row-line"></div>
          <button class="set-row" type="button" @click="go('/settings/password')">
            <span class="row-title">修改密码</span>
            <span class="row-arrow">›</span>
          </button>
        </div>

        <div class="settings-card style-card">
          <div class="style-head">
            <div class="style-head-copy">
              <div class="row-title">我的页风格</div>
              <div class="row-sub">{{ styleForced ? `管理员已统一为「${styleCurrentLabel}」` : '切换后下次登录自动沿用' }}</div>
            </div>
            <span class="style-current">{{ styleCurrentLabel }}</span>
          </div>
          <div class="style-options" role="radiogroup" aria-label="我的页风格">
            <button
              v-for="s in PROFILE_STYLES"
              :key="s.key"
              type="button"
              class="style-opt"
              :class="{ on: activeStyle === s.key, busy: styleSaving === s.key }"
              :disabled="styleForced || !!styleSaving"
              role="radio"
              :aria-checked="activeStyle === s.key"
              @click="pickStyle(s.key)"
            >
              <span class="style-preview" :class="`spv-${s.preview}`"></span>
              <span class="style-name">{{ s.label }}</span>
              <span class="style-desc">{{ s.desc }}</span>
              <span v-if="activeStyle === s.key" class="style-check">✓</span>
            </button>
          </div>
          <div v-if="styleForced" class="style-lock">
            <AppIcon name="ic_lock" :size="12" color="#FFB36B" />
            <span>当前由管理员统一设置，个人暂不可切换</span>
          </div>
        </div>

        <div class="settings-card">
          <button class="set-row" type="button" @click="go('/settings/account')">
            <span class="row-main">
              <span class="row-title">账号与安全</span>
              <span class="row-sub">登录双重验证 / 安全码</span>
            </span>
            <span class="row-arrow">›</span>
          </button>
          <div class="row-line"></div>
          <button class="set-row" type="button" @click="go('/settings/security')">
            <span class="row-main">
              <span class="row-title">安全中心</span>
              <span class="row-sub">支付密码 / 提现验证</span>
            </span>
            <span class="row-arrow">›</span>
          </button>
          <div class="row-line"></div>
          <button class="set-row" type="button" @click="go('/settings/devices')">
            <span class="row-main">
              <span class="row-title">设备管理</span>
              <span class="row-sub">查看登录设备 / 下线其他设备</span>
            </span>
            <span class="row-arrow">›</span>
          </button>
        </div>

        <div v-if="appState.kfOpen" class="settings-card">
          <button class="set-row" type="button" @click="go('/service')">
            <span class="row-main"><span class="row-title">在线客服</span></span>
            <span v-if="csUnread > 0" class="row-dot"></span>
            <span class="row-arrow">›</span>
          </button>
        </div>

        <div class="settings-card">
          <button class="set-row" type="button" @click="go('/agreement')">
            <span class="row-title">用户服务协议</span>
            <span class="row-arrow">›</span>
          </button>
          <div class="row-line"></div>
          <button class="set-row" type="button" @click="go('/privacy-policy')">
            <span class="row-title">用户隐私政策</span>
            <span class="row-arrow">›</span>
          </button>
        </div>

        <button class="logout-btn" type="button" @click="openLogout">
          <AppIcon name="ic_settings_logout" :size="17" color="#FF6B8A" />
          <span>退出登录</span>
        </button>
        <div class="logout-hint">退出后下次打开需要重新登录</div>
        <div v-if="siteFooter.length" class="site-footer">
          <div v-for="(line, i) in siteFooter" :key="i">{{ line }}</div>
        </div>
      </div>
    </div>

    <div v-if="confirmOpen" class="dialog-mask" @click.self="confirmOpen = false">
      <div class="dialog">
        <div class="dialog-title">退出登录</div>
        <div class="dialog-msg">退出后下次打开需要重新登录</div>
        <div class="dialog-actions">
          <button class="dialog-btn cancel" type="button" @click="confirmOpen = false">取消</button>
          <button class="dialog-btn danger" type="button" :disabled="loggingOut" @click="doLogout">
            {{ loggingOut ? '退出中…' : '退出登录' }}
          </button>
        </div>
      </div>
    </div>

    <div v-if="toastMsg" class="toast">{{ toastMsg }}</div>
  </div>
</template>

<style scoped>
.settings-page { position: relative;
  flex: 1;
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  background: linear-gradient(180deg, #141821 0%, #191E28 100%);
  overflow: hidden;
  color: #F5F5F7;
}
.settings-scroll { flex: 1; overflow-y: auto; -webkit-overflow-scrolling: touch; scrollbar-width: none; }
.settings-scroll::-webkit-scrollbar { display: none; }
.settings-inner { padding: 10px 10px 30px; }

.settings-card {
  margin-bottom: 10px;
  padding: 3px 0;
  border-radius: 16px;
  border: 1px solid #2C3444;
  background: #202530;
  overflow: hidden;
}
.set-row {
  width: 100%;
  min-height: 52px;
  padding: 0 14px;
  border: 0;
  background: transparent;
  color: #F5F5F7;
  display: flex;
  align-items: center;
  text-align: left;
  cursor: pointer;
}
.row-main { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.row-title { flex: 1; font-size: 14px; color: #F5F5F7; line-height: 1.3; }
.row-main .row-title { flex: none; }
.row-sub { margin-top: 2px; font-size: 10px; color: #9A97A6; line-height: 1.25; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.row-arrow { margin-left: 8px; font-size: 16px; color: #9A97A6; line-height: 1; }
.row-dot { width: 7px; height: 7px; border-radius: 50%; background: #FF2C55; margin-left: 6px; flex-shrink: 0; }
.row-line { height: 0.5px; margin: 0 14px; background: #252C39; }

.style-card { padding: 12px 12px 11px; }
.style-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 0 2px; }
.style-head-copy { min-width: 0; flex: 1; }
.style-head .row-title { flex: none; font-weight: 600; }
.style-head .row-sub { margin-top: 3px; font-size: 10px; }
.style-current {
  flex-shrink: 0;
  padding: 4px 8px;
  border-radius: 999px;
  background: rgba(255,107,138,.12);
  border: 1px solid rgba(255,107,138,.24);
  color: #FF98AE;
  font-size: 10px;
  line-height: 1.2;
  white-space: nowrap;
}
.style-options { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-top: 12px; }
.style-opt {
  position: relative;
  min-width: 0;
  padding: 6px 6px 8px;
  border-radius: 12px;
  border: 1px solid #2C3444;
  background: #191E28;
  color: #F5F5F7;
  text-align: center;
  cursor: pointer;
  transition: border-color .18s, background .18s, opacity .18s;
}
.style-opt.on { border-color: #FF6B8A; background: rgba(255,107,138,.09); box-shadow: 0 0 0 1px rgba(255,107,138,.22) inset; }
.style-opt:disabled { cursor: not-allowed; opacity: .62; }
.style-opt.on:disabled { opacity: .82; }
.style-opt.busy { opacity: .55; }
.style-preview {
  position: relative;
  display: block;
  width: 100%;
  height: 58px;
  border-radius: 8px;
  overflow: hidden;
  border: 1px solid rgba(255,255,255,.09);
}
.style-preview::before,
.style-preview::after { content: ''; position: absolute; display: block; }
.spv-classic { background: #151724; }
.spv-classic::before { left: 7px; right: 7px; top: 9px; height: 15px; border-radius: 4px; background: linear-gradient(135deg, #FF4E6E 0%, #D61E42 100%); }
.spv-classic::after { left: 7px; right: 7px; top: 29px; height: 19px; border-radius: 5px; background: #202530; border: 1px solid #2C3444; }
.spv-luxury { background: #F7F3EE; }
.spv-luxury::before { left: 7px; right: 7px; top: 9px; height: 15px; border-radius: 4px; background: linear-gradient(135deg, #FFB5A8 0%, #F0525C 100%); }
.spv-luxury::after { left: 7px; right: 7px; top: 29px; height: 19px; border-radius: 5px; background: #FFFBF7; border: 1px solid #F0E7DD; box-shadow: 0 2px 5px rgba(128,92,70,.1); }
.spv-minimal { background: #080B15; }
.spv-minimal::before { left: 7px; right: 7px; top: 9px; height: 15px; border-radius: 4px; background: linear-gradient(135deg, #5236E8 0%, #B36BFF 100%); }
.spv-minimal::after { left: 7px; right: 7px; top: 29px; height: 19px; border-radius: 5px; background: rgba(255,255,255,.07); border: 1px solid rgba(255,255,255,.12); }
.style-name { display: block; margin-top: 6px; font-size: 11.5px; font-weight: 600; line-height: 1.2; white-space: nowrap; }
.style-desc { display: block; margin-top: 2px; font-size: 8.5px; color: #9A97A6; line-height: 1.2; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.style-opt.on .style-name { color: #FFB2C2; }
.style-check {
  position: absolute;
  top: 2px;
  right: 2px;
  width: 17px;
  height: 17px;
  border-radius: 50%;
  background: #FF6B8A;
  color: #fff;
  font-size: 10px;
  font-weight: 700;
  line-height: 17px;
  text-align: center;
  box-shadow: 0 2px 6px rgba(0,0,0,.35);
}
.style-lock {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 10px;
  padding: 8px 10px;
  border-radius: 9px;
  background: rgba(255,179,107,.09);
  border: 1px solid rgba(255,179,107,.18);
  color: #FFCC99;
  font-size: 10.5px;
  line-height: 1.35;
}

.logout-btn {
  width: 100%;
  height: 46px;
  margin-top: 4px;
  border-radius: 14px;
  border: 1px solid rgba(224,86,110,.27);
  background: #FF6B8A33;
  color: #FF6B8A;
  font-size: 14px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  cursor: pointer;
}
.logout-hint { margin-top: 10px; text-align: center; font-size: 10px; color: #9A97A6; }
.site-footer { margin-top: 14px; padding: 0 10px; text-align: center; font-size: 10px; line-height: 17px; color: #8A8794; word-break: break-word; }

.dialog-mask {
  position: absolute;
  inset: 0;
  z-index: 90;
  background: rgba(0,0,0,.6);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 32px;
}
.dialog {
  width: 100%;
  max-width: 300px;
  padding: 20px 18px 14px;
  border-radius: 16px;
  background: #202530;
  border: 1px solid #2C3444;
  text-align: center;
}
.dialog-title { font-size: 16px; font-weight: 700; color: #F5F5F7; }
.dialog-msg { margin-top: 10px; font-size: 13px; color: #B8B8C0; line-height: 1.5; }
.dialog-actions { margin-top: 18px; display: flex; gap: 10px; }
.dialog-btn { flex: 1; height: 40px; border-radius: 10px; border: 1px solid #2C3444; font-size: 13px; cursor: pointer; }
.dialog-btn.cancel { background: transparent; color: #B8B8C0; }
.dialog-btn.danger { background: #FF2C55; border-color: #FF2C55; color: #fff; font-weight: 600; }

.toast {
  position: absolute; left: 50%; bottom: 36px; transform: translateX(-50%);
  max-width: 80%; padding: 10px 16px; border-radius: 10px;
  background: rgba(0,0,0,.82); color: #fff; font-size: 13px; z-index: 95;
}
</style>
