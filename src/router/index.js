import { createRouter, createWebHistory } from 'vue-router'
import { getToken } from '@/utils/request'

const routes = [
  { path: '/', name: 'home', component: () => import('@/views/Home.vue'), meta: { title: '首页' } },
  { path: '/search', name: 'search', component: () => import('@/views/SearchPage.vue'), meta: { title: '搜索', bare: true, fill: true } },
  { path: '/long-video/:id', name: 'longVideoDetail', component: () => import('@/views/LongVideoDetail.vue'), meta: { title: '长视频', bare: true, fill: true } },
  { path: '/resource/:id', name: 'resourceDetail', component: () => import('@/views/ResourceDetail.vue'), meta: { title: '资源详情', bare: true, fill: true } },
  { path: '/play/:id', name: 'singleVideo', component: () => import('@/views/SingleVideo.vue'), meta: { title: '播放', bare: true, fill: true } },
  { path: '/post/:id', name: 'postDetail', component: () => import('@/views/PostDetail.vue'), meta: { title: '帖子详情', bare: true, fill: true } },
  { path: '/community/create', name: 'postCreate', component: () => import('@/views/PostCreate.vue'), meta: { title: '发布帖子', auth: true, bare: true, fill: true } },
  { path: '/community/mine', name: 'myPosts', component: () => import('@/views/MyPosts.vue'), meta: { title: '我的帖子', auth: true, bare: true, fill: true } },
  { path: '/welfare/gallery/:id', name: 'galleryDetail', component: () => import('@/views/GalleryDetail.vue'), meta: { title: '图集详情', bare: true, fill: true } },
    { path: '/welfare/anime/:id', name: 'animeDetail', component: () => import('@/views/AnimeDetail.vue'), meta: { title: '动漫详情', bare: true, fill: true } },
    { path: '/welfare/audio/:id', name: 'audioDetail', component: () => import('@/views/AudioDetail.vue'), meta: { title: '语音详情', bare: true, fill: true } },
  { path: '/vip', name: 'memberCenter', component: () => import('@/views/MemberCenter.vue'), meta: { title: '会员中心', auth: true, bare: true, fill: true } },
  { path: '/user/:id', name: 'userHome', component: () => import('@/views/UserHome.vue'), meta: { title: 'TA的主页', bare: true, fill: true } },
  { path: '/login', name: 'login', component: () => import('@/views/AuthPage.vue'), meta: { title: '登录', guestOnly: true, bare: true, fill: true } },
  { path: '/register', name: 'register', component: () => import('@/views/AuthPage.vue'), meta: { title: '注册', guestOnly: true, bare: true, fill: true } },
  { path: '/profile', name: 'profile', component: () => import('@/views/Profile.vue'), meta: { title: '我的', auth: true, fill: true, hideTopbar: true } },
  { path: '/profile/edit', name: 'profileEdit', component: () => import('@/views/ProfileEdit.vue'), meta: { title: '我的资料', auth: true, bare: true, fill: true } },
  { path: '/settings', name: 'settings', component: () => import('@/views/Settings.vue'), meta: { title: '系统设置', auth: true, bare: true, fill: true } },
  { path: '/settings/privacy', name: 'privacySettings', component: () => import('@/views/PrivacySettings.vue'), meta: { title: '隐私设置', auth: true, bare: true, fill: true } },
  { path: '/settings/password', name: 'changePassword', component: () => import('@/views/ChangePassword.vue'), meta: { title: '修改密码', auth: true, bare: true, fill: true } },
  { path: '/settings/account', name: 'accountSecurity', component: () => import('@/views/AccountSecurity.vue'), meta: { title: '账号与安全', auth: true, bare: true, fill: true } },
  { path: '/settings/security', name: 'securityCenter', component: () => import('@/views/SecurityCenter.vue'), meta: { title: '安全中心', auth: true, bare: true, fill: true } },
  { path: '/settings/devices', name: 'deviceManagement', component: () => import('@/views/DeviceManagement.vue'), meta: { title: '设备管理', auth: true, bare: true, fill: true } },
  { path: '/agreement', name: 'agreement', component: () => import('@/views/Agreement.vue'), meta: { title: '用户服务协议', bare: true, fill: true } },
  { path: '/privacy-policy', name: 'privacy-policy', component: () => import('@/views/Agreement.vue'), meta: { title: '用户隐私政策', bare: true, fill: true } },
  { path: '/creator', name: 'creator', component: () => import('@/views/CreatorCenter.vue'), meta: { title: '创作者中心', auth: true, bare: true, fill: true } },
  { path: '/creator/apply', name: 'creatorApply', component: () => import('@/views/CreatorApply.vue'), meta: { title: '创作申请', auth: true, bare: true, fill: true } },
  { path: '/creator/upload', name: 'creatorUpload', component: () => import('@/views/CreatorUpload.vue'), meta: { title: '上传作品', auth: true, bare: true, fill: true } },
  { path: '/wallet', name: 'wallet', component: () => import('@/views/WalletPage.vue'), meta: { title: '我的钱包', auth: true, bare: true, fill: true } },
  { path: '/promotion', name: 'promotion', component: () => import('@/views/PromotionPage.vue'), meta: { title: '推广中心', auth: true, bare: true, fill: true } },
  { path: '/invite', redirect: '/promotion' },
  { path: '/list/:type', name: 'list', component: () => import('@/views/ListPage.vue'), meta: { title: '我的内容', auth: true, bare: true, fill: true } },
  { path: '/messages', name: 'messages', component: () => import('@/views/MessageCenter.vue'), meta: { title: '消息中心', auth: true, bare: true, fill: true } },
  { path: '/my-reports', name: 'myReports', component: () => import('@/views/MyReports.vue'), meta: { title: '我的举报', auth: true, bare: true, fill: true } },
  { path: '/notices', name: 'notices', component: () => import('@/views/QuickPage.vue'), meta: { title: '消息通知', auth: true, bare: true, fill: true, kind: 'notices' } },
  { path: '/signin', name: 'signin', component: () => import('@/views/QuickPage.vue'), meta: { title: '每日签到', auth: true, bare: true, fill: true, kind: 'signin' } },
  { path: '/service', name: 'service', component: () => import('@/views/QuickPage.vue'), meta: { title: '在线客服', auth: true, bare: true, fill: true, kind: 'service' } },
  { path: '/groups', name: 'groups', component: () => import('@/views/QuickPage.vue'), meta: { title: '官方交流群', auth: true, bare: true, fill: true, kind: 'groups' } },
  { path: '/redeem', name: 'redeem', component: () => import('@/views/QuickPage.vue'), meta: { title: '兑换码', auth: true, bare: true, fill: true, kind: 'redeem' } },
  { path: '/qr', name: 'qr', component: () => import('@/views/QuickPage.vue'), meta: { title: '我的二维码', auth: true, bare: true, fill: true, kind: 'qr' } },
  { path: '/blacklist', name: 'blacklist', component: () => import('@/views/QuickPage.vue'), meta: { title: '黑名单', auth: true, bare: true, fill: true, kind: 'blacklist' } },
  { path: '/resource', name: 'resource', component: () => import('@/views/Resource.vue'), meta: { title: '资源', fill: true, hideTopbar: true } },
  { path: '/community', name: 'community', component: () => import('@/views/Community.vue'), meta: { title: '社区', fill: true, hideTopbar: true } },
  { path: '/welfare', name: 'welfare', component: () => import('@/views/Welfare.vue'), meta: { title: '福利', fill: true, hideTopbar: true } },
  { path: '/publish', name: 'publish', component: () => import('@/views/PublishPage.vue'), meta: { title: '发布作品' } },
  { path: '/:pathMatch(.*)*', name: 'not-found', component: () => import('@/views/NotFound.vue'), meta: { bare: true } }
]

const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior: () => ({ top: 0 })
})

router.beforeEach((to) => {
  if (to.meta.title) document.title = `${to.meta.title} - 96社区`
  const logged = !!getToken()
  if (to.meta.auth && !logged) return { name: 'login', query: { redirect: to.fullPath } }
  if (to.meta.guestOnly && logged) return { name: 'home' }
  return true
})

export default router

