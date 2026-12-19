# dsh-tts 实现细节

DSH 桌面端「回复自动朗读」插件。Host 半负责凭据、门禁、清洗、分句与语音合成；
Client 半只负责设置页、会话头部开关、轮次结束判定与音频播放。渲染进程始终拿不到
Doubao Key，也不接触 SSE 流；音频以 base64 放在普通 JSON 中经 DSH IPC 桥返回。

## 1. 目录

```
dsh-tts/
  package.json          # dsh.bundle.patch + dsh.client
  cordis.patch.yml      # 插入插件条目
  index.js              # Host 入口：createApp/apply + /dsh-tts-api
  client.js             # Client bundle：__ModuleLoader__.load(factory)
  icon.svg              # 设置页图标
  locale/{zh,en}.json   # 文案（client.js 内嵌同一份字典）
  src/
    config.js           # settings.json 规范化、原子写、串行 store
    state.js            # state.json 会话开关、90 天清理
    credentials.js      # ctx.credentials 端口
    gate.js             # 纯门禁（固定顺序）
    clean.js            # Markdown -> 可朗读文本
    segment.js          # 句子切分，默认 ≤300 字
    workspaces.js       # 会话 -> 工作区归属
    logger.js           # Key/正文脱敏日志
    http-guard.js       # 来源校验（loopback/trustedHosts/同源 Origin）
    errors.js           # TtsError + 公开错误码
    providers/
      index.js          # provider 注册、音色选择、就绪探测
      sapi.js           # Windows System.Speech 本地合成
      doubao.js         # 豆包 Seed TTS 2.0 SSE 合成
  test/                 # gate/clean/segment/config/routes
  tools/verify-doubao.mjs
```

## 2. 产品行为

- 只有两个开关：设置页「启用朗读的工作区」复选框，以及会话头部的朗读按钮。
  没有第三个全局自动朗读开关，没有输入框旁开关，没有单条消息「朗读本条」按钮。
- 默认关闭。会话开关按 `sessionId` 持久化在 `state.json`，缺失即关闭。
- 首次开启需要一次性同意（`consentAt`）。豆包方案会明确提示文本上传云端且可能计费；
  SAPI 方案提示仅本机合成。拒绝则不开启。
- 正在播放时点击会话按钮：停止本次播放，但保持开关为开。
- 关闭开关：立即停止播放，并停止后续自动朗读。
- 自动朗读只在「轮次正常结束」发生，即会话 `running` 从 true 变为 false。只读该轮
  最后一条有可见正文的 assistant 消息；跳过 interrupted、tool/thinking、空文本、
  turn-error、turn-max-tokens；同一条 `messageId` 只读一次；切换会话或刷新页面不读历史；
  用户发新消息（`running` 变 true）立即停止。
- 中途开启开关时，基线推进到当前最新 assistant 序号，不补读已有历史。
- 播放队列按段顺序合成与播放，下一段预取；`/abort` 会中止未完成的合成。

## 3. Host API

挂载方式：

```js
export const inject = ['webServer']
ctx.effect(() => ctx.webServer.register({
  kind: 'prefix',
  path: '/dsh-tts-api',
  handler,
}), 'dsh-tts: API routes')
```

所有响应为 `{ ok: true, ... }` 或 `{ ok: false, error: { code, message } }`；
`message` 是固定英文，不包含 Key、回复正文或 provider 原始响应。

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/bootstrap?sessionId=` | 工作区归属、会话开关、同意、provider 就绪、有效音色 |
| GET | `/settings` | provider/voice/rate/voices/allowedWorkspaces/consent/凭据状态 |
| PUT | `/settings` | 修改 provider、voice、rate、allowedWorkspaces；换 provider 重置 voice |
| POST | `/key` | `{action:"set",key}` / `{action:"clear"}`；永不回显 Key |
| GET | `/workspaces` | `{items:[{id,path,name}],source}`；保留已失效的已勾选路径 |
| GET | `/voices?provider=` | `{items:[{id,name,locale,gender}]}` |
| POST | `/preview` | 清洗+选择音色+就绪检查后合成，不经自动朗读门禁；文本上限 1000 字符（Windows 命令行限制） |
| POST | `/consent` | 首次写入 `consentAt`，后续不变 |
| POST | `/session-toggle` | `{sessionId,enabled}`；开启需同意/工作区/provider |
| POST | `/prepare` | 完整门禁 + 清洗 + 300 字切分，返回 speechId 与分段 |
| POST | `/speak` | `{speechId,index}`，Host 合成后返回 base64 音频 |
| POST | `/abort` | 中止该 speechId 所有合成并删除 |
| POST | `/diagnose` | SAPI、豆包、当前 provider、最近错误（只含 code） |

门禁顺序固定：`workspace_not_enabled` → `session_off` → `consent_required` →
`provider_not_configured`。`/prepare` 和 `/speak` 都会重新过门禁；关闭开关后已排队的
分段也无法继续合成。

错误码：`workspace_not_enabled`、`session_off`、`consent_required`、
`provider_not_configured`、`bad_voice`、`empty_text`、`too_long`、`auth`、`quota`、
`rate_limited`、`empty_audio`、`synth_failed`、`play_failed`、`bad_request`、
`not_found`、`internal`。

speech 条目 TTL 10 分钟、最多 20 条；正文上限 5000 字；请求体上限 128 KiB。

## 4. 存储与凭据

- `%USERPROFILE%\.dsh\dsh-tts\settings.json`：`version`、`provider`、`voice`、`rate`、
  `allowedWorkspaces`、`consentAt`。规范化时丢弃未知字段，因此 Key 无法混入。
- `%USERPROFILE%\.dsh\dsh-tts\state.json`：`{version,sessions:{[sessionId]:{enabled,updatedAt}}}`。
  90 天未更新的条目在读取/写入时清理。
- 两个文件均为「同目录临时文件 + rename」原子写，尽量 chmod 0600；JSON 为 UTF-8。
- 读写通过 promise 链串行化，避免并发 PUT 丢更新。
- 豆包 Key 只通过 `ctx.credentials`，key 名 `dsh-tts/doubao`，记录形状
  `{kind:"api-key",key}`；`set` 用 `modifyRecord`，`clear` 优先 `deleteRecord`。
  凭据服务缺失时豆包不可用，绝不回退明文保存。
- `src/logger.js` 丢弃名称含 `key/token/secret/authorization/password/credential` 的字段，
  并截断超长字符串；正常日志只记录路由、错误码、耗时、分段数量、字数。

## 5. 工作区归属

Host 侧解析，Client 不猜：

1. `workspaceRegistry.list()` 中 `sessionIds` 包含当前 session；
2. 会话实时 `header.cwd` 经 `workspaceRegistry.resolveByPath(cwd)`；
3. 原始 cwd 与已勾选路径做 Windows 大小写不敏感、斜杠归一化比较；
4. 无归属时 `ungrouped`，按钮不显示。

未勾选工作区的会话不显示按钮。Host 对每个请求先做来源校验：非 loopback 且不在
`trustedHosts`、缺少 Host、`sec-fetch-site: cross-site` 或 Origin 与 Host 不一致时，
在读取请求体之前直接返回 403 `forbidden`；同源但工作区未勾选的请求才返回
`workspace_not_enabled`。所有 POST/PUT 还要求 `Content-Type: application/json`，
否则返回 415 `unsupported_media_type`（GET 不受限）。`OPTIONS` 显式返回 405
`method_not_allowed`：本 API 无 CORS 意图，不授予任何预检。

`trustedHosts` 的候选在每次缓存刷新时重建：`ctx.get('webStartup')?.trustedHosts`，
加上宿主自身的监听地址——优先 `ctx.get('webServer')?.getOrigin()` 的 host:port
（端口绑定后可用），绑定前退到 `webServer.host` + `webServer.port` /
`webStartup.host` + `webStartup.port`。因此当 DSH 绑定非 loopback 地址时，其自身
Host 头会放行，其他外部 Host 仍 403。若宿主未暴露这些服务或 `getOrigin()` 抛错，
插件按**仅支持 loopback 绑定**降级并保持 fail-closed；此时非 loopback 部署需通过
`trustedHosts` 显式加入。服务缺失不阻止插件激活。

延迟挂载的服务（`credentials`、`workspaceRegistry`、`webServer`）以 5 秒 TTL 重新
解析；DSH 不触发 `ctx.on('ready')`，插件改用 `ctx.get('appReady')?.onReady(cb)`
在启动提交后立即失效缓存，并在 `ctx.effect` 的 disposer 中反注册（兼容返回函数或
`{dispose}` 两种形式）。`appReady` 不存在时静默跳过。

## 6. SAPI（本机）

- PowerShell `System.Speech.Synthesis.SpeechSynthesizer`，枚举 `GetInstalledVoices()`，
  默认选择第一个已启用音色（本机通常是 Microsoft Huihui Desktop）。
- 通过 `SetOutputToAudioStream` 输出 16 kHz / 16-bit / mono 原始 PCM，Node 侧补 44 字节
  RIFF/WAVE 头。`SetOutputToWaveStream` 没有所需的两参数重载，这是刻意偏差。
- PowerShell 使用 `-NoProfile -NonInteractive -EncodedCommand`（UTF-16LE base64），
  不修改、不绕过执行策略；文本与音色名以 base64 嵌入脚本，不经过 shell 拼接。
- 20 秒超时、abort 时 kill 子进程、stdout 上限 64 MiB、音色列表缓存 60 秒。

## 7. 豆包 Seed TTS 2.0

- `POST https://openspeech.bytedance.com/api/v3/tts/unidirectional/sse`
- 请求头：`X-Api-Key`、`X-Api-Resource-Id: seed-tts-2.0`、`X-Api-Request-Id: <uuid>`。
- 请求体：

```json
{
  "user": { "uid": "dsh-tts" },
  "req_params": {
    "text": "…",
    "speaker": "voice_type",
    "sample_rate": 24000,
    "audio_params": { "format": "mp3", "sample_rate": 24000 },
    "additions": {}
  }
}
```

- SSE `data:` JSON；业务码 `0` 与 `20000000` 为成功，`data` 为 base64 音频分片。
  Host 聚合为完整 base64 后再返回，Client 不建立 SSE/长连接。
- 15 秒 AbortController 超时；同时响应调用方信号。HTTP 401/403→auth、402→quota、
  429→rate_limited，其余→synth_failed；业务码含额度/限流/鉴权关键词时分别映射。
- 内置音色：团子 `ICL_uranus_zh_female_ruanmengtuanzi_tob`、
  清澈梓梓 `zh_female_qingchezizi_uranus_bigtts`、
  懒音绵宝 `zh_male_lanyinmianbao_uranus_bigtts`。
  设置页「高级」允许手填任意 voice_type。

## 8. Client

- bundle 形状：

```js
window.__ModuleLoader__.load({
  id: 'dsh-tts',
  factory: (require) => {
    const React = require('react')
    // …
    module.exports = { apply, inject }
    return module.exports
  },
})
```

`inject = ['slots','locale']`，不 require 任何 Host UI 包，不使用 JSX。

- 设置区：`settings.section` 注入 `dsh-tts-settings` 区块（order 40），内部渲染
  `settings.dshTts.item`（`kind:'list', scope:'root'`）。行内提供 provider、voice、
  自定义 voice_type、工作区复选框、Key 设置/清除、试听、诊断。
- 会话按钮：`conversation.session.header.actions`（`kind:'list', scope:'session'`，
  order 20），`inject:(sessionId)=>({t,sessionId})`。防御性读取 `useSession` 的
  `running` 与 `useTrajectory` 的 `eventNodes`；缺少 hook 时只显示按钮、不自动朗读。
  工作区未启用或 bootstrap 失败时不渲染。
- 播放器为模块级单例：复用一个 `HTMLAudioElement`，Blob URL 播放，顺序队列 +
  下一段预取，`AbortController` 取消，停止时立即 pause/revoke 并 `POST /abort`。
  停止到静音的延迟目标 < 0.5 秒。
- 自动朗读判定不依赖固定延时：会话切换后等 `eventNodes` 连续两次快照的末 assistant
  seq 不变才建立「最新 seq」基线；轮次结束时同样等末 seq 连续两次快照不变（约 2 s
  上限）再决定读哪条，避免慢轨迹漏读或读到半截。另用节点 `time` 与挂载时间比较跳过
  历史；`messageId` 去重集合按会话保存。
- 样式只使用 `--dsw-alias-*` 主题变量，固定定位的同意弹窗与错误提示不依赖主题结构。

## 9. 验证

```bash
node --check index.js
node --check client.js
# 其余 src/*.js、tools/*.mjs 同法逐个检查
node --test --test-isolation=none test/gate.test.mjs
node --test --test-isolation=none test/clean.test.mjs
node --test --test-isolation=none test/segment.test.mjs
node --test --test-isolation=none test/config.test.mjs
node --test --test-isolation=none test/routes.test.mjs
node tools/verify-doubao.mjs   # 无 Key 时输出 NOT RUN / needs key，退出码 2
```

真实 SAPI 合成、豆包联网结果与未验证项记录在 `BUILD-REPORT.md`。
