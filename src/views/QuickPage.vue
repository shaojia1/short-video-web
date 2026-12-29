<template>
  <div class="quick-page" :class="`kind-${kind}`">
    <!-- ===================== 每日签到：activity_signin.xml ===================== -->
    <template v-if="kind === 'signin'">
      <div class="signin-hero">
        <div class="signin-topbar">
          <button class="hero-back" type="button" aria-label="返回" @click="goBack">
            <AppIcon name="ic_back_chevron" :size="18" color="#FFFFFF" />
          </button>
          <div class="hero-title">每日签到</div>
        </div>
        <div class="hero-row">
          <div class="hero-left">
            <div class="hero-label">连续签到</div>
            <div class="hero-streak"><span class="hero-num">{{ signed ? status.streak ?? 0 : status.streak ?? 0 }}</span><span class="hero-unit">天</span></div>
            <div class="hero-status">{{ signinDisabled ? '签到功能已关闭' : (signed ? '今日已签到' : '今日未签到') }}</div>
            <div class="hero-total">累计签到 {{ status.total_days ?? 0 }} 天</div>
          </div>
          <div class="hero-deco"><AppIcon name="ic_benefit_star" :size="54" color="rgba(255,255,255,0.3)" /></div>
        </div>
      </div>
      <div class="signin-content">
        <div v-if="signinLoading" class="signin-progress"><div class="two-dot"><i></i><i></i></div></div>
        <template v-else>
          <div v-if="signinError" class="settings-card signin-state-card">
            <div class="state-text">{{ signinError }}</div>
            <button class="state-link" type="button" @click="loadSignin">重新加载</button>
          </div>
          <div v-if="!signinError || signinHasData" class="settings-card reward-card">
            <div class="reward-head">
              <span class="reward-title">连续签到奖励</span>
              <span class="reward-next">{{ nextRewardText }}</span>
            </div>
            <div class="reward-sub">连续签到，奖励越丰厚</div>
            <div v-if="signinRules.length" class="reward-scroll">
              <div v-for="r in signinRules" :key="r.day" class="reward-tier" :class="{ active: isTodayTier(r.day) }">
                <div class="tier-day">第 {{ r.day }} 天</div>
                <div class="tier-reward">{{ rewardText(r) }}</div>
                <div class="tier-state">{{ tierStateText(r.day) }}</div>
              </div>
            </div>
            <div class="reward-tip">{{ signinTip }}</div>
            <button class="signin-btn" type="button" :disabled="signinDisabled || signed || busy" @click="doSignin">
              {{ signinDisabled ? '签到功能已关闭' : (signed ? '今日已签到' : (busy ? '签到中…' : '立即签到')) }}
            </button>
            <div v-if="todayRewardCode" class="today-code-card">
              <div class="today-code-main">
                <span>今日兑换码</span>
                <b>{{ todayRewardCode }}</b>
              </div>
              <button type="button" class="today-code-copy" @click="copyRedeemCode(todayRewardCode)">复制</button>
            </div>
          </div>
          <div v-if="signinDisabled && !signinError" class="settings-card signin-state-card">
            <div class="state-text">签到功能已关闭，敬请期待</div>
          </div>
        </template>
      </div>
    </template>

    <!-- ===================== 其余页共用顶栏 ===================== -->
    <template v-else>
      <SubHeader :title="title" :variant="kind === 'blacklist' ? 'settings' : 'plain'">
        <template v-if="kind === 'service'" #right>
          <button v-if="appState.kfOpen && csSessionId && !csClosed" class="header-action" type="button" @click="csCloseDialog = true">结束对话</button>
        </template>
        <template v-else-if="kind === 'blacklist' && !blLoading && !blError" #right>
          <span class="bl-count">共 {{ blTotal }} 人</span>
        </template>
      </SubHeader>

      <!-- 消息通知：activity_notice_list.xml + item_notice.xml -->
      <div v-if="kind === 'notices'" class="scroll notice-scroll">
        <div v-if="loading && !notices.length" class="page-state"><div class="two-dot"><i></i><i></i></div></div>
        <div v-else-if="error && !notices.length" class="page-state">
          <div class="state-text">{{ error }}</div>
          <button class="retry-btn" type="button" @click="loadNotices">重试</button>
        </div>
        <div v-else-if="!notices.length" class="page-state"><div class="state-text">暂无消息通知</div></div>
        <template v-else>
          <div v-for="n in notices" :key="n.id" class="notice-card" @click="toggleNotice(n)">
            <div class="notice-head">
              <span class="notice-title">{{ n.title }}</span>
              <span class="notice-arrow" :class="{ open: expandedNotice === n.id }" :style="{ visibility: n.content ? 'visible' : 'hidden' }">›</span>
            </div>
            <div v-if="noticeMeta(n)" class="notice-meta">{{ noticeMeta(n) }}</div>
            <div v-if="n.content && expandedNotice === n.id" class="notice-body">{{ n.content }}</div>
          </div>
        </template>
      </div>

      <!-- 官方社群：activity_official_group.xml + item_official_group.xml -->
      <div v-else-if="kind === 'groups'" class="scroll group-scroll">
        <div v-if="loading && !groups.length" class="page-state"><div class="two-dot"><i></i><i></i></div></div>
        <div v-else-if="error && !groups.length" class="page-state">
          <div class="state-text">{{ error }}</div>
          <button class="retry-btn" type="button" @click="loadGroups">重试</button>
        </div>
        <div v-else-if="!groups.length" class="page-state"><div class="state-text">敬请期待</div></div>
        <template v-else>
          <button v-for="(g, i) in groups" :key="g.id || i" class="group-card" type="button" @click="openGroup(g)">
            <span class="group-icon"><AppIcon name="ic_grid_group" :size="22" color="#F5F5F7" /></span>
            <span class="group-main">
              <span class="group-title">{{ g.title }}</span>
              <span v-if="g.desc" class="group-desc">{{ g.desc }}</span>
            </span>
            <span class="group-arrow">›</span>
          </button>
        </template>
      </div>

      <!-- 兑换卡密：2026-12-24 重设计（规则公告 + 骨架屏 + 美化） -->
      <div v-else-if="kind === 'redeem'" class="scroll redeem-scroll">
        <div class="rd-stage">
          <!-- 骨架屏：与真实布局同尺寸，盖在内容上方，扫光结束后与内容交叉淡入 -->
          <Transition name="sv-fade">
            <div v-if="redeemRuleLoading" class="rd-skeleton sv-sk-panel" aria-hidden="true">
              <div class="rd-sk-inner">
                <div class="rd-sk-hero">
                  <span class="sv-sk-box rd-sk-icon"></span>
                  <span class="sv-sk-box rd-sk-title"></span>
                  <span class="sv-sk-box rd-sk-desc"></span>
                </div>
                <div class="rd-sk-card">
                  <span class="sv-sk-box rd-sk-input"></span>
                  <span class="sv-sk-box rd-sk-btn"></span>
                </div>
                <div class="rd-sk-card sk-soft">
                  <span class="sv-sk-box rd-sk-line w80"></span>
                  <span class="sv-sk-box rd-sk-line w70"></span>
                  <span class="sv-sk-box rd-sk-line w50"></span>
                </div>
              </div>
            </div>
          </Transition>

          <div class="rd-content" :class="{ 'rd-content--show': !redeemRuleLoading }">
            <div class="redeem-hero">
              <div class="redeem-hero-glow" aria-hidden="true"></div>
              <div class="redeem-hero-icon">🎁</div>
              <div class="redeem-hero-title">领取兑换</div>
              <div class="redeem-hero-desc">输入兑换码，金币 / 会员立即到账</div>
            </div>

            <div class="redeem-card">
              <div class="redeem-input-wrap">
                <span class="redeem-input-icon" aria-hidden="true">🎟️</span>
                <input
                  v-model="code"
                  class="redeem-input"
                  type="text"
                  maxlength="64"
                  placeholder="请输入兑换码"
                  autocomplete="off"
                  autocapitalize="characters"
                  spellcheck="false"
                  @keyup.enter="doRedeem"
                />
                <button v-if="code" class="redeem-clear" type="button" aria-label="清空兑换码" @click="code = ''">×</button>
              </div>
              <div class="redeem-hint">每个兑换码仅可使用一次，请勿重复提交</div>
              <button class="redeem-btn confirm full" type="button" :disabled="busy" @click="doRedeem">
                {{ busy ? '兑换中…' : '立即兑换' }}
              </button>
            </div>

            <div v-if="ruleLines.length" class="redeem-rule">
              <div class="redeem-rule-title">兑换说明</div>
              <p v-for="(line, i) in ruleLines" :key="i" class="redeem-rule-item">{{ line }}</p>
            </div>
          </div>
        </div>
      </div>

      <!-- 我的二维码：activity_my_qr.xml -->
      <div v-else-if="kind === 'qr'" class="scroll qr-scroll">
        <div class="qr-avatar-ring">
          <div class="qr-avatar">
            <img v-if="avatar" :src="avatar" alt="" />
            <span v-else>{{ initial }}</span>
          </div>
        </div>
        <div class="qr-name">{{ user.nickname || '用户' }}</div>
        <div class="qr-white-card">
          <img v-if="qrDataUrl" :src="qrDataUrl" alt="我的二维码" class="qr-img" />
          <div v-else class="qr-fallback">{{ qrFailed ? '二维码生成失败' : '二维码生成中…' }}</div>
        </div>
        <div class="qr-tip">扫一扫上面的二维码，看我的主页</div>
      </div>

      <!-- 黑名单：activity_blacklist.xml + item_blacklist_user.xml -->
      <div v-else-if="kind === 'blacklist'" class="scroll bl-scroll">
        <div v-if="blLoading && !blList.length" class="page-state"><div class="two-dot"><i></i><i></i></div></div>
        <div v-else-if="blError && !blList.length" class="page-state">
          <div class="state-text">{{ blError }}</div>
          <div class="state-hint">请稍后重试</div>
          <button class="bl-retry" type="button" @click="loadBlacklist">重新加载</button>
        </div>
        <div v-else-if="!blList.length" class="page-state">
          <div class="state-text">黑名单还是空的</div>
          <div class="state-hint">在对方主页右上角「更多」里可以加入黑名单</div>
        </div>
        <template v-else>
          <div v-for="u in blList" :key="u.user_id" class="bl-card">
            <div class="bl-avatar">
              <img v-if="u.avatar" :src="u.avatar" alt="" />
              <span v-else>{{ (u.nickname || '用').slice(0, 1) }}</span>
            </div>
            <div class="bl-main">
              <div class="bl-name">{{ u.nickname || '未知用户' }}</div>
              <div class="bl-id">ID {{ u.user_id }}</div>
              <div v-if="u.create_time" class="bl-time">{{ u.create_time }}</div>
            </div>
            <button class="bl-remove" type="button" @click="removeTarget = u">移除</button>
          </div>
        </template>
      </div>

      <!-- 在线客服关闭：展示客服说明与联系方式 -->
      <div v-else-if="kind === 'service' && !appState.kfOpen" class="cs-wrap">
        <div class="cs-offline-card">
          <div class="cs-offline-icon" aria-hidden="true">
            <AppIcon name="ic_menu_service" :size="26" color="#FF4D6D" />
          </div>
          <div class="cs-offline-title">在线客服暂未开放</div>
          <div class="cs-offline-desc">{{ offlineDesc }}</div>
          <div v-if="serviceContacts.length" class="cs-offline-list">
            <div v-for="c in serviceContacts" :key="c.label" class="cs-offline-row">
              <span class="cs-offline-label">{{ c.label }}</span>
              <span class="cs-offline-value">{{ c.value }}</span>
            </div>
          </div>
        </div>
      </div>

      <!-- 在线客服：activity_cs_customer_service.xml -->
      <div v-else-if="kind === 'service'" class="cs-wrap">
        <div v-if="csConnText && !csClosed" class="cs-conn-bar">{{ csConnText }}</div>

        <div ref="csListEl" class="cs-messages">
          <div v-if="csLoading && !csMessages.length" class="page-state"><div class="two-dot"><i></i><i></i></div></div>
          <div v-else-if="csError && !csMessages.length" class="page-state">
            <div class="state-text">{{ csError }}</div>
            <button class="retry-btn" type="button" @click="loadService(true)">重试</button>
          </div>
          <template v-else>
            <div v-if="csFaq.length && !csClosed" class="cs-agent-row">
              <div class="cs-avatar"><AppIcon name="ic_menu_service" :size="17" color="#F5F5F7" /></div>
              <div class="cs-agent-body">
                <div class="cs-agent-name">智能客服</div>
                <div class="cs-faq-box">
                  <div class="cs-faq-title">常见问题（点击自动回复）</div>
                  <button v-for="f in csFaq" :key="f.id" class="cs-faq-item" type="button" @click="askFaq(f)">{{ f.title }}</button>
                </div>
              </div>
            </div>
            <div v-for="m in visibleMessages" :key="m.id || m._uid" class="cs-msg-row" :class="{ mine: m.sender === 1, system: m.sender === 3 }">
              <template v-if="m.sender === 3">
                <div class="cs-system">{{ m.content }}</div>
              </template>
              <template v-else-if="m.sender === 1">
                <div class="cs-user-body">
                  <div class="cs-user-bubble">{{ m.content }}</div>
                  <div v-if="m.created_at" class="cs-time">{{ shortTime(m.created_at) }}</div>
                </div>
                <div class="cs-avatar"><img v-if="avatar" :src="avatar" alt="" /><span v-else>{{ initial }}</span></div>
              </template>
              <template v-else>
                <div class="cs-avatar"><AppIcon name="ic_menu_service" :size="17" color="#F5F5F7" /></div>
                <div class="cs-agent-body">
                  <div class="cs-agent-name">{{ m.agent?.nickname || '客服' }}</div>
                  <div class="cs-agent-bubble">{{ m.content }}</div>
                </div>
              </template>
            </div>
            <div v-if="!csMessages.length && !csFaq.length && !csLoading && !csError" class="cs-empty">还没有消息，发一条试试</div>
          </template>
        </div>

        <div v-if="csClosed" class="cs-closed-bar">
          <span class="cs-closed-hint">本次对话已结束，如需继续请点「开始新对话」</span>
          <button class="cs-new-btn" type="button" @click="newSession">开始新对话</button>
        </div>
        <div v-else class="cs-input-bar">
          <input v-model="csInput" class="cs-input" type="text" maxlength="500" placeholder="请描述你的问题…" @keyup.enter="sendCs" />
          <button class="cs-send" type="button" :disabled="csSending || !csInput.trim()" @click="sendCs">{{ csSending ? '发送中…' : '发送' }}</button>
        </div>
      </div>
    </template>

    <!-- 签到成功弹窗 -->
    <div v-if="signSuccess" class="dialog-mask" @click.self="signSuccess = null">
      <div class="app-dialog signin-dialog">
        <div class="signin-dialog-icon"><AppIcon name="ic_benefit_star" :size="30" color="#FF6B8A" /></div>
        <div class="signin-dialog-title">签到成功</div>
        <div class="signin-dialog-streak">已连续签到 {{ signSuccess.streak ?? 0 }} 天</div>
        <div class="signin-dialog-reward"><span>本次奖励</span><b>{{ signSuccess.rewardText }}</b></div>
        <div v-if="signSuccess.rewardCode" class="signin-code-box">
          <div class="signin-code-value">{{ signSuccess.rewardCode }}</div>
          <button type="button" class="signin-code-copy" @click="copyRedeemCode(signSuccess.rewardCode)">复制兑换码</button>
          <div class="signin-code-tip">到「我的 → 领取兑换」使用，每个兑换码仅可使用一次</div>
        </div>
        <div v-else class="signin-dialog-tip">坚持签到，奖励会更丰厚</div>
        <button class="dialog-btn primary full" type="button" @click="signSuccess = null">开心收下</button>
      </div>
    </div>

    <!-- 移出黑名单确认 -->
    <div v-if="removeTarget" class="dialog-mask" @click.self="removeTarget = null">
      <div class="app-dialog">
        <div class="dialog-title">移出黑名单</div>
        <div class="dialog-sub">确定把「{{ removeTarget.nickname || '未知用户' }}」移出黑名单吗？</div>
        <div class="dialog-actions">
          <button class="dialog-btn ghost" type="button" @click="removeTarget = null">取消</button>
          <button class="dialog-btn primary" type="button" :disabled="removeBusy" @click="confirmRemove">确定</button>
        </div>
      </div>
    </div>

    <!-- 结束客服会话确认 -->
    <div v-if="csCloseDialog" class="dialog-mask" @click.self="csCloseDialog = false">
      <div class="app-dialog">
        <div class="dialog-title">结束对话</div>
        <div class="dialog-sub">确定结束本次对话吗？结束后仍可查看历史，再次进入会开启新对话。</div>
        <div class="dialog-actions">
          <button class="dialog-btn ghost" type="button" @click="csCloseDialog = false">取消</button>
          <button class="dialog-btn primary" type="button" :disabled="csClosing" @click="confirmCloseCs">确定</button>
        </div>
      </div>
    </div>

    <div v-if="toastMsg" class="toast">{{ toastMsg }}</div>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import QRCode from 'qrcode'
import SubHeader from '@/components/SubHeader.vue'
import AppIcon from '@/components/AppIcon.vue'
import { useAuthStore } from '@/stores/auth'
import { useAppStateStore } from '@/stores/appState'
import { useUserCacheStore } from '@/stores/userCache'
import { noticeApi, serviceApi, signinApi, userApi } from '@/api'
import { assetUrl } from '@/utils/request'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const appState = useAppStateStore()
const cache = useUserCacheStore()

const serviceContacts = computed(() => {
  const site = auth.site || {}
  const list = []
  const wx = appState.kfWx || String(site.site_contact_wx || '').trim()
  const qq = appState.kfQq || String(site.site_contact_qq || '').trim()
  const phone = String(site.site_contact_phone || '').trim()
  const email = String(site.site_contact_email || '').trim()
  if (wx) list.push({ label: '微信', value: wx })
  if (qq) list.push({ label: 'QQ', value: qq })
  if (phone) list.push({ label: '电话', value: phone })
  if (email) list.push({ label: '邮箱', value: email })
  return list
})

const offlineDesc = computed(() => {
  const custom = appState.customerServiceText
  if (custom) return custom
  return serviceContacts.value.length
    ? '客服入口暂时关闭，如有问题请稍后再试或通过以下方式联系我们'
    : '客服入口暂时关闭，如有问题请稍后再试'
})

const kind = computed(() => String(route.meta.kind || 'blacklist'))
const titles = { notices: '消息通知', signin: '每日签到', service: '在线客服', groups: '官方社群', redeem: '领取兑换', qr: '我的二维码', blacklist: '黑名单' }
const title = computed(() => titles[kind.value] || '黑名单')

const loading = ref(false)
const error = ref('')
const busy = ref(false)
const toastMsg = ref('')
let toastTimer = null

const user = computed(() => auth.user || {})
const avatar = computed(() => (user.value.avatar ? assetUrl(user.value.avatar) : ''))
const initial = computed(() => Array.from(String(user.value.nickname || '我'))[0] || '我')

function toast(msg) {
  toastMsg.value = msg
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toastMsg.value = '' }, 1800)
}
function goBack() {
  if (window.history.length > 1) router.back()
  else router.replace('/profile')
}
function uuid() {
  try { if (window.crypto?.randomUUID) return window.crypto.randomUUID() } catch (_) {}
  return 'web-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10)
}

/* ===================== 消息通知 ===================== */
const notices = ref([])
const expandedNotice = ref(null)
function noticeMeta(n) {
  return [n.type_text || '', n.update_time || n.create_time || ''].filter(Boolean).join(' · ')
}
function toggleNotice(n) {
  if (!n.content) return
  expandedNotice.value = expandedNotice.value === n.id ? null : n.id
}
async function loadNotices() {
  loading.value = true
  error.value = ''
  try {
    const data = await noticeApi.list({ platform: 'web' })
    const raw = Array.isArray(data) ? data : (data?.notice || data?.list || data?.items || [])
    notices.value = raw.filter((n) => n && n.title).map((n) => ({ ...n, content: String(n.content || '') }))
    const unread = Number(data?.unread || 0)
    if (unread > 0) {
      noticeApi.read({ all: 1 }).then(() => {
        cache.noticeUnread = 0
        cache.unreadLoaded = true
      }).catch(() => {})
    }
  } catch (e) {
    error.value = e?.message || '加载失败，请重试'
  } finally {
    loading.value = false
  }
}

/* ===================== 每日签到 ===================== */
const status = ref({})
const signinLoading = ref(true)
const signinError = ref('')
const signinHasData = ref(false)
const signSuccess = ref(null)

const signinDisabled = computed(() => status.value.enabled != null && Number(status.value.enabled) === 0)
const signed = computed(() => Number(status.value.signed_today ?? status.value.signed ?? 0) === 1)
const signinRules = computed(() => {
  const arr = Array.isArray(status.value.rules) ? status.value.rules : []
  return arr.filter((r) => r && Number(r.day) > 0).slice().sort((a, b) => Number(a.day) - Number(b.day))
})
const nextDay = computed(() => {
  const n = Number(status.value.next_day || 0)
  if (n > 0) return n
  const cycle = Number(status.value.cycle_days || 0)
  if (cycle <= 0) return 0
  const streak = Number(status.value.streak || 0)
  return streak >= cycle ? 1 : streak + 1
})
const todayDay = computed(() => (signed.value ? Number(status.value.streak || 0) : nextDay.value))
const todayRewardCode = computed(() => (signed.value ? String(status.value.today_reward_code || '') : ''))
function copyRedeemCode(text) {
  const val = String(text || '').trim()
  if (!val) return
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(val).then(() => toast('已复制兑换码')).catch(() => fallbackCopy(val))
    return
  }
  fallbackCopy(val)
}
function fallbackCopy(text) {
  try {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.setAttribute('readonly', '')
    ta.style.position = 'fixed'
    ta.style.left = '-9999px'
    document.body.appendChild(ta)
    ta.select()
    document.execCommand('copy')
    document.body.removeChild(ta)
    toast('已复制兑换码')
  } catch (_) {
    toast('复制失败，请长按兑换码手动复制')
  }
}
const nextRewardText = computed(() => {
  if (!signinRules.value.length) return '暂无待领取的奖励档位'
  const rule = signinRules.value.find((r) => Number(r.day) === nextDay.value)
  if (!rule) return ''
  return `再签到 ${nextDay.value} 天可得${rewardText(rule)}`
})
const signinTip = computed(() => {
  if (signinDisabled.value) return '签到功能已关闭，敬请期待'
  return signinRules.value.length ? '每日可签到一次，连续签到中断后从第 1 天重新计算。' : '暂无签到奖励配置，签到仍可累计签到天数。'
})
function rewardText(r) {
  const type = String(r.reward_type || '').toLowerCase()
  const val = Number(r.reward_value || 0)
  if (type === 'coin') return `${val} 金币`
  if (type === 'vip') return `${val} 天会员`
  if (type === 'redeem') {
    const lv = Number(r.vip_level || 0)
    return lv > 0 ? `${val} 天 VIP${lv} 兑换码` : `${val} 金币兑换码`
  }
  return '无奖励'
}
function isTodayTier(day) {
  return todayDay.value > 0 && Number(day) === todayDay.value
}
function tierStateText(day) {
  const d = Number(day)
  const claimed = d >= 1 && d < todayDay.value
  if (claimed) return '已领取'
  if (isTodayTier(d)) return signed.value ? '已领取' : '待领取'
  return ''
}
async function loadSignin() {
  signinLoading.value = true
  signinError.value = ''
  try {
    status.value = (await signinApi.status()) || {}
    signinHasData.value = true
    auth.fetchProfile().catch(() => {})
  } catch (e) {
    signinError.value = e?.message || '签到状态加载失败，请重试'
  } finally {
    signinLoading.value = false
  }
}
async function doSignin() {
  if (busy.value) return
  if (signinDisabled.value) { toast('签到功能已关闭，敬请期待'); return }
  if (signed.value) { toast('今日已签到'); return }
  busy.value = true
  try {
    const res = (await signinApi.sign()) || {}
    const rType = String(res.reward_type || '').toLowerCase()
    const rVal = Number(res.reward_value || 0)
    const rVipLv = Number(res.vip_level || 0)
    const rCode = String(res.reward_code || '')
    let rReward = '本次无额外奖励，明天再来'
    if (rType === 'coin') rReward = `${rVal} 金币`
    else if (rType === 'vip') rReward = `${rVal} 天会员`
    else if (rType === 'redeem') rReward = rVipLv > 0 ? `${rVal} 天 VIP${rVipLv} 兑换码` : `${rVal} 金币兑换码`
    const rText = rType === 'redeem'
      ? '签到成功，获得一张兑换码'
      : (rType === 'coin' ? `签到成功，获得 ${rVal} 金币` : (rType === 'vip' ? `签到成功，获得 ${rVal} 天会员` : '签到成功'))
    signSuccess.value = {
      streak: Number(res.streak ?? ((status.value.streak || 0) + 1)),
      rewardText: rReward,
      rewardCode: rCode
    }
    status.value = {
      ...status.value,
      signed_today: 1,
      streak: Number(res.streak ?? ((status.value.streak || 0) + 1)),
      cycle_days: Number(res.cycle_days ?? status.value.cycle_days ?? 0),
      total_days: Number(res.total_days ?? ((status.value.total_days || 0) + 1)),
      rules: Array.isArray(res.rules) ? res.rules : status.value.rules,
      today_reward_type: rType,
      today_reward_value: rVal,
      today_reward_code: rCode,
      today_vip_level: rVipLv
    }
    toast(rText)
    auth.fetchProfile().catch(() => {})
  } catch (e) {
    toast(e?.message || '签到失败，请稍后重试')
    loadSignin()
  } finally {
    busy.value = false
  }
}

/* ===================== 官方社群 ===================== */
const groups = ref([])
async function loadGroups() {
  loading.value = true
  error.value = ''
  try {
    const data = await serviceApi.officialGroup()
    const raw = Array.isArray(data) ? data : (data?.list || [])
    groups.value = raw.map((g) => ({
      id: g.id,
      title: g.title || g.name || '官方社群',
      desc: g.description || g.desc || '',
      url: g.url || g.link || ''
    }))
  } catch (e) {
    error.value = e?.message || '加载失败，请稍后重试'
  } finally {
    loading.value = false
  }
}
function openGroup(g) {
  if (!g.url) { toast('链接无效，请稍后重试'); return }
  try { window.open(g.url, '_blank', 'noopener') } catch (_) { toast('链接无效，请稍后重试') }
}

/* ===================== 兑换卡密 ===================== */
const code = ref('')
const redeemRule = ref('')
const redeemRuleLoading = ref(true)
const ruleLines = computed(() => redeemRule.value.split(/\n+/).map((s) => s.trim()).filter(Boolean))

/* 规则公告：进入兑换页拉一次（失败静默 = 不显示公告区，不影响主功能） */
async function loadRedeemRule() {
  redeemRuleLoading.value = true
  try {
    const data = await serviceApi.redeemRule()
    redeemRule.value = String(data?.rule || '')
  } catch (_) {
    redeemRule.value = ''
  } finally {
    redeemRuleLoading.value = false
  }
}

async function doRedeem() {
  const val = code.value.trim()
  if (!val) { toast('请输入兑换码'); return }
  if (busy.value) return
  busy.value = true
  try {
    const data = await serviceApi.redeem({ code: val })
    toast(data?.msg || '兑换成功，奖励已到账')
    code.value = ''
  } catch (e) {
    toast(e?.message || '兑换失败，请检查兑换码')
  } finally {
    busy.value = false
  }
}

/* ===================== 我的二维码 ===================== */
const qrDataUrl = ref('')
const qrFailed = ref(false)
async function makeQr() {
  qrFailed.value = false
  qrDataUrl.value = ''
  const uid = Number(user.value.id || 0)
  if (!uid) { qrFailed.value = true; return }
  // 二维码必须指向网页端自己的 /user/:id 路由，不能拼到 API 域名或旧 /u/ 路径
  const content = `${window.location.origin}/user/${uid}`
  try {
    qrDataUrl.value = await QRCode.toDataURL(content, { width: 600, margin: 1, color: { dark: '#000000', light: '#FFFFFF' } })
  } catch (_) {
    qrFailed.value = true
  }
}
async function loadQr() {
  if (!user.value.id) {
    try { await auth.fetchProfile() } catch (_) {}
  }
  await makeQr()
}

/* ===================== 黑名单 ===================== */
const blList = ref([])
const blLoading = ref(true)
const blError = ref('')
const blTotal = ref(0)
const removeTarget = ref(null)
const removeBusy = ref(false)
async function loadBlacklist() {
  blLoading.value = true
  blError.value = ''
  try {
    const data = await userApi.blacklist({ page: 1, limit: 50 })
    const raw = Array.isArray(data) ? data : (data?.list || [])
    blList.value = raw.map((u) => ({
      user_id: Number(u.user_id || u.id || 0),
      nickname: u.nickname || '',
      avatar: u.avatar ? assetUrl(u.avatar) : '',
      create_time: u.create_time || ''
    })).filter((u) => u.user_id > 0)
    blTotal.value = data?.total != null ? Number(data.total) : blList.value.length
  } catch (e) {
    blError.value = e?.message || '黑名单加载失败，请重试'
  } finally {
    blLoading.value = false
  }
}
async function confirmRemove() {
  if (!removeTarget.value || removeBusy.value) return
  removeBusy.value = true
  const target = removeTarget.value
  try {
    await userApi.blacklistRemove(target.user_id)
    blList.value = blList.value.filter((u) => u.user_id !== target.user_id)
    blTotal.value = Math.max(0, blTotal.value - 1)
    removeTarget.value = null
    toast('已移出黑名单')
  } catch (e) {
    toast(e?.message || '操作失败，请稍后重试')
  } finally {
    removeBusy.value = false
  }
}

/* ===================== 在线客服 ===================== */
const csLoading = ref(true)
const csError = ref('')
const csSession = ref({})
const csSessionId = computed(() => Number(csSession.value.id || csSession.value.session_id || 0))
const csStatus = computed(() => Number(csSession.value.status ?? -1))
const csClosed = computed(() => csSessionId.value > 0 && [2, 3, 4].includes(csStatus.value) && csMessages.value.length > 0)
const csMessages = ref([])
const csFaq = ref([])
const csInput = ref('')
const csSending = ref(false)
const csClosing = ref(false)
const csCloseDialog = ref(false)
const csListEl = ref(null)
let csPollTimer = null
let syncTimer = null
let lastMsgId = 0

const visibleMessages = computed(() => csMessages.value.filter((m) => m && m.content && m.type !== 99))
const csConnText = computed(() => {
  if (csError.value && !csSessionId.value) return '连接已断开，点击重连'
  if (!csSessionId.value) return '正在连接客服…'
  if (csStatus.value === 0) {
    const pos = Number(csSession.value.queue_pos || 0)
    return pos > 0 ? `排队中 · 第 ${pos} 位` : '排队中'
  }
  if (csStatus.value === 1) {
    const name = csSession.value.agent?.nickname || ''
    return name ? `${name} 为您服务` : '已连接'
  }
  if ([2, 3, 4].includes(csStatus.value)) {
    return csStatus.value === 3 ? '客服已结束本次对话' : (csStatus.value === 4 ? '会话已超时结束' : '对话已结束')
  }
  return '正在连接客服…'
})
function shortTime(s) {
  const t = String(s || '')
  return t.length >= 16 ? t.slice(11, 16) : t
}
function scrollCsToBottom() {
  nextTick(() => {
    if (csListEl.value) csListEl.value.scrollTop = csListEl.value.scrollHeight
  })
}
function mergeMessages(list) {
  if (!Array.isArray(list) || !list.length) return false
  const seen = new Set(csMessages.value.map((m) => m.id).filter((x) => x != null))
  let added = false
  list.forEach((m) => {
    const id = Number(m.id || 0)
    if (id > 0 && seen.has(id)) return
    const norm = {
      ...m,
      id,
      sender: Number(m.sender ?? 3),
      type: Number(m.type ?? 0),
      content: typeof m.content === 'string' ? m.content : String(m.content ?? ''),
      agent: m.agent && typeof m.agent === 'object' ? m.agent : null
    }
    csMessages.value.push(norm)
    if (id > lastMsgId) lastMsgId = id
    added = true
  })
  if (added) scrollCsToBottom()
  return added
}
function applySession(s) {
  if (!s || typeof s !== 'object') return
  const next = s.session && typeof s.session === 'object' ? { ...s, ...s.session } : s
  if (next.session_id != null && next.id == null) next.id = next.session_id
  csSession.value = { ...csSession.value, ...next }
}
async function pollMessages() {
  if (!csSessionId.value) return
  try {
    const data = await serviceApi.csMessages({ session_id: csSessionId.value, after_id: lastMsgId || undefined, limit: 50 })
    if (data?.session) applySession(data.session)
    mergeMessages(data?.list || [])
  } catch (_) {}
}
async function refreshSession(initial = false) {
  try {
    const data = await serviceApi.csSession()
    applySession(data || {})
    const faq = data?.faq_menu?.items
    csFaq.value = Array.isArray(faq) ? faq : []
    if (initial || !csMessages.value.length) {
      const list = await serviceApi.csMessages({ session_id: csSessionId.value || undefined, limit: 50 })
      if (list?.session) applySession(list.session)
      csMessages.value = []
      lastMsgId = 0
      mergeMessages(list?.list || [])
    }
    csError.value = ''
    if (![2, 3, 4].includes(csStatus.value)) startPolling()
    else stopPolling()
  } catch (e) {
    if (initial || !csMessages.value.length) csError.value = e?.message || '加载失败，请稍后重试'
  }
}
let csPollBusy = false
function startPolling() {
  stopPolling()
  csPollTimer = setInterval(async () => {
    // 页面隐藏时不轮询；上一轮请求未回也不叠加，避免切后台回来请求堆积
    if (csPollBusy || document.hidden) return
    csPollBusy = true
    try {
      await pollMessages()
      if (![2, 3, 4].includes(csStatus.value) && csSessionId.value) {
        const d = await serviceApi.csSession()
        const prevStatus = csStatus.value
        applySession(d || {})
        if ([2, 3, 4].includes(csStatus.value) || csStatus.value !== prevStatus) stopPolling()
        if ([2, 3, 4].includes(csStatus.value)) pollMessages()
      }
    } catch (_) {} finally {
      csPollBusy = false
    }
  }, 2500)
}
function stopPolling() {
  if (csPollTimer) { clearInterval(csPollTimer); csPollTimer = null }
}
async function loadService(initial = true) {
  if (initial) {
    csLoading.value = true
    csError.value = ''
    csMessages.value = []
    lastMsgId = 0
    csSession.value = {}
  }
  try {
    await refreshSession(true)
  } finally {
    csLoading.value = false
  }
}
async function sendCs() {
  const text = csInput.value.trim()
  if (!text || csSending.value) return
  if (csClosed.value) { toast('本次对话已结束，请点击开始新对话'); return }
  csSending.value = true
  const msgId = uuid()
  try {
    const res = await serviceApi.csSend({ msg_id: msgId, content: text, type: 0, session_id: csSessionId.value || undefined })
    csInput.value = ''
    if (res?.session_id && !csSessionId.value) csSession.value = { ...csSession.value, id: Number(res.session_id), session_id: Number(res.session_id) }
    if (res?.message) mergeMessages([res.message])
    else {
      mergeMessages([{ id: Date.now(), sender: 1, type: 0, content: text, created_at: '' }])
    }
    await pollMessages()
    if (!csPollTimer) startPolling()
  } catch (e) {
    toast(e?.message || '发送失败，请稍后重试')
  } finally {
    csSending.value = false
  }
}
async function askFaq(f) {
  if (!f || csSending.value) return
  try {
    const res = await serviceApi.csFaqAsk({ faq_id: f.id, session_id: csSessionId.value || undefined, msg_id: uuid() })
    if (res?.message) mergeMessages([res.message])
    await pollMessages()
    scrollCsToBottom()
  } catch (e) {
    toast(e?.message || '发送失败，请稍后重试')
  }
}
async function confirmCloseCs() {
  if (csClosing.value) return
  csClosing.value = true
  try {
    await serviceApi.csClose({ session_id: csSessionId.value })
    csSession.value = { ...csSession.value, status: 2, status_text: '已结束' }
    csCloseDialog.value = false
    stopPolling()
    toast('对话已结束')
  } catch (e) {
    toast(e?.message || '操作失败，请稍后重试')
  } finally {
    csClosing.value = false
  }
}
async function newSession() {
  csMessages.value = []
  lastMsgId = 0
  csSession.value = {}
  csError.value = ''
  await loadService(true)
  if (!csClosed.value) toast('已开始新对话')
}

/* ===================== 生命周期 ===================== */
let csAutoLoaded = false
function loadByKind() {
  if (kind.value === 'notices') loadNotices()
  else if (kind.value === 'signin') loadSignin()
  else if (kind.value === 'groups') loadGroups()
  else if (kind.value === 'qr') loadQr()
  else if (kind.value === 'blacklist') loadBlacklist()
  else if (kind.value === 'redeem') { code.value = ''; loadRedeemRule() }
  else if (kind.value === 'service') {
    if (appState.configLoaded && appState.kfOpen) {
      csAutoLoaded = true
      loadService(true)
    } else if (!appState.kfOpen) {
      csLoading.value = false
    }
  }
}
function cleanup() {
  stopPolling()
  document.removeEventListener('visibilitychange', onCsVisibility)
  clearTimeout(toastTimer)
}
function onCsVisibility() {
  if (document.hidden) return
  if (kind.value === 'service' && csSessionId.value && ![2, 3, 4].includes(csStatus.value) && !csPollTimer) {
    startPolling()
  }
}
onMounted(async () => {
  if (!auth.user) auth.fetchProfile().catch(() => {})
  document.addEventListener('visibilitychange', onCsVisibility)
  loadByKind()
})
onBeforeUnmount(cleanup)
watch([() => appState.configLoaded, () => appState.kfOpen], ([loaded, open]) => {
  if (kind.value !== 'service') return
  if (!open) {
    stopPolling()
    csSession.value = {}
    csMessages.value = []
    lastMsgId = 0
    csCloseDialog.value = false
    csLoading.value = false
    csError.value = ''
    csAutoLoaded = false
    return
  }
  if (loaded && open && !csAutoLoaded) {
    csAutoLoaded = true
    loadService(true)
  }
})
watch(kind, () => {
  stopPolling()
  csAutoLoaded = false
  expandedNotice.value = null
  signSuccess.value = null
  removeTarget.value = null
  csCloseDialog.value = false
  csMessages.value = []
  lastMsgId = 0
  csSession.value = {}
  loadByKind()
})
</script>

<style scoped>
.quick-page { position: relative; flex: 1; min-height: 0; display: flex; flex-direction: column; overflow: hidden; color: #F5F5F7; }
.quick-page.kind-notices, .quick-page.kind-groups, .quick-page.kind-service, .quick-page.kind-qr { background: #171B24; }
.quick-page.kind-redeem { background: #101319; }
.quick-page.kind-signin, .quick-page.kind-blacklist { background: linear-gradient(180deg, #141821 0%, #191E28 100%); }
.scroll { flex: 1; min-height: 0; overflow-y: auto; -webkit-overflow-scrolling: touch; scrollbar-width: none; }
.scroll::-webkit-scrollbar { display: none; }
.page-state { min-height: 100%; box-sizing: border-box; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 32px; }
.state-text { font-size: 14px; color: #B8B8C0; text-align: center; line-height: 20px; }
.state-hint { margin-top: 6px; font-size: 12px; color: #7A7A85; text-align: center; line-height: 18px; }
.two-dot { display: flex; gap: 8px; align-items: center; height: 20px; }
.two-dot i { width: 8px; height: 8px; border-radius: 50%; background: #FF6B8A; animation: qpBounce 1s infinite ease-in-out; }
.two-dot i:last-child { animation-delay: .15s; background: #F5F5F7; }
@keyframes qpBounce { 0%, 80%, 100% { transform: translateY(0); opacity: .45; } 40% { transform: translateY(-7px); opacity: 1; } }
.retry-btn { height: 44px; margin-top: 16px; padding: 0 28px; border: 0; border-radius: 4px; background: #FF2C55; color: #ffffff; font-size: 14px; font-weight: 600; font-family: inherit; cursor: pointer; }
.header-action { padding: 8px 4px 8px 10px; border: 0; background: transparent; color: #FF2C55; font-size: 14px; font-family: inherit; cursor: pointer; white-space: nowrap; }

/* ---------- 通知 ---------- */
.notice-scroll { padding: 0 16px 16px; box-sizing: border-box; }
.notice-card { margin-top: 10px; padding: 12px 14px; border-radius: 12px; background: #202530; border: 1px solid #2C3444; box-sizing: border-box; cursor: pointer; }
.notice-head { display: flex; align-items: flex-start; }
.notice-title { flex: 1; min-width: 0; font-size: 14px; color: #F5F5F7; line-height: 20px; word-break: break-word; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.notice-arrow { flex: none; margin-left: 8px; font-size: 16px; color: #7A7A85; line-height: 20px; transition: transform .18s ease; }
.notice-arrow.open { transform: rotate(90deg); }
.notice-meta { margin-top: 4px; font-size: 11px; color: #7A7A85; line-height: 15px; }
.notice-body { margin-top: 8px; font-size: 13px; color: #B8B8C0; line-height: 20px; white-space: pre-wrap; word-break: break-word; }

/* ---------- 官方社群 ---------- */
.group-scroll { padding: 4px 10px 16px; box-sizing: border-box; }
.group-card { width: 100%; margin-top: 10px; padding: 12px 14px; border-radius: 12px; background: #202530; border: 1px solid #2C3444; display: flex; align-items: center; text-align: left; font-family: inherit; cursor: pointer; box-sizing: border-box; }
.group-icon { flex: none; width: 44px; height: 44px; border-radius: 50%; background: rgba(255, 255, 255, 0.08); display: flex; align-items: center; justify-content: center; }
.group-main { flex: 1; min-width: 0; margin-left: 12px; display: flex; flex-direction: column; }
.group-title { font-size: 15px; font-weight: 700; color: #F5F5F7; line-height: 20px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.group-desc { margin-top: 3px; font-size: 12px; color: #B8B8C0; line-height: 17px; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.group-arrow { flex: none; margin-left: 8px; font-size: 18px; color: #7A7A85; }

/* ---------- 兑换卡密（2026-12-24 重设计） ---------- */
.redeem-scroll { display: flex; flex-direction: column; align-items: center; padding: 40px 20px 32px; box-sizing: border-box; }

/* 骨架屏：盖在内容上层，扫光结束与内容交叉淡入；尺寸对齐真实布局 */
.rd-stage { position: relative; width: 100%; display: flex; flex-direction: column; align-items: center; }
.rd-skeleton { position: absolute; inset: 0; z-index: 2; width: 100%; background: #101319; overflow: hidden; display: flex; justify-content: center; padding-top: 18px; box-sizing: border-box; }
.rd-sk-inner { width: 100%; max-width: 360px; display: flex; flex-direction: column; gap: 16px; }
.rd-sk-hero { display: flex; flex-direction: column; align-items: center; gap: 12px; padding: 0 0 8px; }
.rd-sk-icon { width: 52px; height: 52px; border-radius: 14px; }
.rd-sk-title { width: 112px; height: 22px; border-radius: 7px; }
.rd-sk-desc { width: 190px; height: 13px; border-radius: 6px; }
.rd-sk-card { display: flex; flex-direction: column; gap: 14px; padding: 20px; border-radius: 20px; background: #1C2030; box-sizing: border-box; }
.rd-sk-card.sk-soft { padding: 16px 18px; gap: 10px; background: rgba(28, 32, 48, 0.55); }
.rd-sk-line { height: 14px; }
.rd-sk-line.w80 { width: 80%; } .rd-sk-line.w70 { width: 70%; } .rd-sk-line.w50 { width: 50%; }
.rd-sk-input { height: 48px; border-radius: 12px; }
.rd-sk-btn { height: 46px; border-radius: 12px; }

/* 内容层：默认隐藏，骨架退场时交叉淡入 */
.rd-content { width: 100%; display: flex; flex-direction: column; align-items: center; opacity: 0; transition: opacity 0.34s ease; }
.rd-content--show { opacity: 1; }
@media (prefers-reduced-motion: reduce) {
  .rd-content { transition-duration: 0.01s; }
}

/* 顶部氛围区 */
.redeem-hero { position: relative; display: flex; flex-direction: column; align-items: center; padding: 18px 0 24px; text-align: center; overflow: hidden; }
.redeem-hero-glow { position: absolute; top: -60px; width: 220px; height: 220px; border-radius: 50%; background: radial-gradient(circle, rgba(244, 63, 94, 0.22), transparent 65%); pointer-events: none; }
.redeem-hero-icon { font-size: 44px; line-height: 1; }
.redeem-hero-title { margin-top: 12px; font-size: 22px; font-weight: 800; color: #F5F5F7; }
.redeem-hero-desc { margin-top: 6px; font-size: 13px; color: #B8B8C0; }

/* 卡片与输入 */
.redeem-card { width: 100%; max-width: 360px; padding: 20px; border-radius: 20px; background: linear-gradient(180deg, #232839, #1C2030); border: 1px solid rgba(255, 255, 255, 0.06); box-shadow: 0 14px 34px rgba(0, 0, 0, 0.35); box-sizing: border-box; }
.redeem-input-wrap { position: relative; }
.redeem-input-icon { position: absolute; left: 14px; top: 50%; transform: translateY(-50%); font-size: 16px; opacity: 0.8; pointer-events: none; }
.redeem-input { display: block; width: 100%; height: 48px; padding: 0 42px; box-sizing: border-box; border: 1px solid #343B52; border-radius: 12px; background: #151823; color: #F5F5F7; font-size: 16px; font-family: inherit; letter-spacing: 2px; text-transform: uppercase; outline: none; transition: border-color 0.18s ease, box-shadow 0.18s ease; }
.redeem-input::placeholder { color: #6E7488; letter-spacing: 0; text-transform: none; font-size: 14px; }
.redeem-input:focus { border-color: #F43F5E; box-shadow: 0 0 0 3px rgba(244, 63, 94, 0.16); }
.redeem-clear { position: absolute; right: 10px; top: 50%; transform: translateY(-50%); width: 28px; height: 28px; padding: 0; border: 0; border-radius: 50%; background: rgba(255, 255, 255, 0.08); color: #B8B8C0; font-size: 18px; line-height: 1; font-family: inherit; cursor: pointer; }
.redeem-hint { margin-top: 10px; font-size: 11px; color: #7A7A85; line-height: 16px; }
.redeem-btn { flex: 1; height: 44px; border-radius: 12px; font-size: 15px; font-weight: 700; font-family: inherit; cursor: pointer; }
.redeem-btn.confirm { border: 0; background: linear-gradient(90deg, #F43F5E, #FB7185); color: #ffffff; }
.redeem-btn.confirm.full { width: 100%; height: 46px; margin-top: 14px; font-size: 16px; }
.redeem-btn:disabled { opacity: 0.55; }

/* 规则公告 */
.redeem-rule { width: 100%; max-width: 360px; margin-top: 16px; padding: 16px 18px; border-radius: 16px; background: rgba(28, 32, 48, 0.6); border: 1px solid rgba(255, 255, 255, 0.05); box-sizing: border-box; }
.redeem-rule-title { font-size: 13px; font-weight: 700; color: #B8B8C0; letter-spacing: 1px; }
.redeem-rule-item { margin: 8px 0 0; font-size: 12px; color: #8A90A0; line-height: 18px; }

/* ---------- 我的二维码 ---------- */
.qr-scroll { display: flex; flex-direction: column; align-items: center; padding-top: 24px; box-sizing: border-box; }
.qr-avatar-ring { width: 72px; height: 72px; padding: 2.5px; border-radius: 50%; background: linear-gradient(135deg, #FF7A8F, #FF2C55); box-sizing: border-box; }
.qr-avatar { width: 100%; height: 100%; border-radius: 50%; overflow: hidden; background: #202530; display: flex; align-items: center; justify-content: center; font-size: 26px; font-weight: 700; color: #F5F5F7; }
.qr-avatar img { width: 100%; height: 100%; object-fit: cover; display: block; }
.qr-name { margin-top: 10px; font-size: 16px; font-weight: 700; color: #F5F5F7; line-height: 22px; }
.qr-white-card { width: 240px; height: 240px; margin-top: 22px; padding: 12px; border-radius: 14px; background: #ffffff; box-sizing: border-box; display: flex; align-items: center; justify-content: center; }
.qr-img { width: 100%; height: 100%; display: block; }
.qr-fallback { font-size: 12px; color: #999999; text-align: center; }
.qr-tip { margin-top: 14px; font-size: 13px; color: #B8B8C0; line-height: 18px; }

/* ---------- 黑名单 ---------- */
.bl-count { font-size: 12px; color: #7A7A85; white-space: nowrap; }
.bl-scroll { padding: 10px 10px 20px; box-sizing: border-box; }
.bl-card { display: flex; align-items: center; margin-top: 8px; padding: 12px 14px; border-radius: 16px; background: #202530; border: 1px solid #2C3444; box-sizing: border-box; }
.bl-card:first-child { margin-top: 0; }
.bl-avatar { flex: none; width: 44px; height: 44px; border-radius: 50%; overflow: hidden; background: linear-gradient(135deg, #FF7A8F, #FF2C55); display: flex; align-items: center; justify-content: center; color: #ffffff; font-size: 17px; font-weight: 700; }
.bl-avatar img { width: 100%; height: 100%; object-fit: cover; display: block; }
.bl-main { flex: 1; min-width: 0; margin-left: 12px; display: flex; flex-direction: column; }
.bl-name { font-size: 15px; font-weight: 700; color: #F5F5F7; line-height: 20px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.bl-id { margin-top: 3px; font-size: 11px; color: #7A7A85; line-height: 15px; }
.bl-time { margin-top: 2px; font-size: 11px; color: #7A7A85; line-height: 15px; }
.bl-remove { flex: none; height: 36px; margin-left: 10px; padding: 0 16px; border-radius: 18px; border: 1px solid #2C3444; background: #202530; color: #FF5A5F; font-size: 12px; font-weight: 700; font-family: inherit; cursor: pointer; }
.bl-retry { height: 40px; margin-top: 14px; padding: 0 26px; border-radius: 20px; border: 1px solid #2C3444; background: #202530; color: #F5F5F7; font-size: 13px; font-family: inherit; cursor: pointer; }

/* ---------- 签到 ---------- */
.signin-hero { flex: none; background: linear-gradient(135deg, #FF9A62 0%, #FF5C8A 52%, #F04E8E 100%); border-radius: 0 0 24px 24px; padding-bottom: 48px; }
.signin-topbar { display: flex; align-items: center; padding: 4px 14px 0 8px; min-height: 48px; box-sizing: border-box; }
.hero-back { width: 44px; height: 44px; padding: 0; border: 0; background: transparent; display: flex; align-items: center; justify-content: center; cursor: pointer; }
.hero-title { flex: 1; margin-left: 3px; font-size: 17px; font-weight: 700; color: #ffffff; }
.hero-row { display: flex; align-items: center; padding: 2px 22px 0; }
.hero-left { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.hero-label { font-size: 12px; color: rgba(255,255,255,0.9); }
.hero-streak { display: flex; align-items: flex-end; }
.hero-num { font-size: 46px; font-weight: 700; color: #ffffff; line-height: 54px; }
.hero-unit { margin-left: 3px; margin-bottom: 9px; font-size: 14px; color: rgba(255,255,255,0.9); }
.hero-status { margin-top: 2px; font-size: 13px; color: #ffffff; }
.hero-total { margin-top: 6px; font-size: 11px; color: rgba(255,255,255,0.85); }
.hero-deco { flex: none; margin-left: 8px; opacity: 0.85; display: flex; align-items: center; }
.signin-content { flex: 1; min-height: 0; overflow-y: auto; padding: 0 15px 28px; box-sizing: border-box; margin-top: -36px; position: relative; z-index: 2; scrollbar-width: none; }
.signin-content::-webkit-scrollbar { display: none; }
.signin-progress { padding-top: 46px; display: flex; justify-content: center; }
.settings-card { border-radius: 16px; background: #202530; border: 1px solid #2C3444; box-sizing: border-box; }
.reward-card { margin-top: 12px; padding: 18px; box-shadow: 0 6px 16px rgba(0, 0, 0, 0.22); }
.reward-head { display: flex; align-items: center; }
.reward-title { flex: 1; font-size: 16px; font-weight: 700; color: #F5F5F7; }
.reward-next { flex: none; margin-left: 8px; font-size: 11px; color: #FF6B8A; white-space: nowrap; }
.reward-sub { margin-top: 3px; font-size: 11px; color: #7A7A85; }
.reward-scroll { display: flex; gap: 8px; margin-top: 12px; overflow-x: auto; padding-bottom: 2px; scrollbar-width: none; }
.reward-scroll::-webkit-scrollbar { display: none; }
.reward-tier { flex: none; width: 96px; padding: 11px 8px; border-radius: 12px; background: #202530; border: 1px solid #2C3444; box-sizing: border-box; display: flex; flex-direction: column; align-items: center; text-align: center; }
.reward-tier.active { background: #FF6B8A33; border-color: #FF6B8A; }
.tier-day { font-size: 12px; color: #B8B8C0; }
.tier-reward { margin-top: 4px; min-height: 32px; font-size: 12px; font-weight: 700; color: #FF9FB0; line-height: 16px; display: flex; align-items: center; justify-content: center; text-align: center; }
.tier-state { margin-top: 3px; min-height: 13px; font-size: 10px; color: #7A7A85; }
.reward-tip { margin-top: 12px; font-size: 11px; color: #7A7A85; line-height: 18px; }
.signin-btn { display: block; width: 100%; height: 46px; margin-top: 16px; border: 0; border-radius: 23px; background: #FF6B8A; color: #ffffff; font-size: 15px; font-weight: 700; font-family: inherit; cursor: pointer; }
.signin-btn:disabled { opacity: 0.55; }
.signin-state-card { margin-top: 12px; padding: 18px; display: flex; flex-direction: column; align-items: center; }
.state-link { margin-top: 8px; padding: 6px 12px; border: 0; background: transparent; color: #FF6B8A; font-size: 13px; font-family: inherit; cursor: pointer; }

/* ---------- 客服 ---------- */
.cs-wrap { flex: 1; min-height: 0; display: flex; flex-direction: column; overflow: hidden; }
.cs-offline-card {
  margin: 18px 10px;
  padding: 28px 20px 24px;
  border-radius: 18px;
  border: 1px solid #2C3444;
  background: #202530;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
}
.cs-offline-icon {
  width: 56px;
  height: 56px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(255, 77, 109, 0.12);
}
.cs-offline-title { margin-top: 14px; font-size: 16px; font-weight: 700; color: #F5F5F7; }
.cs-offline-desc { margin-top: 8px; font-size: 13px; line-height: 1.75; color: #B8B8C0; white-space: pre-wrap; word-break: break-word; }
.cs-offline-list { width: 100%; margin-top: 18px; display: flex; flex-direction: column; gap: 8px; }
.cs-offline-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 11px 14px;
  border-radius: 12px;
  background: #171B24;
  border: 1px solid #2C3444;
  box-sizing: border-box;
  text-align: left;
}
.cs-offline-label { flex: none; font-size: 12px; color: #8C8C99; }
.cs-offline-value { font-size: 13px; font-weight: 600; color: #F5F5F7; word-break: break-all; text-align: right; }
.cs-conn-bar { flex: none; margin: 0 10px; padding: 7px 12px; border-radius: 8px; background: #202530; color: #B8B8C0; font-size: 12px; line-height: 16px; box-sizing: border-box; }
.cs-messages { flex: 1; min-height: 0; overflow-y: auto; padding: 8px 10px 10px; box-sizing: border-box; scrollbar-width: none; }
.cs-messages::-webkit-scrollbar { display: none; }
.cs-msg-row { display: flex; align-items: flex-start; padding: 5px 0; }
.cs-msg-row.mine { justify-content: flex-end; }
.cs-msg-row.system { justify-content: center; }
.cs-system { max-width: 86%; padding: 7px 12px; border-radius: 8px; background: #202530; color: #B8B8C0; font-size: 12px; line-height: 17px; text-align: center; white-space: pre-wrap; }
.cs-avatar { flex: none; width: 34px; height: 34px; border-radius: 50%; overflow: hidden; background: #2B3342; display: flex; align-items: center; justify-content: center; color: #F5F5F7; font-size: 13px; font-weight: 700; }
.cs-avatar img { width: 100%; height: 100%; object-fit: cover; display: block; }
.cs-agent-body { min-width: 0; margin-left: 8px; display: flex; flex-direction: column; align-items: flex-start; }
.cs-agent-name { margin-bottom: 3px; font-size: 11px; color: #7A7A85; }
.cs-agent-bubble { max-width: 260px; padding: 9px 12px; border-radius: 4px 14px 14px 14px; background: #202530; border: 1px solid #2C3444; color: #F5F5F7; font-size: 15px; line-height: 21px; white-space: pre-wrap; word-break: break-word; box-sizing: border-box; }
.cs-user-body { min-width: 0; margin-right: 8px; display: flex; flex-direction: column; align-items: flex-end; }
.cs-user-bubble { max-width: 260px; padding: 9px 12px; border-radius: 14px 4px 14px 14px; background: #FF2C55; color: #ffffff; font-size: 15px; line-height: 21px; white-space: pre-wrap; word-break: break-word; box-sizing: border-box; }
.cs-time { margin-top: 3px; font-size: 10px; color: #7A7A85; }
.cs-faq-box { padding: 8px 6px 6px; border-radius: 4px 14px 14px 14px; background: #202530; border: 1px solid #2C3444; display: flex; flex-direction: column; min-width: 190px; }
.cs-faq-title { padding: 0 8px 4px; font-size: 11px; color: #7A7A85; }
.cs-faq-item { padding: 8px; border: 0; border-top: 0.5px solid #2C3444; background: transparent; color: #F5F5F7; font-size: 13px; text-align: left; font-family: inherit; cursor: pointer; }
.cs-faq-item:active { background: #252C39; }
.cs-empty { padding: 40px 0; text-align: center; font-size: 13px; color: #7A7A85; }
.cs-closed-bar { flex: none; display: flex; align-items: center; padding: 8px 10px; border-top: 0.5px solid #252C39; }
.cs-closed-hint { flex: 1; min-width: 0; font-size: 12px; color: #B8B8C0; line-height: 17px; }
.cs-new-btn { flex: none; height: 40px; margin-left: 10px; padding: 0 16px; border: 0; border-radius: 20px; background: #FF2C55; color: #ffffff; font-size: 13px; font-family: inherit; cursor: pointer; }
.cs-input-bar { flex: none; display: flex; align-items: center; padding: 8px 10px; border-top: 0.5px solid #252C39; box-sizing: border-box; }
.cs-input { flex: 1; min-width: 0; height: 42px; padding: 0 14px; border: 1px solid #2C3444; border-radius: 12px; background: #202530; color: #F5F5F7; font-size: 14px; font-family: inherit; outline: none; box-sizing: border-box; }
.cs-input::placeholder { color: #7A7A85; }
.cs-send { flex: none; height: 42px; margin-left: 10px; padding: 0 20px; border: 0; border-radius: 12px; background: #FF2C55; color: #ffffff; font-size: 14px; font-weight: 600; font-family: inherit; cursor: pointer; }
.cs-send:disabled { opacity: 0.5; }

/* ---------- 弹窗 ---------- */
.dialog-mask { position: absolute; inset: 0; z-index: 40; background: rgba(0, 0, 0, 0.6); display: flex; align-items: center; justify-content: center; padding: 32px; }
.app-dialog { width: 100%; max-width: 300px; padding: 22px 20px 16px; border-radius: 18px; background: #1C1C22; box-sizing: border-box; text-align: center; }
.dialog-title { font-size: 16px; font-weight: 700; color: #F5F5F7; line-height: 22px; }
.dialog-sub { margin-top: 8px; font-size: 13px; color: #B8B8C0; line-height: 19px; }
.dialog-actions { display: flex; gap: 10px; margin-top: 20px; }
.dialog-btn { flex: 1; height: 42px; border: 0; border-radius: 999px; font-size: 14px; font-weight: 600; font-family: inherit; cursor: pointer; }
.dialog-btn.ghost { background: #202530; color: #B8B8C0; }
.dialog-btn.primary { background: #FF2C55; color: #ffffff; }
.dialog-btn.full { width: 100%; margin-top: 18px; }
.dialog-btn:disabled { opacity: 0.55; }
.signin-dialog { padding-top: 24px; }
.signin-dialog-icon { width: 56px; height: 56px; margin: 0 auto; border-radius: 50%; background: #FF6B8A26; display: flex; align-items: center; justify-content: center; }
.signin-dialog-title { margin-top: 10px; font-size: 22px; font-weight: 700; color: #F5F5F7; }
.signin-dialog-streak { margin-top: 6px; font-size: 13px; color: #B8B8C0; }
.signin-dialog-reward { display: flex; align-items: center; justify-content: space-between; margin-top: 18px; padding: 12px 14px; border-radius: 12px; background: #202530; }
.signin-dialog-reward span { font-size: 13px; color: #B8B8C0; }
.signin-dialog-reward b { margin-left: 12px; font-size: 16px; color: #FF2C55; }
.signin-dialog-tip { margin-top: 12px; font-size: 12px; color: #7A7A85; }
.signin-code-box { margin-top: 12px; padding: 12px; border-radius: 12px; background: #171B24; border: 1px dashed rgba(255, 107, 138, .45); }
.signin-code-value { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 17px; font-weight: 700; color: #F5F5F7; letter-spacing: 1px; word-break: break-all; text-align: center; }
.signin-code-copy { display: block; width: 100%; height: 38px; margin-top: 10px; border: 0; border-radius: 19px; background: #FF6B8A; color: #ffffff; font-size: 14px; font-weight: 700; font-family: inherit; cursor: pointer; }
.signin-code-tip { margin-top: 8px; font-size: 11px; color: #7A7A85; line-height: 16px; text-align: center; }
.today-code-card { margin-top: 12px; padding: 10px 12px; border-radius: 12px; background: #171B24; border: 1px dashed rgba(255, 107, 138, .4); display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.today-code-main { min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.today-code-main span { font-size: 11px; color: #8A90A0; }
.today-code-main b { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 14px; color: #F5F5F7; letter-spacing: 1px; word-break: break-all; }
.today-code-copy { flex: none; height: 30px; padding: 0 12px; border: 0; border-radius: 15px; background: rgba(255, 107, 138, .16); color: #FF9FB0; font-size: 12px; font-weight: 700; font-family: inherit; cursor: pointer; }
.toast { position: absolute; left: 50%; bottom: 60px; transform: translateX(-50%); z-index: 50; padding: 9px 16px; border-radius: 20px; background: rgba(0, 0, 0, 0.78); color: #fff; font-size: 13px; white-space: nowrap; }
</style>
