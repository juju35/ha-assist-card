// ---------------------------------------------------------------------------
// The picture of the header: the voice assistant's speaker and what it says
// ---------------------------------------------------------------------------
import { decorSvg } from "./scene-furniture.js";
import { dotSvg, glowSvg, mixHex, muted, pathSvg, plantSvg, rectSvg, seq, sheenSvg } from "./scene-kit.js";

// The colour of the light ring, by state; the card's status colour wins (--c).
const RING = "var(--as-ring)";

// Three sound arcs at the left of the speaker.
const soundArcs = () => [0, 1, 2].map((i) => `<path class="as-wave w${i}" d="M${258 - i * 9} ${28 - i * 5}q${-8 - i * 2} ${15 + i * 5} 0 ${30 + i * 10}"/>`).join("");

// What the speaker says, in its bubble: its voice level while it listens, dots while it thinks, lines while it speaks.
const says = {
  idle: () => [0, 1, 2].map((i) => dotSvg(361 + i * 12, 31, 3, RING, 'opacity=".55"')).join(""),
  listening: () => `<g class="as-bars">${[7, 14, 22, 12, 24, 16, 8].map((h, i) => `<rect class="b${i % 5}" x="${349 + i * 7}" y="${31 - h / 2}" width="3.6" height="${h}" rx="1.8"/>`).join("")}</g>`,
  thinking: () => `<g class="as-dots">${[0, 1, 2].map((i) => `<circle class="d${i + 1}" cx="${361 + i * 12}" cy="31" r="3.6"/>`).join("")}</g>`,
  speaking: () => `<g class="as-lines"><rect class="l1" x="347" y="22" width="52" height="4" rx="2"/><rect class="l2" x="347" y="29.5" width="44" height="4" rx="2"/><rect class="l3" x="347" y="37" width="30" height="4" rx="2"/></g>`,
  error: () => dotSvg(373, 31, 11.5, RING) + rectSvg(371.6, 24, 2.8, 8.6, "#fff", 1.4) + dotSvg(373, 36.6, 1.7, "#fff"),
  off: (k) => dotSvg(373, 31, 11.5, k("#8b95a3", "#7a8594")) + pathSvg("M367.500 25.500l11 11M378.500 25.500l-11 11", "none", "#fff", 2.8),
};

// The header: a large smart speaker and what it says, in a quiet office. Its ring and its light take the status' colour.
export const speakerScene = (k, state) => {
  const body = k("#2b3140", "#454e61");
  const active = !["idle", "off"].includes(state);
  const mesh = seq(7).map((i) => seq(6).map((j) => dotSvg(275 + i * 7, 27 + j * 7.4, 1.5, mixHex(body, "#ffffff", 0.2))).join("")).join("");
  const shelf = muted(k, rectSvg(244, 73, 170, 3, "#c99a68", 1) + rectSvg(248, 76, 162, 4, "#a57a4e") + seq(9).map((i) => rectSvg(252 + i * 4.2, 76, 3, 4, ["#e5484d", "#2f80ed", "#f5a623", "#43a047", "#7f77dd"][i % 5], 0.3)).join(""), k(0.25, 0.35));
  const ring = active ? `<ellipse cx="296" cy="14" rx="23" ry="5.8" fill="${RING}" opacity=".45"/>` : "";
  const speaker =
    rectSvg(267, 12, 58, 60, body, 12) + mesh + `<ellipse cx="296" cy="14" rx="29" ry="8" fill="${mixHex(body, "#ffffff", 0.1)}"/>` + sheenSvg(267, 12, 58, 60, 12, 0.3, 0.32) +
    rectSvg(267, 64, 58, 1.4, "#000000", 0, 'opacity=".3"') + rectSvg(290, 66.4, 12, 3, "#8d98a6", 1.4, 'opacity=".7"') +
      ring + `<ellipse class="as-ring" cx="296" cy="14" rx="23" ry="5.8"/>`;
  const bubble = k("#ffffff", "#39415a");
  const waves = state === "listening" ? `<g class="as-in">${soundArcs()}</g>` : state === "speaking" ? `<g class="as-out">${soundArcs()}</g>` : "";
  return (
    decorSvg(k, "office", -8, undefined, [330, 38, 104, 44]) + shelf + plantSvg(k, 434) + `<g class="as-glow">${glowSvg(296, 14, 120, RING, k(0.6, 0.7), 64)}</g>` +
      waves + `<g class="as-speaker">${speaker}</g>` +
    `<g class="as-bubble">${pathSvg("M340 42l-11 9l17 -2Z", bubble)}${rectSvg(336, 14, 74, 34, bubble, 11)}${(says[state] || says.idle)(k)}</g>`
  );
};
