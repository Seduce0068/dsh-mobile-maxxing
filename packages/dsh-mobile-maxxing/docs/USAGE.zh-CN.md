# 详细用法（简体中文）

本文详细说明 `dsh-mobile-maxxing` 的行为。**安装步骤见 [README](../../README.md#安装)**。

日本語: [USAGE.ja.md](USAGE.ja.md) · English: [USAGE.en.md](USAGE.en.md)

> 本发布是上游 [`kuraneko1/dsh-mobile-maxxing`](https://github.com/kuraneko1/dsh-mobile-maxxing) 的 fork。
> 发布来源与更新检查统一指向 `Seduce0068/dsh-mobile-maxxing`。

## 本插件的组成

这是将原本独立的插件合并后的单一包。CJK 自动链接修复仍是独立包，因为它会改写 PC 端的渲染。

| 原插件 | 现在 |
| --- | --- |
| `rdsh-pwa` | PWA：可安装、离线启动、通知收发、提示音 |
| `rdsh-mobile-ux` | 手机端 UX：抽屉、设置、输入、代码显示、应用内横幅 |
| `rdsh-markdown-cjk`（独立） | 修正 CJK 文本附近的自动链接断裂；本包不会挂载 |

之所以不继续拆分为多个包，是因为 DSH 的客户端模块系统采用“一个包对应一个浏览器模块”。拆分会导致安装、设置、启用状态分散。各部分彼此独立，合并后不会互相干扰。CJK 修复因会改写 PC 端渲染而保持独立。

## fork 特有的行为（v1.0.10 起）

### 不通知 goal 的中间轮次

Goal 自动推进的中间轮次以 `source.kind === "goal"` 进入会话。宿主会为该会话打上标记，并抑制对应 `turn/end` 的应用内横幅与 Web Push。收到人工发送的消息后标记被清除，之后的手动轮次照常通知。只有将 goal 推进到 `phase: "complete"` 的最后一轮会作为完成通知送达（依据：`db2c6b9`、[整合发布说明](../../../RELEASE-NOTES-v1.0.19.md)）。

### standalone 手机的下拉刷新

在 `navigator.standalone` 的手机应用（`data-dsh-mobile-maxxing="standalone"`）中，页面顶端下拉可再次触发刷新。只针对纵向放开 `overscroll-behavior-y: auto`；横向仍保留 `overscroll-behavior: none`，以保护抽屉与边缘手势。`100dvh` 网格与 `overflow: hidden` 布局不变。同一修复还让 standalone 手机上重新显示上游在 900px 以下隐藏的轮次导轨（依据：`e7b696c`）。

### 轮次导轨左右切换

在“设置 → Mobile → 显示”中，可将当前设备的轮次导轨设为左／右。值以 `dsh-mobile-maxxing:turn-rail-side` 保存在当前浏览器的 `localStorage` 中，并通过根元素的 `data-rdsh-turn-rail` 属性切换 CSS 锚点。默认值是 `left`；除 `right` 以外的值均按左侧处理。共享配置与 PC 端不受影响（依据：`b7d87ae`、`c388c0d`、`43b2307`）。

### 仅 PWA 静态外壳允许匿名访问

PWA 冷启动时尚无会话 Cookie，需要先获取 manifest、`sw.js` 和图标，因此只有这些静态外壳路由注册为 `auth: "anonymous"`。会话数据、`/api` 和更新检查仍要求认证（依据：`259799c`）。

### 更新检查的 503 修复（requestRejection 不存在）

新版 DSH 运行时不再提供 `connection.requestRejection`。旧实现在这类运行时上会让每次更新检查都返回 503；现在仅在该方法存在时调用它进行拒绝判定，否则依赖 webServer 路由的在线 Peer 校验。推送注册也做了同样的兼容处理（依据：`f994d9f`、`8669231`）。

### 发布来源统一

插件自动更新 URL、`RELEASE_URL`、设置页的发布链接，以及捆绑安装脚本的默认 baseURL，都指向 `Seduce0068/dsh-mobile-maxxing`（依据：`e33a5bc`、`6aa76ac`、[整合发布说明](../../../RELEASE-NOTES-v1.0.19.md)）。

## 主要功能

| 功能 | 内容 |
| --- | --- |
| 可安装的 PWA | 添加到主屏幕、离线启动、更新提示 |
| 通知 | 应用可见时显示应用内横幅，其他情况通过 Web Push 发送系统通知 |
| 提示音 | 5 种合成预设，可调音量；不附带音频文件 |
| 手机端布局 | 侧边栏变为抽屉，设置一键可达，代码默认折行（可关闭）；按设备类型而非窗口宽度判定 |
| 文件卡片 | 长按已交付文件卡片可执行“下载／共享／预览／复制路径”。下载经会话的 workspace-files API，最大 64 MiB；共享仅在浏览器支持时显示 |
| CJK 渲染（可选） | 仅在安装独立的 `rdsh-markdown-cjk` 包时生效；本包保持 PC 端渲染不变 |
| 日语 UI（可选） | 仅在另行安装独立的 `dsh-locale-ja` 包时生效；本 tarball 不包含，也不会自动启用 |

## 设置 → Mobile

本插件只添加一个标签页：**设置 →「Mobile」**。其中包含设备专属主题、此设备的聊天显示、正文／代码／终端字号（含“仅终端深色”）、通知与提示音、Enter 键行为，以及应用安装／更新／状态。没有单独的 App 或 Input 标签。

以下设置只保存在当前浏览器的 `localStorage` 中，不会改写宿主端的共享配置：

- 字号（正文／代码／终端）与“仅终端深色”
- 省动画（标准／精简／关闭；未设置时跟随 OS）
- 显示语言（仅列出共享语言服务已注册的语言）
- 新会话的默认权限（仅对在本设备新建的会话生效）
- 聊天显示：工作详情的详细程度、完成轮次的折叠时机、运行中 Enter 的行为（排队／插话）、性能显示
- 轮次导轨位置（见上文）

主题颜色取自宿主的 `--dsw-*` 令牌。若上游 DOM 契约发生变化，覆盖会被撤销并回退到共享主题。更改主题不会影响 PC。

## 通知

通知完全由本包实现，无需额外插件。

| 应用状态 | 通知方式 |
| --- | --- |
| 前台可见 | 应用内横幅。宿主收到确认（ACK）后跳过对应端点的 Web Push |
| 后台、其他应用或已关闭 | Web Push 系统通知 |
| 点击通知 | 打开对应会话（前台时显示横幅的“打开”） |

宿主每个通知事件最多等待 1.5 秒确认。确认是**按订阅端点**计算的；重新安装有可能会留下旧端点，导致横幅与系统通知重复。订阅时会把浏览器上次使用的端点作为 `previousEndpoint` 发送，只删除同源的这一条；启动、恢复联网或页面重新可见时会重新注册订阅，仅 Push 服务返回 404/410 的端点会被移除。不会按 User-Agent 或时间猜测并删除其他设备的订阅。

在默认 `onlyMobileTurns: true` 下，只有从本手机发送的轮次会触发通知；需要用户回答的问题则不论发起设备都会显示。开关位于运行移动 UI 的浏览器的“设置 → Mobile”，PC 上不会出现。若希望所有设备都通知，可在 profile 中设置 `onlyMobileTurns: false`。

Web Push 的 VAPID 与加密基于 `node:crypto` 自行实现（RFC 8291/8292），不依赖 `web-push`。密钥与订阅存放在 `~/.dsh/dsh-mobile-maxxing/push.json`（权限 `0600`）。推送端点仅接受无凭据的 HTTPS，并且 DNS 的所有应答都必须是公网地址；不跟随重定向。每台设备并行发送，超时 10 秒。

## 移动布局

移动模式由**设备类型**决定，而非窗口宽度。宿主在 `<head>` 顶部注入的脚本在浏览器中判定一次，写入 `globalThis.__RDSH_DEVICE_MODE__`，仅在移动模式下写入 `html[data-rdsh-device-mode]`。解析顺序：有效的 global → 有效的根属性 → `desktop`（fail closed）。在 desktop 模式下，本插件不做任何构建，不触碰 DOM、样式、监听器或存储。

- 手机（iPhone/Android，横竖屏）与平板（iPad、Android 平板）为 mobile；iPadOS 桌面版 UA 仍按平板处理。
- 普通 PC、支持触控的 Windows PC、窄窗口桌面均为 desktop；仅支持触控不会判为 mobile。
- 跨过 767px 只改变几何尺寸，不改变模式。右侧面板在 768px 及以上可能使用上游停靠布局，但仍需满足安全区域与最小面板宽度的实测条件。

布局细节包括：抽屉式侧边栏、设置单列与可横向滚动的标签条、代码与文本预览默认折行、代码审阅操作收拢到“…”菜单、终端顶部 Esc/Tab/方向键/Ctrl 按键行、滚动到顶端自动加载更早消息、Trajectory 标签始终可达、文件搜索清除按钮、模型菜单限制在可视区安全区域内。长按与“…”按钮打开同一菜单；在抽屉上向右滑动可关闭，向左滑动可打开。在插件详情等页面，左边缘滑动执行该页面自身的返回操作。

## 依赖与迁移

核心功能只需本包一个插件：不需要其他 `rdsh-*` 插件，也不需要外部 npm 包。CJK 修复是可选的独立包。客户端使用 DSH 提供的 `react` 与 `@deepseek-ai/dsh-client-ui-primitives`，宿主端只用 Node 标准模块。

从旧的 `rdsh-pwa` + `rdsh-mobile-ux` 双插件配置迁移时：

- 将 `runningAnimation` / `hideLabels` / `showHiddenControls` 移到 `dsh-mobile-maxxing.mobileUx.*`
- 从 profile 移除旧插件：`rdsh-mobile-ux`、`rdsh-session-id-copy`、`dsh-notify-push`；同时移除 `rdsh-mobile-ui` 与 `@local/dsh-sound`，避免布局与提示音被重复控制
- CJK 修复不在本包内，需要时保留 `rdsh-markdown-cjk`
- 只保留一个 `dsh-mobile-maxxing` 条目，`lang`（默认 `ja`）与 `appleStatusBarStyle` 放在其 config 中

重复安装会导致路由、插槽与通知重复。

## 验证

```sh
npm test                    # Node.js 单元测试，无需浏览器
npm run e2e                 # 真实浏览器端到端测试（可选）
node scripts/pack-all.mjs   # 生成 dist/ 中的发布 tarball
```

## 已知限制

- 离线状态下只能显示画面；会话列表与对话由服务器持有，重新联网后恢复。
- Service Worker 仅在 HTTPS 或 localhost 下工作。
- 设备专属主题是按**浏览器**划分，而非按硬件设备；清除站点数据会恢复“跟随共享设置”。
- 离线页面无法读取已保存的主题（Service Worker 无法访问 `localStorage`），因此跟随 OS 的浅色／深色偏好。
- 若两个当前 host 共用同一个 `DSH_HOME`，它们会共用同一个 push store。旧命名空间中的订阅不会自动迁移，必要时请重新订阅。

## 参考来源

本包参考了以下实现编写，但**没有复制代码**，且**均未作为依赖引入**：

| 来源 | 参考内容 |
| --- | --- |
| [`dsh-notify-push`](https://github.com/hikarioyama/Smart-DSH)（MIT，© hikarioyama） | 通知的整体设计、以 origin 作为 VAPID `sub`、在 `turn/end` 与 `user-questions/request` 触发通知 |
| [`dsh-sound-notifications`](https://github.com/cwd514/dsh-sound-notifications)（MIT，© cwd514） | 按事件类型区分提示音与前台判定 |
| [`rdsh-mobile-ui`](https://github.com/jimoto-no-llm/rustdsh)（MIT；移植 lasder-ca；原案 Smart-DSH 的 hikarioyama） | 手机宽度布局的思路与关键声明；本包通过自身 `data-rdsh-*` 钩子重新实现 |
| [`web-push`](https://github.com/web-push-libs/web-push)（MIT） | 对 RFC 8291/8292 的解读确认（实现为自研） |
| DSH 本体（`@deepseek-ai/dsh-*`） | Toast 组件与 `uiWorkspace` / `sessions` / `agents` / `webServer` 服务 |
