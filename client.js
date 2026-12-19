// dsh-tts — browser half (client plugin bundle).
//
// Loaded by dsh-client-modules through the vendored cordis Loader's lazy-CJS
// module table (window.__ModuleLoader__.load). The factory body is plain CJS;
// only React is required from the shell module table. No host UI packages.
//
// The renderer never sees an API key or assistant text leaving the Host: it
// asks /dsh-tts-api for bootstrap state and sends the visible assistant text
// only when a turn ends with auto-read enabled.

window.__ModuleLoader__.load({
	id: "dsh-tts",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		const React = require("react");
		const h = React.createElement;

		const NS = "settings.dshTts";
		const API_PREFIX = "/dsh-tts-api";
		const SETTINGS_EVENT = "dsh-tts:settings-changed";
		const SILENT_WAV = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAgD4AAAB9AAACABAAZGF0YQAAAAA=";

		/** Nested per-locale dictionaries (the shape DSH's locale service expects). */
		const LOCALE = {
			zh: {
				"section.title": "语音朗读",
				"provider.title": "音色源",
				"provider.sapi": "系统音色（本机，不上传）",
				"provider.doubao": "豆包 Seed TTS（云端）",
				"provider.ready": "当前音色源可用",
				"provider.notReady": "当前音色源不可用",
				"voice.title": "音色",
				"voice.empty": "没有可用音色",
				"voice.customOption": "自定义音色：{id}",
				"advanced.title": "高级：自定义豆包 voice_type",
				"voice.customPlaceholder": "粘贴 voice_type，例如 zh_female_...",
				"voice.customHint": "留空则使用内置音色。自定义音色会在云端合成时使用，可能产生费用。",
				"voice.customApply": "应用自定义音色",
				"workspaces.title": "启用朗读的工作区",
				"workspaces.empty": "没有可用的工作区列表。",
				"workspaces.hint": "只有勾选的工作区会显示会话朗读开关；未勾选时接口也会拒绝。",
				"workspaces.addPlaceholder": "手动输入工作区路径，例如 D:\\work\\demo",
				"workspaces.add": "添加路径",
				"key.title": "豆包 API Key",
				"key.placeholder": "粘贴 API Key（只保存到本机凭据库）",
				"key.save": "保存 Key",
				"key.clear": "清除 Key",
				"key.configured": "Key 已配置",
				"key.missing": "Key 未配置",
				"key.unsupported": "当前 profile 不支持凭据存储，豆包音色不可用；不会回退为明文保存。",
				"key.hint": "Key 只保存在 Host 侧凭据库；设置页、响应和日志都不会回显。",
				"preview.title": "试听",
				"preview.placeholder": "输入 10–30 字试听文本",
				"preview.default": "你好，这是一段语音朗读测试。",
				"preview.play": "试听",
				"preview.busy": "合成中…",
				"diagnose.title": "诊断",
				"diagnose.run": "运行诊断",
				"diagnose.busy": "诊断中…",
				"diagnose.provider": "当前音色源",
				"diagnose.sapi": "系统音色",
				"diagnose.doubao": "豆包",
				"diagnose.voices": "音色数",
				"diagnose.lastError": "最近错误",
				"diagnose.ok": "可用",
				"diagnose.fail": "不可用",
				"status.loading": "正在读取设置…",
				"status.loadFailed": "设置读取失败",
				"status.saved": "已保存",
				"status.keySaved": "Key 已保存",
				"status.keyCleared": "Key 已清除",
				"status.previewPlaying": "正在播放试听",
				"status.diagnosed": "诊断完成",
				"toggle.offHint": "自动朗读：关（点击开启）",
				"toggle.onHint": "自动朗读：开（点击关闭）",
				"toggle.playingHint": "正在朗读，点击停止本次",
				"toggle.busy": "处理中…",
				"consent.title": "开启自动朗读",
				"consent.body": "开启后，每轮回复正常结束时自动朗读该轮最后一条有正文的回复。开关默认关闭，可随时关闭；关闭后会立即停止播放。",
				"consent.doubao": "当前使用豆包云端音色：清洗后的回复文本会发送到豆包服务，可能产生费用。",
				"consent.sapi": "当前使用系统音色：文本只在本机合成，不会上传。",
				"consent.cancel": "取消",
				"consent.agree": "同意并开启",
				"notice.stopped": "已停止本次朗读",
				"notice.playFailedSegment": "播放失败，已跳过该段",
				"notice.autoReadFailed": "自动朗读失败",
				"errors.workspace_not_enabled": "当前工作区未启用朗读",
				"errors.session_off": "本会话朗读开关未开启",
				"errors.consent_required": "需要先同意自动朗读",
				"errors.provider_not_configured": "当前音色源不可用，请检查设置",
				"errors.bad_voice": "所选音色不可用",
				"errors.empty_text": "没有可朗读的正文",
				"errors.too_long": "文本过长",
				"errors.auth": "豆包 Key 无效或鉴权失败",
				"errors.quota": "豆包额度不足",
				"errors.rate_limited": "豆包请求被限流，请稍后再试",
				"errors.empty_audio": "豆包没有返回音频",
				"errors.synth_failed": "语音合成失败",
				"errors.play_failed": "播放失败",
				"errors.bad_request": "请求参数错误",
				"errors.not_found": "请求的资源不存在",
				"errors.forbidden": "请求来源被拒绝",
				"errors.unsupported_media_type": "请求格式不受支持",
				"errors.internal": "内部错误",
				"errors.network": "无法连接 Host 服务",
				"errors.timeout": "请求超时",
				"errors.aborted": "请求已取消",
				"reason.no_key": "未配置 Key",
				"reason.no_voices": "没有可用系统音色",
				"reason.credential_storage_unavailable": "profile 不支持凭据存储",
				"reason.unavailable": "音色服务不可用",
				"reason.unknown_provider": "未知音色源",
				"reason.unsupported": "不支持",
				"reason.read_failed": "读取凭据失败",
			},
			en: {
				"section.title": "Read aloud",
				"provider.title": "Voice provider",
				"provider.sapi": "System voices (local, nothing uploaded)",
				"provider.doubao": "Doubao Seed TTS (cloud)",
				"provider.ready": "The selected provider is ready",
				"provider.notReady": "The selected provider is not ready",
				"voice.title": "Voice",
				"voice.empty": "No voices available",
				"voice.customOption": "Custom voice: {id}",
				"advanced.title": "Advanced: custom Doubao voice_type",
				"voice.customPlaceholder": "Paste a voice_type, e.g. zh_female_...",
				"voice.customHint": "Leave blank to use a built-in voice. Custom voices are synthesized in the cloud and may cost money.",
				"voice.customApply": "Apply custom voice",
				"workspaces.title": "Workspaces with read-aloud",
				"workspaces.empty": "No workspaces listed.",
				"workspaces.hint": "Only checked workspaces show the session toggle; the host also rejects unchecked ones.",
				"workspaces.addPlaceholder": "Enter a workspace path, e.g. D:\\work\\demo",
				"workspaces.add": "Add path",
				"key.title": "Doubao API key",
				"key.placeholder": "Paste an API key (stored only in the local credential store)",
				"key.save": "Save key",
				"key.clear": "Clear key",
				"key.configured": "Key configured",
				"key.missing": "Key not configured",
				"key.unsupported": "This profile has no credential storage, so Doubao voices are unavailable. There is no plaintext fallback.",
				"key.hint": "The key stays in the host credential store; settings, responses and logs never echo it.",
				"preview.title": "Preview",
				"preview.placeholder": "Enter 10–30 characters",
				"preview.default": "Hello, this is a voice test.",
				"preview.play": "Preview",
				"preview.busy": "Synthesizing…",
				"diagnose.title": "Diagnostics",
				"diagnose.run": "Run diagnostics",
				"diagnose.busy": "Checking…",
				"diagnose.provider": "Selected provider",
				"diagnose.sapi": "System voices",
				"diagnose.doubao": "Doubao",
				"diagnose.voices": "voices",
				"diagnose.lastError": "Last error",
				"diagnose.ok": "ready",
				"diagnose.fail": "not ready",
				"status.loading": "Loading settings…",
				"status.loadFailed": "Failed to load settings",
				"status.saved": "Saved",
				"status.keySaved": "Key saved",
				"status.keyCleared": "Key cleared",
				"status.previewPlaying": "Playing preview",
				"status.diagnosed": "Diagnostics complete",
				"toggle.offHint": "Auto-read: off (click to enable)",
				"toggle.onHint": "Auto-read: on (click to disable)",
				"toggle.playingHint": "Reading aloud; click to stop this playback",
				"toggle.busy": "Working…",
				"consent.title": "Enable auto-read",
				"consent.body": "When enabled, the last visible assistant reply of each normally finished turn is read aloud. It is off by default and can be turned off at any time; turning it off stops playback immediately.",
				"consent.doubao": "The Doubao cloud voice is selected: cleaned reply text is sent to Doubao and may incur charges.",
				"consent.sapi": "A system voice is selected: text is synthesized locally and is not uploaded.",
				"consent.cancel": "Cancel",
				"consent.agree": "Agree and enable",
				"notice.stopped": "Playback stopped",
				"notice.playFailedSegment": "Playback failed; skipped this segment",
				"notice.autoReadFailed": "Auto-read failed",
				"errors.workspace_not_enabled": "Read-aloud is not enabled for this workspace",
				"errors.session_off": "Read-aloud is off for this session",
				"errors.consent_required": "Consent is required first",
				"errors.provider_not_configured": "The selected provider is not ready; check settings",
				"errors.bad_voice": "The selected voice is unavailable",
				"errors.empty_text": "There is no visible text to read",
				"errors.too_long": "The text is too long",
				"errors.auth": "Doubao rejected the key",
				"errors.quota": "Doubao quota is exhausted",
				"errors.rate_limited": "Doubao is rate limiting requests; try again later",
				"errors.empty_audio": "Doubao returned no audio",
				"errors.synth_failed": "Speech synthesis failed",
				"errors.play_failed": "Playback failed",
				"errors.bad_request": "Invalid request",
				"errors.not_found": "Requested resource not found",
				"errors.forbidden": "Request origin rejected",
				"errors.unsupported_media_type": "Unsupported request format",
				"errors.internal": "Internal error",
				"errors.network": "Cannot reach the host service",
				"errors.timeout": "Request timed out",
				"errors.aborted": "Request cancelled",
				"reason.no_key": "key not configured",
				"reason.no_voices": "no system voices installed",
				"reason.credential_storage_unavailable": "profile has no credential storage",
				"reason.unavailable": "voice service unavailable",
				"reason.unknown_provider": "unknown provider",
				"reason.unsupported": "unsupported",
				"reason.read_failed": "cannot read credential",
			},
		};

		//#region host API
		async function request(path, options) {
			const opts = options || {};
			const controller = new AbortController();
			const timer = setTimeout(() => {
				try {
					controller.abort();
				} catch {
					/* ignore */
				}
			}, opts.timeoutMs || 30000);
			const onAbort = () => {
				try {
					controller.abort();
				} catch {
					/* ignore */
				}
			};
			if (opts.signal) {
				if (opts.signal.aborted) onAbort();
				else opts.signal.addEventListener("abort", onAbort, { once: true });
			}
			try {
				const init = {
					method: opts.method || "GET",
					signal: controller.signal,
					headers: {},
				};
				if (opts.body !== undefined) {
					init.headers["content-type"] = "application/json";
					init.body = JSON.stringify(opts.body);
				}
				const res = await fetch(API_PREFIX + path, init);
				let data = null;
				try {
					data = await res.json();
				} catch {
					data = null;
				}
				if (!res.ok || !data || data.ok !== true) {
					const error = new Error("API request failed");
					error.code =
						data && data.error && typeof data.error.code === "string"
							? data.error.code
							: res.status === 403
								? "session_off"
								: "internal";
					error.status = res.status;
					throw error;
				}
				return data;
			} catch (error) {
				if (error && typeof error.code === "string" && (error.code !== "internal" || error.status)) {
					throw error;
				}
				const wrapped = new Error("network request failed");
				if (error && error.name === "AbortError") {
					wrapped.code = opts.signal && opts.signal.aborted ? "aborted" : "timeout";
				} else {
					wrapped.code = "network";
				}
				throw wrapped;
			} finally {
				clearTimeout(timer);
				if (opts.signal) opts.signal.removeEventListener("abort", onAbort);
			}
		}

		function apiPathBootstrap(sessionId) {
			return "/bootstrap?sessionId=" + encodeURIComponent(sessionId);
		}
		//#endregion

		//#region player (module singleton)
		const playerListeners = new Set();
		let audioEl = null;
		let sharedAudioContext = null;
		let playGeneration = 0;
		let activeSpeechId = null;
		let activeControllers = new Set();
		let prefetched = new Map();
		let activeObjectUrl = null;
		let pendingFinish = null;
		let playState = {
			playing: false,
			sessionId: null,
			index: 0,
			total: 0,
			errorCode: null,
			errorAt: 0,
		};

		function getAudio() {
			if (!audioEl) {
				audioEl = new Audio();
				audioEl.preload = "auto";
			}
			return audioEl;
		}

		function getPlayerState() {
			return { ...playState };
		}

		function emitPlayer() {
			const snapshot = getPlayerState();
			for (const listener of [...playerListeners]) {
				try {
					listener(snapshot);
				} catch {
					/* a broken listener must not stop playback */
				}
			}
		}

		function subscribePlayer(listener) {
			playerListeners.add(listener);
			return () => playerListeners.delete(listener);
		}

		function setPlayerError(code) {
			playState = { ...playState, errorCode: code || "internal", errorAt: Date.now() };
			emitPlayer();
		}

		function cleanupAudio() {
			if (activeObjectUrl) {
				try {
					URL.revokeObjectURL(activeObjectUrl);
				} catch {
					/* ignore */
				}
				activeObjectUrl = null;
			}
			const audio = getAudio();
			try {
				audio.pause();
			} catch {
				/* ignore */
			}
			try {
				audio.removeAttribute("src");
				audio.load();
			} catch {
				/* ignore */
			}
		}

		function finishPending() {
			const finish = pendingFinish;
			pendingFinish = null;
			if (finish) finish();
		}

		function stopPlayback() {
			playGeneration += 1;
			const speechId = activeSpeechId;
			activeSpeechId = null;
			for (const controller of activeControllers) {
				try {
					controller.abort();
				} catch {
					/* ignore */
				}
			}
			activeControllers = new Set();
			prefetched = new Map();
			cleanupAudio();
			finishPending();
			if (speechId) {
				void request("/abort", {
					method: "POST",
					body: { speechId },
					timeoutMs: 8000,
				}).catch(() => {});
			}
			if (
				playState.playing ||
				playState.sessionId !== null ||
				playState.errorCode !== null
			) {
				playState = {
					playing: false,
					sessionId: null,
					index: 0,
					total: 0,
					errorCode: null,
					errorAt: 0,
				};
				emitPlayer();
			}
		}

		function base64ToBlob(base64, mime) {
			const binary = atob(base64);
			const bytes = new Uint8Array(binary.length);
			for (let i = 0; i < binary.length; i += 1) {
				bytes[i] = binary.charCodeAt(i);
			}
			return new Blob([bytes], { type: mime || "audio/mpeg" });
		}

		function playBlob(base64, mime, generation) {
			return new Promise((resolve) => {
				const audio = getAudio();
				cleanupAudio();
				let url;
				try {
					url = URL.createObjectURL(base64ToBlob(base64, mime));
				} catch {
					if (generation === playGeneration) setPlayerError("play_failed");
					resolve();
					return;
				}
				activeObjectUrl = url;
				let finished = false;
				const finish = () => {
					if (finished) return;
					finished = true;
					if (pendingFinish === finish) pendingFinish = null;
					try {
						audio.removeEventListener("ended", onEnded);
						audio.removeEventListener("error", onError);
					} catch {
						/* ignore */
					}
					if (activeObjectUrl === url) {
						try {
							URL.revokeObjectURL(url);
						} catch {
							/* ignore */
						}
						activeObjectUrl = null;
					}
					resolve();
				};
				const onEnded = () => finish();
				const onError = () => {
					if (generation === playGeneration) setPlayerError("play_failed");
					finish();
				};
				audio.addEventListener("ended", onEnded);
				audio.addEventListener("error", onError);
				pendingFinish = finish;
				try {
					audio.src = url;
				} catch {
					onError();
					return;
				}
				let attempt = null;
				try {
					attempt = audio.play();
				} catch {
					onError();
					return;
				}
				if (attempt && typeof attempt.then === "function") {
					attempt.catch(() => {
						if (generation === playGeneration) setPlayerError("play_failed");
						finish();
					});
				}
			});
		}

		async function fetchSegment(speechId, index, generation) {
			const controller = new AbortController();
			activeControllers.add(controller);
			try {
				const data = await request("/speak", {
					method: "POST",
					body: { speechId, index },
					signal: controller.signal,
					timeoutMs: 60000,
				});
				if (generation !== playGeneration) return { aborted: true };
				if (typeof data.audioBase64 !== "string" || !data.audioBase64) {
					return { error: "empty_audio" };
				}
				return {
					audioBase64: data.audioBase64,
					mime: typeof data.mime === "string" ? data.mime : "audio/mpeg",
				};
			} catch (error) {
				if (generation !== playGeneration) return { aborted: true };
				return { error: (error && error.code) || "synth_failed" };
			} finally {
				activeControllers.delete(controller);
			}
		}

		function requestSegment(speechId, index, generation) {
			if (prefetched.has(index)) return prefetched.get(index);
			const promise = fetchSegment(speechId, index, generation);
			prefetched.set(index, promise);
			return promise;
		}

		async function playSegments(input) {
			if (
				!input ||
				typeof input.speechId !== "string" ||
				!input.speechId ||
				!Array.isArray(input.segments) ||
				input.segments.length === 0
			) {
				return;
			}
			stopPlayback();
			const generation = playGeneration;
			activeSpeechId = input.speechId;
			prefetched = new Map();
			playState = {
				playing: true,
				sessionId: typeof input.sessionId === "string" ? input.sessionId : null,
				index: 0,
				total: input.segments.length,
				errorCode: null,
				errorAt: 0,
			};
			emitPlayer();
			let next = requestSegment(input.speechId, 0, generation);
			for (let i = 0; i < input.segments.length; i += 1) {
				if (generation !== playGeneration) return;
				const current = next;
				next =
					i + 1 < input.segments.length
						? requestSegment(input.speechId, i + 1, generation)
						: null;
				const result = await current;
				if (generation !== playGeneration) return;
				if (result.aborted) return;
				if (result.error) {
					setPlayerError(result.error);
					continue;
				}
				await playBlob(result.audioBase64, result.mime, generation);
				if (generation !== playGeneration) return;
				playState = { ...playState, index: i + 1 };
				emitPlayer();
			}
			if (generation !== playGeneration) return;
			activeSpeechId = null;
			prefetched = new Map();
			playState = {
				...playState,
				playing: false,
				sessionId: null,
				index: input.segments.length,
			};
			emitPlayer();
		}

		async function playSingle(audioBase64, mime) {
			if (typeof audioBase64 !== "string" || !audioBase64) return;
			stopPlayback();
			const generation = playGeneration;
			playState = {
				playing: true,
				sessionId: null,
				index: 0,
				total: 1,
				errorCode: null,
				errorAt: 0,
			};
			emitPlayer();
			await playBlob(audioBase64, mime, generation);
			if (generation === playGeneration) {
				playState = { ...playState, playing: false };
				emitPlayer();
			}
		}

		function unlockAudio() {
			try {
				const Ctx = window.AudioContext || window.webkitAudioContext;
				if (Ctx) {
					if (!sharedAudioContext) sharedAudioContext = new Ctx();
					if (sharedAudioContext.state === "suspended") {
						const resumed = sharedAudioContext.resume();
						if (resumed && typeof resumed.catch === "function") resumed.catch(() => {});
					}
				}
			} catch {
				/* ignore */
			}
			try {
				const probe = new Audio(SILENT_WAV);
				probe.muted = true;
				const attempt = probe.play();
				if (attempt && typeof attempt.catch === "function") attempt.catch(() => {});
			} catch {
				/* ignore */
			}
		}
		//#endregion

		//#region trajectory helpers
		const readSets = new Map();

		function readSetFor(sessionId) {
			let set = readSets.get(sessionId);
			if (!set) {
				set = new Set();
				readSets.set(sessionId, set);
			}
			if (set.size > 1000) {
				const first = set.values().next().value;
				if (first !== undefined) set.delete(first);
			}
			return set;
		}

		function assistantText(node) {
			if (!node || node.kind !== "assistant" || !Array.isArray(node.blocks)) return "";
			return node.blocks
				.filter((block) => block && block.kind === "text" && typeof block.text === "string")
				.map((block) => block.text)
				.join("\n");
		}

		function latestAssistantSeq(nodes) {
			let latest = 0;
			if (!Array.isArray(nodes)) return latest;
			for (const node of nodes) {
				if (node && node.kind === "assistant" && Number.isFinite(node.seq) && node.seq > latest) {
					latest = node.seq;
				}
			}
			return latest;
		}

		function lastAssistantTextNode(nodes) {
			if (!Array.isArray(nodes)) return null;
			for (let i = nodes.length - 1; i >= 0; i -= 1) {
				const node = nodes[i];
				if (node && node.kind === "assistant" && assistantText(node).trim()) return node;
			}
			return null;
		}

		function turnFailedAfter(nodes, node) {
			if (!Array.isArray(nodes)) return false;
			for (const candidate of nodes) {
				if (!candidate) continue;
				if (candidate.kind !== "turn-error" && candidate.kind !== "turn-max-tokens") continue;
				if (candidate.turn !== node.turn) continue;
				if (Number.isFinite(candidate.seq) && Number.isFinite(node.seq) && candidate.seq > node.seq) {
					return true;
				}
			}
			return false;
		}
		//#endregion

		//#region settings UI
		const INPUT_STYLE = {
			width: "100%",
			boxSizing: "border-box",
			padding: "6px 8px",
			border: "1px solid var(--dsw-alias-border-l2)",
			borderRadius: 6,
			background: "var(--dsw-alias-bg-layer-1)",
			color: "var(--dsw-alias-label-primary)",
			fontSize: 12,
			fontFamily: "inherit",
		};
		const BUTTON_STYLE = {
			padding: "5px 10px",
			border: "1px solid var(--dsw-alias-border-l2)",
			borderRadius: 6,
			background: "var(--dsw-alias-bg-layer-1)",
			color: "var(--dsw-alias-label-primary)",
			cursor: "pointer",
			fontSize: 12,
			fontFamily: "inherit",
		};
		const FIELD_LABEL_STYLE = {
			fontSize: 12,
			fontWeight: 600,
			color: "var(--dsw-alias-label-primary)",
		};
		const HINT_STYLE = {
			fontSize: 11,
			lineHeight: 1.5,
			color: "var(--dsw-alias-label-secondary)",
		};

		function Field(props) {
			return h(
				"div",
				{ style: { display: "flex", flexDirection: "column", gap: 6 } },
				props.label
					? h("div", { style: FIELD_LABEL_STYLE }, props.label)
					: null,
				props.children,
				props.hint ? h("div", { style: HINT_STYLE }, props.hint) : null,
			);
		}

		function SettingsSection(props) {
			const renderSlot =
				props && typeof props.renderSlot === "function" ? props.renderSlot : null;
			return h(
				"div",
				{
					style: {
						display: "flex",
						flexDirection: "column",
						gap: 12,
						padding: "16px 0",
					},
				},
				renderSlot ? renderSlot("settings.dshTts.item", {}) : null,
			);
		}

		function SettingsRow(props) {
			const t =
				props && typeof props.t === "function"
					? props.t
					: (key) => key;
			function tr(key) {
				try {
					const value = t(key);
					return typeof value === "string" ? value : key;
				} catch {
					return key;
				}
			}
			function errorText(error) {
				const key = "errors." + ((error && error.code) || "internal");
				const value = tr(key);
				return value === key ? tr("errors.internal") : value;
			}
			function reasonText(reason) {
				if (!reason) return "";
				const key = "reason." + reason;
				const value = tr(key);
				return value === key ? String(reason) : value;
			}

			const [view, setView] = React.useState(null);
			const [workspaces, setWorkspaces] = React.useState([]);
			const [workspaceInput, setWorkspaceInput] = React.useState("");
			const [loading, setLoading] = React.useState(true);
			const [saving, setSaving] = React.useState(false);
			const [status, setStatus] = React.useState(null);
			const [keyInput, setKeyInput] = React.useState("");
			const [keyBusy, setKeyBusy] = React.useState(false);
			const [previewText, setPreviewText] = React.useState(() => tr("preview.default"));
			const [previewBusy, setPreviewBusy] = React.useState(false);
			const [diagnosing, setDiagnosing] = React.useState(false);
			const [diagnosis, setDiagnosis] = React.useState(null);
			const [advancedOpen, setAdvancedOpen] = React.useState(false);
			const [customVoice, setCustomVoice] = React.useState("");
			const mountedRef = React.useRef(true);
			const statusTimerRef = React.useRef(null);
			const playerErrorAtRef = React.useRef(0);

			function flash(text, kind) {
				setStatus({ text, kind: kind || "ok" });
				if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
				statusTimerRef.current = setTimeout(() => {
					setStatus(null);
					statusTimerRef.current = null;
				}, 4000);
			}

			function adopt(next) {
				if (!next || typeof next !== "object") return;
				const provider = next.provider === "doubao" ? "doubao" : "sapi";
				const list = Array.isArray(next.voices) ? next.voices : [];
				setView({
					provider,
					voice: typeof next.voice === "string" ? next.voice : "",
					rate: typeof next.rate === "number" ? next.rate : 0,
					voices: list,
					allowedWorkspaces: Array.isArray(next.allowedWorkspaces)
						? next.allowedWorkspaces.filter((item) => typeof item === "string")
						: [],
					consentAt: typeof next.consentAt === "string" ? next.consentAt : null,
					configured: next.configured === true,
					credentialsAvailable: next.credentialsAvailable !== false,
					providerReady: next.providerReady === true,
					providerReason: typeof next.providerReason === "string" ? next.providerReason : "",
				});
				if (provider === "doubao") {
					const voice = typeof next.voice === "string" ? next.voice : "";
					const builtin = list.some((item) => item && item.id === voice);
					setCustomVoice(builtin ? "" : voice);
				} else {
					setCustomVoice("");
				}
			}

			async function load() {
				setLoading(true);
				try {
					const [settingsData, workspaceData] = await Promise.all([
						request("/settings", { timeoutMs: 20000 }),
						request("/workspaces", { timeoutMs: 20000 }),
					]);
					if (!mountedRef.current) return;
					adopt(settingsData.settings || settingsData);
					setWorkspaces(
						workspaceData && Array.isArray(workspaceData.items)
							? workspaceData.items.filter(
									(item) => item && typeof item.path === "string",
								)
							: [],
					);
				} catch (error) {
					if (mountedRef.current) {
						flash(tr("status.loadFailed") + ": " + errorText(error), "error");
					}
				} finally {
					if (mountedRef.current) setLoading(false);
				}
			}

			async function refreshWorkspaces() {
				try {
					const data = await request("/workspaces", { timeoutMs: 20000 });
					if (!mountedRef.current) return;
					setWorkspaces(
						data && Array.isArray(data.items)
							? data.items.filter((item) => item && typeof item.path === "string")
							: [],
					);
				} catch {
					// Keep the current list; the next open reloads it.
				}
			}

			React.useEffect(() => {
				mountedRef.current = true;
				void load();
				const unsubscribe = subscribePlayer((state) => {
					if (!state.errorAt || state.errorAt === playerErrorAtRef.current) return;
					playerErrorAtRef.current = state.errorAt;
					flash(
						state.errorCode === "play_failed"
							? tr("notice.playFailedSegment")
							: errorText({ code: state.errorCode }),
						"error",
					);
				});
				return () => {
					mountedRef.current = false;
					unsubscribe();
					if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
					statusTimerRef.current = null;
				};
			}, []);

			async function save(patch) {
				setSaving(true);
				try {
					const data = await request("/settings", {
						method: "PUT",
						body: patch,
						timeoutMs: 20000,
					});
					if (!mountedRef.current) return;
					adopt(data.settings || data);
					await refreshWorkspaces();
					try {
						window.dispatchEvent(new Event(SETTINGS_EVENT));
					} catch {
						/* ignore */
					}
					flash(tr("status.saved"));
				} catch (error) {
					if (mountedRef.current) flash(errorText(error), "error");
				} finally {
					if (mountedRef.current) setSaving(false);
				}
			}

			function toggleWorkspace(path) {
				if (!view) return;
				const current = view.allowedWorkspaces;
				const present = current.indexOf(path) >= 0;
				const next = present
					? current.filter((item) => item !== path)
					: current.concat([path]);
				adopt({ ...view, allowedWorkspaces: next });
				void save({ allowedWorkspaces: next });
			}

			function addWorkspace() {
				if (!view) return;
				const path = workspaceInput.trim();
				if (!path) return;
				const next =
					view.allowedWorkspaces.indexOf(path) >= 0
						? view.allowedWorkspaces
						: view.allowedWorkspaces.concat([path]);
				adopt({ ...view, allowedWorkspaces: next });
				setWorkspaceInput("");
				void save({ allowedWorkspaces: next });
			}

			async function saveKey() {
				const value = keyInput.trim();
				if (!value) return;
				setKeyBusy(true);
				try {
					await request("/key", {
						method: "POST",
						body: { action: "set", key: value },
						timeoutMs: 20000,
					});
					if (!mountedRef.current) return;
					setKeyInput("");
					flash(tr("status.keySaved"));
					await load();
				} catch (error) {
					if (mountedRef.current) flash(errorText(error), "error");
				} finally {
					if (mountedRef.current) setKeyBusy(false);
				}
			}

			async function clearKey() {
				setKeyBusy(true);
				try {
					await request("/key", {
						method: "POST",
						body: { action: "clear" },
						timeoutMs: 20000,
					});
					if (!mountedRef.current) return;
					flash(tr("status.keyCleared"));
					await load();
				} catch (error) {
					if (mountedRef.current) flash(errorText(error), "error");
				} finally {
					if (mountedRef.current) setKeyBusy(false);
				}
			}

			async function runPreview() {
				if (!view || previewBusy) return;
				unlockAudio();
				setPreviewBusy(true);
				try {
					const data = await request("/preview", {
						method: "POST",
						body: {
							provider: view.provider,
							voice: view.voice || "",
							text: previewText,
						},
						timeoutMs: 60000,
					});
					if (!mountedRef.current) return;
					flash(tr("status.previewPlaying"));
					void playSingle(data.audioBase64, data.mime);
				} catch (error) {
					if (mountedRef.current) flash(errorText(error), "error");
				} finally {
					if (mountedRef.current) setPreviewBusy(false);
				}
			}

			async function runDiagnose() {
				setDiagnosing(true);
				try {
					const data = await request("/diagnose", {
						method: "POST",
						body: {},
						timeoutMs: 30000,
					});
					if (!mountedRef.current) return;
					setDiagnosis(data);
					flash(tr("status.diagnosed"));
				} catch (error) {
					if (mountedRef.current) flash(errorText(error), "error");
				} finally {
					if (mountedRef.current) setDiagnosing(false);
				}
			}

			if (!view) {
				return h(
					"div",
					{ style: { display: "flex", flexDirection: "column", gap: 8 } },
					h("div", { style: FIELD_LABEL_STYLE }, tr("section.title")),
					h(
						"div",
						{ style: HINT_STYLE },
						loading ? tr("status.loading") : status ? status.text : "",
					),
				);
			}

			const voiceOptions = Array.isArray(view.voices) ? view.voices : [];
			const hasCustomVoice =
				view.voice &&
				!voiceOptions.some((voice) => voice && voice.id === view.voice);
			const canStoreKey = view.credentialsAvailable !== false;
			const providerLabel =
				view.provider === "doubao" ? tr("provider.doubao") : tr("provider.sapi");
			const providerStatus = view.providerReady
				? tr("provider.ready")
				: tr("provider.notReady") +
					(view.providerReason ? " · " + reasonText(view.providerReason) : "");

			const diagnosisLines = [];
			if (diagnosis) {
				diagnosisLines.push(
					tr("diagnose.provider") +
						": " +
						(diagnosis.provider || "-") +
						" · " +
						(diagnosis.providerReady ? tr("diagnose.ok") : tr("diagnose.fail")) +
						(diagnosis.providerReason ? " · " + reasonText(diagnosis.providerReason) : ""),
				);
				const sapi = diagnosis.sapi || {};
				diagnosisLines.push(
					tr("diagnose.sapi") +
						": " +
						(sapi.ok ? tr("diagnose.ok") : tr("diagnose.fail")) +
						" · " +
						tr("diagnose.voices") +
						": " +
						(typeof sapi.voices === "number" ? sapi.voices : "-"),
				);
				const doubao = diagnosis.doubao || {};
				diagnosisLines.push(
					tr("diagnose.doubao") +
						": " +
						(doubao.ok ? tr("diagnose.ok") : tr("diagnose.fail")) +
						(doubao.reason ? " · " + reasonText(doubao.reason) : ""),
				);
				if (diagnosis.lastError && diagnosis.lastError.code) {
					diagnosisLines.push(
						tr("diagnose.lastError") + ": " + String(diagnosis.lastError.code),
					);
				}
			}

			const children = [
				h(
					"div",
					{ key: "heading", style: { display: "flex", flexDirection: "column", gap: 4 } },
					h("div", { style: { ...FIELD_LABEL_STYLE, fontSize: 13 } }, tr("section.title")),
					h("div", { style: HINT_STYLE }, providerLabel + " · " + providerStatus),
				),
				h(
					Field,
					{ key: "provider", label: tr("provider.title") },
					h(
						"select",
						{
							style: INPUT_STYLE,
							value: view.provider,
							disabled: saving,
							onChange: (event) => {
								void save({ provider: event.target.value });
							},
						},
						h("option", { value: "sapi" }, tr("provider.sapi")),
						h("option", { value: "doubao" }, tr("provider.doubao")),
					),
				),
				h(
					Field,
					{ key: "voice", label: tr("voice.title") },
					voiceOptions.length === 0 && !hasCustomVoice
						? h("div", { style: HINT_STYLE }, tr("voice.empty"))
						: h(
								"select",
								{
									style: INPUT_STYLE,
									value: view.voice || "",
									disabled: saving,
									onChange: (event) => {
										void save({ voice: event.target.value });
									},
								},
								voiceOptions.map((voice) =>
									h(
										"option",
										{ key: voice.id, value: voice.id },
										voice.name || voice.id,
									),
								),
								hasCustomVoice
									? h(
											"option",
											{ key: "__custom__", value: view.voice },
											tr("voice.customOption").replace("{id}", view.voice),
										)
									: null,
							),
					view.provider === "doubao"
						? h(
								"div",
								{ style: { display: "flex", flexDirection: "column", gap: 6 } },
								h(
									"button",
									{
										type: "button",
										style: { ...BUTTON_STYLE, alignSelf: "flex-start" },
										onClick: () => setAdvancedOpen((open) => !open),
									},
									advancedOpen ? "− " : "+ ",
									tr("advanced.title"),
								),
								advancedOpen
									? h(
											"div",
											{
												style: {
													display: "flex",
													flexDirection: "column",
													gap: 6,
												},
											},
											h("input", {
												style: INPUT_STYLE,
												type: "text",
												value: customVoice,
												placeholder: tr("voice.customPlaceholder"),
												onChange: (event) => setCustomVoice(event.target.value),
											}),
											h("div", { style: HINT_STYLE }, tr("voice.customHint")),
											h(
												"button",
												{
													type: "button",
													style: { ...BUTTON_STYLE, alignSelf: "flex-start" },
													disabled: saving,
													onClick: () =>
														void save({ voice: customVoice.trim() }),
												},
												tr("voice.customApply"),
											),
										)
									: null,
							)
						: null,
				),
				h(
					Field,
					{ key: "workspaces", label: tr("workspaces.title"), hint: tr("workspaces.hint") },
					workspaces.length === 0
						? h("div", { style: HINT_STYLE }, tr("workspaces.empty"))
						: h(
								"div",
								{ style: { display: "flex", flexDirection: "column", gap: 6 } },
								workspaces.map((workspace) => {
									const checked = view.allowedWorkspaces.indexOf(workspace.path) >= 0;
									return h(
										"label",
										{
											key: workspace.path,
											title: workspace.path,
											style: {
												display: "flex",
												alignItems: "center",
												gap: 8,
												fontSize: 12,
												color: "var(--dsw-alias-label-primary)",
											},
										},
										h("input", {
											type: "checkbox",
											checked,
											disabled: saving,
											style: {
												accentColor: "var(--dsw-alias-button-info-fill)",
											},
											onChange: () => toggleWorkspace(workspace.path),
										}),
										h(
											"span",
											{
												style: {
													overflow: "hidden",
													textOverflow: "ellipsis",
													whiteSpace: "nowrap",
												},
											},
											workspace.name || workspace.path,
										),
									);
								}),
							),
				),
				h(
					"div",
					{
						key: "workspace-add",
						style: { display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" },
					},
					h("input", {
						type: "text",
						value: workspaceInput,
						disabled: saving,
						placeholder: tr("workspaces.addPlaceholder"),
						style: { ...INPUT_STYLE, flex: "1 1 260px", width: "auto" },
						onChange: (event) => setWorkspaceInput(event.target.value),
						onKeyDown: (event) => {
							if (event.key === "Enter") {
								event.preventDefault();
								addWorkspace();
							}
						},
					}),
					h(
						"button",
						{
							type: "button",
							style: BUTTON_STYLE,
							disabled: saving || !workspaceInput.trim(),
							onClick: addWorkspace,
						},
						tr("workspaces.add"),
					),
				),
				h(
					Field,
					{ key: "key", label: tr("key.title"), hint: canStoreKey ? tr("key.hint") : tr("key.unsupported") },
					h(
						"div",
						{
							style: {
								display: "flex",
								alignItems: "center",
								gap: 8,
								flexWrap: "wrap",
							},
						},
						h(
							"div",
							{
								style: {
									fontSize: 12,
									color: view.configured
										? "var(--dsw-alias-label-primary)"
										: "var(--dsw-alias-label-warning)",
								},
							},
							view.configured ? tr("key.configured") : tr("key.missing"),
						),
						h("input", {
							style: { ...INPUT_STYLE, flex: "1 1 220px", width: "auto" },
							type: "password",
							autoComplete: "off",
							spellCheck: false,
							value: keyInput,
							placeholder: tr("key.placeholder"),
							disabled: !canStoreKey || keyBusy,
							onChange: (event) => setKeyInput(event.target.value),
						}),
						h(
							"button",
							{
								type: "button",
								style: BUTTON_STYLE,
								disabled: !canStoreKey || keyBusy || !keyInput.trim(),
								onClick: () => void saveKey(),
							},
							tr("key.save"),
						),
						h(
							"button",
							{
								type: "button",
								style: BUTTON_STYLE,
								disabled: !canStoreKey || keyBusy || !view.configured,
								onClick: () => void clearKey(),
							},
							tr("key.clear"),
						),
					),
				),
				h(
					Field,
					{ key: "preview", label: tr("preview.title") },
					h(
						"div",
						{ style: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" } },
						h("input", {
							style: { ...INPUT_STYLE, flex: "1 1 240px", width: "auto" },
							type: "text",
							value: previewText,
							maxLength: 30,
							placeholder: tr("preview.placeholder"),
							onChange: (event) => setPreviewText(event.target.value),
						}),
						h(
							"button",
							{
								type: "button",
								style: BUTTON_STYLE,
								disabled: previewBusy || !previewText.trim(),
								onClick: () => void runPreview(),
							},
							previewBusy ? tr("preview.busy") : tr("preview.play"),
						),
					),
				),
				h(
					Field,
					{ key: "diagnose", label: tr("diagnose.title") },
					h(
						"div",
						{ style: { display: "flex", flexDirection: "column", gap: 8 } },
						h(
							"button",
							{
								type: "button",
								style: { ...BUTTON_STYLE, alignSelf: "flex-start" },
								disabled: diagnosing,
								onClick: () => void runDiagnose(),
							},
							diagnosing ? tr("diagnose.busy") : tr("diagnose.run"),
						),
						diagnosisLines.length
							? h(
									"div",
									{
										style: {
											...HINT_STYLE,
											whiteSpace: "pre-wrap",
											border: "1px solid var(--dsw-alias-border-l1)",
											borderRadius: 6,
											padding: "8px 10px",
											background: "var(--dsw-alias-bg-layer-1)",
										},
									},
									diagnosisLines.join("\n"),
								)
							: null,
					),
				),
				status
					? h(
							"div",
							{
								key: "status",
								style: {
									fontSize: 12,
									color:
										status.kind === "error"
											? "var(--dsw-alias-label-warning)"
											: "var(--dsw-alias-label-primary)",
								},
							},
							status.text,
						)
					: null,
			];

			return h(
				"div",
				{
					style: {
						display: "flex",
						flexDirection: "column",
						gap: 16,
						maxWidth: 640,
					},
				},
				children,
			);
		}
		//#endregion

		//#region session toggle + auto-read
		function SpeakerIcon(props) {
			if (props && props.playing) {
				return h(
					"svg",
					{
						width: 18,
						height: 18,
						viewBox: "0 0 24 24",
						fill: "none",
						"aria-hidden": "true",
					},
					h("rect", {
						x: 7,
						y: 7,
						width: 10,
						height: 10,
						rx: 2,
						fill: "currentColor",
					}),
				);
			}
			return h(
				"svg",
				{
					width: 18,
					height: 18,
					viewBox: "0 0 24 24",
					fill: "none",
					"aria-hidden": "true",
				},
				h("path", {
					d: "M4 9.25v5.5h3.2l4.3 3.4V5.85L7.2 9.25H4Z",
					stroke: "currentColor",
					strokeWidth: 1.6,
					strokeLinejoin: "round",
				}),
				h("path", {
					d: "M15 8.8c1.5 1.1 2.2 2.2 2.2 3.2 0 1-.7 2.1-2.2 3.2",
					stroke: "currentColor",
					strokeWidth: 1.6,
					strokeLinecap: "round",
				}),
				h("path", {
					d: "M17.8 5.9c2.4 1.7 3.6 3.7 3.6 6.1s-1.2 4.4-3.6 6.1",
					stroke: "currentColor",
					strokeWidth: 1.6,
					strokeLinecap: "round",
				}),
			);
		}

		function SessionToggle(props) {
			const injectedSessionId =
				props && typeof props.sessionId === "string" ? props.sessionId : "";
			const sessionObjectId =
				props && props.session && typeof props.session.id === "string"
					? props.session.id
					: "";
			const sid = injectedSessionId || sessionObjectId;
			const t =
				props && typeof props.t === "function"
					? props.t
					: (key) => key;
			function tr(key) {
				try {
					const value = t(key);
					return typeof value === "string" ? value : key;
				} catch {
					return key;
				}
			}
			function errorText(error) {
				const key = "errors." + ((error && error.code) || "internal");
				const value = tr(key);
				return value === key ? tr("errors.internal") : value;
			}

			const useSessionHook =
				props && typeof props.useSession === "function" ? props.useSession : null;
			const useTrajectoryHook =
				props && typeof props.useTrajectory === "function" ? props.useTrajectory : null;
			const running = useSessionHook
				? useSessionHook((state) =>
						state && typeof state.running === "boolean" ? state.running : undefined,
					)
				: undefined;
			const nodes = useTrajectoryHook
				? useTrajectoryHook((state) =>
						state && Array.isArray(state.eventNodes) ? state.eventNodes : undefined,
					)
				: undefined;

			const [boot, setBoot] = React.useState(null);
			const [enabled, setEnabled] = React.useState(false);
			const [playerState, setPlayerState] = React.useState(() => getPlayerState());
			const [consentOpen, setConsentOpen] = React.useState(false);
			const [busy, setBusy] = React.useState(false);
			const [notice, setNotice] = React.useState(null);
			const [refreshTick, setRefreshTick] = React.useState(0);

			const enabledRef = React.useRef(false);
			const nodesRef = React.useRef(nodes);
			nodesRef.current = nodes;
			const mountedRef = React.useRef(true);
			const baselineSeqRef = React.useRef(0);
			const baselineReadyRef = React.useRef(false);
			const baselineTimerRef = React.useRef(null);
			const mountedAtRef = React.useRef(Date.now());
			const lastRunningRef = React.useRef(undefined);
			const lastSessionRef = React.useRef(null);
			const epochRef = React.useRef(0);
			const sidRef = React.useRef(sid);
			sidRef.current = sid;
			const turnWaitTimerRef = React.useRef(null);
			const noticeTimerRef = React.useRef(null);
			const playerErrorAtRef = React.useRef(0);

			function showNotice(text, kind) {
				setNotice({ text, kind: kind || "info" });
				if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
				noticeTimerRef.current = setTimeout(() => {
					setNotice(null);
					noticeTimerRef.current = null;
				}, 4000);
			}

			// Schedule a callback on the next paint/frame. Used instead of fixed
			// 120/300 ms delays so a slow trajectory is judged by real snapshots.
			function nextFrame(callback) {
				try {
					if (typeof window !== "undefined" && typeof window.requestAnimationFrame === "function") {
						return window.requestAnimationFrame(callback);
					}
				} catch {
					/* fall through to a timer */
				}
				return setTimeout(callback, 16);
			}

			function cancelFrame(handle) {
				if (handle == null) return;
				try {
					if (typeof window !== "undefined" && typeof window.cancelAnimationFrame === "function") {
						window.cancelAnimationFrame(handle);
					}
				} catch {
					/* ignore */
				}
				try {
					clearTimeout(handle);
				} catch {
					/* ignore */
				}
			}

			function currentLatestSeq() {
				return latestAssistantSeq(Array.isArray(nodesRef.current) ? nodesRef.current : []);
			}

			// Establish the "do not read history" baseline only after two
			// consecutive trajectory snapshots agree on the latest assistant seq
			// (or after a bounded settling window when the stream never quiesces).
			function armBaseline() {
				const epoch = epochRef.current;
				const targetSession = sidRef.current;
				baselineReadyRef.current = false;
				baselineSeqRef.current = 0;
				if (baselineTimerRef.current != null) {
					cancelFrame(baselineTimerRef.current);
					baselineTimerRef.current = null;
				}
				let previous = currentLatestSeq();
				let attempts = 0;
				function step() {
					baselineTimerRef.current = null;
					if (epoch !== epochRef.current || sidRef.current !== targetSession) return;
					const seq = currentLatestSeq();
					if (attempts >= 60 || seq === previous) {
						baselineSeqRef.current = Math.max(baselineSeqRef.current, seq);
						baselineReadyRef.current = true;
						return;
					}
					previous = seq;
					attempts += 1;
					baselineTimerRef.current = nextFrame(step);
				}
				baselineTimerRef.current = nextFrame(step);
			}

			// At turn end, wait until the last assistant seq is unchanged across
			// two consecutive snapshots before deciding what to read. This fixes
			// both missed reads (final node committed after a fixed delay) and
			// wrong reads (a still-streaming partial node). A ~2 s ceiling keeps
			// a pathological stream from hanging the decision forever.
			function scheduleTurnEnd(epoch) {
				const targetSession = sidRef.current;
				if (turnWaitTimerRef.current != null) {
					cancelFrame(turnWaitTimerRef.current);
					turnWaitTimerRef.current = null;
				}
				let previous = currentLatestSeq();
				let attempts = 0;
				function step() {
					turnWaitTimerRef.current = null;
					if (
						epoch !== epochRef.current ||
						sidRef.current !== targetSession ||
						!mountedRef.current
					) {
						return;
					}
					const seq = currentLatestSeq();
					if (attempts >= 120 || seq === previous) {
						void handleTurnEnd(epoch);
						return;
					}
					previous = seq;
					attempts += 1;
					turnWaitTimerRef.current = nextFrame(step);
				}
				turnWaitTimerRef.current = nextFrame(step);
			}

			React.useEffect(() => {
				mountedRef.current = true;
				return () => {
					mountedRef.current = false;
					if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
					if (baselineTimerRef.current != null) {
						cancelFrame(baselineTimerRef.current);
						baselineTimerRef.current = null;
					}
					if (turnWaitTimerRef.current != null) {
						cancelFrame(turnWaitTimerRef.current);
						turnWaitTimerRef.current = null;
					}
					const state = getPlayerState();
					if (state.sessionId) stopPlayback();
				};
			}, []);

			React.useEffect(() => {
				const onChange = () => setRefreshTick((value) => value + 1);
				try {
					window.addEventListener(SETTINGS_EVENT, onChange);
				} catch {
					/* ignore */
				}
				return () => {
					try {
						window.removeEventListener(SETTINGS_EVENT, onChange);
					} catch {
						/* ignore */
					}
				};
			}, []);

			React.useEffect(
				() =>
					subscribePlayer((state) => {
						setPlayerState(state);
						if (!state.errorAt || state.errorAt === playerErrorAtRef.current) return;
						playerErrorAtRef.current = state.errorAt;
						showNotice(
							state.errorCode === "play_failed"
								? tr("notice.playFailedSegment")
								: errorText({ code: state.errorCode }),
							"error",
						);
					}),
				[],
			);

			// Session switch: stop this session's playback, reset baselines and
			// re-arm the history-skip baseline once two trajectory snapshots
			// agree (no fixed 300 ms guess).
			React.useEffect(() => {
				baselineSeqRef.current = 0;
				baselineReadyRef.current = false;
				mountedAtRef.current = Date.now();
				lastRunningRef.current = undefined;
				lastSessionRef.current = null;
				epochRef.current += 1;
				setEnabled(false);
				enabledRef.current = false;
				setConsentOpen(false);
				setNotice(null);
				if (turnWaitTimerRef.current != null) {
					cancelFrame(turnWaitTimerRef.current);
					turnWaitTimerRef.current = null;
				}
				const state = getPlayerState();
				if (state.sessionId) stopPlayback();
				armBaseline();
				return () => {
					if (baselineTimerRef.current != null) {
						cancelFrame(baselineTimerRef.current);
						baselineTimerRef.current = null;
					}
					if (turnWaitTimerRef.current != null) {
						cancelFrame(turnWaitTimerRef.current);
						turnWaitTimerRef.current = null;
					}
				};
			}, [sid]);

			React.useEffect(() => {
				let alive = true;
				if (!sid) {
					setBoot(null);
					return () => {
						alive = false;
					};
				}
				request(apiPathBootstrap(sid), { timeoutMs: 20000 })
					.then((data) => {
						if (!alive) return;
						setBoot(data);
						const nextEnabled = Boolean(data.session && data.session.enabled);
						setEnabled(nextEnabled);
						enabledRef.current = nextEnabled;
						// Workspace unchecked while the component stays mounted:
						// drop the local on-state immediately so the hidden toggle
						// cannot keep firing /prepare (403 noise).
						if (data.workspace && data.workspace.allowed !== true) {
							setEnabled(false);
							enabledRef.current = false;
							if (getPlayerState().sessionId === sid) stopPlayback();
						}
					})
					.catch(() => {
						if (alive) setBoot(null);
					});
				return () => {
					alive = false;
				};
			}, [sid, refreshTick]);

			// Re-read /bootstrap and adopt the Host as the single source of truth.
			// Used after a failed toggle so a local on/off state can never drift
			// from the persisted session switch.
			async function resyncFromHost() {
				try {
					const data = await request(apiPathBootstrap(sid), { timeoutMs: 20000 });
					if (!mountedRef.current) return null;
					setBoot(data);
					const allowed = Boolean(data.workspace && data.workspace.allowed === true);
					const nextEnabled =
						allowed && Boolean(data.session && data.session.enabled);
					setEnabled(nextEnabled);
					enabledRef.current = nextEnabled;
					if (!allowed && getPlayerState().sessionId === sid) stopPlayback();
					return data;
				} catch {
					return null;
				}
			}

			async function enableSession(previousEnabled) {
				try {
					await request("/session-toggle", {
						method: "POST",
						body: { sessionId: sid, enabled: true },
						timeoutMs: 20000,
					});
				} catch (error) {
					// 409 (provider), 403 (workspace/consent) or a transport error:
					// restore the pre-toggle state, then let the Host arbitrate.
					if (mountedRef.current) {
						setEnabled(Boolean(previousEnabled));
						enabledRef.current = Boolean(previousEnabled);
						await resyncFromHost();
					}
					throw error;
				}
				setEnabled(true);
				enabledRef.current = true;
				baselineSeqRef.current = Math.max(
					baselineSeqRef.current,
					latestAssistantSeq(Array.isArray(nodesRef.current) ? nodesRef.current : []),
				);
				setBoot((current) =>
					current ? { ...current, session: { enabled: true } } : current,
				);
				unlockAudio();
			}

			async function confirmConsent() {
				setBusy(true);
				try {
					const data = await request("/consent", {
						method: "POST",
						body: {},
						timeoutMs: 20000,
					});
					if (!mountedRef.current) return;
					setBoot((current) =>
						current
							? {
									...current,
									consentRequired: false,
									consentAt: data.consentAt || current.consentAt,
								}
							: current,
					);
					await enableSession(false);
					if (mountedRef.current) setConsentOpen(false);
				} catch (error) {
					if (mountedRef.current) showNotice(errorText(error), "error");
				} finally {
					if (mountedRef.current) setBusy(false);
				}
			}

			async function onToggle() {
				if (busy || !sid) return;
				unlockAudio();
				const state = getPlayerState();
				if (state.playing && state.sessionId === sid) {
					stopPlayback();
					showNotice(tr("notice.stopped"));
					return;
				}
				const previousEnabled = enabledRef.current;
				if (previousEnabled) {
					setBusy(true);
					setEnabled(false);
					enabledRef.current = false;
					stopPlayback();
					try {
						await request("/session-toggle", {
							method: "POST",
							body: { sessionId: sid, enabled: false },
							timeoutMs: 20000,
						});
					} catch (error) {
						if (mountedRef.current) {
							showNotice(errorText(error), "error");
							// The Host still has the switch on; restore the local
							// state and let /bootstrap settle any workspace change.
							setEnabled(true);
							enabledRef.current = true;
							await resyncFromHost();
						}
					} finally {
						if (mountedRef.current) setBusy(false);
					}
					return;
				}
				setBusy(true);
				try {
					const data = await request(apiPathBootstrap(sid), { timeoutMs: 20000 });
					if (!mountedRef.current) return;
					setBoot(data);
					if (!data.workspace || data.workspace.allowed !== true) {
						showNotice(tr("errors.workspace_not_enabled"), "error");
						return;
					}
					if (!data.provider || data.provider.ready !== true) {
						showNotice(tr("errors.provider_not_configured"), "error");
						return;
					}
					if (data.consentRequired) {
						setConsentOpen(true);
						return;
					}
					await enableSession(previousEnabled);
					if (mountedRef.current) showNotice(tr("toggle.onHint"));
				} catch (error) {
					if (mountedRef.current) showNotice(errorText(error), "error");
				} finally {
					if (mountedRef.current) setBusy(false);
				}
			}

			async function handleTurnEnd(epoch) {
				if (!mountedRef.current || !enabledRef.current || !sid) return;
				if (!baselineReadyRef.current) {
					baselineSeqRef.current = Math.max(
						baselineSeqRef.current,
						latestAssistantSeq(Array.isArray(nodesRef.current) ? nodesRef.current : []),
					);
					return;
				}
				const list = Array.isArray(nodesRef.current) ? nodesRef.current : [];
				const latest = latestAssistantSeq(list);
				const node = lastAssistantTextNode(list);
				if (!node) {
					baselineSeqRef.current = Math.max(baselineSeqRef.current, latest);
					return;
				}
				const hasSeq = Number.isFinite(node.seq);
				const seq = hasSeq ? node.seq : 0;
				const nodeTime = Number(node.time);
				// seq/baseline is authoritative. node.time is only an auxiliary
				// guard when seq is unavailable, so Host-vs-renderer clock skew
				// can never suppress a fresh reply that is past the baseline.
				const tooOld = hasSeq
					? seq <= baselineSeqRef.current
					: !(Number.isFinite(nodeTime) && nodeTime >= mountedAtRef.current - 1000);
				if (node.interrupted || tooOld || turnFailedAfter(list, node)) {
					baselineSeqRef.current = Math.max(baselineSeqRef.current, latest);
					return;
				}
				const messageId = typeof node.messageId === "string" ? node.messageId : "";
				if (!messageId) {
					baselineSeqRef.current = Math.max(baselineSeqRef.current, latest);
					return;
				}
				const readSet = readSetFor(sid);
				if (readSet.has(messageId)) {
					baselineSeqRef.current = Math.max(baselineSeqRef.current, latest);
					return;
				}
				readSet.add(messageId);
				baselineSeqRef.current = Math.max(baselineSeqRef.current, latest);
				const text = assistantText(node);
				if (!text.trim()) return;
				try {
					const prepared = await request("/prepare", {
						method: "POST",
						body: { sessionId: sid, messageId, text },
						timeoutMs: 20000,
					});
					if (
						epoch !== epochRef.current ||
						!enabledRef.current ||
						!mountedRef.current
					) {
						return;
					}
					await playSegments({
						speechId: prepared.speechId,
						segments: Array.isArray(prepared.segments) ? prepared.segments : [],
						sessionId: sid,
					});
				} catch (error) {
					if (epoch !== epochRef.current || !mountedRef.current) return;
					if (error && error.code === "empty_text") return;
					showNotice(
						tr("notice.autoReadFailed") + ": " + errorText(error),
						"error",
					);
				}
			}

			React.useEffect(() => {
				if (!sid) return undefined;
				const previousSession = lastSessionRef.current;
				const previousRunning = lastRunningRef.current;
				lastSessionRef.current = sid;
				lastRunningRef.current = running;
				if (running === true) {
					epochRef.current += 1;
					if (turnWaitTimerRef.current != null) {
						cancelFrame(turnWaitTimerRef.current);
						turnWaitTimerRef.current = null;
					}
					if (getPlayerState().playing) stopPlayback();
					return undefined;
				}
				if (previousSession === sid && previousRunning === true && running === false) {
					const epoch = epochRef.current + 1;
					epochRef.current = epoch;
					if (!enabledRef.current) {
						baselineSeqRef.current = Math.max(
							baselineSeqRef.current,
							latestAssistantSeq(Array.isArray(nodesRef.current) ? nodesRef.current : []),
						);
						return undefined;
					}
					// No fixed 120 ms delay: wait for the trajectory to settle.
					scheduleTurnEnd(epoch);
				}
				return undefined;
			}, [sid, running]);

			const playingThis = playerState.playing && playerState.sessionId === sid;
			const isOn = enabled;
			const title = busy
				? tr("toggle.busy")
				: playingThis
					? tr("toggle.playingHint")
					: isOn
						? tr("toggle.onHint")
						: tr("toggle.offHint");
			const color = playingThis
				? "var(--dsw-alias-label-warning)"
				: isOn
					? "var(--dsw-alias-label-primary)"
					: "var(--dsw-alias-label-secondary)";

			const button = h(
				"button",
				{
					type: "button",
					title,
					"aria-label": title,
					"aria-pressed": isOn || playingThis,
					disabled: busy,
					onClick: () => void onToggle(),
					style: {
						display: "inline-flex",
						alignItems: "center",
						justifyContent: "center",
						width: 28,
						height: 28,
						padding: 0,
						borderRadius: 6,
						cursor: busy ? "default" : "pointer",
						opacity: busy ? 0.6 : 1,
						color,
						background: isOn
							? "var(--dsw-alias-bg-layer-1)"
							: "transparent",
						border:
							"1px solid " +
							(isOn
								? "var(--dsw-alias-border-l2)"
								: "transparent"),
					},
				},
				h(SpeakerIcon, { playing: playingThis }),
			);

			const consentModal = consentOpen
				? h(
						"div",
						{
							style: {
								position: "fixed",
								left: 0,
								top: 0,
								right: 0,
								bottom: 0,
								zIndex: 1000,
								display: "flex",
								alignItems: "center",
								justifyContent: "center",
							},
						},
						h(
							"div",
							{
								role: "dialog",
								"aria-modal": "true",
								style: {
									width: 380,
									maxWidth: "90vw",
									display: "flex",
									flexDirection: "column",
									gap: 10,
									padding: 16,
									borderRadius: 10,
									border: "1px solid var(--dsw-alias-border-l2)",
									background: "var(--dsw-alias-bg-layer-1)",
									color: "var(--dsw-alias-label-primary)",
									fontSize: 12,
								},
							},
							h(
								"div",
								{ style: { fontSize: 14, fontWeight: 600 } },
								tr("consent.title"),
							),
							h(
								"div",
								{ style: { ...HINT_STYLE, color: "var(--dsw-alias-label-primary)" } },
								tr("consent.body"),
							),
							h(
								"div",
								{ style: HINT_STYLE },
								boot && boot.provider && boot.provider.id === "doubao"
									? tr("consent.doubao")
									: tr("consent.sapi"),
							),
							h(
								"div",
								{
									style: {
										display: "flex",
										justifyContent: "flex-end",
										gap: 8,
										marginTop: 4,
									},
								},
								h(
									"button",
									{
										type: "button",
										style: BUTTON_STYLE,
										disabled: busy,
										onClick: () => setConsentOpen(false),
									},
									tr("consent.cancel"),
								),
								h(
									"button",
									{
										type: "button",
										style: BUTTON_STYLE,
										disabled: busy,
										onClick: () => void confirmConsent(),
									},
									tr("consent.agree"),
								),
							),
						),
					)
				: null;

			const toast = notice
				? h(
						"div",
						{
							style: {
								position: "fixed",
								right: 16,
								bottom: 16,
								zIndex: 1100,
								maxWidth: 360,
								padding: "8px 12px",
								borderRadius: 8,
								border: "1px solid var(--dsw-alias-border-l2)",
								background: "var(--dsw-alias-bg-layer-1)",
								color:
									notice.kind === "error"
										? "var(--dsw-alias-label-warning)"
										: "var(--dsw-alias-label-primary)",
								fontSize: 12,
								lineHeight: 1.5,
								whiteSpace: "pre-wrap",
							},
						},
						notice.text,
					)
				: null;

			if (!sid || !boot || !boot.workspace || boot.workspace.allowed !== true) {
				return consentOpen ? consentModal : null;
			}

			return h(React.Fragment, null, button, consentModal, toast);
		}
		//#endregion

		//#region registration
		function registerSettings(ctx) {
			ctx.slots.inject("settings.section", () =>
				ctx.slots.register(
					{
						name: "settings.section",
						id: "dsh-tts-settings",
						order: 40,
						label: () => ctx.locale.bind(NS)("section.title"),
						locale: NS,
						children: {
							"settings.dshTts.item": { kind: "list", scope: "root" },
						},
					},
					SettingsSection,
				),
			);
			ctx.slots.inject("settings.dshTts.item", () =>
				ctx.slots.register(
					{
						name: "settings.dshTts.item",
						id: "dsh-tts-settings-row",
						order: 10,
						locale: NS,
					},
					SettingsRow,
				),
			);
		}

		function registerToggle(ctx) {
			ctx.slots.inject("conversation.session.header.actions", () =>
				ctx.slots.register(
					{
						name: "conversation.session.header.actions",
						id: "dsh-tts-toggle",
						order: 20,
						locale: NS,
						inject: (sessionId) => ({
							t: ctx.locale.bind(NS),
							sessionId:
								typeof sessionId === "string" && sessionId ? sessionId : undefined,
						}),
					},
					SessionToggle,
				),
			);
		}

		const inject = ["slots", "locale"];

		function apply(ctx) {
			try {
				ctx.effect(() => ctx.locale.register(NS, LOCALE), "dsh-tts: locale");
			} catch (error) {
				console.warn(
					"[dsh-tts] locale registration skipped:",
					error && error.message ? error.message : error,
				);
			}
			try {
				ctx.effect(() => {
					registerSettings(ctx);
					return () => {};
				}, "dsh-tts: settings");
			} catch (error) {
				console.warn(
					"[dsh-tts] settings registration skipped:",
					error && error.message ? error.message : error,
				);
			}
			try {
				ctx.effect(() => {
					registerToggle(ctx);
					return () => {};
				}, "dsh-tts: session toggle");
			} catch (error) {
				console.warn(
					"[dsh-tts] session toggle registration skipped:",
					error && error.message ? error.message : error,
				);
			}
			ctx.effect(
				() => () => {
					stopPlayback();
				},
				"dsh-tts: player cleanup",
			);
		}
		//#endregion

		module.exports = {
			apply,
			inject,
		};
		return module.exports;
	},
});
