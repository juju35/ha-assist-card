// ---------------------------------------------------------------------------
// The illustrated header's picture: a music corner with the voice assistant
// ---------------------------------------------------------------------------

const sceneR = (x, y, w, h, fill, r = 0, extra = "") => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"${r ? ` rx="${r}"` : ""} ${extra}/>`;
const sceneP = (d, fill, extra = "") => `<path d="${d}" fill="${fill}" ${extra}/>`;
const sceneL = (d, stroke, w = 1, extra = "") =>
  `<path d="${d}" stroke="${stroke}" stroke-width="${w}" fill="none" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`;
const sceneO = (x, y, r, fill, extra = "") => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" ${extra}/>`;
const scenePlant = (x, y, s, night) =>
  `<g transform="translate(${x} ${y}) scale(${s})">${sceneP("M0 -10Q-9 -16 -10 -27Q-1 -22 0 -10M0 -10Q9 -15 11 -25Q2 -21 0 -10M0 -10Q-3 -22 1 -33Q5 -22 0 -10M0 -10Q-10 -10 -14 -17Q-5 -18 0 -10M0 -10Q9 -9 14 -15Q6 -17 0 -10", night ? "#2f7a4e" : "#4aa564")}` +
  `${sceneP("M-7 -11H7L5 0H-5Z", night ? "#8a4a2c" : "#d0744a")}${sceneR(-8, -13, 16, 3.2, night ? "#9b5635" : "#e08a5e", 1)}</g>`;

// Three sound arcs beside the speaker: on its left (side -1) or its right (side 1).
const sceneWaves = (side) =>
  [0, 1, 2]
    .map((i) => {
      const x = 329 + side * (17 + i * 6);
      const h = 7 + i * 4;
      return `<path class="as-wave w${i} ${side < 0 ? "l" : "r"}" d="M${x} ${45 - h}Q${x + side * (4 + i * 2)} 45 ${x} ${45 + h}"/>`;
    })
    .join("");

// 230 × 80 (x 200 to 430): a guitar on the wall, the speaker on its sideboard with books (gone where the sound arcs draw), a plant. The speaker's ring and
// glow take the status' color; what it says shows around it, by `state`: sound coming in while it listens, dots while it
// thinks, sound and a speech bubble while it speaks, a sign on an error. `uid` keeps the ids of each card's gradients
// apart on a page with several cards.
export const assistScene = (uid, state, night) => {
  const k = (day, dark) => (night ? dark : day);
  const user = sceneP("M270 10h28q5 0 5 5v6q0 5 -5 5h-4v6l-7 -6h-17q-5 0 -5 -5v-6q0 -5 5 -5Z", k("#fff", "#4a4070"));
  const around = {
    idle: `${user}<g fill="#8f6bf0"><circle cx="277" cy="18" r="1.9"/><circle cx="284" cy="18" r="1.9"/><circle cx="291" cy="18" r="1.9"/></g>`,
    listening: `<g class="as-in">${sceneWaves(-1)}</g><g class="as-bubble">${user}<g class="as-bars">${[0, 1, 2, 3, 4].map((i) => `<rect class="b${i}" x="${272.8 + i * 5}" y="12" width="2.6" height="12" rx="1.3"/>`).join("")}</g></g>`,
    thinking: `<g class="as-bubble">${user}<g class="as-dots"><circle class="d1" cx="276" cy="18" r="2.4"/><circle class="d2" cx="284" cy="18" r="2.4"/><circle class="d3" cx="292" cy="18" r="2.4"/></g></g>${sceneL("M345 28q12 -8 22 -6", "var(--as-ring)", 1.6, 'stroke-dasharray=".1 4"')}<g class="as-trail"><circle cx="372" cy="20" r="3"/><circle cx="382" cy="18" r="3"/><circle cx="392" cy="20" r="3"/></g>`,
    speaking: `<g class="as-out">${sceneWaves(-1)}${sceneWaves(1)}</g><g class="as-bubble r">${sceneP("M366 5h44q6 0 6 6v12q0 6 -6 6h-28l-9 8v-8h-7q-6 0 -6 -6V11q0 -6 6 -6Z", "#7c4ddb")}<g class="as-lines"><rect class="l1" x="369" y="11.6" width="35" height="2.6" rx="1.3"/><rect class="l2" x="369" y="18.8" width="24" height="2.6" rx="1.3"/></g></g>`,
    error: `<g class="as-bang"><circle cx="353" cy="26" r="9" stroke="#fff" stroke-width="1.5"/>${sceneL("M353 21.5v4.6M353 30.2v.1", "#fff", 2.4)}</g>`,
  }[state];
  const wood = k("#94632f", "#4a3524");
  return `<div class="as-ground" aria-hidden="true"></div><svg class="as-scene ${state}" viewBox="200 0 230 80" preserveAspectRatio="xMaxYMax slice" aria-hidden="true" focusable="false">
    <defs>
      <radialGradient id="as-glow-${uid}"><stop offset="0" stop-color="var(--as-ring)" stop-opacity=".55"/><stop offset="1" stop-color="var(--as-ring)" stop-opacity="0"/></radialGradient>
    </defs>
    ${sceneL("M247 6V34", "#a87447", 5)}${sceneR(243, 2, 8, 6, "#7a4e2c", 1)}${sceneP("M247 32q12 -1 11 9q-1 4 2 8q5 12 -13 12t-13 -12q3 -4 2 -8q-1 -10 11 -9Z", k("#d9803f", "#9a5628"))}${sceneO(247, 45, 4, "#3d2415")}${sceneR(242, 54, 10, 2.5, "#3d2415", 1)}${sceneL("M245.5 8V54M248.5 8V54", "#f3e6d3", 0.6)}
    ${sceneR(284, 60, 92, 5, k("#c99a68", "#7a5a40"), 1)}${sceneR(288, 65, 84, 12, k("#b98250", "#6b4d35"), 1)}${sceneL("M330 65v12", wood, 1)}${sceneL("M294 77v3M366 77v3", wood, 3)}
    ${state === "listening" || state === "speaking" ? "" : sceneR(292, 50, 8, 10, "#e2574c", 0.5) + sceneR(301, 48, 6, 12, "#4f86c6", 0.5)}${scenePlant(404, 80, 1.2, night)}
    <ellipse class="as-glow" cx="329" cy="33" rx="30" ry="20" fill="url(#as-glow-${uid})"/>
    <g class="as-speaker">
      <rect class="as-body" x="316" y="30" width="26" height="30" rx="7"/>
      <path class="as-mesh" d="M319 39h20M319 43.5h20M319 48h20M319 52.5h20"/>
      <ellipse class="as-cap" cx="329" cy="31.5" rx="12" ry="3"/>
      <ellipse class="as-ring" cx="329" cy="31.5" rx="8.4" ry="1.9"/>
    </g>
    ${around ?? ""}
  </svg>`;
};

// The picture fades in right of the header's text, whatever its length and the card's width: --sf0 and --sf1 are where
// the fade starts and ends in the picture. `limit`: the share of the picture the text may cover at most.
export const fitScene = (root, text, limit) => {
  const banner = root?.querySelector?.(".banner");
  const box = banner?.querySelector?.(".as-scene")?.getBoundingClientRect?.();
  if (!box?.width || !banner.style?.setProperty) return;
  let end = 0;
  for (const n of banner.querySelectorAll(text)) {
    const range = document.createRange();
    range.selectNodeContents(n);
    end = Math.max(end, Math.min(n.getBoundingClientRect().right, range.getBoundingClientRect().right));
  }
  const from = Math.round(Math.min(Math.max(end - box.left - 4, 0), box.width * limit));
  banner.style.setProperty("--sf0", `${from}px`);
  banner.style.setProperty("--sf1", `${from + Math.round(box.width * 0.15)}px`);
};
