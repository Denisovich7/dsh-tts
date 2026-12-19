# BUILD-REPORT · dsh-tts

- 日期：2026-12-05
- 环境：Windows / Node v24.15.0 / DSH 0.2.2-rc.5 / Electron 44.7
- 范围：仅在 `F:\theLEARNING\DSH\plugin\dsh-tts\` 内实现；未安装插件、未修改 profile 或其他项目目录。
- 依据：`docs/PRD-dsh-tts.md`、`docs/MVP-dsh-tts.md`（冲突时以文档为准）。

## 1. FR 完成情况

| 需求 | 状态 | 实现说明 |
|---|---|---|
| FR-1.1 音色源二选一，默认系统音色 | 完成 | 设置页下拉，`provider` 默认 `sapi`；PUT `/settings` 持久化。 |
| FR-1.2 系统音色列表 | 完成 | Host 调用 `GetInstalledVoices()`；本机实测枚举到 `Microsoft Huihui Desktop`(zh-CN/female) 与 `Microsoft Zira Desktop`(en-US/female)。 |
| FR-1.3 豆包 Key 管理 | 完成 | POST `/key` set/clear；只显示 configured true/false；Key 不回显、不写 settings、不进日志；无效 Key 由试听/诊断返回 `auth` 或最近错误码体现。 |
| FR-1.4 豆包音色 | 完成 | 内置团子、清澈梓梓、懒音绵宝 3 个 voice_type；高级折叠项可手输 `voice_type`。 |
| FR-1.5 工作区多选 | 完成 | GET `/workspaces` 列出注册表工作区；PUT `/settings` 保存勾选路径；Host 做规范化比较。 |
| FR-1.6 试听 | 完成 | POST `/preview`，清洗后合成并播放；UI 输入上限 30 字（默认文本 10–30 字），播放/合成期间按钮显示忙碌，失败显示错误原因。 |
| FR-1.7 保存即生效 | 完成 | 设置保存后写入 settings.json 并派发客户端设置变更事件；下一次朗读使用新配置，无需重启。 |
| FR-1.8 诊断 | 完成 | POST `/diagnose` 返回当前 provider 就绪、SAPI、豆包与最近错误；可重新检测。 |
| FR-2.1–2.2 工作区门控 | 完成 | `/bootstrap` 决定开关是否渲染；Host `/prepare`、`/speak`、`/session-toggle` 均复检；未勾选返回 `workspace_not_enabled`。 |
| FR-2.3 取消勾选立即隐藏/停止 | 完成 | 设置变更事件触发会话开关重新 `/bootstrap`；工作区不再允许时停止本会话播放并隐藏按钮。 |
| FR-2.4 未知工作区 | 完成 | 返回 `{allowed:false, reason:'ungrouped'}`，不抛错、不崩溃。 |
| FR-3.1 会话头部位置/默认关 | 完成 | 注册 `conversation.session.header.actions`，id `dsh-tts-toggle`，order 20；state 缺省为关。 |
| FR-3.2 打开后自动朗读新回复 | 完成 | 按 sessionId 持久化开关；只处理开关打开后的新 turn。 |
| FR-3.3 关闭立即停止且不再朗读 | 完成 | 先置 enabled=false、停止播放器与在途请求，再 POST 关闭。 |
| FR-3.4 播放中点击=停止本次、保持开 | 完成 | 播放中点击只 `stopPlayback()` 并提示，不改变开关。 |
| FR-3.5 切换会话停止旧会话 | 完成 | sessionId 变化时停止单例播放器；新会话读取自己的开关。 |
| FR-3.6 开关按 sessionId 持久化 | 完成 | state.json `{version:1,sessions:{id:{enabled,updatedAt}}}`，90 天清理，tmp+rename。 |
| FR-4.1 正常结束触发 | 完成 | 订阅 `useSession` 的 `running`，仅 true→false 触发；轮末等 `eventNodes` 末 assistant `seq` 连续两次快照不变再判定（约 2 s 上限）。 |
| FR-4.2 只读最后一条可见 assistant 文本 | 完成 | 从 `useTrajectory().eventNodes` 反向找最后一个有 text 块的 assistant 节点。 |
| FR-4.3 跳过工具/思考/空内容 | 完成 | 只提取 `assistant.blocks` 中 `kind:'text'` 的文本；清洗后为空则不请求。 |
| FR-4.4 跳过中断/报错/取消 | 完成 | 跳过 `node.interrupted`；检查同 turn、位于该节点之后的 `turn-error` / `turn-max-tokens`。 |
| FR-4.5 同一 messageId 只读一次/不读历史 | 完成 | 每会话内存 readSet 去重；切换会话/刷新后建立 seq 基线，只读基线之后的新节点。 |
| FR-4.6 用户发新消息立即停止 | 完成 | `running===true` 时递增 epoch 并停止播放器。 |
| FR-4.7 流式未完成不读半截 | 完成 | 只在 turn 结束后读取终态节点。 |
| FR-5.1 Markdown 清洗 | 完成 | `src/clean.js`：代码块/行内代码、表格、URL、链接、标题、列表、强调、HTML 等；9 个单测。 |
| FR-5.2 清洗后为空不朗读 | 完成 | Host 返回 `empty_text`，客户端静默跳过。 |
| FR-5.3 按句切段 ≤300 字 | 完成 | `src/segment.js`，优先句末标点，无标点硬切，最少 20 字下界；8 个单测。 |
| FR-5.4 顺序播放/不重叠 | 完成 | 单例播放器按 index 串行 `ended` 推进，并预取下一段。 |
| FR-6.1 首次解锁音频 | 完成 | 开关/试听点击时 `unlockAudio()`（AudioContext resume + 静音 WAV 探测）。 |
| FR-6.2 顺序播放+预取 | 完成 | `/speak` 逐段请求，提前请求下一段；AbortController 取消。 |
| FR-6.3 停止 ≤0.5s、取消请求、释放资源 | 完成 | pause、移除 src、revoke Blob URL、abort fetch、POST `/abort`。 |
| FR-6.4 单段失败跳过继续 | 完成 | 播放错误提示后继续下一段，不阻塞队列。 |
| FR-6.5 同时只播一个会话 | 完成 | 模块级单例播放器，持有唯一 sessionId。 |
| FR-7.1–7.4 首次同意 | 完成 | 首次开启先弹窗；确认 POST `/consent` 后写 consentAt；取消保持关且不合成。 |
| FR-7.5 日志不含正文/Key | 完成 | 统一 logger 白名单式结构字段 + 密钥字段/超长字符串脱敏；仅记录路由、错误码、耗时、字符数。 |
| FR-7.6 Key 仅 Host 凭据 | 完成 | 仅 `ctx.credentials` record（`dsh-tts/doubao`）；响应/UI 只暴露 configured；服务缺失时豆包不可用，无明文回退。 |
| FR-8.1 卸载清理 | 完成 | 客户端 effect 清理定时器并停止播放；Host 路由/注册随 ctx.effect 释放。 |
| FR-8.2 禁用不删数据 | 完成 | 设置、凭据、会话开关仅在显式清除/关闭时变更。 |
| FR-8.3 加载失败不影响 DSH | 完成 | 客户端两类注册分别 try/catch；Host readiness 失败只影响本插件功能。 |
| 产品硬约束 | 完成 | 仅设置页勾选 + 会话头开关两个开关；默认关；无全局/输入框/单条消息朗读按钮；豆包无 Key 不伪造。 |
| API 契约 | 完成 | 13 个接口：bootstrap/settings/key/workspaces/voices/preview/consent/session-toggle/prepare/speak/abort/diagnose，统一前缀与 `{ok,...}`/`{ok:false,error:{code,message}}`。 |
| 存储 | 完成 | `%USERPROFILE%\.dsh\dsh-tts\settings.json`、`state.json`；tmp+rename 原子写，0600 尽力而为；settings 丢弃未知字段。 |
| SAPI | 完成 | PowerShell `System.Speech`，文本 base64 传入，输出 16 kHz/16-bit/mono WAV base64；`-NoProfile -NonInteractive -EncodedCommand`，未使用 `-ExecutionPolicy Bypass`。 |
| 豆包 | 完成（协议未真机） | 精确 URL/resource id/请求体/SSE 解析/15 s 超时/AbortController，错误码映射 auth/quota/rate_limited/empty_audio/synth_failed；音频 base64 置于 JSON。 |

## 2. 文件清单

```text
dsh-tts/
├─ package.json
├─ cordis.patch.yml
├─ index.js                 # Host 入口、13 个路由、门控与编排
├─ client.js                # 设置页 + 会话开关 + 自动朗读 + 单例播放器
├─ icon.svg
├─ BUILD-REPORT.md
├─ docs/DETAIL.md
├─ locale/zh.json
├─ locale/en.json
├─ src/
│  ├─ clean.js
│  ├─ config.js
│  ├─ credentials.js
│  ├─ errors.js
│  ├─ gate.js
│  ├─ http-guard.js          # 来源校验：loopback / trustedHosts / 同源 Origin
│  ├─ logger.js
│  ├─ segment.js
│  ├─ state.js
│  ├─ workspaces.js
│  └─ providers/
│     ├─ index.js
│     ├─ sapi.js
│     └─ doubao.js
├─ test/
│  ├─ gate.test.mjs
│  ├─ clean.test.mjs
│  ├─ segment.test.mjs
│  ├─ config.test.mjs
│  ├─ credentials.test.mjs    # clearKey 无 deleteRecord 时拒绝
│  ├─ lazy-services.test.mjs  # 延迟挂载服务 + ready 失效
│  ├─ http-guard.test.mjs     # 纯谓词 + 原始 HTTP Host/Origin/CT
│  └─ routes.test.mjs
└─ tools/verify-doubao.mjs
```

`src/clean.js`、`src/segment.js`、`src/providers/doubao.js`（SSE 协议基础）参考旧包可复用范围；未复用旧 `src/player.js`、Config 会话编排或 `remote.settings` 命名空间猜测。

## 3. 命令与输出

### 3.1 语法检查（全部 JS/MJS）

```bash
for f in $(find . -name '*.js' ... -o -name '*.mjs' ...); do node --check "$f"; done
# SYNTAX_EXIT=0（共 20 个 .js/.mjs）
node -e "... JSON.parse(locale/zh.json / locale/en.json) ..."
# JSON OK locale/zh.json
# JSON OK locale/en.json
```

### 3.2 单测（逐文件、显式路径、关闭隔离）

```bash
node --test --test-isolation=none test/gate.test.mjs           # tests 4  pass 4  fail 0
node --test --test-isolation=none test/clean.test.mjs          # tests 9  pass 9  fail 0
node --test --test-isolation=none test/segment.test.mjs        # tests 8  pass 8  fail 0
node --test --test-isolation=none test/config.test.mjs         # tests 11 pass 11 fail 0
node --test --test-isolation=none test/credentials.test.mjs    # tests 2  pass 2  fail 0
node --test --test-isolation=none test/lazy-services.test.mjs  # tests 1  pass 1  fail 0
node --test --test-isolation=none test/http-guard.test.mjs     # tests 14 pass 14 fail 0
node --test --test-isolation=none test/routes.test.mjs         # tests 4  pass 4  fail 0
```

合计 **53 tests / 53 pass / 0 fail**（退出码 0）。routes 测试使用真实 HTTP server + `createApp`，覆盖：门控顺序、工作区、consent、prepare/speak/abort、Key 不回显、豆包就绪切换、错误码与非法请求，以及跨站请求（`/key`、`PUT /settings`、`/preview`）403 且状态不变。http-guard 测试覆盖 loopback/trustedHosts/同源 Origin、外来 Origin/Host、`sec-fetch-site: cross-site`、缺失 Host、`text/plain` 415 与 `application/json; charset=utf-8` 通过。

### 3.3 真实 SAPI 合成（20 字）

```bash
node --input-type=module -e "import {createSapiProvider} from './src/providers/sapi.js'; ... p.synthesize({text:'这是二十个中文字符的语音合成验证测试文本', voice:'Microsoft Huihui Desktop'}) ..."
```

实测输出：

```text
voices=Microsoft Huihui Desktop|zh-CN|female; Microsoft Zira Desktop|en-US|female
chars=20 totalMs=442 synthMs=29 bytes=164684 base64=219580
riff=RIFF wave=WAVE hz=16000 ch=1 bits=16 data=164640
```

非空 WAV，格式为 16 kHz / 16-bit / mono；PowerShell 未使用执行策略绕过。

### 3.4 豆包本地协议演练（无网络、假 SSE）

```bash
node --input-type=module -e "import {synthesizeDoubao} from './src/providers/doubao.js'; ... fetchImpl 返回假 SSE ..."
# url=https://openspeech.bytedance.com/api/v3/tts/unidirectional/sse
# headers={"res":"seed-tts-2.0","hasKey":true,"reqId":true}
# body={"user":{"uid":"dsh-tts"},"req_params":{"text":"本地协议演练","speaker":"zh_female_qingchezizi_uranus_bigtts","sample_rate":24000,"audio_params":{"format":"mp3","sample_rate":24000},"additions":{}}}
# mime=audio/mpeg bytes=4
```

### 3.5 豆包真实合成工具

```bash
node tools/verify-doubao.mjs
```

```text
NOT RUN: no Doubao API key found.
Set DOUBAO_API_KEY (or DOUBAO_KEY), or store the dsh-tts/doubao api-key
record in $DSH_HOME/.credentials.yaml. Needs key; no request was made.
EXIT=2
```

### 3.6 客户端 bundle 冒烟

在 Node `vm` 中模拟 `window.__ModuleLoader__` 与最小 React/ctx：

```text
id=dsh-tts exports=apply,inject inject=["slots","locale"]
effects=4 localeKeys={"zh":87,"en":87}
injected=settings.section,settings.dshTts.item,conversation.session.header.actions
registered=dsh-tts-settings@settings.section,dsh-tts-settings-row@settings.dshTts.item,dsh-tts-toggle@conversation.session.header.actions
```

### 3.7 临时目录清理

`.codex-tmp/`（旧包/文档/asar 参考与 SAPI 临时脚本）已整体删除；确认不存在。

## 4. 未验证项及原因

1. **豆包真实云端合成 3/3 音色未跑**：环境无 `DOUBAO_API_KEY` / credentials record，`tools/verify-doubao.mjs` 按约定以退出码 2 标记 NOT RUN；没有伪造成功。真实 auth/quota/限流错误码映射因此未实测。
2. **DSH 桌面端真实安装与 UI 运行未验证**：任务要求不安装插件、不动 profile，仅在 Node 中验证 host 路由与 client bundle 注册；设置页 slot、会话头 slot、同意弹窗、自动朗读、音频解锁、跨会话停止均未在真实 Electron 渲染层跑通。
3. **IPC 桥 100KB/500KB base64 往返时延与上限未验证**：MVP T-00 要求桌面端压测；未安装插件，仅本地 HTTP server 测试。单段音频 base64 体积风险见第 5 节。
4. **真实 `ctx.credentials` 服务未连接**：单测使用内存 fake；`credentialKey('dsh-tts','doubao')` 的运行时返回形式按文档 `<owner>/<id>` 处理，并在服务暴露 helper 时调用，否则退回 `dsh-tts/doubao`。
5. **真实工作区注册表与 session cwd 未验证**：`list()` / `resolveByPath()` / `sessions.get(id).header.cwd` 使用 fake 测试，运行时字段形状未在桌面端确认。
6. **真实 trajectory 快照只做了源码契约核对**：从安装包 asar 核对 `eventNodes`、`kind:'assistant'`、`messageId`、`interrupted`、`turn-error`/`turn-max-tokens`，但未在运行中的对话里验证 hook 状态与触发节奏。
7. **真实多段长文播放/预取/停止时延未实测**：切段与播放器逻辑有单测/冒烟，但未在桌面端测多段音频、拖动停止 0.5 s 目标与预取空档。
8. **SAPI 并发/超时压力未测**：仅单次 20 字合成；未测 PowerShell 启动抖动、多段并发请求与 20 s 超时边界。
9. **插件禁用/卸载生命周期未实测**：代码使用 ctx.effect 与客户端 cleanup，但没有真实卸载操作。
10. **桌面桥真实 Host/Origin 形状未确认**：来源校验按 `dsh-voice-scribe` 的 `isTrustedApiRequest` 语义实现。已从安装包 asar 核实实际桌面传输是 **`dsh-app://app` 自定义 scheme + `forwardWebRequest`**（Electron 主进程 `protocol.handle` 转发到宿主 HTTP），不是 `file://`；转发前删除 `host/origin/sec-fetch-site` 并写入 Host 颁发的 cookie，HTTP 客户端会自动补上目标 `Host`。因此正常请求到 Host 时 Host 为后端监听地址、通常无 Origin。仍需在真实桌面端确认该形状（尤其非 loopback 绑定）。

## 5. 风险与假设

1. **SAPI 音频体积最大**：16 kHz/16-bit/mono WAV 约为每角色每秒 32 KB；300 字长段可能产生 MB 级 WAV，base64 再增约 33%。20 字实测已 165 KB WAV（约 220 KB base64），100 KB IPC 档位可能不够。缓解：句级切段通常远短于 300 字、客户端 60 s 超时；若桥上限低，后续可缩短段长或分片。
2. **豆包 SSE 行格式**：按 `data:` 行、空行分事件、`code ∈ {0,20000000}` 解析；若服务端改为无空行/多行 data/其他事件字段，需要适配。
3. **凭据 key**：假设 `credentialKey('dsh-tts','doubao')` 的运行时值为 `dsh-tts/doubao`；若服务提供 helper 则优先使用。
4. **Slot props**：假设 session slot 的 inject 收到 `sessionId`，且组件可拿到标准 `useSession`、`useTrajectory`；依据当前安装包文档与 smoke 注册，但未实机渲染。
5. **自动朗读节点契约**：已按 asar 中 `finalNode()` 的 `{kind:'assistant', seq, messageId, time, turn, blocks, interrupted}` 实现；`messageId` 缺失时跳过（宁可漏读不重复）。
6. **工作区归属**：优先 registry `sessionIds`，再 `resolveByPath(cwd)`，最后规范路径比较；若注册表 API 变化会退化为 `ungrouped`（安全侧）。
7. **播放器**：使用 HTMLAudioElement + Blob URL，未使用 Web Audio 无缝拼接；段间可能有短暂空隙。
8. **预览长度**：UI 限 30 字符合 FR；Host 仍允许最多 1000 字以防御直接 API 调用和 Windows 命令行长度。
9. **凭据缺失**：豆包 provider 标记不可用，无环境变量/明文回退；用户要求的行为保持一致。

## 6. 偏差

1. **SAPI 输出实现**：MVP 写 `SetOutputToWaveStream(MemoryStream)`；为稳定得到 16 kHz/16-bit/mono，改用 `SetOutputToAudioStream` + 手工 44 字节 WAV 头。实测格式与目标一致。
2. **Key“无效”状态**：PRD FR-1.3 提到“已配置/未配置/无效”，MVP 明确设置页只显示 `configured: true/false`；本实现遵循 MVP，无效通过试听/诊断的 `auth` 错误和 `lastError` 呈现，不新增持久化状态。
3. **额外响应字段**：GET `/settings` 在 MVP 必填字段外增加 `voice/rate/providerReady/providerReason/credentialsAvailable`；GET `/settings` 同时返回扁平与 `settings` 嵌套视图，客户端兼容读取。
4. **预览上限**：UI 30 字（FR-1.6），Host 端防御性 1000 字（避免 PowerShell 命令行超长），而不是 Host 也强制 30 字。
5. **音频解锁**：同时使用静音 WAV `<audio>` 探测与 Web Audio resume，作为桌面版兜底，未引入任何第三方库。
6. **文件补充**：新增 `BUILD-REPORT.md` 与 `tools/verify-doubao.mjs`；其余交付文件与文档目录结构一致。

## 7. 修复轮 1（审计 FAIL 整改，2026-12-05）

### P0 来源校验与请求体约束

| 项 | 修复位置 | 说明 |
|---|---|---|
| 来源校验模块 | `src/http-guard.js` | 移植 `dsh-voice-scribe` 的 `isTrustedApiRequest` 语义：必须有 Host；Host 主机名须为 loopback（`127.0.0.0/8`、`localhost`、`::1`，可带端口）或在 `trustedHosts`；`sec-fetch-site: cross-site` 拒绝；存在 Origin 时其 host 必须等于 Host；缺失/非法 Host、外来 Origin、`Origin:"null"` 一律拒绝。另导出 `buildTrustedHosts` 与 `trustedHostsFromContext`。 |
| 请求前 403 | `index.js:245`、`index.js:747` | `getTrustedHosts()` 从 injected `options.trustedHosts` 或 `ctx.get('webStartup')?.trustedHosts` 尽力读取（缓存 5 s，读取异常返回空并保留 loopback 回退，不阻断激活）。handler 在路由匹配与读取请求体之前调用 `isTrustedApiRequest`，失败返回 403 `{ok:false,error:{code:'forbidden',message:'forbidden'}}` 并记 `TTS_API_FORBIDDEN`。 |
| JSON Content-Type | `index.js:767`、`src/errors.js` | 所有 POST/PUT 要求 `Content-Type` 去参数后为 `application/json`（大小写不敏感，允许 `; charset=utf-8`），否则 415 `unsupported_media_type`；GET 不受限。 |
| 测试 | `test/http-guard.test.mjs`（14）、`test/routes.test.mjs:321` | 覆盖：同源 loopback + JSON 放行；外来 Origin、外来 Host、cross-site、缺失 Host → 403；`text/plain` → 415；charset 通过；trustedHosts 非 loopback 同源放行；`Origin:"null"` 拒绝。routes 中 `/key`、`PUT /settings`、`/preview` 跨站均 403，且 provider/configured 状态不变、无 Key 回显。 |
| 桌面桥说明 | `BUILD-REPORT.md` §4.10 | 未安装插件，无法确认真实 DSH IPC 桥的 Host/Origin 形状；按参考实现 `Origin:"null"` 会被拒绝，需在真实桌面端确认正常请求仍 200（见“仍未验证项”）。 |

### P1 运行时与界面对齐

1. **延迟服务解析**（`index.js:55`、`184-266`）：`credentials` 与 `workspaceRegistry` 改为 `resolveServices()` 懒解析，5 s TTL 缓存；`providerCredentialPort` 为稳定门面，provider 创建后仍能取到后挂载的 credentials；`ctx.on('ready')` 失效缓存。测试注入的端口/注册表仍优先且保持静态，`createApp` 可注入、可测试（`test/lazy-services.test.mjs`）。
2. **自动朗读边界**（`client.js:1484`、`1516`）：去掉 300 ms 基线与 120 ms 轮末延时；会话切换调用 `armBaseline()`，等连续两次快照末 assistant `seq` 不变才建立历史基线；轮次结束调用 `scheduleTurnEnd()`，同样等连续两次快照 `seq` 不变后再判定（约 2 s 上限兜底）。保留 `messageId` 去重、interrupted/turn-error 跳过、用户发新消息立即取消。
3. **工作区取消勾选**（`client.js:1646`，渲染门控 `2022`）：`bootstrap.workspace.allowed !== true` 时客户端将 `enabledRef`/`enabled` 置 false，并停止本会话播放，避免后台继续 `/prepare` 触发隐藏 403 噪声。

### P2 便宜修复

1. **`credentials.clearKey`**（`src/credentials.js:99-107`）：服务无 `deleteRecord` 时抛 `provider_not_configured`（unsupported 语义），不再写空 Key；有 `deleteRecord` 时正常删除。`test/credentials.test.mjs` 验证原 Key 不变、无写入。
2. **日志事件码统一**：全部改为 `TTS_*`：`TTS_TRUSTED_HOST_IGNORED`、`TTS_API_FORBIDDEN`、`TTS_API_FAILED`、`TTS_SPEECH_PREPARED`、`TTS_DOUBAO_SYNTHESIZED`、`TTS_SAPI_VOICES_FAILED`（`index.js`、`src/providers/*.js`）。
3. **DETAIL.md 纠正**：§5 改为真实的来源校验 403 / Content-Type 415 行为，明确同源且工作区未勾选才返回 `workspace_not_enabled`；§8 自动朗读改为“连续快照稳定判定”；目录树补充 `http-guard.js`。
4. **隐藏调试字段**（`index.js:785-791`）：生产返回对象仅含 `handler/dataDir/settingsStore/stateStore/credentialPort/providers`；`_speeches/_bootstrap/_sessionContext/_lastError` 仅在 `options.exposeTestHooks === true` 时挂载。

### 本轮测试证据

```text
node --check（24 个 .js/.mjs）                 SYNTAX_EXIT=0
JSON.parse(locale/zh.json, locale/en.json)     JSON OK ×2
node --test --test-isolation=none <8 个显式文件>
  gate 4 / clean 9 / segment 8 / config 11 / credentials 2 /
  lazy-services 1 / http-guard 14 / routes 4
  合计 tests 53  pass 53  fail 0             TEST_EXIT=0
真实 SAPI 20 字：chars=20 synthMs=29 bytes=164684 base64=219580；
  riff=RIFF wave=WAVE hz=16000 ch=1 bits=16 data=164640   SAPI_EXIT=0
node tools/verify-doubao.mjs                   NOT RUN（无 Key）EXIT=2
client bundle vm 冒烟：effects=4 localeKeys={"zh":87,"en":87}
  registered=dsh-tts-settings@settings.section,
  dsh-tts-settings-row@settings.dshTts.item,dsh-tts-toggle@conversation.session.header.actions
```

### 仍未验证（与原因）

1. **桌面桥 Host/Origin**：未安装插件、未改 profile，无法实测 IPC 桥请求头；`Origin:"null"` 按参考实现拒绝，若真实桥发送该值会被 403，需桌面端确认。
2. **真实豆包合成**：无 Key，`verify-doubao.mjs` 按约定 NOT RUN，未伪造成功。
3. **真实 Electron UI/E2E**：设置页、会话头开关、同意弹窗、自动朗读节奏、音频解锁与跨会话停止未在真实渲染层运行；仅 vm 冒烟与源码契约核对。
4. **真实 credentials/workspaceRegistry/trajectory hook 字段形状**：仍为 fake/源码核对。

产品约束未变：仅两个开关、默认关、首次同意、播放中点击仅停本次且保持开、关闭立即停、Key 仅在 Host credentials、响应/日志/页面不含 Key 或正文、音频 JSON+base64。未安装插件、未修改 profile，所有改动均在 `dsh-tts/` 内。

## 8. 修复轮 2（二审 PASS-WITH-RISKS 整改，2026-12-05）

二审结论 P0 已关闭；本轮只修 P1/P2，无新功能，改动全部在 `dsh-tts/` 内。

### P1-2 就绪信号（机制缺陷，优先）

| 项 | 位置 | 说明 |
|---|---|---|
| 移除无效事件 | `index.js:323` | 删除 `ctx.on('ready', invalidateServices)`；Cordis/DSH 不 emit `ready`。 |
| appReady 注册 | `index.js:157`（`registerAppReadyInvalidation`） | `ctx.get('appReady')`；仅当 `typeof onReady === 'function'` 时在 `ctx.effect` 内注册 `onReady(invalidateServices)`，disposer 反注册；兼容返回函数或 `{dispose}` 两种形式，重复 dispose 幂等。服务缺失/`get` 抛错/无 `effect` 时静默降级，绝不阻止插件激活。 |
| 测试 | `test/lazy-services.test.mjs` | 用假 `ctx.get('appReady') = { onReady(cb) {...} }` 验证：注册、`readyListener()` 后缓存失效、effect disposer 调用反注册；另测 `{dispose}` 返回值、`appReady` 缺失时激活成功。假 ctx 的 `on()` 故意 throw，证明不再依赖不存在的 `ready` 事件。 |

### P1-1 非 loopback 绑定的来源校验

| 项 | 位置 | 说明 |
|---|---|---|
| 宿主 origin 候选 | `src/http-guard.js:141`（`trustedHostsFromContext`） | 候选 = `webStartup.trustedHosts` + 宿主自身监听 authority；优先 `ctx.get('webServer')?.getOrigin()` 的 `URL.host`，绑定前/无 URL 形式时退回 `webServer.host` + `webServer.port`（再退 `webStartup.host/port`）。外部 Host 仍 403。 |
| 失败关闭 | `src/http-guard.js`、`docs/DETAIL.md` §5 | 服务缺失或 `getOrigin()` 抛错时保持 loopback-only / fail-closed；文档明确此时仅支持 loopback 绑定，非 loopback 部署需显式 `trustedHosts`。`buildTrustedHosts` 仍过滤非法条目，请求期不抛错。 |
| 测试 | `test/http-guard.test.mjs:107`、`:408` | 纯函数：`getOrigin` 返回 `http://192.168.1.10:60006` → `['192.168.1.10:60006']`；预绑定 host/port 回退；无服务 → 空。HTTP 集成：该 Host 同源放行 200；`evil.example:60006` 仍 403；默认 loopback 仍 200。 |

### P1-3 跨站回归缺口

`test/routes.test.mjs:327` 的跨站块现覆盖 `/key`、`PUT /settings`、`/preview`、`POST /consent`、`POST /session-toggle`：恶意 Origin 全部 403 `forbidden`；随后断言 `settings.consentAt === null`、`state.sessions.s1 === undefined`、`/bootstrap` 仍 `consentRequired:true` / `session.enabled:false`，并对已存在的 `settings.json` 与 `state.json` 做逐字节比较（均未变）。另加 `test/routes.test.mjs:403`：`text/plain` 的 `/session-toggle` → 415 `unsupported_media_type`，state 与文件均未变。

### P1-4 客户端开关失败回滚

`client.js:1663` 新增 `resyncFromHost()`：重新 `GET /bootstrap`，以 Host 的 `workspace.allowed`/`session.enabled` 为准落本地状态，工作区失效时隐藏并停止本会话播放。`enableSession(previousEnabled)`（`:1680`）在 POST 失败（403/409/网络）时恢复 toggle 前的 `enabled`、`enabledRef`，再 resync 后抛出原错误；`onToggle()`（`:1736`）关闭流程失败时同样恢复为 on、提示错误并 resync，避免本地与 Host 不一致。错误提示路径保留。

### P2（低风险顺手项）

1. **OPTIONS**（`index.js:811`）：显式 405 `method_not_allowed` 并带 `Allow: GET, POST, PUT`，注释说明本 API 无 CORS 意图，不再落成 404；测试见 `routes.test.mjs` 的 invalid-requests 块。
2. **tooOld**（`client.js:1819`）：判定改为 `seq <= baseline` 为主；仅当 `seq` 不可用时才用 `node.time >= mountedAt - 1000` 作辅助闸门，避免 Host/渲染层时钟漂移误杀新回复。
3. **传输事实更正**（本文件 §4.10）：已核实桌面实际传输为 `dsh-app://app` 自定义 scheme + `forwardWebRequest`（Electron `protocol.handle` → Host HTTP，转发前删除 `host/origin/sec-fetch-site`），**不是 `file://`**。

### 本轮测试证据

```text
node --check（全部 24 个 .js/.mjs）                    CHECK_ALL_EXIT=0
node --test --test-isolation=none <8 个显式 test 文件>
  gate/clean/segment/config/credentials = 4/9/8/9/4
  lazy-services 2 / http-guard 16 / routes 5
  合计 tests 57  pass 57  fail 0                     TEST_EXIT=0
真实 SAPI 20 字（Microsoft Huihui Desktop）：
  textChars=20 wallMs=813 synthMs=28 bytes=152204 base64=202940
  riff=RIFF wave=WAVE hz=16000 ch=1 bits=16 data=152160   SAPI_EXIT=0
node tools/verify-doubao.mjs                           NOT RUN（无 Key）EXIT=2
client bundle vm 冒烟：
  id=dsh-tts exports=apply,inject inject=["slots","locale"]
  effects=4 localeKeys=[87,87]
  registered=settings.section@dsh-tts-settings,
    settings.dshTts.item@dsh-tts-settings-row,
    conversation.session.header.actions@dsh-tts-toggle
```

### 仍未验证（不变）

1. **真机 Host/Origin**：已从 asar 核实转发形态，但未安装插件，未实测真实桌面请求头与非 loopback 绑定。
2. **slot 渲染**：设置页/会话头 slot 未在真实 Electron 渲染层渲染。
3. **豆包真实 SSE**：无 Key，`verify-doubao.mjs` NOT RUN，未伪造。
4. **停止 0.5s**：未在真机多段播放中计时。
