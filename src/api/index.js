/**
 * 接口统一定义（页面只调这里的方法，不直接拼 URL）
 */
import request from '@/utils/request'

export const siteApi = {
  config: () => request.get('/site/config', { params: { platform: 'web' } }),
  commonConfig: () => request.get('/common/config')
}

export const appApi = {
  config: (params) => request.get('/app/config', { params }),
  bootstrap: (params) => request.get('/app/bootstrap', { params })
}

export const authApi = {
  login: (data) => request.post('/auth/login', data),
  login2fa: (data) => request.post('/auth/login/2fa', data),
  register: (data) => request.post('/auth/register', data),
  logout: () => request.post('/auth/logout'),
  refresh: () => request.post('/auth/refresh')
}

export const feedApi = {
  list: (params) => request.get('/feed', { params }),
  following: (params) => request.get('/feed/following', { params }),
  shortVideo: (params) => request.get('/feed/short-video', { params }),
  shortVideoDetail: (id) => request.get(`/section-video/short-video/${id}`),
  longVideo: (params) => request.get('/section-video/long-video', { params }),
  longVideoDetail: (id) => request.get(`/section-video/long-video/${id}`)
}

export const searchApi = {
  search: (params) => request.get('/search', { params })
}

export const videoApi = {
  detail: (id) => request.get(`/video/${id}`),
  comments: (id, params) => request.get(`/video/${id}/comments`, { params }),
  comment: (id, data) => request.post(`/video/${id}/comment`, data),
  deleteComment: (id) => request.post(`/comment/${id}/delete`),
  like: (id) => request.post(`/video/${id}/like`),
  unlike: (id) => request.post(`/video/${id}/unlike`),
  favorite: (id) => request.post(`/favorite/${id}/toggle`),
  share: (id) => request.post(`/video/${id}/share`),
  dislike: (id) => request.post(`/video/${id}/dislike`),
  unlock: (id) => request.post('/video/unlock', { video_id: id }),
  play: (id) => request.post(`/video/${id}/play`),
  commentLike: (id) => request.post(`/comment/${id}/like`),
  commentUnlike: (id) => request.post(`/comment/${id}/unlike`)
}

export const messageApi = {
  summary: () => request.get('/message/summary'),
  list: (params) => request.get('/message/list', { params }),
  detail: (id) => request.get('/message/detail', { params: { id } }),
  read: (data) => request.post('/message/read', data),
  remove: (data) => request.post('/message/delete', data)
}

export const presenceApi = {
  ticket: (params) => request.get('/presence/ticket', { params: { platform: 'web', ...(params || {}) } })
}

export const reportApi = {
  submit: (data) => request.post('/report/submit', data),
  my: (params) => request.get('/report/my', { params })
}

export const contentApi = {
  access: () => request.get('/content/access')
}

export const resourceApi = {
  tabs: () => request.get('/resource/tabs'),
  list: (params) => request.get('/resource', { params }),
  detail: (id) => request.get(`/resource/${id}`),
  snapshot: (params) => request.get('/resource/snapshot', { params })
}

export const cunzhiApi = {
  tabs: () => request.get('/cunzhi/tabs'),
  list: (params) => request.get('/cunzhi', { params }),
  detail: (id) => request.get(`/cunzhi/${id}`)
}

export const postApi = {
  tabs: () => request.get('/post/tabs'),
  config: () => request.get('/post/config'),
  list: (params) => request.get('/post', { params }),
  mine: (params) => request.get('/post/mine', { params }),
  detail: (id) => request.get(`/post/${id}`),
  comments: (id, params) => request.get(`/post/${id}/comments`, { params }),
  comment: (id, data) => request.post(`/post/${id}/comment`, data),
  like: (id) => request.post(`/post/${id}/like`),
  create: (data) => request.post('/post/create', data),
  remove: (id) => request.post(`/post/${id}/delete`),
  setVisibility: (id, visibility) => request.post(`/post/${id}/visibility`, { visibility }),
  retryMedia: (id) => request.post(`/post/${id}/media_retry`),
  uploadImage: (formData) => request.post('/post/upload', formData),
  uploadVideo: (formData) => request.post('/post/upload_video', formData)
}

export const welfareApi = {
  tabs: (type) => request.get('/welfare/tabs', { params: { type } }),
  gallery: (params) => request.get('/welfare/gallery', { params }),
  anime: (params) => request.get('/welfare/anime', { params }),
  audio: (params) => request.get('/welfare/audio', { params }),
  detail: (type, id) => request.get(`/welfare/${type}/${id}`),
  galleryDetail: (id) => request.get(`/welfare/gallery/${id}`),
  audioDetail: (id) => request.get(`/welfare/audio/${id}`),
  animeDetail: (id) => request.get(`/welfare/anime/${id}`),
  comments: (type, id, params) => request.get(`/welfare/${type}/${id}/comments`, { params }),
  comment: (type, id, data) => request.post(`/welfare/${type}/${id}/comment`, data),
  commentLike: (id) => request.post(`/welfare/comment/${id}/like`),
  commentUnlike: (id) => request.post(`/welfare/comment/${id}/unlike`),
  share: (type, id) => request.post(`/welfare/${type}/${id}/share`),
  like: (type, id) => request.post(`/welfare/${type}/${id}/like`),
  favorite: (type, id) => request.get(`/welfare/${type}/${id}/favorite`),
  favoriteToggle: (type, id) => request.post(`/welfare/${type}/${id}/favorite/toggle`),
  view: (id) => request.post(`/welfare/gallery/${id}/view`),
  animeView: (id) => request.post(`/welfare/anime/${id}/view`),
  audioPlay: (id) => request.post(`/welfare/audio/${id}/play`)
}

export const vipApi = {
  plans: () => request.get('/vip/plans'),
  levels: () => request.get('/vip/levels'),
  buy: (data) => request.post('/vip/buy', data)
}

export const coinApi = {
  packages: () => request.get('/coin/packages'),
  logs: (params) => request.get('/coin/logs', { params }),
  recharge: (data) => request.post('/coin/recharge', data)
}

export const walletApi = {
  wallet: () => request.get('/user/wallet'),
  balanceConfig: () => request.get('/balance/config'),
  balanceRecharge: (data) => request.post('/balance/recharge', data),
  balanceLogs: (params) => request.get('/balance/logs', { params })
}

export const withdrawApi = {
  config: () => request.get('/withdraw/config'),
  uploadQr: (formData) => request.post('/withdraw/qr', formData),
  apply: (data) => request.post('/withdraw/apply', data),
  logs: (params) => request.get('/withdraw/logs', { params })
}

export const rechargeApi = {
  orders: (params) => request.get('/recharge/orders', { params })
}

export const payApi = {
  ways: () => request.get('/pay/ways'),
  create: (data) => request.post('/pay/create', data),
  query: (orderNo) => request.get('/pay/query', { params: { order_no: orderNo } }),
  resume: (orderNo) => request.post('/pay/resume', { order_no: orderNo }),
  cancel: (orderNo) => request.post('/pay/cancel', { order_no: orderNo })
}

export const userApi = {
  profile: () => request.get('/user/profile'),
  // 2026-12-25：我的页首屏合并汇总（v2：parts + 各模块版本号；不传 parts 走旧协议）
  mineSummary: (params) => request.get('/mine/summary', { params }),
  home: (userId, params) => request.get('/user/home', { params: { user_id: userId, ...params } }),
  detail: (id) => request.get('/user/' + id),
  updateProfile: (data) => request.put('/user/profile', data),
  updateProfileStyle: (data) => request.post('/user/profile-style', data),
  uploadAvatar: (formData) => request.post('/user/avatar', formData),
  uploadCover: (formData) => request.post('/user/cover', formData),
  changePassword: (data) => request.post('/user/password', data),
  privacy: () => request.get('/user/privacy'),
  savePrivacy: (data) => request.post('/user/privacy', data),
  wallet: () => request.get('/user/wallet'),
  videos: (params) => request.get('/user/videos', { params }),
  likes: (params) => request.get('/user/likes', { params }),
  favorites: (params) => request.get('/user/favorites', { params }),
  following: (params) => request.get('/user/following', { params }),
  follow: (id) => request.post('/user/' + id + '/follow'),
  unfollow: (id) => request.post('/user/' + id + '/unfollow'),
  fans: (params) => request.get('/user/fans', { params }),
  invite: () => request.get('/user/invite'),
  regenerateInvite: () => request.post('/user/invite/regenerate'),
  blacklist: (params) => request.get('/user/blacklist', { params }),
  blacklistRemove: (userId) => request.post('/user/blacklist/remove', { user_id: userId }),
  blacklistAdd: (userId) => request.post('/user/blacklist/add', { user_id: userId }),
  securityStatus: () => request.get('/user/security'),
  set2fa: (data) => request.post('/user/security/2fa', data),
  setPayPassword: (data) => request.post('/user/security/pay-password', data),
  setSecurityCode: (data) => request.post('/user/security/code', data),
  devices: () => request.get('/user/devices'),
  kickOtherDevices: () => request.post('/user/devices/kick-others'),
  kickDevice: (id) => request.post('/user/devices/kick', { id })
}

export const agentApi = {
  overview: () => request.get('/agent/overview'),
  apply: (data) => request.post('/agent/apply', data),
  bindInvite: (code) => request.post('/user/invite/bind', { invite_code: code })
}
export const favoriteApi = {
  list: (params) => request.get('/favorite', { params }),
  toggle: (id) => request.post('/favorite/' + id + '/toggle')
}

export const historyApi = {
  list: (params) => request.get('/history', { params }),
  record: (id) => request.post('/history/' + id),
  clear: () => request.post('/history/clear')
}

export const creatorApi = {
  overview: (range = 7) => request.get('/creator/overview', { params: { range } }),
  earnings: () => request.get('/creator/earnings'),
  status: () => request.get('/creator/status'),
  apply: (data) => request.post('/creator/apply', data),
  works: (params) => request.get('/creator/works', { params }),
  upload: (formData, onUploadProgress) => request.post('/creator/upload', formData, { timeout: 0, onUploadProgress }),
  createVideo: (data) => request.post('/creator/video', data),
  settings: () => request.get('/creator/settings'),
  updateVideo: (data) => request.post('/creator/video/update', data),
  income: (params) => request.get('/creator/income', { params })
}

export const signinApi = {
  status: () => request.get('/signin/status'),
  sign: () => request.post('/signin')
}

export const noticeApi = {
  list: (params) => request.get('/notice/list', { params }),
  ack: (data) => request.post('/notice/ack', data),
  read: (data) => request.post('/notice/read', data)
}

export const serviceApi = {
  officialGroup: () => request.get('/official_group'),
  csUnread: () => request.get('/cs/unread'),
  csSession: () => request.get('/cs/session'),
  csMessages: (params) => request.get('/cs/messages', { params }),
  csSend: (data) => request.post('/cs/message', data),
  csClose: (data) => request.post('/cs/close', data),
  csFaqAsk: (data) => request.post('/cs/faq/ask', data),
  feedback: (data) => request.post('/feedback', data),
  redeem: (data) => request.post('/redeem', data),
  // 2026-12-24：兑换规则公告（后台「兑换码管理 → 兑换规则」维护）
  redeemRule: () => request.get('/redeem/rule'),
  orders: (params) => request.get('/recharge/orders', { params })
}



