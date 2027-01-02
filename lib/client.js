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
  var L = (zh2, en) => lang() === "zh" ? zh2 : en;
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
    p.capabilities?.cloneDelivery ? L("克隆 · AI 配音导演", "cloning · AI Voice Director") : p.capabilities?.clone ? L("能克隆", "can clone") : ""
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
      const fn = () => force((n2) => n2 + 1);
      player.listeners.add(fn);
      return () => player.listeners.delete(fn);
    }, []);
    return player;
  }

  // src/client/confirm.js
  function confirmUsage(name2, chars2, preview = false, points2 = "") {
    const usage = chars2 > 0 ? L(`约 ${chars2} 字`, `about ${chars2} characters`) : L("按实际用量计费", "charged by actual usage");
    const amount = points2 ? [usage, points2].join(" · ") : usage;
    return window.confirm(L(
      `${preview ? "试听" : "合成"}将使用「${name2}」的付费额度（${amount}）。继续吗？`,
      `${preview ? "Preview" : "Synthesis"} uses your paid quota for ${name2} (${amount}). Continue?`
    ));
  }

  // src/client/voice-row.js
  function costLabel({ voice, text, cost, heard }) {
    if (voice.free) return { text: heard ? L("听过，不扣钱", "Free, cached") : voice.kind === "local" ? L("免费 · 本机合成", "Free · on this computer") : L("免费 · 联网合成", "Free · online"), color: T.ok };
    if (!text && voice.hasSample) return { text: L("免费样音", "Free sample"), color: T.ok };
    if (cost?.cached) return { text: L("听过，不扣字", "Cached, free"), color: T.ok };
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
      if (p.key !== key && trial && !voice.free && !confirmUsage(voice.name, [...trial].length, true)) return;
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
    const [running2, setRunning] = useState(false);
    const cancel = useRef(false);
    const inFlight = useRef("");
    const request = useRef(0);
    const clean = text.trim();
    const codes = voices.map((v) => v.code).join();
    const refresh = useCallback(() => {
      const id = ++request.current;
      if (!clean) {
        setPlan(null);
        setError("");
        return void 0;
      }
      return api("trialPlan", { codes: voices.map((v) => v.code), text: clean }).then((r) => {
        if (request.current !== id) return;
        setPlan({ ...r, text: clean, codes });
        setError("");
      }).catch((e) => {
        if (request.current === id) setError(e.message);
      });
    }, [clean, codes]);
    useEffect(() => {
      const timer = setTimeout(refresh, 300);
      return () => {
        clearTimeout(timer);
        request.current++;
        cancel.current = true;
        if (inFlight.current && player.key === inFlight.current) stopPlayer();
      };
    }, [refresh]);
    const current = plan?.text === clean && plan?.codes === codes ? plan : null;
    const costOf = (code) => current?.voices?.find((v) => v.code === code);
    const needText = !clean && voices.some((v) => !v.hasSample);
    const playable = voices.filter((v) => clean || v.hasSample);
    const playAll = async () => {
      const paid = playable.filter((v) => !v.free && clean);
      if (paid.length && !confirmUsage(paid.map((v) => v.name).join(", "), [...clean].length * paid.length, true)) return;
      setError("");
      setRunning(true);
      cancel.current = false;
      try {
        for (const voice of playable) {
          if (cancel.current) break;
          inFlight.current = `${voice.code}:${clean}`;
          const r = await play(inFlight.current, clean ? { code: voice.code, text: clean } : { code: voice.code });
          if (!r || player.key !== inFlight.current) break;
          const audio = player.audio;
          await untilStopped();
          if (!audio?.ended) break;
        }
      } catch (e) {
        setError(`${e.message}`);
        onChanged?.();
      } finally {
        inFlight.current = "";
        setRunning(false);
        if (!cancel.current) refresh();
      }
    };
    const stopAll = () => {
      cancel.current = true;
      stopPlayer();
    };
    const charge = current?.charge ?? 0;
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
        running2 ? h("button", { type: "button", onClick: stopAll, style: S.button }, L("停止", "Stop")) : h(
          "button",
          { type: "button", onClick: playAll, disabled: !playable.length || Boolean(error) || Boolean(clean && !current), style: { ...S.primary, ...!playable.length || error ? { opacity: 0.45, cursor: "default" } : {} } },
          clean && !current ? L("估算用量…", "Estimating…") : clean ? charge ? L(`连续试听（约扣 ${charge} 字）`, `Play all (about ${charge} characters)`) : L("连续试听（不扣字）", "Play all (free)") : L("连续放样音（免费）", "Play samples (free)")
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
  function CardHead({ title, open, onToggle, summary: summary2, summaryColor }) {
    return h(
      "button",
      { type: "button", onClick: onToggle, "aria-expanded": open, title: open ? L("收起", "Collapse") : L("展开详细", "Show details"), style: { display: "flex", alignItems: "center", gap: 6, width: "100%", padding: 0, border: "none", background: "transparent", color: T.text, cursor: "pointer", textAlign: "left" } },
      h("span", { style: { width: 12, color: T.secondary, flex: "0 0 auto" } }, open ? "▾" : "▸"),
      h("span", { style: { fontSize: 13, fontWeight: 600, flex: "0 0 auto" } }, title),
      summary2 ? h("span", { style: { marginLeft: "auto", fontSize: 12, color: summaryColor ?? T.secondary, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 } }, summary2) : null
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
  function CopyLine({ label: label3, value, mask, onCopy }) {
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
      label3 ? h("span", { style: { fontSize: 12, color: T.secondary, width: 72, flex: "0 0 auto" } }, label3) : null,
      h("code", { style: { flex: 1, minWidth: 0, fontSize: 12, padding: "3px 7px", borderRadius: 6, background: T.layer, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, mask && !show ? "••••••••••••••••" : typeof value === "function" ? L("点「复制」取得", "Press Copy") : value),
      mask ? h("button", { type: "button", onClick: async () => {
        if (!show && typeof value === "function") onCopy?.(await value());
        setShow(!show);
      }, style: { ...S.button, height: 24, padding: "0 8px", fontSize: 12 } }, show ? L("隐藏", "Hide") : L("显示", "Show")) : null,
      h("button", { type: "button", onClick: copy, style: { ...S.button, height: 24, padding: "0 8px", fontSize: 12, ...done ? { color: T.ok, borderColor: T.ok } : {} } }, done ? L("已复制", "Copied") : L("复制", "Copy"))
    );
  }

  // src/client/settings/engine.js
  var label = { display: "flex", gap: 9, alignItems: "center", padding: "10px 0", borderBottom: `1px solid ${T.border}` };
  function AppAccess({ status, busy, setSetting, error }) {
    const [usage, setUsage] = useState({});
    useEffect(() => {
      api("engineInfo").then((r) => setUsage(r.outlets?.usage ?? {})).catch(() => {
      });
    }, []);
    const settings = status?.settings;
    const switchRow = (key, name2, checked, patch) => h(
      "label",
      { key, style: label },
      h("input", {
        type: "checkbox",
        checked: Boolean(checked),
        disabled: busy || !settings,
        onChange: (e) => setSetting(patch(e.target.checked))
      }),
      name2
    );
    return h(
      "div",
      { style: { maxWidth: 640, fontSize: 13 }, "data-plugin-access": "" },
      h(
        "div",
        { style: S.card },
        h("div", { style: S.title }, L("DSH 插件权限", "DSH plugin permissions")),
        h("p", { style: S.muted }, L("当前 DSH 无法验证每个调用方的身份。以下选择对所有接入声音服务的插件生效。", "These permissions apply to all DSH plugins using this service. The host cannot verify individual plugin identities.")),
        [
          ["network", L("允许使用已启用的联网声音", "Allow enabled online voices")],
          ["clones", L("允许使用本机克隆和设计声音", "Allow local cloned and designed voices")],
          ["asr", L("允许本机文件转写和实时听写", "Allow on-device transcription and dictation")],
          ["tasks", L("允许在后台制作免费配音", "Allow free background synthesis")]
        ].map(([key, name2]) => switchRow(key, name2, settings?.pluginAccess?.[key], (on) => ({ pluginAccess: { [key]: on } }))),
        h("p", { style: S.muted }, L("录音应用负责申请麦克风权限。关闭联网不会禁用独立的本机 HTTP 接口。", "The recording app requests microphone access. Network settings here do not control the separate local HTTP API.")),
        error ? h("div", { role: "alert", style: { color: T.danger } }, error) : null
      ),
      h(
        "div",
        { style: S.card },
        h("strong", null, L("共享付费额度", "Share paid quotas")),
        h("p", { style: S.muted }, L("以下授权也适用于本机 HTTP 接口。仅分享你信任的来源。", "These settings also apply to the local HTTP API.")),
        (status?.providers ?? []).filter((p) => p.cost === "paid").map((p) => switchRow(p.id, p.name, settings?.share?.[p.id], (on) => ({ share: { [p.id]: on } })))
      ),
      h(
        "div",
        { style: S.card },
        h("strong", null, L("最近调用", "Recent activity")),
        Object.keys(usage).length ? Object.entries(usage).map(([key, u]) => h("div", { key, style: label }, key, " · ", ago(u.at), L(` · ${u.calls} 次`, ` · ${u.calls} calls`))) : h("p", { style: S.muted }, L("暂无记录", "No calls yet"))
      )
    );
  }
  var formatSize = (bytes) => bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  function FileSettings() {
    const [state, setState] = useState(null);
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const refresh = async (clear = false) => {
      setBusy(true);
      setError("");
      try {
        setState(await api(clear ? "studioClearCache" : "studioStorage", { confirmed: clear }, 12e4));
      } catch (e) {
        setError(e.message);
      } finally {
        setBusy(false);
      }
    };
    useEffect(() => {
      refresh();
    }, []);
    return h(
      "div",
      { style: { maxWidth: 600, fontSize: 13 }, "data-storage": "" },
      h(
        "div",
        { style: S.card },
        h("div", { style: S.title }, L("工作台文件", "Studio files")),
        state ? h(
          "div",
          null,
          h(CopyLine, { value: state.output }),
          h("p", { style: S.muted }, L(`已登记 ${state.works} 件作品。空间统计仅包含工作台目录和合成缓存。`, `${state.works} works. Sizes cover the studio folder and synthesis cache only.`)),
          [
            [L("文稿与导入素材", "Scripts and uploads"), state.sources],
            [L("作品与成品", "Works and outputs"), state.results],
            [L("旧版本", "Earlier versions"), state.history],
            [L("合成缓存", "Synthesis cache"), state.cache]
          ].map(([name2, size]) => h("div", { key: name2, style: { ...label, justifyContent: "space-between" } }, name2, formatSize(size))),
          h("p", { style: S.muted }, L("清除缓存将保留成品和原件。再次生成或修改时可能需要重新付费。", "Sources and outputs will be kept. Future edits may incur new charges.")),
          h("button", {
            type: "button",
            style: S.button,
            disabled: busy || !state.cache,
            onClick: () => {
              if (window.confirm(L(`清除 ${formatSize(state.cache)} 合成缓存？将来重新生成可能收费。`, "Clear synthesis cache? Rebuilding may incur charges."))) refresh(true);
            }
          }, L("清除合成缓存", "Clear synthesis cache"))
        ) : null,
        busy ? h("p", { style: S.muted }, L("统计中…", "Calculating…")) : null,
        error ? h("p", { role: "alert", style: { color: T.danger } }, error) : null
      )
    );
  }
  function DeveloperAccess() {
    return h(
      "div",
      { style: { ...S.card, maxWidth: 640, fontSize: 13 } },
      h("div", { style: S.title }, L("在我的插件中使用", "Use in my plugin")),
      h("p", null, L("通过 DSH 注入 voiceEngine。用户关闭工作台后，已授权的调用仍然可用。", "Inject voiceEngine through DSH. Authorized calls work with the studio closed.")),
      h(CopyLine, { value: "ctx.inject(['voiceEngine'], c => { c.voiceEngine.speak('你好').then(({ audio }) => playAudio(audio)) })" }),
      h("p", { style: S.muted }, L("playAudio 由你的应用提供。也可以调用 play 让本机直接播放。", "Supply playAudio in your app, or call play for playback on this device.")),
      [
        ["speak / play", L("读一句话", "Speak")],
        ["stream / speakStream", L("边生成边读", "Stream")],
        ["transcribe / dictation", L("转写与实时听写", "Transcription and dictation")],
        ["submitTask / subscribeTask", L("制作与进度", "Background tasks")]
      ].map(([name2, title]) => h("div", { key: name2, style: { ...label, justifyContent: "space-between" } }, title, h("code", null, name2))),
      h("p", { style: S.muted }, L("先用 capabilities 查询可用能力。随包示例位于 examples/reminder，接口文档位于 docs/声音引擎接口.md。", "Query capabilities first. See examples/reminder and docs/声音引擎接口.md in the package."))
    );
  }

  // src/client/billing.js
  var engines = ["hyper", "v2"];
  var label2 = (engine) => engine === "hyper" ? L("超拟人", "Ultra") : L("在线合成", "Standard");
  var n = (amount) => amount.toLocaleString("en-US", { maximumFractionDigits: 6 });
  var chars = (amount) => n(amount) + L(" 字符", " chars");
  var money = (amount, currency) => (currency === "USD" ? "$" : "¥") + amount.toFixed(2);
  var details = (href, text) => h("a", { href, target: "_blank", rel: "noopener noreferrer", "data-voice-link": "", style: { color: T.accent } }, text + " ↗");
  var row = { display: "flex", flexWrap: "wrap", alignItems: "center", gap: "4px 12px" };
  function points(count, rate) {
    if (!rate && count) return "";
    const amount = count * (rate || 0) / 1e4;
    return (amount > 0 && amount < 1e-6 ? "<0.000001" : n(amount)) + L(" 积分", " points");
  }
  function remaining(q) {
    if (q?.status !== "ok") return null;
    if (q.kind === "chars") return q.amount;
    if (q.kind === "tenThousand") return q.amount * 1e4;
    return null;
  }
  function quotaText(balance, engine) {
    const q = balance.quotas?.[engine];
    const name2 = label2(engine) + " ";
    if (q?.status !== "ok") {
      if (q?.reason === "unit") return name2 + L("剩余 ", "remaining ") + n(q.amount) + L("（单位未注明）", " (unit unknown)");
      if (q?.reason === "auth") return name2 + L("请检查令牌", "Check the token");
      if (q?.reason === "permission") return name2 + L("请检查服务授权", "Check access");
      return name2 + L("暂未查到额度", "Quota unavailable");
    }
    const left = remaining(q);
    const converted = left !== null && balance.rates?.[engine] ? points(left, balance.rates[engine]) : "";
    return name2 + L("剩余 ", "remaining ") + n(q.amount) + " " + q.unit + (converted ? L("（约 ", " (~") + converted + L("）", ")") : "");
  }
  function balanceText(balance, engine) {
    if (!balance) return L("正在查询余额…", "Checking balance…");
    if (balance.status === "unconfigured") return L("尚未设置密钥", "No key configured");
    if (balance.status === "needs-token") return L("查讯飞额度需 CLI 令牌", "iFLYTEK quota requires a CLI token");
    if (balance.provider === "xfyun" && balance.quotas) return (engine ? [engine] : engines).map((key) => quotaText(balance, key)).join(" · ");
    if (balance.status !== "ok") return L(balance.reason || "暂时无法查询余额", "Balance unavailable. Check your regular API key or retry.");
    return L("可用余额 ", "Available ") + money(balance.amount, balance.currency) + (!balance.available ? L(" · 账户不可用", " · Account unavailable") : "");
  }
  function useAccount(id) {
    const [account, setAccount] = useState(null);
    const [busy, setBusy] = useState(false);
    const serial = useRef(0);
    const currentId = useRef(id);
    currentId.current = id;
    const refresh = useCallback(async (force = true) => {
      if (!id || currentId.current !== id) return;
      const request = ++serial.current;
      setBusy(true);
      try {
        const { balance: balance2 } = await api("studioBalance", { provider: id, force }, 15e3);
        if (request === serial.current) setAccount(balance2);
      } catch {
        if (request === serial.current) setAccount({ provider: id, status: "unavailable" });
      } finally {
        if (request === serial.current) setBusy(false);
      }
    }, [id]);
    useEffect(() => {
      setAccount(null);
      setBusy(false);
      refresh(false);
      return () => {
        serial.current++;
      };
    }, [refresh]);
    const balance = account?.provider === id ? account : null;
    const stamp = balance?.checkedAt ? new Date(balance.checkedAt).toLocaleTimeString() : "";
    const button2 = h("button", {
      type: "button",
      onClick: () => refresh(),
      disabled: busy,
      "data-balance-refresh": id,
      style: { ...S.button, padding: "0 8px", height: 24 },
      title: stamp ? L("查询时间 ", "Checked at ") + stamp : ""
    }, busy ? L("查询中…", "Checking…") : L("刷新", "Refresh"));
    return { balance, refresh, button: button2, stamp };
  }
  function XfOptions({ balance, refresh }) {
    const [token, setToken] = useState("");
    const [rates, setRates] = useState(() => Object.fromEntries(engines.map((key) => [key, String(balance.rates[key] ?? "")])));
    const [message, setMessage] = useState("");
    const [busy, setBusy] = useState(false);
    async function save(removeToken) {
      setBusy(true);
      setMessage("");
      try {
        await api("studioSaveXfQuota", removeToken ? { removeToken: true } : { token, rates });
        setToken("");
        setMessage(removeToken ? L("已移除令牌", "Token removed") : L("已保存", "Saved"));
        await refresh();
      } catch (e) {
        setMessage(e.message);
      } finally {
        setBusy(false);
      }
    }
    return h(
      "div",
      { style: { display: "grid", gap: 8, marginTop: 8 } },
      h(
        "label",
        null,
        L("讯飞 CLI 访问令牌（可选）", "iFLYTEK CLI access token (optional)"),
        h("input", {
          "data-xf-token": "",
          type: "password",
          autoComplete: "off",
          spellCheck: false,
          style: S.input,
          value: token,
          placeholder: balance.hasToken ? L("已保存，留空保留", "Saved, leave blank to keep") : L("仅查剩余额度时需要", "Only needed for quota lookup"),
          onChange: (e) => {
            setToken(e.target.value);
            setMessage("");
          }
        })
      ),
      h(
        "div",
        { style: S.muted },
        details("https://console.xfyun.cn/xfyun-cli/tokens", L("管理令牌", "Manage tokens")),
        "　",
        L("令牌可能有其他控制台权限。工作台仅保存在本机，只用它读取此 AppID 的合成额度。", "The token can have broader permissions. It stays on this device and is used only to read this app’s speech quotas.")
      ),
      h("div", null, L("套餐换算 · 每 1 万字符扣多少积分", "Plan rate · points per 10,000 characters")),
      h("div", { style: row }, engines.map((key) => h(
        "label",
        { key, style: { flex: "1 1 136px" } },
        label2(key),
        h("input", {
          "data-xf-rate": key,
          style: S.input,
          inputMode: "decimal",
          value: rates[key],
          placeholder: L("留空只看字符", "Blank for chars only"),
          onChange: (e) => {
            setRates({ ...rates, [key]: e.target.value });
            setMessage("");
          }
        })
      ))),
      h(
        "div",
        { style: row },
        h("button", { type: "button", disabled: busy, onClick: () => save(false), style: S.button, "data-xf-save": "" }, L("保存额度设置", "Save quota settings")),
        balance.hasToken ? h("button", { type: "button", disabled: busy, onClick: () => save(true), style: S.button }, L("移除令牌", "Remove token")) : null,
        h("span", { role: "status" }, message)
      )
    );
  }
  function BalancePanel({ id, open }) {
    const { balance, refresh, button: button2, stamp } = useAccount(id);
    const breakdown = id === "mimo" && balance?.status === "ok" ? [["cash", L("现金", "Cash")], ["gift", L("赠金", "Credits")], ["frozen", L("冻结", "Frozen")]].filter(([key]) => balance[key] != null).map(([key, name2]) => name2 + " " + money(balance[key], balance.currency)).join(" · ") : "";
    return h(
      "div",
      { "data-balance": id, style: { marginTop: 8, borderRadius: 8, background: T.layer, padding: "8px 10px", fontSize: 12.5 } },
      h("div", { style: row }, h("strong", { role: "status" }, balanceText(balance)), balance?.status === "needs-token" ? null : button2),
      open && stamp ? h("div", { style: S.muted }, [breakdown, L("查询于 ", "Checked at ") + stamp].filter(Boolean).join(" · ")) : null,
      open && id === "xfyun" && balance?.rates ? h(XfOptions, { balance, refresh }) : null,
      open && id === "mimo" ? h(
        "div",
        { style: S.muted },
        L("语音合成限时免费，结算以小米平台为准。", "TTS is free for a limited time. Check current rates. "),
        details("https://mimo.mi.com/docs/zh-CN/price/pay-as-you-go", L("官方定价", "Pricing"))
      ) : null
    );
  }
  function costText(quote, conversion) {
    const amount = conversion(quote.billableChars);
    const cost = [amount, chars(quote.billableChars)].filter(Boolean).join(" · ");
    const cached = quote.cachedChars ? L(" · 已扣除缓存 ", " · Cached ") + chars(quote.cachedChars) : "";
    return (quote.approximate ? L("预计最多 ", "Up to ") : L("预计消耗 ", "Estimated ")) + cost + cached;
  }
  function useDraftCost({ provider, voice, content, format }) {
    const code = voice?.code;
    const id = code?.startsWith("mimo:") ? "mimo" : ["xfyun", "mimo", "moss-pro"].includes(provider?.id) ? provider.id : "";
    const moss = id === "moss-pro";
    const { balance, refresh, button: button2 } = useAccount(moss ? "" : id);
    const [version, setVersion] = useState(0);
    const [editing, setEditing] = useState(false);
    const [result, setResult] = useState(null);
    const hasText = !!id && !!content.trim();
    useEffect(() => {
      setResult(null);
      if (!hasText || id === "mimo") return;
      let active = true;
      const timer = setTimeout(async () => {
        let estimate;
        try {
          const r = await api("studioDraftEstimate", { text: content, voice: code, format });
          if (r.estimate?.provider === id) estimate = r.estimate;
        } catch {
        }
        if (active) setResult({ content, code, format, version, estimate });
      }, 280);
      return () => {
        active = false;
        clearTimeout(timer);
      };
    }, [code, content, format, id, version, hasText]);
    if (!id) return {};
    const current = !!result && result.content === content && result.code === code && result.format === format && result.version === version;
    const quote = current ? result.estimate : null;
    const engine = quote?.engine || voice?.engine;
    const rate = balance?.rates?.[engine];
    const quota = balance?.quotas?.[engine];
    const left = remaining(quota);
    const short = quote && (left !== null ? left < quote.billableChars : quota?.kind === "calls" && quota.amount < quote.calls);
    const conversion = moss ? (amount) => "¥" + n(amount * provider.pricePer10k / 1e4) : (amount) => points(amount, rate);
    const cost = id === "mimo" ? L("预计 0 积分 · 语音合成限时免费", "Estimated 0 points · TTS free for a limited time") : quote ? costText(quote, conversion) : current ? L("预估不可用，生成时将重新核算", "Estimate unavailable. Checked again at generation.") : L("计算预计消耗…", "Estimating…");
    const options = id === "xfyun" && balance?.rates;
    const display = h(
      "div",
      { "data-draft-cost": id, style: { ...row, padding: "6px 0", fontSize: 12.5, fontVariantNumeric: "tabular-nums" } },
      hasText ? h("strong", { role: "status", title: quote ? L("按本次合成的文字估算，实际扣量以平台为准。", "Based on text to synthesize. Actual usage is determined by the provider.") : "" }, cost) : null,
      short ? h("span", { style: { color: T.danger } }, L("额度可能不足", "Quota may be insufficient")) : null,
      h("span", { className: "ve-dim" }, moss ? L(`参考价 ¥${provider.pricePer10k.toFixed(2)} / 万输入字符，以平台账单为准`, `¥${provider.pricePer10k.toFixed(2)} per 10,000 input characters. Actual charges may vary.`) : balanceText(balance, engine)),
      balance && !["needs-token", "unconfigured"].includes(balance.status) ? button2 : null,
      options ? h("button", {
        type: "button",
        className: "ve-btn ve-lite",
        "aria-expanded": editing,
        "data-draft-options": "",
        onClick: () => setEditing(!editing)
      }, editing ? L("收起", "Close") : L("额度与积分设置", "Quota & rates")) : null,
      editing && options ? h("div", { style: { flexBasis: "100%", paddingBottom: 8 } }, h(XfOptions, { balance, refresh })) : null
    );
    return {
      display,
      billable: quote?.billableChars,
      conversion,
      afterPreview() {
        setVersion((v) => v + 1);
        if (id === "xfyun") refresh();
      }
    };
  }

  // src/client/settings/sources.js
  function AddSourcePanel({ onAdded, onClose, customOnly = false }) {
    const [catalog, setCatalog] = useState(null);
    const [keys, setKeys] = useState({});
    const [busy, setBusy] = useState("");
    const [result, setResult] = useState(null);
    const [error, setError] = useState("");
    const [custom, setCustom] = useState({ name: "", baseUrl: "", model: "", apiKey: "", voices: "", free: false });
    useEffect(() => {
      if (customOnly) return;
      api("sourceCatalog", {}, 15e3).then(setCatalog).catch((e) => setError(e.message));
    }, [customOnly]);
    const add = async (what, body) => {
      setBusy(what);
      setError("");
      setResult(null);
      try {
        const r = await api("sourceAdd", body, 6e4);
        setResult(r);
        if (what === "custom") setCustom((old) => ({ ...old, apiKey: "" }));
        else setKeys((old) => ({ ...old, [what]: "" }));
        onAdded(r);
        if (!customOnly) setCatalog(await api("sourceCatalog", {}, 15e3));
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
    const field = (key, label3, placeholder, type = "text") => h(
      "label",
      { key, style: { display: "block", marginBottom: 6 } },
      h("div", { style: { fontSize: 12, color: T.secondary, marginBottom: 2 } }, label3),
      h("input", { type, autoComplete: "off", spellCheck: false, value: custom[key], placeholder, onChange: (ev) => setCustom({ ...custom, [key]: ev.target.value }), style: { ...S.input, height: 28 } })
    );
    const customReady = custom.name.trim() && /^https?:\/\//.test(custom.baseUrl.trim()) && custom.model.trim();
    return h(
      "div",
      { "data-voice-add-source": "", style: { borderTop: `0.5px solid ${T.border}`, marginTop: 10, paddingTop: 10 } },
      h(
        "div",
        { style: { display: "flex", alignItems: "center", marginBottom: 4 } },
        h("div", { style: { ...S.title, flex: 1, marginBottom: 0 } }, customOnly ? L("自定义 API Key", "Custom API key") : L("添加声音来源", "Add a voice source")),
        h("button", { type: "button", onClick: onClose, style: small2 }, L("收起", "Close"))
      ),
      h("div", { style: S.muted }, L("加进来的来源和内置的一样用：勾选、选音色、给别的软件用。选定的音色一直用那一家，不会自动换。", "Added sources work like the built-in ones. A chosen voice always stays with its source; nothing switches automatically.")),
      customOnly ? null : !catalog ? h("div", { style: { ...S.muted, marginTop: 6 } }, error || L("读取中…", "Loading…")) : h(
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
        })
      ),
      h(
        "div",
        { "data-custom-key-form": "", style: { ...box, marginTop: 10 } },
        h("div", { style: { fontSize: 13, fontWeight: 600, marginBottom: 2 } }, L("OpenAI 兼容的语音服务", "OpenAI-compatible speech service")),
        h("div", { style: { ...S.muted, marginBottom: 6 } }, L("MOSS Pro 请用下方专用卡片。其他兼容服务请填写基础地址，通常以 /v1 结尾。密钥保存在本机，调用时会发送到所填地址。音色留空时会查询服务的音色列表。", "For MOSS Pro, use its card below. For other services, enter a base URL, usually ending in /v1. The key is kept locally and sent to this service. Blank voices trigger a voice list query.")),
        field("name", L("名字", "Name"), L("比如「我的 TTS」", "e.g. My TTS")),
        field("baseUrl", L("地址", "Address"), "https://api.example.com/v1"),
        /^http:\/\//i.test(custom.baseUrl.trim()) && custom.apiKey ? h(
          "div",
          { style: { ...S.muted, color: T.danger } },
          L("HTTP 会明文传输密钥，在线服务请使用 HTTPS。", "HTTP sends the key in plain text. Use HTTPS for online services.")
        ) : null,
        field("model", L("模型", "Model"), "tts-1"),
        field("apiKey", "API Key", L("本机服务可以不填", "Optional for local services"), "password"),
        field("voices", L("音色（逗号隔开）", "Voices (comma separated)"), L("不填就去问服务", "Empty: ask the service")),
        h(
          "label",
          { style: { display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: T.secondary, margin: "2px 0 8px", cursor: "pointer" } },
          h("input", { type: "checkbox", checked: custom.free, onChange: (ev) => setCustom({ ...custom, free: ev.target.checked }) }),
          L("这个服务不收费（放进免费组）", "This service is free (put it in the Free group)")
        ),
        h(
          "div",
          { style: { display: "flex", gap: 8, flexWrap: "wrap" } },
          h(
            "button",
            { type: "button", "data-custom-save": "", disabled: Boolean(busy) || !customReady, onClick: () => add("custom", { ...custom, test: false }), style: S.primary },
            busy === "custom" ? L("添加中…", "Adding…") : L("保存，不试合成", "Save without synthesis")
          ),
          h(
            "button",
            { type: "button", disabled: Boolean(busy) || !customReady, onClick: () => add("custom", custom), style: S.button },
            L("保存并试读「你好」（可能收费）", "Save and test (may incur a charge)")
          )
        )
      ),
      result ? h(
        "div",
        { style: { ...S.muted, marginTop: 8, color: result.check?.ok === false ? T.danger : T.ok } },
        !result.check ? L(`已保存「${result.name}」，未调用合成。可以在下方更换或清除密钥。`, `Saved ${result.name} without synthesis. Manage its key below.`) : result.check.ok ? L(`已添加「${result.name}」（${result.voices} 个音色），试合成成功。在上面勾选、在音色库里挑音色就能用。`, `Added ${result.name} (${result.voices} voices); test synthesis worked.`) : L(`已添加「${result.name}」，但试合成没成功：${result.check.steps[0]?.detail}${result.check.steps[0]?.fix ? `。${result.check.steps[0].fix}` : ""}。可以在下面的凭据里改 Key，或者移除重加。`, `Added ${result.name}, but the test failed: ${result.check.steps[0]?.detail}`)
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
    const allSources = info?.providers ?? [];
    const list = allSources.filter((p) => p.setup?.type !== "voicestudio");
    const picked = allSources.filter((p) => p.on);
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
      p.ready ? null : h("span", { style: { fontSize: 11, color: T.danger } }, p.kind === "local" && p.setup?.installable ? L("待安装", "Not installed") : L("现在用不了", "unavailable"))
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
    const how = !info ? "" : !picked.length ? L("还没有启用声音来源。", "No source is selected, so the voice engine cannot be used.") : L(`已启用 ${picked.length} 个来源，${ready.length} 个现在能用。AI、音色库和「对外接口」只使用已启用的来源。`, `${picked.length} selected, ${ready.length} ready. The AI, the voice library and the outlet use only these.`);
    return h(
      "div",
      { "data-voice-card": "engine", style: S.card },
      h(CardHead, { title: L("声音来源", "Voice sources"), open, onToggle, summary: open ? L("收起", "Collapse") : L("详细", "Details") }),
      info ? h("div", { style: { marginBottom: 8 } }, GROUPS.map(group)) : null,
      info && !adding ? h("button", { type: "button", onClick: () => setAdding("catalog"), "data-voice-add": "", style: { ...S.button, height: 26, fontSize: 12, marginBottom: 6 } }, L("+ 添加声音来源", "+ Add a voice source")) : null,
      info && !adding ? h(
        "button",
        { type: "button", "data-custom-key": "", style: { ...S.button, marginLeft: 6 }, onClick: () => setAdding("custom") },
        L("+ 自定义 API Key", "+ Custom API key")
      ) : null,
      adding ? h(AddSourcePanel, { customOnly: adding === "custom", onClose: () => setAdding(false), onAdded: (r) => {
        setInfo((old) => ({ ...old, providers: r.providers }));
        onChanged?.();
        sourceListeners.forEach((fn) => fn());
      } }) : null,
      info ? h("div", { style: S.muted }, how) : null,
      error ? h("div", { style: { ...S.muted, color: T.danger, marginTop: 8 } }, error) : null,
      open && info ? h(
        "div",
        { style: { borderTop: `0.5px solid ${T.border}`, marginTop: 10, paddingTop: 10 } },
        h("div", { style: { ...S.muted, marginBottom: 6 } }, L("只想使用免费声音，可以在「收费」组点「全不勾」。", "To use only free voices, choose None in the Paid group.")),
        GROUPS.map((g) => list.filter(g.test).length ? h(
          "div",
          { key: g.id, style: { marginTop: 6 } },
          h("div", { style: { fontSize: 12, fontWeight: 600, color: g.id === "free" ? T.ok : T.text } }, g.title()),
          list.filter(g.test).map(line)
        ) : null),
        h("div", { style: { ...S.muted, margin: "10px 0" } }, L(`默认音色：${status.default.name}${status.default.chosen ? "" : "（自动选择）"}。在设置的「默认声音」页里试听、对比、更换，或发 /voice-list 打开。`, `Default voice: ${status.default.name}${status.default.chosen ? "" : " (automatic)"}. Listen, compare, and change it on the Voices page of the Voice Studio, or send /voice-list.`)),
        h(
          "label",
          { style: { display: "flex", gap: 8, alignItems: "flex-start", marginBottom: 10, cursor: "pointer" } },
          h("input", { type: "checkbox", checked: status.settings.guard, disabled: settingsBusy, onChange: (e) => setSetting({ guard: e.target.checked }), style: { marginTop: 3 } }),
          h(
            "span",
            null,
            h("div", null, L("语音需求优先用声音引擎", "Use the voice engine first for speech")),
            h("div", { style: S.muted }, L("DSH 对话优先用这里的声音，你也可以指定其他工具。", "Prefer these voices in DSH chat. You can still request a different tool."))
          )
        ),
        status.settings.guard ? h(
          "label",
          { style: { display: "flex", gap: 8, alignItems: "center", marginBottom: 10 } },
          h("input", { type: "checkbox", checked: Boolean(status.settings.strictGuard), disabled: settingsBusy, onChange: (e) => setSetting({ strictGuard: e.target.checked }) }),
          L("拦截 AI 对其他语音工具的调用（可用 /voice-allow 放行）", "Block other speech tools for the AI (override with /voice-allow)")
        ) : null,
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
  function CloneDeliveryInfo({ provider }) {
    if (!provider.capabilities?.cloneDelivery) return null;
    if (provider.id === "fish") return h(
      "div",
      { "data-clone-delivery": provider.id, className: "ve-note", style: { marginBottom: 12 } },
      h("strong", null, L("AI 配音导演 · Drama 3", "AI Voice Director · Drama 3")),
      h("div", null, L("在「单人配音」中逐句指导克隆声音，例如「开头轻声试探，结尾带一点笑意」。可选中几个字设置耳语、重音或停顿。", "Direct a cloned voice in Solo dubbing. Try “Start tentatively and end with a hint of a smile.” Select words to whisper, stress or pause.")),
      h("div", { className: "ve-dim", style: { marginTop: 5 } }, L("云端合成会发送台词和标记，克隆还会发送参考录音和原话。每百万 UTF-8 字节 50 美元，约每千汉字 0.15 美元。", "Fish Audio receives the script and tags, plus the clip and transcript for cloning. Pricing is $50 per million UTF-8 bytes."))
    );
    return h(
      "div",
      { "data-clone-delivery": provider.id, style: { margin: "10px 0", padding: "10px 12px", borderLeft: "3px solid " + T.accent, background: T.layer, borderRadius: 6, lineHeight: 1.6 } },
      h("strong", null, L("AI 配音导演 · 逐句定制演绎", "AI Voice Director · Direct each line")),
      h("div", { style: { marginTop: 3 } }, L(
        "在「创作 → 文字配音 → 单人配音」中，用自然语言定制每句的语气、情绪和节奏。可采用 AI 建议，也可自己写，例如「开头轻声试探，结尾带一点笑意」。注释只指导演绎，不写入台词。",
        "In Create → Dubbing → Solo dubbing, describe the tone, emotion and pacing of each line. Edit the AI suggestions or write your own, such as “Start tentatively and end with a hint of a smile.” These notes stay separate from the script."
      )),
      h(
        "div",
        { style: { ...S.muted, marginTop: 4 } },
        L("支持三档演绎强度，可对比试听原声与导演版。", "Choose from three intensity levels and compare the original and polished takes."),
        provider.network ? L("云端合成会将参考录音、台词和注释发送给小米。", " Cloud synthesis sends your recording, lines and notes to Xiaomi.") : L("语音在本机合成。", " Speech is synthesized on this device.")
      )
    );
  }
  function CredentialsCard({ provider, setup, open, onToggle, onStatus }) {
    const moss = provider.id === "moss-pro";
    const fish = provider.id === "fish";
    const verify = moss || fish;
    const fields = provider.setup?.fields ?? [];
    const empty = () => Object.fromEntries(fields.map((f) => [f.key, ""]));
    const [form, setForm] = useState(empty);
    const [busy, setBusy] = useState("");
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");
    const [report, setReport] = useState(null);
    const [accountVersion, setAccountVersion] = useState(0);
    const run = async (name2, fn) => {
      setBusy(name2);
      setError("");
      setNotice("");
      setReport(null);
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
      const r = await api("saveCredentials", { provider: provider.id, ...form, ...verify ? { enable: true } : provider.custom ? { test: false } : {} }, 6e4);
      setForm(empty());
      setAccountVersion((v) => v + 1);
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
      setForm(empty());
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
      configured && ["xfyun", "mimo"].includes(provider.id) ? h(BalancePanel, { key: accountVersion, id: provider.id, open }) : null,
      open ? h(
        "div",
        { style: { marginTop: 10 } },
        h(CloneDeliveryInfo, { provider }),
        h(
          "div",
          { style: { ...S.muted, marginBottom: 10 } },
          configured ? setup.detail : setup?.help,
          fish ? h("div", { style: { marginTop: 4 } }, L("请自行取得声音授权并遵守平台条款。API 单独计费。密钥保存在本机，验证时不试读。", "Use authorized voices only. API credit is separate from app subscriptions. Keys are saved locally. Verification does not generate audio.")) : null,
          // 去哪里拿 Key：点了在浏览器里打开
          setup?.links?.length ? h(
            "div",
            { style: { display: "flex", flexWrap: "wrap", gap: 10, marginTop: 4 } },
            setup.links.map((link2) => h("a", { key: link2.url, href: link2.url, target: "_blank", rel: "noopener noreferrer", "data-voice-link": "", style: { color: T.accent, fontSize: 12.5, fontWeight: fish && link2 === setup.links[0] ? 650 : void 0, textDecoration: "underline", cursor: "pointer" } }, `${link2.label} ↗`))
          ) : null,
          setup?.problem ? h("div", { style: { color: T.danger } }, setup.problem) : null
        ),
        verify && setup?.fromEnv ? null : fields.map(field),
        h(
          "div",
          { style: { display: "flex", flexWrap: "wrap", gap: 8 } },
          verify && setup?.fromEnv ? null : h("button", { type: "button", onClick: save, disabled: Boolean(busy) || !filled, style: { ...S.primary, ...!filled ? { opacity: 0.45, cursor: "default" } : {} } }, busy === "save" ? L("保存中…", "Saving…") : verify ? L("验证并启用", "Verify and enable") : provider.custom ? L("保存密钥，不试读", "Save key without synthesis") : L("保存并检测", "Save and check")),
          !verify || configured ? h("button", { type: "button", onClick: check, disabled: Boolean(busy), style: S.button }, busy === "check" ? L("检测中…", "Checking…") : moss ? L("同步公开音色", "Sync public voices") : provider.custom ? L("试读检测（可能收费）", "Test (may incur a charge)") : L("检测", "Check")) : null,
          verify && configured && !provider.on && provider.ready ? h(
            "button",
            {
              type: "button",
              disabled: !!busy,
              style: S.button,
              onClick: () => run("enable", async () => {
                await api("engineSettings", { sources: { [provider.id]: true } });
                await onStatus();
              })
            },
            L("启用", "Enable")
          ) : null,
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
  function InstallCard({ provider, open, onToggle, onStatus, embedded }) {
    const [cpuOnly, setCpuOnly] = useState(false);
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
      let active = true;
      load().then((r) => {
        if (active && r && r.ready !== provider.ready) onStatus();
      });
      return () => {
        active = false;
      };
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
      const r = await api("install", { provider: provider.id, cpuOnly }, 6e5);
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
    const gb = (n2) => n2 < 1e9 ? Math.round(n2 / 1e6) + " MB" : (n2 / 1e9).toFixed(2) + " GB";
    const offline = cpuOnly ? info.offlineCPU : info.offline;
    const downloadSize = gb((info.remainingBytes ?? info.sizeBytes ?? 0) + ((cpuOnly ? info.cpuBytes : info.runtimeBytes) || 0));
    const summary2 = !data ? "" : installing ? L(`安装中：${installing.step}${pct !== null ? ` ${pct}%` : ""}`, `Installing: ${pct ?? ""}%`) : data.ready ? L("已装好，能用", "Installed") : info.supported === false ? info.unsupported : L("还没装", "Not installed");
    return h(
      "div",
      { "data-voice-card": `install-${provider.id}`, style: embedded ? {} : S.card },
      embedded ? null : h(CardHead, { title: L(`${provider.name}：安装`, `${pname(provider)}: install`), open, onToggle, summary: `${provider.on ? "" : L("没勾选 · ", "not ticked · ")}${summary2}`, summaryColor: data?.ready ? T.ok : T.secondary }),
      open && data ? h(
        "div",
        { style: { marginTop: 10 } },
        h(CloneDeliveryInfo, { provider }),
        info.about ? h("div", { style: { ...S.muted, marginBottom: 8 } }, info.about) : null,
        info.backend && !data.ready && !installing && info.backend !== "cpu" ? h(
          "label",
          { style: { ...S.muted, display: "block", marginBottom: 8 } },
          h("input", { type: "checkbox", checked: cpuOnly, disabled: !!busy, onChange: (e) => setCpuOnly(e.target.checked) }),
          info.backend === "metal" ? L("仅用 CPU，关闭 Metal 加速", "CPU only, disable Metal") : L("仅用 CPU，跳过 " + info.backend.toUpperCase() + " 加速组件", "CPU only, skip " + info.backend.toUpperCase())
        ) : null,
        !data.ready && !installing && !offline && info.offlineCPU ? h(
          "div",
          { style: S.muted },
          L("已找到本机文件，勾选「仅用 CPU」即可离线安装。", "Local files found. Select CPU only to install offline.")
        ) : null,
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
          h("span", { style: { color: T.ok, fontSize: 12.5 } }, info.own ? embedded ? L("已安装", "Installed") + (info.backend ? " · " + info.backend.toUpperCase() : "") : L(`已装好：${info.where}`, `Installed at ${info.where}`) : L("这台电脑上已经装好了，直接能用", "Already installed on this computer")),
          info.own && provider.kind === "local" && info.sizeBytes ? h("button", { type: "button", onClick: remove, disabled: Boolean(busy), style: S.button, title: L("删除模型文件，保留声音和作品", "Remove model files and keep your voices and works") }, busy === "remove" ? L("删除中…", "Removing…") : L("删掉（释放空间）", "Remove")) : null
        ) : h(
          "div",
          null,
          h("button", { type: "button", "data-install": provider.id, onClick: install, disabled: Boolean(busy), style: { ...S.primary, height: 32, padding: "0 16px" } }, busy === "install" ? L("开始…", "Starting…") : offline ? L("从离线文件安装", "Install from local files") : info.sizeBytes ? L(`下载安装（约 ${downloadSize}）`, "Download · " + downloadSize) : L("安装", "Install")),
          data.reason && !embedded ? h("div", { style: { ...S.muted, marginTop: 6 } }, data.reason) : null
        ),
        info.partial && !data.ready && !installing ? h("button", {
          type: "button",
          style: { ...S.button, marginTop: 8 },
          disabled: !!busy,
          onClick: remove
        }, L("清理未完成的下载", "Clear partial download")) : null,
        info.warning ? h("div", { style: { ...S.muted, marginTop: 8 } }, info.warning) : null,
        info.error ? h("div", { style: { ...S.muted, color: T.danger, marginTop: 8 } }, info.error) : null
      ) : null,
      error ? h("div", { style: { ...S.muted, color: T.danger, marginTop: 8 } }, error) : null
    );
  }
  function VoiceStudioCard({ provider, open, onToggle, onStatus }) {
    const [info, setInfo] = useState(null);
    const [busy, setBusy] = useState("");
    const [error, setError] = useState("");
    useEffect(() => {
      if (!provider.on) {
        setInfo(null);
        return;
      }
      let current = true;
      api("voiceStudio").then((r) => {
        if (!current) return;
        setInfo(r.info);
        if (!r.info.installed) onStatus();
        else sourceListeners.forEach((fn) => fn());
      }).catch((e) => {
        if (current) setError(e.message);
      });
      return () => {
        current = false;
      };
    }, [provider.on]);
    const call = async (what) => {
      setBusy(what);
      setError("");
      try {
        if (what === "connect" || what === "disconnect") {
          await api("engineSettings", { sources: { [provider.id]: what === "connect" } });
        } else {
          const r = await api("voiceStudio", { do: what }, what === "start" ? 2e5 : 3e4);
          setInfo(r.info);
        }
        await onStatus();
      } catch (e) {
        setError(e.message);
      } finally {
        setBusy("");
      }
    };
    if (info?.installed === false) return null;
    const button2 = (action, label3, primary = false) => h("button", {
      type: "button",
      [`data-voicestudio-${action}`]: "",
      onClick: () => call(action),
      disabled: Boolean(busy),
      style: primary ? S.primary : S.button
    }, busy === action ? L("请稍候…", "Working…") : label3);
    const summary2 = info?.setupRequired ? L("待完成设置", "Setup needed") : info?.running ? L(`运行中 · ${info.voices} 个自定义声音`, `Running · ${info.voices} custom voices`) : L("已接入", "Connected");
    return h(
      "div",
      { "data-voice-card": "voicestudio", style: S.card },
      !provider.on ? h(
        "div",
        { style: { display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" } },
        h(
          "div",
          { style: { flex: "1 1 260px" } },
          h("div", { style: S.title }, L("发现本机 VoiceStudio", "VoiceStudio detected on this computer")),
          h("div", { style: S.muted }, L(
            "接入后可在 DSH 使用已有音色。合成时会按需在后台启动 VoiceStudio，文字留在本机。",
            "Connect to use your existing voices in DSH. VoiceStudio starts in the background when needed. Text stays on this computer."
          ))
        ),
        button2("connect", L("接入 VoiceStudio", "Connect VoiceStudio"), true)
      ) : h(
        "div",
        null,
        h(CardHead, { title: "VoiceStudio", open, onToggle, summary: summary2, summaryColor: info?.setupRequired ? T.secondary : T.ok }),
        open ? h(
          "div",
          { style: { marginTop: 10 } },
          h("div", { style: { ...S.muted, marginBottom: 8 } }, info?.setupRequired ? L("打开 VoiceStudio 完成设置并下载模型，然后刷新音色。", "Finish setup and download a model in VoiceStudio, then refresh voices.") : L(
            "可以在「默认声音」里试听已有音色。合成时按需在后台启动，断开后会保留原有音色和模型。",
            "Preview your voices in Default voice. VoiceStudio starts when needed. Disconnecting keeps your voices and models."
          )),
          h(
            "div",
            { style: { display: "flex", gap: 8, flexWrap: "wrap" } },
            info && !info.running && !info.setupRequired ? button2("start", L("在后台启动", "Start in background")) : null,
            button2("open", L("打开 VoiceStudio", "Open VoiceStudio")),
            button2("refresh", L("刷新音色", "Refresh voices")),
            button2("disconnect", L("断开接入", "Disconnect"))
          ),
          info?.license ? h("div", { style: { ...S.muted, marginTop: 8 } }, info.license) : null
        ) : null
      ),
      error ? h("div", { style: { ...S.muted, color: T.danger, marginTop: 8, whiteSpace: "pre-wrap" } }, error) : null
    );
  }

  // src/client/settings/models.js
  var purposes = () => ({
    read: L("日常朗读", "Reading"),
    video: L("视频配音", "Video"),
    book: L("有声书", "Audiobook"),
    dialogue: L("多角色对话", "Dialogue"),
    clone: L("声音克隆", "Clone a voice"),
    design: L("声音设计", "Design a voice")
  });
  function deviceLabel(device) {
    const { platform, arch, ram, gpu, vram } = device;
    const os = platform === "win32" ? "Windows" : platform === "darwin" ? arch === "arm64" ? "Mac · Apple Silicon" : "Mac" : platform;
    const graphics = gpu ? [gpu, vram ? vram + " GB" : ""].join(" ").trim() : platform === "win32" ? "CPU" : "";
    return [os, ram + " GB " + L("内存", "RAM"), graphics].filter(Boolean).join(" · ");
  }
  function explanation(id, purpose) {
    if (id === "moss") return purpose === "clone" ? L("轻量克隆，一段授权录音就能试读。", "Clone a voice locally from a licensed recording.") : L("占用小，适合长时间朗读，无需独立显卡。", "Lightweight narration without a dedicated GPU.");
    if (id === "ming") return {
      book: L("有多种旁白音色，可以按章节调整语速。", "Choose a narrator and adjust the pace."),
      dialogue: L("多种男女声，同一角色也能逐句调整情绪。", "Multiple speakers and line-by-line emotion control."),
      design: L("用文字描述音色，生成后可以保存并复用。", "Describe a voice, preview it and save it."),
      video: L("能调整语速和情绪，方便配合画面节奏。", "Control pace and expression for each shot.")
    }[purpose] || L("可直接选用多种中文音色，支持语速和情绪调节。", "Chinese voices with pace and emotion control.");
    if (id === "voxcpm2") return L("适合多语种旁白，可逐句定制克隆声音的语气。", "Create multilingual narration and direct your cloned voice line by line.");
    if (purpose === "read") return L("用「山谷」直接朗读，或设计自己的旁白音色。", "Narrate with Valley or design your own voice.");
    if (purpose === "clone") return L("用授权录音克隆音色，适合多语种朗读。", "Clone a licensed recording for multilingual narration.");
    return L("按描述创作角色，用保存的样音继续配音。", "Design a character and reuse the saved voice.");
  }
  function ModelGuide({ status, onStatus, choice, onChoice, onUse }) {
    usePlayer();
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const { guide } = status;
    if (!guide?.models.length) return null;
    const labels = purposes();
    const task = choice?.purpose || "read";
    const best = guide.ranks[task]?.[0];
    const candidates = guide.models.filter((m) => !["clone", "design"].includes(task) || m[task]);
    const chosen = candidates.find((m) => m.id === choice?.id) || candidates.find((m) => m.id === best) || candidates[0];
    const provider = status.providers.find((p) => p.id === chosen?.id);
    const change = (purpose, id = "") => {
      setError("");
      stopPlayer();
      onChoice({ purpose, id });
    };
    const use = async () => {
      setError("");
      setBusy(true);
      try {
        if (!provider.on) {
          await api("engineSettings", { sources: { [provider.id]: true } });
          await onStatus();
        }
        if (task === "clone" || task === "design") return onUse(task, provider.id);
        const { providers } = await api("studioVoices");
        const voice = providers.find((p) => p.id === provider.id)?.voices.find((v) => !v.designed && v.status === "ok");
        if (!voice) throw new Error(L("未找到可用的本机音色，请重新选择。", "No voice is available. Choose another model."));
        onUse(task, provider.id, voice.code);
      } catch (e) {
        setError(e.message);
      } finally {
        setBusy(false);
      }
    };
    const sample2 = "example:" + provider?.id;
    const row2 = { display: "flex", flexWrap: "wrap", alignItems: "center", gap: 7, marginTop: 10 };
    return h(
      "div",
      { "data-model-guide": task, style: S.card },
      h(
        "div",
        { style: { ...row2, marginTop: 0 } },
        h("strong", null, L("本机声音", "On-device voices")),
        h("span", { style: { ...S.muted, color: T.ok } }, L("离线免费", "Free offline")),
        h("span", { style: S.muted }, deviceLabel(guide.device))
      ),
      guide.device.platform === "win32" ? h(
        "div",
        { style: { ...S.muted, marginTop: 6 } },
        L("Windows 本机推理试用中。显卡加速不可用时，同一模型会改用 CPU。", "Windows preview. If GPU acceleration fails, the same model retries on CPU.")
      ) : null,
      h("div", { style: row2 }, Object.entries(labels).filter(
        ([key]) => !["design", "clone"].includes(key) || guide.models.some((m) => m[key])
      ).map(([key, label3]) => h("button", {
        key,
        type: "button",
        "data-purpose": key,
        disabled: busy,
        "aria-pressed": task === key,
        style: task === key ? S.primary : S.button,
        onClick: () => change(key)
      }, label3))),
      provider ? h(
        "div",
        { style: row2 },
        h(
          "label",
          { style: S.muted },
          L("自己选模型　", "Model  "),
          h(
            "select",
            {
              "data-local-model": "",
              disabled: busy,
              style: { ...S.input, width: "auto", maxWidth: "100%" },
              value: provider.id,
              onChange: (e) => change(task, e.target.value)
            },
            candidates.map((m) => h(
              "option",
              { key: m.id, value: m.id },
              m.name,
              status.providers.find((p) => p.id === m.id)?.capabilities?.cloneDelivery ? L(" · AI 配音导演", " · AI Voice Director") : "",
              m.id === best ? L(" · 推荐", " · Recommended") : "",
              m.ready ? L(" · 已安装", " · Installed") : ""
            ))
          )
        ),
        h(
          "button",
          {
            type: "button",
            style: S.button,
            "data-model-sample": provider.id,
            title: L("听同一段中文样音，无需下载模型", "Compare the same Chinese sample before downloading"),
            onClick: () => play(sample2, { modelSample: provider.id }).catch((e) => setError(e.message))
          },
          player.key === sample2 ? L("停止", "Stop") : L("试听样音", "Listen")
        ),
        provider.ready ? h(
          "button",
          { type: "button", disabled: busy, style: S.primary, onClick: use },
          !provider.on ? L("启用并使用", "Enable and use") : ["clone", "design"].includes(task) ? labels[task] : L("用于本次创作", "Use for this draft")
        ) : null
      ) : null,
      best && provider?.id === best ? h(
        "div",
        { style: { ...S.muted, marginTop: 10 } },
        h("strong", { style: { color: T.accent } }, L("推荐 ", "Recommended · "), pname(provider)),
        "　",
        explanation(best, task)
      ) : null,
      provider ? h(InstallCard, { key: provider.id, provider, open: true, embedded: true, onStatus }) : null,
      error ? h("div", { role: "alert", style: { color: T.danger } }, error) : null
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
  function clickTab(labels, anchor) {
    try {
      let scope = anchor?.parentElement || document;
      while (scope) {
        const tab = [...scope.querySelectorAll('[role="tab"]')].find((el) => labels.includes(el.textContent?.trim()));
        if (tab) {
          tab.click();
          return true;
        }
        scope = scope.parentElement;
      }
      return false;
    } catch {
      return false;
    }
  }
  var openStudioTab = (anchor) => clickTab(LABELS, anchor);
  var openChatTab = (anchor) => clickTab(CHAT_LABELS, anchor);
  var OPEN_EVENT = "dsh-voice-engine:open-work";
  var pendingOpen = null;
  function takePendingOpen(sessionId) {
    if (sessionId && pendingOpen?.sessionId && pendingOpen.sessionId !== sessionId) return null;
    const r = pendingOpen;
    pendingOpen = null;
    return r;
  }
  var notify2 = () => window.dispatchEvent(new CustomEvent(OPEN_EVENT));
  function openWorkInStudio(work, proposal = null) {
    pendingOpen = { work, proposal, sessionId: currentSession() };
    const ok = openStudioTab();
    notify2();
    return ok;
  }
  async function openStudioAt(nav) {
    const request = { nav, sessionId: currentSession() };
    pendingOpen = request;
    const r = await openStudioAnywhere();
    if (pendingOpen === request && (r === "none" || r === "draft")) pendingOpen = null;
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
  function OpenStudioButton({ nav = "", label: label3, secondary = false }) {
    const [note, setNote] = useState("");
    const open = async () => {
      const r = await (nav ? openStudioAt(nav) : openStudioAnywhere());
      setNote(OPEN_NOTE[r]?.() ?? "");
    };
    return h(
      "div",
      { "data-open-studio": "" },
      h("button", { type: "button", onClick: open, style: { ...secondary ? S.button : S.primary, height: 32, padding: "0 16px", fontSize: 13.5 } }, label3 ?? L("打开声音工作台 →", "Open the Voice Studio →")),
      note ? h("div", { style: { ...S.muted, marginTop: 6 } }, note) : null
    );
  }

  // src/client/settings/index.js
  function SourcesPage({ section, choice, onChoice, onUse } = {}) {
    const [status, setStatus] = useState(null);
    const [busy, setBusy] = useState("");
    const [error, setError] = useState("");
    const [cards, toggleCard] = useCardOpen();
    const refresh = useCallback(() => api("status").then(setStatus).catch((e) => setError(e.message)), []);
    useEffect(() => {
      if (!["files", "developer"].includes(section)) refresh();
      if (section !== "sources") return;
      const onFocus = () => {
        refresh();
        sourceListeners.forEach((fn) => fn());
      };
      window.addEventListener("focus", onFocus);
      return () => window.removeEventListener("focus", onFocus);
    }, [refresh, section]);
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
      sourceListeners.forEach((fn) => fn());
      if (!next) return refresh();
    };
    if (section === "apps") return h(AppAccess, { status, busy: Boolean(busy), setSetting, error });
    if (section === "files") return h(FileSettings);
    if (section === "developer") return h(DeveloperAccess);
    const ready = (status?.scenes ?? []).filter((s) => s.status === "available");
    const needsCreds = (status?.providers ?? []).filter((p) => p.setup?.type === "credentials").sort((a, b) => Number(b.id === "moss-pro") - Number(a.id === "moss-pro"));
    const installs = (status?.providers ?? []).filter((p) => p.setup?.installable && (!status.guide || p.kind !== "local"));
    return h(
      "div",
      { "data-studio-sources": "", style: { color: T.text, fontSize: 13, maxWidth: 680 } },
      status?.guide ? h(ModelGuide, { status, onStatus, choice, onChoice, onUse }) : null,
      status ? h(EngineCard, { status, open: cards.engine ?? true, onToggle: () => toggleCard("engine", true), settingsBusy: Boolean(busy), setSetting, onChanged: refresh }) : null,
      (status?.providers ?? []).filter((p) => p.setup?.type === "voicestudio").map((p) => h(VoiceStudioCard, { key: p.id, provider: p, open: cards[`vs-${p.id}`] ?? p.on, onToggle: () => toggleCard(`vs-${p.id}`, p.on), onStatus })),
      needsCreds.map((p) => {
        const setup = status.setups?.[p.id];
        const fallback = p.on && !setup?.configured;
        const key = p.id === "xfyun" ? "creds" : `creds-${p.id}`;
        return h(CredentialsCard, { key: p.id, provider: p, setup, open: cards[key] ?? fallback, onToggle: () => toggleCard(key, fallback), onStatus });
      }),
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
        h("strong", { style: { fontSize: 16 } }, L("AI 配音导演", "AI Voice Director")),
        h(
          "div",
          { style: { margin: "6px 0", lineHeight: 1.65 } },
          L(
            "克隆声音，导入带时间的台词，AI 根据上下文逐句设计语气和节奏。选中几个字设置重音或停顿，再对比试听原声和导演版。",
            "Clone a voice and import a timed script. AI uses context to guide each line. Select words for emphasis or pauses, then compare the original and directed takes."
          )
        ),
        h(
          "div",
          { style: { ...S.muted, marginBottom: 12 } },
          L(
            "本机可用 VoxCPM2。云端可用小米 MiMo 或 Fish Audio Drama 3，需自行配置 API Key。",
            "Use VoxCPM2 locally, or bring your own API key for Xiaomi MiMo or Fish Audio Drama 3 online."
          )
        ),
        h(OpenStudioButton, { nav: "solo", label: L("打开单人配音 →", "Open solo dubbing →") })
      ),
      h(
        "div",
        { style: S.card },
        h("div", { style: S.title }, L("声音工作台", "Voice Studio")),
        h(
          "div",
          { style: { ...S.muted, marginBottom: 10, lineHeight: 1.6 } },
          L(
            "在工作台里配音、转写或录音。进入设置可管理声音、模型和其他插件的使用权限。",
            "Dub, transcribe and record in the studio. Manage voices, models and plugin access in Settings."
          )
        ),
        h(OpenStudioButton, { nav: "create", secondary: true, label: L("打开声音工作台 →", "Open the Voice Studio →") })
      )
    );
  }

  // lib/engine/ming-controls.js
  var MING_EMOTIONS = ["高兴", "悲伤", "愤怒", "恐惧", "厌恶", "惊讶", "中性"];

  // src/client/settings/design.js
  var emotionEn = ["Happy", "Sad", "Angry", "Afraid", "Disgusted", "Surprised", "Neutral"];
  var select = { ...S.input, width: "auto", height: 29 };
  function EmotionPicker({ value, onChange, disabled }) {
    return h(
      "label",
      { className: "ve-row ve-tight" },
      L("情绪", "Emotion"),
      h(
        "select",
        { value, disabled, style: select, onChange: (e) => onChange(e.target.value) },
        value === "?" ? h("option", { value: "?", disabled: true }, L("多种", "Mixed")) : null,
        h("option", { value: "" }, L("自然", "Natural")),
        MING_EMOTIONS.map((v, i) => h("option", { key: v, value: v }, L(v, emotionEn[i])))
      )
    );
  }
  function Delivery({ emotion, speed, onChange, disabled, stepped = true }) {
    return h(
      "div",
      { className: "ve-row", "data-delivery": "", style: { flexWrap: "wrap", margin: "8px 0" } },
      stepped ? h(EmotionPicker, { value: emotion, disabled, onChange: (v) => onChange({ emotion: v }) }) : null,
      h(
        "label",
        { className: "ve-row ve-tight" },
        L("语速", "Speed"),
        h(
          "select",
          { value: speed, disabled, style: select, onChange: (e) => onChange({ speed: Number(e.target.value) }) },
          (stepped ? [0.8, 1, 1.2] : [0.8, 0.9, 1, 1.1, 1.2, 1.5]).map((v, i) => h(
            "option",
            { key: v, value: v },
            stepped ? [L("慢速", "Slow"), L("正常", "Normal"), L("快速", "Fast")][i] : v + "×"
          ))
        )
      )
    );
  }
  var examples = () => [
    [L("纪录片旁白", "Narration"), L("一位中年男性，声音低沉温暖，语气沉稳，像在讲述一部自然纪录片。", "A warm, low male voice, calm and measured, narrating a nature documentary.")],
    [L("分享好消息", "Good news"), L("一位年轻女性，声音清亮，语气轻快，像在跟好朋友分享好消息。", "A clear, bright female voice sharing exciting news with a friend.")]
  ];
  function DesignPage({ onUse, initial, choose }) {
    const [data, setData] = useState(null);
    const [busy, setBusy] = useState("");
    const [error, setError] = useState("");
    const [sample2, setSample] = useState(null);
    const [name2, setName] = useState("");
    const [draft, setDraft] = useState({ provider: initial, design: examples()[0][1], text: L("清晨，第一缕阳光照进山谷。远处的白鹭，正慢慢飞向湖面。", "In the morning, light fills the valley. A flock of white birds flies gently towards the lake."), emotion: "", speed: 1 });
    useEffect(() => {
      api("designInfo").then(setData).catch((e) => setError(e.message));
    }, []);
    const provider = data?.providers.find((p) => p.id === draft.provider) || data?.providers.find((p) => p.on && p.ready) || data?.providers[0];
    const edit = (patch) => {
      setDraft({ ...draft, ...patch });
      setSample(null);
      setError("");
    };
    const run = async (action, body) => {
      if (busy) return;
      stopPlayer();
      setBusy(action);
      setError("");
      try {
        const r = await api(action, body, 24e4);
        if (action === "designPreview") setSample(r);
        else {
          setData({ ...data, designs: r.designs });
          if (r.code) {
            setName("");
            setSample(null);
          }
          sourceListeners.forEach((fn) => fn());
        }
      } catch (e) {
        setError(e.message);
      } finally {
        setBusy("");
      }
    };
    const button2 = (label3, onClick, disabled, primary = false) => h("button", { type: "button", style: primary ? S.primary : S.button, disabled: !!busy || disabled, onClick }, label3);
    const field = (label3, key, maxLength) => h(
      "label",
      { style: { display: "block", marginTop: 10 } },
      label3,
      h("textarea", { rows: 2, maxLength, disabled: !!busy, style: { ...S.input, height: "auto", marginTop: 6, padding: 8, lineHeight: 1.6 }, value: draft[key], onChange: (e) => edit({ [key]: e.target.value }) })
    );
    return h(
      "div",
      { "data-voice-design": "" },
      h(
        "div",
        { style: S.card },
        h(
          "div",
          { className: "ve-row" },
          h("strong", null, L("描述想要的声音", "Describe a voice")),
          data?.providers.length ? h(
            "select",
            { style: select, disabled: !!busy, value: provider?.id, "aria-label": L("设计模型", "Model"), onChange: (e) => edit({ provider: e.target.value, emotion: "", speed: 1 }) },
            data.providers.map((p) => h("option", { key: p.id, value: p.id }, p.name))
          ) : null
        ),
        h("p", { style: S.muted }, L("在本机生成。保存后用这次样音作参考，换文稿时尽量保持音色。", "Generated locally. The saved sample guides the voice on new scripts.")),
        provider?.on && provider.ready ? h(
          "div",
          null,
          h("div", { className: "ve-row" }, examples().map(([label3, design]) => h("button", { type: "button", key: label3, disabled: !!busy, style: S.button, onClick: () => edit({ design }) }, label3))),
          field(L("音色、语气和场景", "Timbre, delivery and setting"), "design", 240),
          field(L("试听稿，建议读 5 到 15 秒", "Sample script, aim for 5 to 15 seconds"), "text", 120),
          provider.id === "ming" ? h(Delivery, { ...draft, disabled: !!busy, onChange: edit }) : null,
          button2(
            busy === "designPreview" ? L("正在合成…", "Generating…") : sample2 ? L("再生成一版", "Try again") : L("生成试听", "Generate sample"),
            () => run("designPreview", { ...draft, provider: provider.id }),
            !draft.design.trim() || !draft.text.trim(),
            !sample2
          ),
          sample2 ? h(
            "div",
            { style: { marginTop: 10 } },
            h("audio", { key: sample2.token || sample2.durationMs, src: "data:audio/wav;base64," + sample2.audio, controls: true, autoPlay: true, style: { width: "100%" } }),
            sample2.problem ? h("div", { style: S.muted }, sample2.problem) : h(
              "div",
              { className: "ve-row" },
              h("input", { value: name2, maxLength: 20, placeholder: L("给声音起个名字", "Voice name"), style: { ...S.input, flex: 1 }, onChange: (e) => setName(e.target.value) }),
              button2(L("保存这版声音", "Save voice"), () => run("designSave", { name: name2, token: sample2.token }), !name2.trim(), true)
            )
          ) : null
        ) : provider ? button2(L("安装或启用所选模型", "Install or enable model"), () => choose("design", provider.id)) : null,
        error ? h("p", { role: "alert", style: { color: T.danger } }, error) : null
      ),
      data?.designs.map((d) => h(
        "div",
        { key: d.id, style: S.card },
        h(
          "div",
          { className: "ve-row" },
          h("strong", { className: "ve-grow" }, d.name),
          data.providers.find((p) => p.id === d.provider)?.name,
          button2(L("样音", "Sample"), () => play(d.id, { designRef: d.id }).catch((e) => setError(e.message))),
          button2(L("用于创作", "Use voice"), () => onUse(d.provider + ":" + d.id), !data.providers.some((p) => p.id === d.provider && p.on && p.ready)),
          button2(L("删除", "Delete"), () => {
            if (window.confirm(L("删除「" + d.name + "」？用这个声音的作品将无法重新合成。", "Delete this voice? Existing projects using it cannot be regenerated."))) run("designDelete", { id: d.id });
          })
        ),
        h("div", { style: S.muted }, d.design)
      ))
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
    const background = provider.kind === "local";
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
      provider.setup?.type === "install" && !started && !/正在安装/.test(provider.reason ?? "") ? h("button", { type: "button", onClick: install, disabled: busy, style: { ...S.button, height: 22, padding: "0 7px", fontSize: 11.5, marginLeft: 4 } }, busy ? L("开始…", "Starting…") : background ? L("下载安装", "Download and install") : L("安装", "Install")) : null,
      started ? h("div", { style: { color: T.ok } }, L("已开始下载，可在「设置 → 本机与在线服务」查看进度。", "Download started. Check progress under Settings → Local and online services.")) : null,
      error ? h("div", { style: { color: T.danger } }, error) : null
    );
  }
  function ReadAloud({ voice, paid, initialText }) {
    usePlayer();
    const [text, setText] = useState(initialText || "");
    const [error, setError] = useState("");
    const [saved, setDone] = useState(null);
    const clean = text.trim();
    const [settings, setSettings] = useState({});
    const engine = voice?.code.split(":")[0];
    const delivery = settings[engine] || {};
    const key = `read:${voice?.code}:${clean}:${JSON.stringify(delivery)}`;
    const chars2 = [...clean].filter((c) => !/\s/.test(c)).length;
    const done = saved?.key === key ? saved : null;
    useEffect(() => {
      setDone(null);
      return () => {
        if (player.key === key) stopPlayer();
      };
    }, [key]);
    const speak = () => {
      if (paid && player.key !== key && !confirmUsage(voice.name, chars2)) return;
      setError("");
      play(key, { code: voice.code, text: clean, ...delivery }).then(async (r) => {
        if (!r || player.key !== key || !player.url) return;
        const blob = await (await fetch(player.url)).blob();
        setDone({ ...r, key, blob });
      }).catch((e) => setError(e.message));
    };
    const save = async () => {
      setError("");
      try {
        if (!done) return;
        const { blob } = done;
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
      ["ming", "kokoro-onnx"].includes(engine) ? h(Delivery, {
        speed: 1,
        emotion: "",
        ...delivery,
        stepped: engine === "ming",
        onChange: (patch) => setSettings({ ...settings, [engine]: { ...delivery, ...patch } })
      }) : null,
      h(
        "div",
        { style: { display: "flex", alignItems: "center", gap: 8, marginTop: 6, flexWrap: "wrap" } },
        h("button", { type: "button", onClick: speak, disabled: !clean, style: { ...S.primary, ...!clean ? { opacity: 0.45, cursor: "default" } : {} } }, playing ? player.loading ? L("合成中…", "Working…") : L("停止", "Stop") : L("朗读", "Read aloud")),
        h("button", { type: "button", onClick: save, disabled: !done, title: done ? "" : L("先朗读一次", "Read it first"), style: { ...S.button, ...!done ? { opacity: 0.45, cursor: "default" } : {} } }, L("存成文件", "Save as file")),
        h(
          "span",
          { style: { fontSize: 11.5, color: paid ? T.secondary : T.ok } },
          done ? [done.durationMs ? L(`${(done.durationMs / 1e3).toFixed(1)} 秒 · `, `${(done.durationMs / 1e3).toFixed(1)}s · `) : "", done.charged ? L(`扣了 ${done.charged} 字`, `used ${done.charged} characters`) : L("没扣字", "free")].join("") : clean ? paid ? L(`收费，约扣 ${chars2} 字`, `Paid, about ${chars2} characters`) : L("免费", "Free") : ""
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
    const refresh = useCallback(() => setVersion((n2) => n2 + 1), []);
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
        sourceListeners.forEach((fn) => fn());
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
      if (!confirmUsage(pname(catalog), meta.hyperTotal * 2, true)) return;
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
    const row2 = (voice) => h(VoiceRow, { key: voice.code, voice, isDefault: isDefault(voice), onPick: onUse, pickLabel: L("设为默认", "Set default"), compared: compare.some((v) => v.code === voice.code), onCompare: toggleCompare, onChanged: refresh });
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
      !meta?.configured && meta ? h("div", { style: { ...S.muted, marginTop: 6 } }, L("免费样音可以直接听。要合成试听，先到「设置 → 本机与在线服务」填写凭据。", "Free samples play right away. To synthesize, add credentials in Settings → Local and online services.")) : null,
      result && !result.total ? h("div", { style: { ...S.muted, padding: "12px 0" } }, L("没有匹配的音色。放宽条件试试。", "No matching voices. Try fewer filters.")) : null,
      (result?.voices ?? []).map(row2),
      result && result.total > result.voices.length ? h("button", { type: "button", onClick: () => setLimit((n2) => n2 + PAGE), style: { ...S.button, width: "100%", marginTop: 8 } }, L(`再显示一些（还有 ${result.total - result.voices.length} 个）`, `Show more (${result.total - result.voices.length} left)`)) : null
    );
    const plainSection = (p) => h(
      Section,
      { key: p.id, provider: p, count: others[p.id]?.total ?? null, open: isOpenSection(p), onToggle: toggle },
      h(EngineNote, { provider: p, onInstalled: refresh }),
      others[p.id] && !others[p.id].total ? h("div", { style: { ...S.muted, padding: "8px 0" } }, L("没有匹配的音色。", "No matching voices.")) : null,
      (others[p.id]?.voices ?? []).map(row2)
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
      noSource ? h("div", { style: { ...S.muted, padding: "6px 8px", borderRadius: 7, background: T.layer, marginBottom: 8 } }, L("一个来源都没勾选。到「设置 → 本机与在线服务」勾选要用的。", "No source is selected. Tick the ones you want in Settings → Local and online services.")) : null,
      meta && !noSource ? h(ReadAloud, { voice: meta.default, paid: defaultProvider?.cost === "paid", initialText: props.initialText }) : null,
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
        h(CompareList, { voices: compare, initialText: props.initialText, isDefault, onPick: onUse, pickLabel: L("设为默认", "Set default"), onRemove: toggleCompare, onChanged: refresh })
      ) : null,
      // 克隆的声音：放在最前面，一个声音在几家克隆过就有几行，各自标明是哪家克隆的、收不收费
      clones?.length ? h(
        "div",
        { "data-voice-group": "clones", style: { marginTop: 14 } },
        h(
          "div",
          { style: { display: "flex", alignItems: "baseline", gap: 6, marginBottom: 4 } },
          h("span", { style: { fontSize: 12, fontWeight: 600, color: T.accent } }, L(`克隆声音 ${clones.length} 个`, `Cloned voices (${clones.length})`)),
          h("span", { style: { fontSize: 11, color: T.tertiary } }, L("用你录的声音合成；在「设置 → 克隆声音」录制或移除", "Your own recorded voices; record or remove them under Cloned voices"))
        ),
        clones.map((v) => row2({ ...v, style: L(v.cloneBy.zh, v.cloneBy.en ?? v.cloneBy.zh) + (v.free ? "" : L(" · 收费", " · paid")) }))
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
    const ref = useRef(null);
    const done = useRef(onDone);
    done.current = onDone;
    const release = (run) => {
      clearInterval(run.timer);
      run.stream?.getTracks().forEach((track) => track.stop());
      run.stream = null;
    };
    const stop = () => {
      const run = ref.current;
      if (!run) return;
      if (!run.rec) {
        ref.current = null;
        setRecording(false);
      } else if (run.rec.state === "recording") {
        run.rec.stop();
        release(run);
      }
    };
    const start = async () => {
      if (ref.current) return;
      const run = {};
      ref.current = run;
      setMs(0);
      setRecording(true);
      try {
        run.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
        if (ref.current !== run) return release(run);
        const rec = new window.MediaRecorder(run.stream);
        run.rec = rec;
        const chunks = [];
        rec.ondataavailable = (e) => {
          if (e.data?.size) chunks.push(e.data);
        };
        rec.onstop = () => {
          release(run);
          if (ref.current !== run) return;
          ref.current = null;
          setRecording(false);
          done.current(new Blob(chunks, { type: rec.mimeType || "audio/webm" }));
        };
        rec.start();
        const began = Date.now();
        run.timer = setInterval(() => {
          const now = Date.now() - began;
          setMs(now);
          if (now >= maxMs) stop();
        }, 200);
      } catch (e) {
        release(run);
        if (ref.current !== run) return;
        ref.current = null;
        setRecording(false);
        throw e;
      }
    };
    useEffect(() => () => {
      const run = ref.current;
      ref.current = null;
      if (!run) return;
      release(run);
      if (run.rec?.state === "recording") run.rec.stop();
    }, []);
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
  function FishDialog({ close, ready }) {
    const ref = useRef(null);
    const [status, setStatus] = useState(null);
    const [error, setError] = useState("");
    useEffect(() => {
      const dialog = ref.current;
      dialog.showModal();
      api("status").then(setStatus).catch((e) => setError(e.message));
      return () => dialog.close();
    }, []);
    const provider = status?.providers.find((p) => p.id === "fish");
    const refresh = async (next) => {
      const value = next ?? await api("status");
      setStatus(value);
      sourceListeners.forEach((fn) => fn());
      if (value.providers.some((p) => p.id === "fish" && p.on && p.ready)) ready();
    };
    return h(
      "dialog",
      { ref, onCancel: close, "aria-label": "Fish Audio · Drama 3", className: "ve-fish-dialog" },
      h(
        "div",
        { className: "ve-row", style: { marginBottom: 10 } },
        h("strong", null, L("接入 Fish Audio", "Connect Fish Audio")),
        h("button", { type: "button", className: "ve-btn ve-edge ve-lite", onClick: close }, L("关闭", "Close"))
      ),
      provider ? h(CredentialsCard, { provider, setup: status.setups.fish, open: true, onToggle: close, onStatus: refresh }) : h("span", { role: "status" }, error || L("读取配置…", "Loading settings…"))
    );
  }
  function MyVoicesCard({ open, onToggle, initial, choose, onUse, solo = false }) {
    const [model, setModel] = useState(initial || "");
    const [fishOpen, setFishOpen] = useState(false);
    usePlayer();
    const [info, setInfo] = useState(null);
    const [error, setError] = useState("");
    const [busy, setBusy] = useState("");
    const [notice, setNotice] = useState(null);
    const [scriptAt, setScriptAt] = useState(0);
    const [draft, setDraft] = useState({ name: "", gender: "unknown", text: "" });
    const [audio, setAudio] = useState(null);
    useEffect(() => () => {
      if (audio?.url) URL.revokeObjectURL(audio.url);
    }, [audio]);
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
        setAudio(wav);
      } catch {
        setError(L("这段录音解不开，换个格式试试（wav、mp3、m4a 都行）", "Could not read this recording. Try wav, mp3 or m4a"));
      }
    };
    const max2 = info?.limits?.maxMs ?? 4e4;
    const recorder = useRecorder(max2, take);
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
    const locals = (info?.providers ?? []).filter((p) => p.kind === "local" && p.ready);
    const onlineModels = (info?.providers ?? []).filter((p) => ["mimo", "fish"].includes(p.id) && p.ready);
    const choices = solo ? [
      ...locals.filter((p) => p.id === "voxcpm2"),
      ...onlineModels,
      ...locals.filter((p) => p.id !== "voxcpm2")
    ] : locals;
    const selected = choices.find((p) => p.id === model) || choices[0];
    const fish = selected?.id === "fish";
    const online = fish || selected?.id === "mimo";
    const can = !!selected || !solo && (info?.providers ?? []).some((p) => p.kind !== "local");
    const ready = Boolean(draft.name.trim() && audio && text.trim() && consent);
    const small2 = { ...S.button, height: 24, padding: "0 8px", fontSize: 12 };
    const asVoice = (p) => {
      const local = selected;
      const code = p.codes.find((c) => c.startsWith(local?.id + ":"));
      return { code: code ?? "clone:" + p.id, name: p.name + (local ? " · " + local.name : ""), free: !fish, kind: selected?.kind || "local", status: code ? "ok" : "unavailable", hasSample: false, trialText: L("你好，这是用我自己的声音合成的。", "Hello, this is my own voice."), gender: p.gender };
    };
    const summary2 = !info ? "" : profiles.length ? L(`${profiles.length} 个`, `${profiles.length}`) : can ? L("录十几秒，就能用自己的声音", "Record a few seconds to use your own voice") : L("现在没有能克隆的来源", "No source can clone right now");
    return h(
      "div",
      { "data-voice-card": "clone", style: solo ? void 0 : S.card },
      solo ? h("div", { className: "ve-dim" }, !info ? L("读取声音…", "Loading voices…") : fish ? L("Drama 3 支持逐句导演、选词演绎和停顿。试听和制作会把参考录音、原话、台词及标记发送给 Fish Audio，按量收费。请使用已授权的声音，并核对录音原话。", "Drama 3 supports word-level direction and pauses. Paid previews and renders send the reference clip, transcript, lines and tags to Fish Audio. Use authorized voices and check the transcript.") : online ? L("小米 MiMo 支持逐句情绪注释。试听克隆效果和生成时会将参考录音、台词及所用注释发给小米，费用以平台为准。", "MiMo supports delivery notes. Previews and generation send your recording, lines and notes to Xiaomi. Provider charges may apply.") : selected?.id === "voxcpm2" ? L("VoxCPM2 在本机克隆和合成，支持 AI 逐句情绪注释。可以复用已有声音或录制新样音。", "VoxCPM2 clones and renders locally with per-line delivery notes. Choose or record a voice.") : L("要使用 AI 情绪注释，请选 VoxCPM2（本机）、小米 MiMo 或 Fish Audio（云端）。可在「本机与在线服务」安装模型或配置密钥。", "For AI delivery notes, use VoxCPM2 locally or MiMo or Fish Audio online. Set them up in Local and online services.")) : h(CardHead, { title: L("克隆声音", "Cloned voices"), open, onToggle, summary: summary2 }),
      open && info ? h(
        "div",
        { style: { marginTop: 10 } },
        h(
          "div",
          { className: "ve-row", style: { marginBottom: 10 } },
          selected ? h(
            "label",
            null,
            solo ? L("克隆模型　", "Clone model  ") : L("本机克隆　", "Clone locally  "),
            h(
              "select",
              { value: selected.id, style: { ...S.input, width: "auto" }, onChange: (e) => setModel(e.target.value) },
              choices.map((p) => h("option", { key: p.id, value: p.id }, pname(p) + (solo ? p.id === "fish" ? L(" · 云端收费", " · Paid cloud") : p.id === "mimo" ? L(" · 云端", " · Online") : L(" · 本机", " · Local") : "")))
            )
          ) : null,
          choose && (info.localClone || solo) ? h(
            "button",
            { type: "button", style: small2, onClick: () => choose("clone") },
            solo ? L("本机与在线服务", "Local and online services") : L("选择本机模型", "Choose local model")
          ) : null,
          solo && !onlineModels.some((p) => p.id === "fish") ? h(
            "button",
            { type: "button", style: small2, "data-fish-setup": "", onClick: () => setFishOpen(true) },
            L("接入 Drama 3 · 获取 API Key", "Connect Drama 3 · Get API key")
          ) : null
        ),
        fishOpen ? h(FishDialog, { close: () => setFishOpen(false), ready: () => {
          setModel("fish");
          setFishOpen(false);
        } }) : null,
        profiles.map((p) => h(
          "div",
          { key: p.id, "data-voice-profile": p.id },
          h(
            "div",
            { style: { display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" } },
            h("div", { style: { flex: "1 1 150px", minWidth: 0 } }, h(VoiceRow, { key: asVoice(p).code, voice: asVoice(p), compact: true })),
            selected && onUse && asVoice(p).status === "ok" ? h("button", { type: "button", style: solo ? S.primary : small2, onClick: () => solo ? onUse(asVoice(p).code, asVoice(p).name) : onUse(asVoice(p).code) }, fish ? L("用 Drama 3 配音", "Use Drama 3") : online ? L("用 MiMo 云端配音", "Use MiMo online") : solo ? L("用这个声音", "Use this voice") : L("用于创作", "Use voice")) : null,
            h("button", { type: "button", onClick: () => play(`ref:${p.id}`, { cloneRef: p.id }).catch((e) => setError(e.message)), title: p.text, style: small2 }, player.key === `ref:${p.id}` ? L("停止", "Stop") : L("原录音", "Original")),
            solo ? null : h("button", { type: "button", onClick: () => remove(p.id), style: { ...small2, ...removing === p.id ? { color: T.danger, borderColor: T.danger } : {} } }, removing === p.id ? L("确认删除", "Confirm") : L("删除", "Delete"))
          ),
          // 要训练的云端来源（火山引擎）：一家一块
          solo ? null : (info.providers ?? []).filter((x) => x.needsTraining).map((x) => h(CloudClone, { key: x.id, profile: p, provider: x, onInfo: (next) => {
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
              setScriptAt((n2) => n2 + 1);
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
            audio ? h("span", { style: { fontSize: 12, color: audio.seconds * 1e3 < (info.limits?.minMs ?? 4e3) || audio.seconds * 1e3 > max2 ? T.danger : T.secondary } }, L(`${audio.seconds.toFixed(1)} 秒`, `${audio.seconds.toFixed(1)}s`)) : null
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
          h("div", { style: { ...S.muted, marginTop: 6 } }, online ? L("保存时录音留在本机。云端试听和合成时会上传参考录音。", "Saved locally. The reference is uploaded for cloud previews and synthesis.") : L("录音保存在这台电脑上。可在选声时切换已启用的本机模型，免费离线合成。", "Recordings stay on this computer. Choose any enabled local cloning model for free offline synthesis."))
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
    const summary2 = !info ? "" : !info.running ? L("本机接口关着", "Local API off") : connected.length ? L(`已接上：${connected.join("、")}`, `Connected: ${connected.join(", ")}`) : L("运行中，还没有软件接上", "Running, nothing connected yet");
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
      h(CardHead, { title: L("对外接口", "Outlet"), open, onToggle, summary: summary2, summaryColor: connected.length ? T.ok : T.secondary }),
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

  // src/client/studio/composition.js
  var sessions = /* @__PURE__ */ new Map();
  function sessionState(id) {
    if (id && sessions.has(id)) return sessions.get(id);
    let snapshot = {
      nav: "create",
      mode: "text",
      origin: "create",
      open: null,
      content: "",
      name: "",
      format: "",
      voice: "",
      file: "",
      busy: "",
      error: "",
      notice: "",
      unfinished: null,
      version: 0
    };
    const listeners = /* @__PURE__ */ new Set();
    const state = {
      read: () => snapshot,
      update(patch) {
        snapshot = { ...snapshot, ...patch };
        listeners.forEach((fn) => fn(snapshot));
      },
      observe(fn) {
        listeners.add(fn);
        fn(snapshot);
        return () => listeners.delete(fn);
      }
    };
    if (id) sessions.set(id, state);
    return state;
  }
  var textFile = /\.(txt|md|docx|srt|vtt)$/i;
  var mediaFile = /\.(mp3|wav|m4a|aac|flac|ogg|opus|amr|aiff?|mp4|mov|mkv|webm|avi)$/i;
  function countChars(text) {
    let count = 0;
    for (const c of text) if (!/\s/.test(c)) count++;
    return count;
  }
  var subtitle = /^[ \t]*(?:\d+:)?\d{1,2}:\d{2}[.,]\d+\s*-->[^\r\n]*[\r\n]+/m;
  function inferFormat(text, name2, chars2) {
    if (/\.(srt|vtt)$/i.test(name2) || subtitle.test(text)) return "timed";
    if (chars2 >= 1e4 || /^(?:第[一二三四五六七八九十百千万零〇两\d]+[章节回卷]|chapter\s+\d+)/im.test(text)) return "book";
    return "project";
  }
  function firstLine(text, format) {
    let source = text.trimStart();
    if (format === "timed") {
      const time = subtitle.exec(source);
      if (!time) return "";
      source = source.slice(time.index + time[0].length).replace(/<[^>]*>/g, "").trimStart();
    } else {
      source = source.replace(/^[^：:\s]{1,12}[：:]\s*/, "");
    }
    const line = source.slice(0, 400).split(/(?<=[。！？!?])|(?<=\.)\s|[\r\n]/)[0];
    return [...line].slice(0, 200).join("").trim();
  }
  function voiceInfo(data, code) {
    const chosen = code || data?.default?.code;
    const provider = data?.providers.find((p) => p.voices.some((v) => v.code === chosen));
    const voice = provider?.voices.find((v) => v.code === chosen);
    return {
      provider,
      voice,
      ready: Boolean(voice && provider.ready && !["unavailable", "denied"].includes(voice.status)),
      paid: Boolean(voice?.paid || provider?.cost === "paid" || provider?.tier === "paid"),
      limited: provider?.tier === "limited",
      network: voice?.network ?? provider?.network ?? provider?.kind !== "local"
    };
  }
  function draftPurpose(format, content = "") {
    if (format === "book") return "book";
    if (format === "timed") return "video";
    const speakers = /* @__PURE__ */ new Set();
    for (const m of content.slice(0, 3e3).matchAll(/^([^：:\s]{1,12})[：:]\s*\S/gm)) speakers.add(m[1]);
    return speakers.size >= 2 ? "dialogue" : "read";
  }
  function currentVoice(data, code, purpose = "read") {
    const selected = voiceInfo(data, code);
    if (!data || code || data.default?.chosen) return selected;
    for (const id of data.guide?.ranks?.[purpose] ?? []) {
      const p = data.providers.find((row2) => row2.id === id && row2.ready && row2.kind === "local" && row2.cost === "free");
      const voice = p?.voices.find((v) => !v.designed && !v.paid && v.status === "ok");
      if (voice) return voiceInfo(data, voice.code);
    }
    if (selected.ready && !selected.paid && !selected.limited) return selected;
    let online;
    for (const p of data.providers) {
      if (!p.ready || p.kind === "clone" || p.cost !== "free" || p.tier && p.tier !== "free") continue;
      const candidate = p.voices.find((v) => !v.designed && !v.paid && !["unavailable", "denied"].includes(v.status));
      if (!candidate) continue;
      const info = voiceInfo(data, candidate.code);
      if (!info.network) return info;
      online ??= info;
    }
    return online || selected;
  }
  function creationRequest({ content, name: name2, format }, code, now = /* @__PURE__ */ new Date()) {
    const text = content.trim();
    const title = (name2.replace(/\.[^.]*$/, "") || (format === "timed" ? firstLine(text, format) : text)).slice(0, 96).split(/[\r\n。！？!?]/)[0].replace(/[^\p{L}\p{N}_-]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 23);
    const stamp = now.toISOString().slice(5, 23).replace(/[-T:.]/g, "");
    const body = { name: `${title || "Voice"}-${stamp}`, text };
    if (format === "book") return ["studioBookCreate", { ...body, narrator: code }];
    return [format === "timed" ? "studioTimedCreate" : "studioProjectCreate", { ...body, voice: code }];
  }
  async function controlTask(job, op, submit, confirm) {
    const request = { id: job.id, op };
    const knownCost = op === "resume" && job.paidChars > 0;
    if (knownCost && !confirm(job.paidChars)) return null;
    let result = await submit(knownCost ? { ...request, confirmed: true, paidChars: job.paidChars } : request);
    if (op === "resume" && result.needConfirm) {
      if (!confirm(result.paidChars)) return null;
      result = await submit({ ...request, confirmed: true, paidChars: result.paidChars });
    }
    return result.job;
  }
  function translationVoice(data, target, suggestion) {
    if (!data || target === "other") return "";
    const candidates = {
      providers: data.providers.filter((p) => p.kind !== "clone").map((p) => ({ ...p, voices: p.voices.filter((v) => !v.designed && (v.lang === target || v.languages?.includes(target))) })),
      default: { code: suggestion }
    };
    const chosen = currentVoice(candidates, "");
    return chosen.ready && !chosen.paid && !chosen.limited ? chosen.voice.code : "";
  }
  async function submitTranslation(session, submit) {
    const prior = session.read().translationJob;
    if (prior && ["starting", "running"].includes(prior.state)) return;
    session.update({ translationJob: { state: "starting" } });
    try {
      const job = await submit();
      session.update({ translationJob: job });
    } catch (e) {
      session.update({ translationJob: { state: "error", error: e.message } });
    }
  }
  async function startProduction(workId, paid, chars2, submit, confirm) {
    const first = await submit({ workId, confirmed: paid, ...paid ? { paidChars: chars2 } : {} });
    if (!first.needConfirm) return first;
    const paidChars = first.paidChars ?? first.chars;
    if (!confirm(paidChars)) return first;
    return submit({ workId, confirmed: true, revision: first.revision, paidChars });
  }

  // node_modules/fflate/esm/browser.js
  var u8 = Uint8Array;
  var u16 = Uint16Array;
  var i32 = Int32Array;
  var fleb = new u8([
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    1,
    1,
    1,
    1,
    2,
    2,
    2,
    2,
    3,
    3,
    3,
    3,
    4,
    4,
    4,
    4,
    5,
    5,
    5,
    5,
    0,
    /* unused */
    0,
    0,
    /* impossible */
    0
  ]);
  var fdeb = new u8([
    0,
    0,
    0,
    0,
    1,
    1,
    2,
    2,
    3,
    3,
    4,
    4,
    5,
    5,
    6,
    6,
    7,
    7,
    8,
    8,
    9,
    9,
    10,
    10,
    11,
    11,
    12,
    12,
    13,
    13,
    /* unused */
    0,
    0
  ]);
  var clim = new u8([16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15]);
  var freb = function(eb, start) {
    var b = new u16(31);
    for (var i = 0; i < 31; ++i) {
      b[i] = start += 1 << eb[i - 1];
    }
    var r = new i32(b[30]);
    for (var i = 1; i < 30; ++i) {
      for (var j = b[i]; j < b[i + 1]; ++j) {
        r[j] = j - b[i] << 5 | i;
      }
    }
    return { b, r };
  };
  var _a = freb(fleb, 2);
  var fl = _a.b;
  var revfl = _a.r;
  fl[28] = 258, revfl[258] = 28;
  var _b = freb(fdeb, 0);
  var fd = _b.b;
  var revfd = _b.r;
  var rev = new u16(32768);
  for (i = 0; i < 32768; ++i) {
    x = (i & 43690) >> 1 | (i & 21845) << 1;
    x = (x & 52428) >> 2 | (x & 13107) << 2;
    x = (x & 61680) >> 4 | (x & 3855) << 4;
    rev[i] = ((x & 65280) >> 8 | (x & 255) << 8) >> 1;
  }
  var x;
  var i;
  var hMap = function(cd, mb, r) {
    var s = cd.length;
    var i = 0;
    var l = new u16(mb);
    for (; i < s; ++i) {
      if (cd[i])
        ++l[cd[i] - 1];
    }
    var le = new u16(mb);
    for (i = 1; i < mb; ++i) {
      le[i] = le[i - 1] + l[i - 1] << 1;
    }
    var co;
    if (r) {
      co = new u16(1 << mb);
      var rvb = 15 - mb;
      for (i = 0; i < s; ++i) {
        if (cd[i]) {
          var sv = i << 4 | cd[i];
          var r_1 = mb - cd[i];
          var v = le[cd[i] - 1]++ << r_1;
          for (var m = v | (1 << r_1) - 1; v <= m; ++v) {
            co[rev[v] >> rvb] = sv;
          }
        }
      }
    } else {
      co = new u16(s);
      for (i = 0; i < s; ++i) {
        if (cd[i]) {
          co[i] = rev[le[cd[i] - 1]++] >> 15 - cd[i];
        }
      }
    }
    return co;
  };
  var flt = new u8(288);
  for (i = 0; i < 144; ++i)
    flt[i] = 8;
  var i;
  for (i = 144; i < 256; ++i)
    flt[i] = 9;
  var i;
  for (i = 256; i < 280; ++i)
    flt[i] = 7;
  var i;
  for (i = 280; i < 288; ++i)
    flt[i] = 8;
  var i;
  var fdt = new u8(32);
  for (i = 0; i < 32; ++i)
    fdt[i] = 5;
  var i;
  var flrm = /* @__PURE__ */ hMap(flt, 9, 1);
  var fdrm = /* @__PURE__ */ hMap(fdt, 5, 1);
  var max = function(a) {
    var m = a[0];
    for (var i = 1; i < a.length; ++i) {
      if (a[i] > m)
        m = a[i];
    }
    return m;
  };
  var bits = function(d, p, m) {
    var o = p / 8 | 0;
    return (d[o] | d[o + 1] << 8) >> (p & 7) & m;
  };
  var bits16 = function(d, p) {
    var o = p / 8 | 0;
    return (d[o] | d[o + 1] << 8 | d[o + 2] << 16) >> (p & 7);
  };
  var shft = function(p) {
    return (p + 7) / 8 | 0;
  };
  var slc = function(v, s, e) {
    if (s == null || s < 0)
      s = 0;
    if (e == null || e > v.length)
      e = v.length;
    return new u8(v.subarray(s, e));
  };
  var ec = [
    "unexpected EOF",
    "invalid block type",
    "invalid length/literal",
    "invalid distance",
    "stream finished",
    "no stream handler",
    ,
    // determined by compression function
    "no callback",
    "invalid UTF-8 data",
    "invalid extra field",
    "date not in range 1980-2099",
    "filename too long",
    "stream finishing",
    "invalid zip data",
    // determined by unknown compression method
    "comment too long"
  ];
  var err = function(ind, msg, nt) {
    var e = new Error(msg || ec[ind]);
    e.code = ind;
    if (Error.captureStackTrace)
      Error.captureStackTrace(e, err);
    if (!nt)
      throw e;
    return e;
  };
  var inflt = function(dat, st, buf, dict) {
    var sl = dat.length, dl = dict ? dict.length : 0, tbts = sl * 8;
    var noBuf = !buf, fst = st.i;
    var resize = noBuf || fst != 2;
    var final = st.f || 0, pos = st.p || 0, bt = st.b || 0, lm = st.l, dm = st.d, lbt = st.m, dbt = st.n;
    if (!sl || final && !lm)
      return noBuf ? new u8(0) : buf.subarray(0, st.b || 0);
    if (noBuf)
      buf = new u8(sl * 3);
    var cbuf = function(l2) {
      var bl = buf.length;
      if (l2 > bl) {
        var nbuf = new u8(Math.max(bl * 2, l2));
        nbuf.set(buf);
        buf = nbuf;
      }
    };
    do {
      if (!lm) {
        final = bits(dat, pos, 1);
        var type = bits(dat, pos + 1, 3);
        pos += 3;
        if (!type) {
          var s = shft(pos) + 4, l = dat[s - 4] | dat[s - 3] << 8, t = s + l;
          if (t > sl) {
            if (fst)
              err(0);
            break;
          }
          if (resize)
            cbuf(bt + l);
          buf.set(dat.subarray(s, Math.min(t, s + buf.length - bt)), bt);
          st.b = bt += l, st.p = pos = t * 8, st.f = final;
          continue;
        } else if (type == 1)
          lm = flrm, dm = fdrm, lbt = 9, dbt = 5;
        else if (type == 2) {
          var hLit = bits(dat, pos, 31) + 257, hcLen = bits(dat, pos + 10, 15) + 4;
          var tl = hLit + bits(dat, pos + 5, 31) + 1;
          pos += 14;
          var ldt = new u8(tl);
          var clt = new u8(19);
          for (var i = 0; i < hcLen; ++i) {
            clt[clim[i]] = bits(dat, pos + i * 3, 7);
          }
          pos += hcLen * 3;
          var clb = max(clt), clbmsk = (1 << clb) - 1;
          var clm = hMap(clt, clb, 1);
          for (var i = 0; i < tl; ) {
            var r = clm[bits(dat, pos, clbmsk)];
            pos += r & 15;
            var s = r >> 4;
            if (s < 16) {
              ldt[i++] = s;
            } else {
              var c = 0, n2 = 0;
              if (s == 16)
                n2 = 3 + bits(dat, pos, 3), pos += 2, c = ldt[i - 1];
              else if (s == 17)
                n2 = 3 + bits(dat, pos, 7), pos += 3;
              else if (s == 18)
                n2 = 11 + bits(dat, pos, 127), pos += 7;
              while (n2--)
                ldt[i++] = c;
            }
          }
          var lt = ldt.subarray(0, hLit), dt = ldt.subarray(hLit);
          lbt = max(lt);
          dbt = max(dt);
          lm = hMap(lt, lbt, 1);
          dm = hMap(dt, dbt, 1);
        } else
          err(1);
        if (pos > tbts) {
          if (fst)
            err(0);
          break;
        }
      }
      if (resize)
        cbuf(bt + 131072);
      var lms = (1 << lbt) - 1, dms = (1 << dbt) - 1;
      var lpos = pos;
      for (; ; lpos = pos) {
        var c = lm[bits16(dat, pos) & lms], sym = c >> 4;
        pos += c & 15;
        if (pos > tbts) {
          if (fst)
            err(0);
          break;
        }
        if (!c)
          err(2);
        if (sym < 256)
          buf[bt++] = sym;
        else if (sym == 256) {
          lpos = pos, lm = null;
          break;
        } else {
          var add = sym - 254;
          if (sym > 264) {
            var i = sym - 257, b = fleb[i];
            add = bits(dat, pos, (1 << b) - 1) + fl[i];
            pos += b;
          }
          var d = dm[bits16(dat, pos) & dms], dsym = d >> 4;
          if (!d)
            err(3);
          pos += d & 15;
          var dt = fd[dsym];
          if (dsym > 3) {
            var b = fdeb[dsym];
            dt += bits16(dat, pos) & (1 << b) - 1, pos += b;
          }
          if (pos > tbts) {
            if (fst)
              err(0);
            break;
          }
          if (resize)
            cbuf(bt + 131072);
          var end = bt + add;
          if (bt < dt) {
            var shift = dl - dt, dend = Math.min(dt, end);
            if (shift + bt < 0)
              err(3);
            for (; bt < dend; ++bt)
              buf[bt] = dict[shift + bt];
          }
          for (; bt < end; ++bt)
            buf[bt] = buf[bt - dt];
        }
      }
      st.l = lm, st.p = lpos, st.b = bt, st.f = final;
      if (lm)
        final = 1, st.m = lbt, st.d = dm, st.n = dbt;
    } while (!final && (resize || bt < buf.length));
    return bt != buf.length && noBuf ? slc(buf, 0, bt) : buf.subarray(0, bt);
  };
  var et = /* @__PURE__ */ new u8(0);
  var b2 = function(d, b) {
    return d[b] | d[b + 1] << 8;
  };
  var b4 = function(d, b) {
    return (d[b] | d[b + 1] << 8 | d[b + 2] << 16 | d[b + 3] << 24) >>> 0;
  };
  var b8 = function(d, b) {
    return b4(d, b) + b4(d, b + 4) * 4294967296;
  };
  function inflateSync(data, opts) {
    return inflt(data, { i: 2 }, opts && opts.out, opts && opts.dictionary);
  }
  var td = typeof TextDecoder != "undefined" && /* @__PURE__ */ new TextDecoder();
  var tds = 0;
  try {
    td.decode(et, { stream: true });
    tds = 1;
  } catch (e) {
  }
  var dutf8 = function(d) {
    for (var r = "", i = 0; ; ) {
      var c = d[i++];
      var eb = (c > 127) + (c > 223) + (c > 239);
      if (i + eb > d.length)
        return { s: r, r: slc(d, i - 1) };
      if (!eb)
        r += String.fromCharCode(c);
      else if (eb == 3) {
        c = ((c & 15) << 18 | (d[i++] & 63) << 12 | (d[i++] & 63) << 6 | d[i++] & 63) - 65536, r += String.fromCharCode(55296 | c >> 10, 56320 | c & 1023);
      } else if (eb & 1)
        r += String.fromCharCode((c & 31) << 6 | d[i++] & 63);
      else
        r += String.fromCharCode((c & 15) << 12 | (d[i++] & 63) << 6 | d[i++] & 63);
    }
  };
  function strFromU8(dat, latin1) {
    if (latin1) {
      var r = "";
      for (var i = 0; i < dat.length; i += 16384)
        r += String.fromCharCode.apply(null, dat.subarray(i, i + 16384));
      return r;
    } else if (td) {
      return td.decode(dat);
    } else {
      var _a2 = dutf8(dat), s = _a2.s, r = _a2.r;
      if (r.length)
        err(8);
      return s;
    }
  }
  var slzh = function(d, b) {
    return b + 30 + b2(d, b + 26) + b2(d, b + 28);
  };
  var dzs = function(d, u, c) {
    return u ? strFromU8(d) : c ? c(d) : strFromU8(d, true);
  };
  var rzd = function(e) {
    return new Date((e >> 25) + 1980, (e >> 21 & 15) - 1, e >> 16 & 31, e >> 11 & 31, e >> 5 & 63, (e & 31) << 1);
  };
  var zh = function(d, b, c) {
    var fnl = b2(d, b + 28), efl = b2(d, b + 30), fn = dzs(d.subarray(b + 46, b + 46 + fnl), b2(d, b + 8) & 2048, c), es = b + 46 + fnl;
    var _a2 = z64hs(d, es, efl, b4(d, b + 20), b4(d, b + 24), b4(d, b + 42)), sc = _a2[0], su = _a2[1], off = _a2[2];
    return [b2(d, b + 10), rzd(b4(d, b + 12)), sc, su, fn, es + efl + b2(d, b + 32), b4(d, b + 38), off];
  };
  var z64hs = function(d, b, l, sc, su, off) {
    var nsc = sc == 4294967295, nsu = su == 4294967295, noff = off == 4294967295, e = b + l;
    var nf = nsc + nsu + noff;
    if (nf) {
      for (; b + 4 < e; b += 4 + b2(d, b + 2)) {
        if (b2(d, b) == 1) {
          return [
            nsc ? b8(d, b + 4 + 8 * nsu) : sc,
            nsu ? b8(d, b + 4) : su,
            noff ? b8(d, b + 4 + 8 * (nsu + nsc)) : off,
            1
          ];
        }
      }
    }
    return [sc, su, off, 0];
  };
  function unzipSync(data, opts) {
    var files = /* @__PURE__ */ Object.create(null);
    var l = data.length;
    var e = l - 22;
    for (; b4(data, e) != 101010256; --e) {
      if (e < 0 || l - e > 65558)
        err(13);
    }
    ;
    var c = b2(data, e + 8);
    var o = b4(data, e + 16);
    if (b4(data, e - 20) == 117853008) {
      var ze = b8(data, e - 12);
      if (b4(data, ze) == 101075792) {
        c = b4(data, ze + 32);
        o = b8(data, ze + 48);
      }
    }
    if (!c)
      return files;
    var fltr = opts && opts.filter;
    var fnd = opts && opts.filenameDecoder;
    for (var i = 0; i < c; ++i) {
      var _a2 = zh(data, o, fnd), c_1 = _a2[0], mtm = _a2[1], sc = _a2[2], su = _a2[3], fn = _a2[4], no = _a2[5], ea = _a2[6], off = _a2[7], b = slzh(data, off);
      o = no;
      if (o > l || b + sc > l || c_1 == 8 && su > sc * 1032)
        err(13);
      if (!fltr || fltr({
        name: fn,
        compression: c_1,
        mtime: mtm,
        attrs: ea,
        size: sc,
        originalSize: su
      })) {
        if (!c_1)
          files[fn] = slc(data, b, b + sc);
        else if (c_1 == 8)
          files[fn] = inflateSync(data.subarray(b, b + sc), { out: new u8(su) });
        else
          err(14, "unknown compression type " + c_1);
      }
    }
    return files;
  }

  // src/client/studio/docx.js
  var main = "word/document.xml";
  var wordNamespaces = /* @__PURE__ */ new Set([
    "http://schemas.openxmlformats.org/wordprocessingml/2006/main",
    "http://purl.oclc.org/ooxml/wordprocessingml/main"
  ]);
  function documentXml(bytes) {
    const limit = 24 * 1024 * 1024;
    let found = false;
    const xml = unzipSync(bytes, {
      filter({ name: name2, size, originalSize }) {
        if (name2 !== main) return false;
        if (found || size > limit || originalSize > limit) throw new Error("Invalid main document size");
        found = true;
        return true;
      }
    })[main];
    if (!xml?.length) throw new Error("Missing main document");
    const text = new TextDecoder("utf-8", { fatal: true }).decode(xml);
    if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw new Error("Unexpected XML declaration");
    return text;
  }
  async function docxText(file) {
    if (file.size > 64 * 1024 * 1024) throw new Error("Document too large");
    const raw = documentXml(new Uint8Array(await file.arrayBuffer()));
    const doc = new DOMParser().parseFromString(raw, "application/xml");
    const root = doc.documentElement;
    const ns = root.namespaceURI;
    if (!wordNamespaces.has(ns) || root.localName !== "document" || doc.querySelector("parsererror")) throw new Error("Invalid Word XML");
    const body = doc.getElementsByTagNameNS(ns, "body")[0];
    if (!body) throw new Error("Missing document body");
    const chunks = [];
    function visit(node) {
      if (node.namespaceURI !== ns) return;
      switch (node.localName) {
        case "del":
        case "moveFrom":
        case "drawing":
        case "pict":
        case "object":
          return;
        case "t":
          chunks.push(node.textContent);
          return;
        case "tab":
          chunks.push("	");
          return;
        case "br":
        case "cr":
          chunks.push("\n");
          return;
      }
      for (let child = node.firstElementChild; child; child = child.nextElementSibling) visit(child);
      if (node.localName === "p") chunks.push("\n");
    }
    visit(body);
    return chunks.join("").trim();
  }

  // src/client/studio/audio.js
  var BINS = 800;
  function peaksOf(buffer) {
    const data = buffer.getChannelData(0);
    const step = Math.max(1, Math.floor(data.length / BINS));
    const out = new Float32Array(Math.ceil(data.length / step));
    let max2 = 0;
    for (let i = 0; i < out.length; i += 1) {
      let peak = 0;
      const end = Math.min(data.length, (i + 1) * step);
      for (let j = i * step; j < end; j += 1) {
        const v = Math.abs(data[j]);
        if (v > peak) peak = v;
      }
      out[i] = peak;
      if (peak > max2) max2 = peak;
    }
    if (max2 > 0) for (let i = 0; i < out.length; i += 1) out[i] /= max2;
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
      stopAt.current = null;
      setPosition(0);
      setPlaying(false);
      setState({ ready: false, error: "", peaks: null, durationMs: 0 });
      if (!body) return void 0;
      let url = "";
      let cancelled = false;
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
            try {
              const decoded = await ctx.decodeAudioData(bytes.slice(0));
              if (!cancelled) peaks = peaksOf(decoded);
              durationMs = decoded.duration * 1e3;
            } finally {
              await ctx.close?.();
            }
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
        const audio = audioRef.current;
        if (audio) {
          audio.ontimeupdate = audio.onplay = audio.onpause = audio.onended = audio.onloadedmetadata = null;
          audio.pause();
        }
        audioRef.current = null;
        if (url) URL.revokeObjectURL(url);
      };
    }, [key, stamp, decode]);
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

  // src/client/studio/ui.js
  var icons = {
    expand: "M9 3H3v6m12-6h6v6M3 15v6h6m12-6v6h-6",
    shrink: "M3 9h6V3m6 0v6h6M9 21v-6H3m12 6v-6h6",
    stage: "M4 13v-2a8 8 0 0 1 16 0v2M5 12H4a2 2 0 0 0-2 2v2a2 2 0 0 0 2 2h1zM19 12h1a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2h-1zM9 13v4m3-7v10m3-7v4",
    voice: "M2 10v4M6 6v12M10 2v20M14 8v8M18 5v14M22 10v4",
    gear: "M3 5h4m4 0h10M3 12h10m4 0h4M3 19h4m4 0h10M7 5a2 2 0 1 0 4 0 2 2 0 0 0-4 0M13 12a2 2 0 1 0 4 0 2 2 0 0 0-4 0M7 19a2 2 0 1 0 4 0 2 2 0 0 0-4 0",
    play: "M6 4l13 8-13 8z",
    stop: "M6 6h12v12H6z",
    down: "M6 9l6 6 6-6",
    back: "M15 5l-7 7 7 7",
    arrow: "M9 5l7 7-7 7",
    mic: "M9 5a3 3 0 1 1 6 0v7a3 3 0 1 1-6 0zM5 11v1a7 7 0 0 0 14 0v-1M12 19v3",
    book: "M2 5q5-2 10 1 5-3 10-1v15q-5-2-10 1-5-3-10-1zM12 6v15",
    attach: "M20 10L11 19a5 5 0 0 1-7-7l9-9a3.5 3.5 0 0 1 5 5l-9 9a1.5 1.5 0 0 1-2-2l8-8",
    spark: "M10 4q1 8 8 9-7 1-8 9-1-8-8-9 7-1 8-9zM19 2v6m-3-3h6",
    apps: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
    files: "M3 5h7l2 2h9v12H3zM3 10h18",
    developer: "M8 6l-6 6 6 6m8-12 6 6-6 6m-2-15-4 18",
    audio: "M9 17V5l11-2v12M9 17a3 3 0 1 1-6 0 3 3 0 1 1 6 0m11-2a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
    close: "M6 6l12 12M18 6L6 18",
    orb: "M0 12Q6 1 12 12T24 12M0 12Q6 23 12 12T24 12M0 12Q6 7 12 12T24 12M0 12Q6 17 12 12T24 12"
  };
  var icon = (name2, size = 17) => h("svg", {
    "aria-hidden": true,
    width: size,
    height: size,
    style: { flexShrink: 0 },
    viewBox: "0 0 24 24",
    fill: ["play", "stop"].includes(name2) ? "currentColor" : "none",
    stroke: "currentColor",
    strokeWidth: name2 === "voice" ? 2.4 : name2 === "orb" ? 1.2 : 1.8,
    strokeLinecap: "round",
    strokeLinejoin: "round"
  }, h("path", { d: icons[name2] }));
  var button = (onClick, children, variant = "", props = {}) => h("button", { type: "button", className: `ve-btn ${variant}`, onClick, ...props }, ...[children].flat());
  var orb = () => h("span", { className: "ve-orb" }, icon("orb", 24));
  var tile = (name2) => h("span", { className: "ve-tile" }, icon(name2, 20));
  var studioCss = `
[data-studio] {
  --ve-ink:${T.text}; --ve-dim:var(--dsw-alias-label-secondary, color-mix(in srgb,currentColor 72%,transparent));
  --ve-line:${T.border}; --ve-accent:var(--primary,light-dark(#076a55,#7bdfc0));
  --ve-soft:color-mix(in srgb,var(--ve-accent) 10%,transparent);
  --ve-pad:clamp(12px,2.7cqw,23px);
  container:voice-studio / inline-size; color:var(--ve-ink); font-size:14px;
  height:100%; box-sizing:border-box; overflow-y:auto; padding:8px 10px calc(var(--dsh-composer-height,152px) + 24px);
}
[data-studio] .ve-wrap {max-width:890px;margin:0 auto;line-height:1.55}
[data-studio] .ve-wide {max-width:1180px}
[data-studio-fullscreen] {
  --ve-bg:var(--dsw-alias-bg-layer-0,var(--background,light-dark(#fff,#17191c)));
  background:var(--ve-bg);padding:0 14px 14px;overscroll-behavior:contain;
}
[data-studio-fullscreen=window] {position:fixed;inset:0;z-index:2147483646;width:100vw;height:100dvh}
[data-studio-fullscreen] .ve-wrap {max-width:1200px}
[data-studio-fullscreen] .ve-wide {max-width:none}
[data-studio-fullscreen] .ve-head {position:sticky;top:0;z-index:10;background:var(--ve-bg)}
[data-studio] .ve-row {display:flex;align-items:center;gap:10px;flex-wrap:wrap}
[data-studio] .ve-tight {gap:4px}
[data-studio] .ve-row > .ve-edge {margin-left:auto}
[data-studio] .ve-grow {min-width:0;flex:1 1 90px}
[data-studio] .ve-clip {overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:block}
[data-studio] .ve-dim {font-weight:400;font-size:12.5px;color:var(--ve-dim);font-variant-numeric:tabular-nums}
[data-studio] .ve-btn {
  display:inline-flex;align-items:center;justify-content:center;gap:6px;cursor:pointer;min-height:35px;
  box-sizing:border-box;max-width:100%;border:0;background:transparent;border-radius:9px;
  margin:0;padding:7px 11px;font:inherit;color:inherit;font-weight:500;font-size:13px;line-height:1.45;overflow-wrap:anywhere;
}
[data-studio] .ve-btn:focus-visible {outline:2px solid var(--ve-accent);outline-offset:2px}
[data-studio] .ve-btn:hover:enabled {background:${T.layer}}
[data-studio] .ve-btn:disabled {opacity:.47;cursor:default}
[data-studio] .ve-lite {color:var(--ve-dim);padding:5px 7px;min-height:32px}
[data-studio] .ve-outline {border:1px solid var(--ve-line)}
[data-studio] .ve-primary {font-size:14px;font-weight:600;min-height:41px;padding:9px 17px;border-radius:11px;background:var(--ve-accent);color:var(--primary-foreground,light-dark(#fff,#102d26))}
[data-studio] .ve-primary:hover:enabled {background:color-mix(in srgb,var(--ve-accent) 88%,#000)}
[data-studio] .ve-btn[aria-current=page], [data-studio] .ve-filter[aria-pressed=true] {background:var(--ve-soft);color:var(--ve-accent);font-weight:600}
[data-studio] .ve-head {border-bottom:1px solid var(--ve-line);padding:8px var(--ve-pad) 12px;gap:18px}
[data-studio] .ve-actions {flex-wrap:nowrap}
[data-studio] .ve-fullscreen {color:var(--ve-ink)}
[data-studio] .ve-head nav button {font-size:14px;padding-inline:14px}
[data-studio] .ve-head [data-nav=stage] {font-weight:650;color:var(--ve-accent);white-space:nowrap}
[data-studio] .ve-head [data-nav=stage][aria-current=page] {background:var(--ve-accent);color:var(--primary-foreground,light-dark(#fff,#102d26))}
[data-studio] .ve-stage {max-width:none;height:100%;display:flex;flex-direction:column}
[data-studio] .ve-stage .ve-main {flex:1;display:flex;flex-direction:column;padding:10px 0 0;min-height:0}
[data-studio] .ve-stage iframe {display:block;flex:1;width:100%;min-height:550px;border:0;border-radius:14px;color-scheme:dark}
[data-studio] .ve-brand {font-size:16px;font-weight:650;gap:8px}
[data-studio] .ve-logo, [data-studio] .ve-tile, [data-studio] .ve-orb {display:grid;place-items:center;flex:none;width:38px;height:38px;border-radius:10px;color:var(--ve-accent);background:var(--ve-soft)}
[data-studio] .ve-logo {width:30px;height:30px;border-radius:9px;background:var(--ve-accent);color:var(--primary-foreground,light-dark(#fff,#102d26))}
[data-studio] .ve-orb {width:36px;height:36px;border-radius:50%;color:white;background:radial-gradient(ellipse at 26% 8%,#ffe7b5,transparent 60%),linear-gradient(140deg,#e88f72,#b35969)}
[data-studio] .ve-main {padding:var(--ve-pad)}
[data-studio] .ve-gap {margin-top:16px}
[data-studio] .ve-title {font-size:16px;font-weight:620}
[data-studio] .ve-modes {gap:clamp(10px,4cqw,26px);margin-bottom:15px}
[data-studio] .ve-modes button {border-radius:0;border-bottom:2px solid transparent;color:var(--ve-dim);font-size:15px;padding:1px 0 9px}
[data-studio] .ve-modes button[aria-pressed=true] {color:var(--ve-accent);border-bottom-color:currentColor;font-weight:650}
[data-studio] .ve-modes button:hover:enabled {background:transparent;color:var(--ve-accent)}
[data-studio] .ve-card {border:1px solid var(--ve-line);border-radius:15px;background:var(--dsw-alias-bg-layer-1,transparent)}
[data-studio] .ve-pane {padding:var(--ve-pad)}
[data-studio] .ve-write {padding:17px 18px 9px}
[data-studio] .ve-write textarea {display:block;box-sizing:border-box;padding:0;margin:0 0 6px;width:100%;resize:vertical;min-height:102px;background:transparent;border:0;box-shadow:none;color:inherit;font:inherit;font-size:17px;line-height:1.9;outline-offset:5px}
[data-studio] .ve-write textarea::placeholder {color:var(--ve-dim)}
[data-studio] .ve-drag {outline:2px dashed var(--ve-accent);background:var(--ve-soft)}
[data-studio] .ve-make {padding:14px 16px;border-top:1px solid var(--ve-line)}
[data-studio] .ve-voice {gap:9px;padding:3px 5px 3px 0;text-align:left}
[data-studio] .ve-entry {display:flex;align-items:center;gap:10px}
[data-studio] .ve-entry + .ve-entry {border-top:1px solid var(--ve-line)}
[data-studio] .ve-item {width:100%;justify-content:flex-start;text-align:left;gap:12px;padding:12px 4px;border-radius:7px;font-size:14px}
[data-studio] .ve-item strong {font-weight:600}
[data-studio] .ve-item .ve-dim {display:block;margin-top:3px;overflow-wrap:anywhere}
[data-studio] .ve-note {padding:10px 12px;border-radius:10px;font-size:13px;background:var(--ve-soft);margin-top:10px;overflow-wrap:anywhere}
[data-studio] .ve-warn {color:${T.danger};background:color-mix(in srgb,${T.danger} 8%,transparent)}
[data-studio] .ve-solo-steps {display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;margin:14px 0}
[data-studio] .ve-solo-steps .ve-btn {padding:7px 2px;color:var(--ve-accent)}
[data-studio] .ve-solo-steps .ve-btn span {display:grid;place-items:center;border:1px solid currentColor;border-radius:50%;width:21px;height:21px;flex:none;font-size:12px}
[data-studio] .ve-solo-steps .ve-btn:disabled {opacity:1;color:var(--ve-dim)}
[data-studio] .ve-solo-steps .ve-btn[aria-current=step] {background:var(--ve-soft);color:var(--ve-accent);font-weight:600}
[data-studio] .ve-solo-steps [aria-current=step] span {color:var(--primary-foreground,light-dark(#fff,#102d26));background:var(--ve-accent);border-color:var(--ve-accent)}
[data-studio] .ve-fish-dialog {width:min(90vw,510px);max-height:85vh;border:1px solid var(--ve-line);border-radius:16px;color:var(--ve-ink);background:var(--background,light-dark(#fff,#212325));padding:18px}
[data-studio] .ve-fish-dialog::backdrop {background:rgba(0,0,0,.4)}
[data-studio] .ve-director-words {display:block;box-sizing:border-box;width:100%;border:1px solid var(--ve-line);border-radius:8px;resize:vertical;min-height:40px;line-height:1.65;background:transparent;color:inherit;font:inherit;font-size:15px;padding:8px 10px;margin:6px 0;user-select:text;-webkit-user-select:text}
[data-studio] .ve-director-words:focus {outline:1px solid var(--ve-accent)}
[data-studio] .ve-director .ve-cue {background:var(--ve-soft);color:var(--ve-accent);max-width:100%;white-space:normal}
[data-studio] .ve-solo-line {padding:13px 0;border-bottom:1px solid var(--ve-line);font-size:13px}
[data-studio] .ve-solo-line .ve-btn {min-height:30px;padding:4px 8px}
[data-studio] [data-solo-step] .ve-dim {overflow-wrap:anywhere}
@container voice-studio (max-width:800px){
  [data-studio] .ve-stage iframe {min-height:660px}
}
@container voice-studio (max-width:690px){
  [data-studio] .ve-fullscreen span {display:none}
}
@container voice-studio (max-width:570px){
  [data-studio] .ve-solo-steps .ve-btn {flex-direction:column;font-size:12px}
  [data-studio] .ve-head {gap:8px;padding-inline:6px}
  [data-studio] .ve-head nav button {padding-inline:9px}
  [data-studio] .ve-write {padding:13px 12px 7px}
  [data-studio] .ve-write textarea {min-height:132px;line-height:1.75}
  [data-studio] .ve-make {padding:12px}
  [data-studio] .ve-make > .ve-row {flex-basis:100%;justify-content:space-between}
  [data-studio] .ve-modes button {font-size:14px}
  [data-studio] .ve-item {gap:8px}
  [data-studio] .ve-make .ve-voice {max-width:55%}
  [data-studio] .ve-make .ve-voice > span:nth-child(2) {overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  [data-studio] .ve-entry {gap:4px}
  [data-studio] .ve-xs {display:none}
}
@container voice-studio (max-width:560px){
  [data-studio] .ve-head nav {order:3;flex-basis:100%}
  [data-studio] .ve-head nav button {flex:1}
  [data-studio] .ve-head [data-nav=stage] {flex:auto}
}
@container voice-studio (max-width:405px){
  [data-studio] .ve-primary {padding-inline:12px}
  [data-studio] .ve-write textarea {min-height:158px}
  [data-studio] .ve-modes {gap:10px;justify-content:space-between}
  [data-studio] .ve-modes button {font-size:13px}
}
@media(pointer:coarse){[data-studio] .ve-btn {min-height:44px}}
[data-ve-frame]:not([data-ve-frame=""]) {
  display:flex;flex:1;flex-direction:column;min-width:0;min-height:0;overflow:hidden;
  --ve-chat-bg:var(--dsw-alias-bg-layer-0,var(--background,light-dark(#fff,#17191c)))
}
[data-ve-frame] > [data-studio] {padding:2px 8px 8px;flex:1;min-height:0;min-width:0}
[data-ve-frame] > [data-ve-native] {display:flex;flex-direction:column;min-width:0;min-height:0}
[data-ve-frame]:is([data-ve-frame=work],[data-ve-frame=stage]) > [data-ve-native] {flex:none;max-height:45%}
[data-ve-frame]:is([data-ve-frame=work],[data-ve-frame=stage]):has(> [data-studio-fullscreen]) > [data-ve-native] {display:none}
[data-ve-frame]:fullscreen,[data-ve-frame]:has(> [data-studio-fullscreen=window]) {background:var(--ve-chat-bg)}
[data-ve-frame]:has(> [data-studio-fullscreen=window]) {position:fixed;inset:0;z-index:2147483646}
[data-ve-frame] > [data-studio-fullscreen=window] {position:relative;inset:auto;width:auto;height:auto}
[data-ve-frame=split]:not([data-ve-stacked]) {flex-direction:row}
[data-ve-frame=split] > [data-studio] {flex:0 0 min(var(--ve-ratio,66%),calc(100% - 324px))}
[data-ve-frame=split][data-ve-stacked] > [data-studio] {flex-basis:min(var(--ve-ratio,58%),calc(100% - 218px))}
[data-ve-frame=split] > [data-ve-native],[data-ve-frame=chat] > [data-ve-native] {flex:1}
[data-ve-frame=chat] > [data-studio] {height:auto;flex:none;padding-bottom:0}
[data-ve-frame=chat] .ve-stage .ve-main {display:none}
[data-ve-frame] .ve-divider {display:none}
[data-ve-frame=split] .ve-divider {display:grid;place-items:center;flex:0 0 9px;cursor:col-resize;touch-action:none;user-select:none}
[data-ve-frame=split][data-ve-stacked] .ve-divider {cursor:row-resize}
[data-ve-frame=split] .ve-divider::before {content:"";height:42px;width:4px;border-radius:4px;background:currentColor;opacity:.18}
[data-ve-frame=split][data-ve-stacked] .ve-divider::before {height:4px;width:42px}
[data-ve-frame=split] .ve-divider:is(:hover,:active,:focus-visible)::before {opacity:.7}
[data-ve-frame] .ve-stage .ve-head {padding:5px 0;gap:6px;justify-content:space-between}
[data-ve-frame] .ve-stage .ve-head .ve-brand {display:none}
[data-ve-frame] .ve-stage .ve-head nav button {padding-inline:9px}
[data-ve-frame] .ve-stage .ve-head .ve-switch {display:flex;gap:2px;background:var(--ve-soft);border-radius:9px;padding:3px}
[data-ve-frame] .ve-switch .ve-btn {font-size:12px;min-height:26px;padding:3px 8px;border-radius:7px;white-space:nowrap}
[data-ve-frame] .ve-switch .ve-btn[aria-pressed=true] {background:var(--ve-chat-bg);color:var(--ve-accent);font-weight:650;box-shadow:0 1px 3px #0002}
[data-ve-frame] .ve-stage .ve-main {padding-top:5px}
[data-ve-frame=split][data-ve-stacked] .ve-stage iframe {min-height:255px}
@container voice-studio (max-width:640px) {
  [data-ve-frame] .ve-stage .ve-head .ve-actions {flex:1;justify-content:space-between}
  [data-ve-frame] .ve-stage .ve-head .ve-fullscreen span {display:none}
}
`;

  // src/client/studio/outputs.js
  async function download(id, file, name2) {
    const response = await post(AUDIO_API, { work: id, file }, 18e4);
    if (!response.ok) throw new Error((await response.json().catch(() => null))?.error ?? L("无法下载文件", "Download failed"));
    const url = URL.createObjectURL(await response.blob());
    const a = document.createElement("a");
    a.href = url;
    a.download = name2;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 6e4);
  }
  function Outputs({ work, script, clip, onError, onNotice, onShare, save = false }) {
    const [busy, setBusy] = useState(false);
    const title = work.kind === "book" ? work.title + "-" + script.chapter : work.title;
    const saveAs = async (file, name2) => {
      setBusy(true);
      try {
        await download(work.id, file, name2);
      } catch (e) {
        onError(e.message);
      } finally {
        setBusy(false);
      }
    };
    const pick = (key, path, label3, name2 = title) => path ? button(
      () => saveAs(work.kind === "book" ? path : key, name2 + "." + path.split(".").pop()),
      label3,
      save ? "ve-primary" : "ve-outline",
      { disabled: busy }
    ) : null;
    if (save) return pick("audio", script.audio, busy ? L("保存中…", "Saving…") : work.kind === "book" ? L("保存本章", "Save chapter") : L("保存成品", "Save audio"));
    return h(
      "details",
      { style: { fontSize: 13, padding: "10px 0" } },
      h("summary", { style: { cursor: "pointer", color: T.secondary } }, L("原稿、字幕和历史成品", "Source, subtitles and previous versions")),
      h(
        "div",
        { className: "ve-row", style: { marginTop: 10, flexWrap: "wrap" } },
        work.source ? button(() => saveAs("source", work.title + "-source." + work.source.split(".").pop()), L("原稿", "Source"), "ve-outline") : null,
        ...["srt", "vtt", "ass"].map((k) => pick(k, script.files?.[k], k.toUpperCase())),
        button(onShare, L("添加到对话", "Add to chat"), "ve-outline"),
        button(
          async () => {
            if (await copyText(work.dir)) onNotice(L("已复制目录", "Folder copied"));
            else onNotice(work.dir);
          },
          L("复制作品目录", "Copy folder"),
          "ve-outline"
        )
      ),
      h("p", { style: { ...S.muted, overflowWrap: "anywhere" } }, work.dir),
      [...script.versions ?? []].reverse().map((v) => {
        const prefix = "version-" + v.number + "-";
        const audio = work.kind === "book" ? v.files.audio : prefix + "audio";
        return h(
          "div",
          { className: "ve-row", key: v.number, style: { flexWrap: "wrap", marginTop: 6 } },
          h("span", { style: S.muted }, "v" + v.number, " · ", new Date(v.at).toLocaleString()),
          button(() => {
            clip.stop();
            play(work.id + ":" + audio, { work: work.id, file: audio }).catch((e) => onError(e.message));
          }, L("试听", "Listen"), "ve-lite"),
          ...Object.entries(v.files).map(([k, path]) => pick(prefix + k, path, k === "audio" ? L("保存", "Save") : k.toUpperCase(), title + "-v" + v.number))
        );
      })
    );
  }
  function JobStatus({ job, onControl }) {
    if (!job || ["done", "cancelled"].includes(job.state)) return null;
    const active = ["running", "queued"].includes(job.state);
    const eta = Math.ceil(job.etaMs / 6e4);
    const time = eta > 0 ? L(`约剩 ${eta} 分钟`, `~${eta} min left`) : L("正在估算", "Estimating");
    return h(
      "div",
      { className: "ve-row", role: "status", style: { margin: "12px 0", flexWrap: "wrap" } },
      h("span", { style: S.muted }, active ? [
        job.state === "queued" ? L("排队中", "Queued") : L("制作中", "Rendering"),
        job.done + " / " + job.total,
        time
      ].join(" · ") : job.error || L("已暂停", "Paused")),
      h("progress", { value: job.percent, max: 100, style: { flex: 1, minWidth: 64, accentColor: T.accent } }),
      button(() => onControl(active ? "pause" : "resume"), active ? L("暂停", "Pause") : L("继续", "Resume"), "ve-outline"),
      button(() => onControl("cancel"), L("取消", "Cancel"), "ve-lite")
    );
  }

  // src/client/studio/works.js
  var kinds = () => [
    ["", L("全部", "All")],
    ["project", L("配音", "Dubbing")],
    ["transcript", L("转写", "Transcripts")],
    ["book", L("有声书", "Books")],
    ["audio", L("朗读", "Audio")]
  ];
  var glyph = { audio: "audio", book: "book", project: "voice", transcript: "mic" };
  var running = (job) => ["running", "queued"].includes(job?.state);
  var clock2 = (ms) => {
    const s = Math.round(ms / 1e3);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  };
  function progress(job) {
    if (job.state === "failed") return job.error || L("制作失败，打开重试", "Failed. Open to retry.");
    if (job.state === "done") return L("已完成", "Complete");
    if (job.state === "cancelled") return L("已取消", "Cancelled");
    if (job.state === "queued") return L("等待制作", "Queued");
    const eta = Math.ceil(job.etaMs / 6e4);
    const time = eta > 90 ? L(`约剩 ${Math.round(eta / 6) / 10} 小时`, `about ${Math.round(eta / 6) / 10} h left`) : eta ? L(`约剩 ${eta} 分钟`, `about ${eta} min left`) : "";
    return [
      job.state === "paused" ? L("已暂停", "Paused") : L("制作中", "In progress"),
      job.total ? L(`${job.done} / ${job.total} 份`, `${job.done} / ${job.total} parts`) : "",
      job.state === "paused" ? "" : time
    ].filter(Boolean).join(" · ");
  }
  function WorksList({ version, onOpen, initialKind = "", recent = false, session, go }) {
    usePlayer();
    const [kind, setKind] = useState(recent ? "" : session?.read().kind ?? initialKind);
    const [offset, setOffset] = useState(recent ? 0 : session?.read().offset ?? 0);
    const [page, setPage] = useState(null);
    const [jobs, setJobs] = useState([]);
    const [loadError, setLoadError] = useState("");
    const [error, setError] = useState("");
    const [expanded, setExpanded] = useState("");
    const [copied, setCopied] = useState("");
    const [revision, refresh] = useState(0);
    const [pending, setPending] = useState("");
    const limit = recent ? 2 : 25;
    const navigate = (filter, start) => {
      setExpanded("");
      setPage(null);
      setKind(filter);
      setOffset(start);
      if (!recent) session?.update({ kind: filter, offset: start });
    };
    useEffect(() => {
      let active2 = true;
      let timer;
      const load = async () => {
        let delay = 15e3;
        try {
          const [data, status] = await Promise.all([
            api("studioWorks", { kind, limit, offset }),
            api("studioJobs").catch((e) => ({ error: e.message }))
          ]);
          if (!active2) return;
          if (!data.works.length && offset) return navigate(kind, Math.max(0, offset - limit));
          setLoadError(status.error || "");
          setPage(data);
          if (status.error) setJobs([]);
          if (status?.jobs) {
            setJobs(status.jobs);
            if (status.jobs.some(running)) delay = 2500;
          }
        } catch (e) {
          if (active2) setLoadError(e.message);
        }
        if (active2) timer = setTimeout(load, delay);
      };
      load();
      return () => {
        active2 = false;
        clearTimeout(timer);
      };
    }, [version, revision, kind, offset, limit]);
    const remove = async (w) => {
      if (!window.confirm(L(`从作品列表移除「${w.title}」？文件仍会保留。`, `Remove “${w.title}” from the list? Files will remain on disk.`))) return;
      try {
        setPending(w.id);
        await api("studioRemoveWork", { id: w.id });
        if (session?.read().unfinished?.id === w.id) session.update({ unfinished: null, error: "", notice: "" });
        if (player.key === `work:${w.id}`) stopPlayer();
        setError("");
        setExpanded("");
        refresh((n2) => n2 + 1);
      } catch (e) {
        setError(e.message);
      } finally {
        setPending("");
      }
    };
    const control = async (job, op) => {
      if (op === "cancel" && !window.confirm(L("取消制作？已完成的文件将保留。", "Cancel this task and keep finished files?"))) return;
      try {
        setPending(job.workId);
        const next = await controlTask(
          job,
          op,
          (request) => api("studioJobControl", request, 18e4),
          (chars2) => confirmUsage(job.title || L("继续制作", "Resume production"), chars2)
        );
        if (next === null) return;
        if (next?.id !== job.id) throw new Error(L("任务状态已变化，请刷新后再试。", "Task status changed. Refresh and try again."));
        setJobs((prev) => prev.map((j) => j.id === job.id ? next : j));
        setError("");
        refresh((n2) => n2 + 1);
      } catch (e) {
        setError(e.message);
      } finally {
        setPending("");
      }
    };
    const row2 = (work) => {
      const job = jobs.find((item) => item.workId === work.id);
      const disabled = Boolean(pending || loadError);
      const key = `work:${work.id}`;
      const playing = player.key === key;
      const audio = work.kind === "audio";
      const meta = [
        kinds().find(([id]) => id === work.kind)?.[1],
        job ? progress(job) : loadError && ["project", "book"].includes(work.kind) ? L("状态未知", "Status unknown") : audio ? L("仅有音频，可先转写", "Audio only. Transcription available.") : work.kind === "book" ? L(`${work.built ?? 0} / ${work.chapters} 章`, `${work.built ?? 0} / ${work.chapters} chapters`) : work.kind === "project" && !work.file ? L("草稿", "Draft") : L("已完成", "Complete"),
        !running(job) && work.durationMs ? clock2(work.durationMs) : "",
        ago(work.at)
      ].filter(Boolean).join(" · ");
      const listen = () => play(key, { work: work.id }).catch((e) => setError(e.message));
      const open = () => audio ? listen() : onOpen?.(work);
      return h(
        "div",
        { className: "ve-entry", key: work.id, "data-studio-work": work.kind },
        h(
          "div",
          { className: "ve-grow" },
          h(
            "div",
            { className: "ve-row ve-tight" },
            button(open, [
              tile(audio ? playing ? "stop" : "play" : glyph[work.kind]),
              h(
                "span",
                { className: "ve-grow" },
                h("strong", { className: "ve-clip", title: work.title }, work.title),
                h("span", { className: "ve-dim" }, meta)
              ),
              running(job) ? h("span", { className: "ve-dim" }, `${job.percent}%`) : null,
              audio ? null : icon("arrow")
            ], "ve-item ve-grow"),
            recent ? null : button(
              () => setExpanded(expanded === work.id ? "" : work.id),
              "•••",
              "ve-lite",
              { "aria-expanded": expanded === work.id, "aria-label": L(`更多操作 · ${work.title}`, `More actions for ${work.title}`) }
            )
          ),
          !recent && expanded === work.id ? h(
            "div",
            { className: "ve-row ve-tight", style: { paddingBottom: 10, flexWrap: "wrap" } },
            running(job) ? button(() => control(job, "pause"), L("暂停", "Pause"), "ve-outline", { disabled }) : null,
            ["paused", "failed"].includes(job?.state) ? button(() => control(job, "resume"), L("继续制作", "Resume"), "ve-outline", { disabled }) : null,
            running(job) || ["paused", "failed"].includes(job?.state) ? button(() => control(job, "cancel"), L("取消任务", "Cancel task"), "ve-lite", { disabled }) : null,
            audio && work.file ? button(() => download(work.id, "audio", work.file.split(/[\\/]/).at(-1)).catch((e) => setError(e.message)), L("保存成品", "Save audio"), "ve-outline") : null,
            work.file && (audio || work.kind === "project") ? button(listen, [icon(playing ? "stop" : "play"), playing ? L("停止", "Stop") : L("播放", "Play")], "ve-outline") : null,
            audio && work.file && go ? button(() => {
              session.update({ file: work.file });
              go("listen");
            }, L("转写音频", "Transcribe audio"), "ve-outline") : null,
            work.file ? button(async () => {
              if (await copyText(work.file)) {
                setCopied(work.id);
                setTimeout(() => setCopied(""), 1500);
              } else setError(L("未能复制文件路径。", "Could not copy the path."));
            }, copied === work.id ? L("已复制", "Copied") : L("复制路径", "Copy path"), "ve-lite", { title: work.file }) : null,
            button(() => remove(work), L("移除记录", "Remove entry"), "ve-lite ve-edge", { disabled: disabled || running(job) || job?.state === "paused" })
          ) : null
        )
      );
    };
    const active = recent && jobs.find((job) => running(job) && !page?.works.some((w) => w.id === job.workId));
    const total = page?.total || 0;
    return h(
      "div",
      { className: recent ? "ve-gap" : "", "data-studio-works": "" },
      h(
        "div",
        { className: "ve-row" },
        h("strong", { className: recent ? "" : "ve-title" }, recent ? L("最近作品", "Recent works") : L("我的作品", "My works")),
        recent ? button(() => {
          session.update({ kind: "", offset: 0 });
          go("works");
        }, [L("查看全部", "View all"), icon("arrow")], "ve-lite ve-edge") : null
      ),
      recent ? null : h(
        "div",
        { className: "ve-row ve-tight ve-gap" },
        kinds().map(([id, name2]) => button(() => {
          if (kind !== id) navigate(id, 0);
        }, name2, "ve-filter", { key: id, "aria-pressed": kind === id }))
      ),
      error || loadError ? h(
        "div",
        { role: "alert", className: "ve-note ve-warn" },
        error || loadError,
        button(() => {
          setError("");
          refresh((n2) => n2 + 1);
        }, L("刷新", "Refresh"), "ve-lite")
      ) : null,
      active ? button(() => onOpen({ id: active.workId, kind: active.kind }), [icon("voice"), active.title, progress(active)], "ve-note") : null,
      !page ? loadError ? null : h("div", { className: "ve-dim ve-gap" }, L("读取中…", "Loading…")) : page.works.length ? h("div", { className: recent ? "" : "ve-card ve-gap", style: recent ? {} : { padding: "2px 12px" } }, page.works.map(row2)) : h(
        "div",
        { className: "ve-dim", style: { padding: "10px 0" } },
        recent ? L("生成的配音和转写会保存在这里。", "Your audio and transcripts will appear here.") : L("还没有作品。", "No works yet."),
        !recent && go ? button(() => go("create"), L("去创作", "Create"), "ve-lite") : null
      ),
      !recent && total > limit ? h(
        "div",
        { className: "ve-row ve-gap" },
        button(() => navigate(kind, offset - limit), L("上一页", "Previous"), "ve-outline", { disabled: !offset }),
        h("span", { className: "ve-dim" }, `${offset + 1}–${Math.min(offset + limit, total)} / ${total}`),
        button(() => navigate(kind, offset + limit), L("下一页", "Next"), "ve-outline", { disabled: offset + limit >= total })
      ) : null
    );
  }

  // sdk/recording.js
  async function openMicrophone(sampleRate, interrupted, signal) {
    signal?.throwIfAborted();
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 }, video: false });
    let context;
    let source;
    let node;
    let closed = false;
    function close() {
      if (closed) return;
      closed = true;
      signal?.removeEventListener("abort", close);
      for (const track of stream.getTracks()) {
        track.onended = null;
        track.stop();
      }
      if (node) node.onaudioprocess = null;
      source?.disconnect();
      node?.disconnect();
      context?.close()?.catch(() => {
      });
    }
    try {
      signal?.throwIfAborted();
      signal?.addEventListener("abort", close, { once: true });
      const Context = window.AudioContext || window.webkitAudioContext;
      context = new Context({ sampleRate });
      await context.resume();
      signal?.throwIfAborted();
      source = context.createMediaStreamSource(stream);
      node = context.createScriptProcessor(2048, 1, 1);
      for (const track of stream.getAudioTracks()) {
        if (track.readyState === "ended") throw new Error("Microphone disconnected");
        track.onended = interrupted;
      }
      return {
        sampleRate: context.sampleRate,
        close,
        start(add) {
          node.onaudioprocess = (event) => add(event.inputBuffer.getChannelData(0));
          source.connect(node);
          node.connect(context.destination);
        }
      };
    } catch (err2) {
      close();
      throw err2;
    }
  }

  // src/client/studio/recording.js
  function frameSender(id, sampleRate, update, failed) {
    let samples = [];
    let sequence = 0;
    let after = 0;
    let queue = Promise.resolve();
    function send() {
      if (!samples.length) return;
      const pcm = new Uint8Array(Int16Array.from(samples).buffer);
      samples = [];
      let binary = "";
      for (let i = 0; i < pcm.length; i += 8192) binary += String.fromCharCode(...pcm.subarray(i, i + 8192));
      const frame = { id, pcm: btoa(binary), sequence: sequence++ };
      queue = queue.then(async () => {
        const result = await api("recordingFrame", { ...frame, after });
        after += result.segments.length;
        update(result);
      });
      queue.catch(failed);
    }
    return {
      add(input) {
        for (const sample2 of input) samples.push(Math.round(Math.max(-1, Math.min(1, sample2)) * 32767));
        if (samples.length >= sampleRate / 2) send();
      },
      drain() {
        send();
        return queue;
      },
      async pause() {
        send();
        queue = queue.then(async () => {
          const result = await api("recordingPause", { id, after }, 12e4);
          after += result.segments.length;
          update(result);
        });
        return queue;
      }
    };
  }
  function RecordingNotes({ work, count, initial = [], onSaved }) {
    const [notes, setNotes] = useState(initial);
    const [busy, setBusy] = useState(false);
    const [preview, setPreview] = useState(null);
    const [error, setError] = useState("");
    useEffect(() => {
      let active = true;
      api("recordingStatus", { work: work.id }).then((r) => {
        if (active) setNotes((prev) => prev.length > r.notes.length ? prev : r.notes);
      }).catch((e) => {
        if (active) setError(e.message);
      });
      return () => {
        active = false;
      };
    }, [work.id]);
    async function organize(confirmed) {
      setBusy(true);
      setError("");
      setPreview(null);
      try {
        const result = await api("recordingOrganize", { work: work.id, ...preview, confirmed }, 3e5);
        if (result.preview) setPreview(result.preview);
        else {
          setNotes(result.notes);
          onSaved?.(result.files);
        }
      } catch (e) {
        setError(e.message);
      } finally {
        setBusy(false);
      }
    }
    return h(
      "div",
      { "data-recording-notes": "" },
      notes.map((n2) => h(
        "div",
        { key: n2.through, className: "ve-note", style: { whiteSpace: "pre-wrap" } },
        h("strong", null, L("已整理到 ", "Organized through "), clock(n2.endMs)),
        h("div", null, n2.text)
      )),
      h(
        "div",
        { className: "ve-row ve-gap" },
        button(
          () => organize(false),
          [icon("spark"), busy ? L("整理中…", "Organizing…") : L("整理到这里", "Organize up to here")],
          "ve-outline",
          { disabled: busy || Boolean(preview) || count <= (notes.at(-1)?.through ?? 0), "data-recording-organize": "" }
        ),
        notes.length ? h("span", { className: "ve-dim" }, L("只整理新增定稿", "New finalized text only")) : null
      ),
      preview ? h(
        "div",
        { className: "ve-note" },
        h("div", null, L("将向 DSH 模型发送以下范围的定稿文字，可能消耗模型额度。", "Send the finalized text in this range to the DSH model. Model charges may apply.")),
        h(
          "div",
          { style: { overflowWrap: "anywhere" } },
          preview.target,
          " · ",
          clock(preview.startMs),
          " – ",
          clock(preview.endMs),
          " · ",
          L(`${preview.chars} 字符`, `${preview.chars} characters`)
        ),
        h(
          "div",
          { className: "ve-row ve-gap" },
          button(() => organize(true), L("确认发送并整理", "Send and organize"), "ve-primary"),
          button(() => setPreview(null), L("取消", "Cancel"))
        )
      ) : null,
      h(Message, { error })
    );
  }
  function RecordingBar({ onSegment, onDone, onOpen, onReturn, visible = true, compact = false }) {
    const [state, setState] = useState("idle");
    const [error, setError] = useState("");
    const [model, setModel] = useState(null);
    const [result, setResult] = useState(null);
    const current = useRef(null);
    const callbacks = useRef({});
    const list = useRef(null);
    callbacks.current = { onSegment, onDone, onOpen: visible ? onOpen : void 0 };
    const load = (action = "") => api("asrLocal", { do: action }).then(setModel).catch((e) => setError(e.message));
    useEffect(() => {
      if (visible) load();
    }, [visible]);
    useEffect(() => {
      return () => {
        const run = current.current;
        current.current = null;
        if (run) {
          run.controller?.abort();
          run.stop?.();
        }
      };
    }, []);
    useEffect(() => {
      if (!visible || !model?.installing) return void 0;
      const timer = setInterval(() => load(), 1e3);
      return () => clearInterval(timer);
    }, [visible, Boolean(model?.installing)]);
    useEffect(() => {
      if (list.current) list.current.scrollTop = list.current.scrollHeight;
    }, [result?.segments.length]);
    useEffect(() => {
      if (state !== "paused") return void 0;
      const run = current.current;
      const timer = setInterval(() => {
        api("recordingStatus", { id: run.id, after: run.segments.length }).catch((e) => {
          if (current.current === run) setError(e.message);
        });
      }, 45e3);
      return () => clearInterval(timer);
    }, [state]);
    function stop(run) {
      if (run.stopping) return;
      run.stopping = true;
      run.controller?.abort();
      run.mic?.close();
      run.mic = null;
      if (current.current === run) setState("ending");
      const done2 = async () => {
        await run.sender.drain().catch(() => {
        });
        const saved = await api("recordingStop", { id: run.id }, 3e5);
        if (current.current !== run) return;
        run.update(saved, true);
        setState("done");
        if (saved.work) callbacks.current.onDone?.(saved.work);
        if (saved.work && !saved.errors.length) callbacks.current.onOpen?.(saved.work);
      };
      done2().catch((e) => {
        if (current.current !== run) return;
        setState("done");
        setError(e.message);
      });
    }
    async function start(resume = false) {
      const run = resume ? current.current : {};
      current.current = run;
      run.controller = new AbortController();
      setError("");
      setState("starting");
      if (!resume) setResult(null);
      const fail = (err2) => {
        if (current.current === run) setError(err2.message);
        if (run.stop) run.stop();
        else {
          run.controller.abort();
          run.mic?.close();
          if (current.current === run) {
            current.current = null;
            setState("idle");
          }
        }
      };
      try {
        const mic = await openMicrophone(run.sampleRate || 16e3, () => fail(new Error(L("麦克风已断开", "Microphone disconnected"))), run.controller.signal);
        if (current.current !== run || run.stopping) return mic.close();
        run.mic = mic;
        if (!resume) {
          const info = await api("recordingStart", { confirmed: true, sampleRate: mic.sampleRate });
          run.id = info.id;
          run.sampleRate = mic.sampleRate;
          run.stop = () => stop(run);
          run.segments = [];
          run.update = (data, final = false) => {
            if (current.current !== run) return;
            const added = final ? data.segments.slice(run.segments.length) : data.segments;
            run.segments = run.segments.concat(added);
            setResult({ ...data, segments: run.segments });
            for (const s of added) callbacks.current.onSegment?.(s);
          };
          run.sender = frameSender(run.id, run.sampleRate, run.update, fail);
          if (current.current !== run) return run.stop();
          run.update(info);
        }
        if (mic.sampleRate !== run.sampleRate) throw new Error(L("麦克风采样率已改变，请重新录音", "Microphone sample rate changed. Start a new recording."));
        mic.start(run.sender.add);
        setState("live");
      } catch (e) {
        run.mic?.close();
        if (current.current !== run || run.stopping) return;
        setState(resume ? "paused" : "idle");
        setError(e.name === "NotAllowedError" ? L("请在系统设置中允许 DSH 使用麦克风", "Allow microphone access for DSH in system settings") : e.message);
        if (!resume) run.stop?.();
      }
    }
    function cancelStart() {
      const run = current.current;
      run.controller.abort();
      run.mic?.close();
      current.current = null;
      setState("idle");
    }
    async function pause() {
      const run = current.current;
      run.mic?.close();
      run.mic = null;
      setState("pausing");
      try {
        await run.sender.pause();
        if (current.current === run && !run.stopping) setState("paused");
      } catch (e) {
        setError(e.message);
        run.stop();
      }
    }
    const idle = state === "idle";
    const done = state === "done";
    const active = state === "live";
    const paused = state === "paused";
    if (!visible && (idle || done)) return null;
    const control = h(
      "div",
      { className: "ve-row", role: "status" },
      h(
        "strong",
        { style: { color: active ? T.danger : T.secondary, fontVariantNumeric: "tabular-nums" } },
        active ? L("● 录音中", "● Recording") : paused ? L("已暂停", "Paused") : done ? L("已结束", "Finished") : state === "starting" ? L("正在启动…", "Starting…") : L("保存中…", "Saving…"),
        "　",
        clock(result?.durationMs ?? 0)
      ),
      !visible ? button(onReturn, L("返回录音", "Return to recording")) : null,
      h("span", { style: { flex: "1 0 0" } }),
      active ? button(pause, L("暂停", "Pause"), "ve-outline") : paused ? button(() => start(true), L("继续", "Resume"), "ve-outline") : null,
      state === "starting" && !current.current?.stop ? button(cancelStart, L("取消", "Cancel"), "ve-outline") : null,
      active || paused || state === "pausing" || state === "starting" && current.current?.stop ? button(() => current.current.stop(), [icon("stop", 14), L("结束", "Stop")], "ve-outline", { "data-recording-stop": "" }) : null,
      done && result?.work && onOpen ? button(() => onOpen(result.work), L("打开作品", "Open work"), "ve-outline") : null,
      done ? button(() => setState("idle"), L("再录一段", "Record again")) : null
    );
    if (!visible) return h("div", { className: "ve-note ve-warn" }, control, h(Message, { error }));
    return h(
      "div",
      { className: "ve-card ve-pane", "data-studio-record": state },
      idle ? h(
        "div",
        { style: { display: "grid", justifyItems: "center", gap: 12, padding: compact ? "4px 0" : "26px 0", textAlign: "center" } },
        compact ? null : tile("mic"),
        h("strong", { className: "ve-title" }, L("录音并转成文字", "Record and transcribe")),
        h("div", { className: "ve-dim" }, L("本机识别 · 停顿后出字", "On-device recognition · Text appears after pauses")),
        h("div", { className: "ve-dim" }, L("开始后使用麦克风，音频和逐字稿会持续保存到本机 DSH 作品。", "Starting uses the microphone and saves audio and text to DSH Works on this computer.")),
        model && !model.ready ? h(
          "div",
          { className: "ve-note" },
          L("本机模型暂不可用。可以先录音，之后补转写。", "Local model unavailable. Record now and transcribe later."),
          model.sherpa ? model.installing ? button(() => load("cancel"), L("取消下载", "Cancel download") + " " + Math.round(model.installing.done / model.installing.total * 100) + "%") : button(() => load("download"), L("下载识别模型", "Download model") + " · " + Math.round(model.modelBytes / 1e6) + " MB") : null,
          h(Message, { error: model.error })
        ) : null,
        button(() => start(), [icon("mic"), L("开始录音", "Start recording")], "ve-primary", { "data-recording-start": "" })
      ) : h(
        "div",
        null,
        control,
        h("div", { className: "ve-dim" }, L("本机保存 · 停顿后出字", "Saved locally · Text appears after pauses")),
        h(
          "div",
          { ref: list, style: { maxHeight: 330, overflowY: "auto", marginTop: 14 } },
          result?.segments.map((s) => h(
            "div",
            { key: s.id, className: "ve-row", style: { alignItems: "baseline", marginBottom: 8 } },
            h("span", { className: "ve-dim" }, clock(s.startMs)),
            h("span", { className: "ve-grow" }, s.text)
          ))
        ),
        result?.errors.map((e, i) => h(
          "div",
          { className: "ve-note ve-warn", key: i },
          clock(e.startMs),
          " ",
          L("这一段未能转写。音频已保存，可在作品中补转写。", "This section could not be transcribed. Audio saved. Retry in Works.")
        )),
        result?.work && !compact ? h(RecordingNotes, { key: result.work.id, work: result.work, count: result.segments.length }) : null
      ),
      h(Message, { error })
    );
  }
  var Recording = RecordingBar;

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
  var LANGS2 = () => [["auto", L("自动判断", "Auto")], ["zh", L("普通话", "Mandarin")], ["en", L("英语", "English")], ["yue", L("粤语", "Cantonese")], ["ja", L("日语", "Japanese")], ["ko", L("韩语", "Korean")]];
  var gbOf = (n2) => `${Math.round(n2 / 1e6)} MB`;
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
  function NewTranscript({ onDone, initialFile = "", file: controlled, onFileChange }) {
    const [path, setPath] = useState(initialFile);
    const file = controlled ?? path;
    const setFile = onFileChange ?? setPath;
    const [drag, setDrag] = useState(false);
    const [options, setOptions] = useState(false);
    const [engine, setEngine] = useState("local");
    const [language, setLanguage] = useState("auto");
    const [speakers, setSpeakers] = useState(false);
    const [plan, setPlan] = useState(null);
    const [busy, setBusy] = useState("");
    const [confirm, setConfirm] = useState(null);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");
    const [local, loadLocal] = useLocalAsr();
    const chosen = engine;
    useEffect(() => {
      let active = true;
      setPlan(null);
      setConfirm(null);
      setError("");
      if (!file.trim()) return void 0;
      const timer = setTimeout(() => {
        api("studioTranscribePlan", { file: file.trim(), engine: chosen, language, speakers: chosen === "xfyun" && speakers }, 6e4).then((value) => {
          if (active) setPlan(value);
        }).catch((error2) => {
          if (active) setError(error2.message);
        });
      }, 300);
      return () => {
        active = false;
        clearTimeout(timer);
      };
    }, [file, chosen, language, speakers]);
    const pick = async (f) => {
      if (!f || busy) return;
      setConfirm(null);
      setBusy("upload");
      setError("");
      try {
        const path2 = await uploadFile2(f);
        setFile(path2);
      } catch (e) {
        setError(e.message);
      } finally {
        setBusy("");
      }
    };
    const run = async (confirmed = false) => {
      if (busy) return;
      const key = confirmed ? confirm?.key : void 0;
      setBusy("run");
      setError("");
      setNotice(chosen === "local" ? L("本机转写中，长音频要几分钟…", "Transcribing on this computer…") : "");
      setConfirm(null);
      try {
        for (let round = 0; round < 40; round += 1) {
          const r = await api("studioTranscribe", { file: file.trim(), engine: chosen, language, speakers: chosen === "xfyun" && speakers, confirmed, key }, chosen === "local" ? 18e5 : 12e4);
          if (r.needConfirm) return setConfirm({ durationMs: r.durationMs, key: r.key });
          if (r.empty) return setError(r.hint);
          if (r.running) {
            setNotice(L(`讯飞还在转写，已经等了 ${Math.round((round + 1) * 45 / 60)} 分钟左右…`, `Still transcribing… about ${Math.round((round + 1) * 45 / 60)} min so far`));
            confirmed = false;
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
    return h(
      "div",
      {
        className: "ve-card ve-pane" + (drag ? " ve-drag" : ""),
        onDragOver: (e) => {
          e.preventDefault();
          setDrag(true);
        },
        onDragLeave: () => setDrag(false),
        onDrop: (e) => {
          e.preventDefault();
          setDrag(false);
          if (!busy) pick(e.dataTransfer.files?.[0]);
        }
      },
      h(
        "div",
        { className: "ve-row" },
        tile("mic"),
        h("strong", { className: "ve-grow ve-clip", title: file }, file ? file.split(/[\\/]/).at(-1) : L("音频或视频", "Audio or video")),
        h(
          "label",
          { className: "ve-btn ve-outline", style: busy ? { opacity: 0.5, pointerEvents: "none" } : {} },
          busy === "upload" ? L("保存中…", "Saving…") : file ? L("更换文件", "Change file") : L("选文件", "Choose file"),
          h("input", { type: "file", accept: "audio/*,video/*", hidden: true, disabled: Boolean(busy), onChange: (e) => {
            pick(e.target.files?.[0]);
            e.target.value = "";
          } })
        )
      ),
      h("input", {
        value: file,
        onChange: (e) => {
          setFile(e.target.value);
          setPlan(null);
          setConfirm(null);
        },
        disabled: Boolean(busy),
        "aria-label": L("文件路径", "File path"),
        placeholder: L("拖入文件或填写本机路径", "Drop a file or enter a local path"),
        style: { ...S.input, marginTop: 12 }
      }),
      h(
        "div",
        { className: "ve-row ve-gap" },
        button(
          () => setOptions(!options),
          chosen === "local" ? L("本机识别 · 免费", "Local · Free") : L("讯飞 · 按时长收费", "iFLYTEK · Paid"),
          "ve-lite",
          { "aria-expanded": options, disabled: Boolean(busy) }
        ),
        button(
          () => run(false),
          busy === "run" ? L("转写中…", "Transcribing…") : L("开始转写", "Transcribe"),
          "ve-primary ve-edge",
          { "data-listen-run": "", disabled: !ready || Boolean(confirm) }
        )
      ),
      options ? h(
        "div",
        { className: "ve-note" },
        h(
          "div",
          { className: "ve-row" },
          ...[["local", L("本机 · 免费", "Local · Free")], ["xfyun", L("讯飞 · 收费", "iFLYTEK · Paid")]].map(([id, label3]) => button(() => {
            setEngine(id);
            setConfirm(null);
          }, label3, "ve-filter", { key: id, "data-listen-engine": id, "aria-pressed": chosen === id, disabled: Boolean(busy) }))
        ),
        h("div", { className: "ve-dim", style: { marginTop: 6 } }, chosen === "local" ? L("本机识别，支持普通话、英语、粤语、日语和韩语。", "On-device recognition for Mandarin, English, Cantonese, Japanese and Korean.") : L("音频发到讯飞，按时长收费。", "Audio goes to iFLYTEK. Charges depend on duration.")),
        chosen === "local" ? h(
          "label",
          { className: "ve-row ve-gap" },
          L("语种", "Language"),
          h(
            "select",
            { value: language, disabled: Boolean(busy), onChange: (e) => setLanguage(e.target.value), style: { ...S.input, width: "auto" } },
            LANGS2().map(([v, t]) => h("option", { key: v, value: v }, t))
          )
        ) : h(
          "label",
          { className: "ve-row ve-gap" },
          h("input", { type: "checkbox", disabled: Boolean(busy), checked: speakers, onChange: (e) => {
            setSpeakers(e.target.checked);
            setConfirm(null);
          } }),
          L("区分说话人", "Separate speakers")
        )
      ) : null,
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
      plan ? h(
        "div",
        { style: { fontSize: 12, color: plan.paid || plan.free ? T.ok : T.secondary, marginTop: 8 } },
        plan.free ? L(`${plan.durationMs ? `${minutes(plan.durationMs)}，` : ""}${plan.paid ? "转写过，直接出结果。" : "在这台电脑上转写，免费。"}`, plan.paid ? "Already transcribed." : "Transcribed on this computer, free.") : plan.paid ? L("这个文件转写过，直接出结果，不再扣费。", "Already transcribed; no extra cost.") : L(`${plan.durationMs ? `${minutes(plan.durationMs)}，` : ""}用讯飞极速录音转写，按时长扣你的讯飞额度。`, `${plan.durationMs ? `${minutes(plan.durationMs)}; ` : ""}uses your iFLYTEK transcription quota by length.`)
      ) : null,
      confirm ? h(
        "div",
        { style: { ...S.muted, margin: "8px 0", padding: "8px 10px", borderRadius: 8, background: T.layer } },
        h("strong", { style: { display: "block", overflowWrap: "anywhere" } }, file),
        L(`将音频发送到讯飞极速录音转写，按时长扣你的讯飞额度${confirm.durationMs ? `（${minutes(confirm.durationMs)}）` : ""}。`, `Send audio to iFLYTEK and use your transcription quota${confirm.durationMs ? ` for ${minutes(confirm.durationMs)}` : ""}.`),
        h(
          "div",
          { className: "ve-row ve-gap" },
          button(() => run(true), L("确认发送并转写", "Send and transcribe"), "ve-primary"),
          button(() => setConfirm(null), L("取消", "Cancel"))
        )
      ) : null,
      h(Message, { error, notice })
    );
  }
  var SPEAKER_COLORS = ["#3b82f6", "#d9822b", "#2ea043", "#a371f7", "#db61a2", "#0e9f9f"];
  function TranscriptView(props) {
    const { id, onBack } = props;
    const [data, setData] = useState(null);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");
    const [query, setQuery] = useState("");
    const [retrying, setRetrying] = useState(false);
    const chat = useAddToChat(props);
    useEffect(() => {
      api("studioTranscript", { id }).then((r) => r.work.recording ? api("recordingStatus", { work: id }) : r).then(setData).catch((e) => setError(e.message));
    }, [id]);
    const clip = useClip(data ? { work: id, file: "source" } : null, data?.work.at, { decode: false });
    if (error && !data) return h("div", null, h("button", { type: "button", onClick: onBack, style: small() }, L("← 返回", "← Back")), h(Message, { error }));
    if (!data) return h("div", { style: S.muted }, L("读取转写…", "Loading…"));
    const { work, segments } = data;
    const retry = async () => {
      setRetrying(true);
      setError("");
      try {
        setData(await api("recordingRetry", { work: id }, 18e5));
      } catch (e) {
        setError(e.message);
      } finally {
        setRetrying(false);
      }
    };
    const saveAs = async (file) => {
      try {
        const path = file === "source" ? work.source : work.files[file];
        await download(id, file, path.split(/[\\/]/).at(-1));
      } catch (e) {
        setError(e.message);
      }
    };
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
        props.onOpen && segments.length ? h("button", { type: "button", "data-transcript-redub": "", onClick: async () => {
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
        { className: "ve-row", style: { marginBottom: 12 } },
        h("span", { className: "ve-dim" }, L("导出", "Export")),
        work.recording ? button(() => saveAs("source"), "WAV", "ve-lite") : null,
        ...["txt", "srt", "vtt", "json"].filter((f) => work.files[f]).map((f) => button(() => saveAs(f), f.toUpperCase(), "ve-lite", { key: f })),
        work.files.summary ? button(() => saveAs("summary"), L("整理稿", "Notes"), "ve-lite") : null
      ),
      work.recording && (!segments.length || data.errors?.length) ? h(
        "div",
        { className: "ve-note ve-warn" },
        data.errors?.map((s, i) => h("div", { key: i }, clock(s.startMs), " – ", clock(s.endMs), " ", L("此段转写失败", "Transcription failed"))),
        button(retry, retrying ? L("补转写中…", "Transcribing…") : L("本机补转写", "Retry locally"), "ve-outline", { disabled: retrying })
      ) : null,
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
        !shown.length ? h("div", { style: { ...S.muted, padding: 12 } }, query ? L("没找到。", "No match.") : L("没有识别出文字", "No text recognized")) : null
      ),
      h(RecordingNotes, {
        work,
        count: segments.length,
        initial: data.notes,
        onSaved: (files) => setData((old) => ({ ...old, work: { ...old.work, files } }))
      })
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
  function useVoices() {
    const [data, setData] = useState(null);
    const [error, setError] = useState("");
    useEffect(() => {
      let seq = 0;
      const refresh = () => {
        const id = ++seq;
        loadVoices().then((d) => {
          if (seq === id) {
            setData(d);
            setError("");
          }
        }).catch((e) => {
          if (seq === id) {
            setData(null);
            setError(e.message);
          }
        });
      };
      refresh();
      sourceListeners.add(refresh);
      return () => {
        seq++;
        sourceListeners.delete(refresh);
      };
    }, []);
    return { data, error };
  }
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
  function VoicePicker({ value, onChange, compact, emptyLabel, lang: lang2, trialText, hidePreview }) {
    usePlayer();
    const { data: raw, error: loadError } = useVoices();
    const data = raw && lang2 ? { ...raw, providers: raw.providers.map((p) => ({ ...p, voices: p.voices.filter((v) => v.lang === lang2 || v.languages?.includes(lang2)) })).filter((p) => p.voices.length) } : raw;
    const [error, setError] = useState("");
    const [providerId, setProviderId] = useState("");
    useEffect(() => {
      if (!value && !emptyLabel && voiceInfo(data, "").ready) onChange?.(data.default.code);
    }, [raw]);
    if (loadError) return h("div", { style: { ...S.muted, color: T.danger } }, loadError);
    if (!data) return h("div", { style: S.muted }, L("读取声音…", "Loading voices…"));
    if (lang2 && !data.providers.length) return h("div", { style: { ...S.muted, color: T.danger } }, L("勾选的声音来源里没有说这种语言的声音：到「声音来源」勾选 Edge（免费，有十几种外语）", "No ticked source speaks this language: tick Edge under Sources"));
    const owner = data.providers.find((p) => p.voices.some((v) => v.code === value));
    const current = owner?.id || data.providers.find((p) => p.id === providerId)?.id || data.providers.find((p) => p.ready && p.voices.length)?.id || data.providers[0]?.id;
    const provider = data.providers.find((p) => p.id === current);
    const voice = provider?.voices.find((v) => v.code === value);
    const select2 = { ...S.input, width: "auto", minWidth: 0, flex: compact ? "1 1 120px" : "0 1 auto" };
    const sample2 = !trialText && provider?.id === "xfyun" && voice?.hasSample;
    const canPlay = sample2 || voiceInfo(data, value).ready;
    const tryKey = `try:${value}:${trialText ?? ""}`;
    const tryIt = () => {
      if (!voice || !canPlay) return;
      setError("");
      const text = trialText || tryTextFor(lang2 || voice.lang);
      if (!sample2 && player.key !== tryKey && voiceInfo(data, value).paid && !confirmUsage(voice.name, [...text].length, true)) return;
      play(tryKey, sample2 ? { code: voice.code } : { code: voice.code, text }).catch((e) => setError(e.message));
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
        }, style: select2 },
        GROUPS.map((g) => {
          const list = data.providers.filter(g.test);
          return list.length ? h("optgroup", { key: g.id, label: g.title() }, list.map((p) => h("option", { key: p.id, value: p.id, disabled: !p.voices.length }, `${pname(p)}${p.ready ? "" : L("（现在用不了）", " (unavailable)")}`))) : null;
        })
      ),
      h(
        "select",
        { "aria-label": L("音色", "Voice"), value: voice ? value : "", onChange: (e) => {
          const v = provider.voices.find((x) => x.code === e.target.value);
          onChange?.(e.target.value, v, v ? provider : null);
        }, style: { ...select2, flex: "1 1 160px" } },
        emptyLabel ? h("option", { value: "" }, emptyLabel) : voice ? null : h("option", { value: "" }, L("选一个音色", "Choose a voice")),
        (provider?.voices ?? []).map((v) => h("option", { key: v.code, value: v.code }, [v.name, genderOf(v.gender), v.style, v.paid ? L("收费", "Paid") : ""].filter(Boolean).join(" · ")))
      ),
      hidePreview ? null : h("button", { type: "button", onClick: tryIt, disabled: !voice || !canPlay, style: { ...S.button, height: 30 } }, player.key === tryKey ? player.loading ? "…" : L("停止", "Stop") : L("试听", "Listen")),
      error ? h("div", { role: "alert", style: { ...S.muted, color: T.danger } }, error) : null,
      voice && provider?.ready && voice.status === "denied" ? h("span", { style: { ...S.muted, color: T.danger } }, L("音色未授权，请重新选择。", "This voice is not licensed. Choose another.")) : null,
      provider && !provider.ready ? h("div", { style: { fontSize: 11.5, color: T.danger, flexBasis: "100%" } }, provider.reason) : null
    );
  }

  // src/client/studio/home.js
  var sample = () => L("天还没亮，巷口的面馆就开门了。\n一碗热汤，几片葱花。\n这座城市的早晨，就从这一口开始。", "Before dawn, the noodle shop on the corner opens its doors.\nA bowl of hot broth, a few chopped scallions.\nThe city wakes up with the first bite.");
  var duration = (ms) => {
    const minutes2 = Math.ceil(ms / 6e4);
    if (minutes2 > 90) return L(`${(ms / 36e5).toFixed(1)} 小时`, `${(ms / 36e5).toFixed(1)} h`);
    if (ms >= 6e4) return L(`${minutes2} 分钟`, `${minutes2} min`);
    return L(`${Math.ceil(ms / 1e3)} 秒`, `${Math.ceil(ms / 1e3)} s`);
  };
  function Estimate({ voice, chars: chars2, paid, limited, hasCost }) {
    const [estimate, setEstimate] = useState(null);
    useEffect(() => {
      let active = true;
      setEstimate(null);
      const timer = setTimeout(() => api("studioEstimate", { voice, chars: chars2 }).then((r) => {
        if (active) setEstimate(r);
      }).catch(() => {
      }), 350);
      return () => {
        active = false;
        clearTimeout(timer);
      };
    }, [voice, chars2]);
    const time = estimate?.etaMs ? duration(estimate.etaMs) : L("正在估算", "estimating");
    const audio = duration(estimate?.durationMs || chars2 * 240);
    const cost = hasCost ? "" : paid ? L(`约 ${chars2} 字付费额度`, `about ${chars2} paid characters`) : limited ? L("限时免费", "Limited free use") : L("免费", "free");
    return h("div", { className: "ve-dim", style: { padding: "6px 0" } }, L(`制作耗时 ${time} · 成品约 ${audio}`, `Production ${time} · Audio about ${audio}`), cost ? " · " + cost : "");
  }
  var formats = () => [
    ["project", L("普通配音", "Dubbing")],
    ["book", L("分章有声书", "Audiobook")],
    ["timed", L("按字幕时间配音", "Subtitle timing")]
  ];
  function Writer({ session, state, go, onOpen, chars: chars2, format }) {
    usePlayer();
    const { content, name: name2, busy } = state;
    const update = session.update;
    const input = useRef(null);
    const active = useRef(false);
    useEffect(() => {
      active.current = true;
      return () => {
        active.current = false;
      };
    }, []);
    const [drag, setDrag] = useState(false);
    const [picking, setPicking] = useState(false);
    const { data, error } = useVoices();
    const auto = draftPurpose(format, content);
    const purpose = state.purpose || auto;
    const { provider, voice, ready, network, paid, limited } = currentVoice(data, state.voice, purpose);
    const guide = data?.guide;
    const recommended = guide?.models.find((m) => m.id === guide.ranks[purpose]?.[0]);
    const models = (task) => {
      update({ modelChoice: { purpose: task } });
      go("sources");
    };
    const billing = useDraftCost({ provider, voice, content, format });
    const preview = firstLine(content, format);
    const engine = voice?.code.split(":")[0];
    const controlled = ["ming", "kokoro-onnx"].includes(engine);
    const delivery = controlled && state.delivery?.engine === engine ? state.delivery.options : {};
    const trialKey = `preview:${voice?.code}:${preview}:${JSON.stringify(delivery)}`;
    const playing = player.key === trialKey;
    const reset = { error: "", notice: "", unfinished: null };
    const edit = (patch) => {
      if (player.key.startsWith("preview:")) stopPlayer();
      update({ ...reset, ...patch });
    };
    const take = async (f) => {
      if (!f || session.read().busy) return;
      const text = textFile.test(f.name);
      if (/\.doc$/i.test(f.name)) return update({ error: L("请把旧版 Word 文件另存为 .docx 后导入。", "Save the old Word file as .docx before importing.") });
      if (!text && !mediaFile.test(f.name)) return update({ error: L("请选择文字、字幕、音频或视频文件。", "Choose text, subtitles, audio or video.") });
      if (text && content.trim() && !window.confirm(L("用文件内容替换当前文稿？", "Replace your current draft with this file?"))) return;
      update({ busy: "upload", error: "", notice: "" });
      try {
        if (text) {
          const word = /\.docx$/i.test(f.name);
          const value = word ? await docxText(f).catch(() => {
            throw new Error(L("无法读取 Word 正文。请使用未加密的 .docx，或另存为 TXT。", "Could not read Word text. Use an unencrypted .docx or export to TXT."));
          }) : await f.text();
          if (!value.trim()) throw new Error(L("文件里没有文字。", "The file is empty."));
          edit({ content: value, name: f.name, format: "" });
        } else {
          const file = await uploadFile(f);
          update({ file, mode: "listen" });
        }
      } catch (e) {
        update({ error: e.message });
      } finally {
        update({ busy: "" });
      }
    };
    const listen = async () => {
      if (playing) return stopPlayer();
      if (!ready || !preview || busy) return;
      const trial = ["xfyun", "moss-pro"].includes(provider.id) ? [...preview].length : countChars(preview);
      if (paid && !confirmUsage(`${pname(provider)} · ${voice.name}`, trial, true, billing.conversion?.(trial))) return;
      update({ error: "", notice: "" });
      try {
        await play(trialKey, { code: voice.code, text: preview, ...delivery });
        if (active.current) billing.afterPreview?.();
      } catch (e) {
        if (active.current && preview === firstLine(session.read().content, format)) update({ error: e.message });
      }
    };
    const generate = async () => {
      if (!ready || !chars2 || session.read().busy) return;
      const amount = ["xfyun", "moss-pro"].includes(provider.id) ? billing.billable ?? 0 : chars2;
      const confirm = (value) => confirmUsage(pname(provider) + " · " + voice.name, value, false, billing.conversion?.(value));
      if (paid && amount > 0 && !confirm(amount)) return;
      stopPlayer();
      setPicking(false);
      update({ ...reset, busy: "create" });
      let work;
      try {
        const [action, body] = creationRequest({ content, name: name2, format }, voice.code);
        work = (await api(action, { ...body, ...delivery, draftOnly: true }, 6e5)).work;
        if (!work?.id) throw new Error(L("未能找到刚创建的作品，请检查作品列表。", "Check the works list for the new draft."));
        const result = await startProduction(
          work.id,
          paid && amount > 0,
          amount,
          (request) => api("studioJobStart", request, 18e4),
          (value) => active.current && confirm(value)
        );
        if (result.needConfirm) {
          const amount2 = result.paidChars ?? result.chars;
          return update({ unfinished: work, notice: L(`已保存文稿。还需确认 ${amount2} 字付费额度。请打开作品继续。`, `Draft saved. Open the work to confirm ${amount2} paid characters.`) });
        }
        if (!result.job?.id) throw new Error(L("未收到任务编号，请打开作品确认进度。", "No task ID received. Open the work to check progress."));
        if (active.current && session.read().nav === "create" && session.read().mode === "text") onOpen(work);
      } catch (e) {
        update({ error: e.message, unfinished: work ?? null });
      } finally {
        update({ busy: "", version: session.read().version + 1 });
      }
    };
    const voiceName = voice?.name || (data || error ? L("选择声音", "Choose voice") : L("读取声音…", "Loading…"));
    const voiceLabel = voice ? [network ? L("联网", "Online") : L("本机", "Local"), paid ? L("收费", "paid") : limited ? L("限时免费", "Limited free use") : L("免费", "free")].join(" · ") : "";
    const long = format === "book" || chars2 >= 1e4;
    const prompt = format === "timed" ? L("粘贴 SRT 或 VTT 字幕…", "Paste SRT or VTT subtitles…") : L("粘贴文稿，或拖入 Word、文本、字幕、音频或视频…", "Paste a script or drop Word, text, subtitles, audio or video…");
    return h(
      "div",
      {
        className: "ve-card" + (drag ? " ve-drag" : ""),
        onDragOver: (e) => {
          e.preventDefault();
          setDrag(true);
        },
        onDragLeave: (e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) setDrag(false);
        },
        onDrop: (e) => {
          e.preventDefault();
          setDrag(false);
          take(e.dataTransfer.files?.[0]);
        }
      },
      h(
        "div",
        { className: "ve-write" },
        h("textarea", {
          "data-home-content": "",
          "aria-label": L("配音文稿", "Script"),
          rows: chars2 > 300 ? 7 : 3,
          placeholder: prompt,
          value: content,
          readOnly: Boolean(busy),
          onChange: (e) => edit({ content: e.target.value, ...!e.target.value ? { name: "", format: "" } : {} })
        }),
        h(
          "div",
          { className: "ve-row ve-tight" },
          button(() => input.current?.click(), [icon("attach"), busy === "upload" ? L("读取中…", "Reading…") : L("导入文件", "Import file")], "ve-lite", { disabled: Boolean(busy) }),
          h("input", { ref: input, hidden: true, type: "file", accept: ".txt,.md,.docx,.srt,.vtt,audio/*,video/*", onChange: (e) => {
            take(e.target.files?.[0]);
            e.target.value = "";
          } }),
          name2 ? h("span", { className: "ve-dim ve-clip ve-grow", title: name2 }, name2) : null,
          h(
            "div",
            { className: "ve-row ve-edge ve-tight" },
            h("span", { className: "ve-dim" }, L(`${chars2} 字`, `${chars2} chars`), chars2 && !long && format !== "timed" ? L(` · 约 ${duration(chars2 * 240)}`, ` · about ${duration(chars2 * 240)}`) : ""),
            button(() => edit({ name: "", content: content ? "" : sample(), format: "" }), content ? L("清空", "Clear") : L("试用示例", "Try sample"), "ve-lite", { disabled: Boolean(busy) })
          )
        ),
        long && voice && chars2 ? h(Estimate, { voice: voice.code, chars: chars2, paid, limited, hasCost: !!billing.display }) : null,
        billing.display
      ),
      guide?.models.length ? h(
        "div",
        { className: "ve-row ve-make", "data-draft-guide": purpose, style: { flexWrap: "wrap" } },
        h(
          "label",
          { className: "ve-dim" },
          L("用途　", "Use  "),
          h(
            "select",
            {
              style: { ...S.input, width: "auto" },
              value: state.purpose || "",
              disabled: !!busy,
              onChange: (e) => edit({ purpose: e.target.value })
            },
            h("option", { value: "" }, L("自动 · ", "Auto · ") + purposes()[auto]),
            ["read", "video", "book", "dialogue"].map((id) => h("option", { key: id, value: id }, purposes()[id]))
          )
        ),
        recommended ? h(
          "span",
          { className: "ve-dim" },
          L("本机推荐 ", "Recommended · "),
          recommended.name,
          !recommended.ready ? L(" · 未安装", " · Not installed") : !recommended.on ? L(" · 未启用", " · Off") : ""
        ) : null,
        button(() => models(purpose), L("选择本机模型", "Choose local model"), "ve-lite ve-edge", { disabled: !!busy })
      ) : null,
      h(
        "div",
        { className: "ve-row ve-make", "data-home-direct": "" },
        h(
          "div",
          { className: "ve-row ve-tight" },
          button(
            () => setPicking(!picking),
            [orb(), h(
              "span",
              null,
              h("strong", null, voiceName),
              voice ? h("span", { className: "ve-dim ve-xs" }, "　", pname(provider)) : null
            ), icon("down")],
            "ve-voice",
            { disabled: Boolean(busy), "aria-expanded": picking, title: L("更换本次配音的声音", "Change voice for this script") }
          ),
          button(
            listen,
            [icon(playing ? "stop" : "play"), playing ? L("停止", "Stop") : L("试听首句", "Preview")],
            "ve-outline",
            { "data-home-preview": "", title: preview, disabled: !ready || !preview || Boolean(busy) }
          )
        ),
        h(
          "div",
          { className: "ve-row ve-edge" },
          h("span", { className: "ve-dim" }, voiceLabel),
          button(
            generate,
            busy === "create" ? L("正在创建…", "Creating…") : format === "book" ? L("生成有声书", "Create audiobook") : format === "timed" ? L("按字幕配音", "Dub subtitles") : L("生成配音", "Generate"),
            "ve-primary",
            { "data-home-create": format, disabled: !ready || !chars2 || Boolean(busy) || Boolean(state.unfinished) }
          )
        )
      ),
      controlled ? h(
        "div",
        { className: "ve-row", style: { flexWrap: "wrap" } },
        h(Delivery, {
          emotion: "",
          speed: 1,
          ...delivery,
          stepped: engine === "ming",
          disabled: Boolean(busy),
          onChange: (patch) => edit({ delivery: { engine, options: { ...delivery, ...patch } } })
        }),
        engine === "ming" ? button(() => go("design"), L("声音设计", "Voice design"), "ve-lite ve-edge", { disabled: Boolean(busy) }) : null
      ) : null,
      picking ? h(
        "div",
        { className: "ve-make" },
        h(VoicePicker, { compact: true, hidePreview: true, value: voice?.code || state.voice, onChange: (code) => edit({ voice: code }) }),
        h(
          "div",
          { className: "ve-row ve-gap" },
          button(() => edit({ voice: "" }), L("跟随默认", "Follow default"), "ve-lite", { disabled: !state.voice }),
          button(() => go("voices"), L("管理默认声音", "Manage default voice"), "ve-lite"),
          guide?.canDesign ? button(() => go("design"), L("声音设计", "Voice design"), "ve-lite") : null,
          guide?.canClone ? button(() => go("clone"), L("克隆声音", "Clone voice"), "ve-lite") : null,
          button(() => setPicking(false), L("完成", "Done"), "ve-outline ve-edge")
        )
      ) : null,
      data && !ready || error ? h(
        "div",
        { className: "ve-row ve-make" },
        h("span", { className: "ve-dim ve-grow" }, error || provider?.reason || L("当前声音不可用，请换声音或检查服务。", "This voice is unavailable. Choose another or check your services.")),
        button(() => go("sources"), L("设置声音来源", "Set up voices"), "ve-outline")
      ) : null
    );
  }
  function HomePage(props) {
    const { state, session, go, onOpen } = props;
    const { mode, busy, error, notice, content, name: name2, file } = state;
    const update = session.update;
    const ask = useRef(null);
    ask.current = useAskAI(props);
    const active = useRef(false);
    useEffect(() => {
      active.current = true;
      return () => {
        active.current = false;
      };
    }, []);
    const attach = async () => {
      const text = content.trim();
      update({ busy: "ai", error: "", notice: "" });
      try {
        const parts = [L("请用声音引擎处理这份素材。先给出方案，等我确认后再制作。", "Use the voice engine for this material. Propose a plan and wait for my approval.")];
        if (mode === "listen") parts.push(L(`文件：${file}`, `File: ${file}`));
        else if (text.length > 3e3) {
          const path = await uploadFile(new File([text], /\.(srt|vtt)$/i.test(name2) ? name2 : format === "timed" ? "script.srt" : "script.txt", { type: "text/plain" }));
          parts.push(L(`文稿：${path}`, `Script: ${path}`));
        } else parts.push(text);
        if (!active.current) return;
        const result = await ask.current(parts.join("\n"));
        update({ notice: ASK_NOTE[result]() });
      } catch (e) {
        update({ error: e.message });
      } finally {
        update({ busy: "" });
      }
    };
    const modes = [["text", L("文字配音", "Dubbing")], ["listen", L("文件转写", "Transcribe")], ["record", L("实时录音", "Record")]];
    const chars2 = import_react.default.useMemo(() => countChars(content), [content]);
    const format = import_react.default.useMemo(() => state.format || inferFormat(content, name2, chars2), [state.format, content, name2, chars2]);
    const pending = mode === "text" && state.unfinished;
    return h(
      "div",
      { "data-studio-home": "" },
      h(
        "div",
        { className: "ve-row ve-modes", role: "group", "aria-label": L("创作方式", "Create with") },
        modes.map(([id, label3]) => button(() => go(id), label3, "", { key: id, "data-mode": id, "aria-pressed": mode === id, disabled: Boolean(busy) }))
      ),
      mode === "record" ? null : mode === "listen" ? h(NewTranscript, { file, onFileChange: (path) => update({ file: path, error: "", notice: "" }), onDone: (id) => {
        if (active.current && session.read().mode === "listen") onOpen({ id, kind: "transcript" });
      } }) : h(Writer, { ...props, chars: chars2, format }),
      error || notice || pending ? h(
        "div",
        { role: error ? "alert" : "status", className: "ve-note" + (error ? " ve-warn" : "") },
        error || notice || L("文稿已保存。", "Draft saved."),
        pending ? button(() => onOpen(pending), L("打开作品", "Open work"), "ve-outline") : null
      ) : null,
      mode !== "record" ? h(
        "div",
        { className: "ve-row ve-tight", style: { marginTop: 6 } },
        mode === "text" ? h("select", {
          "aria-label": L("配音方式", "Production format"),
          value: format,
          disabled: Boolean(busy),
          onChange: (e) => update({ format: e.target.value, unfinished: null, error: "", notice: "" }),
          style: { ...S.input, fontSize: 12.5, width: "auto", border: 0, padding: "0 4px", cursor: "pointer" }
        }, formats().map(([id, label3]) => h("option", { key: id, value: id }, label3))) : null,
        button(() => go("translate"), L("翻译配音", "Translate"), "ve-lite", { disabled: Boolean(busy) }),
        (mode === "text" ? content.trim() : file) ? button(attach, [icon("spark"), L("添加到对话", "Add to chat")], "ve-lite ve-edge", { "data-home-ask": "", disabled: Boolean(busy) }) : null
      ) : null,
      mode === "text" ? h(
        "div",
        { className: "ve-gap" },
        h("strong", null, L("常用模板", "Templates")),
        button(() => go("solo"), [
          tile("mic"),
          h(
            "span",
            { className: "ve-grow" },
            h("strong", null, L("单人配音", "Solo dubbing")),
            h("span", { className: "ve-dim" }, L("AI 配音导演 · 克隆声音，按时间轴逐句编排语气、节奏与重音", "AI Voice Director · Clone your voice and direct timing, tone and emphasis"))
          ),
          state.solo?.step > 1 ? h("span", { className: "ve-dim" }, L("继续", "Continue")) : null,
          icon("arrow")
        ], "ve-item", { "data-template": "solo", disabled: !!busy })
      ) : null
    );
  }

  // src/client/studio/stage-frame.js
  var FrameContext = import_react.default.createContext(null);
  var StageFocus = import_react.default.createContext(null);
  function Divider({ frame, stacked }) {
    const [ratio, setRatio] = useState(66);
    function resize(value) {
      const percent = Math.min(76, Math.max(40, Math.round(value)));
      frame.current.style.setProperty("--ve-ratio", percent + "%");
      setRatio(percent);
    }
    return h("div", {
      className: "ve-divider",
      role: "separator",
      tabIndex: 0,
      "aria-label": L("调整舞台和对话大小", "Resize stage and chat"),
      "aria-orientation": stacked ? "horizontal" : "vertical",
      "aria-valuemin": 40,
      "aria-valuemax": 76,
      "aria-valuenow": ratio,
      onPointerDown: (e) => {
        if (e.button === 0) e.currentTarget.setPointerCapture(e.pointerId);
      },
      onPointerMove: (e) => {
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
        const box = frame.current.getBoundingClientRect();
        resize(100 * (stacked ? (e.clientY - box.top) / box.height : (e.clientX - box.left) / box.width));
      },
      onDoubleClick: () => resize(66),
      onKeyDown: (e) => {
        const step = { ArrowLeft: -3, ArrowUp: -3, ArrowRight: 3, ArrowDown: 3, Home: -100, End: 100 }[e.key];
        if (!step) return;
        e.preventDefault();
        resize(ratio + step);
      }
    });
  }
  function ViewSwitch({ mode, setMode }) {
    return h(
      "div",
      { className: "ve-switch", role: "group", "aria-label": L("舞台与对话", "Stage and chat") },
      ...[["stage", L("只看舞台", "Stage")], ["split", L("同屏", "Split")], ["chat", L("只看对话", "Chat")]].map(([key, label3]) => button(() => setMode(key), label3, "ve-lite", { key, "data-stage-mode": key, "aria-pressed": key === mode }))
    );
  }
  function StudioFrame({ children, StudioSession: StudioSession2 }) {
    const root = useRef(null);
    const native = useRef(null);
    const [focus, setFocus] = useState(null);
    const [owner, setOwner] = useState(null);
    const [collapsed, setCollapsed] = useState(false);
    const [stacked, setStacked] = useState(false);
    const [nav, setNav] = useState("");
    const [view, setView] = useState("");
    const id = owner?.sessionId;
    import_react.default.useLayoutEffect(() => {
      if (!id) return;
      setCollapsed(false);
      return sessionState(id).observe((state) => setNav(state.nav));
    }, [id]);
    import_react.default.useLayoutEffect(() => {
      if (!id) return;
      const content = root.current.closest("[data-conversation-content]");
      const check = (mutations) => {
        if (mutations?.every((m) => m.type === "childList" && m.target.closest?.("[data-chat-flow],[data-composer-seat]"))) return;
        if (content?.hasAttribute("data-conversation-session") && content.dataset.conversationSession !== id) return setOwner(null);
        const area = native.current;
        const current = area.querySelector("[data-ve-seat]") ? "studio" : area.querySelector("[data-chat-flow]") ? "chat" : "";
        setView(current);
        if (current !== "chat") setCollapsed(false);
      };
      check();
      const observer = new MutationObserver(check);
      observer.observe(native.current, { childList: true, subtree: true });
      if (content) observer.observe(content, { attributes: true, attributeFilter: ["data-conversation-session"] });
      const resize = new ResizeObserver(([entry]) => setStacked(entry.contentRect.width < 895));
      resize.observe(root.current);
      return () => {
        observer.disconnect();
        resize.disconnect();
      };
    }, [id]);
    const stage = nav === "stage";
    const visible = owner && (view === "studio" || stage && view === "chat");
    const mode = !visible ? "" : !stage ? "work" : view === "studio" ? "stage" : collapsed ? "chat" : "split";
    const setMode = (next) => {
      setCollapsed(next === "chat");
      if (next === "stage") {
        if (view !== "studio") openStudioTab(root.current);
      } else if (view !== "chat") openChatTab(root.current);
    };
    const chat = () => {
      setMode("split");
      requestAnimationFrame(() => composerFor(id)?.focus?.());
    };
    const panel = { root, mode, setMode, chat, setFocus };
    return h(
      FrameContext.Provider,
      { value: setOwner },
      h(
        "div",
        { ref: root, "data-ve-frame": mode, "data-ve-stacked": stacked || void 0, style: mode ? void 0 : { display: "contents" } },
        visible ? h(StudioSession2, { ...owner, key: id, panel }) : null,
        visible ? h(Divider, { frame: root, stacked }) : null,
        h(
          "div",
          { ref: native, "data-ve-native": "", style: mode ? void 0 : { display: "contents" } },
          h(StageFocus.Provider, { value: stage && visible ? focus : null }, children)
        )
      )
    );
  }

  // lib/director.js
  var CUES = [
    ["emphasis", "重读", "Emphasis"],
    ["whisper", "耳语", "Whisper"],
    ["soft", "轻声", "Soft"],
    ["slow", "放慢", "Slower"],
    ["fast", "加快", "Faster"],
    ["stress", "强调", "Stress"],
    ["forceful", "有力", "Forceful"],
    ["pause", "停顿", "Pause", true],
    ["sigh", "叹气", "Sigh", true],
    ["laughs", "轻笑", "Laugh", true],
    ["breath", "吸气", "Breath", true]
  ].map(([kind, zh2, en, point = false]) => ({ kind, zh: zh2, en, point }));
  var cueType = (kind) => CUES.find((c) => c.kind === kind);
  var CUE_LIMIT = 6;
  var endOf = (c) => c.start + (cueType(c.kind).point ? 0 : c.words.length);
  var order = (a, b) => a.start - b.start || endOf(a) - endOf(b);
  function validCues(cues, text) {
    if (cues === void 0) return true;
    if (!Array.isArray(cues) || cues.length > CUE_LIMIT) return false;
    for (const c of cues) {
      if (!cueType(c?.kind) || !Number.isSafeInteger(c.start) || c.start < 0 || typeof c.words !== "string" || !c.words.trim() || c.words.length > 80 || /[\uD800-\uDFFF]/u.test(c.words) || text != null && !text.startsWith(c.words, c.start)) return false;
    }
    const sorted = [...cues].sort(order);
    return sorted.every((c, i) => !i || c.start >= endOf(sorted[i - 1]) && !(c.start === sorted[i - 1].start && cueType(c.kind).point));
  }
  function cleanDelivery({ note, strength, cues }) {
    return { note: note.trim(), strength, ...cues?.length ? {
      cues: cues.map(({ kind, start, words }) => ({ kind, start, words })).sort(order)
    } : {} };
  }
  var plainNote = (text) => text.replace(/[()（）<>〈〉［］[\]【】\u0000-\u001f]/gu, " ").replace(/\s+/gu, " ").trim();
  var literal = (s) => s.replace(/[<>[\]]/g, (c) => ({ "<": "＜", ">": "＞", "[": "［", "]": "］" })[c]);
  function fishScript(text, direction) {
    const note = plainNote(direction?.note || "");
    let result = note ? "[" + note + "]" : "";
    const cues = direction?.cues ?? [];
    let offset = 0;
    if (validCues(cues, text)) {
      for (const c of [...cues].sort(order)) {
        result += literal(text.slice(offset, c.start));
        result += cueType(c.kind).point ? "[" + c.kind + "]" : "<" + c.kind + ">" + literal(c.words) + "</" + c.kind + ">";
        offset = endOf(c);
      }
    }
    return result + literal(text.slice(offset));
  }
  var FISH_USD_PER_MILLION_BYTES = 50;
  var fishBytes = (text) => new TextEncoder().encode(text).length;
  var fishCost = (bytes) => bytes * FISH_USD_PER_MILLION_BYTES / 1e6;

  // lib/solo-controls.js
  var SOLO_PRESETS = [
    { id: "chat", zh: "自然对话", en: "Conversation", emotion: "", pace: 1, guide: "像和朋友当面聊天，保留原声语气，转折处再变化。" },
    { id: "story", zh: "温柔讲述", en: "Gentle story", emotion: "", pace: 0.92, guide: "语气亲切，留出回味的时间，情绪跟着故事推进。" },
    { id: "explain", zh: "沉稳解说", en: "Calm narration", emotion: "中性", pace: 0.96, guide: "平稳清晰，数字和重要结论稍放慢，避免夸张。" },
    { id: "promo", zh: "活力口播", en: "Upbeat pitch", emotion: "高兴", pace: 1.08, guide: "轻快有感染力，亮点带出惊喜，关键信息说清楚。" }
  ];
  var SOLO_PACES = [0.92, 0.96, 1, 1.04, 1.08];
  var SOLO_BATCH = 24;
  var NOTE_LIMIT = 160;
  var SOLO_STRENGTHS = [
    { id: "natural", zh: "自然", en: "Subtle", guide: "保留原声，只带一点情绪，表达克制。" },
    { id: "moderate", zh: "适中", en: "Balanced", guide: "" },
    { id: "strong", zh: "强烈", en: "Expressive", guide: "保持原音色，加强情绪起伏和重音，表现鲜明。" }
  ];
  var supportsNotes = (voice) => /^(voxcpm2|mimo|fish):clone-/.test(voice);
  var suggestionKey = (draft) => supportsNotes(draft.voice) ? "notes-" + draft.preset : draft.preset;
  var manualSettings = (draft) => supportsNotes(draft.voice) ? draft.annotations : draft.edits;
  var validDelivery = (value, text) => validCues(value?.cues, text) && typeof value?.note === "string" && value.note.length <= NOTE_LIMIT && SOLO_STRENGTHS.some((s) => s.id === value.strength);
  function instructionFor(voice, delivery, text) {
    if (!supportsNotes(voice) || !validDelivery(delivery)) return "";
    const { note, cues = [], strength } = cleanDelivery(delivery);
    const clean = plainNote(note);
    const marks = validCues(cues, text) ? cues : [];
    if (!clean && !marks.length) return "";
    const instruction = SOLO_STRENGTHS.find((s) => s.id === strength).guide + clean;
    if (voice.startsWith("fish:")) return { note: instruction, cues: marks };
    const details2 = marks.map(({ kind, words, start }) => {
      const tag = cueType(kind);
      const repeated = text && text.indexOf(words) !== text.lastIndexOf(words);
      const where = repeated ? "第" + text.slice(0, start).split(words).length + "处" : "";
      return where + "「" + plainNote(words) + "」" + (tag.point ? "前" : "") + tag.zh;
    });
    return [instruction, ...details2].filter(Boolean).join("，");
  }
  function soloDirection(draft, id) {
    const preset = SOLO_PRESETS.find((p) => p.id === draft.preset);
    if (supportsNotes(draft.voice)) {
      const manual = draft.annotations[id];
      const suggested = draft.suggestions[suggestionKey(draft)]?.[id];
      const note = manual?.note ?? suggested?.note ?? "";
      const cues = manual?.cues ?? suggested?.cues;
      return { id, emotion: "", pace: manual?.pace ?? 1, delivery: { note, strength: draft.strength, ...cues?.length ? { cues } : {} } };
    }
    const value = draft.edits[id] ?? draft.suggestions[draft.preset]?.[id] ?? preset;
    return { id, emotion: draft.voice.startsWith("ming:") ? value.emotion : "", pace: value.pace };
  }

  // src/client/studio/delivery.js
  function Strength({ value, disabled, change }) {
    return h(
      "div",
      { className: "ve-row ve-tight", role: "group", "aria-label": L("演绎强度", "Intensity") },
      h("strong", null, L("演绎强度", "Intensity")),
      SOLO_STRENGTHS.map((s) => button(
        () => change(s.id),
        L(s.zh, s.en),
        "ve-filter ve-outline",
        { key: s.id, disabled, "aria-pressed": value === s.id, "data-strength": s.id }
      ))
    );
  }
  var cueName = (c) => L(c.zh, c.en);
  function DirectorInput({ id, text, delivery, change, disabled, revise }) {
    const { note, cues = [] } = delivery;
    const [selection, select2] = useState(null);
    const [feedback, setFeedback] = useState("");
    const [previous, setPrevious] = useState(null);
    const [asking, ask] = useState(false);
    const [error, setError] = useState("");
    const pick = (e) => {
      const { selectionStart: start, selectionEnd: end } = e.currentTarget;
      const words = text.slice(start, end);
      select2(words.trim() ? { start, words } : null);
      setError("");
    };
    const place = (kind) => {
      if (!selection) return;
      const added = { ...selection, kind };
      const next = cues.filter((c) => c.start !== added.start || cueType(c.kind).point !== cueType(kind).point);
      next.push(added);
      if (!validCues(next, text)) return setError(L("请选择不重叠的短语，每处最多 80 个字符，每句最多 " + CUE_LIMIT + " 处。", "Choose non-overlapping phrases, up to 80 characters each and " + CUE_LIMIT + " per line."));
      setError("");
      change({ cues: next.sort((a, b) => a.start - b.start) });
    };
    const label3 = L("情绪注释", "Delivery note");
    const kinds2 = (point) => CUES.filter((c) => c.point === point).map((c) => button(() => place(c.kind), cueName(c), "ve-filter ve-outline", {
      key: c.kind,
      disabled,
      "data-cue": c.kind,
      "aria-pressed": cues.some((item) => item.kind === c.kind && item.start === selection?.start && item.words === selection?.words)
    }));
    const request = async () => {
      if (await revise(feedback.trim())) {
        setPrevious({ note, cues });
        setFeedback("");
      }
    };
    return h(
      "div",
      { className: "ve-director", "data-director": id },
      h("textarea", {
        readOnly: true,
        rows: Math.min(5, 1 + Math.floor(text.length / 26)),
        value: text,
        onSelect: pick,
        onMouseUp: pick,
        "aria-label": L("选择台词片段 ", "Select words in line ") + id,
        className: "ve-director-words",
        spellCheck: false
      }),
      h(
        "div",
        { className: "ve-row ve-tight" },
        h("span", { className: "ve-dim" }, L("选中上方词语，设置读法或在词前插入声音", "Select words above to direct them or add a sound before them")),
        h("span", { className: "ve-dim ve-edge" }, cues.length + "/" + CUE_LIMIT)
      ),
      selection ? h(
        "div",
        { className: "ve-note", style: { margin: "5px 0" } },
        h("div", { className: "ve-row ve-tight" }, h("strong", null, "「" + selection.words + "」"), ...kinds2(false)),
        h(
          "div",
          { className: "ve-row ve-tight", style: { marginTop: 6 } },
          h("span", null, L("词前", "Before")),
          ...kinds2(true),
          button(() => {
            select2(null);
            setError("");
          }, L("完成", "Done"), "ve-lite ve-edge")
        )
      ) : null,
      error ? h("div", { role: "alert", className: "ve-warn" }, error) : null,
      cues.length ? h(
        "div",
        { className: "ve-row ve-tight", style: { marginTop: 6 } },
        cues.map((c, i) => {
          const type = cueType(c.kind);
          const name2 = "「" + c.words + "」" + (type.point ? L("前", " before") : "") + " · " + cueName(type);
          return button(
            () => change({ cues: cues.filter((_, n2) => i !== n2) }),
            name2 + " ×",
            "ve-cue",
            { key: i, disabled, "aria-label": L("移除 ", "Remove ") + name2, "data-remove-cue": i }
          );
        })
      ) : null,
      h(
        "label",
        { style: { display: "block", margin: "8px 0" } },
        h("span", { className: "ve-row ve-dim" }, label3, h("span", { className: "ve-edge" }, note.length + "/" + NOTE_LIMIT)),
        h("textarea", {
          value: note,
          disabled,
          maxLength: NOTE_LIMIT,
          rows: 2,
          "aria-label": label3 + " " + id,
          placeholder: L("例如，压住惊喜，最后几个字带一点笑意。", "Describe how the line should sound."),
          style: { ...S.input, height: "auto", padding: "7px 10px", marginTop: 3, resize: "vertical", lineHeight: 1.5 },
          onChange: (e) => change({ note: e.target.value })
        })
      ),
      revise ? h(
        "div",
        { className: "ve-row ve-tight", style: { marginBottom: 8 } },
        button(() => ask(!asking), [icon("spark", 14), L("给 AI 导演提要求", "Guide the director")], "ve-lite", { disabled, "aria-expanded": asking, "data-revise": "" }),
        previous ? button(() => {
          change(previous);
          setPrevious(null);
        }, L("恢复上一版", "Restore last version"), "ve-lite", { disabled }) : null,
        note || cues.length ? button(() => change({ note: "", cues: [] }), L("清空指导", "Clear direction"), "ve-lite ve-edge", { disabled }) : null,
        asking ? h(
          "div",
          { className: "ve-row", style: { width: "100%" } },
          h("input", {
            value: feedback,
            disabled,
            maxLength: NOTE_LIMIT,
            className: "ve-grow",
            "aria-label": L("导演要求", "Feedback"),
            placeholder: L("再克制一些，到最后三个字才流露悲伤", "More restrained, with sadness only at the end"),
            onChange: (e) => setFeedback(e.target.value),
            style: S.input
          }),
          button(request, L("调整这句", "Revise line"), "ve-outline", { disabled: disabled || !feedback.trim(), "data-request": "" }),
          h("span", { className: "ve-dim" }, L("将上下文、现有指导和要求发给 DSH 模型，可能消耗额度。", "Sends context, notes and feedback to DSH. Model charges may apply."))
        ) : null
      ) : null
    );
  }

  // src/client/studio/solo-draft.js
  function newSolo({ content, format, name: name2 }) {
    const timed = (format || inferFormat(content, name2, 0)) === "timed";
    return {
      step: 1,
      engine: "voxcpm2",
      voice: "",
      voiceName: "",
      text: timed ? content : "",
      file: timed ? name2 : "",
      title: "",
      lines: [],
      edits: {},
      annotations: {},
      showNotes: false,
      strength: "moderate",
      suggestions: {},
      preset: "chat",
      page: 0
    };
  }
  function replaceScript(text, file = "") {
    return { text, file, title: "", revision: "", lines: [], suggestions: {}, edits: {}, annotations: {}, showNotes: false, page: 0, work: null };
  }
  async function analyzeDraft(draft, submit, progress2) {
    const results = {};
    for (let start = 0; start < draft.lines.length; ) {
      if (!progress2(start)) return null;
      const lines = [];
      let size = 0;
      for (const line of draft.lines.slice(start, start + SOLO_BATCH)) {
        size += line.text.length;
        if (lines.length && size > 6e3) break;
        lines.push(line);
      }
      const end = start + lines.length;
      const context = supportsNotes(draft.voice) ? {
        notes: true,
        before: draft.lines.slice(Math.max(0, start - 2), start).map((l) => l.text.slice(-300)),
        after: draft.lines.slice(end, end + 2).map((l) => l.text.slice(0, 300))
      } : {};
      const { directions } = await submit({ lines, preset: draft.preset, model: draft.model, ...context });
      for (const d of directions) results[d.id] = d;
      start += lines.length;
    }
    return { ...draft.suggestions, [suggestionKey(draft)]: results };
  }

  // src/client/studio/solo.js
  var templates = () => [
    ["story", L("故事旁白", "Story"), L(
      "00:00 - 00:04 还记得小时候放过的那只风筝吗？\n00:04 - 00:08 你看，它又飞起来了！\n00:08 - 00:12 那一瞬间，我好像又回到了童年。",
      "00:00 - 00:04 Remember the kite we flew as kids?\n00:04 - 00:08 Look, it’s flying again!\n00:08 - 00:12 For a moment, I felt like a kid again."
    )],
    ["explain", L("教程解说", "Tutorial"), L(
      "00:00 - 00:03 拍夜景，画面太暗怎么办？\n00:03 - 00:07 先点一下屏幕，选中想拍的那张脸。\n00:07 - 00:11 再把旁边的小太阳轻轻往上拉。\n00:11 - 00:14 看，眼睛里的光出来了。",
      "00:00 - 00:03 Too dark for a portrait?\n00:03 - 00:07 First, tap the face on your screen.\n00:07 - 00:11 Now slide the little sun icon up.\n00:11 - 00:14 See that light in their eyes?"
    )],
    ["promo", L("产品口播", "Product pitch"), L(
      "00:00 - 00:03 出门骑车，钥匙放哪儿？\n00:03 - 00:07 看这里，腰包背面藏了一个小口袋。\n00:07 - 00:10 扣好钥匙，拉上拉链。\n00:10 - 00:12 走，出发！",
      "00:00 - 00:03 Going for a ride? Where do your keys go?\n00:03 - 00:07 This belt bag has a pocket hidden in the back.\n00:07 - 00:10 Clip your keys in and zip it up.\n00:10 - 00:12 Let’s ride!"
    )]
  ];
  var steps = () => [L("克隆声音", "Clone"), L("输入台词", "Script"), L("AI 配音导演", "AI Director"), L("生成配音", "Generate")];
  var pageSize = 10;
  var clock3 = (ms) => {
    const pad = (n2) => String(n2).padStart(2, "0");
    return [ms >= 36e5 ? pad(Math.floor(ms / 36e5)) : "", pad(Math.floor(ms / 6e4) % 60), pad(Math.floor(ms / 1e3) % 60)].filter(Boolean).join(":") + (ms % 1e3 ? "." + String(ms % 1e3).padStart(3, "0").replace(/0+$/, "") : "");
  };
  var summary = (lines) => L(`${lines.length} 句`, `${lines.length} lines`) + " · " + clock3(Math.max(...lines.map((l) => l.endMs)));
  var presetName = (p) => L(p.zh, p.en);
  var pageStyle = { padding: "var(--ve-pad)" };
  var fishEstimate = (scripts) => {
    const bytes = scripts.reduce((total, script) => total + fishBytes(script), 0);
    const usd = fishCost(bytes).toFixed(4);
    return L("约 " + bytes + " 字节 · $" + usd, "About " + bytes + " bytes · $" + usd);
  };
  var directed = (voice, line, setting) => fishScript(line.text, instructionFor(voice, setting.delivery, line.text));
  var dim = (text) => h("div", { className: "ve-dim" }, text);
  async function analyze(draft, token, session, edit) {
    const updated = await analyzeDraft(draft, (body) => api("studioSoloAnalyze", body, 165e3), (count) => {
      if (session.read().solo?.token !== token) return false;
      edit({ count });
      return true;
    });
    if (updated && session.read().solo?.token === token) edit({ suggestions: updated });
  }
  function Script({ draft, edit, run, next, session }) {
    const notes = supportsNotes(draft.voice);
    const input = useRef(null);
    const { text, file, busy } = draft;
    const take = (f) => {
      if (!f || busy) return;
      if (!/\.(txt|srt|vtt)$/i.test(f.name)) return edit({ error: L("请选择 TXT、SRT 或 VTT。", "Choose TXT, SRT or VTT.") });
      if (text.trim() && !window.confirm(L("替换模板里的配音稿和逐句设置？", "Replace this script and its line settings?"))) return;
      run("file", async () => edit(replaceScript(await f.text(), f.name)));
    };
    const prepare = (auto) => run("parse", async (token) => {
      const { lines, revision, model } = await api("studioSoloScript", { text });
      const title = draft.title || (file.replace(/\.[^.]+$/, "") || lines[0].text.split(/[。！？!?]/)[0]).slice(0, 23);
      const startAI = auto && !draft.suggestions[suggestionKey(draft)];
      next({ lines, revision, model, ...startAI ? { busy: "ai" } : {}, title: title.replace(/[\\/]/g, "-") || L("单人配音", "Solo") });
      if (startAI) await analyze({ ...draft, lines, model }, token, session, edit);
    });
    return h(
      "div",
      { onDragOver: (e) => e.preventDefault(), onDrop: (e) => {
        e.preventDefault();
        take(e.dataTransfer.files?.[0]);
      } },
      h(
        "div",
        { className: "ve-row" },
        h("strong", null, L("输入带起止时间的台词", "Enter lines with start and end times")),
        button(() => input.current?.click(), [icon("attach"), L("导入配音稿", "Import script")], "ve-outline ve-edge", { disabled: !!busy }),
        h("input", { ref: input, type: "file", hidden: true, accept: ".srt,.vtt,.txt", onChange: (e) => {
          take(e.target.files?.[0]);
          e.target.value = "";
        } })
      ),
      dim(L("可粘贴或拖入 SRT、VTT，也可按示例每行写一句。每条字幕单独调语气。", "Paste or drop SRT or VTT, or use one timed line per row. Each cue gets its own delivery.")),
      h("textarea", {
        value: text,
        rows: 9,
        readOnly: !!busy,
        placeholder: templates()[0][2],
        "aria-label": L("配音稿", "Timed script"),
        style: { ...S.input, height: "auto", padding: 12, fontSize: 15, lineHeight: 1.8, margin: "14px 0 10px", resize: "vertical" },
        onChange: (e) => edit(replaceScript(e.target.value, e.target.value ? file : ""))
      }),
      notes ? dim(L("继续后由 DSH 默认模型根据台词和时长逐句写情绪注释，可能消耗模型额度。可跳过并手动填写。", "Continue to send lines and timing to your default DSH model for delivery notes. Model charges may apply. You can skip this and edit manually.")) : null,
      h(
        "div",
        { className: "ve-row ve-gap" },
        !text.trim() ? h(
          "div",
          { className: "ve-row ve-tight" },
          dim(L("从示例起稿", "Start with")),
          templates().map(([preset, label3, sample2]) => button(() => edit({ ...replaceScript(sample2), preset }), label3, "ve-outline", { key: preset, disabled: !!busy }))
        ) : h("span", { className: "ve-clip ve-dim ve-grow" }, file || L("时间码不会被朗读", "Time codes are silent")),
        notes && text.trim() && !draft.suggestions[suggestionKey(draft)] ? button(() => prepare(false), L("跳过 AI", "Skip AI"), "ve-lite", { disabled: !!busy }) : null,
        button(() => prepare(notes), [notes && !draft.suggestions[suggestionKey(draft)] ? L("AI 配音导演", "AI Voice Director") : L("核对台词与演绎", "Review direction"), icon("arrow")], "ve-primary ve-edge", { disabled: !!busy || !text.trim() })
      )
    );
  }
  function Director({ draft, edit, run, next, cancel, session }) {
    const player2 = usePlayer();
    const { lines, voice, preset, page, suggestions, strength, showNotes } = draft;
    const busy = !!draft.busy;
    const ming = voice.startsWith("ming:");
    const fish = voice.startsWith("fish:");
    const notes = supportsNotes(voice);
    const edits = manualSettings(draft);
    const key = suggestionKey(draft);
    const analyzed = suggestions[key];
    const intensity = SOLO_STRENGTHS.find((s) => s.id === strength);
    const start = page * pageSize;
    const analyzeNow = (scene = preset) => run("ai", (token) => analyze({ ...draft, preset: scene }, token, session, edit));
    const choosePreset = (id) => {
      if (id === preset) return;
      edit({ preset: id });
      if (notes && analyzed && !suggestions[suggestionKey({ ...draft, preset: id })]) analyzeNow(id);
    };
    const row2 = (line) => {
      const { id } = line;
      const setting = soloDirection(draft, id);
      const change = (patch) => {
        const copy = { ...edits };
        if (patch) copy[id] = { ...notes ? edits[id] : setting, ...patch };
        else delete copy[id];
        edit(notes ? { annotations: copy } : { edits: copy });
      };
      const revise = async (feedback) => {
        let applied = false;
        await run("revise", async (token) => {
          const result = await api("studioSoloAnalyze", {
            notes: true,
            preset,
            model: draft.model,
            lines: [line],
            feedback,
            previous: setting.delivery,
            before: lines.slice(Math.max(0, id - 3), id - 1).map((l) => l.text.slice(-300)),
            after: lines.slice(id, id + 2).map((l) => l.text.slice(0, 300))
          }, 165e3);
          if (session.read().solo?.token !== token) return;
          const revised = result.directions[0];
          change({ note: revised.note, cues: revised.cues ?? [] });
          applied = true;
        });
        return applied;
      };
      const hasChange = setting.delivery?.note.trim() || setting.delivery?.cues?.length || setting.pace !== 1;
      const trial = (mode) => {
        const original = mode === "original";
        const compare = mode === "compare";
        const direction = original ? { id, pace: 1, emotion: "", ...notes ? { delivery: { note: "", strength } } : {} } : setting;
        const playKey = JSON.stringify(["solo", draft.revision, voice, mode, direction]);
        const playing = player2.key === playKey;
        const label3 = compare ? L("对比试听", "Compare") : original ? L("原声", "Original") : L("导演版", "Directed");
        const listen = () => {
          if (fish && !playing) {
            const scripts = [directed(voice, line, direction)];
            if (compare) scripts.unshift(fishScript(line.text));
            if (!confirmUsage("Fish Audio · Drama 3", scripts.reduce((n2, s) => n2 + [...s].length, 0), true, fishEstimate(scripts))) return;
          }
          play(playKey, { solo: { voice, line, direction, compare, confirmed: fish, nextStartMs: lines[id]?.startMs } }).catch((e) => edit({ error: e.message }));
        };
        return button(
          listen,
          [icon(playing ? "stop" : "play", 14), playing ? player2.loading ? L("加载中", "Loading") : L("停止", "Stop") : label3],
          compare ? "ve-primary" : original ? "ve-lite" : "ve-outline",
          {
            disabled: busy || notes && !original && !hasChange,
            title: compare ? L("先听原声，再听导演版", "Original followed by directed") : label3,
            "data-try": mode
          }
        );
      };
      return h(
        "div",
        { key: id, className: "ve-solo-line", "data-solo-line": id },
        h(
          "div",
          { className: "ve-row" },
          h("span", { className: "ve-dim" }, id, "　", clock3(line.startMs), " – ", clock3(line.endMs)),
          h("span", { className: "ve-dim ve-edge" }, edits[id] ? L("已手调", "Manual") : analyzed ? L("AI 建议", "AI suggestion") : notes ? L("无注释", "No note") : L("跟随全篇", "Preset"))
        ),
        notes && showNotes ? h(DirectorInput, { id, text: line.text, delivery: setting.delivery, change, revise, disabled: busy }) : h("div", { style: { fontSize: 15, margin: "4px 0 9px", overflowWrap: "anywhere" } }, line.text),
        h(
          "div",
          { className: "ve-row" },
          ming ? h(EmotionPicker, { value: setting.emotion, disabled: busy, onChange: (emotion) => change({ emotion }) }) : null,
          h(
            "label",
            { className: "ve-row ve-tight" },
            L("节奏", "Pace"),
            h("select", {
              style: { ...S.input, width: "auto", height: 29 },
              disabled: busy,
              value: setting.pace,
              onChange: (e) => change({ pace: Number(e.target.value) })
            }, SOLO_PACES.map((n2) => h("option", { key: n2, value: n2 }, n2 + "×")))
          ),
          edits[id] ? button(() => change(null), L("还原", "Revert"), "ve-lite", { disabled: busy }) : null,
          h("div", { className: "ve-row ve-edge ve-tight" }, trial("original"), trial("polished"), notes ? trial("compare") : null)
        )
      );
    };
    return h(
      "div",
      null,
      h("div", { className: "ve-row" }, h("strong", null, L("全篇风格", "Overall delivery")), dim(summary(lines))),
      h(
        "div",
        { className: "ve-row ve-tight", style: { margin: "10px 0" } },
        SOLO_PRESETS.map((p) => button(
          () => choosePreset(p.id),
          presetName(p),
          "ve-filter ve-outline",
          { key: p.id, "aria-pressed": preset === p.id, disabled: busy, "data-preset": p.id }
        ))
      ),
      notes ? h(
        "div",
        null,
        h(
          "div",
          { className: "ve-row", style: { marginBottom: 8 } },
          h(Strength, { value: strength, disabled: busy, change: (strength2) => edit({ strength: strength2 }) }),
          button(
            () => edit({ showNotes: !showNotes }),
            showNotes ? L("隐藏导演指导", "Hide direction") : L("查看和修改情绪注释", "Show and edit direction"),
            "ve-outline ve-edge",
            { "aria-expanded": showNotes, "data-toggle-notes": "" }
          )
        ),
        dim(L("指导只用于合成，台词和字幕保持原样。对比时先听原声，再听导演版。", "Directions stay separate from the script and subtitles. Compare plays the original, then the directed take.")),
        showNotes ? dim(fish ? L("Drama 3 使用原生片段标记。选词后添加读法，点标记可移除。", "Drama 3 uses native scoped tags. Select words to direct them, click a tag to remove it.") : L("局部标记会转为自然语言提示。具体生效的位置和强度取决于模型。", "Local cues become natural-language notes. Timing and intensity depend on the model.")) : null,
        showNotes && strength !== "moderate" ? dim(L("强度附加指令「" + intensity.guide + "」", "Extra direction for intensity: " + intensity.guide)) : null,
        fish ? dim(L("Fish Audio 按输入字节收费，试听将发送录音、原话、台词和标记。对比试听最多合成两次，缓存命中不收费。", "Fish Audio bills by byte and receives the clip, transcript, script and tags. Compare generates up to two takes. Cached audio is free.")) : voice.startsWith("mimo:") ? dim(L("试听和生成会将参考录音、台词及所用注释发给小米 MiMo。", "Preview and synthesis send your reference, text and notes to Xiaomi MiMo.")) : null
      ) : dim(ming ? L("情绪只控制读法，不会写入台词和字幕。手调过的句子会保留。", "Emotion controls speech only. Your manual choices take priority.") : L("当前模型仅支持节奏。使用 AI 情绪注释请在第一步选 VoxCPM2、MiMo 或 Drama 3。", "Pace only. Choose VoxCPM2, MiMo or Drama 3 in step 1 for delivery notes.")),
      h(
        "div",
        { className: "ve-row ve-note", style: { marginBottom: 12 } },
        h(
          "div",
          { className: "ve-grow", style: { flexBasis: 230 } },
          h("strong", null, notes ? analyzed ? L("已按上下文逐句编排", "Delivery notes ready") : L("根据上下文设计逐句演绎", "Write delivery notes from context") : ming ? L("按上下文逐句判断情绪和节奏", "Suggest emotion and pace from context") : L("按上下文逐句调整节奏", "Suggest pace from context")),
          dim(notes ? L("分析使用台词和时长，切换新风格会重新分析。手调的句子保留。", "Analysis uses lines and timing. Switching to a new style reanalyzes the script and preserves manual edits.") : L("点击后把台词和时长发给 ", "Sends lines and durations to ") + (draft.model || L("DSH 默认模型", "your default DSH model")) + L("，可能消耗模型额度。录音留在本机，也可跳过分析。", ". Model charges may apply. Audio stays local. Analysis is optional."))
        ),
        draft.busy === "ai" ? button(cancel, L(`停止分析 · ${draft.count || 0}/${lines.length}`, `Stop · ${draft.count || 0}/${lines.length}`), "ve-outline") : button(() => analyzeNow(), [icon("spark"), analyzed ? L("重新分析", "Analyze again") : L("AI 分析", "Analyze with AI")], "ve-outline", { "data-solo-ai": "", disabled: busy })
      ),
      lines.slice(start, start + pageSize).map(row2),
      lines.length > pageSize ? h(
        "div",
        { className: "ve-row ve-gap" },
        button(() => edit({ page: page - 1 }), L("上一页", "Previous"), "ve-outline", { disabled: busy || !page }),
        dim(`${page + 1} / ${Math.ceil(lines.length / pageSize)}`),
        button(() => edit({ page: page + 1 }), L("下一页", "Next"), "ve-outline", { disabled: busy || start + pageSize >= lines.length })
      ) : null,
      h(
        "div",
        { className: "ve-row ve-gap" },
        analyzed ? button(() => edit({ suggestions: { ...suggestions, [key]: null } }), L("撤下 AI 建议", "Remove AI suggestions"), "ve-lite", { disabled: busy }) : null,
        button(() => next(), [L("确认配音设置", "Review settings"), icon("arrow")], "ve-primary ve-edge", { disabled: busy })
      )
    );
  }
  function Generate({ draft, edit, run, onOpen, session }) {
    const { title, lines, voice, voiceName, preset, suggestions, work, busy } = draft;
    const generate = () => run("create", async () => {
      const [, { name: name2 }] = creationRequest({ name: title.trim() + ".srt", content: draft.text, format: "timed" }, voice);
      const { work: work2 } = await api("studioSoloCreate", {
        name: name2,
        voice,
        text: draft.text,
        revision: draft.revision,
        directions: lines.map((l) => soloDirection(draft, l.id))
      }, 18e4);
      if (!work2?.id) throw new Error(L("请在作品页查看刚保存的配音稿。", "Check Works for the saved draft."));
      edit({ work: work2 });
      let result = await api("studioJobStart", { workId: work2.id }, 18e4);
      if (result.needConfirm) {
        if (!confirmUsage(voiceName, result.paidChars, false, estimate)) return;
        result = await api("studioJobStart", { workId: work2.id, confirmed: true, revision: result.revision, paidChars: result.paidChars }, 18e4);
      }
      if (!result.job?.id) throw new Error(L("文稿已保存。请打开作品查看任务状态。", "Draft saved. Open the project to check progress."));
      if (session.read().nav === "solo") onOpen(work2);
    });
    const manual = Object.keys(manualSettings(draft)).length;
    const notes = supportsNotes(voice);
    const cloud = voice.startsWith("mimo:");
    const fish = voice.startsWith("fish:");
    const estimate = fish ? fishEstimate(lines.map((line) => directed(voice, line, soloDirection(draft, line.id)))) : "";
    const annotated = notes ? lines.filter((l) => {
      const d = soloDirection(draft, l.id).delivery;
      return d.note.trim() || d.cues?.length;
    }).length : 0;
    return h(
      "div",
      null,
      h(
        "label",
        null,
        h("strong", null, L("作品名", "Project name")),
        h("input", { value: title, maxLength: 23, style: { ...S.input, marginTop: 8, height: 38 }, disabled: !!busy || !!work, onChange: (e) => edit({ title: e.target.value }) })
      ),
      h(
        "div",
        { className: "ve-note" },
        h("strong", null, voiceName, "　", presetName(SOLO_PRESETS.find((p) => p.id === preset))),
        h("div", null, summary(lines), notes ? " · " + L(`${annotated} 句有注释`, `${annotated} annotated`) + " · " + presetName(SOLO_STRENGTHS.find((s) => s.id === draft.strength)) : " · " + (suggestions[preset] ? L("已分析", "AI analyzed") : L("全篇预设", "Preset")), " · ", L(`手调 ${manual} 句`, `${manual} manual`))
      ),
      h("p", null, L("按时间轴合成。放不下时会适当加快，仍超时的句子可在作品里修改。生成后点「保存成品」下载音频。", "Tight lines may speed up to fit. Check overruns and save audio in Works.")),
      dim(fish ? L("Fish Audio 云端合成将发送参考录音、原话、台词与标记。未扣除缓存的估算为 " + estimate + "，实际以 API 账单为准。请确认声音授权，发布时注明 AI 合成。", "Fish Audio receives the reference recording and transcript, lines and tags. Estimate before cache savings: " + estimate + ". Actual billing applies. Use authorized voices and disclose AI synthesis.") : cloud ? L("使用小米 MiMo 云端合成，会发送参考录音、台词和所用注释。费用以平台为准。发布时请标明是 AI 合成。", "Xiaomi MiMo receives your recording, text and delivery notes. Provider charges may apply. Label published audio as AI-generated.") : L("合成免费。发布克隆配音时，请标明是 AI 合成。", "Free synthesis. Label published cloned audio as AI-generated.")),
      h(
        "div",
        { className: "ve-row ve-gap" },
        work ? button(() => edit({ ...replaceScript(""), step: 2 }), L("用这个声音再配一篇", "Start another script"), "ve-outline", { disabled: !!busy }) : null,
        work ? button(() => onOpen(work), L("打开作品", "Open work"), "ve-primary ve-edge", { disabled: !!busy }) : button(
          generate,
          busy ? L("正在创建…", "Creating…") : fish ? L("付费生成配音", "Generate paid audio") : L("生成配音文件", "Generate audio"),
          "ve-primary ve-edge",
          { disabled: !!busy || !/[\p{L}\p{N}]/u.test(title), "data-solo-generate": "" }
        )
      )
    );
  }
  function SoloPage({ state, session, go, onOpen }) {
    const draft = state.solo ?? newSolo(state);
    const { step, busy, error } = draft;
    const top = useRef(null);
    const update = (patch) => session.update({ solo: { ...session.read().solo ?? draft, ...patch } });
    const edit = (patch) => {
      if (session.read().nav === "solo") stopPlayer();
      update({ error: "", ...patch });
    };
    const move = (step2, patch = {}) => edit({ step: step2, work: null, ...patch });
    const next = (patch) => move(step + 1, patch);
    const cancel = () => update({ token: null, busy: "" });
    const run = async (busy2, task) => {
      if (session.read().solo?.busy) return;
      const token = {};
      edit({ busy: busy2, token, count: 0 });
      try {
        await task(token);
      } catch (e) {
        if (session.read().solo?.token === token) update({ error: e.message });
      } finally {
        if (session.read().solo?.token === token) cancel();
      }
    };
    useEffect(() => {
      top.current?.scrollIntoView({ block: "nearest" });
    }, [step, draft.page, error]);
    return h(
      "div",
      { "data-solo-step": step },
      h(
        "div",
        { className: "ve-row", ref: top },
        button(() => go("create"), [icon("back"), L("创作", "Create")], "ve-lite"),
        h("strong", { className: "ve-title" }, L("单人配音", "Solo dubbing")),
        step > 1 ? h("span", { className: "ve-dim ve-edge" }, draft.voiceName) : null
      ),
      h("div", { className: "ve-solo-steps" }, steps().map((name2, i) => button(() => move(i + 1), [h("span", null, i + 1), name2], "", {
        key: i,
        "aria-current": step === i + 1 ? "step" : void 0,
        disabled: !!busy || i + 1 >= step
      }))),
      h(
        "div",
        { className: "ve-card", style: pageStyle },
        error ? h("div", { role: "alert", className: "ve-note ve-warn", style: { margin: "0 0 12px" } }, error) : null,
        step === 1 ? h(MyVoicesCard, {
          open: true,
          solo: true,
          initial: draft.engine,
          choose: () => {
            update({});
            session.update({ modelChoice: { purpose: "clone", id: "voxcpm2" } });
            go("sources");
          },
          onUse: (voice, voiceName) => next({ voice, voiceName, engine: voice.split(":")[0] })
        }) : h({ 2: Script, 3: Director, 4: Generate }[step], { draft, edit, run, next, cancel, session, onOpen })
      ),
      step > 1 ? button(() => move(step - 1), [icon("back"), steps()[step - 2]], "ve-lite ve-gap", { disabled: !!busy }) : null
    );
  }

  // src/client/studio/sound-stage.js
  var editor;
  var drafts = /* @__PURE__ */ new WeakMap();
  function loadEditor() {
    editor ??= api("soundStage").then(({ html }) => html).catch((error) => {
      editor = null;
      throw error;
    });
    return editor;
  }
  function connect(app, session, sessionId, panel) {
    let timer, synced, last, applied, stopped = false, syncing = false;
    function detach() {
      if (!sessionId) return;
      if (!panel.current && session.read().nav === "stage") {
        if (last?.revision && last.revision !== synced) api("stageSync", { sessionId, ...last }).catch(() => {
        });
      } else if (synced) api("stageSync", { sessionId, revision: synced, close: true }).catch(() => {
      });
    }
    function schedule(delay = 120) {
      if (!sessionId || stopped) return;
      clearTimeout(timer);
      timer = setTimeout(sync, delay);
    }
    async function sync() {
      if (stopped || syncing) return;
      syncing = true;
      const { revision, view } = app.read();
      const { cursor } = view;
      let delay = 850;
      if (revision !== synced || cursor.playing) {
        panel.current?.setFocus({ sessionId, cursor, selected: view.tracks.find((t) => t.id === view.selected), preview: app.preview });
      }
      try {
        const result = await api("stageSync", {
          sessionId,
          revision,
          applied,
          live: true,
          ...revision === synced ? { cursor } : { view }
        }, 8e3);
        applied = void 0;
        synced = result.missing ? null : revision;
        if (result.missing) delay = 120;
        if (stopped) return;
        if (result.pending && app.receive(result.pending)) applied = revision;
      } catch {
        synced = null;
        delay = 3e3;
      } finally {
        syncing = false;
        if (stopped) detach();
        else schedule(revision !== app.read().revision ? 80 : delay);
      }
    }
    return {
      changed: () => schedule(55),
      chat: panel.current ? () => panel.current.chat() : void 0,
      arrange: (body) => api("stageArrange", body, 16e4),
      stop() {
        panel.current?.setFocus(null);
        last = app.read();
        stopped = true;
        clearTimeout(timer);
        if (!syncing) detach();
      }
    };
  }
  function SoundStage({ session, sessionId, panel }) {
    const latest = useRef(panel);
    latest.current = panel;
    const [html, setHtml] = useState("");
    const [error, setError] = useState("");
    const [attempt, setAttempt] = useState(0);
    const stage = useRef(null);
    useEffect(() => {
      let mounted2 = true;
      loadEditor().then((page) => {
        if (mounted2) setHtml(page);
      }).catch((e) => {
        if (mounted2) setError(e.message);
      });
      return () => {
        mounted2 = false;
      };
    }, [attempt]);
    import_react.default.useLayoutEffect(() => () => {
      stage.current?.bridge.stop();
      const draft = stage.current?.app.close();
      if (draft) drafts.set(session, draft);
      stage.current = null;
    }, [session]);
    function start(event) {
      const app = event.currentTarget.contentWindow.voiceStage;
      if (!app) {
        setError(L("无法启动声音舞台，请检查浏览器是否支持 WebGL 2 和 Web Audio。", "Sound Stage requires WebGL 2 and Web Audio."));
        return;
      }
      const bridge = connect(app, session, sessionId, latest);
      stage.current = { app, bridge };
      app.start(drafts.get(session), bridge).then(() => {
        if (stage.current?.app === app) bridge.changed();
        else app.close();
      }).catch((e) => {
        bridge.stop();
        if (stage.current?.app === app) setError(e.message);
      });
    }
    if (error) return h(
      "div",
      { className: "ve-note ve-warn", role: "alert" },
      error,
      button(() => {
        stage.current = null;
        setError("");
        setHtml("");
        setAttempt((value) => value + 1);
      }, L("重试", "Retry"))
    );
    if (!html) return h("div", { role: "status", className: "ve-dim" }, L("正在加载声音舞台…", "Loading Sound Stage…"));
    return h("iframe", { title: L("声音舞台", "Sound Stage"), srcDoc: html, allowFullScreen: true, onLoad: start });
  }

  // src/client/studio/translate.js
  var MAX_RECORD_MS = 5 * 60 * 1e3;
  var MEDIA = /\.(mp3|wav|m4a|aac|flac|ogg|opus|amr|aiff?|mp4|mov|mkv|webm|avi)$/i;
  var FROM = () => [["auto", L("自动判断", "Auto")], ["zh", L("普通话", "Mandarin")], ["en", L("英语", "English")], ["yue", L("粤语", "Cantonese")], ["ja", L("日语", "Japanese")], ["ko", L("韩语", "Korean")]];
  function TranslatePage({ onOpen, session: shared, initialText = "", initialFile = "" }) {
    const [session] = useState(() => shared ?? sessionState());
    const previous = session.read().translation;
    const saved = previous?.initialText === initialText && previous?.initialFile === initialFile ? previous : null;
    const { data } = useVoices();
    usePlayer();
    const [mode, setMode] = useState(saved?.mode ?? (initialFile ? "voice" : initialText ? "text" : "record"));
    const [file, setFile] = useState(saved?.file ?? initialFile);
    const [text, setText] = useState(saved?.text ?? initialText);
    const [from, setFrom] = useState(saved?.from ?? "auto");
    const [to, setTo] = useState(saved?.to ?? "en");
    const [other, setOther] = useState(saved?.other ?? "");
    const [voice, setVoice] = useState(saved?.voice ?? "");
    const [asrEngine, setAsrEngine] = useState(saved?.asrEngine ?? "local");
    const [info, setInfo] = useState(null);
    const [job, showJob] = useState(session.read().translationJob);
    const setJob = (next) => session.update({ translationJob: next });
    const [pollError, setPollError] = useState("");
    const active = useRef(false);
    useEffect(() => {
      active.current = true;
      const detach = session.observe((s) => showJob(s.translationJob));
      return () => {
        active.current = false;
        detach();
      };
    }, [session]);
    const [busy, setBusy] = useState("");
    const [error, setError] = useState("");
    useEffect(() => {
      session.update({ translation: { initialText, initialFile, mode, file, text, from, to, other, voice, asrEngine } });
    }, [mode, file, text, from, to, other, voice, asrEngine]);
    useEffect(() => {
      api("translateInfo").then(setInfo).catch((e) => setError(e.message));
    }, []);
    useEffect(() => {
      if (!info || !data || voice) return;
      const suggestion = info.languages.find((l) => l.code === to)?.voice;
      setVoice(translationVoice(data, to, suggestion));
    }, [to, info, data]);
    useEffect(() => {
      if (job?.state !== "running" || pollError) return void 0;
      let timer;
      let attached = true;
      const poll = async () => {
        try {
          const next = await api("translateJob", { id: job.id });
          if (!attached || session.read().translationJob?.state !== "running") return;
          setJob(next);
          if (next.state === "running") timer = setTimeout(poll, 1e3);
          if (next.state === "done" && next.work && !next.needConfirm && autoPlay) listen(next.work);
        } catch (e) {
          if (attached) setPollError(e.message);
        }
      };
      timer = setTimeout(poll, 1e3);
      return () => {
        attached = false;
        clearTimeout(timer);
      };
    }, [job?.id, job?.state, pollError]);
    const cancel = async () => {
      try {
        const next = await api("translateJob", { id: job.id, cancel: true });
        const current = session.read().translationJob;
        if (current?.id === job.id && current.state === "running") setJob(next);
      } catch (e) {
        setPollError(e.message);
      }
    };
    const [autoPlay, setAutoPlay] = useState(false);
    const [recorded, setRecorded] = useState(null);
    useEffect(() => () => {
      if (recorded?.url) URL.revokeObjectURL(recorded.url);
    }, [recorded]);
    const recorder = useRecorder(MAX_RECORD_MS, async (blob) => {
      setBusy("upload");
      setError("");
      try {
        const wav = await toWav16k(blob);
        if (!active.current || wav.seconds < 0.5) {
          URL.revokeObjectURL(wav.url);
          if (!active.current) return;
          throw new Error(L("录得太短了，再录一次", "Too short, try again"));
        }
        setRecorded({ url: wav.url, seconds: wav.seconds });
        const stamp = (/* @__PURE__ */ new Date()).toTimeString().slice(0, 5).replace(":", "");
        const path = await uploadFile(new File([await (await fetch(wav.url)).blob()], `录音-${stamp}.wav`, { type: "audio/wav" }));
        if (!active.current) return;
        setFile(path);
        setBusy("");
        const langLabel = info?.languages.find((l) => l.code === target)?.name ?? target;
        await start(path, true, `录音${stamp}-${langLabel}`);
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
    const listen = (work) => play(`work:${work.id}`, { work: work.id }).catch((e) => setError(e.message));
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
    const selected = voiceInfo(data, voice);
    const validVoice = voice && selected.ready && (to === "other" || selected.voice.lang === to || selected.voice.languages?.includes(to));
    const canStart = Boolean(info?.model && validVoice && !busy && target && !["starting", "running"].includes(job?.state));
    const start = async (path = null, fromRecording = false, name2 = void 0) => {
      setError("");
      setBusy("start");
      setAutoPlay(fromRecording);
      try {
        const src = path ?? (mode === "text" ? null : file.trim());
        if (!validVoice || !info?.model) throw new Error(L("请选择可用的声音和翻译模型。", "Select an available voice and translation model."));
        const plan = src && asrEngine === "xfyun" ? await api("studioTranscribePlan", { file: src, engine: asrEngine, language: from }, 12e4) : null;
        if (!active.current) return;
        const model = [info.model.provider, info.model.model].filter(Boolean).join(" / ");
        const use = [
          plan && !plan.paid ? L("原录音将上传至讯飞，按时长扣费。", "The recording will be sent to iFLYTEK for paid transcription.") : "",
          L(`将向 ${model} 发送${src ? "全部转写文字" : "全文"}进行翻译。`, `Send the full ${src ? "transcript" : "text"} to ${model} for translation.`),
          selected.network ? L(`译文将发往 ${selected.provider.name} 合成。`, `Synthesize online with ${selected.provider.nameEn ?? selected.provider.name}.`) : "",
          selected.limited ? L("该声音限时免费，实际费用以服务商为准。", "Limited free use. Provider terms apply.") : "",
          selected.paid ? L("译文配音会按实际字数扣费。", "Voicing is charged by translated character count.") : ""
        ];
        if (!window.confirm(use.filter(Boolean).join("\n") + L("\n继续吗？", "\nContinue?"))) return;
        const title = name2 || (src ? src.split(/[\/]/).at(-1).replace(/\.[^.]*$/, "") : text.trim().slice(0, 16));
        const [, request] = creationRequest({ content: text, name: `${title}-${target}.txt`, format: "project" }, voice);
        await submitTranslation(session, () => api("translateStart", {
          file: src || void 0,
          text: src ? void 0 : text,
          from: src ? from : "auto",
          to: target,
          voice,
          name: request.name,
          asrEngine,
          confirmed: false,
          ...plan && !plan.paid ? { confirmUpload: true, key: plan.key } : {}
        }, 6e4));
      } catch (e) {
        setError(e.message);
      } finally {
        setBusy("");
      }
    };
    const ready = canStart && (mode === "voice" ? file.trim() : mode === "text" ? text.trim() : false);
    const sec = Math.floor(recorder.ms / 1e3);
    const pct = job?.total ? Math.floor(job.done / job.total * 100) : null;
    const tab = (id, label3) => h("button", { type: "button", "data-translate-mode": id, disabled: recorder.recording || Boolean(busy), onClick: () => setMode(id), style: { ...small(), height: 28, ...mode === id ? { borderColor: T.accent, color: T.accent } : {} } }, label3);
    return h(
      "div",
      { "data-studio-translate": "", style: { maxWidth: 820 } },
      h("div", { style: { fontSize: 17, fontWeight: 650 } }, L("翻译配音", "Translate and voice")),
      h(
        "div",
        { style: { fontSize: 12.5, color: T.secondary, margin: "4px 0 12px", lineHeight: 1.6 } },
        L("任何语言的声音或文字，翻成另一种语言，再用你选的声音读出来。声音会按原来每句的时间排好，读不完的自动加快一点。翻译用 DSH 里选的大模型。", "Any language in, another language out, read by the voice you pick. Audio keeps each line on its original timing. Translation uses the model selected in DSH.")
      ),
      h("div", { style: { display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 10 } }, tab("record", L("🎙 录音", "🎙 Record")), tab("voice", L("声音文件（音频、视频）", "Audio or video file")), tab("text", L("文字", "Text"))),
      mode === "record" ? h(
        "div",
        { "data-translate-record": "", style: { display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 12 } },
        recorder.recording ? h("button", { type: "button", "data-translate-stop": "", onClick: recorder.stop, style: { ...S.primary, height: 40, padding: "0 22px", fontSize: 14, background: T.danger } }, L(`■ 停止并翻译（${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}）`, `■ Stop and translate (${sec}s)`)) : h("button", { type: "button", "data-translate-rec": "", disabled: !canStart, onClick: startRecording, style: { ...S.primary, height: 40, padding: "0 22px", fontSize: 14, ...busy || job?.state === "running" ? { opacity: 0.5 } : {} } }, busy === "upload" ? L("处理录音…", "Processing…") : L("🎙 开始录音", "🎙 Start recording")),
        h("span", { style: { fontSize: 12, color: T.secondary, lineHeight: 1.6 } }, recorder.recording ? L("说完点停止，确认后翻译并配音。最长 5 分钟。", "Stop and confirm to translate and play. Up to 5 minutes.") : L("先选好下面的「翻成」和声音，再点开始录音。", "Pick the target language and voice below, then record.")),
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
            h("input", { type: "file", accept: "audio/*,video/*", style: { display: "none" }, onChange: (e) => {
              pick(e.target.files?.[0]);
              e.target.value = "";
            } })
          ),
          h("span", { style: { fontSize: 12, color: T.secondary } }, L("或者填这台电脑上的文件路径：", "or a file path on this computer:"))
        ),
        h("input", { "data-translate-file": "", value: file, onChange: (e) => setFile(e.target.value), placeholder: "/Users/…/采访.mp4", style: { ...S.input, marginBottom: 10 } })
      ) : h("textarea", { "data-translate-text": "", value: text, rows: 6, onChange: (e) => setText(e.target.value), placeholder: L("贴要翻译的文字，任何语言都行", "Paste text in any language"), style: { ...S.input, height: "auto", padding: "9px 11px", fontSize: 13.5, lineHeight: 1.7, resize: "vertical", marginBottom: 10 } }),
      h(
        "div",
        { style: { display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 10, fontSize: 12.5, color: T.secondary } },
        mode !== "text" ? h(
          "select",
          { "aria-label": L("识别来源", "Transcription source"), value: asrEngine, onChange: (e) => setAsrEngine(e.target.value), style: { ...S.input, width: "auto" } },
          h("option", { value: "local" }, L("本机识别 · 免费", "On device · free")),
          h("option", { value: "xfyun" }, L("讯飞识别 · 联网收费", "iFLYTEK · online, paid"))
        ) : null,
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
            { "data-translate-to": "", value: to, onChange: (e) => {
              setVoice("");
              setTo(e.target.value);
            }, style: { ...S.input, width: "auto", height: 28 } },
            (info?.languages ?? []).map((l) => h("option", { key: l.code, value: l.code }, L(l.name, l.en))),
            h("option", { value: "other" }, L("其他语种…", "Other…"))
          )
        ),
        to === "other" ? h("input", { value: other, onChange: (e) => setOther(e.target.value), placeholder: L("写语种名，比如 瑞典语", "Language name, e.g. Swedish"), style: { ...S.input, width: 180, height: 28 } }) : null
      ),
      h("div", { style: { fontSize: 12.5, color: T.secondary, marginBottom: 6 } }, L("用这个声音读：", "Read with:")),
      h(VoicePicker, { key: to, value: voice, onChange: setVoice, lang: to === "other" ? void 0 : to, emptyLabel: L("选择目标语言的声音", "Choose a voice for this language") }),
      info && !info.model ? h("div", { style: { ...S.muted, color: T.danger, marginTop: 8 } }, L("拿不到 DSH 的默认大模型：翻译要用它。请在 DSH 里选一个默认模型。", "No default model in DSH: translation needs one.")) : null,
      h(
        "div",
        { style: { marginTop: 12, display: mode === "record" ? "none" : "flex", gap: 8, alignItems: "center" } },
        h("button", { type: "button", "data-translate-start": "", disabled: !ready, onClick: () => start(), style: { ...S.primary, height: 32, padding: "0 18px", fontSize: 13.5, ...!ready ? { opacity: 0.45 } : {} } }, L("翻译并配音", "Translate and voice")),
        info?.model ? h("span", { style: { fontSize: 11.5, color: T.tertiary } }, L(`翻译用 ${info.model.model}`, `Using ${info.model.model}`)) : null
      ),
      job ? h(
        "div",
        { "data-translate-job": job.state, style: { marginTop: 12, padding: "10px 12px", borderRadius: 10, background: T.layer } },
        job.state === "starting" ? h("div", { role: "status" }, L("正在提交翻译…", "Submitting translation…")) : job.state === "running" ? h(
          "div",
          null,
          h("div", { style: { fontSize: 12.5, marginBottom: 6 } }, `${job.step}${pct !== null && job.step?.startsWith("翻译") ? ` ${job.done}/${job.total}` : ""}…`),
          h("div", { style: { height: 6, borderRadius: 3, background: T.field, overflow: "hidden", marginBottom: 8 } }, h("div", { style: { height: "100%", width: `${pct ?? 15}%`, background: T.accent, transition: "width .5s" } })),
          pollError ? h(
            "div",
            { role: "alert", className: "ve-note ve-warn" },
            pollError,
            h("button", { type: "button", onClick: () => setPollError(""), style: small() }, L("重查进度", "Check again")),
            h("button", { type: "button", onClick: () => {
              if (!window.confirm(L("仅停止跟踪。后台可能仍在运行，请先查看作品，避免再次收费。", "Stop tracking only? The job may still be running. Check Works before starting again."))) return;
              setJob(null);
              setPollError("");
            }, style: small() }, L("停止跟踪", "Stop tracking"))
          ) : null,
          h("button", { type: "button", onClick: cancel, style: small() }, L("取消", "Cancel"))
        ) : job.state === "error" ? h(Message, { error: [job.error, job.hint].filter(Boolean).join("\n") }) : h(
          "div",
          null,
          h("div", { style: { fontSize: 13, color: T.ok, marginBottom: 6 } }, job.needConfirm ? L("翻译好了，还没合成。", "Translated; not voiced yet.") : L("做好了。", "Done.")),
          job.kept ? h("div", { style: { fontSize: 12, color: "#d9822b", marginBottom: 6 } }, L(`有 ${job.kept} 句没翻译出来，保留了原文，打开后可以改。`, `${job.kept} lines kept their original text; edit them in the work.`)) : null,
          job.needConfirm ? h("div", { style: { fontSize: 12, color: T.secondary, marginBottom: 8 } }, L(`合成要花约 ${job.needConfirm.paidChars} 字收费额度，超过了确认阈值：打开作品，在那里点「开始制作」确认。`, `Voicing needs about ${job.needConfirm.paidChars} paid characters, over your threshold: open the work and export there.`)) : null,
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
    const op = (o, label3) => onApply([{ ...o, ...chapterArg }], label3);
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
    const row2 = (key, label3, content, header) => h(
      "div",
      { key, style: { display: "flex", height: ROW_H, borderBottom: `0.5px solid ${T.border}` } },
      h("div", { style: { width: LABEL_W, flexShrink: 0, position: "sticky", left: 0, zIndex: 2, background: "var(--dsw-alias-bg-layer-0, var(--background, #fff))", borderRight: `0.5px solid ${T.border}`, display: "flex", alignItems: "center", gap: 4, padding: "0 6px", fontSize: 12, overflow: "hidden" } }, label3, header ?? null),
      h("div", { style: { position: "relative", width: contentW, flexShrink: 0 } }, content)
    );
    const block = ({ key, left, width, color, label: label3, title, on, draggable, onMove, onTrimL, onTrimR, onClick }) => {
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
        label3,
        onTrimR ? h("div", { onPointerDown: (e) => startDrag(e, `${key}:r`, onTrimR), style: { position: "absolute", right: 0, top: 0, bottom: 0, width: 6, cursor: "ew-resize", background: "rgba(255,255,255,0.35)" } }) : null
      );
    };
    const sel = new Set(selected);
    const voiceRows = roles.map((role) => row2(`v:${role}`, h("span", { style: { color: colorOf(role), fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis" } }, role), lines.filter((l) => l.role === role && l.startMs !== void 0).map((l) => block({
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
    const trackRows = tracks.map((t) => row2(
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
  var SUGGEST = (n2) => n2 ? [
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
    const [job, setJob] = useState(null);
    const making = ["queued", "running"].includes(job?.state);
    const [operation, setBusy] = useState("");
    const busy = operation || (making ? "render" : "");
    const [confirm, setConfirm] = useState(null);
    const [check, setCheck] = useState(null);
    const [checking, setChecking] = useState(false);
    const [showTimeline, setShowTimeline] = useState(false);
    const rev2 = useRef(-1);
    const ask = useAskAI(props);
    const chat = useAddToChat(props);
    const loading = useRef(0);
    const load = async (ch = chapter) => {
      const token = ++loading.current;
      try {
        const r = await api("studioWork", { id, chapter: ch }, 6e4);
        if (token !== loading.current) return null;
        rev2.current = r.rev;
        setData(r);
        setJob(r.job);
        setError("");
        return r;
      } catch (e) {
        if (token === loading.current) setError(e.message);
        return null;
      }
    };
    useEffect(() => {
      load(chapter);
      return () => {
        loading.current++;
        stopPlayer();
      };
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
      let alive = true;
      const tick = async () => {
        if (!alive) return;
        if (document.visibilityState === "visible" && !operation) {
          const r = await api("studioRev", { id }).catch(() => null);
          if (alive && r) setJob(r.job);
          if (alive && r && (r.rev !== rev2.current || r.at !== data?.work?.at || job?.state !== r.job?.state) && rev2.current !== -1) {
            const before = data?.proposals?.length ?? 0;
            const next = await load();
            if (next && next.proposals.length > before) {
              setNotice(L("AI 提交了改动，试听后再决定是否采用", "The AI handed in a change sheet; listen before accepting"));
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
    }, [id, chapter, operation, job?.state, data?.work?.at, data?.proposals?.length]);
    const script = data?.script;
    const clip = useClip(script?.audio ? { work: id, file: script.audio } : null, script?.builtAt);
    const markRef = useRef(null);
    useEffect(() => {
      const onKey = (e) => {
        const tag = e.target?.tagName;
        if (tag === "BUTTON" || tag === "SUMMARY" || tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || e.target?.isContentEditable || e.metaKey || e.ctrlKey || e.altKey) return;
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
    const focusKey = data ? `${data.work.id}|${script?.chapter ?? ""}|${selected.join(",")}|${clip.playing ? Math.floor(clip.positionMs / 3e3) : Math.round(clip.positionMs)}|${data.rev}` : "";
    useEffect(() => {
      if (!sessionId || !data) return void 0;
      const t = setTimeout(() => {
        api("studioFocus", { sessionId, positionMs: Math.round(clip.positionMs), work: data.work.id, title: data.work.title, kind: data.work.kind, chapter: data.work.kind === "book" ? script?.chapter : null, selected, lines: (script?.lines ?? []).filter((l) => selected.includes(l.id)).slice(0, 12).map((l) => ({ id: l.id, role: l.role, text: l.text })) }).catch(() => {
        });
      }, 250);
      return () => clearTimeout(t);
    }, [sessionId, focusKey]);
    if (error && !data) return h("div", null, h("button", { type: "button", onClick: onBack, style: small() }, L("← 返回", "← Back")), h(Message, { error }));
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
        rev2.current = r.rev;
        setData((d) => ({ ...d, marks: r.marks }));
        setNotice(L(`标了 ${line.id}：可以在右边写几个字说哪里不好，也可以不写`, `Marked ${line.id}`));
      } catch (e) {
        setError(e.message);
      }
      return void 0;
    };
    markRef.current = markHere;
    const pick = (line, e) => {
      if (e.shiftKey && anchor && shown.some((l) => l.id === anchor)) {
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
    const apply2 = async (ops, label3) => {
      setBusy("apply");
      setError("");
      try {
        const r = await api("studioApply", { id, ops, label: label3 }, 6e5);
        afterChange(r, label3);
      } catch (e) {
        setError(e.message);
      } finally {
        setBusy("");
      }
    };
    const afterChange = async (r, label3) => {
      const ex = r.export ?? {};
      setNotice([label3, ex.built ? L("已重新合成", "re-rendered") : ex.needConfirm ? L(`导出要花约 ${ex.paidChars} 字，点「生成改动」确认`, `export needs ~${ex.paidChars} paid characters`) : ex.error ?? ""].filter(Boolean).join(" · "));
      await load();
      if (ex.needConfirm) setConfirm(ex);
      if (ex.built) setSelected([]);
      if (check) runCheck();
    };
    const controlJob = async (op) => {
      try {
        if (op === "cancel" && !window.confirm(L("取消制作？已完成的文件会保留。", "Cancel rendering? Completed files will be kept."))) return;
        const next = await controlTask(
          job,
          op,
          (request) => api("studioJobControl", request, 18e4),
          (chars2) => confirmUsage(job.title || L("继续制作", "Resume production"), chars2)
        );
        if (!next) return;
        setJob(next);
        await load();
      } catch (e) {
        setError(e.message);
      }
    };
    const doExport = async (confirmed = false) => {
      setBusy("export");
      setError("");
      setConfirm(null);
      try {
        const r = await api("studioJobStart", { workId: id, confirmed, ...confirmed && { revision: confirm?.revision, paidChars: confirm?.paidChars } }, 18e4);
        if (r.needConfirm) return setConfirm(r);
        setJob(r.job);
        setNotice("");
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
      }, style: small() }, L("← 返回", "← Back")),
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
      pending && !making && job?.state !== "paused" ? h(
        "button",
        { type: "button", "data-work-export": "", disabled: Boolean(busy), onClick: () => doExport(false), className: "ve-btn ve-primary" },
        busy === "export" ? L("准备中…", "Preparing…") : script.audio ? L("生成改动", "Render changes") : L("开始制作", "Start")
      ) : null,
      script.audio ? h(Outputs, { work, script, clip, save: true, onError: setError }) : null
    );
    const timelineOpen = showTimeline;
    const playbar = h(
      "div",
      { "data-work-playbar": "", style: { display: "flex", alignItems: "center", flexWrap: "wrap", gap: 8, padding: "6px 8px", borderRadius: 10, background: T.layer, marginBottom: 10 } },
      h("button", { type: "button", onClick: () => {
        stopPlayer();
        clip.toggle();
      }, disabled: !clip.ready, "aria-label": clip.playing ? L("暂停", "Pause") : L("播放", "Play"), style: { ...S.button, width: 32, padding: 0, background: "transparent" } }, !script.audio ? "—" : !clip.ready ? "…" : clip.playing ? "❚❚" : "▶"),
      h(
        "div",
        { style: { flex: 1, minWidth: 95 } },
        script.audio && clip.peaks ? h(
          "div",
          { style: { position: "relative" } },
          h(Waveform, { peaks: clip.peaks, height: 36, color: WAVE, positionMs: clip.positionMs, durationMs: clip.durationMs || script.totalMs, onSeek: (ms) => {
            stopPlayer();
            clip.playRange(ms);
          } }),
          lines.filter((l) => marked.has(l.id) && l.startMs !== void 0).map((l) => h("div", { key: l.id, title: marked.get(l.id).note || L("这里不好", "Marked"), style: { position: "absolute", top: -2, left: `${l.startMs / (clip.durationMs || script.totalMs || 1) * 100}%`, fontSize: 11, color: "#d9822b", pointerEvents: "none" } }, "⚑"))
        ) : h("div", { style: { fontSize: 12, color: T.tertiary, lineHeight: "36px" } }, script.audio ? clip.error || L("读取音频…", "Loading audio…") : L("完成制作后可播放", "Playback available after rendering"))
      ),
      h("span", { style: { fontSize: 12, color: T.secondary, fontVariantNumeric: "tabular-nums", minWidth: 76, textAlign: "right" } }, script.totalMs ? `${clock(clip.positionMs)} / ${clock(script.totalMs)}` : ""),
      h("button", { type: "button", "data-work-timeline-toggle": "", onClick: () => setShowTimeline(!timelineOpen), style: { ...small(), ...timelineOpen ? { borderColor: T.accent, color: T.accent } : {} } }, L("时间轴", "Timeline")),
      h("button", { type: "button", "data-work-mark": "", onClick: markHere, title: L("听到不对的地方按一下（快捷键 M）", "Press when something sounds wrong (M)"), style: { ...small(), color: "#d9822b", borderColor: "rgba(217,130,43,0.5)" } }, L("⚑ 这里不好", "⚑ Not right"))
    );
    const filterBar = h(
      "div",
      { style: { display: "flex", gap: 6, alignItems: "center", padding: "6px 8px", borderBottom: `0.5px solid ${T.border}`, flexWrap: "wrap" } },
      roles.length > 1 ? h(
        "select",
        { "aria-label": L("角色", "Role"), value: filter.role, onChange: (e) => setFilter({ ...filter, role: e.target.value }), style: { ...S.input, width: "auto", height: 26, fontSize: 12 } },
        h("option", { value: "" }, L("全部角色", "All roles")),
        roles.map((r) => h("option", { key: r, value: r }, r))
      ) : null,
      h("input", { value: filter.text, onChange: (e) => setFilter({ ...filter, text: e.target.value }), placeholder: L("搜台词", "Search lines"), style: { ...S.input, width: 120, height: 26, fontSize: 12 } }),
      h("label", { style: { fontSize: 12, color: T.secondary, display: "flex", alignItems: "center", gap: 3 } }, h("input", { type: "checkbox", checked: filter.stale, onChange: (e) => setFilter({ ...filter, stale: e.target.checked }) }), L("只看没导出的", "Unexported only")),
      h("div", { style: { flex: 1 } }),
      h("button", { type: "button", onClick: () => setSelected(shown.map((l) => l.id)), style: { ...small(), height: 24 } }, L("全选这些", "Select these")),
      selected.length ? h("button", { type: "button", onClick: () => setSelected([]), style: { ...small(), height: 24 } }, L("取消选择", "Clear")) : null
    );
    const row2 = (l) => {
      const on = sel.has(l.id);
      const here = nowLine?.id === l.id;
      return h(
        "div",
        {
          key: l.id,
          "data-work-line": l.id,
          onClick: (e) => pick(l, e),
          style: { display: "flex", gap: 8, alignItems: "baseline", padding: "6px 10px", cursor: "pointer", userSelect: "none", borderBottom: `0.5px solid ${T.border}`, borderLeft: `3px solid ${on || here ? "var(--ve-accent)" : "transparent"}`, background: on ? "var(--ve-soft)" : here ? T.layer : "transparent" }
        },
        h("span", { style: { minWidth: 46, fontSize: 12, color: T.tertiary, fontVariantNumeric: "tabular-nums" } }, l.startMs == null ? "—" : clock(l.startMs)),
        roles.length > 1 ? h("span", { style: { width: 54, flexShrink: 0, fontSize: 12, color: colorOf(l.role), overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, l.role) : null,
        h(
          "div",
          { style: { flex: 1, minWidth: 0 } },
          h("div", { style: { fontSize: 14, lineHeight: 1.85, overflowWrap: "anywhere" } }, l.text),
          h(
            "div",
            { style: { fontSize: 11, color: T.tertiary, display: "flex", gap: 8, flexWrap: "wrap" } },
            l.slot ? h("span", { style: { fontVariantNumeric: "tabular-nums" } }, `${clock(l.slot.startMs)}–${clock(l.slot.endMs)}`) : null,
            on || roles.length > 1 ? h("span", null, l.voiceName) : null,
            l.emotion ? h("span", null, l.emotion) : null,
            l.speedBoost && l.speedBoost !== 1 ? h("span", null, `${l.speedBoost}×`) : null,
            l.overflowMs > 120 ? h("span", { style: { color: "#e5534b" } }, L(`超 ${(l.overflowMs / 1e3).toFixed(1)} 秒`, `${(l.overflowMs / 1e3).toFixed(1)}s over`)) : null,
            l.lateMs > 300 ? h("span", { style: { color: "#d9822b" } }, L(`晚 ${(l.lateMs / 1e3).toFixed(1)} 秒`, `${(l.lateMs / 1e3).toFixed(1)}s late`)) : null,
            on && l.durationMs ? h("span", null, clock(l.durationMs)) : null,
            l.stale && script.builtAt ? h("span", { style: { color: "#d9822b" } }, L("改过，没导出", "changed, not exported")) : null,
            marked.has(l.id) ? h("span", { style: { color: "#d9822b" } }, `⚑ ${marked.get(l.id).note || L("这里不好", "marked")}`) : null,
            on && l.readings ? h("span", { title: l.readings }, L("有读音记录", "readings")) : null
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
      lines.length > 8 || roles.length > 1 || selected.length ? filterBar : null,
      h("div", { style: { maxHeight: "calc(100vh - 230px - var(--dsh-composer-height, 152px))", minHeight: 80, overflowY: "auto" } }, shown.length ? shown.map(row2) : h("div", { style: { ...S.muted, padding: 12 } }, L("没有符合的句子", "No matching lines")))
    );
    const share = () => chat.add(L(`作品《${work.title}》（作品编号 ${work.id}）目录 ${work.dir}${script.audio ? `
音频 ${script.audio}` : ""}`, `Work "${work.title}" (id ${work.id}) ${work.dir}`));
    return h(
      "div",
      { "data-studio-work": work.kind, style: { margin: "0 auto", maxWidth: 860 } },
      header,
      h(JobStatus, { job, onControl: controlJob }),
      h(Message, { error, notice: chat.note || notice }),
      confirm ? h(
        "div",
        { style: S.card },
        L(`将使用约 ${confirm.paidChars} 字付费额度。`, `Uses about ${confirm.paidChars} paid characters.`),
        h("button", { type: "button", onClick: () => doExport(true), style: S.primary }, L("确认制作", "Confirm")),
        h("button", { type: "button", onClick: () => setConfirm(null), style: S.button }, L("取消", "Cancel"))
      ) : null,
      script.audio ? playbar : null,
      timelineOpen ? h(Timeline, { id, script, lines, roles, colorOf, clip, selected, onSelect: setSelected, busy, onApply: apply2, onError: setError, onNotice: afterChange }) : null,
      data.proposals.map((p) => h(Proposal, { key: p.id, id, proposal: p, lines, clip, onDone: afterChange, onError: setError, onDismissed: load })),
      scriptPane,
      selected.length ? h(QuickEdit, { key: JSON.stringify([id, selected, script.builtAt, selected.length === 1 && lines.find((l) => sel.has(l.id))?.text]), workId: id, clip, lines: lines.filter((l) => sel.has(l.id)), roles, busy, timed: script.timed, onApply: apply2 }) : null,
      h("div", { className: "ve-dim", style: { marginTop: 10 } }, selected.length ? L(`已选 ${selected.length} 句，可直接在下方告诉 AI 怎么改。`, `${selected.length} selected. Describe changes in chat.`) : L("点一句修改，或在下方告诉 AI 要改哪个时间段。", "Select a line or describe a time range in chat.")),
      h(Outputs, { work, script, clip, onError: setError, onNotice: setNotice, onShare: share }),
      marks.length ? h(MarksPanel, { id, marks, lines, clip, onChange: (next) => setData((d) => ({ ...d, marks: next })), onSend: (text, only) => send(text, only), onError: setError }) : null,
      data.history.length ? h(History, { id, history: data.history, onDone: afterChange, onError: setError }) : null,
      h(
        "details",
        { style: { fontSize: 13, marginTop: 8 }, onToggle: (e) => {
          if (e.currentTarget.open && !check && !checking) runCheck();
        } },
        h("summary", { style: { cursor: "pointer", color: T.secondary, padding: "8px 0" } }, L("更多工具", "More tools")),
        h(
          "div",
          { className: "ve-row", style: { flexWrap: "wrap", marginBottom: 8 } },
          SUGGEST(selected.length).map((t) => h("button", { key: t, type: "button", "data-work-suggest": "", onClick: () => send(t), style: { ...small(), height: "auto", padding: 6, whiteSpace: "normal" } }, t))
        ),
        h(IssuesPanel, { check, checking, onRecheck: runCheck, onSelect: (ids) => setSelected(ids.filter((x) => lines.some((l) => l.id === x))), onSend: (issue) => send(issue.ask, issue.lines.map((x) => lines.find((l) => l.id === x) ?? { id: x, role: "", text: "" })), onExport: () => doExport(false) }),
        roles.length > 1 ? h(CastPanel, { lines, roles, colorOf, busy, onApply: apply2 }) : null
      )
    );
  }
  function QuickEdit({ workId, clip, lines, roles, busy, timed, onApply }) {
    const [open, setOpen] = useState("");
    const [voice, setVoice] = useState("");
    const [role, setRole] = useState("");
    const ids = lines.map((l) => l.id);
    const emotions = new Set(lines.map((l) => l.emotion || ""));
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
        lines.length === 1 && supportsNotes(lines[0].voice) ? h("button", { type: "button", onClick: () => setOpen(open === "delivery" ? "" : "delivery"), style: small() }, L("AI 配音导演", "AI Voice Director")) : null,
        lines.length && lines.every((l) => l.voice?.startsWith("ming:")) ? h(EmotionPicker, {
          value: emotions.size === 1 ? [...emotions][0] : "?",
          disabled: Boolean(busy),
          onChange: (value) => onApply([{ op: "emotion", select: { ids }, value }], L("调节情绪", "Set emotion"))
        }) : null,
        h("button", { type: "button", onClick: () => setOpen(open === "time" ? "" : "time"), style: small() }, timed ? L("时间和快慢", "Timing") : L("语速", "Speed")),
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
      open === "delivery" && lines.length === 1 && supportsNotes(lines[0].voice) ? h(DeliveryEdit, {
        key: JSON.stringify([lines[0].id, lines[0].delivery]),
        line: lines[0],
        busy,
        onApply
      }) : null,
      open === "text" && lines.length === 1 ? h(TextEdit, { key: lines[0].id + lines[0].text, line: lines[0], workId, clip, busy, onApply }) : null,
      open === "time" ? h(
        "div",
        { style: { display: "flex", gap: 5, flexWrap: "wrap", alignItems: "center", marginTop: 8 } },
        timed ? h("span", { style: { fontSize: 11.5, color: T.secondary } }, L("挪动", "Move")) : null,
        timed ? [-500, -200, 200, 500].map((ms) => h("button", { key: ms, type: "button", disabled: Boolean(busy), onClick: () => onApply([{ op: "shift", select: { ids }, ms }], L(`${ids.length} 句${ms > 0 ? "往后" : "往前"}挪 ${Math.abs(ms) / 1e3} 秒`, `Move ${ids.length} lines ${ms}ms`)), style: { ...small(), height: 24 } }, `${ms > 0 ? "+" : ""}${ms / 1e3}s`)) : null,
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
  function TextEdit({ line, workId, clip, busy, onApply }) {
    const [text, setText] = useState(line.text);
    const [lock, setLock] = useState(line.startMs != null);
    const [error, setError] = useState("");
    const [heard, setHeard] = useState("");
    const [listening, setListening] = useState(false);
    const previewKey = "new:" + workId + ":" + line.id;
    useEffect(() => () => {
      if (player.key === previewKey) stopPlayer();
    }, [previewKey]);
    const disabled = Boolean(busy) || !text.trim() || text.trim() === line.text;
    const preview = async () => {
      if (line.paid && !confirmUsage(line.voiceName, text.length, true)) return;
      clip.stop();
      setError("");
      try {
        setListening(true);
        const r = await play(previewKey, { previewWork: workId, line: line.id, before: line.text, text, confirmed: line.paid });
        if (r) setHeard(text);
      } catch (e) {
        setError(e.message);
      } finally {
        setListening(false);
      }
    };
    return h(
      "div",
      { style: { marginTop: 8 } },
      h("textarea", { "aria-label": L("修改文字", "Edit text"), value: text, rows: 2, onChange: (e) => {
        if (player.key === previewKey) stopPlayer();
        setText(e.target.value);
        setError("");
      }, style: { ...S.input, height: "auto", padding: "6px 8px", lineHeight: 1.6 } }),
      h(
        "div",
        { className: "ve-row", style: { flexWrap: "wrap", marginTop: 6 } },
        line.startMs != null ? h(
          "label",
          { style: S.muted },
          h("input", { type: "checkbox", checked: lock, onChange: (e) => setLock(e.target.checked) }),
          L(`锁定 ${clock(line.startMs)} – ${clock(line.endMs)}`, `Lock ${clock(line.startMs)} – ${clock(line.endMs)}`)
        ) : null,
        line.startMs != null ? h("button", { type: "button", style: S.button, onClick: () => {
          stopPlayer();
          clip.playRange(Math.max(0, line.startMs - 2e3), line.endMs + 2e3);
        } }, L("听原版", "Before")) : null,
        lock ? h("button", { type: "button", style: S.button, disabled: disabled || listening, onClick: preview }, L("试听改后", "After")) : null,
        h("button", { type: "button", disabled: disabled || lock && heard !== text, onClick: () => {
          stopPlayer();
          onApply([{ op: "text", id: line.id, text, before: line.text, lockTiming: lock }], L("修改文字", "Edit text"));
        }, className: "ve-btn ve-primary" }, L("采用修改", "Apply"))
      ),
      error ? h("div", { role: "alert", style: { ...S.muted, color: T.danger } }, error) : null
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
          if (c.after.paid && !confirmUsage(c.after.voiceName, c.after.text.length, true)) break;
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
            c.what.includes("emotion") ? " · " + (c.before?.emotion || L("自然", "Natural")) + " → " + (c.after?.emotion || L("自然", "Natural")) : "",
            c.what.includes("speed") && c.before && c.after ? ` · ${L("快慢", "speed")} ${ratioOf(c.before.speed)} → ${ratioOf(c.after.speed)}` : "",
            c.what.includes("slot") && c.before?.slot && c.after?.slot ? ` · ${L("时间", "time")} ${slotText(c.before.slot)} → ${slotText(c.after.slot)}` : ""
          ),
          h("button", { type: "button", title: L("原来的", "Before"), disabled: now?.startMs === void 0, onClick: () => {
            stopPlayer();
            clip.playRange(Math.max(0, now.startMs - 2e3), now.endMs + 2e3);
          }, style: { ...small(), height: 22, padding: "0 7px" } }, "A"),
          proposal.variants.length > 1 && c.after ? h("button", { type: "button", "data-cycle": c.id, title: L("同一句，每个方案轮流听", "Hear every option for this line"), onClick: () => cycle(c.id), style: { ...small(), height: 22, padding: "0 7px", ...cycling?.line === c.id ? { borderColor: T.accent, color: T.accent } : {} } }, cycling?.line === c.id ? L("停", "Stop") : L("轮流听", "Compare")) : null,
          c.after ? h("button", { type: "button", title: L("改后的（试听）", "After (preview)"), onClick: () => {
            if (player.key !== keyB && c.after.paid && !confirmUsage(c.after.voiceName, c.after.text.length, true)) return;
            clip.stop();
            const body = c.after.lockTiming && textChanged && c.before.voice === c.after.voice ? { previewWork: id, line: c.id, before: c.before.text, text: c.after.text, confirmed: c.after.paid } : { code: c.after.voice, text: c.after.text };
            play(keyB, body).catch((e) => onError(e.message));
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
  function DeliveryEdit({ line, busy, onApply }) {
    const [delivery, setDelivery] = useState({ note: line.delivery?.note ?? "", cues: line.delivery?.cues ?? [] });
    const [strength, setStrength] = useState(line.delivery?.strength ?? "moderate");
    const disabled = busy || delivery.note.trim() === (line.delivery?.note ?? "") && JSON.stringify(delivery.cues) === JSON.stringify(line.delivery?.cues ?? []) && strength === (line.delivery?.strength ?? "moderate");
    return h(
      "div",
      { className: "ve-note" },
      h(Strength, { value: strength, disabled: !!busy, change: setStrength }),
      h(DirectorInput, { id: line.id, text: line.text, delivery, disabled: !!busy, change: (patch) => setDelivery({ ...delivery, ...patch }) }),
      h("button", {
        type: "button",
        style: S.primary,
        disabled: !!disabled,
        onClick: () => onApply([{ op: "delivery", select: { ids: [line.id] }, value: { ...delivery, strength } }], L("修改情绪注释", "Edit delivery note"))
      }, L("应用到这句", "Apply to line"))
    );
  }

  // src/client/studio/index.js
  var STUDIO_ID = "dsh-voice-engine/studio";
  var sections = () => [
    ["voices", L("默认声音", "Default voice"), "", "voice"],
    ["design", L("声音设计", "Voice design"), L("用文字描述、试听并保存本机声音", "Describe, audition and save local voices"), "voice"],
    ["clone", L("克隆声音", "Cloned voices"), L("录制和管理已授权的声音", "Record and manage licensed voices"), "mic"],
    ["sources", L("本机与在线服务", "Local and online services"), L("声音来源、模型与账号", "Sources, models and accounts"), "gear"],
    ["apps", L("已接入的应用", "Connected apps"), L("查看与管理授权", "Review access"), "apps"],
    ["files", L("文件与空间", "Files and storage"), "", "files"],
    ["developer", L("开发者接入", "Developer access"), L("插件服务与接入说明", "Services and integration guide"), "developer"],
    ["outlet", L("对外接口", "Local API"), L("本机 HTTP 服务与令牌", "Local HTTP server and token"), "audio"]
  ];
  function Settings({ go }) {
    const [version, setVersion] = useState("");
    const { data } = useVoices();
    useEffect(() => {
      api("about").then((r) => setVersion(r.version)).catch(() => {
      });
    }, []);
    return h(
      "div",
      null,
      h(
        "div",
        { className: "ve-row" },
        h("strong", { className: "ve-title" }, L("设置", "Settings")),
        version ? h("span", { className: "ve-dim ve-edge", "data-studio-version": version }, L("声音引擎", "Voice Engine"), " v", version) : null
      ),
      h(
        "div",
        { className: "ve-card ve-gap", style: { padding: "4px 12px" } },
        sections().filter(([id]) => id === "design" ? data?.guide?.canDesign : id === "clone" ? data?.guide?.canClone : true).map(([id, title, label3, glyph2]) => h(
          "div",
          { className: "ve-entry", key: id },
          button(() => go(id), [
            id === "voices" ? orb() : tile(glyph2),
            h(
              "span",
              { className: "ve-grow" },
              h("strong", null, title),
              h("span", { className: "ve-dim" }, id === "voices" ? data?.default?.name : label3)
            ),
            icon("arrow")
          ], "ve-item", { "data-nav": id })
        ))
      )
    );
  }
  function StudioView(props) {
    const sessionId = String(props.sessionId ?? props.session?.sessionId ?? "");
    const setOwner = import_react.default.useContext(FrameContext);
    import_react.default.useLayoutEffect(() => {
      if (setOwner && sessionId) setOwner({ ...props, sessionId });
    }, [setOwner, sessionId]);
    return setOwner && sessionId ? h("div", { "data-ve-seat": "", hidden: true }) : h(StudioSession, { ...props, key: sessionId });
  }
  function ConversationFrame(props) {
    return h(StudioFrame, { ...props, StudioSession });
  }
  function useStudioFullscreen(root) {
    const [mode, setMode] = useState("");
    useEffect(() => {
      const sync = () => setMode((current) => current === "window" ? current : root.current?.matches(":fullscreen") ? "screen" : "");
      document.addEventListener("fullscreenchange", sync);
      return () => document.removeEventListener("fullscreenchange", sync);
    }, []);
    useEffect(() => {
      if (mode !== "window") return;
      const element = root.current;
      const escape = (event) => {
        if (event.key === "Escape" && !event.defaultPrevented && !event.currentTarget.querySelector("dialog[open]")) setMode("");
      };
      let stageDocument;
      const connectStage = () => {
        stageDocument?.removeEventListener("keydown", escape);
        stageDocument = element.querySelector(".ve-stage iframe")?.contentDocument;
        stageDocument?.addEventListener("keydown", escape);
      };
      connectStage();
      element.addEventListener("load", connectStage, true);
      document.addEventListener("keydown", escape);
      return () => {
        element.removeEventListener("load", connectStage, true);
        document.removeEventListener("keydown", escape);
        stageDocument?.removeEventListener("keydown", escape);
      };
    }, [mode]);
    async function toggle() {
      const element = root.current;
      if (mode === "window") return setMode("");
      if (document.fullscreenElement === element) return document.exitFullscreen();
      if (document.fullscreenEnabled) {
        try {
          await element.requestFullscreen();
          return;
        } catch {
          if (!element.isConnected) return;
        }
      }
      setMode("window");
    }
    return [mode, toggle];
  }
  function StudioSession(props) {
    const sessionId = String(props.sessionId ?? props.session?.sessionId ?? "");
    const [session] = useState(() => sessionState(sessionId));
    const [state, setState] = useState(session.read);
    const [restoring, setRestoring] = useState(() => sessionId && ["book", "project"].includes(state.open?.kind));
    const root = useRef(null);
    const { panel } = props;
    const [fullscreen, toggleFullscreen] = useStudioFullscreen(panel?.root || root);
    const { nav, mode, open, version } = state;
    useEffect(() => session.observe(setState), [session]);
    const go = (to, work = null) => {
      const old = session.read();
      const patch = {};
      if (["listen", "record", "text"].includes(to)) {
        if (to !== old.mode) Object.assign(patch, { error: "", notice: "" });
        patch.mode = to;
        to = "create";
      }
      if (to === "detail") patch.origin = ["create", "solo"].includes(old.nav) ? old.nav : "works";
      patch.soloSetup = old.nav === "solo" && to === "sources";
      if (old.open && !work && sessionId) api("studioFocus", { sessionId }).catch(() => {
      });
      stopPlayer();
      setRestoring(false);
      session.update({ ...patch, nav: to, open: work, version: old.version + 1 });
      if (root.current) root.current.scrollTop = 0;
      if (panel && to === "stage") panel.setMode("split");
      if (panel && to !== "stage" && old.nav === "stage") openStudioTab(panel.root.current);
    };
    const onOpen = (work) => go("detail", work);
    useEffect(() => {
      let timer;
      let active = true;
      const take = () => {
        const req = takePendingOpen(sessionId);
        if (!req) return;
        clearTimeout(timer);
        if (req.nav) return go(req.nav);
        if (!req.work) return;
        const current2 = session.read().open;
        if (current2?.id !== req.work) onOpen({ id: req.work, kind: "project" });
        if (req.proposal) {
          let tries = 0;
          const find = () => {
            const el = root.current?.querySelector(`[data-proposal="${CSS.escape(req.proposal)}"]`);
            if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
            else if (++tries < 20) timer = setTimeout(find, 150);
          };
          timer = setTimeout(find, 100);
        }
      };
      const before = session.read();
      take();
      if (sessionId && before === session.read() && (!before.version && !before.content && !before.file || restoring)) {
        api("studioActivity", { sessionId }, 8e3).then(({ focus }) => {
          if (!active || before !== session.read() || !focus?.work || before.open && before.open.id !== focus.work) return;
          session.update({ nav: "detail", open: { id: focus.work, kind: focus.kind, selected: focus.selected, chapter: focus.chapter } });
        }).catch(() => {
        }).finally(() => {
          if (active) setRestoring(false);
        });
      } else setRestoring(false);
      window.addEventListener(OPEN_EVENT, take);
      return () => {
        active = false;
        clearTimeout(timer);
        window.removeEventListener(OPEN_EVENT, take);
      };
    }, []);
    const section = sections().find(([id]) => nav === id);
    const current = section ? "settings" : nav === "detail" ? "works" : ["translate", "solo"].includes(nav) ? "create" : nav;
    const onBack = () => go(state.origin);
    const common = { ...props, sessionId, go, session, state, onOpen, onBack, version };
    const content = () => {
      if (open) {
        if (restoring) return h("div", { className: "ve-dim" }, L("恢复选区…", "Restoring selection…"));
        const detail = { ...props, sessionId, key: open.id, id: open.id, onBack, onOpen };
        return open.kind === "transcript" ? h(TranscriptView, detail) : h(WorkPage, { ...detail, initialSelected: open.selected, initialChapter: open.chapter });
      }
      if (nav === "works") return h(WorksList, { version, onOpen, go, session });
      if (nav === "stage") return h(SoundStage, { session, sessionId, panel });
      if (nav === "settings") return h(Settings, { go });
      if (nav === "solo") return h(SoloPage, common);
      if (nav === "translate") return h(
        "div",
        null,
        button(() => go("create"), [icon("back"), L("创作", "Create")], "ve-lite"),
        h(TranslatePage, { ...props, onOpen, session, initialFile: mode === "listen" ? state.file : "", initialText: mode === "text" ? state.content : "" })
      );
      if (!section) return h(HomePage, common);
      const choose = (purpose, id) => {
        session.update({ modelChoice: { purpose, id } });
        go("sources");
      };
      const useVoice = (voice, patch = {}) => {
        session.update({ voice, error: "", unfinished: null, delivery: null, ...patch });
        go("text");
      };
      const useModel = (purpose, id, voice) => {
        if (state.soloSetup && purpose === "clone") {
          session.update({ solo: { ...session.read().solo, engine: id } });
          return go("solo");
        }
        if (purpose === "design" || purpose === "clone") {
          session.update({ modelChoice: { purpose, id } });
          go(purpose);
        } else useVoice(voice, { purpose, modelChoice: { purpose, id } });
      };
      const initial = state.modelChoice?.purpose === nav ? state.modelChoice.id : "";
      const trial = firstLine(state.content, state.format || inferFormat(state.content, state.name, 0));
      return h(
        "div",
        { style: { maxWidth: 760, margin: "0 auto" } },
        h(
          "div",
          { className: "ve-row", style: { marginBottom: 12 } },
          state.soloSetup ? button(() => go("solo"), [icon("back"), L("单人配音", "Solo dubbing")], "ve-lite") : button(() => go("settings"), [icon("back"), L("设置", "Settings")], "ve-lite"),
          h("strong", { className: "ve-title" }, section[1])
        ),
        nav === "voices" ? h(VoiceLibrary, { ...props, initialText: trial, go }) : nav === "design" ? h(DesignPage, { initial, choose, onUse: useVoice }) : nav === "clone" ? h(MyVoicesCard, { open: true, initial, choose, onUse: useVoice, onToggle: () => {
        } }) : nav === "outlet" ? h(OutletCard, { open: true, onToggle: () => {
        } }) : h(SourcesPage, { section: nav, choice: state.modelChoice, onChoice: (modelChoice) => session.update({ modelChoice }), onUse: useModel })
      );
    };
    const tab = (id, label3) => button(() => go(id), label3, id === "settings" ? "ve-lite" : "", { "data-nav": id, "aria-current": current === id ? "page" : void 0 });
    const screenLabel = fullscreen ? L("退出全屏", "Exit full screen") : L("全屏", "Full screen");
    return h(
      "div",
      { ref: root, "data-studio": "", "data-studio-fullscreen": fullscreen || void 0, "data-conversation-composer-overlay": "" },
      h("style", null, studioCss),
      h(
        "div",
        { className: nav === "stage" ? "ve-wrap ve-stage" : open ? "ve-wrap ve-wide" : "ve-wrap" },
        h(
          "div",
          { className: "ve-row ve-head" },
          h("div", { className: "ve-row ve-brand" }, h("span", { className: "ve-logo" }, icon("voice", 21)), L("声音工作台", "Voice Studio")),
          h(
            "nav",
            { className: "ve-row ve-tight", "data-studio-nav": nav, "aria-label": L("声音工作台", "Voice Studio") },
            tab("create", L("创作", "Create")),
            tab("stage", [icon("stage", 19), L("声音舞台", "Sound Stage")]),
            tab("works", L("作品", "Works"))
          ),
          h(
            "div",
            { className: "ve-row ve-tight ve-edge ve-actions" },
            panel && nav === "stage" ? h(ViewSwitch, panel) : null,
            tab("settings", [icon("gear"), L("设置", "Settings")]),
            button(toggleFullscreen, [icon(fullscreen ? "shrink" : "expand"), h("span", null, screenLabel)], "ve-lite ve-fullscreen", {
              title: fullscreen ? L("退出工作台全屏 (Esc)", "Exit full screen (Esc)") : L("声音工作台全屏", "Full screen Voice Studio"),
              "aria-label": screenLabel,
              "aria-pressed": Boolean(fullscreen)
            })
          )
        ),
        h(
          "div",
          { className: "ve-main" },
          nav === "create" && mode === "record" ? content() : null,
          h(Recording, { ...common, visible: nav === "create" && mode === "record", onReturn: () => go("record"), onDone: () => session.update({ version: session.read().version + 1 }) }),
          nav === "create" && mode === "record" ? null : content(),
          nav === "create" ? h(WorksList, { recent: true, version, onOpen, go, session }) : null
        )
      )
    );
  }

  // src/client/studio/strip.js
  var FAST_MS = 1200;
  var SLOW_MS = 3e3;
  var dot = (color, pulse) => h("span", { style: { width: 7, height: 7, borderRadius: 4, background: color, flexShrink: 0, ...pulse ? { animation: "dshVoicePulse 1.1s ease-in-out infinite" } : {} } });
  var link = (label3, onClick, attrs = {}) => h("button", { type: "button", onClick, ...attrs, style: { border: "none", background: "transparent", color: T.accent, fontSize: 12, padding: "0 2px", cursor: "pointer", flexShrink: 0 } }, label3);
  function StageStrip({ focus }) {
    const { selected, cursor, preview, sessionId } = focus;
    const index = cursor.handle;
    const cue = typeof index === "number" ? L("途经点 " + index, "Point " + index) : index === "from" ? L("起点", "Start") : index === "to" ? L("终点", "End") : "";
    const single = typeof index === "number" ? L(`只把第 ${index} 个途经点往后移半米，其他点和时间不变，试听这一段。`, `Move waypoint ${index} back half a meter, keep all other points and times, then preview.`) : selected?.stops?.length >= 2 ? L("让选中声音的第 2 个途经点移到我正后方两米，其他点不变。", "Move waypoint 2 of the selected sound two meters behind me. Keep the rest.") : L("选中的声音降低 2 dB，其他不变。", "Lower the selected sound by 2 dB. Keep the rest.");
    const all = L("全场左右镜像，保留各轨高度、时间和音量。", "Mirror the stage left to right, preserving height, timing and volume.");
    const example = (title, prompt) => link(title, () => {
      const input = composerFor(sessionId);
      if (!input) return;
      if (!draftOf(input)) input.setDraft(prompt);
      input.focus?.();
    }, { title: prompt });
    return h(
      "div",
      { "data-stage-strip": "", style: { display: "flex", alignItems: "center", gap: 9, margin: "5px 4px", fontSize: 12, color: T.secondary } },
      h(
        "strong",
        { style: { flex: 1, whiteSpace: "nowrap", textOverflow: "ellipsis", overflow: "hidden", fontWeight: 550 } },
        [selected?.name || L("声音舞台", "Sound Stage"), cue, cursor.time.toFixed(2) + "s"].filter(Boolean).join(" · ")
      ),
      selected ? link(cursor.playing ? L("暂停", "Pause") : L("试听此处", "Preview"), preview, { "data-preview": "" }) : null,
      selected ? example(L("单轨示例", "Track prompt"), single) : null,
      example(L("全场示例", "Scene prompt"), selected ? all : L("用内置素材安排雨夜重逢，脚步从身后走到左前方。", "Use the built-in rain and footsteps. Walk from behind me to the front left."))
    );
  }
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
    const stage = import_react.default.useContext(StageFocus);
    if (stage?.sessionId === sessionId) return h(StageStrip, { focus: stage });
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
    const label3 = act ? L(act.state === "working" ? `AI ${act.text}…` : act.state === "proposed" ? `AI ${act.text}` : act.state === "error" ? `AI 出错了：${act.text}` : `AI ${act.text}`, act.text) : null;
    return h(
      "div",
      { "data-studio-strip": act?.state ?? "focus", style: { width: "100%", boxSizing: "border-box", display: "flex", alignItems: "center", gap: 8, padding: "5px 10px", margin: "4px 0", borderRadius: 9, fontSize: 12, lineHeight: 1.5, background: T.layer, border: `0.5px solid ${act?.state === "proposed" ? "rgba(217,130,43,0.55)" : T.border}`, color: T.text, order: 0 } },
      h("style", null, "@keyframes dshVoicePulse{0%,100%{opacity:1}50%{opacity:.25}}"),
      act ? dot(color, act.state === "working") : null,
      act ? h("span", { "data-strip-text": "", style: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0, flexShrink: 1 } }, label3) : where,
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
        const sessions2 = scope.get?.("sessions") ?? scope.sessions;
        const reader = (sessionId) => {
          const actx = sessions2?.scope?.(sessionId);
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
      ctx.slots.inject("conversation.hero.frame", () => ctx.slots.register({ name: "conversation.hero.frame", id: "dsh-voice-engine/frame" }, ConversationFrame));
    } catch (error) {
      console.warn("[dsh-voice-engine] 宿主不支持舞台同屏，保留工作台页签", error);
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
