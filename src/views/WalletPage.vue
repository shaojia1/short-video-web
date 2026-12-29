<template>
  <div class="wallet-page" :class="isInvite ? 'invite-mode' : 'wallet-mode'">
    <SubHeader :title="isInvite ? '分享推广' : '我的钱包'" :variant="isInvite ? 'plain' : 'settings'">
      <template v-if="isInvite" #right>
        <button class="records-link" type="button" @click="showRecords">邀请记录</button>
      </template>
    </SubHeader>

    <!-- 分享推广：activity_invite.xml -->
    <div v-if="isInvite" class="scroll">
      <div class="invite-inner">
        <div v-if="loading" class="state-box"><div class="two-dot"><i></i><i></i></div></div>
        <div v-else-if="error" class="state-box">
          <div class="state-text">{{ error }}</div>
          <button class="retry-btn" type="button" @click="loadInvite">重试</button>
        </div>
        <template v-else>
          <div class="invite-white-card">
            <div class="ic-app-name">96社区</div>
            <div class="ic-slogan">邀请好友注册，双方都有奖励</div>
            <div class="ic-count">已邀请 {{ inviteData.invited_count ?? 0 }} 人</div>
            <div class="ic-qr-wrap">
              <img v-if="inviteQr" :src="inviteQr" alt="邀请二维码" class="ic-qr" />
              <div v-else class="ic-qr-fallback">二维码生成中…</div>
            </div>
            <button class="ic-code" type="button" @click="copyText(inviteCode, '邀请码已复制')">{{ inviteCode || '--' }}</button>
            <div class="ic-code-hint">点击推广码可复制</div>
          </div>

          <div class="invite-action-row">
            <button class="invite-primary-btn" type="button" @click="copyText(inviteLink, '链接已复制')">复制链接</button>
          </div>

          <div v-if="showInviteeList" class="invite-white-card invitee-card">
            <div class="invitee-title">邀请记录</div>
            <div v-if="!invitees.length" class="invitee-empty">还没有邀请记录</div>
            <div v-for="(u, i) in invitees" :key="u.id || u.user_id || i" class="invitee-row">
              <span class="invitee-name">{{ u.nickname || u.username || '用户' }}</span>
              <span class="invitee-time">{{ u.create_time || '' }}</span>
            </div>
          </div>

          <div class="invite-text-block">
            <div class="invite-block-title">规则说明</div>
            <div class="invite-block-body">{{ inviteRulesText }}</div>
          </div>
          <div class="invite-text-block">
            <div class="invite-block-title">邀请步骤</div>
            <div class="invite-block-body">1. 把推广码或链接分享给好友<br />2. 好友注册时填写你的推广码<br />3. 注册成功后奖励自动到账</div>
          </div>
        </template>
      </div>
    </div>

    <!-- 我的钱包：activity_wallet.xml -->
    <div v-else class="scroll">
      <div class="wallet-inner">
        <div v-if="loading" class="state-box"><div class="two-dot"><i></i><i></i></div></div>
        <div v-else-if="error" class="state-card">
          <div class="state-text">{{ error }}</div>
          <button class="state-retry" type="button" @click="load">重新加载</button>
        </div>
        <template v-else>
          <div class="w-card balance-card">
            <div class="balance-label">账户余额（仅来自创作收益，可提现或购买会员）</div>
            <div class="balance-line">
              <span class="balance-value">{{ formatMoney(wallet.balance) }}</span>
              <span class="balance-unit">元</span>
            </div>
            <div class="stat-row">
              <div class="stat-box">
                <div class="stat-label">冻结余额</div>
                <div class="stat-value">{{ formatMoney(wallet.frozen_balance) }}</div>
              </div>
              <div class="stat-box">
                <div class="stat-label">金币余额</div>
                <div class="stat-value">{{ wallet.coins ?? 0 }}</div>
              </div>
            </div>
            <div class="w-line"></div>
            <button v-if="auth.vipEnabled" class="vip-row" type="button" @click="openVip">
              <span class="pill-icon"><AppIcon name="ic_vip_crown" :size="15" color="#FF6B8A" /></span>
              <span class="vip-text">
                <span class="mini-label">会员状态</span>
                <span class="vip-name">{{ vipName }}</span>
              </span>
              <span v-if="vipDays" class="vip-days">剩余 {{ vipDays }} 天</span>
              <span class="row-arrow">›</span>
            </button>
          </div>

          <div class="w-card action-card">
            <button class="action-row" type="button" @click="openInvite">
              <span class="pill-icon"><AppIcon name="ic_menu_invite" :size="15" color="#FF6B8A" /></span>
              <span class="action-main">
                <span class="action-title">推广中心</span>
                <span class="action-desc">邀请好友注册，双方都有奖励</span>
              </span>
              <span class="row-arrow">›</span>
            </button>
            <div class="w-line inset"></div>
            <button class="action-row" type="button" @click="scrollToOrders">
              <span class="pill-icon"><AppIcon name="ic_grid_purchase" :size="15" color="#FF6B8A" /></span>
              <span class="action-main">
                <span class="action-title">充值记录</span>
                <span class="action-desc">查看历史充值订单</span>
              </span>
              <span class="row-arrow">›</span>
            </button>
            <div class="w-line inset"></div>
            <button class="action-row" type="button" @click="router.push('/signin')">
              <span class="pill-icon"><AppIcon name="ic_entry_coin" :size="15" color="#FF6B8A" /></span>
              <span class="action-main">
                <span class="action-title">金币中心</span>
                <span class="action-desc">签到领取金币奖励</span>
              </span>
              <span class="row-arrow">›</span>
            </button>
          </div>

          <div class="w-card action-card">
            <button class="action-row" type="button" @click="goCoinRecharge">
              <span class="pill-icon"><AppIcon name="ic_entry_coin" :size="15" color="#FF6B8A" /></span>
              <span class="action-main">
                <span class="action-title">金币充值</span>
                <span class="action-desc">购买金币（余额不可购买金币）</span>
              </span>
              <span class="row-arrow">›</span>
            </button>
            <div class="w-line inset"></div>
            <button class="action-row" type="button" @click="openSheet('balanceLogs')">
              <span class="pill-icon"><AppIcon name="ic_grid_purchase" :size="15" color="#FF6B8A" /></span>
              <span class="action-main">
                <span class="action-title">余额流水</span>
                <span class="action-desc">查看余额收支明细</span>
              </span>
              <span class="row-arrow">›</span>
            </button>
            <div class="w-line inset"></div>
            <button class="action-row" type="button" @click="openSheet('withdraw')">
              <span class="pill-icon"><AppIcon name="ic_menu_invite" :size="15" color="#FF6B8A" /></span>
              <span class="action-main">
                <span class="action-title">申请提现</span>
                <span class="action-desc">余额提现到支付宝 / 微信 / 银行卡</span>
              </span>
              <span class="row-arrow">›</span>
            </button>
            <div class="w-line inset"></div>
            <button class="action-row" type="button" @click="openSheet('withdrawLogs')">
              <span class="pill-icon"><AppIcon name="ic_grid_purchase" :size="15" color="#FF6B8A" /></span>
              <span class="action-main">
                <span class="action-title">提现记录</span>
                <span class="action-desc">查看提现申请与审核状态</span>
              </span>
              <span class="row-arrow">›</span>
            </button>
          </div>

          <div ref="ordersEl" class="w-card orders-card">
            <div class="orders-head">
              <span class="orders-title">充值记录</span>
              <span class="orders-count">{{ orders.length }} 笔</span>
            </div>
            <div v-if="ordersLoading" class="small-hint">加载中…</div>
            <div v-else-if="!orders.length" class="small-hint">暂无充值记录</div>
            <div v-for="(o, i) in orders" :key="o.id || o.order_no || i" class="order-row">
              <div class="order-main">
                <div class="order-title">{{ o.title || o.goods_name || o.subject || o.order_type_text || '充值订单' }}</div>
                <div class="order-sub">{{ o.order_no || o.create_time || '' }}</div>
              </div>
              <div class="order-side">
                <div class="order-amount">{{ o.amount ?? o.price ?? '--' }}</div>
                <div class="order-status">{{ o.status_text || o.status || '' }}</div>
              </div>
            </div>
          </div>
          <div v-if="wallet.vip_notice && auth.vipEnabled" class="notice-text">{{ wallet.vip_notice }}</div>
        </template>
      </div>
    </div>

    <!-- 余额流水 -->
    <div v-if="activeSheet === 'balanceLogs'" class="sheet-mask" @click.self="closeSheet">
      <div class="sheet">
        <div class="sheet-head"><span>余额流水</span><button class="sheet-close" type="button" @click="closeSheet">×</button></div>
        <div class="sheet-body">
          <div v-if="sheetLoading" class="small-hint">加载中…</div>
          <div v-else-if="!balanceLogs.length" class="small-hint">暂无余额流水</div>
          <div v-for="(l, i) in balanceLogs" :key="l.id || i" class="log-row">
            <div class="order-main">
              <div class="order-title">{{ l.type_text || l.remark || '余额变动' }}</div>
              <div class="order-sub">{{ l.remark || '' }} {{ l.create_time || '' }}</div>
            </div>
            <div class="order-side">
              <div class="order-amount" :class="{ minus: String(l.amount || '').startsWith('-') }">{{ l.amount }}</div>
              <div class="order-status">余额 {{ formatMoney(l.balance_after) }}</div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 申请提现 -->
    <div v-if="activeSheet === 'withdraw'" class="sheet-mask" @click.self="closeSheet">
      <div class="sheet">
        <div class="sheet-head"><span>申请提现</span><button class="sheet-close" type="button" @click="closeSheet">×</button></div>
        <div v-if="sheetLoading" class="small-hint">加载中…</div>
        <div v-else class="sheet-body">
          <div v-if="withdrawCfg.on === 0" class="small-hint">提现暂未开放</div>
          <template v-else>
            <div class="balance-tip">可提现余额：<b>{{ formatMoney(wallet.balance) }}</b> 元</div>
            <div v-if="withdrawCfg.notice" class="sheet-notice">{{ withdrawCfg.notice }}</div>
            <label class="field-label">提现金额（最低 {{ withdrawCfg.min_amount ?? 0 }} 元{{ withdrawCfg.max_amount ? '，最高 ' + withdrawCfg.max_amount + ' 元' : '' }}）</label>
            <input v-model.trim="withdrawForm.amount" class="field-input" type="number" inputmode="decimal" placeholder="请输入提现金额" />
            <div class="fee-hint">手续费：{{ withdrawFeeText }}</div>
            <div class="field-label">收款方式</div>
            <div class="method-row">
              <button v-for="m in (withdrawCfg.methods || [])" :key="m.type" type="button" class="method-chip" :class="{ active: withdrawForm.method === m.type }" @click="withdrawForm.method = m.type">{{ m.name || methodName(m.type) }}</button>
            </div>
            <label class="field-label">收款人姓名</label>
            <input v-model.trim="withdrawForm.account_name" class="field-input" placeholder="请输入收款人真实姓名" />
            <label class="field-label">{{ withdrawForm.method === 'bank' ? '银行卡号' : '收款账号' }}</label>
            <input v-model.trim="withdrawForm.account_no" class="field-input" :placeholder="withdrawForm.method === 'bank' ? '请输入银行卡号' : '请输入收款账号'" />
            <template v-if="withdrawForm.method === 'bank'">
              <label class="field-label">开户银行</label>
              <input v-model.trim="withdrawForm.bank_name" class="field-input" placeholder="如：中国工商银行" />
            </template>
            <template v-else>
              <label class="field-label">收款码</label>
              <label class="qr-upload">
                <input type="file" accept="image/jpeg,image/png,image/webp" hidden @change="onQrPicked" />
                <img v-if="withdrawForm.qr_url" :src="withdrawForm.qr_url" alt="收款码" class="qr-preview" />
                <span v-else class="qr-placeholder">{{ qrUploading ? '上传中…' : '点击上传收款码（jpg/png/webp，≤5MB）' }}</span>
              </label>
            </template>
            <label class="field-label">支付密码</label>
            <input v-model.trim="withdrawForm.pay_password" class="field-input" type="password" inputmode="numeric" maxlength="6" placeholder="请输入 6 位支付密码" />
            <div class="fee-hint">未设置支付密码请先到「设置 → 安全中心」设置</div>
            <button class="primary-btn" type="button" :disabled="submitting || qrUploading" @click="submitWithdraw">{{ submitting ? '提交中…' : '提交提现申请' }}</button>
          </template>
        </div>
      </div>
    </div>

    <!-- 提现记录 -->
    <div v-if="activeSheet === 'withdrawLogs'" class="sheet-mask" @click.self="closeSheet">
      <div class="sheet">
        <div class="sheet-head"><span>提现记录</span><button class="sheet-close" type="button" @click="closeSheet">×</button></div>
        <div class="sheet-body">
          <div v-if="sheetLoading" class="small-hint">加载中…</div>
          <div v-else-if="!withdrawLogs.length" class="small-hint">暂无提现记录</div>
          <div v-for="(l, i) in withdrawLogs" :key="l.id || i" class="log-row">
            <div class="order-main">
              <div class="order-title">{{ l.method_text || methodName(l.method) }} · {{ l.account_name || '' }}</div>
              <div class="order-sub">{{ l.apply_no || '' }} {{ l.create_time || '' }}</div>
              <div v-if="l.reject_reason" class="reject-text">驳回原因：{{ l.reject_reason }}</div>
              <div v-if="l.pay_serial" class="pay-meta">打款流水号：{{ l.pay_serial }}</div>
              <div v-if="l.pay_remark" class="pay-meta">打款备注：{{ l.pay_remark }}</div>
              <div v-if="(l.pay_voucher_list || []).length" class="voucher-row">
                <img v-for="(u, vi) in l.pay_voucher_list" :key="vi" :src="assetUrl(u)" class="voucher-thumb" alt="打款回执" @click="previewImage = assetUrl(u)" />
              </div>
            </div>
            <div class="order-side">
              <div class="order-amount">{{ formatMoney(l.amount) }}</div>
              <div class="order-status">{{ l.status_text || '' }}</div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <div v-if="previewImage" class="voucher-mask" @click="previewImage = ''"><img :src="previewImage" alt="打款回执" /></div>
    <div v-if="toastMsg" class="toast">{{ toastMsg }}</div>
  </div>
</template>

<script setup>
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import SubHeader from '@/components/SubHeader.vue'
import AppIcon from '@/components/AppIcon.vue'
import { serviceApi, userApi, walletApi, withdrawApi } from '@/api'
import { assetUrl } from '@/utils/request'
import { useUserCacheStore } from '@/stores/userCache'
import { useAuthStore } from '@/stores/auth'

const route = useRoute()
const router = useRouter()
const cache = useUserCacheStore()
const auth = useAuthStore()
const isInvite = computed(() => route.path === '/invite')

const wallet = computed(() => cache.wallet || {})
const inviteData = ref({})
const loading = ref(!cache.walletLoaded)
const error = ref('')
const orders = ref([])
const ordersLoading = ref(false)
const ordersEl = ref(null)
const inviteQr = ref('')
const showInviteeList = ref(false)
const toastMsg = ref('')
let toastTimer = null

// 余额充值 / 流水 / 提现（钱包页底部弹层）
const activeSheet = ref('')
const sheetLoading = ref(false)
const submitting = ref(false)
const withdrawCfg = ref({})
const balanceLogs = ref([])
const withdrawLogs = ref([])
const previewImage = ref('')
const qrUploading = ref(false)
const withdrawForm = ref({
  amount: '', method: 'alipay', account_name: '', account_no: '', bank_name: '',
  qr_image: '', qr_url: '', pay_password: ''
})
const withdrawFeeText = computed(() => {
  const c = withdrawCfg.value || {}
  if (c.fee_type === 'fixed') return `${Number(c.fee_value || 0).toFixed(2)} 元 / 笔`
  return `${Number(c.fee_value || 0)}%`
})

const inviteCode = computed(() => inviteData.value.invite_code || wallet.value.invite?.invite_code || '')
const invitees = computed(() => {
  const raw = inviteData.value.invited_users
  return Array.isArray(raw) ? raw : []
})
const inviteLink = computed(() => {
  if (!inviteCode.value) return ''
  return `${window.location.origin}/register?invite=${encodeURIComponent(inviteCode.value)}`
})
const inviteRulesText = computed(() => {
  const r = wallet.value.rules || {}
  const pct = Number(r.invite_rebate_percent || 0)
  const text = r.invite_rule_text || ''
  if (text) return text
  return pct > 0
    ? `好友通过你的邀请码注册并开通会员后，你可获得 ${pct}% 的返利；如发现作弊将取消返利。`
    : '好友通过你的邀请码注册并开通会员后，你可获得相应返利；如发现作弊将取消返利。'
})
const vipName = computed(() => {
  const v = wallet.value.vip || {}
  if (!v || !Number(v.level || 0)) return '未开通会员'
  if (!Number(v.is_valid ?? 1)) return v.name || `VIP ${v.level}`
  const expire = String(v.expire_time || '').slice(0, 10)
  return expire ? `${v.name || 'VIP'} · 到期 ${expire}` : (v.name || 'VIP')
})
const vipDays = computed(() => {
  const v = wallet.value.vip || {}
  const d = Number(v.days_left || 0)
  return Number(v.is_valid ?? 1) && d > 0 ? d : 0
})

function formatMoney(v) {
  const n = Number(v)
  return Number.isFinite(n) ? n.toFixed(2) : '0.00'
}

function toast(msg) {
  toastMsg.value = msg
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toastMsg.value = '' }, 1800)
}

function showRecords() {
  if (!invitees.value.length) { toast('还没有邀请记录'); return }
  showInviteeList.value = !showInviteeList.value
}

function openVip() { router.push('/vip') }
function goCoinRecharge() { router.push({ path: '/vip', query: { tab: 'coin' } }) }
function openInvite() { router.push('/promotion') }
function scrollToOrders() {
  ordersEl.value?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

async function copyText(text, okMsg) {
  if (!text) return
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(String(text))
      toast(okMsg)
      return
    }
  } catch (_) {}
  try {
    const ta = document.createElement('textarea')
    ta.value = String(text)
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    document.execCommand('copy')
    document.body.removeChild(ta)
    toast(okMsg)
  } catch (_) {
    toast('复制失败，请手动选择复制')
  }
}

async function makeQr() {
  if (!inviteLink.value) return
  try {
    const { default: QRCode } = await import('qrcode')
    inviteQr.value = await QRCode.toDataURL(inviteLink.value, {
      width: 480,
      margin: 1,
      color: { dark: '#000000', light: '#FFFFFF' }
    })
  } catch (_) {
    inviteQr.value = ''
  }
}

async function load() {
  const hasCache = cache.walletLoaded
  loading.value = !hasCache
  error.value = ''
  try {
    if (hasCache) cache.refreshWallet().catch(() => {})
    else await cache.loadWallet()
  } catch (e) {
    error.value = e?.message || '钱包加载失败，请重试'
  } finally {
    loading.value = false
  }
}

async function loadInvite() {
  loading.value = true
  error.value = ''
  try {
    const [inv] = await Promise.allSettled([userApi.invite(), cache.refreshWallet()])
    if (inv.status === 'fulfilled') inviteData.value = inv.value || {}
    else throw inv.reason
    await makeQr()
  } catch (e) {
    error.value = e?.message || '加载失败，请稍后重试'
  } finally {
    loading.value = false
  }
}

async function loadOrders() {
  if (ordersLoading.value) return
  ordersLoading.value = true
  try {
    const data = await serviceApi.orders({ page: 1, limit: 20 })
    orders.value = Array.isArray(data) ? data : (data?.list || data?.items || [])
  } catch (_) {
    orders.value = []
  } finally {
    ordersLoading.value = false
  }
}

function methodName(type) {
  if (type === 'alipay') return '支付宝'
  if (type === 'wechat') return '微信'
  if (type === 'bank') return '银行卡'
  return type || ''
}

function closeSheet() {
  activeSheet.value = ''
}

async function openSheet(kind) {
  activeSheet.value = kind
  sheetLoading.value = false
  try {
    if (kind === 'withdraw') {
      sheetLoading.value = true
      const c = await withdrawApi.config()
      withdrawCfg.value = c || {}
      const methods = withdrawCfg.value.methods || []
      if (!methods.some((m) => m.type === withdrawForm.value.method)) {
        withdrawForm.value.method = methods[0]?.type || 'alipay'
      }
    } else if (kind === 'balanceLogs') {
      sheetLoading.value = true
      const data = await walletApi.balanceLogs({ page: 1, limit: 50 })
      balanceLogs.value = data?.list || []
    } else if (kind === 'withdrawLogs') {
      sheetLoading.value = true
      const data = await withdrawApi.logs({ page: 1, limit: 50 })
      withdrawLogs.value = data?.list || []
    }
  } catch (e) {
    toast(e?.message || '加载失败，请稍后重试')
  } finally {
    sheetLoading.value = false
  }
}

async function onQrPicked(e) {
  const file = e.target?.files?.[0]
  if (!file) return
  if (file.size > 5 * 1024 * 1024) { toast('收款码不能超过 5MB'); return }
  const fd = new FormData()
  fd.append('file', file)
  qrUploading.value = true
  try {
    const res = await withdrawApi.uploadQr(fd)
    withdrawForm.value.qr_image = res?.path || ''
    withdrawForm.value.qr_url = res?.url || ''
    toast('收款码上传成功')
  } catch (err) {
    toast(err?.message || '收款码上传失败')
  } finally {
    qrUploading.value = false
    if (e.target) e.target.value = ''
  }
}

async function submitWithdraw() {
  if (submitting.value) return
  const f = withdrawForm.value
  const amount = Number(f.amount)
  const c = withdrawCfg.value || {}
  if (!Number.isFinite(amount) || amount <= 0) { toast('请输入正确的提现金额'); return }
  if (c.min_amount && amount < Number(c.min_amount)) { toast(`最低提现 ${c.min_amount} 元`); return }
  if (c.max_amount && amount > Number(c.max_amount)) { toast(`最高提现 ${c.max_amount} 元`); return }
  if (amount > Number(wallet.value.balance || 0)) { toast('可提现余额不足'); return }
  if (!f.method) { toast('请选择收款方式'); return }
  if (!f.account_name) { toast('请输入收款人姓名'); return }
  if (!f.account_no) { toast('请输入收款账号'); return }
  if (f.method === 'bank' && !f.bank_name) { toast('请输入开户银行'); return }
  if (f.method !== 'bank' && !f.qr_image) { toast('请上传收款码'); return }
  if (!/^\d{6}$/.test(f.pay_password || '')) { toast('请输入 6 位数字支付密码'); return }
  submitting.value = true
  try {
    await withdrawApi.apply({
      amount,
      method: f.method,
      account_name: f.account_name,
      account_no: f.account_no,
      bank_name: f.method === 'bank' ? f.bank_name : '',
      qr_image: f.method === 'bank' ? '' : f.qr_image,
      pay_password: f.pay_password
    })
    toast('提现申请已提交，等待审核')
    withdrawForm.value = { amount: '', method: f.method, account_name: f.account_name, account_no: '', bank_name: '', qr_image: '', qr_url: '', pay_password: '' }
    closeSheet()
    cache.refreshWallet().catch(() => {})
  } catch (err) {
    toast(err?.message || '提现申请失败')
  } finally {
    submitting.value = false
  }
}

function loadByRoute() {
  activeSheet.value = ''
  showInviteeList.value = false
  inviteQr.value = ''
  if (isInvite.value) loadInvite()
  else {
    load()
    loadOrders()
    if (route.query.tab === 'orders') nextTick(() => ordersEl.value?.scrollIntoView({ block: 'start' }))
  }
}

onMounted(loadByRoute)
watch(() => [route.path, route.query.tab], loadByRoute)
</script>

<style scoped>
.wallet-page { position: relative; flex: 1; min-height: 0; display: flex; flex-direction: column; overflow: hidden; color: #F5F5F7; }
.wallet-page.wallet-mode { background: linear-gradient(180deg, #141821 0%, #191E28 100%); }
.wallet-page.invite-mode { background: #171B24; }
.scroll { flex: 1; min-height: 0; overflow-y: auto; -webkit-overflow-scrolling: touch; scrollbar-width: none; }
.scroll::-webkit-scrollbar { display: none; }

/* 状态 */
.state-box { padding-top: 26px; display: flex; flex-direction: column; align-items: center; }
.state-card { padding: 18px; border-radius: 16px; background: #202530; border: 1px solid #2C3444; display: flex; flex-direction: column; align-items: center; }
.state-text { font-size: 13px; color: #B8B8C0; text-align: center; line-height: 19px; }
.state-retry, .retry-btn { margin-top: 8px; padding: 6px 12px; border: 0; background: transparent; color: #FF6B8A; font-size: 13px; font-family: inherit; cursor: pointer; }
.retry-btn { height: 44px; padding: 0 28px; border-radius: 4px; background: #FF6B8A; color: #fff; font-weight: 600; }
.two-dot { display: flex; gap: 8px; align-items: center; height: 20px; }
.two-dot i { width: 8px; height: 8px; border-radius: 50%; background: #FF6B8A; animation: walletBounce 1s infinite ease-in-out; }
.two-dot i:last-child { animation-delay: .15s; background: #F5F5F7; }
@keyframes walletBounce { 0%, 80%, 100% { transform: translateY(0); opacity: .45; } 40% { transform: translateY(-7px); opacity: 1; } }

/* 钱包 */
.wallet-inner { padding: 12px 10px 30px; }
.w-card { border-radius: 16px; background: #202530; border: 1px solid #2C3444; box-sizing: border-box; }
.balance-card { padding: 18px; box-shadow: 0 2px 8px rgba(0, 0, 0, 0.16); }
.balance-label { font-size: 12px; color: #7A7A85; }
.balance-line { margin-top: 4px; display: flex; align-items: flex-end; }
.balance-value { font-size: 34px; font-weight: 700; color: #FF6B8A; line-height: 40px; }
.balance-unit { margin-left: 4px; margin-bottom: 5px; font-size: 12px; color: #B8B8C0; }
.stat-row { display: flex; gap: 8px; margin-top: 12px; }
.stat-box { flex: 1; min-width: 0; padding: 10px; border-radius: 8px; background: #FF8FA326; box-sizing: border-box; }
.stat-label { font-size: 11px; color: #7A7A85; }
.stat-value { margin-top: 2px; font-size: 16px; font-weight: 700; color: #F5F5F7; line-height: 20px; }
.w-line { height: 0.5px; margin-top: 14px; background: #252C39; }
.w-line.inset { margin: 0 14px; }
.vip-row { width: 100%; margin-top: 12px; padding: 0; border: 0; background: transparent; display: flex; align-items: center; font-family: inherit; text-align: left; cursor: pointer; }
.pill-icon { flex: none; width: 30px; height: 30px; border-radius: 15px; background: #FF8FA326; display: flex; align-items: center; justify-content: center; }
.vip-text { flex: 1; min-width: 0; margin-left: 10px; display: flex; flex-direction: column; }
.mini-label { font-size: 11px; color: #7A7A85; line-height: 14px; }
.vip-name { margin-top: 2px; font-size: 14px; color: #F5F5F7; line-height: 19px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.vip-days { flex: none; margin-left: 8px; font-size: 11px; color: #7A7A85; white-space: nowrap; }
.row-arrow { flex: none; margin-left: 2px; font-size: 18px; line-height: 20px; color: #7A7A85; }

.action-card { margin-top: 10px; padding: 3px 0; box-shadow: 0 2px 8px rgba(0, 0, 0, 0.16); }
.action-row, .vip-row.action-row { width: 100%; height: 60px; padding: 0 14px; border: 0; background: transparent; display: flex; align-items: center; font-family: inherit; text-align: left; cursor: pointer; box-sizing: border-box; }
.action-main { flex: 1; min-width: 0; margin-left: 10px; display: flex; flex-direction: column; }
.action-title { font-size: 14px; color: #F5F5F7; line-height: 19px; }
.action-desc { margin-top: 2px; font-size: 11px; color: #7A7A85; line-height: 15px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.orders-card { margin-top: 10px; padding: 16px 14px 6px; }
.orders-head { display: flex; align-items: center; justify-content: space-between; padding: 0 2px 4px; }
.orders-title { font-size: 15px; font-weight: 700; color: #F5F5F7; }
.orders-count { font-size: 11px; color: #7A7A85; }
.small-hint { padding: 16px 0 10px; text-align: center; font-size: 12px; color: #7A7A85; }
.order-row { display: flex; align-items: center; padding: 12px 2px; border-top: 0.5px solid #252C39; }
.order-main { flex: 1; min-width: 0; }
.order-title { font-size: 13px; font-weight: 600; color: #F5F5F7; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.order-sub { margin-top: 4px; font-size: 11px; color: #7A7A85; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.order-side { margin-left: 12px; text-align: right; flex: none; }
.order-amount { font-size: 14px; font-weight: 700; color: #FF6B8A; }
.order-status { margin-top: 3px; font-size: 11px; color: #7A7A85; }
.notice-text { margin-top: 12px; padding: 0 4px; font-size: 11px; color: #7A7A85; line-height: 17px; }

/* 邀请 */
.records-link { padding: 8px 4px 8px 10px; border: 0; background: transparent; color: #FF2C55; font-size: 14px; font-family: inherit; cursor: pointer; }
.invite-inner { padding: 8px 10px 28px; }
.invite-white-card { padding: 22px 18px; border-radius: 14px; background: #ffffff; color: #111111; display: flex; flex-direction: column; align-items: center; }
.ic-app-name { font-size: 18px; font-weight: 700; color: #000000; }
.ic-slogan { margin-top: 6px; font-size: 12px; color: #666666; }
.ic-count { margin-top: 12px; font-size: 14px; color: #FF2C55; font-weight: 600; }
.ic-qr-wrap { width: 188px; height: 188px; margin-top: 14px; background: #ffffff; display: flex; align-items: center; justify-content: center; }
.ic-qr { width: 188px; height: 188px; display: block; }
.ic-qr-fallback { font-size: 12px; color: #999999; }
.ic-code { margin-top: 14px; padding: 4px 10px; border: 0; background: transparent; color: #000000; font-size: 21px; font-weight: 700; letter-spacing: 1px; font-family: inherit; cursor: pointer; }
.ic-code-hint { margin-top: 2px; font-size: 11px; color: #666666; }
.invite-action-row { margin-top: 14px; }
.invite-primary-btn { width: 100%; height: 46px; border: 0; border-radius: 23px; background: #FF2C55; color: #ffffff; font-size: 15px; font-weight: 600; font-family: inherit; cursor: pointer; }
.invitee-card { margin-top: 14px; align-items: stretch; padding: 16px; }
.invitee-title { font-size: 15px; font-weight: 700; color: #111111; }
.invitee-empty { padding: 16px 0 4px; text-align: center; font-size: 12px; color: #777777; }
.invitee-row { display: flex; justify-content: space-between; align-items: center; padding: 10px 0; border-bottom: 1px solid #eeeeee; font-size: 13px; color: #222222; }
.invitee-row:last-child { border-bottom: 0; }
.invitee-time { font-size: 11px; color: #888888; }
.invite-text-block { margin-top: 20px; padding: 0 4px; }
.invite-block-title { font-size: 14px; font-weight: 700; color: #F5F5F7; }
.invite-block-body { margin-top: 8px; font-size: 12px; color: #B8B8C0; line-height: 20px; }

.sheet-mask { position: absolute; inset: 0; z-index: 30; background: rgba(0,0,0,.55); display: flex; align-items: flex-end; }
.sheet { width: 100%; max-height: 82%; background: #1D222C; border-radius: 18px 18px 0 0; border-top: 1px solid #2C3444; box-sizing: border-box; display: flex; flex-direction: column; overflow: hidden; }
.sheet-head { flex: none; height: 50px; padding: 0 16px; display: flex; align-items: center; justify-content: space-between; font-size: 15px; font-weight: 700; color: #F5F5F7; border-bottom: 0.5px solid #2A3140; }
.sheet-close { width: 32px; height: 32px; border: 0; background: transparent; color: #8A8A93; font-size: 24px; line-height: 28px; cursor: pointer; }
.sheet-body { flex: 1; min-height: 0; overflow-y: auto; padding: 14px 16px 22px; box-sizing: border-box; }
.sheet-notice { margin-bottom: 10px; padding: 9px 11px; border-radius: 9px; background: #FF8FA31A; color: #C9CBD3; font-size: 12px; line-height: 18px; }
.balance-tip { margin-bottom: 10px; font-size: 13px; color: #B8B8C0; }
.balance-tip b { color: #FF6B8A; font-size: 16px; }
.amount-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-bottom: 4px; }
.amount-chip, .method-chip { height: 38px; border: 1px solid #2E3646; border-radius: 9px; background: #202530; color: #D9D9E0; font-size: 13px; font-family: inherit; cursor: pointer; }
.amount-chip.active, .method-chip.active { border-color: #FF6B8A; background: #FF6B8A26; color: #FF8FA3; font-weight: 600; }
.method-row { display: flex; flex-wrap: wrap; gap: 8px; }
.method-chip { flex: 1; min-width: 84px; padding: 0 12px; }
.field-label { display: block; margin: 12px 0 6px; font-size: 12px; color: #8A8A93; }
.field-input { width: 100%; height: 42px; padding: 0 12px; border-radius: 9px; border: 1px solid #2E3646; background: #171B24; color: #F5F5F7; font-size: 14px; font-family: inherit; box-sizing: border-box; outline: none; }
.field-input:focus { border-color: #FF6B8A; }
.fee-hint { margin-top: 6px; font-size: 11px; color: #7A7A85; line-height: 16px; }
.qr-upload { display: flex; align-items: center; justify-content: center; min-height: 92px; border: 1px dashed #3A4456; border-radius: 10px; background: #171B24; cursor: pointer; overflow: hidden; }
.qr-placeholder { padding: 12px; font-size: 12px; color: #8A8A93; text-align: center; }
.qr-preview { width: 92px; height: 92px; object-fit: contain; display: block; background: #fff; }
.primary-btn { width: 100%; height: 44px; margin-top: 16px; border: 0; border-radius: 22px; background: #FF6B8A; color: #fff; font-size: 15px; font-weight: 600; font-family: inherit; cursor: pointer; }
.primary-btn:disabled { opacity: .55; }
.log-row { display: flex; align-items: center; padding: 12px 2px; border-bottom: 0.5px solid #252C39; }
.log-row:last-child { border-bottom: 0; }
.order-amount.minus { color: #9AE6B4; }
.reject-text { margin-top: 4px; font-size: 11px; color: #FF8FA3; line-height: 16px; }
.pay-meta { margin-top: 3px; font-size: 11px; color: #A9B4CB; line-height: 16px; word-break: break-all; }
.voucher-row { display: flex; gap: 6px; margin-top: 6px; flex-wrap: wrap; }
.voucher-thumb { width: 52px; height: 52px; object-fit: cover; border-radius: 8px; border: 1px solid rgba(255,255,255,.12); }
.voucher-mask { position: fixed; inset: 0; z-index: 200; background: rgba(0,0,0,.85); display: flex; align-items: center; justify-content: center; padding: 20px; }
.voucher-mask img { max-width: 100%; max-height: 90vh; border-radius: 12px; }

.toast { position: absolute; left: 50%; bottom: 60px; transform: translateX(-50%); z-index: 40; padding: 9px 16px; border-radius: 20px; background: rgba(0, 0, 0, 0.78); color: #fff; font-size: 13px; white-space: nowrap; }
</style>

