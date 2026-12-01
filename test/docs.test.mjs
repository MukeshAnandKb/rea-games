// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");

test("STATUS names the Bevy version the ports are locked to", () => {
  const locked = new Set();
  for (const g of fs.readdirSync(path.join(root, "games"))) {
    const lock = path.join(root, "games", g, "ports/bevy/Cargo.lock");
    if (!fs.existsSync(lock)) continue;
    locked.add(fs.readFileSync(lock, "utf8").match(/name = "bevy"\nversion = "([^"]+)"/)[1]);
  }
  assert.equal(locked.size, 1, [...locked].join(", "));
  const [version] = locked;
  const status = read("docs/STATUS.md");
  assert.ok(status.includes(`Bevy ${version}`) || status.includes(`(${version}`), `STATUS never names Bevy ${version}`);
  for (const line of status.split("\n")) {
    if (/\b0\.19\b/.test(line)) assert.ok(line.includes(version), `STATUS gives Bevy 0.19 as current: ${line.slice(0, 120)}`);
  }
});

test("STATUS counts the paddle hits with spin the way GAME.md does", () => {
  const spec = read("games/paddles/GAME.md").match(/\| paddle hits \/ with spin \/ wall bounces \| ([\d,]+) \/ ([\d,]+)/);
  const status = read("docs/STATUS.md").replace(/\s+/g, " ").match(/([\d,]+) paddle hits \(([\d,]+) with spin\)/);
  assert.ok(spec && status);
  assert.deepEqual(status.slice(1), spec.slice(1));
});

test("STATUS lists every Windows-measured section in its opening", () => {
  const status = read("docs/STATUS.md");
  const opening = status.split("\n## ")[0].replace(/\s+/g, " ");
  const sections = status.split(/\n(?=## )/).filter((s) => /Measured on Windows|measured on Windows|Checked on Windows/.test(s));
  assert.ok(sections.length > 0);
  for (const name of ["Bricks", "Paddles", "Cruel Mines", "Snake", "2048 Unity port"]) assert.ok(opening.includes(name), `${name} is not in the opening list`);
});

test("NOTICE says where an original keeps its licence when it is not the folder root", () => {
  const notice = read("NOTICE");
  for (const g of fs.readdirSync(path.join(root, "originals"))) {
    if (fs.existsSync(path.join(root, "originals", g, "LICENSE"))) continue;
    const found = [];
    const walk = (d) => {
      for (const e of fs.readdirSync(path.join(root, d), { withFileTypes: true })) {
        const p = `${d}/${e.name}`;
        if (e.isDirectory()) walk(p);
        else if (/^licen[cs]e(\.\w+)?$/i.test(e.name)) found.push(p);
      }
    };
    walk(`originals/${g}`);
    assert.ok(found.length > 0, g);
    for (const f of found) assert.ok(notice.replace(/\s+/g, " ").includes(f.replace(`originals/${g}/`, "")), `${f} is not named in NOTICE`);
  }
});
