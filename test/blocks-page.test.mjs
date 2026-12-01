// Run with: npm test
// Runs the Blocks play page's script against a minimal browser stand-in and checks the polite live region.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { bundleHtml } from "../scripts/bundle.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = path.join(root, "games/blocks/ports/web/index.html");
const pages = {
  "games/blocks/ports/web/index.html": () => bundleHtml(fs.readFileSync(source, "utf8"), source),
  "docs/play/blocks.html": () => fs.readFileSync(path.join(root, "docs/play/blocks.html"), "utf8"),
};

// store: a stand-in for localStorage; writes.fail is how many setItem calls throw before they work
function openPage(html, store = {}, writes = { fail: 0 }) {
  const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((s) => s.includes("new Blocks"));
  const ctx2d = new Proxy({}, { get: () => () => {} });
  const elements = new Map();
  const live = [];
  const el = (id) => {
    if (!elements.has(id)) {
      let text = "";
      const listeners = {};
      elements.set(id, {
        width: 300, height: 600,
        classList: { toggle() {} },
        getContext: () => ctx2d,
        blur() {},
        listeners,
        addEventListener(type, fn) { (listeners[type] ??= []).push(fn); },
        get textContent() { return text; },
        set textContent(v) { if (id === "live") live.push(v); text = v; },
      });
    }
    return elements.get(id);
  };
  const listeners = {}, windowListeners = {};
  let frame = null, now = 0;
  const addListener = (type, fn) => { (listeners[type] ??= []).push(fn); };
  const document = { getElementById: el, querySelectorAll: () => [], addEventListener: addListener };
  // the page keeps its game to itself; the tests read it through `seen.game`
  const seen = {};
  vm.runInNewContext(script.replace("const game = new Blocks(", "const game = seen.game = new Blocks("), {
    document,
    window: { addEventListener: (type, fn) => { (windowListeners[type] ??= []).push(fn); } },
    Math,
    seen,
    localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { if (writes.fail-- > 0) throw new Error("quota"); store[k] = String(v); } },
    performance: { now: () => now },
    requestAnimationFrame: (fn) => { frame = fn; },
  });
  const tick = () => { now += 17; frame(now); };
  const key = (k) => { for (const fn of listeners.keydown ?? []) fn({ key: k, preventDefault() {} }); tick(); };
  // one keydown; returns whether the page blocked the browser's own handling of it
  const send = (k, mods = {}) => {
    const e = { key: k, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...mods, defaultPrevented: false };
    e.preventDefault = () => { e.defaultPrevented = true; };
    for (const fn of listeners.keydown ?? []) fn(e);
    tick();
    return e.defaultPrevented;
  };
  const click = (id) => { for (const fn of el(id).listeners.click ?? []) fn(); tick(); };
  tick();
  const pagehide = () => { for (const fn of windowListeners.pagehide ?? []) fn({}); };
  return { tick, key, click, send, pagehide, live, game: seen.game, text: (id) => el(id).textContent };
}

for (const [name, read] of Object.entries(pages)) {
  test(`${name}: has a polite live region for game over`, () => {
    assert.match(read(), /id="live"[^>]*aria-live="polite"/);
  });

  test(`${name}: announces the start once and the end once, with points and rows`, () => {
    const page = openPage(read());
    for (let i = 0; i < 30; i++) page.tick();
    assert.deepEqual(page.live, []);
    page.key(" ");
    for (let i = 0; i < 30; i++) page.tick();
    assert.deepEqual(page.live, ["Playing"]);
    for (let i = 0; i < 20000 && page.live.length === 1; i++) page.key("ArrowDown");
    assert.equal(page.live.length, 2, "the game ended");
    assert.match(page.live[1], /^Game over, \d+ points, \d+ rows$/);
    assert.equal(page.live[1], `Game over, ${page.text("msgsub").match(/^(\d+) points, (\d+) rows/).slice(1).join(" points, ")} rows`);
    for (let i = 0; i < 30; i++) page.tick();
    assert.equal(page.live.length, 2);
  });

  test(`${name}: giving up, and New game while playing, are each announced once`, () => {
    const page = openPage(read());
    page.click("restart");
    assert.deepEqual(page.live, ["Playing"]);
    page.key("Escape");
    assert.deepEqual(page.live, ["Playing", "Game over, 0 points, 0 rows"]);
    page.key(" ");
    page.click("restart");
    for (let i = 0; i < 30; i++) page.tick();
    assert.deepEqual(page.live, ["Playing", "Game over, 0 points, 0 rows", "Playing", "New game"]);
  });

  test(`${name}: Ctrl, Cmd and Alt shortcuts are left to the browser (issue #227)`, () => {
    const page = openPage(read());
    page.key(" ");
    for (let i = 0; i < 5; i++) page.tick();
    assert.equal(page.game.playing, true);
    const x = page.game.cur.x;
    for (const mod of ["ctrlKey", "metaKey", "altKey"]) {
      for (const k of ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Escape", " "]) {
        assert.equal(page.send(k, { [mod]: true }), false, `${mod}+${k} should not be blocked`);
      }
      assert.equal(page.game.cur.x, x, `the piece does not move with ${mod} held`);
    }
    assert.equal(page.game.playing, true, "a modified Escape did not give the game up");
    // plain keys still play: left then right moves the piece away and back, unless it spawned
    // against the left wall, in which case the left move is blocked and only the right one lands
    assert.equal(page.send("ArrowLeft"), true);
    const afterLeft = page.game.cur.x;
    assert.equal(page.send("ArrowRight"), true);
    const afterRight = page.game.cur.x;
    assert.ok((afterLeft === x - 1 && afterRight === x) || (afterLeft === x && afterRight === x + 1),
      `left then right from ${x} went ${afterLeft} then ${afterRight}`);
  });

  test(`${name}: ignores a stored best that is not a score`, () => {
    for (const [stored, shown] of [["12", "12"], ["abc", "0"], ["-5", "0"], ["Infinity", "0"], ["1e999", "0"], ["3.7", "3"], ["", "0"]]) {
      const page = openPage(read(), { "blocks-best": stored });
      page.tick();
      assert.equal(page.text("best"), shown, JSON.stringify(stored));
    }
  });

  // soft drops until the game has a score; the best box already shows it
  function scoreSome(page) {
    page.key(" ");
    for (let i = 0; i < 30 && page.game.score === 0; i++) page.key("ArrowDown");
    assert.ok(page.game.score > 0, "the game has a score");
    return page.game.score;
  }

  test(`${name}: New game in the middle of a game keeps the best the BEST box showed`, () => {
    const store = {};
    const page = openPage(read(), store);
    const score = scoreSome(page);
    assert.equal(page.text("best"), String(score));
    page.click("restart");
    assert.equal(store["blocks-best"], String(score));
    assert.equal(page.text("best"), String(score));
    assert.equal(openPage(read(), store).text("best"), String(score), "a reload shows it");
  });

  test(`${name}: closing the page in the middle of a game keeps the best the BEST box showed`, () => {
    const store = {};
    const page = openPage(read(), store);
    const score = scoreSome(page);
    assert.equal(store["blocks-best"], undefined);
    page.pagehide();
    assert.equal(store["blocks-best"], String(score));
  });

  test(`${name}: a best that could not be written is written again later, and the BEST box keeps it meanwhile`, () => {
    const store = {};
    const page = openPage(read(), store, { fail: 1 });
    const score = scoreSome(page);
    page.key("Escape");
    assert.equal(store["blocks-best"], undefined, "the first write failed");
    assert.equal(page.text("best"), String(score));
    page.pagehide();
    assert.equal(store["blocks-best"], String(score));
  });
}
