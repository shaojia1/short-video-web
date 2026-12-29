<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useUserCacheStore } from '@/stores/userCache'
import { agentApi, userApi } from '@/api'
import { assetUrl } from '@/utils/request'
import AppIcon from '@/components/AppIcon.vue'

const router = useRouter()
const auth = useAuthStore()
const cache = useUserCacheStore()

const overview = computed(() => cache.overview)
const loading = ref(!cache.overviewLoaded)
const errorMsg = ref('')
const applying = ref(false)
const binding = ref(false)
const inviteBoundInSession = ref(false)

const contact = ref('')
const intro = ref('')
const bindCode = ref('')
const bindState = ref('')
const bindStateError = ref(false)

const qrOpen = ref(false)
const qrData = ref('')
const resetOpen = ref(false)
const resetting = ref(false)
const formRef = ref(null)

const toastMsg = ref('')
let toastTimer = null

function toast(msg) {
  toastMsg.value = msg
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toastMsg.value = '' }, 2200)
}

const user = computed(() => auth.user || {})
const nickname = computed(() => String(user.value.nickname || '').trim() || '短视频用户')
const userId = computed(() => user.value.user_no || user.value.id || '')
const avatar = computed(() => assetUrl(user.value.avatar || ''))
const avatarLetter = computed(() => nickname.value.slice(0, 1))

const o = computed(() => overview.value || {})
const status = computed(() => Number(o.value.status ?? -1))
const isAgent = computed(() => Number(o.value.is_agent) === 1 || status.value === 1)
const isReviewing = computed(() => status.value === 0)
const isApproved = computed(() => status.value === 1)
const isRejected = computed(() => status.value === 2)
const canApply = computed(() => status.value === -1 || status.value === 2)
const statusText = computed(() => {
  const server = String(o.value.status_text || '').trim()
  if (server) return server
  return ({ 1: '已通过', 0: '待审核', 2: '已驳回' })[status.value] ?? '未申请'
})

const directCount = computed(() => Math.max(0, Number(o.value.direct_count ?? o.value.invite_count ?? 0)))
const teamCount = computed(() => Math.max(0, Number(o.value.team_count ?? o.value.invite_count ?? 0)))
const rebateCoins = computed(() => Math.max(0, Number(o.value.rebate_coins || 0)))

const commissionPercent = computed(() => {
  const raw = o.value.commission_percent ?? (Number(o.value.rebate_percent) > 0 ? o.value.rebate_percent : null)
  if (raw === null || raw === undefined || raw === '') return null
  const n = Number(raw)
  return Number.isFinite(n) ? n : null
})
const commissionScope = computed(() => String(o.value.commission_scope_text || o.value.commission_scope || '').trim() || '直接推广（下级付费订单）')
const hasCommission = computed(() => commissionPercent.value !== null || !!(String(o.value.commission_scope_text || o.value.commission_scope || '').trim()))
const commissionText = computed(() => {
  if (!hasCommission.value) return ''
  const scope = commissionScope.value
  if (commissionPercent.value === null) return scope
  const p = commissionPercent.value
  const pct = Number.isInteger(p) ? `${p}%` : `${p.toFixed(1)}%`
  return `${pct} · ${scope}`
})

const baseRewardVisible = computed(() => {
  const v = o.value
  if (v.base_reward_on !== null && v.base_reward_on !== undefined) return Number(v.base_reward_on) === 1
  return !!(String(v.base_reward_text || '').trim() || v.base_reward_value != null || v.base_reward_limit != null)
})
const baseLimit = computed(() => Math.max(0, Number(o.value.base_reward_limit || 0)))
const baseUsed = computed(() => Math.max(0, Number(o.value.base_reward_used || 0)))
const baseRemaining = computed(() => {
  if (o.value.base_reward_remaining !== null && o.value.base_reward_remaining !== undefined) {
    return Math.max(0, Number(o.value.base_reward_remaining))
  }
  return Math.max(0, baseLimit.value - baseUsed.value)
})
const baseExhausted = computed(() => baseLimit.value > 0 && baseRemaining.value <= 0)
const baseProgress = computed(() => {
  if (baseLimit.value <= 0) return 0
  return Math.min(100, Math.round((Math.min(baseUsed.value, baseLimit.value) * 100) / baseLimit.value))
})
const baseText = computed(() => {
  const text = String(o.value.base_reward_text || '').trim()
  if (text) return text
  const val = Math.max(0, Number(o.value.base_reward_value || 0))
  const type = String(o.value.base_reward_type || '').trim().toLowerCase()
  if (type === 'vip') return `邀请好友注册得 VIP ${val} 天`
  if (type === 'coin') return `邀请好友注册得 ${val} 金币`
  return '邀请好友注册得基础奖励'
})

const reminderVisible = computed(() => !isAgent.value && !isReviewing.value && Number(o.value.agent_reminder_on) === 1)
const reminderTitle = computed(() => String(o.value.agent_reminder_title || '').trim() || '成为代理，赚取佣金')
const reminderText = computed(() => {
  const text = String(o.value.agent_reminder_text || '').trim()
  if (text) return text
  if (commissionPercent.value !== null) {
    const p = commissionPercent.value
    const pct = Number.isInteger(p) ? `${p}%` : `${p.toFixed(1)}%`
    return `成为代理后，邀请好友注册并付费可获得 ${pct} 佣金（范围：${commissionScope.value}）。`
  }
  return '邀请好友注册并付费后，代理可按比例获得佣金；普通用户仅享基础邀请奖励。成为代理后可解锁佣金权益。'
})

const inviteCode = computed(() => String(o.value.invite_code || '').trim())
const inviteLink = computed(() => {
  if (!inviteCode.value) return ''
  return `${window.location.origin}/register?invite=${encodeURIComponent(inviteCode.value)}`
})

const canBindInvite = computed(() => {
  if (inviteBoundInSession.value) return false
  const v = o.value
  if (v.can_bind_invite !== null && v.can_bind_invite !== undefined) return Number(v.can_bind_invite) === 1
  if (v.invite_bound !== null && v.invite_bound !== undefined) return Number(v.invite_bound) === 0
  if (v.invited_by !== null && v.invited_by !== undefined) return Number(v.invited_by) <= 0
  return true
})

const ruleText = computed(() => String(o.value.rule_text || '').trim()
  || '好友通过你的邀请码注册并完成有效邀请后可获得基础奖励；成为代理后，下级付费订单到账可按后台配置比例结算佣金。如发现作弊将取消奖励。')

const invitedUsers = computed(() => (Array.isArray(o.value.invited_users) ? o.value.invited_users.slice(0, 50) : []))

const statusDesc = computed(() => {
  if (isReviewing.value) return '申请已提交，平台正在审核，请耐心等待。'
  if (isApproved.value) return '你已成为代理，邀请好友即可获得返利。'
  if (isRejected.value) return '上次申请未通过，可修改资料后重新提交。'
  return ''
})

function goBack() {
  if (window.history.length > 1) router.back()
  else router.replace('/profile')
}

async function loadOverview({ silent = false } = {}) {
  const hasCache = !!overview.value
  if (!hasCache && !silent) {
    loading.value = true
    errorMsg.value = ''
  }
  try {
    if (hasCache || silent) await cache.refreshOverview()
    else await cache.loadOverview()
    errorMsg.value = ''
  } catch (e) {
    if (!overview.value) errorMsg.value = e.message || '代理信息加载失败，请重试'
  } finally {
    loading.value = false
  }
}

async function copyText(text, tip) {
  if (!text) {
    toast('邀请功能暂未开放')
    return
  }
  try {
    await navigator.clipboard.writeText(text)
    toast(tip)
  } catch (_) {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    try { document.execCommand('copy') } catch (_e) {}
    ta.remove()
    toast(tip)
  }
}

function copyInviteCode() {
  copyText(inviteCode.value, '推广码已复制')
}

function copyInviteLink() {
  copyText(inviteLink.value, '邀请链接已复制')
}

async function doResetInviteCode() {
  if (resetting.value) return
  resetting.value = true
  try {
    await userApi.regenerateInvite()
    resetOpen.value = false
    toast('推广码已重置')
    await loadOverview({ silent: true })
  } catch (e) {
    toast(e?.message || '重置失败，请稍后重试')
  } finally {
    resetting.value = false
  }
}

async function shareInvite() {
  if (!inviteCode.value && !inviteLink.value) {
    toast('邀请功能暂未开放')
    return
  }
  const text = `邀请你加入「${auth.siteName}」，注册时填写邀请码 ${inviteCode.value}，一起领奖励！${inviteLink.value}`
  if (navigator.share) {
    try {
      await navigator.share({ title: '邀请好友', text, url: inviteLink.value })
      return
    } catch (e) {
      if (e && e.name === 'AbortError') return
    }
  }
  copyText(text, '邀请文案已复制')
}

async function showQr() {
  if (!inviteLink.value) {
    toast('邀请功能暂未开放')
    return
  }
  try {
    const { default: QRCode } = await import('qrcode')
    qrData.value = await QRCode.toDataURL(inviteLink.value, {
      width: 600,
      margin: 1,
      color: { dark: '#111111', light: '#FFFFFF' }
    })
    qrOpen.value = true
  } catch (_) {
    toast('二维码生成失败')
  }
}

function scrollToApply() {
  if (canApply.value && formRef.value) {
    formRef.value.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
}

async function submitApply() {
  if (applying.value) return
  const c = contact.value.trim()
  const i = intro.value.trim()
  if (!c) {
    toast('请填写联系方式')
    return
  }
  if (c.length > 100) {
    toast('联系方式最多 100 字')
    return
  }
  if (i.length > 500) {
    toast('自我介绍最多 500 字')
    return
  }
  applying.value = true
  try {
    const res = await agentApi.apply({ contact: c, intro: i })
    const approved = Number(res?.status) === 1
    const msg = String(res?.message || '').trim()
      || String(res?.status_text || '').trim()
      || (approved ? '申请已通过，你已成为正式代理' : '申请已提交，请等待审核')
    toast(msg)
    contact.value = ''
    intro.value = ''
    await loadOverview({ silent: true })
  } catch (e) {
    toast(e.message || '提交失败，请稍后重试')
    if (Number(e.code) === 422) loadOverview({ silent: true })
  } finally {
    applying.value = false
  }
}

async function submitBind() {
  if (binding.value) return
  const code = bindCode.value.trim().toUpperCase()
  if (!code) {
    bindState.value = '请输入邀请码'
    bindStateError.value = true
    return
  }
  binding.value = true
  try {
    const res = await agentApi.bindInvite(code)
    const inviter = String(res?.inviter_nickname || '').trim() || '该用户'
    inviteBoundInSession.value = true
    bindState.value = `已绑定邀请人：${inviter}`
    bindStateError.value = false
    bindCode.value = ''
    await loadOverview({ silent: true })
  } catch (e) {
    bindState.value = e.message || '绑定失败，请稍后重试'
    bindStateError.value = true
  } finally {
    binding.value = false
  }
}

function displayDate(value) {
  const s = String(value || '').trim()
  return s.length >= 10 ? s.slice(0, 10) : s
}

onMounted(async () => {
  if (!auth.user) {
    try { await auth.fetchProfile() } catch (_) {}
  } else {
    auth.fetchProfile().catch(() => {})
  }
  if (cache.overviewLoaded) {
    loading.value = false
    loadOverview({ silent: true })
  } else {
    loadOverview()
  }
})
</script>

<template>
  <div class="promotion-page">
    <div class="promotion-scroll">
      <div class="hero">
        <div class="hero-topbar">
          <button class="hero-back" type="button" aria-label="返回" @click="goBack">
            <AppIcon name="ic_back_chevron" :size="18" color="#FFFFFF" />
          </button>
          <h1 class="hero-title">推广中心</h1>
        </div>
        <div class="hero-sub">
          <p>邀请好友赚奖励，成为代理拿佣金</p>
          <AppIcon name="ic_fa_sack_dollar" :size="42" color="rgba(255,255,255,0.35)" />
        </div>
      </div>

      <div class="agent-content">
        <div class="card status-card">
          <div class="avatar-ring">
            <div class="avatar-inner">
              <img v-if="avatar" :src="avatar" alt="" loading="eager" decoding="sync" />
              <span v-else>{{ avatarLetter }}</span>
            </div>
          </div>
          <div class="self-info">
            <div class="name-row">
              <span class="self-name">{{ nickname }}</span>
              <span v-if="isAgent" class="agent-badge">代理</span>
            </div>
            <div class="self-id">ID {{ userId || '-' }}</div>
          </div>
          <span class="status-pill">{{ overview ? statusText : '加载中' }}</span>
        </div>

        <div v-if="loading" class="loading-wrap"><span class="spinner" /></div>

        <div v-else-if="errorMsg && !overview" class="card state-card">
          <div class="state-text">{{ errorMsg }}</div>
          <button class="retry-btn" type="button" @click="loadOverview()">重新加载</button>
        </div>

        <template v-else-if="overview">
          <div v-if="isAgent" class="stats-row">
            <div class="stat">
              <div class="stat-val">{{ directCount }}</div>
              <div class="stat-label">推广人数</div>
            </div>
            <div class="stat">
              <div class="stat-val">{{ teamCount }}</div>
              <div class="stat-label">团队总数</div>
            </div>
            <div class="stat">
              <div class="stat-val">{{ rebateCoins }}</div>
              <div class="stat-label">累计佣金</div>
            </div>
          </div>

          <div v-if="isAgent && hasCommission" class="card commission-card">
            <AppIcon name="ic_fa_chart_line" :size="15" color="#FF6B8A" />
            <div class="commission-info">
              <div class="mini-label">佣金比例与范围</div>
              <div class="commission-value">{{ commissionText }}</div>
            </div>
          </div>

          <div v-if="baseRewardVisible" class="card base-card">
            <div class="card-head">
              <AppIcon name="ic_grid_gift" :size="15" color="#FF6B8A" />
              <span class="head-title">邀请好友奖励</span>
              <span class="base-limit">{{ baseLimit > 0 ? `有效邀请上限 ${baseLimit} 人` : '不限人数' }}</span>
            </div>
            <div class="card-body">{{ baseText }}</div>
            <template v-if="baseLimit > 0">
              <div class="progress"><div class="progress-fill" :style="{ width: `${baseProgress}%` }" /></div>
              <div class="base-meta">
                <span class="muted">已用 {{ baseUsed }} / 上限 {{ baseLimit }}</span>
                <span class="accent">剩余 {{ baseRemaining }} 人</span>
              </div>
            </template>
            <div v-if="baseExhausted" class="base-tip">基础奖励已领完，成为代理可继续拿佣金</div>
          </div>

          <div v-if="reminderVisible" class="card reminder-card">
            <div class="card-head">
              <AppIcon name="ic_vip_crown" :size="15" color="#FF6B8A" />
              <span class="head-title">{{ reminderTitle }}</span>
            </div>
            <div class="card-body">{{ reminderText }}</div>
            <button class="primary-btn" type="button" @click="scrollToApply">去申请代理</button>
          </div>

          <div v-if="inviteCode" class="card invite-card">
            <div class="invite-label">推广码</div>
            <div class="invite-code">{{ inviteCode }}</div>
            <div class="invite-actions">
              <button class="pill-btn" type="button" @click="copyInviteCode">复制推广码</button>
              <button class="pill-btn" type="button" @click="copyInviteLink">复制链接</button>
              <button class="pill-btn" type="button" @click="shareInvite">分享</button>
              <button class="pill-btn" type="button" @click="showQr">二维码</button>
              <button class="pill-btn" type="button" @click="resetOpen = true">重置推广码</button>
            </div>
          </div>

          <div v-if="canBindInvite" class="card bind-card">
            <div class="bind-title">填写邀请码</div>
            <div class="bind-hint">注册时没填邀请码？补填后即可建立邀请关系（风控校验通过后生效）。</div>
            <div class="bind-row">
              <input
                v-model="bindCode"
                class="field"
                type="text"
                maxlength="16"
                placeholder="请输入邀请码"
                autocomplete="off"
                @input="bindCode = bindCode.toUpperCase()"
              />
              <button class="bind-btn" type="button" :disabled="binding" @click="submitBind">
                {{ binding ? '绑定中…' : '绑定' }}
              </button>
            </div>
            <div v-if="bindState" class="bind-state" :class="{ 'is-error': bindStateError }">{{ bindState }}</div>
          </div>

          <div class="card rule-card">
            <div class="card-head">
              <AppIcon name="ic_fa_circle_info" :size="14" color="#FF6B8A" />
              <span class="head-title">推广规则</span>
            </div>
            <div class="card-body rule-body">{{ ruleText }}</div>
          </div>

          <div class="card invited-card">
            <div class="invited-head">
              <span class="invited-title">我的邀请</span>
              <span class="invited-count">共 {{ directCount }} 人</span>
            </div>
            <div v-if="!invitedUsers.length" class="invited-empty">还没有邀请记录，快去分享邀请码吧</div>
            <div v-else class="invited-list">
              <div v-for="(u, idx) in invitedUsers" :key="u.id || idx" class="invited-row">
                <div class="invited-avatar">
                  <img v-if="u.avatar" :src="assetUrl(u.avatar)" alt="" />
                  <span v-else>{{ String(u.nickname || '用').slice(0, 1) }}</span>
                </div>
                <div class="invited-info">
                  <div class="invited-name">{{ String(u.nickname || '').trim() || '短视频用户' }}</div>
                  <div class="invited-id">ID {{ u.user_no || u.id || '-' }}</div>
                </div>
                <div class="invited-time">{{ displayDate(u.create_time) }}</div>
              </div>
            </div>
          </div>

          <div v-if="statusDesc" class="card status-desc">{{ statusDesc }}</div>

          <div v-if="canApply" ref="formRef" class="card form-card">
            <div class="form-title">申请成为代理</div>
            <div class="form-desc">填写联系方式与推广计划，提交后由平台审核。</div>
            <label class="form-label">联系方式（必填）</label>
            <input
              v-model="contact"
              class="field form-input"
              type="text"
              maxlength="100"
              placeholder="微信 / QQ / 手机号，最多 100 字"
            />
            <label class="form-label">自我介绍 / 推广计划</label>
            <textarea
              v-model="intro"
              class="field form-textarea"
              maxlength="500"
              placeholder="介绍一下你的推广渠道，最多 500 字"
            />
            <button class="apply-btn" type="button" :disabled="applying" @click="submitApply">
              {{ applying ? '提交中…' : '提交申请' }}
            </button>
          </div>
        </template>
      </div>
    </div>

    <div v-if="qrOpen" class="modal-mask" @click.self="qrOpen = false">
      <div class="qr-dialog">
        <div class="qr-head">
          <span class="qr-title">邀请二维码</span>
          <button class="qr-close" type="button" aria-label="关闭" @click="qrOpen = false">×</button>
        </div>
        <img v-if="qrData" class="qr-img" :src="qrData" alt="邀请二维码" />
        <div class="qr-hint">好友扫码注册，或手动填写推广码 {{ inviteCode }}</div>
      </div>
    </div>

    <div v-if="resetOpen" class="modal-mask" @click.self="!resetting && (resetOpen = false)">
      <div class="qr-dialog">
        <div class="qr-head">
          <span class="qr-title">重置推广码</span>
          <button class="qr-close" type="button" aria-label="关闭" :disabled="resetting" @click="resetOpen = false">×</button>
        </div>
        <div class="reset-desc">重置后旧推广码和旧邀请链接将立即失效，已邀请的好友关系不受影响。确定要重置吗？</div>
        <div class="reset-actions">
          <button class="reset-btn ghost" type="button" :disabled="resetting" @click="resetOpen = false">取消</button>
          <button class="reset-btn danger" type="button" :disabled="resetting" @click="doResetInviteCode">{{ resetting ? '重置中…' : '确认重置' }}</button>
        </div>
      </div>
    </div>

    <div v-if="toastMsg" class="promo-toast">{{ toastMsg }}</div>
  </div>
</template>

<style scoped>
.promotion-page {
  position: relative;
  height: 100%;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: linear-gradient(180deg, #141821 0%, #14141B 52%, #191E28 100%);
  color: #F5F5F7;
}
.promotion-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: none;
}
.promotion-scroll::-webkit-scrollbar { display: none; }

.hero {
  min-height: 206px;
  box-sizing: border-box;
  padding-bottom: 62px;
  background: linear-gradient(135deg, #FF9E4A 0%, #FF7266 52%, #FF5E8E 100%);
  border-radius: 0 0 24px 24px;
  color: #FFFFFF;
}
.hero-topbar {
  min-height: 52px;
  display: flex;
  align-items: center;
  padding: 0 14px 0 8px;
  box-sizing: border-box;
}
.hero-back {
  width: 44px;
  height: 44px;
  flex-shrink: 0;
  border: 0;
  background: transparent;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  cursor: pointer;
}
.hero-title {
  margin: 0 0 0 3px;
  font-size: 17px;
  font-weight: 700;
  color: #FFFFFF;
  line-height: 1.2;
}
.hero-sub {
  display: flex;
  align-items: center;
  padding: 8px 20px 0 22px;
}
.hero-sub p {
  flex: 1;
  min-width: 0;
  margin: 0;
  font-size: 13px;
  line-height: 1.6;
  color: rgba(255, 255, 255, 0.95);
}
.hero-sub :deep(.app-icon) { margin-left: 10px; }

.agent-content { padding-bottom: 30px; }
.card {
  background: #202530;
  border: 1px solid rgba(255, 159, 181, 0.2);
  border-radius: 12px;
  margin: 10px 15px 0;
  box-sizing: border-box;
}
.status-card {
  margin-top: 12px;
  padding: 16px;
  display: flex;
  align-items: center;
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.18);
}
.avatar-ring {
  width: 60px;
  height: 60px;
  padding: 2px;
  border-radius: 50%;
  box-sizing: border-box;
  background: conic-gradient(#FFD9A0, #FF5C8A, #FFD9A0);
  flex-shrink: 0;
}
.avatar-inner {
  width: 100%;
  height: 100%;
  border-radius: 50%;
  overflow: hidden;
  background: #3A2E35;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #FFFFFF;
  font-size: 22px;
  font-weight: 700;
}
.avatar-inner img { width: 100%; height: 100%; object-fit: cover; display: block; }
.self-info { flex: 1; min-width: 0; margin-left: 12px; }
.name-row { display: flex; align-items: center; min-width: 0; }
.self-name {
  font-size: 18px;
  font-weight: 700;
  color: #F5F5F7;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.agent-badge {
  margin-left: 6px;
  padding: 1px 6px;
  border-radius: 4px;
  font-size: 9px;
  font-weight: 700;
  line-height: 1.5;
  color: #7A4C00;
  background: linear-gradient(135deg, #FFE08A 0%, #FFC24B 50%, #FFA93B 100%);
  flex-shrink: 0;
}
.self-id { margin-top: 3px; font-size: 11px; color: #7A7A85; }
.status-pill {
  margin-left: 8px;
  padding: 4px 9px;
  border-radius: 20px;
  background: rgba(255, 143, 163, 0.15);
  color: #FF9FB0;
  font-size: 10px;
  line-height: 1.4;
  white-space: nowrap;
  flex-shrink: 0;
}

.loading-wrap { display: flex; justify-content: center; padding-top: 18px; }
.spinner {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  border: 3px solid rgba(255, 107, 138, 0.25);
  border-top-color: #FF6B8A;
  animation: promo-spin 0.8s linear infinite;
}
@keyframes promo-spin { to { transform: rotate(360deg); } }

.state-card { padding: 18px; text-align: center; }
.state-text { font-size: 13px; line-height: 1.5; color: #B8B8C0; }
.retry-btn {
  margin-top: 8px;
  padding: 6px 12px;
  border: 0;
  background: transparent;
  color: #FF6B8A;
  font-size: 13px;
  font-family: inherit;
  cursor: pointer;
}

.stats-row { display: flex; gap: 8px; margin: 10px 15px 0; }
.stat {
  flex: 1;
  min-width: 0;
  padding: 12px 0;
  border-radius: 8px;
  background: rgba(255, 143, 163, 0.15);
  text-align: center;
}
.stat-val { font-size: 20px; font-weight: 700; color: #FF8FA3; line-height: 1.2; }
.stat-label { margin-top: 3px; font-size: 11px; color: #B8B8C0; }

.commission-card { display: flex; align-items: center; padding: 14px; }
.commission-info { flex: 1; min-width: 0; margin-left: 10px; }
.mini-label { font-size: 11px; color: #7A7A85; }
.commission-value { margin-top: 2px; font-size: 13px; font-weight: 700; color: #F5F5F7; line-height: 1.45; }

.card-head { display: flex; align-items: center; }
.head-title { flex: 1; min-width: 0; margin-left: 7px; font-size: 15px; font-weight: 700; color: #F5F5F7; line-height: 1.35; }
.rule-card .head-title { font-size: 14px; }
.base-limit { margin-left: 8px; font-size: 11px; color: #7A7A85; flex-shrink: 0; }
.card-body { margin-top: 8px; font-size: 12px; line-height: 1.6; color: #B8B8C0; }
.rule-body { white-space: pre-line; }

.base-card { padding: 16px; }
.progress { height: 6px; margin-top: 10px; border-radius: 3px; background: #2C3444; overflow: hidden; }
.progress-fill { height: 100%; border-radius: 3px; background: #FF6B8A; transition: width 0.25s ease; }
.base-meta { display: flex; justify-content: space-between; margin-top: 6px; font-size: 11px; }
.muted { color: #7A7A85; }
.accent { color: #FF6B8A; }
.base-tip { margin-top: 6px; font-size: 11px; line-height: 1.5; color: #FF6B8A; }

.reminder-card { padding: 16px; }
.primary-btn {
  width: 100%;
  height: 42px;
  margin-top: 12px;
  border: 0;
  border-radius: 21px;
  background: #FF6B8A;
  color: #FFFFFF;
  font-size: 13px;
  font-weight: 600;
  font-family: inherit;
  cursor: pointer;
}

.invite-card { padding: 14px; }
.invite-label { font-size: 11px; color: #7A7A85; }
.invite-code { margin-top: 2px; font-size: 18px; font-weight: 700; color: #F5F5F7; letter-spacing: 0.5px; word-break: break-all; }
.invite-actions { display: flex; gap: 8px; margin-top: 10px; }
.pill-btn {
  flex: 1;
  min-width: 0;
  padding: 7px 4px;
  border: 0;
  border-radius: 20px;
  background: rgba(255, 143, 163, 0.15);
  color: #FF9FB0;
  font-size: 11px;
  font-family: inherit;
  line-height: 1.4;
  white-space: nowrap;
  cursor: pointer;
}

.bind-card { padding: 16px; }
.bind-title { font-size: 15px; font-weight: 700; color: #F5F5F7; }
.bind-hint { margin-top: 3px; font-size: 11px; line-height: 1.5; color: #7A7A85; }
.bind-row { display: flex; align-items: center; gap: 8px; margin-top: 10px; }
.field {
  flex: 1;
  min-width: 0;
  height: 44px;
  padding: 0 14px;
  box-sizing: border-box;
  border: 1px solid #2C3444;
  border-radius: 12px;
  background: #202530;
  color: #F5F5F7;
  font-size: 14px;
  font-family: inherit;
  outline: none;
}
.field::placeholder { color: #7A7A85; }
.field:focus { border-color: rgba(255, 107, 138, 0.65); }
.bind-btn {
  height: 44px;
  padding: 0 20px;
  flex-shrink: 0;
  border: 0;
  border-radius: 20px;
  background: rgba(255, 143, 163, 0.15);
  color: #FF9FB0;
  font-size: 13px;
  font-family: inherit;
  cursor: pointer;
}
.bind-btn:disabled { opacity: 0.6; }
.bind-state { margin-top: 8px; font-size: 12px; line-height: 1.5; color: #B8B8C0; }
.bind-state.is-error { color: #FF5A5F; }

.rule-card { padding: 16px; }

.invited-card { padding: 16px 16px 10px; }
.invited-head { display: flex; align-items: center; }
.invited-title { flex: 1; font-size: 15px; font-weight: 700; color: #F5F5F7; }
.invited-count { font-size: 11px; color: #7A7A85; }
.invited-empty { padding: 14px 0; text-align: center; font-size: 12px; color: #7A7A85; }
.invited-list { margin-top: 4px; }
.invited-row { display: flex; align-items: center; padding: 9px 0; }
.invited-avatar {
  width: 40px;
  height: 40px;
  border-radius: 50%;
  background: #3A2E35;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #FFFFFF;
  font-size: 16px;
  font-weight: 700;
  flex-shrink: 0;
}
.invited-avatar img { width: 100%; height: 100%; object-fit: cover; display: block; }
.invited-info { flex: 1; min-width: 0; margin-left: 10px; }
.invited-name { font-size: 14px; color: #F5F5F7; line-height: 1.35; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.invited-id { margin-top: 2px; font-size: 11px; color: #7A7A85; }
.invited-time { margin-left: 8px; font-size: 11px; color: #7A7A85; flex-shrink: 0; }

.status-desc { padding: 14px; font-size: 12px; line-height: 1.6; color: #B8B8C0; }

.form-card { padding: 16px; scroll-margin-top: 8px; }
.form-title { font-size: 15px; font-weight: 700; color: #F5F5F7; }
.form-desc { margin-top: 3px; font-size: 11px; color: #7A7A85; line-height: 1.5; }
.form-label { display: block; margin-top: 14px; font-size: 12px; color: #B8B8C0; }
.form-input { width: 100%; margin-top: 7px; }
.form-textarea {
  width: 100%;
  height: 112px;
  margin-top: 7px;
  padding: 14px;
  box-sizing: border-box;
  resize: none;
  line-height: 1.5;
}
.apply-btn {
  width: 100%;
  height: 46px;
  margin-top: 16px;
  border: 0;
  border-radius: 23px;
  background: #FF6B8A;
  color: #FFFFFF;
  font-size: 15px;
  font-weight: 600;
  font-family: inherit;
  cursor: pointer;
}
.apply-btn:disabled { opacity: 0.6; }

.modal-mask {
  position: fixed;
  inset: 0;
  z-index: 2000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  box-sizing: border-box;
  background: rgba(0, 0, 0, 0.62);
}
.qr-dialog {
  width: min(80vw, 320px);
  padding: 20px;
  box-sizing: border-box;
  border: 1px solid rgba(255, 159, 181, 0.2);
  border-radius: 16px;
  background: #202530;
  display: flex;
  flex-direction: column;
  align-items: center;
}
.qr-head { width: 100%; display: flex; align-items: center; justify-content: center; position: relative; }
.qr-title { font-size: 16px; font-weight: 700; color: #F5F5F7; }
.qr-close {
  position: absolute;
  right: -6px;
  top: -8px;
  width: 30px;
  height: 30px;
  border: 0;
  background: transparent;
  color: #B8B8C0;
  font-size: 24px;
  line-height: 28px;
  cursor: pointer;
}
.qr-img { width: 220px; height: 220px; margin-top: 14px; border-radius: 8px; background: #FFFFFF; display: block; }
.qr-hint { margin-top: 10px; font-size: 11px; line-height: 1.5; color: #B8B8C0; text-align: center; }
.reset-desc { margin-top: 14px; font-size: 13px; line-height: 20px; color: #C9CBD3; text-align: center; }
.reset-actions { width: 100%; margin-top: 18px; display: flex; gap: 10px; }
.reset-btn { flex: 1; height: 40px; border: 0; border-radius: 20px; font-size: 14px; font-weight: 600; font-family: inherit; cursor: pointer; }
.reset-btn.ghost { background: #2A303D; color: #C9CBD3; }
.reset-btn.danger { background: #FF4D6A; color: #FFFFFF; }
.reset-btn:disabled { opacity: .6; }

.promo-toast {
  position: fixed;
  left: 50%;
  bottom: 80px;
  transform: translateX(-50%);
  z-index: 2100;
  max-width: 80%;
  padding: 9px 16px;
  border-radius: 20px;
  background: rgba(15, 17, 24, 0.94);
  color: #FFFFFF;
  font-size: 13px;
  line-height: 1.45;
  text-align: center;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.3);
}
</style>