<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { payApi, rechargeApi, vipApi, coinApi, walletApi } from '@/api'
import { useUserCacheStore } from '@/stores/userCache'
import { useAppStateStore } from '@/stores/appState'
import { useAuthStore } from '@/stores/auth'
import { assetUrl } from '@/utils/request'
import AppIcon from '@/components/AppIcon.vue'
import iconWechat from '@/assets/icons/app/ic_pay_wechat.png'
import iconAlipay from '@/assets/icons/app/ic_pay_alipay.png'

const route = useRoute()
const router = useRouter()
const cache = useUserCacheStore()
const appState = useAppStateStore()
const auth = useAuthStore()

const TAB_VIP = 0
const TAB_COIN = 1
const TAB_RECORDS = 2
const initialTab = () => {
  const q = String(route.query.tab || '').toLowerCase()
  if (q === 'coin' || q === '1') return TAB_COIN
  if (q === 'records' || q === 'orders' || q === '2') return TAB_RECORDS
  return TAB_VIP
}
const tab = ref(initialTab())

/* ---------------- 通用 ---------------- */
const toastMsg = ref('')
let toastTimer = null
function toast(msg) {
  if (!msg) return
  toastMsg.value = msg
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toastMsg.value = '' }, 2200)
}

const dialog = ref(null)
function showInfo(message, title = '提示') {
  dialog.value = { title, message, negative: '', positive: '知道了', action: '' }
}
function closeDialog() { dialog.value = null }
function onDialogPositive() {
  const action = dialog.value?.action
  const orderNo = dialog.value?.orderNo
  dialog.value = null
  if (action === 'cancelOrder') doCancelOrder(orderNo)
}

function parseMoney(v) {
  const n = Number(String(v ?? '').replace(/[^\d.-]/g, ''))
  return Number.isFinite(n) ? n : 0
}
function formatMoney(v) {
  const n = parseMoney(v)
  return Math.max(0, n).toFixed(2)
}
function priceText(v) {
  const n = parseMoney(v)
  if (n <= 0) return String(v ?? '').trim()
  const rounded = Math.round(n * 100) / 100
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2)
}
function priceLabel(plan) {
  const y = String(plan?.price_yuan ?? '').trim()
  if (y !== '') return `¥${priceText(y)}`
  return `${Number(plan?.price_coins) || 0} 金币`
}

/* ---------------- 钱包 / 会员身份 ---------------- */
const wallet = ref(cache.wallet || null)
const walletLoading = ref(false)
async function loadWallet(force = false) {
  if (wallet.value && !force) return
  walletLoading.value = true
  try {
    const w = await walletApi.wallet()
    wallet.value = w || {}
    cache.wallet = wallet.value
    cache.walletLoaded = true
  } catch (_) {
  } finally {
    walletLoading.value = false
  }
}
const vipInfo = computed(() => wallet.value?.vip || {})
const vipEnabled = computed(() => {
  if (!auth.vipEnabled) return false
  const sw = wallet.value?.vip_switch
  return sw === undefined || Number(sw) !== 0
})
const vipValid = computed(() => {
  return vipEnabled.value && !!vipInfo.value?.is_valid && Number(vipInfo.value?.level) > 0
})
const heroTitle = computed(() => {
  if (!vipEnabled.value) return '会员功能暂未开放'
  if (!vipValid.value) return '未开通会员'
  return 'VIP 会员已开通'
})
const heroSub = computed(() => {
  if (!vipEnabled.value) return '金币充值与消费仍可正常使用'
  if (!vipValid.value) return '开通解锁全部专属权益'
  const expire = String(vipInfo.value?.expire_time || '').trim()
  if (expire) return `有效期至 ${expire} · 剩余 ${Number(vipInfo.value?.days_left) || 0} 天`
  return '尊享会员专属权益'
})
const coinBalance = computed(() => Number(wallet.value?.coins) || 0)
const balanceValue = computed(() => parseMoney(wallet.value?.balance))
const balancePayOn = computed(() => Number(wallet.value?.balance_pay_on) === 1)

/* ---------------- 会员 Tab ---------------- */
const plans = ref([])
const topBenefits = ref([])
const vipNotice = ref('')
const selectedPlanId = ref(null)
const vipLoaded = ref(false)
const vipLoading = ref(false)
const vipError = ref('')

const selectedPlan = computed(() => plans.value.find(p => p.id === selectedPlanId.value) || null)
const benefits = computed(() => {
  const own = selectedPlan.value?.benefits
  if (Array.isArray(own) && own.length) return own
  return topBenefits.value
})
const totalText = computed(() => {
  const p = selectedPlan.value
  if (!p) return '总计 ¥0'
  const y = String(p.price_yuan ?? '').trim()
  if (y !== '') return `总计 ¥${priceText(y)}`
  return `${Number(p.price_coins) || 0} 金币`
})

function normalizeBenefit(b) {
  return { id: b.id, icon: benefitIcon(b.icon), title: b.title || '', subtitle: b.subtitle || '' }
}
function benefitIcon(key) {
  const k = String(key || '').trim().toLowerCase().replace(/_/g, '-').replace(/ /g, '')
  const exact = {
    'vip-video': 'ic_benefit_video',
    'vip-hd': 'ic_benefit_vip',
    'vip-community': 'ic_benefit_community',
    'vip-noad': 'ic_benefit_noad',
    'vip-line': 'ic_benefit_line',
    'vip-crown': 'ic_benefit_crown',
    'vip-gift': 'ic_benefit_gift',
    'vip-star': 'ic_benefit_star',
    'vip-download': 'ic_benefit_download',
    'vip-coin': 'ic_benefit_coin',
    'vip-live': 'ic_benefit_live',
    'vip-service': 'ic_benefit_service'
  }
  if (exact[k]) return exact[k]
  const rules = [
    [['video', 'play', 'movie', 'film'], 'ic_benefit_video'],
    [['community', 'social', 'friend', 'group', 'nearby'], 'ic_benefit_community'],
    [['ad', 'noad', 'banner'], 'ic_benefit_noad'],
    [['line', 'speed', 'fast', 'net', 'cdn'], 'ic_benefit_line'],
    [['crown', 'king', 'level'], 'ic_benefit_crown'],
    [['gift', 'present', 'coin', 'bonus'], 'ic_benefit_gift'],
    [['star', 'hot', 'mark'], 'ic_benefit_star'],
    [['vip', 'hd', 'quality', 'high', 'diamond', 'super'], 'ic_benefit_vip']
  ]
  for (const [keys, name] of rules) {
    if (keys.some(x => k.includes(x))) return name
  }
  return 'ic_benefit_default'
}

async function loadVipPlans(force = false) {
  if (vipLoading.value) return
  if (vipLoaded.value && !force) return
  vipLoading.value = true
  vipError.value = ''
  try {
    const data = await vipApi.plans()
    const list = Array.isArray(data?.plans) ? data.plans : []
    plans.value = list.map(p => ({
      ...p,
      id: Number(p.id),
      title: p.title || p.level_name || '',
      subtitle: p.subtitle || '',
      price_yuan: p.price_yuan ?? '',
      origin_yuan: p.origin_yuan ?? '',
      price_coins: Number(p.price_coins) || 0,
      gift_coins: Number(p.gift_coins) || 0,
      badge: String(p.badge || '').trim(),
      cover: assetUrl(p.cover || ''),
      benefits: (Array.isArray(p.benefits) ? p.benefits : []).map(normalizeBenefit)
    }))
    topBenefits.value = (Array.isArray(data?.benefits) ? data.benefits : []).map(normalizeBenefit)
    vipNotice.value = String(data?.notice || '').trim()
    const prev = plans.value.find(p => p.id === selectedPlanId.value)
    if (!prev) {
      const hot = plans.value.find(p => Number(p.is_hot) === 1)
      selectedPlanId.value = (hot || plans.value[0])?.id ?? null
    }
    vipLoaded.value = true
  } catch (e) {
    if (e?.code === 401) return
    vipError.value = e?.message || '加载失败，请稍后重试'
  } finally {
    vipLoading.value = false
  }
}
const noticeText = computed(() => String(vipNotice.value || wallet.value?.vip_notice || '').trim())

/* ---------------- 金币 Tab ---------------- */
const coinPackages = ref([])
const coinNotice = ref('')
const rechargeRate = ref(0)
const selectedPackageId = ref(null)
const coinLoaded = ref(false)
const coinLoading = ref(false)
const coinError = ref('')
const selectedPackage = computed(() => coinPackages.value.find(p => p.id === selectedPackageId.value) || null)

async function loadCoinTab(force = false) {
  if (coinLoading.value) return
  if (coinLoaded.value && !force) return
  coinLoading.value = true
  coinError.value = ''
  try {
    const data = await coinApi.packages()
    const rows = Array.isArray(data?.packages) ? data.packages : []
    coinPackages.value = rows.map(p => ({
      ...p,
      id: Number(p.id),
      coins: Number(p.coins) || 0,
      gift_coins: Number(p.gift_coins) || 0,
      price_yuan: p.price_yuan ?? '',
      badge: String(p.badge || '').trim()
    }))
    coinNotice.value = String(data?.notice || '').trim()
    rechargeRate.value = Math.max(0, Number(data?.rate) || 0)
    if (!coinPackages.value.find(p => p.id === selectedPackageId.value)) {
      selectedPackageId.value = coinPackages.value[0]?.id ?? null
    }
    coinLoaded.value = true
  } catch (e) {
    if (e?.code === 401) return
    coinError.value = e?.message || '加载失败，请稍后重试'
  } finally {
    coinLoading.value = false
  }
}

/* ---------------- 金币明细 ---------------- */
const logsOpen = ref(false)
const logsList = ref([])
const logsLoading = ref(false)
const logsLoadingMore = ref(false)
const logsHasMore = ref(false)
const logsPage = ref(1)
const logsError = ref('')
const logsScroll = ref(null)
const COIN_TYPE_TEXT = {
  admin: '后台调整', recharge: '充值到账', vip: '开通会员', invite: '邀请奖励',
  sign: '签到奖励', consume: '消费', rebate: '邀请返利', refund: '订单退款'
}
function openCoinLogs() {
  logsOpen.value = true
  fetchLogs(true)
}
async function fetchLogs(reset = false) {
  if (!reset && (logsLoadingMore.value || logsLoading.value || !logsHasMore.value)) return
  const page = reset ? 1 : logsPage.value
  if (reset) { logsLoading.value = true; logsList.value = []; logsError.value = ''; logsHasMore.value = true }
  else logsLoadingMore.value = true
  try {
    const data = await coinApi.logs({ page, limit: 20 })
    const rows = Array.isArray(data?.list) ? data.list : []
    const mapped = rows.map(r => ({
      id: r.id,
      typeText: COIN_TYPE_TEXT[r.type] || r.remark || '金币变动',
      remark: r.remark || '',
      amount: Number(r.change_amount) || 0,
      balance: Number(r.balance_after) || 0,
      time: r.create_time || ''
    }))
    logsList.value = reset ? mapped : logsList.value.concat(mapped)
    logsPage.value = (Number(data?.page) || page) + 1
    logsHasMore.value = data?.has_more !== undefined ? !!data.has_more : mapped.length >= 20
  } catch (e) {
    if (reset) logsError.value = e?.message || '加载失败，请稍后重试'
    else toast(e?.message || '加载更多失败')
  } finally {
    logsLoading.value = false
    logsLoadingMore.value = false
  }
}
function onLogsScroll() {
  const el = logsScroll.value
  if (!el) return
  if (el.scrollTop + el.clientHeight >= el.scrollHeight - 80) fetchLogs(false)
}

/* ---------------- 充值记录 Tab ---------------- */
const orders = ref([])
const ordersLoaded = ref(false)
const ordersLoading = ref(false)
const ordersLoadingMore = ref(false)
const ordersError = ref('')
const ordersPage = ref(1)
const ordersHasMore = ref(true)
const ordersScroll = ref(null)
const busyOrderNo = ref('')

function goodsTitle(o) {
  let t = String(o.goods_title || '').trim()
  if (t) {
    if (/^vip/i.test(t)) t = 'VIP' + t.slice(3)
    return t
  }
  if (o.goods_type === 'vip') return 'VIP会员卡'
  return `金币充值 ${Number(o.coins) || 0}`
}
function payTypeLabel(t) {
  const map = { coin: '金币支付', manual: '人工确认', admin: '人工确认', wechat: '微信支付', alipay: '支付宝支付', wxpay: '微信支付', balance: '余额支付' }
  return map[t] || '在线支付'
}
function statusLabel(o) {
  const s = String(o.status_text || '').trim()
  if (s) return s
  const n = Number(o.status)
  return n === 1 ? '已到账' : n === 0 ? '待支付' : '已取消'
}
function normalizeOrder(o) {
  return {
    ...o,
    order_no: String(o.order_no || ''),
    statusNum: Number(o.status) || 0,
    coinsText: `${(Number(o.coins) || 0) + (Number(o.gift_coins) || 0)} 金币`,
    amountText: `¥${o.amount_yuan ?? '0'}`,
    payUrl: assetUrl(o.pay_url || '')
  }
}
async function loadOrders(reset = false) {
  if (!reset && (ordersLoading.value || ordersLoadingMore.value || !ordersHasMore.value)) return
  const page = reset ? 1 : ordersPage.value
  if (reset) {
    ordersLoading.value = true
    ordersError.value = ''
    ordersHasMore.value = true
  } else {
    ordersLoadingMore.value = true
  }
  try {
    const data = await rechargeApi.orders({ page, limit: 20 })
    const rows = Array.isArray(data?.list) ? data.list.map(normalizeOrder) : []
    if (reset) orders.value = rows
    else {
      const seen = new Set(orders.value.map(x => x.id))
      orders.value = orders.value.concat(rows.filter(x => !seen.has(x.id)))
    }
    ordersPage.value = (Number(data?.page) || page) + 1
    ordersHasMore.value = data?.has_more !== undefined ? !!data.has_more : rows.length >= 20
    ordersLoaded.value = true
  } catch (e) {
    if (reset) ordersError.value = e?.message || '加载失败，请稍后重试'
    else toast(e?.message || '加载更多失败')
  } finally {
    ordersLoading.value = false
    ordersLoadingMore.value = false
  }
}
function onOrdersScroll() {
  const el = ordersScroll.value
  if (!el) return
  if (el.scrollTop + el.clientHeight >= el.scrollHeight - 100) loadOrders(false)
}

function requestCancelOrder(o) {
  dialog.value = {
    title: '取消订单',
    message: '确定取消这笔待支付订单吗？',
    negative: '取消',
    positive: '确定',
    action: 'cancelOrder',
    orderNo: o.order_no
  }
}
async function doCancelOrder(orderNo) {
  if (!orderNo) return
  busyOrderNo.value = orderNo
  try {
    await payApi.cancel(orderNo)
    toast('订单已取消')
    loadOrders(true)
  } catch (e) {
    showInfo(e?.message || '取消失败，请稍后重试')
  } finally {
    busyOrderNo.value = ''
  }
}
function goService() {
  if (!appState.kfOpen) {
    toast('客服暂未开放')
    return
  }
  router.push('/service')
}
async function resumePay(order) {
  if (busyOrderNo.value) return
  const no = order.order_no
  if (!no) return
  busyOrderNo.value = no
  let state = null
  try {
    state = await payApi.query(no)
    if (Number(state?.status) === 1) {
      toast('该订单已到账')
      refreshAfterPayment()
      return
    }
    if (Number(state?.status) === 2) {
      showInfo(String(state?.status_text || '').trim() || '该订单已不可支付，请稍后重试')
      loadOrders(true)
      return
    }
    const res = await payApi.resume(no)
    const status = Number(res?.status)
    const payUrl = assetUrl(res?.pay_url || '')
    if (status === 0 && payUrl) {
      pendingPayOrderNo.value = String(res?.order_no || no)
      window.open(payUrl, '_blank', 'noopener,noreferrer')
      toast('已打开支付页面，完成支付后返回本页刷新')
    } else if (status === 1) {
      showInfo('支付成功，已到账')
      refreshAfterPayment()
    } else if (status === 2) {
      showInfo('该订单已不可支付，请稍后重试')
      loadOrders(true)
    } else {
      showInfo(String(res?.status_text || '').trim() || '该订单已不可支付，请稍后重试')
      loadOrders(true)
    }
  } catch (e) {
    showInfo(e?.message || '操作失败，请稍后重试')
  } finally {
    busyOrderNo.value = ''
  }
}

/* ---------------- 支付通道 / 支付弹窗 ---------------- */
const payWays = ref([])
const payWaysLoaded = ref(false)
const payWaysLoading = ref(false)
async function preloadPayWays(force = false) {
  if (payWaysLoading.value) return
  if (payWaysLoaded.value && !force) return
  payWaysLoading.value = true
  try {
    const data = await payApi.ways()
    payWays.value = Array.isArray(data) ? data : (Array.isArray(data?.list) ? data.list : [])
    payWaysLoaded.value = true
    ensureSelectedPayType()
  } catch (_) {
  } finally {
    payWaysLoading.value = false
  }
}
function ensureSelectedPayType() {
  const cur = selectedPayType.value
  const balanceAllowed = paySheet.value.goodsType === 'vip' && balancePayOn.value
  const valid = (cur === 'wxpay' && availableWechat.value)
    || (cur === 'alipay' && availableAlipay.value)
    || (cur === 'balance' && balanceAllowed)
  if (valid) return
  if (availableWechat.value) selectedPayType.value = 'wxpay'
  else if (availableAlipay.value) selectedPayType.value = 'alipay'
  else if (balanceAllowed) selectedPayType.value = 'balance'
  else selectedPayType.value = ''
}

const paySheet = ref({ open: false, goodsType: 'vip', goodsId: 0, price: 0 })
const selectedPayType = ref('')
const paying = ref(false)
const pendingPayOrderNo = ref('')

const availableWechat = computed(() => payWays.value.find(w => w.type === 'wxpay' && Number(w.enabled ?? 1) !== 0) || null)
const availableAlipay = computed(() => payWays.value.find(w => w.type === 'alipay' && Number(w.enabled ?? 1) !== 0) || null)
const hasAnyPayWay = computed(() => !!availableWechat.value || !!availableAlipay.value || (balancePayOn.value && paySheet.value.goodsType === 'vip'))
const balanceInsufficient = computed(() => {
  const p = Number(paySheet.value.price) || 0
  return p > 0 && balanceValue.value < p
})

function openPaySheet(goodsType, goodsId) {
  if (!wallet.value) loadWallet().catch(() => {})
  if (!payWaysLoaded.value && !payWaysLoading.value) preloadPayWays()
  const plan = goodsType === 'vip' ? plans.value.find(p => p.id === goodsId) : coinPackages.value.find(p => p.id === goodsId)
  const price = parseMoney(goodsType === 'vip' ? plan?.price_yuan : plan?.price_yuan)
  paySheet.value = { open: true, goodsType, goodsId, price }
  ensureSelectedPayType()
}
function closePaySheet() { if (!paying.value) paySheet.value.open = false }
function pickPayType(type) { selectedPayType.value = type }

function buyVip() {
  if (!vipEnabled.value) { toast('会员功能暂未开放'); return }
  const plan = selectedPlan.value
  if (!plan) { toast('暂无可开通的会员卡'); return }
  openPaySheet('vip', plan.id)
}
function buyCoin() {
  const pkg = selectedPackage.value
  if (!pkg) { toast('请选择充值档位'); return }
  openPaySheet('coin', pkg.id)
}

async function confirmPay() {
  if (paying.value) return
  const type = selectedPayType.value
  if (!type) { toast('暂无可用支付方式'); return }
  const { goodsType, goodsId } = paySheet.value
  if (type === 'wxpay' || type === 'alipay') await createOnlineOrder(goodsType, goodsId, type)
  else if (type === 'balance') {
    if (goodsType !== 'vip') { toast('余额不能用于购买金币，请选择微信或支付宝'); return }
    await payByBalance(goodsType, goodsId)
  } else toast('暂无可用支付方式')
}

async function createOnlineOrder(goodsType, goodsId, payType) {
  paying.value = true
  try {
    const payload = { goods_type: goodsType, goods_id: goodsId, pay_type: payType }
    if (goodsType === 'vip') payload.plan_id = goodsId
    else payload.package_id = goodsId
    const res = await payApi.create(payload)
    const payUrl = assetUrl(res?.pay_url || '')
    if (!payUrl) { showInfo('下单失败，请稍后重试'); return }
    paySheet.value.open = false
    pendingPayOrderNo.value = String(res?.order_no || '')
    window.open(payUrl, '_blank', 'noopener,noreferrer')
    toast('已打开支付页面，完成支付后返回本页刷新')
  } catch (e) {
    showInfo(e?.message || '下单失败，请稍后重试')
  } finally {
    paying.value = false
  }
}

async function payByBalance(goodsType, goodsId) {
  if (paying.value) return
  if (goodsType !== 'vip') { toast('余额不能用于购买金币，请选择微信或支付宝'); return }
  const plan = plans.value.find(p => p.id === goodsId)
  const price = parseMoney(plan?.price_yuan)
  if (price <= 0) { showInfo('余额支付失败，请稍后重试'); return }
  if (!wallet.value) await loadWallet()
  if (balanceValue.value < price) {
    dialog.value = {
      title: '余额不足',
      message: '余额仅来自创作收益，可用于提现或购买会员，不支持充值余额。',
      negative: '',
      positive: '知道了',
      action: ''
    }
    return
  }
  paying.value = true
  try {
    await vipApi.buy({ plan_id: goodsId, pay_type: 'balance' })
    paySheet.value.open = false
    toast('支付成功')
    await refreshAfterPayment()
  } catch (e) {
    showInfo(e?.message || '余额支付失败，请稍后重试')
  } finally {
    paying.value = false
  }
}

async function refreshAfterPayment() {
  try {
    const w = await walletApi.wallet()
    wallet.value = w || {}
    cache.wallet = wallet.value
    cache.walletLoaded = true
  } catch (_) {
    cache.refreshWallet().catch(() => {})
  }
  if (vipLoaded.value) loadVipPlans(true)
  if (coinLoaded.value) loadCoinTab(true)
  if (ordersLoaded.value) loadOrders(true)
}

/* ---------------- Tab 切换与生命周期 ---------------- */
function selectTab(i) {
  if (i === TAB_VIP && !vipEnabled.value) return
  tab.value = i
  ensureTabLoaded()
}
function ensureTabLoaded() {
  if (!wallet.value) loadWallet()
  if (tab.value === TAB_VIP && vipEnabled.value && !vipLoaded.value && !vipLoading.value) loadVipPlans()
  if (tab.value === TAB_COIN && !coinLoaded.value && !coinLoading.value) loadCoinTab()
  if (tab.value === TAB_RECORDS && !ordersLoaded.value && !ordersLoading.value) loadOrders(true)
}

function goBack() {
  if (window.history.length > 1) router.back()
  else router.push('/profile')
}

function onVisibilityChange() {
  if (document.visibilityState === 'visible' && pendingPayOrderNo.value) {
    pendingPayOrderNo.value = ''
    refreshAfterPayment()
  }
}

watch(() => route.query.tab, () => {
  tab.value = initialTab()
  if (!vipEnabled.value && tab.value === TAB_VIP) tab.value = TAB_COIN
  ensureTabLoaded()
})

watch(vipEnabled, (on) => {
  if (!on && tab.value === TAB_VIP) {
    tab.value = TAB_COIN
    ensureTabLoaded()
  }
})

onMounted(() => {
  if (!vipEnabled.value && tab.value === TAB_VIP) tab.value = TAB_COIN
  ensureTabLoaded()
  preloadPayWays()
  document.addEventListener('visibilitychange', onVisibilityChange)
})
onBeforeUnmount(() => {
  clearTimeout(toastTimer)
  document.removeEventListener('visibilitychange', onVisibilityChange)
})
</script>

<template>
  <div class="vip-page">
    <header class="vip-topbar">
      <button class="back-btn" type="button" aria-label="返回" @click="goBack">
        <AppIcon name="ic_back_chevron" :size="18" color="#312A24" />
      </button>
      <div class="vip-title">{{ vipEnabled ? '会员中心' : '金币中心' }}</div>
      <button v-if="appState.kfOpen" class="help-btn" type="button" @click="goService">客服/帮助</button>
      <span v-else class="help-placeholder" aria-hidden="true"></span>
    </header>

    <section class="vip-hero" :class="{ 'hero-off': !vipEnabled }">
      <div class="hero-label">{{ vipEnabled ? '96 COMMUNITY VIP' : '96 COMMUNITY' }}</div>
      <div class="hero-title">
        <template v-if="!vipEnabled">会员功能<em>暂未开放</em></template>
        <template v-else-if="!vipValid">未开通<em>会员</em></template>
        <template v-else>{{ heroTitle }}</template>
      </div>
      <div class="hero-sub">{{ heroSub }}</div>
      <div v-if="vipEnabled" class="hero-foot">尊享 {{ benefits.length || 9 }} 项专属权益 <span class="hero-chevron">›</span></div>
      <div v-if="vipEnabled" class="medal">
        <AppIcon name="ic_vip_crown" :size="28" color="#FFF8F2" />
      </div>
    </section>

    <div class="seg-wrap">
      <div class="seg-group" :class="{ 'seg-right': tab === TAB_RECORDS, 'seg-two': !vipEnabled }">
        <span class="seg-pill" :class="vipEnabled ? `pos-${tab}` : (tab === TAB_RECORDS ? 'pos-1' : 'pos-0')"></span>
        <button v-if="vipEnabled" class="seg-btn" :class="{ active: tab === TAB_VIP }" type="button" @click="selectTab(TAB_VIP)"><span>会员</span></button>
        <button class="seg-btn" :class="{ active: tab === TAB_COIN }" type="button" @click="selectTab(TAB_COIN)"><span>金币</span></button>
        <button class="seg-btn" :class="{ active: tab === TAB_RECORDS }" type="button" @click="selectTab(TAB_RECORDS)"><span>充值记录</span></button>
      </div>
    </div>

    <div class="vip-panels">
      <!-- 会员 Tab -->
      <div v-show="tab === TAB_VIP && vipEnabled" class="panel">
        <div class="panel-scroll">
          <div class="panel-inner">
            <div v-if="noticeText" class="notice-box">{{ noticeText }}</div>

            <div class="sec-head plans-head">
              <h2>会员套餐</h2>
              <span class="more">共 {{ benefits.length || 9 }} 项专属权益 ›</span>
            </div>

            <div v-if="vipLoading && !plans.length" class="state-box"><span class="two-dots"><i></i><i></i></span></div>
            <div v-else-if="vipError && !plans.length" class="state-box">
              <p>{{ vipError }}</p>
              <button class="retry-btn" type="button" @click="loadVipPlans(true)">重试</button>
            </div>
            <div v-else-if="!plans.length && vipLoaded" class="state-box"><p>暂无可开通的会员卡</p></div>
            <template v-else>
              <div class="plan-scroll">
                <button
                  v-for="p in plans"
                  :key="p.id"
                  class="plan-card"
                  :class="{ selected: p.id === selectedPlanId }"
                  type="button"
                  @click="selectedPlanId = p.id"
                >
                  <img v-if="p.cover" class="plan-cover" :src="p.cover" alt="" />
                  <span v-if="p.badge" class="plan-badge">{{ p.badge }}</span>
                  <span class="plan-title">{{ p.title }}</span>
                  <span class="plan-price" :class="{ 'coin-price': String(p.price_yuan ?? '').trim() === '' }">{{ priceLabel(p) }}</span>
                  <s v-if="parseMoney(p.origin_yuan) > parseMoney(p.price_yuan) && parseMoney(p.origin_yuan) > 0" class="plan-origin">¥{{ priceText(p.origin_yuan) }}</s>
                  <span v-if="p.gift_coins > 0" class="plan-gift">赠 {{ p.gift_coins }} 金币</span>
                </button>
              </div>

              <div v-if="selectedPlan" class="plan-note">
                <span>已选 <b>{{ selectedPlan.title }}</b><template v-if="selectedPlan.subtitle"> · {{ selectedPlan.subtitle }}</template></span>
                <span v-if="selectedPlan.days">{{ selectedPlan.days }} 天</span>
              </div>

              <template v-if="benefits.length">
                <div class="sec-head benefits-head">
                  <h2>专属权益</h2>
                  <span class="more">全部 {{ benefits.length }} 项 ›</span>
                </div>
                <div class="benefits-grid">
                  <div v-for="b in benefits" :key="b.id || b.title" class="benefit-tile">
                    <span class="benefit-ico"><AppIcon :name="b.icon" :size="17" color="#E85B5D" /></span>
                    <div class="benefit-name">{{ b.title }}</div>
                    <div class="benefit-sub">{{ b.subtitle }}</div>
                  </div>
                </div>
              </template>
            </template>
          </div>
        </div>

        <div class="bottom-bar">
          <div class="co-left">
            <div class="co-plan">已选 <b>{{ selectedPlan?.title || '未选择' }}</b><template v-if="selectedPlan?.days"> · {{ selectedPlan.days }} 天</template></div>
            <div class="co-gift">{{ (selectedPlan?.gift_coins || 0) > 0 ? `买即赠 ${selectedPlan.gift_coins} 金币` : totalText }}</div>
          </div>
          <button class="buy-btn" type="button" :disabled="!selectedPlan" @click="buyVip">立即开通{{ selectedPlan ? ' ' + priceLabel(selectedPlan) : '' }}</button>
        </div>
      </div>

      <!-- 金币 Tab -->
      <div v-show="tab === TAB_COIN" class="panel">
        <div class="panel-scroll">
          <div class="panel-inner">
            <div class="coin-balance-card">
              <div class="coin-balance-left">
                <div class="coin-balance-label">当前金币余额</div>
                <div class="coin-balance-line">
                  <span class="coin-balance-num">{{ coinBalance }}</span>
                  <span class="coin-balance-unit">金币</span>
                </div>
              </div>
              <button class="coin-log-btn" type="button" @click="openCoinLogs">消费明细</button>
            </div>

            <div v-if="coinLoading && !coinPackages.length" class="state-box"><span class="two-dots"><i></i><i></i></span></div>
            <div v-else-if="coinError && !coinPackages.length" class="state-box">
              <p>{{ coinError }}</p>
              <button class="retry-btn" type="button" @click="loadCoinTab(true)">重试</button>
            </div>
            <template v-else>
              <div class="sec-head coin-head">
                <h2>选择充值金额</h2>
                <span class="more">充值即时到账</span>
              </div>
              <div v-if="rechargeRate > 0" class="rate-hint">充值比例：1 元 = {{ rechargeRate }} 金币</div>
              <div class="packages-grid">
                <button
                  v-for="p in coinPackages"
                  :key="p.id"
                  class="package-card"
                  :class="{ selected: p.id === selectedPackageId }"
                  type="button"
                  @click="selectedPackageId = p.id"
                >
                  <span v-if="p.id === selectedPackageId" class="pkg-tag pkg-selected-tag">已选</span>
                  <span v-if="p.badge" class="pkg-tag pkg-badge-tag">{{ p.badge }}</span>
                  <span class="pkg-coins">{{ p.coins + p.gift_coins }} 金币</span>
                  <span class="pkg-price">¥{{ priceText(p.price_yuan) }}</span>
                  <span v-if="p.gift_coins > 0" class="pkg-gift">赠 {{ p.gift_coins }}</span>
                </button>
              </div>

              <template v-if="coinNotice">
                <div class="notice-title">支付提醒</div>
                <div class="notice-box pre-line">{{ coinNotice }}</div>
              </template>
            </template>
          </div>
        </div>

        <div class="bottom-bar">
          <div class="co-left">
            <div class="co-plan">{{ selectedPackage ? `已选 ${selectedPackage.coins + selectedPackage.gift_coins} 金币` : '选择充值档位' }}</div>
            <div class="co-gift">选好档位后点击右侧按钮充值</div>
          </div>
          <button class="buy-btn" type="button" :disabled="!selectedPackage" @click="buyCoin">立即充值{{ selectedPackage ? ' ¥' + priceText(selectedPackage.price_yuan) : '' }}</button>
        </div>
      </div>

      <!-- 充值记录 Tab -->
      <div v-show="tab === TAB_RECORDS" class="panel">
        <button v-if="appState.kfOpen" class="records-tip" type="button" @click="goService">支付/到账异常？点击联系在线客服</button>
        <div ref="ordersScroll" class="records-scroll" @scroll.passive="onOrdersScroll">
          <div v-if="ordersLoading && !orders.length" class="state-box"><span class="two-dots"><i></i><i></i></span></div>
          <div v-else-if="ordersError && !orders.length" class="state-box">
            <p>{{ ordersError }}</p>
            <button class="retry-btn" type="button" @click="loadOrders(true)">重试</button>
          </div>
          <div v-else-if="!orders.length && ordersLoaded" class="state-box"><p>暂无充值记录</p></div>
          <div v-else class="orders-list">
            <div v-for="o in orders" :key="o.id || o.order_no" class="order-card">
              <div class="order-head">
                <div class="order-title">{{ goodsTitle(o) }}</div>
                <div class="order-status">{{ statusLabel(o) }} · {{ payTypeLabel(o.pay_type) }}</div>
              </div>
              <div class="order-no">订单号 {{ o.order_no }}</div>
              <div class="order-mid">
                <div class="order-coins">{{ o.coinsText }}</div>
                <div class="order-amount">{{ o.amountText }}</div>
              </div>
              <div class="order-time">{{ o.create_time }}</div>
              <div v-if="o.statusNum === 0" class="order-actions">
                <button v-if="appState.kfOpen" class="order-btn ghost" type="button" :disabled="busyOrderNo === o.order_no" @click="goService">联系客服</button>
                <button class="order-btn ghost" type="button" :disabled="busyOrderNo === o.order_no" @click="requestCancelOrder(o)">取消订单</button>
                <button v-if="o.payUrl" class="order-btn primary" type="button" :disabled="busyOrderNo === o.order_no" @click="resumePay(o)">继续支付</button>
              </div>
            </div>
            <div v-if="ordersLoadingMore" class="list-footer">加载中…</div>
            <div v-else-if="!ordersHasMore && orders.length" class="list-footer">没有更多了</div>
          </div>
        </div>
      </div>
    </div>

    <!-- 支付方式弹窗 -->
    <Teleport to="body">
      <Transition name="fade">
        <div v-if="paySheet.open" class="sheet-mask" @click.self="closePaySheet">
          <Transition name="sheet" appear>
            <section class="pay-sheet" role="dialog" aria-modal="true">
              <div class="pay-handle"></div>
              <h3 class="pay-title">选择支付方式</h3>

              <div v-if="!payWaysLoaded && !payWaysLoading" class="pay-loading">加载支付方式…</div>
              <template v-else>
                <button
                  v-if="availableWechat"
                  class="pay-row"
                  :class="{ selected: selectedPayType === 'wxpay' }"
                  type="button"
                  @click="pickPayType('wxpay')"
                >
                  <img class="pay-icon-img" :src="iconWechat" alt="" />
                  <span class="pay-name">{{ availableWechat.name || '微信支付' }}</span>
                </button>
                <button
                  v-if="availableAlipay"
                  class="pay-row"
                  :class="{ selected: selectedPayType === 'alipay' }"
                  type="button"
                  @click="pickPayType('alipay')"
                >
                  <img class="pay-icon-img" :src="iconAlipay" alt="" />
                  <span class="pay-name">{{ availableAlipay.name || '支付宝支付' }}</span>
                </button>
                <button
                  v-if="balancePayOn && paySheet.goodsType === 'vip'"
                  class="pay-row balance"
                  :class="{ selected: selectedPayType === 'balance' }"
                  type="button"
                  @click="pickPayType('balance')"
                >
                  <span class="balance-pay-icon"><AppIcon name="ic_benefit_coin" :size="18" color="#FFD84D" /></span>
                  <span class="pay-balance-main">
                    <span class="pay-name">余额支付</span>
                    <span class="pay-balance-sub" :class="{ error: balanceInsufficient }">余额 ¥{{ formatMoney(balanceValue) }}</span>
                  </span>
                </button>
                <div v-if="!hasAnyPayWay" class="pay-empty">暂无可用支付方式</div>
              </template>

              <div class="pay-actions">
                <button class="pay-btn cancel" type="button" :disabled="paying" @click="closePaySheet">取消</button>
                <button class="pay-btn confirm" type="button" :disabled="paying || !hasAnyPayWay" @click="confirmPay">
                  {{ paying ? '处理中…' : '确认支付' }}
                </button>
              </div>
            </section>
          </Transition>
        </div>
      </Transition>
    </Teleport>

    <!-- 金币明细弹窗 -->
    <Teleport to="body">
      <Transition name="fade">
        <div v-if="logsOpen" class="sheet-mask" @click.self="logsOpen = false">
          <section class="logs-sheet" role="dialog" aria-modal="true">
            <div class="logs-head">
              <span class="logs-title">金币明细</span>
              <button class="logs-close" type="button" aria-label="关闭" @click="logsOpen = false">×</button>
            </div>
            <div ref="logsScroll" class="logs-scroll" @scroll.passive="onLogsScroll">
              <div v-if="logsLoading" class="state-box"><span class="two-dots"><i></i><i></i></span></div>
              <div v-else-if="logsError" class="state-box">
                <p>{{ logsError }}</p>
                <button class="retry-btn" type="button" @click="fetchLogs(true)">重试</button>
              </div>
              <div v-else-if="!logsList.length" class="state-box"><p>暂无金币记录</p></div>
              <div v-else class="logs-list">
                <div v-for="row in logsList" :key="row.id" class="log-row">
                  <div class="log-main">
                    <div class="log-type">{{ row.typeText }}</div>
                    <div class="log-remark">{{ row.remark || row.time }}</div>
                    <div class="log-time">{{ row.time }}</div>
                  </div>
                  <div class="log-side">
                    <div class="log-amount" :class="{ plus: row.amount >= 0, minus: row.amount < 0 }">{{ row.amount >= 0 ? '+' : '' }}{{ row.amount }}</div>
                    <div class="log-balance">余额 {{ row.balance }}</div>
                  </div>
                </div>
                <div v-if="logsLoadingMore" class="list-footer">加载中…</div>
                <div v-else-if="!logsHasMore" class="list-footer">没有更多了</div>
              </div>
            </div>
          </section>
        </div>
      </Transition>
    </Teleport>

    <!-- 通用弹窗 -->
    <Teleport to="body">
      <Transition name="fade">
        <div v-if="dialog" class="dialog-mask" @click.self="closeDialog">
          <div class="app-dialog" role="dialog" aria-modal="true">
            <h3 class="app-dialog-title">{{ dialog.title }}</h3>
            <p class="app-dialog-message">{{ dialog.message }}</p>
            <div class="app-dialog-actions">
              <button v-if="dialog.negative" class="app-dialog-btn secondary" type="button" @click="closeDialog">{{ dialog.negative }}</button>
              <button class="app-dialog-btn primary" type="button" @click="onDialogPositive">{{ dialog.positive }}</button>
            </div>
          </div>
        </div>
      </Transition>
    </Teleport>

    <Transition name="fade">
      <div v-if="toastMsg" class="toast">{{ toastMsg }}</div>
    </Transition>
  </div>
</template>

<style scoped>
.vip-page {
  position: relative;
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  background: #F7F3EE;
  color: #24201D;
  overflow: hidden;
}
.vip-page::before {
  content: "";
  position: absolute;
  inset: 0;
  pointer-events: none;
  background:
    radial-gradient(280px 220px at 100% 0%, rgba(255,183,166,.34), transparent 68%),
    radial-gradient(240px 220px at -10% 18%, rgba(255,220,190,.42), transparent 70%),
    linear-gradient(180deg, #FBF8F4 0%, #F7F3EE 44%, #F4EFE8 100%);
}
.vip-page::after {
  content: "";
  position: absolute;
  inset: 0;
  pointer-events: none;
  opacity: .38;
  background-image: radial-gradient(rgba(120,95,75,.14) .55px, transparent .65px);
  background-size: 6px 6px;
}

.vip-topbar {
  position: relative;
  z-index: 2;
  flex-shrink: 0;
  height: 54px;
  padding: 12px 16px 0;
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
}
.back-btn {
  justify-self: start;
  width: 32px;
  height: 32px;
  padding: 0;
  border-radius: 50%;
  border: 1px solid rgba(48,35,25,.07);
  background: rgba(255,255,255,.86);
  box-shadow: 0 3px 10px rgba(80,55,35,.06);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
.vip-title {
  font-size: 16px;
  font-weight: 600;
  letter-spacing: .4px;
  color: #241F1B;
  white-space: nowrap;
}
.help-btn {
  justify-self: end;
  height: 32px;
  padding: 0;
  border: 0;
  background: transparent;
  color: #8B7B6E;
  font-size: 12px;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
.help-placeholder {
  justify-self: end;
  width: 1px;
  height: 1px;
}

.vip-hero {
  position: relative;
  z-index: 1;
  flex-shrink: 0;
  height: 156px;
  margin: 8px 16px 0;
  padding: 18px 20px;
  border-radius: 22px;
  overflow: hidden;
  background: linear-gradient(135deg, rgba(255,255,255,.96) 0%, rgba(255,248,241,.94) 58%, rgba(255,237,228,.95) 100%);
  border: 1px solid rgba(231,211,194,.9);
  box-shadow: 0 12px 30px rgba(107,73,45,.09), inset 0 1px 0 #fff;
}
.vip-hero::before {
  content: "";
  position: absolute;
  right: -48px;
  top: -58px;
  width: 158px;
  height: 158px;
  border-radius: 50%;
  background: linear-gradient(145deg, rgba(255,179,161,.42), rgba(255,226,193,.16));
  border: 1px solid rgba(255,255,255,.72);
  pointer-events: none;
}
.vip-hero::after {
  content: "";
  position: absolute;
  right: 34px;
  bottom: -52px;
  width: 122px;
  height: 122px;
  border-radius: 50%;
  border: 1px solid rgba(227,176,143,.22);
  pointer-events: none;
}
.hero-label {
  position: relative;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 1.5px;
  color: #CF6B58;
}
.hero-label::before {
  content: "";
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: #F26A68;
  box-shadow: 0 0 0 3px rgba(242,106,104,.12);
}
.hero-title {
  position: relative;
  z-index: 1;
  margin-top: 12px;
  max-width: 242px;
  font-size: 23px;
  font-weight: 700;
  line-height: 1.15;
  letter-spacing: .2px;
  color: #231E1A;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.hero-title em {
  font-style: normal;
  color: #DB5A56;
}
.hero-sub {
  position: relative;
  z-index: 1;
  margin-top: 8px;
  max-width: 242px;
  font-size: 12px;
  color: #8B7C70;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.hero-foot {
  position: absolute;
  left: 20px;
  bottom: 16px;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 10px;
  font-weight: 500;
  color: #B86A5C;
}
.hero-chevron {
  font-size: 14px;
  line-height: 1;
  margin-top: -1px;
  color: #CC8176;
}
.medal {
  position: absolute;
  right: 19px;
  top: 50%;
  z-index: 1;
  width: 62px;
  height: 62px;
  border-radius: 20px;
  transform: translateY(-50%) rotate(-4deg);
  background: linear-gradient(145deg, #FF947F 0%, #F0585D 55%, #DB3D52 100%);
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 10px 22px rgba(230,77,82,.26), inset 0 1px 0 rgba(255,255,255,.42);
}
.medal::before {
  content: "";
  position: absolute;
  inset: 5px;
  border-radius: 15px;
  border: 1px solid rgba(255,255,255,.28);
}
.medal :deep(.app-icon) {
  transform: rotate(4deg);
}

.seg-wrap {
  position: relative;
  z-index: 1;
  flex-shrink: 0;
  padding: 14px 16px 0;
}
.seg-group {
  position: relative;
  display: flex;
  height: 42px;
  padding: 4px;
  border-radius: 14px;
  background: #FFFFFF;
  border: 1px solid rgba(58,40,25,.06);
  box-shadow: 0 5px 16px rgba(90,60,35,.06);
}
.seg-pill {
  position: absolute;
  left: 4px;
  top: 4px;
  bottom: 4px;
  width: calc((100% - 8px) / 3);
  border-radius: 10px;
  background: #24201C;
  box-shadow: 0 4px 10px rgba(36,32,28,.20);
  transition: transform .25s cubic-bezier(.22,.61,.36,1);
}
.seg-pill.pos-0 { transform: translateX(0); }
.seg-pill.pos-1 { transform: translateX(100%); }
.seg-pill.pos-2 { transform: translateX(200%); }
.seg-group.seg-two .seg-pill {
  width: calc((100% - 8px) / 2);
}
.seg-btn {
  position: relative;
  z-index: 1;
  flex: 1;
  min-width: 0;
  padding: 0;
  border: 0;
  background: transparent;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #9B8D81;
  font-size: 13px;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
.seg-btn.active {
  color: #FFFFFF;
  font-weight: 600;
}

.vip-panels {
  position: relative;
  z-index: 1;
  flex: 1;
  min-height: 0;
  margin-top: 0;
}
.panel {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  min-height: 0;
}
.panel-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: none;
}
.panel-scroll::-webkit-scrollbar { display: none; }
.panel-inner {
  padding: 14px 16px 20px;
}

.notice-box {
  padding: 12px;
  border-radius: 14px;
  background: rgba(255,255,255,.78);
  border: 1px solid rgba(231,218,205,.9);
  color: #8D7E71;
  font-size: 11.5px;
  line-height: 1.6;
}
.notice-box.pre-line { white-space: pre-line; }
.panel-inner > .notice-box { margin-bottom: 12px; }

.sec-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
}
.sec-head h2 {
  margin: 0;
  font-size: 15px;
  font-weight: 700;
  color: #24201C;
  letter-spacing: .1px;
}
.sec-head .more {
  font-size: 11px;
  color: #B4685A;
  white-space: nowrap;
}
.plans-head { margin-top: 0; }
.benefits-head { margin-top: 14px; }
.coin-head { margin-top: 18px; }
.rate-hint {
  margin-top: 8px;
  padding: 8px 12px;
  border-radius: 10px;
  background: #FFF6E9;
  color: #A66A2C;
  font-size: 12px;
  line-height: 18px;
}

.state-box {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14px;
  padding: 36px 20px;
  color: #9B8D81;
  font-size: 13px;
  text-align: center;
}
.state-box p { margin: 0; }
.two-dots { display: inline-flex; align-items: center; gap: 6px; }
.two-dots i {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #F26A68;
  animation: bounce 1s infinite ease-in-out;
}
.two-dots i:first-child {
  background: #F0B06C;
  animation-delay: -.15s;
}
@keyframes bounce {
  0%, 100% { transform: translateY(-4px); opacity: .5; }
  50% { transform: translateY(4px); opacity: 1; }
}
.retry-btn {
  min-width: 92px;
  height: 38px;
  padding: 0 24px;
  border-radius: 19px;
  border: 1px solid #E7DACD;
  background: #FFFFFF;
  color: #5C5148;
  font-size: 13px;
  cursor: pointer;
}

.plan-scroll {
  display: flex;
  gap: 8px;
  overflow-x: auto;
  padding-top: 10px;
  padding-bottom: 2px;
  scrollbar-width: none;
  -webkit-overflow-scrolling: touch;
}
.plan-scroll::-webkit-scrollbar { display: none; }
.plan-card {
  position: relative;
  flex: 0 0 calc((100% - 16px) / 3);
  width: calc((100% - 16px) / 3);
  height: 112px;
  padding: 13px 10px 10px 11px;
  border-radius: 16px;
  border: 1px solid #EDE4DA;
  background: rgba(255,255,255,.88);
  box-shadow: 0 4px 12px rgba(96,66,40,.035);
  color: #2B2520;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  text-align: left;
  overflow: hidden;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
.plan-card.selected {
  border-color: #F26A68;
  background: linear-gradient(165deg, #FFFFFF 0%, #FFF8F5 58%, #FFEFEB 100%);
  box-shadow: 0 9px 22px rgba(235,89,89,.16), inset 0 0 0 1px #F26A68;
}
.plan-cover {
  position: absolute;
  inset: 0;
  z-index: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.plan-badge {
  position: absolute;
  top: 0;
  right: 0;
  z-index: 2;
  max-width: calc(100% - 6px);
  padding: 0 8px;
  line-height: 18px;
  border-radius: 0 14px 0 10px;
  background: linear-gradient(135deg, #FF8B78, #EF4F5B);
  color: #FFFFFF;
  font-size: 9px;
  font-weight: 700;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.plan-card:not(.selected) .plan-badge {
  background: #F4EDE6;
  color: #A39284;
  font-weight: 500;
}
.plan-title, .plan-price, .plan-origin, .plan-gift {
  position: relative;
  z-index: 1;
}
.plan-title {
  margin-top: 3px;
  max-width: 100%;
  font-size: 12px;
  color: #9A8B7E;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.plan-card.selected .plan-title {
  color: #C46054;
  font-weight: 500;
}
.plan-price {
  margin-top: 8px;
  font-family: "Bahnschrift", "DIN Alternate", "Microsoft YaHei", sans-serif;
  font-size: 25px;
  font-weight: 700;
  line-height: 1;
  letter-spacing: -.4px;
  color: #2B2520;
  white-space: nowrap;
}
.plan-card.selected .plan-price { color: #E44C55; }
.plan-price.coin-price {
  font-size: 15px;
  letter-spacing: 0;
}
.plan-origin {
  margin-top: 4px;
  font-size: 10px;
  line-height: 12px;
  color: #C2B6AA;
}
.plan-gift {
  display: inline-block;
  margin-top: 5px;
  padding: 0 6px;
  border-radius: 6px;
  background: #F5EFE8;
  color: #A48F7D;
  font-size: 9px;
  line-height: 16px;
  white-space: nowrap;
}
.plan-card.selected .plan-gift {
  color: #D85D57;
  background: #FFE9E4;
}
.plan-note {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 8px;
  font-size: 10px;
  line-height: 16px;
  color: #A09284;
}
.plan-note span:first-child {
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.plan-note b {
  color: #D45E57;
  font-weight: 500;
}
.plan-note span:last-child { flex-shrink: 0; }

.benefits-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  margin-top: 8px;
}
.benefit-tile {
  height: 70px;
  padding: 5px 3px 4px;
  border-radius: 15px;
  background: rgba(255,255,255,.78);
  border: 1px solid rgba(231,218,205,.72);
  box-shadow: 0 4px 12px rgba(96,66,40,.03);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
}
.benefit-ico {
  width: 26px;
  height: 26px;
  margin-bottom: 4px;
  border-radius: 9px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #E85B5D;
  background: linear-gradient(145deg, #FFF1EC, #FFE3DD);
  border: 1px solid rgba(243,123,116,.16);
}
.benefit-tile:nth-child(3n+2) .benefit-ico {
  background: linear-gradient(145deg, #FFF6E8, #FFECCE);
  border-color: rgba(224,155,86,.17);
}
.benefit-tile:nth-child(3n) .benefit-ico {
  background: linear-gradient(145deg, #FFF0F4, #FFE0E9);
  border-color: rgba(224,111,143,.15);
}
.benefit-name {
  width: 100%;
  font-size: 11px;
  font-weight: 600;
  line-height: 1.2;
  color: #342D27;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.benefit-sub {
  width: 100%;
  margin-top: 3px;
  font-size: 9px;
  line-height: 1.25;
  color: #A19386;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.bottom-bar {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 78px;
  padding: 11px 16px 14px;
  background: rgba(255,252,248,.92);
  border-top: 1px solid rgba(92,62,38,.075);
  backdrop-filter: blur(18px);
  box-shadow: 0 -8px 24px rgba(93,62,38,.055);
}
.co-left { flex: 1; min-width: 0; }
.co-plan {
  font-size: 12px;
  line-height: 1.35;
  color: #8D7E71;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.co-plan b { color: #2A241F; font-weight: 700; }
.co-gift {
  margin-top: 3px;
  font-size: 10px;
  line-height: 1.35;
  color: #D15F58;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.buy-btn {
  flex-shrink: 0;
  min-width: 142px;
  height: 46px;
  padding: 0 22px;
  border-radius: 23px;
  border: 0;
  background: linear-gradient(135deg, #FF8375 0%, #F0525C 55%, #E33F52 100%);
  color: #FFFFFF;
  font-size: 15px;
  font-weight: 700;
  white-space: nowrap;
  cursor: pointer;
  box-shadow: 0 8px 20px rgba(232,76,85,.29), inset 0 1px 0 rgba(255,255,255,.36);
  -webkit-tap-highlight-color: transparent;
}
.buy-btn:disabled {
  opacity: .45;
  cursor: not-allowed;
  box-shadow: none;
}

.coin-balance-card {
  position: relative;
  overflow: hidden;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 18px;
  border-radius: 20px;
  background: linear-gradient(135deg, #FFE8DF 0%, #FFF6EF 50%, #FFE0D2 100%);
  border: 1px solid rgba(231,211,194,.9);
  box-shadow: 0 10px 26px rgba(107,73,45,.08), inset 0 1px 0 #fff;
}
.coin-balance-card::before {
  content: "";
  position: absolute;
  right: -36px;
  top: -52px;
  width: 150px;
  height: 150px;
  border-radius: 50%;
  border: 1px solid rgba(226,123,109,.14);
  box-shadow: 0 0 0 18px rgba(246,138,120,.05);
  pointer-events: none;
}
.coin-balance-left {
  position: relative;
  z-index: 1;
  flex: 1;
  min-width: 0;
}
.coin-balance-label {
  font-size: 12px;
  color: #A26F5F;
}
.coin-balance-line {
  display: flex;
  align-items: flex-end;
  gap: 4px;
  margin-top: 4px;
}
.coin-balance-num {
  font-family: "Bahnschrift", "DIN Alternate", "Microsoft YaHei", sans-serif;
  font-size: 32px;
  font-weight: 700;
  line-height: 1;
  letter-spacing: -.5px;
  color: #D94B50;
}
.coin-balance-unit {
  margin-bottom: 3px;
  font-size: 12px;
  color: #9B7568;
}
.coin-log-btn {
  position: relative;
  z-index: 1;
  flex-shrink: 0;
  height: 36px;
  padding: 0 14px;
  border-radius: 18px;
  border: 1px solid rgba(226,123,109,.25);
  background: rgba(255,255,255,.8);
  color: #B45A50;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  box-shadow: 0 3px 10px rgba(180,90,80,.06);
}
.packages-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  margin-top: 8px;
}
.package-card {
  position: relative;
  height: 104px;
  padding: 22px 6px 8px;
  border-radius: 15px;
  border: 1px solid #EDE4DA;
  background: rgba(255,255,255,.88);
  box-shadow: 0 4px 12px rgba(96,66,40,.035);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  color: #342D27;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
.package-card.selected {
  border-color: #F26A68;
  background: linear-gradient(165deg, #FFFFFF 0%, #FFF8F5 58%, #FFEFEB 100%);
  box-shadow: 0 9px 22px rgba(235,89,89,.14), inset 0 0 0 1px #F26A68;
}
.pkg-tag {
  position: absolute;
  top: 5px;
  padding: 1px 6px;
  border-radius: 8px;
  background: linear-gradient(135deg, #FF8B78, #EF4F5B);
  color: #FFFFFF;
  font-size: 9px;
  font-weight: 700;
  line-height: 14px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.pkg-selected-tag { left: 6px; max-width: calc(40% - 6px); }
.pkg-badge-tag { right: 6px; max-width: calc(100% - 12px); }
.package-card.selected .pkg-badge-tag { max-width: calc(60% - 6px); }
.package-card:not(.selected) .pkg-badge-tag {
  background: #F4EDE6;
  color: #A39284;
  font-weight: 500;
}
.pkg-coins {
  max-width: 100%;
  font-size: 15px;
  font-weight: 700;
  color: #342D27;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.pkg-price {
  margin-top: 6px;
  font-family: "Bahnschrift", "DIN Alternate", "Microsoft YaHei", sans-serif;
  font-size: 16px;
  font-weight: 700;
  line-height: 1;
  color: #E44C55;
  white-space: nowrap;
}
.pkg-gift {
  margin-top: 4px;
  font-size: 9px;
  font-weight: 600;
  line-height: 12px;
  color: #D85D57;
  white-space: nowrap;
}
.package-card:not(.selected) .pkg-gift { color: #A48F7D; }
.notice-title {
  margin-top: 18px;
  font-size: 15px;
  font-weight: 700;
  color: #24201C;
}
.notice-title + .notice-box { margin-top: 8px; }

.records-tip {
  flex-shrink: 0;
  padding: 10px 16px 6px;
  border: 0;
  background: transparent;
  color: #B4685A;
  font-size: 12px;
  text-align: center;
  cursor: pointer;
}
.records-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 8px 16px 20px;
  scrollbar-width: none;
}
.records-scroll::-webkit-scrollbar { display: none; }
.orders-list { padding-top: 4px; }
.order-card {
  margin-top: 10px;
  padding: 14px;
  border-radius: 16px;
  background: rgba(255,255,255,.9);
  border: 1px solid #EDE4DA;
  box-shadow: 0 4px 14px rgba(96,66,40,.04);
}
.order-card:first-child { margin-top: 0; }
.order-head { display: flex; align-items: center; gap: 10px; }
.order-title {
  flex: 1;
  min-width: 0;
  font-size: 15px;
  font-weight: 700;
  color: #2B2520;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.order-status { flex-shrink: 0; font-size: 12px; color: #D85D57; }
.order-no {
  margin-top: 6px;
  font-size: 11px;
  color: #B3A79B;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.order-mid { margin-top: 10px; display: flex; align-items: center; gap: 10px; }
.order-coins {
  flex: 1;
  min-width: 0;
  font-size: 12px;
  color: #9B8D81;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.order-amount {
  font-family: "Bahnschrift", "DIN Alternate", "Microsoft YaHei", sans-serif;
  font-size: 16px;
  font-weight: 700;
  color: #2B2520;
}
.order-time { margin-top: 6px; font-size: 11px; color: #B3A79B; }
.order-actions {
  margin-top: 12px;
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  flex-wrap: wrap;
}
.order-btn {
  height: 34px;
  padding: 0 14px;
  border-radius: 17px;
  border: 1px solid #E7DACD;
  background: #FFFFFF;
  font-size: 12px;
  cursor: pointer;
}
.order-btn.ghost { color: #8D7E71; }
.order-btn.ghost:last-of-type { color: #5C5148; }
.order-btn.primary {
  padding: 0 16px;
  border: 0;
  background: linear-gradient(135deg, #FF8375, #F0525C 55%, #E33F52);
  color: #FFFFFF;
  font-weight: 700;
  box-shadow: 0 4px 12px rgba(232,76,85,.2);
}
.order-btn:disabled { opacity: .5; cursor: not-allowed; }
.list-footer {
  text-align: center;
  padding: 14px 0 4px;
  font-size: 12px;
  color: #B3A79B;
}
</style>

<style>
/* 弹层全局样式（Teleport 到 body） */
.sheet-mask, .dialog-mask {
  position: fixed;
  inset: 0;
  z-index: 900;
  background: rgba(35,25,18,.42);
  backdrop-filter: blur(2px);
  display: flex;
  align-items: flex-end;
  justify-content: center;
}
.sheet-mask { padding: 0; }
.pay-sheet {
  width: 100%;
  max-width: 500px;
  background: #FFFBF7;
  border-radius: 24px 24px 0 0;
  padding: 18px 16px calc(18px + env(safe-area-inset-bottom, 0px));
  box-shadow: 0 -12px 36px rgba(80,50,30,.16);
}
.pay-handle {
  width: 36px;
  height: 4px;
  border-radius: 2px;
  background: #E5D8CC;
  margin: 0 auto;
}
.pay-title {
  margin: 14px 0 0;
  text-align: center;
  font-size: 18px;
  font-weight: 700;
  color: #2B2520;
}
.pay-loading {
  padding: 24px 0 8px;
  text-align: center;
  font-size: 14px;
  color: #9B8D81;
}
.pay-row {
  width: 100%;
  min-height: 56px;
  margin-top: 10px;
  padding: 13px 14px;
  border-radius: 14px;
  background: #FFFFFF;
  border: 1px solid #EDE4DA;
  box-shadow: 0 3px 10px rgba(96,66,40,.03);
  display: flex;
  align-items: center;
  gap: 12px;
  color: #342D27;
  cursor: pointer;
  text-align: left;
}
.pay-row.selected {
  border-color: #F26A68;
  background: #FFF7F5;
  box-shadow: inset 0 0 0 1px #F26A68;
}
.pay-icon-img { width: 30px; height: 30px; object-fit: contain; flex-shrink: 0; }
.pay-name { font-size: 15px; color: #342D27; }
.balance-pay-icon {
  width: 30px;
  height: 30px;
  border-radius: 15px;
  flex-shrink: 0;
  background: #FFF3E5;
  border: 1px solid #FFE0B8;
  display: flex;
  align-items: center;
  justify-content: center;
}
.pay-balance-main { display: flex; flex-direction: column; gap: 2px; }
.pay-balance-sub { font-size: 11px; color: #A19386; }
.pay-balance-sub.error { color: #E24B52; }
.pay-empty { margin-top: 16px; text-align: center; font-size: 14px; color: #9B8D81; }
.pay-actions { display: flex; gap: 12px; margin-top: 18px; }
.pay-btn { flex: 1; height: 48px; border-radius: 24px; font-size: 15px; font-weight: 700; cursor: pointer; }
.pay-btn.cancel { background: #FFFFFF; border: 1px solid #E7DACD; color: #8D7E71; }
.pay-btn.confirm {
  border: 0;
  background: linear-gradient(135deg, #FF8375 0%, #F0525C 55%, #E33F52 100%);
  color: #FFFFFF;
  box-shadow: 0 8px 18px rgba(232,76,85,.24);
}
.pay-btn:disabled { opacity: .45; cursor: not-allowed; box-shadow: none; }
.balance-amounts {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
  margin-top: 14px;
}
.balance-amt {
  height: 46px;
  border-radius: 12px;
  border: 1px solid #EDE4DA;
  background: #FFFFFF;
  color: #5C5148;
  font-size: 15px;
  font-weight: 700;
  cursor: pointer;
}
.balance-amt.selected {
  border-color: #F26A68;
  background: #FFF7F5;
  box-shadow: inset 0 0 0 1px #F26A68;
  color: #E44C55;
}
.balance-input {
  width: 100%;
  height: 46px;
  margin-top: 10px;
  padding: 0 14px;
  border-radius: 12px;
  border: 1px solid #EDE4DA;
  background: #FFFFFF;
  color: #2B2520;
  font-size: 14px;
  outline: none;
}
.balance-input:focus {
  border-color: #F26A68;
  box-shadow: 0 0 0 3px rgba(242,106,104,.10);
}
.balance-input::placeholder { color: #B3A79B; }
.balance-way-list { margin-top: 2px; }
.logs-sheet {
  width: 100%;
  max-width: 500px;
  height: min(72dvh, 640px);
  background: #FFFBF7;
  border-radius: 24px 24px 0 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  box-shadow: 0 -12px 36px rgba(80,50,30,.16);
}
.logs-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px;
  border-bottom: 1px solid #F0E6DC;
}
.logs-title { font-size: 16px; font-weight: 700; color: #2B2520; }
.logs-close {
  width: 32px;
  height: 32px;
  border: 0;
  border-radius: 50%;
  background: #F5EFE8;
  color: #8D7E71;
  font-size: 20px;
  line-height: 1;
  cursor: pointer;
}
.logs-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 4px 16px 16px;
  scrollbar-width: none;
}
.logs-scroll::-webkit-scrollbar { display: none; }
.log-row { display: flex; gap: 12px; padding: 12px 0; border-bottom: 1px solid #F2EAE1; }
.log-main { flex: 1; min-width: 0; }
.log-type { font-size: 14px; font-weight: 600; color: #342D27; }
.log-remark {
  margin-top: 3px;
  font-size: 12px;
  color: #9B8D81;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.log-time { margin-top: 3px; font-size: 11px; color: #B3A79B; }
.log-side { flex-shrink: 0; text-align: right; }
.log-amount {
  font-family: "Bahnschrift", "DIN Alternate", "Microsoft YaHei", sans-serif;
  font-size: 15px;
  font-weight: 700;
}
.log-amount.plus { color: #E44C55; }
.log-amount.minus { color: #8D7E71; }
.log-balance { margin-top: 3px; font-size: 11px; color: #B3A79B; }

.dialog-mask { align-items: center; padding: 0 32px; z-index: 1000; }
.app-dialog {
  width: 100%;
  max-width: 320px;
  background: #FFFBF7;
  border-radius: 22px;
  padding: 22px 20px 18px;
  text-align: center;
  box-shadow: 0 18px 48px rgba(60,35,20,.22);
}
.app-dialog-title { margin: 0; font-size: 17px; font-weight: 700; color: #2B2520; }
.app-dialog-message { margin: 12px 0 0; font-size: 14px; line-height: 1.6; color: #8D7E71; }
.app-dialog-actions { display: flex; gap: 10px; margin-top: 20px; }
.app-dialog-btn { flex: 1; height: 42px; border-radius: 21px; font-size: 14px; cursor: pointer; }
.app-dialog-btn.secondary { background: #FFFFFF; border: 1px solid #E7DACD; color: #8D7E71; }
.app-dialog-btn.primary {
  border: 0;
  background: linear-gradient(135deg, #FF8375, #F0525C 55%, #E33F52);
  color: #FFFFFF;
  font-weight: 700;
  box-shadow: 0 6px 14px rgba(232,76,85,.2);
}
.toast {
  position: fixed;
  left: 50%;
  bottom: 96px;
  transform: translateX(-50%);
  z-index: 1100;
  max-width: 80vw;
  padding: 10px 18px;
  border-radius: 20px;
  background: rgba(36,32,28,.86);
  color: #FFFFFF;
  font-size: 13px;
  text-align: center;
}
.fade-enter-active, .fade-leave-active { transition: opacity .18s; }
.fade-enter-from, .fade-leave-to { opacity: 0; }
.sheet-enter-active, .sheet-leave-active { transition: transform .22s ease; }
.sheet-enter-from, .sheet-leave-to { transform: translateY(100%); }
</style>