// Run with: npm test
// Dino: what the recorded traces say about the requestAnimationFrame chains after a crash and a restart, checked
// against what GAME.md says about them, and the waiting loop the port keeps alive.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Dino } from "../games/dino/ports/web/dino.mjs";
import { loadCases } from "../lib/verify.mjs";

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "../games/dino");
const doc = fs.readFileSync(path.join(dir, "GAME.md"), "utf8").replace(/\s+/g, " ");

function recorded() {
  const crashes = [], restarts = [], rises = new Set();
  for (const f of loadCases(dir)) {
    const t = JSON.parse(f.raw).trace;
    let restarted = false;
    for (let i = 1; i < t.length; i++) {
      const a = t[i - 1], b = t[i];
      if (!a.crashed && b.crashed) crashes.push(b.rafPending);
      if (a.crashed && !b.crashed) { restarts.push(b.rafPending); restarted = true; }
      if (restarted && a.playing && b.playing && !b.crashed && b.currentSpeed < 13) rises.add((b.currentSpeed - a.currentSpeed).toFixed(4));
    }
  }
  return { crashes, restarts, rises };
}

test("a crash leaves no callback pending and a restart starts one chain", () => {
  const { crashes, restarts, rises } = recorded();
  assert.ok(crashes.length > 0 && restarts.length > 0);
  assert.ok(crashes.every((n) => n === 0), "rafPending after every crash");
  assert.ok(restarts.every((n) => n === 1), "rafPending after every restart");
  assert.deepEqual([...rises], ["0.0010"], "speed per frame after a restart");
});

test("GAME.md describes the chains after a crash and a restart as recorded", () => {
  const { crashes, restarts } = recorded();
  assert.ok(doc.includes(`rafPending\` is 0 after all ${crashes.length} recorded crashes`));
  assert.ok(doc.includes(`rafPending\` is 1 (all ${restarts.length} recorded restarts)`));
  assert.ok(!/leftover chain/.test(doc));
  assert.ok(!/frame after the crash/.test(doc));
});

test("the port's waiting loop never stops, whatever the original does after 3 blinks", () => {
  const g = new Dino({ rng: () => 0.5, clock0: 1000 });
  for (let i = 0; i < 1800; i++) g.step({ dt: 16.667 });
  assert.equal(g.snapshot().rafPending, 1);
  assert.match(doc, /waiting loop stops after 3 blinks/);
});
