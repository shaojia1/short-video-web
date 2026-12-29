<script setup>
import { computed, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import SubHeader from '@/components/SubHeader.vue'

const route = useRoute()
const auth = useAuthStore()
const isPrivacy = computed(() => route.name === 'privacy-policy')
const title = computed(() => isPrivacy.value ? '隐私政策' : '用户协议')

const USER_TEXT = `欢迎使用短视频 App（以下简称「本应用」）。在使用本应用前，请仔细阅读并同意本协议。

一、协议的接受
1. 你下载、安装、启动或以任何方式使用本应用，即表示你已阅读、理解并同意本协议全部内容。
2. 若你不同意本协议的任何条款，请立即停止使用本应用。

二、账号与安全
1. 你需要使用账号与密码等有效信息注册，并保证所提供信息的真实、准确、完整。
2. 你应对账号下的全部行为负责，请妥善保管账号与密码，不要向他人出借、转让或共享。
3. 如发现账号被他人非法使用，请立即联系我们；我们会在核实后协助处理。

三、使用规范
1. 你承诺不利用本应用制作、上传、发布、传播任何违反法律法规或公序良俗的内容，包括但不限于：
   · 反对宪法所确定的基本原则的内容；
   · 危害国家安全、泄露国家秘密、颠覆国家政权、破坏国家统一的内容；
   · 煽动民族仇恨、民族歧视，破坏民族团结的内容；
   · 散布谣言、虚假信息，扰乱经济秩序和社会秩序的内容；
   · 淫秽、色情、赌博、暴力、凶杀、恐怖或者教唆犯罪的内容；
   · 侮辱、诽谤他人，侵害他人名誉权、肖像权、知识产权、隐私权等合法权益的内容；
   · 含有病毒、木马、爬虫等恶意程序或干扰本应用正常运行的内容。
2. 你不得使用任何外挂、自动化脚本、批量注册等不正当手段干扰本应用的正常运营。
3. 你不得对本应用进行反向工程、反编译、拆解，或以其他方式获取源代码及核心逻辑。

四、内容与知识产权
1. 本应用的界面设计、图标、文字、程序代码等知识产权归我们或相关权利人所有。
2. 你上传、发布的内容，你保留相应权利；同时你授予我们在本应用内展示、分发该内容的非独占许可。
3. 若你认为本应用中的内容侵犯了你的合法权益，请通过客服渠道提供权属证明，我们会依法处理。

五、虚拟权益与付费
1. 会员、金币等虚拟权益仅在本应用内有效，不可兑换现金，不可转让。
2. 通过合法渠道支付的费用，除法律另有规定或我们另有说明外，不予退还。
3. 如遇支付异常、订单未到账等问题，请及时联系客服，我们会尽快核查处理。

六、服务的变更与中断
1. 我们可能根据运营需要调整、暂停或终止部分或全部功能，并将以应用内公告等方式告知。
2. 因不可抗力、网络故障、第三方服务调整等导致的服务中断，我们不承担相应责任，但会尽力恢复。

七、违约与责任
1. 若你违反本协议，我们有权视情节采取警告、限制功能、删除内容、封禁账号等措施。
2. 因你违反本协议给我们或第三方造成损失的，你应当承担相应的赔偿责任。

八、协议的更新
1. 我们可能适时修订本协议，修订后的协议将在本页面公布。
2. 修订后你继续使用本应用，即视为你接受修订后的协议。

九、联系我们
如对本协议有任何疑问、意见或建议，欢迎通过「设置 - 关于」中的客服信息与我们联系。`

const PRIVACY_TEXT = `本隐私政策说明我们如何收集、使用、存储和保护你的个人信息。我们非常重视你的隐私，并会严格按照法律法规的要求处理你的信息。

一、我们收集哪些信息
1. 账号信息：你注册时提供的账号、设置的昵称与头像、简介。
2. 内容信息：你主动上传的视频、帖子、图片、评论等内容。
3. 设备与日志信息：设备型号、操作系统版本、应用版本、崩溃日志等，用于排查问题与保障安全。
4. 交易信息：会员开通、金币充值产生的订单号、金额、支付渠道与状态。

二、我们如何使用这些信息
1. 提供、维护与改进本应用的基础功能（登录、播放、发布、互动等）。
2. 保障账号与交易安全，识别并处置异常、作弊与违规行为。
3. 处理你的客服请求、投诉与反馈。
4. 在取得你同意的前提下，向你推送与账号相关的通知。

三、我们如何共享信息
1. 我们不会向任何第三方出售或出租你的个人信息。
2. 仅在以下情形下共享：取得你的明确同意；为完成支付、内容分发等必要服务而提供给合作方；依据法律法规或监管部门的强制要求。
3. 支付过程中，必要的订单信息会提供给对应的支付渠道，用于完成交易与对账。

四、我们如何保护信息
1. 登录令牌仅保存在你的设备本地，服务端只保存其不可逆摘要。
2. 传输过程使用加密通道，敏感配置不对外下发。
3. 我们采取访问控制、脱敏等措施保护你的信息，并定期评估安全风险。

五、你的权利
1. 你可以随时在「我的资料」中查看与修改昵称、简介、头像。
2. 你可以在「我的视频」中管理与删除自己发布的内容。
3. 你可以在「设置」中查看并清理本机缓存，或退出登录以终止本机登录态。
4. 如需查询、更正或删除更多个人信息，可通过客服渠道联系我们。

六、信息的存储
1. 你的信息存储在我们的服务器上，存储期限为实现本政策所述目的所必需的期限。
2. 超出保存期限后，我们会删除或匿名化处理相关信息。

七、未成年人保护
若你是未成年人，请在监护人的陪同下阅读本政策，并在取得监护人同意后使用本应用。

八、政策的更新
本政策可能适时更新，更新后将在本页面公布；继续使用即表示你接受更新后的政策。

九、联系我们
如对本政策有任何疑问、意见或建议，欢迎通过「设置 - 关于」中的客服信息与我们联系。`

const body = computed(() => {
  const remote = isPrivacy.value ? auth.site?.site_privacy : auth.site?.site_agreement
  if (remote && String(remote).trim()) return String(remote)
  return isPrivacy.value ? PRIVACY_TEXT : USER_TEXT
})
const showUpdated = computed(() => {
  const remote = isPrivacy.value ? auth.site?.site_privacy : auth.site?.site_agreement
  return !(remote && String(remote).trim())
})

const siteFooter = computed(() => {
  const s = auth.site || {}
  return [
    String(s.site_description || '').trim(),
    String(s.site_copyright || '').trim(),
    String(s.site_icp || '').trim()
  ].filter(Boolean)
})

onMounted(async () => { await auth.loadSite() })
</script>

<template>
  <div class="agree-page">
    <SubHeader :title="title" />
    <div class="agree-scroll">
      <div class="agree-inner">
        <div v-if="showUpdated" class="updated">最近更新：2026 年 10 月</div>
        <div class="body">{{ body }}</div>
        <div v-if="siteFooter.length" class="site-footer">
          <div v-for="(line, i) in siteFooter" :key="i">{{ line }}</div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.agree-page { flex: 1; width: 100%; height: 100%; display: flex; flex-direction: column; background: linear-gradient(180deg, #141821 0%, #191E28 100%); overflow: hidden; color: #F5F5F7; }
.agree-scroll { flex: 1; overflow-y: auto; -webkit-overflow-scrolling: touch; scrollbar-width: none; }
.agree-scroll::-webkit-scrollbar { display: none; }
.agree-inner { padding: 16px 10px 36px; }
.updated { margin-bottom: 12px; font-size: 11px; color: #7A7A85; }
.body { font-size: 13px; line-height: 1.85; color: #D7D7DE; white-space: pre-wrap; word-break: break-word; user-select: text; }
.site-footer { margin-top: 24px; padding-top: 14px; border-top: 0.5px solid #2A3140; text-align: center; font-size: 11px; line-height: 18px; color: #8A8794; word-break: break-word; }
</style>
