/**
 * 前端运行时配置（部署后可直接改这个文件，无需重新打包）
 *
 * 浏览器统一走前台自己的 Node BFF（同域 /api/v1），这里留空即可；
 * 后台服务器地址和 API 密钥只放在前台服务器的 server/.env，不下发浏览器。
 */
window.SV_CONFIG = {
  apiBase: ''
}