/* global window, document, fetch, navigator, setTimeout, clearTimeout, setInterval, clearInterval, Audio, URL, AbortSignal, console */
// lib/client.js — 界面。由 scripts/build-client.mjs 从 src/client/ 生成，不要直接改：改 src/client/ 后运行 npm run build
window.__ModuleLoader__.load({
  id: 'dsh-voice-engine',
  factory: (require) => {
    const module = { exports: {} }
var __VoiceEngineClient = (() => {
  var __create = Object.create;
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __getProtoOf = Object.getPrototypeOf;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __require = /* @__PURE__ */ ((x) => typeof require !== "undefined" ? require : typeof Proxy !== "undefined" ? new Proxy(x, {
    get: (a, b) => (typeof require !== "undefined" ? require : a)[b]
  }) : x)(function(x) {
    if (typeof require !== "undefined") return require.apply(this, arguments);
    throw Error('Dynamic require of "' + x + '" is not supported');
  });
  var __export = (target, all) => {
    for (var name2 in all)
      __defProp(target, name2, { get: all[name2], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
    // If the importer is in node compatibility mode or this is not an ESM
    // file that has been converted to a CommonJS file using a Babel-
    // compatible transform (i.e. "__esModule" has not been set), then set
    // "default" to the CommonJS "module.exports" for node compatibility.
    isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
    mod
  ));
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // src/client/index.js
  var index_exports = {};
  __export(index_exports, {
    __test: () => __test,
    apply: () => apply,
    inject: () => inject,
    name: () => name
  });

  // src/client/core.js
  var import_react = __toESM(__require("react"), 1);
  var { useCallback, useEffect, useRef, useState } = import_react.default;
  var h = import_react.default.createElement;
  var localeSvc = null;
  function lang() {
    try {
      const active = localeSvc?.getLocale?.()?.active;
      if (active) return String(active).toLowerCase().startsWith("zh") ? "zh" : "en";
    } catch {
    }
    const page = typeof document !== "undefined" ? document.documentElement.lang : "";
    return !page || page.toLowerCase().startsWith("zh") ? "zh" : "en";
  }
  var L = (zh, en) => lang() === "zh" ? zh : en;
  var T = {
    border: "var(--dsw-alias-border-l3, rgba(127,127,127,0.24))",
    field: "var(--dsw-alias-border-l4, rgba(127,127,127,0.32))",
    text: "var(--dsw-alias-label-primary, inherit)",
    secondary: "var(--dsw-alias-label-secondary, inherit)",
    tertiary: "var(--dsw-alias-label-tertiary, #81858c)",
    layer: "var(--dsw-alias-bg-layer-1, rgba(127,127,127,0.10))",
    danger: "var(--dsw-alias-state-error-primary, #e5534b)",
    ok: "var(--dsw-alias-state-success-primary, #2ea043)",
    accent: "var(--primary, #3b82f6)"
  };
  var S = {
    card: { border: `0.5px solid ${T.border}`, borderRadius: 10, padding: 14, marginBottom: 12, color: T.text },
    title: { fontSize: 13, fontWeight: 600, marginBottom: 8 },
    muted: { fontSize: 12, color: T.secondary, lineHeight: 1.6 },
    input: { width: "100%", boxSizing: "border-box", height: 30, padding: "0 8px", borderRadius: 7, border: `0.5px solid ${T.field}`, background: "transparent", color: T.text, fontSize: 13 },
    button: { height: 28, padding: "0 11px", borderRadius: 7, border: `0.5px solid ${T.field}`, background: "transparent", color: T.text, fontSize: 12.5, cursor: "pointer", whiteSpace: "nowrap" },
    primary: { height: 28, padding: "0 12px", borderRadius: 7, border: "none", background: T.accent, color: "#fff", fontSize: 12.5, cursor: "pointer", whiteSpace: "nowrap" }
  };
  var API = "/api/dsh-voice-engine";
  var AUDIO_API = "/api/dsh-voice-engine.audio";
  async function post(path, body, timeoutMs) {
    let res;
    try {
      res = await fetch(path, {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: { "content-type": "application/json", "x-dsh-voice-engine-lang": lang() },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs)
      });
    } catch (error) {
      if (error?.name === "TimeoutError") throw new Error(L("等了太久没有回应，再试一次", "No response for too long. Try again"));
      throw new Error(L("连不上 DSH，看看 DSH 还开着吗", "Cannot reach DSH. Check that it is still running"));
    }
    return res;
  }
  async function api(action, body = {}, timeoutMs = 3e4) {
    const res = await post(API, { action, ...body }, timeoutMs);
    let data = null;
    try {
      data = await res.json();
    } catch {
      throw new Error(res.status === 404 ? L("接口不存在：DSH 运行期间装的新版本要重启才生效", "Not found. A version installed while DSH is running needs a restart") : `HTTP ${res.status}`);
    }
    if (!data?.ok) throw new Error([data?.error, data?.hint].filter(Boolean).join("。") || `HTTP ${res.status}`);
    return data;
  }
  var STATUS = {
    ok: () => ({ label: L("可用", "Ready"), color: T.ok }),
    denied: () => ({ label: L("未授权", "Not licensed"), color: T.danger }),
    unknown: () => ({ label: L("未试过", "Untested"), color: T.tertiary }),
    unavailable: () => ({ label: L("用不了", "Unavailable"), color: T.tertiary })
  };
  var MAX_COMPARE = 5;
  var TRY_TEXT = () => L("你好，这是我的声音。", "Hello, this is my voice.");
  var LANGS = { zh: ["中文", "Chinese"], en: ["英语", "English"], yue: ["粤语", "Cantonese"], ja: ["日语", "Japanese"], ko: ["韩语", "Korean"], fr: ["法语", "French"], de: ["德语", "German"], ru: ["俄语", "Russian"], es: ["西班牙语", "Spanish"], pt: ["葡萄牙语", "Portuguese"], it: ["意大利语", "Italian"], vi: ["越南语", "Vietnamese"], th: ["泰语", "Thai"], id: ["印尼语", "Indonesian"], ms: ["马来语", "Malay"], ar: ["阿拉伯语", "Arabic"], hi: ["印地语", "Hindi"], ug: ["维吾尔语", "Uyghur"], bo: ["藏语", "Tibetan"], ur: ["乌尔都语", "Urdu"], el: ["希腊语", "Greek"], nl: ["荷兰语", "Dutch"], fa: ["波斯语", "Persian"], pl: ["波兰语", "Polish"] };
  var USE_CHIPS = () => [L("旁白", "Narration"), L("新闻", "News"), L("广告", "Ads"), L("客服", "Support"), L("角色", "Character"), L("童声", "Child")];
  var voiceMeta = (voice) => [voice.gender === "male" ? L("男", "M") : voice.gender === "female" ? L("女", "F") : voice.gender === "child" ? L("童", "Kid") : "", voice.dialect, voice.scene, voice.style].filter(Boolean).join(" · ");
  var pname = (p) => p ? L(p.name, p.nameEn ?? p.name) : "";
  var KIND = {
    "cloud-paid": () => ({ text: L("云端收费", "Cloud · paid"), short: L("扣你的额度", "uses your quota"), color: T.secondary }),
    "cloud-free": () => ({ text: L("云端免费", "Cloud · free"), short: L("免费 · 联网", "free · online"), color: T.ok }),
    local: () => ({ text: L("本机", "On this computer"), short: L("免费 · 本机", "free · local"), color: T.ok })
  };
  var kindOf = (p) => (KIND[p?.kind] ?? KIND["cloud-free"])();
  var GROUPS = [
    { id: "free", title: () => L("免费", "Free"), note: () => L("不花钱", "no cost"), test: (p) => p.cost !== "paid" },
    { id: "paid", title: () => L("收费", "Paid"), note: () => L("扣你自己账号的额度", "uses your own account quota"), test: (p) => p.cost === "paid" }
  ];
  var tagsOf = (p) => [
    p.network === false ? L("本机", "local") : L("联网", "online"),
    p.costNote ? L(p.costNote, "limited-time free") : "",
    p.setup?.type === "ambient" ? L("免配置", "no setup") : "",
    p.capabilities?.readings ? L("能查读音", "reports pronunciation") : "",
    p.capabilities?.clone ? L("能克隆", "can clone") : ""
  ].filter(Boolean).join(" · ");
  var sourceListeners = /* @__PURE__ */ new Set();
  var ago = (iso) => {
    if (!iso) return "";
    const s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1e3));
    return s < 60 ? L("刚刚", "just now") : s < 3600 ? L(`${Math.round(s / 60)} 分钟前`, `${Math.round(s / 60)} min ago`) : s < 86400 ? L(`${Math.round(s / 3600)} 小时前`, `${Math.round(s / 3600)} h ago`) : L(`${Math.round(s / 86400)} 天前`, `${Math.round(s / 86400)} d ago`);
  };
  function setLocaleService(svc) {
    localeSvc = svc;
  }

  // src/client/chat.js
  var composerOf = null;
  function composerFor(sessionId) {
    try {
      return sessionId && composerOf?.(sessionId) || null;
    } catch {
      return null;
    }
  }
  var draftOf = (input) => {
    try {
      const d = input.snapshot?.draft ?? input.state?.get?.()?.draft ?? "";
      return (typeof d === "string" ? d : String(d?.text ?? "")).trim();
    } catch {
      return "";
    }
  };
  async function sendToChat(sessionId, text) {
    const input = composerFor(sessionId);
    if (!input) return "none";
    if (draftOf(input)) return "draft";
    input.setDraft(text);
    for (let i = 0; i < 20 && !draftOf(input); i += 1) await new Promise((r) => setTimeout(r, 25));
    if (!draftOf(input)) return "none";
    await input.submit("queue");
    return "sent";
  }
  var pickText = (voice) => L(`我选 ${voice.name}（${voice.code}）`, `I choose ${voice.name} (${voice.code})`);
  var SEND_ERROR = {
    draft: () => L("输入框里有没发的话，先发出去或清空，再点一次", "The input box has unsent text. Send or clear it, then try again"),
    none: () => L("没能写入对话，请手动告诉 AI 你的选择", "Could not write to the conversation. Tell the AI your choice directly")
  };
  var openSidebar = null;
  var library = { query: null, listeners: /* @__PURE__ */ new Set() };
  function openLibrary(request) {
    try {
      openSidebar?.();
    } catch (error) {
      console.warn("[dsh-voice-engine] 打不开声音工作台的音色页", error);
    }
    if (request?.query !== void 0) {
      library.query = request.query;
      library.listeners.forEach((fn) => fn());
    }
  }
  function setComposerOf(fn) {
    composerOf = fn;
  }
  function clearComposerOf(fn) {
    if (composerOf === fn) composerOf = null;
  }
  function setOpenSidebar(fn) {
    openSidebar = fn;
  }

  // src/client/player.js
  var player = { audio: null, key: "", url: "", loading: false, listeners: /* @__PURE__ */ new Set(), ended: [] };
  var notify = () => player.listeners.forEach((fn) => fn());
  function stopPlayer() {
    try {
      player.audio?.pause();
    } catch {
    }
    if (player.url) URL.revokeObjectURL(player.url);
    player.audio = null;
    player.url = "";
    player.key = "";
    player.loading = false;
    for (const done of player.ended.splice(0)) done();
    notify();
  }
  async function play(key, body) {
    if (player.key === key) {
      stopPlayer();
      return null;
    }
    stopPlayer();
    player.key = key;
    player.loading = true;
    notify();
    try {
      const res = await post(AUDIO_API, body, 18e4);
      const type = res.headers.get("content-type") ?? "";
      if (!type.startsWith("audio/")) {
        const data = await res.json().catch(() => ({}));
        throw new Error([data.error, data.hint].filter(Boolean).join("。") || `HTTP ${res.status}`);
      }
      if (player.key !== key) return null;
      player.url = URL.createObjectURL(await res.blob());
      player.audio = new Audio(player.url);
      player.audio.onended = stopPlayer;
      await player.audio.play();
      player.loading = false;
      notify();
      return { charged: Number(res.headers.get("x-xfyun-charged") ?? 0), durationMs: Number(res.headers.get("x-xfyun-duration-ms") ?? 0) || null };
    } catch (error) {
      if (player.key === key) stopPlayer();
      throw error;
    }
  }
  var untilStopped = () => new Promise((done) => {
    if (!player.key) done();
    else player.ended.push(done);
  });
  function usePlayer() {
    const [, force] = useState(0);
    useEffect(() => {
      const fn = () => force((n) => n + 1);
      player.listeners.add(fn);
      return () => player.listeners.delete(fn);
    }, []);
    return player;
  }

  // src/client/voice-row.js
  function costLabel({ voice, text, cost, heard }) {
    if (voice.free) return { text: heard ? L("听过，不扣钱", "Free, cached") : voice.kind === "local" ? L("免费 · 本机合成", "Free · on this computer") : L("免费 · 联网合成", "Free · online"), color: T.ok };
    if (!text && voice.hasSample) return { text: L("免费样音", "Free sample"), color: T.ok };
    if (heard || cost?.cached) return { text: L("听过，不扣字", "Cached, free"), color: T.ok };
    if (cost?.chars) return { text: L(`试听约扣 ${cost.chars} 字`, `About ${cost.chars} characters`), color: T.secondary };
    return { text: L("试听要合成，会扣字", "Trial uses characters"), color: T.secondary };
  }
  function VoiceRow({ voice, text, cost, isDefault, onPick, pickLabel, compared, onCompare, onChanged, compact }) {
    const p = usePlayer();
    const [error, setError] = useState("");
    const [heard, setHeard] = useState(false);
    const [used, setUsed] = useState(null);
    const trial = text || (voice.hasSample ? "" : voice.trialText || TRY_TEXT());
    const key = `${voice.code}:${trial}`;
    useEffect(() => {
      setHeard(false);
      setUsed(null);
    }, [trial]);
    const onPlay = () => {
      setError("");
      play(key, trial ? { code: voice.code, text: trial } : { code: voice.code }).then((r) => {
        if (!r) return;
        setUsed(r);
        if (trial) setHeard(true);
      }).catch((e) => {
        setError(e.message);
        onChanged?.();
      });
    };
    const playing = p.key === key;
    const status = (STATUS[voice.status] ?? STATUS.unknown)();
    const price = costLabel({ voice, text: trial, cost: cost ?? voice.trial, heard });
    return h(
      "div",
      { "data-voice-voice": voice.code, style: { padding: "8px 0", borderBottom: `0.5px solid ${T.border}` } },
      h(
        "div",
        { style: { display: "flex", alignItems: "center", gap: 8 } },
        h("button", { type: "button", onClick: onPlay, disabled: voice.status === "unavailable", "aria-label": playing ? L("停止", "Stop") : L("试听", "Listen"), title: voice.status === "unavailable" ? L("这个引擎现在用不了，看上面的说明", "This engine is unavailable; see the note above") : price.text, style: { ...S.button, width: 30, padding: 0, flex: "0 0 auto", ...voice.status === "unavailable" ? { opacity: 0.4, cursor: "default" } : {} } }, playing ? p.loading ? "…" : "■" : "▶"),
        h(
          "div",
          { style: { flex: 1, minWidth: 0 } },
          h(
            "div",
            { style: { fontSize: 13, fontWeight: 500, color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } },
            voice.name,
            isDefault ? h("span", { style: { marginLeft: 6, fontSize: 11, fontWeight: 400, color: T.accent } }, L("默认", "Default")) : null,
            h("span", { style: { marginLeft: 6, fontSize: 11, fontWeight: 400, color: status.color } }, status.label)
          ),
          compact ? null : h("div", { style: { fontSize: 11.5, color: T.secondary, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, voiceMeta(voice) || voice.code),
          h(
            "div",
            { style: { fontSize: 11, color: price.color } },
            used ? [used.durationMs ? L(`${(used.durationMs / 1e3).toFixed(1)} 秒 · `, `${(used.durationMs / 1e3).toFixed(1)}s · `) : "", used.charged ? L(`刚扣 ${used.charged} 字`, `Used ${used.charged} characters`) : L("未扣字", "Free")].join("") : price.text
          )
        ),
        onCompare ? h("button", { type: "button", onClick: () => onCompare(voice), "aria-pressed": Boolean(compared), style: { ...S.button, flex: "0 0 auto", padding: "0 8px", ...compared ? { borderColor: T.accent, color: T.accent } : {} } }, compared ? L("已加入", "Added") : L("对比", "Compare")) : null,
        onPick ? h("button", { type: "button", onClick: () => onPick(voice), style: { ...S.button, flex: "0 0 auto", padding: "0 8px" } }, pickLabel ?? L("选用", "Use")) : null
      ),
      error ? h("div", { style: { fontSize: 12, color: T.danger, marginTop: 4, lineHeight: 1.5 } }, error) : null
    );
  }
  function CompareList({ voices, initialText, isDefault, onPick, pickLabel, onRemove, onChanged }) {
    usePlayer();
    const [text, setText] = useState(initialText ?? "");
    const [plan, setPlan] = useState(null);
    const [error, setError] = useState("");
    const [running, setRunning] = useState(false);
    const cancel = useRef(false);
    const clean = text.trim();
    const codes = voices.map((v) => v.code).join();
    const refresh = useCallback(() => {
      if (!clean) {
        setPlan(null);
        setError("");
        return void 0;
      }
      return api("trialPlan", { codes: voices.map((v) => v.code), text: clean }).then((r) => {
        setPlan(r);
        setError("");
      }).catch((e) => setError(e.message));
    }, [clean, codes]);
    useEffect(() => {
      const timer = setTimeout(refresh, 300);
      return () => clearTimeout(timer);
    }, [refresh]);
    const costOf = (code) => plan?.voices?.find((v) => v.code === code);
    const needText = !clean && voices.some((v) => !v.hasSample);
    const playable = voices.filter((v) => clean || v.hasSample);
    const playAll = async () => {
      setError("");
      setRunning(true);
      cancel.current = false;
      try {
        for (const voice of playable) {
          if (cancel.current) break;
          const r = await play(`${voice.code}:${clean}`, clean ? { code: voice.code, text: clean } : { code: voice.code });
          if (r === null) break;
          await untilStopped();
        }
      } catch (e) {
        setError(`${e.message}`);
        onChanged?.();
      } finally {
        setRunning(false);
        refresh();
      }
    };
    const stopAll = () => {
      cancel.current = true;
      stopPlayer();
    };
    const charge = plan?.charge ?? 0;
    return h(
      "div",
      { "data-voice-compare": "" },
      h("textarea", { value: text, rows: 2, onChange: (e) => setText(e.target.value), placeholder: L("写一句你的文案，用它来对比。不写就放免费样音", "Type a line to compare with. Leave empty to play free samples"), style: { ...S.input, height: "auto", padding: "6px 8px", resize: "vertical", lineHeight: 1.5 } }),
      voices.map((voice) => h(
        "div",
        { key: voice.code, style: { display: "flex", alignItems: "center", gap: 6 } },
        h("div", { style: { flex: 1, minWidth: 0 } }, h(VoiceRow, { voice, text: clean, cost: costOf(voice.code), isDefault: isDefault?.(voice), onPick, pickLabel, onChanged, compact: Boolean(onRemove) })),
        onRemove ? h("button", { type: "button", "aria-label": L("移出对比", "Remove"), onClick: () => onRemove(voice), style: { ...S.button, flex: "0 0 auto", width: 26, padding: 0 } }, "×") : null
      )),
      h(
        "div",
        { style: { display: "flex", alignItems: "center", gap: 8, marginTop: 8, flexWrap: "wrap" } },
        running ? h("button", { type: "button", onClick: stopAll, style: S.button }, L("停止", "Stop")) : h(
          "button",
          { type: "button", onClick: playAll, disabled: !playable.length || Boolean(error), style: { ...S.primary, ...!playable.length || error ? { opacity: 0.45, cursor: "default" } : {} } },
          clean ? charge ? L(`连续试听（约扣 ${charge} 字）`, `Play all (about ${charge} characters)`) : L("连续试听（不扣字）", "Play all (free)") : L("连续放样音（免费）", "Play samples (free)")
        ),
        needText ? h("span", { style: S.muted }, L("没有样音的音色要写一句才能听", "Voices without a sample need text")) : null,
        null
      ),
      error ? h("div", { style: { fontSize: 12, color: T.danger, marginTop: 6, lineHeight: 1.5 } }, error) : null
    );
  }

  // src/client/picker.js
  function PickerDock(props) {
    const sessionId = props?.sessionId ? String(props.sessionId) : "";
    const [pending, setPending] = useState(null);
    const [error, setError] = useState("");
    useEffect(() => {
      if (!sessionId) return void 0;
      let alive = true;
      const poll = () => {
        if (document.hidden) return;
        api("picker", { sessionId }, 8e3).then((r) => {
          if (!alive) return;
          setPending((old) => old?.id === r.pending?.id ? old : r.pending);
          if (r.openLibrary) openLibrary(r.openLibrary);
        }).catch(() => {
        });
      };
      poll();
      const timer = setInterval(poll, 2500);
      return () => {
        alive = false;
        clearInterval(timer);
      };
    }, [sessionId]);
    if (!pending) return null;
    const close = () => {
      stopPlayer();
      setPending(null);
      setError("");
      api("pickerClear", { sessionId }).catch(() => {
      });
    };
    const onPick = async (voice) => {
      const outcome = await sendToChat(sessionId, pickText(voice));
      if (outcome === "sent") return close();
      return setError((SEND_ERROR[outcome] ?? SEND_ERROR.none)());
    };
    return h(
      "div",
      { "data-voice-picker": "", style: { width: "100%", boxSizing: "border-box", border: `0.5px solid ${T.border}`, borderRadius: 10, padding: "10px 12px", margin: "6px 0", background: T.layer, order: 1 } },
      h(
        "div",
        { style: { display: "flex", alignItems: "center", gap: 8, marginBottom: 6 } },
        h("div", { style: { flex: 1, fontSize: 13, fontWeight: 600, color: T.text } }, pending.question || L("选一个音色，可以先听听", "Choose a voice. You can listen first")),
        h("button", { type: "button", onClick: close, style: { ...S.button, height: 24 } }, L("关闭", "Close"))
      ),
      h(CompareList, { key: pending.id, voices: pending.voices, initialText: pending.sampleText, onPick, pickLabel: L("选这个", "Choose") }),
      error ? h("div", { style: { fontSize: 12, color: T.danger, marginTop: 6 } }, error) : null
    );
  }

  // src/client/settings/common.js
  function DoctorResult({ report }) {
    if (!report) return null;
    return h(
      "div",
      { style: { marginTop: 10 } },
      report.steps.map((step) => h(
        "div",
        { key: step.id, style: { fontSize: 12.5, lineHeight: 1.6, marginBottom: 4 } },
        h("span", { style: { color: step.ok ? T.ok : T.danger, marginRight: 6 } }, step.ok ? "✓" : "✗"),
        `${step.title}：${step.detail}`,
        step.fix ? h("div", { style: { ...S.muted, marginLeft: 18 } }, step.fix) : null
      ))
    );
  }
  var CARDS_KEY = "dsh-voice-engine.settings-cards";
  function useCardOpen() {
    const [open, setOpen] = useState(() => {
      try {
        return JSON.parse(window.localStorage.getItem(CARDS_KEY) ?? "{}") ?? {};
      } catch {
        return {};
      }
    });
    const toggle = (id, fallback) => setOpen((old) => {
      const next = { ...old, [id]: !(old[id] ?? fallback) };
      try {
        window.localStorage.setItem(CARDS_KEY, JSON.stringify(next));
      } catch {
      }
      return next;
    });
    return [open, toggle];
  }
  function CardHead({ title, open, onToggle, summary, summaryColor }) {
    return h(
      "button",
      { type: "button", onClick: onToggle, "aria-expanded": open, title: open ? L("收起", "Collapse") : L("展开详细", "Show details"), style: { display: "flex", alignItems: "center", gap: 6, width: "100%", padding: 0, border: "none", background: "transparent", color: T.text, cursor: "pointer", textAlign: "left" } },
      h("span", { style: { width: 12, color: T.secondary, flex: "0 0 auto" } }, open ? "▾" : "▸"),
      h("span", { style: { fontSize: 13, fontWeight: 600, flex: "0 0 auto" } }, title),
      summary ? h("span", { style: { marginLeft: "auto", fontSize: 12, color: summaryColor ?? T.secondary, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 } }, summary) : null
    );
  }
  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  }
  function CopyLine({ label, value, mask, onCopy }) {
    const [done, setDone] = useState(false);
    const [show, setShow] = useState(!mask);
    const copy = async () => {
      const text = typeof value === "function" ? await value() : value;
      if (!text) return;
      if (await copyText(text)) {
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      }
      onCopy?.(text);
    };
    return h(
      "div",
      { style: { display: "flex", alignItems: "center", gap: 6, margin: "3px 0" } },
      label ? h("span", { style: { fontSize: 12, color: T.secondary, width: 72, flex: "0 0 auto" } }, label) : null,
      h("code", { style: { flex: 1, minWidth: 0, fontSize: 12, padding: "3px 7px", borderRadius: 6, background: T.layer, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, mask && !show ? "••••••••••••••••" : typeof value === "function" ? L("点「复制」取得", "Press Copy") : value),
      mask ? h("button", { type: "button", onClick: async () => {
        if (!show && typeof value === "function") onCopy?.(await value());
        setShow(!show);
      }, style: { ...S.button, height: 24, padding: "0 8px", fontSize: 12 } }, show ? L("隐藏", "Hide") : L("显示", "Show")) : null,
      h("button", { type: "button", onClick: copy, style: { ...S.button, height: 24, padding: "0 8px", fontSize: 12, ...done ? { color: T.ok, borderColor: T.ok } : {} } }, done ? L("已复制", "Copied") : L("复制", "Copy"))
    );
  }

  // src/client/studio/common.js
  var draftText = (d) => typeof d === "string" ? d : String(d?.text ?? "");
  function useAddToChat(props) {
    const draft = draftText(props.useInput ? props.useInput((s) => s?.draft ?? "") : "");
    const [note, setNote] = useState("");
    const add = async (text) => {
      if (props.inputActions?.setDraft) {
        props.inputActions.setDraft(draft ? `${draft}
${text}` : text);
        try {
          props.openView?.("chat", "");
        } catch {
        }
        setNote(L("已放进对话输入框", "Added to the chat box"));
      } else {
        setNote(await copyText(text) ? L("已复制，粘贴到对话里", "Copied; paste it into the chat") : L("复制失败", "Copy failed"));
      }
      setTimeout(() => setNote(""), 2500);
    };
    return { add, note };
  }
  var small = () => ({ ...S.button, height: 26, padding: "0 9px", fontSize: 12 });
  var Message = ({ error, notice }) => h(
    "div",
    null,
    notice ? h("div", { style: { ...S.muted, color: T.ok, marginTop: 6 } }, notice) : null,
    error ? h("div", { style: { ...S.muted, color: T.danger, marginTop: 6, whiteSpace: "pre-wrap" } }, error) : null
  );
  function useAskAI(props) {
    const draft = draftText(props.useInput ? props.useInput((s) => s?.draft ?? "") : "");
    return async (text) => {
      const actions = props.inputActions;
      if (!actions?.setDraft) return await copyText(text) ? "copied" : "failed";
      const old = draft;
      actions.setDraft(old.trim() ? `${old.trimEnd()}

${text}` : text);
      focusComposer();
      return "draft";
    };
  }
  var ASK_NOTE = {
    draft: () => L("已放进下面的输入框，补一句要求或直接按发送", "Added to the chat box below; add details or just send"),
    copied: () => L("不在 DSH 对话里：已复制，粘贴到对话里发送", "Not in a DSH chat: copied, paste it into the chat"),
    failed: () => L("没放进去", "Could not add it")
  };
  function focusComposer() {
    setTimeout(() => {
      try {
        const boxes = [...document.querySelectorAll('[contenteditable="true"], textarea')].filter((el) => !el.closest("[data-studio]") && el.offsetParent !== null);
        const box = boxes[boxes.length - 1];
        if (!box) return;
        box.focus();
        if (box.isContentEditable) {
          const range = document.createRange();
          range.selectNodeContents(box);
          range.collapse(false);
          const sel = window.getSelection();
          sel?.removeAllRanges();
          sel?.addRange(range);
        }
      } catch {
      }
    }, 60);
  }
  async function uploadFile(file) {
    const res = await fetch(API, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/octet-stream", "x-voice-upload-name": encodeURIComponent(file.name), "x-dsh-voice-engine-lang": lang() }, body: file });
    const data = await res.json().catch(() => ({}));
    if (!data.ok) throw new Error(data.error || `HTTP ${res.status}`);
    return data.file;
  }

  // src/client/studio/open.js
  var LABELS = ["声音工作台", "Voice Studio"];
  var CHAT_LABELS = ["对话", "Chat", "Conversation"];
  function clickTab(labels) {
    try {
      const tab = [...document.querySelectorAll('[role="tab"]')].find((el) => labels.includes(el.textContent?.trim()));
      if (!tab) return false;
      tab.click();
      return true;
    } catch {
      return false;
    }
  }
  var openStudioTab = () => clickTab(LABELS);
  var openChatTab = () => clickTab(CHAT_LABELS);
  var OPEN_EVENT = "dsh-voice-engine:open-work";
  var pendingOpen = null;
  function takePendingOpen() {
    const r = pendingOpen;
    pendingOpen = null;
    return r;
  }
  var notify2 = () => window.dispatchEvent(new CustomEvent(OPEN_EVENT));
  function openWorkInStudio(work, proposal = null) {
    pendingOpen = { work, proposal };
    const ok = openStudioTab();
    notify2();
    return ok;
  }
  async function openStudioAt(nav) {
    pendingOpen = { nav };
    const r = await openStudioAnywhere();
    notify2();
    return r;
  }
  var mounted = [];
  function noteSession(sessionId) {
    if (!sessionId) return () => {
    };
    const entry = { sessionId };
    mounted.push(entry);
    return () => {
      const i = mounted.indexOf(entry);
      if (i >= 0) mounted.splice(i, 1);
    };
  }
  var currentSession = () => mounted[mounted.length - 1]?.sessionId ?? "";
  var wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function until(fn, tries = 30, ms = 150) {
    for (let i = 0; i < tries; i += 1) {
      const v = fn();
      if (v) return v;
      await wait(ms);
    }
    return null;
  }
  function clickNewSession() {
    try {
      const btn = [...document.querySelectorAll("button")].find((b) => ["新建会话", "新会话", "New session", "New Session"].includes((b.getAttribute("aria-label") || b.textContent || "").trim()));
      if (!btn) return false;
      btn.click();
      return true;
    } catch {
      return false;
    }
  }
  async function openStudioAnywhere(hint = "") {
    if (openStudioTab()) return "tab";
    let sessionId = hint || currentSession();
    if (!sessionId) {
      if (!clickNewSession()) return "none";
      sessionId = await until(currentSession);
      if (!sessionId) return "none";
    }
    const sent = await sendOpenPhrase(sessionId);
    if (sent !== "sent") return sent === "draft" ? "draft" : "none";
    return await until(openStudioTab, 80) ? "tab" : "pending";
  }
  var inputsBySession = /* @__PURE__ */ new Map();
  async function sendOpenPhrase(sessionId) {
    const text = L("打开声音工作台", "打开声音工作台");
    const actions = inputsBySession.get(sessionId);
    if (actions?.setDraft && actions?.submit) {
      const draft = String(actions.draft?.() ?? "").trim();
      if (draft) return "draft";
      actions.setDraft(text);
      await wait(80);
      actions.submit();
      return "sent";
    }
    return sendToChat(sessionId, text);
  }
  var OPEN_NOTE = {
    draft: () => L("这个对话的输入框里有没发的话：先发出去或清空，再点一次。", "The chat box has unsent text: send or clear it, then try again."),
    none: () => L("没找到对话：先新建一个对话，再点一次。", "No conversation found: start one, then try again.")
  };
  function StudioFooterButton(props) {
    const wide = props?.wide !== false;
    const [note, setNote] = useState("");
    const open = async () => {
      const r = await openStudioAnywhere();
      setNote(OPEN_NOTE[r]?.() ?? "");
      if (OPEN_NOTE[r]) setTimeout(() => setNote(""), 5e3);
    };
    return h(
      "div",
      { "data-studio-footer": "", style: { position: "relative" } },
      h(
        "button",
        {
          type: "button",
          onClick: open,
          title: L("声音工作台", "Voice Studio"),
          "aria-label": L("声音工作台", "Voice Studio"),
          style: { display: "flex", alignItems: "center", gap: 8, width: "100%", height: 32, padding: wide ? "0 10px" : 0, justifyContent: wide ? "flex-start" : "center", border: "none", borderRadius: 8, background: "transparent", color: T.text, fontSize: 13.5, cursor: "pointer" }
        },
        h("span", { "aria-hidden": true, style: { fontSize: 15 } }, "🎙"),
        wide ? h("span", null, L("声音工作台", "Voice Studio")) : null
      ),
      note ? h("div", { role: "status", style: { position: "absolute", bottom: 36, left: 0, width: 220, zIndex: 20, padding: "8px 10px", borderRadius: 8, background: T.layer, border: `0.5px solid ${T.border}`, color: T.text, fontSize: 12, lineHeight: 1.5 } }, note) : null
    );
  }
  function HeroStudioButton(props) {
    const sessionId = String(props?.sessionId ?? props?.session?.sessionId ?? "");
    const [note, setNote] = useState("");
    const draft = props?.useInput ? props.useInput((st) => st?.draft ?? "") : "";
    useEffect(() => noteSession(sessionId), [sessionId]);
    useEffect(() => {
      if (!sessionId || !props?.inputActions) return void 0;
      inputsBySession.set(sessionId, { setDraft: props.inputActions.setDraft, submit: props.inputActions.submit, draft: () => draftText(draft) });
      return () => inputsBySession.delete(sessionId);
    }, [sessionId, props?.inputActions, draft]);
    const open = async () => {
      const r = await openStudioAnywhere(sessionId);
      setNote(OPEN_NOTE[r]?.() ?? "");
    };
    return h(
      "span",
      { "data-studio-hero": "", style: { display: "inline-flex", alignItems: "center", gap: 6 } },
      h("button", { type: "button", onClick: open, title: note || L("打开声音工作台", "Open the Voice Studio"), style: { ...S.button, height: 26, fontSize: 12, borderRadius: 13, display: "inline-flex", alignItems: "center", gap: 4 } }, "🎙 ", L("声音工作台", "Voice Studio")),
      note ? h("span", { style: { fontSize: 11.5, color: T.secondary } }, note) : null
    );
  }
  function OpenStudioButton({ nav = "", label }) {
    const [note, setNote] = useState("");
    const open = async () => {
      const r = await (nav ? openStudioAt(nav) : openStudioAnywhere());
      setNote(OPEN_NOTE[r]?.() ?? "");
    };
    return h(
      "div",
      { "data-open-studio": "" },
      h("button", { type: "button", onClick: open, style: { ...S.primary, height: 32, padding: "0 16px", fontSize: 13.5 } }, label ?? L("打开声音工作台 →", "Open the Voice Studio →")),
      note ? h("div", { style: { ...S.muted, marginTop: 6 } }, note) : null
    );
  }

  // src/client/settings/sources.js
  function AddSourcePanel({ onAdded, onClose }) {
    const [catalog, setCatalog] = useState(null);
    const [keys, setKeys] = useState({});
    const [busy, setBusy] = useState("");
    const [result, setResult] = useState(null);
    const [error, setError] = useState("");
    const [custom, setCustom] = useState({ name: "", baseUrl: "", model: "", apiKey: "", voices: "", free: false });
    useEffect(() => {
      api("sourceCatalog", {}, 15e3).then(setCatalog).catch((e) => setError(e.message));
    }, []);
    const add = async (what, body) => {
      setBusy(what);
      setError("");
      setResult(null);
      try {
        const r = await api("sourceAdd", body, 6e4);
        setResult(r);
        onAdded(r);
        setCatalog(await api("sourceCatalog", {}, 15e3));
      } catch (e) {
        setError(e.message);
      } finally {
        setBusy("");
      }
    };
    const small2 = { ...S.button, height: 26, padding: "0 9px", fontSize: 12 };
    const box = { padding: "8px 10px", borderRadius: 8, background: T.layer, margin: "6px 0" };
    const TIER = { free: () => [L("免费", "Free"), T.ok], limited: () => [L("限时免费", "Free for now"), T.ok], paid: () => [L("收费", "Paid"), T.secondary] };
    const preset = (e) => {
      const [tier, color] = (TIER[e.tier] ?? TIER.paid)();
      return h(
        "div",
        { key: e.id, "data-voice-preset": e.id, style: box },
        h(
          "div",
          { style: { display: "flex", alignItems: "baseline", gap: 8 } },
          h("span", { style: { fontSize: 13, fontWeight: 600 } }, e.name),
          h("span", { style: { fontSize: 11, color } }, tier),
          e.added.length ? h("span", { style: { fontSize: 11, color: T.ok } }, L(`已加 ${e.added.length} 个`, `${e.added.length} added`)) : null,
          h("span", { style: { fontSize: 11, color: T.tertiary, marginLeft: "auto" } }, L(`${e.verifiedAt} 核实`, `checked ${e.verifiedAt}`))
        ),
        h("div", { style: { ...S.muted, margin: "2px 0 6px" } }, e.pricing, e.voices ? L(`；${e.voices} 个音色`, `; ${e.voices} voices`) : ""),
        h(
          "div",
          { style: { display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" } },
          e.noKey ? null : h("input", { type: "password", autoComplete: "off", spellCheck: false, value: keys[e.id] ?? "", onChange: (ev) => setKeys({ ...keys, [e.id]: ev.target.value }), placeholder: "API Key", style: { ...S.input, flex: 1, minWidth: 160, height: 26 } }),
          h("button", { type: "button", disabled: Boolean(busy) || !e.noKey && !String(keys[e.id] ?? "").trim(), onClick: () => add(e.id, { preset: e.id, apiKey: keys[e.id] }), style: { ...S.primary, height: 26, fontSize: 12 } }, busy === e.id ? L("添加中…", "Adding…") : L("添加并试一下", "Add and test")),
          e.keyUrl ? h("a", { href: e.keyUrl, target: "_blank", rel: "noopener noreferrer", style: { color: T.accent, fontSize: 12 } }, L("去拿 API Key ↗", "Get an API key ↗")) : null,
          e.docsUrl ? h("a", { href: e.docsUrl, target: "_blank", rel: "noopener noreferrer", style: { color: T.accent, fontSize: 12 } }, L("说明 ↗", "Docs ↗")) : null
        )
      );
    };
    const field = (key, label, placeholder, type = "text") => h(
      "label",
      { key, style: { display: "block", marginBottom: 6 } },
      h("div", { style: { fontSize: 12, color: T.secondary, marginBottom: 2 } }, label),
      h("input", { type, autoComplete: "off", spellCheck: false, value: custom[key], placeholder, onChange: (ev) => setCustom({ ...custom, [key]: ev.target.value }), style: { ...S.input, height: 28 } })
    );
    const customReady = custom.name.trim() && /^https?:\/\//.test(custom.baseUrl.trim()) && custom.model.trim();
    return h(
      "div",
      { "data-voice-add-source": "", style: { borderTop: `0.5px solid ${T.border}`, marginTop: 10, paddingTop: 10 } },
      h(
        "div",
        { style: { display: "flex", alignItems: "center", marginBottom: 4 } },
        h("div", { style: { ...S.title, flex: 1, marginBottom: 0 } }, L("添加声音来源", "Add a voice source")),
        h("button", { type: "button", onClick: onClose, style: small2 }, L("收起", "Close"))
      ),
      h("div", { style: S.muted }, L("加进来的来源和内置的一样用：勾选、选音色、给别的软件用。选定的音色一直用那一家，不会自动换。", "Added sources work like the built-in ones. A chosen voice always stays with its source; nothing switches automatically.")),
      !catalog ? h("div", { style: { ...S.muted, marginTop: 6 } }, error || L("读取中…", "Loading…")) : h(
        "div",
        null,
        catalog.discovered.length ? h(
          "div",
          { style: { ...box, background: "transparent", border: `0.5px solid ${T.ok}` } },
          h("div", { style: { fontSize: 12.5, fontWeight: 600, color: T.ok, marginBottom: 4 } }, L("在这台电脑上发现了语音服务", "Found speech services on this computer")),
          catalog.discovered.map((d) => h(
            "div",
            { key: d.preset, style: { display: "flex", alignItems: "center", gap: 8, margin: "3px 0" } },
            h("span", { style: { fontSize: 12.5, flex: 1 } }, `${d.name} · ${d.baseUrl} · `, L(`${d.voices} 个音色`, `${d.voices} voices`)),
            h("button", { type: "button", disabled: Boolean(busy), onClick: () => add(d.preset, { preset: d.preset }), style: { ...S.primary, height: 26, fontSize: 12 } }, busy === d.preset ? L("添加中…", "Adding…") : L("添加", "Add"))
          ))
        ) : null,
        GROUPS.map((g) => {
          const list = catalog.presets.filter((e) => g.id === "paid" ? e.tier === "paid" : e.tier !== "paid");
          return list.length ? h(
            "div",
            { key: g.id, style: { marginTop: 8 } },
            h("div", { style: { fontSize: 12, fontWeight: 600, color: g.id === "free" ? T.ok : T.text } }, g.title(), h("span", { style: { fontWeight: 400, color: T.secondary, marginLeft: 6 } }, g.note())),
            list.map(preset)
          ) : null;
        }),
        h(
          "div",
          { style: { ...box, marginTop: 10 } },
          h("div", { style: { fontSize: 13, fontWeight: 600, marginBottom: 2 } }, L("自己填：任何 OpenAI 兼容的语音服务", "Your own: any OpenAI-compatible speech service")),
          h("div", { style: { ...S.muted, marginBottom: 6 } }, L("只要它有 /audio/speech 接口。地址一般以 /v1 结尾；本机的服务可以不填 Key；音色不填会去问服务。", "It needs an /audio/speech endpoint. The address usually ends with /v1; local services may need no key; leave voices empty to ask the service.")),
          field("name", L("名字", "Name"), L("比如「我的 TTS」", "e.g. My TTS")),
          field("baseUrl", L("地址", "Address"), "https://api.example.com/v1"),
          field("model", L("模型", "Model"), "tts-1"),
          field("apiKey", "API Key", L("本机服务可以不填", "Optional for local services"), "password"),
          field("voices", L("音色（逗号隔开）", "Voices (comma separated)"), L("不填就去问服务", "Empty: ask the service")),
          h(
            "label",
            { style: { display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: T.secondary, margin: "2px 0 8px", cursor: "pointer" } },
            h("input", { type: "checkbox", checked: custom.free, onChange: (ev) => setCustom({ ...custom, free: ev.target.checked }) }),
            L("这个服务不收费（放进免费组）", "This service is free (put it in the Free group)")
          ),
          h("button", { type: "button", disabled: Boolean(busy) || !customReady, onClick: () => add("custom", custom), style: { ...S.primary, ...!customReady ? { opacity: 0.45, cursor: "default" } : {} } }, busy === "custom" ? L("添加中…", "Adding…") : L("添加并试一下", "Add and test"))
        )
      ),
      result ? h(
        "div",
        { style: { ...S.muted, marginTop: 8, color: result.check.ok ? T.ok : T.danger } },
        result.check.ok ? L(`已添加「${result.name}」（${result.voices} 个音色），试合成成功。在上面勾选、在音色库里挑音色就能用。`, `Added ${result.name} (${result.voices} voices); test synthesis worked.`) : L(`已添加「${result.name}」，但试合成没成功：${result.check.steps[0]?.detail}${result.check.steps[0]?.fix ? `。${result.check.steps[0].fix}` : ""}。可以在下面的凭据里改 Key，或者移除重加。`, `Added ${result.name}, but the test failed: ${result.check.steps[0]?.detail}`)
      ) : null,
      error ? h("div", { style: { ...S.muted, color: T.danger, marginTop: 8 } }, error) : null
    );
  }
  function EngineCard({ status, open, onToggle, settingsBusy, setSetting, onChanged }) {
    const [adding, setAdding] = useState(false);
    const [removing, setRemoving] = useState("");
    const [info, setInfo] = useState(null);
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    useEffect(() => {
      api("engineInfo").then(setInfo).catch((e) => setError(e.message));
      const fn = () => api("engineInfo").then(setInfo).catch(() => {
      });
      sourceListeners.add(fn);
      return () => sourceListeners.delete(fn);
    }, []);
    const change = async (patch) => {
      setBusy(true);
      setError("");
      try {
        setInfo(await api("engineSettings", patch));
        onChanged?.();
        sourceListeners.forEach((fn) => fn());
      } catch (e) {
        setError(e.message);
      } finally {
        setBusy(false);
      }
    };
    const list = info?.providers ?? [];
    const picked = list.filter((p) => p.on);
    const why = (p) => `${p.reason ?? L("用不了", "Unavailable")}${p.fix ? `。${p.fix}` : ""}`;
    const remove = async (p) => {
      if (removing !== p.id) return setRemoving(p.id);
      setRemoving("");
      setBusy(true);
      try {
        await api("sourceRemove", { id: p.id });
        setInfo(await api("engineInfo"));
        onChanged?.();
        sourceListeners.forEach((fn) => fn());
      } catch (e) {
        setError(e.message);
      } finally {
        setBusy(false);
      }
      return void 0;
    };
    const usage = (st) => !st ? null : [
      st.ok ? L(`成功 ${st.ok} 次${st.avgMs ? `，平均 ${(st.avgMs / 1e3).toFixed(1)} 秒` : ""}`, `${st.ok} ok${st.avgMs ? `, avg ${(st.avgMs / 1e3).toFixed(1)}s` : ""}`) : "",
      st.failed ? L(`失败 ${st.failed} 次`, `${st.failed} failed`) : "",
      st.rate !== null && st.failed ? L(`成功率 ${st.rate}%`, `${st.rate}% success`) : ""
    ].filter(Boolean).join(" · ");
    const line = (p) => h(
      "div",
      { key: p.id, "data-voice-source-line": p.id, style: { fontSize: 12.5, lineHeight: 1.7 } },
      h("span", { style: { color: p.ready ? T.ok : T.tertiary, marginRight: 6 } }, p.ready ? "✓" : "·"),
      `${pname(p)}（${kindOf(p).text}）：`,
      p.ready ? p.note : why(p),
      p.on ? null : h("span", { style: { color: T.tertiary } }, L("（没勾选，不用）", " (not in use)")),
      p.custom ? h("button", { type: "button", disabled: busy, onClick: () => remove(p), style: { ...S.button, height: 20, padding: "0 6px", fontSize: 11, marginLeft: 6, ...removing === p.id ? { color: T.danger, borderColor: T.danger } : {} } }, removing === p.id ? L("确认移除", "Confirm") : L("移除", "Remove")) : null,
      usage(p.stats) ? h("div", { style: { fontSize: 11.5, color: T.secondary, marginLeft: 18 } }, usage(p.stats)) : null,
      p.stats?.failures?.[0] ? h("div", { style: { fontSize: 11.5, color: T.danger, marginLeft: 18 } }, L(`最近失败（${ago(p.stats.failures[0].at)}）：${p.stats.failures[0].message}`, `Last failure (${ago(p.stats.failures[0].at)}): ${p.stats.failures[0].message}`), p.stats.failures[0].hint ? h("span", { style: { color: T.secondary } }, `。${p.stats.failures[0].hint}`) : null) : null
    );
    const chip = (p) => h(
      "label",
      { key: p.id, "data-voice-source": p.id, title: p.ready ? p.note : why(p), style: { display: "flex", alignItems: "center", gap: 6, padding: "4px 9px", borderRadius: 7, border: `0.5px solid ${p.on ? T.accent : T.field}`, cursor: "pointer", fontSize: 12.5 } },
      h("input", { type: "checkbox", checked: p.on, disabled: busy, onChange: (ev) => change({ sources: { [p.id]: ev.target.checked } }), style: { margin: 0 } }),
      h("span", { style: { fontWeight: 500 } }, pname(p)),
      h("span", { style: { fontSize: 11, color: T.secondary } }, tagsOf(p)),
      p.ready ? null : h("span", { style: { fontSize: 11, color: T.danger } }, L("现在用不了", "unavailable"))
    );
    const group = (g) => {
      const members = list.filter(g.test);
      if (!members.length) return null;
      const all = members.every((p) => p.on);
      const small2 = { ...S.button, height: 20, padding: "0 6px", fontSize: 11 };
      return h(
        "div",
        { key: g.id, "data-voice-group": g.id, style: { margin: "10px 0 0" } },
        h(
          "div",
          { style: { display: "flex", alignItems: "center", gap: 6, marginBottom: 5 } },
          h("span", { style: { fontSize: 12.5, fontWeight: 600, color: g.id === "free" ? T.ok : T.text } }, g.title()),
          h("span", { style: { fontSize: 11, color: T.secondary } }, g.note()),
          h("button", { type: "button", disabled: busy, onClick: () => change({ sources: Object.fromEntries(members.map((p) => [p.id, !all])) }), style: { ...small2, marginLeft: "auto" } }, all ? L("全不勾", "None") : L("全勾", "All"))
        ),
        h("div", { style: { display: "flex", flexWrap: "wrap", gap: 6 } }, members.map(chip))
      );
    };
    const ready = picked.filter((p) => p.ready);
    const how = !info ? "" : !picked.length ? L("一个来源都没勾选，声音引擎现在用不了。", "No source is selected, so the voice engine cannot be used.") : L(`勾选了 ${picked.length} 家，${ready.length} 家现在能用。AI、音色库和「对外接口」都只用勾选的。`, `${picked.length} selected, ${ready.length} ready. The AI, the voice library and the outlet use only these.`);
    return h(
      "div",
      { "data-voice-card": "engine", style: S.card },
      h(CardHead, { title: L("声音来源", "Voice sources"), open, onToggle, summary: open ? L("收起", "Collapse") : L("详细", "Details") }),
      info ? h("div", { style: { marginBottom: 8 } }, GROUPS.map(group)) : null,
      info && !adding ? h("button", { type: "button", onClick: () => setAdding(true), "data-voice-add": "", style: { ...S.button, height: 26, fontSize: 12, marginBottom: 6 } }, L("+ 添加声音来源", "+ Add a voice source")) : null,
      adding ? h(AddSourcePanel, { onClose: () => setAdding(false), onAdded: (r) => {
        setInfo((old) => ({ ...old, providers: r.providers }));
        onChanged?.();
        sourceListeners.forEach((fn) => fn());
      } }) : null,
      info ? h("div", { style: S.muted }, how) : null,
      error ? h("div", { style: { ...S.muted, color: T.danger, marginTop: 8 } }, error) : null,
      open && info ? h(
        "div",
        { style: { borderTop: `0.5px solid ${T.border}`, marginTop: 10, paddingTop: 10 } },
        h("div", { style: { ...S.muted, marginBottom: 6 } }, L("勾选哪几家就只用哪几家：只要免费的，就在「收费」那组点「全不勾」。没勾的那家，AI、音色库和别的软件都不用。", "Only the sources you tick are used: for free only, press None on the Paid group. An unticked source is not used by the AI, the voice library, or other software.")),
        GROUPS.map((g) => list.filter(g.test).length ? h(
          "div",
          { key: g.id, style: { marginTop: 6 } },
          h("div", { style: { fontSize: 12, fontWeight: 600, color: g.id === "free" ? T.ok : T.text } }, g.title()),
          list.filter(g.test).map(line)
        ) : null),
        h("div", { style: { ...S.muted, margin: "10px 0" } }, L(`默认音色：${status.default.name}${status.default.chosen ? "" : "（自动选择）"}。在声音工作台的「音色」页里试听、对比、更换，或发 /voice-list 打开。`, `Default voice: ${status.default.name}${status.default.chosen ? "" : " (automatic)"}. Listen, compare, and change it on the Voices page of the Voice Studio, or send /voice-list.`)),
        h(
          "label",
          { style: { display: "flex", gap: 8, alignItems: "flex-start", marginBottom: 10, cursor: "pointer" } },
          h("input", { type: "checkbox", checked: status.settings.guard, disabled: settingsBusy, onChange: (e) => setSetting({ guard: e.target.checked }), style: { marginTop: 3 } }),
          h(
            "span",
            null,
            h("div", null, L("语音需求优先用声音引擎", "Use the voice engine first for speech")),
            h("div", { style: S.muted }, L("AI 不去网上找别的产品，也不自己运行 edge-tts 等语音工具，只用这里勾选的来源。其他插件自己的功能不受影响。单个对话要放行，发 /voice-allow <名字>。", "The AI will not look for other products or run tools like edge-tts itself; it uses only the sources ticked here. Other plugins keep working. To allow one in a conversation, send /voice-allow <name>."))
          )
        ),
        h(
          "label",
          { style: { display: "flex", gap: 8, alignItems: "center" } },
          h("span", null, L("一次合成超过多少字先问我（收费来源）", "Ask before synthesizing more than (paid sources)")),
          h("input", {
            type: "number",
            min: 100,
            defaultValue: status.settings.confirmChars,
            onBlur: (e) => {
              const value = Number(e.target.value);
              if (Number.isInteger(value) && value >= 100 && value !== status.settings.confirmChars) setSetting({ confirmChars: value });
            },
            style: { ...S.input, width: 90 }
          })
        )
      ) : null
    );
  }
  function CredentialsCard({ provider, setup, open, onToggle, onStatus }) {
    const fields = provider.setup?.fields ?? [];
    const empty = () => Object.fromEntries(fields.map((f) => [f.key, ""]));
    const [form, setForm] = useState(empty);
    const [busy, setBusy] = useState("");
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");
    const [report, setReport] = useState(null);
    const run = async (name2, fn) => {
      setBusy(name2);
      setError("");
      setNotice("");
      try {
        await fn();
      } catch (e) {
        setError(e.message);
      } finally {
        setBusy("");
      }
    };
    const filled = provider.setup?.optional ? fields.some((f) => String(form[f.key] ?? "").trim()) : fields.every((f) => String(form[f.key] ?? "").trim());
    const save = () => run("save", async () => {
      const r = await api("saveCredentials", { provider: provider.id, ...form }, 6e4);
      setForm(empty());
      onStatus(r.status);
      setReport(r.doctor);
      if (r.notice) setNotice(r.notice);
    });
    const check = () => run("check", async () => {
      const r = await api("doctor", { provider: provider.id }, 6e4);
      setReport(r.doctor);
      onStatus();
    });
    const scan = () => run("scan", async () => {
      const r = await api("scan", { provider: provider.id }, 3e5);
      onStatus(r.status);
      setNotice(L(`试了 ${r.scan.total} 个音色，${r.scan.ok.length} 个可用`, `Tried ${r.scan.total} voices, ${r.scan.ok.length} ready`));
    });
    const clear = () => run("clear", async () => {
      const r = await api("clearCredentials", { provider: provider.id });
      onStatus(r.status);
      setReport(null);
    });
    const configured = Boolean(setup?.configured);
    const field = (f) => h(
      "label",
      { key: f.key, style: { display: "block", marginBottom: 8 } },
      h("div", { style: { fontSize: 12, color: T.secondary, marginBottom: 3 } }, f.label),
      h("input", { type: f.secret ? "password" : "text", autoComplete: "off", spellCheck: false, value: form[f.key] ?? "", onChange: (e) => setForm({ ...form, [f.key]: e.target.value }), style: S.input })
    );
    return h(
      "div",
      { "data-voice-card": `creds-${provider.id}`, style: S.card },
      h(CardHead, { title: L(`${provider.name}：登录和 API Key`, `${pname(provider)}: sign-in and API key`), open, onToggle, summary: `${provider.on ? "" : L("没勾选 · ", "not ticked · ")}${setup?.summary ?? ""}`, summaryColor: configured ? T.ok : T.secondary }),
      open ? h(
        "div",
        { style: { marginTop: 10 } },
        h(
          "div",
          { style: { ...S.muted, marginBottom: 10 } },
          configured ? setup.detail : setup?.help,
          // 去哪里拿 Key：点了在浏览器里打开
          setup?.links?.length ? h(
            "div",
            { style: { display: "flex", flexWrap: "wrap", gap: 10, marginTop: 4 } },
            setup.links.map((link2) => h("a", { key: link2.url, href: link2.url, target: "_blank", rel: "noopener noreferrer", "data-voice-link": "", style: { color: T.accent, fontSize: 12.5, textDecoration: "underline", cursor: "pointer" } }, `${link2.label} ↗`))
          ) : null,
          setup?.problem ? h("div", { style: { color: T.danger } }, setup.problem) : null
        ),
        fields.map(field),
        h(
          "div",
          { style: { display: "flex", flexWrap: "wrap", gap: 8 } },
          h("button", { type: "button", onClick: save, disabled: Boolean(busy) || !filled, style: { ...S.primary, ...!filled ? { opacity: 0.45, cursor: "default" } : {} } }, busy === "save" ? L("检测中…", "Checking…") : L("保存并检测", "Save and check")),
          h("button", { type: "button", onClick: check, disabled: Boolean(busy), style: S.button }, busy === "check" ? L("检测中…", "Checking…") : L("检测", "Check")),
          configured && provider.setup?.actions?.includes("scan") ? h("button", { type: "button", onClick: scan, disabled: Boolean(busy), style: S.button, title: L("未授权的音色不扣量，可用的每个合成两个字", "Unlicensed voices are free to test. Ready ones use two characters each") }, busy === "scan" ? L("扫描中，约一分钟…", "Scanning, about a minute…") : L("找出能用的音色", "Find ready voices")) : null,
          configured && setup.canClear ? h("button", { type: "button", onClick: clear, disabled: Boolean(busy), style: S.button }, L("清除凭据", "Clear credentials")) : null
        ),
        h(DoctorResult, { report })
      ) : null,
      // 提示和报错收起时也要看得到
      notice ? h("div", { style: { ...S.muted, color: T.ok, marginTop: 8 } }, notice) : null,
      error ? h("div", { style: { ...S.muted, color: T.danger, marginTop: 8 } }, error) : null
    );
  }
  function InstallCard({ provider, open, onToggle, onStatus }) {
    const [data, setData] = useState(null);
    const [busy, setBusy] = useState("");
    const [error, setError] = useState("");
    const load = () => api("installInfo", { provider: provider.id }).then((r) => {
      setData(r);
      return r;
    }).catch((e) => {
      setError(e.message);
      return null;
    });
    useEffect(() => {
      load();
    }, [provider.id]);
    const installing = data?.info?.installing;
    useEffect(() => {
      if (!installing) return void 0;
      const t = setInterval(async () => {
        const r = await load();
        if (r && !r.info.installing) {
          clearInterval(t);
          onStatus();
        }
      }, 1e3);
      return () => clearInterval(t);
    }, [Boolean(installing)]);
    const run = async (name2, fn) => {
      setBusy(name2);
      setError("");
      try {
        await fn();
      } catch (e) {
        setError(e.message);
      } finally {
        setBusy("");
      }
    };
    const install = () => run("install", async () => {
      const r = await api("install", { provider: provider.id }, 6e5);
      await load();
      if (r.status?.ready) onStatus();
    });
    const cancel = () => run("cancel", async () => setData(await api("installCancel", { provider: provider.id })));
    const remove = () => run("remove", async () => {
      setData(await api("uninstall", { provider: provider.id }, 12e4));
      onStatus();
    });
    const info = data?.info ?? {};
    const pct = installing?.total ? Math.floor(installing.done / installing.total * 100) : null;
    const gb = (n) => `${(n / 1e9).toFixed(2)} GB`;
    const summary = !data ? "" : installing ? L(`安装中：${installing.step}${pct !== null ? ` ${pct}%` : ""}`, `Installing: ${pct ?? ""}%`) : data.ready ? L("已装好，能用", "Installed") : info.supported === false ? info.unsupported : L("还没装", "Not installed");
    return h(
      "div",
      { "data-voice-card": `install-${provider.id}`, style: S.card },
      h(CardHead, { title: L(`${provider.name}：安装`, `${pname(provider)}: install`), open, onToggle, summary: `${provider.on ? "" : L("没勾选 · ", "not ticked · ")}${summary}`, summaryColor: data?.ready ? T.ok : T.secondary }),
      open && data ? h(
        "div",
        { style: { marginTop: 10 } },
        info.about ? h("div", { style: { ...S.muted, marginBottom: 8 } }, info.about) : null,
        info.supported === false ? h("div", { style: { ...S.muted, color: T.danger } }, info.unsupported) : installing ? h(
          "div",
          null,
          h("div", { style: { fontSize: 12.5, marginBottom: 6 } }, installing.step, pct !== null ? `：${gb(installing.done)} / ${gb(installing.total)}` : ""),
          h(
            "div",
            { style: { height: 6, borderRadius: 3, background: T.layer, overflow: "hidden", marginBottom: 8 } },
            h("div", { style: { height: "100%", width: `${pct ?? 5}%`, background: T.accent, transition: "width 0.5s" } })
          ),
          h("button", { type: "button", onClick: cancel, disabled: Boolean(busy), style: S.button }, L("取消", "Cancel")),
          h("div", { style: { ...S.muted, marginTop: 6 } }, L("可以关掉这一页，装好会自动能用。取消后再点安装，已经下好的不用重下。", "You can leave this page. If you cancel, finished downloads are kept."))
        ) : data.ready ? h(
          "div",
          { style: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" } },
          h("span", { style: { color: T.ok, fontSize: 12.5 } }, info.own ? L(`已装好：${info.where}`, `Installed at ${info.where}`) : L("这台电脑上已经装好了，直接能用", "Already installed on this computer")),
          info.own && typeof info.installed === "boolean" && provider.id === "ming" ? h("button", { type: "button", onClick: remove, disabled: Boolean(busy), style: S.button, title: L("删掉本插件下载的程序和模型，释放约 2 GB", "Remove the downloaded program and model (about 2 GB)") }, busy === "remove" ? L("删除中…", "Removing…") : L("删掉（释放空间）", "Remove")) : null
        ) : h(
          "div",
          null,
          h("button", { type: "button", "data-install": provider.id, onClick: install, disabled: Boolean(busy), style: { ...S.primary, height: 32, padding: "0 16px" } }, busy === "install" ? L("开始…", "Starting…") : provider.id === "ming" ? L(`下载安装（约 ${gb((info.sizeBytes ?? 0) + 45e7)}）`, "Download and install") : L("安装", "Install")),
          data.reason ? h("div", { style: { ...S.muted, marginTop: 6 } }, data.reason) : null
        ),
        info.error ? h("div", { style: { ...S.muted, color: T.danger, marginTop: 8 } }, info.error) : null
      ) : null,
      error ? h("div", { style: { ...S.muted, color: T.danger, marginTop: 8 } }, error) : null
    );
  }
  function VoiceStudioCard({ provider, open, onToggle, onStatus }) {
    const [data, setData] = useState(null);
    const [busy, setBusy] = useState("");
    const [error, setError] = useState("");
    const call = async (what, timeout = 3e4) => {
      setBusy(what || "load");
      setError("");
      try {
        const r = await api("voiceStudio", { do: what }, timeout);
        setData(r);
        if (what) onStatus();
      } catch (e) {
        setError(e.message);
      } finally {
        setBusy("");
      }
    };
    useEffect(() => {
      call("");
    }, []);
    const info = data?.info ?? {};
    const summary = !data ? "" : !info.installed ? L("还没装", "Not installed") : info.setupRequired ? L("还没完成设置", "Setup not finished") : info.running ? L(`运行中${info.voices ? ` · ${info.voices} 个自己的声音` : ""}`, "Running") : L("装好了，用到时自动启动", "Installed, starts when needed");
    const link2 = (url, label) => h("a", { href: url, target: "_blank", rel: "noopener noreferrer", style: { color: T.accent, fontSize: 12.5, textDecoration: "underline" } }, `${label} ↗`);
    return h(
      "div",
      { "data-voice-card": "voicestudio", style: S.card },
      h(CardHead, { title: L("VoiceStudio：安装和启动", "VoiceStudio: install and start"), open, onToggle, summary: `${provider.on ? "" : L("没勾选 · ", "not ticked · ")}${summary}`, summaryColor: info.installed && !info.setupRequired ? T.ok : T.secondary }),
      open && data ? h(
        "div",
        { style: { marginTop: 10 } },
        h("div", { style: { ...S.muted, marginBottom: 8, lineHeight: 1.6 } }, info.about),
        !info.installed ? h(
          "div",
          null,
          h(
            "div",
            { style: { fontSize: 12.5, lineHeight: 1.7, marginBottom: 8 } },
            L("1. 下载安装 VoiceStudio；2. 打开一次，完成设置、下载模型；3. 回到这里勾选 VoiceStudio。", "1. Download and install VoiceStudio. 2. Open it once to finish setup and download a model. 3. Tick VoiceStudio here.")
          ),
          h(
            "div",
            { style: { display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" } },
            link2(info.downloadUrl, L("下载 VoiceStudio", "Download VoiceStudio")),
            link2(info.homeUrl, L("官网", "Website")),
            h("button", { type: "button", onClick: () => call("refresh"), disabled: Boolean(busy), style: S.button }, busy === "refresh" ? L("检查中…", "Checking…") : L("装好了，再检查一次", "Installed — check again"))
          )
        ) : h(
          "div",
          null,
          info.setupRequired ? h("div", { style: { fontSize: 12.5, marginBottom: 8 } }, L("VoiceStudio 还没完成设置：打开它一次，按提示下载模型。", "VoiceStudio has not finished setup: open it once and download a model.")) : null,
          info.running ? h("div", { style: { fontSize: 12.5, color: T.ok, marginBottom: 8 } }, L(`运行中${info.version ? `（版本 ${info.version}）` : ""}，地址 ${info.url}`, `Running at ${info.url}`)) : null,
          h(
            "div",
            { style: { display: "flex", gap: 8, flexWrap: "wrap" } },
            !info.running && !info.setupRequired ? h("button", { type: "button", "data-voicestudio-start": "", onClick: () => call("start", 2e5), disabled: Boolean(busy), style: S.primary }, busy === "start" ? L("启动中…（第一次要加载模型）", "Starting…") : L("现在在后台启动", "Start in the background")) : null,
            h("button", { type: "button", onClick: () => call("open"), disabled: Boolean(busy), style: S.button }, L("打开 VoiceStudio 窗口", "Open VoiceStudio")),
            info.running ? h("button", { type: "button", onClick: () => call("refresh"), disabled: Boolean(busy), style: S.button }, busy === "refresh" ? L("刷新中…", "Refreshing…") : L("刷新它里面的声音", "Refresh its voices")) : null
          ),
          h("div", { style: { ...S.muted, marginTop: 8 } }, L("在 VoiceStudio 里克隆、设计的声音，会出现在「音色」页的 VoiceStudio 一栏。", "Voices you clone or design in VoiceStudio show up under VoiceStudio on the Voices page."))
        ),
        h("div", { style: { ...S.muted, marginTop: 10, fontSize: 11.5 } }, info.license)
      ) : null,
      error ? h("div", { style: { ...S.muted, color: T.danger, marginTop: 8, whiteSpace: "pre-wrap" } }, error) : null
    );
  }

  // src/client/settings/index.js
  function SourcesPage() {
    const [status, setStatus] = useState(null);
    const [busy, setBusy] = useState("");
    const [error, setError] = useState("");
    const [cards, toggleCard] = useCardOpen();
    const refresh = useCallback(() => api("status").then(setStatus).catch((e) => setError(e.message)), []);
    useEffect(() => {
      refresh();
    }, [refresh]);
    const setSetting = async (patch) => {
      setBusy("settings");
      setError("");
      try {
        await api("settings", patch);
        await refresh();
      } catch (e) {
        setError(e.message);
      } finally {
        setBusy("");
      }
    };
    const onStatus = (next) => {
      if (next) setStatus(next);
      else refresh();
      sourceListeners.forEach((fn) => fn());
    };
    const ready = (status?.scenes ?? []).filter((s) => s.status === "available");
    const needsCreds = (status?.providers ?? []).filter((p) => p.setup?.type === "credentials");
    const installs = (status?.providers ?? []).filter((p) => p.setup?.installable);
    return h(
      "div",
      { "data-studio-sources": "", style: { color: T.text, fontSize: 13, maxWidth: 680 } },
      status ? h(EngineCard, { status, open: cards.engine ?? true, onToggle: () => toggleCard("engine", true), settingsBusy: Boolean(busy), setSetting, onChanged: refresh }) : null,
      needsCreds.map((p) => {
        const setup = status.setups?.[p.id];
        const fallback = p.on && !setup?.configured;
        const key = p.id === "xfyun" ? "creds" : `creds-${p.id}`;
        return h(CredentialsCard, { key: p.id, provider: p, setup, open: cards[key] ?? fallback, onToggle: () => toggleCard(key, fallback), onStatus });
      }),
      (status?.providers ?? []).filter((p) => p.setup?.type === "voicestudio").map((p) => h(VoiceStudioCard, { key: p.id, provider: p, open: cards[`vs-${p.id}`] ?? p.on, onToggle: () => toggleCard(`vs-${p.id}`, p.on), onStatus })),
      installs.map((p) => h(InstallCard, { key: p.id, provider: p, open: cards[`install-${p.id}`] ?? (p.on && !p.ready), onToggle: () => toggleCard(`install-${p.id}`, p.on && !p.ready), onStatus })),
      error ? h("div", { style: { ...S.muted, color: T.danger, marginBottom: 8 } }, error) : null,
      status ? h(
        "div",
        { style: S.card },
        h("div", { style: S.title }, L("可以这样说", "Things you can say")),
        h("div", { style: S.muted }, L("在对话输入框里直接说需求，比如：", "Say it in the chat box, for example:")),
        ready.map((scene) => h("div", { key: scene.id, style: { fontSize: 12.5, lineHeight: 1.7 } }, `${scene.name}：「${scene.say}」`)),
        h("div", { style: { ...S.muted, marginTop: 8 } }, L("命令清单发 /voice-help。", "For commands send /voice-help."))
      ) : null
    );
  }
  function SettingsSection() {
    return h(
      "div",
      { "data-settings-launcher": "", style: { color: T.text, fontSize: 13, maxWidth: 620 } },
      h(
        "div",
        { style: S.card },
        h("div", { style: S.title }, L("声音工作台", "Voice Studio")),
        h(
          "div",
          { style: { ...S.muted, marginBottom: 10, lineHeight: 1.6 } },
          L(
            "作品、音色、克隆声音、声音来源（开通、登录、Key、下载 Ming）、对外接口，都在声音工作台里。左侧栏底部也有入口。",
            "Work, voices, cloned voices, sources (sign-up, keys, Ming download) and the outlet are all in the Voice Studio. There is also an entry at the bottom of the left sidebar."
          )
        ),
        h(OpenStudioButton, { nav: "sources", label: L("打开声音工作台 →", "Open the Voice Studio →") })
      )
    );
  }

  // src/client/library.js
  var PAGE = 60;
  var SECTIONS_KEY = "dsh-voice-engine.sections";
  var loadOpen = () => {
    try {
      return JSON.parse(window.localStorage.getItem(SECTIONS_KEY) ?? "{}") ?? {};
    } catch {
      return {};
    }
  };
  function Section({ provider, count, open, onToggle, children }) {
    const kind = kindOf(provider);
    const tag = [kind.text, provider.cost === "paid" ? L("扣你的额度", "uses your quota") : "", provider.capabilities?.readings ? L("能查读音", "reports pronunciation") : ""].filter(Boolean).join(" · ");
    return h(
      "div",
      { "data-voice-section": provider.id, style: { borderTop: `0.5px solid ${T.border}`, marginTop: 10 } },
      h(
        "button",
        { type: "button", onClick: () => onToggle(provider.id), "aria-expanded": open, style: { display: "flex", alignItems: "center", gap: 6, width: "100%", padding: "9px 0", border: "none", background: "transparent", color: T.text, cursor: "pointer", textAlign: "left" } },
        h("span", { style: { width: 12, color: T.secondary } }, open ? "▾" : "▸"),
        h("span", { style: { fontSize: 13.5, fontWeight: 600 } }, pname(provider)),
        h("span", { style: { fontSize: 12, color: T.secondary } }, count === null ? "" : L(`${count} 个`, `${count}`)),
        h("span", { style: { marginLeft: "auto", fontSize: 11, color: kind.color } }, tag)
      ),
      open ? h("div", null, children) : null
    );
  }
  function EngineNote({ provider, onInstalled }) {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [started, setStarted] = useState(false);
    if (!provider || provider.ready) return null;
    const background = provider.id === "ming";
    const install = async () => {
      setBusy(true);
      setError("");
      try {
        await api("install", { provider: provider.id }, 6e5);
        if (background) setStarted(true);
        onInstalled();
      } catch (e) {
        setError(e.message);
      } finally {
        setBusy(false);
      }
    };
    return h(
      "div",
      { style: { ...S.muted, padding: "6px 8px", borderRadius: 7, background: T.layer, marginBottom: 6 } },
      provider.reason,
      provider.fix ? `。${provider.fix}` : "",
      provider.setup?.type === "install" && !started && !/正在安装/.test(provider.reason ?? "") ? h("button", { type: "button", onClick: install, disabled: busy, style: { ...S.button, height: 22, padding: "0 7px", fontSize: 11.5, marginLeft: 4 } }, busy ? L("开始…", "Starting…") : background ? L("下载安装（约 2 GB）", "Download (about 2 GB)") : L("安装", "Install")) : null,
      started ? h("div", { style: { color: T.ok } }, L("已经开始下载。进度在「声音工作台 → 声音来源 → Ming」，装好就能用。", "Download started. Progress is under Voice Studio → Sources → Ming.")) : null,
      error ? h("div", { style: { color: T.danger } }, error) : null
    );
  }
  function ReadAloud({ voice, paid }) {
    usePlayer();
    const [text, setText] = useState("");
    const [error, setError] = useState("");
    const [done, setDone] = useState(null);
    const clean = text.trim();
    const key = `read:${voice?.code}:${clean}`;
    const chars = [...clean].filter((c) => !/\s/.test(c)).length;
    useEffect(() => setDone(null), [clean, voice?.code]);
    const speak = () => {
      setError("");
      play(key, { code: voice.code, text: clean }).then((r) => {
        if (r) setDone(r);
      }).catch((e) => setError(e.message));
    };
    const save = async () => {
      setError("");
      try {
        const res = await post(AUDIO_API, { code: voice.code, text: clean }, 18e4);
        if (!String(res.headers.get("content-type") ?? "").startsWith("audio/")) throw new Error((await res.json().catch(() => ({}))).error ?? `HTTP ${res.status}`);
        const blob = await res.blob();
        const link2 = document.createElement("a");
        link2.href = URL.createObjectURL(blob);
        link2.download = `${[...clean.replace(/[^\p{L}\p{N}]+/gu, "")].slice(0, 12).join("") || "voice"}.${blob.type.includes("wav") ? "wav" : "mp3"}`;
        link2.click();
        setTimeout(() => URL.revokeObjectURL(link2.href), 5e3);
      } catch (e) {
        setError(e.message);
      }
    };
    if (!voice) return null;
    const playing = player.key === key;
    return h(
      "div",
      { "data-voice-read": "", style: { ...S.card, padding: 10, margin: "0 0 8px" } },
      h("textarea", { value: text, rows: 2, onChange: (e) => setText(e.target.value), placeholder: L(`输入文字，用默认音色（${voice.name}）读出来`, `Type text to read with the default voice (${voice.name})`), style: { ...S.input, height: "auto", padding: "6px 8px", resize: "vertical", lineHeight: 1.5 } }),
      h(
        "div",
        { style: { display: "flex", alignItems: "center", gap: 8, marginTop: 6, flexWrap: "wrap" } },
        h("button", { type: "button", onClick: speak, disabled: !clean, style: { ...S.primary, ...!clean ? { opacity: 0.45, cursor: "default" } : {} } }, playing ? player.loading ? L("合成中…", "Working…") : L("停止", "Stop") : L("朗读", "Read aloud")),
        h("button", { type: "button", onClick: save, disabled: !done, title: done ? "" : L("先朗读一次", "Read it first"), style: { ...S.button, ...!done ? { opacity: 0.45, cursor: "default" } : {} } }, L("存成文件", "Save as file")),
        h(
          "span",
          { style: { fontSize: 11.5, color: paid ? T.secondary : T.ok } },
          done ? [done.durationMs ? L(`${(done.durationMs / 1e3).toFixed(1)} 秒 · `, `${(done.durationMs / 1e3).toFixed(1)}s · `) : "", done.charged ? L(`扣了 ${done.charged} 字`, `used ${done.charged} characters`) : L("没扣字", "free")].join("") : clean ? paid ? L(`收费，约扣 ${chars} 字`, `Paid, about ${chars} characters`) : L("免费", "Free") : ""
        )
      ),
      error ? h("div", { style: { fontSize: 12, color: T.danger, marginTop: 6 } }, error) : null
    );
  }
  function VoiceLibrary(props) {
    const sessionId = props?.sessionId ? String(props.sessionId) : "";
    const [query, setQuery] = useState("");
    const [gender, setGender] = useState("");
    const [status, setStatus] = useState("");
    const [place, setPlace] = useState("");
    const [freeOnly, setFreeOnly] = useState(false);
    const [limit, setLimit] = useState(PAGE);
    const [result, setResult] = useState(null);
    const [others, setOthers] = useState({});
    const [clones, setClones] = useState(null);
    const [meta, setMeta] = useState(null);
    const [open, setOpen] = useState(loadOpen);
    const [compare, setCompare] = useState([]);
    const [error, setError] = useState("");
    const [listError, setListError] = useState("");
    const [notice, setNotice] = useState(null);
    const [scanning, setScanning] = useState(false);
    const [version, setVersion] = useState(0);
    const seq = useRef(0);
    const refresh = useCallback(() => setVersion((n) => n + 1), []);
    useEffect(() => {
      const apply2 = () => {
        if (library.query !== null) {
          setQuery(library.query);
          library.query = null;
        }
      };
      apply2();
      library.listeners.add(apply2);
      return () => library.listeners.delete(apply2);
    }, []);
    useEffect(() => {
      sourceListeners.add(refresh);
      return () => sourceListeners.delete(refresh);
    }, [refresh]);
    useEffect(() => {
      api("voiceMeta").then(setMeta).catch((e) => setError(e.message));
      api("clonedVoices").then((r) => setClones(r.voices)).catch(() => setClones([]));
    }, [version]);
    const list = meta?.providers ?? [];
    const catalog = list.find((p) => p.capabilities?.licensing) ?? null;
    const plain = list.filter((p) => p !== catalog);
    const plainKey = plain.map((p) => p.id).join();
    const plainIds = () => plainKey.split(",").filter(Boolean);
    useEffect(() => {
      const mine = ++seq.current;
      const [kind, value] = place.split(":");
      const timer = setTimeout(() => {
        api("voices", { query, gender, status, sample: freeOnly, limit, trialText: TRY_TEXT(), ...kind === "lang" ? { lang: value } : kind === "dialect" ? { dialect: value } : {} }).then((r) => {
          if (seq.current !== mine) return;
          setResult(r);
          setListError("");
        }).catch((e) => {
          if (seq.current === mine) setListError(e.message);
        });
        const ids = plainIds();
        Promise.all(ids.map((provider) => api("voices", { provider, query, gender, noClones: true }).catch(() => null))).then((lists) => {
          if (seq.current === mine) setOthers(Object.fromEntries(ids.map((id, i) => [id, lists[i]])));
        });
      }, 200);
      return () => clearTimeout(timer);
    }, [query, gender, status, place, freeOnly, limit, version, plainKey]);
    useEffect(() => setLimit(PAGE), [query, gender, status, place, freeOnly]);
    const isOpenSection = (p) => open[p.id] ?? p.cost !== "paid";
    const toggle = (id) => setOpen((old) => {
      const p = list.find((x) => x.id === id);
      const next = { ...old, [id]: !(old[id] ?? p?.cost !== "paid") };
      try {
        window.localStorage.setItem(SECTIONS_KEY, JSON.stringify(next));
      } catch {
      }
      return next;
    });
    const isDefault = (voice) => meta?.default?.code === voice.code;
    const onUse = async (voice) => {
      try {
        const r = await api("setDefault", { code: voice.code });
        setMeta((old) => ({ ...old, default: r.default }));
        setNotice({ voice });
      } catch (e) {
        setError(e.message);
      }
    };
    const tellAi = async (voice) => {
      const outcome = await sendToChat(sessionId, pickText(voice));
      setNotice(outcome === "sent" ? { text: L(`已告诉 AI：选 ${voice.name}`, `Told the AI: ${voice.name}`) } : { error: (SEND_ERROR[outcome] ?? SEND_ERROR.none)() });
    };
    const toggleCompare = (voice) => {
      setCompare((old) => {
        if (old.some((v) => v.code === voice.code)) return old.filter((v) => v.code !== voice.code);
        if (old.length >= MAX_COMPARE) {
          setError(L(`最多对比 ${MAX_COMPARE} 个`, `Compare up to ${MAX_COMPARE}`));
          return old;
        }
        setError("");
        return [...old, voice];
      });
    };
    const scan = async () => {
      setScanning(true);
      setError("");
      try {
        const r = await api("scan", {}, 3e5);
        setNotice({ text: L(`找到 ${r.scan.ok.length} 个能用的音色`, `Found ${r.scan.ok.length} ready voices`) });
        setStatus("ok");
        refresh();
      } catch (e) {
        setError(e.message);
      } finally {
        setScanning(false);
      }
    };
    const shown = list.filter((p) => p.on);
    const noSource = Boolean(meta) && !shown.length;
    const defaultProvider = list.find((p) => p.id === meta?.default?.engine);
    const untested = meta ? meta.total - meta.readyCount - meta.deniedCount : 0;
    const placeLabel = (code) => LANGS[code] ? L(LANGS[code][0], LANGS[code][1]) : code;
    const row = (voice) => h(VoiceRow, { key: voice.code, voice, isDefault: isDefault(voice), onPick: onUse, compared: compare.some((v) => v.code === voice.code), onCompare: toggleCompare, onChanged: refresh });
    const small2 = { ...S.button, height: 22, padding: "0 7px", fontSize: 11.5 };
    const catalogSection = () => h(
      Section,
      { key: catalog.id, provider: catalog, count: result?.total ?? null, open: isOpenSection(catalog), onToggle: toggle },
      h(
        "div",
        { style: { display: "flex", gap: 6 } },
        h(
          "select",
          { "aria-label": L("语种和方言", "Language and dialect"), value: place, onChange: (e) => setPlace(e.target.value), style: { ...S.input, flex: 1, minWidth: 0 } },
          h("option", { value: "" }, L("全部语种", "All languages")),
          (meta?.facets.langs ?? []).map((f) => h("option", { key: f.value, value: `lang:${f.value}` }, `${placeLabel(f.value)} ${f.count}`)),
          (meta?.facets.dialects ?? []).map((f) => h("option", { key: f.value, value: `dialect:${f.value}` }, `${f.value}${L("话", "")} ${f.count}`))
        ),
        h(
          "select",
          { "aria-label": L("状态", "Status"), value: status, onChange: (e) => setStatus(e.target.value), style: { ...S.input, flex: 1, minWidth: 0 } },
          h("option", { value: "" }, L("全部状态", "Any status")),
          h("option", { value: "ok" }, L("可用", "Ready")),
          h("option", { value: "unknown" }, L("未试过", "Untested")),
          h("option", { value: "denied" }, L("未授权", "Not licensed"))
        )
      ),
      h(
        "label",
        { style: { display: "flex", alignItems: "center", gap: 6, marginTop: 6, fontSize: 12, color: T.secondary, cursor: "pointer" } },
        h("input", { type: "checkbox", checked: freeOnly, onChange: (e) => setFreeOnly(e.target.checked) }),
        L("只看有免费样音的", "Only voices with a free sample")
      ),
      meta?.configured && untested > 0 ? h(
        "div",
        { style: { ...S.muted, marginTop: 6, padding: "6px 8px", borderRadius: 7, background: T.layer } },
        L(`已确认能用 ${meta.readyCount} 个，还有 ${untested} 个没试过。`, `${meta.readyCount} confirmed ready, ${untested} untested. `),
        h("button", { type: "button", onClick: scan, disabled: scanning, style: { ...small2, marginLeft: 4 } }, scanning ? L("查找中，约一分钟…", "Scanning…") : L("找出能用的", "Find ready voices")),
        h("div", { style: { fontSize: 11 } }, L(`只查超拟人音色：未授权的不扣字，能用的每个扣 2 字，最多约 ${meta.hyperTotal * 2} 字。`, `Hyper voices only. Unlicensed are free, ready ones use 2 characters each, about ${meta.hyperTotal * 2} at most.`))
      ) : null,
      !meta?.configured && meta ? h("div", { style: { ...S.muted, marginTop: 6 } }, L("免费样音可以直接听。要合成试听，先到「声音工作台 → 声音来源」填写凭据。", "Free samples play right away. To synthesize, add credentials in Voice Studio → Sources.")) : null,
      result && !result.total ? h("div", { style: { ...S.muted, padding: "12px 0" } }, L("没有匹配的音色。放宽条件试试。", "No matching voices. Try fewer filters.")) : null,
      (result?.voices ?? []).map(row),
      result && result.total > result.voices.length ? h("button", { type: "button", onClick: () => setLimit((n) => n + PAGE), style: { ...S.button, width: "100%", marginTop: 8 } }, L(`再显示一些（还有 ${result.total - result.voices.length} 个）`, `Show more (${result.total - result.voices.length} left)`)) : null
    );
    const plainSection = (p) => h(
      Section,
      { key: p.id, provider: p, count: others[p.id]?.total ?? null, open: isOpenSection(p), onToggle: toggle },
      h(EngineNote, { provider: p, onInstalled: refresh }),
      others[p.id] && !others[p.id].total ? h("div", { style: { ...S.muted, padding: "8px 0" } }, L("没有匹配的音色。", "No matching voices.")) : null,
      (others[p.id]?.voices ?? []).map(row)
    );
    return h(
      "div",
      { "data-voice-library": "", style: { maxWidth: 760, color: T.text, fontSize: 13 } },
      meta ? h(
        "div",
        { style: { fontSize: 12.5, marginBottom: 8 } },
        L("默认音色：", "Default voice: "),
        h("strong", null, meta.default.name),
        defaultProvider ? h("span", { style: { color: T.secondary } }, ` · ${pname(defaultProvider)}`) : null,
        meta.default.chosen ? null : h("span", { style: { color: T.secondary } }, L("（自动选择）", " (automatic)"))
      ) : null,
      noSource ? h("div", { style: { ...S.muted, padding: "6px 8px", borderRadius: 7, background: T.layer, marginBottom: 8 } }, L("一个来源都没勾选。到「声音工作台 → 声音来源」勾选要用的。", "No source is selected. Tick the ones you want in Voice Studio → Sources.")) : null,
      meta && !noSource ? h(ReadAloud, { voice: meta.default, paid: defaultProvider?.cost === "paid" }) : null,
      h("input", { value: query, onChange: (e) => setQuery(e.target.value), placeholder: L("名字、拼音、用途…", "Name, pinyin, use…"), style: S.input }),
      h(
        "div",
        { style: { display: "flex", flexWrap: "wrap", gap: 4, marginTop: 6, alignItems: "center" } },
        USE_CHIPS().map((chip) => h("button", { key: chip, type: "button", onClick: () => setQuery(query === chip ? "" : chip), style: { ...small2, ...query === chip ? { borderColor: T.accent, color: T.accent } : {} } }, chip)),
        h(
          "select",
          { "aria-label": L("声线", "Voice type"), value: gender, onChange: (e) => setGender(e.target.value), style: { ...S.input, width: "auto", height: 22, fontSize: 11.5, marginLeft: "auto" } },
          h("option", { value: "" }, L("全部声线", "All voices")),
          h("option", { value: "female" }, L("女声", "Female")),
          h("option", { value: "male" }, L("男声", "Male")),
          h("option", { value: "child" }, L("童声", "Child"))
        )
      ),
      notice?.voice ? h(
        "div",
        { style: { ...S.muted, color: T.ok, marginTop: 6 } },
        L(`已设为默认音色：${notice.voice.name}，之后不指定音色时都用它。`, `${notice.voice.name} is now the default voice.`),
        sessionId ? h("button", { type: "button", onClick: () => tellAi(notice.voice), style: { ...small2, marginLeft: 4 } }, L("也告诉当前对话", "Tell this conversation")) : null
      ) : null,
      notice?.text ? h("div", { style: { ...S.muted, color: T.ok, marginTop: 6 } }, notice.text) : null,
      notice?.error ? h("div", { style: { ...S.muted, color: T.danger, marginTop: 6 } }, notice.error) : null,
      error || listError ? h("div", { style: { ...S.muted, color: T.danger, marginTop: 6 } }, error || listError) : null,
      compare.length ? h(
        "div",
        { style: { ...S.card, padding: 10, margin: "8px 0 0" } },
        h(
          "div",
          { style: { display: "flex", alignItems: "center", marginBottom: 6 } },
          h("div", { style: { ...S.title, flex: 1, marginBottom: 0 } }, L(`对比 ${compare.length} 个音色`, `Comparing ${compare.length}`)),
          h("button", { type: "button", onClick: () => {
            stopPlayer();
            setCompare([]);
          }, style: small2 }, L("清空", "Clear"))
        ),
        h(CompareList, { voices: compare, isDefault, onPick: onUse, onRemove: toggleCompare, onChanged: refresh })
      ) : null,
      // 克隆的声音：放在最前面，一个声音在几家克隆过就有几行，各自标明是哪家克隆的、收不收费
      clones?.length ? h(
        "div",
        { "data-voice-group": "clones", style: { marginTop: 14 } },
        h(
          "div",
          { style: { display: "flex", alignItems: "baseline", gap: 6, marginBottom: 4 } },
          h("span", { style: { fontSize: 12, fontWeight: 600, color: T.accent } }, L(`克隆声音 ${clones.length} 个`, `Cloned voices (${clones.length})`)),
          h("span", { style: { fontSize: 11, color: T.tertiary } }, L("用你录的声音合成；录新的、删掉在左边「克隆声音」", "Your own recorded voices; record or remove them under Cloned voices"))
        ),
        clones.map((v) => row({ ...v, style: `${v.free ? v.cloneBy.zh : `${v.cloneBy.zh} · 收费`}` }))
      ) : null,
      // 免费的一组在前、收费的一组在后；每组里一家一栏
      GROUPS.map((g) => {
        const members = shown.filter(g.test);
        if (!members.length) return null;
        return h(
          "div",
          { key: g.id, "data-voice-group": g.id, style: { marginTop: 14 } },
          h(
            "div",
            { style: { display: "flex", alignItems: "baseline", gap: 6 } },
            h("span", { style: { fontSize: 12, fontWeight: 600, color: g.id === "free" ? T.ok : T.secondary } }, g.title()),
            h("span", { style: { fontSize: 11, color: T.tertiary } }, g.note())
          ),
          members.map((p) => p === catalog ? catalogSection() : plainSection(p))
        );
      })
    );
  }

  // src/client/settings/clone.js
  async function toWav16k(blob) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    const ctx = new Ctx();
    let decoded;
    try {
      decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
    } finally {
      ctx.close?.();
    }
    const rate = 16e3;
    const offline = new window.OfflineAudioContext(1, Math.max(1, Math.ceil(decoded.duration * rate)), rate);
    const src = offline.createBufferSource();
    src.buffer = decoded;
    src.connect(offline.destination);
    src.start();
    const pcm = (await offline.startRendering()).getChannelData(0);
    const buf = new ArrayBuffer(44 + pcm.length * 2);
    const v = new DataView(buf);
    const tag = (o, t) => {
      for (let i = 0; i < t.length; i += 1) v.setUint8(o + i, t.charCodeAt(i));
    };
    tag(0, "RIFF");
    v.setUint32(4, 36 + pcm.length * 2, true);
    tag(8, "WAVEfmt ");
    v.setUint32(16, 16, true);
    v.setUint16(20, 1, true);
    v.setUint16(22, 1, true);
    v.setUint32(24, rate, true);
    v.setUint32(28, rate * 2, true);
    v.setUint16(32, 2, true);
    v.setUint16(34, 16, true);
    tag(36, "data");
    v.setUint32(40, pcm.length * 2, true);
    for (let i = 0; i < pcm.length; i += 1) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 32767, true);
    const bytes = new Uint8Array(buf);
    let bin = "";
    for (let i = 0; i < bytes.length; i += 32768) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768));
    return { base64: window.btoa(bin), seconds: decoded.duration, url: URL.createObjectURL(new Blob([buf], { type: "audio/wav" })) };
  }
  function useRecorder(maxMs, onDone) {
    const [recording, setRecording] = useState(false);
    const [ms, setMs] = useState(0);
    const ref = useRef({});
    const stop = () => {
      try {
        ref.current.rec?.state === "recording" && ref.current.rec.stop();
      } catch {
      }
    };
    const start = async () => {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      const rec = new window.MediaRecorder(stream);
      const chunks = [];
      const began = Date.now();
      rec.ondataavailable = (e) => {
        if (e.data?.size) chunks.push(e.data);
      };
      rec.onstop = () => {
        clearInterval(ref.current.timer);
        stream.getTracks().forEach((t) => t.stop());
        setRecording(false);
        onDone(new Blob(chunks, { type: rec.mimeType || "audio/webm" }));
      };
      ref.current = { rec, timer: setInterval(() => {
        const now = Date.now() - began;
        setMs(now);
        if (now >= maxMs) stop();
      }, 200) };
      setMs(0);
      setRecording(true);
      rec.start();
    };
    useEffect(() => () => stop(), []);
    return { recording, ms, start, stop };
  }
  function CloudClone({ profile, provider, onInfo, onError }) {
    const state = profile.cloud?.[provider.id] ?? null;
    const [form, setForm] = useState(false);
    const [mode, setMode] = useState("postpaid");
    const [speakerId, setSpeakerId] = useState("");
    const [busy, setBusy] = useState("");
    const [sure, setSure] = useState(false);
    const fee = provider.slotFee ?? 0;
    const name2 = pname(provider);
    const run = async (what, action, body, timeoutMs = 6e4) => {
      setBusy(what);
      onError("");
      try {
        onInfo(await api(action, { id: profile.id, provider: provider.id, ...body }, timeoutMs));
        setForm(false);
      } catch (e) {
        onError(e.message);
      } finally {
        setBusy("");
      }
    };
    const small2 = { ...S.button, height: 24, padding: "0 8px", fontSize: 12 };
    const box = { fontSize: 12, lineHeight: 1.6, padding: "6px 8px", borderRadius: 7, background: T.layer, margin: "2px 0 6px 36px" };
    const demoFresh = state?.demoAudio && state?.demoAt && Date.now() - Date.parse(state.demoAt) < 55 * 60 * 1e3;
    if (!provider.ready) return h("div", { style: { ...box, color: T.secondary } }, L(`要训练到${provider.name}，先在下面的「${provider.name}凭据」里填 API Key。`, `To train on ${name2}, add the API key under "${name2} credentials" below.`));
    if (!state || state.status === "failed") {
      if (!form) {
        return h(
          "div",
          { style: { margin: "2px 0 6px 36px" } },
          state?.status === "failed" ? h("span", { style: { fontSize: 12, color: T.danger, marginRight: 6 } }, L("上次训练失败", "Last training failed")) : null,
          h("button", { type: "button", onClick: () => setForm(true), style: small2 }, L(`训练到${provider.name}`, `Train on ${name2}`))
        );
      }
      return h(
        "div",
        { style: box },
        h(
          "label",
          { style: { display: "flex", gap: 6, alignItems: "flex-start", cursor: "pointer" } },
          h("input", { type: "radio", checked: mode === "postpaid", onChange: () => setMode("postpaid"), style: { marginTop: 3 } }),
          h("span", null, L(`后付费：不用先买。训练免费，先听样音再决定；确认使用后，第一次合成收 ${fee} 元音色槽位费。7 天不确认会被${provider.name}删掉。`, `Postpaid: nothing to buy first. Training is free; listen to a sample, then decide. After you confirm, the first synthesis charges a ${fee} yuan slot fee. Unconfirmed voices are deleted after 7 days.`))
        ),
        h(
          "label",
          { style: { display: "flex", gap: 6, alignItems: "flex-start", cursor: "pointer", marginTop: 4 } },
          h("input", { type: "radio", checked: mode === "prepaid", onChange: () => setMode("prepaid"), style: { marginTop: 3 } }),
          h("span", null, L(`预付费：已经在${provider.name}控制台买了音色槽位（${fee} 元/个起），填一个 S_ 开头的编号。每个最多训练 15 次。`, `Prepaid: you already bought a voice slot in the ${name2} console (from ${fee} yuan). Enter its S_ ID. Up to 15 trainings each.`))
        ),
        mode === "prepaid" ? h("input", { value: speakerId, onChange: (e) => setSpeakerId(e.target.value), placeholder: "S_xxxxxxxx", spellCheck: false, style: { ...S.input, height: 26, margin: "6px 0 0" } }) : null,
        h(
          "div",
          { style: { display: "flex", gap: 6, marginTop: 6 } },
          h("button", { type: "button", disabled: Boolean(busy) || mode === "prepaid" && !speakerId.trim(), onClick: () => run("train", "cloneTrain", { mode, speakerId }, 18e4), style: { ...S.primary, height: 24, fontSize: 12 } }, busy === "train" ? L("训练中，约一分钟…", "Training, about a minute…") : L("开始训练", "Train")),
          h("button", { type: "button", onClick: () => setForm(false), style: small2 }, L("取消", "Cancel"))
        ),
        h("div", { style: { color: T.secondary, marginTop: 4 } }, L(`录音和文字会上传到${provider.name}。`, `The recording and its text are uploaded to ${name2}.`))
      );
    }
    if (state.status === "training") {
      return h(
        "div",
        { style: box },
        L(`在${provider.name}训练中…`, `Training on ${name2}…`),
        h("button", { type: "button", disabled: Boolean(busy), onClick: () => run("refresh", "cloneRefresh"), style: { ...small2, marginLeft: 6 } }, L("刷新", "Refresh"))
      );
    }
    if (!state.activated) {
      return h(
        "div",
        { style: box },
        h("div", null, L(`已在${provider.name}训练好，还是试用。先听听免费的样音：`, `Trained on ${name2} (trial). Listen to the free sample first:`)),
        demoFresh ? h("audio", { controls: true, src: state.demoAudio, style: { width: "100%", height: 30, margin: "4px 0" } }) : h("button", { type: "button", disabled: Boolean(busy), onClick: () => run("refresh", "cloneRefresh"), style: { ...small2, margin: "4px 0" } }, busy === "refresh" ? L("获取中…", "Loading…") : L("获取样音（免费）", "Get the sample (free)")),
        h(
          "div",
          { style: { display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" } },
          sure ? h("button", { type: "button", disabled: Boolean(busy), onClick: () => run("activate", "cloneActivate"), style: { ...S.primary, height: 24, fontSize: 12, background: T.danger } }, L(`确定：下一次合成收 ${fee} 元`, `Yes: next synthesis charges ${fee} yuan`)) : h("button", { type: "button", onClick: () => setSure(true), style: small2 }, L("满意，确认使用", "Happy with it, use it")),
          sure ? h("button", { type: "button", onClick: () => setSure(false), style: small2 }, L("再想想", "Not yet")) : null
        )
      );
    }
    return h("div", { style: { ...box, color: T.ok } }, L(`可以用了：${provider.name}（${state.voiceId}），合成按字收费。`, `Ready on ${name2} (${state.voiceId}); synthesis is billed per character.`));
  }
  function MyVoicesCard({ open, onToggle }) {
    usePlayer();
    const [info, setInfo] = useState(null);
    const [error, setError] = useState("");
    const [busy, setBusy] = useState("");
    const [notice, setNotice] = useState(null);
    const [scriptAt, setScriptAt] = useState(0);
    const [draft, setDraft] = useState({ name: "", gender: "unknown", text: "" });
    const [audio, setAudio] = useState(null);
    const [consent, setConsent] = useState(false);
    const [removing, setRemoving] = useState("");
    useEffect(() => {
      api("cloneInfo").then(setInfo).catch((e) => setError(e.message));
      const fn = () => api("cloneInfo").then(setInfo).catch(() => {
      });
      sourceListeners.add(fn);
      return () => sourceListeners.delete(fn);
    }, []);
    const script = info?.scripts?.[scriptAt % (info?.scripts?.length || 1)] ?? "";
    const text = draft.text || script;
    const take = async (blob) => {
      setError("");
      try {
        const wav = await toWav16k(blob);
        if (audio?.url) URL.revokeObjectURL(audio.url);
        setAudio(wav);
      } catch {
        setError(L("这段录音解不开，换个格式试试（wav、mp3、m4a 都行）", "Could not read this recording. Try wav, mp3 or m4a"));
      }
    };
    const max = info?.limits?.maxMs ?? 4e4;
    const recorder = useRecorder(max, take);
    const record = () => {
      setError("");
      recorder.start().catch(() => setError(L("打不开麦克风：检查系统设置里有没有允许 DSH 用麦克风，或者改成上传录音文件", "Cannot open the microphone. Allow DSH to use it in system settings, or upload a recording")));
    };
    const save = async () => {
      setBusy("save");
      setError("");
      setNotice(null);
      try {
        const r = await api("cloneCreate", { name: draft.name, gender: draft.gender, wav: audio.base64, text, consent }, 6e4);
        setInfo(r);
        sourceListeners.forEach((fn) => fn());
        setNotice({ name: r.profile.name, warnings: r.warnings });
        setDraft({ name: "", gender: "unknown", text: "" });
        setAudio(null);
        setConsent(false);
        sourceListeners.forEach((fn) => fn());
      } catch (e) {
        setError(e.message);
      } finally {
        setBusy("");
      }
    };
    const remove = async (id) => {
      if (removing !== id) return setRemoving(id);
      setRemoving("");
      try {
        setInfo(await api("cloneDelete", { id }));
        sourceListeners.forEach((fn) => fn());
        sourceListeners.forEach((fn) => fn());
      } catch (e) {
        setError(e.message);
      }
      return void 0;
    };
    const profiles = info?.profiles ?? [];
    const can = (info?.providers ?? []).length > 0;
    const ready = Boolean(draft.name.trim() && audio && text.trim() && consent);
    const small2 = { ...S.button, height: 24, padding: "0 8px", fontSize: 12 };
    const asVoice = (p) => ({ code: p.codes.find((c) => c.startsWith("ming:")) ?? p.codes[0] ?? `clone:${p.id}`, name: p.name, free: true, kind: "local", status: p.codes.length ? "ok" : "unavailable", hasSample: false, trialText: L("你好，这是用我自己的声音合成的。", "Hello, this is my own voice."), gender: p.gender });
    const summary = !info ? "" : profiles.length ? L(`${profiles.length} 个`, `${profiles.length}`) : can ? L("录十几秒，就能用自己的声音", "Record a few seconds to use your own voice") : L("现在没有能克隆的来源", "No source can clone right now");
    return h(
      "div",
      { "data-voice-card": "clone", style: S.card },
      h(CardHead, { title: L("克隆声音", "Cloned voices"), open, onToggle, summary }),
      open && info ? h(
        "div",
        { style: { marginTop: 10 } },
        !can ? h("div", { style: { ...S.muted, marginBottom: 8 } }, L("克隆要一个能克隆的来源：本机 Ming（Apple 芯片的 Mac，免费）或火山引擎（收费），在「声音来源」里勾选。", "Cloning needs a source that can clone: local Ming (Apple silicon Mac, free) or Volcengine (paid), ticked under Voice sources.")) : null,
        profiles.map((p) => h(
          "div",
          { key: p.id, "data-voice-profile": p.id },
          h(
            "div",
            { style: { display: "flex", alignItems: "center", gap: 6 } },
            h("div", { style: { flex: 1, minWidth: 0 } }, h(VoiceRow, { voice: asVoice(p), compact: true })),
            h("button", { type: "button", onClick: () => play(`ref:${p.id}`, { cloneRef: p.id }).catch((e) => setError(e.message)), title: p.text, style: small2 }, player.key === `ref:${p.id}` ? L("停止", "Stop") : L("原录音", "Original")),
            h("button", { type: "button", onClick: () => remove(p.id), style: { ...small2, ...removing === p.id ? { color: T.danger, borderColor: T.danger } : {} } }, removing === p.id ? L("确认删除", "Confirm") : L("删除", "Delete"))
          ),
          // 要训练的云端来源（火山引擎）：一家一块
          (info.providers ?? []).filter((x) => x.needsTraining).map((x) => h(CloudClone, { key: x.id, profile: p, provider: x, onInfo: (next) => {
            setInfo(next);
            sourceListeners.forEach((fn) => fn());
          }, onError: setError }))
        )),
        notice ? h(
          "div",
          { style: { ...S.muted, color: T.ok, margin: "8px 0" } },
          L(`已新建「${notice.name}」，点上面的 ▶ 听听像不像。AI 里说「用${notice.name}的声音读」就行。`, `Created "${notice.name}". Press ▶ above to hear it. In a conversation, ask the AI to read with "${notice.name}".`),
          (notice.warnings ?? []).map((w) => h("div", { key: w, style: { color: T.secondary } }, w))
        ) : null,
        can ? h(
          "div",
          { style: { borderTop: profiles.length ? `0.5px solid ${T.border}` : "none", marginTop: profiles.length ? 10 : 0, paddingTop: profiles.length ? 10 : 0 } },
          h("div", { style: { ...S.title, marginBottom: 6 } }, L("新建", "New voice")),
          h(
            "div",
            { style: { display: "flex", gap: 6, marginBottom: 8 } },
            h("input", { value: draft.name, maxLength: 20, onChange: (e) => setDraft({ ...draft, name: e.target.value }), placeholder: L("起个名字，比如「克隆声音」", 'Name, e.g. "Cloned voice"'), style: { ...S.input, flex: 1 } }),
            h(
              "select",
              { "aria-label": L("声线", "Voice type"), value: draft.gender, onChange: (e) => setDraft({ ...draft, gender: e.target.value }), style: { ...S.input, width: "auto" } },
              h("option", { value: "unknown" }, L("声线", "Type")),
              h("option", { value: "female" }, L("女声", "Female")),
              h("option", { value: "male" }, L("男声", "Male")),
              h("option", { value: "child" }, L("童声", "Child"))
            )
          ),
          h("div", { style: { fontSize: 12, color: T.secondary, marginBottom: 4 } }, L("在安静的地方，用平常说话的音量，照着读这一段（十几秒）：", "In a quiet place, at a normal volume, read this aloud:")),
          h(
            "div",
            { style: { fontSize: 13.5, lineHeight: 1.7, padding: "8px 10px", borderRadius: 7, background: T.layer, marginBottom: 6 } },
            script,
            h("button", { type: "button", onClick: () => {
              setScriptAt((n) => n + 1);
              setDraft({ ...draft, text: "" });
            }, style: { ...small2, marginLeft: 6, height: 20, fontSize: 11 } }, L("换一段", "Another"))
          ),
          h(
            "div",
            { style: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 8 } },
            recorder.recording ? h("button", { type: "button", onClick: recorder.stop, style: { ...S.primary, background: T.danger } }, L(`停止（${Math.floor(recorder.ms / 1e3)} 秒）`, `Stop (${Math.floor(recorder.ms / 1e3)}s)`)) : h("button", { type: "button", onClick: record, style: S.primary }, audio ? L("重录", "Record again") : L("开始录音", "Record")),
            h(
              "label",
              { style: { ...S.button, display: "inline-flex", alignItems: "center" } },
              L("或上传录音文件", "Or upload a file"),
              h("input", { type: "file", accept: "audio/*", style: { display: "none" }, onChange: (e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) take(f);
              } })
            ),
            audio ? h("span", { style: { fontSize: 12, color: audio.seconds * 1e3 < (info.limits?.minMs ?? 4e3) || audio.seconds * 1e3 > max ? T.danger : T.secondary } }, L(`${audio.seconds.toFixed(1)} 秒`, `${audio.seconds.toFixed(1)}s`)) : null
          ),
          audio ? h("audio", { controls: true, src: audio.url, style: { width: "100%", height: 32, marginBottom: 8 } }) : null,
          h("div", { style: { fontSize: 12, color: T.secondary, marginBottom: 3 } }, L("录音里说的话（上传的文件要改成文件里实际说的，一字不差）", "What the recording says (for an uploaded file, type exactly what it says)")),
          h("textarea", { value: text, rows: 2, onChange: (e) => setDraft({ ...draft, text: e.target.value }), style: { ...S.input, height: "auto", padding: "6px 8px", resize: "vertical", lineHeight: 1.5, marginBottom: 8 } }),
          h(
            "label",
            { style: { display: "flex", gap: 8, alignItems: "flex-start", marginBottom: 10, cursor: "pointer" } },
            h("input", { type: "checkbox", checked: consent, onChange: (e) => setConsent(e.target.checked), style: { marginTop: 3 } }),
            h("span", { style: { fontSize: 12.5, lineHeight: 1.6 } }, info.consent)
          ),
          h("button", { type: "button", onClick: save, disabled: !ready || Boolean(busy), style: { ...S.primary, ...!ready ? { opacity: 0.45, cursor: "default" } : {} } }, busy === "save" ? L("保存中…", "Saving…") : L("保存", "Save")),
          h("div", { style: { ...S.muted, marginTop: 6 } }, L("录音存在这台电脑上；本机 Ming 克隆不联网、不花钱。要训练到云端时会单独问你。", "The recording stays on this computer; local Ming cloning is offline and free. Training on a cloud source is a separate step."))
        ) : null
      ) : null,
      error ? h("div", { style: { ...S.muted, color: T.danger, marginTop: 8 } }, error) : null
    );
  }

  // src/client/settings/outlet.js
  function OutletCard({ open, onToggle }) {
    const [info, setInfo] = useState(null);
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const [token, setToken] = useState("");
    const load = () => api("engineInfo").then(setInfo).catch((e) => setError(e.message));
    useEffect(() => {
      load();
      sourceListeners.add(load);
      const timer = setInterval(() => {
        if (!document.hidden) load();
      }, 15e3);
      return () => {
        sourceListeners.delete(load);
        clearInterval(timer);
      };
    }, []);
    const change = async (patch) => {
      setBusy(true);
      setError("");
      try {
        setInfo(await api("engineSettings", patch));
        sourceListeners.forEach((fn) => fn());
      } catch (e) {
        setError(e.message);
      } finally {
        setBusy(false);
      }
    };
    const getToken = async () => {
      try {
        const r = await api("engineToken");
        setToken(r.token);
        return r.token;
      } catch (e) {
        setError(e.message);
        return "";
      }
    };
    const list = info?.providers ?? [];
    const paid = list.filter((p) => p.cost === "paid");
    const usage = info?.outlets?.usage ?? {};
    const base = info?.url ? `${info.url}/v1` : "";
    const used = (kind) => usage[kind] ? L(`最近 ${ago(usage[kind].at)}，共 ${usage[kind].calls} 次`, `last ${ago(usage[kind].at)}, ${usage[kind].calls} calls`) : L("还没用过", "not used yet");
    const connected = [
      usage.openai || usage.mimo ? L("别的软件", "other software") : null,
      usage.http || usage.stream ? L("本机接口", "local API") : null,
      usage.plugins || usage.realtime || info?.outlets?.realtime ? L("DSH 插件", "DSH plugins") : null
    ].filter(Boolean);
    const summary = !info ? "" : !info.running ? L("本机接口关着", "Local API off") : connected.length ? L(`已接上：${connected.join("、")}`, `Connected: ${connected.join(", ")}`) : L("运行中，还没有软件接上", "Running, nothing connected yet");
    const box = { padding: "8px 10px", borderRadius: 8, background: T.layer, margin: "6px 0" };
    const way = (title, note, body) => h(
      "div",
      { style: box },
      h(
        "div",
        { style: { display: "flex", alignItems: "baseline", gap: 8, marginBottom: 4 } },
        h("span", { style: { fontSize: 12.5, fontWeight: 600 } }, title),
        h("span", { style: { fontSize: 11, color: T.secondary, marginLeft: "auto" } }, note)
      ),
      body
    );
    const step = (text) => h("div", { style: { fontSize: 12, lineHeight: 1.6, color: T.secondary } }, text);
    const share = (p) => h(
      "label",
      { key: p.id, style: { display: "flex", gap: 8, alignItems: "flex-start", marginBottom: 8, cursor: p.on ? "pointer" : "default", opacity: p.on ? 1 : 0.5 } },
      h("input", { type: "checkbox", checked: Boolean(p.share && p.on), disabled: busy || !p.on, onChange: (e) => change({ share: { [p.id]: e.target.checked } }), style: { marginTop: 3 } }),
      h(
        "span",
        null,
        h("div", null, L(`允许别的软件用${p.name}`, `Let other software use ${pname(p)}`)),
        h("div", { style: S.muted }, L(`会扣你的${p.name}额度，一次最多按确认阈值那么多字。不打开时，别的软件只能用勾选了的免费来源。`, `Uses your ${pname(p)} quota, capped per request by the confirmation threshold. When off, other software can only use the free sources you ticked.`))
      )
    );
    return h(
      "div",
      { "data-voice-card": "outlet", style: S.card },
      h(CardHead, { title: L("对外接口", "Outlet"), open, onToggle, summary, summaryColor: connected.length ? T.ok : T.secondary }),
      h("div", { style: { ...S.muted, marginTop: 8 } }, L("给所有需要声音的软件用：DSH 里的插件自动能用；别的软件填上地址和令牌就能接上，用的是你在「声音来源」勾选的声音，包括「克隆声音」。", "For any software that needs a voice: DSH plugins use it automatically; other software connects with the address and token. It uses the sources ticked under Voice sources, including Cloned voices.")),
      error ? h("div", { style: { ...S.muted, color: T.danger, marginTop: 6 } }, error) : null,
      open && info ? h(
        "div",
        { style: { borderTop: `0.5px solid ${T.border}`, marginTop: 10, paddingTop: 10 } },
        h(
          "label",
          { style: { display: "flex", gap: 8, alignItems: "flex-start", marginBottom: 8, cursor: "pointer" } },
          h("input", { type: "checkbox", checked: info.enabled, disabled: busy, onChange: (e) => change({ engineApi: e.target.checked }), style: { marginTop: 3 } }),
          h(
            "span",
            null,
            h("div", null, L("打开给别的软件用的本机接口", "Enable the local API for other software")),
            h("div", { style: S.muted }, info.running ? L("只有这台电脑上的软件能连，要带令牌。", "Only software on this computer can connect, with the token.") : L("没有运行。关着时 DSH 里的插件照样能用。", "Not running. DSH plugins still work while it is off."))
          )
        ),
        info.running ? h(
          "div",
          { style: { marginBottom: 8 } },
          h(CopyLine, { label: L("地址", "Address"), value: base }),
          h(CopyLine, { label: L("令牌", "Token"), value: token || getToken, mask: true, onCopy: setToken })
        ) : null,
        paid.map(share),
        h("div", { style: { ...S.title, margin: "10px 0 2px" } }, L("怎么接", "How to connect")),
        way(L("OpenAI 格式（多数软件）", "OpenAI format (most apps)"), used("openai"), h(
          "div",
          null,
          step(L("软件里选「OpenAI 兼容」或「自定义 OpenAI」的语音，填：", "In the app, pick OpenAI-compatible speech and fill in:")),
          info.running ? h(
            "div",
            null,
            h(CopyLine, { label: "Base URL", value: base }),
            step(L("API Key 填令牌；模型填 tts-1；音色填声音引擎的编号（alloy 这类名字会用你的默认音色）", "API key: the token; model: tts-1; voice: a voice engine id (names like alloy use your default voice)"))
          ) : step(L("先打开上面的本机接口", "Turn on the local API above first"))
        )),
        way(L("DSH 插件", "DSH plugins"), used("plugins"), h(
          "div",
          null,
          step(L("别的插件注入 voiceEngine 服务就能用，不用地址和令牌：", "Other plugins inject the voiceEngine service; no address or token needed:")),
          h(CopyLine, { value: "ctx.inject(['voiceEngine'], (c) => c.voiceEngine.speak('你好', { voice: 'ming:灵小雅' }))" })
        )),
        way(L("自己写程序", "Your own code"), used("http"), h(
          "div",
          null,
          step(L("本机接口（合成、查音色、实时发音）和 Node.js 的 SDK，说明在插件目录的 docs/声音引擎接口.md。地址和令牌也在：", "The native local API (speech, voices, real-time) and the Node.js SDK are documented in docs/声音引擎接口.md. Address and token are also in:")),
          h(CopyLine, { value: info.file })
        ))
      ) : null
    );
  }

  // src/client/studio/audio.js
  var BINS = 800;
  function peaksOf(buffer) {
    const data = buffer.getChannelData(0);
    const step = Math.max(1, Math.floor(data.length / BINS));
    const out = new Float32Array(Math.ceil(data.length / step));
    let max = 0;
    for (let i = 0; i < out.length; i += 1) {
      let peak = 0;
      const end = Math.min(data.length, (i + 1) * step);
      for (let j = i * step; j < end; j += 1) {
        const v = Math.abs(data[j]);
        if (v > peak) peak = v;
      }
      out[i] = peak;
      if (peak > max) max = peak;
    }
    if (max > 0) for (let i = 0; i < out.length; i += 1) out[i] /= max;
    return out;
  }
  function useClip(body, stamp, { decode = true } = {}) {
    const audioRef = useRef(null);
    const stopAt = useRef(null);
    const [state, setState] = useState({ ready: false, error: "", peaks: null, durationMs: 0 });
    const [positionMs, setPosition] = useState(0);
    const [playing, setPlaying] = useState(false);
    const key = body ? JSON.stringify(body) : "";
    useEffect(() => {
      if (!body) return void 0;
      let url = "";
      let cancelled = false;
      setState({ ready: false, error: "", peaks: null, durationMs: 0 });
      (async () => {
        try {
          const res = await post(AUDIO_API, body, 6e4);
          if (!/^(audio|video)\//.test(res.headers.get("content-type") ?? "")) {
            const data = await res.json().catch(() => ({}));
            throw new Error(data.error || `HTTP ${res.status}`);
          }
          const bytes = await res.arrayBuffer();
          if (cancelled) return;
          url = URL.createObjectURL(new Blob([bytes], { type: res.headers.get("content-type") }));
          const audio = new Audio(url);
          audio.preload = "auto";
          audio.ontimeupdate = () => {
            const ms = audio.currentTime * 1e3;
            setPosition(ms);
            if (stopAt.current !== null && ms >= stopAt.current) {
              audio.pause();
              stopAt.current = null;
            }
          };
          audio.onplay = () => setPlaying(true);
          audio.onpause = () => setPlaying(false);
          audio.onended = () => setPlaying(false);
          audio.onloadedmetadata = () => setState((st) => st.durationMs || !Number.isFinite(audio.duration) ? st : { ...st, durationMs: audio.duration * 1e3 });
          audioRef.current = audio;
          let peaks = null;
          let durationMs = 0;
          if (decode) try {
            const Ctx = window.AudioContext ?? window.webkitAudioContext;
            const ctx = new Ctx();
            const decoded = await ctx.decodeAudioData(bytes.slice(0));
            peaks = peaksOf(decoded);
            durationMs = decoded.duration * 1e3;
            ctx.close?.();
          } catch {
          }
          if (!durationMs && Number.isFinite(audio.duration)) durationMs = audio.duration * 1e3;
          if (!cancelled) setState({ ready: true, error: "", peaks, durationMs });
        } catch (error) {
          if (!cancelled) setState({ ready: false, error: error.message, peaks: null, durationMs: 0 });
        }
      })();
      return () => {
        cancelled = true;
        audioRef.current?.pause();
        audioRef.current = null;
        if (url) URL.revokeObjectURL(url);
      };
    }, [key, stamp]);
    const playRange = (startMs, endMs = null) => {
      const audio = audioRef.current;
      if (!audio) return;
      stopPlayer();
      audio.currentTime = Math.max(0, startMs / 1e3);
      stopAt.current = endMs;
      audio.play().catch(() => {
      });
    };
    const stop = () => {
      stopAt.current = null;
      audioRef.current?.pause();
    };
    const toggle = () => playing ? stop() : playRange(positionMs >= (state.durationMs || Infinity) - 50 ? 0 : positionMs);
    return { ...state, positionMs, playing, playRange, toggle, stop };
  }
  function Waveform({ peaks, height = 56, color, positionMs, durationMs, onSeek }) {
    const ref = useRef(null);
    useEffect(() => {
      const canvas = ref.current;
      if (!canvas || !peaks) return;
      const width = canvas.clientWidth || 600;
      const ratio = window.devicePixelRatio || 1;
      canvas.width = width * ratio;
      canvas.height = height * ratio;
      const g = canvas.getContext("2d");
      g.scale(ratio, ratio);
      g.clearRect(0, 0, width, height);
      g.fillStyle = color;
      const mid = height / 2;
      for (let x = 0; x < width; x += 2) {
        const p = peaks[Math.floor(x / width * peaks.length)] ?? 0;
        const bar = Math.max(1, p * (height - 4));
        g.fillRect(x, mid - bar / 2, 1.4, bar);
      }
    }, [peaks, height, color]);
    const at = durationMs ? Math.min(100, positionMs / durationMs * 100) : 0;
    return h(
      "div",
      { style: { position: "relative", height, cursor: onSeek ? "pointer" : "default" }, onClick: (e) => {
        if (!onSeek || !durationMs) return;
        const box = e.currentTarget.getBoundingClientRect();
        onSeek((e.clientX - box.left) / box.width * durationMs);
      } },
      h("canvas", { ref, style: { width: "100%", height, display: "block" } }),
      durationMs ? h("div", { style: { position: "absolute", top: 0, bottom: 0, left: `${at}%`, width: 1.5, background: "#e5484d", pointerEvents: "none" } }) : null
    );
  }
  var clock = (ms) => {
    const s = Math.max(0, Math.round((ms ?? 0) / 100) / 10);
    const m = Math.floor(s / 60);
    return m ? `${m}:${(s - m * 60).toFixed(1).padStart(4, "0")}` : `${s.toFixed(1)}s`;
  };

  // src/client/studio/works.js
  var KINDS = () => [
    { id: "", label: L("全部", "All") },
    { id: "audio", label: L("朗读", "Audio") },
    { id: "project", label: L("配音", "Dubbing") },
    { id: "book", label: L("有声书", "Books") },
    { id: "transcript", label: L("转写", "Transcripts") }
  ];
  var ICON = { audio: "♪", project: "▤", book: "❏", transcript: "✎" };
  var seconds = (ms) => ms ? ms >= 6e4 ? `${Math.floor(ms / 6e4)}:${String(Math.round(ms % 6e4 / 1e3)).padStart(2, "0")}` : `${(ms / 1e3).toFixed(1)}s` : "";
  function WorksList({ version, onOpen, initialKind = "" }) {
    usePlayer();
    const [kind, setKind] = useState(initialKind);
    const [works, setWorks] = useState(null);
    const [error, setError] = useState("");
    const [removing, setRemoving] = useState("");
    const [copied, setCopied] = useState("");
    useEffect(() => {
      api("studioWorks", { kind }).then((r) => setWorks(r.works)).catch((e) => setError(e.message));
    }, [kind, version]);
    const remove = async (w) => {
      if (removing !== w.id) return setRemoving(w.id);
      setRemoving("");
      await api("studioRemoveWork", { id: w.id }).catch(() => {
      });
      setWorks((old) => old.filter((x) => x.id !== w.id));
      return void 0;
    };
    const small2 = { ...S.button, height: 24, padding: "0 8px", fontSize: 12 };
    const row = (w) => {
      const key = `work:${w.id}`;
      const meta = [
        w.voiceName,
        seconds(w.durationMs),
        w.kind === "project" && w.sentences ? L(`${w.sentences} 句`, `${w.sentences} lines`) : "",
        w.kind === "book" ? L(`${w.built ?? 0}/${w.chapters} 章`, `${w.built ?? 0}/${w.chapters} ch`) : "",
        w.kind === "transcript" && w.segments ? L(`${w.segments} 段`, `${w.segments} segments`) : "",
        ago(w.at)
      ].filter(Boolean).join(" · ");
      const playable = w.kind === "audio" || w.kind === "project" && w.file;
      return h(
        "div",
        { key: w.id, "data-studio-work": w.kind, style: { display: "flex", alignItems: "center", gap: 8, padding: "7px 0", borderBottom: `0.5px solid ${T.border}` } },
        playable ? h("button", { type: "button", onClick: () => play(key, { work: w.id }).catch((e) => setError(e.message)), "aria-label": L("播放", "Play"), style: { ...S.button, width: 30, padding: 0 } }, player.key === key ? player.loading ? "…" : "■" : "▶") : h("span", { style: { width: 30, textAlign: "center", color: T.secondary } }, ICON[w.kind] ?? "·"),
        h(
          "div",
          { style: { flex: 1, minWidth: 0 } },
          h("div", { style: { fontSize: 13, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, w.title),
          h("div", { style: { fontSize: 11.5, color: T.secondary } }, meta)
        ),
        w.kind !== "audio" && onOpen ? h("button", { type: "button", onClick: () => onOpen(w), style: small2 }, L("打开", "Open")) : null,
        w.file ? h("button", { type: "button", onClick: async () => {
          if (await copyText(w.file)) {
            setCopied(w.id);
            setTimeout(() => setCopied(""), 1500);
          }
        }, title: w.file, style: { ...small2, ...copied === w.id ? { color: T.ok, borderColor: T.ok } : {} } }, copied === w.id ? L("已复制", "Copied") : L("复制路径", "Copy path")) : null,
        h("button", { type: "button", onClick: () => remove(w), title: L("只删这条记录，文件还在", "Removes the record only; the file stays"), style: { ...small2, ...removing === w.id ? { color: T.danger, borderColor: T.danger } : {} } }, removing === w.id ? L("确认", "Confirm") : "×")
      );
    };
    return h(
      "div",
      { "data-studio-works": "" },
      h(
        "div",
        { style: { display: "flex", gap: 4, flexWrap: "wrap", marginBottom: 6 } },
        KINDS().map((k) => h("button", { key: k.id, type: "button", onClick: () => setKind(k.id), style: { ...small2, ...kind === k.id ? { borderColor: T.accent, color: T.accent } : {} } }, k.label))
      ),
      error ? h("div", { style: { ...S.muted, color: T.danger } }, error) : null,
      !works ? h("div", { style: S.muted }, L("读取中…", "Loading…")) : !works.length ? h("div", { style: { ...S.muted, padding: "12px 0" } }, kind === "transcript" ? L("还没有转写。选一个音频或视频文件转写，或者在下面的输入框里让 AI 转写。", "No transcripts yet. Pick an audio or video file, or ask the AI below.") : L("还没有作品。把文案放进上面的框，或者在下面的输入框里让 AI 配音、做有声书。", "Nothing yet. Put a script in the box above, or ask the AI below to dub or make an audiobook.")) : works.map(row)
    );
  }

  // src/client/studio/listen.js
  var minutes = (ms) => ms ? ms >= 6e4 ? L(`${Math.round(ms / 6e4)} 分钟`, `${Math.round(ms / 6e4)} min`) : L(`${Math.round(ms / 1e3)} 秒`, `${Math.round(ms / 1e3)} s`) : L("时长未知", "unknown length");
  async function uploadFile2(file) {
    const res = await fetch(API, {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/octet-stream", "x-voice-upload-name": encodeURIComponent(file.name), "x-dsh-voice-engine-lang": lang() },
      body: file
    });
    const data = await res.json().catch(() => ({}));
    if (!data.ok) throw new Error(data.error || `HTTP ${res.status}`);
    return data.file;
  }
  function ListenPage(props) {
    const [workId, setWorkId] = useState(props.focus?.kind === "transcript" ? props.focus.id : null);
    const [version, setVersion] = useState(0);
    if (workId) return h(TranscriptView, { ...props, id: workId, onBack: () => setWorkId(null) });
    return h(
      "div",
      { "data-studio-listen": "", style: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 20 } },
      h(NewTranscript, { onDone: (id) => {
        setVersion((n) => n + 1);
        setWorkId(id);
      } }),
      h(
        "div",
        null,
        h("div", { style: { ...S.title, marginBottom: 6 } }, L("转写结果", "Transcripts")),
        h(WorksList, { initialKind: "transcript", version, onOpen: (w) => setWorkId(w.id) })
      )
    );
  }
  var LANGS2 = () => [["auto", L("自动判断", "Auto")], ["zh", L("普通话", "Mandarin")], ["en", L("英语", "English")], ["yue", L("粤语", "Cantonese")], ["ja", L("日语", "Japanese")], ["ko", L("韩语", "Korean")]];
  var gbOf = (n) => `${Math.round(n / 1e6)} MB`;
  function useLocalAsr() {
    const [local, setLocal] = useState(null);
    const load = (what = "") => api("asrLocal", { do: what }).then(setLocal).catch(() => {
    });
    useEffect(() => {
      load();
    }, []);
    useEffect(() => {
      if (!local?.installing) return void 0;
      const t = setInterval(() => load(), 1e3);
      return () => clearInterval(t);
    }, [Boolean(local?.installing)]);
    return [local, load];
  }
  function NewTranscript({ onDone, initialFile = "" }) {
    const [file, setFile] = useState(initialFile);
    const [engine, setEngine] = useState("");
    const [language, setLanguage] = useState("auto");
    const [speakers, setSpeakers] = useState(false);
    const [plan, setPlan] = useState(null);
    const [busy, setBusy] = useState("");
    const [confirm, setConfirm] = useState(null);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");
    const [local, loadLocal] = useLocalAsr();
    const chosen = engine || (local?.ready ? "local" : local ? "xfyun" : "");
    const check = async (path = file, eng = chosen) => {
      setPlan(null);
      setConfirm(null);
      setError("");
      if (!path.trim() || !eng) return;
      try {
        setPlan(await api("studioTranscribePlan", { file: path.trim(), engine: eng, language, speakers: eng === "xfyun" && speakers }, 6e4));
      } catch (e) {
        setError(e.message);
      }
    };
    useEffect(() => {
      if (file.trim()) check(file, chosen);
    }, [chosen]);
    const pick = async (f) => {
      if (!f) return;
      setBusy("upload");
      setError("");
      try {
        const path = await uploadFile2(f);
        setFile(path);
        await check(path);
      } catch (e) {
        setError(e.message);
      } finally {
        setBusy("");
      }
    };
    const run = async (confirmed = false) => {
      setBusy("run");
      setError("");
      setNotice(chosen === "local" ? L("本机转写中，长音频要几分钟…", "Transcribing on this computer…") : "");
      setConfirm(null);
      try {
        for (let round = 0; round < 40; round += 1) {
          const r = await api("studioTranscribe", { file: file.trim(), engine: chosen, language, speakers: chosen === "xfyun" && speakers, confirmed }, chosen === "local" ? 18e5 : 12e4);
          if (r.needConfirm) return setConfirm({ durationMs: r.durationMs });
          if (r.empty) return setError(r.hint);
          if (r.running) {
            setNotice(L(`讯飞还在转写，已经等了 ${Math.round((round + 1) * 45 / 60)} 分钟左右…`, `Still transcribing… about ${Math.round((round + 1) * 45 / 60)} min so far`));
            confirmed = true;
            continue;
          }
          return onDone(r.work.id);
        }
        setNotice(L("还没好。任务已保存，过会儿再点「转写」接着等，不会重复扣费。", "Not done yet. The task is saved; press Transcribe again later at no extra cost."));
      } catch (e) {
        setError(e.message);
        setNotice("");
      } finally {
        setBusy("");
      }
      return void 0;
    };
    const localBlocked = chosen === "local" && local && !local.ready;
    const ready = file.trim() && !busy && chosen && !localBlocked;
    const pct = local?.installing?.total ? Math.floor(local.installing.done / local.installing.total * 100) : 0;
    const choice = (id, title, note) => h(
      "label",
      { key: id, "data-listen-engine": id, style: { flex: "1 1 200px", display: "flex", gap: 8, alignItems: "flex-start", padding: "8px 10px", borderRadius: 10, cursor: "pointer", border: `1px solid ${chosen === id ? T.accent : T.border}`, background: chosen === id ? "rgba(59,130,246,0.08)" : "transparent" } },
      h("input", { type: "radio", name: "listen-engine", checked: chosen === id, onChange: () => setEngine(id), style: { marginTop: 3 } }),
      h("div", null, h("div", { style: { fontSize: 13, fontWeight: 600 } }, title), h("div", { style: { fontSize: 11.5, color: T.secondary, lineHeight: 1.5, marginTop: 2 } }, note))
    );
    return h(
      "div",
      null,
      h("div", { style: { ...S.title, marginBottom: 6 } }, L("声音转文字", "Speech to text")),
      h(
        "div",
        { style: { display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 8 } },
        h(
          "label",
          { style: { ...S.button, display: "inline-flex", alignItems: "center", ...busy ? { opacity: 0.5, pointerEvents: "none" } : {} } },
          busy === "upload" ? L("上传中…", "Uploading…") : L("选文件", "Choose a file"),
          h("input", { type: "file", accept: "audio/*,video/*", style: { display: "none" }, onChange: (e) => pick(e.target.files?.[0]) })
        ),
        h("span", { style: { fontSize: 12, color: T.secondary } }, L("或者填这台电脑上的文件路径：", "or a file path on this computer:"))
      ),
      h("input", { value: file, onChange: (e) => {
        setFile(e.target.value);
        setPlan(null);
      }, onBlur: () => check(), placeholder: "/Users/…/录音.m4a", style: { ...S.input, marginBottom: 10 } }),
      h(
        "div",
        { style: { display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 8 } },
        choice("local", L("本机 · 免费", "This computer · free"), L("音频不出这台电脑；普通话、英语、粤语、日语、韩语；不分说话人", "Audio stays here; Mandarin, English, Cantonese, Japanese, Korean; no speaker labels")),
        choice("xfyun", L("讯飞 · 按时长收费", "iFLYTEK · paid by length"), L("能分说话人、加热词；扣你的讯飞转写额度", "Speaker labels and hotwords; uses your iFLYTEK quota"))
      ),
      chosen === "local" && local && !local.ready ? h(
        "div",
        { "data-listen-local-setup": "", style: { ...S.muted, padding: "8px 10px", borderRadius: 8, background: T.layer, color: T.text, marginBottom: 8 } },
        !local.sherpa ? local.reason : local.installing ? h(
          "div",
          null,
          h("div", { style: { fontSize: 12.5, marginBottom: 6 } }, L(`下载识别模型：${pct}%（${gbOf(local.installing.done)} / ${gbOf(local.installing.total)}）`, `Downloading the model: ${pct}%`)),
          h("div", { style: { height: 6, borderRadius: 3, background: T.field, overflow: "hidden", marginBottom: 6 } }, h("div", { style: { height: "100%", width: `${pct}%`, background: T.accent } })),
          h("button", { type: "button", onClick: () => loadLocal("cancel"), style: small() }, L("取消", "Cancel"))
        ) : h(
          "div",
          null,
          h("div", { style: { fontSize: 12.5, marginBottom: 6 } }, L(`本机转写要先下载识别模型（约 ${gbOf(local.modelBytes)}），只下一次。`, `Local transcription needs a one-time model download (about ${gbOf(local.modelBytes)}).`)),
          h("button", { type: "button", "data-listen-download": "", onClick: () => loadLocal("download"), style: S.primary }, L("下载识别模型", "Download the model")),
          local.error ? h("div", { style: { color: T.danger, marginTop: 6 } }, local.error) : null
        )
      ) : null,
      chosen === "local" ? h(
        "label",
        { style: { display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, color: T.secondary } },
        L("语种", "Language"),
        h("select", { value: language, onChange: (e) => {
          setLanguage(e.target.value);
          setPlan(null);
        }, style: { ...S.input, width: "auto", height: 26, fontSize: 12.5 } }, LANGS2().map(([v, t]) => h("option", { key: v, value: v }, t)))
      ) : null,
      chosen === "xfyun" ? h(
        "label",
        { style: { display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, color: T.secondary } },
        h("input", { type: "checkbox", checked: speakers, onChange: (e) => {
          setSpeakers(e.target.checked);
          setPlan(null);
        } }),
        L("区分说话人", "Separate speakers")
      ) : null,
      plan ? h(
        "div",
        { style: { fontSize: 12, color: plan.paid || plan.free ? T.ok : T.secondary, marginTop: 8 } },
        plan.free ? L(`${plan.durationMs ? `${minutes(plan.durationMs)}，` : ""}${plan.paid ? "转写过，直接出结果。" : "在这台电脑上转写，免费。"}`, plan.paid ? "Already transcribed." : "Transcribed on this computer, free.") : plan.paid ? L("这个文件转写过，直接出结果，不再扣费。", "Already transcribed; no extra cost.") : L(`${plan.durationMs ? `${minutes(plan.durationMs)}，` : ""}用讯飞极速录音转写，按时长扣你的讯飞额度。`, `${plan.durationMs ? `${minutes(plan.durationMs)}; ` : ""}uses your iFLYTEK transcription quota by length.`)
      ) : null,
      h(
        "div",
        { style: { marginTop: 10 } },
        h("button", { type: "button", "data-listen-run": "", disabled: !ready, onClick: () => run(false), style: { ...S.primary, height: 32, padding: "0 18px", fontSize: 13.5, ...!ready ? { opacity: 0.45, cursor: "default" } : {} } }, busy === "run" ? L("转写中…", "Transcribing…") : L("转写", "Transcribe"))
      ),
      confirm ? h(
        "div",
        { style: { ...S.muted, margin: "8px 0", padding: "8px 10px", borderRadius: 8, background: T.layer } },
        L(`要转写${confirm.durationMs ? ` ${minutes(confirm.durationMs)}` : "这个文件"}，按时长扣你的讯飞转写额度。同一个文件以后再转不重复扣。`, `This uses your iFLYTEK transcription quota${confirm.durationMs ? ` for ${minutes(confirm.durationMs)}` : ""}. The same file is never charged twice.`),
        h("button", { type: "button", onClick: () => run(true), style: { ...S.primary, height: 26, marginLeft: 6, background: T.danger } }, L("确认转写", "Transcribe"))
      ) : null,
      h(Message, { error, notice }),
      h("div", { style: { fontSize: 11.5, color: T.tertiary, marginTop: 10, lineHeight: 1.6 } }, L("视频只用音轨；结果是 txt、srt、vtt 和带时间的 json，打开后可以点一段从那里听，也能按字幕时间重新配音。", "Videos use only the audio track; you get txt, srt, vtt and a timed json. Open a result to listen from any line or re-voice it on its timing."))
    );
  }
  var SPEAKER_COLORS = ["#3b82f6", "#d9822b", "#2ea043", "#a371f7", "#db61a2", "#0e9f9f"];
  function TranscriptView(props) {
    const { id, onBack } = props;
    const [data, setData] = useState(null);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");
    const [query, setQuery] = useState("");
    const chat = useAddToChat(props);
    useEffect(() => {
      api("studioTranscript", { id }).then(setData).catch((e) => setError(e.message));
    }, [id]);
    const clip = useClip(data ? { work: id, file: "source" } : null, data?.work.at, { decode: false });
    if (error && !data) return h("div", null, h("button", { type: "button", onClick: onBack, style: small() }, L("← 返回", "← Back")), h(Message, { error }));
    if (!data) return h("div", { style: S.muted }, L("读取转写…", "Loading…"));
    const { work, segments } = data;
    const speakers = [...new Set(segments.map((s) => s.speaker).filter(Boolean))];
    const colorOf = (sp) => SPEAKER_COLORS[Math.max(0, speakers.indexOf(sp)) % SPEAKER_COLORS.length];
    const shown = query.trim() ? segments.filter((s) => s.text.includes(query.trim())) : segments;
    const fullText = segments.map((s) => s.speaker ? `${s.speaker}：${s.text}` : s.text).join("\n");
    const addToChat = () => chat.add(L(
      `转写「${work.title}」（${clock(data.durationMs)}，${segments.length} 段）：
文字 ${work.files.txt}
字幕 ${work.files.srt}
原文件 ${work.source}`,
      `Transcript of "${work.title}" (${clock(data.durationMs)}, ${segments.length} segments):
Text ${work.files.txt}
Subtitles ${work.files.srt}
Source ${work.source}`
    ));
    return h(
      "div",
      { "data-studio-transcript": "" },
      h(
        "div",
        { style: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" } },
        h("button", { type: "button", onClick: onBack, style: small() }, L("← 转写列表", "← Transcripts")),
        h("div", { style: { fontSize: 15, fontWeight: 650, marginRight: 4, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 360 } }, work.title),
        h("span", { style: { fontSize: 12, color: T.secondary } }, [clock(data.durationMs), L(`${segments.length} 段`, `${segments.length} segments`), speakers.length ? L(`${speakers.length} 个说话人`, `${speakers.length} speakers`) : ""].filter(Boolean).join(" · ")),
        h("div", { style: { flex: 1 } }),
        props.onOpen ? h("button", { type: "button", "data-transcript-redub": "", onClick: async () => {
          try {
            const r = await api("studioTimedCreate", { transcript: id }, 12e4);
            props.onOpen(r.work);
          } catch (e) {
            setError(e.message);
          }
        }, title: L("每段按原来的时间重新配音，说话人变成角色，可以各配一个声音", "Re-voice every segment on its original timing"), style: S.primary }, L("按这个重新配音", "Re-voice this")) : null,
        h("button", { type: "button", onClick: () => copyText(fullText).then((ok) => ok && setNotice(L("全文已复制", "Text copied"))), style: S.button }, L("复制全文", "Copy text")),
        h("button", { type: "button", onClick: addToChat, style: S.button }, L("添加到对话", "Add to chat")),
        h("button", { type: "button", onClick: () => copyText(work.files.srt).then((ok) => ok && setNotice(L("字幕路径已复制", "Subtitle path copied"))), style: S.button }, L("复制字幕路径", "Copy SRT path"))
      ),
      h(
        "div",
        { style: { display: "flex", alignItems: "center", gap: 8, margin: "10px 0" } },
        h("button", { type: "button", onClick: clip.toggle, disabled: !clip.ready, "aria-label": clip.playing ? L("暂停", "Pause") : L("播放", "Play"), style: { ...S.button, width: 34, padding: 0 } }, !clip.ready ? clip.error ? "×" : "…" : clip.playing ? "❚❚" : "▶"),
        h("span", { style: { fontSize: 12, color: T.secondary, fontVariantNumeric: "tabular-nums" } }, `${clock(clip.positionMs)} / ${clock(data.durationMs)}`),
        clip.error ? h("span", { style: { fontSize: 12, color: T.danger } }, L(`原文件放不了：${clip.error}`, `Cannot play the source: ${clip.error}`)) : null,
        h("div", { style: { flex: 1 } }),
        h("input", { value: query, onChange: (e) => setQuery(e.target.value), placeholder: L("在转写里找…", "Search…"), style: { ...S.input, width: 200 } })
      ),
      h(Message, { error, notice: chat.note || notice }),
      h(
        "div",
        { "data-transcript-segments": "", style: { border: `0.5px solid ${T.border}`, borderRadius: 10, maxHeight: 560, overflowY: "auto" } },
        shown.map((s, i) => {
          const here = clip.playing && clip.positionMs >= s.startMs && clip.positionMs < s.endMs;
          return h(
            "div",
            {
              key: `${s.startMs}:${i}`,
              "data-transcript-segment": "",
              onClick: () => clip.playRange(s.startMs, s.endMs),
              title: L("点一下听这一段", "Click to hear this segment"),
              style: { display: "flex", gap: 10, alignItems: "baseline", padding: "7px 12px", cursor: "pointer", borderBottom: `0.5px solid ${T.border}`, background: here ? T.layer : "transparent" }
            },
            h("span", { style: { width: 54, flexShrink: 0, fontSize: 11.5, color: T.tertiary, fontVariantNumeric: "tabular-nums" } }, clock(s.startMs)),
            s.speaker ? h("span", { style: { width: 56, flexShrink: 0, fontSize: 12, color: colorOf(s.speaker) } }, s.speaker) : null,
            h("span", { style: { fontSize: 13.5, lineHeight: 1.7 } }, s.text)
          );
        }),
        !shown.length ? h("div", { style: { ...S.muted, padding: 12 } }, L("没找到。", "No match.")) : null
      )
    );
  }

  // src/client/studio/voice-picker.js
  var cache = null;
  var cachedAt = 0;
  var FRESH_MS = 15e3;
  async function loadVoices(force = false) {
    if (!cache || force || Date.now() - cachedAt > FRESH_MS) {
      cachedAt = Date.now();
      cache = api("studioVoices", {}, 3e4).catch((error) => {
        cache = null;
        throw error;
      });
    }
    return cache;
  }
  sourceListeners.add(() => {
    cache = null;
  });
  var TRY_BY_LANG = {
    en: "Hello, this is my voice.",
    yue: "你好，呢個係我嘅聲音。",
    ja: "こんにちは、これは私の声です。",
    ko: "안녕하세요, 제 목소리입니다.",
    fr: "Bonjour, voici ma voix.",
    de: "Hallo, das ist meine Stimme.",
    es: "Hola, esta es mi voz.",
    ru: "Здравствуйте, это мой голос.",
    pt: "Olá, esta é a minha voz.",
    it: "Ciao, questa è la mia voce.",
    vi: "Xin chào, đây là giọng nói của tôi.",
    th: "สวัสดี นี่คือเสียงของฉัน",
    id: "Halo, ini suara saya.",
    ar: "مرحبا، هذا صوتي.",
    hi: "नमस्ते, यह मेरी आवाज़ है।",
    tr: "Merhaba, bu benim sesim."
  };
  var tryTextFor = (lang2) => TRY_BY_LANG[lang2] ?? TRY_TEXT();
  var genderOf = (g) => g === "male" ? L("男", "M") : g === "female" ? L("女", "F") : g === "child" ? L("童", "Kid") : "";
  function VoicePicker({ value, onChange, compact, emptyLabel, lang: lang2 }) {
    usePlayer();
    const [raw, setData] = useState(null);
    const data = raw && lang2 ? { ...raw, providers: raw.providers.map((p) => ({ ...p, voices: p.voices.filter((v) => v.lang === lang2) })).filter((p) => p.voices.length) } : raw;
    const [error, setError] = useState("");
    const [providerId, setProviderId] = useState("");
    useEffect(() => {
      loadVoices().then((d) => {
        setData(d);
        if (!value && !emptyLabel && d.default?.code) onChange?.(d.default.code);
      }).catch((e) => setError(e.message));
      const reload = () => loadVoices(true).then(setData).catch(() => {
      });
      sourceListeners.add(reload);
      return () => sourceListeners.delete(reload);
    }, []);
    if (error) return h("div", { style: { ...S.muted, color: T.danger } }, error);
    if (!data) return h("div", { style: S.muted }, L("读取声音…", "Loading voices…"));
    if (lang2 && !data.providers.length) return h("div", { style: { ...S.muted, color: T.danger } }, L("勾选的声音来源里没有说这种语言的声音：到「声音来源」勾选 Edge（免费，有十几种外语）", "No ticked source speaks this language: tick Edge under Sources"));
    const owner = data.providers.find((p) => p.voices.some((v) => v.code === value));
    const current = providerId || owner?.id || data.providers[0]?.id;
    const provider = data.providers.find((p) => p.id === current);
    const voice = provider?.voices.find((v) => v.code === value);
    const select = { ...S.input, width: "auto", minWidth: 0, flex: compact ? "1 1 120px" : "0 1 auto" };
    const tryKey = `try:${value}`;
    const tryIt = () => {
      if (!voice) return;
      play(tryKey, provider.id === "xfyun" && voice.hasSample !== false ? { code: voice.code } : { code: voice.code, text: tryTextFor(voice.lang) }).catch(() => {
      });
    };
    return h(
      "div",
      { "data-studio-picker": "", style: { display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" } },
      h(
        "select",
        { "aria-label": L("来源", "Source"), value: current, onChange: (e) => {
          setProviderId(e.target.value);
          const p = data.providers.find((x) => x.id === e.target.value);
          if (p?.voices[0]) onChange?.(p.voices[0].code, p.voices[0], p);
        }, style: select },
        GROUPS.map((g) => {
          const list = data.providers.filter(g.test);
          return list.length ? h("optgroup", { key: g.id, label: g.title() }, list.map((p) => h("option", { key: p.id, value: p.id }, `${pname(p)}${p.ready ? "" : L("（现在用不了）", " (unavailable)")}`))) : null;
        })
      ),
      h(
        "select",
        { "aria-label": L("音色", "Voice"), value: voice ? value : "", onChange: (e) => {
          const v = provider.voices.find((x) => x.code === e.target.value);
          onChange?.(e.target.value, v, v ? provider : null);
        }, style: { ...select, flex: "1 1 160px" } },
        emptyLabel ? h("option", { value: "" }, emptyLabel) : voice ? null : h("option", { value: "" }, L("选一个音色", "Choose a voice")),
        (provider?.voices ?? []).map((v) => h("option", { key: v.code, value: v.code }, [v.name, genderOf(v.gender), v.style].filter(Boolean).join(" · ")))
      ),
      h("button", { type: "button", onClick: tryIt, disabled: !voice, style: { ...S.button, height: 30 } }, player.key === tryKey ? player.loading ? "…" : L("停止", "Stop") : L("试听", "Listen")),
      provider && !provider.ready ? h("div", { style: { fontSize: 11.5, color: T.danger, flexBasis: "100%" } }, provider.reason) : null
    );
  }

  // src/client/studio/home.js
  var TEXT_EXT = /\.(txt|md|srt|vtt)$/i;
  var MEDIA_EXT = /\.(mp3|wav|m4a|aac|flac|ogg|opus|amr|mp4|mov|mkv|webm|avi)$/i;
  var INLINE_MAX = 3e3;
  var IDEAS = () => [
    L("把这份文案配成沉稳的旁白，要字幕", "Dub this script as a calm narration with subtitles"),
    L("这本小说按角色做成有声书", "Make this novel an audiobook with a voice per character"),
    L("按这份字幕的时间重新配音", "Re-voice this subtitle file on its timing"),
    L("把这段录音转成文字，再整理成纪要", "Transcribe this recording and write up the notes")
  ];
  async function upload(file) {
    const res = await fetch(API, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/octet-stream", "x-voice-upload-name": encodeURIComponent(file.name), "x-dsh-voice-engine-lang": lang() }, body: file });
    const data = await res.json().catch(() => ({}));
    if (!data.ok) throw new Error(data.error || `HTTP ${res.status}`);
    return data.file;
  }
  var countChars = (t) => [...String(t)].filter((c) => !/\s/.test(c)).length;
  function HomePage(props) {
    const { onOpen, version } = props;
    const ask = useAskAI(props);
    const [content, setContent] = useState("");
    const [file, setFile] = useState(null);
    const [busy, setBusy] = useState("");
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");
    const [voice, setVoice] = useState("");
    const [drag, setDrag] = useState(false);
    const take = async (f) => {
      if (!f) return;
      setError("");
      if (!TEXT_EXT.test(f.name) && !MEDIA_EXT.test(f.name)) return setError(L("只收文字（txt、md、srt、vtt）和音频、视频", "Text, subtitles, audio or video only"));
      setBusy("upload");
      try {
        const path = await upload(f);
        setFile({ name: f.name, path, kind: TEXT_EXT.test(f.name) ? "text" : "media" });
        if (TEXT_EXT.test(f.name) && f.size < 2e5 && !/\.(srt|vtt)$/i.test(f.name)) setContent(await f.text());
      } catch (e) {
        setError(e.message);
      } finally {
        setBusy("");
      }
      return void 0;
    };
    const toAI = async (idea = "") => {
      const text = content.trim();
      const parts = [
        L("【声音工作台】用声音引擎帮我做：", "[Voice Studio] Use the voice engine to make this:"),
        ...file ? [L(`文件：${file.path}`, `File: ${file.path}`)] : []
      ];
      if (text && (!file || file.kind !== "text")) {
        if (countChars(text) <= INLINE_MAX) parts.push(L("内容：", "Content:"), text);
        else {
          setBusy("ai");
          try {
            parts.push(L(`内容在文件里：${await upload(new File([text], "content.txt", { type: "text/plain" }))}`, "Content is in the file above"));
          } catch (e) {
            setBusy("");
            return setError(e.message);
          }
        }
      }
      parts.push(L("先给我一张制作单（做成什么、怎么分角色、各用什么声音、免费还是收费、大概多长），我同意后再做。", "First give me a production plan (what, roles, voices, free or paid, length); start after I agree."));
      parts.push(`${L("要求：", "Request: ")}${idea}`);
      const r = await ask(parts.join("\n"));
      setBusy("");
      setNotice(ASK_NOTE[r]());
      return void 0;
    };
    const direct = async (what) => {
      setBusy(what);
      setError("");
      setNotice("");
      try {
        const text = content.trim();
        if (what === "read") {
          const r = await api("studioSpeak", { text, voice, confirmed: true }, 18e4);
          if (r.needConfirm) return setError(L("太长了，建成配音工程再做", "Too long; make a project instead"));
          play(`work:${r.work.id}`, { work: r.work.id }).catch(() => {
          });
          setNotice(L("读好了，在下面的最近作品里", "Done; it is in recent work below"));
        } else if (what === "project") {
          const r = await api("studioProjectCreate", { name: file?.name?.replace(/\.[^.]*$/, "") ?? "", text, voice }, 12e4);
          onOpen(r.work);
        } else if (what === "timed") {
          const r = await api("studioTimedCreate", { file: file.path, voice }, 12e4);
          onOpen(r.work);
        } else if (what === "book") {
          const name2 = file?.name?.replace(/\.[^.]*$/, "") || text.split("\n")[0].slice(0, 20) || L("有声书", "Audiobook");
          const r = await api("studioBookCreate", { name: name2, text, narrator: voice }, 18e4);
          onOpen(r.work);
        }
      } catch (e) {
        setError(e.message);
      } finally {
        setBusy("");
      }
      return void 0;
    };
    const hasText = content.trim().length > 0;
    const chars = countChars(content);
    return h(
      "div",
      { "data-studio-home": "" },
      h(
        "div",
        {
          onDragOver: (e) => {
            e.preventDefault();
            setDrag(true);
          },
          onDragLeave: () => setDrag(false),
          onDrop: (e) => {
            e.preventDefault();
            setDrag(false);
            take(e.dataTransfer.files?.[0]);
          },
          style: { border: `${drag ? 1.5 : 0.5}px ${drag ? "dashed" : "solid"} ${drag ? T.accent : T.field}`, borderRadius: 14, padding: "14px 16px", maxWidth: 820, margin: "8px auto 18px" }
        },
        h("div", { style: { fontSize: 17, fontWeight: 650 } }, L("想做什么声音？", "What do you want to make?")),
        h("div", { style: { fontSize: 12.5, color: T.secondary, margin: "4px 0 10px", lineHeight: 1.6 } }, L("在下面的输入框里跟 AI 说要求。文案、小说、字幕、录音放这里，点「放进输入框」，AI 就拿得到。", 'Tell the AI what you want in the chat box below. Put the script, novel, subtitles or recording here and press "Add to chat".')),
        h("textarea", { "data-home-content": "", value: content, rows: hasText ? 6 : 3, onChange: (e) => setContent(e.target.value), placeholder: L("把文案、小说、剧本贴到这里，或者把文件拖进这个框（txt、字幕、录音、视频都行）", "Paste the script or novel here, or drop a file into this box (text, subtitles, audio or video)"), style: { ...S.input, height: "auto", padding: "9px 11px", fontSize: 13.5, lineHeight: 1.7, resize: "vertical" } }),
        h(
          "div",
          { style: { display: "flex", alignItems: "center", gap: 8, marginTop: 10, flexWrap: "wrap" } },
          h("button", { type: "button", "data-home-ask": "", disabled: Boolean(busy) || !hasText && !file, onClick: () => toAI(), style: { ...S.primary, height: 32, padding: "0 16px", fontSize: 13.5, ...busy || !hasText && !file ? { opacity: 0.45 } : {} } }, busy === "ai" ? L("放进去…", "Adding…") : L("放进输入框", "Add to chat")),
          h(
            "label",
            { style: { ...S.button, height: 32, display: "inline-flex", alignItems: "center" } },
            busy === "upload" ? L("上传中…", "Uploading…") : L("选文件", "Choose file"),
            h("input", { type: "file", accept: ".txt,.md,.srt,.vtt,audio/*,video/*", style: { display: "none" }, onChange: (e) => take(e.target.files?.[0]) })
          ),
          file ? h("span", { style: { fontSize: 12, color: T.secondary } }, `${file.name}${file.kind === "text" && hasText ? L(`（${chars} 字）`, ` (${chars} chars)`) : ""}`, h("button", { type: "button", onClick: () => {
            setFile(null);
            setContent("");
          }, style: { ...small(), height: 20, marginLeft: 6 } }, "×")) : hasText ? h("span", { style: { fontSize: 12, color: T.secondary } }, L(`${chars} 字`, `${chars} chars`)) : null,
          h("div", { style: { flex: 1 } })
        ),
        h(
          "div",
          { style: { display: "flex", gap: 6, flexWrap: "wrap", marginTop: 10 } },
          IDEAS().map((idea) => h("button", { key: idea, type: "button", "data-home-idea": "", disabled: Boolean(busy), onClick: () => hasText || file ? toAI(idea) : ask(idea).then((r) => setNotice(ASK_NOTE[r]())), style: { ...small(), borderRadius: 13, color: T.secondary } }, idea))
        ),
        hasText ? h(
          "div",
          { "data-home-direct": "", style: { marginTop: 12, paddingTop: 10, borderTop: `0.5px solid ${T.border}` } },
          h("div", { style: { fontSize: 12, color: T.secondary, marginBottom: 6 } }, L("不用 AI，直接做：", "Or do it yourself:")),
          h(VoicePicker, { value: voice, onChange: setVoice, compact: true }),
          h(
            "div",
            { style: { display: "flex", gap: 6, marginTop: 8, flexWrap: "wrap" } },
            h("button", { type: "button", disabled: Boolean(busy) || chars > 3e3, onClick: () => direct("read"), style: small() }, busy === "read" ? L("合成中…", "Working…") : L("直接读出来", "Read it now")),
            h("button", { type: "button", disabled: Boolean(busy), onClick: () => direct("project"), style: small() }, busy === "project" ? L("创建中…", "Creating…") : L("建成配音工程", "Make a dubbing project")),
            h("button", { type: "button", disabled: Boolean(busy), onClick: () => direct("book"), style: small() }, busy === "book" ? L("分章中…", "Splitting…") : L("做成有声书", "Make an audiobook"))
          )
        ) : null,
        file && /\.(srt|vtt)$/i.test(file.name) ? h(
          "div",
          { "data-home-timed": "", style: { marginTop: 12, paddingTop: 10, borderTop: `0.5px solid ${T.border}` } },
          h("div", { style: { fontSize: 12, color: T.secondary, marginBottom: 6 } }, L("不用 AI，直接按字幕时间配音（每条字幕一句，读不完的自动加快一点）：", "Or voice it on the subtitle timing yourself:")),
          h(VoicePicker, { value: voice, onChange: setVoice, compact: true }),
          h("button", { type: "button", disabled: Boolean(busy), onClick: () => direct("timed"), style: { ...small(), marginTop: 8 } }, busy === "timed" ? L("创建中…", "Creating…") : L("按字幕时间配音", "Voice on subtitle timing"))
        ) : null,
        file?.kind === "media" ? h(
          "div",
          { style: { marginTop: 12, paddingTop: 10, borderTop: `0.5px solid ${T.border}` } },
          h("div", { style: { fontSize: 12, color: T.secondary, marginBottom: 6 } }, L("不用 AI，直接转写：", "Or transcribe it yourself:")),
          h(NewTranscript, { key: file.path, initialFile: file.path, onDone: (id) => onOpen({ id, kind: "transcript" }) })
        ) : null,
        h(Message, { error, notice })
      ),
      h(
        "div",
        { style: { maxWidth: 820, margin: "0 auto" } },
        h("div", { style: { ...S.title, marginBottom: 6 } }, L("作品", "Your work")),
        h(WorksList, { version, onOpen })
      )
    );
  }

  // src/client/studio/translate.js
  var MAX_RECORD_MS = 5 * 60 * 1e3;
  var MEDIA = /\.(mp3|wav|m4a|aac|flac|ogg|opus|amr|aiff?|mp4|mov|mkv|webm|avi)$/i;
  var FROM = () => [["auto", L("自动判断", "Auto")], ["zh", L("普通话", "Mandarin")], ["en", L("英语", "English")], ["yue", L("粤语", "Cantonese")], ["ja", L("日语", "Japanese")], ["ko", L("韩语", "Korean")]];
  function TranslatePage({ onOpen }) {
    usePlayer();
    const [mode, setMode] = useState("record");
    const [file, setFile] = useState("");
    const [text, setText] = useState("");
    const [from, setFrom] = useState("auto");
    const [to, setTo] = useState("en");
    const [other, setOther] = useState("");
    const [voice, setVoice] = useState("");
    const [info, setInfo] = useState(null);
    const [job, setJob] = useState(null);
    const [busy, setBusy] = useState("");
    const [error, setError] = useState("");
    useEffect(() => {
      api("translateInfo").then(setInfo).catch((e) => setError(e.message));
    }, []);
    useEffect(() => {
      const d = info?.languages.find((l) => l.code === to);
      setVoice(d?.voice ?? "");
    }, [to, Boolean(info)]);
    useEffect(() => {
      if (!job || job.state !== "running") return void 0;
      const t = setInterval(() => api("translateJob", { id: job.id }).then((next) => {
        setJob(next);
        if (next.state === "done" && next.work && !next.needConfirm && autoPlay) listen(next.work);
      }).catch(() => {
      }), 1e3);
      return () => clearInterval(t);
    }, [job?.id, job?.state]);
    const [autoPlay, setAutoPlay] = useState(false);
    const [recorded, setRecorded] = useState(null);
    const recorder = useRecorder(MAX_RECORD_MS, async (blob) => {
      setBusy("upload");
      setError("");
      try {
        const wav = await toWav16k(blob);
        if (wav.seconds < 0.5) throw new Error(L("录得太短了，再录一次", "Too short, try again"));
        setRecorded({ url: wav.url, seconds: wav.seconds });
        const stamp = (/* @__PURE__ */ new Date()).toTimeString().slice(0, 5).replace(":", "");
        const path = await uploadFile(new File([await (await fetch(wav.url)).blob()], `录音-${stamp}.wav`, { type: "audio/wav" }));
        setFile(path);
        setBusy("");
        const langLabel = info?.languages.find((l) => l.code === target)?.name ?? target;
        await start(false, path, true, `录音${stamp}-${langLabel}`);
      } catch (e) {
        setError(e.message);
        setBusy("");
      }
    });
    const startRecording = () => {
      setError("");
      setJob(null);
      stopPlayer();
      recorder.start().catch(() => setError(L("打不开麦克风：检查系统设置里有没有允许 DSH 用麦克风", "Cannot open the microphone. Allow DSH to use it in system settings")));
    };
    const listen = (work) => play(`work:${work.id}`, { work: work.id }).catch(() => {
    });
    const pick = async (f) => {
      if (!f) return;
      if (!MEDIA.test(f.name)) return setError(L("要音频或视频文件", "Audio or video only"));
      setBusy("upload");
      setError("");
      try {
        setFile(await uploadFile(f));
      } catch (e) {
        setError(e.message);
      } finally {
        setBusy("");
      }
      return void 0;
    };
    const target = to === "other" ? other.trim() : to;
    const start = async (confirmed = false, path = null, fromRecording = false, name2 = void 0) => {
      setError("");
      setBusy("start");
      setAutoPlay(fromRecording);
      try {
        const src = path ?? (mode === "text" ? null : file.trim());
        setJob(await api("translateStart", { file: src || void 0, text: mode === "text" ? text : void 0, from, to: target, voice: voice || void 0, name: name2, confirmed }, 6e4));
      } catch (e) {
        setError(e.message);
      } finally {
        setBusy("");
      }
    };
    const ready = !busy && target && (mode === "voice" ? file.trim() : mode === "text" ? text.trim() : false) && !(job?.state === "running");
    const sec = Math.floor(recorder.ms / 1e3);
    const pct = job?.total ? Math.floor(job.done / job.total * 100) : null;
    const tab = (id, label) => h("button", { type: "button", "data-translate-mode": id, onClick: () => setMode(id), style: { ...small(), height: 28, ...mode === id ? { borderColor: T.accent, color: T.accent } : {} } }, label);
    return h(
      "div",
      { "data-studio-translate": "", style: { maxWidth: 820 } },
      h("div", { style: { fontSize: 17, fontWeight: 650 } }, L("翻译配音", "Translate and voice")),
      h(
        "div",
        { style: { fontSize: 12.5, color: T.secondary, margin: "4px 0 12px", lineHeight: 1.6 } },
        L("任何语言的声音或文字，翻成另一种语言，再用你选的声音读出来。声音会按原来每句的时间排好，读不完的自动加快一点。翻译用 DSH 里选的大模型。", "Any language in, another language out, read by the voice you pick. Audio keeps each line on its original timing. Translation uses the model selected in DSH.")
      ),
      h("div", { style: { display: "flex", gap: 6, marginBottom: 10 } }, tab("record", L("🎙 录音", "🎙 Record")), tab("voice", L("声音文件（音频、视频）", "Audio or video file")), tab("text", L("文字", "Text"))),
      mode === "record" ? h(
        "div",
        { "data-translate-record": "", style: { display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 12 } },
        recorder.recording ? h("button", { type: "button", "data-translate-stop": "", onClick: recorder.stop, style: { ...S.primary, height: 40, padding: "0 22px", fontSize: 14, background: T.danger } }, L(`■ 停止并翻译（${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}）`, `■ Stop and translate (${sec}s)`)) : h("button", { type: "button", "data-translate-rec": "", disabled: Boolean(busy) || job?.state === "running" || !target, onClick: startRecording, style: { ...S.primary, height: 40, padding: "0 22px", fontSize: 14, ...busy || job?.state === "running" ? { opacity: 0.5 } : {} } }, busy === "upload" ? L("处理录音…", "Processing…") : L("🎙 开始录音", "🎙 Start recording")),
        h("span", { style: { fontSize: 12, color: T.secondary, lineHeight: 1.6 } }, recorder.recording ? L("说吧，说完点停止，会自动翻译、配音、放给你听。最长 5 分钟。", "Speak, then press stop: it translates, voices and plays it. Up to 5 minutes.") : L("先选好下面的「翻成」和声音，再点开始录音。", "Pick the target language and voice below, then record.")),
        recorded && !recorder.recording ? h("audio", { src: recorded.url, controls: true, style: { height: 30 } }) : null
      ) : mode === "voice" ? h(
        "div",
        null,
        h(
          "div",
          { style: { display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 8 } },
          h(
            "label",
            { style: { ...S.button, display: "inline-flex", alignItems: "center", ...busy ? { opacity: 0.5, pointerEvents: "none" } : {} } },
            busy === "upload" ? L("上传中…", "Uploading…") : L("选文件", "Choose a file"),
            h("input", { type: "file", accept: "audio/*,video/*", style: { display: "none" }, onChange: (e) => pick(e.target.files?.[0]) })
          ),
          h("span", { style: { fontSize: 12, color: T.secondary } }, L("或者填这台电脑上的文件路径：", "or a file path on this computer:"))
        ),
        h("input", { "data-translate-file": "", value: file, onChange: (e) => setFile(e.target.value), placeholder: "/Users/…/采访.mp4", style: { ...S.input, marginBottom: 10 } })
      ) : h("textarea", { "data-translate-text": "", value: text, rows: 6, onChange: (e) => setText(e.target.value), placeholder: L("贴要翻译的文字，任何语言都行", "Paste text in any language"), style: { ...S.input, height: "auto", padding: "9px 11px", fontSize: 13.5, lineHeight: 1.7, resize: "vertical", marginBottom: 10 } }),
      h(
        "div",
        { style: { display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 10, fontSize: 12.5, color: T.secondary } },
        mode !== "text" ? h(
          "label",
          { style: { display: "flex", alignItems: "center", gap: 6 } },
          L("原声是", "From"),
          h("select", { value: from, onChange: (e) => setFrom(e.target.value), style: { ...S.input, width: "auto", height: 28 } }, FROM().map(([v, t]) => h("option", { key: v, value: v }, t)))
        ) : null,
        h(
          "label",
          { style: { display: "flex", alignItems: "center", gap: 6 } },
          L("翻成", "To"),
          h(
            "select",
            { "data-translate-to": "", value: to, onChange: (e) => setTo(e.target.value), style: { ...S.input, width: "auto", height: 28 } },
            (info?.languages ?? []).map((l) => h("option", { key: l.code, value: l.code }, L(l.name, l.en))),
            h("option", { value: "other" }, L("其他语种…", "Other…"))
          )
        ),
        to === "other" ? h("input", { value: other, onChange: (e) => setOther(e.target.value), placeholder: L("写语种名，比如 瑞典语", "Language name, e.g. Swedish"), style: { ...S.input, width: 180, height: 28 } }) : null
      ),
      h("div", { style: { fontSize: 12.5, color: T.secondary, marginBottom: 6 } }, L("用这个声音读：", "Read with:")),
      h(VoicePicker, { key: to, value: voice, onChange: setVoice, lang: to === "other" ? void 0 : to, emptyLabel: to === "other" ? L("选一个会说这种语言的声音", "Pick a voice for this language") : void 0 }),
      info && !info.model ? h("div", { style: { ...S.muted, color: T.danger, marginTop: 8 } }, L("拿不到 DSH 的默认大模型：翻译要用它。请在 DSH 里选一个默认模型。", "No default model in DSH: translation needs one.")) : null,
      h(
        "div",
        { style: { marginTop: 12, display: mode === "record" ? "none" : "flex", gap: 8, alignItems: "center" } },
        h("button", { type: "button", "data-translate-start": "", disabled: !ready, onClick: () => start(false), style: { ...S.primary, height: 32, padding: "0 18px", fontSize: 13.5, ...!ready ? { opacity: 0.45 } : {} } }, L("翻译并配音", "Translate and voice")),
        info?.model ? h("span", { style: { fontSize: 11.5, color: T.tertiary } }, L(`翻译用 ${info.model.model}`, `Using ${info.model.model}`)) : null
      ),
      job ? h(
        "div",
        { "data-translate-job": job.state, style: { marginTop: 12, padding: "10px 12px", borderRadius: 10, background: T.layer } },
        job.state === "running" ? h(
          "div",
          null,
          h("div", { style: { fontSize: 12.5, marginBottom: 6 } }, `${job.step}${pct !== null && job.step.startsWith("翻译") ? ` ${job.done}/${job.total}` : ""}…`),
          h("div", { style: { height: 6, borderRadius: 3, background: T.field, overflow: "hidden", marginBottom: 8 } }, h("div", { style: { height: "100%", width: `${pct ?? 15}%`, background: T.accent, transition: "width .5s" } })),
          h("button", { type: "button", onClick: () => api("translateJob", { id: job.id, cancel: true }).then(setJob), style: small() }, L("取消", "Cancel"))
        ) : job.state === "error" ? h(Message, { error: [job.error, job.hint].filter(Boolean).join("\n") }) : h(
          "div",
          null,
          h("div", { style: { fontSize: 13, color: T.ok, marginBottom: 6 } }, job.needConfirm ? L("翻译好了，还没合成。", "Translated; not voiced yet.") : L("做好了。", "Done.")),
          job.kept ? h("div", { style: { fontSize: 12, color: "#d9822b", marginBottom: 6 } }, L(`有 ${job.kept} 句没翻译出来，保留了原文，打开后可以改。`, `${job.kept} lines kept their original text; edit them in the work.`)) : null,
          job.needConfirm ? h("div", { style: { fontSize: 12, color: T.secondary, marginBottom: 8 } }, L(`合成要花约 ${job.needConfirm.paidChars} 字收费额度，超过了确认阈值：打开作品，在那里点「导出改动」确认。`, `Voicing needs about ${job.needConfirm.paidChars} paid characters, over your threshold: open the work and export there.`)) : null,
          h(
            "div",
            { style: { display: "flex", gap: 8, flexWrap: "wrap" } },
            !job.needConfirm ? h("button", { type: "button", "data-translate-play": "", onClick: () => player.key === `work:${job.work.id}` ? stopPlayer() : listen(job.work), style: S.button }, player.key === `work:${job.work.id}` ? L("■ 停", "■ Stop") : L("▶ 听译文", "▶ Listen")) : null,
            h("button", { type: "button", "data-translate-open": "", onClick: () => onOpen(job.work), style: S.primary }, L("打开作品：逐句听、改译文", "Open: listen and edit"))
          )
        )
      ) : null,
      h(Message, { error })
    );
  }

  // src/client/studio/timeline.js
  var LABEL_W = 96;
  var ROW_H = 30;
  var SNAP_MS = 50;
  var KIND_LABEL = () => ({ music: L("音乐", "Music"), sfx: L("音效", "Sound effect"), recording: L("录音", "Recording") });
  var KIND_COLOR = { music: "#0e9f9f", sfx: "#bf8700", recording: "#a371f7" };
  var snap = (ms) => Math.round(ms / SNAP_MS) * SNAP_MS;
  function Timeline({ id, script, lines, roles, colorOf, clip, selected, onSelect, busy, onApply, onError, onNotice }) {
    const tracks = script.tracks ?? [];
    const materials = new Map((script.materials ?? []).map((m) => [m.id, m]));
    const lenOf = (c) => (c.outMs ?? materials.get(c.material)?.durationMs ?? 0) - (c.inMs ?? 0);
    const ends = [script.totalMs ?? 0, ...lines.map((l) => l.endMs ?? 0), ...tracks.flatMap((t) => t.clips.map((c) => c.startMs + lenOf(c)))];
    const totalMs = Math.max(4e3, ...ends);
    const boxRef = useRef(null);
    const [pps, setPps] = useState(null);
    const [drag, setDrag] = useState(null);
    const [pickedClip, setPickedClip] = useState(null);
    const [kind, setKind] = useState("music");
    const [uploading, setUploading] = useState(false);
    useEffect(() => {
      if (pps || !boxRef.current) return;
      const width = boxRef.current.clientWidth - LABEL_W - 24;
      setPps(Math.max(20, Math.min(240, Math.round(width / totalMs * 1e3))));
    });
    const scale = pps ?? 60;
    const x = (ms) => ms / 1e3 * scale;
    const contentW = x(totalMs) + 60;
    useEffect(() => {
      if (!drag) return void 0;
      const move = (e) => setDrag((d) => d ? { ...d, dx: e.clientX - d.startX } : d);
      const up = (e) => {
        const d = drag;
        setDrag(null);
        const delta = snap((e.clientX - d.startX) / scale * 1e3);
        if (Math.abs(e.clientX - d.startX) < 4) return d.onClick?.();
        if (!delta) return void 0;
        return d.commit(delta);
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up, { once: true });
      return () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
      };
    }, [drag?.key]);
    const startDrag = (e, key, commit, onClick) => {
      e.preventDefault();
      e.stopPropagation();
      setDrag({ key, startX: e.clientX, dx: 0, commit, onClick });
    };
    const dxOf = (key, part = "move") => drag?.key === `${key}:${part}` ? drag.dx : 0;
    const importFile = async (file) => {
      if (!file) return;
      setUploading(true);
      try {
        const path = await uploadFile(file);
        const r = await api("studioMaterialAdd", { id, file: path, kind, startMs: snap(clip.positionMs || 0), ...script.chapter ? { chapter: script.chapter } : {} }, 6e5);
        onNotice?.(r, L(`加入了「${file.name}」`, `Added "${file.name}"`));
      } catch (e) {
        onError(e.message);
      } finally {
        setUploading(false);
      }
    };
    const chapterArg = script.chapter ? { chapter: script.chapter } : {};
    const op = (o, label) => onApply([{ ...o, ...chapterArg }], label);
    const step = scale >= 80 ? 1e3 : scale >= 30 ? 5e3 : 1e4;
    const ticks = [];
    for (let t = 0; t <= totalMs; t += step) ticks.push(t);
    const ruler = h(
      "div",
      { onClick: (e) => {
        const box = e.currentTarget.getBoundingClientRect();
        stopPlayer();
        clip.playRange(Math.max(0, (e.clientX - box.left) / scale * 1e3));
      }, style: { position: "relative", height: 20, cursor: "pointer", borderBottom: `0.5px solid ${T.border}` } },
      ticks.map((t) => h("div", { key: t, style: { position: "absolute", left: x(t), top: 0, bottom: 0, borderLeft: `0.5px solid ${T.border}`, paddingLeft: 3, fontSize: 10.5, color: T.tertiary } }, clock(t)))
    );
    const row = (key, label, content, header) => h(
      "div",
      { key, style: { display: "flex", height: ROW_H, borderBottom: `0.5px solid ${T.border}` } },
      h("div", { style: { width: LABEL_W, flexShrink: 0, position: "sticky", left: 0, zIndex: 2, background: "var(--dsw-alias-bg-layer-0, var(--background, #fff))", borderRight: `0.5px solid ${T.border}`, display: "flex", alignItems: "center", gap: 4, padding: "0 6px", fontSize: 12, overflow: "hidden" } }, label, header ?? null),
      h("div", { style: { position: "relative", width: contentW, flexShrink: 0 } }, content)
    );
    const block = ({ key, left, width, color, label, title, on, draggable, onMove, onTrimL, onTrimR, onClick }) => {
      const dx = dxOf(key);
      const dl = dxOf(key, "l");
      const dr = dxOf(key, "r");
      return h(
        "div",
        {
          key,
          title,
          "data-tl-block": key,
          onPointerDown: draggable ? (e) => startDrag(e, `${key}:move`, onMove, onClick) : void 0,
          onClick: draggable ? void 0 : onClick,
          style: { position: "absolute", top: 3, height: ROW_H - 6, left: left + dx + dl, width: Math.max(4, width - dl + dr), borderRadius: 4, background: color, opacity: on ? 1 : 0.78, outline: on ? `2px solid ${T.text}` : "none", outlineOffset: -1, color: "#fff", fontSize: 11, lineHeight: `${ROW_H - 6}px`, padding: "0 5px", boxSizing: "border-box", overflow: "hidden", whiteSpace: "nowrap", cursor: draggable ? "grab" : "pointer", userSelect: "none", touchAction: "none" }
        },
        onTrimL ? h("div", { onPointerDown: (e) => startDrag(e, `${key}:l`, onTrimL), style: { position: "absolute", left: 0, top: 0, bottom: 0, width: 6, cursor: "ew-resize", background: "rgba(255,255,255,0.35)" } }) : null,
        label,
        onTrimR ? h("div", { onPointerDown: (e) => startDrag(e, `${key}:r`, onTrimR), style: { position: "absolute", right: 0, top: 0, bottom: 0, width: 6, cursor: "ew-resize", background: "rgba(255,255,255,0.35)" } }) : null
      );
    };
    const sel = new Set(selected);
    const voiceRows = roles.map((role) => row(`v:${role}`, h("span", { style: { color: colorOf(role), fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis" } }, role), lines.filter((l) => l.role === role && l.startMs !== void 0).map((l) => block({
      key: `line:${l.id}`,
      left: x(l.startMs),
      width: x(l.endMs - l.startMs),
      color: l.overflowMs > 120 ? "#e5534b" : colorOf(role) === T.secondary ? "#8b8f96" : colorOf(role),
      label: l.text,
      title: `${l.id} ${l.text}${script.timed ? L("（拖动改时间）", " (drag to move)") : ""}`,
      on: sel.has(l.id),
      draggable: script.timed && Boolean(l.slot),
      onMove: (d) => op({ op: "slot", id: l.id, startMs: Math.max(0, l.slot.startMs + d), endMs: Math.max(0, l.slot.startMs + d) + (l.slot.endMs - l.slot.startMs) }, L(`${l.id} 挪到 ${clock(l.slot.startMs + d)}`, `Move ${l.id}`)),
      onClick: () => {
        onSelect([l.id]);
        stopPlayer();
        clip.playRange(l.startMs, l.endMs);
      }
    }))));
    const trackRows = tracks.map((t) => row(
      `t:${t.id}`,
      h("span", { title: t.name, style: { color: KIND_COLOR[t.kind] ?? T.text, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: 1, opacity: t.muted ? 0.5 : 1 } }, t.name),
      t.clips.map((c) => {
        const m = materials.get(c.material);
        const len = lenOf(c);
        const key = `clip:${c.id}`;
        return block({
          key,
          left: x(c.startMs),
          width: x(len),
          color: t.muted || c.muted ? "#8b8f96" : KIND_COLOR[t.kind] ?? "#0e9f9f",
          label: `${m?.name ?? "?"}${c.gainDb ? ` ${c.gainDb > 0 ? "+" : ""}${c.gainDb}dB` : ""}`,
          title: L(`${m?.name}：拖动挪位置，拖两头裁剪`, `${m?.name}: drag to move, drag edges to trim`),
          on: pickedClip === c.id,
          draggable: true,
          onClick: () => setPickedClip(pickedClip === c.id ? null : c.id),
          onMove: (d) => op({ op: "clipSet", clip: c.id, startMs: Math.max(0, c.startMs + d) }, L(`挪「${m?.name}」`, `Move "${m?.name}"`)),
          onTrimL: (d) => {
            const inMs = Math.max(0, Math.min((c.outMs ?? m.durationMs) - 100, (c.inMs ?? 0) + d));
            const moved = inMs - (c.inMs ?? 0);
            return op({ op: "clipSet", clip: c.id, inMs, startMs: Math.max(0, c.startMs + moved) }, L(`裁「${m?.name}」开头`, "Trim start"));
          },
          onTrimR: (d) => op({ op: "clipSet", clip: c.id, outMs: Math.min(m.durationMs, Math.max((c.inMs ?? 0) + 100, (c.outMs ?? m.durationMs) + d)) }, L(`裁「${m?.name}」结尾`, "Trim end"))
        });
      })
    ));
    const playhead = h("div", { style: { position: "absolute", top: 0, bottom: 0, left: LABEL_W + x(clip.positionMs || 0), width: 1.5, background: "#e5534b", pointerEvents: "none", zIndex: 3 } });
    const picked = pickedClip ? tracks.flatMap((t) => t.clips.map((c) => ({ t, c }))).find((p) => p.c.id === pickedClip) : null;
    const inspector = picked ? h(ClipInspector, { key: picked.c.id, track: picked.t, clip: picked.c, material: materials.get(picked.c.material), busy, position: clip.positionMs, op, onClose: () => setPickedClip(null) }) : null;
    return h(
      "div",
      { "data-work-timeline": "", ref: boxRef, style: { border: `0.5px solid ${T.border}`, borderRadius: 10, marginBottom: 10 } },
      h(
        "div",
        { style: { display: "flex", alignItems: "center", gap: 8, padding: "6px 10px", borderBottom: `0.5px solid ${T.border}`, flexWrap: "wrap" } },
        h("span", { style: { ...S.title, marginBottom: 0 } }, L("时间轴", "Timeline")),
        h(
          "label",
          { style: { display: "flex", alignItems: "center", gap: 4, fontSize: 11.5, color: T.secondary } },
          L("缩放", "Zoom"),
          h("input", { type: "range", min: 15, max: 300, step: 5, value: scale, onChange: (e) => setPps(Number(e.target.value)), style: { width: 110 } })
        ),
        !script.timed ? h("button", { type: "button", disabled: Boolean(busy) || !script.totalMs, title: L("把现在每句的位置钉住，之后可以拖句子、挪时间", "Pin every line where it is so lines can be dragged"), onClick: () => op({ op: "pinAll" }, L("钉住时间", "Pin timing")), style: small() }, L("钉住时间，句子也能拖", "Pin timing to drag lines")) : null,
        h("div", { style: { flex: 1 } }),
        h(
          "label",
          { style: { fontSize: 11.5, color: T.secondary, display: "flex", alignItems: "center", gap: 4 } },
          L("人声", "Voice"),
          h(
            "select",
            { value: String(script.voiceGainDb ?? 0), disabled: Boolean(busy), onChange: (e) => op({ op: "voiceGain", gainDb: Number(e.target.value) }, L(`人声 ${e.target.value}dB`, `Voice ${e.target.value}dB`)), style: { ...S.input, width: "auto", height: 24, fontSize: 12 } },
            [-12, -9, -6, -3, 0, 3, 6].map((v) => h("option", { key: v, value: String(v) }, `${v > 0 ? "+" : ""}${v} dB`))
          )
        ),
        h(
          "select",
          { "aria-label": L("素材类型", "Material kind"), value: kind, onChange: (e) => setKind(e.target.value), style: { ...S.input, width: "auto", height: 24, fontSize: 12 } },
          Object.entries(KIND_LABEL()).map(([k, v]) => h("option", { key: k, value: k }, v))
        ),
        h(
          "label",
          { "data-tl-import": "", style: { ...small(), display: "inline-flex", alignItems: "center", ...uploading || busy ? { opacity: 0.5, pointerEvents: "none" } : {} } },
          uploading ? L("导入中…", "Importing…") : L("+ 导入音频（放在播放头）", "+ Import audio at playhead"),
          h("input", { type: "file", accept: "audio/*", style: { display: "none" }, onChange: (e) => {
            importFile(e.target.files?.[0]);
            e.target.value = "";
          } })
        )
      ),
      h(
        "div",
        { style: { overflowX: "auto", position: "relative" } },
        h(
          "div",
          { style: { position: "relative", width: LABEL_W + contentW } },
          h("div", { style: { display: "flex" } }, h("div", { style: { width: LABEL_W, flexShrink: 0, position: "sticky", left: 0, zIndex: 2, background: "var(--dsw-alias-bg-layer-0, var(--background, #fff))", borderBottom: `0.5px solid ${T.border}`, borderRight: `0.5px solid ${T.border}` } }), h("div", { style: { width: contentW } }, ruler)),
          voiceRows,
          trackRows,
          playhead
        )
      ),
      tracks.length ? h(
        "div",
        { style: { display: "flex", gap: 6, flexWrap: "wrap", padding: "6px 10px", borderTop: `0.5px solid ${T.border}` } },
        tracks.map((t) => h(TrackControls, { key: t.id, track: t, busy, op }))
      ) : h("div", { style: { fontSize: 11.5, color: T.tertiary, padding: "6px 10px" } }, L("还没有素材轨：选类型，点「导入音频」，会放在播放头的位置。音乐默认在人声说话时自动压低。", "No material tracks yet: pick a kind and import audio; it lands at the playhead. Music ducks under the voice by default.")),
      inspector
    );
  }
  function TrackControls({ track, busy, op }) {
    return h(
      "div",
      { "data-tl-track": track.id, style: { display: "flex", alignItems: "center", gap: 5, fontSize: 12, padding: "3px 8px", borderRadius: 8, background: T.layer } },
      h("span", { style: { color: KIND_COLOR[track.kind], fontWeight: 600 } }, track.name),
      h(
        "select",
        { value: String(track.gainDb ?? 0), disabled: Boolean(busy), onChange: (e) => op({ op: "trackSet", track: track.id, gainDb: Number(e.target.value) }, L(`${track.name} ${e.target.value}dB`, `${track.name} ${e.target.value}dB`)), style: { ...S.input, width: "auto", height: 22, fontSize: 11.5 } },
        [-24, -18, -12, -9, -6, -3, 0, 3, 6].map((v) => h("option", { key: v, value: String(v) }, `${v > 0 ? "+" : ""}${v} dB`))
      ),
      h("label", { style: { display: "flex", alignItems: "center", gap: 2 } }, h("input", { type: "checkbox", checked: Boolean(track.duck), disabled: Boolean(busy), onChange: (e) => op({ op: "trackSet", track: track.id, duck: e.target.checked }, e.target.checked ? L(`${track.name}人声时压低`, "Duck under voice") : L(`${track.name}不再压低`, "No ducking")) }), L("人声时压低", "Duck")),
      h("label", { style: { display: "flex", alignItems: "center", gap: 2 } }, h("input", { type: "checkbox", checked: Boolean(track.muted), disabled: Boolean(busy), onChange: (e) => op({ op: "trackSet", track: track.id, muted: e.target.checked }, e.target.checked ? L(`${track.name}静音`, "Mute") : L(`${track.name}取消静音`, "Unmute")) }), L("静音", "Mute")),
      h("button", { type: "button", disabled: Boolean(busy), "aria-label": L("删掉这条轨", "Delete track"), onClick: () => op({ op: "trackDelete", track: track.id }, L(`删掉${track.name}`, `Delete ${track.name}`)), style: { ...small(), height: 20, padding: "0 6px" } }, "×")
    );
  }
  function ClipInspector({ track, clip, material, busy, position, op, onClose }) {
    const [gain, setGain] = useState(clip.gainDb ?? 0);
    const [fadeIn, setFadeIn] = useState((clip.fadeInMs ?? 0) / 1e3);
    const [fadeOut, setFadeOut] = useState((clip.fadeOutMs ?? 0) / 1e3);
    const name2 = material?.name ?? "?";
    const len = ((clip.outMs ?? material?.durationMs ?? 0) - (clip.inMs ?? 0)) / 1e3;
    const num = { ...S.input, width: 60, height: 24, fontSize: 12 };
    return h(
      "div",
      { "data-tl-inspector": clip.id, style: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", padding: "8px 10px", borderTop: `0.5px solid ${T.border}`, fontSize: 12 } },
      h("span", { style: { fontWeight: 600 } }, name2),
      h("span", { style: { color: T.tertiary } }, `${track.name} · ${clock(clip.startMs)} · ${len.toFixed(1)}s`),
      h(
        "label",
        { style: { display: "flex", alignItems: "center", gap: 4 } },
        L("音量", "Gain"),
        h("input", { type: "range", min: -40, max: 12, step: 1, value: gain, onChange: (e) => setGain(Number(e.target.value)), onPointerUp: () => gain !== (clip.gainDb ?? 0) && op({ op: "clipSet", clip: clip.id, gainDb: gain }, L(`「${name2}」${gain}dB`, `Gain ${gain}dB`)), style: { width: 100 } }),
        h("span", { style: { width: 44 } }, `${gain > 0 ? "+" : ""}${gain} dB`)
      ),
      h(
        "label",
        { style: { display: "flex", alignItems: "center", gap: 4 } },
        L("淡入", "Fade in"),
        h("input", { type: "number", min: 0, max: 20, step: 0.5, value: fadeIn, onChange: (e) => setFadeIn(Number(e.target.value)), onBlur: () => Math.round(fadeIn * 1e3) !== (clip.fadeInMs ?? 0) && op({ op: "clipSet", clip: clip.id, fadeInMs: Math.round(fadeIn * 1e3) }, L(`「${name2}」淡入 ${fadeIn} 秒`, `Fade in ${fadeIn}s`)), style: num }),
        L("秒", "s")
      ),
      h(
        "label",
        { style: { display: "flex", alignItems: "center", gap: 4 } },
        L("淡出", "Fade out"),
        h("input", { type: "number", min: 0, max: 20, step: 0.5, value: fadeOut, onChange: (e) => setFadeOut(Number(e.target.value)), onBlur: () => Math.round(fadeOut * 1e3) !== (clip.fadeOutMs ?? 0) && op({ op: "clipSet", clip: clip.id, fadeOutMs: Math.round(fadeOut * 1e3) }, L(`「${name2}」淡出 ${fadeOut} 秒`, `Fade out ${fadeOut}s`)), style: num }),
        L("秒", "s")
      ),
      h("button", { type: "button", disabled: Boolean(busy), onClick: () => op({ op: "clipSet", clip: clip.id, muted: !clip.muted }, clip.muted ? L(`「${name2}」取消静音`, "Unmute") : L(`「${name2}」静音`, "Mute")), style: small() }, clip.muted ? L("取消静音", "Unmute") : L("静音", "Mute")),
      h("button", { type: "button", disabled: Boolean(busy), title: L("同一段素材在播放头再放一份", "Another copy at the playhead"), onClick: () => op({ op: "clipAdd", material: clip.material, track: track.id, startMs: snap(position || 0), inMs: clip.inMs, outMs: clip.outMs, gainDb: clip.gainDb, fadeInMs: clip.fadeInMs, fadeOutMs: clip.fadeOutMs }, L(`在 ${clock(position || 0)} 再放一段「${name2}」`, "Duplicate at playhead")), style: small() }, L("复制到播放头", "Copy to playhead")),
      h("button", { type: "button", disabled: Boolean(busy), onClick: () => {
        op({ op: "clipDelete", clip: clip.id }, L(`删掉「${name2}」`, `Delete "${name2}"`));
        onClose();
      }, style: { ...small(), color: T.danger } }, L("删掉", "Delete")),
      h("div", { style: { flex: 1 } }),
      h("button", { type: "button", onClick: onClose, style: small() }, "×")
    );
  }

  // src/client/studio/work.js
  var ROLE_COLORS = ["#3b82f6", "#d9822b", "#2ea043", "#a371f7", "#db61a2", "#0e9f9f", "#bf8700", "#e5534b"];
  var WAVE = "#8b8f96";
  var NARRATOR = "旁白";
  var POLL_MS = 2e3;
  var ratioOf = (speed) => `${String(speed ?? "").split("×")[1] ?? 1}×`;
  var slotText = (slot) => {
    const [a] = String(slot).split("-").map(Number);
    return Number.isFinite(a) ? clock(a) : "";
  };
  var SUGGEST = (n) => n ? [
    L("给选中的句子换个声音，给我 3 个方案", "Try 3 different voices for the selected lines"),
    L("选中的这几句读得更有感情一点", "Make the selected lines more expressive"),
    L("检查选中句子里有没有读错的字", "Check the selected lines for misreadings")
  ] : [
    L("每个角色的声音再区分开一点，给我几个方案", "Make the characters sound more distinct; give me options"),
    L("把全部旁白换成更沉稳的男声", "Change all narration to a calmer male voice"),
    L("整体语速慢一点", "Slow everything down a little")
  ];
  function WorkPage(props) {
    usePlayer();
    const { id, onBack } = props;
    const [data, setData] = useState(null);
    const [chapter, setChapter] = useState(props.initialChapter ?? "");
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");
    const [selected, setSelected] = useState(Array.isArray(props.initialSelected) ? props.initialSelected : []);
    const [anchor, setAnchor] = useState(null);
    const [filter, setFilter] = useState({ role: "", text: "", stale: false });
    const [busy, setBusy] = useState("");
    const [confirm, setConfirm] = useState(null);
    const [check, setCheck] = useState(null);
    const [checking, setChecking] = useState(false);
    const [showTimeline, setShowTimeline] = useState(null);
    const rev = useRef(-1);
    const ask = useAskAI(props);
    const chat = useAddToChat(props);
    const load = async (ch = chapter) => {
      try {
        const r = await api("studioWork", { id, chapter: ch }, 6e4);
        rev.current = r.rev;
        setData(r);
        setError("");
        return r;
      } catch (e) {
        setError(e.message);
        return null;
      }
    };
    useEffect(() => {
      load(chapter);
    }, [id, chapter]);
    const runCheck = async () => {
      setChecking(true);
      try {
        setCheck(await api("studioCheck", { id }, 12e4));
      } catch (e) {
        setError(e.message);
      } finally {
        setChecking(false);
      }
    };
    useEffect(() => {
      runCheck();
    }, [id]);
    useEffect(() => {
      let alive = true;
      const tick = async () => {
        if (!alive) return;
        if (document.visibilityState === "visible" && !busy) {
          const r = await api("studioRev", { id }).catch(() => null);
          if (alive && r && r.rev !== rev.current && rev.current !== -1) {
            const before = data?.proposals?.length ?? 0;
            const next = await load();
            if (next && next.proposals.length > before) {
              setNotice(L("AI 交来一份改动单，在右边试听后决定收不收", "The AI handed in a change sheet; listen on the right and decide"));
            }
          }
        }
        if (alive) setTimeout(tick, POLL_MS);
      };
      const t = setTimeout(tick, POLL_MS);
      return () => {
        alive = false;
        clearTimeout(t);
      };
    }, [id, chapter, busy, data?.proposals?.length]);
    const script = data?.script;
    const clip = useClip(script?.audio ? { work: id, file: script.audio } : null, script?.builtAt);
    const markRef = useRef(null);
    useEffect(() => {
      const onKey = (e) => {
        const tag = e.target?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || e.target?.isContentEditable || e.metaKey || e.ctrlKey || e.altKey) return;
        if (e.key === " " && clip.ready) {
          e.preventDefault();
          stopPlayer();
          clip.toggle();
        }
        if ((e.key === "m" || e.key === "M") && markRef.current) {
          e.preventDefault();
          markRef.current();
        }
      };
      window.addEventListener("keydown", onKey);
      return () => window.removeEventListener("keydown", onKey);
    });
    const sessionId = props.sessionId ? String(props.sessionId) : "";
    const focusKey = data ? `${data.work.id}|${script?.chapter ?? ""}|${selected.join(",")}` : "";
    useEffect(() => {
      if (!sessionId || !data) return void 0;
      const t = setTimeout(() => {
        api("studioFocus", { sessionId, work: data.work.id, title: data.work.title, kind: data.work.kind, chapter: data.work.kind === "book" ? script?.chapter : null, selected, lines: (script?.lines ?? []).filter((l) => selected.includes(l.id)).slice(0, 12).map((l) => ({ id: l.id, role: l.role, text: l.text })) }).catch(() => {
        });
      }, 250);
      return () => clearTimeout(t);
    }, [sessionId, focusKey]);
    if (error && !data) return h("div", null, h("button", { type: "button", onClick: onBack, style: small() }, L("← 全部作品", "← All work")), h(Message, { error }));
    if (!data) return h("div", { style: S.muted }, L("打开作品…", "Opening…"));
    const { work, plan } = data;
    const lines = script.lines;
    const roles = [...new Set(lines.map((l) => l.role))];
    const colorOf = (role) => role === NARRATOR ? T.secondary : ROLE_COLORS[Math.max(0, roles.filter((r) => r !== NARRATOR).indexOf(role)) % ROLE_COLORS.length];
    const shown = lines.filter((l) => (!filter.role || l.role === filter.role) && (!filter.text || l.text.includes(filter.text)) && (!filter.stale || l.stale));
    const nowLine = clip.playing ? lines.find((l) => l.startMs !== void 0 && clip.positionMs >= l.startMs && clip.positionMs < l.endMs) : null;
    const sel = new Set(selected);
    const marks = data.marks ?? [];
    const marked = new Map(marks.map((m) => [m.line, m]));
    const markHere = async () => {
      const at = clip.positionMs;
      const line = nowLine ?? lines.find((l) => l.startMs !== void 0 && at >= l.startMs && at < l.endMs) ?? (selected.length === 1 ? lines.find((l) => l.id === selected[0]) : null);
      if (!line) return setNotice(L("先放一下，或者选一句，再标", "Play or select a line first"));
      try {
        const r = await api("studioMark", { id, line: line.id, atMs: at });
        rev.current = r.rev;
        setData((d) => ({ ...d, marks: r.marks }));
        setNotice(L(`标了 ${line.id}：可以在右边写几个字说哪里不好，也可以不写`, `Marked ${line.id}`));
      } catch (e) {
        setError(e.message);
      }
      return void 0;
    };
    markRef.current = markHere;
    const pick = (line, e) => {
      if (e.shiftKey && anchor) {
        const ids = shown.map((l) => l.id);
        const [a, b] = [ids.indexOf(anchor), ids.indexOf(line.id)].sort((x, y) => x - y);
        setSelected([.../* @__PURE__ */ new Set([...selected, ...ids.slice(a, b + 1)])]);
      } else if (e.metaKey || e.ctrlKey) {
        setSelected(sel.has(line.id) ? selected.filter((x) => x !== line.id) : [...selected, line.id]);
        setAnchor(line.id);
      } else {
        setSelected(sel.has(line.id) && selected.length === 1 ? [] : [line.id]);
        setAnchor(line.id);
      }
    };
    const apply2 = async (ops, label) => {
      setBusy("apply");
      setError("");
      try {
        const r = await api("studioApply", { id, ops, label }, 6e5);
        afterChange(r, label);
      } catch (e) {
        setError(e.message);
      } finally {
        setBusy("");
      }
    };
    const afterChange = async (r, label) => {
      const ex = r.export ?? {};
      setNotice([label, ex.built ? L("已重新合成", "re-rendered") : ex.needConfirm ? L(`导出要花约 ${ex.paidChars} 字，点「导出」确认`, `export needs ~${ex.paidChars} paid characters`) : ex.error ?? ""].filter(Boolean).join(" · "));
      await load();
      runCheck();
    };
    const doExport = async (confirmed = false) => {
      setBusy("export");
      setError("");
      setConfirm(null);
      try {
        const r = await api("studioExport", { id, confirmed }, 9e5);
        if (r.needConfirm) return setConfirm(r);
        runCheck();
        setNotice(r.exported ? L(`导出好了${r.chars ? `，花了 ${r.chars} 字` : ""}`, `Exported${r.chars ? `, ${r.chars} characters used` : ""}`) : L("没有要导出的", "Nothing to export"));
        await load();
      } catch (e) {
        setError(e.message);
      } finally {
        setBusy("");
      }
      return void 0;
    };
    const send = async (text, only = null) => {
      if (!text.trim()) return;
      const picked = only ? only : selected.length ? lines.filter((l) => sel.has(l.id)) : [];
      const msg = [
        L(`【声音工作台】《${work.title}》（编号 ${work.id}${work.kind === "book" ? `，${script.chapter} ${script.title}` : ""}）`, `[Voice Studio] "${work.title}" (id ${work.id}${work.kind === "book" ? `, ${script.chapter}` : ""})`),
        picked.length ? L(`句子：${picked.slice(0, 120).map((l) => l.id).join("、")}${picked.length <= 6 ? `
${picked.map((l) => `${l.id} 〈${l.role}〉${l.text}`).join("\n")}` : ""}`, `Lines: ${picked.slice(0, 120).map((l) => l.id).join(", ")}`) : null,
        `${L("要求：", "Request: ")}${text.trim()}`
      ].filter(Boolean).join("\n");
      const r = await ask(msg);
      setNotice(ASK_NOTE[r]());
    };
    const pending = plan.pending;
    const header = h(
      "div",
      { style: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 8 } },
      h("button", { type: "button", onClick: () => {
        stopPlayer();
        clip.stop();
        onBack();
      }, style: small() }, L("← 全部作品", "← All work")),
      h("div", { style: { fontSize: 15.5, fontWeight: 650 } }, work.kind === "book" ? L(`《${work.title}》`, work.title) : work.title),
      work.kind === "book" ? h(
        "select",
        { "aria-label": L("章节", "Chapter"), value: script.chapter, onChange: (e) => {
          setSelected([]);
          setChapter(e.target.value);
        }, style: { ...S.input, width: "auto", height: 26, fontSize: 12.5 } },
        script.chapters.map((c) => h("option", { key: c.id, value: c.id }, `${c.title}${c.built ? "" : L("（未导出）", " (not exported)")}`))
      ) : null,
      h("span", { style: { fontSize: 12, color: T.secondary } }, [L(`${lines.length} 句`, `${lines.length} lines`), script.totalMs ? clock(script.totalMs) : ""].filter(Boolean).join(" · ")),
      script.timed ? h("span", { title: L("每句钉在字幕时间上；读不完的导出时自动加快一点（最多 1.3 倍），还超的标红", "Each line is pinned to its cue time"), style: { fontSize: 11.5, padding: "1px 7px", borderRadius: 8, background: T.layer, color: T.secondary } }, L("按字幕时间", "Subtitle timing")) : null,
      h("div", { style: { flex: 1 } }),
      h(
        "button",
        { type: "button", "data-work-export": "", disabled: Boolean(busy) || !pending, onClick: () => doExport(false), style: { ...pending ? S.primary : S.button, ...!pending ? { opacity: 0.5 } : {} } },
        busy === "export" ? L("导出中…", "Exporting…") : pending ? L(`导出改动${plan.paidChars ? `（约 ${plan.paidChars} 字）` : ""}`, `Export changes${plan.paidChars ? ` (~${plan.paidChars})` : ""}`) : L("已是最新", "Up to date")
      ),
      h("button", { type: "button", onClick: () => chat.add(L(`作品《${work.title}》（作品编号 ${work.id}）目录 ${work.dir}${script.audio ? `
音频 ${script.audio}` : ""}`, `Work "${work.title}" (id ${work.id}) folder ${work.dir}${script.audio ? `
Audio ${script.audio}` : ""}`)), style: S.button }, L("添加到对话", "Add to chat")),
      h("button", { type: "button", onClick: () => copyText(work.dir).then((ok) => ok && setNotice(L("已复制目录", "Folder copied"))), style: S.button }, L("复制目录", "Copy folder"))
    );
    const timelineOpen = showTimeline ?? Boolean(script.timed || script.tracks?.length);
    const playbar = h(
      "div",
      { "data-work-playbar": "", style: { display: "flex", alignItems: "center", gap: 8, padding: "6px 8px", borderRadius: 10, background: T.layer, marginBottom: 10 } },
      h("button", { type: "button", onClick: () => {
        stopPlayer();
        clip.toggle();
      }, disabled: !clip.ready, "aria-label": clip.playing ? L("暂停", "Pause") : L("播放", "Play"), style: { ...S.button, width: 32, padding: 0, background: "transparent" } }, !script.audio ? "—" : !clip.ready ? "…" : clip.playing ? "❚❚" : "▶"),
      h(
        "div",
        { style: { flex: 1, minWidth: 0 } },
        script.audio && clip.peaks ? h(
          "div",
          { style: { position: "relative" } },
          h(Waveform, { peaks: clip.peaks, height: 36, color: WAVE, positionMs: clip.positionMs, durationMs: clip.durationMs || script.totalMs, onSeek: (ms) => {
            stopPlayer();
            clip.playRange(ms);
          } }),
          lines.filter((l) => marked.has(l.id) && l.startMs !== void 0).map((l) => h("div", { key: l.id, title: marked.get(l.id).note || L("这里不好", "Marked"), style: { position: "absolute", top: -2, left: `${l.startMs / (clip.durationMs || script.totalMs || 1) * 100}%`, fontSize: 11, color: "#d9822b", pointerEvents: "none" } }, "⚑"))
        ) : h("div", { style: { fontSize: 12, color: T.tertiary, lineHeight: "36px" } }, script.audio ? clip.error || L("读取音频…", "Loading audio…") : L("还没导出过：点「导出改动」合成一遍就能听", "Not exported yet: export once to listen"))
      ),
      h("span", { style: { fontSize: 12, color: T.secondary, fontVariantNumeric: "tabular-nums", minWidth: 76, textAlign: "right" } }, script.totalMs ? `${clock(clip.positionMs)} / ${clock(script.totalMs)}` : ""),
      h("button", { type: "button", "data-work-timeline-toggle": "", onClick: () => setShowTimeline(!timelineOpen), style: { ...small(), ...timelineOpen ? { borderColor: T.accent, color: T.accent } : {} } }, L("时间轴", "Timeline")),
      h("button", { type: "button", "data-work-mark": "", onClick: markHere, title: L("听到不对的地方按一下（快捷键 M）", "Press when something sounds wrong (M)"), style: { ...small(), color: "#d9822b", borderColor: "rgba(217,130,43,0.5)" } }, L("⚑ 这里不好", "⚑ Not right"))
    );
    const filterBar = h(
      "div",
      { style: { display: "flex", gap: 6, alignItems: "center", padding: "6px 8px", borderBottom: `0.5px solid ${T.border}`, flexWrap: "wrap" } },
      h(
        "select",
        { "aria-label": L("角色", "Role"), value: filter.role, onChange: (e) => setFilter({ ...filter, role: e.target.value }), style: { ...S.input, width: "auto", height: 26, fontSize: 12 } },
        h("option", { value: "" }, L("全部角色", "All roles")),
        roles.map((r) => h("option", { key: r, value: r }, r))
      ),
      h("input", { value: filter.text, onChange: (e) => setFilter({ ...filter, text: e.target.value }), placeholder: L("搜台词", "Search lines"), style: { ...S.input, width: 120, height: 26, fontSize: 12 } }),
      h("label", { style: { fontSize: 12, color: T.secondary, display: "flex", alignItems: "center", gap: 3 } }, h("input", { type: "checkbox", checked: filter.stale, onChange: (e) => setFilter({ ...filter, stale: e.target.checked }) }), L("只看没导出的", "Unexported only")),
      h("div", { style: { flex: 1 } }),
      h("button", { type: "button", onClick: () => setSelected(shown.map((l) => l.id)), style: { ...small(), height: 24 } }, L("全选这些", "Select these")),
      selected.length ? h("button", { type: "button", onClick: () => setSelected([]), style: { ...small(), height: 24 } }, L("取消选择", "Clear")) : null
    );
    const row = (l) => {
      const on = sel.has(l.id);
      const here = nowLine?.id === l.id;
      return h(
        "div",
        {
          key: l.id,
          "data-work-line": l.id,
          onClick: (e) => pick(l, e),
          style: { display: "flex", gap: 8, alignItems: "baseline", padding: "6px 10px", cursor: "pointer", userSelect: "none", borderBottom: `0.5px solid ${T.border}`, borderLeft: `3px solid ${on ? T.accent : here ? "#e5534b" : "transparent"}`, background: on ? "rgba(59,130,246,0.10)" : here ? T.layer : "transparent" }
        },
        h("span", { style: { width: 54, flexShrink: 0, fontSize: 12, color: colorOf(l.role), overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, l.role),
        h(
          "div",
          { style: { flex: 1, minWidth: 0 } },
          h("div", { style: { fontSize: 13.5, lineHeight: 1.65 } }, l.text),
          h(
            "div",
            { style: { fontSize: 11, color: T.tertiary, display: "flex", gap: 8, flexWrap: "wrap" } },
            l.slot ? h("span", { style: { fontVariantNumeric: "tabular-nums" } }, `${clock(l.slot.startMs)}–${clock(l.slot.endMs)}`) : null,
            h("span", null, l.voiceName),
            l.speedBoost && l.speedBoost !== 1 ? h("span", null, `${l.speedBoost}×`) : null,
            l.overflowMs > 120 ? h("span", { style: { color: "#e5534b" } }, L(`超 ${(l.overflowMs / 1e3).toFixed(1)} 秒`, `${(l.overflowMs / 1e3).toFixed(1)}s over`)) : null,
            l.lateMs > 300 ? h("span", { style: { color: "#d9822b" } }, L(`晚 ${(l.lateMs / 1e3).toFixed(1)} 秒`, `${(l.lateMs / 1e3).toFixed(1)}s late`)) : null,
            l.durationMs ? h("span", null, clock(l.durationMs)) : null,
            l.stale && script.builtAt ? h("span", { style: { color: "#d9822b" } }, L("改过，没导出", "changed, not exported")) : null,
            marked.has(l.id) ? h("span", { style: { color: "#d9822b" } }, `⚑ ${marked.get(l.id).note || L("这里不好", "marked")}`) : null,
            l.readings ? h("span", { title: l.readings }, L("有读音记录", "readings")) : null
          )
        ),
        l.startMs !== void 0 ? h("button", { type: "button", "aria-label": L("听这句", "Play line"), onClick: (e) => {
          e.stopPropagation();
          stopPlayer();
          clip.playRange(l.startMs, l.endMs);
        }, style: { ...small(), width: 26, padding: 0, height: 22, flexShrink: 0 } }, "▶") : null
      );
    };
    const scriptPane = h(
      "div",
      { "data-work-script": "", style: { border: `0.5px solid ${T.border}`, borderRadius: 10, overflow: "hidden" } },
      filterBar,
      h("div", { style: { maxHeight: "calc(100vh - 230px - var(--dsh-composer-height, 152px))", minHeight: 280, overflowY: "auto" } }, shown.length ? shown.map(row) : h("div", { style: { ...S.muted, padding: 12 } }, L("没有符合的句子", "No matching lines")))
    );
    const selChip = selected.length ? h("span", { style: { fontSize: 12, padding: "2px 8px", borderRadius: 10, background: "rgba(59,130,246,0.14)", color: T.accent } }, L(`已选 ${selected.length} 句`, `${selected.length} selected`)) : h("span", { style: { fontSize: 12, color: T.tertiary } }, L("没选句子：指整部作品。点句子选，Shift 连选，⌘ 多选", "Nothing selected: the whole work. Click, Shift or ⌘ to select"));
    const askBox = h(
      "div",
      { "data-work-ask": "", style: { border: `0.5px solid ${T.field}`, borderRadius: 12, padding: 10 } },
      h("div", { style: { marginBottom: 6 } }, selChip),
      h(
        "div",
        { style: { fontSize: 12.5, color: T.secondary, lineHeight: 1.6 } },
        selected.length ? L("在下面的输入框里说这几句要怎么改，AI 知道你选的是哪些。", "Say what to change in the chat box below; the AI knows which lines you picked.") : L("在下面的输入框里说要怎么改，比如「把全部阿明换成低一点的男声」。AI 知道你正在看这件作品。", "Say what to change in the chat box below. The AI knows which work you are looking at.")
      ),
      h("div", { style: { display: "flex", gap: 5, flexWrap: "wrap", marginTop: 8 } }, SUGGEST(selected.length).map((t) => h("button", { key: t, type: "button", "data-work-suggest": "", onClick: () => send(t), style: { ...small(), height: "auto", padding: "3px 8px", borderRadius: 12, whiteSpace: "normal", textAlign: "left", color: T.secondary } }, t))),
      selected.length ? h(QuickEdit, { lines: lines.filter((l) => sel.has(l.id)), roles, busy, timed: script.timed, onApply: apply2 }) : null
    );
    return h(
      "div",
      { "data-studio-work": work.kind },
      header,
      playbar,
      timelineOpen ? h(Timeline, { id, script, lines, roles, colorOf, clip, selected, onSelect: setSelected, busy, onApply: apply2, onError: setError, onNotice: (r, label) => afterChange(r, label) }) : null,
      h(
        "div",
        { style: { display: "grid", gridTemplateColumns: "minmax(0, 1.45fr) minmax(300px, 1fr)", gap: 14, alignItems: "start" } },
        scriptPane,
        h(
          "div",
          { style: { display: "flex", flexDirection: "column", gap: 10 } },
          askBox,
          h(Message, { error, notice: chat.note || notice }),
          confirm ? h(
            "div",
            { style: { ...S.muted, padding: "8px 10px", borderRadius: 8, background: T.layer } },
            L(`导出要花约 ${confirm.paidChars} 字收费额度，超过了确认阈值。`, `Exporting uses about ${confirm.paidChars} paid characters, over your threshold.`),
            h("button", { type: "button", onClick: () => doExport(true), style: { ...S.primary, height: 26, marginLeft: 6, background: T.danger } }, L("确认导出", "Export anyway"))
          ) : null,
          data.proposals.map((p) => h(Proposal, { key: p.id, id, proposal: p, lines, clip, onDone: afterChange, onError: setError, onDismissed: load })),
          h(MarksPanel, { id, marks, lines, clip, onChange: (next) => setData((d) => ({ ...d, marks: next })), onSend: (text, only) => send(text, only), onError: setError }),
          h(IssuesPanel, { check, checking, onRecheck: runCheck, onSelect: (ids) => setSelected(ids.filter((x) => lines.some((l) => l.id === x))), onSend: (issue) => send(issue.ask, issue.lines.map((x) => lines.find((l) => l.id === x) ?? { id: x, role: "", text: "" })), onExport: () => doExport(false) }),
          h(CastPanel, { lines, roles, colorOf, busy, onApply: apply2 }),
          h(History, { id, history: data.history, onDone: afterChange, onError: setError })
        )
      )
    );
  }
  function QuickEdit({ lines, roles, busy, timed, onApply }) {
    const [open, setOpen] = useState("");
    const [voice, setVoice] = useState("");
    const [role, setRole] = useState("");
    const ids = lines.map((l) => l.id);
    return h(
      "div",
      { style: { marginTop: 8, paddingTop: 8, borderTop: `0.5px solid ${T.border}` } },
      h(
        "div",
        { style: { display: "flex", gap: 5, flexWrap: "wrap", alignItems: "center" } },
        h("span", { style: { fontSize: 11.5, color: T.tertiary } }, L("自己改：", "Edit yourself:")),
        h("button", { type: "button", onClick: () => setOpen(open === "voice" ? "" : "voice"), style: small() }, L("换声音", "Voice")),
        h("button", { type: "button", onClick: () => setOpen(open === "role" ? "" : "role"), style: small() }, L("改角色", "Role")),
        lines.length === 1 ? h("button", { type: "button", onClick: () => setOpen(open === "text" ? "" : "text"), style: small() }, L("改字", "Text")) : null,
        timed ? h("button", { type: "button", onClick: () => setOpen(open === "time" ? "" : "time"), style: small() }, L("时间和快慢", "Timing")) : null,
        h("button", { type: "button", disabled: Boolean(busy), onClick: () => onApply([{ op: "delete", select: { ids } }], L(`删掉 ${ids.length} 句`, `Delete ${ids.length} lines`)), style: { ...small(), color: T.danger } }, L("删掉", "Delete"))
      ),
      open === "voice" ? h(
        "div",
        { style: { marginTop: 8 } },
        h(VoicePicker, { value: voice, onChange: setVoice, compact: true }),
        h(
          "div",
          { style: { display: "flex", gap: 6, marginTop: 6 } },
          h("button", { type: "button", disabled: !voice || Boolean(busy), onClick: () => onApply([{ op: "voice", select: { ids }, voice }], L(`${ids.length} 句换声音`, `New voice for ${ids.length} lines`)), style: S.primary }, L("用这个", "Use it")),
          h("button", { type: "button", disabled: Boolean(busy), onClick: () => onApply([{ op: "voice", select: { ids }, voice: null }], L(`${ids.length} 句恢复跟角色`, `${ids.length} lines follow their role`)), style: small() }, L("恢复跟角色", "Follow role"))
        )
      ) : null,
      open === "role" ? h(
        "div",
        { style: { display: "flex", gap: 6, marginTop: 8 } },
        h("input", { value: role, list: "work-roles", onChange: (e) => setRole(e.target.value), placeholder: NARRATOR, style: { ...S.input, flex: 1, height: 28 } }),
        h("datalist", { id: "work-roles" }, roles.map((r) => h("option", { key: r, value: r }))),
        h("button", { type: "button", disabled: Boolean(busy), onClick: () => onApply([{ op: "role", select: { ids }, role: role || NARRATOR }], L(`${ids.length} 句改成「${role || NARRATOR}」说`, `${ids.length} lines to ${role || NARRATOR}`)), style: S.primary }, L("改", "Apply"))
      ) : null,
      open === "text" && lines.length === 1 ? h(TextEdit, { line: lines[0], busy, onApply }) : null,
      open === "time" ? h(
        "div",
        { style: { display: "flex", gap: 5, flexWrap: "wrap", alignItems: "center", marginTop: 8 } },
        h("span", { style: { fontSize: 11.5, color: T.secondary } }, L("挪：", "Move:")),
        [-500, -200, 200, 500].map((ms) => h("button", { key: ms, type: "button", disabled: Boolean(busy), onClick: () => onApply([{ op: "shift", select: { ids }, ms }], L(`${ids.length} 句${ms > 0 ? "往后" : "往前"}挪 ${Math.abs(ms) / 1e3} 秒`, `Move ${ids.length} lines ${ms}ms`)), style: { ...small(), height: 24 } }, `${ms > 0 ? "+" : ""}${ms / 1e3}s`)),
        h("span", { style: { fontSize: 11.5, color: T.secondary, marginLeft: 6 } }, L("快慢：", "Speed:")),
        h(
          "select",
          { value: "", disabled: Boolean(busy), onChange: (e) => {
            const v = e.target.value;
            if (!v) return;
            onApply([{ op: "speedLine", select: { ids }, ratio: v === "auto" ? null : Number(v) }], v === "auto" ? L(`${ids.length} 句快慢交回自动`, "Auto speed") : L(`${ids.length} 句调到 ${v} 倍`, `Speed ${v}×`));
          }, style: { ...S.input, width: "auto", height: 24, fontSize: 12 } },
          h("option", { value: "" }, L("选…", "Pick…")),
          h("option", { value: "auto" }, L("自动", "Auto")),
          ["0.9", "1", "1.1", "1.2", "1.3", "1.4", "1.5"].map((v) => h("option", { key: v, value: v }, `${v}×`))
        )
      ) : null
    );
  }
  function TextEdit({ line, busy, onApply }) {
    const [text, setText] = useState(line.text);
    return h(
      "div",
      { style: { marginTop: 8 } },
      h("textarea", { value: text, rows: 3, onChange: (e) => setText(e.target.value), style: { ...S.input, height: "auto", padding: "6px 8px", lineHeight: 1.6 } }),
      h("button", { type: "button", disabled: Boolean(busy) || !text.trim() || text === line.text, onClick: () => onApply([{ op: "text", id: line.id, text }], L(`改 ${line.id} 的字`, `Edit ${line.id}`)), style: { ...S.primary, marginTop: 6 } }, L("改", "Apply"))
    );
  }
  function Proposal({ id, proposal, lines, clip, onDone, onError, onDismissed }) {
    usePlayer();
    const [variant, setVariant] = useState(0);
    const [skip, setSkip] = useState([]);
    const [busy, setBusy] = useState(false);
    const [cycling, setCycling] = useState(null);
    const cycleStop = useRef(false);
    const v = proposal.variants[variant];
    const cycle = async (lineIdToPlay) => {
      if (cycling) {
        cycleStop.current = true;
        stopPlayer();
        return;
      }
      cycleStop.current = false;
      clip.stop();
      for (const x of proposal.variants) {
        const c = x.changes.find((y) => y.id === lineIdToPlay);
        if (!c?.after || cycleStop.current) continue;
        setCycling({ line: lineIdToPlay, variant: x.index });
        try {
          await play(`cycle:${proposal.id}:${x.index}:${lineIdToPlay}`, { code: c.after.voice, text: c.after.text });
          await untilStopped();
        } catch (e) {
          onError(e.message);
          break;
        }
      }
      setCycling(null);
    };
    const byId = new Map(lines.map((l) => [l.id, l]));
    const accept = async () => {
      setBusy(true);
      try {
        const only = skip.length && !v.global ? v.changes.map((c) => c.id).filter((x) => !skip.includes(x)) : void 0;
        const r = await api("studioAccept", { id, proposal: proposal.id, variant, only }, 9e5);
        stopPlayer();
        onDone(r, L(`已收下「${proposal.title}${proposal.variants.length > 1 ? `：${v.label}` : ""}」`, `Accepted "${proposal.title}"`));
      } catch (e) {
        onError(e.message);
      } finally {
        setBusy(false);
      }
    };
    const dismiss = async () => {
      await api("studioDismiss", { id, proposal: proposal.id }).catch(() => {
      });
      onDismissed();
    };
    const changeRow = (c) => {
      const now = byId.get(c.id);
      const keyB = `ab:${proposal.id}:${variant}:${c.id}`;
      const off = skip.includes(c.id);
      const textChanged = c.before && c.after && c.before.text !== c.after.text;
      return h(
        "div",
        { key: c.id, "data-proposal-change": c.id, style: { padding: "6px 0", borderBottom: `0.5px solid ${T.border}`, opacity: off ? 0.45 : 1 } },
        h(
          "div",
          { style: { display: "flex", alignItems: "center", gap: 6 } },
          !v.global ? h("input", { type: "checkbox", checked: !off, "aria-label": L("收这一句", "Include"), onChange: () => setSkip(off ? skip.filter((x) => x !== c.id) : [...skip, c.id]) }) : null,
          h("span", { style: { fontSize: 11, color: T.tertiary, width: 46 } }, c.id),
          h(
            "span",
            { style: { fontSize: 12, flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } },
            c.after ? `${c.after.role} · ` : "",
            c.before?.voiceName !== c.after?.voiceName ? `${c.before?.voiceName ?? "—"} → ${c.after?.voiceName ?? L("删掉", "deleted")}` : c.after?.voiceName ?? "",
            c.what.includes("speed") && c.before && c.after ? ` · ${L("快慢", "speed")} ${ratioOf(c.before.speed)} → ${ratioOf(c.after.speed)}` : "",
            c.what.includes("slot") && c.before?.slot && c.after?.slot ? ` · ${L("时间", "time")} ${slotText(c.before.slot)} → ${slotText(c.after.slot)}` : ""
          ),
          h("button", { type: "button", title: L("原来的", "Before"), disabled: now?.startMs === void 0, onClick: () => {
            stopPlayer();
            clip.playRange(now.startMs, now.endMs);
          }, style: { ...small(), height: 22, padding: "0 7px" } }, "A"),
          proposal.variants.length > 1 && c.after ? h("button", { type: "button", "data-cycle": c.id, title: L("同一句，每个方案轮流听", "Hear every option for this line"), onClick: () => cycle(c.id), style: { ...small(), height: 22, padding: "0 7px", ...cycling?.line === c.id ? { borderColor: T.accent, color: T.accent } : {} } }, cycling?.line === c.id ? L("停", "Stop") : L("轮流听", "Compare")) : null,
          c.after ? h("button", { type: "button", title: L("改后的（试听）", "After (preview)"), onClick: () => {
            clip.stop();
            play(keyB, { code: c.after.voice, text: c.after.text }).catch((e) => onError(e.message));
          }, style: { ...small(), height: 22, padding: "0 7px", ...player.key === keyB ? { borderColor: T.accent, color: T.accent } : {} } }, player.key === keyB ? player.loading ? "…" : "■" : "B") : null
        ),
        h(
          "div",
          { style: { fontSize: 12.5, lineHeight: 1.6, marginLeft: v.global ? 0 : 22, color: T.secondary } },
          textChanged ? h("span", null, h("s", null, c.before.text), " → ", h("span", { style: { color: T.text } }, c.after.text)) : (c.after ?? c.before).text
        )
      );
    };
    return h(
      "div",
      { "data-proposal": proposal.id, style: { border: `1px solid ${T.accent}`, borderRadius: 12, padding: 10 } },
      h(
        "div",
        { style: { display: "flex", alignItems: "center", gap: 6 } },
        h("span", { style: { fontSize: 11, padding: "1px 6px", borderRadius: 8, background: "rgba(59,130,246,0.14)", color: T.accent } }, proposal.by === "ai" ? L("AI 的改动单", "From the AI") : L("改动单", "Change sheet")),
        h("div", { style: { fontSize: 13.5, fontWeight: 600, flex: 1, minWidth: 0 } }, proposal.title)
      ),
      proposal.note ? h("div", { style: { fontSize: 12, color: T.secondary, marginTop: 4 } }, proposal.note) : null,
      proposal.variants.length > 1 ? h(
        "div",
        { style: { display: "flex", gap: 4, flexWrap: "wrap", marginTop: 8 } },
        proposal.variants.map((x) => h("button", { key: x.index, type: "button", onClick: () => {
          setVariant(x.index);
          setSkip([]);
          if (!cycling) stopPlayer();
        }, style: { ...small(), ...variant === x.index ? { background: T.accent, color: "#fff", borderColor: T.accent } : {}, ...cycling?.variant === x.index ? { boxShadow: "0 0 0 2px rgba(217,130,43,0.8)" } : {} } }, `${x.index + 1}. ${x.label}${cycling?.variant === x.index ? " ♪" : ""}`))
      ) : null,
      h(
        "div",
        { style: { fontSize: 12, color: T.secondary, margin: "8px 0 4px" } },
        L(`改 ${v.changed} 句，重新合成 ${v.resynth} 句，${v.paidChars ? `约 ${v.paidChars} 字收费` : "免费"}`, `${v.changed} lines, ${v.resynth} re-rendered, ${v.paidChars ? `~${v.paidChars} paid characters` : "free"}`),
        h("span", { style: { color: T.tertiary } }, L(" · A 原来的，B 改后的", " · A before, B after"))
      ),
      h(
        "div",
        { style: { maxHeight: 260, overflowY: "auto" } },
        v.changes.slice(0, 60).map(changeRow),
        v.changes.length > 60 || v.more ? h("div", { style: { fontSize: 11.5, color: T.tertiary, padding: "6px 0" } }, L(`还有 ${v.changes.length - 60 + (v.more ?? 0)} 句同样的改动`, `${v.changes.length - 60 + (v.more ?? 0)} more`)) : null
      ),
      h(
        "div",
        { style: { display: "flex", gap: 6, marginTop: 8 } },
        h("button", { type: "button", "data-proposal-accept": "", disabled: busy, onClick: accept, style: S.primary }, busy ? L("收下中…", "Applying…") : skip.length ? L(`收下 ${v.changed - skip.length} 句`, `Accept ${v.changed - skip.length}`) : L("收下", "Accept")),
        h("button", { type: "button", disabled: busy, onClick: dismiss, style: S.button }, L("不要", "Dismiss"))
      )
    );
  }
  function CastPanel({ lines, roles, colorOf, busy, onApply }) {
    const [open, setOpen] = useState(null);
    const [voice, setVoice] = useState("");
    const stats = roles.map((r) => {
      const own = lines.filter((l) => l.role === r);
      const voices = [...new Set(own.map((l) => l.voiceName))];
      return { role: r, count: own.length, voices };
    });
    return h(
      "div",
      { "data-work-cast": "", style: { border: `0.5px solid ${T.border}`, borderRadius: 12, padding: "8px 10px" } },
      h("div", { style: { ...S.title, marginBottom: 4 } }, L("角色和声音", "Characters and voices")),
      stats.map((s) => h(
        "div",
        { key: s.role, style: { padding: "4px 0", borderBottom: `0.5px solid ${T.border}` } },
        h(
          "div",
          { style: { display: "flex", alignItems: "center", gap: 6 } },
          h("span", { style: { fontSize: 12.5, color: colorOf(s.role), fontWeight: 600 } }, s.role),
          h("span", { style: { fontSize: 11, color: T.tertiary } }, L(`${s.count} 句`, `${s.count}`)),
          h("span", { style: { flex: 1, fontSize: 12, color: T.secondary, textAlign: "right", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, s.voices.join("、")),
          h("button", { type: "button", onClick: () => {
            setOpen(open === s.role ? null : s.role);
            setVoice("");
          }, style: { ...small(), height: 22 } }, open === s.role ? L("收起", "Close") : L("换", "Change"))
        ),
        open === s.role ? h(
          "div",
          { style: { marginTop: 6 } },
          h(VoicePicker, { value: voice, onChange: setVoice, compact: true }),
          h("button", { type: "button", disabled: !voice || Boolean(busy), onClick: () => {
            onApply([{ op: "cast", role: s.role, voice }], L(`${s.role}换声音`, `New voice for ${s.role}`));
            setOpen(null);
          }, style: { ...S.primary, marginTop: 6 } }, L(`${s.role}都用这个`, `Use for ${s.role}`))
        ) : null
      )),
      h("div", { style: { fontSize: 11, color: T.tertiary, marginTop: 6 } }, L("单句另换过声音的，换角色声音时不受影响。", "Lines with their own voice keep it."))
    );
  }
  function History({ id, history, onDone, onError }) {
    const [busy, setBusy] = useState("");
    if (!history.length) return null;
    const undo = async (h0) => {
      setBusy(h0.id);
      try {
        const r = await api("studioUndo", { id, history: h0.id }, 9e5);
        onDone(r, L(`已撤销「${h0.label}」${r.undone.length > 1 ? `和它之后的 ${r.undone.length - 1} 步` : ""}`, `Undid "${h0.label}"`));
      } catch (e) {
        onError(e.message);
      } finally {
        setBusy("");
      }
    };
    return h(
      "div",
      { "data-work-history": "", style: { border: `0.5px solid ${T.border}`, borderRadius: 12, padding: "8px 10px" } },
      h("div", { style: { ...S.title, marginBottom: 4 } }, L("历史", "History")),
      history.slice(0, 12).map((x) => h(
        "div",
        { key: x.id, style: { display: "flex", alignItems: "center", gap: 6, padding: "3px 0", fontSize: 12, opacity: x.undone ? 0.45 : 1 } },
        h("span", { style: { fontSize: 10.5, padding: "0 5px", borderRadius: 6, background: T.layer, color: T.secondary } }, x.by === "ai" ? "AI" : L("我", "Me")),
        h("span", { style: { flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", textDecoration: x.undone ? "line-through" : "none" } }, x.label),
        h("span", { style: { fontSize: 11, color: T.tertiary } }, L(`${x.changed} 处`, `${x.changed}`)),
        !x.undone ? h("button", { type: "button", disabled: Boolean(busy), onClick: () => undo(x), style: { ...small(), height: 22 } }, busy === x.id ? "…" : L("撤销", "Undo")) : null
      ))
    );
  }
  function IssuesPanel({ check, checking, onRecheck, onSelect, onSend, onExport }) {
    const issues = check?.issues ?? [];
    const warn = issues.filter((i) => i.level === "warn").length;
    return h(
      "div",
      { "data-work-issues": "", style: { border: `0.5px solid ${warn ? "rgba(217,130,43,0.6)" : T.border}`, borderRadius: 12, padding: "8px 10px" } },
      h(
        "div",
        { style: { display: "flex", alignItems: "center", gap: 6, marginBottom: issues.length ? 4 : 0 } },
        h("div", { style: { ...S.title, marginBottom: 0 } }, L("体检", "Check")),
        h("span", { style: { fontSize: 12, color: warn ? "#d9822b" : T.ok } }, checking ? L("查着…", "Checking…") : !check ? "" : issues.length ? L(`${issues.length} 个问题`, `${issues.length} issues`) : L("没发现问题", "All good")),
        h("div", { style: { flex: 1 } }),
        h("button", { type: "button", disabled: checking, onClick: onRecheck, style: { ...small(), height: 22 } }, L("重新查", "Recheck"))
      ),
      issues.map((i) => h(
        "div",
        { key: i.key, "data-issue": i.key, style: { padding: "6px 0", borderTop: `0.5px solid ${T.border}` } },
        h("div", { style: { fontSize: 12.5, fontWeight: 600, color: i.level === "warn" ? "#d9822b" : T.text } }, i.title),
        i.detail ? h("div", { style: { fontSize: 11.5, color: T.secondary, lineHeight: 1.5, marginTop: 2, wordBreak: "break-all" } }, i.detail) : null,
        h(
          "div",
          { style: { display: "flex", gap: 5, marginTop: 5 } },
          i.lines?.length ? h("button", { type: "button", onClick: () => onSelect(i.lines), style: { ...small(), height: 22 } }, L("选中这些句子", "Select lines")) : null,
          i.action === "export" ? h("button", { type: "button", onClick: onExport, style: { ...small(), height: 22 } }, L("导出", "Export")) : null,
          i.ask ? h("button", { type: "button", onClick: () => onSend(i), style: { ...small(), height: 22, color: T.accent, borderColor: T.accent } }, L("让 AI 修", "Ask the AI to fix")) : null
        )
      )),
      h("div", { style: { fontSize: 11, color: T.tertiary, marginTop: 4 } }, L("查读音、快慢（漏读多读）、音量、太长的句子、角色撞声音。不花钱。", "Checks readings, pace, loudness, long lines and shared voices. Free."))
    );
  }
  function MarksPanel({ id, marks, lines, clip, onChange, onSend, onError }) {
    if (!marks.length) return null;
    const byId = new Map(lines.map((l) => [l.id, l]));
    const save = async (m, note) => {
      if (note === m.note) return;
      try {
        onChange((await api("studioMarkUpdate", { id, mark: m.id, note })).marks);
      } catch (e) {
        onError(e.message);
      }
    };
    const remove = async (m) => {
      try {
        onChange((await api("studioMarkUpdate", { id, mark: m.id, remove: true })).marks);
      } catch (e) {
        onError(e.message);
      }
    };
    const sendAll = () => onSend([
      L(`我在 ${marks.length} 句上标了「这里不好」：`, `I marked ${marks.length} lines as not right:`),
      ...marks.map((m) => `${m.line} 「${m.text}」${m.note ? L(` 理由：${m.note}`, ` — ${m.note}`) : L(" （没写理由）", " (no reason given)")}`),
      L("先用 check 看这些句子的读音、时长。逐句判断问题在哪（读错字、语气、停顿、声音不合适……），交改动单；拿不准的给 2 个方案让我听。", "Run check first, work out what is wrong with each, and propose a change sheet; give 2 options where unsure.")
    ].join("\n"), marks.map((m) => byId.get(m.line) ?? { id: m.line, role: "", text: m.text }));
    return h(
      "div",
      { "data-work-marks": "", style: { border: "0.5px solid rgba(217,130,43,0.6)", borderRadius: 12, padding: "8px 10px" } },
      h(
        "div",
        { style: { display: "flex", alignItems: "center", gap: 6, marginBottom: 4 } },
        h("div", { style: { ...S.title, marginBottom: 0, color: "#d9822b" } }, L(`⚑ 这里不好（${marks.length}）`, `⚑ Marked (${marks.length})`)),
        h("div", { style: { flex: 1 } }),
        h("button", { type: "button", "data-marks-send": "", onClick: sendAll, style: { ...S.primary, height: 24 } }, L("让 AI 处理", "Ask the AI"))
      ),
      marks.map((m) => {
        const line = byId.get(m.line);
        return h(
          "div",
          { key: m.id, "data-mark": m.line, style: { padding: "5px 0", borderTop: `0.5px solid ${T.border}` } },
          h(
            "div",
            { style: { display: "flex", alignItems: "center", gap: 6 } },
            h("span", { style: { fontSize: 11, color: T.tertiary, width: 50 } }, m.line),
            h("span", { style: { fontSize: 12.5, flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, m.text),
            line?.startMs !== void 0 ? h("button", { type: "button", "aria-label": L("听这句", "Play"), onClick: () => {
              stopPlayer();
              clip.playRange(line.startMs, line.endMs);
            }, style: { ...small(), height: 22, width: 24, padding: 0 } }, "▶") : null,
            h("button", { type: "button", "aria-label": L("去掉标记", "Remove"), onClick: () => remove(m), style: { ...small(), height: 22, width: 24, padding: 0 } }, "×")
          ),
          h("input", { defaultValue: m.note, placeholder: L("哪里不好？（可以不写）比如：语气太平、读错了、停顿太长", "What is wrong? (optional)"), onBlur: (e) => save(m, e.target.value.trim()), onKeyDown: (e) => {
            if (e.key === "Enter") e.target.blur();
          }, style: { ...S.input, height: 26, fontSize: 12, marginTop: 4 } })
        );
      })
    );
  }

  // src/client/studio/index.js
  var STUDIO_ID = "dsh-voice-engine/studio";
  var NAV = () => [
    { id: "works", icon: "🎬", label: L("作品", "Work") },
    { id: "listen", icon: "📝", label: L("转写", "Transcribe") },
    { id: "translate", icon: "🌐", label: L("翻译", "Translate") },
    { id: "voices", icon: "🎧", label: L("音色", "Voices") },
    { id: "clone", icon: "🧬", label: L("克隆声音", "Cloned voices") },
    { id: "sources", icon: "🔌", label: L("声音来源", "Sources") },
    { id: "outlet", icon: "🔗", label: L("对外接口", "Outlet") }
  ];
  var lastNav = "works";
  var versionOnce = null;
  var loadVersion = () => versionOnce ??= api("about").then((r) => r.version).catch(() => "");
  function StudioView(props) {
    const [open, setOpen] = useState(null);
    const [nav, setNavState] = useState(lastNav);
    const setNav = (id) => {
      lastNav = id;
      setNavState(id);
    };
    const [appVersion, setAppVersion] = useState("");
    useEffect(() => {
      loadVersion().then(setAppVersion);
    }, []);
    const [version, setVersion] = useState(0);
    const sessionId = props.sessionId ? String(props.sessionId) : "";
    const back = () => {
      stopPlayer();
      setOpen(null);
      setVersion((n) => n + 1);
      if (sessionId) api("studioFocus", { sessionId }).catch(() => {
      });
    };
    const onOpen = (work) => {
      if (work.kind === "audio") return play(`work:${work.id}`, { work: work.id }).catch(() => {
      });
      stopPlayer();
      setNav("works");
      setOpen(work);
      return void 0;
    };
    useEffect(() => {
      const take = () => {
        const req = takePendingOpen();
        if (req?.nav) return setNav(req.nav);
        if (!req?.work) return void 0;
        stopPlayer();
        setNav("works");
        setOpen((cur) => cur?.id === req.work ? cur : { id: req.work, kind: "project" });
        if (req.proposal) {
          let tries = 0;
          const find = () => {
            const el = document.querySelector(`[data-proposal="${CSS.escape(req.proposal)}"]`);
            if (el) return el.scrollIntoView({ behavior: "smooth", block: "center" });
            tries += 1;
            if (tries < 20) setTimeout(find, 150);
            return void 0;
          };
          setTimeout(find, 100);
        }
        return void 0;
      };
      take();
      if (sessionId) {
        api("studioActivity", { sessionId }, 8e3).then((r) => {
          const f = r?.focus;
          if (f?.work) setOpen((cur) => cur ?? { id: f.work, kind: f.kind, selected: f.selected, chapter: f.chapter });
        }).catch(() => {
        });
      }
      window.addEventListener(OPEN_EVENT, take);
      return () => window.removeEventListener(OPEN_EVENT, take);
    }, []);
    const worksPage = !open ? h(HomePage, { ...props, onOpen, version }) : open.kind === "transcript" ? h(TranscriptView, { ...props, id: open.id, onBack: back, onOpen }) : h(WorkPage, { ...props, key: open.id, id: open.id, initialSelected: open.selected, initialChapter: open.chapter, onBack: back });
    const page = nav === "listen" ? h(ListenPage, props) : nav === "translate" ? h(TranslatePage, { ...props, onOpen }) : nav === "voices" ? h(VoiceLibrary, props) : nav === "clone" ? h("div", { style: { maxWidth: 760 } }, h(MyVoicesCard, { open: true, onToggle: () => {
    } })) : nav === "sources" ? h(SourcesPage) : nav === "outlet" ? h("div", { style: { maxWidth: 760 } }, h(OutletCard, { open: true, onToggle: () => {
    } })) : worksPage;
    const working = nav === "works" && open;
    const rail = h(
      "nav",
      { "data-studio-nav": nav, "aria-label": L("声音工作台", "Voice Studio"), style: { width: working ? 44 : 128, flexShrink: 0, position: "sticky", top: 0, alignSelf: "flex-start", display: "flex", flexDirection: "column", gap: 2, paddingTop: 2 } },
      !working ? h("div", { style: { fontSize: 14.5, fontWeight: 700, padding: "2px 8px 8px" } }, L("声音工作台", "Voice Studio")) : null,
      NAV().map((item) => h(
        "button",
        {
          key: item.id,
          type: "button",
          "data-nav": item.id,
          title: item.label,
          "aria-current": nav === item.id ? "page" : void 0,
          onClick: () => {
            if (item.id === nav && item.id === "works" && open) back();
            else setNav(item.id);
          },
          style: {
            display: "flex",
            alignItems: "center",
            gap: 8,
            height: 32,
            padding: working ? 0 : "0 8px",
            justifyContent: working ? "center" : "flex-start",
            border: "none",
            borderRadius: 8,
            cursor: "pointer",
            fontSize: 13,
            textAlign: "left",
            background: nav === item.id ? T.layer : "transparent",
            color: nav === item.id ? T.text : T.secondary,
            fontWeight: nav === item.id ? 600 : 400
          }
        },
        h("span", { "aria-hidden": true, style: { fontSize: 14 } }, item.icon),
        working ? null : h("span", null, item.label)
      )),
      appVersion ? h("div", { "data-studio-version": appVersion, title: L(`声音引擎 ${appVersion}`, `Voice Engine ${appVersion}`), style: { marginTop: 14, padding: working ? 0 : "0 8px", fontSize: 11, color: T.tertiary, textAlign: working ? "center" : "left", fontVariantNumeric: "tabular-nums" } }, working ? `v${appVersion.split(".").slice(0, 2).join(".")}` : L(`声音引擎 v${appVersion}`, `Voice Engine v${appVersion}`)) : null
    );
    return h(
      "div",
      { "data-studio": "", "data-conversation-composer-overlay": "", style: { height: "100%", overflowY: "auto", boxSizing: "border-box", padding: "14px 16px calc(var(--dsh-composer-height, 152px) + 24px)", color: T.text, fontSize: 13 } },
      h(
        "div",
        { style: { display: "flex", gap: 14, maxWidth: 1320, margin: "0 auto" } },
        rail,
        h(
          "div",
          { style: { flex: 1, minWidth: 0 } },
          nav === "works" && !open ? h("div", { style: { fontSize: 12, color: T.tertiary, margin: "4px 0 6px" } }, L("你说要什么，AI 来做；你听、你挑、你拍板", "You say it, the AI makes it; you listen and decide")) : null,
          page
        )
      )
    );
  }

  // src/client/studio/strip.js
  var FAST_MS = 1200;
  var SLOW_MS = 3e3;
  var dot = (color, pulse) => h("span", { style: { width: 7, height: 7, borderRadius: 4, background: color, flexShrink: 0, ...pulse ? { animation: "dshVoicePulse 1.1s ease-in-out infinite" } : {} } });
  var link = (label, onClick, attrs = {}) => h("button", { type: "button", onClick, ...attrs, style: { border: "none", background: "transparent", color: T.accent, fontSize: 12, padding: "0 2px", cursor: "pointer", flexShrink: 0 } }, label);
  function StudioStrip(props) {
    const sessionId = String(props?.sessionId ?? props?.session?.sessionId ?? "");
    const [state, setState] = useState({ focus: null, activity: null });
    const [hidden, setHidden] = useState("");
    useEffect(() => noteSession(sessionId), [sessionId]);
    useEffect(() => {
      if (!sessionId) return void 0;
      let alive = true;
      let timer = null;
      const poll = async () => {
        if (!alive) return;
        let next = null;
        if (!document.hidden) {
          next = await api("studioActivity", { sessionId }, 8e3).catch(() => null);
          if (alive && next?.open) {
            for (let i = 0; i < 40 && alive && !openStudioTab(); i += 1) await new Promise((r) => setTimeout(r, 150));
          }
          if (alive && next) setState((old) => old.activity?.id === next.activity?.id && JSON.stringify(old.focus) === JSON.stringify(next.focus) ? old : next);
        }
        if (alive) timer = setTimeout(poll, next?.activity?.state === "working" ? FAST_MS : SLOW_MS);
      };
      poll();
      return () => {
        alive = false;
        clearTimeout(timer);
      };
    }, [sessionId]);
    const { focus, activity } = state;
    const act = activity && activity.state !== "idle" && activity.id !== hidden ? activity : null;
    if (!act && !focus) return null;
    const close = () => {
      setHidden(act.id);
      api("studioActivityClear", { sessionId }).catch(() => {
      });
    };
    const where = focus ? h(
      "span",
      { "data-strip-focus": "", style: { color: T.secondary, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 } },
      L(`🎙 工作台：《${focus.title}》${focus.selected.length ? ` · 已选 ${focus.selected.length} 句` : ""}`, `🎙 Studio: "${focus.title}"${focus.selected.length ? ` · ${focus.selected.length} selected` : ""}`)
    ) : null;
    const color = !act ? T.tertiary : act.state === "working" ? T.accent : act.state === "proposed" ? "#d9822b" : act.state === "error" ? T.danger : "#2ea043";
    const label = act ? L(act.state === "working" ? `AI ${act.text}…` : act.state === "proposed" ? `AI ${act.text}` : act.state === "error" ? `AI 出错了：${act.text}` : `AI ${act.text}`, act.text) : null;
    return h(
      "div",
      { "data-studio-strip": act?.state ?? "focus", style: { width: "100%", boxSizing: "border-box", display: "flex", alignItems: "center", gap: 8, padding: "5px 10px", margin: "4px 0", borderRadius: 9, fontSize: 12, lineHeight: 1.5, background: T.layer, border: `0.5px solid ${act?.state === "proposed" ? "rgba(217,130,43,0.55)" : T.border}`, color: T.text, order: 0 } },
      h("style", null, "@keyframes dshVoicePulse{0%,100%{opacity:1}50%{opacity:.25}}"),
      act ? dot(color, act.state === "working") : null,
      act ? h("span", { "data-strip-text": "", style: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0, flexShrink: 1 } }, label) : where,
      h("div", { style: { flex: 1 } }),
      act && act.work && (act.state === "proposed" || act.state === "done") ? link(act.state === "proposed" ? L("去看改动单", "Open sheet") : L("去看", "Open"), () => openWorkInStudio(act.work, act.proposal ?? null), { "data-strip-open": "" }) : null,
      act ? link(L("AI 原话", "AI reply"), () => openChatTab(), { "data-strip-chat": "", title: L("切到对话页签看 AI 说了什么", "Switch to the Chat tab") }) : null,
      act && act.state !== "working" ? h("button", { type: "button", "aria-label": L("关闭", "Close"), onClick: close, style: { border: "none", background: "transparent", color: T.tertiary, cursor: "pointer", fontSize: 13, padding: "0 2px" } }, "×") : null
    );
  }

  // src/client/index.js
  var name = "dsh-voice-engine-client";
  var inject = ["slots"];
  function apply(ctx) {
    try {
      ctx.inject?.(["locale"], (scope) => {
        const svc = scope.locale ?? scope.get?.("locale");
        if (svc) setLocaleService(svc);
      });
    } catch (error) {
      console.warn("[dsh-voice-engine] 拿不到语言服务，按网页语言显示", error);
    }
    try {
      ctx.inject?.(["sessions", "conversation"], (scope) => {
        const sessions = scope.get?.("sessions") ?? scope.sessions;
        const reader = (sessionId) => {
          const actx = sessions?.scope?.(sessionId);
          const input = actx?.get?.("conversation")?.input?.for?.(actx);
          return input && typeof input.setDraft === "function" && typeof input.submit === "function" ? input : null;
        };
        setComposerOf(reader);
        scope.effect?.(() => () => {
          clearComposerOf(reader);
        }, "dsh-voice-engine: composer");
      });
    } catch (error) {
      console.warn("[dsh-voice-engine] 拿不到对话输入框", error);
    }
    setOpenSidebar(() => openStudioAt("voices"));
    try {
      ctx.slots.inject("conversation.composer.dock", () => ctx.slots.register({ name: "conversation.composer.dock", id: "dsh-voice-engine", order: 45 }, PickerDock));
    } catch (error) {
      console.warn("[dsh-voice-engine] 音色候选条注册失败", error);
    }
    try {
      ctx.slots.inject("sidebar.footer.action", () => ctx.slots.register({ name: "sidebar.footer.action", id: "dsh-voice-engine/studio", order: 40 }, StudioFooterButton));
    } catch (error) {
      console.warn("[dsh-voice-engine] 左侧栏入口注册失败", error);
    }
    try {
      ctx.slots.inject("conversation.hero.options", () => ctx.slots.register({ name: "conversation.hero.options", id: "dsh-voice-engine/studio", order: 40 }, HeroStudioButton));
    } catch (error) {
      console.warn("[dsh-voice-engine] 新对话入口注册失败", error);
    }
    try {
      ctx.slots.inject("conversation.input.dock", () => ctx.slots.register({ name: "conversation.input.dock", id: "dsh-voice-engine/studio-strip", order: 44 }, StudioStrip));
    } catch (error) {
      console.warn("[dsh-voice-engine] 工作台状态条注册失败", error);
    }
    try {
      ctx.slots.inject("conversation.view", () => ctx.slots.register({ name: "conversation.view", id: STUDIO_ID, order: 45, label: () => L("声音工作台", "Voice Studio") }, StudioView));
    } catch (error) {
      console.warn("[dsh-voice-engine] 声音工作台注册失败", error);
    }
    try {
      ctx.slots.inject("settings.section", () => ctx.slots.register({ name: "settings.section", id: "dsh-voice-engine", order: 40, label: () => L("声音引擎", "Voice Engine") }, SettingsSection));
    } catch (error) {
      console.warn("[dsh-voice-engine] 设置页注册失败", error);
    }
  }
  var __test = { L, sendToChat };
  return __toCommonJS(index_exports);
})();

    const mod = __VoiceEngineClient
    module.exports = { name: mod.name, inject: mod.inject, apply: mod.apply, __test: mod.__test }
    return module.exports
  },
})
