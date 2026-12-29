<script setup>
import { computed, onBeforeUnmount, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAppStateStore } from '@/stores/appState'
import { useAuthStore } from '@/stores/auth'

const appState = useAppStateStore()
const auth = useAuthStore()
const route = useRoute()
const router = useRouter()

const anyOverlay = computed(() => appState.maintainOn || appState.popupOpen || appState.legacyAnnounceOpen || !!appState.sessionDialog)

function lockScroll(on) {
  if (typeof document === 'undefined') return
  document.documentElement.style.overflow = on ? 'hidden' : ''
}

watch(anyOverlay, (v) => lockScroll(v), { immediate: true })
onBeforeUnmount(() => lockScroll(false))

function exitMaintenance() {
  try { window.close() } catch (_) {}
  setTimeout(() => {
    try { window.location.replace('about:blank') } catch (_) {}
  }, 80)
}

function relogin() {
  appState.closeSessionDialog()
  const redirect = route.name === 'login' ? '' : (route.fullPath || '/')
  router.replace({ name: 'login', query: redirect && redirect !== '/' ? { redirect } : {} })
}

function dismissSession() {
  const type = appState.sessionDialog?.type
  appState.closeSessionDialog()
  if (type !== 'ban' && !auth.isLogin) {
    // 强下线确认后回到登录页（与 App 一致）
    const redirect = route.name === 'login' ? '' : (route.fullPath || '/')
    if (route.name !== 'login') router.replace({ name: 'login', query: redirect && redirect !== '/' ? { redirect } : {} })
  }
}
</script>

<template>
  <Teleport to="body">
    <!-- 维护模式：启动即拦住，不可外部关闭 -->
    <div v-if="appState.maintainOn" class="ops-mask maintain-mask" role="dialog" aria-modal="true">
      <div class="ops-dialog maintain-card">
        <div class="ops-accent"></div>
        <div class="maintain-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L4 17l3 3 5.3-5.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4 2.5-2.5Z" />
          </svg>
        </div>
        <h3 class="ops-title">系统维护中</h3>
        <p class="ops-message">{{ appState.maintainMsg }}</p>
        <div class="ops-actions single">
          <button class="ops-btn primary" type="button" @click="exitMaintenance">退出</button>
        </div>
      </div>
    </div>

    <!-- 启动公告弹窗：对齐 App dialog_popup_notice -->
    <div v-if="!appState.maintainOn && appState.popupOpen && appState.popupNotice" class="ops-mask notice-mask" role="dialog" aria-modal="true">
      <div class="notice-card">
        <h3 class="notice-title">{{ appState.popupNotice.title || '公告' }}</h3>
        <div class="notice-body" v-html="appState.popupNotice.contentHtml"></div>
        <div class="notice-divider"></div>
        <button class="notice-btn" type="button" @click="appState.closePopupNotice()">
          {{ appState.popupNotice.buttonText || '我知道了' }}
        </button>
      </div>
    </div>

    <!-- 旧版启动公告（app_announce_mode/app_announce）：无新版弹窗公告时展示 -->
    <div v-if="!appState.maintainOn && !appState.popupOpen && appState.legacyAnnounceOpen && appState.legacyAnnounce" class="ops-mask notice-mask" role="dialog" aria-modal="true">
      <div class="notice-card">
        <h3 class="notice-title">公告</h3>
        <div class="notice-body legacy-announce-body">{{ appState.legacyAnnounce.text }}</div>
        <div class="notice-divider"></div>
        <button class="notice-btn" type="button" @click="appState.closeLegacyAnnounce()">我知道了</button>
      </div>
    </div>

    <!-- 被顶下线 / 管理员强下线 / 封禁提示：对齐 App AppDialog -->
    <div v-if="!appState.maintainOn && appState.sessionDialog" class="ops-mask" role="dialog" aria-modal="true">
      <div class="ops-dialog">
        <div class="ops-accent"></div>
        <h3 class="ops-title">{{ appState.sessionDialog.title }}</h3>
        <div class="ops-message-wrap">
          <p class="ops-message">{{ appState.sessionDialog.message }}</p>
          <div v-if="appState.sessionDialog.type === 'ban' && appState.sessionDialog.banUntil" class="ops-sub">
            封禁至：{{ appState.sessionDialog.banUntil }}
          </div>
        </div>
        <div class="ops-actions" :class="{ single: !appState.sessionDialog.canRelogin }">
          <template v-if="appState.sessionDialog.canRelogin">
            <button class="ops-btn secondary" type="button" @click="dismissSession">知道了</button>
            <button class="ops-btn primary" type="button" @click="relogin">重新登录</button>
          </template>
          <button v-else class="ops-btn primary" type="button" @click="dismissSession">我知道了</button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.ops-mask {
  position: fixed;
  inset: 0;
  z-index: 10050;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  box-sizing: border-box;
  background: rgba(0, 0, 0, 0.56);
  backdrop-filter: blur(2px);
  animation: opsMaskIn 0.2s ease both;
}
.maintain-mask { z-index: 10100; background: #F4F5F8; backdrop-filter: none; }
:global(html.dark) .maintain-mask,
:global([data-theme="dark"]) .maintain-mask { background: #171B24; }

/* ===== AppDialog（304dp / 24 圆角 / accent 条 / 红渐变主按钮） ===== */
.ops-dialog {
  position: relative;
  width: 304px;
  max-width: calc(100vw - 48px);
  max-height: calc(100vh - 48px);
  box-sizing: border-box;
  padding: 22px 22px 18px;
  border-radius: 24px;
  border: 1px solid rgba(17, 24, 39, 0.08);
  background: #FFFFFF;
  box-shadow: 0 18px 54px rgba(0, 0, 0, 0.24);
  display: flex;
  flex-direction: column;
  align-items: center;
  animation: opsDialogIn 0.24s cubic-bezier(0.22, 1, 0.36, 1) both;
}
:global(html.dark) .ops-dialog,
:global([data-theme="dark"]) .ops-dialog {
  background: #202530;
  border-color: rgba(255, 255, 255, 0.08);
}
.ops-accent {
  width: 36px;
  height: 4px;
  border-radius: 2px;
  background: linear-gradient(90deg, #FF7A8F, #FF4D6D, #FF2C55);
}
.ops-title {
  margin: 16px 0 0;
  font-size: 18px;
  line-height: 1.35;
  font-weight: 700;
  text-align: center;
  color: #1F2430;
}
.ops-message-wrap {
  width: 100%;
  margin-top: 10px;
  max-height: 380px;
  overflow-y: auto;
  scrollbar-width: none;
}
.ops-message-wrap::-webkit-scrollbar { display: none; }
.ops-message {
  margin: 0;
  font-size: 14px;
  line-height: 1.72;
  text-align: center;
  color: #5A6070;
  word-break: break-word;
  white-space: pre-wrap;
}
.ops-sub {
  margin-top: 8px;
  font-size: 12px;
  line-height: 1.5;
  text-align: center;
  color: #8C93A3;
}
:global(html.dark) .ops-title,
:global([data-theme="dark"]) .ops-title { color: #F5F5F7; }
:global(html.dark) .ops-message,
:global([data-theme="dark"]) .ops-message { color: #B8BECC; }
:global(html.dark) .ops-sub,
:global([data-theme="dark"]) .ops-sub { color: #7F8797; }

.ops-actions {
  width: 100%;
  margin-top: 22px;
  display: flex;
  gap: 10px;
}
.ops-btn {
  flex: 1;
  height: 46px;
  border: 0;
  border-radius: 24px;
  font-size: 15px;
  font-weight: 700;
  cursor: pointer;
  transition: transform 0.12s ease, opacity 0.15s ease;
  -webkit-tap-highlight-color: transparent;
}
.ops-btn:active { transform: scale(0.97); opacity: 0.9; }
.ops-btn.secondary {
  background: rgba(17, 24, 39, 0.06);
  color: #3A4150;
}
.ops-btn.primary {
  color: #FFFFFF;
  background: linear-gradient(135deg, #FF7A8F 0%, #FF4D6D 52%, #FF2C55 100%);
  box-shadow: 0 6px 16px rgba(255, 44, 85, 0.28), inset 0 0 0 1px rgba(255, 255, 255, 0.28);
}
:global(html.dark) .ops-btn.secondary,
:global([data-theme="dark"]) .ops-btn.secondary {
  background: rgba(255, 255, 255, 0.08);
  color: #E7E9F0;
}

/* ===== 维护模式 ===== */
.maintain-card { width: 304px; }
.maintain-icon {
  width: 54px;
  height: 54px;
  margin-top: 16px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #FF4D6D;
  background: rgba(255, 44, 85, 0.1);
}
.maintain-card .ops-title { margin-top: 14px; }
.maintain-card .ops-message { margin-top: 10px; }

/* ===== 启动公告（App PopupNoticeDialog） ===== */
.notice-mask { padding: 20px; }
.notice-card {
  width: 300px;
  max-width: calc(100vw - 40px);
  box-sizing: border-box;
  padding: 22px 0 0;
  border-radius: 16px;
  border: 1px solid #E3E6EC;
  background: #F2F3F6;
  box-shadow: 0 18px 54px rgba(0, 0, 0, 0.26);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  animation: noticeIn 0.28s cubic-bezier(0.22, 1, 0.36, 1) both;
}
:global(html.dark) .notice-card,
:global([data-theme="dark"]) .notice-card {
  background: #202530;
  border-color: #333A48;
}
.notice-title {
  margin: 0;
  padding: 0 22px;
  font-size: 17px;
  line-height: 1.4;
  font-weight: 700;
  color: #1F2430;
  word-break: break-word;
}
.notice-body {
  margin-top: 12px;
  padding: 0 22px 2px;
  max-height: 60vh;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: thin;
  font-size: 14px;
  line-height: 1.68;
  color: #3A4150;
  word-break: break-word;
  user-select: text;
}
.notice-body :deep(p) { margin: 0 0 8px; }
.notice-body :deep(p:last-child) { margin-bottom: 0; }
.notice-body :deep(img) { max-width: 100%; height: auto; border-radius: 8px; display: block; margin: 8px 0; }
.notice-body :deep(a) { color: #2F6BFF; text-decoration: underline; word-break: break-all; }
.legacy-announce-body { white-space: pre-wrap; word-break: break-word; }
.notice-divider {
  height: 1px;
  margin-top: 20px;
  background: #E3E6EC;
}
.notice-btn {
  height: 46px;
  margin: 14px 16px 16px;
  border: 0;
  border-radius: 23px;
  color: #FFFFFF;
  font-size: 15px;
  font-weight: 700;
  letter-spacing: 0.5px;
  cursor: pointer;
  background: linear-gradient(135deg, #FE2C55 0%, #FF4D6D 100%);
  box-shadow: 0 8px 18px rgba(254, 44, 85, 0.28), inset 0 0 0 1px rgba(255, 255, 255, 0.2);
  transition: transform 0.12s ease, opacity 0.15s ease;
  -webkit-tap-highlight-color: transparent;
}
.notice-btn:active { transform: scale(0.975); opacity: 0.92; }
:global(html.dark) .notice-title,
:global([data-theme="dark"]) .notice-title { color: #F5F5F7; }
:global(html.dark) .notice-body,
:global([data-theme="dark"]) .notice-body { color: #C8CEDA; }
:global(html.dark) .notice-divider,
:global([data-theme="dark"]) .notice-divider { background: #333A48; }

@keyframes opsMaskIn { from { opacity: 0; } to { opacity: 1; } }
@keyframes opsDialogIn {
  from { opacity: 0; transform: translateY(10px) scale(0.94); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}
@keyframes noticeIn {
  from { opacity: 0; transform: translateY(14px) scale(0.92); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}
</style>