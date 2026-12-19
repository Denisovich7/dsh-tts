# 语音朗读（dsh-tts）

给 **DeepSeek Harness Windows 桌面版** 用的文字转语音插件：把已经完成的 AI 回复自动朗读出来。

- 只有两处开关：**设置里勾选工作区**（决定哪些会话显示开关）+ **会话头部朗读开关**（决定本会话是否自动朗读）。
- 支持两种音色源：**本机 Windows 系统音色**（离线、零 Key）和 **豆包 Seed TTS 2.0**（云端、API Key）。
- 默认关闭；首次开启需要确认；关闭立即停止；播放中点击开关只停止本次播放。
- 不提供“单条消息朗读”按钮——朗读只由会话开关控制。
- API Key 只保存在 Host 侧凭据库，不进入浏览器、日志或回复正文。

---

## 环境要求

| 项 | 要求 |
|---|---|
| DSH | Windows 桌面版 `0.2.2-rc.5` 及以上（`engines.dsh >= 0.2.2-rc.5`） |
| 系统 | Windows 10 / 11 |
| 运行时 | 无额外依赖；不需要单独安装 Node、Python 或模型 |
| 网络 | 系统音色不需要；豆包需要能访问 `openspeech.bytedance.com` |

> 本项目只适配 DSH 桌面版，不支持 `dsh web` 浏览器版。

---

## 安装

### 方式一：插件面板（推荐）

1. 打开 DSH → 插件 → **添加插件**；
2. 选择本地目录 `F:\theLEARNING\DSH\plugin\dsh-tts`；
3. 安装完成后确认插件条目为启用状态；
4. 刷新页面。

### 方式二：DSH Agent / 插件管理器

在插件面板选择本地目录即可；如果由 DSH Agent 代为安装，可调用插件管理器的 `install_bundle`，`target` 指向包目录：

```text
plugin_manager install_bundle  F:\theLEARNING\DSH\plugin\dsh-tts
```

安装完成后：

- profile 的 `package.json` 会出现 `"dsh-tts": "link:F:/theLEARNING/DSH/plugin/dsh-tts"`；
- 插件条目 `include:dsh-tts` 应为 `enabled: true`、`fiberPhase: active`；
- 如果安装器提示需要重启，按提示重启 DSH。

卸载时使用插件面板移除，或由 Agent 调用插件管理器的 `remove_bundle`；卸载**不会**删除 `%USERPROFILE%\.dsh\dsh-tts` 下的设置与会话开关。

---

## 快速开始

1. 刷新 DSH 页面，打开 **设置 → 语音朗读**。
2. 选一个音色源：
   - **本机系统音色**：选 `Microsoft Huihui Desktop`（中文）或 `Microsoft Zira Desktop`（英文）；
   - **豆包**：粘贴 API Key → 保存 → 选音色。
3. 在「启用朗读的工作区」里勾选工作区；列表为空时用下方**手动输入路径 + 添加路径**。
4. 打开该工作区里的一个会话，会话头部会出现喇叭开关；打开它（首次会弹同意）。
5. 发一条消息，turn 正常结束后自动朗读该轮最后一条有正文的回复。

---

## 设置说明

设置页分六块：

| 区域 | 作用 |
|---|---|
| 音色源 | 系统音色 / 豆包二选一 |
| 系统音色 | 从 Windows SAPI 枚举已安装音色 |
| 豆包 | API Key 保存/清除、3 个内置音色、可选自定义 `voice_type` |
| 启用朗读的工作区 | 勾选后，该工作区的会话才显示朗读开关；可手动输入路径 |
| 播放参数 | 语速（`-10..10`） |
| 试听 / 诊断 | 用当前音色合成一句；诊断显示 provider、音色数、最近错误码 |

设置保存在 `%USERPROFILE%\.dsh\dsh-tts\settings.json`，修改后下一次朗读即生效，无需重启。

### 豆包 API Key

- 在火山引擎豆包语音控制台创建 API Key；
- Key 只通过 Host 写入 DSH 凭据库（记录键 `dsh-tts/doubao`），设置页只显示“已配置/未配置”；
- 清除 Key 后豆包音色不可用，系统音色不受影响。

---

## 使用说明

### 两处开关

| 开关 | 位置 | 含义 |
|---|---|---|
| 工作区勾选 | 设置 → 语音朗读 | 决定该工作区的会话头部是否显示朗读开关 |
| 会话朗读开关 | 会话头部喇叭按钮 | 决定本会话的新回复是否自动朗读；默认关 |

### 会话头部按钮的状态

| 状态 | 点击行为 |
|---|---|
| 关（灰色） | 首次弹同意；确认后开启 |
| 开、空闲 | 关闭，停止当前播放 |
| 开、播放中 | **只停止本次播放，开关保持开**；下一次新回复继续读 |

### 自动朗读规则

- 只在一个 turn **正常结束**后触发；
- 只读该 turn **最后一条**含可见文本的 assistant 消息；
- 跳过纯工具调用、只有思考、空内容、清洗后为空、被中断/报错的 turn；
- 同一 `messageId` 只读一次；切换会话/刷新页面不重读历史；
- 用户发新消息时立即停止当前播放；
- 长回复按句切段（≤300 字/段），顺序播放，段间预取。

### 停止

- 关闭会话开关：立即停止并取消在途合成；
- 播放中点击开关：停止本次，开关保持开；
- 切换会话：停止旧会话播放。

---

## 工作区与门控

Host 侧按以下顺序判断“这个会话是否允许朗读”：

1. 会话在工作区注册表（`workspaceRegistry`）里的归属；
2. 用 `session.header.cwd` 调 `resolveByPath()`；
3. 注册表不可用时，用会话 cwd 与设置里的工作区路径做规范化比较。

只有“工作区已勾选 ∧ 会话开关开 ∧ 已同意 ∧ provider 就绪”同时满足才合成；任一不满足返回明确错误码，不会静默。

> 本机没有 `workspaceRegistry` 时，`/workspaces` 只能列出“已允许路径 + 当前会话目录”，所以设置页提供**手动输入工作区路径**作为回退。

---

## 数据与隐私

| 数据 | 位置 | 说明 |
|---|---|---|
| 设置 | `%USERPROFILE%\.dsh\dsh-tts\settings.json` | 音色源、音色、工作区、语速、同意时间；**不含 Key** |
| 会话开关 | `%USERPROFILE%\.dsh\dsh-tts\state.json` | 按 `sessionId` 保存；90 天清理 |
| 豆包 Key | DSH 凭据库 `dsh-tts/doubao` | 只存 Host；浏览器/渲染层不可读 |
| 日志 | DSH Host 日志 | 只记路由、错误码、字符数、耗时；**不含正文与 Key** |

- 系统音色：正文只在本机 PowerShell 内合成，不联网；
- 豆包：正文发送到火山引擎语音合成服务，按字符计费；首次开启前必须确认；
- 卸载/禁用不会删除设置、Key、会话开关；需要清理请显式清除。

---

## 工作原理

```
DSH 桌面版（Electron）
├─ Host（Node）
│  ├─ ctx.webServer.register('/dsh-tts-api')
│  ├─ 来源校验：Host/Origin/sec-fetch-site + 变更接口强制 JSON
│  ├─ 门控、清洗、切段、provider 编排
│  ├─ settings.json / state.json / credentials
│  └─ 日志脱敏
└─ 渲染层（dsh-app://app）
   ├─ 设置页 settings.section
   ├─ 会话开关 conversation.session.header.actions
   ├─ 自动朗读：turn 结束取最后一条 text
   └─ 播放器：base64 → Blob → Audio，段队列 + 预取
```

- 桌面版渲染层不是 `file://` 直连：DSH 通过自定义 scheme + `forwardWebRequest` 转发，插件侧看到的是 loopback Host、无 Origin；
- 客户端只走相对路径 `fetch('/dsh-tts-api/...')` + JSON，不使用 SSE/流式/二进制响应；
- 系统音色：Host 起 PowerShell（`System.Speech`），16kHz/16-bit/单声道 WAV，Node 侧补 44 字节 WAV 头；
- 豆包：Host 起独立 Node 子进程（`ELECTRON_RUN_AS_NODE=1`）执行 `src/providers/doubao-worker.mjs`，Key 通过 stdin 传入，避免宿主进程内 fetch 链路对该 SSE 接口的兼容问题。

---

## 目录结构

```text
dsh-tts/
├─ package.json          # bundle + client 清单
├─ cordis.patch.yml      # 插入 dsh-tts 条目
├─ index.js              # Host：路由、门控、settings/state、provider 编排
├─ client.js             # 设置页 + 会话开关 + 自动朗读 + 播放器
├─ src/
│  ├─ clean.js           # Markdown 清洗
│  ├─ segment.js         # 按句切段
│  ├─ gate.js            # 纯函数门控
│  ├─ config.js          # settings.json
│  ├─ state.js           # state.json
│  ├─ credentials.js     # 豆包 Key
│  ├─ workspaces.js      # 工作区归属
│  ├─ logger.js          # 脱敏日志
│  └─ providers/
│     ├─ index.js
│     ├─ sapi.js
│     ├─ doubao.js
│     └─ doubao-worker.mjs
├─ locale/{zh,en}.json
├─ docs/DETAIL.md
├─ test/                 # 57 项单测/路由测试
└─ tools/verify-doubao.mjs
```

---

## 开发与测试

```powershell
cd F:\theLEARNING\DSH\plugin\dsh-tts

# 全量测试（显式列文件，避免 spawn EPERM）
node --test --test-isolation=none test\gate.test.mjs test\clean.test.mjs test\segment.test.mjs test\config.test.mjs test\credentials.test.mjs test\lazy-services.test.mjs test\http-guard.test.mjs test\routes.test.mjs

# 语法检查
node --check index.js
node --check client.js
node --check src\providers\doubao-worker.mjs

# 豆包真实合成（会发起计费请求；无 Key 时 NOT RUN）
node tools\verify-doubao.mjs
```

### 本机验证记录（2026-12-05）

| 项 | 结果 |
|---|---|
| 单测 | 57 / 57 通过 |
| SAPI 中文 | 200，`audio/wav` 114,924 B |
| 豆包 | 200，`audio/mpeg` 18,093 B |
| P0 来源校验 | 外站 Origin 403；`text/plain` 415 |
| 插件状态 | `include:dsh-tts` enabled / active |

> `tools/verify-doubao.mjs` 在存在真实 Key 时会**真实调用**并计费；只想检查守卫路径时请使用隔离的 `DSH_HOME`。

---

## 常见问题

| 现象 | 处理 |
|---|---|
| 设置页没有「语音朗读」 | 确认插件已启用并刷新页面；检查插件条目是否 active |
| 工作区列表为空/只有当前目录 | 本机无 `workspaceRegistry`，用列表下方**手动输入路径 + 添加** |
| 会话头部不出现喇叭 | 该会话所属工作区未勾选；或工作区无法识别（`ungrouped`） |
| 开关打不开 | 首次需同意；检查 provider 是否就绪（诊断） |
| 试听无声 | 系统音色看诊断音色数；豆包看 Key 是否“已配置”；检查系统音量 |
| `403 TTS_API_FORBIDDEN` | 请求来源不是 loopback/同源；检查是否经代理或非默认绑定 |
| `415 unsupported_media_type` | 变更接口必须 `Content-Type: application/json` |
| 豆包 `45002001 No readable text` | 正文编码异常或请求体不完整；确认走 UTF-8 与 worker 子进程 |
| `credentialsAvailable:false` | 当前 profile 没有凭据服务；豆包不可用，系统音色不受影响 |
| 系统音色中文无声 | 该 Windows 语音在受限安全上下文可能不可用；中文建议用豆包 |
| 关闭开关后仍有一小段声音 | 系统音频缓冲；代码已 `pause()` + abort，目标 ≤0.5s |

---

## 已知限制

- 只支持 DSH Windows 桌面版，不支持 `dsh web`；
- 不提供单条消息朗读按钮，也不提供全局“自动朗读总开关”；
- 工作区列表依赖 `workspaceRegistry`；没有时只能手动加路径，不会自动扫描历史会话；
- 系统音色音质取决于 Windows 自带 SAPI 音色，机械感明显；
- 豆包走独立子进程，宿主内 fetch 直连在该环境会返回 `45002001`；子进程 SSE 目前按单行 `data:` 解析；
- 长文本按段顺序合成/播放，不是逐字流式；段间可能有很短空隙；
- 未做音频缓存（每次朗读重新合成）。

---

## 参考与致谢

- 旧项目 `dsh-tts-voice`：可复用的 Markdown 清洗、切段与豆包 SSE 协议经验；
- [dsh-plugin-tts](https://github.com/1624318455/dsh-plugin-tts)、[dsh-voice](https://github.com/STARDUSTLC666/dsh-voice)、[dsh-plugin-xiaomi-mimo-tts](https://github.com/ppy-web/dsh-plugin-xiaomi-mimo-tts)：Host 路由 + 客户端播放、provider 抽象、Key 隔离等做法参考。

---

## 版本

- `0.1.0` · 2026-12-05
- 状态：已安装到 desktop profile，并通过真机双 provider 验证。
