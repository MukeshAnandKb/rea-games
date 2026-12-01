// Run with: npm test
// Mines: screen switching in the port against what GAME.md says about it (the original waits 400 ms of fade).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createState, step, snapshot } from "../games/mines/ports/web/mines.mjs";
import { loadCases } from "../lib/verify.mjs";

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "../games/mines");
const doc = fs.readFileSync(path.join(dir, "GAME.md"), "utf8").replace(/\s+/g, " ");

test("every recorded difficulty or switch carries the full fade in its own input", () => {
  let n = 0;
  for (const f of loadCases(dir)) {
    for (const i of JSON.parse(f.raw).inputs) {
      if (i.action && (i.action.type === "difficulty" || i.action.type === "switch")) { n++; assert.ok(i.dt >= 400, `${f.file}: dt ${i.dt}`); }
    }
  }
  assert.ok(doc.includes(`(${n} of them) carries \`dt\` 1000`));
});

test("the port resets in the step of the action, which GAME.md lists as differing from the original's 400 ms fade", () => {
  const rng = () => 0.5;
  const s = createState();
  step(s, { dt: 0, action: { type: "difficulty", value: "easy" } }, rng);
  step(s, { dt: 100, action: { type: "click", button: "left", x: 3, y: 3 } }, rng);
  assert.equal(snapshot(s).firstClick, false, "the click inside the fade window meets the new board and survives");
  assert.match(doc, /The original acts on the `difficulty` and `switch` actions only when the screen that is leaving has finished fading out/);
});
