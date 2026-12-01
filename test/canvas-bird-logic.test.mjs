// Run with: npm test
// Canvas Bird: the number of frames in which the next pipe can hit the bird, as GAME.md states it, against the port
// replaying the recorded cases.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createBird } from "../games/canvas-bird/ports/web/bird.mjs";
import { loadCases } from "../lib/verify.mjs";

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "../games/canvas-bird");

test("the pipe hit window is as many frames as GAME.md says", () => {
  const xs = new Set();
  for (const f of loadCases(dir)) {
    const c = JSON.parse(f.raw);
    let u = 0;
    const g = createBird({ rng: () => c.tape[u++] });
    g.load();
    for (const i of c.inputs) {
      g.step(i);
      const v = g.view();
      if (!v.playing) continue;
      const px = v.pipes[v.next].down.x + 40;
      if (px < 134 && 134 < px + 24) xs.add(v.pipes[v.next].down.x);
    }
  }
  const xsSorted = [...xs].sort((a, b) => a - b);
  assert.deepEqual(xsSorted, [73, 76, 79, 82, 85, 88, 91]);
  const doc = fs.readFileSync(path.join(dir, "GAME.md"), "utf8");
  const stated = [...doc.matchAll(/(\d+) frames/g)].map((m) => +m[1]).filter((n) => n < 20);
  assert.deepEqual(stated, [xsSorted.length, xsSorted.length]);
});
