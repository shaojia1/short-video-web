/**
 * 统一请求层（全站唯一出口）
 *
 * · baseURL 只从运行时配置 window.SV_CONFIG.apiBase 读取，统一拼 /api/v1；
 * · 自动带 Authorization: Bearer <token>（令牌存 localStorage）；
 * · 后端业务码 code!==0 统一抛错；401 清登录态并跳登录页；
 * · 浏览器端不携带任何 API 密钥（密钥写在前端等于公开，鉴权靠 Bearer 令牌）。
 */
import axios from 'axios'

export function getConfig() {
  return window.SV_CONFIG || {}
}

export function apiOrigin() {
  const base = String(getConfig().apiBase || '').replace(/\/+$/, '')
  return base
}

export function apiBase() {
  return apiOrigin() + '/api/v1'
}

/** 后端返回的相对媒体地址（/uploads/...）补成完整地址 */
export function assetUrl(url) {
  const u = String(url || '').trim()
  if (!u) return ''
  if (/^(https?:)?\/\//i.test(u) || u.startsWith('data:') || u.startsWith('blob:')) return u
  return apiOrigin() + (u.startsWith('/') ? u : '/' + u)
}

const TOKEN_KEY = 'sv_token'

export function getToken() {
  return localStorage.getItem(TOKEN_KEY) || ''
}

export function setToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token)
  else localStorage.removeItem(TOKEN_KEY)
}

let onUnauthorized = null
export function setUnauthorizedHandler(fn) {
  onUnauthorized = fn
}

const request = axios.create({
  timeout: 20000,
  // 显式携带 Cookie：8644 本地同源代理和后续独立域名/HTTPS 部署都能保住 HttpOnly 登录态
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' }
})

request.interceptors.request.use((cfg) => {
  cfg.baseURL = apiBase()
  if (typeof FormData !== 'undefined' && cfg.data instanceof FormData) {
    delete cfg.headers['Content-Type']
  }
  const token = getToken()
  if (token) cfg.headers.Authorization = 'Bearer ' + token
  return cfg
})

request.interceptors.response.use(
  (res) => {
    const body = res.data
    if (body && typeof body === 'object' && 'code' in body) {
      if (body.code === 0) return body.data
      if (body.code === 401) {
        setToken('')
        if (onUnauthorized) onUnauthorized({ msg: body.msg || '', code: 401, data: body.data || null })
      }
      const err = new Error(body.msg || '请求失败')
      err.code = body.code
      err.data = body.data
      err.responseBody = body
      return Promise.reject(err)
    }
    return body
  },
  (error) => {
    const status = error.response?.status
    const body = error.response?.data
    if (status === 401 || (body && body.code === 401)) {
      setToken('')
      if (onUnauthorized) onUnauthorized({ msg: body?.msg || '', code: 401, data: body?.data || null })
    }
    // 无 response 一般是断网、跨域被拦截或服务不可达：不要把英文 "Network Error" 直接展示给用户
    const netMsg = error?.code === 'ECONNABORTED'
      ? '请求超时，请稍后重试'
      : (status ? `请求失败（${status}）` : '网络异常，请检查网络连接后重试')
    const err = new Error(body?.msg || (status || !error?.response ? netMsg : error.message) || '网络异常，请稍后重试')
    err.code = body?.code ?? status ?? -1
    err.data = body?.data ?? null
    err.httpStatus = status
    return Promise.reject(err)
  }
)

export default request