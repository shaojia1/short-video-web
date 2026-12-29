# 短视频系统

**在线预览：** <https://preview.yncnv.xyz>

<table>
  <tr>
    <td align="center"><img src="./assets/preview-1.webp" width="100" alt="预览图 1" /></td>
    <td align="center"><img src="./assets/preview-2.webp" width="100" alt="预览图 2" /></td>
  </tr>
  <tr>
    <td align="center"><img src="./assets/preview-3.webp" width="100" alt="预览图 3" /></td>
    <td align="center"><img src="./assets/preview-4.webp" width="100" alt="预览图 4" /></td>
  </tr>
</table>

<p align="center"><b>系统架构</b></p>
<p align="center"><img src="./assets/architecture.png" alt="系统架构" width="900" /></p>

## 项目简介

短视频系统是一套面向移动端的短视频社区 Web 前台，基于 Vue 3 + Vite 构建，使用深色主题与移动优先的响应式布局。

系统围绕视频浏览、内容互动、社区发帖、图集查看、资源专区和个人中心等场景设计，支持推荐流、短视频、长视频、搜索、社区、福利图集等模块，并重点优化移动端手势、视频播放器以及评论区联动体验。

## 技术栈

| 端 | 使用技术 | 架构说明 |
|---|---|---|
| **网页版（Web 前台）** | Vue 3.5、Vite 6、Vue Router 4、Pinia、Axios、@vueuse/core、JavaScript（ES Modules）、CSS3 手势与动画 | 组件化 SPA，移动优先响应式布局，深色主题；按视频流、社区、资源、福利、用户中心等模块拆分页面与组件 |
| **网页版接口层** | Node.js（原生 ESM）、http / https / crypto | 同域 BFF 接口层，浏览器统一请求同域 `/api/`，由 Node 转发后端接口，隔离后端地址与密钥 |
| **后端服务** | PHP 8.4、ThinkPHP 8、MySQL 5.7、Redis、Nginx、Workerman / GatewayWorker | 前后端分离 API 架构；负责用户、内容、互动、会员、订单、运营配置等业务；支持 Redis 缓存、异步队列任务与实时长连接 |
| **对象存储** | S3 兼容协议（AWS SDK for PHP），支持 Cloudflare R2 / AWS S3 / MinIO 等 | 本地存储 + 对象存储双模式，图片、视频、封面统一存储 |
| **媒体处理** | FFmpeg（视频转码、视频压缩、封面抽帧、音频压缩）、Intervention Image（图片压缩、裁剪、缩略图） | 上传后自动转码、压缩与封面处理 |
| **异步任务队列** | 独立 Worker 队列（上传入库 Worker、视频转码 Worker） | 上传、转码等耗时任务后台异步执行，不阻塞接口 |
| **Android App** | Kotlin 原生、AndroidX、ViewPager2、RecyclerView、Media3 / ExoPlayer、Retrofit / OkHttp、Glide、CameraX、Kotlin Coroutines | 原生 Android 应用，minSdk 24 / targetSdk 36；支持竖屏视频流播放、手势切换、评论互动、图片加载与拍摄上传 |
| **部署架构** | Nginx、Node.js、HTTPS、CDN | Nginx 托管前端静态资源并代理同域接口，Node 接口层转发到后端 API，支持 CDN 加速 |

## 系统架构

### 网页前台

- Vue 3 单页应用，使用 Vue Router 管理页面路由、Pinia 管理全局状态。
- 页面与组件按业务模块拆分，公共播放器、评论面板、底部抽屉、弹层等独立封装。
- 移动优先布局，适配手机端手势、竖屏视频播放和评论区拖动缩放等交互。

### 后台服务

- 基于 PHP 8.4 + ThinkPHP 8 的前后端分离 API 服务。
- 使用 MySQL 存储业务数据，Redis 提供缓存与队列能力。
- 通过 Workerman / GatewayWorker 提供实时长连接能力，支持消息、在线状态等场景。
- 支持 S3 兼容对象存储、异步队列 Worker、媒体转码压缩和统一运营配置管理。

### Android App

- 使用 Kotlin 原生开发，minSdk 24 / targetSdk 36。
- 使用 ViewPager2 + RecyclerView 构建竖屏视频流，Media3 / ExoPlayer 负责视频播放。
- Retrofit / OkHttp 负责网络请求，Glide 负责图片加载，CameraX 负责拍摄，Kotlin Coroutines 处理异步任务。
- 支持视频上下滑切换、评论互动、个人中心、消息通知等移动端功能。

## 功能模块

### 推荐流

- 视频信息流展示、下拉刷新、自动播放、播放进度记忆
- 点赞、评论、收藏、分享
- 播放页与评论区联动，支持手势拖动与缩放

### 短视频

- 竖屏视频上下滑切换
- 播放 / 暂停、进度显示、静音控制
- 作者信息、头像、点赞、评论、收藏、分享
- 支持从搜索页进入短视频播放

### 长视频与资源专区

- 视频 / 资源分类标签
- 列表浏览与封面展示
- 详情页播放
- 资源搜索与筛选

### 搜索

- 关键词搜索
- 搜索历史记录管理
- 支持搜索视频、社区、资源等内容
- 搜索结果返回原搜索页，保持浏览路径完整

### 社区

- 图文 / 视频帖子发布
- 帖子详情、评论、点赞
- 社区分类标签
- 个人主页作品展示

### 福利图集

- 图集列表与分类切换
- 多图详情浏览
- 点赞、收藏、分享等互动

### 用户中心

- 账号注册 / 登录（支持后台配置注册开关）
- 个人资料编辑、头像上传、封面上传
- 我的作品、收藏、喜欢、历史记录
- 会员、金币、钱包、签到、邀请等用户功能

### 消息与运营

- 站内消息、公告通知
- 签到、邀请、福利等运营内容入口

### 体验细节

- 深色主题与移动端响应式适配
- 瀑布流布局、视频封面比例展示
- 播放器与评论面板联动
- 底部抽屉、全局弹层与过渡动效

## 目录结构

```text
.
├── public/                 # 静态资源与运行时配置 config.js
├── src/                    # Vue 3 前台源码
│   ├── api/                # 接口统一封装
│   ├── components/         # 公共组件与播放器 / 评论 / 抽屉组件
│   ├── stores/             # Pinia 状态
│   ├── utils/              # 工具函数与动效 / 缓存逻辑
│   ├── views/              # 页面视图
│   ├── App.vue
│   └── main.js
├── server/                 # Node 同域接口层示例
│   ├── index.mjs
│   └── .env.example
├── assets/                 # README 静态图片资源
├── index.html
├── package.json
├── vite.config.js
├── LICENSE
└── README.md
```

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

浏览器默认请求同域 `/api/v1`，由 `server/index.mjs` 转发到后端 API。复制配置示例并填写后端地址与接口凭据：

```bash
cp server/.env.example server/.env
node server/index.mjs
```

`public/config.js` 中的 `apiBase` 保持为空即可（同域访问）；后端地址与密钥只放在 `server/.env`，不要提交到仓库。

## License

[MIT](./LICENSE) © 2026 shaojia1

## 官方交流群

扫码加入官方 QQ 交流群（群号：**1137907123**）

<img src="./assets/qq-group.webp" alt="短视频系统官方交流群二维码" width="100" />