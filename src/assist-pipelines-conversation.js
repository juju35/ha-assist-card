// ---------------------------------------------------------------------------
// Assist pipelines and conversation agents
// ---------------------------------------------------------------------------
import { BUILTIN_AGENTS, SUGGESTION_KEYS } from "./icons.js";
import { errText, t } from "./helpers.js";

// The pipelines, read once per connection: { list, preferred, error }.
export const PIPELINES = new WeakMap();
export const loadPipelines = (hass) => {
  const key = hass?.connection && typeof hass.connection === "object" ? hass.connection : hass;
  if (!key || typeof hass.callWS !== "function") return Promise.resolve({ list: [], preferred: null, error: "no connection" });
  if (!PIPELINES.has(key)) {
    PIPELINES.set(
      key,
      hass.callWS({ type: "assist_pipeline/pipeline/list" }).then(
        (r) => ({ list: Array.isArray(r?.pipelines) ? r.pipelines : [], preferred: r?.preferred_pipeline ?? null }),
        (err) => ({ list: [], preferred: null, error: errText(err) }),
      ),
    );
  }
  return PIPELINES.get(key);
};

export const isPreferred = (id) => !id || id === "preferred" || id === "last_used";

// The pipeline of the config: undefined while the list is not read yet, null when it is not there.
export const pickPipeline = (data, id) => {
  if (!data) return undefined;
  const want = isPreferred(id) ? data.preferred : id;
  return data.list.find((p) => p.id === want) || (isPreferred(id) ? data.list[0] || null : null);
};

export const isBuiltin = (hass, agentId) => !agentId || BUILTIN_AGENTS.has(agentId) || hass?.entities?.[agentId]?.platform === "conversation";

export const agentName = (hass, agentId) => {
  if (!agentId) return "";
  if (agentId === "homeassistant") return "Home Assistant";
  return hass?.states?.[agentId]?.attributes?.friendly_name || agentId;
};

// The integration of an agent entity (its logo), none for the built-in agent.
export const agentPlatform = (hass, agentId) => {
  if (isBuiltin(hass, agentId)) return null;
  return hass?.entities?.[agentId]?.platform || null;
};

// Integrations whose logo did not load (offline, unknown brand): not asked for again on every render.
export const BROKEN_LOGOS = new Set();
export const brandIcon = (domain, dark) => `https://brands.home-assistant.io/_/${encodeURIComponent(domain)}/${dark ? "dark_" : ""}icon.png`;

// Voice input needs the microphone (a secure context: https or localhost) and the Web Audio API.
export const voiceSupported = () => !!(globalThis.navigator?.mediaDevices?.getUserMedia && (globalThis.AudioContext || globalThis.webkitAudioContext));

// The suggestion chips: the list of the config, else a few requests about its area.
export const suggestionsOf = (hass, config) => {
  if (config.show_suggestions === false) return [];
  if (Array.isArray(config.suggestions)) return config.suggestions.map((s) => String(s ?? "").trim()).filter(Boolean);
  const area = areaName(hass, config);
  return area ? SUGGESTION_KEYS.map((k) => t(hass, config, k, { area })) : [];
};

export const areaName = (hass, config) => {
  const id = config?.area;
  if (!id) return "";
  return hass?.areas?.[id]?.name || String(id);
};

// ---------------------------------------------------------------------------
// Microphone: 16-bit PCM mono, the format the pipeline's speech-to-text stage takes over the websocket. A
// MediaRecorder gives compressed audio (WebM/Opus), which the binary handler does not accept: the raw samples
// come from an AudioWorklet (a ScriptProcessor on older browsers) instead.
// ---------------------------------------------------------------------------

export const WORKLET = `class AssistCardRecorder extends AudioWorkletProcessor {
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch && ch.length) this.port.postMessage(ch.slice(0));
    return true;
  }
}
registerProcessor("assist-card-recorder", AssistCardRecorder);`;

export const toPcm16 = (f32) => {
  const out = new Int16Array(f32.length);
  for (let i = 0; i < f32.length; i++) {
    const s = Math.max(-1, Math.min(1, f32[i]));
    out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return out;
};

export class VoiceRecorder {
  constructor(onChunk) {
    this._onChunk = onChunk;
  }

  get sampleRate() {
    return this._ctx?.sampleRate ?? 16000;
  }

  async start() {
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    try {
      this._stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
      // 16 kHz when the browser resamples itself; Home Assistant resamples any other rate it is told.
      try {
        this._ctx = new AC({ sampleRate: 16000 });
      } catch (_err) {
        this._ctx = new AC();
      }
      this._src = this._ctx.createMediaStreamSource(this._stream);
      if (this._ctx.audioWorklet && globalThis.AudioWorkletNode) {
        const url = URL.createObjectURL(new Blob([WORKLET], { type: "text/javascript" }));
        try {
          await this._ctx.audioWorklet.addModule(url);
        } finally {
          URL.revokeObjectURL(url);
        }
        this._node = new AudioWorkletNode(this._ctx, "assist-card-recorder");
        this._node.port.onmessage = (ev) => this._onChunk(toPcm16(ev.data));
      } else {
        this._node = this._ctx.createScriptProcessor(4096, 1, 1);
        this._node.onaudioprocess = (ev) => this._onChunk(toPcm16(ev.inputBuffer.getChannelData(0)));
      }
      this._src.connect(this._node);
      this._node.connect(this._ctx.destination);
    } catch (err) {
      this.stop();
      throw err;
    }
  }

  stop() {
    try {
      this._src?.disconnect();
      this._node?.disconnect();
    } catch (_err) {
      /* already disconnected */
    }
    if (this._node?.port) this._node.port.onmessage = null;
    for (const track of this._stream?.getTracks?.() || []) track.stop();
    this._ctx?.close?.().catch?.(() => {});
    this._src = this._node = this._stream = this._ctx = null;
  }
}

// ---------------------------------------------------------------------------
// The illustrated header: a living room at the right of the banner (window, sofa, sideboard) with a smart speaker
// on the sideboard, drawn in a 200 × 80 picture whose bottom (y 80) sits on the 10 px parquet strip that runs
// under the whole banner. The speaker shows the state: its light ring in the state's color, sound waves coming in
// while it listens, going out while it speaks, a speech bubble with the dots while it thinks, a « ! » on an error.
// ---------------------------------------------------------------------------

// The scene of each status of the card (_status()).
export const SCENE_STATES = { ready: "idle", listening: "listening", transcribing: "thinking", thinking: "thinking", speaking: "speaking", error: "error", unavailable: "off" };

// Night picture: forced by illustration_theme, else Home Assistant's dark mode alone (a light theme keeps the day
// picture after sunset).
export const isNight = (hass, config) => {
  const theme = config?.illustration_theme;
  if (theme === "night") return true;
  if (theme === "day") return false;
  return !!hass?.themes?.darkMode;
};

// The scene's colors and animations, day and night (only in the card's styles when the illustration is shown).
export const SCENE_STYLE = `
  .banner { position: relative; overflow: hidden; height: 90px; color: #2b2a33; background: #ece6fb; }
  .banner.night { color: #fff; background: #262040; }
  .scene { --as-ring: var(--c, var(--ac-accent)); }
  .accent .scene { --as-ring: var(--ac-accent); }
  .as-ring { fill: none; stroke: var(--as-ring); stroke-width: 2.4; }
  :is(.listening, .thinking, .speaking, .error) .as-ring { stroke: color-mix(in srgb, var(--as-ring) 72%, #fff); stroke-width: 4; }
  .as-glow { opacity: .35; transform-box: fill-box; transform-origin: center; }
  .idle .as-glow { animation: as-glow 3.2s ease-in-out infinite; }
  .off .as-glow { display: none; } .off .as-ring { stroke: #8b93a1; opacity: .7; } .off .as-speaker { opacity: .6; }
  :is(.thinking, .error) .as-glow { opacity: .9; }
  .listening .as-glow, .speaking .as-glow { opacity: .9; animation: as-breathe 1.2s ease-in-out infinite; }
  .thinking .as-ring { stroke-dasharray: 26 14; animation: as-spin 1s linear infinite; }
  .as-wave { fill: none; stroke: var(--as-ring); stroke-width: 3; stroke-linecap: round; opacity: 0; transform-box: fill-box; transform-origin: center; }
  .as-out .as-wave { animation: as-out 1.5s ease-out infinite; }
  .as-in .as-wave { animation: as-in 1.5s ease-in infinite; }
  .as-out .w1, .as-in .w1 { animation-delay: -1s; } .as-out .w2, .as-in .w0 { animation-delay: -.5s; } .as-in .w2 { animation-delay: -1.5s; }
  :is(.listening, .thinking, .speaking) .as-bubble { animation: as-pop .35s ease-out both; transform-box: fill-box; transform-origin: 0 100%; }
  .as-dots circle { fill: var(--as-ring); animation: as-bounce 1.2s ease-in-out infinite; transform-box: fill-box; }
  .as-dots .d2 { animation-delay: .15s; } .as-dots .d3 { animation-delay: .3s; }
  .as-bars rect { fill: var(--as-ring); transform-box: fill-box; transform-origin: center; animation: as-bar .9s ease-in-out infinite; }
  .as-bars .b1 { animation-delay: -.3s; } .as-bars .b2 { animation-delay: -.6s; } .as-bars .b3 { animation-delay: -.15s; } .as-bars .b4 { animation-delay: -.45s; }
  .as-lines rect { fill: var(--as-ring); transform-box: fill-box; transform-origin: left center; animation: as-type 2.4s ease-out infinite; }
  .as-lines .l2 { animation-delay: .4s; } .as-lines .l3 { animation-delay: .8s; }
  .error .as-speaker { animation: as-shake 2.4s ease-in-out infinite; transform-box: fill-box; transform-origin: 50% 100%; }
  @keyframes as-glow { 50% { opacity: .6; } }
  @keyframes as-breathe { 0%, 100% { transform: scale(.85); opacity: .45; } 50% { transform: scale(1.1); opacity: .95; } }
  @keyframes as-spin { to { stroke-dashoffset: -80; } }
  @keyframes as-out { 0% { opacity: 0; transform: translateX(6px); } 20% { opacity: 1; } 100% { opacity: 0; transform: translateX(-4px); } }
  @keyframes as-in { 0% { opacity: 0; transform: translateX(-5px); } 40% { opacity: 1; } 100% { opacity: 0; transform: translateX(2px); } }
  @keyframes as-pop { from { transform: scale(.6); opacity: 0; } to { transform: scale(1); opacity: 1; } }
  @keyframes as-bounce { 0%, 60%, 100% { transform: translateY(0); opacity: .5; } 30% { transform: translateY(-2.5px); opacity: 1; } }
  @keyframes as-bar { 0%, 100% { transform: scaleY(.3); } 50% { transform: scaleY(1); } }
  @keyframes as-type { 0% { transform: scaleX(0); } 40%, 85% { transform: scaleX(1); } 100% { transform: scaleX(1); opacity: 0; } }
  @keyframes as-shake { 0%, 80%, 100% { transform: rotate(0); } 84%, 92% { transform: rotate(-2deg); } 88%, 96% { transform: rotate(2deg); } }
  @media (prefers-reduced-motion: reduce) {
    .scene * { animation: none !important; }
    .as-wave { opacity: .8; } .as-bubble { opacity: 1; }
  }
`;
