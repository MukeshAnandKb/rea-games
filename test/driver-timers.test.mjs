// Run with: npm test
// The fake clocks of the Bricks, Paddles and Snake drivers (the page's setTimeout/setInterval, run inside the browser):
// an interval with no delay, 0 or a negative one is clamped to 1 ms like the Mines driver does, so advance() always returns.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const T0 = 1000000;
const drivers = [["bricks", "step({ dt: MS, late: false })"], ["paddles", "step({ dt: MS, late: false })"], ["snake", "advance(MS, false)"]];
const entries = { bricks: "__bricks", paddles: "__paddles", snake: "__snakeGame" };

// runs the driver's in-page install() in a bare context; `move(ms)` moves its clock, `run(code)` runs code in the page
function page(game, move) {
  const src = fs.readFileSync(path.join(root, "games", game, "driver.mjs"), "utf8");
  const code = src.match(/^function install\([^)]*\) \{\n[\s\S]*?\n\}\n/m)[0];
  const window = {};
  const ctx = vm.createContext(window);
  Object.assign(window, { window, performance: {}, setTimeout() {}, setInterval() {}, clearTimeout() {}, clearInterval() {}, document: {}, Event: class {}, KeyboardEvent: class {} });
  vm.runInContext(`${code}\ninstall({ seed: 1, T0: ${T0}, KEYCODES: {} });`, ctx);
  return {
    window,
    run: (js) => vm.runInContext(js, ctx, { timeout: 2000 }),
    move: (ms) => vm.runInContext(`window.${entries[game]}.${move.replace("MS", ms)}`, ctx, { timeout: 2000 }),
  };
}

for (const [game, move] of drivers) {
  for (const delay of ["", "0", "-5", "NaN", "0.25"]) {
    test(`${game}: an interval with delay "${delay}" fires once per ms and the clock still moves`, () => {
      const p = page(game, move);
      p.run(`globalThis.fired = 0; window.setInterval(() => { fired++; }, ${delay});`);
      p.move(5);
      assert.ok(p.window.fired >= 4 && p.window.fired <= 6, `fired ${p.window.fired} times in 5 ms`);
    });
  }

  test(`${game}: a timeout with delay 0 fires once and an interval of 16 ms keeps its rhythm`, () => {
    const p = page(game, move);
    p.run("globalThis.once = 0; globalThis.every = 0; window.setTimeout(() => { once++; }, 0); window.setInterval(() => { every++; }, 16);");
    p.move(100);
    assert.equal(p.window.once, 1);
    assert.equal(p.window.every, 6);
  });
}
