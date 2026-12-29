<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { creatorApi } from '@/api'
import SubHeader from '@/components/SubHeader.vue'
import AppIcon from '@/components/AppIcon.vue'

const router = useRouter()
const loading = ref(true)
const submitting = ref(false)
const status = ref(null)
const formVisible = ref(false)
const agreed = ref(false)
const agreementOpen = ref(false)
const toastMsg = ref('')
let toastTimer = null
const form = reactive({ contact: '', intro: '' })
const errorText = ref('')

function toast(msg) {
  toastMsg.value = msg
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toastMsg.value = '' }, 2400)
}

const applied = computed(() => {
  const s = status.value
  if (!s) return false
  return Number(s.applied) === 1 || Number(s.status) >= 0
})
const statusCode = computed(() => Number(status.value?.status ?? -1))
const isApproved = computed(() => statusCode.value === 1)
const isReviewing = computed(() => statusCode.value === 0)
const isRejected = computed(() => statusCode.value === 2)
const remark = computed(() => String(status.value?.remark || '').trim())
const createTime = computed(() => String(status.value?.create_time || ''))

const pillInfo = computed(() => {
  if (isApproved.value) return { text: '已通过', cls: 'gold' }
  if (isRejected.value) return { text: '未通过', cls: 'danger' }
  return { text: '审核中', cls: 'neutral' }
})
const statusMain = computed(() => {
  if (isApproved.value) return '审核已通过，你已成为创作者'
  if (isRejected.value) return '审核未通过，修改资料后可重新申请'
  return '申请审核中，预计 1-3 个工作日，请耐心等待'
})
const statusAction = computed(() => {
  if (isApproved.value) return '进入创作者中心'
  if (isRejected.value) return '重新申请'
  return ''
})

async function loadStatus() {
  loading.value = true
  try {
    status.value = await creatorApi.status()
    if (!applied.value) formVisible.value = true
    if (isRejected.value) {
      form.contact = status.value?.contact || ''
      form.intro = status.value?.intro || ''
    }
  } catch (e) {
    toast(e?.message || '加载失败，请重试')
    formVisible.value = true
  } finally {
    loading.value = false
  }
}

function onStatusAction() {
  if (isApproved.value) { router.replace('/creator'); return }
  if (isRejected.value) {
    formVisible.value = true
    errorText.value = ''
  }
}

async function submit() {
  if (submitting.value) return
  const contact = form.contact.trim()
  const intro = form.intro.trim()
  if (!contact) { errorText.value = '请填写联系方式'; return }
  if (contact.length > 100) { errorText.value = '联系方式不能超过 100 字'; return }
  if (!agreed.value) { errorText.value = '请先阅读并同意《创作者协议》'; return }
  submitting.value = true
  errorText.value = ''
  try {
    await creatorApi.apply({ contact, intro })
    toast('申请已提交，请等待审核')
    formVisible.value = false
    await loadStatus()
  } catch (e) {
    errorText.value = e?.message || '提交失败，请稍后重试'
  } finally {
    submitting.value = false
  }
}

onMounted(loadStatus)
</script>

<template>
  <div class="apply-page">
    <SubHeader title="创作者申请" variant="plain" />

    <div class="apply-scroll">
      <div class="apply-inner">
        <div class="hero-card">
          <div class="hero-top">
            <AppIcon name="ic_cc_v" :size="30" colorful />
            <div class="hero-title-box">
              <div class="hero-title">成为创作者</div>
              <div class="hero-sub">点亮专属标识，让作品被更多人看到</div>
            </div>
          </div>
          <div class="hero-benefits">
            <div class="hero-benefit"><AppIcon name="ic_cc_v" :size="12" colorful /><span>专属创作者标识</span></div>
            <div class="hero-benefit"><AppIcon name="ic_cc_v" :size="12" colorful /><span>作品优先审核</span></div>
            <div class="hero-benefit"><AppIcon name="ic_cc_v" :size="12" colorful /><span>专属活动资格</span></div>
          </div>
          <div class="earn-tip">创作收益筹备中，上线后同步开放</div>
        </div>

        <div v-if="applied && status" class="status-card">
          <div class="status-head">
            <span class="status-pill" :class="pillInfo.cls">{{ pillInfo.text }}</span>
            <span v-if="createTime" class="status-time">提交时间：{{ createTime }}</span>
          </div>
          <div class="status-main">{{ statusMain }}</div>
          <div v-if="remark" class="status-remark">驳回原因：{{ remark }}</div>
          <button v-if="statusAction" class="primary-btn" type="button" @click="onStatusAction">{{ statusAction }}</button>
        </div>

        <template v-if="formVisible">
          <div class="form-card">
            <div class="form-title">{{ isRejected && !submitting ? '重新申请' : '填写申请资料' }}</div>
            <div class="label">联系方式（必填）</div>
            <input v-model="form.contact" class="input" maxlength="100" placeholder="微信 / QQ / 手机号，方便审核联系你" />
            <div class="count">{{ form.contact.length }}/100</div>
            <div class="label intro-label">创作方向与介绍（选填）</div>
            <textarea v-model="form.intro" class="textarea" maxlength="500" placeholder="例如：生活记录 / 舞蹈翻跳，每周更新 3 条，已发布 20 条作品…"></textarea>
            <div class="count">{{ form.intro.length }}/500</div>

            <div class="agree-row">
              <button class="checkbox" :class="{ checked: agreed }" type="button" aria-label="同意创作者协议" @click="agreed = !agreed">
                <svg v-if="agreed" viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8.5l3.2 3.2L13 4.6" /></svg>
              </button>
              <span class="agree-text">我已阅读并同意</span>
              <button class="agree-link" type="button" @click="agreementOpen = true">《创作者协议》</button>
            </div>

            <div v-if="errorText" class="error">{{ errorText }}</div>
            <button class="submit-btn" type="button" :disabled="submitting" @click="submit">{{ submitting ? '提交中…' : '提交申请' }}</button>
            <div class="audit-hint">提交后 1-3 个工作日内完成审核，结果会在 App 内通知你</div>
          </div>

          <div class="steps-card">
            <div class="steps-title">审核流程</div>
            <div class="steps-row">
              <div class="step">①<br />提交申请</div>
              <span class="step-arrow">›</span>
              <div class="step">②<br />平台审核</div>
              <span class="step-arrow">›</span>
              <div class="step">③<br />点亮标识</div>
            </div>
          </div>
        </template>

        <div v-if="loading && !status" class="loading-text">加载中…</div>
      </div>
    </div>

    <div v-if="agreementOpen" class="mask" @click.self="agreementOpen = false">
      <div class="dialog">
        <div class="dialog-title">创作者协议</div>
        <div class="dialog-body">1. 申请资料仅用于创作者审核，平台不会公开你的联系方式；<br />2. 通过审核后需持续发布原创内容，搬运、盗用他人作品将被取消创作者身份；<br />3. 创作者标识、优先审核、活动资格等权益以平台实际开放为准；<br />4. 创作收益规则正在筹备，上线后另行公告；<br />5. 平台有权对违规内容与账号进行处理，最终解释权归平台所有。</div>
        <button class="dialog-btn" type="button" @click="agreementOpen = false; agreed = true">同意并关闭</button>
      </div>
    </div>

    <div v-if="toastMsg" class="toast">{{ toastMsg }}</div>
  </div>
</template>

<style scoped>
.apply-page { position: relative; flex: 1; width: 100%; height: 100%; display: flex; flex-direction: column; background: #171B24; overflow: hidden; color: #F5F5F7; }
.apply-scroll { flex: 1; overflow-y: auto; -webkit-overflow-scrolling: touch; scrollbar-width: none; }
.apply-scroll::-webkit-scrollbar { display: none; }
.apply-inner { padding: 4px 16px 24px; }
.hero-card { padding: 16px 16px 14px; border-radius: 20px; border: 1px solid rgba(255,194,75,.22); background: linear-gradient(135deg, #241A22 0%, #2F1C27 100%); }
.hero-top { display: flex; align-items: center; }
.hero-title-box { margin-left: 10px; min-width: 0; }
.hero-title { font-size: 18px; font-weight: 700; color: #F5F5F7; line-height: 1.25; }
.hero-sub { margin-top: 3px; font-size: 11px; color: #B8B8C0; }
.hero-benefits { display: flex; margin-top: 14px; }
.hero-benefit { flex: 1; min-width: 0; display: flex; align-items: center; gap: 4px; font-size: 10px; color: #B8B8C0; white-space: nowrap; }
.earn-tip { margin-top: 10px; font-size: 10px; color: #FFC24B; }

.status-card, .form-card, .steps-card { margin-top: 12px; padding: 16px; border-radius: 16px; border: 1px solid rgba(255,255,255,.1); background: #1C1C22; }
.status-head { display: flex; align-items: center; justify-content: space-between; }
.status-pill { padding: 3px 9px; border-radius: 999px; font-size: 11px; font-weight: 700; line-height: 1.35; }
.status-pill.gold { background: #FFC24B33; color: #FFC24B; }
.status-pill.danger { background: rgba(255,44,85,.16); color: #FF2C55; }
.status-pill.neutral { background: #FFFFFF1A; color: #B8B8C0; }
.status-time { font-size: 10px; color: #7A7A85; }
.status-main { margin-top: 10px; font-size: 14px; font-weight: 700; color: #F5F5F7; line-height: 1.4; }
.status-remark { margin-top: 6px; font-size: 12px; color: #B8B8C0; line-height: 1.5; }
.primary-btn { width: 100%; height: 40px; margin-top: 14px; border: 0; border-radius: 999px; background: linear-gradient(90deg, #FF2C55 0%, #D91F45 100%); color: #fff; font-size: 13px; font-weight: 700; cursor: pointer; }

.form-title { font-size: 13px; font-weight: 700; color: #F5F5F7; }
.label { margin-top: 14px; font-size: 12px; color: #B8B8C0; }
.intro-label { margin-top: 10px; }
.input, .textarea { width: 100%; border-radius: 12px; border: 1px solid #2C3444; background: #202530; color: #F5F5F7; font-size: 14px; outline: 0; box-sizing: border-box; }
.input { height: 44px; margin-top: 8px; padding: 0 14px; }
.textarea { height: 120px; margin-top: 8px; padding: 14px; resize: none; font-family: inherit; line-height: 1.5; }
.input::placeholder, .textarea::placeholder { color: #7A7A85; }
.count { margin-top: 4px; text-align: right; font-size: 10px; color: #7A7A85; }
.agree-row { display: flex; align-items: center; margin-top: 12px; font-size: 12px; }
.checkbox { width: 16px; height: 16px; padding: 0; border-radius: 4px; border: 1.5px solid #7A7A85; background: transparent; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; flex-shrink: 0; }
.checkbox.checked { background: #FF2C55; border-color: #FF2C55; }
.agree-text { margin-left: 6px; color: #B8B8C0; }
.agree-link { border: 0; padding: 0; background: transparent; color: #FFC24B; font-size: 12px; cursor: pointer; }
.error { margin-top: 10px; font-size: 12px; color: #FF4D6D; text-align: center; }
.submit-btn { width: 100%; height: 46px; margin-top: 16px; border: 0; border-radius: 999px; background: linear-gradient(90deg, #FF2C55 0%, #D91F45 100%); color: #fff; font-size: 15px; font-weight: 700; cursor: pointer; }
.submit-btn:disabled { opacity: .6; }
.audit-hint { margin-top: 10px; text-align: center; font-size: 10px; color: #7A7A85; line-height: 1.4; }

.steps-title { font-size: 13px; font-weight: 700; color: #F5F5F7; }
.steps-row { display: flex; align-items: center; margin-top: 12px; }
.step { flex: 1; text-align: center; font-size: 10px; color: #B8B8C0; line-height: 1.6; }
.step-arrow { font-size: 14px; color: #7A7A85; }
.loading-text { padding: 40px 0; text-align: center; font-size: 13px; color: #B8B8C0; }

.mask { position: absolute; inset: 0; z-index: 90; background: rgba(0,0,0,.6); display: flex; align-items: center; justify-content: center; padding: 24px; }
.dialog { width: 100%; max-width: 330px; padding: 20px 18px 16px; border-radius: 16px; background: #202530; border: 1px solid #2C3444; }
.dialog-title { font-size: 16px; font-weight: 700; color: #F5F5F7; text-align: center; }
.dialog-body { margin-top: 12px; font-size: 12px; color: #B8B8C0; line-height: 1.75; }
.dialog-btn { width: 100%; height: 40px; margin-top: 16px; border: 0; border-radius: 999px; background: linear-gradient(90deg, #FF2C55 0%, #D91F45 100%); color: #fff; font-size: 13px; font-weight: 700; cursor: pointer; }
.toast { position: absolute; left: 50%; bottom: 36px; transform: translateX(-50%); max-width: 80%; padding: 10px 16px; border-radius: 10px; background: rgba(0,0,0,.82); color: #fff; font-size: 13px; z-index: 95; text-align: center; }
</style>
