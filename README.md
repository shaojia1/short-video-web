# 96视频 · Web 前台（Vue 3）

> **在线预览**：<https://preview.yncnv.xyz>
>
> 本仓库开源的是 **Web 前台源码** 及配套的 Node 同域接口层示例；后端 API 服务、管理后台、Android App、数据库结构及真实部署配置均**不开源**。

---

## 项目简介

一套面向移动端的短视频社区 Web 前台，使用 Vue 3 + Vite 构建，采用深色主题与移动优先的响应式布局。

页面覆盖推荐流、短视频、长视频、搜索、资源专区、社区、福利图集、个人中心等主要场景，重点打磨移动端手势、视频播放器交互和播放页与评论区联动体验。

---

## 技术栈

| 端 | 技术栈 / 架构 |
|---|---|
| **Web 前台** | Vue 3.5、Vite 6、Vue Router 4、Pinia、Axios、@vueuse/core；组件化 SPA，移动优先响应式布局 |
| **前台接口层** | Node.js 原生模块（http / https / crypto）实现的轻量同域 BFF；浏览器只访问同域 `/api/`，隔离服务端配置与密钥，不直接暴露后端接口凭据 |
| **后端服务（闭源）** | PHP 8.4 + ThinkPHP 8 + MySQL 5.7 + Redis + Nginx；REST API、队列/异步任务、Workerman/GatewayWorker 实时长连接、对象存储扩展 |
| **Android App（闭源）** | Kotlin 原生开发；AndroidX、ViewPager2、RecyclerView、Media3 / ExoPlayer、Retrofit / OkHttp、Glide、CameraX、Kotlin Coroutines；minSdk 24 / targetSdk 36 |
| **部署** | Nginx 托管前端静态资源与 HTTPS，Node BFF 作为同域接口层对接后端 API |

---

## 主要功能

- **推荐流**：视频信息流、下拉刷新、播放进度记忆、点赞 / 评论 / 收藏 / 分享、播放页与评论区联动
- **短视频**：上下滑切换、播放控制、静音、作者信息、互动操作、搜索进入播放
- **长视频与资源专区**：分类标签、列表浏览、封面展示、详情播放
- **搜索**：关键词搜索、搜索历史、搜索视频 / 社区 / 资源等内容
- **社区**：图文 / 视频发帖、帖子详情、评论、点赞、社区分类标签、个人主页作品
- **福利专区**：图集列表、多图详情浏览、点赞 / 收藏 / 分享等互动
- **用户中心**：账号注册 / 登录（服务端可配置开关）、资料编辑、头像 / 封面上传、我的作品、收藏、喜欢、历史记录、会员 / 金币 / 钱包
- **消息与通知**：站内消息、公告、签到 / 邀请等运营功能入口
- **体验细节**：深色主题、移动端手势适配、视频封面比例瀑布流、播放器与评论面板联动、全局弹层与动效

---

## 目录结构

```text
.
├── public/                 # 静态资源与运行时配置 config.js
├── src/                    # Vue 3 前台源码
│   ├── api/                # 接口统一封装
│   ├── components/         # 公共组件与播放器/评论/抽屉组件
│   ├── stores/             # Pinia 状态
│   ├── utils/              # 工具函数与动效/缓存逻辑
│   ├── views/              # 页面视图
│   ├── App.vue
│   └── main.js
├── server/                 # Node 同域接口层示例
│   ├── index.mjs
│   └── .env.example
├── index.html
├── package.json
├── vite.config.js
├── LICENSE
└── README.md
```

---

## 本地开发

环境要求：Node.js 18+、npm。

```bash
npm install
npm run dev
```

构建生产包：

```bash
npm run build
```

构建产物输出到 `dist/`。

### 接口层配置

浏览器默认请求同域 `/api/v1`，由 `server/index.mjs` 转发到实际后端 API。复制配置示例并填写自己的后端地址与接口凭据：

```bash
cp server/.env.example server/.env
node server/index.mjs
```

`public/config.js` 中的 `apiBase` 保持为空即可（同域访问）；所有后端地址与密钥只放在 `server/.env`，不会进入前端构建产物，也不要提交到仓库。

---

## 开源说明

- 本仓库仅包含 **Vue 3 Web 前台源码** 和 Node 接口层示例（`server/`）
- 不包含：后端业务 API 源码、PHP 管理后台、数据库结构、Android App 源码及安装包、签名密钥、CDN/对象存储配置、真实环境变量和运营数据
- 在线预览站为独立演示环境，仅用于展示页面和交互效果
- 允许个人学习、研究与二次开发，商业使用请遵守 `LICENSE` 中的条款

---

## License

[MIT](./LICENSE) © 2026 shaojia1