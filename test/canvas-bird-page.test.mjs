import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { bundleHtml } from "../scripts/bundle.mjs";

const source = fileURLToPath(new URL("../games/canvas-bird/ports/web/index.html", import.meta.url));
const published = new URL("../docs/play/canvas-bird.html", import.meta.url);
for (const [name, html] of [
  ["source", bundleHtml(fs.readFileSync(source, "utf8"), source)],
  ["published", fs.readFileSync(published, "utf8")],
]) {
  test(`Canvas Bird (${name}) has a main landmark and an h1 heading`, () => {
    assert.match(html, /<main>[\s\S]*<h1>Canvas Bird<\/h1>[\s\S]*<\/main>/);
    assert.match(html, /<main>[\s\S]*<canvas id="c"[\s\S]*<\/main>/);
    assert.match(html, /main\s*\{[^}]*display:\s*flex;/);
    assert.doesNotMatch(html, /main\s*\{[^}]*display:\s*contents;/);
    assert.match(html, /#wrap\s*\{[^}]*flex:\s*0 0 auto;/);
    assert.match(html, /body\s*\{[^}]*min-height:\s*100vh;/);
  });
  test(`Canvas Bird (${name}) announces each round transition once`, () => {
    assert.match(html, /id="live"[^>]*aria-live="polite"[^>]*aria-atomic="true"/);
    assert.equal(html.match(/aria-live=/g).length, 1);
    const messages = [];
    const live = { set textContent(text) { messages.push(text); } };
    const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
    const canvas = { getContext: () => ctx, addEventListener() {} };
    const elements = { c: canvas, live, best: {} };
    const window = { __tape: Array(1000).fill(0.5) };
    let keydown;
    const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
    vm.runInNewContext(script, {
      window, document: { getElementById: id => elements[id] },
      localStorage: { getItem: () => "12" },
      performance: { now: () => 0 }, requestAnimationFrame() {},
      addEventListener(type, listener) { if (type === "keydown") keydown = listener; },
    });
    const step = () => window.__rea.step(1000 / 60);
    const start = () => { keydown({ code: "Space", preventDefault() {} }); step(); };
    assert.deepEqual(messages, []);
    start();
    assert.deepEqual(messages, ["Flying"]);
    for (let frame = 0; frame < 600; frame++) step();
    assert.deepEqual(messages, ["Flying", "Game over, 0 points, best 12"]);
    start();
    assert.deepEqual(messages, ["Flying", "Game over, 0 points, best 12", "Flying"]);
  });
  const open = (stored = "12") => {
    const messages = [];
    const best = {};
    const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
    const elements = { c: { getContext: () => ctx, addEventListener() {} }, live: { set textContent(text) { messages.push(text); } }, best };
    const window = { __tape: Array(1000).fill(0.5) };
    let keydown;
    vm.runInNewContext(html.match(/<script>([\s\S]*?)<\/script>/)[1], {
      window, document: { getElementById: id => elements[id] },
      localStorage: { getItem: () => stored },
      performance: { now: () => 0 }, requestAnimationFrame() {},
      addEventListener(type, listener) { if (type === "keydown") keydown = listener; },
    });
    const send = (code, mods = {}) => {
      const e = { code, ctrlKey: false, metaKey: false, altKey: false, ...mods, prevented: false, preventDefault() { this.prevented = true; } };
      keydown(e);
      return e.prevented;
    };
    return { messages, best, send, step: () => window.__rea.step(1000 / 60) };
  };
  test(`Canvas Bird (${name}) leaves Ctrl, Cmd and Alt shortcuts to the browser (issue #227)`, () => {
    const page = open();
    for (const mod of ["ctrlKey", "metaKey", "altKey"]) {
      for (const code of ["Space", "ArrowUp"]) assert.equal(page.send(code, { [mod]: true }), false, `${mod}+${code} should not be blocked`);
    }
    page.step();
    assert.deepEqual(page.messages, [], "a modified key did not start the round");
    assert.equal(page.send("Space"), true);
    page.step();
    assert.deepEqual(page.messages, ["Flying"]);
  });
  test(`Canvas Bird (${name}) ignores a stored best that is not a whole number of points`, () => {
    for (const [stored, shown] of [["12", 12], ["Infinity", 0], ["1e999", 0], ["-5", 0], ["abc", 0], ["", 0], [null, 0], ["3.7", 3]]) {
      assert.equal(open(stored).best.textContent, shown, `stored ${stored}`);
    }
  });
}
