// Run with: npm test
// Snake's rules on their own (no page, no browser): where the keyboard focus is when the high score message closes.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Snake } from "../games/snake/ports/web/snake.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

const viewport = { width: 200, height: 200 };

// plays one game into the right wall: the first game always sets a new best, so the high score message opens
function messageOpen() {
  const rr = (() => { let i = 0; return () => (i++ * 0.37) % 1; })();
  const g = new Snake({ rng: rr, viewport });
  g.step({ dt: 1, click: "play" });
  g.step({ dt: 1, keys: ["+ArrowRight", "-ArrowRight"] });
  for (let i = 0; i < 40 && !g.alert; i++) g.step({ dt: 100 });
  assert.ok(g.alert, "the high score message is open");
  assert.equal(g.focus, "ok");
  return g;
}

test("closing the high score message moves the focus off its button", () => {
  const g = messageOpen();
  g.step({ dt: 1, click: "ok" });
  assert.equal(g.alert, null);
  assert.equal(g.focus, "body");
});

test("closing the high score message leaves the focus on the board when the focus timer already moved it there", () => {
  const g = messageOpen();
  g.step({ dt: 100, mode: "Hard" });
  assert.equal(g.focus, "area", "a mode choice moves the focus to the board 10 ms later, whatever has it");
  g.step({ dt: 50, click: "ok" });
  assert.equal(g.alert, null);
  assert.equal(g.focus, "area", "the button's removal only moves the focus when the button had it");
});

test("Escape on the open message with the focus on the board leaves the focus there", () => {
  const g = messageOpen();
  g.step({ dt: 100, mode: "Hard" });
  g.step({ dt: 1, keys: ["+Escape", "-Escape"] });
  assert.equal(g.alert, null);
  assert.equal(g.focus, "area");
});

test("a pause set while the high score message is open outlives 'play again' and holds the next game", () => {
  const g = messageOpen();
  assert.equal(g.board, 2);
  g.setPaused(true);
  g.step({ dt: 1, click: "ok" });
  g.step({ dt: 1, click: "again" });
  g.step({ dt: 1, keys: ["+ArrowDown", "-ArrowDown"] });
  const before = JSON.stringify(g.body);
  for (let i = 0; i < 20; i++) g.step({ dt: 100 });
  assert.equal(g.paused, true);
  assert.equal(JSON.stringify(g.body), before);
  const doc = fs.readFileSync(path.join(root, "games/snake/GAME.md"), "utf8").replace(/\s+/g, " ");
  assert.match(doc, /Hiding the page while the high score message is open pauses the dead snake/);
});
