// Run with: npm test
// Runs the Dino play page's script against a minimal browser stand-in and checks the polite live region.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { bundleHtml } from "../scripts/bundle.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = path.join(root, "games/dino/ports/web/index.html");
const pages = {
  "games/dino/ports/web/index.html": () => bundleHtml(fs.readFileSync(source, "utf8"), source),
  "docs/play/dino.html": () => fs.readFileSync(path.join(root, "docs/play/dino.html"), "utf8"),
};

function seededMath(seed = 7) {
  let s = seed >>> 0;
  return Object.create(Math, { random: { value: () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32) } });
}

function openPage(html, { stored = null } = {}) {
  const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((s) => s.includes("new Dino"));
  const texts = [];
  const ctx2d = new Proxy({}, { get: (t, p) => (...args) => { if (p === "fillText") texts.push(args[0]); } });
  const elements = new Map();
  let liveWrites = 0;
  const el = (id) => {
    if (!elements.has(id)) {
      let text = "";
      elements.set(id, {
        style: {},
        getBoundingClientRect: () => ({ width: 600 }),
        addEventListener() {},
        get textContent() { return text; },
        set textContent(v) { liveWrites += id === "live" ? 1 : 0; text = v; },
      });
    }
    return elements.get(id);
  };
  el("c").getContext = () => ctx2d;
  const listeners = {};
  let frame = null, now = 0;
  const addListener = (type, fn) => { (listeners[type] ??= []).push(fn); };
  const document = {
    getElementById: el,
    documentElement: {},
    addEventListener: addListener,
  };
  const window = { devicePixelRatio: 1, addEventListener: addListener };
  vm.runInNewContext(script, {
    document,
    window,
    Math: seededMath(),
    Number,
    String,
    Array,
    Object,
    localStorage: { getItem: () => stored, setItem() {} },
    getComputedStyle: () => ({}),
    performance: { now: () => now },
    requestAnimationFrame: (fn) => { frame = fn; },
    addEventListener: addListener,
  });
  const tick = (ms = 1000 / 60) => { now += ms; frame(now); };
  const press = (code) => {
    const e = { code, preventDefault() {} };
    for (const fn of listeners.keydown ?? []) fn(e);
    tick();
    for (const fn of listeners.keyup ?? []) fn(e);
    tick();
  };
  tick();
  const send = (type, code, mods = {}) => {
    const e = { code, ctrlKey: false, metaKey: false, altKey: false, ...mods, prevented: false, preventDefault() { this.prevented = true; } };
    for (const fn of listeners[type] ?? []) fn(e);
    return e.prevented;
  };
  return {
    tick,
    press,
    send,
    blur: () => { for (const fn of listeners.blur ?? []) fn({}); },
    hi: () => texts.filter((t) => String(t).startsWith("HI ")).at(-1),
    live: () => el("live").textContent,
    writes: () => liveWrites,
  };
}

for (const [name, read] of Object.entries(pages)) {
  test(`${name}: has a polite live region`, () => {
    const html = read();
    assert.match(html, /id="live"[^>]*aria-live="polite"/);
  });

  test(`${name}: announces running once, then announces crash with score and best`, () => {
    const page = openPage(read());
    assert.equal(page.live(), "");
    page.press("Space");
    assert.equal(page.live(), "Running");
    const writesAfterStart = page.writes();
    for (let i = 0; i < 60 * 30 && !/^Game over/.test(page.live()); i++) page.tick();
    assert.match(page.live(), /^Game over, \d+ points, best \d+$/);
    assert.equal(page.writes(), writesAfterStart + 1);
    page.press("Enter");
    assert.equal(page.live(), "Running");
  });
}

for (const [name, read] of Object.entries(pages)) {
  const crash = (page) => {
    page.press("Space");
    for (let i = 0; i < 60 * 30 && !/^Game over/.test(page.live()); i++) page.tick();
    assert.match(page.live(), /^Game over/);
    for (let i = 0; i < 90; i++) page.tick();
  };

  test(`${name}: a window blur on the game-over screen does not restart the run`, () => {
    const page = openPage(read());
    crash(page);
    const over = page.live();
    page.blur();
    for (let i = 0; i < 10; i++) page.tick();
    assert.equal(page.live(), over);
    page.press("Enter");
    assert.equal(page.live(), "Running");
  });

  test(`${name}: Ctrl, Cmd and Alt shortcuts are left to the browser (issue #227)`, () => {
    const page = openPage(read());
    for (const mod of ["ctrlKey", "metaKey", "altKey"]) {
      for (const code of ["Space", "ArrowUp", "ArrowDown"]) {
        assert.equal(page.send("keydown", code, { [mod]: true }), false, `${mod}+${code} keydown should not be blocked`);
        assert.equal(page.send("keyup", code, { [mod]: true }), false, `${mod}+${code} keyup should not be blocked`);
      }
    }
    for (let i = 0; i < 5; i++) page.tick();
    assert.equal(page.live(), "", "a modified Space did not start the run");
    for (const code of ["Space", "ArrowUp", "ArrowDown"]) {
      assert.equal(page.send("keydown", code), true);
      assert.equal(page.send("keyup", code), true);
    }
  });

  test(`${name}: a stored best that is not a whole number of points is ignored or floored`, () => {
    for (const [stored, shown] of [["12", "HI 00012"], ["Infinity", "HI 00000"], ["1e999", "HI 00000"], ["-5", "HI 00000"], ["abc", "HI 00000"], ["99999.5", "HI 99999"]]) {
      const page = openPage(read(), { stored });
      page.tick();
      assert.equal(page.hi(), shown, `stored ${stored}`);
    }
  });
}
