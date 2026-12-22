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
  .banner { position: relative; overflow: hidden; height: var(--as-banner-h, 90px); color: #2b2a33;
            background: linear-gradient(#fff, #fff) 0 calc(100% - var(--as-ground-h)) / 100% 6px no-repeat, repeating-linear-gradient(90deg, rgba(255,255,255,.28) 0 8px, transparent 8px 16px), linear-gradient(180deg, #f3eefc, #dfd3f4);
            --as-ground-h: 10px; --as-scene-w: calc((var(--as-banner-h, 90px) - var(--as-ground-h)) * 2.5); }
  .banner.night { color: #fff; background: linear-gradient(#3f4060, #3f4060) 0 calc(100% - var(--as-ground-h)) / 100% 6px no-repeat, repeating-linear-gradient(90deg, rgba(255,255,255,.03) 0 8px, transparent 8px 16px), linear-gradient(180deg, #2b2342, #3a3057); }
  .as-scene { position: absolute; right: 0; bottom: var(--as-ground-h); height: calc(100% - var(--as-ground-h)); width: calc((var(--as-banner-h, 90px) - var(--as-ground-h)) * 2.875); overflow: hidden;
              -webkit-mask-image: linear-gradient(90deg, transparent var(--sf0, 0px), #000 var(--sf1, 34px)); mask-image: linear-gradient(90deg, transparent var(--sf0, 0px), #000 var(--sf1, 34px)); }
  /* A narrow card: the picture slides out, its speaker stays beside the text. */
  @container (max-width: 380px) { .as-scene, .banner.has-btns .as-scene { right: -44px; } }
  .as-ground { position: absolute; left: 0; right: 0; bottom: 0; height: var(--as-ground-h);
               background: repeating-linear-gradient(90deg, #c99a6b 0 38px, #b98a5c 38px 40px); box-shadow: inset 0 2px 0 #a97c50; }
  .night .as-ground { background: repeating-linear-gradient(90deg, #4a3a2c 0 38px, #3e3024 38px 40px); box-shadow: inset 0 2px 0 #5a4634; }
  /* The speaker: a dark fabric cylinder by day, a lighter one at night so that it stays visible on the dark room. */
  .as-body { fill: #343050; } .as-cap { fill: #5f5884; } .as-mesh { stroke: #5f5884; stroke-width: 1; stroke-linecap: round; stroke-dasharray: 1.5 2; }
  .night .as-body { fill: #57517a; } .night .as-cap { fill: #7a73a3; } .night .as-mesh { stroke: #7a73a3; }
  .as-scene { --as-ring: var(--c, var(--ac-accent)); }
  .as-ring { fill: none; stroke: var(--as-ring); stroke-width: 1.8; }
  .as-glow { opacity: .6; transform-box: fill-box; transform-origin: center; }
  .idle .as-glow { animation: as-breathe 3.2s ease-in-out infinite; }
  .off .as-glow { display: none; } .off .as-ring { stroke: #8b93a1; opacity: .7; } .off .as-speaker { opacity: .75; }
  .listening .as-glow, .speaking .as-glow { opacity: .9; animation: as-breathe 1.2s ease-in-out infinite; }
  .thinking .as-ring { stroke-dasharray: 6 4; animation: as-spin 1s linear infinite; }
  .as-wave { fill: none; stroke: var(--as-ring); stroke-width: 2; stroke-linecap: round; opacity: 0; transform-box: fill-box; transform-origin: center; }
  .as-out .as-wave.l { animation: as-out-l 1.5s ease-out infinite; } .as-out .as-wave.r { animation: as-out-r 1.5s ease-out infinite; }
  .as-in .as-wave { animation: as-in 1.5s ease-in infinite; }
  .as-wave.w1 { animation-delay: -.5s !important; } .as-wave.w2 { animation-delay: -1s !important; }
  .as-bubble { animation: as-pop .35s ease-out both; transform-box: fill-box; transform-origin: 80% 100%; }
  .as-bubble.r { transform-origin: 10% 100%; } .as-trail circle, .as-bang > circle { fill: var(--as-ring); }
  .as-dots circle { fill: #7f77dd; animation: as-bounce 1.2s ease-in-out infinite; transform-box: fill-box; }
  .night .as-dots circle { fill: #a9a3ff; }
  .as-dots .d2 { animation-delay: .15s; } .as-dots .d3 { animation-delay: .3s; }
  .as-bars rect { fill: var(--as-ring); transform-box: fill-box; transform-origin: center; animation: as-bar .9s ease-in-out infinite; }
  .as-bars .b1 { animation-delay: -.3s; } .as-bars .b2 { animation-delay: -.6s; } .as-bars .b3 { animation-delay: -.15s; } .as-bars .b4 { animation-delay: -.45s; }
  .as-lines rect { fill: #fff; opacity: .92; transform-box: fill-box; transform-origin: left center; animation: as-type 2.4s ease-out infinite; }
  .as-lines .l2 { animation-delay: .4s; }
  .error .as-speaker { animation: as-shake 2.4s ease-in-out infinite; transform-box: fill-box; transform-origin: 50% 100%; }
  @keyframes as-breathe { 0%, 100% { transform: scale(.85); opacity: .45; } 50% { transform: scale(1.1); opacity: .95; } }
  @keyframes as-spin { to { stroke-dashoffset: -20; } }
  @keyframes as-out-l { 0% { opacity: 0; transform: translateX(0); } 20% { opacity: 1; } 100% { opacity: 0; transform: translateX(-4px); } }
  @keyframes as-out-r { 0% { opacity: 0; transform: translateX(0); } 20% { opacity: 1; } 100% { opacity: 0; transform: translateX(4px); } }
  @keyframes as-in { 0% { opacity: 0; transform: translateX(-5px); } 40% { opacity: 1; } 100% { opacity: 0; transform: translateX(2px); } }
  @keyframes as-pop { from { transform: scale(.6); opacity: 0; } to { transform: scale(1); opacity: 1; } }
  @keyframes as-bounce { 0%, 60%, 100% { transform: translateY(0); opacity: .5; } 30% { transform: translateY(-2.5px); opacity: 1; } }
  @keyframes as-bar { 0%, 100% { transform: scaleY(.3); } 50% { transform: scaleY(1); } }
  @keyframes as-type { 0% { transform: scaleX(0); } 40%, 85% { transform: scaleX(1); } 100% { transform: scaleX(1); opacity: 0; } }
  @keyframes as-shake { 0%, 80%, 100% { transform: rotate(0); } 84% { transform: rotate(-4deg); } 88% { transform: rotate(4deg); } 92% { transform: rotate(-2deg); } 96% { transform: rotate(2deg); } }
  @media (prefers-reduced-motion: reduce) {
    .as-scene *, .as-scene { animation: none !important; }
    .as-wave { opacity: .8; } .as-bubble { opacity: 1; }
  }
`;
