// ha-* charter: no filled button. The header buttons and the suggestion chips are neutral outlines on a see-through
// face; the accent is kept for the main action (the microphone / send ring), an outline too.
import assert from "node:assert/strict";
import { test } from "node:test";
import { source } from "./source.mjs";

const rule = (sel) => source.match(new RegExp(`(?:^|\\n)\\s*${sel.replace(/[.()]/g, "\\$&")} \\{([^}]*)\\}`))?.[1] ?? "";

test("charter: no filled button", () => {
  for (const sel of [".hbtn", ".chip"]) {
    assert.match(rule(sel), /background: transparent/, sel);
    assert.match(rule(sel), /border: 1px solid color-mix\(in srgb, var\(--primary-text-color, #212121\) 18%, transparent\)/, sel);
  }
  assert.match(rule(".chip"), /border-radius: 18px; font-size: 13px; font-weight: 500/);
  assert.match(rule(".ibtn"), /background: transparent/);
  assert.doesNotMatch(rule(".ibtn.on"), /background/);
});
